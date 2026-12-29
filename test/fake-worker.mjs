import {createInterface} from 'node:readline';
let mode=process.argv[2], n=0, active=null;
const io=createInterface({input:process.stdin});
const send=m=>process.stdout.write(JSON.stringify(mode==='dsh'?{jsonrpc:'2.0',...m}:m)+'\n');
const reply=(id,result)=>send({id,result});
const note=(method,params)=>send({method,params});
io.on('line',line=>{
 const {id,method,params:p={}}=JSON.parse(line);
 if(method==='initialize')return reply(id,mode==='dsh'?{protocolVersion:1}:{userAgent:'fake'});
 if(method==='initialized')return;
 if(method==='thread/start')return reply(id,{thread:{id:'fake-thread'}});
 if(method==='turn/start'){
   active='t'+(++n);reply(id,{turn:{id:active,status:'inProgress'}});
   note('turn/started',{turn:{id:active}});
   note('item/agentMessage/delta',{delta:'fake streaming'});
 }
 if(method==='turn/steer'){
   if(p.expectedTurnId!==active)throw Error('wrong expected turn ID');
   reply(id,{turnId:active});note('item/agentMessage/delta',{delta:'steered'});
 }
 if(method==='turn/interrupt'){
   reply(id,{});note('turn/completed',{turn:{id:active,status:'interrupted'}});
 }
 if(method==='session/new')reply(id,{sessionId:'fake-session'});
 if(method==='session/prompt'){
   note('session/update',{sessionId:'fake-session',update:{sessionUpdate:'agent_message_chunk',content:{type:'text',text:p.prompt[0].text}}});
   setTimeout(()=>reply(id,{stopReason:'end_turn'}),100);
 }
});
