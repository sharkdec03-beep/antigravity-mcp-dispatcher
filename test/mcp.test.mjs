import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const server=fileURLToPath(new URL('../src/server.mjs',import.meta.url));
test('MCP handshake, side panel metadata, UI resource and safe validation',async t=>{
 const p=spawn(process.execPath,[server],{env:{...process.env,DISPATCHER_ROOT:''},stdio:['pipe','pipe','pipe']});
 t.after(()=>p.kill());
 const pending=new Map();let i=0;
 createInterface({input:p.stdout}).on('line',line=>{const m=JSON.parse(line);pending.get(m.id)?.(m);pending.delete(m.id);});
 const call=(method,params={})=>new Promise((resolve,reject)=>{
   const id=++i;const timer=setTimeout(()=>reject(Error('timeout '+method)),3000);
   pending.set(id,m=>{clearTimeout(timer);resolve(m);});p.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n');
 });
 const init=await call('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'test',version:'1'}});
 assert.equal(init.result.protocolVersion,'2025-11-25');
 const {result:{tools}}=await call('tools/list');
 const panel=tools.find(t=>t.name==='open_dispatch_console');
 assert.equal(panel._meta['com.google.antigravity/ui'].entrypoints[0].type,'aux_pane');
 const resource=await call('resources/read',{uri:panel._meta.ui.resourceUri});
 assert.equal(resource.result.contents[0].mimeType,'text/html;profile=mcp-app');
 assert.match(resource.result.contents[0].text,/ui\/initialize/);
 const teamPanel=tools.find(t=>t.name==='open_team_console');
 assert.equal(teamPanel._meta['com.google.antigravity/ui'].entrypoints[0].type,'aux_pane');
 const teamResource=await call('resources/read',{uri:teamPanel._meta.ui.resourceUri});
 assert.match(teamResource.result.contents[0].text,/AI Team/);
 const providerList=await call('tools/call',{name:'list_providers',arguments:{}});
 assert.equal(providerList.result.structuredContent.providers.length,5);
 const teamRejected=await call('tools/call',{name:'start_team',arguments:{brief:'hi',providers:['openai','grok'],lead:'openai',consent:false}});
 assert.equal(teamRejected.result.isError,true);assert.match(teamRejected.result.content[0].text,/Confirm/);
 const list=await call('tools/call',{name:'list_tasks',arguments:{}});
 assert.deepEqual(list.result.structuredContent.tasks,[]);
 const rejected=await call('tools/call',{name:'dispatch_task',arguments:{engine:'codex',prompt:'hi'}});
 assert.equal(rejected.result.isError,true);assert.match(rejected.result.content[0].text,/Configure/);
 const invalid=await call('tools/call',{name:'list_tasks',arguments:{nope:1}});
 assert.equal(invalid.result.isError,true);
});
test('single-file UI JavaScript compiles',async()=>{
 for(const name of ['console','team']){
 const html=await readFile(new URL('../ui/'+name+'.html',import.meta.url),'utf8');
 const js=html.match(/<script>([\s\S]*?)<\/script>/)[1];
 assert.doesNotThrow(()=>new vm.Script(js));
 assert.doesNotMatch(html,/<script\s+src=/i);
 }
});
