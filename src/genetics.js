// DN2 evolution engine 1.1

function createBasePatchValues(paramDefs) {
  const vals = {};
  for (const p of paramDefs) {
    const min = p.ccMin ?? 0;
    const max = p.ccMax ?? 127;
    const def = p.default ?? Math.round((min + max) / 2);
    vals[p.id] = Math.max(min, Math.min(max, Math.round(def)));
  }
  return vals;
}

function getLfoNumber(paramDef) {
  if (paramDef.lfoIndex === 1 || paramDef.lfoIndex === 2 || paramDef.lfoIndex === 3) {
    return paramDef.lfoIndex;
  }
  const m = (paramDef.name || "").match(/^LFO\s*([123])\b/i);
  if (m) return parseInt(m[1], 10);
  if (paramDef.cc >= 102 && paramDef.cc <= 109) return 1;
  if (paramDef.cc >= 111 && paramDef.cc <= 118) return 2;
  if (paramDef.nrpnMsb === 1 && paramDef.nrpnLsb >= 58 && paramDef.nrpnLsb <= 72) return 3;
  return null;
}

function getSynthPageNumber(paramDef) {
  if (paramDef.group !== "synth") return null;
  const m = (paramDef.name || "").match(/(?:Page\s*|^\D+\s+)([1-4])\s*:/i);
  if (m) return parseInt(m[1], 10);
  const cc = paramDef.cc;
  if (cc >= 40 && cc <= 47) return 1;
  if (cc >= 48 && cc <= 55) return 2;
  if (cc >= 56 && cc <= 63) return 3;
  if (cc >= 70 && cc <= 77) return 4;
  return 1;
}

function getFilterPageNumber(paramDef) {
  if (paramDef.group !== "filter") return null;
  // Filter Page 1: Envelope & Core Filter (Attack, Decay, Sustain, Release, Frequency, Resonance, Type, Env. Depth)
  // Filter Page 2: Secondary Filter Shaping (Env. Delay, Key Tracking, Base, Width, Env. Reset)
  const page1Ids = new Set(["cc_20", "cc_21", "cc_22", "cc_23", "cc_16", "cc_17", "cc_18", "cc_24"]);
  if (page1Ids.has(paramDef.id)) return 1;
  return 2;
}

function isFxSendParam(paramDef) {
  if (paramDef.group !== "fx") return false;
  const lower = (paramDef.name || "").toLowerCase();
  return lower.includes("send") || paramDef.cc === 29 || paramDef.cc === 30 || paramDef.cc === 31;
}

function isParamLocked(paramDef, lockFlags = {}) {
  if (lockFlags.preserve?.some(key => DN2Profile.describe(paramDef)[key])) return true;
  if (lockFlags.manualLockedIds && lockFlags.manualLockedIds.has(paramDef.id)) {
    return true;
  }
  const lower = (paramDef.name || "").toLowerCase();
  if (lockFlags.lockPitch && (
    lower.includes("tune") ||
    lower.includes("ratio") ||
    lower.includes("octave") ||
    lower.includes("lin offset") ||
    lower.includes("key tracking")
  )) {
    return true;
  }
  if (paramDef.group === "synth") {
    const synPage = getSynthPageNumber(paramDef);
    if (lockFlags.lockSynPage1 && synPage === 1) return true;
    if (lockFlags.lockSynPage2 && synPage === 2) return true;
    if (lockFlags.lockSynPage3 && synPage === 3) return true;
    if (lockFlags.lockSynPage4 && synPage === 4) return true;
  }
  if (paramDef.group === "filter") {
    const fltrPage = getFilterPageNumber(paramDef);
    if (lockFlags.lockFltrPage1 && fltrPage === 1) return true;
    if (lockFlags.lockFltrPage2 && fltrPage === 2) return true;
  }
  if (lockFlags.lockAmp && paramDef.group === "amp") {
    return true;
  }
  if (paramDef.group === "fx") {
    const isSend = isFxSendParam(paramDef);
    if (lockFlags.lockFxSend && isSend) return true;
    if (lockFlags.lockFxTrack && !isSend) return true;
  }
  if (paramDef.group === "lfo") {
    const lfoNum = getLfoNumber(paramDef);
    if (lockFlags.lockLfo1 && lfoNum === 1) return true;
    if (lockFlags.lockLfo2 && lfoNum === 2) return true;
    if (lockFlags.lockLfo3 && lfoNum === 3) return true;
  }
  return false;
}

// Randomizes all unlocked parameters across their full valid range
function randomizeAllParams(basePatch, paramDefs, lockFlags = {}, rng = Math.random) {
  const out = {};
  for (const p of paramDefs) {
    const min = p.ccMin ?? 0;
    const max = p.ccMax ?? 127;
    const currentVal = basePatch[p.id] ?? p.default ?? Math.round((min + max) / 2);
    if (isParamLocked(p, lockFlags)) {
      out[p.id] = Math.max(min, Math.min(max, Math.round(currentVal)));
    } else {
      const randVal = min + rng() * (max - min);
      out[p.id] = Math.max(min, Math.min(max, Math.round(randVal)));
    }
  }
  return out;
}

