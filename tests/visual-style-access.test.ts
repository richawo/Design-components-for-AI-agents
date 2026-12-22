import { beforeEach,describe,expect,it,vi } from "vitest";
const f=vi.hoisted(()=>({license:vi.fn(),source:vi.fn()}));
vi.mock('@/lib/registry',()=>({getComponent:(slug:string)=>slug==='missing'?undefined:{slug,name:'Example',theme:'light',props:[],controls:[],usage:'<Example/>',tier:slug==='paid'?'pro':'free',platform:'web',dependencies:[],visualStyles:slug==='unsupported'?['original']:['original','glass']}}));
vi.mock('@/lib/commerce/licences',()=>({requireCommerceLicense:f.license}));
vi.mock('@/lib/visual-style-source',()=>({readVisualSource:f.source,styleRegistryItem:(_e:unknown,s:unknown)=>({source:s})}));
vi.mock('@/lib/highlight',()=>({highlight:async(s:string)=>s}));
import {GET as source} from '@/app/api/pro/source/[slug]/route';
import {GET as registry} from '@/app/api/registry/[slug]/route';
import {GET as preview} from '@/app/api/styles/[slug]/route';
import {GET as crayon} from '@/app/r/styles/crayon/[slug]/route';
import {GET as install} from '@/app/r/styles/glass/[slug]/route';
beforeEach(()=>{vi.resetAllMocks();f.license.mockResolvedValue({ok:false,reason:'missing'});f.source.mockResolvedValue({code:'PRIVATE_CODE',prompt:'PRIVATE_BRIEF',promptJson:'{}',styleCss:'PRIVATE_CSS'})});
const req=(path:string)=>new Request('https://design.yaps.ai'+path);
const params=(slug='free')=>({params:Promise.resolve({slug})});
describe('style entitlement is separate from component tier',()=>{
 it('never serves Glass code or preview material anonymously, including on a free component',async()=>{
  for(const[handler,path]of [[source,'/api/pro/source/free?visualStyle=glass'],[registry,'/api/registry/free?visualStyle=glass'],[preview,'/api/styles/free']] as const){const response=await handler(req(path),params());expect(await response.text()).not.toMatch(/PRIVATE_(CODE|BRIEF|CSS)/);expect(response.headers.get('Cache-Control')).toContain('no-store');}
  expect(f.source).not.toHaveBeenCalled();
 });
 it.each(['expired','revoked','signature'])('rejects %s licences before loading material',async(reason)=>{f.license.mockResolvedValue({ok:false,reason});expect((await registry(req('/api/registry/free?visualStyle=glass'),params())).status).toBe(403);expect(f.source).not.toHaveBeenCalled();});
 it('returns licensed variants to paid users with private caching',async()=>{f.license.mockResolvedValue({ok:true});for(const[handler,path]of [[source,'/api/pro/source/free?visualStyle=glass'],[registry,'/api/registry/free?visualStyle=glass'],[preview,'/api/styles/free']] as const){const response=await handler(req(path),params());expect(response.status).toBe(200);expect(response.headers.get('Cache-Control')).toBe('private, no-store');}expect(f.source).toHaveBeenCalledWith('free','glass');});
 it('keeps original free source available and rejects unsupported style requests',async()=>{expect((await registry(req('/api/registry/free'),params())).status).toBe(200);expect(f.license).not.toHaveBeenCalled();f.source.mockClear();expect((await registry(req('/api/registry/free?visualStyle=anything'),params())).status).toBe(400);expect((await registry(req('/api/registry/unsupported?visualStyle=glass'),params('unsupported'))).status).toBe(400);expect(f.source).not.toHaveBeenCalled();});
 it('protects the install route even for a free base and rejects malformed paths',async()=>{expect((await install(req('/r/styles/glass/free.json'),params('free.json'))).status).toBe(401);expect(f.source).not.toHaveBeenCalled();expect((await install(req('/r/styles/glass/invalid'),params('../free'))).status).toBe(404);f.license.mockResolvedValue({ok:true});const response=await install(req('/r/styles/glass/free.json'),params('free.json'));expect(response.status).toBe(200);expect(response.headers.get('Cache-Control')).toBe('private, no-store');});
 it('ignores the retired theme parameter without weakening the paid guard',async()=>{
  for(const [handler,path] of [[source,'/api/pro/source/free?visualStyle=glass&theme=dark'],[registry,'/api/registry/free?visualStyle=glass&theme=unexpected'],[install,'/r/styles/glass/free.json?theme=dark']] as const){
   const p=path.startsWith('/r/')?params('free.json'):params();
   expect(await (await handler(req(path),p)).text()).not.toContain('PRIVATE_CODE');
   expect(f.source).not.toHaveBeenCalled();
   f.license.mockResolvedValue({ok:true});
   const response=await handler(req(path),p);expect(response.status).toBe(200);expect(response.headers.get('Cache-Control')).toBe('private, no-store');
   expect(f.source).toHaveBeenLastCalledWith('free','glass');
   f.source.mockClear();f.license.mockResolvedValue({ok:false,reason:'missing'});
  }
 });
 it('answers an old Crayon link with Glass, behind the same licence',async()=>{
  for(const[slug,path]of [['free','/api/registry/free?visualStyle=crayon&theme=dark'],['paid','/api/registry/paid?visualStyle=crayon']] as const){expect((await registry(req(path),params(slug))).status).toBe(401);expect(f.source).not.toHaveBeenCalled();}
  expect((await crayon(req('/r/styles/crayon/free.json?theme=dark'),params('free.json'))).status).toBe(401);expect(f.source).not.toHaveBeenCalled();
  f.license.mockResolvedValue({ok:true});
  expect((await registry(req('/api/registry/free?visualStyle=crayon&theme=dark'),params())).status).toBe(200);expect(f.source).toHaveBeenLastCalledWith('free','glass');
  expect((await crayon(req('/r/styles/crayon/free.json'),params('free.json'))).status).toBe(200);
 });
 it('sends a licensed preview its stylesheet and nothing else',async()=>{
  f.license.mockResolvedValue({ok:true});
  expect(await (await preview(req('/api/styles/free'),params())).json()).toEqual({visualStyle:'glass',css:'PRIVATE_CSS'});
 });
});
