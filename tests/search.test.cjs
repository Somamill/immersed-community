const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { createSearch } = require("../desktop/search.cjs");
const { searchItems } = require("../desktop/youtube-metadata.cjs");
test('public YouTube search keeps ranked results and stops after the visible page', () => {
  const videos = Array.from({ length: 30 }, (_, i) => ({ videoRenderer: {
    videoId: String(i).padStart(11, 'a'), title: { simpleText: `Video ${i}` },
    lengthText: { simpleText: '20:00' },
  } }));
  const items = searchItems({ contents: { twoColumnSearchResultsRenderer: { primaryContents: videos } } });
  assert.equal(items.length, 18);
  assert.equal(items[0].title, 'Video 0');
  assert.equal(items[17].title, 'Video 17');
});
test('fast discovery avoids a subprocess and still validates original-language metadata',async()=>{
 let runs=0,finish;const manager=createSearch({run:async()=>{runs++;throw Error('unneeded');},fastSearch:async()=>[{id:'aaaaaaaaaaa',title:'対談',duration:1800}],videoInfo:()=>new Promise(resolve=>{finish=resolve;}),concurrency:4});
 const first=await manager.search('文化');assert.equal(first.items.length,1);assert.equal(first.items[0].language,null);assert.equal(first.hasMore,true);
 finish({language:'ja'});await new Promise(r=>setImmediate(r));assert.equal((await manager.search('文化')).items[0].language,'ja');assert.equal(runs,0);
});
test('page metadata failures retain the yt-dlp fallback',async()=>{
 let runs=0;const manager=createSearch({fastSearch:async()=>{throw Error('changed page');},run:async()=>{runs++;return{stdout:JSON.stringify({entries:[{id:'aaaaaaaaaaa',title:'対談',duration:1800}]})};},videoInfo:async()=>({language:'ja'})});
 assert.equal((await manager.search('文化')).items.length,1);assert.equal(runs,1);
});
test('a transient language check failure retries sooner than a verified search', async () => {
  let clock = 1000, checks = 0, searches = 0;
  const manager = createSearch({
    now: () => clock,
    fastSearch: async () => { searches++; return [{ id: 'aaaaaaaaaaa', title: '対談', duration: 1800 }]; },
    run: async () => { throw Error('unused'); },
    videoInfo: async () => { if (++checks === 1) throw Error('temporary outage'); return { language: 'ja' }; },
  });
  await manager.search('文化');
  await tick();
  assert.equal((await manager.search('文化')).items[0].language, null);
  clock += 30001;
  await manager.search('文化');
  await tick();
  assert.equal((await manager.search('文化')).items[0].language, 'ja');
  assert.equal(searches, 2);
});
const tick = () => new Promise((r) => setTimeout(r, 5));
test("flat search returns before language checks and publishes results progressively", async () => {
  let finishA,
    finishB,
    calls = 0,
    active = 0,
    peak = 0;
  const manager = createSearch({
    run: async (command, args) => {
      calls++;
      assert.ok(args.includes("--flat-playlist"));
      return {
        stdout: JSON.stringify({
          entries: [
            { id: "aaaaaaaaaaa", title: "First", duration: 100 },
            { id: "bbbbbbbbbbb", title: "Second", duration: 200 },
          ],
        }),
      };
    },
    videoInfo: async (id) => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) =>
        id === "aaaaaaaaaaa" ? (finishA = r) : (finishB = r),
      );
      active--;
      return { id, language: id === "aaaaaaaaaaa" ? "ja" : "en" };
    },
  });
  const first = await manager.search("日本語");
  assert.equal(first.status, "checking");
  assert.equal(first.items.length, 2);
  assert.equal(first.checked, 0);
  finishA();
  await tick();
  const partial = await manager.search("日本語");
  assert.equal(partial.checked, 1);
  assert.equal(partial.items[0].language, "ja");
  assert.equal(partial.items[1].language, null);
  finishB();
  await tick();
  assert.equal((await manager.search("日本語")).status, "ready");
  assert.equal(calls, 1);
  assert.ok(peak <= 2);
});
test("search caches confirmed metadata and tolerates individual verification failures", async () => {
  const manager = createSearch({
    run: async () => ({
      stdout: JSON.stringify({
        entries: [
          { id: "aaaaaaaaaaa", title: "Cached" },
          { id: "bbbbbbbbbbb", title: "Denied" },
        ],
      }),
    }),
    peek: (id) => (id === "aaaaaaaaaaa" ? { id, language: "ja" } : null),
    videoInfo: async () => {
      throw Error("metadata unavailable");
    },
  });
  const result = await manager.search("test");
  assert.equal(result.items[0].language, "ja");
  await tick();
  const done = await manager.search("test");
  assert.equal(done.status, "ready");
  assert.equal(done.items[1].language, null);
});
test("discovery biases retrieval and filters short music/gameplay before checking metadata", async () => {
  let query, inspected = [];
  const manager = createSearch({
    run: async (_, args) => {
      query = args.at(-1);
      return { stdout: JSON.stringify({ entries: [
        { id: "aaaaaaaaaaa", title: "作業用BGM", duration: 7200 },
        { id: "bbbbbbbbbbb", title: "哲学 インタビュー", duration: 2400 },
        { id: "ccccccccccc", title: "日常 会話", duration: 600 },
        { id: "ddddddddddd", title: "音楽について対談", duration: 3600 },
        { id: "eeeeeeeeeee", title: "ゲーム実況", duration: 3600 },
        { id: "fffffffffff", title: "対談 Short", duration: 1800, url: "https://youtube.com/shorts/fffffffffff" },
      ] }) };
    },
    videoInfo: async id => { inspected.push(id); return { language: "ja" }; },
  });
  const result = await manager.search("哲学", { conversation: true, minimumMinutes: 30 });
  assert.match(query, /哲学.*対談/);
  assert.deepEqual(result.items.map(x => x.id), ["bbbbbbbbbbb", "ddddddddddd"]);
  await tick();
  assert.deepEqual(inspected.sort(), ["bbbbbbbbbbb", "ddddddddddd"]);
});
test("different discovery filters have independent caches; broader searches retain music", async () => {
  let calls = 0;
  const manager = createSearch({
    run: async () => { calls++; return { stdout: JSON.stringify({ entries: [
      { id: "aaaaaaaaaaa", title: "作業用BGM", duration: 2000 },
    ] }) }; },
    peek: () => ({ language: "ja" }), videoInfo: async () => ({}),
  });
  assert.equal((await manager.search("音楽", { conversation: true })).items.length, 0);
  assert.equal((await manager.search("音楽", { conversation: false })).items.length, 1);
  await manager.search("音楽", { conversation: true });
  assert.equal(calls, 2);
});
test("discovery requests later result pages without reusing the first page cache", async () => {
  const calls = [];
  const manager = createSearch({run: async (_, args) => {
    calls.push(args);
    return {stdout: JSON.stringify({entries: Array.from({length:18}, (_,i) => ({id:String(i).padStart(11,'a'),duration:1800,title:'対談'}))})};
  }, peek: () => ({language:'ja'}), videoInfo: async()=>({})});
  assert.equal((await manager.search('文化',{page:1})).hasMore,true);
  await manager.search('文化',{page:2});
  assert.equal(calls[1][calls[1].indexOf('--playlist-start')+1],'19');
  assert.match(calls[1].at(-1),/^ytsearch36:/);
  await manager.search('文化',{page:2});
  assert.equal(calls.length,2);
});
test('native discovery retains domestic discussion and hides recognizable learner lessons',()=>{
 const d=require('../desktop/discovery.js');
 const native={title:'【対談】作家と考える社会',channel:'TBS',duration:3600};
 const lesson={title:'Japanese Listening Practice for N3',channel:'日本語ポッドキャスト',duration:3600};
 assert.equal(d.eligible(native,{nativeAudience:true}),true);
 assert.equal(d.eligible(lesson,{nativeAudience:true}),false);
 assert.equal(d.eligible(lesson,{nativeAudience:false}),true);
 assert.match(d.queryFor('社会',{nativeAudience:true,conversation:true}),/-日本語学習/);
 assert.doesNotMatch(d.queryFor('社会',{nativeAudience:true,conversation:true}),/^日本語/);
});

