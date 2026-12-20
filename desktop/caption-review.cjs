// Review an automatic track in short, cue-aligned sections around playback.
const { createHash } = require("node:crypto");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const sectionSeconds = 24;

function section(cues, at) {
  const bucket = Math.floor(at / sectionSeconds);
  const first = cues.findIndex(c => Math.floor(c.start / sectionSeconds) === bucket);
  if (first < 0) return;
  let limit = first + 1;
  while (limit < cues.length && Math.floor(cues[limit].start / sectionSeconds) === bucket) limit++;
  const group = cues.slice(first, limit), last = group.at(-1);
  // Legacy caches lack per-track confidence. They can still be verified on replay.
  if (!group.some(c => c.review !== false || c.text.length > 12 * (c.end - c.start))) return;
  const end = Math.min(cues[limit]?.start ?? last.end, Math.max(last.end,
    last.text.length > 12 * (last.end - last.start) ? last.start + Math.min(22, last.text.length / 4) : last.end));
  if (end <= group[0].start || end - group[0].start > 50) return;
  return { start: group[0].start, end, group };
}

function alignedCues(span, recognized) {
  const clean = text => text.normalize("NFKC").replace(/[^\p{L}\p{N}]/gu, "");
  const before = clean(span.group.map(c => c.text).join(""));
  const after = clean(recognized.map(c => c.text).join(""));
  if (!before || !after || Math.min(before.length, after.length) < Math.max(before.length, after.length) * .55 ||
      Math.max(before.length, after.length) > 1000 || recognized.some(c => c.uncertain)) return [];
  // Require ordered acoustic anchors before replacing otherwise usable captions.
  const row = new Uint16Array(after.length + 1);
  for (const ch of before) {
    let prev = 0;
    for (let j = 1; j <= after.length; j++) {
      const saved = row[j];
      row[j] = ch === after[j - 1] ? prev + 1 : Math.max(saved, row[j - 1]);
      prev = saved;
    }
  }
  if (row[after.length] < Math.max(before.length, after.length) * .53) return [];
  return recognized.map(c => ({text:c.text, start:span.start + c.start, end:Math.min(span.end, span.start + c.end)}))
    .filter(c => Number.isFinite(c.start) && c.start >= span.start && c.start < c.end);
}

function createCaptionReview({run, recognize}) {
  const results = new Map();
  let busy = false;
  return async function review(id, at, track, context, signal) {
    if (track.source !== "youtube-asr" || !Array.isArray(track.cues)) return {};
    const span = section(track.cues, at);
    if (!span) return {};
    const key = id + createHash("sha256").update(JSON.stringify(span)).digest("hex");
    if (results.has(key)) return results.get(key);
    if (busy) return {busy:true};
    busy = true;
    let folder;
    try {
      folder = await fs.mkdtemp(path.join(os.tmpdir(), "immersed-caption-review-"));
      // Let the extractor choose its supported audio transport and headers. Re-encoding
      // the bounded cut discards segment preroll so times are relative to span.start.
      const audio = path.join(folder, "section.wav");
      await run("yt-dlp", ["--no-playlist", "--socket-timeout", "8", "--retries", "0", "--extractor-retries", "0",
        "-f","bestaudio","--download-sections",`*${span.start}-${span.end}`, "--force-keyframes-at-cuts",
        "--downloader-args","ffmpeg_o:-vn -ac 1 -ar 16000 -c:a pcm_s16le -f wav",
        "-o", audio, "https://www.youtube.com/watch?v=" + id], {timeout:55000, signal});
      const {stdout} = await run("ffprobe", ["-v","error","-show_entries","format=duration","-of","csv=p=0",audio],
        {timeout:3000,signal});
      if (Math.abs(Number(stdout.trim()) - (span.end - span.start)) > .35 || !Number.isFinite(Number(stdout.trim()))) return {};
      signal.throwIfAborted();
      const spoken = await recognize(audio, undefined, "balanced", {start:0, duration:span.end-span.start, priority:1, context});
      signal.throwIfAborted();
      const cues = alignedCues(span, spoken);
      const result = cues.length ? {start:span.start,end:span.end,cues} : {};
      results.set(key, result);
      if (results.size > 192) results.delete(results.keys().next().value);
      return result;
    } finally {
      busy = false;
      if (folder) await fs.rm(folder,{recursive:true,force:true});
    }
  };
}
module.exports = {createCaptionReview, section, alignedCues};
