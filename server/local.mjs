import http from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {assets} from '../scripts/assets.mjs';
import {createHandler} from './entry.mjs';
const directory=resolve(process.env.AYUVOX_DATA_DIR||'.runtime');
mkdirSync(directory,{recursive:true,mode:0o700});
const db=new DatabaseSync(resolve(directory,'workspace.sqlite'));
db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000');
if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='demo_sessions'").get()){
  db.exec('BEGIN');
  try{db.exec(readFileSync(new URL('../drizzle/0000_demo.sql',import.meta.url),'utf8'));db.exec('COMMIT');}
  catch(e){db.exec('ROLLBACK');throw e;}
}
const env={...process.env,DB:{prepare(sql){const s=db.prepare(sql);return {bind(...args){return {first:()=>s.get(...args),run:()=>({meta:s.run(...args)})};}};} }};
const port=Number(process.env.PORT||4173);
http.createServer(async (request,response)=>{
  try {
    const host=request.headers.host;
    if(!host || !/^(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(host)) {response.writeHead(403);response.end();return;}
    const init={method:request.method,headers:request.headers};
    if(request.method!=='GET'&&request.method!=='HEAD') Object.assign(init,{body:request,duplex:'half'});
    const result=await createHandler(await assets())(new Request('http://'+host+request.url,init),env);
    response.writeHead(result.status,Object.fromEntries(result.headers));
    response.end(Buffer.from(await result.arrayBuffer()));
  }catch{response.writeHead(500);response.end('Request failed.');}
}).listen(port,'127.0.0.1',()=>console.log('Ayuvox is running at http://127.0.0.1:'+port));
