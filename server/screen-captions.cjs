const language = require('./language.cjs');
const cache = new Map();
function similarity(a, b) {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 0; i < a.length; i++) {
    const row = [i + 1];
    for (let j = 0; j < b.length; j++) row.push(Math.min(row[j] + 1, previous[j + 1] + 1, previous[j] + (a[i] === b[j] ? 0 : 1)));
    previous = row;
  }
  return 1 - previous[b.length] / Math.max(a.length, b.length, 1);
}
async function pronunciation(text) {
  const compared = text.replace(/(?:ん?です|ます)(?:よ|ね)*[。！？.!?]*$/u, '');
  const tokens = await language.analyze(compared, false);
  return tokens.map(t => t.reading || t.text).join('').replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60)).replace(/[^ぁ-ゖー]/g, '');
}
// Normalize comparison sounds only, never the displayed creator caption.
function conversational(reading) {
  return reading.replace(/^(?:それこそ|えーと|あのー?)/u,'').replace(/っていう|とゆう/gu,'という').replace(/とか(?=で|を|が|は|に|も|$)/gu,'');
}
async function quotedEvidence(sentence, text, raw) {
  for(const match of text.matchAll(/[「『“"]([^」』”"\n]{4,60})[」』”"]/gu)) {
    const title=match[1], compounds=title.match(/[一-龯]{4,}/gu) || [];
    if(!compounds.length)continue;
    const reading=await pronunciation(title);
    if(reading.length<8 || !raw.includes(reading.slice(-4)))continue;
    let shared=0,offset=0;
    for(const c of title.match(/[一-龯]/gu)||[]){const at=sentence.indexOf(c,offset);if(at>=0){shared++;offset=at+1;}}
    if(shared<2)continue;
    let attested=true;
    for(const compound of compounds)if(!(await language.lookup(compound)).length){attested=false;break;}
    if(attested)return true;
  }
  return false;
}
async function anchoredCaptionSpan(sentence, text, raw) {
  const anchor = sentence.match(/^[ぁ-ゖァ-ヺ一-龯ー]{6}/u)?.[0];
  if (!anchor) return null;
  const offset = text.indexOf(anchor);
  if (offset <= 0 || text.indexOf(anchor, offset + anchor.length) !== -1) return null;
  const span = text.slice(offset);
  let shared = anchor.length;
  while (shared < sentence.length && sentence[shared] === span[shared]) shared++;
  const spokenTail = sentence.slice(shared), visibleTail = span.slice(shared);
  // A shared opening alone can be a repeated phrase. Require another shared
  // Japanese phrase after the mismatch before comparing the whole span.
  if (!Array.from(spokenTail.matchAll(/(?=([ぁ-ゖァ-ヺ一-龯ー]{3}))/gu)).some(([, phrase]) => visibleTail.includes(phrase))) return null;
  const reading = await pronunciation(span);
  if (reading.length < raw.length * .85 || reading.length > raw.length * 1.15) return null;
  const score = similarity(raw, reading);
  return score >= .73 ? { text: span, score, method: 'anchored-caption-span' } : null;
}
async function matchScreenCaption(sentence, lines) {
  if (typeof sentence !== 'string' || sentence.length > 1000 || !Array.isArray(lines) || lines.length > 12 || lines.some(l => typeof l !== 'string' || l.length > 300)) return null;
  const key = JSON.stringify([sentence, lines]);
  if (cache.has(key)) return cache.get(key);
  const raw = await pronunciation(sentence);
  if (raw.length < 10) return null;
  let best = null;
  for (let i = 0; i < lines.length; i++) for (let count = 1; count <= 3 && i + count <= lines.length; count++) {
    const text = lines.slice(i, i + count).join('').trim();
    if ((text.match(/[ぁ-ゖァ-ヺ一-龯]/g) || []).length < 6) continue;
    const reading = await pronunciation(text), ratio = reading.length / raw.length;
    const hasQuote = /[「『“"]/u.test(text);
    if (ratio > 1.12 && !hasQuote) {
      const span = await anchoredCaptionSpan(sentence, text, raw);
      if (span && (!best || span.score > best.score)) best = span;
    }
    if (ratio < 0.55 || ratio > 1.4) continue;
    const original = similarity(raw, reading), score = Math.max(original, similarity(conversational(raw), conversational(reading)));
    const quoted = original < 0.68 && score >= 0.62 && hasQuote && await quotedEvidence(sentence,text,raw);
    if ((original >= 0.68 || (score >= 0.68 && !hasQuote) || quoted) && (!best || score > best.score)) best = { text, score, method: quoted ? 'quoted-dictionary-match' : 'phonetic-match' };
    // Creator captions often span more than one speech cue. Keep a strongly
    // aligned, whole-token prefix/suffix instead of showing the next cue early.
    if (ratio > 1.12 && original >= .68 && !hasQuote) {
      const tokens = await language.analyze(text, false), variants = new Set();
      for (const token of tokens) {
        if (token.end < text.length) variants.add(text.slice(0, token.end));
        if (token.start > 0) variants.add(text.slice(token.start));
      }
      for (const variant of variants) {
        const candidate = await pronunciation(variant), length = candidate.length / raw.length;
        if (length < .85 || length > 1.15) continue;
        const aligned = similarity(raw, candidate);
        if (aligned >= .94 && (!best || aligned > best.score)) best = { text: variant, score: aligned, method: 'aligned-caption-span' };
      }
    }
  }
  if (cache.size >= 300) cache.delete(cache.keys().next().value);
  cache.set(key, best);
  return best;
}
module.exports = { matchScreenCaption, similarity };
