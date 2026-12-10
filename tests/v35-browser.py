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
 p=ctx.new_page();errors=boot(p)
 ok('New launch opens Custom',p.locator('#customPanel').is_visible())
 ok('Five lanes and 19 dated tasks',p.evaluate('EditingRoomCustom.counts()')=={'lanes':5,'events':19,'done':0})
 st=state(p); lanes=st['workspaces']['custom']['lanes']; ok('Template marker stored',st['workspaces']['custom']['weekend20261210'])
 ok('Prerolls first; Friday and Saturday separated',p.locator('.custom-lane-head h2').first.inner_text()=='Prerolls' and p.locator('.custom-lane').first.locator('.weekend-day').count()==2)
 ok('Three rough paragraphs on consecutive dates',sorted(e['date'] for l in lanes.values() if l['title']=='Script' for e in l['events'].values())==['2026-12-11','2026-12-12','2026-12-13'])
 ok('One short DaVinci lesson per day',sorted(e['date'] for l in lanes.values() if l['title']=='Skills Development' for e in l['events'].values() if 'lesson' in e['title'])==['2026-12-11','2026-12-12','2026-12-13'])
 p.locator('#customThings').click();ok('A short tap never opens the bulk export',not p.locator('#weekendExportDialog').is_visible())
 box=p.locator('#customThings').bounding_box();p.mouse.move(box['x']+box['width']/2,box['y']+box['height']/2);p.mouse.down();p.wait_for_timeout(5100);p.mouse.up();p.wait_for_timeout(100)
 ok('Five-second hold opens review',p.locator('#weekendExportDialog').is_visible())
 ok('Cannot send until destination is confirmed',p.locator('#weekendLaunch').get_attribute('href') is None)
 p.locator('#weekendAreaReady').check()
 from urllib.parse import urlparse,parse_qs
 data=json.loads(parse_qs(urlparse(p.locator('#weekendLaunch').get_attribute('href')).query)['data'][0]);ok('Five projects assigned to the chosen Area',len(data)==5 and all(x['type']=='project' and x['attributes']['area']=='Editing Room' for x in data))
 all_todos=[x for q in data for x in q['attributes']['items'] if x['type']=='to-do'];ok('All 19 to-dos keep scheduled dates',len(all_todos)==19 and all(t['attributes']['when'] in ['2026-12-11','2026-12-12','2026-12-13'] for t in all_todos))
 ok('Prerolls includes two date headings',len([x for x in data[0]['attributes']['items'] if x['type']=='heading'])==2)
 p.locator('#weekendAreaId').fill('AreaTest123');ok('Area ID takes precedence',json.loads(parse_qs(urlparse(p.locator('#weekendLaunch').get_attribute('href')).query)['data'][0])[0]['attributes']['area-id']=='AreaTest123')
 p.locator('#weekendExportClose').click();p.locator('[data-custom-check]').first.click();p.wait_for_timeout(100)
 ok('Completion persists',state(p)['workspaces']['custom']['lanes']['l-weekend-202612-prerolls']['events']['e-weekend-202612-prerolls-1']['done'])
 p.locator('[data-custom-edit]').first.click();p.locator('#customEditDate').fill('2026-12-13');p.locator('#customForm').evaluate('(f)=>f.requestSubmit()');p.wait_for_timeout(450)
 ok('Date edits persist',state(p)['workspaces']['custom']['lanes']['l-weekend-202612-prerolls']['events']['e-weekend-202612-prerolls-1']['date']=='2026-12-13')
 p.locator('#tab-mobile').click();p.wait_for_timeout(100);ok('Mobile content remains intact',p.evaluate('EditingRoomMap.counts().mobile.total')==388)
 p.locator('#tab-davinci').click();ok('DaVinci content remains intact',p.evaluate('EditingRoomMap.counts().davinci.total')==528)
 store=snapshot(p);q=ctx.new_page();err2=boot(q,store)
 ok('Custom opens even after leaving on DaVinci',q.locator('#customPanel').is_visible())
 ok('Reload keeps all completion and dates, no duplicate lanes',q.evaluate('EditingRoomCustom.counts()')=={'lanes':5,'events':19,'done':1} and state(q)['workspaces']['custom']['lanes']['l-weekend-202612-prerolls']['events']['e-weekend-202612-prerolls-1']['date']=='2026-12-13')
 # Simulate existing v34 state with its own lane, built-in bookmark and progress.
 old=json.loads(store[KEY]);old['workspaces']['custom']={'title':'Existing Map','lanes':{'l-existing':{'id':'l-existing','title':'My existing work','color':3,'order':100,'events':{'e-existing':{'id':'e-existing','title':'Keep this','notes':'my notes','done':True,'order':100,'link':''}}}}};old['ui']['view']='built-in';old['ui']['bookmarks']={'mobile':'m1','davinci':'t1'}
 oldstore={KEY:json.dumps(old)};z=ctx.new_page();err3=boot(z,oldstore)
 ok('Migration preserves existing user lane and map title',state(z)['workspaces']['custom']['title']=='Existing Map' and state(z)['workspaces']['custom']['lanes']['l-existing']['events']['e-existing']['done'] and z.evaluate('EditingRoomCustom.counts().lanes')==6)
 # Removing template items after migration must never recreate them.
 cut=state(z);del cut['workspaces']['custom']['lanes']['l-weekend-202612-prerolls'];removed=ctx.new_page();err4=boot(removed,{KEY:json.dumps(cut)})
 ok('Deleted template lane is not recreated',removed.evaluate('EditingRoomCustom.counts().lanes')==5 and 'l-weekend-202612-prerolls' not in state(removed)['workspaces']['custom']['lanes'])
 for w,h in [(320,568),(390,844),(430,932),(768,1024),(1440,900)]:
  q.set_viewport_size({'width':w,'height':h});q.wait_for_timeout(80);ok(f'No horizontal document overflow at {w}',q.evaluate('document.documentElement.scrollWidth<=innerWidth+2'))
 q.set_viewport_size({'width':430,'height':932});q.evaluate('window.scrollTo(0,0)');q.screenshot(path=str(ROOT/'weekend-preview.png'))
 ok('No uncaught browser errors',not errors and not err2 and not err3 and not err4)
 (ROOT/'v35-browser-report.json').write_text(json.dumps({'passed':reports,'browser':'Chromium mobile emulation, storage/network mocked; Things URI inspected but not launched'},indent=2));b.close()
