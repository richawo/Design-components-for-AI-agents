import {describe,expect,it} from "vitest";
import {makeStyledSource} from "../scripts/lib/glass/compile.mjs";
import {packStyleSource,restoreStyleSource,sharedStyleText,type StyleDelta} from "../scripts/lib/style-delta.mjs";
import type {ComponentSource} from "../lib/registry-types";
import {unpackContent} from "../scripts/lib/content-pack.mjs";
import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";
const material={css:"/* licensed material */".repeat(40),prompt:"Keep interactions, focus order and copy exactly as they are.",material:{blur:"28px"},lights:{dusk:{scene:"dark",tint: "20 20 30",image:"data:image/avif;base64,"+"ZGFyaw".repeat(40)},pearl:{scene:"light",tint: "20 20 30",image:"data:image/avif;base64,"+"cGFsZQ".repeat(40)}},map:{test:{light:"dusk",pale:"pearl",tone:"dark",themed:true,dark:{},lightTone:{},rules:{pane:[".card"]}}}};
describe("small, source-bound style packs",()=>{
 const generated=path.resolve("registry/__generated__"),styles=path.join(generated,"style-packs");
 const files=fs.existsSync(styles)?fs.readdirSync(styles).filter(file=>file.endsWith(".json")):[];
 // Keep each source binding independently timed and reported as the catalogue grows.
 // Runtime requests share this one material pool; every component still verifies it.
 let shared:Record<string,string>|null=null;
 it.each(files.length?files:[null])("binds %s to the exact source served at runtime",file=>{
   if(file===null)return; // Public clones without private material have no variants.
   const delta=unpackContent(JSON.parse(fs.readFileSync(path.join(styles,file),"utf8"))) as StyleDelta;
   const base=unpackContent(JSON.parse(fs.readFileSync(path.join(generated,"source-packs",file),"utf8"))) as ComponentSource;
   expect(createHash("sha256").update(base.code).digest("hex"),file).toBe(delta.baseCodeSha256);
   if(!shared)shared=unpackContent(JSON.parse(fs.readFileSync(path.join(generated,"style-shared.json"),"utf8"))) as Record<string,string>;
   expect(()=>restoreStyleSource(base,delta,shared),file).not.toThrow();
 });
 it("restores the exact source and briefs without storing another complete component",()=>{
  const base={slug:"test",code:'export const Widget=({onClick})=> <button className="card" onClick={onClick}>Click</button>',prompt:"Original brief.\n",promptJson:'{"purpose":"Test"}'};
  const variant=makeStyledSource({slug:"test",platform:"web",usage:"<Widget/>"},base,material)!;
  const delta=packStyleSource(base,variant),restored=restoreStyleSource(base,delta);
  for(const field of ["code","prompt","promptJson","styleCss"] as const)expect(restored[field]).toEqual(variant[field]);
  expect(JSON.stringify(delta)).not.toContain("export const Widget");
 });
 it("rejects a patch for another component version instead of returning corrupted source",()=>{
  const base={slug:"test",code:'export function Widget(){return <section>Hello</section>}',prompt:"Base",promptJson:"{}"};
  const delta=packStyleSource(base,makeStyledSource({slug:"test",platform:"web",usage:"<Widget/>"},base,material)!);
  expect(()=>restoreStyleSource({...base,code:base.code+"\n"},delta)).toThrow("does not match");
  expect(()=>restoreStyleSource({...base,slug:"other"},delta)).toThrow("does not match");
  expect(()=>restoreStyleSource(base,{...delta,codeEdits:[{at:-1,end:0,text:"bad"}]})).toThrow("Invalid compiled style edit");
 });
 it("shares the paid sheet and lights once while restoring exact standalone source",()=>{
  const base={slug:"test",code:"export function Widget(){return <section><h1>Hello</h1></section>}",prompt:"Base",promptJson:"{}"};
  const variant=makeStyledSource({slug:"test",platform:"web",usage:"<Widget/>"},base,material)!;
  const shared=sharedStyleText(material)!,delta=packStyleSource(base,variant,shared),restored=restoreStyleSource(base,delta,shared);
  for(const key of ["code","prompt","promptJson","styleCss"] as const)expect(restored[key]).toEqual(variant[key]);
  for(const text of ["licensed material","ZGFyawZGFyaw","cGFsZQcGFsZQ"])expect(JSON.stringify(delta)).not.toContain(text);
  expect(()=>restoreStyleSource(base,delta,{...shared,css:"Changed material"})).toThrow("shared material");
  expect(()=>restoreStyleSource(base,delta)).toThrow("shared material");
 });
});
