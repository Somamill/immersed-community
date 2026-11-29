const { createHash, randomBytes } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const SCOPE = "https://www.googleapis.com/auth/youtube.readonly";
const CALLBACK = "/api/desktop/youtube-callback";

function createYouTubeAccount({ configFile, request = fetch, now = Date.now }) {
  let pending, session, failed = false;
  function readClient(contents) {
    try {
      const { installed } = JSON.parse(contents);
      if (/^[\w.-]+\.apps\.googleusercontent\.com$/.test(installed.client_id) &&
          typeof installed.client_secret === "string" && installed.client_secret)
        return { client_id: installed.client_id, client_secret: installed.client_secret };
    } catch {}
    return null;
  }
  function credentials() {
    try { return readClient(fs.readFileSync(configFile, "utf8")); } catch { return null; }
  }
  function configure(contents) {
    const client = readClient(contents);
    if (!client) throw Error("Choose a Google OAuth client JSON file created for a Desktop app.");
    fs.mkdirSync(path.dirname(configFile), { recursive: true });
    const temporary = configFile + "." + randomBytes(8).toString("hex");
    try {
      fs.writeFileSync(temporary, JSON.stringify({ installed: client }), { mode: 0o600, flag: "wx" });
      fs.renameSync(temporary, configFile);
    } finally {
      fs.rmSync(temporary, { force: true });
    }
    disconnect();
    return status();
  }
  const connected = () => !!session && session.expires > now();
  function status() {
    return { configured: !!credentials(), connected: connected(), waiting: !!pending && pending.expires > now(), failed };
  }
  function connect(port) {
    const client = credentials();
    if (!client) throw Error("A Google desktop OAuth client is required.");
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error("The local sign-in address is unavailable.");
    const verifier = randomBytes(32).toString("base64url");
    const state = randomBytes(32).toString("base64url");
    const redirect = "http://127.0.0.1:" + port + CALLBACK;
    pending = { verifier, state, redirect, client, expires: now() + 5 * 60_000 };
    failed = false;
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.search = new URLSearchParams({
      client_id: client.client_id,
      redirect_uri: redirect,
      response_type: "code",
      scope: SCOPE,
      state,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
      prompt: "select_account",
    }).toString();
    return url.href;
  }
  async function complete(params) {
    const attempt = pending;
    if (!attempt || attempt.expires <= now() || params.get("state") !== attempt.state || attempt.exchanging)
      return false;
    attempt.exchanging = true;
    try {
      const code = params.get("code");
      if (!code) throw Error("Consent was not granted.");
      const response = await request("https://oauth2.googleapis.com/token", {
        method: "POST",
        redirect: "error",
        body: new URLSearchParams({
          code, client_id: attempt.client.client_id, client_secret: attempt.client.client_secret,
          redirect_uri: attempt.redirect, code_verifier: attempt.verifier, grant_type: "authorization_code",
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw Error("Google could not finish sign-in.");
      const result = await response.json();
      if (!result.access_token || !Number.isFinite(result.expires_in) || result.expires_in <= 0 ||
          !result.scope?.split(" ").includes(SCOPE)) throw Error("Subscription access was not granted.");
      if (pending !== attempt) return false;
      session = { token: result.access_token, expires: now() + result.expires_in * 1000 };
      return true;
    } catch {
      if (pending === attempt) failed = true;
      return false;
    } finally {
      if (pending === attempt) pending = null;
    }
  }
  function disconnect() {
    pending = null;
    session = null;
    failed = false;
  }
  async function list(cursor) {
    const current = session;
    if (!connected()) throw Error("Sign in to YouTube to see your subscriptions.");
    const url = new URL("https://www.googleapis.com/youtube/v3/subscriptions");
    url.search = new URLSearchParams({ part: "snippet", mine: "true", order: "alphabetical", maxResults: "50" }).toString();
    if (cursor && cursor.length <= 1024) url.searchParams.set("pageToken", cursor);
    const response = await request(url, {
      headers: { Authorization: "Bearer " + current.token },
      redirect: "error", signal: AbortSignal.timeout(10000),
    });
    if (session !== current) throw Error("The YouTube account changed.");
    if (response.status === 401) { disconnect(); throw Error("Your YouTube session expired. Sign in again."); }
    if (!response.ok) throw Error("YouTube could not load your subscriptions. Check the account and YouTube Data API access.");
    const data = await response.json();
    if (session !== current) throw Error("The YouTube account changed.");
    return {
      items: (data.items || []).flatMap(({ snippet }) => {
        const id = snippet?.resourceId?.channelId;
        return /^UC[\w-]{22}$/.test(id || "") ? [{ id, title: snippet.title || id }] : [];
      }),
      cursor: typeof data.nextPageToken === "string" ? data.nextPageToken : null,
    };
  }
  return { status, configure, connect, complete, disconnect, list };
}

module.exports = { createYouTubeAccount, CALLBACK };
