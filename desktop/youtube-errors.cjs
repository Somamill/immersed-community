const rateLimit = /\bHTTP(?: Error)?\s+429\b|\b429:\s*Too Many Requests/i;
const verification = /sign in to confirm (?:that )?you(?:['’]re| are) not a bot|how-do-i-pass-cookies-to-yt-dlp|exporting-youtube-cookies/i;

// The caption stage can report a timed-text failure even after it retrieved usable media metadata.
function captionTrackRateLimited(stderr = "") {
  const limited = stderr.split(/\r?\n/).filter(line => rateLimit.test(line));
  return !verification.test(stderr) && limited.length > 0 &&
    limited.every(line => /unable to download (?:video )?subtitles?\b/i.test(line));
}

function youtubeAccessFailure(stderr) {
  if (rateLimit.test(stderr)) {
    return { code: "youtube_rate_limited", status: 429,
      message: "YouTube is limiting requests. Wait a minute and retry, or open a local media file." };
  }
  if (verification.test(stderr)) {
    return { code: "youtube_verification_required", status: 403,
      message: "YouTube requires verification before Immersed can fetch captions or audio. Try again later, or open a local media file." };
  }
  return null;
}

module.exports = { youtubeAccessFailure, captionTrackRateLimited };
