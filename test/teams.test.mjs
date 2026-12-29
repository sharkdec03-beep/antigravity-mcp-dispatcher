import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as sleep} from 'node:timers/promises';
import {TeamCoordinator} from '../src/teams.mjs';
const args={brief:'Build a project',providers:['openai','grok','gemini'],lead:'openai',consent:true};
function fixture({fail=[],delay=10,proposal='Independent proposal'}={}){
 const calls=[];let active=0,peak=0;
 const registry={
  list:()=>['openai','grok','gemini','claude'].map(id=>({id,configured:true})),
  async advise(provider,{system,prompt,signal}){
   const synthesis=system.includes('lead project adviser');calls.push({provider,synthesis,prompt});
   active++;peak=Math.max(active,peak);
   try{await sleep(delay,undefined,{signal});if(fail.includes(provider))throw Error('Mock rate limit');return {model:'mock',text:synthesis?'Combined plan':proposal,tokens:{input:3,output:5}};}
   finally{active--;}
  }
 };
 return {registry,calls,peak:()=>peak};
}
async function settle(teams,id){
 for(let i=0;i<200;i++){const r=teams.inspect(id);if(!['planning','synthesizing'].includes(r.status))return r;await sleep(5);}
 assert.fail('Team did not settle');
}
test('independent proposals overlap, lead synthesizes once and receives peer context',async()=>{
 const f=fixture(),teams=new TeamCoordinator({registry:f.registry});const started=teams.start(args);assert.equal(started.status,'planning');
 const done=await settle(teams,started.id);
 assert.equal(done.status,'completed');assert.equal(f.peak(),3);assert.equal(f.calls.length,4);
 assert.equal(done.synthesis.text,'Combined plan');assert.deepEqual(done.proposals.map(p=>p.provider),args.providers);
 assert.equal(f.calls.at(-1).provider,'openai');assert.match(f.calls.at(-1).prompt,/Independent proposal/);
 assert.ok(f.calls.slice(0,3).every(c=>!c.synthesis&&!c.prompt.includes('Independent proposal')));
});
test('consent, provider and lead validation fail closed',()=>{
 const f=fixture(),teams=new TeamCoordinator({registry:f.registry});
 for(const [change,pattern] of [[{consent:false},/Confirm/],[{providers:['openai','openai']},/distinct/],[{lead:'claude'},/selected/],[{providers:['openai','unknown']},/configured/],[{brief:' '},/Brief/]])assert.throws(()=>teams.start({...args,...change}),pattern);
 assert.equal(f.calls.length,0);
});
test('partial provider failure retains proposals and no lead replay',async()=>{
 const f=fixture({fail:['grok']}),teams=new TeamCoordinator({registry:f.registry});
 const partial=await settle(teams,teams.start(args).id);
 assert.equal(partial.status,'partial');assert.equal(partial.synthesis.text,'Combined plan');
 assert.equal(partial.proposals.find(p=>p.provider==='grok').status,'failed');
 const fail=fixture({fail:['openai']}),other=new TeamCoordinator({registry:fail.registry});
 const result=await settle(other,other.start(args).id);
 assert.equal(result.status,'partial');assert.equal(result.synthesis,undefined);assert.equal(fail.calls.length,3);
});
test('all providers failing produces explicit failure',async()=>{
 const f=fixture({fail:args.providers}),teams=new TeamCoordinator({registry:f.registry});
 const result=await settle(teams,teams.start(args).id);
 assert.equal(result.status,'failed');assert.equal(f.calls.length,3);
});
test('cancel stops synthesis and bounds in-flight sessions',async()=>{
 const f=fixture({delay:100}),teams=new TeamCoordinator({registry:f.registry,maxActive:1});
 const r=teams.start(args);
 assert.throws(()=>teams.start(args),/concurrency/);
 assert.equal(teams.cancel(r.id).status,'cancelled');
 assert.throws(()=>teams.start(args),/concurrency/);await sleep(20);
 assert.equal(teams.inspect(r.id).status,'cancelled');assert.equal(f.calls.length,3);
 const next=teams.start(args);assert.equal(next.status,'planning');teams.close();await sleep(20);
 assert.equal(teams.inspect(next.id).status,'cancelled');
});
test('synthesis context bounded even with escaped hostile text',async()=>{
 const f=fixture({proposal:'\\'.repeat(12000)}),teams=new TeamCoordinator({registry:f.registry});
 const r=await settle(teams,teams.start({...args,providers:['openai','grok','gemini','claude'],brief:'x'.repeat(8000)}).id);
 assert.equal(r.status,'completed');assert.ok(f.calls.at(-1).prompt.length<=48000);
});
