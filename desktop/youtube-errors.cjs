const rateLimit = /\bHTTP(?: Error)?\s+429\b|\b429:\s*Too Many Requests/i;
const verification = /sign in to confirm (?:that )?you(?:['’]re| are) not a bot|how-do-i-pass-cookies-to-yt-dlp|exporting-youtube-cookies/i;

// The caption stage can report a timed-text failure even after it retrieved usable media metadata.
function captionTrackRateLimited(stderr = "") {
  const limited = stderr.split(/\r?\n/).filter(line => rateLimit.test(line));
  return !verification.test(stderr) && limited.length > 0 &&
    limited.every(line => /unable to download (?:video )?subtitles?\b/i.test(line));
}

function youtubeAccessFailure(stderr = "") {
  if (rateLimit.test(stderr)) {
    return { code: "youtube_rate_limited", status: 429,
      message: "YouTube is limiting requests. Wait before retrying, or import subtitles you have permission to use." };
  }
  if (verification.test(stderr)) {
    return { code: "youtube_verification_required", status: 403,
      message: "YouTube requires verification before Immersed can fetch captions or audio. Try again later, or import subtitles you have permission to use." };
  }
  return null;
}

function createYouTubeGate(file, now = Date.now) {
  const fs = require("node:fs");
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(file,"utf8")); } catch {}
  function current() {
    if (!["youtube_rate_limited","youtube_verification_required"].includes(saved?.code) || !Number.isFinite(saved.retryAt) ||
        saved.retryAt <= now() || saved.retryAt > now()+900000) return null;
    return {...youtubeAccessFailure(saved.code === "youtube_rate_limited" ? "HTTP Error 429" : "sign in to confirm you're not a bot"),retryAt:saved.retryAt};
  }
  function record(issue) {
    if (current()) return current();
    const attempts = saved?.code === issue.code && now()-saved.retryAt < 900000 ? Math.min(5,(Number(saved.attempts)||0)+1) : 1;
    saved = {code:issue.code,attempts,retryAt:now()+(issue.status===403 ? 900000 : Math.min(900000,60000*2**(attempts-1)))};
    try { fs.writeFileSync(file+".tmp",JSON.stringify(saved),{mode:0o600}); fs.renameSync(file+".tmp",file); } catch {}
    return current();
  }
  return {current,record};
}
module.exports = { youtubeAccessFailure, captionTrackRateLimited, createYouTubeGate };
