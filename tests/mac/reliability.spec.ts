import { test, expect } from "@playwright/test";

test("a hidden study window stops polling and visibility does not resume paused speech", async ({ page }) => {
  let reads = 0, writes = 0, paused = false;
  await page.route("**/api/desktop/transcribe?*", route => {
    if (route.request().method() === "POST") writes++;
    else reads++;
    return route.fulfill({ json: {
      status: paused ? "paused" : "processing", stage: "Recognizing speech",
      message: paused ? "Subtitle preparation paused." : undefined,
    } });
  });
  await page.goto("/");
  await page.evaluate(() => window.eval('source={type:"youtube",id:"AAAAAAAAAAA"};beginTranscript()'));
  await expect.poll(() => reads).toBeGreaterThan(0);
  await page.evaluate(() => window.eval('immersedWindowVisibility(false)'));
  const before = reads;
  await page.waitForTimeout(1250);
  expect(reads).toBe(before);
  paused = true;
  await page.evaluate(() => window.eval('immersedWindowVisibility(true)'));
  await expect(page.getByRole("button", { name: "Resume subtitles" })).toBeVisible();
  expect(writes).toBe(1);
  await page.getByRole("button", { name: "Resume subtitles" }).click();
  await expect.poll(() => writes).toBe(2);
});

test("a subtitle rate limit retries generation automatically with bounded delay", async ({ page }) => {
  await page.clock.install();
  let attempts = 0;
  await page.route("**/api/desktop/transcribe?*", route => {
    if (route.request().method() === "POST") attempts++;
    if (attempts === 1) return route.fulfill({ json: {
      status: "unavailable", code: "youtube_rate_limited", canRetry: true,
      retryAt: Date.now() + 1000, message: "YouTube is limiting requests.",
    } });
    return route.fulfill({ json: {
      status: "ready", source: "generated", cues: [{ start: 0, end: 4, text: "字幕を自動生成しました。" }],
    } });
  });
  await page.goto("/");
  await page.evaluate(() => window.eval('source={type:"youtube",id:"AAAAAAAAAAA"};beginTranscript()'));
  await expect(page.locator("#status")).toHaveText("YouTube is limiting requests. Subtitles will retry automatically.");
  await expect(page.getByRole("button", { name: "Retry subtitles" })).toBeHidden();
  await page.clock.fastForward(60_000);
  await expect.poll(() => attempts).toBe(2);
  await expect(page.locator("#subtitles")).toContainText("字幕を自動生成しました。");
  await expect(page.locator("#status")).toHaveText("");
});

test("superseding a transcript request drops a delayed failure from the old video", async ({ page }) => {
  let receivedOld: () => void;
  let finishOld: () => void;
  const pendingOld = new Promise<void>(resolve => receivedOld = resolve);
  const delayedOld = new Promise<void>(resolve => finishOld = resolve);
  await page.route("**/api/desktop/transcribe?*", async route => {
    if (route.request().method() === "POST" || !route.request().url().includes("AAAAAAAAAAA")) {
      await route.fulfill({ json: { status: "ready" } });
      return;
    }
    receivedOld();
    await delayedOld;
    await route.fulfill({ status: 503, json: { error: "Obsolete failure" } }).catch(() => {});
  });
  await page.goto("/");
  await page.evaluate(() => window.eval('source={type:"youtube",id:"AAAAAAAAAAA"};beginTranscript()'));
  await pendingOld;
  await page.evaluate(() => window.eval('stopMedia();source={type:"youtube",id:"BBBBBBBBBBB"};beginTranscript()'));
  finishOld();
  await expect(page.locator("#status")).toHaveText("");
  await expect(page.getByRole("button", { name: "Retry subtitles" })).toBeHidden();
});

