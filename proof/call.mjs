import http from 'http'; import fs from 'fs'; import {chromium} from 'playwright-core';
import {AccessToken,EgressClient} from 'livekit-server-sdk';
import * as P from '@livekit/protocol';
const H=process.env.LIVEKIT_HOST, S=process.env.LIVEKIT_API_SECRET, room='proof-'+Date.now().toString(36);
const js=fs.readFileSync('node_modules/livekit-client/dist/livekit-client.umd.js');
const srv=http.createServer((q,r)=>{ if(q.url=='/l.js'){r.setHeader('content-type','text/javascript');return r.end(js)} r.setHeader('content-type','text/html'); r.end('<script src=/l.js></script><video id=v autoplay muted></video>')}).listen(0,'127.0.0.1');
await new Promise(r=>srv.on('listening',r)); const url='http://localhost:'+srv.address().port+'/';
const tok=async id=>{const t=new AccessToken('chtalk',S,{identity:id,ttl:300});t.addGrant({roomJoin:true,room});return t.toJwt()};
const open=async f=>chromium.launch({channel:'chrome',headless:true,args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+process.cwd()+'/'+f,'--autoplay-policy=no-user-gesture-required']});
const join=async(pg,id)=>{await pg.goto(url); return pg.evaluate(async([ws,t])=>{const L=LivekitClient; const r=window.r=new L.Room(); const t0=performance.now(); await r.connect(ws,t); await r.localParticipant.setMicrophoneEnabled(true,{echoCancellation:false,noiseSuppression:false,autoGainControl:false},{dtx:false}); await r.localParticipant.setCameraEnabled(true); return Math.round(performance.now()-t0)},['wss://'+H,await tok(id)])};
const ms=n=>new Promise(r=>setTimeout(r,n));
const [a,b]=await Promise.all([open('hi.wav'),open('en.wav')]);
try{
 const pa=await a.newPage(), pb=await b.newPage();
 console.log('join ms',await Promise.all([join(pa,'seat-a'),join(pb,'seat-b')]));
 const ec=new EgressClient('https://'+H,'chtalk',S); const file=(t,p)=>new P.Output({config:{case:'file',value:new P.FileOutput({fileType:t,filepath:p})}});
 const t0=Date.now();
 const au=await ec.startEgress(new P.StartEgressRequest({roomName:room,source:{case:'media',value:new P.MediaSource({audio:new P.AudioConfig({routes:[{match:{case:'participantIdentity',value:'seat-a'},channel:P.AudioChannel.LEFT},{match:{case:'participantIdentity',value:'seat-b'},channel:P.AudioChannel.RIGHT}]})})},outputs:[file(P.EncodedFileType.OGG,`proof/${room}.ogg`)]}));
 const vi=await ec.startEgress(new P.StartEgressRequest({roomName:room,source:{case:'template',value:new P.TemplateSource({layout:'grid'})},encoding:{case:'preset',value:P.EncodingOptionsPreset.H264_720P_30},outputs:[file(P.EncodedFileType.MP4,`proof/${room}.mp4`)]}));
 let act={}; for(let i=0;i<40;i++){const l=await ec.listEgress({roomName:room}); for(const e of l) if(e.status>=1&&!act[e.egressId]) act[e.egressId]=((Date.now()-t0)/1000).toFixed(1)+'s status '+e.status; if(Object.keys(act).length==2)break; await ms(500)} console.log('recorders active',act);
 const rtt=await pa.evaluate(async()=>{const o=[];for(const s of [await r.engine.pcManager.publisher.getStats()])s.forEach(x=>{if(x.type=='candidate-pair'&&x.nominated)o.push(Math.round(x.currentRoundTripTime*1000))});return o}).catch(e=>String(e).slice(0,100)); console.log('network round trip ms',rtt);
 await ms(12000); for(let i=0;i<2;i++){console.log('partner reload',i+1,await join(pb,'seat-b'),'ms');await ms(11000)}
 for(const e of [au,vi]) await ec.stopEgress(e.egressId).catch(e=>console.log('stop',e.message));
 for(let i=0;i<40;i++){const l=await ec.listEgress({roomName:room}); if(l.every(e=>e.status>=3)){for(const e of l)console.log('final',e.status,e.error||'ok',e.fileResults.map(f=>[f.filename,Number(f.duration)/1e9,Number(f.size)]));break} await ms(1000)}
console.log('room',room);
}finally{await a.close();await b.close();srv.close()}
