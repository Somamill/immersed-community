import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

test("subtitle warmup keeps lookup requests focused and renders prefetched words synchronously", async ({ page }) => {
  const dictionaryRequests: string[] = [];
  let phraseRequests = 0;
  await page.route("**/api/immersion/dictionary?*", route => {
    dictionaryRequests.push(new URL(route.request().url()).searchParams.get("word")!);
    return route.fulfill({ json: { data: [{ definitions: ["study"] }] } });
  });
  await page.route("**/api/immersion/phrase-context?*", route => {
    phraseRequests++;
    return route.fulfill({ json: { phrases: [] } });
  });
  await page.goto("/");
  await page.evaluate(() => window.eval(`
    youtube={getCurrentTime:()=>window.__captionTime,getPlayerState:()=>2}; window.__captionTime=1;
    cues=[{start:0,end:3,text:'猫が眠った。'},{start:3,end:6,text:'日本語を勉強します。'}];
    void renderCue();
  `));
  await expect.poll(() => page.evaluate(() => window.eval("analysisCache.has('日本語を勉強します。')"))).toBe(true);
  expect(await page.evaluate(() => window.eval(`
    window.__captionTime=4; void renderCue();
    !!document.querySelector('#subtitles .word[data-lemma="勉強する"]') || !!document.querySelector('#subtitles .word[data-lemma="勉強"]');
  `))).toBe(true);
  expect(dictionaryRequests).toEqual([]);
  const word = page.getByRole("button", { name: /^Look up 勉強/ });
  await word.hover();
  await expect(page.locator("#definitions")).toHaveText("study");
  await expect.poll(() => phraseRequests).toBe(1);
  await page.keyboard.press("Escape");
  await word.press("Enter");
  await expect(page.locator("#definitions")).toHaveText("study");
  expect(dictionaryRequests).toHaveLength(1);
  expect(phraseRequests).toBe(1);
});

test("lookup stays under a stationary cursor and playback skips redundant control writes", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => window.eval(`
    youtube={getCurrentTime:()=>1,getPlayerState:()=>2};
    cues=[{start:0,end:5,text:'政治について話します。'}];
    void renderCue();
  `));
  const word = page.getByRole("button", {name:"Look up 政治", exact:true});
  await word.hover();
  await expect(page.locator("#lookup")).toHaveClass(/show/);
  await word.evaluate(node => { (window as any).__hoveredWord = node; });
  await page.keyboard.press("3");
  await expect(word).toHaveAttribute("data-word-state", "known");
  const changes = await page.locator("#replay").evaluate(button => new Promise<number>(resolve => {
    let count = 0;
    const observer = new MutationObserver(records => { count += records.length; });
    observer.observe(button, {attributes:true, attributeFilter:["disabled"]});
    setTimeout(() => { observer.disconnect(); resolve(count); }, 450);
  }));
  expect(changes).toBe(0);
  expect(await word.evaluate(node => {
    const rect = node.getBoundingClientRect();
    const target = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    return node === (window as any).__hoveredWord && target?.closest(".word") === node && getComputedStyle(node).cursor === "pointer";
  })).toBe(true);
  await expect(page.locator("#lookup")).toHaveClass(/show/);
  await page.locator("header").hover();
  await expect(page.locator("#lookup")).not.toHaveClass(/show/);
});

test("wordmark returns to Watch and YouTube fullscreen keeps outlined subtitles centered on the picture", async ({ page }) => {
  let allowAnalysis!: () => void;
  const analysisGate = new Promise<void>(resolve => { allowAnalysis = resolve; });
  await page.route("**/api/immersion/analyze?*", async route => {
    await analysisGate;
    await route.continue();
  });
  await page.setViewportSize({ width: 2560, height: 1080 });
  await page.route("**/api/desktop/search?*", route => route.fulfill({json:{videos:[]}}));
  await page.goto("/");
  await page.evaluate(() => window.eval(`
    showWatch();
    source={type:'youtube',id:'abcdefghijk'};
    youtube={getCurrentTime:()=>1,getPlayerState:()=>2};
    cues=[{start:0,end:5,text:'“転花 ”技術と「霊花」'}];
    const player=document.createElement('div'); player.id='player'; $('video').replaceChildren(player);
    void renderCue(); window.immersedYouTubeFullscreen(true);
  `));
  await expect(page.locator("#watchPage")).toHaveCSS("width", "2560px");
  const line = page.locator("#fullscreenStudy .line");
  await expect(line).toHaveCSS("-webkit-text-stroke-width", "2px");
  await expect(line).toHaveText("“転花 ”技術と「霊花」");
  allowAnalysis();
  const word = page.getByRole("button", {name:"Look up 転花", exact:true});
  await word.waitFor();
  await expect(page.locator("#fullscreenStudy #subtitles")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  const [player, study, caption] = await Promise.all([page.locator("#player").boundingBox(), page.locator("#fullscreenStudy").boundingBox(), line.boundingBox()]);
  expect(player!.width).toBeCloseTo(study!.width, 0);
  expect(player!.height).toBeCloseTo(study!.height, 0);
  expect(caption!.y).toBeGreaterThan(player!.y);
  expect(caption!.y + caption!.height).toBeLessThan(player!.y + player!.height);
  expect(caption!.x + caption!.width / 2).toBeCloseTo(player!.x + player!.width / 2, 0);
  await expect(page.locator("#controls")).toBeHidden();
  await word.press("Enter");
  await expect(page.locator("#definitions")).toContainText("may be a name or a term coined for the video");
  const [expandedPlayer, lookup, sameCaption] = await Promise.all([page.locator("#player").boundingBox(), page.locator("#lookup").boundingBox(), line.boundingBox()]);
  expect(expandedPlayer).toEqual(player);
  expect(lookup!.y + lookup!.height).toBeLessThan(sameCaption!.y);
  expect(sameCaption!.y).toBeCloseTo(caption!.y, 0);
  for (const [key, state] of [["1", "unknown"], ["2", "learning"], ["3", "known"], ["4", "ignored"]]) {
    await page.keyboard.press(key);
    await expect(page.locator("#wordStates").getByRole("button", { name: "Mark " + state, exact: true })).toHaveAttribute("aria-pressed", "true");
  }
  await page.keyboard.press("Escape");
  expect(await page.locator("#player").boundingBox()).toEqual(player);
  await page.evaluate(() => { (window as any).immersedYouTubeFullscreen(false); });
  await page.getByRole("button", {name:"Back to Watch"}).press("Enter");
  await expect(page.locator("#watchPage")).toBeVisible();
  await expect(page.locator("#discovery")).toBeHidden();
});

test("long automatic captions stay readable and copy without ruby readings", async ({ page }) => {
  const caption = "いいことと悪いことは半分ずつ。うまくいかないことがあっても、いつまでも落ち込むことはないですね。次の休みは、近くの公園までゆっくり散歩してみようと思っています。";
  await page.goto("/");
  await page.evaluate(text => (window as any).eval(`
    youtube={getCurrentTime:()=>window.__time,getPlayerState:()=>2};
    window.__time=239.8;
    source={type:'youtube',id:'abcdefghijk'};
    transcriptKind='youtube-asr';
    cues=[{start:236,end:239,text:${JSON.stringify(text)}}];
    prefs.readings=true;
    extras.wordStates['落ち込む']='unknown';
    void renderCue();
  `), caption);
  await expect(page.getByRole("button", {name:"Look up 落ち込む", exact:true}).locator("rt")).toHaveText("おちこむ");
  await page.evaluate(() => (window as any).eval("window.__time=241; renderCue()"));
  await expect(page.locator("#subtitles .line")).toBeVisible();
  const copy = await page.locator("#subtitles .line").evaluate(line => {
    const range = document.createRange();
    range.selectNodeContents(line);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    const clipboardData = new DataTransfer();
    line.dispatchEvent(new ClipboardEvent("copy", {clipboardData, bubbles:true, cancelable:true}));
    return clipboardData.getData("text/plain");
  });
  expect(copy).toBe(caption);
  await page.getByRole("button", {name:"Look up 半分", exact:true}).press("Enter");
  await expect(page.locator("#definitions .dictionarySense p").first()).toHaveCSS("white-space", "pre-line");
  await page.getByRole("button", {name:"Close lookup", exact:true}).press("Enter");
  await page.evaluate(() => (window as any).eval("window.__time=246; renderCue()"));
  await expect(page.locator("#subtitles")).toBeEmpty();
});

test("real morphology, level changes and hover pause/resume share the iOS policy", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("#status")).toBeEmpty();
  await page.evaluate(() => {
    (window as unknown as { eval(s: string): void }).eval(
      `youtube={getCurrentTime:()=>0.2,getPlayerState:()=>window.__paused?2:1,pauseVideo:()=>{window.__paused=true},playVideo:()=>{window.__paused=false}}; cues=[{start:0,end:4,text:'猫は政治について話します。'}]; cueIndex=-1; renderCue();`,
    );
  });
  await expect(page.locator(".word").filter({ hasText: "政治" })).toHaveClass(
    /unknown/,
  );
  await expect(page.locator(".word").filter({ hasText: "猫" })).not.toHaveClass(
    /unknown/,
  );
  await page.locator(".word").filter({ hasText: "政治" }).hover();
  await expect(page.locator("#lookup")).toHaveClass(/show/);
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { __paused: boolean }).__paused,
      ),
    )
    .toBe(true);
  await expect(page.locator("#definitions")).toContainText(
    /Politik|politic|government/i,
  );
  await page.locator("#closeLookup").click();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { __paused: boolean }).__paused,
      ),
    )
    .toBe(false);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByLabel("Completed Japanese level").selectOption("1");
  await page.locator("#closePanel").click();
  await expect(page.locator(".unknown")).toHaveCount(0);
  await page.locator(".word").filter({ hasText: "猫" }).click();
  await page.locator("#known").click();
  await expect(page.locator(".word").filter({ hasText: "猫" })).toHaveClass(
    /unknown/,
  );
  await page.reload();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByLabel("Completed Japanese level")).toHaveValue("1");
});

