import test from 'node:test';
import assert from 'node:assert/strict';
import {assets} from '../scripts/assets.mjs';
import {createHandler} from '../server/entry.mjs';

const origin='https://test-clinic.example';
const app=createHandler(await assets());
const get=path=>app(new Request(origin+path),{});

test('Android and iOS install assets resolve with the declared MIME types and PNG dimensions',async()=>{
  const home=await get('/');
  assert.match(await home.text(),/<link rel="manifest" href="\/app.webmanifest">/);
  const file=await get('/app.webmanifest');
  assert.equal(file.headers.get('content-type'),'application/manifest+json');
  const manifest=await file.json();
  assert.equal(manifest.display,'standalone');assert.equal(manifest.start_url,'/');assert.equal(manifest.scope,'/');
  assert.ok(manifest.icons.some(i=>i.purpose==='maskable'));
  for(const icon of [...manifest.icons,{src:'/icon-180.png',sizes:'180x180'}]){
    const res=await get(icon.src);
    assert.equal(res.status,200);assert.equal(res.headers.get('content-type'),'image/png');
    const buf=Buffer.from(await res.arrayBuffer());
    assert.equal(buf.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
    assert.equal(buf.readUInt32BE(16)+'x'+buf.readUInt32BE(20),icon.sizes);
  }
});
test('public metadata describes only app access, with clinical views and API marked noindex',async()=>{
  const about=await get('/about');
  assert.equal(about.status,200);assert.equal(about.headers.get('x-robots-tag'),null);
  const page=await about.text();
  assert.ok(page.includes('rel="canonical" href="'+origin+'/about"'));
  assert.ok(page.includes('property="og:url" content="'+origin+'/about"'));
  assert.doesNotMatch(page,/Ananya|Ravi Mehta|Mira Das|\/api\/|<script|{{APP_ORIGIN}}/);
  const xml=await (await get('/sitemap.xml')).text();
  assert.deepEqual([...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1]),[origin+'/about']);
  const rules=await (await get('/robots.txt')).text();
  assert.ok(rules.includes('Sitemap: '+origin+'/sitemap.xml'));assert.ok(rules.includes('Disallow: /'));
  for(const path of ['/','/index.html','/api/session','/api/workspace','/no-such-view']){
    const res=await get(path);
    assert.match(res.headers.get('x-robots-tag'),/noindex/);
    if(path==='/api/workspace')assert.equal(res.status,401);
  }
});
