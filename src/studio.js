// Session controls, breeding, and inspection. No MIDI on initial render.
const session={weights:{},donors:{},history:[],stars:[],branch:0,tab:'synth'};
const selectedKeys=()=>[...(state.parentSelected?['P']:[]),...state.selectedChildIndices.map(i=>'C'+(i+1))];
const preservedRoles=()=>Array.from(document.querySelectorAll('#roles :checked'),x=>x.value);
function generationSettings(){
  return {seed:Number(el('seed').value)>>>0,diversity:+el('diversity').value/100,
    guidance:+el('guidance').value/100,explore:el('explore').checked,
    shape:resolveShape(el('shape').value,state.machineKey)};
}
function rollSeed(){el('seed').value=Math.floor(Math.random()*4294967296)}
function mixSelection(candidates,defs){
  const keys=selectedKeys();
  const donors=Object.fromEntries(Object.entries(session.donors).map(([k,v])=>[k,keys.indexOf(v)]));
  return breed(candidates,defs,{...generationSettings(),mode:el('mode').value,
    weights:keys.map(k=>session.weights[k]??50),donors});
}
function renderMix(){
  const keys=selectedKeys(), box=el('weights'), pad=el('morph');
  if(!keys.length){session.weights={};session.donors={};}
  for(const name in session.donors) if(!keys.includes(session.donors[name]))delete session.donors[name];
  el('mixBtn').disabled=keys.length<2;
  if(keys.length<2) el('mixer').hidden=true;
  if(el('mixer').hidden) return;
  box.replaceChildren(); pad.replaceChildren(); el('donors').replaceChildren();
  const controls=keys.map(k=>{
    const row=document.createElement('label');
    row.innerHTML='<span>'+k+'</span><input type="range"><output></output>';
    const r=row.children[1];r.value=session.weights[k]??50;
    r.oninput=()=>{session.weights[k]=+r.value;refresh()};
    box.append(row);return row;
  });
  function refresh(){
    const total=keys.reduce((sum,k)=>sum+(session.weights[k]??50),0);
    controls.forEach((row,i)=>{
      const w=session.weights[keys[i]]??50;
      row.children[1].value=w;
      row.lastChild.textContent=Math.round(100*(total?w/total:1/keys.length))+'%';
    });
  }
  refresh();
  for(const name of ['synth','filter','amp','fx','LFO1','LFO2','LFO3']){
    const select=document.createElement('select');select.title='Force source for '+name;
    select.add(new Option(name+' · Auto',''));
    keys.forEach(k=>select.add(new Option(name+' · '+k,k)));
    select.value=keys.includes(session.donors[name])?session.donors[name]:'';
    select.onchange=()=>session.donors[name]=select.value;
    el('donors').append(select);
  }
  const points=keys.map((k,i)=>{
    const angle=Math.PI+2*Math.PI*i/keys.length;
    const x=.5+.4*Math.cos(angle),y=.5+.4*Math.sin(angle);
    const tag=document.createElement('span');tag.textContent=k;
    tag.style.left=100*x+'%';tag.style.top=100*y+'%';pad.append(tag);
    return {x,y};
  });
  const dot=document.createElement('b');pad.append(dot);
  pad.onpointerdown=e=>{pad.setPointerCapture(e.pointerId);move(e)};
  pad.onpointermove=e=>{if(pad.hasPointerCapture(e.pointerId))move(e)};
  function move(e){
    const rect=pad.getBoundingClientRect(),x=limit((e.clientX-rect.left)/rect.width),y=limit((e.clientY-rect.top)/rect.height);
    dot.style.left=x*100+'%';dot.style.top=y*100+'%';
    const raw=points.map(p=>1/Math.max(.0001,(x-p.x)**2+(y-p.y)**2));
    keys.forEach((k,i)=>session.weights[k]=Math.round(100*(keys.length===2?(i?1:-1)*(limit((x-.1)/.8)-.5)+.5:raw[i]/Math.max(...raw))));
    refresh();
    if(el('live').checked) sendChanges(computeNextParentPatch(),false);
  }
}
function studioSnapshot(){
  const controls={};
  for(const id of ['shape','mode','diversity','guidance','seed','mutationSlider','explore','fixed']){
    const c=el(id);controls[id]=c.type==='checkbox'?c.checked:c.value;
  }
  return structuredClone({controls,weights:session.weights,donors:session.donors,branch:session.branch,
    xyTimbre:state.xyTimbre,xyEnv:state.xyEnv,locks:currentLockFlags(),customCcMap:state.customCcMap,customModNames:state.customModNames});
}
function restoreStudio(data){
  if(!data)return;
  const {controls,weights,donors,branch,xyTimbre,xyEnv,locks,customCcMap,customModNames}=structuredClone(data);
  Object.assign(session,{weights,donors,branch});
  const {preserve,...flags}=locks;Object.assign(state,flags,{xyTimbre,xyEnv,customCcMap,customModNames});
  document.querySelectorAll('#roles input').forEach(c=>c.checked=preserve.includes(c.value));
  for(const [id,v] of Object.entries(controls)){
    const c=el(id);if(c.type==='checkbox')c.checked=v;else c.value=v;
    c.dispatchEvent(new Event('input'));
  }
  syncXyVisuals('env');syncXyVisuals('timbre');labelPads();
}
function rememberGeneration(){
  const prev=session.branch, id=++session.counter;
  session.branch=id;
  session.history.push(captureSnapshot());
  // el('historyList').add(new Option('#'+id+' ← '+(prev||'root')+' · '+el('seed').value,id));
  el('historyList').add(new Option('#'+id+' · '+el('seed').value,id));
  if(session.history.length>32){session.history.shift();el('historyList').remove(1)}
}
function envelope(patch,ids){
  const [a,d,s,r]=ids.map(id=>limit((patch['cc_'+id]??0)/127));
  return [[0,39],[3+26*a,2],[34+26*d,38-34*s],[68,38-34*s],[72+26*r,39]];
}
function signature(patch,defs){
  const node=document.createElement('div');node.className='signature';
  node.innerHTML='<svg viewBox="0 0 100 42" preserveAspectRatio="none">'+
    Object.values(DN2Profile.envelopes).map(ids=>'<polyline points="'+envelope(patch,ids).join(' ')+'"/>').join('')+'</svg>';
  const dots=document.createElement('div');
  for(let i=1;i<=3;i++){
    const group=defs.filter(p=>p.group==='lfo'&&getLfoNumber(p)===i);
    const read=n=>patch[group.find(p=>p.name.endsWith(n))?.id];
    const dot=document.createElement('i');
    dot.className=!read('Destination')?'':read('Speed')!==64&&read('Depth')!==64?'lit':'dim';
    dots.append(dot);
  }
  const distance=defs.reduce((sum,p)=>sum+Math.abs(patch[p.id]-state.parentPatch[p.id])/Math.max(1,p.ccMax-p.ccMin),0)/defs.length;
  node.title='AMP · mint / FLTR · blue / LFO 1–3 · estimated / Δ '+Math.round(distance*100)+'%';
  node.style.setProperty('--distance',limit(distance*3)*100+'%');
  node.append(dots);return node;
}
function updateSignatures(){
  sortGrid();
  const defs=currentParamDefs();
  document.querySelectorAll('#patchGrid .signature').forEach((n,i)=>{
    if(state.activeIndex<0||state.activeIndex===i)n.replaceWith(signature(state.cloud[i],defs));
  });
}
function drawEnvelopes(){
  labelPads();
  const patch=currentActivePatch(), host=el('curves');
  host.replaceChildren();
  for(const [name,ids] of Object.entries(DN2Profile.envelopes)){
    const box=document.createElement('div');host.append(box);
    box.innerHTML=name+'<svg viewBox="0 0 100 42"></svg>';
    const svg=box.lastChild;
    function draw(){
      const pts=envelope(patch,ids);
      svg.innerHTML='<polyline points="'+pts.join(' ')+'"/>'+pts.slice(1).map(([x,y],i)=>'<circle data-point="'+i+'" cx="'+x+'" cy="'+y+'" r="3"/>').join('');
    }
    let drag=null;
    svg.onpointerdown=e=>{
      if(!e.target.hasAttribute('data-point'))return;
      drag=+e.target.dataset.point;svg.setPointerCapture(e.pointerId);pushUndoSnapshot();
    };
    svg.onpointermove=e=>{
      if(drag===null||!svg.hasPointerCapture(e.pointerId))return;
      const rect=svg.getBoundingClientRect(),x=100*(e.clientX-rect.left)/rect.width,y=42*(e.clientY-rect.top)/rect.height;
      const v=drag===2?(38-y)/34:(x-[3,34,0,72][drag])/26;
      const card=document.querySelector('[data-pid="cc_'+ids[drag]+'"]');
      card.setParam(Math.round(limit(v)*127),false);draw();
    };
    svg.onlostpointercapture=()=>drag=null;draw();
  }
}
function wireEditor(item,range,num,def,patch){
  const {neutral,family,discrete}=DN2Profile.describe(def);
  const parent=state.parentPatch[def.id]??def.default;
  item.dataset.pid=def.id;item.dataset.family=family;
  const min=+range.min,max=+range.max;
  Object.assign(num,{min,max,value:range.value,title:'Enter to apply · Esc to cancel'});
  [range,num].forEach(c=>c.setAttribute('aria-label',def.name));
  const track=document.createElement('div');track.className='track';
  range.before(track);track.append(range);
  function marker(v,kind){
    const mark=document.createElement('i');mark.className=kind;
    mark.style.left='calc(4px + (100% - 8px) * '+((v-min)/(max-min))+')';track.append(mark);
  }
  if(neutral!=null)marker(neutral,'neutral');
  if(state.activeIndex>=0)marker(parent,'original');
  const reset=document.createElement('button');reset.textContent='↶';reset.title='Restore parent · '+parent;
  if(state.activeIndex>=0)num.after(reset);
  if(/destination/i.test(def.name)){
    const list=document.createElement('datalist');
    list.id='choices_'+def.id;
    for(let i=min;i<=max;i++)list.append(new Option(i===0?'Off':'Destination '+i,String(i)));
    num.setAttribute('list',list.id);item.append(list);
  }
  let chooser;
  if(discrete&&max-min<=24){
    chooser=document.createElement('select');chooser.setAttribute('aria-label',def.name+' choice');
    for(let i=min;i<=max;i++)chooser.add(new Option(max===1?(i?'On':'Off'):String(i),i));
    chooser.value=range.value;track.replaceWith(chooser);
    chooser.onchange=()=>commit(+chooser.value);
  }
  function markChange(){
    item.classList.toggle('different',state.activeIndex>=0 && +range.value!==parent);
  }
  markChange();
  item.setParam=(v,redraw=true)=>{
    const value=quantize(v,def);
    range.value=num.value=value;if(chooser)chooser.value=value;
    markChange();
    if(value===patch[def.id])return;
    patch[def.id]=value;midi.sendParamValue(def,value);
    if(redraw)drawEnvelopes();
    updateSignatures();
    filterCard(item);
  };
  function commit(value){
    if(quantize(value,def)!==patch[def.id])pushUndoSnapshot();
    item.setParam(value);
  }
  reset.onclick=()=>commit(parent);
  num.onfocus=()=>num.select();
  num.onblur=()=>commit(Number.isFinite(num.valueAsNumber)?num.valueAsNumber:+range.value);
  num.onkeydown=e=>{
    if(e.key==='Escape')num.value=range.value;
    if(['Escape','Enter'].includes(e.key))num.blur();
  };
  range.oninput=()=>item.setParam(+range.value);
  range.onkeydown=e=>{if(!e.repeat&&e.key.startsWith('Arrow'))pushUndoSnapshot()};
  range.title='Double click · default '+def.default+' / Shift + drag · fine';
  for(const c of [range,chooser].filter(Boolean)) c.ondblclick=()=>commit(def.default??min);
  range.onpointerdown=e=>{
    pushUndoSnapshot();
    if(!e.shiftKey)return;
    e.preventDefault();range.setPointerCapture(e.pointerId);
    const x=e.clientX,start=+range.value;
    range.onpointermove=ev=>{if(range.hasPointerCapture(ev.pointerId))item.setParam(start+(ev.clientX-x)/6)};
    range.onlostpointercapture=()=>range.onpointermove=null;
  };
  filterCard(item);
}
function filterCard(item){
  const search=el('findParam').value.toLowerCase().trim();
  const match=search?item.querySelector('.param-name').title.toLowerCase().includes(search)||item.dataset.pid.includes(search):session.tab===item.dataset.family;
  item.hidden=!match||(el('changed').checked&&!item.classList.contains('different'));
}
function filterStudio(){
  document.querySelectorAll('.param-item').forEach(filterCard);
  document.querySelectorAll('#tabs button').forEach(b=>b.classList.toggle('chosen',b.value===session.tab));
  el('inspectorContainer').scrollTop=0;
}
function labelPads(){
  const drum=shapes[el('shape').value]?.perc && ['fm_drum','wavetone'].includes(state.machineKey);
  for(const [side,text] of Object.entries(drum?{left:'Body',right:'Noise',top:'Crack',bottom:'Soft'}:
    {left:'Dark',right:'Bright',top:'Dirty',bottom:'Clean'}))
    document.querySelector('#xyTimbrePad .'+side).textContent=text;
  el('shapeOut').disabled=!shapes[el('shape').value];
}