test("MP4/M4B-style local media flows work while all remote requests are blocked", async ({
  page,
}) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "immersed-ui-"));
  const audio = path.join(folder, "日本語.m4b");
  const video = path.join(folder, "日本語.mp4");
  execFileSync("ffmpeg", [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=440:duration=2",
    "-c:a",
    "aac",
    audio,
  ]);
  execFileSync("ffmpeg", [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "color=black:size=320x180:rate=24:duration=2",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=440:duration=2",
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-shortest",
    video,
  ]);
  try {
    await page.route("https://**", (route) => route.abort());
    await page.route("**/api/desktop/local-transcript?**", (route) =>
      route.fulfill({
        json: {
          status: "ready",
          source: "generated",
          cues: [{ start: 0, end: 2, text: "日本語です。" }],
        },
      }),
    );
    await page.goto("/");
    await page.locator("#fileInput").setInputFiles(audio);
    await expect(page.locator(".audioBook h2")).toHaveText("日本語.m4b");
    await expect.poll(() => page.evaluate(() => window.eval("cues.length"))).toBe(1);
    await page.locator("#play").click();
    await expect
      .poll(() =>
        page
          .locator("audio")
          .evaluate((audio: HTMLAudioElement) => audio.currentTime),
      )
      .toBeGreaterThan(0);
    await page.getByRole("button", { name: "Library", exact: true }).click();
    await expect(page.locator("#panelBody")).toContainText("日本語.m4b");
    await page.locator("#closePanel").click();
    await page.locator("#fileInput").setInputFiles(video);
    await expect(page.locator("video")).toHaveCount(1);
    await page.locator("#play").click();
    await expect
      .poll(() =>
        page
          .locator("video")
          .evaluate((video: HTMLVideoElement) => video.currentTime),
      )
      .toBeGreaterThan(0);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

test("original-language search filtering excludes unknown and dubbed metadata", async ({
  page,
}) => {
  await page.route("**/api/desktop/search?**", (route) =>
    route.fulfill({
      json: {
        items: [
          {
            id: "aaaaaaaaaaa",
            title: "日本語オリジナル",
            duration: 1400,
            language: "ja",
            isShort: false,
          },
          {
            id: "bbbbbbbbbbb",
            title: "English original",
            duration: 1400,
            language: "en",
            isShort: false,
          },
          {
            id: "ccccccccccc",
            title: "Unknown source",
            duration: 1400,
            language: null,
            isShort: false,
          },
        ],
      },
    }),
  );
  await page.goto("/");
  await page.locator("#query").fill("歴史");
  await page.locator("#search").getByRole("button").click();
  await expect(page.locator("#discoveryBody")).toContainText("日本語オリジナル");
  await expect(page.locator("#discoveryBody")).not.toContainText(
    "English original",
  );
  await expect(page.locator("#discoveryBody")).not.toContainText("Unknown source");
});

test("near-N1 screenshot passage stays quiet and manual unknown uses an underline", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "immersed.preferences",
      JSON.stringify({ level: 2, knowledge: { 体験: true } }),
    ),
  );
  await page.goto("/");
  await page.evaluate(() => {
    (window as unknown as { eval(s: string): void }).eval(
      `youtube={getCurrentTime:()=>0.2,getPlayerState:()=>2,pauseVideo:()=>{},playVideo:()=>{}};cues=[{start:0,end:4,text:'個人的な体験とは何かみたいな話をどんどんなさってるんですよね'}];cueIndex=-1;renderCue();`,
    );
  });
  await expect(page.locator(".word").filter({ hasText: "体験" })).toBeVisible();
  await expect(page.locator(".unknown")).toHaveCount(0);
  await expect(page.locator("rt")).toHaveCount(0);
  await page.locator(".word").filter({ hasText: "体験" }).click();
  await page.locator("#known").click();
  const marked = page.locator(".word.unknown").filter({ hasText: "体験" });
  await expect(marked).toBeVisible();
  await expect(marked).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(marked).toHaveCSS("border-bottom-width", "2px");
  await expect(marked).toHaveCSS("text-decoration-line", "none");
});

