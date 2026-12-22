import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";

/** The licensed material: base sheet, brief, lights and the reviewed component map. */
export const STYLE_FILES=["manifest.json","prompt.md","style.css","lights.json","map.json"];
const PLACE="_styles/glass/";
const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
export function styleSourcePin(root){
 const file=path.join(root,"registry/style-source.json");
 if(!fs.existsSync(file))return null;
 const pin=JSON.parse(fs.readFileSync(file,"utf8"));
 if(pin.previewVersion!==undefined&&(!Number.isSafeInteger(pin.previewVersion)||pin.previewVersion<1))throw Error("Invalid visual-style preview version");
 const paths=Array.isArray(pin.files)?pin.files.map(f=>f.path):[];
 if(pin.repository!=="richawo/Design-for-AI"||!/^[a-f0-9]{40}$/.test(pin.commit)||paths.length!==STYLE_FILES.length||STYLE_FILES.some(name=>!paths.includes(PLACE+name))||pin.files.some(f=>!/^[a-f0-9]{64}$/.test(f.sha256)))throw Error("Invalid private visual-style source pin");
 return pin;
}
export function materializeStyleSource(root,privateRoot,pin){
 const blobs=pin.files.map(file=>{
  const bytes=execFileSync("git",["-C",privateRoot,"show",pin.commit+":"+file.path],{maxBuffer:8*1024*1024});
  if(sha(bytes)!==file.sha256)throw Error("Private visual-style source hash mismatch: "+file.path);
  return[file.path.split("/").at(-1),bytes];
 });
 const dir=path.join(root,"registry/__generated__/style-inputs/glass");fs.mkdirSync(dir,{recursive:true});
 for(const[name,bytes]of blobs){const target=path.join(dir,name);if(fs.existsSync(target)&&fs.readFileSync(target).equals(bytes))continue;const tmp=target+"."+process.pid+".tmp";fs.writeFileSync(tmp,bytes);fs.renameSync(tmp,target);}
 return dir;
}
export function loadStylePack(root){
 const pin=styleSourcePin(root);
 const base=["registry/__generated__/style-inputs/glass","registry/pro/"+PLACE].map(dir=>path.join(root,dir)).find(dir=>STYLE_FILES.every(name=>fs.existsSync(path.join(dir,name))));
 if(!base)return null;
 const files=Object.fromEntries(STYLE_FILES.map(name=>[name,fs.readFileSync(path.join(base,name))]));
 if(pin)for(const file of pin.files)if(sha(files[path.basename(file.path)])!==file.sha256)throw Error("Visual-style inputs differ from their committed pin. After a reviewed change, run node scripts/pin-style.mjs");
 const text=name=>files[name].toString("utf8"),manifest=JSON.parse(text("manifest.json"));
 if(manifest.id!=="glass"||manifest.tier!=="pro")throw Error("Invalid licensed visual-style material");
 return {...manifest,css:text("style.css"),prompt:text("prompt.md"),lights:JSON.parse(text("lights.json")),map:JSON.parse(text("map.json"))};
}
export function styleSourceIdentity(root){
 const pin=styleSourcePin(root);if(!pin)return null;
 return {commit:pin.commit,pinSha256:sha(fs.readFileSync(path.join(root,"registry/style-source.json"))),available:Boolean(loadStylePack(root))};
}
