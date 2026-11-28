import {api} from './api.mjs';

const securityHeaders={
  'Referrer-Policy':'same-origin','X-Content-Type-Options':'nosniff','Permissions-Policy':'microphone=(self), camera=()',
  'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' https://api.openai.com; img-src 'self' data:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'"
};
export function createHandler(assets) {
  return async function handle(req,env) {
    const {pathname:path,origin}=new URL(req.url);
    if(path.startsWith('/api/'))return api(req,env);
    const privateHeaders={'X-Robots-Tag':'noindex, nofollow'};
    if(req.method!=='GET' && req.method!=='HEAD')return new Response(null,{status:405,headers:privateHeaders});
    const meta=path==='/about';
    const escapedOrigin=origin.replaceAll('&','&amp;').replaceAll('\"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
    if(path==='/about.html')return Response.redirect(origin+'/about',308);
    let asset=assets[meta?'/about.html':path==='/'?'/index.html':path];
    if(path==='/robots.txt')asset=['text/plain; charset=utf-8','User-agent: *\nAllow: /about$\nAllow: /icon-512.png$\nDisallow: /\nSitemap: '+origin+'/sitemap.xml\n'];
    if(path==='/sitemap.xml')asset=['application/xml; charset=utf-8','<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>'+escapedOrigin+'/about</loc></url></urlset>'];
    if(!asset)return new Response('Page unavailable.',{status:404,headers:privateHeaders});
    const [type,content]=asset;
    const body=type==='image/png'?Uint8Array.from(atob(content),x=>x.charCodeAt(0)):meta?content.replaceAll('{{APP_ORIGIN}}',escapedOrigin):content;
    return new Response(req.method==='HEAD'?null:body,{headers:{
      ...securityHeaders,...(meta?{}:privateHeaders),'Content-Type':type,'Cache-Control':'no-cache'
    }});
  };
}
