import {describe,expect,it} from "vitest";
import {handleMessage,type Ctx,TOOLS} from "@/lib/mcp";
const anon:Ctx={license:{ok:false,reason:'missing'}};
const paid:Ctx={license:{ok:true,license:{v:1,id:'local-fixture',email:'qa@example.invalid',plan:'pro-lifetime',seats:1,iat:1,exp:null}}};
async function call(name:string,args:Record<string,unknown>,ctx=anon){const r=await handleMessage({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}},ctx) as {result:{content:{text:string}[];isError?:boolean}};return r.result;}
describe('Glass in MCP',()=>{
 it('advertises paid styles in anonymous discovery',async()=>{const r=await call('search_components',{query:'hero',visualStyle:'glass',limit:50});expect(r.content[0].text).toContain('Glass (Pro)');expect(r.content[0].text).toContain('hero-terminal-agent');expect(r.content[0].text).not.toContain('DFA_GLASS_CSS');});
 it('gates style source independently of the free base tier',async()=>{const r=await call('get_component',{slug:'hero-terminal-agent',visualStyle:'glass'});expect(r.isError).toBe(true);expect(r.content[0].text).toContain('Pro style');expect(r.content[0].text).not.toContain('## Source');});
 it('returns the styled named component, prompt and installation to a paid agent',async()=>{const r=await call('get_component',{slug:'hero-terminal-agent',visualStyle:'glass'},paid);const t=r.content[0].text;expect(r.isError).not.toBe(true);expect(t).toContain('DFA_GLASS_CSS');expect(t).toContain('export function HeroTerminalAgent');expect(t).toContain('data-dfa-style');expect(t).toContain('@design-for-ai-glass/hero-terminal-agent');expect(t).toContain('## Glass visual style (Pro)');expect(t).toContain('Style licence: Pro');});
 it('does not change original free retrieval and refuses unknown styles',async()=>{const free=await call('get_component',{slug:'hero-terminal-agent',include:['code']});expect(free.content[0].text).toContain('## Source');expect(free.content[0].text).not.toContain('DFA_GLASS_CSS');const invalid=await call('get_component',{slug:'hero-terminal-agent',visualStyle:'unknown'},paid);expect(invalid.isError).toBe(true);});
 it('publishes one consistent style parameter on discovery, retrieval and install tools',()=>{for(const name of ['search_components','get_component','install_command']){const tool=TOOLS.find(t=>t.name===name)!;expect(tool.inputSchema).toMatchObject({properties:{visualStyle:{enum:['original','glass']}}});}});
 it('offers no separate theme for a style that follows each component',()=>{for(const name of ['get_component','install_command'])expect(TOOLS.find(t=>t.name===name)!.inputSchema).not.toMatchObject({properties:{theme:expect.anything()}});});
 it('ignores an old theme argument and answers Crayon with Glass, still licensed',async()=>{
  const styled=await call('get_component',{slug:'hero-terminal-agent',visualStyle:'glass',theme:'dark',include:['install']},paid);expect(styled.isError).not.toBe(true);
  const locked=await call('get_component',{slug:'hero-terminal-agent',visualStyle:'crayon',include:['code']});expect(locked.content[0].text).not.toContain('DFA_GLASS_CSS');
  const paidFor=await call('get_component',{slug:'hero-terminal-agent',visualStyle:'crayon',include:['code']},paid);expect(paidFor.content[0].text).toContain('DFA_GLASS_CSS');
 });
});