test("audiobook cover, chapter, speed and listening position survive reopening", async ({
  page,
  request,
}) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "immersed-resume-"));
  try {
    const cover = path.join(folder, "cover.jpg"),
      metadata = path.join(folder, "chapters.txt"),
      audio = path.join(folder, "resume.m4b");
    execFileSync("ffmpeg", [
      "-v",
      "error",
      "-f",
      "lavfi",
      "-i",
      "color=c=blue:s=200x200",
      "-frames:v",
      "1",
      cover,
    ]);
    fs.writeFileSync(
      metadata,
      ";FFMETADATA1\n[CHAPTER]\nTIMEBASE=1/1000\nSTART=0\nEND=5000\ntitle=第一章\n[CHAPTER]\nTIMEBASE=1/1000\nSTART=5000\nEND=12000\ntitle=第二章\n",
    );
    execFileSync("ffmpeg", [
      "-v",
      "error",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=440:duration=12",
      "-i",
      cover,
      "-i",
      metadata,
      "-map",
      "0:a",
      "-map",
      "1:v",
      "-map_chapters",
      "2",
      "-c:a",
      "aac",
      "-c:v",
      "copy",
      "-disposition:v",
      "attached_pic",
      audio,
    ]);
    const response = await request.post("/api/desktop/import?name=resume.m4b", {
      headers: { "X-Immersed-Request": "1" },
      data: fs.readFileSync(audio),
    });
    expect(response.ok()).toBe(true);
    const item = await response.json();
    await page.route("**/api/desktop/local-transcript?**", (route) =>
      route.fulfill({
        json: { status: "ready", cues: [], source: "generated" },
      }),
    );
    await page.goto("/");
    await page.evaluate((id) => (window as any).openLocalMedia(id), item.id);
    await expect
      .poll(() =>
        page.locator("audio").evaluate((a: HTMLAudioElement) => a.readyState),
      )
      .toBeGreaterThanOrEqual(1);
    await expect
      .poll(() =>
        page
          .locator(".bookCover")
          .evaluate((img: HTMLImageElement) => img.naturalWidth),
      )
      .toBeGreaterThan(0);
    await page.locator("audio").evaluate((audio: HTMLAudioElement) => {
      audio.currentTime = 7;
      audio.playbackRate = 1.5;
    });
    await page.evaluate(() => (window as any).flushPlayback());
    await expect(page.locator("#chapterSelect")).toHaveValue("5");
    await page.reload();
    await page.evaluate((id) => (window as any).openLocalMedia(id), item.id);
    await expect
      .poll(() =>
        page.locator("audio").evaluate((a: HTMLAudioElement) => a.currentTime),
      )
      .toBeCloseTo(7, 0);
    await expect(page.locator("audio")).toHaveJSProperty("playbackRate", 1.5);
    await expect(page.locator("#chapterSelect")).toHaveValue("5");
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

test("switching Whisper models immediately refreshes captions and confidence flags", async ({
  page,
}) => {
  const qualities: string[] = [];
  await page.route("**/api/desktop/transcribe?**", (route) => {
    const quality =
      new URL(route.request().url()).searchParams.get("quality") || "balanced";
    if (route.request().method() === "POST") qualities.push(quality);
    return route.fulfill({
      json: {
        status: "ready",
        source: "generated",
        cues: [
          {
            start: 0,
            end: 4,
            text: "日本語です。",
            ...(quality === "accurate" ? { uncertain: true } : {}),
          },
        ],
      },
    });
  });
  await page.goto("/");
  await page.evaluate(() =>
    (window as any).eval(
      "extras.speechQuality='balanced';source={type:'youtube',id:'abcdefghijk'};youtube={getCurrentTime:()=>1,getPlayerState:()=>2};void beginTranscript();",
    ),
  );
  await expect(page.locator("#subtitles .line")).toHaveCount(1);
  await expect(page.locator("#subtitles .line")).not.toHaveClass(/uncertain/);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page
    .getByLabel("Speech model", { exact: true })
    .selectOption("accurate");
  await expect.poll(() => qualities).toEqual(["balanced", "accurate"]);
  await expect(page.locator("#subtitles .line")).toHaveClass(/uncertain/);
  await page.locator("#closePanel").click();
  await page.evaluate(() =>
    (window as any).eval("youtube.getCurrentTime=()=>10;void renderCue();"),
  );
  await expect(page.locator("#subtitles")).toHaveText("");
});

test("model comparison aligns wording across cue boundaries and reports missing speech", async ({
  page,
}) => {
  await page.route("**/api/desktop/transcribe?**", (route) =>
    route.fulfill({
      json: {
        status: "ready",
        cues: [
          { start: 0, end: 4, text: "今日は日本語です。" },
          { start: 6, end: 8, text: "追加です。" },
        ],
      },
    }),
  );
  await page.goto("/");
  await page.evaluate(() =>
    (window as any).eval(
      "source={type:'youtube',id:'abcdefghijk'};youtube={getCurrentTime:()=>1,getPlayerState:()=>2};cues=[{start:0,end:2,text:'今日は'},{start:2,end:4,text:'日本語です。'}];void compareTranscript();",
    ),
  );
  await expect(page.locator("#panelBody .entry")).toHaveCount(1);
  await expect(page.locator("#panelBody .entry")).toContainText(
    "Current: No speech recognized",
  );
  await expect(page.locator("#panelBody .entry")).toContainText(
    "Second model: 追加です。",
  );
});

test("inflected dictionary lookup, compound hover and quiet gaps work without maintenance buttons", async ({
  page,
}) => {
  await page.goto("/");
  await page.evaluate(() =>
    (window as any).eval(
      "source={type:'youtube',id:'abcdefghijk'};youtube={getCurrentTime:()=>1,getPlayerState:()=>2};cues=[{start:0,end:4,text:'水を吸い取り、すくい取り'}];cueIndex=-1;void renderCue();",
    ),
  );
  await expect(
    page.getByRole("button", { name: "Look up 吸い取り", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Look up すくい取り", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Look up 吸い取り", exact: true })
    .click();
  await expect(page.locator("#definitions")).toContainText(/absorbieren|to absorb/);
  await expect(page.locator("#grammar")).toContainText("吸い取る");
  await expect(page.locator("#definitions")).not.toContainText("transitive verb");
  await page.evaluate(()=>(window as any).eval("extras.dictionaryDetails=true;renderDefinitions();"));
  await expect(page.locator("#definitions")).toContainText("transitive verb");
  await page.locator("#closeLookup").click();
  await expect(page.locator("#retry,#compare")).toHaveCount(0);
  await page.evaluate(() =>
    (window as any).eval("youtube.getCurrentTime=()=>10;void renderCue();"),
  );
  await expect(page.locator("#subtitles")).toHaveText("");
  await page.getByRole("button", { name: "Words", exact: true }).click();
  await page.getByLabel("Search dictionary", { exact: true }).fill("吸い取り");
  await page.getByLabel("Search dictionary", { exact: true }).press("Enter");
  await expect(page.locator("#panelBody")).toContainText("吸い取る");
});

test("temporary subtitle failures offer an explicit retry and remove it after recovery", async ({
  page,
}) => {
  let attempts = 0;
  await page.route("**/api/desktop/transcribe?**", (route) => {
    if (route.request().method() === "POST") attempts++;
    return route.fulfill({
      json:
        attempts < 2
          ? {
              status: "unavailable",
              canRetry: true,
              message: "Temporary interruption",
            }
          : {
              status: "ready",
              cues: [{ start: 0, end: 4, text: "回復しました。" }],
            },
    });
  });
  await page.goto("/");
  await page.evaluate(() =>
    (window as any).eval(
      "source={type:'youtube',id:'abcdefghijk'};youtube={getCurrentTime:()=>1,getPlayerState:()=>2};void beginTranscript();",
    ),
  );
  const retry = page.getByRole("button", { name: "Retry subtitles" });
  await expect(retry).toBeVisible();
  expect(attempts).toBe(1);
  await retry.click();
  await expect(
    page.getByRole("button", { name: "Look up 回復しました", exact: true }),
  ).toBeVisible();
  expect(attempts).toBe(2);
  await expect(retry).toBeHidden();
});

test("repairs the forced large-v3 default and preserves kanji, reading preferences and later model choices", async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem("test.kanjiSeeded")) {
      localStorage.setItem("test.kanjiSeeded", "true");
      localStorage.setItem("immersed.accuracyDefault", "true");
      localStorage.setItem(
        "immersed.mac.options",
        JSON.stringify({ speechQuality: "accurate" }),
      );
      localStorage.setItem(
        "immersed.preferences",
        JSON.stringify({
          level: 2,
          readings: false,
          knowledge: { 体験: true },
        }),
      );
    }
  });
  const qualities: string[] = [];
  await page.route("**/api/desktop/transcribe?**", (route) => {
    qualities.push(
      new URL(route.request().url()).searchParams.get("quality") || "",
    );
    return route.fulfill({
      json: {
        status: "ready",
        cues: [{ start: 0, end: 4, text: "体は深い眠りを求める。" }],
      },
    });
  });
  await page.goto("/");
  await page.evaluate(() =>
    (window as any).eval(
      "source={type:'youtube',id:'abcdefghijk'};youtube={getCurrentTime:()=>1,getPlayerState:()=>2};void beginTranscript();",
    ),
  );
  await expect(page.locator("#subtitles")).toHaveText("体は深い眠りを求める。");
  expect(qualities.every((q) => q === "balanced")).toBe(true);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByLabel("Speech model", { exact: true })).toHaveValue(
    "balanced",
  );
  await expect(page.getByLabel("Completed Japanese level")).toHaveValue("2");
  await expect(page.getByLabel("Furigana", { exact: true })).not.toBeChecked();
  await page
    .getByLabel("Speech model", { exact: true })
    .selectOption("accurate");
  await page.reload();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByLabel("Speech model", { exact: true })).toHaveValue(
    "accurate",
  );
});

test("search presents confirmed results progressively and honors the Settings language filter", async ({
  page,
}) => {
  let ready = false;
  const first = {
    id: "aaaaaaaaaaa",
    title: "First Japanese interview",
    duration: 800,
    channel: "Interview channel",
    language: "ja",
    checked: true,
  };
  const second = {
    id: "bbbbbbbbbbb",
    title: "Second Japanese interview",
    duration: 900,
    channel: "Books",
    language: ready ? "ja" : null,
    checked: ready,
  };
  await page.route("**/api/desktop/search?**", (route) =>
    route.fulfill({
      json: {
        status: ready ? "ready" : "checking",
        checked: ready ? 2 : 1,
        total: 2,
        items: [first, { ...second, language: ready ? "ja" : null }],
      },
    }),
  );
  await page.goto("/");
  await page.locator("#query").fill("読書");
  await page.locator("#search").getByRole("button").click();
  await expect(
    page.getByRole("button", {
      name: "Watch First Japanese interview",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: "Watch Second Japanese interview",
      exact: true,
    }),
  ).toHaveCount(0);
  await expect(page.locator(".searchSummary")).toContainText("Checking original audio");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByLabel("Original Japanese only", { exact: true }).uncheck();
  await expect(
    page.getByRole("button", {
      name: "Watch Second Japanese interview",
      exact: true,
    }),
  ).toBeVisible();
  ready = true;
  await expect(page.locator(".searchSummary")).toContainText("2 videos");
});

test("word definitions warm independently without delaying interactive sentence analysis", async ({
  page,
}) => {
  let requests = 0;
  await page.route("**/api/immersion/dictionary?**", async (route) => {
    requests++;
    await new Promise(resolve=>setTimeout(resolve,120));
    return route.continue();
  });
  await page.goto("/");
  await page.evaluate(() =>
    (window as any).eval(
      "source={type:'youtube',id:'abcdefghijk'};youtube={getCurrentTime:()=>1,getPlayerState:()=>2};cues=[{start:0,end:5,text:'水を吸い取りました。'}];cueIndex=-1;void renderCue();",
    ),
  );
  await page
    .getByRole("button", { name: "Look up 吸い取りました", exact: true })
    .click();
  await expect(page.locator("#definitions")).toContainText(/absorbieren|to absorb/);
  expect(requests).toBeGreaterThan(0);
});

test("video fullscreen button and F key expand only the player", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Video fullscreen", exact: true }).click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.id)).toBe("video");
  await page.keyboard.press("f");
  await expect.poll(() => page.evaluate(() => document.fullscreenElement === null)).toBe(true);
  await page.getByRole("button", { name: "Video fullscreen", exact: true }).click();
  await page.getByRole("button", { name: "Exit video fullscreen", exact: true }).click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement === null)).toBe(true);
  await page.getByRole("button", { name: "Video fullscreen", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect.poll(() => page.evaluate(() => document.fullscreenElement === null)).toBe(true);
});


