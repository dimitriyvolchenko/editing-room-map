/* Runs inside the existing Editing Room closure. Storage key and all task IDs stay unchanged. */
const SYNC_BUILD='35.0.0-weekend';
DATA.build=SYNC_BUILD;
const Merge=window.ERMapMerge;
const CONFIG_KEY=STORAGE_KEY+':cloud.config.v1';
const BASE_KEY=STORAGE_KEY+':cloud.baseline.v1';
const SAFETY_KEY=STORAGE_KEY+':cloud.recovery.v1';
const TOKEN_KEY=STORAGE_KEY+':cloud.token.v1';
const API='https://api.github.com';
let cloudConfig={repo:'dimitriyvolchenko/planner-data',branch:'main',path:'editing-room-map-progress.json',auto:true,enabled:false,publicOK:false,remember:false};
let cloudToken='',cloudBase=null,cloudFlight=null,cloudTimer=0,cloudPause=0,cloudConflict=null,cloudApplying=false,cloudError='';
let observedCore=Merge.project(state),cloudLast=0;
try{const c=JSON.parse(localStorage.getItem(CONFIG_KEY)||'null');if(c&&typeof c==='object')for(const k of Object.keys(cloudConfig))if(typeof c[k]===typeof cloudConfig[k])cloudConfig[k]=c[k];
 cloudToken=sessionStorage.getItem(TOKEN_KEY)||'';if(cloudConfig.remember)cloudToken=localStorage.getItem(TOKEN_KEY)||cloudToken;
 const b=JSON.parse(localStorage.getItem(BASE_KEY)||'null');if(b&&typeof b.target==='string'&&b.core)cloudBase=b;
}catch(e){cloudError='Could not read sync settings. The local map has not changed.';}
if(cloudBase&&cloudBase.at)cloudLast=Number(cloudBase.at)||0;
function cloudTarget(c=cloudConfig){return [c.repo.toLowerCase(),c.branch,c.path].join('\n');}
function usableBase(){return cloudBase&&cloudBase.target===cloudTarget()?{...cloudBase.core,custom:cloudBase.core.custom||{title:'',lanes:{}}}:null;}
function cloudDirty(){return !Merge.equal(Merge.project(state),usableBase()||Merge.empty());}
function cloudGuard(){if(storageBlocked||storageConflict||!persistent)throw new Error('Browser saving is unavailable or paused by another tab. Export a backup first; sync is paused.');}
function storeCloudConfig(){localStorage.setItem(CONFIG_KEY,JSON.stringify(cloudConfig));}
function checkpoint(reason,remote){
 const item={at:new Date().toISOString(),reason,local:JSON.parse(JSON.stringify(state))};if(remote)item.remote=remote;
 let ring=[];try{ring=JSON.parse(localStorage.getItem(SAFETY_KEY)||'[]');if(!Array.isArray(ring))ring=[];}catch(e){}
 ring.push(item);while(ring.length>3)ring.shift();
 try{localStorage.setItem(SAFETY_KEY,JSON.stringify(ring));}catch(e){throw new Error('Not enough space for a recovery copy. Download a JSON backup and free space without deleting this site data.');}
}
function cloudMessage(text,bad=false){cloudError=bad?text:'';const e=$('#cloudStatus');if(e){e.textContent=text;e.dataset.bad=String(bad);}paintCloudBadge();}
function paintCloudBadge(){
 const e=$('#cloudBadge');if(!e)return;
 let text='GitHub not connected',bad=false;
 if(cloudConfig.enabled){
  if(!cloudToken){text='GitHub access key required';bad=true;}
  else if(cloudFlight)text='Syncing…';
  else if(storageBlocked||storageConflict||!persistent){text='Saving paused';bad=true;}
  else if(cloudConflict){text='Resolve conflicting changes';bad=true;}
  else if(!navigator.onLine)text='Offline · saved on device';
  else if(cloudError){text=cloudDirty()?'Unsynced changes':'GitHub connection error';bad=true;}
  else if(cloudDirty())text=cloudConfig.auto?'Waiting to sync to GitHub':'Local changes pending';
  else text=cloudLast?'GitHub · '+new Date(cloudLast).toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit'}):'GitHub connected';
 }
 e.textContent=text;e.dataset.bad=String(bad);
}
function queueCloud(delay=2200){
 clearTimeout(cloudTimer);paintCloudBadge();
 if(!cloudConfig.enabled||!cloudConfig.auto||!cloudToken||cloudConflict||Date.now()<cloudPause)return;
 cloudTimer=setTimeout(()=>{if(navigator.onLine)syncCloud(false);else paintCloudBadge();},delay);
}
const saveBeforeCloud=save;
save=function(){
 saveBeforeCloud();const now=Merge.project(state);
 if(!cloudApplying&&!Merge.equal(now,observedCore)){
  observedCore=now;if(cloudConflict){cloudConflict=null;$('#cloudConflictBox').hidden=true;}
  queueCloud();
 }
 paintCloudBadge();
};
function validateTarget(c){
 if(!/^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9_.-]+$/.test(c.repo))throw new Error('Enter repository as owner/name.');
 if(!c.branch||c.branch.length>150||/[\x00-\x20?#]/.test(c.branch))throw new Error('Check the branch name.');
 const parts=c.path.split('/');
 if(c.path.length>240||!c.path.endsWith('.json')||parts.some(p=>!p||p==='.'||p==='..'||p.startsWith('.')||['__proto__','prototype','constructor'].includes(p))||/[\x00-\x20\\?#]/.test(c.path))throw new Error('Use a separate JSON file, such as editing-room-map-progress.json.');
}
function endpoint(c){return API+'/repos/'+c.repo+'/contents/'+c.path.split('/').map(encodeURIComponent).join('/');}
function encode64(text){const bytes=new TextEncoder().encode(text);let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(binary);}
function decode64(text){const binary=atob(text.replace(/\s/g,''));return new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(binary,c=>c.charCodeAt(0)));}
async function cloudRequest(url,c,opts={}){
 const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),20000);
 try{
  const response=await fetch(url,{...opts,cache:'no-store',redirect:'error',signal:abort.signal,headers:{Authorization:'Bearer '+c.token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',...(opts.body?{'Content-Type':'application/json'}:{})}});
  const text=await response.text();let result;try{result=JSON.parse(text);}catch(e){throw new Error('GitHub returned an unexpected response. Local data is saved.');}
  if(!response.ok){
   const error=new Error(response.status===401?'GitHub rejected the access key. Check its expiration and repository access.':response.status===403?'GitHub denied access: check Contents — Read and write, or the rate limit.':response.status===404?'The repository, branch or file is unavailable to this key.':response.status===409||response.status===422?'Another device changed the file.':'GitHub error: '+response.status);
   error.status=response.status;
   if(response.status===429||response.headers.get('x-ratelimit-remaining')==='0'){
    cloudPause=Math.max(Date.now()+60000,Number(response.headers.get('x-ratelimit-reset'))*1000||0,Date.now()+(Number(response.headers.get('retry-after'))||0)*1000);
    error.message='GitHub rate limit. Retry after '+new Date(cloudPause).toLocaleTimeString('en-US')+'. Changes are saved on the device.';
   }throw error;
  }return result;
 }catch(e){if(e.name==='AbortError')throw new Error('GitHub timed out. Changes remain on the device.');if(e instanceof TypeError)throw new Error('Cannot reach GitHub. Changes remain on the device.');throw e;}finally{clearTimeout(timer);}
}
function cloudPayload(core){
 return {format:'editing-room-map',schema:1,syncVersion:2,build:SYNC_BUILD,savedAt:new Date().toISOString(),workspaces:Merge.copy(core)};
}
function validateRemote(raw){
 if(!raw||raw.format!=='editing-room-map'||raw.schema!==1||raw.syncVersion>2)throw new Error('This belongs to another app or an unsupported version. It will not be overwritten.');
 if(!raw.workspaces||!['davinci,mobile','custom,davinci,mobile'].includes(Object.keys(raw.workspaces).sort().join(',')))throw new Error('The progress file does not contain valid built-in routes. It will not be overwritten.');
 for(const name of ['mobile','davinci']){
  const w=raw.workspaces[name];if(!obj(w))throw new Error('Invalid route '+name+'.');
  if(Object.keys(w).some(k=>!['marks','notes','fields','custom','goal','cursor','scroll'].includes(k)))throw new Error('The file has new fields. Update the app on all devices first.');
  for(const k of ['marks','notes','fields','custom'])if(!obj(w[k]))throw new Error('Invalid field '+name+'/'+k+'.');
  if(typeof w.goal!=='string')throw new Error('Invalid session goal.');
 }
 const normalized=normalizeBackup(raw),core=Merge.project(normalized);if(raw.workspaces.custom!==undefined&&!Merge.equal(normalized.workspaces.custom,raw.workspaces.custom))throw new Error('Invalid Custom map fields. Sync stopped to protect your data.');
 if(!Merge.equal(core,Merge.project(raw)))throw new Error('Unknown steps or invalid values in the file. Sync stopped to protect your data.');
 return core;
}
let deferredCloudRender=false,deferredCloudSnapshot=null;
function repaintAfterCloud(){
 const snap=deferredCloudSnapshot||{open:$$('.card-details[open]').map(d=>d.dataset.detail),y:window.scrollY};deferredCloudSnapshot=null;
 const y=window.scrollY,sc=$('#customScroller'),left=sc?.scrollLeft||0;render();applyAppIcon();
 for(const id of snap.open){const d=$('[data-detail="'+id+'"]');if(d){ensureDetails(d);d.open=true;const l=$('.detail-label',d);if(l)l.textContent='Collapse steps';}}
 if(sc)sc.scrollLeft=left;restoreY(y);scheduleEdges();scheduleCustomLinks();
}
function applyCloudCore(core){
 const before=Merge.project(state);if(Merge.equal(before,core))return;
 if(!deferredCloudSnapshot)deferredCloudSnapshot={open:$$('.card-details[open]').map(d=>d.dataset.detail),y:window.scrollY};
 for(const name of ['mobile','davinci'])Object.assign(state.workspaces[name],Merge.copy(core[name]));
 state.workspaces.custom=normalizeCustom(core.custom);
 cloudApplying=true;saveBeforeCloud();cloudApplying=false;observedCore=Merge.project(state);
 if(isTextEditing()||$('#customEditor')?.open){deferredCloudRender=true;paintCustomBadges();return;}
 deferredCloudRender=false;repaintAfterCloud();
}
function showCloudConflict(conflicts,local,remote,base,c){
 cloudConflict={conflicts,local,remote,base,target:cloudTarget(c)};
 $('#cloudConflictBox').hidden=false;
 $('#cloudConflictList').textContent=conflicts.slice(0,10).map(x=>x.path).join('\n')+(conflicts.length>10?'\n…':'' );
 cloudMessage('Both devices changed the same field. Nothing was overwritten. Choose how to resolve the conflicting fields below.',true);
}
async function syncCloud(manual=true,resolution=null){
 if(cloudFlight)return cloudFlight;
 if(!manual&&(isTextEditing()||$('#customEditor')?.open)){queueCloud(2500);return false;}
 clearTimeout(cloudTimer);
 if(!cloudConfig.enabled||!cloudToken){if(manual)cloudMessage('Fill in the settings and choose Connect and sync.',true);return false;}
 if(!navigator.onLine){cloudMessage('Offline: progress is saved in the browser. Open the app again when connected to retry.',true);return false;}
 if(Date.now()<cloudPause){paintCloudBadge();return false;}
 const c={...cloudConfig,token:cloudToken};
 cloudFlight=(async()=>{
  try{
   cloudGuard();validateTarget(c);cloudMessage('Checking access and merging changes…');
   const repo=await cloudRequest(API+'/repos/'+c.repo,c);
   if(repo.private!==true&&repo.private!==false)throw new Error('Could not verify repository privacy.');
   if(!repo.private&&!c.publicOK)throw new Error('The repository is public. Choose a private repository or explicitly allow publishing progress and notes in Settings.');
   await cloudRequest(API+'/repos/'+c.repo+'/branches/'+encodeURIComponent(c.branch),c);
   for(let attempt=0;attempt<3;attempt++){
    cloudGuard();
    let file=null;try{file=await cloudRequest(endpoint(c)+'?ref='+encodeURIComponent(c.branch)+'&t='+Date.now(),c);}catch(e){if(e.status!==404)throw e;}
    if(!file&&usableBase())throw new Error('A previously saved file is missing or inaccessible. It will not be recreated automatically. Check path and access key permissions.');
    if(!file&&!manual)throw new Error('The progress file does not exist yet. Choose Sync now to create it.');
    if(file&&(file.encoding!=='base64'||!file.content||file.size>950000))throw new Error('The file is too large or unsupported. Local data has not changed.');
    const raw=file?JSON.parse(decode64(file.content)):null,remote=raw?validateRemote(raw):Merge.empty();
    const local=Merge.project(state),base=usableBase()||Merge.empty();
    // Two newly upgraded devices share the same deterministic template. Use its original
    // values as the common ancestor for template lanes, not for other user-created data.
    if(local.custom.weekend20261210===true&&remote.custom.weekend20261210===true&&base.custom.weekend20261210!==true){
     const seededBase=Merge.copy(base.custom);if(installWeekendPlan(seededBase))base.custom=seededBase;
    }
    const resolve=resolution&&resolution.target===cloudTarget(c)?issue=>{
     const old=resolution.conflicts.find(x=>x.path===issue.path);
     return old&&Merge.equal(old.local,issue.local)&&Merge.equal(old.remote,issue.remote)?resolution.choice:undefined;
    }:null;
    const merged=Merge.merge(base,local,remote,resolve);
    if(merged.conflicts.length){showCloudConflict(merged.conflicts,local,remote,base,c);return false;}
    if(!file&&!confirm('Create '+c.repo+'/'+c.path+'?\n\nThe file will contain checkmarks, notes, goals and custom tasks for all routes. The access key and icon are not included.')){cloudConfig.auto=false;storeCloudConfig();$('#cloudAuto').checked=false;cloudMessage('Creation canceled. Auto-sync is off.');return false;}
    if(!Merge.equal(normalizeCustom(merged.value.custom),merged.value.custom))throw new Error('Merged Custom map contains unsupported fields. Resolve it with a backup before syncing.');
    const payload=cloudPayload(merged.value),text=JSON.stringify(payload);
    if(new TextEncoder().encode(text).length>900000)throw new Error('Progress exceeds 900 KB. Export JSON; automatic writing has stopped.');
    if(!Merge.equal(local,merged.value)||!file)checkpoint('Before sync',raw);
    let sha=file&&file.sha;
    if(!file||!Merge.equal(remote,merged.value)){
     const body={branch:c.branch,message:'Editing Room: sync both routes',content:encode64(text)};if(sha)body.sha=sha;
     try{const saved=await cloudRequest(endpoint(c),c,{method:'PUT',body:JSON.stringify(body)});if(!saved.content||!saved.content.sha)throw new Error('GitHub did not confirm the saved file version. Retry the check.');sha=saved.content.sha;}
     catch(e){if((e.status===409||e.status===422)&&attempt<2)continue;throw e;}
    }
    cloudGuard();
    // Preserve edits made while GET/PUT was in flight; they remain pending for the next round.
    const latest=Merge.project(state),rebased=Merge.merge(local,latest,merged.value,()=> 'local').value;
    const nextBase={target:cloudTarget(c),sha,core:merged.value,at:Date.now()};
    // Write the combined local model before acknowledging its cloud baseline.
    applyCloudCore(rebased);cloudGuard();
    localStorage.setItem(BASE_KEY,JSON.stringify(nextBase));cloudBase=nextBase;cloudLast=nextBase.at;
    observedCore=Merge.project(state);cloudConflict=null;$('#cloudConflictBox').hidden=true;
    cloudMessage(cloudDirty()?'Uploaded version saved. New changes are queued for the next sync.':'All routes synced · '+new Date(cloudLast).toLocaleTimeString('en-US'));
    return true;
   }
  }catch(e){cloudMessage(e instanceof SyntaxError?'The GitHub file is not valid JSON. Nothing was overwritten.':e.message,true);return false;}
 })();paintCloudBadge();
 try{return await cloudFlight;}finally{cloudFlight=null;paintCloudBadge();if(cloudDirty()&&!cloudError&&!cloudConflict)queueCloud();}
}
function fillCloudForm(){
 $('#cloudRepo').value=cloudConfig.repo;$('#cloudBranch').value=cloudConfig.branch;$('#cloudPath').value=cloudConfig.path;
 $('#cloudToken').value=cloudToken;$('#cloudRemember').checked=cloudConfig.remember;$('#cloudAuto').checked=cloudConfig.auto;$('#cloudPublic').checked=cloudConfig.publicOK;
 paintCloudBadge();
}
async function connectCloud(){
 if(cloudFlight){toast('Wait for the current sync to finish.');return;}
 try{
  cloudGuard();
  const next={repo:$('#cloudRepo').value.trim(),branch:$('#cloudBranch').value.trim(),path:$('#cloudPath').value.trim(),remember:$('#cloudRemember').checked,auto:$('#cloudAuto').checked,publicOK:$('#cloudPublic').checked,enabled:true};
  validateTarget(next);const token=$('#cloudToken').value.trim();if(!token||/\s/.test(token))throw new Error('Enter the GitHub access key here. Do not send it in chat.');
  if(cloudTarget(next)!==cloudTarget()&&cloudBase){checkpoint('Before changing storage location');localStorage.removeItem(BASE_KEY);cloudBase=null;}
  cloudConfig=next;cloudToken=token;storeCloudConfig();
  localStorage.removeItem(TOKEN_KEY);sessionStorage.removeItem(TOKEN_KEY);
  (next.remember?localStorage:sessionStorage).setItem(TOKEN_KEY,token);
  cloudConflict=null;cloudError='';cloudPause=0;await syncCloud(true);
 }catch(e){cloudMessage(e.message,true);}
}
function disconnectCloud(){
 if(cloudFlight){toast('Disconnect the key after the current request finishes.');return;}
 cloudConfig.enabled=false;cloudToken='';cloudConfig.remember=false;clearTimeout(cloudTimer);
 try{localStorage.removeItem(TOKEN_KEY);sessionStorage.removeItem(TOKEN_KEY);storeCloudConfig();}catch(e){}
 fillCloudForm();cloudMessage('GitHub disconnected. Local progress and the repository file were not deleted.');
}
async function forceAppUpdate(){
 const button=$('#forceAppUpdate'),status=$('#updateStatus');if(button.disabled)return;
 button.disabled=true;
 try{
  save();cloudGuard();checkpoint('Before force update');
  if(!/^https?:$/.test(location.protocol))throw new Error('Open the published site to update. Replace a downloaded local HTML file manually.');
  if(!navigator.onLine)throw new Error('Offline. The map remains open and progress is saved.');
  if(cloudDirty()&&cloudConfig.enabled&&!confirm('Some local changes have not been acknowledged by GitHub.\nThey are saved on this device and will survive the update. Continue?'))return;
  if(cloudFlight)await cloudFlight;
  const url=new URL(location.href);url.searchParams.set('er_update',Date.now().toString());
  const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),15000);let response;
  status.textContent='Checking for a fresh version…';
  try{response=await fetch(url.href,{cache:'reload',signal:abort.signal,redirect:'error'});}finally{clearTimeout(timer);}
  if(!response.ok)throw new Error('Server unavailable. The app was not reloaded.');
  const html=await response.text();if(!html.includes('editing-room-map')||!html.includes('id="app-data"')||html.length<10000)throw new Error('The server did not return Editing Room. Update canceled.');
  // Only this application's workers/caches. Never clear storage or other GitHub Pages apps.
  const scope=new URL('.',location.href).href;
  if('serviceWorker' in navigator)for(const reg of await navigator.serviceWorker.getRegistrations())if(reg.scope===scope)await reg.unregister();
  if('caches' in window)for(const key of await caches.keys())if(key.startsWith('editing-room-map-')||key.startsWith('er-map-'))await caches.delete(key);
  save();cloudGuard();status.textContent='Progress saved. Opening the fresh version…';location.replace(url.href);
 }catch(e){status.textContent=e.name==='AbortError'?'The site timed out. Your map and progress remain saved.':e.message;}
 finally{button.disabled=false;}
}
const cloudStyle=document.createElement('style');cloudStyle.textContent=`
.er-sync-fields{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:16px 0}.er-sync-fields label{font-size:12px;color:var(--muted);display:block;min-width:0}.er-sync-fields .wide{grid-column:1/-1}.er-sync-fields input{display:block;width:100%;font-size:16px;min-height:44px;margin-top:6px;padding:10px 12px;border:1px solid var(--line);border-radius:12px;background:#fffefa;color:var(--ink)}.er-sync-check{display:flex;gap:10px;align-items:flex-start;font-size:12px;line-height:1.6;margin:12px 0}.er-sync-check input{width:19px;height:19px;flex:none;accent-color:#d9824c;margin:2px 0}.er-sync-status{padding:12px 14px;margin:14px 0;border-radius:12px;background:#eef2e8;font-size:12px;line-height:1.7;white-space:pre-wrap;overflow-wrap:anywhere}.er-sync-status[data-bad=true]{background:#f8e9dd;color:#8d422a}.er-sync-actions{display:flex;gap:9px;flex-wrap:wrap}.er-sync-actions button{font-size:12px}.er-conflict{background:#fff2db;border:1px solid #edd5ac;border-radius:15px;padding:14px;margin-top:14px}.er-conflict[hidden]{display:none}.er-conflict pre{white-space:pre-wrap;overflow-wrap:anywhere;font:11px/1.6 inherit}.cloud-badge{grid-column:2/-1;justify-self:end;display:block;max-width:100%;font-size:10px;line-height:1.5;margin-top:6px;color:#6b8061}.cloud-badge[data-bad=true]{color:#a45c37}.er-sync-note{font-size:11px!important;line-height:1.8!important}.er-cloud-details>summary{font-weight:650;cursor:pointer;padding:5px 0;min-height:40px}.er-cloud-details[open]>summary{margin-bottom:8px}@media(max-width:480px){.er-sync-fields{grid-template-columns:1fr}.er-sync-fields .wide{grid-column:auto}.er-sync-actions button{flex:1 1 140px}.cloud-badge{font-size:9px}.er-sync-check{font-size:11px}}`;
document.head.appendChild(cloudStyle);
const panel=document.createElement('div');panel.className='modal-section';panel.id='cloudPanel';
panel.innerHTML=`<h3>Save across devices</h3><p>First save to this device, then to a separate GitHub JSON file. Custom, Mobile and DaVinci sync together; icon, scroll position and selected tab stay local.</p><div id="cloudStatus" class="er-sync-status" role="status" aria-live="polite">Connect GitHub once per device. Local saving works without a connection.</div><div class="er-sync-actions"><button class="primary yellow" id="cloudNow" type="button">Sync now</button><button class="secondary" id="cloudRecovery" type="button">Recovery copy</button></div><details class="er-cloud-details" id="cloudSettings"><summary>GitHub settings</summary><form id="cloudForm" autocomplete="off"><div class="er-sync-fields"><label class="wide">Repository<input id="cloudRepo" autocomplete="off" spellcheck="false" required></label><label>Branch<input id="cloudBranch" autocomplete="off" spellcheck="false" required></label><label>Progress file<input id="cloudPath" autocomplete="off" spellcheck="false" required></label><label class="wide">GitHub access key<input id="cloudToken" type="password" autocomplete="new-password" spellcheck="false" placeholder="github_pat_…" required></label></div><label class="er-sync-check"><input id="cloudRemember" type="checkbox"><span>Remember the key in this browser. Other scripts on the same origin could read it; use a key limited to this repository.</span></label><label class="er-sync-check"><input id="cloudAuto" type="checkbox"><span>Auto-sync after changes and when returning to the open app.</span></label><label class="er-sync-check"><input id="cloudPublic" type="checkbox"><span>Allow progress and notes to be stored in a public repository. Private repositories do not require this permission.</span></label><p class="er-sync-note">Suggested destination: planner-data, editing-room-map-progress.json. Existing files for other apps are not changed. Create a GitHub fine-grained token under Settings → Developer settings → Personal access tokens, select that repository, and allow Contents: Read and write. Never embed the key in code or send it in chat. Without Remember, it is only stored in this tab.</p><div class="er-sync-actions"><button class="primary" type="submit">Connect and sync</button><button class="secondary" id="cloudDisconnect" type="button">Disconnect key</button></div></form></details><div class="er-conflict" id="cloudConflictBox" hidden><h3>Your choice is needed</h3><p>Conflicting fields:</p><pre id="cloudConflictList"></pre><p>Independent changes will be kept either way. Your choice applies only to the fields above.</p><div class="er-sync-actions"><button class="secondary" type="button" data-resolve-cloud="local">Use mine for conflicts</button><button class="secondary" type="button" data-resolve-cloud="remote">Use GitHub for conflicts</button><button class="secondary" type="button" id="cloudConflictExport">Download both versions</button></div></div><p class="er-sync-note">A closed app cannot reliably sync in the background. Reopen it when connected and check status. Clearing website data can delete unsynced records.</p>`;
const dataBody=$('#dataDialog .dialog-body');dataBody.insertBefore(panel,dataBody.children[1]||null);
const updatePanel=document.createElement('div');updatePanel.className='modal-section';updatePanel.innerHTML=`<h3>App update</h3><p>Version ${SYNC_BUILD}. Reload the fresh page without deleting progress, access key or icon. A local recovery copy is created first.</p><button class="secondary" id="forceAppUpdate" type="button">Force update</button><p id="updateStatus" class="er-sync-note" role="status" aria-live="polite"></p>`;
dataBody.insertBefore(updatePanel,dataBody.lastElementChild);
const badge=document.createElement('span');badge.id='cloudBadge';badge.className='cloud-badge';badge.setAttribute('role','status');$('#storageStatus').parentElement.appendChild(badge);
$('#cloudForm').addEventListener('submit',e=>{e.preventDefault();connectCloud();});
$('#cloudNow').addEventListener('click',()=>syncCloud(true));
$('#cloudAuto').addEventListener('change',()=>{cloudConfig.auto=$('#cloudAuto').checked;try{storeCloudConfig();}catch(e){cloudMessage('Could not save this setting in the browser.',true);}queueCloud(300);});
$('#cloudDisconnect').addEventListener('click',disconnectCloud);
$('#forceAppUpdate').addEventListener('click',forceAppUpdate);
$('#cloudRecovery').addEventListener('click',()=>{try{const ring=JSON.parse(localStorage.getItem(SAFETY_KEY)||'[]'),last=ring[ring.length-1];if(!last){toast('No recovery copies yet. Use Save backup.');return;}download('Editing_Room_recovery.json',JSON.stringify(last.local,null,2));toast('Recovery copy prepared. Restore it with Import JSON.');}catch(e){toast('Could not read recovery copy. Export your current data.');}});
$('#cloudConflictExport').addEventListener('click',()=>{if(cloudConflict)download('Editing_Room_conflict.json',JSON.stringify({local:cloudPayload(cloudConflict.local),remote:cloudPayload(cloudConflict.remote)},null,2));});
$$('[data-resolve-cloud]').forEach(button=>button.addEventListener('click',()=>{if(cloudConflict)syncCloud(true,{...cloudConflict,choice:button.dataset.resolveCloud});}));
$('#dataBtn').addEventListener('click',fillCloudForm);
window.addEventListener('online',()=>queueCloud(300));window.addEventListener('offline',paintCloudBadge);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')queueCloud(300);});
setInterval(()=>{if(document.visibilityState==='visible')queueCloud(500);},60000);
fillCloudForm();if(!cloudConfig.enabled)$('#cloudSettings').open=true;
if(cloudConfig.enabled&&cloudConfig.auto&&cloudToken)queueCloud(1200);
const oldLocal=$('#dataDialog .modal-section p');if(oldLocal)oldLocal.textContent='Checkmarks, goals, notes and custom steps are saved immediately in this browser. After connecting GitHub they sync across devices. Download a JSON backup before clearing browser data.';
const meta=document.createElement('meta');meta.name='editing-room-build';meta.content=SYNC_BUILD;document.head.appendChild(meta);
const footer=$('.footer-meta');if(footer)footer.textContent='MAP EDITION · 32.0 · MOBILE + DAVINCI · LOCAL + GITHUB';
// Read-only support surface: no state payloads or credentials are exposed.
window.EditingRoomCloud=Object.freeze({build:SYNC_BUILD,status:()=>({enabled:cloudConfig.enabled,auto:cloudConfig.auto,pending:cloudDirty(),busy:!!cloudFlight,conflict:!!cloudConflict,lastSuccess:cloudLast})});
