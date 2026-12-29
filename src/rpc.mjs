import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';

/** A newline-delimited JSON-RPC subprocess; byte-bounded, no shell. */
export class Peer extends EventEmitter {
  constructor(command, args, cwd, { jsonrpc = true } = {}) {
    super();
    this.pending = new Map();
    this.next = 1;
    this.jsonrpc = jsonrpc;
    this.closed = false;
    this.buffer = '';
    const env=Object.fromEntries(Object.entries(process.env).filter(([name])=>!name.toUpperCase().startsWith('DISPATCHER_TEAM_')));
    this.child = spawn(command, args, { cwd, env, shell: false, stdio: ['pipe','pipe','pipe'], windowsHide: true });
    this.child.stdout.setEncoding('utf8');
    this.child.stdout.on('data', chunk => {
      this.buffer += chunk;
      let i;
      while ((i = this.buffer.indexOf('\n')) !== -1) {
        const line = this.buffer.slice(0, i);
        this.buffer = this.buffer.slice(i + 1);
        if (line.length > 2_000_000) { this.fail(new Error('Worker frame too large')); return; }
        if (!line.trim()) continue;
        try { this.receive(JSON.parse(line)); } catch (error) { this.emit('diagnostic', 'Invalid worker frame: ' + error.message); }
      }
      if (this.buffer.length > 2_000_000) this.fail(new Error('Worker frame too large'));
    });
    this.child.stderr.setEncoding('utf8');
    this.child.stderr.on('data', chunk => this.emit('diagnostic', chunk.slice(0, 4000)));
    this.child.stdin.on('error', e => this.fail(e));
    this.child.on('error', e => this.fail(e));
    this.child.on('exit', (code, signal) => this.fail(new Error('Worker exited: ' + (signal ?? code))));
  }
  send(message) {
    if (this.closed || !this.child.stdin.writable) throw new Error('Worker connection closed');
    this.child.stdin.write(JSON.stringify(this.jsonrpc ? {jsonrpc:'2.0', ...message} : message) + '\n');
  }
  request(method, params = {}, timeout = 30000) {
    if (this.closed) return Promise.reject(new Error('Worker connection closed'));
    const id = this.next++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(method + ' timed out; outcome may be unknown'));
      }, timeout);
      this.pending.set(id, {resolve, reject, timer});
      try { this.send({id, method, params}); } catch (e) { clearTimeout(timer); this.pending.delete(id); reject(e); }
    });
  }
  notify(method, params = {}) { this.send({method, params}); }
  respond(id, result) { this.send({id, result}); }
  reject(id, message) { this.send({id, error:{code:-32601, message}}); }
  receive(message) {
    if (!message || typeof message !== 'object') return;
    if (typeof message.method === 'string') {
      if (Object.hasOwn(message, 'id')) this.emit('request', message);
      else this.emit('notification', message);
    } else if (this.pending.has(message.id)) {
      const p = this.pending.get(message.id);
      clearTimeout(p.timer); this.pending.delete(message.id);
      if (message.error) p.reject(new Error(String(message.error.message ?? 'Worker RPC failed')));
      else p.resolve(message.result);
    }
  }
  fail(error) {
    if (this.closed) return;
    this.closed = true;
    for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(error); }
    this.pending.clear();
    this.child.kill();
    this.emit('closed', error);
  }
  close() {
    if (!this.closed) {
      this.child.stdin.end();
      this.fail(new Error('Worker connection closed'));
    }
  }
}