test("context explanation uses neighboring captions without delaying definitions", async ({ page }) => {
  let received: Record<string, string> = {};
  let finish: () => void = () => {};
  const gate = new Promise<void>(resolve => { finish = resolve; });
  await page.route("**/api/immersion/context-meaning?*", async route => {
    received = Object.fromEntries(new URL(route.request().url()).searchParams);
    await gate;
    await route.fulfill({ json: { status: "ready", gloss: "line of reasoning", explanation: "Here 筋 refers to the logic of his argument, in 筋が通る." } });
  });
  await page.goto("/");
  await page.evaluate(() => {
    (window as any).eval(`youtube={getCurrentTime:()=>4.2,getPlayerState:()=>2,pauseVideo:()=>{}}; cues=[{start:0,end:4,text:'彼の意見を聞いた。'},{start:4,end:8,text:'彼の主張は筋が通っている。'},{start:8,end:12,text:'だから納得した。'}]; cueIndex=-1; renderCue();`);
  });
  await page.locator(".word").filter({ hasText: "筋" }).click();
  await expect(page.locator("#definitions")).not.toHaveText("Looking up…");
  await expect.poll(() => received.before).toBe("彼の意見を聞いた。");
  expect(received.after).toBe("だから納得した。");
  expect(received.sentence.slice(Number(received.start), Number(received.end))).toBe("筋");
  finish();
  await expect(page.locator("#contextMeaning")).toContainText("line of reasoning");

});

test("subtitle navigation skips complete blocks, including rapid presses and gaps", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => (window as any).eval(`
    window.__time=15;window.__seeks=[];
    youtube={getCurrentTime:()=>window.__time,getPlayerState:()=>2,seekTo:t=>window.__seeks.push(t)};
    cues=[{start:0,end:8,text:'最初。'},{start:10,end:20,text:'二つ目。'},{start:30,end:40,text:'三つ目。'}];cueIndex=-1;renderCue();
  `));
  await page.getByRole("button", { name: "Previous subtitle", exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__seeks.at(-1))).toBeCloseTo(0.015);
  await page.getByRole("button", { name: "Next subtitle", exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__seeks.at(-1))).toBeCloseTo(10.015);
  await page.getByRole("button", { name: "Next subtitle", exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__seeks.at(-1))).toBeCloseTo(30.015);
  await page.evaluate(() => (window as any).eval("cueSeek=null;window.__time=25;"));
  await page.getByRole("button", { name: "Previous subtitle", exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__seeks.at(-1))).toBeCloseTo(10.015);
});

test("hover card keeps subtitles stable and resumes after a delayed YouTube pause", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => (window as any).eval(`
    window.__state=1;window.__pauses=0;window.__plays=0;
    youtube={getCurrentTime:()=>0.3,getPlayerState:()=>window.__state,
      pauseVideo:()=>{window.__pauses++;setTimeout(()=>{window.__state=2;handleYouTubeState({data:2})},500)},
      playVideo:()=>{window.__plays++;if(window.__state===2){window.__state=1;handleYouTubeState({data:1})}}};
    cues=[{start:0,end:4,text:'政治について話します。'}];cueIndex=-1;renderCue();
  `));
  const word = page.getByRole("button", { name: "Look up 政治", exact: true });
  const before = await word.boundingBox();
  await word.hover();
  await expect(page.locator("#lookup")).toHaveClass(/show/);
  const after = await word.boundingBox();
  expect(after?.y).toBeCloseTo(before!.y, 0);
  await page.getByRole("button", { name: "Save word", exact: true }).hover();
  await expect(page.locator("#lookup")).toHaveClass(/show/);
  const action = await page.locator(".lookupActions").boundingBox();
  expect(action!.y + action!.height).toBeLessThanOrEqual(1000);
  await page.mouse.move(10, 85);
  await expect(page.locator("#lookup")).not.toHaveClass(/show/);
  await expect.poll(() => page.evaluate(() => (window as any).__state)).toBe(1);
  expect(await page.evaluate(() => (window as any).__pauses)).toBe(1);
  // A paused video is never started merely because a lookup ended.
  await page.evaluate(() => (window as any).eval("window.__state=2;resumePending=false;"));
  await word.hover();
  await expect(page.locator("#lookup")).toHaveClass(/show/);
  await page.mouse.move(10,85);
  await expect(page.locator("#lookup")).not.toHaveClass(/show/);
  expect(await page.evaluate(() => (window as any).__state)).toBe(2);
});

test("fullscreen keeps live word lookup and speed control inside the video", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => (window as any).eval(`youtube={getCurrentTime:()=>0.3,getPlayerState:()=>2,pauseVideo:()=>{}};cues=[{start:0,end:4,text:'政治について話します。'}];cueIndex=-1;renderCue();`));
  await expect(page.getByRole("button", { name:"Look up 政治", exact:true })).toBeVisible();
  await page.getByRole("button", {name:"Video fullscreen",exact:true}).click();
  await page.locator("#fullscreenStudy").getByRole("button", {name:"Look up 政治",exact:true}).hover();
  await expect(page.locator("#video #lookup")).toHaveClass(/show/);
  await expect(page.locator("#definitions")).toContainText(/Politik|politic|government/i);
  await expect(page.locator("#saveWord")).toBeInViewport();
  await page.getByRole("button", {name:"Close lookup",exact:true}).click();
  await page.getByRole("button", {name:"Playback speed",exact:true}).click();
  await page.getByRole("menuitemradio", {name:"1.5×",exact:true}).click();
  await expect(page.locator("#speedValue")).toHaveText("1.5×");
  await page.keyboard.press("Escape");
  await expect(page.locator(".studyCard #subtitles")).toBeVisible();
  await expect(page.locator(".studyCard #controls")).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("immersed.mac.options")!).playbackRate)).toBe(1.5);
});

test("a pasted YouTube link opens the embed when metadata requires verification", async ({ page }) => {
  await page.route("**/api/desktop/video-info?*", route => route.fulfill({ status: 403, json: {
    code: "youtube_verification_required", error: "YouTube requires verification.",
  } }));
  await page.route("**/api/desktop/transcribe?*", route => route.fulfill({ json: {
    status: "unavailable", message: "YouTube requires verification before Immersed can fetch captions or audio. Try again later.",
    canRetry: true,
  } }));
  await page.goto("/");
  await page.evaluate(() => window.eval(`
    extras.originalOnly = true;
    loadYouTubeAPI = () => Promise.resolve();
    window.YT = { Player: class {
      constructor(id, options) {
        document.getElementById(id).dataset.videoId = options.videoId;
        queueMicrotask(() => options.events.onReady());
      }
      getCurrentTime() { return 0; }
      setPlaybackRate() {}
    } };
  `));
  await page.locator("#query").fill("https://youtu.be/ug2v_FjRUUk?si=d4anOWVrqkpJNfh6");
  await page.locator("#search").getByRole("button").click();
  await expect(page.locator("#player")).toHaveAttribute("data-video-id", "ug2v_FjRUUk");
  await expect(page.locator("#status")).toContainText("YouTube requires verification");
  await expect(page.locator("#retrySubtitles")).toBeVisible();
});

test("a pasted YouTube link automatically opens its saved local video", async ({ page }) => {
  let youtubeRequests = 0;
  await page.route("**/api/desktop/video-info?*", route => route.fulfill({ json: { localMediaId: "local", localPosition: 11 } }));
  await page.route("**/api/desktop/library?*", route => route.fulfill({ json: { items: [
    { id: "local", videoId: "ug2v_FjRUUk", title: "Local video", duration: 60 },
  ] } }));
  await page.route("**/api/desktop/transcribe?*", route => { youtubeRequests++; return route.abort(); });
  await page.route("https://www.youtube.com/**", route => { youtubeRequests++; return route.abort(); });
  await page.goto("/");
  await page.locator("#query").fill("https://youtu.be/ug2v_FjRUUk");
  await page.locator("#search").getByRole("button").click();
  await expect(page.locator("#video > video")).toHaveAttribute("src", "/api/desktop/media?id=local");
  await expect(page.locator("#query")).toBeEmpty();
  await expect(page.getByRole("button", { name: "Open subtitles…" })).toHaveCount(0);
  expect(youtubeRequests).toBe(0);
});

