import { test, expect } from "@playwright/test";

// Search is a text/timing operation; no dictionary setup or provider request needed.
test.beforeEach(async ({ page }) => {
  await page.route(/^https?:/, route => ["127.0.0.1", "localhost"].includes(new URL(route.request().url()).hostname)
    ? route.continue() : route.abort());
  await page.route("**/api/immersion/analyze?*", route => route.fulfill({ json: { tokens: [], dictionary: {} } }));
});

test("long subtitle searches narrow extending queries and restart for a different prefix", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => (window as any).eval(
    "window.__searchClock=0; youtube={getCurrentTime:()=>window.__searchClock,getPlayerState:()=>2,pauseVideo(){},seekTo:t=>window.__searchClock=t}; " +
    "source={type:'youtube',id:'synthetic-search',title:'Synthetic subtitle QA'}; " +
    "cues=Array.from({length:30000},(_,i)=>({start:i*1.25+1,end:i*1.25+2,text:'字幕番号'+i+'。'+(i%150===0?'珍しい検索語を探します。':'普通の文章を読みます。')})); " +
    "transcriptKind='human';cueIndex=-1;renderCue();"
  ));
  await page.getByRole("button", { name: "Find in subtitles", exact: true }).click();
  const field = page.getByRole("searchbox", { name: "Search available subtitles" });
  await field.fill("珍");
  const counts = await page.evaluate(() => {
    const input = document.querySelector<HTMLInputElement>('input[aria-label="Search available subtitles"]')!;
    const includes = String.prototype.includes;
    let scans = 0;
    String.prototype.includes = function (this: string, search: string, position?: number) {
      if (String(this).startsWith("字幕番号")) scans++;
      return includes.call(this, search, position);
    };
    try {
      return ["珍し", "珍しい", "珍しい検", "珍しい検索", "珍", "普通"].map(query => {
        scans = 0;
        input.value = query;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        return scans;
      });
    } finally { String.prototype.includes = includes; }
  });
  expect(counts).toEqual([200, 200, 200, 200, 30000, 30000]);
  await expect(page.locator("#panelBody [role=status]")).toHaveText("Showing 50 of 29800 matches");
});

test("verified text correction refreshes the open subtitle search and seeks the updated cue", async ({ page }) => {
  await page.route("**/api/immersion/screen-caption?*", route =>
    route.fulfill({ json: { match: { text: "犬が駅に行きます。" } } }));
  await page.goto("/");
  await page.evaluate(() => (window as any).eval(
    "window.__searchClock=0; youtube={getCurrentTime:()=>window.__searchClock,getPlayerState:()=>2,pauseVideo(){},seekTo:t=>window.__searchClock=t}; " +
    "source={type:'youtube',id:'synthetic-correction',title:'Synthetic subtitle QA'}; " +
    "cues=[{start:1,end:2,text:'猫が駅に行きます。'},{start:3,end:4,text:'駅で待っています。'}]; " +
    "transcriptKind='human';extras.screenCaptionCheck=true;cueIndex=-1;renderCue();" +
    "window.__searchFrameKey=requestGeneration+':'+screenCaptionKey(cues[0]);" +
    "screenFrames.set(window.__searchFrameKey,{cue:cues[0],original:cues[0].text,confirmations:0});"
  ));
  await page.getByRole("button", { name: "Find in subtitles", exact: true }).click();
  const field = page.getByRole("searchbox", { name: "Search available subtitles" });
  await field.fill("犬が駅");
  await expect(page.locator("#panelBody [role=status]")).toHaveText("No matching subtitles");
  for (let i = 0; i < 2; i++) await page.evaluate(() =>
    (window as any).immersedVideoText((window as any).__searchFrameKey, ["犬が駅に行きます。"]));
  await expect(page.locator("#panelBody [role=status]")).toHaveText("1 match");
  await field.fill("犬が駅に");
  await expect(page.locator("#panelBody [role=status]")).toHaveText("1 match");
  await expect(page.locator(".subtitleSearchResults button")).toContainText("犬が駅に行きます。");
  await page.locator(".subtitleSearchResults button").click();
  expect(await page.evaluate(() => (window as any).__searchClock)).toBeCloseTo(1.015, 3);
});

test("an acoustic caption replacement refreshes the open subtitle search", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => window.eval(`
    source = { type: "youtube", id: "synthetic-review" };
    youtube = { getCurrentTime: () => 2, getPlayerState: () => 2, pauseVideo() {} };
    cues = [{ start: 1, end: 3, text: "文政できなかった。" }];
    transcriptKind = "youtube-asr";
    void renderCue();
  `));
  await page.getByRole("button", { name: "Find in subtitles", exact: true }).click();
  const field = page.getByRole("searchbox", { name: "Search available subtitles" });
  const status = page.locator("#panelBody [role=status]");
  await field.fill("分析");
  await expect(status).toHaveText("No matching subtitles");
  await page.evaluate(() => window.eval(`
    transcriptWatch = { original: true, checked: new Set([0]),
      pendingPatch: { start: 1, end: 3, cues: [{ start: 1, end: 3, text: "分析できなかった。" }] } };
    reviewPlayback(2);
  `));
  await expect(status).toHaveText("1 match");
  await expect(page.locator(".subtitleSearchResults button")).toContainText("分析できなかった。");
});
