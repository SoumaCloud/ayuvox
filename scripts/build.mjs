import {build} from 'esbuild';
import {assets} from './assets.mjs';
import {mkdir,copyFile} from 'node:fs/promises';
const input="import {createHandler} from './server/entry.mjs'; export default {fetch:createHandler("+JSON.stringify(await assets())+")};";
await build({stdin:{contents:input,resolveDir:process.cwd()},bundle:true,outfile:'dist/server/index.js',format:'esm',platform:'browser',target:'es2022'});
await mkdir('dist/.openai',{recursive:true});
await copyFile('.openai/hosting.json','dist/.openai/hosting.json');
