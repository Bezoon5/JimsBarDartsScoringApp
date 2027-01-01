#!/usr/bin/env node
/* Camera accuracy test.
   Replays the app's own camera test recordings through the real scoring code and counts how many darts it gets right.

   Each recording is the set the app saves from "Record video clip": NAME-clip.mp4 (or .webm), NAME-log.json and
   optionally NAME-truth.json. Put them in one folder (recordings/ by default; it is not committed: the clips show
   the player's room) and run:

     node scripts/accuracy.js [folder] [--only NAME] [--json out.json] [--keep DIR] [--quiet]

   --keep saves each replay's camera log (NAME-replay.json) in DIR, to look into a miss.

   What counts as right: the scores the player ended up with for each visit in the log (the camera's darts with the
   player's fixes, undos and keyed darts applied). A player doesn't fix every wrong dart, so a NAME-truth.json can
   overrule visits: {"visits":{"9":["1","5","T3"]}} (visits are numbered from 1, as printed), or {"darts":[{"t":118.8,"label":"7"}]}
   to correct the dart the log scored at that time ("7|T7" accepts either). Misses are left out of the count.

   The clip is stepped four looks a second with a fake clock, the same pace as the app's camera, so a run gives the
   same answer every time. The clip's pictures are taken out
   with ffmpeg once and kept in FOLDER/.frames.
   Needs: npm install (Playwright) and ffmpeg.

   Dart pictures (4.13): the zips from "Save dart pictures" can go in the same folder, just as they were sent. Every dart's
   before and after pictures are put through today's scoring code (without what the app had learned), and the result is
   set beside what the app scored on the night. Darts that were undone, keyed in by hand or thrown at the bull-off are left out. */
'use strict';
const fs=require('fs'),path=require('path'),http=require('http'),{execFileSync}=require('child_process');
let chromium;try{({chromium}=require('@playwright/test'))}catch{({chromium}=require('playwright'))}

const args=process.argv.slice(2),opt={dir:'recordings',only:null,json:null,quiet:false};
for(let i=0;i<args.length;i++){const a=args[i];if(a==='--only')opt.only=args[++i];else if(a==='--json')opt.json=args[++i];else if(a==='--quiet')opt.quiet=true;else if(a==='--keep')opt.keep=args[++i];else opt.dir=a}
const ROOT=path.resolve(__dirname,'..'),DIR=path.resolve(opt.dir);

// ---- what the player ended up with, visit by visit ----
function truthFromLog(L,over){const V=[];let cur={darts:[],start:0};const fixes=[],live=v=>v.darts.filter(d=>!d.gone);
  const close=t=>{cur.end=t;V.push(cur);cur={darts:[],start:t}};
  // a visit ends when the darts come out, or when a fourth dart arrives (the app moves on to the next player after three)
  const add=d=>{if(live(cur).length>=3)close(d.t-.01);cur.darts.push(d)};
  for(const e of L.events){const t=e.t;
    if(e.type==='det')add({label:e.label,t,x:e.x,y:e.y,cam:true});
    else if(e.type==='input')add({label:e.label,t,key:true});
    else if(e.type==='fix'){// i counts the darts still standing, in this visit or (with none thrown yet) the one just finished
      const v=live(cur).length||!V.length?cur:V[V.length-1],d=live(v)[e.i];if(!d)continue;fixes.push({d,was:d.label});if(e.to==='none')d.gone=true;else d.label=e.to}
    else if(e.type==='fixundo'){const f=fixes.pop();if(f){f.d.label=f.was;f.d.gone=false}}
    else if(e.type==='undo'){// takes back the last dart (of the visit just finished, if this one has none yet)
      if(!live(cur).length&&V.length){const p=V.pop();cur={darts:p.darts,start:p.start}}const l=live(cur);if(l.length)l[l.length-1].gone=true}
    else if(e.type==='cleared'||e.type==='takeout'){if(live(cur).length)close(t);else cur={darts:[],start:t}}}
  if(live(cur).length)close(L.seconds||1e9);
  const lab=()=>{for(const v of V)v.labels=live(v).map(d=>d.label)};lab();
  if(over){for(const o of over.darts||[])for(const v of V)for(const d of live(v))if(Math.abs(d.t-o.t)<.05)d.label=o.label;lab();
    for(const[k,l]of Object.entries(over.visits||{}))if(V[k-1])V[k-1].labels=l}
  return V}
