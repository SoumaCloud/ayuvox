import {readFile,readdir} from 'node:fs/promises';
const base=new URL('../',import.meta.url);
export async function assets(){
  const out={'/robots.txt':['text/plain','User-agent: *\nDisallow: /\n']};
  const types={'.html':'text/html; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml'};
  for(const name of await readdir(new URL('app/',base))) {
    const ext=Object.keys(types).find(e=>name.endsWith(e));
    if(ext)out['/'+name]=[types[ext],await readFile(new URL('app/'+name,base),'utf8')];
  }
  for(const name of ['browser','languages','realtime'])out['/voice/'+name+'.mjs']=['text/javascript; charset=utf-8',await readFile(new URL('voice/'+name+'.mjs',base),'utf8')];
  return out;
}
