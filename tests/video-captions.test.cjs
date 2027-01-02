const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawn}=require('node:child_process');
test('balanced captions migrate to blocks while accurate uses local speech and creator tracks remain authoritative',{timeout:25000},async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'immersed-captions-')),bin=path.join(dir,'bin'),log=path.join(dir,'speech');fs.mkdirSync(bin);
 const cache=path.join(dir,'.data/mac-transcripts-v2');fs.mkdirSync(cache,{recursive:true});
 const legacy={source:'youtube-asr',cues:[{start:1,end:1.2,text:'日',hardEnd:true,sentenceStart:1},{start:1.2,end:3,text:'日本語です',sentenceStart:1}]};
 fs.writeFileSync(path.join(cache,'aaaaaaaaaaa-balanced.json'),JSON.stringify(legacy));fs.writeFileSync(path.join(cache,'aaaaaaaaaaa-accurate.json'),JSON.stringify(legacy));
 const script=(name,body)=>{const file=path.join(bin,name);fs.writeFileSync(file,'#!/usr/bin/env node\n'+body);fs.chmodSync(file,0o755);return file;};
 script('yt-dlp',`const fs=require('fs'),a=process.argv.slice(2),out=a[a.indexOf('-o')+1],creator=a.at(-1).includes('bbbbbbbbbbb');if(a.includes('--skip-download')){fs.writeFileSync(out.replace('%(ext)s','info.json'),JSON.stringify({original_language:'ja',title:'詩人・山田太郎',channel:'読書倶楽部',subtitles:creator?{'ja-orig':[]}: {}}));fs.writeFileSync(out.replace('%(ext)s','ja-orig.json3'),JSON.stringify({events:[{tStartMs:1000,dDurationMs:2000,segs:[{utf8:'日本'},{utf8:'語です',tOffsetMs:200}]}]}));}else fs.writeFileSync(out.replace('%(ext)s','webm'),'audio');`);
 script('ffprobe',`console.log('4');`);
 const python=script('python',`const fs=require('fs');require('readline').createInterface({input:process.stdin}).on('line',line=>{const d=JSON.parse(line);fs.appendFileSync(process.env.CAPTION_LOG,line+'\\n');console.log(JSON.stringify({id:d.id,status:'ready',cues:[{start:0,end:4,text:'音声からの字幕'}]}));});`);
 const child=spawn(process.execPath,['-e',`const s=require('./desktop/server.cjs').server;s.listen(0,'127.0.0.1',()=>console.log('PORT:'+s.address().port));`],{cwd:path.join(__dirname,'..'),env:{...process.env,PATH:bin+path.delimiter+process.env.PATH,IMMERSED_DATA_ROOT:dir,IMMERSED_PYTHON:python,CAPTION_LOG:log},stdio:['ignore','pipe','pipe']});
 let stdout='',stderr='';child.stdout.on('data',x=>stdout+=x);child.stderr.on('data',x=>stderr+=x);
 t.after(async()=>{if(child.exitCode===null){child.kill();await new Promise(resolve=>child.once('exit',resolve));}fs.rmSync(dir,{recursive:true,force:true});});
 async function until(check){for(let i=0;i<400;i++){const result=await check();if(result)return result;await new Promise(resolve=>setTimeout(resolve,25));}throw Error('Timed out '+stderr);}
 const port=await until(()=>/PORT:(\d+)/.exec(stdout)?.[1]);const request=(id,quality,method='GET')=>fetch('http://127.0.0.1:'+port+'/api/desktop/transcribe?videoId='+id+'&quality='+quality,{method,headers:{'X-Immersed-Request':'1'}}).then(r=>r.json());
 const balanced=await request('aaaaaaaaaaa','balanced');assert.equal(balanced.cues.length,1);assert.equal(balanced.cues[0].text,'日本語です');const balancedFile = path.join(cache, 'aaaaaaaaaaa-balanced.json');
 assert.deepEqual(JSON.parse(fs.readFileSync(balancedFile, 'utf8')), legacy);
 assert.equal(fs.existsSync(balancedFile + '.rolling-v1.bak'), false);
 await request('aaaaaaaaaaa', 'balanced', 'POST');
 assert.deepEqual(JSON.parse(fs.readFileSync(balancedFile + '.rolling-v1.bak', 'utf8')), legacy);
 assert.equal((await request('aaaaaaaaaaa','accurate')).status,'idle');await request('aaaaaaaaaaa','accurate','POST');
 const recognized=await until(async()=>{const d=await request('aaaaaaaaaaa','accurate');return d.status==='ready'&&d;});assert.equal(recognized.cues[0].text,'音声からの字幕');
 const calls=fs.readFileSync(log,'utf8').trim().split('\n').map(JSON.parse);assert.equal(calls.length,1);assert.equal(calls[0].context,'詩人・山田太郎。 読書倶楽部');
 await request('bbbbbbbbbbb','accurate','POST');const creator=await until(async()=>{const d=await request('bbbbbbbbbbb','accurate');return d.status==='ready'&&d;});assert.equal(creator.source,'human');assert.equal(creator.cues.length,1);assert.equal(fs.readFileSync(log,'utf8').trim().split('\n').length,1);
});

