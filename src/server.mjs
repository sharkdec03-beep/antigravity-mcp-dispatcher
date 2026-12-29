import { createInterface } from 'node:readline';
import { readFile } from 'node:fs/promises';
import { Dispatcher } from './dispatcher.mjs';
import { TeamCoordinator } from './teams.mjs';
import { WorkflowCoordinator } from './workflows.mjs';
import { WorkflowJournal } from './journal.mjs';

const uri='ui://mcp-dispatcher/console.html';
const teamUri='ui://mcp-dispatcher/team.html';
const mimeType='text/html;profile=mcp-app';
const panel=await readFile(new URL('../ui/console.html',import.meta.url),'utf8');
const teamPanel=await readFile(new URL('../ui/team.html',import.meta.url),'utf8');
const app=new Dispatcher();
const teams=new TeamCoordinator();
const workflows=new WorkflowCoordinator({journal:process.env.DISPATCHER_STATE_DIR?new WorkflowJournal(process.env.DISPATCHER_STATE_DIR):null});
const str={type:'string'};
const schema=(props={}, required=[])=>({type:'object',properties:props,required,additionalProperties:false});
const tools=[
  {name:'open_team_console',description:'Open the AI team planning side panel without making provider requests.',inputSchema:schema(),annotations:{readOnlyHint:true},_meta:{ui:{resourceUri:teamUri},'com.google.antigravity/ui':{entrypoints:[{type:'aux_pane',title:'AI Team',tabKey:'resourceUri'}]}}},
  {name:'list_providers',description:'List supported AI providers and configuration status without returning credentials.',inputSchema:schema(),annotations:{readOnlyHint:true}},
  {name:'start_workflow',description:'Lead assigns bounded dependent text tasks to chosen providers and reviews results. Requires explicit user consent to share task briefs and dependency outputs with selected providers and incur API costs. Does not edit files.',inputSchema:schema({brief:str,providers:{type:'array',items:str,minItems:2,maxItems:5,uniqueItems:true},lead:str,consent:{type:'boolean'},mode:{enum:['auto','manual']},workerSlots:{type:'array',items:str,minItems:1,maxItems:6},maxTasks:{type:'integer',minimum:1,maximum:12},requestId:str,modelSelections:{type:'array',items:str,maxItems:5}},['brief','providers','lead','consent']),annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:true}},
  {name:'list_workflows',description:'List coordinated workflows.',inputSchema:schema(),annotations:{readOnlyHint:true}},
  {name:'inspect_workflow',description:'Inspect assigned tasks and deliverables.',inputSchema:schema({id:str},['id']),annotations:{readOnlyHint:true}},
  {name:'cancel_workflow',description:'Stop a coordinated workflow; submitted calls may incur charges.',inputSchema:schema({id:str},['id']),annotations:{readOnlyHint:false,destructiveHint:true}},
  {name:'start_team',description:'Request independent advisory proposals and lead synthesis from selected paid external providers. Only call when user explicitly consents to sharing the project brief and peer proposals with selected providers and possible API costs.',inputSchema:schema({brief:str,providers:{type:'array',items:str,minItems:2,maxItems:4,uniqueItems:true},lead:str,consent:{type:'boolean'}},['brief','providers','lead','consent']),annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:true}},
  {name:'list_teams',description:'List existing team planning sessions.',inputSchema:schema(),annotations:{readOnlyHint:true}},
  {name:'inspect_team',description:'Read the team proposals, status and synthesis.',inputSchema:schema({id:str},['id']),annotations:{readOnlyHint:true}},
  {name:'cancel_team',description:'Stop a team planning session. Already submitted provider requests may incur charges.',inputSchema:schema({id:str},['id']),annotations:{readOnlyHint:false,destructiveHint:true}},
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
    if((p.type==='string'&&typeof v!=='string')||(p.type==='integer'&&(!Number.isSafeInteger(v)||v<(p.minimum??0)||v>(p.maximum??Infinity)))||(p.type==='boolean'&&typeof v!=='boolean')||(p.type==='array'&&(!Array.isArray(v)||v.length<(p.minItems??0)||v.length>(p.maxItems??Infinity)||v.some(x=>typeof x!=='string')||(p.uniqueItems&&new Set(v).size!==v.length)))||(p.enum&&!p.enum.includes(v)))throw new Error('Invalid '+k);
  }
}
async function call(name,args){
  validateTool(name,args);
  switch(name){
    case 'open_team_console':return {...teams.listProviders(),...workflows.list()};
    case 'start_workflow':return workflows.start(args);
    case 'list_workflows':return workflows.list();
    case 'inspect_workflow':return workflows.inspect(args.id);
    case 'cancel_workflow':return workflows.cancel(args.id);
    case 'list_providers':return teams.listProviders();
    case 'start_team':return teams.start(args);
    case 'list_teams':return teams.list();
    case 'inspect_team':return teams.inspect(args.id);
    case 'cancel_team':return teams.cancel(args.id);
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
      r={protocolVersion:version,capabilities:{tools:{},resources:{}},serverInfo:{name:'mcp-dispatcher',version:'0.3.0-dev.0'}};
    }else{
      if(!initialized)throw new Error('Not initialized');
      switch(m.method){
        case 'ping':r={};break;
        case 'tools/list':r={tools};break;
        case 'resources/list':r={resources:[{uri,name:'Dispatch Console',mimeType},{uri:teamUri,name:'AI Team',mimeType}]};break;
        case 'resources/templates/list':r={resourceTemplates:[]};break;
        case 'resources/read':
          if(p.uri!==uri&&p.uri!==teamUri)throw new Error('Unknown resource');
          r={contents:[{uri:p.uri,mimeType,text:p.uri===uri?panel:teamPanel,_meta:{ui:{csp:{connectDomains:[],resourceDomains:[]}}}}]};break;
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
rl.on('close',()=>{try{workflows.close();}finally{teams.close();app.close();}});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{try{workflows.close();}finally{teams.close();app.close();}rl.close();process.exit(0);});
