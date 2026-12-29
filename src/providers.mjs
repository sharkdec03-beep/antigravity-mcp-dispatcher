/**
 * Provider adapters intentionally expose text-only advice, not local tools.
 * Credentials and model IDs come from trusted process configuration.
 * Built-ins use fixed official endpoints; redirects are rejected.
 */
const definitions = Object.freeze({
  openai: {label:'OpenAI / ChatGPT', url:'https://api.openai.com/v1/chat/completions', key:'DISPATCHER_TEAM_OPENAI_API_KEY', model:'DISPATCHER_OPENAI_MODEL', limit:'max_completion_tokens'},
  gemini: {label:'Google Gemini', url:'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', key:'DISPATCHER_TEAM_GEMINI_API_KEY', model:'DISPATCHER_GEMINI_MODEL', limit:'max_tokens'},
  grok: {label:'xAI Grok', url:'https://api.x.ai/v1/chat/completions', key:'DISPATCHER_TEAM_XAI_API_KEY', model:'DISPATCHER_GROK_MODEL', limit:'max_tokens'},
  claude: {label:'Anthropic Claude', url:'https://api.anthropic.com/v1/messages', key:'DISPATCHER_TEAM_ANTHROPIC_API_KEY', model:'DISPATCHER_CLAUDE_MODEL', limit:'max_tokens', anthropic:true},
  deepseek: {label:'DeepSeek', url:'https://api.deepseek.com/chat/completions', key:'DISPATCHER_TEAM_DEEPSEEK_API_KEY', model:'DISPATCHER_DEEPSEEK_MODEL', limit:'max_tokens'}
});
const MAX_RESPONSE=512*1024;
const validModel=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/.test(s);
const validKey=s=>typeof s==='string'&&s.length>=6&&s.trim()===s&&!/[\r\n]/.test(s);
async function readBounded(response) {
  if (!response.body) throw new Error('Empty provider response');
  const reader=response.body.getReader();let size=0;const chunks=[];
  try {
    while(true){
      const {done,value}=await reader.read();if(done)break;
      size+=value.byteLength;
      if(size>MAX_RESPONSE){await reader.cancel();throw new Error('Provider response exceeded size limit');}
      chunks.push(value);
    }
    const buffer=Buffer.concat(chunks.map(c=>Buffer.from(c)));
    return JSON.parse(buffer.toString('utf8'));
  } finally {reader.releaseLock();}
}
export class ProviderRegistry {
  constructor({env=process.env,fetchImpl=globalThis.fetch,timeoutMs=60000,maxTokens=2048}={}){
    this.env=env;this.fetchImpl=fetchImpl;this.timeoutMs=timeoutMs;this.maxTokens=maxTokens;
    if(!Number.isInteger(maxTokens)||maxTokens<1||maxTokens>8192)throw new Error('Invalid token limit');
    if(!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>120000)throw new Error('Invalid provider timeout');
  }
  models(d){
    const configured=[this.env[d.model],...String(this.env[d.model+'S']??'').split(',').map(x=>x.trim())];
    return [...new Set(configured.filter(x=>validModel(x)&&this.redact(x)===x))].slice(0,20);
  }
  list(){
    return Object.entries(definitions).map(([id,d])=>{
      const models=this.models(d),model=models[0]??null,configured=validKey(this.env[d.key])&&!!model;
      return {id,label:d.label,configured,model,models,keyVariable:d.key,modelVariable:d.model};
    });
  }
  redact(text){
    let s=String(text??'');
    for(const d of Object.values(definitions)){const k=this.env[d.key];if(validKey(k)&&k.length>=6)s=s.split(k).join('[REDACTED]');}
    return s;
  }
  async advise(id,{system,prompt,signal,model:requestedModel}){
    if(!Object.hasOwn(definitions,id))throw new Error('Unknown provider');
    const d=definitions[id],models=this.models(d),model=requestedModel??models[0],key=this.env[d.key];
    if(!validKey(key)||!model)throw new Error(d.label+' is not configured');
    if(!models.includes(model))throw new Error('Model is not in the configured allowlist');
    if(typeof system!=='string'||typeof prompt!=='string'||system.length>4000||prompt.length>48000)throw new Error('Invalid provider input');
    if(this.redact(system)!==system||this.redact(prompt)!==prompt)throw new Error('Provider input contains a configured API key');
    if(signal?.aborted)throw new Error('Provider request cancelled');
    const deadline=AbortSignal.timeout(this.timeoutMs);
    const combined=signal?AbortSignal.any([signal,deadline]):deadline;
    const headers={'Content-Type':'application/json',...(d.anthropic?{'x-api-key':key,'anthropic-version':'2023-06-01'}:{Authorization:'Bearer '+key})};
    const body=d.anthropic
      ? {model,max_tokens:this.maxTokens,system,messages:[{role:'user',content:prompt}],stream:false}
      : {model,[d.limit]:this.maxTokens,messages:[{role:'system',content:system},{role:'user',content:prompt}],stream:false};
    let res;
    try {
      res=await this.fetchImpl(d.url,{method:'POST',headers,body:JSON.stringify(body),signal:combined,redirect:'error'});
      if(!res.ok){
        await res.body?.cancel();
        if(res.status===401||res.status===403)throw new Error('Provider authentication or permission rejected');
        if(res.status===429)throw new Error('Provider rate or quota limit reached');
        throw new Error('Provider returned HTTP '+res.status);
      }
      const data=await readBounded(res);
      const text=d.anthropic?data.content?.filter(x=>x.type==='text').map(x=>x.text).join('\n'):data.choices?.[0]?.message?.content;
      if(typeof text!=='string'||!text.trim())throw new Error('Provider returned no usable text');
      const usage=data.usage??{};
      const tokens={input:Number.isFinite(usage.input_tokens??usage.prompt_tokens)?usage.input_tokens??usage.prompt_tokens:null,output:Number.isFinite(usage.output_tokens??usage.completion_tokens)?usage.output_tokens??usage.completion_tokens:null};
      return {provider:id,model,text:this.redact(text).slice(0,12000),tokens};
    }catch(e){
      if(signal?.aborted)throw new Error('Provider request cancelled');
      if(deadline.aborted)throw new Error('Provider request timed out');
      // Return known safe messages only; network errors can contain URLs or credentials.
      const m=String(e?.message??'');
      if(/^(Provider authentication or permission rejected|Provider rate or quota limit reached|Provider returned HTTP [0-9]{3}|Provider response exceeded size limit|Provider returned no usable text|Empty provider response)$/.test(m))throw new Error(m);
      throw new Error('Provider request failed or returned malformed data');
    }
  }
}