// how many of the visit's darts (not misses) the replay scored the same, as a count of matching labels
function match(want,got){const g=got.slice();let ok=0;for(const w of want){const alt=w.split('|'),i=g.findIndex(l=>alt.includes(l));if(i>=0){ok++;g.splice(i,1)}}return{ok,extra:g.filter(l=>l!=='Miss').length}}

// ---- a small file server that can serve part of a file (the video needs it to jump around) ----
function serve(){const types={'.html':'text/html','.js':'text/javascript','.json':'application/json','.webm':'video/webm','.png':'image/png','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
  const srv=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]);const f=p.startsWith('/__clips/')?path.join(DIR,p.slice(9)):path.join(ROOT,p==='/'?'index.html':p);
    if(!f.startsWith(ROOT)&&!f.startsWith(DIR)||!fs.existsSync(f)||!fs.statSync(f).isFile()){r.writeHead(404);r.end();return}
    const size=fs.statSync(f).size,ty=types[path.extname(f)]||'application/octet-stream',m=/bytes=(\d*)-(\d*)/.exec(q.headers.range||'');
    if(m){const a=+(m[1]||0),b=Math.min(size-1,m[2]?+m[2]:size-1);r.writeHead(206,{'Content-Type':ty,'Accept-Ranges':'bytes','Content-Range':`bytes ${a}-${b}/${size}`,'Content-Length':b-a+1});fs.createReadStream(f,{start:a,end:b}).pipe(r)}
    else{r.writeHead(200,{'Content-Type':ty,'Accept-Ranges':'bytes','Content-Length':size});fs.createReadStream(f).pipe(r)}});
  return new Promise(ok=>srv.listen(0,'127.0.0.1',()=>ok(srv)))}

// the clip's pictures, four a second, made once with ffmpeg and kept beside the recordings (in .frames/NAME/). Feeding the
// app still pictures, rather than jumping about a video, gives exactly the same pictures on every run.
function framesFor(name){const clip=['-clip.mp4','-clip.webm','-clip.mov'].map(x=>path.join(DIR,name+x)).find(f=>fs.existsSync(f));if(!clip)return null;
  const d=path.join(DIR,'.frames',name),done=path.join(d,'done');if(fs.existsSync(done)&&fs.statSync(done).mtimeMs>=fs.statSync(clip).mtimeMs)return fs.readdirSync(d).filter(f=>f.endsWith('.jpg')).length;
  fs.rmSync(d,{recursive:true,force:true});fs.mkdirSync(d,{recursive:true});if(!opt.quiet)console.log(`  taking the pictures out of ${path.basename(clip)}…`);
  execFileSync('ffmpeg',['-v','error','-i',clip,'-vf','fps=4','-q:v','2','-start_number','0',path.join(d,'%05d.jpg')]);fs.writeFileSync(done,'');return fs.readdirSync(d).filter(f=>f.endsWith('.jpg')).length}

