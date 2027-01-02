"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const os=require("node:os");
const path=require("node:path");

function silenceWav() {
  const samples=8000, wav=Buffer.alloc(44+samples*2);
  wav.write("RIFF",0);wav.writeUInt32LE(wav.length-8,4);wav.write("WAVEfmt ",8);
  wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(samples,24);wav.writeUInt32LE(samples*2,28);
  wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);
  wav.write("data",36);wav.writeUInt32LE(samples*2,40);
  return wav;
}

test("portable media recovery: missing, empty, and nonregular owned file return clean unavailable responses",async t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),"immersed-media-recovery-"));
  process.env.IMMERSED_DATA_ROOT=home;
  process.env.IMMERSED_INSTALL_CHANNEL="portable";
  const {server}=require("../desktop/server.cjs");
  await new Promise(r=>server.listen(0,"127.0.0.1",r));
  t.after(async()=>{
    server.closeAllConnections();
    await new Promise(r=>server.close(r));
    fs.rmSync(home,{recursive:true,force:true});
  });
  const base="http://127.0.0.1:"+server.address().port;
  const fixture=silenceWav();
  const imported=await fetch(base+"/api/desktop/import?name=synthetic-silence.wav",{
    method:"POST",headers:{"X-Immersed-Request":"1"},body:fixture
  });
  assert.equal(imported.status,201);
  const item=await imported.json();
  const mediaURL=base+"/api/desktop/media?id="+encodeURIComponent(item.id);
  const folder=path.join(home,".data/mac-library");
  const manifest=path.join(folder,"library.json");
  const record=JSON.parse(fs.readFileSync(manifest,"utf8")).find(x=>x.id===item.id);
  const owned=path.join(folder,record.file);
  const progressURL=base+"/api/desktop/progress?id="+encodeURIComponent(item.id);
  const progress=await fetch(progressURL,{method:"PUT",headers:{"X-Immersed-Request":"1"},body:JSON.stringify({position:0.4,rate:1.25})});
  assert.equal(progress.status,200);
  const before=fs.readFileSync(manifest,"utf8");
  async function request(opts={}) {
    const r=await fetch(mediaURL,{...opts,signal:AbortSignal.timeout(5000)});
    return {status:r.status,length:r.headers.get("content-length"),
      range:r.headers.get("content-range"),bytes:Buffer.from(await r.arrayBuffer())};
  }
  const full=await request();
  assert.equal(full.status,200);assert.deepEqual(full.bytes,fixture);
  const head=await request({method:"HEAD"});
  assert.equal(head.status,200);assert.equal(head.length,String(fixture.length));assert.equal(head.bytes.length,0);
  const part=await request({headers:{Range:"bytes=1-3"}});
  assert.equal(part.status,206);assert.equal(part.range,"bytes 1-3/"+fixture.length);assert.deepEqual(part.bytes,fixture.subarray(1,4));
  const suffix=await request({headers:{Range:"bytes=-7"}});
  assert.equal(suffix.status,206);assert.deepEqual(suffix.bytes,fixture.subarray(-7));
  const bad=await request({headers:{Range:"bytes=999999-"}});
  assert.equal(bad.status,416);assert.equal(bad.range,"bytes */"+fixture.length);
  const measured=[];
  async function unavailable(kind) {
    for(const opts of [{method:"HEAD"},{},{headers:{Range:"bytes=0-31"}}]){
      try {const r=await request(opts);measured.push({kind,method:opts.method||"GET",range:!!opts.headers,status:r.status,bytes:r.bytes.length});}
      catch(error){measured.push({kind,method:opts.method||"GET",range:!!opts.headers,error:error.name});}
    }
  }
  fs.truncateSync(owned,0);
  await unavailable("empty");
  fs.unlinkSync(owned);
  await unavailable("missing");
  fs.mkdirSync(owned);
  await unavailable("directory");
  fs.rmdirSync(owned);
  const other=path.join(home,"synthetic-other.wav");
  fs.writeFileSync(other,fixture);
  try {
    fs.symlinkSync(other,owned,"file");
    await unavailable("symlink");
    fs.unlinkSync(owned);
  } catch(error) {
    if(!["EPERM","EACCES","ENOSYS"].includes(error.code))throw error;
  }
  // Restore the exact owned synthetic bytes; the record and learning position
  // must remain intact even though reads previously failed.
  fs.writeFileSync(owned,fixture);
  assert.equal((await request()).status,200);
  // Repeated metadata and unsatisfiable range reads must close descriptors.
  const fdCount=()=>{try{return fs.readdirSync("/proc/self/fd").length;}catch{return null;}};
  const descriptors=fdCount();
  for(let i=0;i<12;i++){
    assert.equal((await request({method:"HEAD"})).status,200);
    assert.equal((await request({headers:{Range:"bytes=999999-"}})).status,416);
  }
  if(descriptors!==null)assert.ok(fdCount()<=descriptors+2,"descriptor count grew during HEAD/416");
  assert.equal(fs.readFileSync(manifest,"utf8"),before);
  const restoredProgress=await (await fetch(progressURL)).json();
  assert.equal(restoredProgress.position,0.4);assert.equal(restoredProgress.rate,1.25);
  assert.equal((await fetch(base+"/api/desktop/media?id=not-existing")).status,404);
  assert.equal((await fetch(base+"/api/desktop/health")).status,200);
  console.log(JSON.stringify(measured));
  for(const x of measured)assert.equal(x.status,410,JSON.stringify(x));
  assert.ok(measured.every(x=>x.bytes===0),"unavailable response must not disclose local paths");
});
