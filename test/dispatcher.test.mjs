import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,symlink,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Dispatcher} from '../src/dispatcher.mjs';
import {CodexAdapter,DshAdapter} from '../src/adapters.mjs';
import {fileURLToPath} from 'node:url';
const fake=fileURLToPath(new URL('./fake-worker.mjs',import.meta.url));
class CodexFake extends CodexAdapter {constructor(...args){super(...args,process.execPath,[fake,'codex']);}}
class DshFake extends DshAdapter {constructor(...args){super(...args,process.execPath,[fake,'dsh']);}}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn){for(let i=0;i<150;i++){if(fn())return;await wait(20);}throw Error('Condition timed out');}
async function setup(t,maxActive=4){
 const base=await mkdtemp(join(tmpdir(),'dispatcher-'));
 const root=join(base,'root');await mkdir(root);await mkdir(join(root,'project'));
 const d=new Dispatcher({root,maxActive,adapters:{codex:CodexFake,dsh:DshFake}});
 t.after(async()=>{d.close();await wait(50);await rm(base,{recursive:true,force:true});});return {d,root,base};
}
test('refuses missing root, traversal, and symlink escape',async t=>{
 const {d,root,base}=await setup(t);
 await assert.rejects(new Dispatcher({root:''}).workspace('.'),/Configure/);
 await assert.rejects(d.workspace('..'),/outside/);
 await symlink(base,join(root,'escape'),'junction');await assert.rejects(d.workspace('escape'),/outside/);
 assert.equal(await d.workspace('project'),join(await d.workspace('.'),'project'));
});
test('concurrent Codex and ACP tasks, actual steer and queued follow-up',async t=>{
 const {d}=await setup(t,2);
 const [c,s]=await Promise.all([d.dispatch({engine:'codex',cwd:'project',prompt:'first'}),d.dispatch({engine:'dsh',prompt:'second'})]);
 assert.notEqual(c.id,s.id);
 await assert.rejects(d.dispatch({engine:'codex',prompt:'overflow'}),/Concurrency/);
 await until(()=>d.inspect(c.id).status==='running'&&d.inspect(c.id).log.some(e=>e.text==='fake streaming')&&d.inspect(s.id).status==='running');
 assert.equal((await d.steer({id:c.id,prompt:'please focus'})).mode,'steered');
 assert.equal((await d.steer({id:s.id,prompt:'follow-up'})).mode,'queued_next_turn');
 await until(()=>d.inspect(s.id).status==='completed');
 assert.ok(d.inspect(s.id).log.some(e=>e.kind==='assistant'&&e.text==='follow-up'));
 assert.ok(d.inspect(c.id).log.some(e=>e.text==='steered'));
 await d.cancel(c.id);await until(()=>d.inspect(c.id).status==='cancelled');
 assert.equal(d.list().tasks.length,2);
});
test('validation and cursor semantics',async t=>{
 const {d}=await setup(t);
 await assert.rejects(d.dispatch({engine:'shell',prompt:'x'}),/Unsupported/);
 await assert.rejects(d.dispatch({engine:'codex',prompt:''}),/Prompt/);
 const c=await d.dispatch({engine:'codex',prompt:'hello'});
 const snap=d.inspect(c.id);assert.equal(snap.log[0].kind,'prompt');
 await until(()=>d.inspect(c.id).log.some(e=>e.text==='fake streaming'));
 const updates=d.inspect(c.id,snap.cursor);assert.ok(updates.log.every(e=>e.seq>snap.cursor));
});
test('a missing executable fails without leaking concurrency slot',async t=>{
 const {d}=await setup(t,1);
 class Broken extends CodexAdapter{constructor(...a){super(...a,'dispatcher-missing-binary-7263',[]);}}
 d.adapters={...d.adapters,broken:Broken};
 const b=await d.dispatch({engine:'broken',prompt:'test'});
 await until(()=>d.inspect(b.id).status==='failed');
 const c=await d.dispatch({engine:'codex',prompt:'still works'});assert.ok(c.id);
});
test('dedicated team credential variables do not reach spawned worker',async t=>{
 const {Peer}=await import('../src/rpc.mjs');
 const key='DISPATCHER_TEAM_TEST_API_KEY',previous=process.env[key];
 process.env[key]='fixture-secret-only';
 try{
  const code="const r=require('node:readline').createInterface({input:process.stdin});r.on('line',l=>{const m=JSON.parse(l);console.log(JSON.stringify({id:m.id,result:{inherited:Object.hasOwn(process.env,'DISPATCHER_TEAM_TEST_API_KEY')}}));})";
  const p=new Peer(process.execPath,['-e',code],process.cwd());t.after(()=>p.close());
  assert.deepEqual(await p.request('check'),{inherited:false});
 }finally{if(previous===undefined)delete process.env[key];else process.env[key]=previous;}
});
