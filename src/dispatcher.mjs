import { randomUUID } from 'node:crypto';
import { realpath, stat } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { CodexAdapter, DshAdapter } from './adapters.mjs';

const ACTIVE=new Set(['starting','running','cancelling']);
export class Dispatcher {
  constructor({root=process.env.DISPATCHER_ROOT,maxActive=4,maxTasks=40, adapters={codex:CodexAdapter,dsh:DshAdapter}}={}){
    this.root=root; this.maxActive=maxActive; this.maxTasks=maxTasks; this.adapters=adapters; this.tasks=new Map();
  }
  async workspace(cwd) {
    if(!this.root || !isAbsolute(this.root)) throw new Error('Configure an absolute DISPATCHER_ROOT first');
    const root=await realpath(this.root);
    const target=await realpath(resolve(root,cwd||'.'));
    const rel=relative(root,target);
    if(rel==='..'||rel.startsWith('..'+sep)||isAbsolute(rel)) throw new Error('Workspace is outside the configured root');
    if(!(await stat(target)).isDirectory()) throw new Error('Workspace must be a directory');
    return target;
  }
  validatePrompt(prompt){
    if(typeof prompt!=='string'||!prompt.trim()||prompt.length>20000) throw new Error('Prompt must contain 1–20000 characters');
    return prompt;
  }
  summary(t){return {id:t.id,engine:t.engine,title:t.title,cwd:t.cwd,status:t.status,createdAt:t.createdAt,updatedAt:t.updatedAt,error:t.error,events:t.events.length,steering:t.engine==='codex'?'in-flight':'next-turn'};}
  list(){return {configured:!!this.root,root:this.root??null,maxActive:this.maxActive,tasks:[...this.tasks.values()].reverse().map(t=>this.summary(t))};}
  get(id){const t=this.tasks.get(id);if(!t)throw new Error('Unknown task');return t;}
  inspect(id,after=0){const t=this.get(id);return {...this.summary(t),cursor:t.seq,log:t.events.filter(e=>e.seq>after).slice(-200)};}
  add(t,kind,text){
    t.events.push({seq:++t.seq,at:new Date().toISOString(),kind,text:String(text??'').slice(0,8000)});
    if(t.events.length>500)t.events.shift();
    t.updatedAt=new Date().toISOString();
  }
  finish(t,status,error){
    if(!ACTIVE.has(t.status))return;
    clearTimeout(t.cancelTimer);
    t.status=t.status==='cancelling'?'cancelled':status;
    t.error=error?String(error).slice(0,1000):undefined;
    this.add(t,'status',t.status+(t.error?': '+t.error:''));
    t.worker?.close();
  }
  async dispatch({engine,cwd='',prompt}){
    if(!Object.hasOwn(this.adapters,engine))throw new Error('Unsupported engine');
    this.validatePrompt(prompt);
    const workspace=await this.workspace(cwd);
    // No await between admission checks and insertion: concurrent requests cannot oversubscribe.
    if([...this.tasks.values()].filter(t=>ACTIVE.has(t.status)).length>=this.maxActive)throw new Error('Concurrency limit reached');
    while(this.tasks.size>=this.maxTasks){
      const old=[...this.tasks.values()].find(t=>!ACTIVE.has(t.status));
      if(!old)throw new Error('Task history full');
      this.tasks.delete(old.id);
    }
    const at=new Date().toISOString();
    const t={id:randomUUID(),engine,title:prompt.trim().split(/\r?\n/)[0].slice(0,100),cwd:workspace,status:'starting',createdAt:at,updatedAt:at,events:[],seq:0};
    this.tasks.set(t.id,t);this.add(t,'prompt',prompt);
    void this.launch(t,prompt);
    return this.summary(t);
  }
  async launch(t,prompt){
    try {
      t.worker=new this.adapters[t.engine](t.cwd,(kind,text)=>this.add(t,kind,text),(s,e)=>this.finish(t,s,e));
      await t.worker.init();
      if(t.status!=='starting')return;
      t.status='running';this.add(t,'status','running');
      await t.worker.start(prompt);
    } catch(e){this.finish(t,'failed',e.message);}
  }
  async steer({id,prompt}){
    this.validatePrompt(prompt);const t=this.get(id);
    if(t.status!=='running')throw new Error('Task is not running');
    const mode=await t.worker.steer(prompt);
    this.add(t,'control',mode+': '+prompt);
    return {id,mode};
  }
  async cancel(id){
    const t=this.get(id);
    if(!ACTIVE.has(t.status))return this.summary(t);
    if(t.status==='cancelling')return this.summary(t);
    const starting=t.status==='starting';
    t.status='cancelling';this.add(t,'control','Cancellation requested');
    if(starting){this.finish(t,'cancelled');return this.summary(t);}
    t.cancelTimer=setTimeout(()=>this.finish(t,'cancelled','Worker stopped after cancellation timeout'),10000);
    try{await t.worker.cancel();}catch(e){this.finish(t,'cancelled',e.message);}
    return this.summary(t);
  }
  close(){for(const t of this.tasks.values())if(ACTIVE.has(t.status))this.finish(t,'cancelled');}
}
