import fs from 'fs'; import {EgressClient,RoomServiceClient} from 'livekit-server-sdk'; import * as P from '@livekit/protocol';
const H='https://'+process.env.LIVEKIT_HOST,S=process.env.LIVEKIT_API_SECRET,tag=process.argv[2],rooms=[1,2,3].map(i=>tag+'-'+i);
const ec=new EgressClient(H,'chtalk',S),rc=new RoomServiceClient(H,'chtalk',S),ms=n=>new Promise(r=>setTimeout(r,n));
for(let i=0;i<40;i++){const l=await rc.listRooms(rooms);if(l.filter(r=>r.numPublishers>=2).length==3){console.log('rooms ready',l.map(r=>r.numPublishers));break} if(i==39){console.log('rooms not ready',l.map(r=>[r.name,r.numPublishers]));process.exit(1)} await ms(1000)}
const file=(t,p)=>new P.Output({config:{case:'file',value:new P.FileOutput({fileType:t,filepath:p})}}); const t0=Date.now();
const start=async(room)=>{const ps=(await rc.listParticipants(room)).filter(p=>p.tracks.length).map(p=>p.identity);
 return Promise.all([ec.startEgress(new P.StartEgressRequest({roomName:room,source:{case:'media',value:new P.MediaSource({audio:new P.AudioConfig({routes:ps.slice(0,2).map((v,i)=>({match:{case:'participantIdentity',value:v},channel:i?P.AudioChannel.RIGHT:P.AudioChannel.LEFT}))})})},outputs:[file(P.EncodedFileType.OGG,`proof/${room}.ogg`)]})),
 ec.startEgress(new P.StartEgressRequest({roomName:room,source:{case:'template',value:new P.TemplateSource({layout:'grid'})},encoding:{case:'preset',value:P.EncodingOptionsPreset.H264_720P_30},outputs:[file(P.EncodedFileType.MP4,`proof/${room}.mp4`)]}))])};
const res=await Promise.allSettled(rooms.map(start)); res.forEach((r,i)=>r.status=='rejected'&&console.log('START FAILED',rooms[i],r.reason.message));
const all=async()=>(await Promise.all(rooms.map(r=>ec.listEgress({roomName:r})))).flat(); const act={};
for(let i=0;i<40;i++){for(const e of await all())if(e.status>=1&&!act[e.egressId])act[e.egressId]=+((Date.now()-t0)/1000).toFixed(1); if(Object.keys(act).length==6)break; await ms(500)} console.log('active after s',Object.values(act).sort((a,b)=>a-b));
await ms(40000); for(const e of await all()) if(e.status<2) await ec.stopEgress(e.egressId).catch(x=>console.log('stop',x.message));
for(let i=0;i<40;i++){const l=await all(); if(l.every(e=>e.status>=3)||i==39){for(const e of l)console.log('final',e.status,e.error||'ok',e.fileResults.map(f=>[f.filename,(Number(f.duration)/1e9).toFixed(1)+'s',Number(f.size)]).join());break} await ms(1000)}
