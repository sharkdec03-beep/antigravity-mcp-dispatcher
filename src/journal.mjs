import {mkdirSync,readFileSync,writeFileSync,renameSync,unlinkSync,statSync} from 'node:fs';
import {isAbsolute,join} from 'node:path';
import {randomUUID} from 'node:crypto';

// Opt-in, local storage. One server instance per directory; no request replay.
export class WorkflowJournal {
  constructor(directory){
    if(typeof directory!=='string'||!isAbsolute(directory))throw Error('Configure an absolute workflow state directory');
    mkdirSync(directory,{recursive:true,mode:0o700});
    this.directory=directory;this.file=join(directory,'workflows.json');
  }
  load(){
    let data;
    try{
      if(statSync(this.file).size>48*1024*1024)throw Error('Workflow state too large');
      data=JSON.parse(readFileSync(this.file,'utf8'));
    }catch(e){if(e.code==='ENOENT')return [];throw Error('Unable to read workflow state');}
    if(data?.version!==1||!Array.isArray(data.runs)||data.runs.some(r=>!r||typeof r.id!=='string'||!Array.isArray(r.tasks)||typeof r.status!=='string'||!['planning','running','synthesizing','completed','partial','failed','cancelled','interrupted'].includes(r.status)))throw Error('Invalid workflow state');
    return data.runs;
  }
  save(runs){
    const data=JSON.stringify({version:1,runs});
    if(Buffer.byteLength(data)>48*1024*1024)throw Error('Workflow state exceeds storage limit');
    const tmp=join(this.directory,'.workflows-'+randomUUID()+'.tmp');
    try{writeFileSync(tmp,data,{mode:0o600,flag:'wx',flush:true});renameSync(tmp,this.file);}
    finally{try{unlinkSync(tmp);}catch{}}
  }
}