let lastLive = -Infinity, previousLive = null;
function sendChanges(next, edit, force = false) {
  const now = performance.now();
  if (!force && now - lastLive < 80) return;
  const active = currentActivePatch();
  const base = edit ? active : (previousLive ?? {});
  for (const p of currentParamDefs()) {
    if (next[p.id] !== base[p.id]) midi.sendParamValue(p, next[p.id]);
  }
  if (!edit) previousLive = { ...next };
  lastLive = now;
  if (edit) {
    Object.assign(active, next);
    renderInspector();
    updateSignatures();
  }
}

let liveBase = null;
function liveXY(force = false) {
  if (!el("live").checked) return;
  if (!liveBase) {
    pushUndoSnapshot();
    liveBase = { ...currentActivePatch() };
    lastLive = -Infinity;
  }
  const settings = {
    ...generationSettings(),
    shape: null,
    diversity: 0,
    explore: false,
    mutationAmount: state.mutationAmount,
    xyTimbre: state.xyTimbre,
    xyEnv: state.xyEnv,
    lockFlags: currentLockFlags()
  };
  sendChanges(generateCloud16(liveBase, currentParamDefs(), settings)[0], true, force);
}

function endLiveXY() {
  if (!liveBase) return;
  if (el("live").checked) {
    liveXY(true);
  }
  liveBase = null;
  lastLive = -Infinity;
}

