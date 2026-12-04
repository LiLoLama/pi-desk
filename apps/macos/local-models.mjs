import {readdir,readFile,writeFile,mkdir,realpath,stat,rename,rm,statfs,access,open} from 'node:fs/promises';
import path from 'node:path';import os from 'node:os';import http from 'node:http';import net from 'node:net';
import {spawn} from 'node:child_process';import {createWriteStream} from 'node:fs';import {createHash,randomBytes,randomUUID} from 'node:crypto';
const GiB=1024**3;
export const runtimeSources={
 gguf:{url:'https://github.com/ggml-org/llama.cpp/releases/download/b11013/llama-b11013-bin-macos-arm64.tar.gz',sha:'e6e0c82862f409d2250e077562177caccf4fc0ff33ed712701aca902a531bd51'},
 uv:{url:'https://github.com/astral-sh/uv/releases/download/0.12.15/uv-aarch64-apple-darwin.tar.gz',sha:'dc304b9ed1b24174572290fba60ac3f6fe63c73a671f0439e62a91375841964d'}
};
const exists=async p=>{try{await access(p);return true;}catch{return false;}};
// Folder lists are compared by realpath: symlinked data directories (/var, 8.3 short names) must still match.
const canonical=async p=>{try{return await realpath(p);}catch{return path.resolve(p);}};
const atomic=async(p,o)=>{await writeFile(p+'.tmp',JSON.stringify(o,null,2),{mode:0o600});await rename(p+'.tmp',p);};
const hash=s=>createHash('sha256').update(s).digest('hex').slice(0,24);
export function suitability(bytes,memory=os.totalmem()){if(!bytes)return {fit:'Größe unbekannt',rank:3};const estimate=bytes*1.25+2*GiB;return estimate<memory*0.65?{fit:'Gute Speicherreserve',rank:0}:estimate<memory*0.85?{fit:'Knapp bemessen',rank:1}:{fit:'Voraussichtlich zu groß',rank:2};}
// Context planning reads only metadata (GGUF header or config.json), never weights.
// The agent's system prompt with tool definitions alone needs about 10k tokens.
const contextSteps=[16384,32768,65536,131072,262144,524288,1048576];
export const defaultContextSize=32768,minimumAgentContext=16384;
// Reasoning models (Qwen 3.x and similar) often think for several thousand tokens before their first tool call.
// A fixed 2048-token cap ended those turns as `length` with neither text nor tool call; OMP then treats the turn as
// context overflow, compacts and shakes every tool result into an artifact placeholder. The budget scales with the context.
export const mlxLauncherSource=`# Pi Desk: startet mlx_lm.server mit nachsichtigem Werkzeug-Parser (wird beim Modellstart neu geschrieben).
import json, logging, sys
from mlx_lm import server
from mlx_lm.tool_parsers import qwen3_coder

_convert = qwen3_coder._convert_param_value

def _lenient(param_value, param_name, param_config):
    try:
        return _convert(param_value, param_name, param_config)
    except Exception as e:
        logging.warning("Pi Desk: Werkzeugparameter %r nicht lesbar (%s), als Text weitergegeben", param_name, type(e).__name__)
        return param_value

qwen3_coder._convert_param_value = _lenient

_init = server.ToolCallFormatter.__init__

def _init_safe(self, tool_parser, tools, streaming=False):
    def safe(text, tools_):
        try:
            return tool_parser(text, tools_)
        except (ValueError, json.JSONDecodeError):
            raise
        except Exception as e:
            raise ValueError(type(e).__name__ + ": " + str(e)) from e
    _init(self, safe if tool_parser else tool_parser, tools, streaming)

server.ToolCallFormatter.__init__ = _init_safe
sys.argv[0] = "mlx_lm.server"
server.main()
`;
export function outputTokenLimit(contextSize){const n=Number(contextSize)>0?Number(contextSize):defaultContextSize;return Math.min(16384,Math.max(4096,Math.floor(n/4)));}
// The gateway pins the model and caps output at the budget OMP was told about (maxTokens in models.yml).
export function gatewayRequest(input,model,outputLimit){const out={...input};out.model=model.format==='gguf'?'local':model.path;delete out.adapters;delete out.draft_model;const requested=Number(out.max_tokens??out.max_completion_tokens);delete out.max_completion_tokens;out.max_tokens=Math.min(requested>0?requested:outputLimit,outputLimit);return out;}
const ggufSizes={0:1,1:1,2:2,3:2,4:4,5:4,6:4,7:1,10:8,11:8,12:8};
export async function ggufMetadata(file){const fh=await open(file,'r');let buf=Buffer.alloc(0),pos=0,offset=0,read=0;
 const need=async n=>{while(buf.length-pos<n){const chunk=Buffer.alloc(Math.max(1<<20,n));const {bytesRead}=await fh.read(chunk,0,chunk.length,offset);if(!bytesRead)throw Error('GGUF-Kopf unvollständig.');offset+=bytesRead;if((read+=bytesRead)>256*1024**2)throw Error('GGUF-Kopf zu groß.');buf=Buffer.concat([buf.subarray(pos),chunk.subarray(0,bytesRead)]);pos=0;}};
 const skip=n=>{const here=buf.length-pos;if(n<=here){pos+=n;return;}offset+=n-here;buf=Buffer.alloc(0);pos=0;};
 const readers=[p=>buf.readUInt8(p),p=>buf.readInt8(p),p=>buf.readUInt16LE(p),p=>buf.readInt16LE(p),p=>buf.readUInt32LE(p),p=>buf.readInt32LE(p),p=>buf.readFloatLE(p),p=>buf[p]!==0,null,null,p=>Number(buf.readBigUInt64LE(p)),p=>Number(buf.readBigInt64LE(p)),p=>buf.readDoubleLE(p)];
 const num=async t=>{const n=ggufSizes[t];if(!n)throw Error('Unbekannter GGUF-Typ.');await need(n);pos+=n;return readers[t](pos-n);};
 const str=async()=>{const n=await num(10);if(n>16*1024**2)throw Error('GGUF-Kopf ungültig.');await need(n);pos+=n;return buf.toString('utf8',pos-n,pos);};
 try{await need(4);if(buf.toString('latin1',0,4)!=='GGUF')throw Error('Keine GGUF-Datei.');pos=4;if(await num(4)<2)throw Error('GGUF-Version nicht unterstützt.');await num(10);const count=await num(10),meta={};
  for(let i=0;i<Math.min(count,100000);i++){const key=await str(),type=await num(4);
   if(type===9){const inner=await num(4),n=await num(10);if(inner===8){for(let j=0;j<n;j++)await str();}else if(!ggufSizes[inner])throw Error('Verschachtelte GGUF-Liste.');else if(n<=4096){const values=[];for(let j=0;j<n;j++)values.push(await num(inner));meta[key]=values;}else skip(n*ggufSizes[inner]);}
   else meta[key]=type===8?await str():await num(type);}
  return meta;}finally{await fh.close();}}
