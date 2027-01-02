/* Japanese discovery policy shared by the Mac interface and search service. */
(function (root) {
  const conversation = /ポッドキャスト|podcast|対談|対話|インタビュー|interview|座談|会話|トーク|talk|討論|講演|講義|ラジオ|radio/i;
  const nonSpeech = /作業用|睡眠用|bgm|lofi|lo-fi|歌ってみた|踊ってみた|ゲーム実況|プレイ動画|music video|official mv|ミュージックビデオ|カラオケ/i;
  const learner = /日本語(?:学習|勉強|レッスン|ポッドキャスト|会話練習)|JLPT|Japanese (?:listening|learning|practice)|learn(?:ing)? Japanese|for N[1-5]|Speak Japanese Naturally/i;
  function options(value = {}) {
    return {
      conversation: value.conversation === true,
      nativeAudience: value.nativeAudience === true,
      minimumMinutes: [15, 30, 60].includes(Number(value.minimumMinutes)) ? Number(value.minimumMinutes) : 0,
      hideShorts: value.hideShorts !== false,
    };
  }
  function queryFor(query, value) {
    const prefs = options(value);
    return query + (prefs.conversation ? (conversation.test(query) ? "" : " 対談") + " -作業用 -睡眠用 -BGM -ゲーム実況" : "") +
      (prefs.nativeAudience ? " -日本語学習 -日本語勉強 -JLPT -日本語ポッドキャスト -日本語レッスン" : "");
  }

  function eligible(item, value) {
    const prefs = options(value), title = item.title || "";
    return (!prefs.hideShorts || !item.isShort) &&
      Number(item.duration) >= prefs.minimumMinutes * 60 &&
      (!prefs.conversation || !nonSpeech.test(title) || conversation.test(title)) &&
      (!prefs.nativeAudience || !learner.test(title + " " + (item.channel || "")));
  }
  function score(item) {
    return (conversation.test(item.title || "") ? 3 : 0) +
      (conversation.test(item.channel || "") ? 1 : 0);
  }
  const topics = [
    ["Conversations", ["社会 対談", "ゲスト 雑談 ラジオ", "ロングインタビュー 人生"]],
    ["Podcasts & radio", ["ポッドキャスト 雑談", "ラジオ ゲスト トーク"]],
    ["People & interviews", ["作家 インタビュー", "仕事 人生 ロングインタビュー"]],
    ["Books & culture", ["文学 読書 対談", "映画 美術 文化 トーク"]],
    ["Life & work", ["暮らし 仕事 対談", "働き方 ゲスト インタビュー"]],
    ["News & society", ["ニュース 解説 対談", "社会問題 討論 インタビュー"]],
    ["Science & ideas", ["科学 研究者 対談", "哲学 歴史 講義"]],
  ];
  function balanceChannels(items) {
    const groups = new Map();
    for (const item of items) {
      const channel = item.channel?.normalize("NFKC").trim().toLowerCase() || item.id;
      if (!groups.has(channel)) groups.set(channel, []);
      groups.get(channel).push(item);
    }
    const output = [];
    for (let index = 0; output.length < items.length; index++)
      for (const group of groups.values())
        if (group[index]) output.push(group[index]);
    return output;
  }
  function abemaURL(input) {
    try {
      const url = new URL(input);
      if (url.protocol !== "https:" || url.hostname !== "abema.tv" || url.username || url.password || url.port ||
          !/^\/(?:timetable|now-on-air(?:\/[a-z0-9-]+)?|video\/(?:title|episode)\/[a-z0-9_-]+|channels\/[a-z0-9-]+\/slots\/[a-zA-Z0-9_-]+)?$/.test(url.pathname)) return null;
      return url.origin + (url.pathname === "/now-on-air" ? "/" : url.pathname);
    } catch { return null; }
  }
  const abemaLinks = [
    ["ABEMA News", "https://abema.tv/now-on-air/abema-news"],
    ["ABEMA home", "https://abema.tv/"],
    ["Program schedule", "https://abema.tv/timetable"],
  ];
  const api = { options, queryFor, eligible, score, topics, balanceChannels, abemaURL, abemaLinks };
  if (typeof module === "object") module.exports = api;
  else root.ImmersedDiscovery = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
