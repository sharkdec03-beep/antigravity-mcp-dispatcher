import { Peer } from './rpc.mjs';

const textInput = text => [{type:'text', text}];
const clip = val => String(val ?? '').slice(0, 8000);

/** One owned child process per task. Approval requests are denied by default. */
export class CodexAdapter {
  constructor(cwd, onEvent, onDone, command = process.env.DISPATCHER_CODEX_BIN || 'codex', args = ['app-server']) {
    this.peer = new Peer(command, args, cwd, {jsonrpc:false});
    this.cwd = cwd; this.event = onEvent; this.done = onDone;
    this.peer.on('diagnostic', s => this.event('diagnostic', s));
    this.peer.on('closed', e => this.done('failed', e.message));
    this.peer.on('request', m => {
      // Never silently approve privilege escalation.
      if (['item/commandExecution/requestApproval','item/fileChange/requestApproval'].includes(m.method)) {
        this.event('permission', 'Denied: ' + m.method);
        this.peer.respond(m.id,{decision:'decline'});
      } else if (m.method === 'item/permissions/requestApproval') {
        this.peer.respond(m.id,{permissions:{},scope:'turn'});
      } else this.peer.reject(m.id,'Interactive server requests are not supported in this MVP');
    });
    this.peer.on('notification', ({method, params:p={}}) => {
      if (method === 'turn/started') this.turnId = p.turn?.id;
      if (method === 'item/agentMessage/delta') this.event('assistant', clip(p.delta));
      if (method === 'item/completed') {
        const item = p.item ?? {};
        if (item.type !== 'agentMessage' && item.type !== 'reasoning') this.event('activity', clip(item.type + ': ' + (item.command ?? item.status ?? 'completed')));
      }
      if (method === 'thread/tokenUsage/updated') this.event('usage', clip(JSON.stringify(p.tokenUsage ?? {})));
      if (method === 'turn/completed') {
        this.turnId = undefined;
        const status = p.turn?.status;
        this.done(status === 'completed' ? 'completed' : status === 'interrupted' ? 'cancelled' : 'failed', p.turn?.error?.message);
      }
    });
  }
  async init() {
    await this.peer.request('initialize',{clientInfo:{name:'mcp_dispatcher',title:'MCP Dispatcher',version:'0.1.0'}});
    this.peer.notify('initialized');
    const r=await this.peer.request('thread/start',{cwd:this.cwd,approvalPolicy:'never',sandbox:'workspace-write'});
    if (!r?.thread?.id) throw new Error('Missing Codex thread ID');
    this.threadId = r.thread.id;
  }
  async start(prompt) {
    const r=await this.peer.request('turn/start',{threadId:this.threadId,input:textInput(prompt)});
    // A turn may finish before its start response arrives.
    if (r?.turn?.status === 'inProgress' && !this.turnId) this.turnId=r.turn.id;
  }
  async steer(prompt) {
    if (!this.turnId) throw new Error('No active Codex turn to steer');
    await this.peer.request('turn/steer',{threadId:this.threadId,expectedTurnId:this.turnId,input:textInput(prompt)});
    return 'steered';
  }
  async cancel() {
    if (!this.turnId) { this.peer.close(); return; }
    await this.peer.request('turn/interrupt',{threadId:this.threadId,turnId:this.turnId});
  }
  close() {this.peer.close();}
}

export class DshAdapter {
  constructor(cwd, onEvent, onDone, command = process.env.DISPATCHER_DSH_BIN || 'dsh', args = ['--profile','acp']) {
    this.cwd=cwd; this.event=onEvent; this.done=onDone;
    this.peer = new Peer(command,args,cwd);
    this.queue=[]; this.cancelled=false; this.running=false;
    this.peer.on('diagnostic', s => this.event('diagnostic',s));
    this.peer.on('closed',e => this.done(this.cancelled?'cancelled':'failed',e.message));
    this.peer.on('request',m=>{
      if (m.method==='session/request_permission') {
        const option=m.params?.options?.find(o=>o.kind==='reject_once');
        this.event('permission','Permission request denied');
        this.peer.respond(m.id,{outcome:option?{outcome:'selected',optionId:option.optionId}:{outcome:'cancelled'}});
      } else this.peer.reject(m.id,'Interactive client capability unavailable');
    });
    this.peer.on('notification',({method,params:p={}})=>{
      if(method!=='session/update' || p.sessionId!==this.sessionId) return;
      const u=p.update??{};
      if(u.sessionUpdate==='agent_message_chunk' && u.content?.type==='text') this.event('assistant',clip(u.content.text));
      else if(u.sessionUpdate==='tool_call' || u.sessionUpdate==='tool_call_update') this.event('activity',clip((u.title??'tool')+' '+(u.status??'')));
      else if(u.sessionUpdate==='usage_update') this.event('usage',clip(JSON.stringify(u)));
    });
  }
  async init(){
    const result=await this.peer.request('initialize',{protocolVersion:1,clientCapabilities:{},clientInfo:{name:'mcp-dispatcher',version:'0.1.0'}});
    if(result?.protocolVersion!==1) throw new Error('Unsupported ACP version');
    const r=await this.peer.request('session/new',{cwd:this.cwd,mcpServers:[]});
    if(!r?.sessionId) throw new Error('Missing DSH session ID');
    this.sessionId=r.sessionId;
  }
  async start(prompt){
    this.running=true;
    // Return promptly; settlement is delivered independently.
    this.loop(prompt).catch(e=>this.done(this.cancelled?'cancelled':'failed',e.message));
  }
  async loop(prompt){
    let next=prompt;
    while(next && !this.cancelled){
      const r=await this.peer.request('session/prompt',{sessionId:this.sessionId,prompt:textInput(next)},24*60*60*1000);
      if(this.cancelled || r?.stopReason==='cancelled'){this.done('cancelled');return;}
      if(r?.stopReason!=='end_turn'){this.done('failed','DSH stopped: '+(r?.stopReason??'unknown'));return;}
      next=this.queue.shift();
      if(next) this.event('control','Delivering queued follow-up');
    }
    this.running=false; this.done(this.cancelled?'cancelled':'completed');
  }
  async steer(prompt){
    if(!this.running || this.cancelled) throw new Error('No active DSH task');
    if(this.queue.length>=10) throw new Error('Follow-up queue full');
    this.queue.push(prompt); return 'queued_next_turn';
  }
  async cancel(){
    this.cancelled=true; this.queue.length=0;
    this.peer.notify('session/cancel',{sessionId:this.sessionId});
  }
  close(){this.peer.close();}
}