const perLayer=(v,n)=>Array.isArray(v)?v:Array(n).fill(v);
// f16/bf16 KV cache; per-layer arrays cover hybrid models with attention-free layers.
export function kvProfile({layers,heads,kvHeads,keyLength,valueLength,embedding,trained}){if(!Number.isInteger(layers)||layers<1)return null;const h=perLayer(heads,layers),kv=perLayer(kvHeads??heads,layers);let perToken=0;for(let i=0;i<layers;i++){const k=keyLength??(embedding&&h[i]?embedding/h[i]:0);perToken+=(kv[i]||0)*(k+(valueLength??k))*2;}return {trained:Number.isInteger(trained)&&trained>0?trained:null,kvBytesPerToken:perToken>0&&Number.isFinite(perToken)?Math.round(perToken):null};}
export function ggufProfile(m){const a=m['general.architecture'],g=k=>m[a+'.'+k];return kvProfile({layers:g('block_count'),heads:g('attention.head_count'),kvHeads:g('attention.head_count_kv'),keyLength:g('attention.key_length'),valueLength:g('attention.value_length'),embedding:g('embedding_length'),trained:g('context_length')});}
export function configProfile(c){const t=c.text_config||c;return kvProfile({layers:t.num_hidden_layers,heads:t.num_attention_heads,kvHeads:t.num_key_value_heads,keyLength:t.head_dim,valueLength:t.head_dim,embedding:t.hidden_size,trained:t.max_position_embeddings});}
const profiles=new Map();
async function cachedGgufProfile(p){const s=await stat(p),key=p+':'+s.size+':'+s.mtimeMs;if(!profiles.has(key)){let v=null;try{v=ggufProfile(await ggufMetadata(p));}catch{}profiles.set(key,v);}return profiles.get(key);}
export function contextOptions(model,memory=os.totalmem()){const max=Math.min(model.trained||131072,1048576),sizes=contextSteps.filter(n=>n<=max);if(!sizes.includes(max))sizes.push(max);
 return sizes.map(size=>{const bytes=model.kvBytesPerToken&&model.bytes?Math.round(model.bytes*1.05+model.kvBytesPerToken*size+1.5*GiB):null;const fit=!bytes?'unknown':bytes<memory*0.65?'good':bytes<memory*0.85?'tight':'too-large';return {size,bytes,fit,disabled:fit==='too-large',tooSmall:size<minimumAgentContext};});}