function initStudio(){
  session.counter=0;
  initLab();
  el('sort').title="Sort order for the grid tiles";
  el('star').title='Temporary session keep (not persisted across reload; save to bank to keep permanently)';
  el('shape').title='Soft target profiles (gentle pull, not hard presets - combine with Guidance and X/Y)';
  el('changed').title='Show only parameters modified relative to the parent/baseline';
  el('mode').title = 'Hybrid: weighted continuous + family discrete · Blend: continuous + top-weight discrete · Crossover: section donors';
  el('explore').title = 'Rows: subtle · timbre · structure · experimental';
  el('live').title = 'Live XY: edits active patch during drag; Morph previews mix over MIDI';
  if (el('diversity')) el('diversity').parentElement.title = 'Random spread and discrete change rate';
  if (el('guidance')) el('guidance').parentElement.title = 'Pull toward archetype targets and X/Y axes';
  if (el('mutationSlider')) el('mutationSlider').parentElement.title = 'Overall mutation depth relative to the new parent';

  el('sort').onchange=sortGrid;
  el('groupLocksContainer').after(el('mixer'));
  el('explore').title='Rows: subtle · timbre · structure · experimental';
  el('live').title='XY edits the active patch. Morph previews the mix over MIDI.';
  el('mixBtn').title='Select at least two candidates using +';
  el('morph').onlostpointercapture=()=>{
    if(previousLive){midi.sendPatch(currentActivePatch(),currentParamDefs(),{machineTypeNrpn:currentMachineNrpn()});previousLive=null}
  };
  Object.keys(shapes).forEach(name=>el('shape').add(new Option(name,name)));
  el('shape').onchange=labelPads;labelPads();
  el('shapeOut').onclick=()=>{
    const name=el('shape').value;
    triggerBlobDownload(name+'.json',new Blob([JSON.stringify({name,...shapes[name]},null,2)],{type:'application/json'}));
  };
  el('shapeIn').onclick=()=>{
    const f=document.createElement('input');f.type='file';f.accept='.json';
    f.onchange=async()=>{
      try{
        const file=f.files[0];if(!file||file.size>65536)throw Error();
        const data=JSON.parse(await file.text());
        if(typeof data.name!=='string'||!data.name.trim()||data.name.length>42||!data.common)throw Error();
        const obj={perc:data.perc===true};
        for(const key of ['common','fm_drum','fm_tone','swarmer','wavetone']){
          const defs=getActiveParameterDefs(key==='common'?'fm_tone':key);
          obj[key]={};
          for(const [id,v] of Object.entries(data[key]??{})){
            const p=defs.find(d=>d.id===id);
            if(!p||!Number.isFinite(v)||v<p.ccMin||v>p.ccMax||(key==='common'&&p.group==='synth'))throw Error();
            obj[key][id]=v;
          }
        }
        let name=data.name.trim();while(shapes[name]||name==='Free')name+=' +';
        shapes[name]=obj;el('shape').add(new Option(name,name));el('shape').value=name;labelPads();
      }catch{logMsg('Invalid archetype. Export a built-in shape as a template.')}
    };f.click();
  };



  const roleMeta = {
    envelope: {
      label: 'ADSRs',
      title: 'Locks ADSR and Env Depth for both Amp and Filter'
    },
    rhythm: {
      label: 'Rhythm',
      title: 'Locks rhythmic parameters like LFOs speed (and synth sweep times where present)'
    },
    timbre: {
      label: 'Timbre',
      title: "Locks SYN and FLTR parameters"
    }
  };

  for (const role of ['envelope', 'rhythm', 'timbre']) {
    const meta = roleMeta[role] || { label: role, title: '' };
    const label = document.createElement('label');
    label.title = meta.title;

    const input = document.createElement('input');
    input.type = 'checkbox';
    input.value = role;
    input.title = meta.title;

    label.append(input, ' ', meta.label);
    label.onchange = renderInspector;
    el('roles').append(label);
  }





  for(const group of ['synth','filter','amp','fx','LFO1','LFO2','LFO3']){
    const b=document.createElement('button');b.value=group;b.textContent=group.toUpperCase();
    b.onclick=()=>{session.tab=group;el('findParam').value='';filterStudio()};
    el('tabs').append(b);
  }
  el('findParam').oninput=el('changed').onchange=filterStudio;filterStudio();
  for(const id of ['diversity','guidance'])el(id).oninput=e=>e.target.nextElementSibling.value=e.target.value+'%';
  el('dice').onclick=rollSeed;
  el('seed').onchange=()=>{el('seed').value=+el('seed').value>>>0;el('fixed').checked=true};
  el('mixBtn').onclick=()=>{el('mixer').hidden=!el('mixer').hidden;renderMix()};
  el('historyList').onchange=e=>{
    if(!e.target.value)return;
    const snap=session.history[e.target.selectedIndex-1];pushUndoSnapshot();applySnapshot(snap);e.target.value='';
  };
  el('star').onclick=()=>{
    const index=session.stars.push({machine:state.machineKey,patch:{...currentActivePatch()},map:JSON.stringify(state.customCcMap)})-1;
    el('shelf').add(new Option('★ '+(index+1)+' · '+getActiveTargetName()+' / '+state.machineKey,index));
    logMsg('Kept in this session. Recall replaces the active slot.');
  };
  el('shelf').onchange=e=>{
    if(!e.target.value)return;
    const saved=session.stars[+e.target.value];e.target.value='';
    if(saved.machine!==state.machineKey||saved.machine==='custom_cc'&&saved.map!==JSON.stringify(state.customCcMap))return logMsg('Select the original machine and CC map first.');
    pushUndoSnapshot();Object.assign(currentActivePatch(),saved.patch);renderInspector();renderGrid();
    midi.sendPatch(currentActivePatch(),currentParamDefs(),{machineTypeNrpn:currentMachineNrpn()});
  };
}
new ResizeObserver(()=>document.documentElement.style.setProperty("--bar",document.querySelector(".topbar").getBoundingClientRect().bottom+18+"px")).observe(document.querySelector(".topbar"));
function sortGrid(){
  const mode=el('sort').value,defs=currentParamDefs();
  const score=p=>mode==='Duration'?p.cc_86+p.cc_88:mode==='Brightness'?p.cc_16:
    defs.reduce((s,d)=>s+Math.abs(p[d.id]-state.parentPatch[d.id])/Math.max(1,d.ccMax-d.ccMin),0);
  const tiles=Array.from(el('patchGrid').children);
  const order=state.cloud.map((p,i)=>({i,value:score(p)})).sort((a,b)=>a.value-b.value);
  order.forEach(({i},n)=>tiles[i].style.order=mode?n:i);
}

