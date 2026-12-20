const {test}=require('node:test');
const assert=require('node:assert/strict');
const {section,alignedCues}=require('../desktop/caption-review.cjs');

test('short review is scheduled around a dense generated caption even at high track confidence',()=>{
 const cues=[{start:20,end:23,text:'具象性が高い方まで説明していますが実際の語句の間違いがあるかもしれません。',review:false},{start:23.1,end:26,text:'さまざまなレベルがあります。',review:false},{start:26.5,end:31,text:'実験が大切です。',review:false}];
 const result=section(cues,21);
 assert.equal(result.start,20);
 assert.ok(result.end<=42);
 assert.equal(result.group.length,2);
});

test('wording changes only when Japanese speech strongly agrees with the original passage',()=>{
 const span={start:30,end:36,group:[{text:'抽象性と具体性について。',start:30,end:34}]};
 const correction=alignedCues(span,[{text:'抽象性と具体性について',start:0,end:4}]);
 assert.equal(correction.length,1);
 assert.match(correction[0].text,/抽象性/);
 assert.deepEqual(alignedCues(span,[{text:'昭和の駅で電車を待つ',start:0,end:4}]),[]);
 assert.deepEqual(alignedCues(span,[{text:'抽象性について',start:0,end:4,uncertain:true}]),[]);
});