export function defaultContext(options){const usable=options.filter(o=>!o.disabled&&!o.tooSmall);return (usable.filter(o=>o.size<=defaultContextSize).at(-1)||usable[0]||options.find(o=>!o.disabled)||options[0]).size;}
function safeRepo(id){if(typeof id!=='string'||! /^[\w.-]+\/[\w.-]+$/.test(id)||id.includes('..'))throw Error('Ungültiges Modell-Repository.');return id;}
function safeFile(name){if(typeof name!=='string'||name.startsWith('/')||name.split('/').some(x=>!x||x==='..'||x==='.')||name.includes('\\'))throw Error('Ungültiger Modell-Dateipfad.');return name;}
export async function scanFolders(folders){
 const models=[],errors=[],seen=new Set();let visited=0;
 async function walk(dir,depth){if(depth>12||++visited>25000)return;let root;try{root=await realpath(dir);if(seen.has(root))return;seen.add(root);const entries=await readdir(root,{withFileTypes:true});
 const files=entries.map(e=>e.name);const weights=files.filter(n=>n.endsWith('.safetensors'));
 if(files.includes('config.json')&&weights.length&&(files.includes('tokenizer.json')||files.includes('tokenizer.model'))){
  const config=JSON.parse(await readFile(path.join(root,'config.json'),'utf8'));const bytes=(await Promise.all(weights.map(async n=>(await stat(path.join(root,n))).size))).reduce((a,b)=>a+b,0);
  models.push({id:hash(root),name:path.basename(path.dirname(root))==='snapshots'&&path.basename(path.dirname(path.dirname(root))).startsWith('models--')?path.basename(path.dirname(path.dirname(root))).replace(/^models--/,'').replaceAll('--','/'):path.basename(root),path:root,format:'mlx',bytes,architecture:config.model_type||'',...configProfile(config),...suitability(bytes)});
 }
 for(const entry of entries){const p=path.join(root,entry.name);if(entry.name.startsWith('.')&&entry.name!=='.cache')continue;
 if(entry.name.endsWith('.gguf')){if(/(?:mmproj|projector)/i.test(entry.name))continue;const split=entry.name.match(/-(\d{5})-of-(\d{5})\.gguf$/);if(split&&split[1]!=='00001')continue;
 let bytes=(await stat(p)).size;if(split){const total=Number(split[2]);if(total>256)continue;for(let i=2;i<=total;i++)bytes+=(await stat(p.replace(/-00001-of-/,`-${String(i).padStart(5,'0')}-of-`))).size;}
 models.push({id:hash(p),name:entry.name.replace(/\.gguf$/,''),path:p,format:'gguf',bytes,...(await cachedGgufProfile(p)),...suitability(bytes)});
 }else if(entry.isDirectory()||entry.isSymbolicLink()){if(['blobs','.git','node_modules'].includes(entry.name))continue;if((await stat(p)).isDirectory())await walk(p,depth+1);}
 }
 }catch(e){errors.push({path:dir,message:e.code==='EACCES'?'Zugriff verweigert':e.code==='ENOENT'?'Ordner oder Modelldatei fehlt':e.message});}}
 for(const f of folders)await walk(f,0);return {models:models.sort((a,b)=>a.rank-b.rank||a.name.localeCompare(b.name)),errors,truncated:visited>25000};
}
async function json(url,signal){const r=await fetch(url,{signal:signal?AbortSignal.any([signal,AbortSignal.timeout(20000)]):AbortSignal.timeout(20000)});if(!r.ok)throw Error(r.status===401||r.status===403?'Modell benötigt eine Freigabe. Bitte zunächst auf Hugging Face herunterladen.':`Modellkatalog nicht erreichbar (HTTP ${r.status}).`);return r.json();}
export async function searchCatalog(query,format){if(!['gguf','mlx'].includes(format))throw Error('Format auswählen.');const u=new URL('https://huggingface.co/api/models');u.search=new URLSearchParams({search:String(query||'').slice(0,100),filter:format,sort:'downloads',direction:'-1',limit:'30',full:'true'});const rows=(await json(u)).filter(r=>!r.private&&!r.disabled).slice(0,12);
 const result=await Promise.all(rows.map(async r=>{const base={id:r.id,name:r.id.split('/').pop(),format,downloads:r.downloads||0,license:r.cardData?.license||'Lizenz auf Modellseite prüfen',url:'https://huggingface.co/'+r.id};try{const info=await catalogFiles(r.id,format);const candidate=format==='mlx'?{bytes:info.bytes,...suitability(info.bytes)}:recommendFile(info.files);return {...base,...candidate};}catch{return {...base,...suitability(0)};}}));return result.sort((a,b)=>a.rank-b.rank||b.downloads-a.downloads);}