// Measurements are local. Only a user-started run opens a stream and plays notes.
function initLab(){
  const dialog=el('lab'), status=el('labInfo'), input=el('audioIn');
  let running=false,cancel=false;
  const closeStream=s=>s?.getTracks().forEach(t=>t.stop());
  const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  el('labBtn').onclick=()=>dialog.showModal();
  function stop(){
    if(!running)return dialog.close();
    cancel=true;midi.releaseAllGateNotes();status.textContent='Stopping…';
  }
  dialog.oncancel=e=>{e.preventDefault();stop()};
  el('stopLab').onclick=stop;
  window.addEventListener('blur',()=>{if(running)stop()});
  el('inputs').onclick=async()=>{
    let access;
    try{
      access=await navigator.mediaDevices.getUserMedia({audio:true});
      input.replaceChildren(new Option('Choose input',''));
      for(const d of await navigator.mediaDevices.enumerateDevices()){
        if(d.kind==='audioinput')input.add(new Option(d.label||'Audio input',d.deviceId));
      }
      el('measure').disabled=true;status.textContent='Select an input and check the MIDI output.';
    }catch(error){status.textContent=error.message}finally{closeStream(access)}
  };
  input.onchange=()=>el('measure').disabled=!input.value;
  el('measure').onclick=async()=>{
    const port=midi.getSelectedOutput();
    if(!port||!input.value){status.textContent='Select MIDI output and audio input first.';return}
    const defs=currentParamDefs(),opts={machineTypeNrpn:currentMachineNrpn()};
    const rows=[];
    let stream,ctx,played=false;
    running=true;cancel=false;
    el('measure').disabled=el('inputs').disabled=input.disabled=true;
    el('stopLab').textContent='Stop';
    try{
      ctx=new AudioContext();await ctx.resume();
      stream=await navigator.mediaDevices.getUserMedia({audio:{deviceId:{exact:input.value},autoGainControl:false,noiseSuppression:false,echoCancellation:false}});
      const analyser=ctx.createAnalyser();analyser.fftSize=2048;analyser.smoothingTimeConstant=0;
      const source=ctx.createMediaStreamSource(stream);source.connect(analyser);
      const time=new Float32Array(analyser.fftSize),bins=new Float32Array(analyser.frequencyBinCount);
      for(const [index,patch] of state.cloud.entries()){
        if(cancel||midi.getSelectedOutput()!==port)break;
        status.textContent='Measuring '+(index+1)+' / 16 · '+port.name;
        midi.sendPatch(patch,defs,opts);played=true;await sleep(300);
        if(cancel||midi.getSelectedOutput()!==port)break;
        midi.gateOnNotes([60],90,0);
        const start=performance.now(),frames=[];
        let released=false;
        while(!cancel&&performance.now()-start<1500){
          const ms=Math.round(performance.now()-start);
          if(ms>=300&&!released){midi.releaseAllGateNotes();released=true}
          analyser.getFloatTimeDomainData(time);analyser.getFloatFrequencyData(bins);
          let power=0,moment=0;
          bins.forEach((db,i)=>{const a=10**(db/10);power+=a;moment+=a*i});
          const rms=Math.sqrt(time.reduce((sum,v)=>sum+v*v,0)/time.length);
          frames.push({ms,rms,centroidHz:power?moment/power*ctx.sampleRate/analyser.fftSize:0});
          await sleep(20);
        }
        midi.releaseAllGateNotes();
        if(cancel)break;
        const peak=Math.max(...frames.map(f=>f.rms),0);
        rows.push({child:index+1,patch,peakRms:peak,quiet:peak<.001,
          lastAboveThresholdMs:frames.filter(f=>f.rms>Math.max(.001,peak*.05)).at(-1)?.ms??0,frames});
      }
      if(rows.length)triggerBlobDownload('DN2-measurements.json',new Blob([JSON.stringify({
        machine:state.machineKey,seed:el('seed').value,note:60,velocity:90,gateMs:300,rows
      })],{type:'application/json'}));
      status.textContent=rows.length+' / 16 measured · '+rows.filter(r=>r.quiet).length+' below −60 dBFS.';
    }catch(error){status.textContent=error.message}
    finally{
      midi.releaseAllGateNotes();closeStream(stream);ctx?.close();
      if(played&&midi.getSelectedOutput()===port)midi.sendPatch(currentActivePatch(),defs,opts);
      running=false;el('measure').disabled=el('inputs').disabled=input.disabled=false;
      el('stopLab').textContent='Close';
    }
  };
}
