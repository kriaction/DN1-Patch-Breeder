// Run from any path with node scripts/test.cjs
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=name=>fs.readFileSync(path.join(__dirname,'../src',name),'utf8');
const env={assert:require('node:assert/strict'),console,presets:JSON.parse(source('factory-presets.json')),
  preserveRoles:source('studio.js').match(/const role of \[([^\]]+)\]/)[1].split(',').map(s=>s.trim().slice(1,-1))};
vm.runInNewContext(['dn2-map.js','genetics.js','profile.js'].map(source).join('\n')+'\n('+test.toString()+')()',env);
function test(){
  for(const key of Object.keys(DN2_MAP.synthMachines)){
    const defs=getActiveParameterDefs(key), base=createBasePatchValues(defs);
    const opts={seed:203,explore:true,shape:resolveShape('Snare',key),xyEnv:{x:0,y:1},lockFlags:{lockAmp:true,manualLockedIds:new Set([defs[0].id])}};
    const first=generateCloud16(base,defs,opts);
    assert.deepEqual(first,generateCloud16(base,defs,opts));
    assert.equal(first.length,16);
    for(const child of generateCloud16(base,defs,{...opts,mutationAmount:0})){
      assert.deepEqual(child,base);assert.notEqual(child,base);
    }
    for(const child of first) for(const p of defs){
      const v=child[p.id];assert(Number.isInteger(v)&&v>=p.ccMin&&v<=p.ccMax,key+' '+p.id+' '+v);
      if(p.group==='amp'||p===defs[0])assert.equal(v,base[p.id]);
    }
    const a={...base,cc_86:20,cc_18:3},b={...base,cc_86:100,cc_18:7};
    const hybrid=breed([a,b],defs,{weights:[3,1]});
    assert.equal(hybrid.cc_86,40);assert([3,7].includes(hybrid.cc_18));
    assert.equal(breed([a,b],defs,{donors:{amp:1}}).cc_86,100);
    assert.deepEqual(breed([a,b],defs,{weights:[0,1],mode:'Crossover'}),b);
    for(const name of Object.keys(shapes)){
      const opt={shape:resolveShape(name,key),seed:99,mutationAmount:1,guidance:1};
      const cloud=generateCloud16(base,defs,opt);
      for(const child of cloud){
        if(opt.shape.perc)assert(child.cc_87===0&&child.cc_86>0&&child.cc_88>0);
        for(const p of defs)assert.equal(quantize(child[p.id],p),child[p.id]);
      }
    }
  }
  for(const i of [1,5]){
    const p=presets[i],defs=getActiveParameterDefs(p.machine);
    const base={...createBasePatchValues(defs),...p.values};
    for(const name of ['Free',i===1?'Kick':'Snare']){
      const rng=seeded(42),shape=resolveShape(name,p.machine);
      const cloud=Array.from({length:250},()=>generateCloud16(base,defs,{...p,shape,rng})).flat();
      console.log(p.name,name,'zero D/S/R (%)',[86,87,88].map(n=>cloud.filter(c=>c['cc_'+n]===0).length/40));
    }
  }
  // Dave Mech pad rules
  {
    const defs=getActiveParameterDefs('fm_tone');
    const id=name=>defs.find(p=>p.name===name).id;
    const H=id('FM Tone 1: Harmonics'),B=id('FM Tone 2: B Level'),D=id('FM Tone 1: Detune'),O=id('FM Tone 4: Ratio C Offset'),
      depth=id('LFO 1: Depth'),speed=id('LFO 1: Speed'),mult=id('LFO 1: Multiplier');
    const base={...createBasePatchValues(defs),[B]:64};
    const run=(pads={},parent=base,extra={},clouds=40)=>{
      const {x=.5,y=.5,z=.5}=pads,rng=seeded(7);
      return Array.from({length:clouds},()=>generateCloud16(parent,defs,{xyTimbre:{x,y},xyEnv:{x:.5,y:z},rng,...extra})).flat();
    };
    const mean=(cloud,f)=>cloud.reduce((s,c)=>s+f(c),0)/cloud.length;
    const off=(k,c)=>p=>Math.abs(p[k]-c);
    const mid=run(),bright=run({x:1}),dark=run({x:0}),dirty=run({y:1}),clean=run({y:0}),evolving=run({z:1}),still=run({z:0});
    const steer=DN2Profile.steer;
    DN2Profile.steer=(p,v)=>v;
    assert.deepEqual(run(),mid,'centered pads must not change the engine');
    DN2Profile.steer=steer;
    assert.deepEqual(run({x:1,y:1,z:1},base,{guidance:0}),run({},base,{guidance:0}));
    assert(mean(dirty,off(H,63))>mean(bright,off(H,63)));assert(mean(clean,off(H,63))<mean(mid,off(H,63)));
    assert(mean(dark,c=>c[B])<mean(mid,c=>c[B]));assert(mean(bright,c=>c[B])>mean(mid,c=>c[B]));
    assert(mean(dirty,off(O,64))>mean(evolving,off(O,64))*2);assert(mean(clean,off(O,64))<mean(mid,off(O,64)));
    assert(mean(evolving,off(O,64))<mean(mid,off(O,64)));assert(mean(evolving,off(O,64))>0);
    assert(mean(dirty,c=>c[D])>mean(evolving,c=>c[D]));assert(mean(evolving,c=>c[D])>mean(mid,c=>c[D]));
    assert(mean(still,off(depth,64))<mean(mid,off(depth,64)));
    assert(mean(evolving,off(speed,64))<mean(mid,off(speed,64)));
    const free=run({z:1},{...base,[mult]:20});
    assert(free.filter(c=>c[mult]>=12&&c[mult]<=14).length>evolving.filter(c=>c[mult]>=12&&c[mult]<=14).length*3);
    for(const c of run({x:1,y:1,z:1},base,{lockFlags:{manualLockedIds:new Set([H,B,D,O,depth,speed,mult])}}))
      for(const k of [H,B,D,O,depth,speed,mult])assert.equal(c[k],base[k]);
    // Live XY uses no spread: small pad moves must give small changes.
    let last;
    for(let i=0;i<=100;i++){
      const c=run({x:i/100,y:i/100,z:i/100},base,{diversity:0},1)[0];
      if(last)for(const k of [H,D,O,depth,speed])assert(Math.abs(c[k]-last[k])<=6,k+' jumps '+last[k]+' > '+c[k]);
      last=c;
    }
    const show=(k,f)=>[['center',mid],['dark',dark],['bright',bright],['clean',clean],['dirty',dirty],['static',still],['evolving',evolving]].map(([n,c])=>n+' '+mean(c,f).toFixed(1)).join(', ');
    console.log('Harmonics from center:',show(H,off(H,63)));
    console.log('B Level:',show(B,c=>c[B]));
    console.log('Detune:',show(D,c=>c[D]));
    console.log('Offset from 64:',show(O,off(O,64)));
    console.log('LFO depth from 64:',show(depth,off(depth,64)));
    console.log('LFO speed from 64:',show(speed,off(speed,64)));
  }
  // Every Preserve checkbox must name a role that describe() knows.
  for(const role of preserveRoles){
    const defs=getActiveParameterDefs('fm_tone');
    assert(defs.some(p=>isParamLocked(p,{preserve:[role]})),'Preserve '+role+' locks nothing');
  }
  console.log('Engine tests passed');
}