test("opening a video clears its URL and saving offline keeps playback in place", async ({ page }) => {
  await page.route("**/api/desktop/video-info?*", route => route.fulfill({json:{language:"ja",duration:1000,title:"Japanese conversation"}}));
  await page.route("**/api/desktop/transcribe?*", route => route.fulfill({json:{status:"ready",cues:[{start:0,end:5,text:"政治について話します。"}]}}));
  await page.route("**/api/desktop/download?*", route => route.fulfill({json:{id:"saved-video"}}));
  await page.goto("/");
  await page.evaluate(() => (window as any).eval(`
    loadYouTubeAPI=()=>Promise.resolve();
    window.YT={Player:class {constructor(id,options){window.__playerOptions=options;queueMicrotask(()=>options.events.onReady());}getCurrentTime(){return 0.3;}getPlayerState(){return 2;}setPlaybackRate(){}destroy(){}}};
  `));
  await page.getByRole("textbox",{name:"Search YouTube or paste a video link"}).fill("https://www.youtube.com/watch?v=5C3hh2fO4mE&t=6m4s");
  await page.locator("#search").getByRole("button").click();
  await expect(page.locator("#query")).toHaveValue("");
  await expect.poll(() => page.evaluate(() => window.eval("cues.length"))).toBe(1);
  await expect(page.locator(".studyHead strong")).toHaveText("Watch & read");
  await expect(page.getByRole("button", {name:"Find in subtitles"})).toBeEnabled();
  await expect(page.locator("#status")).toBeEmpty();
  await page.getByRole("button",{name:"Save video for offline playback",exact:true}).click();
  await expect(page.locator("#downloadLabel")).toHaveText("Saved offline ✓");
  expect(await page.evaluate(() => (window as any).eval("source.type"))).toBe("youtube");
  expect(await page.evaluate(() => (window as any).__playerOptions.playerVars.fs)).toBe(0);
  expect(await page.evaluate(() => (window as any).__playerOptions.playerVars.start)).toBe(364);
});

test("video text needs two matching frames before replacing an acoustic caption", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => (window as any).eval(`
    youtube={getCurrentTime:()=>1,getPlayerState:()=>2,pauseVideo:()=>{}};
    source={type:'youtube',id:'5C3hh2fO4mE'};
    cues=[{start:0,end:4,text:'市場の境界という概念があるんですよ'}];cueIndex=-1;renderCue();
    window.__frameKey=requestGeneration+':'+screenCaptionKey(cues[0]);
    screenFrames.set(window.__frameKey,{cue:cues[0],original:cues[0].text,confirmations:0});
  `));
  await page.evaluate(() => (window as any).immersedVideoText((window as any).__frameKey,['「紙の教会」という概念がある']));
  await expect(page.locator("#subtitles")).toContainText("市場");
  await page.evaluate(() => (window as any).immersedVideoText((window as any).__frameKey,['「紙の教会」という概念がある']));
  await expect(page.locator("#subtitles")).toContainText("紙");
  await expect(page.locator("#subtitles")).toContainText("教会");
  expect(await page.evaluate(() => (window as any).eval("cues[0].asrText"))).toContain("市場の境界");
});

 test("on-screen caption updates preserve the text of an open lookup", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => (window as any).eval(`youtube={getCurrentTime:()=>1,getPlayerState:()=>2,pauseVideo:()=>{}};source={type:'youtube',id:'5C3hh2fO4mE'};cues=[{start:0,end:4,text:'市場の境界という概念があるんですよ'}];cueIndex=-1;renderCue();window.__frameKey=requestGeneration+':'+screenCaptionKey(cues[0]);screenFrames.set(window.__frameKey,{cue:cues[0],original:cues[0].text,confirmations:0});`));
  await page.getByRole("button", {name:"Look up 市場",exact:true}).click();
  await page.evaluate(() => (window as any).immersedVideoText((window as any).__frameKey,['「紙上の教会」という概念がある']));
  await page.evaluate(() => (window as any).immersedVideoText((window as any).__frameKey,['「紙上の教会」という概念がある']));
  await expect(page.locator("#lookupWord")).toHaveText("市場");
  await expect(page.locator("#subtitles")).toContainText("市場");
});

test("Discover shares length settings, favors conversations, and ignores stale topic responses", async ({ page }) => {
  let releaseOld: (() => void) | undefined;
  const requests: URL[] = [];
  await page.route("**/api/desktop/search?**", async route => {
    const url = new URL(route.request().url()); requests.push(url);
    if (url.searchParams.get("query") === "ポッドキャスト 雑談") {
      await new Promise<void>(resolve => { releaseOld = resolve; });
      await route.fulfill({ json: { status: "ready", items: [{ id: "oldoldoldol", title: "Old podcast", duration: 4000, language: "ja" }] } });
      return;
    }
    await route.fulfill({ json: { status: "ready", items: [
      { id: "aaaaaaaaaaa", title: "文化の対談", duration: 2400, language: "ja" },
      { id: "bbbbbbbbbbb", title: "短い会話", duration: 600, language: "ja" },
      { id: "ccccccccccc", title: "English interview", duration: 4000, language: "en" },
      { id: "ddddddddddd", title: "作業用BGM", duration: 7000, language: "ja" },
      { id: "eeeeeeeeeee", title: "Japanese Short", duration: 2400, language: "ja", isShort: true },
    ] } });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.locator("#panelBody").getByLabel("Minimum video length", { exact: true }).selectOption("30");
  await page.locator("#closePanel").click();
  await page.getByRole("button", { name: "Discover", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Discover", exact: true })).toBeVisible();
  await expect(page.locator("#discoveryLength")).toHaveValue("30");
  await expect(page.locator(".searchVideo")).toHaveCount(1);
  await expect(page.locator(".searchVideo")).toContainText("文化の対談");
  await page.screenshot({ path: "work/discovery-preview.png", fullPage: true });
  expect(requests.at(-1)?.searchParams.get("conversation")).toBe("true");
  expect(requests.at(-1)?.searchParams.get("minimumMinutes")).toBe("30");
  await page.locator("#discoveryLength").selectOption("0");
  await expect(page.locator(".searchVideo")).toHaveCount(2);
  await expect(page.getByRole("checkbox", { name: "Conversation first" })).toHaveCount(0);
  await page.getByRole("button", { name: "Podcasts & radio", exact: true }).click();
  await expect.poll(() => Boolean(releaseOld)).toBe(true);
  await page.getByRole("button", { name: "People & interviews", exact: true }).click();
  await expect(page.locator(".searchSummary h2")).toHaveText("People & interviews");
  releaseOld!();
  await expect(page.locator("#discoveryBody")).not.toContainText("Old podcast");
  await page.getByRole("button", { name: "Watch", exact: true }).click();
  await expect(page.locator("#watchPage")).toBeVisible();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.locator("#panelBody").getByLabel("Minimum video length", { exact: true })).toHaveValue("0");
  await expect(page.locator("#panelBody").getByLabel("Conversation first", { exact: true })).toHaveCount(0);
  await page.reload();
  await page.getByRole("button", { name: "Discover", exact: true }).click();
  await expect(page.locator("#discoveryBody").getByLabel("Conversation first", { exact: true })).toHaveCount(0);
});

test("more discovery results retain the first page and use the same filters", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 400 });
  await page.route("**/api/desktop/search?**", route => {
    const params = new URL(route.request().url()).searchParams;
    const second = params.get("page") === "2";
    return route.fulfill({json:{status:"ready",hasMore:!second,items:[{id:second?"bbbbbbbbbbb":"aaaaaaaaaaa",title:second?"Second interview":"First interview",duration:3600,language:"ja"}]}});
  });
  await page.goto("/"); await page.locator("#discoverButton").click();
  await page.getByRole("button", {name:"Find more videos",exact:true}).click();
  await expect(page.locator(".searchVideo")).toHaveCount(2);
  await expect(page.getByRole("button", {name:"Find more videos",exact:true})).toBeHidden();
});

test("speech progress is measured and trackpad commands use subtitle boundaries in fullscreen", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => (window as any).eval(`speechProgress({status:'processing',phase:'loading'});`));
  await expect(page.locator("#speechBar")).not.toHaveAttribute("value");
  await page.evaluate(() => (window as any).eval(`speechProgress({status:'processing',phase:'recognizing',duration:60,processedSeconds:15});youtube={getCurrentTime:()=>7,getPlayerState:()=>2,seekTo:t=>window.__seek=t};cues=[{start:0,end:4,text:'一'},{start:5,end:9,text:'二'},{start:10,end:14,text:'三'}];`));
  await expect(page.locator("#speechPercent")).toHaveText("25%");
  await page.locator("#fullscreen").click();
  await page.evaluate(() => (window as any).immersedTrackpad(1));
  await expect.poll(() => page.evaluate(() => (window as any).__seek)).toBeCloseTo(10.015);
  await page.evaluate(() => (window as any).eval(`speechProgress({status:'ready'});`));
  await page.locator("#exitVideoFullscreen").click();
  await expect(page.locator("#speechProgress")).toBeHidden();
});

test("glass icon navigation and recent words persist explicit learning progress", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button",{name:"Words",exact:true}).locator("svg")).toBeVisible();
  await page.evaluate(() => (window as any).eval(`openLookup({text:'政治',lemma:'政治',reading:'せいじ',grammar:[]},true);`));
  await expect(page.locator("#definitions")).toContainText(/Politik|politic|government/i);
  await page.locator("#closeLookup").click();
  await page.getByRole("button",{name:"Words",exact:true}).click();
  await expect(page.locator(".recentWord")).toContainText("政治");
  await page.getByRole("button",{name:"Save 政治",exact:true}).click();
  await expect(page.locator(".savedWord")).toHaveCount(1);
  await page.getByRole("button",{name:"Mark 政治 known",exact:true}).click();
  await expect(page.locator(".wordProgress")).toContainText("Marked known");
  await expect(page.getByRole("progressbar",{name:"Next vocabulary milestone"})).toHaveAttribute("value","1");
  await page.reload();
  await page.getByRole("button",{name:"Words",exact:true}).click();
  await expect(page.locator(".recentWord")).toContainText("政治");
  await expect(page.locator(".wordState")).toHaveText("Known");
  await page.screenshot({path:"work/glass-words-preview.png"});
  await page.getByRole("button",{name:"Remove 政治",exact:true}).click();
  await expect(page.locator(".savedWord")).toHaveCount(0);
  await expect(page.locator(".recentWord")).toHaveCount(1);
});

