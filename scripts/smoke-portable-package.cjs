// Packed Electron backend + independent Chromium renderer smoke test.
// This is not a native Electron window test. Uses only synthetic local media.
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path'), os=require('node:os'), {spawn,execFileSync}=require('node:child_process');
const {chromium}=require('playwright-core');
(async()=>{
 const [exe, browserExecutable] = process.argv.slice(2);
 if (!exe || !browserExecutable) throw Error("Usage: node scripts/smoke-portable-package.cjs /path/to/immersed /path/to/chromium");
 const binary=path.resolve(exe), packageDir=path.dirname(binary), runtime=path.join(packageDir,'resources/app');
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'immersed-portable-qa-')), cache=path.join(home,'.data/mac-transcripts-v2');
 const subtitleFile=path.join(home,'original.srt'), videoFile=path.join(home,'original.webm');
 fs.writeFileSync(subtitleFile,'1\n00:00:00,000 --> 00:00:02,000\n今日は晴れです。\n\n2\n00:00:02,000 --> 00:00:05,000\n明日は図書館に行きます。\n');
 execFileSync('ffmpeg',['-nostdin','-v','error','-y','-f','lavfi','-i','color=blue:s=320x180:r=10:d=5','-i',subtitleFile,'-map','0:v:0','-map','1:s:0','-c:v','libvpx-vp9','-deadline','realtime','-cpu-used','6','-threads','2','-c:s','webvtt','-metadata:s:s:0','language=jpn',videoFile]);
 fs.mkdirSync(cache,{recursive:true});fs.writeFileSync(path.join(cache,'youtube-cooldown.json'),JSON.stringify({code:'youtube_rate_limited',attempts:1,retryAt:Date.now()+600000}));
 const server=spawn(binary,['-e',`const s=require('./desktop/server.cjs').server;s.listen(0,'127.0.0.1',()=>console.log('PORT:'+s.address().port));`],{cwd:runtime,env:{...process.env,ELECTRON_RUN_AS_NODE:'1',IMMERSED_INSTALL_CHANNEL:'portable',IMMERSED_APP_HOME:'',IMMERSED_DATA_ROOT:home,IMMERSED_BASE_PYTHON:'python3'},stdio:['ignore','pipe','inherit']});
 let output='', spawnError;
 server.stdout.on('data',d=>output+=d);
 server.on('error',error=>{spawnError=error;});
 let browser;
 try{
   const deadline=Date.now()+45000;
   while (!/PORT:(\d+)/.test(output) && Date.now()<deadline) {
     if (spawnError) throw spawnError;
     if (server.exitCode!==null || server.signalCode!==null)
       throw Error('Bundled Electron service exited before startup: '+(server.exitCode??server.signalCode));
     await new Promise(r=>setTimeout(r,50));
   }
   const port=/PORT:(\d+)/.exec(output)?.[1];assert.ok(port,'bundled Electron runtime service did not start within 45 seconds');
   const base='http://127.0.0.1:'+port;
   const req=async(route,params={},method='GET',body)=>{ const r=await fetch(base+'/api/desktop/'+route+'?'+new URLSearchParams(params),{method,body,headers:{'X-Immersed-Request':'1'}}); return {status:r.status,data:await r.json()}; };
   let html=await (await fetch(base)).text();assert.match(html,/data-portable="true"/);
   assert.deepEqual((await req('library')).data.items,[]);
   const invalid=await req('import',{name:'fixture.txt'},'POST','fixture');assert.equal(invalid.status,400);
   const imported=await req('import',{name:'original.webm'},'POST',fs.readFileSync(videoFile));assert.equal(imported.status,201);const id=imported.data.id;
   const actual=await req('local-transcript',{id,quality:'accurate'},'POST');
   assert.equal(actual.data.source,'human');assert.equal(actual.data.cues.length,2);assert.equal(actual.data.cues[1].text,'明日は図書館に行きます。');
   const media=await fetch(base+'/api/desktop/media?'+new URLSearchParams({id}),{headers:{Range:'bytes=0-31'}});assert.equal(media.status,206);assert.equal((await media.arrayBuffer()).byteLength,32);
   const blocked=await req('transcribe',{videoId:'aaaaaaaaaaa'},'POST');assert.equal(blocked.data.code,'youtube_rate_limited');
   assert.equal((await req('transcript-import',{videoId:'aaaaaaaaaaa'},'POST','WEBVTT\n\n00:00.000 --> 00:02.000\n今日は晴れです。')).data.imported,true);
   assert.equal((await req('transcribe',{videoId:'aaaaaaaaaaa',quality:'accurate'})).data.cues[0].text,'今日は晴れです。');
   assert.equal((await req('transcript-import',{videoId:'aaaaaaaaaaa'},'POST','1\n00:00:00,000 --> 00:00:02,000\n今日は晴れです。')).data.imported,true);
   assert.equal((await req('transcript-import',{videoId:'aaaaaaaaaaa'},'POST',new Uint8Array([255]))).status,400);
   assert.equal((await req('transcribe',{videoId:'aaaaaaaaaaa'})).data.cues[0].text,'今日は晴れです。');
   assert.equal((await req('progress',{id},'PUT',JSON.stringify({position:1.25,rate:1.25}))).status,200);
   assert.equal((await req('progress',{id})).data.position,1.25);
   assert.equal((await req('library')).data.items.length,1);
   console.log('PASS packaged Electron Node service: portable shell, real FFmpeg import/captions, range, library, progress, SRT/VTT, provider cooldown, invalid data preservation');
   browser=await chromium.launch({executablePath:path.resolve(browserExecutable),headless:true});
   const page=await browser.newPage({viewport:{width:1280,height:800}});let external=[],search=[];
   await page.route('**/*',e=>{const u=new URL(e.request().url());if(u.hostname!=='127.0.0.1'){external.push(u.href);return e.abort();}if(u.pathname==='/api/desktop/search')search.push(u.href);return e.continue()});
   await page.goto(base);
   await page.locator('#libraryButton').click();await page.getByRole('button',{name:'Study',exact:true}).click();
   await page.locator('#video video').waitFor({state:'visible'});
   await page.waitForFunction(()=>document.querySelector('#video video')?.readyState>=1);
   await page.waitForFunction(()=>!document.querySelector('#findSubtitle').disabled);
   await page.keyboard.press('/'); await page.getByRole('searchbox',{name:'Search available subtitles'}).fill('図書館');
   await page.getByRole('searchbox',{name:'Search available subtitles'}).press('Enter');await page.waitForFunction(()=>Math.abs(document.querySelector('#video video')?.currentTime-2.015)<0.1);
   const metadata=await page.locator('#video video').evaluate(v=>({duration:v.duration,currentTime:v.currentTime,paused:v.paused}));assert.ok(metadata.duration>=4.9);
   await page.locator('#video video').evaluate(v=>v.play()); await page.waitForFunction(()=>document.querySelector('#video video')?.currentTime>2.2);await page.locator('#video video').evaluate(v=>v.pause());
   await page.locator('#query').fill('https://abema.tv/now-on-air/abema-news?ref=fixture');
   await page.locator('#query').press('Enter');await page.getByRole('region',{name:'ABEMA Live TV'}).waitFor();
   assert.match(await page.locator('#abemaStatus').textContent(), /available in Immersed for macOS/);
   assert.equal(search.length,0);assert.equal(external.filter(v=>v.includes('abema.tv')).length,0);
   console.log('PASS actual packaged renderer in existing Chromium: library, media playback, keyboard / and Enter seek, ABEMA Mac availability, no provider traffic');
 }finally{await browser?.close();server.kill(); if(server.pid && server.exitCode===null && server.signalCode===null)await new Promise(r=>server.once('close',r));fs.rmSync(home,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});