test("app update settings expose the direct release independently of Kotoba Atlas", async ({ page }) => {
  let checks = 0;
  await page.route("**/api/desktop/app-update?*", route => {
    const manual = route.request().url().includes("action=check");
    if (manual) checks++;
    return route.fulfill({ json: {
      version: "0.22.13", channel: "direct", supported: true, auto: false,
      status: manual ? "checked" : "idle", latest: manual ? "0.22.14" : null,
      available: manual, url: "https://github.com/Somamill/immersed-community/releases/tag/v0.22.14",
    } });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByText("Installed version: 0.22.13")).toBeVisible();
  await expect(page.getByLabel("Automatically check for app updates")).not.toBeChecked();
  expect(checks).toBe(0);
  await page.getByRole("button", { name: "Check for Updates", exact: true }).click();
  await expect(page.getByRole("link", { name: "View Mac release" })).toHaveAttribute(
    "href", "https://github.com/Somamill/immersed-community/releases/tag/v0.22.14",
  );
  await expect(page.getByRole("heading", { name: "Kotoba Atlas" })).toBeVisible();
  expect(checks).toBe(1);
});

test("ABEMA official links and local caption import while provider throttles", async ({ page }) => {
  let searches=0;
  await page.route("**/api/desktop/search?*",route=>{searches++;return route.fulfill({json:[]});});
  await page.route("**/api/desktop/video-info?*",route=>route.fulfill({status:429,json:{error:"Provider cooldown",code:"youtube_rate_limited"}}));
  await page.route("**/api/desktop/transcribe?*",route=>route.fulfill({json:{status:"unavailable",code:"youtube_rate_limited",retryAt:Date.now()+60000,canRetry:true}}));
  await page.route("**/api/desktop/transcript-import?*",route=>route.fulfill({json:{status:"ready",source:"human",imported:true,cues:[{start:0,end:3,text:"今日は晴れです。"}]}}));
  await page.route("https://www.youtube.com/**",route=>route.abort());
  await page.goto("/");
  await page.locator("#query").fill("https://abema.tv/now-on-air/abema-news?ref=example");
  await page.locator("#query").press("Enter");
  await expect(page.getByRole("heading",{name:"ABEMA Live TV"})).toBeVisible();
  await expect(page.getByRole("button",{name:"Selected page"})).toHaveAttribute("aria-pressed","true");
  expect(searches).toBe(0);
  await page.locator("#query").fill("https://www.youtube.com/watch?v=aaaaaaaaaaa");
  await page.locator("#query").press("Enter");
  await expect(page.getByRole("button",{name:"Import subtitles"})).toBeVisible();
  await page.locator("#subtitleFile").setInputFiles({name:"sample.srt",mimeType:"text/plain",buffer:Buffer.from("1\n00:00:00,000 --> 00:00:03,000\n今日は晴れです。")});
  await expect(page.locator("#status")).toHaveText(/Using your imported subtitles|local dictionary is unavailable/i);
});

test("ABEMA opens and closes the inline native player from its own tab", async ({ page }) => {
  await page.addInitScript(() => {
    const messages: unknown[] = [];
    Object.defineProperty(window, "webkit", {
      value: { messageHandlers: { immersed: { postMessage: (message: unknown) => messages.push(message) } } },
      configurable: true,
    });
    Object.defineProperty(window, "abemaTestMessages", { value: messages });
  });
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Navigation", exact: true });
  const abema = nav.getByRole("button", { name: "ABEMA", exact: true });
  await abema.click();
  await expect(abema).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#discovery")).toBeHidden();
  await expect(page.locator("#abemaPlayer")).toBeVisible();
  await page.getByRole("button", { name: "Program schedule" }).click();
  await page.locator("#query").fill("https://abema.tv/video/episode/19-174_s1_p1?ref=example");
  await page.locator("#query").press("Enter");
  await expect(page.getByRole("button", { name: "Selected page" })).toHaveAttribute("aria-pressed", "true");
  await nav.getByRole("button", { name: "Watch", exact: true }).click();
  await expect(abema).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#watchPage")).toBeVisible();
  const messages = await page.evaluate(() => (window as unknown as {
    abemaTestMessages: { action: string; url?: string; height?: number }[];
  }).abemaTestMessages);
  const opens = messages.filter(message => message.action === "openABEMA");
  expect(opens.map(message => message.url)).toEqual(["https://abema.tv/now-on-air/abema-news", "https://abema.tv/timetable", "https://abema.tv/video/episode/19-174_s1_p1"]);
  expect(opens.every(message => (message.height ?? 0) > 100)).toBe(true);
  expect(messages.some(message => message.action === "closeABEMA")).toBe(true);
});