export function recommendFile(files){const candidates=files.filter(f=>!/-0*(?:[2-9]|[1-9][0-9]+)-of-/.test(f.name)).map(f=>({...f,bytes:variantSize(files,f.name),...suitability(variantSize(files,f.name))}));candidates.sort((a,b)=>a.rank-b.rank||Number(!/Q4_K_M/i.test(a.name))-Number(!/Q4_K_M/i.test(b.name))||a.bytes-b.bytes);const c=candidates[0];return c?{bytes:c.bytes,fit:c.fit,rank:c.rank,suggestedFile:c.name}:suitability(0);}
export function variantSize(files,name){const split=name.match(/^(.*)-\d{5}-of-(\d{5})\.gguf$/);return split?files.filter(f=>f.name.startsWith(split[1]+'-')&&f.name.endsWith('-of-'+split[2]+'.gguf')).reduce((n,f)=>n+f.bytes,0):files.find(f=>f.name===name)?.bytes||0;}
export async function catalogFiles(repo,format,signal){safeRepo(repo);if(!['mlx','gguf'].includes(format))throw Error('Ungültiges Modellformat.');const doc=await json('https://huggingface.co/api/models/'+repo+'?blobs=true',signal);if(!/^[a-f0-9]{40}$/.test(doc.sha))throw Error('Modellversion nicht eindeutig.');const siblings=doc.siblings||[];
 let files=siblings.filter(f=>format==='gguf'?f.rfilename.endsWith('.gguf')&&!/(?:mmproj|projector)/i.test(f.rfilename):/\.(?:json|safetensors|model|txt|jinja|tiktoken)$/.test(f.rfilename));
 files=files.map(f=>({name:safeFile(f.rfilename),bytes:f.size||f.lfs?.size||0,sha:f.lfs?.sha256||null}));
 if(format==='mlx'&&(!files.some(f=>f.name==='config.json')||!files.some(f=>f.name.endsWith('.safetensors'))))throw Error('Keine unterstützte MLX-Modellstruktur gefunden.');
 const bytes=files.reduce((n,f)=>n+f.bytes,0);return {repo,revision:doc.sha,files:files.map(f=>({...f,variantBytes:variantSize(files,f.name)})),bytes,...suitability(bytes),license:doc.cardData?.license||'Lizenz auf Modellseite prüfen'};
}
export class LocalModels {
 constructor(data){this.data=data;this.home=path.join(data,'local-models');this.file=path.join(data,'local-models.json');this.config={folders:[]};this.models=[];this.errors=[];this.job=null;this.active=null;this.child=null;this.proxy=null;this.closing=false;this.memory=os.totalmem();}
 async init(){await mkdir(this.home,{recursive:true,mode:0o700});try{this.config=JSON.parse(await readFile(this.file,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}const raw=path.join(this.home,'models');await mkdir(raw,{recursive:true});this.downloads=await realpath(raw);
  // Earlier versions stored the download folder without realpath; migrate and deduplicate, other settings stay untouched.
  const before=this.config.folders||[],folders=await Promise.all(before.map(canonical));if(!folders.includes(this.downloads))folders.unshift(this.downloads);this.config.folders=[...new Set(folders)];
  if(JSON.stringify(before)!==JSON.stringify(this.config.folders))await atomic(this.file,this.config);await this.scan();}
 async scan(){const r=await scanFolders(this.config.folders);this.models=r.models;this.errors=r.errors;if(r.truncated)this.errors.push({path:'',message:'Suche auf 25.000 Ordner begrenzt. Bitte gezieltere Ordner wählen.'});return this.status();}
 async status(){const suggested=[],connected=new Set(await Promise.all(this.config.folders.map(canonical)));for(const p of [path.join(os.homedir(),'.lmstudio/models'),path.join(os.homedir(),'.cache/huggingface/hub'),path.join(os.homedir(),'Models')])if(await exists(p)&&!connected.has(await canonical(p)))suggested.push(p);return {folders:this.config.folders,models:this.models.map(m=>({...m,context:this.contextFor(m)})),errors:this.errors,suggested,active:this.active,job:this.job,memory:os.totalmem(),arch:process.arch,runtimes:{gguf:!!(await this.runtime('gguf')),mlx:!!(await this.runtime('mlx'))}};}
 async folder(source,remove=false){const p=remove?source:await realpath(source);if(remove&&!this.config.folders.includes(p))throw Error('Ordner nicht verbunden.');if(!remove&&!(await stat(p)).isDirectory())throw Error('Bitte einen Ordner wählen.');if(remove&&p===this.downloads)throw Error('Der Downloadordner bleibt in der Bibliothek.');this.config.folders=remove?this.config.folders.filter(x=>x!==p):[...new Set([...this.config.folders,p])];await atomic(this.file,this.config);return this.scan();}
 begin(label,action){if(this.job?.running)throw Error('Bitte den aktuellen Vorgang abwarten oder abbrechen.');this.controller=new AbortController();this.job={id:randomUUID(),label,running:true,done:0,total:0,error:''};const signal=this.controller.signal;this.promise=Promise.resolve().then(()=>action(signal)).then(()=>{this.job.running=false;this.job.label='Abgeschlossen';}).catch(e=>{this.job.running=false;this.job.error=signal.aborted?'Abgebrochen.':e.message;});return {ok:true};}
 cancel(){this.controller?.abort();return {ok:true};}
 async downloadFile(url,file,{signal,sha,max=200*GiB}={}){await mkdir(path.dirname(file),{recursive:true,mode:0o700});const r=await fetch(url,{signal});if(!r.ok)throw Error(`Download fehlgeschlagen (HTTP ${r.status}).`);let count=0;const h=createHash('sha256');const handle=await import('node:fs/promises').then(fs=>fs.open(file+'.part','w',0o600));try{for await(const b of r.body){signal?.throwIfAborted();count+=b.length;if(count>max)throw Error('Download überschreitet die erwartete Größe.');h.update(b);await handle.writeFile(b);if(this.job)this.job.done+=b.length;}if(sha&&h.digest('hex')!==sha)throw Error('Prüfsumme stimmt nicht. Download verworfen.');await handle.close();await rename(file+'.part',file);}catch(e){await handle.close().catch(()=>{});await rm(file+'.part',{force:true});throw e;}}
 async command(program,args,signal){await new Promise((resolve,reject)=>{const c=spawn(program,args,{env:{...process.env,UV_PYTHON_INSTALL_DIR:path.join(this.home,'python'),UV_CACHE_DIR:path.join(this.home,'uv-cache')},stdio:['ignore','ignore','pipe'],signal});let err='';c.stderr.on('data',b=>err=(err+b).slice(-2000));c.once('error',reject);c.once('exit',code=>code===0?resolve():reject(Error('Engine-Einrichtung fehlgeschlagen: '+err.slice(-800))));});}
 async findFile(dir,name){if(!await exists(dir))return null;for(const e of await readdir(dir,{withFileTypes:true})){const p=path.join(dir,e.name);if(e.name===name&&!e.isDirectory())return p;if(e.isDirectory()){const f=await this.findFile(p,name);if(f)return f;}}return null;}
 contextFor(model){const options=contextOptions(model,this.memory),chosen=this.config.contexts?.[model.id];return {size:options.some(o=>o.size===chosen&&!o.disabled)?chosen:defaultContext(options),max:model.trained||null,options};}
 async setContext(id,size){const model=this.models.find(m=>m.id===id);if(!model)throw Error('Modell nicht gefunden. Bibliothek aktualisieren.');const n=Number(size),option=contextOptions(model,this.memory).find(o=>o.size===n);if(!option)throw Error('Ungültige Kontextlänge für dieses Modell.');if(option.disabled)throw Error('Für diese Kontextlänge reicht der Arbeitsspeicher voraussichtlich nicht.');if(n===this.contextFor(model).size)return this.status();if((this.active?.id===id&&this.child?.exitCode===null)||this.job?.running)throw Error('Modell zuerst entladen und Vorgang beenden.');this.config.contexts={...this.config.contexts,[id]:n};await atomic(this.file,this.config);return this.status();}
 async runtime(format){if(!await exists(path.join(this.home,format+'.ready')))return null;return format==='mlx'?(await exists(path.join(this.home,'mlx/bin/python'))?path.join(this.home,'mlx/bin/python'):null):this.findFile(path.join(this.home,'gguf'),'llama-server');}
 async install(format,signal){if(process.platform!=='darwin'||process.arch!=='arm64')throw Error('Die integrierten Engines benötigen einen Mac mit Apple Silicon.');if(await this.runtime(format))return;
 const kind=format==='gguf'?'gguf':'uv',source=runtimeSources[kind],archive=path.join(this.home,kind+'.tar.gz'),destination=path.join(this.home,kind);this.job.label=format==='gguf'?'GGUF-Engine laden …':'MLX-Engine einrichten …';await this.downloadFile(source.url,archive,{signal,sha:source.sha,max:500*1024**2});await mkdir(destination,{recursive:true});await this.command('/usr/bin/tar',['-xzf',archive,'-C',destination],signal);await rm(archive,{force:true});
 if(format==='mlx'){const uv=await this.findFile(destination,'uv');const venv=path.join(this.home,'mlx');try{await this.command(uv,['venv','--python','3.12','--managed-python',venv],signal);await this.command(uv,['pip','install','--python',path.join(venv,'bin/python'),'mlx-lm==0.31.3'],signal);}catch(e){await rm(venv,{recursive:true,force:true});throw e;}}
 await writeFile(path.join(this.home,format+'.ready'),format==='mlx'?'mlx-lm 0.31.3':'llama.cpp b11013');if(!await this.runtime(format))throw Error('Engine wurde nicht gefunden. Einrichtung erneut versuchen.');}
 async downloadTarget(destination){const target=await realpath(destination);if(!(await Promise.all(this.config.folders.map(canonical))).includes(target))throw Error('Bitte einen verbundenen Modellordner wählen.');return target;}
 async download(repo,format,filename,destination,signal,expectedRevision){const info=await catalogFiles(repo,format,signal);if(expectedRevision&&info.revision!==expectedRevision)throw Error('Die Modellversion hat sich geändert. Details neu öffnen und erneut auswählen.');let files=info.files;if(format==='gguf'){const chosen=files.find(f=>f.name===filename);if(!chosen)throw Error('Modelldatei nicht gefunden.');const split=filename.match(/^(.*)-\d{5}-of-(\d{5})\.gguf$/);files=split?files.filter(f=>f.name.startsWith(split[1]+'-')&&f.name.endsWith('-of-'+split[2]+'.gguf')):[chosen];}
 const targetRoot=await this.downloadTarget(destination);const total=files.reduce((n,f)=>n+f.bytes,0);if(!total||files.some(f=>!f.bytes))throw Error('Downloadgröße nicht verfügbar. Bitte später erneut versuchen.');const disk=await statfs(targetRoot);if(total+GiB>disk.bavail*disk.bsize)throw Error('Nicht genug freier Speicher im Zielordner.');
 const final=path.join(targetRoot,repo.replace('/','--')+'--'+info.revision.slice(0,8)+(format==='gguf'?'--'+hash(filename):''));if(await exists(final))throw Error('Dieses Modell liegt bereits im Zielordner. Bibliothek aktualisieren.');const stage=path.join(targetRoot,'.pi-download-'+randomUUID());await mkdir(stage,{mode:0o700});this.job.total=total;this.job.label='Modell herunterladen …';try{for(const f of files){signal.throwIfAborted();await this.downloadFile(`https://huggingface.co/${repo}/resolve/${info.revision}/${f.name.split('/').map(encodeURIComponent).join('/')}`,path.join(stage,f.name),{signal,sha:f.sha,max:f.bytes});if((await stat(path.join(stage,f.name))).size!==f.bytes)throw Error('Datei unvollständig.');}await rename(stage,final);await this.scan();}catch(e){await rm(stage,{recursive:true,force:true});throw e;}}
 async stop(){const child=this.child;this.child=null;this.active=null;this.engine=null;if(this.proxy){this.proxy.closeAllConnections();await new Promise(r=>this.proxy.close(r));this.proxy=null;}if(child&&child.exitCode===null){child.kill('SIGTERM');await new Promise(r=>{const t=setTimeout(()=>{child.kill('SIGKILL');r();},4000);child.once('exit',()=>{clearTimeout(t);r();});});}}
 async start(id,signal){await this.scan();const model=this.models.find(x=>x.id===id);if(!model)throw Error('Modelldatei nicht mehr vorhanden. Bibliothek aktualisieren.');await this.install(model.format,signal);await this.stop();this.active={id:model.id,name:model.name,state:'loading',error:''};this.job.label='Modell in den Speicher laden …';
 const port=await new Promise((resolve,reject)=>{const s=net.createServer();s.on('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p));});});const key=randomBytes(32).toString('hex');const runtime=await this.runtime(model.format);const contextSize=this.contextFor(model).size;
 const args=model.format==='gguf'?['--model',model.path,'--host','127.0.0.1','--port',String(port),'--alias','local','--ctx-size',String(contextSize),'--jinja','--api-key',key]:[await this.mlxLauncher(),'--model',model.path,'--host','127.0.0.1','--port',String(port)];
 const engine={model,port,key,runtime,args,cwd:path.dirname(model.path),log:''};this.engine=engine;
 try{await this.spawnEngine(engine,signal);
 // App-owned gateway pins the model and accepts only authenticated model API traffic.
 this.proxy=http.createServer((req,res)=>this.forward(req,res,engine,contextSize));
 await new Promise((resolve,reject)=>{this.proxy.once('error',reject);this.proxy.listen(0,'127.0.0.1',resolve);});this.active.state='ready';return {name:model.name.slice(0,80),kind:'openai',baseUrl:`http://127.0.0.1:${this.proxy.address().port}/v1`,models:['local'],apiKey:key,contextWindow:contextSize};
 }catch(e){await this.stop();throw e;}}
 // mlx-lm bricht eine Antwort mitten im Stream ab, wenn das Modell einem Werkzeugaufruf kaputtes JSON mitgibt
 // (Qwen 3.8, 04.12.2026: SyntaxError aus ast.literal_eval im qwen3_coder-Parser, OMP sah „stream closed before a finish_reason“).
 // Das Startskript lässt unlesbare Parameter als Text durch; OMP meldet dem Modell dann den Formatfehler und es korrigiert sich.
 async mlxLauncher(){const file=path.join(this.home,'pi-desk-mlx-server.py');await mkdir(this.home,{recursive:true});await writeFile(file,mlxLauncherSource);return file;}
 // Engine output goes to local-models/engine.log as well: a hung or crashed engine is otherwise not diagnosable.
 async spawnEngine(engine,signal){
  const logFile=path.join(this.home,'engine.log');try{if((await stat(logFile)).size>8*1024**2)await rename(logFile,logFile+'.1');}catch{}
  const sink=createWriteStream(logFile,{flags:'a',mode:0o600});sink.write(`\n=== ${new Date().toISOString()} ${engine.model.name} (${engine.model.format}) ===\n`);
  const child=spawn(engine.runtime,engine.args,{cwd:engine.cwd,env:{...process.env,HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1',TOKENIZERS_PARALLELISM:'false'},stdio:['ignore','ignore','pipe']});
  this.child=child;let failure='';child.stderr.on('data',b=>{engine.log=(engine.log+b).slice(-4000);sink.write(b);});child.on('error',e=>failure=e.message);
  child.on('exit',code=>{sink.end(`=== Engine beendet (${code}) ===\n`);if(this.child===child&&this.active&&!engine.restarting){this.active.state='error';this.active.error=failure||`Engine beendet (${code}). ${engine.log.slice(-500)}`;}});
  const deadline=Date.now()+180000;while(Date.now()<deadline){signal?.throwIfAborted();if(failure||child.exitCode!==null)throw Error(failure||'Modell konnte nicht geladen werden: '+engine.log.slice(-700));try{const r=await fetch(`http://127.0.0.1:${engine.port}/v1/models`,{headers:{Authorization:'Bearer '+engine.key},signal:AbortSignal.timeout(1000)});if(r.ok)return child;}catch{}await new Promise(r=>setTimeout(r,250));}
  throw Error('Modellstart dauert zu lange. Ein kleineres Modell versuchen.');}
 // A wedged engine (mlx-lm 0.31: an exception in the batch loop silently kills its generation thread) keeps the
 // connection open forever and the agent waits all night. If no byte arrives for stallMs, the engine is restarted and
 // the request fails, so OMP retries it. MLX sends `: keepalive` while reading long prompts; llama.cpp stays silent,
 // hence its longer limit.
 stallMs(engine){return this.stallLimits?.[engine.model.format]??(engine.model.format==='mlx'?180000:900000);}
 async restartEngine(engine,reason){
  if(engine.restart)return engine.restart;
  engine.restarting=true;if(this.active)this.active.state='loading';
  engine.restart=(async()=>{const old=this.child;try{if(old&&old.exitCode===null){old.kill('SIGKILL');await new Promise(r=>{if(old.exitCode!==null)return r();old.once('exit',r);});}
   await this.spawnEngine(engine);if(this.engine===engine&&this.active){this.active.state='ready';this.active.error='';}this.restarts=(this.restarts||0)+1;
  }catch(e){if(this.active){this.active.state='error';this.active.error='Engine-Neustart nach '+reason+' fehlgeschlagen: '+e.message;}}
  finally{engine.restarting=false;engine.restart=null;}})();
  return engine.restart;}
 async forward(req,res,engine,contextSize){const key=engine.key,model=engine.model;
  if(req.headers.authorization!=='Bearer '+key){res.writeHead(401);res.end();return;}if(req.url==='/v1/models'&&req.method==='GET'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({data:[{id:'local',object:'model'}]}));return;}if(req.url!=='/v1/chat/completions'||req.method!=='POST'){res.writeHead(404);res.end();return;}
  const abort=new AbortController();let stalled=false,timer=null;
  try{let raw='';for await(const b of req){raw+=b;if(raw.length>4000000)throw Error('Kontext zu groß.');}const input=gatewayRequest(JSON.parse(raw),model,outputTokenLimit(contextSize));
   if(engine.restart)await engine.restart;
   res.on('close',()=>abort.abort());
   let last=Date.now();const limit=this.stallMs(engine);timer=setInterval(()=>{if(Date.now()-last>limit){stalled=true;clearInterval(timer);abort.abort();this.restartEngine(engine,'Stillstand');}},Math.min(5000,limit/4));
   const upstream=await fetch(`http://127.0.0.1:${engine.port}/v1/chat/completions`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify(input),signal:abort.signal});last=Date.now();
   res.writeHead(upstream.status,{'Content-Type':upstream.headers.get('content-type')||'application/json'});for await(const chunk of upstream.body){last=Date.now();if(!res.write(chunk))await new Promise(r=>res.once('drain',r));}res.end();}
  catch(e){const message=stalled?`Die lokale Engine hat ${Math.round(this.stallMs(engine)/60000)} Minuten nichts geliefert und wird neu gestartet. Bitte erneut versuchen.`:e.message;
   // Mid-stream the status is already sent: cut the connection so the client sees a failed request, not a short answer.
   if(res.headersSent)res.destroy(Error(message));else{res.writeHead(stalled?503:502,{'Content-Type':'application/json'});res.end(JSON.stringify({error:{message}}));}}
  finally{clearInterval(timer);}}
 async close(){this.closing=true;this.cancel();await this.promise?.catch(()=>{});await this.stop();}
}
