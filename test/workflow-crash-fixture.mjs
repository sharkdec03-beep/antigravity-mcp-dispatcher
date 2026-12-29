import {WorkflowCoordinator} from '../src/workflows.mjs';
import {WorkflowJournal} from '../src/journal.mjs';
// Simulates termination while a billable planning call is unresolved.
const registry={list:()=>['openai','grok'].map(id=>({id,configured:true})),advise:()=>new Promise(()=>{})};
const w=new WorkflowCoordinator({registry,journal:new WorkflowJournal(process.argv[2])});
const r=w.start({brief:'Crash recovery fixture',providers:['openai','grok'],lead:'openai',consent:true,requestId:'crash-fixture-0001'});
process.stdout.write(r.id+'\n');
setInterval(()=>{},1000);