async function replay(br,port,name,L){const pre=fs.readFileSync(path.join(ROOT,'index.html'),'utf8').includes("'oche.")?'oche.':'dartsapp.';
  const c=await br.newContext({viewport:{width:1180,height:820}}),p=await c.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(([cal,pre,st])=>{const s=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
    s(pre+'calpts',cal.pts);s(pre+'H',cal.H);s(pre+'K',cal.k);s(pre+'auto',true);if(st){if(st.sens!=null)s(pre+'sens',st.sens);if(st.tip)s(pre+'tip',st.tip)}s(pre+'tvview','off');s(pre+'closeAsk','never');
    let T=1e6;const D0=Date.now();window.__adv=ms=>{T+=ms};performance.now=()=>T;Date.now=()=>D0+T;
    navigator.mediaDevices.getUserMedia=async()=>{const cv=document.createElement('canvas');cv.width=1280;cv.height=720;cv.getContext('2d').fillRect(0,0,9,9);return cv.captureStream(5)}},[L.calibration,pre,L.settings]);
  await p.goto(`http://127.0.0.1:${port}/index.html`);await p.locator('#enterBtn').click();await p.locator('#modeSeg button[data-v="x01"]').click();
  if(await p.locator('#wizNext').count())await p.locator('#wizNext').click();else await p.locator('#stepNext').click();
  await p.locator('#startGame').click();
  const log=await p.evaluate(async([name,n])=>{let pic=null;// the camera's picture is whatever still is on show
    const draw=CanvasRenderingContext2D.prototype.drawImage;CanvasRenderingContext2D.prototype.drawImage=function(src,...a){return draw.call(this,src===vid&&pic?pic:src,...a)};
    const ok=await camStart();if(!ok)return'the camera would not start';clearInterval(cam.timer);cam.stage='live';try{minimise()}catch{}
    const load=async k=>createImageBitmap(await(await fetch(`/__clips/.frames/${name}/${String(k).padStart(5,'0')}.jpg`)).blob());
    pic=await load(0);vid.srcObject=null;for(const[k,v]of[['readyState',4],['videoWidth',pic.width],['videoHeight',pic.height]])Object.defineProperty(vid,k,{get:()=>v,configurable:true});
    setH(cam.H,false);REC.on=true;REC.log=[];REC.t0=performance.now();window.recStop=()=>{};
    for(let k=0;k<n-1;k++){const old=pic;pic=await load(k);if(old&&old!==pic)old.close();window.__adv(250);tick()}return REC.log},[name,framesFor(name)]);
  await c.close();if(typeof log==='string')throw new Error(log);if(errs.length)throw new Error(errs[0]);return log}

// ---- dart pictures: read from the zip in memory (the app stores them without compression), nothing is unpacked to disk ----
function readZip(buf){let e=buf.length-22;while(e>=0&&buf.readUInt32LE(e)!==0x06054b50)e--;if(e<0)throw new Error('not a zip');const F=new Map();let p=buf.readUInt32LE(e+16);
  for(let i=buf.readUInt16LE(e+10);i>0;i--){const n=buf.readUInt16LE(p+28),name=buf.toString('utf8',p+46,p+46+n),at=buf.readUInt32LE(p+42),size=buf.readUInt32LE(p+24);if(buf.readUInt16LE(p+10)!==0)throw new Error('compressed again on the way: zip it without compression');
    const q=at+30+buf.readUInt16LE(at+26)+buf.readUInt16LE(at+28);F.set(name,buf.subarray(q,q+size));p+=46+n+buf.readUInt16LE(p+30)+buf.readUInt16LE(p+32)}return F}