test("provider-wide throttling preserves imported and cached captions", {timeout:15000}, async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"immersed-provider-"));
 const tool=path.join(dir,"yt-dlp"),log=path.join(dir,"calls");
 fs.writeFileSync(tool,`#!/usr/bin/env node
 const fs=require("fs"),a=process.argv.slice(2),out=a[a.indexOf("-o")+1];
 fs.appendFileSync(process.env.CALLS,JSON.stringify(a)+"\\n");
 if(a.at(-1).includes("ccccccccccc")){
 fs.writeFileSync(out.replace("%(ext)s","info.json"),JSON.stringify({subtitles:{ja:[]}}));
 fs.writeFileSync(out.replace("%(ext)s","ja.json3"),JSON.stringify({events:[{tStartMs:1000,dDurationMs:2000,segs:[{utf8:"晴れです"}]}]}));
 } else {
 fs.writeFileSync(out.replace("%(ext)s","ja.json3"),"{");
 console.error("ERROR: Unable to download video subtitles for 'ja': HTTP Error 429: Too Many Requests");
 }`,{mode:0o755});
 const child=spawn(process.execPath,["-e",`const s=require('./desktop/server.cjs').server;s.listen(0,'127.0.0.1',()=>console.log('PORT:'+s.address().port));`],{cwd:path.join(__dirname,".."),env:{...process.env,PATH:dir+path.delimiter+process.env.PATH,IMMERSED_APP_HOME:"",IMMERSED_DATA_ROOT:dir,CALLS:log},stdio:["ignore","pipe","inherit"]});
 let stdout="";child.stdout.on("data",x=>stdout+=x);
 t.after(async()=>{if(child.exitCode===null){child.kill();await new Promise(r=>child.once("exit",r));}fs.rmSync(dir,{recursive:true,force:true});});
 async function until(check){for(let i=0;i<300;i++){const r=await check();if(r)return r;await new Promise(r=>setTimeout(r,25));}assert.fail("fixture timeout");}
 const port=await until(()=>/PORT:(\d+)/.exec(stdout)?.[1]);
 const req=(route,id,method="GET",body,quality="balanced",headers={"X-Immersed-Request":"1"})=>fetch("http://127.0.0.1:"+port+"/api/desktop/"+route+"?videoId="+id+"&quality="+quality,{method,body,headers});
 const get=async(id,quality="balanced")=>(await req("transcribe",id,"GET",undefined,quality)).json();
 await req("transcribe","ccccccccccc","POST");
 const ready=await until(async()=>{const r=await get("ccccccccccc");return r.status==="ready"&&r;});
 assert.equal(ready.source,"human");
 await req("transcribe","aaaaaaaaaaa","POST");
 const denied=await until(async()=>{const r=await get("aaaaaaaaaaa");return r.status==="unavailable"&&r;});
 assert.equal(denied.code,"youtube_rate_limited");assert.ok(denied.retryAt>Date.now());
 const blocked=await (await req("transcribe","bbbbbbbbbbb","POST",undefined,"accurate")).json();
 assert.equal(blocked.retryAt,denied.retryAt);
 assert.equal((await get("bbbbbbbbbbb","accurate")).code,denied.code);
 assert.equal((await (await req("transcribe","ccccccccccc","POST")).json()).status,"ready");
 const srt="1\n00:00:01,000 --> 00:00:03,000\n今日は晴れです。\n";
 assert.equal((await req("transcript-import","bbbbbbbbbbb","POST",srt,"balanced",{})).status,403);
 assert.equal((await req("transcript-import","bad","POST",srt)).status,400);
 const imported=await (await req("transcript-import","bbbbbbbbbbb","POST",srt)).json();
 assert.equal(imported.imported,true);
 assert.equal((await get("bbbbbbbbbbb","accurate")).cues[0].text,"今日は晴れです。");
 assert.equal((await req("transcript-import","bbbbbbbbbbb","POST",new Uint8Array([255]))).status,400);
 assert.equal((await get("bbbbbbbbbbb")).cues[0].text,"今日は晴れです。");
 const vtt="WEBVTT\n\n00:01.000 --> 00:02.000\n明日も晴れ。";
 assert.equal((await (await req("transcript-import","bbbbbbbbbbb","POST",vtt)).json()).cues[0].text,"明日も晴れ。");
 const calls=fs.readFileSync(log,"utf8").trim().split("\n").map(JSON.parse);
 assert.equal(calls.length,2); assert.ok(calls.every(a=>a.includes("--write-subs")));
 const {createYouTubeGate,youtubeAccessFailure}=require("../desktop/youtube-errors.cjs");
 let now=10000000; const gateFile=path.join(dir,"gate.json"),gate=createYouTubeGate(gateFile,()=>now);
 assert.equal(gate.record(youtubeAccessFailure("HTTP Error 429")).retryAt,now+60000);
 assert.equal(createYouTubeGate(gateFile,()=>now).current().retryAt,now+60000);
 now+=60000;
 assert.equal(gate.record(youtubeAccessFailure("HTTP Error 429")).retryAt,now+120000);
 now+=120000;
 assert.equal(gate.record(youtubeAccessFailure("sign in to confirm you're not a bot")).retryAt,now+900000);
 const {abemaURL,abemaLinks}=require("../desktop/discovery.js");
 assert.equal(abemaURL("https://abema.tv/video/episode/19-174_s1_p1?ref=example"), "https://abema.tv/video/episode/19-174_s1_p1");
 assert.equal(abemaURL("https://abema.tv/video/title/19-174"), "https://abema.tv/video/title/19-174");
 assert.equal(abemaURL("https://abema.tv/channels/news-plus/slots/B2fq6DCqxTbmTV"), "https://abema.tv/channels/news-plus/slots/B2fq6DCqxTbmTV");
 assert.equal(abemaURL("https://abema.tv/video/episode/one/two"), null);
 assert.equal(abemaURL("https://abema.tv/now-on-air"), "https://abema.tv/");
 for(const [,url] of abemaLinks) assert.equal(abemaURL(url),url);
 for(const url of ["http://abema.tv/now-on-air","https://abema.tv.evil.test/now-on-air","https://user@abema.tv/now-on-air","https://abema.tv:444/now-on-air","https://abema.tv/oauth","https://abema.tv/now-on-air/%2e%2e/other"]) assert.equal(abemaURL(url),null);
 assert.equal(abemaURL("https://abema.tv/now-on-air/abema-news?tracking=x#foo"),"https://abema.tv/now-on-air/abema-news");
});