test("fullscreen fades controls while subtitle lookup stays interactive",async({page})=>{
 await page.goto('/');
 await page.evaluate(()=>(window as any).eval(`youtube={getCurrentTime:()=>.2,getPlayerState:()=>2,pauseVideo:()=>{}};cues=[{start:0,end:5,text:'政治です。'}];cueIndex=-1;renderCue();`));
 await expect(page.getByRole('button',{name:'Look up 政治',exact:true})).toBeVisible();
 await page.locator('#fullscreen').click();
 await expect(page.locator('#video .controls')).toHaveCSS('opacity','0',{timeout:6000});
 await page.getByRole('button',{name:'Look up 政治',exact:true}).hover();
 await expect(page.locator('#lookup')).toHaveClass(/show/);
 await expect(page.locator('#definitions')).toContainText(/Politik|politic|government/i);
 await expect(page.locator('#video .controls')).toHaveCSS('opacity','0',{timeout:6000});
 await expect(page.locator('#saveWord')).toBeVisible();
 await page.locator('#closeLookup').click();
 await page.locator('#fullscreenWake').hover({position:{x:10,y:10}});
 await expect(page.locator('#video .controls')).toHaveCSS('opacity','1');
 await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
 await expect(page.locator('.studyCard .controls')).toHaveCSS('opacity','1');
});
test("Discover automatically shows Japanese matches when YouTube omits audio metadata", async ({ page }) => {
  await page.route("**/api/desktop/search?**", route => route.fulfill({ json: { status: "ready", items: [
    { id: "aaaaaaaaaaa", title: "読書についての対談", duration: 3600, language: null },
    { id: "bbbbbbbbbbb", title: "英語のインタビュー", duration: 3600, language: "en" },
  ] }}));
  await page.goto("/");
  await page.locator("#discoverButton").click();
  await expect(page.locator(".searchVideo")).toHaveCount(1);
  await expect(page.locator(".searchVideo")).toContainText("読書についての対談");
  await expect(page.locator("#discoveryBody")).not.toContainText(/unverified/i);
  await expect(page.getByRole("checkbox", { name: "Native audience" })).toHaveCount(0);
  await page.locator("#settingsButton").click();
  await expect(page.getByRole("checkbox", { name: "Native audience" })).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: "Original Japanese only" })).toBeChecked();
});

test('returning to a paused preparation requires an explicit resume',async({page})=>{
 let posts=0,gets=0;
 await page.route('**/api/desktop/transcribe?**',route=>{
  if(route.request().method()==='POST'){posts++;return route.fulfill({json:{status:'queued'}});}
  gets++;
  return route.fulfill({json:gets===1?{status:'paused'}:{status:'ready',cues:[{start:0,end:4,text:'日本語です。'}]}});
 });
 await page.goto('/');
 await page.evaluate(()=>(window as any).eval(`source={type:'youtube',id:'aaaaaaaaaaa',title:'話'};youtube={getCurrentTime:()=>.2,getPlayerState:()=>2};beginTranscript();`));
 const resume = page.getByRole('button', { name: 'Resume subtitles' });
 await expect(resume).toBeVisible();
 expect(posts).toBe(1);
 await resume.click();
 await expect.poll(() => page.evaluate(() => window.eval('cues.length'))).toBe(1);
 expect(posts).toBe(2);
});

test('clicking a subtitle word never pins hover lookup and leaving resumes owned playback',async({page})=>{
 await page.goto('/');
 await page.evaluate(()=>(window as any).eval(`window.__state=1;youtube={getCurrentTime:()=>.3,getPlayerState:()=>window.__state,pauseVideo:()=>{window.__state=2},playVideo:()=>{window.__state=1}};cues=[{start:0,end:4,text:'政治について話します。'}];cueIndex=-1;renderCue();`));
 await page.getByRole('button',{name:'Look up 政治',exact:true}).click();
 await expect(page.locator('#lookup')).toHaveClass(/show/);
 await page.evaluate(()=>(window as any).eval(`cues=[{start:0,end:4,text:'政治について話しますね。'}];cueIndex=-1;renderCue();`));
 await expect(page.getByRole('button',{name:'Look up 政治',exact:true})).toBeVisible();
 await page.locator('#lookup').hover();
 await expect(page.locator('#lookup')).toHaveClass(/show/);
 await page.mouse.move(10,85);
 await expect(page.locator('#lookup')).not.toHaveClass(/show/);
 await expect.poll(()=>page.evaluate(()=>(window as any).__state)).toBe(1);
});
test('lookup closes on pointer leaving the web document without starting a manually paused video',async({page})=>{
 await page.goto('/');
 await page.evaluate(()=>(window as any).eval(`window.__plays=0;youtube={getCurrentTime:()=>.3,getPlayerState:()=>2,pauseVideo:()=>{},playVideo:()=>window.__plays++};cues=[{start:0,end:4,text:'政治です。'}];cueIndex=-1;renderCue();`));
 await page.getByRole('button',{name:'Look up 政治',exact:true}).hover();
 await expect(page.locator('#lookup')).toHaveClass(/show/);
 await page.evaluate(()=>document.documentElement.dispatchEvent(new MouseEvent('mouseleave')));
 await expect(page.locator('#lookup')).not.toHaveClass(/show/);
 expect(await page.evaluate(()=>(window as any).__plays)).toBe(0);
});
test('Mac reading view keeps 読者 together across the reported timed boundary',async({page})=>{
 await page.goto('/');
 await page.evaluate(()=>(window as any).eval(`youtube={getCurrentTime:()=>294,getPlayerState:()=>2,pauseVideo:()=>{}};cues=[{start:286.405,end:293.785,text:'例えば書籍であれば内容を通じて著者と読'},{start:293.785,end:296.525,text:'者と間の会話になるんですよね'}];cueIndex=-1;renderCue();`));
 await expect(page.getByRole('button',{name:'Look up 読者',exact:true})).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>(window as any).eval('cues.length'))).toBe(1);
});

test('hover resumes a playing YouTube video that was buffering at lookup entry',async({page})=>{
 await page.goto('/');
 await page.evaluate(()=>(window as any).eval(`window.__state=3;youtube={getCurrentTime:()=>.2,getPlayerState:()=>window.__state,pauseVideo:()=>{window.__state=2;handleYouTubeState({data:2})},playVideo:()=>{window.__state=1;handleYouTubeState({data:1})}};handleYouTubeState({data:1});handleYouTubeState({data:3});cues=[{start:0,end:4,text:'政治です。'}];cueIndex=-1;renderCue();`));
 await page.getByRole('button',{name:'Look up 政治',exact:true}).hover();
 await expect(page.locator('#lookup')).toHaveClass(/show/);
 await page.locator('#query').focus();
 await expect(page.locator('#lookup')).not.toHaveClass(/show/);
 await expect.poll(()=>page.evaluate(()=>(window as any).__state)).toBe(1);
});