// what a dart should be scored as: its final score, 'none' for a dart that wasn't there, null if the record can't say
const pictureTruth=e=>!e.before||!e.cal&&e.cal!==0||!['ok','fixed','removed','ghost'].includes(e.status)?null:e.final;
async function rescore(br,port,F,J){const p=await(await br.newContext({viewport:{width:1180,height:820}})).newPage();
  await p.addInitScript(()=>{let T=1e6;const D0=Date.now();window.__adv=ms=>{T+=ms};performance.now=()=>T;Date.now=()=>D0+T;
    navigator.mediaDevices.getUserMedia=async()=>{const cv=document.createElement('canvas');cv.width=1280;cv.height=720;cv.getContext('2d').fillRect(0,0,9,9);return cv.captureStream(5)}});
  await p.goto(`http://127.0.0.1:${port}/index.html`);await p.locator('#enterBtn').click();await p.locator('#modeSeg button[data-v="x01"]').click();await p.locator('#wizNext, #stepNext').click();await p.locator('#startGame').click();
  await p.evaluate(async()=>{window.__c=document.createElement('canvas');const draw=CanvasRenderingContext2D.prototype.drawImage;CanvasRenderingContext2D.prototype.drawImage=function(src,...a){return draw.call(this,src===vid?__c:src,...a)};
    if(!await camStart())throw new Error('the camera would not start');clearInterval(cam.timer);cam.stage='live';try{minimise()}catch{}vid.srcObject=null;
    for(const[k,g]of[['readyState',()=>4],['videoWidth',()=>__c.width],['videoHeight',()=>__c.height]])Object.defineProperty(vid,k,{get:g,configurable:true});
    cam.close='never';cam.vcheck='off';LEARN.on=false;DP.on=false;MR.keep=false;window.recStop=()=>{}});
  const out=[];for(const e of J.darts){const want=pictureTruth(e);if(want==null)continue;const uri=n=>'data:image/jpeg;base64,'+F.get(n).toString('base64');
    const got=await p.evaluate(async([c,b,a])=>{const load=async u=>createImageBitmap(await(await fetch(u)).blob()),B=await load(b),A=await load(a);[__c.width,__c.height]=c.video;
      const show=i=>{const g=__c.getContext('2d');g.fillRect(0,0,__c.width,__c.height);g.drawImage(i,c.roi.sx,c.roi.sy)},S0=turnsArr();
      const step=n=>{for(let k=0;k<n;k++){__adv(250);tick()}};
      S0.length=0;S.match.pending=null;S.match.over=false;S.edit=null;hideModal();Object.assign(cam,{pts:c.pts,k:c.k,ring:c.ring,liveRing:c.ring,corr:c.corr,tip:c.tip||'auto',sens:c.sens||cam.sens,auto:true,awaitRemoval:false,before:[],foot:[],looks:[],pieces:[],waitRef:null,quiet:0,noise:null,hist:null,settle:0,clearedAt:-1e9,calPend:null,prevEmpty:null});
      show(B);setH(c.H,false);step(6);REC.on=true;REC.log=[];REC.t0=performance.now();show(A);step(9);REC.on=false;B.close();A.close();return REC.log.filter(e=>e.type==='det').map(e=>e.label)},[J.cals[e.cal],uri(e.before),uri(e.after)]);
    const ok=l=>want==='none'?!l.length:l.includes(want);out.push({n:e.n,want,was:e.cam,got,okWas:e.cam===want,ok:ok(got),sure:!!(e.sure||e.status!=='ok')})}
  await p.context().close();return out}

// the replay's darts, with the ones it took off again (phantoms) left out
function replayDarts(log){const D=[];for(const e of log){if(e.type==='det')D.push({t:e.t,label:e.label,x:e.x,y:e.y});
  else if(e.type==='fix'&&e.how==='ghost'){for(let k=D.length-1;k>=0;k--)if(D[k].label===e.from&&!D[k].gone){D[k].gone=true;break}}
  else if(e.type==='fix'&&e.how==='look'){for(let k=D.length-1;k>=0;k--)if(D[k].label===e.from&&!D[k].gone){D[k].label=e.to;D[k].was=e.from;break}}}
  return D.filter(d=>!d.gone)}

