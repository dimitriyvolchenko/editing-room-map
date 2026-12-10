/* v33: explicit bookmarks and custom-task badges. Executed inside the map closure.
   Only UI preferences are extended. Cloud projection and the existing storage key stay intact. */
function normalizeExperience(raw){
 const u=obj(raw)?raw:{},bookmarks={mobile:'',davinci:''};
 for(const n of ['mobile','davinci'])if(obj(u.bookmarks)&&TASK_BY[n].has(u.bookmarks[n]))bookmarks[n]=u.bookmarks[n];
 return {customBadges:u.customBadges!==false,pendingBadges:u.pendingBadges===true,homeBadge:u.homeBadge===true,resumeBookmark:u.resumeBookmark!==false,bookmarks,lastBookmarkMode:NAMES[u.lastBookmarkMode]?u.lastBookmarkMode:'mobile'};
}
const normalizeBeforeExperience=normalizeBackup;
normalizeBackup=function(raw){const s=normalizeBeforeExperience(raw);Object.assign(s.ui,normalizeExperience(raw.ui));return s;};
let savedExperience=null;
try{const raw=JSON.parse(localStorage.getItem(STORAGE_KEY)||'null');savedExperience=raw&&raw.ui;}catch(e){}
Object.assign(state.ui,normalizeExperience(savedExperience));
// Legacy cursor also tracked ordinary navigation. Preserve it only as a one-time migration.
if(!savedExperience||!obj(savedExperience.bookmarks)){
 for(const n of ['mobile','davinci'])if(TASK_BY[n].has(state.workspaces[n].cursor))state.ui.bookmarks[n]=state.workspaces[n].cursor;
 state.ui.lastBookmarkMode=mode;
}
try{history.scrollRestoration='manual';}catch(e){}
const EXP_BUILD='35.0.0-weekend';
const appDirectory=new URL('.',location.href);
const offlinePrefix='er-map-shell:'+encodeURIComponent(appDirectory.pathname)+':';
const offlineCache=offlinePrefix+'35';
let experienceFrame=0,lastNativeBadge='',offlineReady=false,offlineRegistration=null;
function selectedBookmark(preferCurrent=false){
 const u=state.ui,first=preferCurrent?mode:u.lastBookmarkMode;
 for(const n of [first,mode,'mobile','davinci'])if(NAMES[n]&&TASK_BY[n].has(u.bookmarks[n]))return {mode:n,id:u.bookmarks[n]};
 return null;
}
function ownTaskCount(name,taskId){
 const lists=taskId?[state.workspaces[name].custom[taskId]||[]]:Object.values(state.workspaces[name].custom);
 return lists.reduce((sum,list)=>sum+list.filter(s=>!state.ui.pendingBadges||!s.done).length,0);
}
function queueExperience(){if(experienceFrame)return;experienceFrame=requestAnimationFrame(()=>{experienceFrame=0;paintExperience();});}
const saveBeforeExperience=save;
save=function(){saveBeforeExperience();queueExperience();};
const cardBeforeExperience=cardHTML;
cardHTML=function(t,...args){
 return cardBeforeExperience(t,...args).replace('<button class="task-check"',
  `<span class="er-own-badge" data-own-count="${t.id}" hidden></span><button type="button" class="er-bookmark" data-bookmark="${t.id}" aria-label="Set bookmark: ${esc(t.title)}" aria-pressed="false">${icon('bookmark')}</button><button class="task-check"`);
};
const renderBeforeExperience=render;
render=function(){renderBeforeExperience();paintExperience();};
const detailsBeforeExperience=ensureDetails;
ensureDetails=function(d){detailsBeforeExperience(d);paintBookmarkButtons();};
const currentBeforeExperience=updateCurrent;
updateCurrent=function(){currentBeforeExperience();queueExperience();};
function paintBookmarkButtons(){
 for(const el of $$('.map-card')){
  const id=el.dataset.taskid,on=state.ui.bookmarks[mode]===id;
  el.classList.toggle('er-bookmarked',on);
  for(const button of $$('[data-bookmark],[data-cursor]',el)){
   button.setAttribute('aria-pressed',String(on));
   const label=on?'Remove bookmark':'Set bookmark';
   button.setAttribute('aria-label',label+': '+(TASK_BY[mode].get(id)?.title||id));button.title=label;
   if(button.hasAttribute('data-cursor'))button.innerHTML=icon('bookmark')+(on?'Bookmark saved':'Set bookmark');
  }
 }
}
function paintExperience(){
 paintBookmarkButtons();
 for(const badge of $$('[data-own-count]')){
  const count=ownTaskCount(mode,badge.dataset.ownCount);badge.hidden=!state.ui.customBadges||!count;badge.textContent=String(count);
  badge.title='Your tasks: '+count;badge.setAttribute('aria-label','Your tasks: '+count);
 }
 for(const n of ['mobile','davinci']){
  const tab=$('#tab-'+n);let b=$('.er-tab-badge',tab);
  if(!b){b=document.createElement('span');b.className='er-tab-badge';tab.appendChild(b);}
  const count=ownTaskCount(n);b.hidden=!state.ui.customBadges||!count;b.textContent=String(count);b.setAttribute('aria-label','Your tasks: '+count);
 }
 const total=ownTaskCount('mobile')+ownTaskCount('davinci')+customCount();
 $('#erOwnTotal').textContent=String(total);
 for(const [id,key] of [['erCustomBadges','customBadges'],['erPendingBadges','pendingBadges'],['erHomeBadge','homeBadge'],['erResumeBookmark','resumeBookmark']])$('#'+id).checked=state.ui[key];
 const bm=selectedBookmark(),label=$('#erBookmarkLocation');
 label.textContent=bm?NAMES[bm.mode]+' · '+TASK_BY[bm.mode].get(bm.id).title:'No bookmark selected. Tap the ribbon outline on the card you want.';
 $('#erGoBookmark').disabled=!bm;
 if(bm){$('#resumeBtn').innerHTML='Go to bookmark '+icon('bookmark');}
 updateNativeBadge(total);
}
function toggleBookmark(id){
 if(!TASK_BY[mode].has(id))return;
 const removed=state.ui.bookmarks[mode]===id;state.ui.bookmarks[mode]=removed?'':id;
 if(!removed){state.ui.lastBookmarkMode=mode;workspace().cursor=id;}
 save();paintExperience();scheduleEdges();
 if(!persistent||storageBlocked||storageConflict)toast('Bookmark changed in this page, but not saved on the device. Export a backup.');
 else toast(removed?'Bookmark removed.':'Bookmark saved on this device. Use Go to bookmark to return to this card.');
}
$('#routeEntries').addEventListener('click',e=>{
 const b=e.target.closest('[data-bookmark],[data-cursor]');if(!b)return;
 e.preventDefault();e.stopImmediatePropagation();toggleBookmark(b.dataset.bookmark||b.dataset.cursor);
},true);
// The old resume handler was attached by reference; intercept only when a bookmark exists.
$('#resumeBtn').addEventListener('click',e=>{const b=selectedBookmark(true);if(!b)return;e.preventDefault();e.stopImmediatePropagation();jumpTo(b.mode,b.id);},true);
function restoreExperience(){
 const b=state.ui.resumeBookmark?selectedBookmark():null;
 if(!b){if(initialHash)jumpTo(initialHash.mode,initialHash.id);else{const y=workspace().scroll;requestAnimationFrame(()=>instantScroll(y));}return;}
 if(mode!==b.mode){mode=b.mode;state.ui.mode=mode;render();}
 const el=document.getElementById(b.mode+'-'+b.id),d=el&&$('.card-details',el);if(!d)return;
 ensureDetails(d);d.open=true;$('.detail-label',d).textContent='Collapse steps';workspace().cursor=b.id;
 setHash(b.mode,b.id);save();paintExperience();
 requestAnimationFrame(()=>requestAnimationFrame(()=>{
  instantScroll(Math.max(0,window.scrollY+el.getBoundingClientRect().top-$('.topbar').offsetHeight-20));
  $('h4',el)?.focus({preventScroll:true});scheduleEdges();
 }));
}
function instantScroll(y){const html=document.documentElement,old=html.style.scrollBehavior;html.style.scrollBehavior='auto';window.scrollTo({top:y,behavior:'instant'});html.style.scrollBehavior=old;}
async function updateNativeBadge(count,force=false){
 const hint=$('#erNativeBadgeStatus'),supported=typeof navigator.setAppBadge==='function';
 if(!supported){hint.textContent='In-app badges work. The Home Screen number needs a supported installed web app; on iPhone launch it from the Home Screen.';return;}
 const granted=typeof Notification!=='undefined'&&Notification.permission==='granted';
 hint.textContent=!state.ui.homeBadge?'Home Screen badge is off.':granted?'Count sent to the system. Badge visibility depends on device notification settings.':'On iPhone, allow notifications with the button below to enable the Home Screen badge. The app does not send push notifications.';
 const next=state.ui.homeBadge?count:0,key=next+':'+state.ui.homeBadge+':'+granted;
 if(!force&&lastNativeBadge===key)return;lastNativeBadge=key;
 try{if(next)await navigator.setAppBadge(next);else if(navigator.clearAppBadge)await navigator.clearAppBadge();else await navigator.setAppBadge(0);}
 catch(e){lastNativeBadge='';hint.textContent='The system did not allow the icon badge to change. In-app counters still work.';}
}
const personalStyle=document.createElement('style');personalStyle.textContent=`
.er-own-badge[hidden],.er-tab-badge[hidden]{display:none!important}.map-card .card-head{justify-content:flex-start;gap:8px}.card-head .task-code{margin-right:auto}.er-own-badge,.er-tab-badge{display:inline-flex;align-items:center;justify-content:center;min-width:23px;height:23px;padding:0 6px;background:#c25348;color:#fff;border-radius:999px;font:650 11px/1 system-ui;font-variant-numeric:tabular-nums;flex:none}.er-tab-badge{height:20px;min-width:20px;font-size:10px;padding:0 5px}.er-bookmark{display:inline-flex;align-items:center;justify-content:center;flex:none;width:40px;height:40px;border-radius:12px;border:1px solid transparent;background:transparent;color:#929589}.er-bookmark:hover{background:#f5eee5}.er-bookmark .ico{fill:none;stroke-width:1.25}.er-bookmark[aria-pressed=true]{border:1px solid #bc4944;color:#bc4944;background:transparent}.map-card.er-bookmarked{border:1px solid #bc4944!important;outline:none;box-shadow:var(--shadow)}.set-cursor[aria-pressed=true]{color:#bc4944!important;border:1px solid #bc4944;background:transparent}.er-personal-settings{padding:16px;border:1px solid var(--line);border-radius:16px;background:#fbf8f0;margin:16px 0}.er-personal-settings h4{font-size:15px;margin:0 0 12px}.er-personal-settings .er-sync-check{margin:13px 0}.er-personal-settings p{font-size:11px;line-height:1.7}.er-own-total{display:flex;gap:10px;align-items:center;font-size:12px}.er-own-total b{border-radius:999px;background:#c25348;color:white;min-width:25px;min-height:25px;display:grid;place-items:center}.er-bookmark-location{margin:12px 0;border-left:1px solid #bc4944;padding-left:10px;color:#8c4540;overflow-wrap:anywhere}.er-personal-settings .secondary{font-size:12px}.er-local-status{font-size:11px;line-height:1.7;margin-top:12px;color:var(--muted)}#erBadgePermission{margin-top:7px}#cloudPanel .modal-section{margin-top:18px}button:disabled{cursor:default}@media(max-width:370px){.map-card .card-head{gap:4px}.er-bookmark{width:36px;height:40px}.er-own-badge{font-size:10px;min-width:20px;height:20px}.tab{gap:6px}.er-personal-settings{padding:13px}}`;
document.head.appendChild(personalStyle);
const personalPanel=document.createElement('section');personalPanel.className='er-personal-settings';
personalPanel.innerHTML=`<h4>My tasks and bookmarks</h4><label class="er-sync-check"><input id="erCustomBadges" type="checkbox"><span>Show my task badges on cards and tabs</span></label><label class="er-sync-check"><input id="erPendingBadges" type="checkbox"><span>Count unfinished custom tasks only</span></label><div class="er-own-total">My tasks across all routes <b id="erOwnTotal">0</b></div><p>Only your own tasks count: one is 1, two is 2. Completed tasks count by default. Deleting a task reduces the count; original steps do not count.</p><label class="er-sync-check"><input id="erHomeBadge" type="checkbox"><span>Show this number on the app icon</span></label><p id="erNativeBadgeStatus" role="status"></p><button class="secondary" id="erBadgePermission" type="button">Allow Home Screen badge</button><label class="er-sync-check"><input id="erResumeBookmark" type="checkbox"><span>Open my last bookmark on launch</span></label><p class="er-bookmark-location" id="erBookmarkLocation"></p><button class="secondary" id="erGoBookmark" type="button">Go to bookmark</button><p>One bookmark in each built-in route and Custom. The last explicitly placed bookmark opens on launch. Browsing or completing other cards does not move it. Bookmarks and badge settings stay local and are included in JSON backups.</p><p class="er-local-status" id="erOfflineStatus" role="status">Checking offline availability…</p><button class="secondary" id="erKeepOffline" type="button">Save for offline use</button>`;
$('#cloudPanel').insertBefore(personalPanel,$('#cloudStatus'));
for(const [id,key] of [['erCustomBadges','customBadges'],['erPendingBadges','pendingBadges'],['erHomeBadge','homeBadge'],['erResumeBookmark','resumeBookmark']])$('#'+id).addEventListener('change',e=>{state.ui[key]=e.target.checked;save();paintExperience();});
$('#erGoBookmark').addEventListener('click',()=>{const b=selectedBookmark();if(b){closeDialog($('#dataDialog'));jumpTo(b.mode,b.id);}});
$('#erBadgePermission').addEventListener('click',async()=>{
 if(!('setAppBadge' in navigator)){toast('Open Editing Room from the Home Screen. This browser does not support system badges.');return;}
 try{
  if(typeof Notification!=='undefined'&&Notification.permission!=='granted'){
   const p=await Notification.requestPermission();if(p!=='granted'){toast('Permission not granted. Check app notifications in device settings.');return;}
  }
  state.ui.homeBadge=true;save();paintExperience();await updateNativeBadge(ownTaskCount('mobile')+ownTaskCount('davinci')+customCount(),true);
 }catch(e){toast('System permission is unavailable. In-app counters work independently.');}
});
function offlineText(text){$('#erOfflineStatus').textContent=text;}
async function prepareOffline(requestPersistence=false){
 if(!/^https?:$/.test(location.protocol)||!window.isSecureContext||!('serviceWorker' in navigator)){offlineText('Progress is saved locally. Open the published HTTPS GitHub Pages site to enable offline relaunch.');return false;}
 try{
  offlineText('Saving app on this device…');
  const reg=await navigator.serviceWorker.register(new URL('sw.js',appDirectory).href,{scope:appDirectory.href,updateViaCache:'none'});offlineRegistration=reg;
  await new Promise((resolve,reject)=>{const end=Date.now()+15000;const poll=()=>{if(reg.active)return resolve();if(Date.now()>end)return reject(new Error('The offline copy is not ready yet. Try again online.'));setTimeout(poll,120);};poll();});
  const cache=await caches.open(offlineCache),url=new URL('index.html',appDirectory).href;
  if(!await cache.match(url))throw new Error('Offline copy not found. Update the app when connected.');
  offlineReady=true;
  let kept=false;
  if(requestPersistence&&navigator.storage?.persist)kept=await navigator.storage.persist();
  offlineText('Ready to launch offline. Progress and bookmarks are saved on this device.'+(kept?' The browser granted persistent storage.':''));return true;
 }catch(e){offlineReady=false;offlineText('Local checkmarks are saved. '+(navigator.onLine?e.message:'Offline app copy is not ready: open the site online once.'));return false;}
}
$('#erKeepOffline').addEventListener('click',()=>prepareOffline(true));
// Keep the existing refresh control, but make it prominent beside sync/preferences.
const refreshSection=$('#forceAppUpdate').closest('.modal-section');$('#cloudPanel').appendChild(refreshSection);
$('p',refreshSection).textContent='Version '+EXP_BUILD+'. Get the fresh version without deleting progress, key, icon or bookmark. A recovery copy is created first.';
$('#forceAppUpdate').removeEventListener('click',forceAppUpdate);
forceAppUpdate=async function(){
 const button=$('#forceAppUpdate'),status=$('#updateStatus');if(button.disabled)return;button.disabled=true;
 try{
  save();cloudGuard();checkpoint('Before updating to v35');
  if(!/^https?:$/.test(location.protocol))throw new Error('Open the published site; replace a downloaded index.html manually.');
  if(!navigator.onLine)throw new Error('Offline. The app remains open; progress and bookmark are saved.');
  if(cloudFlight)await cloudFlight;
  const url=new URL(location.href);url.searchParams.set('er_update',String(Date.now()));
  const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),15000);let response,html;
  status.textContent='Checking the fresh version…';
  try{response=await fetch(url.href,{cache:'no-store',redirect:'error',signal:abort.signal});html=await response.text();}finally{clearTimeout(timer);}
  const parsed=new DOMParser().parseFromString(html,'text/html'),data=parsed.querySelector('#app-data');
  if(!response.ok||!data||!html.includes('editing-room-map')||html.length<10000)throw new Error('The server did not return a valid app. Update canceled.');
  const test=JSON.parse(data.textContent);if(!test.workspaces?.mobile||!test.workspaces?.davinci)throw new Error('The new version failed validation.');
  if('caches' in window){const cache=await caches.open(offlineCache);await cache.put(new URL('index.html',appDirectory).href,new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8'}}));}
  if(offlineRegistration)try{await offlineRegistration.update();}catch(e){/* A validated current shell is already cached. */}
  save();cloudGuard();status.textContent='Progress and bookmark saved. Opening the update…';location.replace(url.href);
 }catch(e){status.textContent=e.name==='AbortError'?'The server timed out. The map remains open.':e.message;}finally{button.disabled=false;}
};
$('#forceAppUpdate').addEventListener('click',forceAppUpdate);
// A standalone manifest keeps the app identity stable; the selected image stays local.
function updateExperienceManifest(){
 if(!/^https?:$/.test(location.protocol))return;
 const image=APP_ICONS[currentIconKey()].src;
 const manifest={id:appDirectory.href,name:'Editing Room',short_name:'Editing Room',start_url:appDirectory.href,scope:appDirectory.href,display:'standalone',background_color:'#f7f5ef',theme_color:'#f7f5ef',icons:[{src:image,sizes:'256x256',type:'image/png',purpose:'any'}]};
 let link=$('#erExperienceManifest');if(!link){link=document.createElement('link');link.id='erExperienceManifest';link.rel='manifest';document.head.appendChild(link);}
 link.href='data:application/manifest+json,'+encodeURIComponent(JSON.stringify(manifest));
}
const iconBeforeExperience=applyAppIcon;
applyAppIcon=function(){iconBeforeExperience();updateExperienceManifest();};
$('#dataBtn').addEventListener('click',paintExperience);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'){if(!isTextEditing()){if(activeCustom())state.ui.customScroll=window.scrollY;else workspace().scroll=window.scrollY;}save();}else{lastNativeBadge='';queueExperience();}});
// Do not infer a bookmark deletion from a mere render or cloud refresh.
const resetButton=$('#resetBtn');let beforeReset=null;resetButton.addEventListener('click',()=>{beforeReset=workspace();},true);resetButton.addEventListener('click',()=>{if(beforeReset!==workspace()){state.ui.bookmarks[mode]='';save();queueExperience();}});
const buildMeta=$('meta[name="editing-room-build"]');if(buildMeta)buildMeta.content=EXP_BUILD;
if(footer)footer.textContent='MAP EDITION · 35.0 · CUSTOM + MOBILE + DAVINCI · LOCAL + GITHUB';
const aboutTitle=$('#aboutDialog .dialog-body p b');if(aboutTitle)aboutTitle.textContent='Editing Room · Map Edition 35.0';
window.EditingRoomExperience=Object.freeze({build:EXP_BUILD,counts:()=>({mobile:ownTaskCount('mobile'),davinci:ownTaskCount('davinci')}),bookmark:()=>selectedBookmark(),offline:()=>offlineReady});
setTimeout(()=>prepareOffline(false),400);
