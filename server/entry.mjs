import {api} from './api.mjs';
export function createHandler(assets) {
  return async function handle(req,env) {
    const path=new URL(req.url).pathname;
    if(path.startsWith('/api/'))return api(req,env);
    if(req.method!=='GET' && req.method!=='HEAD')return new Response(null,{status:405});
    const asset=assets[path==='/'?'/index.html':path];
    if(!asset)return new Response('Page unavailable.',{status:404});
    const [type,content]=asset;
    return new Response(req.method==='HEAD'?null:content,{headers:{
      'Content-Type':type,'Cache-Control':'no-cache','X-Robots-Tag':'noindex, nofollow',
      'Referrer-Policy':'same-origin','X-Content-Type-Options':'nosniff','Permissions-Policy':'microphone=(self), camera=()',
      'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' https://api.openai.com; img-src 'self' data:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'"
    }});
  };
}
