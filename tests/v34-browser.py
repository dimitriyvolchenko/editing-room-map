from pathlib import Path
import json,re,time
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
HTML=(ROOT/'index.html').read_text()
# Replace heavy embedded images only in the interaction harness; delivered images are unchanged.
HTML=re.sub(r'data:image/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+','data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a7l8AAAAASUVORK5CYII=',HTML)
KEY='editing-room.map.v30'
reports=[]
def ok(name, condition):
 if not condition:raise AssertionError(name)
 reports.append(name);print('PASS',name,flush=True)
# Navigation is disabled by the container's managed-browser policy.
# Render the exact UI in about:blank; mock only origin/storage/network/platform APIs.
def boot(page,store=None,hash_=''):
 raw=json.dumps(store or {},ensure_ascii=False)
 injection='''<script>
window.__storage=Object.assign(Object.create(null),INIT_STORE);
function makeStore(data){return {getItem(k){return k in data?data[k]:null;},setItem(k,v){data[k]=String(v);},removeItem(k){delete data[k];},key(i){return Object.keys(data)[i]||null;},get length(){return Object.keys(data).length;}};}
Object.defineProperty(window,'localStorage',{value:makeStore(window.__storage),configurable:true});
Object.defineProperty(window,'sessionStorage',{value:makeStore(Object.create(null)),configurable:true});
window.__loc={href:'https://editing-room.test/map/'+HASH,protocol:'https:',hash:HASH,pathname:'/map/',search:'',replace(u){window.__navigation=u;}};
window.__history={scrollRestoration:'auto',replaceState(a,b,u){window.__loc.href=new URL(u,'https://editing-room.test').href;window.__loc.hash=new URL(window.__loc.href).hash;}};
window.__badges=[];Object.defineProperty(navigator,'setAppBadge',{value:async n=>window.__badges.push(n),configurable:true});Object.defineProperty(navigator,'clearAppBadge',{value:async()=>window.__badges.push(0),configurable:true});
Object.defineProperty(navigator,'onLine',{get:()=>window.__online!==false,configurable:true});
window.__permissions=0;Object.defineProperty(window,'Notification',{value:{permission:'default',async requestPermission(){window.__permissions++;this.permission='granted';return 'granted';}},configurable:true});
window.fetch=async()=>{throw new TypeError('Test network offline');};
</script>'''.replace('INIT_STORE',raw).replace('HASH',json.dumps(hash_))
 # Shadow origin/navigation only inside the original application closure.
 test_html=HTML.replace('<head>','<head>'+injection,1).replace("<script>(() => {","<script>(() => { const location=window.__loc,history=window.__history;",1)
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.set_content(test_html,wait_until='domcontentloaded',timeout=30000);page.wait_for_function('!!window.EditingRoomExperience');page.wait_for_timeout(150)
 if errors:raise AssertionError(errors)
 return errors

def snapshot(page):return page.evaluate('Object.assign({},window.__storage)')
def state(page):return json.loads(snapshot(page)[KEY])
def open_task(page,id):
 d=page.locator(f'[data-detail="{id}"]')
 if not d.get_attribute('open'):d.locator('summary').first.dispatch_event('click')
 page.wait_for_timeout(60)
def add(page,id,text):
 page.locator(f'[data-add-task="{id}"] input').fill(text)
 page.locator(f'[data-add-task="{id}"] button').dispatch_event('click');page.wait_for_timeout(60)
def close_settings(page):page.locator('#dataDialog [data-close]').dispatch_event('click')

