const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createBoundary, readableIndex } = require('../desktop/subtitle-playback.js');
const cues = [{ start: 1, end: 2, text: '日本語です。' }, { start: 2, end: 4, text: '次の文です。' }];
test('pauses once per cue, retains adjacent boundaries, and rearms after explicit replay', () => {
  const boundary = createBoundary();
  const sample = (time, playing = true) => boundary.update({ time, playing, enabled: true, cues });
  assert.equal(sample(1.9), null);
  assert.equal(sample(2.05), cues[0]);
  assert.equal(sample(2.05, false), null);
  assert.equal(sample(2.1), null);
  assert.equal(sample(3.9), null); // A large time jump is a seek, not a subtitle completion.
  assert.equal(sample(4.05), cues[1]);
  boundary.reset();
  assert.equal(sample(1.95), null);
  assert.equal(sample(2.05), cues[0]);
});
test('disabled, paused, seek, background stalls, and hover resume never cause phantom pauses', () => {
  const boundary = createBoundary();
  const sample = (time, playing = true, enabled = true) => boundary.update({ time, playing, enabled, cues });
  sample(1.8); assert.equal(sample(1.85, false), null);
  assert.equal(sample(2.1), null);
  sample(1.8); assert.equal(sample(20), null);
  sample(1.8); assert.equal(sample(2.1, true, false), null);
  sample(1.8); assert.equal(sample(.5), null);
  assert.equal(sample(NaN), null);
});
test('crosses short subtitle gaps at double speed without requiring a visible next cue', () => {
  const boundary = createBoundary();
  boundary.update({time:1.9,playing:true,enabled:true,cues,rate:2});
  assert.equal(boundary.update({time:2.2,playing:true,enabled:true,cues,rate:2}),cues[0]);
});
test('reading hold survives a short gap without covering the next line or a hard clear', () => {
  const lines = [{ start: 0, end: 1, text: '先の文' }, { start: 3, end: 4, text: '次の文', hardEnd: true }];
  assert.equal(readableIndex(lines, 1.9), 0);
  assert.equal(readableIndex(lines, 2.7), -1);
  assert.equal(readableIndex(lines, 3), 1);
  assert.equal(readableIndex(lines, 4.01), -1);
  assert.equal(readableIndex([{ start: 0, end: 1, text: '明示的に消す', hardEnd: true }], 1.01), -1);
});

test('indexed playback preserves overlap priority, explicit clears and live appends', () => {
  const { activeIndex } = require('../desktop/subtitle-playback.js');
  const lines = [
    { start: 0, end: 10, text: '長い字幕' },
    { start: 1, end: 2, text: '重なる字幕' },
    { start: 12, end: 13, text: '次の字幕', hardEnd: true },
  ];
  assert.equal(activeIndex(lines, 1.5), 1);
  assert.equal(activeIndex(lines, 3), 0);
  assert.equal(activeIndex(lines, 11), -1);
  assert.equal(readableIndex(lines, 13.01), -1);
  lines.push({ start: 8, end: 9, text: '追加された字幕' });
  lines.sort((a, b) => a.start - b.start);
  assert.equal(activeIndex(lines, 8.5), 2);
  assert.equal(activeIndex([lines[2], lines[0]], 8.5), 1);
});
test('fast-fading long YouTube automatic captions get bounded extra reading time', () => {
  const text = 'いいこと半分、悪いことも半分。だから悪いことがあっても落ち込むってことはないですね。'.repeat(2);
  const cues = [{start:236,end:239,text},{start:245,end:247,text:'次の話'}];
  assert.equal(readableIndex(cues, 242, 1, 'youtube-asr'), 0);
  assert.equal(readableIndex(cues, 242, 1, 'human'), -1);
  assert.equal(readableIndex(cues, 245, 1, 'youtube-asr'), 1);
  assert.equal(readableIndex([{...cues[0],hardEnd:true}], 242, 1, 'youtube-asr'), -1);
  assert.equal(readableIndex(cues.slice(0,1), 245.01, 1, 'youtube-asr'), -1);
});

test('a long outer cue does not turn a warm overlapping lookup into a linear scan', () => {
  const { activeIndex } = require('../desktop/subtitle-playback.js');
  const count = 20000;
  let endReads = 0;
  const lines = [{ start: 0, end: count + 2, text: '長い字幕' }];
  for (let i = 1; i <= count; i++) lines.push({
    start: i, get end() { endReads++; return i + .25; }, text: '短い字幕',
  });
  assert.equal(activeIndex(lines, 1.1), 1); // Build the ordinary index.
  assert.equal(activeIndex(lines, count + 1), 0); // Warm the lazy overlap index.
  endReads = 0;
  assert.equal(activeIndex(lines, count + 1), 0);
  assert.ok(endReads < 10, `unexpected linear scan of ${endReads} end times`);
  assert.equal(activeIndex(lines, count + 2), -1);
  assert.equal(activeIndex(lines, count + .1), count);
});

test('closing or extending a live cue invalidates the cached end times without requiring an append', () => {
  const { activeIndex, updateCueEnd } = require('../desktop/subtitle-playback.js');
  const live = { start: 0, end: 1, text: '長い字幕' };
  const lines = [live, { start: 2, end: 3, text: '重なる字幕' }];
  assert.equal(activeIndex(lines, 4), -1); // Cache the original timings.
  updateCueEnd(lines, live, 5);
  assert.equal(activeIndex(lines, 4), 0);
  assert.equal(activeIndex(lines, 2.5), 1);
  updateCueEnd(lines, live, 2);
  assert.equal(activeIndex(lines, 4), -1);
});

test('indexed overlap queries match a linear oracle across deterministic seeks and equal starts', () => {
  const { activeIndex } = require('../desktop/subtitle-playback.js');
  let seed = 123456789;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  let start = 0;
  const lines = Array.from({ length: 1000 }, (_, i) => {
    start += Math.floor(random() * 4) / 4;
    return { start, end: start + .25 + random() * 35, text: String(i) };
  });
  for (let query = 0; query < 2000; query++) {
    const time = random() * (start + 40) - 1;
    assert.equal(activeIndex(lines, time), lines.findLastIndex(c => c.start <= time && time < c.end));
  }
  assert.equal(activeIndex(lines, Infinity), -1);
  assert.equal(activeIndex([], 1), -1);
});