test('multi-fragment words read naturally without inserted token spaces',async({page})=>{
 await page.goto('/');
 await page.evaluate(()=>(window as any).eval(`youtube={getCurrentTime:()=>1.5,getPlayerState:()=>2,pauseVideo:()=>{}};cues=[{start:0,end:1,text:'コミュ'},{start:1,end:2,text:'ニ'},{start:2,end:3,text:'ケーションについて話します。'}];cueIndex=-1;renderCue();`));
 await expect(page.getByRole('button',{name:'Look up コミュニケーション',exact:true})).toBeVisible();
 const text=await page.locator('.line').evaluate(node=>{const copy=node.cloneNode(true) as HTMLElement;copy.querySelectorAll('rt').forEach(x=>x.remove());return copy.textContent;});
 expect(text).toBe('コミュニケーションについて話します。');
 await page.screenshot({path:'work/japanese-spacing-preview.png'});
 await page.getByRole('button',{name:'Look up コミュニケーション',exact:true}).hover();
 await expect(page.locator('#lookup')).toHaveClass(/show/);
});
test('lower-confidence screen text needs three matching observations and failed checks can retry',async({page})=>{
 await page.goto('/');
 await page.evaluate(()=>(window as any).eval(`youtube={getCurrentTime:()=>222.2,getPlayerState:()=>2,pauseVideo:()=>{}};source={type:'youtube',id:'lGTvO8sdj4E'};cues=[{start:221.5,end:224.52,text:'スループを国為発用っていう本とかで'}];cueIndex=-1;renderCue();window.__key=requestGeneration+':'+screenCaptionKey(cues[0]);screenFrames.set(window.__key,{cue:cues[0],original:cues[0].text,attempts:1,sequence:1,responses:0,confirmations:0,pending:true});`));
 for(let i=0;i<2;i++)await page.evaluate(()=>(window as any).immersedVideoText((window as any).__key,['それこそ『ルポ 国威発揚』という本で'],1,false,.5,3));
 expect(await page.evaluate(()=>(window as any).eval('cues[0].screenVerified || false'))).toBe(false);
 expect(await page.evaluate(()=>(window as any).eval('screenFrames.get(window.__key).pending'))).toBe(true);
 await page.evaluate(()=>(window as any).immersedVideoText((window as any).__key,['それこそ『ルポ 国威発揚』という本で'],1,false,.5,3));
 await expect.poll(()=>page.evaluate(()=>(window as any).eval('cues[0].text'))).toBe('それこそ『ルポ 国威発揚』という本で');
 expect(await page.evaluate(()=>(window as any).eval('cues[0].asrText'))).toBe('スループを国為発用っていう本とかで');
});
test('unmatched OCR attempts and a busy scanner do not permanently exhaust caption checks',async({page})=>{
 await page.goto('/');
 await page.evaluate(()=>(window as any).eval(`source={type:'youtube',id:'lGTvO8sdj4E'};cues=[{start:0,end:4,text:'日本語の文章を読んでいます'}];window.__key=requestGeneration+':'+screenCaptionKey(cues[0]);screenFrames.set(window.__key,{cue:cues[0],original:cues[0].text,attempts:1,sequence:1,responses:0,confirmations:0,pending:true});`));
 for(let i=0;i<2;i++)await page.evaluate(()=>(window as any).immersedVideoText((window as any).__key,[],1));
 expect(await page.evaluate(()=>(window as any).eval('!!screenFrames.get(window.__key).complete'))).toBe(false);
 expect(await page.evaluate(()=>(window as any).eval('screenFrames.get(window.__key).pending'))).toBe(false);
 await page.evaluate(()=>(window as any).eval('screenFrames.get(window.__key).sequence=2;screenFrames.get(window.__key).attempts=2;'));
 await page.evaluate(()=>(window as any).immersedVideoText((window as any).__key,[],2,true));
 expect(await page.evaluate(()=>(window as any).eval('screenFrames.get(window.__key).attempts'))).toBe(1);
 await page.evaluate(()=>(window as any).immersedVideoText((window as any).__key,['日本語の文章を読んでいます'],1));
 expect(await page.evaluate(()=>(window as any).eval('screenFrames.get(window.__key).confirmations'))).toBe(0);
});

test('Japanese quotes stay attached to words without changing subtitle text',async({page})=>{
 await page.goto('/');
 await page.evaluate(()=>(window as any).eval(`youtube={getCurrentTime:()=>.2,getPlayerState:()=>2,pauseVideo:()=>{}};cues=[{start:0,end:4,text:'それこそ『ルポ 国威発揚』という本で'}];cueIndex=-1;renderCue();`));
 await expect(page.getByRole('button',{name:'Look up 国威発揚',exact:true})).toBeVisible();
 const unit=page.locator('.wordUnit').filter({has:page.getByRole('button',{name:'Look up 国威発揚',exact:true})});
 await expect(unit).toContainText('』');
 const text=await page.locator('.line').evaluate(node=>{const copy=node.cloneNode(true) as HTMLElement;copy.querySelectorAll('rt').forEach(x=>x.remove());return copy.textContent;});
 expect(text).toBe('それこそ『ルポ 国威発揚』という本で');
 await page.screenshot({path:'work/japanese-quotes-preview.png'});
});


test('original local subtitles ignore generated-word joins and retain their authored boundaries', async ({page}) => {
 let reflows=0;
 const original=[{start:0,end:1,text:'読'},{start:1,end:2,text:'者について話します。'}];
 await page.route('**/api/desktop/local-transcript?*',route=>route.fulfill({json:{status:'ready',source:'human',cues:original}}));
 await page.route('**/api/immersion/reflow',route=>{reflows++;return route.fulfill({json:{cues:[{start:0,end:2,text:'読者について話します。'}]}});});
 await page.goto('/');
 await page.evaluate(async cues=>(window as any).eval(`(async()=>{
  youtube={getCurrentTime:()=>0.5,getPlayerState:()=>2,pauseVideo:()=>{}};
  source={type:'local',id:'original-test',duration:2};
  readingJoins.set(ImmersedReadingCues.groupKey(${JSON.stringify(cues)}),true);
  await beginTranscript();
 })()`),original);
 await expect.poll(()=>page.locator('.line').evaluate(node=>{const copy=node.cloneNode(true) as HTMLElement;copy.querySelectorAll('rt').forEach(rt=>rt.remove());return copy.textContent;})).toBe('読');
 expect(await page.evaluate(()=>(window as any).eval('cues'))).toEqual(original);
 expect(reflows).toBe(0);
 expect(await page.evaluate(()=>(window as any).eval(`(()=>{
  source.duration=54000;localMedia={currentTime:61,duration:54000,readyState:4,paused:true,playbackRate:1,pause:()=>{}};
  localWindow=0;progressWrite=Date.now();const before=requestGeneration;playbackChanged();return requestGeneration===before;
 })()`))).toBe(true);
 await page.getByRole('button',{name:'Settings',exact:true}).click();
 await expect(page.getByRole('button',{name:'Compare speech models',exact:true})).toHaveCount(0);
 await page.evaluate(()=>(window as any).eval('compareTranscript()'));
 await expect(page.locator('#panelTitle')).toHaveText('Settings');
 await page.screenshot({path:'/tmp/immersed-original-settings-wide.png'});
 await page.setViewportSize({width:480,height:900});
 await page.screenshot({path:'/tmp/immersed-original-settings-narrow.png'});
});

test("Netflix lookup remains inside a short, narrow study viewport", async ({ page }) => {
  await page.setViewportSize({ width: 420, height: 322 });
  await page.goto("/");
  await page.evaluate(() => window.eval(`
    netflix = { paused: true, time: 1, visibleObserved: true, visibleIndex: 0 };
    const cue = { start: 0, end: 2, text: '語' };
    cues = [cue]; netflix.visibleCue = cue;
    analysisCache.set('語', [{word:true,text:'語',lemma:'語',reading:'ご',start:0,end:1}]);
    dictionaryCache.set('語:ご::', {data:[]});
    window.immersedNetflixFullscreen(true);
    renderCue();
  `));
  const word = page.getByRole("button", { name: "Look up 語", exact: true });
  await word.hover();
  await expect(page.locator("#lookup")).toHaveClass(/show/);
  const card = (await page.locator("#lookup").boundingBox())!;
  expect(card.x).toBeGreaterThanOrEqual(11);
  expect(card.y).toBeGreaterThanOrEqual(11);
  expect(card.x + card.width).toBeLessThanOrEqual(409);
  expect(card.y + card.height).toBeLessThanOrEqual(311);
  await page.locator("#closeLookup").hover();
  await expect(page.locator("#lookup")).toHaveClass(/show/);
});

