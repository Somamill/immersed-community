const test = require('node:test');
const assert = require('node:assert/strict');
const { matchScreenCaption } = require('../server/screen-captions.cjs');
test('caption-band homophones align to a cue without adding the following spoken block',async()=>{
  const result=await matchScreenCaption('神によってつながるという公共権が',['紙によって繋がるという公共圏がすごい好き']);
  assert.equal(result?.text,'紙によって繋がるという公共圏が');
  assert.equal(result.method,'aligned-caption-span');
  assert.equal(await matchScreenCaption('神によってつながるという公共権が',['写真集と映画と本についての番組です']),null);
});
test('visible caption can match a homophone mistake while excluding unrelated video labels', async () => {
  const result = await matchScreenCaption('市場の境界という概念があるんですよ', ['受験競争のメディア史', '「紙の教会」という概念がある']);
  assert.equal(result?.text, '「紙の教会」という概念がある');
  assert.ok(result.score >= 0.68);
  assert.equal(await matchScreenCaption('市場の境界という概念があるんですよ', ['チャンネル登録お願いします']), null);
  assert.equal(await matchScreenCaption('そうです', ['そうです']), null);
});
test('matching tolerates caption line breaks but rejects missing or oversized text', async () => {
  assert.equal((await matchScreenCaption('日本語の文章をゆっくり読んでいます', ['日本語の文章を', 'ゆっくり読んでいます']))?.text, '日本語の文章をゆっくり読んでいます');
  assert.equal(await matchScreenCaption('文章', ['長'.repeat(301)]), null);
  assert.equal(await matchScreenCaption('文章', null), null);
});
test('long creator captions recover an interior cue only with shared text on both sides of the error', async () => {
  const analysis = await matchScreenCaption('一番最後まで文政できなかった', [
    '最後まで居残って一番最後まで分析できなかったんです',
  ]);
  assert.equal(analysis?.text, '一番最後まで分析できなかったんです');
  assert.equal(analysis?.method, 'anchored-caption-span');
  const concreteness = await matchScreenCaption('抽象性が高い方からその武将背が高い子', [
    '学問って抽象性が高い方から具象性が高い方まで', 'さまざまなレベルがあると思うんですけど',
  ]);
  assert.equal(concreteness?.text, '抽象性が高い方から具象性が高い方まで');
  assert.equal(await matchScreenCaption('抽象性が高い方からその武将背が高い子', [
    '学問って抽象性が高い方から社会の仕組みを考えます',
  ]), null);
});
test('quoted dictionary compounds recover severe spelling errors only with shared acoustic evidence',async()=>{
 const raw='スループを国為発用っていう本とかで';
 const result=await matchScreenCaption(raw,['それこそ『ルポ 国威発揚』という本で']);
 assert.equal(result?.text,'それこそ『ルポ 国威発揚』という本で');
 assert.equal(result.method,'quoted-dictionary-match');
 assert.equal(await matchScreenCaption(raw,['それこそ『ルポ 国成発揚』という本で']),null);
 assert.equal(await matchScreenCaption(raw,['それこそ『日本経済入門』という本で']),null);
 assert.equal(await matchScreenCaption('近現代史を結構研究されていて',['まったく関係ない商品の広告です']),null);
});
