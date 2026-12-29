#!/usr/bin/env node
// Cloudflare is the authorized full-source executor. All mandatory checks finish
// before deployment, and the receipt binds them to the request and source inputs.
import fs from "node:fs";
import path from "node:path";
import {spawn} from "node:child_process";
import {fileURLToPath} from "node:url";
import {publicationBuildIdentity,BUILD_CHECKS} from "./lib/publication-build.mjs";
import {PASSED_CHECKS} from "./lib/passed-checks.mjs";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),".."),receiptFile=path.join(root,".open-next/publication-checks.json");
if(!/^v24\./.test(process.version))throw new Error("Publication builds require Node 24");
fs.rmSync(receiptFile,{force:true});
const commands=[
 ["npm",["run","blog:audit","--","--require-source","--require-locales"]],
 [process.execPath,["scripts/build-registry.mjs","--strict"]],
 ["npm",["run","typecheck"]],
 ["npm",["test","--","--maxWorkers=2"]],
 [path.join(root,"node_modules/.bin/opennextjs-cloudflare"),["build"]],
];
const identity=publicationBuildIdentity(root),checks=[];
const check=i=>new Promise((resolve,reject)=>{
 // The build would otherwise repeat the registry and the type check that have just passed here.
 const env={...process.env,[PASSED_CHECKS]:checks.filter(Boolean).map(check=>check.id).join(",")};
 const [command,args]=commands[i],started=Date.now(),child=spawn(command,args,{cwd:root,stdio:"inherit",env});
 child.on("error",reject);
 child.on("exit",(code,signal)=>{
  if(code!==0)return reject(new Error(`${BUILD_CHECKS[i]} failed: ${signal??`exit ${code}`}`));
  checks[i]={id:BUILD_CHECKS[i],command:[command===process.execPath?"node":command,...args],exitCode:0,milliseconds:Date.now()-started};
  console.log(`check passed: ${BUILD_CHECKS[i]}, ${Math.round((Date.now()-started)/1000)} s`);resolve();
 });
});
// Cloudflare stops a build at about thirty minutes, so stages that don't need
// each other share the machine. Types, tests and the build read what the
// registry writes; the locale audit only reads the source.
for(const stage of [[0,1],[2],[3],[4]]){
 const results=await Promise.allSettled(stage.map(check)),failed=results.find(result=>result.status==="rejected");
 if(failed)throw failed.reason;
}
if(JSON.stringify(identity)!==JSON.stringify(publicationBuildIdentity(root)))throw new Error("Publication sources changed during production checks");
fs.mkdirSync(path.dirname(receiptFile),{recursive:true});fs.writeFileSync(receiptFile,JSON.stringify({version:1,node:process.version,identity,checks,finishedAt:new Date().toISOString()},null,2)+"\n");
console.log("Publication build: all five required check stages passed for the exact source and request.");