test("Discovery fills an underfilled viewport and keeps source filters in Settings", async ({ page }) => {
  const pages = new Map<number, Set<string>>();
  await page.route("**/api/desktop/search?**", route => {
    const params = new URL(route.request().url()).searchParams;
    const pageNumber = Number(params.get("page"));
    if (!pages.has(pageNumber)) pages.set(pageNumber, new Set());
    pages.get(pageNumber)!.add(params.get("query")!);
    const items = [{ id: "aaaaaaaaaaa", title: "日本語の対談", duration: 1800, language: "ja" }];
    if (pageNumber === 2) items.push({ ...items[0], id: "bbbbbbbbbbb", title: "読書の会話" });
    return route.fulfill({ json: { status: "ready", items, hasMore: pageNumber === 1 } });
  });
  await page.goto("/");
  await page.locator("#discoverButton").click();
  await expect(page.locator(".searchVideo")).toHaveCount(2);
  expect([...pages.keys()]).toEqual([1, 2]);
  expect(pages.get(1)!.size).toBeGreaterThan(1);
  expect(pages.get(2)).toEqual(pages.get(1));
  await expect(page.locator("#discoveryBody").getByLabel("Hide Shorts")).toHaveCount(0);
  await page.locator("#settingsButton").click();
  await expect(page.getByLabel("Hide Shorts", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Original Japanese only", { exact: true })).toBeVisible();
});

test("saved words preview an Anki field mapping before sending", async ({ page }) => {
  const requests: { action: string; fields: Record<string, string> }[] = [];
  await page.addInitScript(() => localStorage.setItem("immersed.savedWords", JSON.stringify([
    { key: "語:ご", word: "語", reading: "ご", meaning: "word & language", sentence: "日本語の語を読む。", url: "", time: 0 },
  ])));
  await page.route("**/api/desktop/anki?**", async route => {
    if (route.request().method() === "POST") {
      requests.push(route.request().postDataJSON());
      return route.fulfill({ json: { status: requests.length === 1 ? "ready" : "added" } });
    }
    const model = new URL(route.request().url()).searchParams.get("model");
    return route.fulfill({ json: model ? { fields: ["Front", "Back"] } :
      { ankiVersion: "26.09.4", decks: [{ id: "1", name: "Default" }], models: [{ id: "2", name: "Basic" }] } });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Words", exact: true }).click();
  await page.getByRole("button", { name: "Send to Anki", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Front", exact: true })).toHaveValue("Expression");
  await expect(page.getByRole("button", { name: "Add to Anki", exact: true })).toBeHidden();
  await page.getByRole("button", { name: "Preview note", exact: true }).click();
  await expect(page.getByText("Ready to add. Review the fields below.")).toBeVisible();
  await page.getByRole("button", { name: "Add to Anki", exact: true }).click();
  await expect(page.getByText("Note added to Anki.")).toBeVisible();
  expect(requests.map(item => item.action)).toEqual(["preview", "add"]);
  expect(requests[1].fields).toEqual({ Front: "語", Back: "ご\nword & language\n日本語の語を読む。" });
});

test("Subscriptions lists the connected channels and loads the next page", async ({ page }) => {
  await page.route("**/api/desktop/youtube-account?*", route => route.fulfill({ json: { configured: true, connected: true } }));
  await page.route("**/api/desktop/youtube-subscriptions?*", route => {
    const next = new URL(route.request().url()).searchParams.has("cursor");
    return route.fulfill({ json: { items: [{ id: "UC" + (next ? "b" : "a").repeat(22), title: next ? "Second channel" : "First channel" }], cursor: next ? null : "next" } });
  });
  await page.route("**/api/desktop/search?*", route => route.fulfill({ json: { items: [], status: "ready", hasMore: false } }));
  await page.goto("/");
  await page.getByRole("button", { name: "Discover", exact: true }).click();
  await page.getByRole("button", { name: "Subscriptions", exact: true }).click();
  await expect(page.getByRole("link", { name: "First channel" })).toBeVisible();
  await page.getByRole("button", { name: "Load more subscriptions" }).click();
  await expect(page.getByRole("link", { name: "Second channel" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Load more subscriptions" })).toBeHidden();
});

test("the Mac sign-in button opens Google in one step", async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).accountMessages = [];
    (window as any).webkit = { messageHandlers: { immersed: { postMessage: (payload: unknown) => (window as any).accountMessages.push(payload) } } };
  });
  const url = "https://accounts.google.com/o/oauth2/v2/auth?state=test";
  await page.route("**/api/desktop/youtube-account?*", route => route.fulfill({
    json: route.request().method() === "POST" ? { url } : { configured: true, connected: false },
  }));
  await page.route("**/api/desktop/search?*", route => route.fulfill({ json: { items: [], status: "ready", hasMore: false } }));
  await page.goto("/");
  await page.getByRole("button", { name: "Discover", exact: true }).click();
  await page.getByRole("button", { name: "Subscriptions", exact: true }).click();
  await page.getByRole("button", { name: "Sign in with Google" }).click();
  await expect.poll(() => page.evaluate(() => (window as any).accountMessages.find((m: any) => m.action === "openYouTubeSignIn"))).toEqual({ action: "openYouTubeSignIn", url });
  await expect(page.getByRole("link", { name: "Continue in browser" })).toHaveCount(0);
});

test("Subscriptions offers one browser action when no client is configured", async ({ page }) => {
  await page.route("**/api/desktop/youtube-account?*", route => route.fulfill({
    json: { configured: false, connected: false },
  }));
  await page.route("**/api/desktop/search?*", route => route.fulfill({ json: { items: [], status: "ready", hasMore: false } }));
  await page.goto("/");
  await page.getByRole("button", { name: "Discover", exact: true }).click();
  await page.getByRole("button", { name: "Subscriptions", exact: true }).click();
  const panel = page.locator("#discoveryBody");
  await expect(panel.getByRole("link", { name: "Open my YouTube subscriptions" }))
    .toHaveAttribute("href", "https://www.youtube.com/feed/subscriptions");
  await expect(panel.getByRole("button")).toHaveCount(0);
  await expect(panel.locator("input")).toHaveCount(0);
});

test("find in subtitles works from the study pane and skips to the selected Japanese line", async ({ page }) => {
  await page.route("**/api/immersion/analyze?**", route => route.fulfill({ json: { tokens: [] } }));
  await page.route("**/api/immersion/reflow?**", route => route.fulfill({ json: { cues: [] } }));
  await page.goto("/");
  const find = page.getByRole("button", { name: "Find in subtitles" });
  await expect(find).toBeDisabled();
  await page.evaluate(() => window.eval(`
    source = { type: 'youtube', id: 'aaaaaaaaaaa' };
    window.__time = .2;
    window.__state = 1;
    youtube = {
      getCurrentTime: () => window.__time,
      getPlayerState: () => window.__state,
      pauseVideo: () => { window.__state = 2; },
      seekTo: time => { window.__time = time; }
    };
    cues = [
      { start: 0, end: 2, text: '最初の字幕' },
      { start: 65, end: 68, text: '図書 館で会いましょう。' }
    ];
    renderCue();
  `));
  await expect(find).toBeEnabled();
  await find.focus();
  await page.keyboard.press("/");
  const dialog = page.getByRole("dialog");
  const query = dialog.getByRole("searchbox", { name: "Search available subtitles" });
  await expect(query).toBeFocused();
  await query.fill("見つからない");
  await expect(dialog.getByRole("status")).toHaveText("No matching subtitles");
  await query.fill("図書館");
  await expect(dialog.getByRole("status")).toHaveText("1 match");
  await expect(dialog.getByRole("button", { name: /1:05.*図書/ })).toBeVisible();
  await query.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(page.locator("#subtitles")).toHaveText("図書 館で会いましょう。");
  expect(await page.evaluate(() => window.eval("window.__time"))).toBeCloseTo(65.015);
  expect(await page.evaluate(() => window.eval("window.__state"))).toBe(2);
});

test('closing a definition preserves the current word until a confirmed caption change arrives', async ({ page }) => {
  await page.route('**/api/desktop/levels', route => route.fulfill({json:{}}));
  await page.goto('/');
  const result = await page.evaluate(async () => window.eval(`(async () => {
    const cue = {start: 0, end: 2, text: '猫'};
    youtube = {getCurrentTime: () => .25, getPlayerState: () => 2, pauseVideo() {}};
    transcriptKind = 'human';
    cues = [cue];
    analysisCache.set('猫', [{word:true, text:'猫', lemma:'猫', start:0, end:1}]);
    await renderCue(.25);
    const word = document.querySelector('#subtitles .word');
    const original = cues;
    selected = wordTokens.get(word);
    lookupAnchor = word;
    closeLookup(false);
    await renderCue(.25);
    const stable = original === cues && word === document.querySelector('#subtitles .word');
    transcriptKind = 'generated';
    const second = {start:2,end:4,text:'語'};
    cues.push(second);
    readingJoins.set(ImmersedReadingCues.groupKey(cues), true);
    readingJoinsDeferred = true;
    closeLookup(false);
    return {stable, text:cues[0].text, count:cues.length};
  })()`));
  expect(result).toEqual({stable:true, text:'猫語', count:1});
});

test('a screen correction already in flight waits for the reader to dismiss the definition', async ({page}) => {
  let allowResponse!: () => void;
  const hold = new Promise<void>(resolve => { allowResponse = resolve; });
  await page.route('**/api/immersion/screen-caption?*', async route => {
    await hold;
    await route.fulfill({json:{match:{text:'犬'}}});
  });
  await page.goto('/');
  const pending = page.waitForRequest('**/api/immersion/screen-caption?*');
  await page.evaluate(() => window.eval(`
    youtube={getCurrentTime:()=>.25,getPlayerState:()=>2,pauseVideo(){}};
    source={type:'youtube',id:'original'};
    cues=[{start:0,end:4,text:'猫'}];
    analysisCache.set('猫',[{word:true,text:'猫',lemma:'猫',start:0,end:1}]);
    const frameKey=requestGeneration+':'+screenCaptionKey(cues[0]);
    screenFrames.set(frameKey,{cue:cues[0],original:'猫',text:'犬',confirmations:1});
    void renderCue(.25);
    window.pendingFrame=window.immersedVideoText(frameKey,['犬']);
    void 0;
  `));
  await pending;
  try {
    const word = page.getByRole('button',{name:'Look up 猫',exact:true});
    await word.focus();
    await word.press('Enter');
    await expect(page.locator('#lookupWord')).toHaveText('猫');
  } finally { allowResponse(); }
  await page.evaluate(() => (window as any).pendingFrame);
  await expect(page.locator('#subtitles')).toContainText('猫');
  await page.keyboard.press('Escape');
  await expect(page.locator('#subtitles')).toContainText('犬');
});
