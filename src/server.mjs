import { createInterface } from 'node:readline';
import { readFile } from 'node:fs/promises';
import { Dispatcher } from './dispatcher.mjs';

const uri='ui://mcp-dispatcher/console.html';
const mimeType='text/html;profile=mcp-app';
const panel=await readFile(new URL('../ui/console.html',import.meta.url),'utf8');
const app=new Dispatcher();
const str={type:'string'};
const schema=(props={}, required=[])=>({type:'object',properties:props,required,additionalProperties:false});
const tools=[
  {name:'open_dispatch_console',description:'Open the native dispatcher side panel and list current tasks. No work is started.',inputSchema:schema(),annotations:{readOnlyHint:true},_meta:{ui:{resourceUri:uri},'com.google.antigravity/ui':{entrypoints:[{type:'aux_pane',title:'Dispatch Console',tabKey:'resourceUri'}]}}},
  {name:'dispatch_task',description:'Launch a local coding agent in an allowed workspace. Only use when the user has explicitly requested execution.',inputSchema:schema({engine:{enum:['codex','dsh']},cwd:str,prompt:str},['engine','prompt']),annotations:{readOnlyHint:false,destructiveHint:true,openWorldHint:true}},
  {name:'list_tasks',description:'List tasks and their current lifecycle status.',inputSchema:schema(),annotations:{readOnlyHint:true}},
  {name:'inspect_task',description:'Read bounded recent events from a task, optionally after a cursor.',inputSchema:schema({id:str,after:{type:'integer',minimum:0}},['id']),annotations:{readOnlyHint:true}},
  {name:'steer_task',description:'Steer an active Codex turn or queue a DSH next-turn follow-up. Requires explicit user request.',inputSchema:schema({id:str,prompt:str},['id','prompt']),annotations:{readOnlyHint:false,destructiveHint:true,openWorldHint:true}},
  {name:'cancel_task',description:'Interrupt or cancel a task; does not revert file changes.',inputSchema:schema({id:str},['id']),annotations:{readOnlyHint:false,destructiveHint:true}}
];
function result(data){return {content:[{type:'text',text:JSON.stringify(data)}],structuredContent:data};}
function validateTool(name,args){
  const tool=tools.find(t=>t.name===name);if(!tool)throw new Error('Unknown tool');
  if(!args||typeof args!=='object'||Array.isArray(args))throw new Error('Arguments must be an object');
  const s=tool.inputSchema;
  for(const k of s.required)if(!Object.hasOwn(args,k))throw new Error('Missing '+k);
  for(const [k,v] of Object.entries(args)){
    const p=s.properties[k];if(!Object.hasOwn(s.properties,k))throw new Error('Unexpected argument '+k);
    if((p.type==='string'&&typeof v!=='string')||(p.type==='integer'&&(!Number.isSafeInteger(v)||v<0))||(p.enum&&!p.enum.includes(v)))throw new Error('Invalid '+k);
  }
}
async function call(name,args){
  validateTool(name,args);
  switch(name){
    case 'open_dispatch_console':case 'list_tasks':return app.list();
    case 'dispatch_task':return app.dispatch(args);
    case 'inspect_task':return app.inspect(args.id,args.after);
    case 'steer_task':return app.steer(args);
    case 'cancel_task':return app.cancel(args.id);
  }
}
function write(message){process.stdout.write(JSON.stringify({jsonrpc:'2.0',...message})+'\n');}
const supported=new Set(['2025-03-26','2025-06-18','2025-11-25']);
let initialized=false;
async function handle(m){
  if(!m||m.jsonrpc!=='2.0'||typeof m.method!=='string'||!Object.hasOwn(m,'id'))return;
  const id=m.id,p=m.params??{};
  try{
    let r;
    if(m.method==='initialize'){
      const version=supported.has(p.protocolVersion)?p.protocolVersion:'2025-11-25';
      initialized=true;
      r={protocolVersion:version,capabilities:{tools:{},resources:{}},serverInfo:{name:'mcp-dispatcher',version:'0.1.0'}};
    }else{
      if(!initialized)throw new Error('Not initialized');
      switch(m.method){
        case 'ping':r={};break;
        case 'tools/list':r={tools};break;
        case 'resources/list':r={resources:[{uri,name:'Dispatch Console',mimeType}]};break;
        case 'resources/templates/list':r={resourceTemplates:[]};break;
        case 'resources/read':
          if(p.uri!==uri)throw new Error('Unknown resource');
          r={contents:[{uri,mimeType,text:panel,_meta:{ui:{csp:{connectDomains:[],resourceDomains:[]}}}}]};break;
        case 'tools/call':
          try{r=result(await call(p.name,p.arguments??{}));}catch(e){r={isError:true,content:[{type:'text',text:String(e.message)}]};}break;
        default:write({id,error:{code:-32601,message:'Method not found'}});return;
      }
    }
    write({id,result:r});
  }catch(e){write({id,error:{code:-32602,message:String(e.message)}});}
}
const rl=createInterface({input:process.stdin,crlfDelay:Infinity});
rl.on('line',line=>{
  if(line.length>2_000_000){write({id:null,error:{code:-32600,message:'Frame too large'}});return;}
  try{void handle(JSON.parse(line));}catch{write({id:null,error:{code:-32700,message:'Parse error'}});}
});
rl.on('close',()=>app.close());
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{app.close();rl.close();process.exit(0);});
