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


test('VTT metadata cannot become a caption, while SRT dialogue and cue IDs stay valid',()=>{
  const {parseSubtitles}=require('../src/subtitles.ts');
  const vtt='\uFEFFWEBVTT\r\n\r\nNOTE sample\r\n00:00.000 --> 00:00.500\r\nnot a caption\r\n\r\nSTYLE\r\n00:00.000 --> 00:00.500\r\nmetadata\r\n\r\ncue-id\r\n00:01.000 --> 00:02.000\r\n今日の文\r\n\r\nNOTE late\r\n00:03.000 --> 00:04.000\r\nignore';
  assert.deepEqual(parseSubtitles(vtt),[{start:1,end:2,text:'今日の文'}]);
  assert.equal(parseSubtitles('1\n00:00:01,000 --> 00:00:02,000\nNOTE is actual dialogue')[0].text,'NOTE is actual dialogue');
  assert.equal(parseSubtitles('WEBVTT\n\n00:01.000 --> 00:02.000\n前\n\nSTYLE\n00:03.000 --> 00:04.000\n後').length,2);
});
