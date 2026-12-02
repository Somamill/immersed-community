function youtubeAccessFailure(stderr) {
  if (/\bHTTP(?: Error)?\s+429\b|\b429:\s*Too Many Requests/i.test(stderr)) {
    return { code: "youtube_rate_limited", status: 429,
      message: "YouTube is limiting requests. Wait a minute and retry, or open a local media file." };
  }
  if (/sign in to confirm (?:that )?you(?:['’]re| are) not a bot/i.test(stderr)) {
    return { code: "youtube_verification_required", status: 403,
      message: "YouTube requires verification for this request. Try again later, or open a local media file." };
  }
  return null;
}

module.exports = { youtubeAccessFailure };
