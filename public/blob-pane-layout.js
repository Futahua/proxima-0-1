/* Blob composition uses the same native coordinator and tab/edge UI as Papers Files.
 * Proxima owns template bindings; Papers owns the durable groups, geometry and moves. */
(function(root){
 'use strict';
 let controller=null,viewport=null,panel=null,taskPanel=null,enabled=false,loading=null,pane=null;
 const taskTab={id:'blob-task',name:'Task',panel:null};
 const goTab={id:'blob-files',name:'Go',icon:new URL('./template-icons/go.png',location.href).href,panel:null};
 const listeners=new Set();let externalDrag=false,dragTransfer=null,menu=null,quickSwitch=null,quickSwitchTimer=0,quickSwitchDwell=0,taskPeekDwell=0;
 document.addEventListener('dragstart',event=>{if(enabled&&[...event.dataTransfer.types].some(t=>/application\/x-papers-(native-pane-tab|preview-tab|pane-group|pane-transfer)/.test(t))){externalDrag=event.shiftKey;try{dragTransfer=JSON.parse(event.dataTransfer.getData('application/x-papers-pane-transfer')||'null')?.transferId;}catch{}document.documentElement.classList.add('blob-layout-dragging');}});
 document.addEventListener('dragover',event=>{if(!enabled||!dragTransfer||externalDrag===event.shiftKey)return;externalDrag=event.shiftKey;void root.ProximaWorkspaces.call('pane-transfer-overlay',{active:true,transferId:dragTransfer,local:!externalDrag}).catch(status);},true);
 const finishDrag=()=>{document.documentElement.classList.remove('blob-layout-dragging');dragTransfer=null;externalDrag=false;};
 for(const type of ['dragend','drop'])document.addEventListener(type,finishDrag,true);
 const status=error=>{if(pane){const text=error?error.message||String(error):'';pane.parts.status.hidden=!text;pane.parts.status.textContent=text;}};
 addEventListener('message',event=>{if(event.source===window&&event.data?.type==='papers:project:pane-layout')for(const cb of listeners)cb(event.data.snapshot);});
 function syncOverlay(){controller?.setOverlay(!enabled||!!pane?.hidden||!!menu||!!quickSwitch||root.ProximaModalGuard?.blocked()===true);}
 function closeQuickSwitch(){
  clearTimeout(quickSwitchDwell);quickSwitchDwell=0;
  clearTimeout(quickSwitchTimer);quickSwitchTimer=0;
  if(location.protocol==='papers-backpack:'){
   void root.ProximaWorkspaces?.request('papers:project:quickswitch-close').catch(()=>{});
  }
  if(!quickSwitch)return;
  quickSwitch.remove();quickSwitch=null;
  document.removeEventListener('pointerdown',quickSwitchOutside,true);
  document.removeEventListener('keydown',quickSwitchKey,true);
  syncOverlay();
 }
 function quickSwitchOutside(event){if(quickSwitch&&!quickSwitch.contains(event.target))closeQuickSwitch();}
 function quickSwitchKey(event){if(event.key==='Escape'){event.preventDefault();closeQuickSwitch();}}
 function scheduleQuickSwitchClose(){
  if(!quickSwitch)return;
  clearTimeout(quickSwitchTimer);
  quickSwitchTimer=setTimeout(()=>{
   if(quickSwitch?.querySelector('.is-reordering'))return;
   closeQuickSwitch();
  },200);
 }
 function openQuickSwitch(anchor){
  clearTimeout(quickSwitchTimer);quickSwitchTimer=0;
  const box=anchor.getBoundingClientRect();
  if(location.protocol==='papers-backpack:'&&root.ProximaWorkspaces?.request){
   const url=new URL('./index.html?quickswitch=1',location.href).href;
   void root.ProximaWorkspaces.request('papers:project:quickswitch-open',{
    anchor:{left:box.left,top:box.top,right:box.right,bottom:box.bottom},
    url
   }).then(res=>{if(!res||res.ok===false)openDomQuickSwitch(anchor);}).catch(()=>openDomQuickSwitch(anchor));
   return;
  }
  openDomQuickSwitch(anchor);
 }
 function openDomQuickSwitch(anchor){
  if(quickSwitch)return;
  const pop=document.createElement('div');
  pop.className='blob-quickswitch-popover';
  pop.setAttribute('role','dialog');
  pop.setAttribute('aria-label','Quick switch live blobs');
  const box=anchor.getBoundingClientRect();
  pop.style.top=Math.round(box.bottom+4)+'px';
  pop.style.right=Math.max(8,Math.round(innerWidth-box.right))+'px';
  pop.addEventListener('pointerenter',()=>{clearTimeout(quickSwitchTimer);quickSwitchTimer=0;});
  pop.addEventListener('pointerleave',scheduleQuickSwitchClose);
  quickSwitch=pop;
  document.body.append(pop);
  syncOverlay();
  const mounted=root.ProximaLiveBlobs?.mountSearchable?.(pop,{onSelect:id=>{closeQuickSwitch();void root.ProximaBlobWorkspaces?.open(id);},onClose:closeQuickSwitch});
  mounted?.focus();
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
   pop.animate([{opacity:0,transform:'translateY(-6px) scale(.98)'},{opacity:1,transform:'translateY(0) scale(1)'}],{duration:180,easing:'cubic-bezier(.22,.8,.25,1)'});
  }
  setTimeout(()=>{if(quickSwitch===pop){document.addEventListener('pointerdown',quickSwitchOutside,true);document.addEventListener('keydown',quickSwitchKey,true);}},0);
 }
 function pickTemplates(groupId,header){
  menu?.remove();menu=document.createElement('div');menu.className='blob-template-picker';menu.setAttribute('role','menu');
  syncOverlay();
  const close=()=>{menu?.remove();menu=null;document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',key,true);syncOverlay();};
  const outside=event=>{if(!menu?.contains(event.target))close();},key=event=>{if(event.key==='Escape'){event.preventDefault();close();}};
  for(const option of pane.parts.select.options){if(!option.value)continue;const button=document.createElement('button');button.type='button';button.setAttribute('role','menuitem');button.textContent=option.disabled?'Open '+option.textContent:option.textContent;button.onclick=()=>{close();void root.ProximaBlobWorkspaces.chooseTemplate(option.value).catch(status);};menu.append(button);}
  const box=header.getBoundingClientRect();Object.assign(menu.style,{left:box.left+'px',top:box.bottom+'px'});document.body.append(menu);
  setTimeout(()=>{if(menu){document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',key,true);}},0);
 }
 async function ensure(node,entry){
  pane=node;enabled=true;
  if(!controller){
   if(!loading)loading=(async()=>{
    const {installCoordinatedWindowSlices}=await import('./blob-pane-coordinator.js?v=responsive-20261108');
    const link=document.createElement('link');link.rel='stylesheet';link.href=new URL('./blob-pane-native.css',location.href).href;document.head.append(link);
    viewport=document.createElement('div');viewport.className='blob-native-viewport';node.parts.body.append(viewport);
    let hoveredTaskTab=null;
    const taskTabSelector='[data-preview-tab-id="blob-task"],[data-preview-tab-id="preview:blob-task"]';
    document.addEventListener('pointerover',event=>{
     if(!enabled||pane?.hidden)return;
     const tab=event.target?.closest?.(taskTabSelector);
     if(!tab||tab===hoveredTaskTab)return;
     hoveredTaskTab=tab;
     clearTimeout(taskPeekDwell);
     taskPeekDwell=setTimeout(()=>{
      taskPeekDwell=0;
      if(!hoveredTaskTab||!enabled||pane?.hidden)return;
      if(location.protocol==='papers-backpack:'&&root.ProximaWorkspaces?.request){
       void root.ProximaWorkspaces.request('papers:project:proxima-timer-peek').catch(()=>{});
      }
     },220);
    });
    document.addEventListener('pointerout',event=>{
     if(!hoveredTaskTab)return;
     const next=event.relatedTarget?.closest?.(taskTabSelector);
     if(next!==hoveredTaskTab){hoveredTaskTab=null;clearTimeout(taskPeekDwell);taskPeekDwell=0;}
    });
    document.addEventListener('pointerdown',()=>{clearTimeout(taskPeekDwell);taskPeekDwell=0;},true);
    panel=document.createElement('div');panel.className='blob-native-files';panel.hidden=true;document.body.append(panel);taskPanel=document.createElement('div');taskPanel.className='blob-native-task';taskPanel.hidden=true;document.body.append(taskPanel);
    const host={fileCapability:(op,detail)=>root.ProximaWorkspaces.call(op,op==='pane-transfer-overlay'?{...detail,local:!externalDrag}:detail),onPaneLayout:cb=>{listeners.add(cb);return()=>listeners.delete(cb);},
     windowCandidates:detail=>root.ProximaWorkspaces.request('papers:project:window-candidates',detail),
     bindWindowCandidate:candidateId=>root.ProximaWorkspaces.request('papers:project:window-bind-candidate',{candidateId}),
     copyText:text=>root.ProximaWorkspaces.request('papers:project:copy-text',{text}),
     openNewSurface:(url,detail)=>root.ProximaWorkspaces.request('papers:project:open-new-surface',{url,...detail})};
    controller=installCoordinatedWindowSlices({document,host,root:{element:viewport,replaceNativeTabs(){},restoreWindows(){throw Error('Update Papers to use template splits.');}},
     panels:[Object.assign(taskTab,{panel:{element:taskPanel}}),Object.assign(goTab,{panel:{element:panel}})],onStatus:status,rootBoundary:true,onTemplatePick:pickTemplates,nativeTabPresentation:tab=>/^AppFlowy(?:$| ·)/i.test(tab.title||'')?{...tab,title:'Flow',icon:new URL('./template-icons/flow.png',location.href).href}:tab,
     onDragState:active=>{if(!active)finishDrag();},
     onOuterEdge:rect=>{if(!enabled||node.hidden)return;const border=node.getBoundingClientRect().width-viewport.getBoundingClientRect().width;const width=Math.round(rect.width+border);if(Math.abs(node.getBoundingClientRect().width-width)>1){node.classList.remove('blob-pane-full');node.style.width=width+'px';try{localStorage.setItem('proxima.blobPane.width',String(width));localStorage.removeItem('proxima.blobPane.full');}catch{}}},
     headerActions:tools=>{const close=document.createElement('button');close.type='button';close.innerHTML='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 5 7 7-7 7m7-14 7 7-7 7"/></svg>';close.removeAttribute('title');close.setAttribute('aria-label','Collapse blob workspace');close.addEventListener('pointerenter',()=>{clearTimeout(quickSwitchDwell);quickSwitchDwell=setTimeout(()=>{quickSwitchDwell=0;openQuickSwitch(close);},220);});close.addEventListener('pointerleave',()=>{clearTimeout(quickSwitchDwell);quickSwitchDwell=0;scheduleQuickSwitchClose();});close.onclick=()=>{closeQuickSwitch();root.ProximaBlobWorkspaces.close();};tools.append(close);},
     onSelection:tabId=>{if(String(tabId||'').startsWith('preview:blob-file-'))return;dispatchEvent(new CustomEvent('proxima:blob-template-selected',{detail:{kind:tabId==='preview:blob-task'?'task':tabId==='preview:blob-files'?'as-you-go':'appflowy',coordinated:true}}));}});
    new MutationObserver(()=>{if(!enabled)return;viewport.hidden=node.hidden;syncOverlay();controller.refresh();}).observe(node,{attributes:true,attributeFilter:['hidden']});
    await controller.restore();
   })().catch(error=>{loading=null;throw error;});
   await loading;
  }
  viewport.hidden=false;node.classList.add('blob-shared-layout');node.parts.status.textContent='';node.parts.status.hidden=true;syncOverlay();controller.refresh();
  // A new iframe must start in a presented panel; Chromium can otherwise leave it blank.
  if(entry&&!panel.querySelector('iframe'))await controller.selectPanel('blob-files');return true;
 }
 function disable(){closeQuickSwitch();enabled=false;if(viewport)viewport.hidden=true;if(panel)panel.hidden=true;if(taskPanel)taskPanel.hidden=true;controller?.setOverlay(true);controller?.refresh();pane?.classList.remove('blob-shared-layout');}
 root.ProximaBlobLayout=Object.freeze({ensure,disable,syncOverlay,active:()=>enabled&&!!controller,panel:()=>panel,taskPanel:()=>taskPanel,setTaskName(name){taskTab.name=name||'Task';controller?.refresh();},selectTask:()=>controller.selectPanel('blob-task'),
  setPendingSyncDevices(devices){const name='Go'+devices.map(d=>' '+(d.kind==='phone'?'📱':'💻')+'*').join('');if(goTab.name!==name){goTab.name=name;controller?.refresh();}},
  accept:reply=>{if(reply?.snapshot)controller?.acceptSnapshot(reply.snapshot);},selectFiles:()=>controller.selectPanel('blob-files'),
  async pinPreview(item){
    if(!enabled||!controller)throw Error('The workspace tab groups are not ready.');
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(item.path.replace(/\\/g,'/')));
    const id='blob-file-'+Array.from(new Uint8Array(digest)).map(n=>n.toString(16).padStart(2,'0')).join('').slice(0,24);
    await controller.pinPreview({id,path:item.path,name:item.name});return {ok:true};
  }});
 const style=document.createElement('style');style.textContent=`
 .blob-shared-layout,.blob-native-files,.window-slices-region{--surface-raised:var(--panel,#242b33);--surface-soft:#2c343f;--surface:#343f4b;--border-strong:#536272;--border-subtle:#53627280;--text:#e6e9ef;--text-muted:#a6b0bd;--accent:#a8c98d;color:var(--text);font:12px system-ui}
 .blob-layout-dragging .blob-native-files iframe{pointer-events:none}
 .blob-native-viewport{position:absolute;inset:0;pointer-events:none}.blob-native-viewport[hidden]{display:none}
 .blob-native-task{position:fixed;z-index:1101;box-sizing:border-box;background:var(--panel,#242b33);overflow:hidden;pointer-events:auto}.blob-native-task[hidden]{display:none!important}
 .blob-native-files{position:fixed;z-index:1101;box-sizing:border-box;background:var(--panel,#242b33);overflow:hidden}
 .blob-native-files[hidden]{display:none!important}.blob-native-files iframe{display:block;width:100%;height:100%;border:0}
 .blob-shared-layout>div{position:relative;padding:0}.blob-shared-layout>header{display:none!important}
 .blob-template-picker{position:fixed;z-index:100100;display:grid;gap:2px;padding:5px;background:#242b33;border:1px solid #536272;border-radius:6px;box-shadow:0 5px 20px #0008;color:#e6e9ef}
 .blob-template-picker button{padding:7px 12px;border:0;background:transparent;color:inherit;text-align:left;font:12px system-ui}.blob-template-picker button:hover{background:#ffffff18}
 .blob-quickswitch-popover{position:fixed;z-index:100100;width:min(300px,calc(100vw - 24px));max-height:min(440px,65vh);display:flex;flex-direction:column;background:var(--panel,#242b33);border:1px solid #536272;border-radius:7px;box-shadow:0 10px 28px #0009;color:#e6e9ef;overflow:hidden}
 .blob-quickswitch-popover .calendar-live-blobs{flex:0 1 auto;max-height:min(440px,65vh)}
 .blob-shared-layout .full-appflowy-surface{pointer-events:none}
 .blob-shared-layout .blob-workspace-loading{z-index:1200}
 .blob-layout-task{font:11px system-ui!important;padding:3px 8px!important;border:1px solid #536272!important;border-radius:5px!important;background:transparent;color:#e6e9ef;cursor:pointer;width:auto!important}
 `;document.head.append(style);
})(globalThis);
