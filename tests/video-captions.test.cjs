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

test('YouTube rate limits try one local speech fallback while verification stops and usable captions remain', { timeout: 15000 }, async t => {
 const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'immersed-youtube-access-'));
 const log = path.join(dir, 'calls');
 const tool = path.join(dir, 'yt-dlp');
 const library = path.join(dir, '.data/mac-library');
 fs.mkdirSync(library, { recursive: true });
 fs.writeFileSync(path.join(library, 'saved.mp4'), 'fixture');
 fs.writeFileSync(path.join(library, 'library.json'), JSON.stringify([
   { id: 'local', file: 'saved.mp4', videoId: 'eeeeeeeeeee', duration: 60, progress: { position: 11 } },
 ]));
 fs.writeFileSync(tool, `#!/usr/bin/env node
 const fs = require('node:fs');
 const args = process.argv.slice(2);
 const id = args.at(-1).split('=').at(-1);
 const captions = args.includes('--write-subs');
 fs.appendFileSync(process.env.CALLS, JSON.stringify({ id, captions }) + '\\n');
 if (id === 'ddddddddddd') {
   const output = args[args.indexOf('-o') + 1];
   if (captions) {
     console.error("ERROR: Unable to download video subtitles for 'ja': HTTP Error 429: Too Many Requests");
     fs.writeFileSync(output.replace('%(ext)s', 'info.json'), JSON.stringify({
       formats: [{ acodec: 'opus' }], subtitles: { ja: [] },
     }));
     fs.writeFileSync(output.replace('%(ext)s', 'ja.json3'), '{');
   } else {
     if (!args.includes('--extractor-retries') || args[args.indexOf('--extractor-retries') + 1] !== '0') process.exit(2);
     fs.writeFileSync(output.replace('%(ext)s', 'webm'), 'audio');
   }
   process.exit(0);
 }
 if (id === 'aaaaaaaaaaa' && captions) console.error("ERROR: Unable to download video subtitles for 'ja': HTTP Error 429: Too Many Requests");
 if (id === 'aaaaaaaaaaa' && !captions) console.error('WARNING: HTTP Error 429: Too Many Requests');
 if (id === 'bbbbbbbbbbb') {
   console.error("ERROR: [youtube] ug2v_FjRUUk: Sign in to confirm you’re not a bot. See https://github.com/yt-dlp/yt-dlp/wiki/FAQ#how-do-i-pass-cookies-to-yt-dlp for how to manually pass cookies. Also see https://github.com/yt-dlp/yt-dlp/wiki/Extractors#exporting-youtube-cookies for tips on effectively exporting YouTube cookies");
 }
 if (id === 'ccccccccccc' && captions) {
   const output = args[args.indexOf('-o') + 1];
   fs.writeFileSync(output.replace('%(ext)s', 'info.json'), JSON.stringify({ subtitles: { ja: [] } }));
   fs.writeFileSync(output.replace('%(ext)s', 'ja.json3'), JSON.stringify({ events: [{tStartMs: 0, dDurationMs: 1500, segs: [{utf8: '日本語です'}]}] }));
 }
 process.exitCode = captions && id !== 'bbbbbbbbbbb' ? 0 : 1;
 `, {mode: 0o755});
 const ffprobe = path.join(dir, 'ffprobe');
 fs.writeFileSync(ffprobe, '#!/usr/bin/env node\nconsole.log("4");', {mode: 0o755});
 const python = path.join(dir, 'python');
 fs.writeFileSync(python, `#!/usr/bin/env node
 require('node:readline').createInterface({input:process.stdin}).on('line', line => {
   const { id } = JSON.parse(line);
   console.log(JSON.stringify({id, status:'ready', cues:[{start:0,end:4,text:'音声からの字幕'}]}));
 });
 `, {mode: 0o755});
 const child = spawn(process.execPath, ['-e', `
   const { server } = require('./desktop/server.cjs');
   server.listen(0, '127.0.0.1', () => console.log('PORT:' + server.address().port));
 `], {
   cwd: path.join(__dirname, '..'),
   env: { ...process.env, PATH: dir + path.delimiter + process.env.PATH,
     IMMERSED_APP_HOME: '', IMMERSED_DATA_ROOT: dir, IMMERSED_PYTHON: python, CALLS: log },
   stdio: ['ignore', 'pipe', 'inherit'],
 });
 t.after(async () => {
   if (child.exitCode === null && child.signalCode === null) {
     child.kill();
     await new Promise(resolve => child.once('exit', resolve));
   }
   fs.rmSync(dir, { recursive: true, force: true });
 });
 // Use the child service's listening port without a fixed port or real provider call.
 let stdout = '';
 child.stdout.on('data', data => { stdout += data; });
 const until = async check => {
   for (let attempt = 0; attempt < 200; attempt++) {
     const result = await check();
     if (result) return result;
     await new Promise(resolve => setTimeout(resolve, 25));
   }
   assert.fail('Timed out waiting for the fixture service');
 };
 const port = await until(() => /PORT:(\d+)/.exec(stdout)?.[1]);
 const base = 'http://127.0.0.1:' + port + '/api/desktop/';
 const request = (route, id, method = 'GET') => fetch(base + route + '?videoId=' + id, {
   method, headers: { 'X-Immersed-Request': '1' },
 });
 for (const [id, code] of [['aaaaaaaaaaa', 'youtube_rate_limited'], ['bbbbbbbbbbb', 'youtube_verification_required']]) {
   await request('transcribe', id, 'POST');
   const denied = await until(async () => {
     const value = await (await request('transcribe', id)).json();
     return value.status === 'unavailable' && value;
   });
   assert.equal(denied.code, code);
   assert.match(denied.message, /^YouTube .*open a local media file\.$/);
   assert.doesNotMatch(JSON.stringify(denied), /cookies|yt-dlp|github/i);
   assert.ok(denied.retryAt > Date.now());
   const retried = await (await request('transcribe', id, 'POST')).json();
   assert.equal(retried.retryAt, denied.retryAt);
 }
 const attempted = fs.readFileSync(log, 'utf8').trim().split('\n').map(JSON.parse);
 assert.deepEqual(attempted.filter(call => call.id === 'aaaaaaaaaaa'), [
   { id: 'aaaaaaaaaaa', captions: true }, { id: 'aaaaaaaaaaa', captions: false },
 ]);
 assert.deepEqual(attempted.filter(call => call.id === 'bbbbbbbbbbb'), [
   { id: 'bbbbbbbbbbb', captions: true },
 ]);
 await request('transcribe', 'ccccccccccc', 'POST');
 const result = await until(async () => {
   const value = await (await request('transcribe', 'ccccccccccc')).json();
   return value.status === 'ready' && value;
 });
 assert.equal(result.source, 'human');
 assert.equal(result.cues[0].text, '日本語です');
 const calls = fs.readFileSync(log, 'utf8').trim().split('\n').map(JSON.parse);
 assert.deepEqual(calls, [
   { id: 'aaaaaaaaaaa', captions: true }, { id: 'aaaaaaaaaaa', captions: false },
   { id: 'bbbbbbbbbbb', captions: true }, { id: 'ccccccccccc', captions: true },
 ]);
 await request('transcribe', 'ddddddddddd', 'POST');
 const generated = await until(async () => {
   const value = await (await request('transcribe', 'ddddddddddd')).json();
   return value.status === 'ready' && value;
 });
 assert.equal(generated.cues[0].text, '音声からの字幕');
 const withAudio = fs.readFileSync(log, 'utf8').trim().split('\n').map(JSON.parse);
 assert.deepEqual(withAudio.slice(calls.length), [
   { id: 'ddddddddddd', captions: true }, { id: 'ddddddddddd', captions: false },
 ]);
 assert.deepEqual(await (await request('video-info', 'eeeeeeeeeee')).json(), { localMediaId: 'local', localPosition: 11 });
 const cues = [{ start: 1, end: 3, text: 'ローカル字幕です。' }];
 const cached = path.join(dir, '.data/mac-transcripts-v2', 'eeeeeeeeeee-imported.json');
 fs.writeFileSync(cached, JSON.stringify(cues));
 const imported = await (await request('transcribe', 'eeeeeeeeeee', 'POST')).json();
 assert.equal(imported.imported, true);
 assert.deepEqual(imported.cues, cues);
 const local = await fetch(base + 'local-transcript?id=local&quality=accurate', {
   method: 'POST', headers: { 'X-Immersed-Request': '1' },
 });
 assert.deepEqual(await local.json(), imported);
 assert.equal(fs.readFileSync(log, 'utf8').trim().split('\n').length, withAudio.length);
 const info = await request('video-info', 'aaaaaaaaaaa');
 assert.equal(info.status, 429);
 assert.equal((await info.json()).code, 'youtube_rate_limited');
});
