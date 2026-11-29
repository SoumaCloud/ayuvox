import {readFile,readdir} from 'node:fs/promises';
const base=new URL('../',import.meta.url);
export async function assets(){
  const out={};
  const types={'.html':'text/html; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json'};
  for(const name of await readdir(new URL('app/',base))) {
    const ext=Object.keys(types).find(e=>name.endsWith(e));
    if(!ext)continue;
    const file=new URL('app/'+name,base);
    out['/'+name]=[types[ext],await readFile(file,ext==='.png'?'base64':'utf8')];
  }
  for(const name of ['browser','languages','realtime','capture','output'])out['/voice/'+name+'.mjs']=['text/javascript; charset=utf-8',await readFile(new URL('voice/'+name+'.mjs',base),'utf8')];
  return out;
}
