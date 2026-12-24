/* Blob pane controls (creator, 2026-10-20):
 * - the pane's left edge drags to resize it; the width is remembered on this device;
 * - inline fullscreen: the pane fills the whole page (F or Shift+Tab, double-click the edge, or
 *   drag the edge to the far left); remembered too, and dragging the edge back leaves it;
 * - Tab on the timeline (not while typing) collapses the open blob pane, and Tab again
 *   reopens the blob pane last visited.
 * Works on the pane blob-workspaces.js builds; does not change how panes open or close. */
(function(root){
 'use strict';
 const WIDTH_KEY='proxima.blobPane.width',FULL_KEY='proxima.blobPane.full',LAST_KEY='proxima.blobPane.last';
 const MIN=320,EDGE=8,SNAP=48;
 const coarse=()=>matchMedia('(pointer:coarse)').matches;
 const projectPage=()=>document.documentElement.classList.contains('blob-project-page');
 const pane=()=>document.querySelector('.blob-workspace-pane');
 const read=key=>{try{return localStorage.getItem(key);}catch{return null;}};
 const write=(key,value)=>{try{if(value==null)localStorage.removeItem(key);else localStorage.setItem(key,String(value));}catch{}};
 let lastBlob=read(LAST_KEY),handle=null,scheduled=false;

 const maxWidth=()=>Math.max(MIN,innerWidth-24);
 const savedWidth=()=>{const v=Number(read(WIDTH_KEY));return Number.isFinite(v)&&v>=MIN?v:null;};
 const isFull=(node=pane())=>!!node&&node.classList.contains('blob-pane-full');
 function setFull(full,node=pane()){
  if(!node)return;
  node.classList.toggle('blob-pane-full',full);write(FULL_KEY,full?'1':null);schedule();
 }
 function applySaved(node=pane()){
  if(!node||coarse()||projectPage())return;
  const width=savedWidth();if(width)node.style.width=Math.min(width,maxWidth())+'px';
  node.classList.toggle('blob-pane-full',read(FULL_KEY)==='1');
 }
 // The grab strip sits just outside the pane's left edge, so a program window docked over
 // the pane's body never covers it.
 function placeHandle(){
  scheduled=false;const node=pane();
  if(!handle)return;
  if(!node||node.hidden||coarse()||projectPage()){handle.hidden=true;return;}
  const r=node.getBoundingClientRect();
  Object.assign(handle.style,{left:Math.max(0,Math.round(r.left-EDGE/2))+'px',top:Math.round(r.top)+'px',height:Math.round(r.height)+'px'});
  handle.title=isFull(node)?'Drag to narrow · double-click to leave fullscreen':'Drag to resize · double-click for fullscreen';
  handle.hidden=false;
 }
 const schedule=()=>{if(scheduled)return;scheduled=true;requestAnimationFrame(placeHandle);};
 function buildHandle(){
  if(handle)return;
  handle=document.createElement('div');handle.className='blob-pane-resize';handle.hidden=true;
  handle.setAttribute('role','separator');handle.setAttribute('aria-orientation','vertical');handle.setAttribute('aria-label','Resize blob contents');
  handle.addEventListener('pointerdown',event=>{
   const node=pane();if(!node||event.button!==0)return;
   event.preventDefault();try{handle.setPointerCapture(event.pointerId);}catch{}document.documentElement.classList.add('blob-pane-resizing');
   const right=innerWidth-node.getBoundingClientRect().right,startX=event.clientX;let moved=false;
   const move=e=>{
    if(!moved&&Math.abs(e.clientX-startX)<3)return;moved=true;
    // Dragging all the way left is fullscreen; anywhere else is a width.
    if(e.clientX<SNAP){node.classList.add('blob-pane-full');schedule();return;}
    node.classList.remove('blob-pane-full');
    node.style.width=Math.round(Math.min(maxWidth(),Math.max(MIN,innerWidth-right-e.clientX)))+'px';schedule();
   };
   const end=()=>{handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',end);handle.removeEventListener('pointercancel',end);
    document.documentElement.classList.remove('blob-pane-resizing');if(!moved)return;
    if(isFull(node))write(FULL_KEY,'1');else{write(FULL_KEY,null);write(WIDTH_KEY,Math.round(node.getBoundingClientRect().width));}};
   handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',end);handle.addEventListener('pointercancel',end);
  });
  handle.addEventListener('dblclick',()=>setFull(!isFull()));
  document.body.append(handle);
 }
 function watch(node){
  if(node.__blobPaneControls)return;node.__blobPaneControls=true;
  applySaved(node);
  new ResizeObserver(schedule).observe(node);
  new MutationObserver(schedule).observe(node,{attributes:true,attributeFilter:['hidden','style','class']});
  schedule();
 }
 new MutationObserver(()=>{const node=pane();if(node)watch(node);}).observe(document.body,{childList:true});
 addEventListener('resize',()=>{const node=pane();if(node&&!coarse()&&!projectPage()){const width=savedWidth();if(width)node.style.width=Math.min(width,maxWidth())+'px';}schedule();});

 // Remember which blob was opened last.
 addEventListener('proxima:blob-open',event=>{if(!event.detail?.id)return;lastBlob=event.detail.id;write(LAST_KEY,lastBlob);});
 const typing=target=>target instanceof Element&&!!target.closest('input,textarea,select,[contenteditable=""],[contenteditable=true]');
 // F with a blob pane open toggles its inline fullscreen. Capture phase on the window runs
 // before the timeline's F (Return to Live), which still applies while no pane is open.
 addEventListener('keydown',event=>{
  if(event.code!=='KeyF'||event.repeat||event.ctrlKey||event.altKey||event.metaKey||event.shiftKey)return;
  if(typing(event.target)||projectPage()||coarse()||[...document.querySelectorAll('dialog[open],[role=dialog]')].some(node=>node.getClientRects().length))return;
  const node=pane();if(!node||node.hidden)return;
  event.preventDefault();event.stopImmediatePropagation();setFull(!isFull(node));
 },true);
 function toggleBlobPane(shiftKey=false){
  lastBlob=root.ProximaBlobWorkspaces?.lastOpened?.()||lastBlob;
  const node=pane(),open=node&&!node.hidden;
  if(shiftKey){
   // Shift+Tab: inline fullscreen for the open pane (or open the last blob in fullscreen).
   if(open){setFull(!isFull(node));return true;}
   if(lastBlob&&root.ProximaBlobWorkspaces&&Store.timelineIntervals().some(x=>x.id===lastBlob)){write(FULL_KEY,'1');if(node)node.classList.add('blob-pane-full');root.ProximaBlobWorkspaces.toggle(lastBlob);return true;}
   return false;
  }
  if(open){root.ProximaBlobWorkspaces.close();return true;}
  if(lastBlob&&root.ProximaBlobWorkspaces&&Store.timelineIntervals().some(x=>x.id===lastBlob)){root.ProximaBlobWorkspaces.toggle(lastBlob);return true;}
  return false;
 }
 // Capture phase: the timeline stops Tab key events before they reach the window.
 addEventListener('keydown',event=>{
  if(event.key!=='Tab'||event.repeat||event.ctrlKey||event.altKey||event.metaKey)return;
  if(typing(event.target)||projectPage()||[...document.querySelectorAll('dialog[open],[role=dialog]')].some(node=>node.getClientRects().length))return;
  if(toggleBlobPane(event.shiftKey)){event.preventDefault();event.stopImmediatePropagation();}
 },true);
 const isMmbTabStrip=target=>{
  if(!(target instanceof Element)||projectPage())return false;
  if([...document.querySelectorAll('dialog[open],[role=dialog]')].some(node=>node.getClientRects().length))return false;
  if(target.closest('button,a,input,select,textarea,.life-progress-clock,.pane-window-tab'))return false;
  return !!target.closest('.schedule-head,.window-slice-header,.blob-workspace-pane>header');
 };
 addEventListener('mousedown',event=>{
  if(event.button!==1||!isMmbTabStrip(event.target))return;
  event.preventDefault();event.stopImmediatePropagation();
  toggleBlobPane(event.shiftKey);
 },true);
 addEventListener('auxclick',event=>{
  if(event.button!==1||!isMmbTabStrip(event.target))return;
  event.preventDefault();event.stopImmediatePropagation();
 },true);

 // Template tabs look and drag like Papers' own tab strip; their order is remembered per blob.
 const ORDER_KEY=id=>'proxima.blobPane.tabOrder.'+id;
 const tabsOf=nav=>[...nav.querySelectorAll(':scope>button')];
 const label=tab=>tab.textContent.trim();
 function applyOrder(nav){
  if(!lastBlob)return;let order;try{order=JSON.parse(read(ORDER_KEY(lastBlob))||'null');}catch{order=null;}
  if(!Array.isArray(order))return;
  const tabs=tabsOf(nav),rank=tab=>{const i=order.indexOf(label(tab));return i<0?order.length:i;};
  const sorted=[...tabs].sort((a,b)=>rank(a)-rank(b));
  if(sorted.some((tab,i)=>tab!==tabs[i]))nav.append(...sorted);
 }
 // A program template's tab carries its window the way Papers' own window tabs do, so dropping
 // it on the As you Go area (centre or an edge) attaches or splits it with Papers' pane logic.
 const WINDOW_TAB_MIME='application/x-papers-window-instance';
 const PROGRAMS={AppFlowy:{template:'appflowy',match:c=>/appflowy/i.test(c.applicationLabel||'')||/^appflowy$/i.test(c.title||'')}};
 const instances=new Map();
 async function prefetchInstance(name){
  const program=PROGRAMS[name];if(!program||!root.ProximaWorkspaces?.request)return;
  try{const listed=await root.ProximaWorkspaces.request('papers:project:window-candidates',{includeNativeIcons:false});
   const candidate=(listed?.candidates||[]).find(program.match);if(candidate?.windowInstanceId)instances.set(name,candidate.windowInstanceId);}catch{}
 }
 function enableTabDrag(nav){
  if(root.ProximaBlobLayout?.active()||nav.__blobTabDrag)return;nav.__blobTabDrag=true;
  const prepare=()=>{applyOrder(nav);for(const tab of tabsOf(nav)){tab.draggable=true;if(PROGRAMS[label(tab)])void prefetchInstance(label(tab));}};
  new MutationObserver(prepare).observe(nav,{childList:true});prepare();
  let dragged=null,droppedHere=false;
  nav.addEventListener('pointerenter',()=>{for(const tab of tabsOf(nav))if(PROGRAMS[label(tab)])void prefetchInstance(label(tab));});
  nav.addEventListener('dragstart',event=>{
   const tab=event.target.closest?.('.blob-template-tabs>button');if(!tab)return;
   dragged=tab;droppedHere=false;tab.classList.add('is-dragging');
   event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',label(tab));
   const instance=instances.get(label(tab));if(instance)event.dataTransfer.setData(WINDOW_TAB_MIME,instance);
  });
  // Inside the strip the drag reorders: swap with a neighbour once past its middle.
  nav.addEventListener('dragover',event=>{
   if(!dragged)return;event.preventDefault();event.dataTransfer.dropEffect='move';
   const tabs=tabsOf(nav),i=tabs.indexOf(dragged),prev=tabs[i-1],next=tabs[i+1];
   if(prev&&event.clientX<prev.getBoundingClientRect().left+prev.offsetWidth/2)nav.insertBefore(dragged,prev);
   else if(next&&event.clientX>next.getBoundingClientRect().left+next.offsetWidth/2)nav.insertBefore(next,dragged);
  });
  nav.addEventListener('drop',event=>{if(!dragged)return;event.preventDefault();droppedHere=true;});
  nav.addEventListener('dragend',event=>{
   const tab=dragged;dragged=null;if(!tab)return;tab.classList.remove('is-dragging');
   if(lastBlob)write(ORDER_KEY(lastBlob),JSON.stringify(tabsOf(nav).map(label)));
   // Dropped into the As you Go layout: that layout now hosts the window, so the blob dock lets go.
   const program=PROGRAMS[label(tab)];
   if(!droppedHere&&program&&event.dataTransfer.dropEffect!=='none'&&instances.has(label(tab)))
    void root.ProximaWorkspaces.call('program-window-close',{template:program.template}).catch(()=>{});
  });
 }
 new MutationObserver(()=>{const nav=pane()?.querySelector('.blob-template-tabs');if(nav)enableTabDrag(nav);}).observe(document.body,{childList:true,subtree:true});

 const style=document.createElement('style');
 style.textContent='.blob-pane-resize{position:fixed;z-index:901;width:'+EDGE+'px;cursor:ew-resize;touch-action:none}.blob-pane-resize[hidden]{display:none}.blob-pane-resize:hover,.blob-pane-resizing .blob-pane-resize{background:#a8c98d55}.blob-pane-resizing,.blob-pane-resizing *{cursor:ew-resize!important;user-select:none}.blob-pane-resizing iframe{pointer-events:none}'
  +'@media(pointer:fine){.blob-workspace-pane.blob-pane-full{left:12px;width:auto!important}}'
  // While a pane is open, the page leaves its centred 1200px column and starts at the left edge,
  // so the timeline uses the space beside the pane instead of a blank margin.
  +'@media(pointer:fine){body:has(>.blob-workspace-pane:not([hidden])) main{max-width:none;margin-inline:0}}'
  // Papers group tabs: compact rounded-top tabs on a dark strip; the open one is lifted and outlined.
  +'.blob-workspace-pane header .blob-template-tabs{gap:2px;align-items:flex-end;align-self:stretch;padding-top:4px}'
  +'.blob-workspace-pane header .blob-template-tabs button{display:flex;align-items:center;min-width:92px;max-width:180px;padding:6px 12px;font:11px system-ui;text-align:left;color:#c3ccd6;background:#ffffff08;border:1px solid transparent;border-bottom:0;border-radius:8px 8px 0 0;cursor:default;user-select:none;touch-action:none}'
  +'.blob-workspace-pane header .blob-template-tabs button:hover{background:#ffffff14;color:#e6e9ef}'
  +'.blob-workspace-pane header .blob-template-tabs button[aria-pressed=true]{background:#3a4757;color:#fff;border-color:#9ebc84;border-bottom-color:transparent}'
  +'.blob-workspace-pane header .blob-template-tabs button.is-dragging{opacity:.75;outline:1px dashed #9ebc84}';
 document.head.append(style);
 root.ProximaBlobPaneControls=Object.freeze({toggleFullscreen:()=>setFull(!isFull())});
 buildHandle();const existing=pane();if(existing)watch(existing);
})(globalThis);