// Computes internal parameter-space vectors (filter, amp, fx) for subtle visual coloring
function computeChildVectors(childPatch, parentPatch, paramDefs) {
  const groups = {
    filter: { sumDiff: 0, sumVal: 0, count: 0 },
    amp: { sumDiff: 0, sumVal: 0, count: 0 },
    fx: { sumDiff: 0, sumVal: 0, count: 0 }
  };

  for (const p of paramDefs) {
    const g = p.group;
    if (!groups[g]) continue;
    const min = p.ccMin ?? 0;
    const max = p.ccMax ?? 127;
    const span = Math.max(1, max - min);
    const cVal = ((childPatch?.[p.id] ?? p.default ?? min) - min) / span;
    const pVal = ((parentPatch?.[p.id] ?? p.default ?? min) - min) / span;
    groups[g].sumDiff += Math.abs(cVal - pVal);
    groups[g].sumVal += cVal;
    groups[g].count += 1;
  }

  const normVec = (obj) => {
    if (!obj.count) return 0.25;
    const dist = obj.sumDiff / obj.count;
    const avg = obj.sumVal / obj.count;
    return Math.max(0, Math.min(1, dist * 1.4 + avg * 0.35));
  };

  return {
    filterVec: normVec(groups.filter),
    ampVec: normVec(groups.amp),
    fxVec: normVec(groups.fx)
  };
}

function seeded(seed) {
  let s=Number(seed)>>>0;
  return ()=> (s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296;
}
const limit=(v,min=0,max=1)=>Math.min(max,Math.max(min,v));
const quantize=(v,p)=>Math.round(limit(v,p.ccMin??0,p.ccMax??127));

function breed(patches,defs,{weights=[],mode='Hybrid',seed=1,donors={}}={}) {
  if(!patches.length) return createBasePatchValues(defs);
  const rng=seeded(seed), out={}, groups=new Map();
  const w=patches.map((_,i)=>Math.max(0,weights[i]??1));
  if(!w.some(Boolean)) w.fill(1);
  const total=w.reduce((a,b)=>a+b,0);
  function pick(){
    let r=rng()*total;
    return w.findIndex(v=>(r-=v)<0);
  }
  for(const p of defs){
    const {family,discrete}=DN2Profile.describe(p);
    if(!groups.has(family)) groups.set(family,pick());
    const forced=donors[family];
    let index=patches[forced] ? forced : mode==='Crossover'?groups.get(family):
      discrete ? (mode==='Hybrid'?groups.get(family):w.indexOf(Math.max(...w))) : -1;
    const value=i=>patches[i][p.id]??p.default??0;
    out[p.id]=quantize(index>=0?value(index):w.reduce((s,v,i)=>s+v*value(i),0)/total,p);
  }
  return out;
}

function generateCloud16(parent, defs, options={}) {
  const {mutationAmount=.45,diversity=.55,guidance=.75,shape,explore=false,
    xyTimbre:t={x:.5,y:.5},xyEnv:e={x:.5,y:.5},lockFlags={},
    rng=options.seed==null?Math.random:seeded(options.seed)}=options;
  const m=limit(mutationAmount), g=limit(guidance), spread=limit(diversity);
  if(!m) return Array.from({length:16},()=>({...parent}));
  const params=defs.map(p=>[p,DN2Profile.describe(p),isParamLocked(p,lockFlags)]);
  return Array.from({length:16},(_,i)=>{
    const row=explore?Math.floor(i/4):-1, child={...parent};
    const jitter=()=>rng()+rng()-1;
    const duration=(e.x*2-1)*g+jitter()*spread*.7;
    for(const [p,meta,locked] of params){
      if(locked) continue;
      const v=parent[p.id]??p.default??0, span=p.ccMax-p.ccMin;
      const scale=row===0?.32:row===1?(meta.timbre?1:.3):row===2?(meta.envelope||meta.discrete?1.3:.55):row===3?1.6:1;
      const amount=limit(m*scale), noise=amount*spread;
      if(meta.discrete){
        const rate=/destination/i.test(p.name)?.12:.53;
        if(rng()<noise*rate) child[p.id]=p.ccMin+Math.floor(rng()*(span+1));
        child[p.id]=quantize(DN2Profile.steer(p,child[p.id]??v,v,{t,e,amount,guidance:g,spread,rng}),p);
        continue;
      }
      const {base,shift}=DN2Profile.target(p,shape,t,e,duration);
      const guided=base!=null, strength=limit(amount*g*2.35);
      let center=guided?v+(base-v)*strength:v;
      const timed=/decay|release|hold/i.test(p.name);
      center+=shift*amount*(timed?1:g);
      let width=span*(guided?.37:.89)*noise;
      if(p.group==='amp' && /volume|pan/i.test(p.name)) width*=.16;
      if(meta.pitch) width*=.24;
      if(p.group==='lfo' && /depth/i.test(p.name) && v===64) width*=.35;
      let next=DN2Profile.steer(p,center+jitter()*width,v,{t,e,amount,guidance:g,spread,rng});
      if(shape?.perc && g>0 && p.group==='amp'){
        if(p.cc===87 && (spread?rng()<strength:strength>=.5)) next=0;
        if([84,85].includes(p.cc) && (spread?rng()<strength:strength>=.5)) next=base+Math.abs(jitter())*noise*9;
        if([86,88].includes(p.cc)) next=Math.max(1,Math.min(v||1,3),next);
      }
      child[p.id]=quantize(next,p);
    }
    return child;
  });
}