with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
 ctx=b.new_context(viewport={'width':430,'height':932},is_mobile=True,has_touch=True,reduced_motion='reduce')
 ctx.set_default_timeout(5000)
 p=ctx.new_page(); errors=boot(p)
 ok('Custom is the first tab and initial view',p.locator('.tabs button').first.inner_text().strip()=='Custom' and p.locator('#customPanel').is_visible())
 def create(selector,title,notes=None):
  p.locator(selector).first.click();p.locator('#customEditTitle').fill(title)
  if notes is not None:p.locator('#customEditNotes').fill(notes)
  p.locator('#customForm').evaluate('(f)=>f.requestSubmit()');p.wait_for_timeout(450)
 create('#newLane','Script');create('#newLane','Sound')
 ok('Two independent lanes',p.evaluate('EditingRoomCustom.counts().lanes')==2)
 create('[data-add-event]','Write script','Opening paragraph');create('[data-add-event]','Review script')
 create('.custom-lane:nth-of-type(2) [data-add-event]','Record voice')
 ok('Three events',p.evaluate('EditingRoomCustom.counts().events')==3)
 ok('Automatic arrow connections',p.locator('.custom-arrow').count()>=1)
 first=p.locator('[data-custom-edit]').first
 first.click();p.locator('#customEditLink').select_option(index=2);p.locator('#customForm').evaluate('(f)=>f.requestSubmit()');p.wait_for_timeout(450)
 print('links',p.locator('#customLinks path').count(),flush=True)
 p.locator('[data-custom-mark]').first.click();p.wait_for_timeout(120)
 ok('Bookmark persisted',bool(state(p)['ui']['customBookmark']))
 ok('Custom badge shows 3',p.locator('#customTabCount').inner_text()=='3')
 p.locator('#dataBtn').click();p.locator('#exportThingsMenu').click();p.wait_for_timeout(100)
 ok('Things export from Settings',p.locator('#thingsDialog').is_visible())
 payload=p.evaluate('EditingRoomCustom.thingsPreview()');ok('Things project includes headings and all three tasks',payload[0]['type']=='project' and len([i for i in payload[0]['attributes']['items'] if i['type']=='to-do'])==3)
 p.locator('#thingsDestination').select_option('inbox');ok('Things Inbox uses individual to-dos',len(p.evaluate('EditingRoomCustom.thingsPreview()'))==3)
 href=p.locator('#thingsLaunch').get_attribute('href');ok('Valid handoff URI',href.startswith('things:///json?data='))
 p.locator('#thingsClose').click();p.locator('#tab-mobile').click();p.wait_for_timeout(100)
 ok('Existing Mobile route preserved',p.evaluate('EditingRoomMap.counts().mobile.total')==388)
 p.locator('#tab-davinci').click();ok('Existing DaVinci route preserved',p.evaluate('EditingRoomMap.counts().davinci.total')==528)
 p.locator('#tab-custom').click();p.locator('[data-custom-check]').first.click();p.wait_for_timeout(100)
 ok('Event completion saved',p.evaluate('EditingRoomCustom.counts().done')==1)
 store=snapshot(p);q=ctx.new_page();err2=boot(q,store)
 ok('Saved custom map restores on reopen',q.evaluate('EditingRoomCustom.counts().events')==3 and q.locator('#customPanel').is_visible())
 ok('Bookmark restored',q.locator('.custom-event.bookmarked').count()==1)
 q.locator('#newLane').click();q.locator('#customEditTitle').focus();q.wait_for_timeout(100)
 ok('16px input & keyboard guard',q.locator('#customEditTitle').evaluate('(e)=>parseFloat(getComputedStyle(e).fontSize)')>=16 and q.locator('html').evaluate("e=>e.classList.contains('keyboard-active')"))
 q.locator('#customCancel').click();q.wait_for_timeout(400)
 for w,h in [(320,568),(390,844),(430,932),(768,1024),(1440,900)]:
  q.set_viewport_size({'width':w,'height':h});q.wait_for_timeout(100)
  ok(f'No document horizontal overflow at {w}',q.evaluate('document.documentElement.scrollWidth<=innerWidth+2'))
  ok(f'All three tabs visible at {w}',q.locator('.tabs').evaluate('(e)=>e.scrollWidth<=e.clientWidth+2'))
 print('errors',errors,err2,flush=True);ok('No uncaught browser errors',not errors and not err2)
 q.set_viewport_size({'width':430,'height':932});q.evaluate('window.scrollTo(0,0)');q.screenshot(path=str(ROOT/'custom-preview.png'))
 (ROOT/'v34-browser-report.json').write_text(json.dumps({'passed':reports,'browser':'Chromium mobile emulation, storage/network/system APIs simulated'},indent=2))
 b.close()