test("discovery spreads first results across channels without dropping videos", () => {
  const { balanceChannels, topics } = require("../desktop/discovery.js");
  const items = [
    { id: "1", channel: "Channel A" }, { id: "2", channel: "channel a " },
    { id: "3", channel: "Channel B" }, { id: "4" },
  ];
  assert.deepEqual(balanceChannels(items).map(item => item.id), ["1", "3", "4", "2"]);
  assert.ok(topics.every(([, queries]) => new Set(queries).size >= 2));
});

test("desktop consent uses PKCE, validates state and fetches paginated subscriptions", async t => {
  const fs = require("node:fs");
  const os = require("node:os");
  const path = require("node:path");
  const { createHash } = require("node:crypto");
  const { createYouTubeAccount } = require("../desktop/youtube-account.cjs");
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "immersed-oauth-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const configFile = path.join(directory, "oauth.json");
  let calls = 0, link;
  const account = createYouTubeAccount({ configFile, request: async (url, options) => {
    calls++;
    if (typeof url === "string") {
      assert.equal(url, "https://oauth2.googleapis.com/token");
      assert.equal(options.body.get("redirect_uri"), link.searchParams.get("redirect_uri"));
      assert.equal(createHash("sha256").update(options.body.get("code_verifier")).digest("base64url"),
        link.searchParams.get("code_challenge"));
      return Response.json({ access_token: "test-token", expires_in: 3600, scope: link.searchParams.get("scope") });
    }
    assert.equal(url.searchParams.get("mine"), "true");
    assert.equal(url.searchParams.get("pageToken"), "next");
    assert.equal(options.headers.Authorization, "Bearer test-token");
    return Response.json({ items: [{ snippet: { title: "Japanese channel", resourceId: { channelId: "UC" + "a".repeat(22) } } }] });
  }});
  assert.equal(account.status().configured, false);
  assert.throws(() => account.configure('{"web":{}}'), /Desktop app/);
  assert.equal(account.configure(JSON.stringify({ installed: {
    client_id: "test.apps.googleusercontent.com", client_secret: "test-only",
  }})).configured, true);
  assert.equal(fs.statSync(configFile).mode & 0o777, 0o600);
  link = new URL(account.connect(4765));
  assert.match(link.searchParams.get("redirect_uri"), /^http:\/\/127\.0\.0\.1:4765\//);
  assert.equal(await account.complete(new URLSearchParams({ code: "test", state: "wrong" })), false);
  assert.equal(calls, 0);
  const callback = new URLSearchParams({ code: "test", state: link.searchParams.get("state") });
  assert.equal(await account.complete(callback), true);
  assert.equal(await account.complete(callback), false);
  assert.equal((await account.list("next")).items[0].title, "Japanese channel");
  account.disconnect();
  await assert.rejects(account.list(), /Sign in/);
});

test('changing local Discover filters shares one provider listing and keeps each result set distinct', async () => {
  let calls = 0, now = 0;
  const manager = createSearch({
    now: () => now,
    fastSearch: async () => {
      calls++;
      return [
        { id: "aaaaaaaaaaa", title: "短い対談", duration: 1200 },
        { id: "bbbbbbbbbbb", title: "長い対談", duration: 3600 },
      ];
    },
    run: async () => { throw Error("unused"); },
    peek: () => ({ language: "ja" }),
  });
  const [all, long] = await Promise.all([
    manager.search("文化", { exact: true }),
    manager.search("文化", { exact: true, minimumMinutes: 30 }),
  ]);
  assert.deepEqual(all.items.map(item => item.id), ["aaaaaaaaaaa", "bbbbbbbbbbb"]);
  assert.deepEqual(long.items.map(item => item.id), ["bbbbbbbbbbb"]);
  assert.equal(calls, 1);
  now = 30001;
  await manager.search("文化", { exact: true, minimumMinutes: 60 });
  assert.equal(calls, 2);
});

test("rapid Discover changes discard queued metadata for evicted result sets", async () => {
  let release, checks = [];
  const gate = new Promise(resolve => { release = resolve; });
  const manager = createSearch({
    concurrency: 1,
    fastSearch: async query => [
      { id: query.padStart(11, "a"), title: "対談", duration: 3600 },
    ],
    run: async () => { throw Error("unused"); },
    videoInfo: async id => { checks.push(id); await gate; return { language: "ja" }; },
  });
  await manager.search("0", { exact: true });
  for (let i = 1; i <= 39; i++) await manager.search(String(i), { exact: true });
  assert.equal(checks.length, 1, "only the first request is running");
  release();
  // Resolve every queued microtask, including old requests on the broken path.
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(checks.length, 31, "one in-flight request plus 30 retained pages");
  for (let i = 1; i < 10; i++)
    assert.ok(!checks.includes(String(i).padStart(11, "a")), "discarded " + i);
  assert.equal((await manager.search("39", { exact: true })).status, "ready");
});

test("a visible Discover result remains cached while older pages are evicted", async () => {
  let listings = 0;
  const manager = createSearch({
    fastSearch: async query => { listings++; return [{ id: query.padStart(11, "a"), title: "対談", duration: 3600 }]; },
    run: async () => { throw Error("unused"); },
    peek: () => ({ language: "ja" }),
  });
  await manager.search("0", { exact: true });
  for (let i = 1; i <= 30; i++) {
    await manager.search("0", { exact: true });
    await manager.search(String(i), { exact: true });
  }
  // Both the listing cache and result cache hold 30 entries. A visible
  // page must not be re-listed just because it was the first page opened.
  await manager.search("0", { exact: true });
  assert.equal(listings, 31);
});

test("slow queued checks do not restart a result page after the TTL", async () => {
  let now = 0, release, checks = 0, listings = 0;
  const gate = new Promise(resolve => { release = resolve; });
  const manager = createSearch({
    now: () => now,
    concurrency: 1,
    fastSearch: async () => { listings++; return [{ id: "aaaaaaaaaaa", title: "対談", duration: 3600 }]; },
    run: async () => { throw Error("unused"); },
    videoInfo: async () => { checks++; await gate; return { language: "ja" }; },
  });
  assert.equal((await manager.search("文化")).status, "checking");
  now += 300001;
  assert.equal((await manager.search("文化")).status, "checking");
  release();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(listings, 1);
  assert.equal(checks, 1);
});

test("portable HTTP Discover bounds stale metadata requests across topic changes", async t => {
  const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "immersed-search-api-"));
  const realFetch = global.fetch, oldRoot = process.env.IMMERSED_DATA_ROOT,
    oldChannel = process.env.IMMERSED_INSTALL_CHANNEL;
  let release, searches = 0, checks = 0;
  const gate = new Promise(resolve => { release = resolve; });
  process.env.IMMERSED_DATA_ROOT = root;
  process.env.IMMERSED_INSTALL_CHANNEL = "portable";
  // Synthetic provider HTML is injected at the public metadata boundary.
  // The desktop server, actual route, JSON parsing and queue are unchanged.
  global.fetch = async input => {
    const url = new URL(input);
    assert.equal(url.hostname, "www.youtube.com");
    if (url.pathname === "/results") {
      searches++;
      const id = url.searchParams.get("search_query").padStart(11, "a");
      const data = { contents: { videoRenderer: {
        videoId: id, title: { simpleText: "対談" }, lengthText: { simpleText: "60:00" },
      } } };
      return new Response("var ytInitialData = " + JSON.stringify(data));
    }
    assert.equal(url.pathname, "/watch");
    checks++;
    await gate;
    const data = { videoDetails: { videoId: url.searchParams.get("v"), lengthSeconds: "3600" },
      microformat: { playerMicroformatRenderer: { defaultAudioLanguage: "ja" } } };
    return new Response("var ytInitialPlayerResponse = " + JSON.stringify(data));
  };
  const { server } = require("../desktop/server.cjs");
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    release();
    global.fetch = realFetch;
    if (oldRoot === undefined) delete process.env.IMMERSED_DATA_ROOT;
    else process.env.IMMERSED_DATA_ROOT = oldRoot;
    if (oldChannel === undefined) delete process.env.IMMERSED_INSTALL_CHANNEL;
    else process.env.IMMERSED_INSTALL_CHANNEL = oldChannel;
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(root, { recursive: true, force: true });
  });
  const base = "http://127.0.0.1:" + server.address().port;
  const search = async query => {
    const response = await realFetch(base + "/api/desktop/search?exact=true&query=" + query);
    assert.equal(response.status, 200);
    return response.json();
  };
  for (let i = 0; i < 40; i++) assert.equal((await search(i)).status, "checking");
  assert.equal(checks, 4, "the actual desktop service has four active checks");
  release();
  await new Promise(resolve => setImmediate(resolve));
  const latest = await search(39);
  assert.equal(latest.status, "ready");
  assert.equal(latest.items[0].language, "ja");
  assert.equal(checks, 34);
  assert.equal(searches, 40);
});
