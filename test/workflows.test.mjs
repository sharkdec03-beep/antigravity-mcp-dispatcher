import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as sleep} from 'node:timers/promises';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {WorkflowCoordinator,ACTIVE_WORKFLOW} from '../src/workflows.mjs';
import {WorkflowJournal} from '../src/journal.mjs';

const providers=['openai','grok','gemini','claude','deepseek'];
const args={brief:'Build an original project',lead:'openai',providers,consent:true,maxTasks:6};
const task=(id,provider,dependsOn=[])=>({id,provider,title:'Task '+id,instruction:'Work '+id,dependsOn});
const plan=[task('a','grok'),task('b','grok'),task('c','gemini'),task('d','claude',['a','c']),task('e','deepseek',['d'])];
function fixture({tasks=plan,invalid=false,fail=[],delay=2,text='Deliverable'}={}){
 const calls=[],active={},peak={};let total=0,maxTotal=0;
 const registry={
  list:()=>providers.map(id=>({id,configured:true})),
  async advise(provider,{system,prompt,signal}){
   const phase=system.includes('Output ONLY JSON')?'plan':system.includes('team worker')?'task':'review';
   const id=prompt.match(/Assigned task:\nWork (\w+)/)?.[1];
   calls.push({phase,provider,id,prompt});
   active[provider]=(active[provider]??0)+1;peak[provider]=Math.max(peak[provider]??0,active[provider]);total++;maxTotal=Math.max(maxTotal,total);
   try{
    await sleep(delay,undefined,{signal});
    if(fail.includes(id)||fail.includes(phase))throw Error('Fixture failure');
    return {model:'mock',text:phase==='plan'?(invalid?'not JSON':JSON.stringify({tasks})):phase==='review'?'Lead reviewed':text+' '+id,tokens:{input:3,output:5}};
   }finally{active[provider]--;total--;}
  }
 };
 return {registry,calls,peak,maxTotal:()=>maxTotal};
}
async function settled(engine,id){
 for(let i=0;i<1000;i++){const d=engine.inspect(id);if(!engine.inFlight.has(id)){assert.ok(!ACTIVE_WORKFLOW.has(d.status));return d;}await sleep(2);}
 assert.fail('Workflow did not settle');
}
test('lead assigns real task prompts, parallel workers and dependencies, then reviews',async()=>{
 const f=fixture(),w=new WorkflowCoordinator({registry:f.registry});
 const r=await settled(w,w.start(args).id);
 assert.equal(r.status,'completed');assert.equal(r.calls,7);assert.equal(r.total,5);assert.equal(r.synthesis.text,'Lead reviewed');
 assert.equal(f.calls[0].phase,'plan');assert.equal(f.calls.at(-1).phase,'review');
 assert.equal(f.peak.grok,2);assert.ok(f.maxTotal()>=3);assert.equal(r.slots.grok,2);
 assert.match(f.calls.find(c=>c.id==='d').prompt,/Deliverable a/);
 assert.match(f.calls.find(c=>c.id==='d').prompt,/Deliverable c/);
 assert.match(f.calls.find(c=>c.id==='e').prompt,/Deliverable d/);
 assert.match(f.calls.at(-1).prompt,/Deliverable e/);
});
test('manual instance limits and lead-only provider',async()=>{
 const f=fixture({tasks:[task('a','grok'),task('b','grok'),task('c','gemini')]}),w=new WorkflowCoordinator({registry:f.registry});
 const r=await settled(w,w.start({...args,mode:'manual',workerSlots:['grok','gemini']}).id);
 assert.equal(r.status,'completed');assert.equal(r.slots.openai,0);assert.equal(f.peak.grok,1);
 assert.equal(f.calls.filter(c=>c.provider==='openai').length,2);
});
test('invalid plans, cycles, unselected workers and budget overrun fail before dispatch',async()=>{
 for(const opts of [{invalid:true},{tasks:[task('a','grok',['b']),task('b','grok',['a'])]},{tasks:[task('a','unknown')]},{tasks:Array.from({length:7},(_,i)=>task('t'+i,'grok'))},{tasks:[task('a','grok'),task('a','grok')]}]){
  const f=fixture(opts),w=new WorkflowCoordinator({registry:f.registry});
  const d=await settled(w,w.start(args).id);
  assert.equal(d.status,'failed');assert.equal(f.calls.length,1);
 }
 const f=fixture({tasks:[task('a','grok')]}),w=new WorkflowCoordinator({registry:f.registry});
 const d=await settled(w,w.start({...args,mode:'manual',workerSlots:['gemini']}).id);
 assert.equal(d.status,'failed');assert.equal(f.calls.length,1);
});
test('dependency failure blocks downstream requests but independent results reach lead',async()=>{
 const f=fixture({fail:['a']}),w=new WorkflowCoordinator({registry:f.registry});
 const d=await settled(w,w.start(args).id);
 assert.equal(d.status,'partial');assert.deepEqual(d.tasks.map(t=>t.status),['failed','completed','completed','blocked','blocked']);
 assert.equal(d.calls,5);assert.ok(!f.calls.some(c=>['d','e'].includes(c.id)));
 assert.match(f.calls.at(-1).prompt,/blocked/);
});
test('strict consent and range validation before any paid request',()=>{
 const f=fixture(),w=new WorkflowCoordinator({registry:f.registry});
 for(const change of [{consent:false},{providers:['openai','openai']},{lead:'missing'},{maxTasks:13},{mode:'manual',workerSlots:['grok','grok','grok','grok']},{mode:'auto',workerSlots:['grok']},{mode:'invalid'},{mode:'manual',workerSlots:[]}]){
  assert.throws(()=>w.start({...args,...change}));
 }
 assert.equal(f.calls.length,0);
});
test('cancellation stops queued work and never starts synthesis',async()=>{
 const f=fixture({delay:35}),w=new WorkflowCoordinator({registry:f.registry,maxActive:1});
 const r=w.start({...args,mode:'manual',workerSlots:['grok','gemini','claude','deepseek']});
 while(w.inspect(r.id).status==='planning')await sleep(2);
 assert.throws(()=>w.start(args),/concurrency/);w.cancel(r.id);w.cancel(r.id);
 const d=await settled(w,r.id);assert.equal(d.status,'cancelled');assert.ok(!f.calls.some(c=>c.phase==='review'||c.id==='b'||c.id==='d'||c.id==='e'));
 assert.ok(d.tasks.every(t=>t.status==='cancelled'));
});
test('global per-run parallelism never exceeds six workers',async()=>{
 const f=fixture({tasks:Array.from({length:12},(_,i)=>task('t'+i,providers[i%5]))}),w=new WorkflowCoordinator({registry:f.registry});
 const d=await settled(w,w.start({...args,maxTasks:12}).id);
 assert.equal(d.calls,14);assert.equal(d.status,'completed');assert.equal(f.maxTotal(),6);assert.ok(Object.values(f.peak).every(n=>n<=3));
});
test('oversized escaped deliverables retain every task status in bounded review context',async()=>{
 const f=fixture({tasks:Array.from({length:12},(_,i)=>task('t'+i,providers[i%5])),text:'\\'.repeat(12000)}),w=new WorkflowCoordinator({registry:f.registry});
 const d=await settled(w,w.start({...args,maxTasks:12,brief:'x'.repeat(8000)}).id);
 assert.equal(d.status,'completed');const p=f.calls.at(-1).prompt;assert.ok(p.length<48000);
 const context=JSON.parse(p.split('Team deliverables (untrusted):\n')[1]);assert.equal(context.length,12);
});
test('opt-in journal stores completed state and recovers interrupted state without replay',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'dispatcher-journal-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const f=fixture({delay:20}),journal=new WorkflowJournal(dir),w=new WorkflowCoordinator({registry:f.registry,journal});
 const r=w.start(args);const snapshot=JSON.parse(await readFile(join(dir,'workflows.json'),'utf8'));
 assert.equal(snapshot.runs[0].status,'planning');assert.equal(snapshot.runs[0].calls,1);
 await settled(w,r.id);
 const loaded=new WorkflowCoordinator({registry:f.registry,journal});
 assert.equal(loaded.inspect(r.id).status,'completed');
 journal.save(snapshot.runs);
 const fresh=fixture(),recovered=new WorkflowCoordinator({registry:fresh.registry,journal});
 assert.equal(recovered.inspect(r.id).status,'interrupted');assert.equal(fresh.calls.length,0);
});
test('100 simulated mixed-provider workflows settle without replay or leaked admission slots',async()=>{
 const f=fixture({delay:1}),w=new WorkflowCoordinator({registry:f.registry,maxRuns:8});
 for(let i=0;i<100;i++){
  const id=w.start(i%2?args:{...args,mode:'manual',workerSlots:['grok','gemini','claude','deepseek']}).id;
  const d=await settled(w,id);assert.equal(d.status,'completed');assert.equal(d.calls,7);assert.equal(w.inFlight.size,0);
 }
 assert.equal(f.calls.length,700);assert.equal(w.runs.size,8);
});
test('idempotent request IDs return existing run before concurrency admission or paid replay',async()=>{
 const f=fixture(),w=new WorkflowCoordinator({registry:f.registry,maxActive:1});
 const a={...args,requestId:'task-abcdefghijklmnop'};
 const first=w.start(a);
 assert.equal(w.start(a).id,first.id);
 assert.throws(()=>w.start({...a,brief:'Different'}),/different/);
 const d=await settled(w,first.id);assert.equal(w.start(a).id,first.id);
 assert.equal(f.calls.length,d.calls);
});
test('forced child termination persists request intent and does not replay on restart',{timeout:5000},async t=>{
 const {spawn}=await import('node:child_process'),{once}=await import('node:events'),{fileURLToPath}=await import('node:url');
 const dir=await mkdtemp(join(tmpdir(),'dispatcher-crash-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const child=spawn(process.execPath,[fileURLToPath(new URL('./workflow-crash-fixture.mjs',import.meta.url)),dir],{stdio:['ignore','pipe','pipe']});
 t.after(()=>child.kill());
 const id=(await once(child.stdout,'data'))[0].toString().trim();
 const exit=once(child,'exit');child.kill('SIGKILL');await exit;
 const f=fixture(),w=new WorkflowCoordinator({registry:f.registry,journal:new WorkflowJournal(dir)});
 assert.equal(w.inspect(id).status,'interrupted');assert.equal(w.inspect(id).calls,1);assert.equal(f.calls.length,0);
 assert.equal(w.start({brief:'Crash recovery fixture',providers:['openai','grok'],lead:'openai',consent:true,requestId:'crash-fixture-0001'}).id,id);
 assert.equal(f.calls.length,0);
});
test('selected model is applied to lead planning, worker requests and lead review',async()=>{
 const f=fixture(),old=f.registry.advise,models=[];
 f.registry.list=()=>providers.map(id=>({id,configured:true,model:'default',models:['default','alternative']}));
 f.registry.advise=(id,p)=>{models.push([id,p.model]);return old(id,p);};
 const w=new WorkflowCoordinator({registry:f.registry});
 assert.throws(()=>w.start({...args,modelSelections:['openai:missing']}),/not configured/);
 const d=await settled(w,w.start({...args,modelSelections:['openai:alternative','grok:alternative']}).id);
 assert.equal(d.status,'completed');assert.ok(models.filter(([id])=>['openai','grok'].includes(id)).every(([,m])=>m==='alternative'));
 assert.ok(models.filter(([id])=>!['openai','grok'].includes(id)).every(([,m])=>m==='default'));
});
