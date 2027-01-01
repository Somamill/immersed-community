const VALID = /^[A-Za-z0-9_-]{11}$/;
const discovery = require("./discovery.js");
function createSearch({ run, videoInfo, peek = () => null, fastSearch, concurrency = 2, now = Date.now }) {
  const cache = new Map(),
    pending = new Map(),
    listings = new Map(), listingRequests = new Map(),
    queue = [];
  let active = 0;
  function snapshot(job) {
    return {
      items: job.items,
      status: job.remaining ? "checking" : "ready",
      checked: job.items.length - job.remaining,
      total: job.items.length,
      hasMore: job.hasMore,
    };
  }
  function pump() {
    while (active < Math.max(1, Math.min(4, concurrency)) && queue.length) {
      const { job, index } = queue.shift();
      active++;
      const item = job.items[index];
      Promise.resolve()
        .then(() => videoInfo(item.id))
        .then((info) => {
          job.items[index] = {
            ...item,
            ...Object.fromEntries(
              Object.entries(info).filter(([, v]) => v != null && v !== ""),
            ),
            checked: true,
          };
        })
        .catch(() => {
          job.failed = true;
          job.items[index] = { ...item, checked: true };
        })
        .finally(() => {
          job.remaining--;
          if (!job.remaining) job.time = now();
          active--;
          pump();
        });
    }
  }
  function listing(query, page) {
    const key = JSON.stringify([query, page]);
    const cached = listings.get(key);
    if (cached && now() - cached.time < 30_000) return Promise.resolve(cached);
    if (listingRequests.has(key)) return listingRequests.get(key);
    const task = (async () => {
      let raw;
      if (page === 1 && fastSearch) {
        try { raw = { entries: await fastSearch(query), hasMore: true }; }
        catch { /* Keep yt-dlp as the compatibility fallback. */ }
      }
      if (!raw) {
        const { stdout } = await run("yt-dlp", [
          "--flat-playlist",
          "--skip-download",
          "--no-warnings",
          "--ignore-errors",
          "--socket-timeout",
          "8",
          "--retries",
          "1",
          "--extractor-retries",
          "1",
          "--dump-single-json",
          "--playlist-start", String((page - 1) * 18 + 1),
          "ytsearch" + (page * 18) + ":" + query,
        ], { timeout: 25000, maxBuffer: 4 * 1024 * 1024 });
        raw = JSON.parse(stdout);
      }
      const seen = new Set();
      const entries = raw.entries || [];
      const result = {
        time: now(),
        hasMore: page < 4 && (raw.hasMore === true || entries.length >= 18),
        items: entries.filter(e => e && VALID.test(e.id) && !seen.has(e.id) && seen.add(e.id)).map(e => ({
          id: e.id,
          title: e.title || "YouTube video",
          duration: e.duration || 0,
          channel: e.channel || e.uploader || "",
          thumbnail: e.thumbnail || e.thumbnails?.at(-1)?.url || "https://i.ytimg.com/vi/" + e.id + "/hqdefault.jpg",
          isShort: e.isShort === true || /\/shorts\//.test(e.url || ""),
          language: null,
        })),
      };
      listings.delete(key);
      listings.set(key, result);
      if (listings.size > 30) listings.delete(listings.keys().next().value);
      return result;
    })().finally(() => listingRequests.delete(key));
    listingRequests.set(key, task);
    return task;
  }
  async function search(query, value = {}) {
    const filters = discovery.options(value);
    const page = Math.max(1, Math.min(4, Math.floor(Number(value.page) || 1)));
    const searchQuery = value.exact === true ? query : discovery.queryFor(query, filters);
    const key = JSON.stringify([query, filters, page, searchQuery]);
    const old = cache.get(key);
    // Successful metadata is stable; a network error should not hide a video
    // behind "language unverified" for the entire normal cache lifetime.
    if (old && (old.remaining || now() - old.time < (old.failed ? 30000 : 300000))) {
      // Keep actively viewed pages and their in-flight checks alive. The TTL
      // starts when verification finishes, not when a slow job was queued.
      cache.delete(key);
      cache.set(key, old);
      return snapshot(old);
    }
    if (pending.has(key)) return pending.get(key);
    const task = (async () => {
      const pageData = await listing(searchQuery, page);
      const items = pageData.items
        .map(item => {
          const cached = peek(item.id);
          return { ...item, ...(cached || {}), checked: !!cached };
        })
        .filter(item => discovery.eligible(item, filters))
        .sort((a, b) => filters.conversation ? discovery.score(b) - discovery.score(a) : 0);
      const job = {
        items,
        hasMore: pageData.hasMore,
        time: now(),
        remaining: items.filter((x) => !x.checked).length,
      };
      cache.set(key, job);
      if (cache.size > 30) {
        const oldest = cache.keys().next().value;
        const evicted = cache.get(oldest);
        cache.delete(oldest);
        // Unstarted checks for an unreachable result page must not accumulate.
        // Already-running checks continue through their normal completion path.
        for (let i = queue.length - 1; i >= 0; i--)
          if (queue[i].job === evicted) queue.splice(i, 1);
      }
      queue.unshift(
        ...items.flatMap((item, index) =>
          item.checked ? [] : [{ job, index }],
        ),
      );
      pump();
      return snapshot(job);
    })().finally(() => pending.delete(key));
    pending.set(key, task);
    return task;
  }
  return { search };
}
module.exports = { createSearch };
