import test from 'node:test';
import assert from 'node:assert/strict';
import {ProviderRegistry} from '../src/providers.mjs';
const env={
 DISPATCHER_TEAM_OPENAI_API_KEY:'test-openai-key',DISPATCHER_OPENAI_MODEL:'mock-openai',
 DISPATCHER_TEAM_GEMINI_API_KEY:'test-gemini-key',DISPATCHER_GEMINI_MODEL:'mock-gemini',
 DISPATCHER_TEAM_XAI_API_KEY:'test-xai-key',DISPATCHER_GROK_MODEL:'mock-grok',
 DISPATCHER_TEAM_ANTHROPIC_API_KEY:'test-claude-key',DISPATCHER_CLAUDE_MODEL:'mock-claude',
 DISPATCHER_TEAM_DEEPSEEK_API_KEY:'test-deepseek-key',DISPATCHER_DEEPSEEK_MODEL:'mock-deepseek'
};
const advice={system:'Review',prompt:'Task'};
const json=data=>new Response(JSON.stringify(data),{status:200});
test('five providers use fixed endpoints, explicit token limits, safe headers and normalized usage',async()=>{
 const endpoints={
 openai:'https://api.openai.com/v1/chat/completions',
 gemini:'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
 grok:'https://api.x.ai/v1/chat/completions',
 claude:'https://api.anthropic.com/v1/messages',
 deepseek:'https://api.deepseek.com/chat/completions'};
 const requests=[];
 const registry=new ProviderRegistry({env,fetchImpl:async(url,init)=>{
  requests.push({url,init});return url.includes('anthropic.com')?json({content:[{type:'text',text:'reviewed'}],usage:{input_tokens:3,output_tokens:2}}):json({choices:[{message:{content:'reviewed'}}],usage:{prompt_tokens:3,completion_tokens:2}});
 }});
 const providers=registry.list();assert.equal(providers.length,5);assert.ok(providers.every(p=>p.configured));
 for(const key of Object.values(env).filter(v=>v.startsWith('test-')))assert.ok(!JSON.stringify(providers).includes(key));
 for(const p of providers){
   const result=await registry.advise(p.id,advice);
   const {url,init}=requests.at(-1);const body=JSON.parse(init.body);
   assert.equal(url,endpoints[p.id]);assert.equal(init.method,'POST');assert.equal(init.redirect,'error');assert.equal(body.model,p.model);
   assert.equal(body[p.id==='openai'?'max_completion_tokens':'max_tokens'],2048);
   assert.equal(body.stream,false);
   assert.equal(p.id==='claude'?init.headers['x-api-key']:init.headers.Authorization,p.id==='claude'?env[p.keyVariable]:'Bearer '+env[p.keyVariable]);
   assert.equal(result.text,'reviewed');assert.deepEqual(result.tokens,{input:3,output:2});
 }
});
test('unconfigured model and unknown provider rejected without network',async()=>{
 const registry=new ProviderRegistry({env:{},fetchImpl:()=>assert.fail('unexpected fetch')});
 assert.ok(registry.list().every(p=>!p.configured));
 await assert.rejects(registry.advise('openai',advice),/not configured/);
 await assert.rejects(registry.advise('__proto__',advice),/Unknown provider/);
});
test('configured API key is rejected in provider input and redacted from output',async()=>{
 const registry=new ProviderRegistry({env,fetchImpl:async()=>json({choices:[{message:{content:'found '+env.DISPATCHER_TEAM_XAI_API_KEY}}]})});
 await assert.rejects(registry.advise('openai',{...advice,prompt:env.DISPATCHER_TEAM_XAI_API_KEY}),/contains a configured API key/);
 assert.equal((await registry.advise('openai',advice)).text,'found [REDACTED]');
});
test('HTTP failures and malformed responses do not leak provider payload or exception',async()=>{
 for(const [status,expected] of [[401,/authentication/],[403,/permission/],[429,/quota/],[500,/HTTP 500/]]){
  const r=new ProviderRegistry({env,fetchImpl:async()=>new Response('secret body',{status})});
  await assert.rejects(r.advise('openai',advice),expected);
 }
 const r=new ProviderRegistry({env,fetchImpl:async()=>{throw Error('secret network error');}});
 await assert.rejects(r.advise('openai',advice),/^Error: Provider request failed or returned malformed data$/);
 const malformed=new ProviderRegistry({env,fetchImpl:async()=>new Response('not json')});
 await assert.rejects(malformed.advise('openai',advice),/malformed data/);
 const oversized=new ProviderRegistry({env,fetchImpl:async()=>new Response('a'.repeat(600000))});
 await assert.rejects(oversized.advise('openai',advice),/exceeded size limit/);
});
test('provider cancellation and deadline abort requests',async()=>{
 const wait=(_url,{signal})=>new Promise((_,reject)=>{if(signal.aborted)reject(signal.reason);else signal.addEventListener('abort',()=>reject(signal.reason),{once:true});});
 const keep=setInterval(()=>{},1000);
 try{
  const r=new ProviderRegistry({env,timeoutMs:20,fetchImpl:wait});
  await assert.rejects(r.advise('openai',advice),/timed out/);
  const signal=new AbortController();const request=r.advise('openai',{...advice,signal:signal.signal});signal.abort();
  await assert.rejects(request,/cancelled/);
 }finally{clearInterval(keep);}
});
test('model selection is restricted to server-configured allowlist and never exposes a key as model',async()=>{
 const calls=[],registry=new ProviderRegistry({env:{...env,DISPATCHER_OPENAI_MODELS:'mock-alt,test-xai-key'},fetchImpl:async(_url,req)=>{calls.push(JSON.parse(req.body));return json({choices:[{message:{content:'ok'}}]});}});
 assert.deepEqual(registry.list().find(p=>p.id==='openai').models,['mock-openai','mock-alt']);
 await registry.advise('openai',{...advice,model:'mock-alt'});assert.equal(calls[0].model,'mock-alt');
 await assert.rejects(registry.advise('openai',{...advice,model:'unconfigured'}),/allowlist/);
 assert.equal(calls.length,1);
});