module.exports={truthFromLog,replayDarts,readZip,pictureTruth};
if(require.main===module)(async()=>{if(!fs.existsSync(DIR)){console.error(`No recordings folder at ${DIR}`);process.exit(2)}
  const names=fs.readdirSync(DIR).filter(f=>f.endsWith('-log.json')).map(f=>f.slice(0,-9)).filter(n=>!opt.only||n===opt.only).sort();
  const zips=fs.readdirSync(DIR).filter(f=>f.endsWith('.zip')&&(!opt.only||f.startsWith(opt.only))).map(f=>({f,F:readZip(fs.readFileSync(path.join(DIR,f)))})).filter(z=>z.F.has('dart-pictures.json'));
  if(!names.length&&!zips.length){console.error('No NAME-log.json recordings or dart picture zips found in '+DIR);process.exit(2)}
  const srv=await serve(),port=srv.address().port,br=await chromium.launch(),out=[],OFF=[];let OK=0,ALL=0,EX=0;
  // the replays run side by side; the scores are worked out in order afterwards
  const runs=await Promise.all(names.map(async name=>{const L=JSON.parse(fs.readFileSync(path.join(DIR,name+'-log.json'),'utf8'));
    if(!framesFor(name))return{name,err:'no clip, skipped'};try{const log=await replay(br,port,name,L);if(opt.keep)fs.writeFileSync(path.join(opt.keep,name+'-replay.json'),JSON.stringify(log));return{name,L,log}}catch(e){return{name,err:'replay failed: '+e.message}}}));
  for(const{name,L,log,err}of runs){if(err){console.log(`${name}: ${err}`);continue}const tf=path.join(DIR,name+'-truth.json');
    const V=truthFromLog(L,fs.existsSync(tf)?JSON.parse(fs.readFileSync(tf,'utf8')):null),D=replayDarts(log);
    // line the two lists up in throwing order (a dart the player keyed in later still counts where it was thrown)
    const T=[];V.forEach((v,i)=>v.labels.forEach(l=>{if(l&&l!=='Miss')T.push({l,v:i,s:v.start,e:v.end})}));const G=D.filter(d=>d.label!=='Miss'),n=T.length,m=G.length;
    const ok2=(t,g)=>t.l.split('|').includes(g.label)&&g.t>t.s-10&&g.t<=t.e+10,A=[...Array(n+1)].map(()=>new Int16Array(m+1));
    for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)A[i][j]=ok2(T[i],G[j])?A[i+1][j+1]+1:Math.max(A[i+1][j],A[i][j+1]);
    for(let i=0,j=0;i<n&&j<m;){if(ok2(T[i],G[j])&&A[i][j]===A[i+1][j+1]+1){T[i].hit=G[j];G[j].hit=1;i++;j++}else if(A[i+1][j]>=A[i][j+1])i++;else j++}
    const ok=T.filter(t=>t.hit).length,all=n,ex=G.filter(g=>!g.hit).length;const rows=V.map((v,i)=>{const want=T.filter(t=>t.v===i);
      return{visit:i+1,from:v.start,to:v.end,want:v.labels,got:D.filter(d=>d.t>v.start&&d.t<=v.end+.01).map(d=>d.label),ok:want.filter(t=>t.hit).length,of:want.length,missed:want.filter(t=>!t.hit).map(t=>t.l),extra:G.filter(g=>!g.hit&&g.t>v.start&&g.t<=v.end+.01).map(g=>`${g.label}@${g.t}`)}});
    // 4.5: beds the app offered once the darts were out. They aren't counted as right above: they need the player's tap
    const offers=log.filter(e=>e.type==='pull').map(e=>{const r=rows.find(r=>e.t>r.from&&e.t<=r.to+3&&r.missed.some(l=>l.split('|').includes(e.to)));return{t:e.t,from:e.from,to:e.to,good:!!r}});OFF.push(...offers);
    OK+=ok;ALL+=all;EX+=ex;out.push({name,ok,of:all,extra:ex,visits:rows});
    console.log(`${name}: ${ok} of ${all} darts right${ex?`, ${ex} extra`:''}${offers.length?`, ${offers.length} offered as the darts came out (${offers.filter(o=>o.good).length} right)`:''}`);
    if(!opt.quiet)for(const r of rows)if(r.ok<r.of||r.extra.length)console.log(`  visit ${r.visit} (${r.from.toFixed(1)}–${r.to.toFixed(1)} s): wanted ${r.want.join(' ')}, camera ${r.got.join(' ')||'—'}${r.missed.length?` · not matched: ${r.missed.join(' ')}`:''}${r.extra.length?` · extra: ${r.extra.join(' ')}`:''}`)}
  const PICS=await Promise.all(zips.map(async({f,F})=>({f,d:await rescore(br,port,F,JSON.parse(F.get('dart-pictures.json').toString('utf8')))})));
  for(const{f,d}of PICS){const n=d.length,c=k=>d.filter(x=>x[k]).length;console.log(`${f}: ${c('ok')} of ${n} darts right now, ${c('okWas')} on the night`);
    if(!opt.quiet)for(const x of d)if(!x.ok||!x.okWas)console.log(`  dart ${x.n}: was ${x.want}, scored ${x.was} on the night, now ${x.got.join(' ')||'nothing'}`)}
  await br.close();srv.close();if(!names.length){if(opt.json)fs.writeFileSync(opt.json,JSON.stringify({pictures:PICS},null,1));return}
  console.log(`\nAll: ${OK} of ${ALL} darts right (${ALL?Math.round(OK/ALL*100):0}%)${EX?`, ${EX} extra`:''}${OFF.length?`; ${OFF.length} offered as the darts came out, ${OFF.filter(o=>o.good).length} of them right`:''}`);
  if(opt.json)fs.writeFileSync(opt.json,JSON.stringify({ok:OK,of:ALL,extra:EX,clips:out,pictures:PICS},null,1))})().catch(e=>{console.error(e);process.exit(1)});
