// Device-specific semantics. Raw transport and ranges remain in dn2-map.js.
const DN2Profile = {
  envelopes: {AMP:[84,86,87,88], FLTR:[20,21,22,23]},
  describe(p) {
    const n=p.name.toLowerCase(), group=p.group;
    const discrete=p.ccMax<=7 || /waveform|destination|algorithm|noise type|drum transient|routing|multiplier|wave table/.test(n)
      || (group==='filter' && p.cc===18) || (/ratio/.test(n)&&!n.includes('offset'));
    const neutral=/pan$|offset|env\. depth|(^| )tune$/.test(n) ? p.default :
      group==='lfo' && /speed|depth|fade/.test(n) ? 64 : null;
    const family=group==='lfo'?'LFO'+getLfoNumber(p):group;
    return {discrete,neutral,family,
      pitch:/tune|ratio|octave|lin offset|key tracking/.test(n),
      envelope:/attack|hold|decay|sustain|release|env\./.test(n),
      rhythm:/speed|multiplier|trig|delay time|sweep time/.test(n),
      timbre:group==='synth'||group==='filter'};
  },
  target(p, shape, t, e, length) {
    const n=p.name.toLowerCase(), x=t.x*2-1, y=t.y*2-1, z=e.y*2-1;
    const base=shape?.targets?.[p.id];
    let shift=0;
    if (/frequency|noise base|noise filt base/.test(n)) shift+=x*35;
    // Harmonics, B Level, offsets, Detune and the LFOs are not linear: see steer().
    if (/^fm tone.* a level$/.test(n)) shift+=x*35;
    if (/noise level/.test(n)) shift+=x*42;
    if (/body level/.test(n)) shift-=x*32;
    if (/feedback|overdrive$|wave fold|transient level|bit reduction/.test(n)) shift+=y*31;
    if (/decay|release|hold/.test(n)) shift+=length*(shape?.perc?12:34);
    if (/send|animation|drift/.test(n)) shift+=z*24;
    return {base,shift};
  },
  // Zone-based pad rules from the Dave Mech Digitone cheat sheet, applied after the random spread.
  // value: the child's value so far. parent: the parent's value. Centered pads return value untouched.
  // With spread 0 (Live XY) nothing is random, so the result follows the pad smoothly.
  steer(p, value, parent, {t,e,amount,guidance,spread,rng}) {
    const n=p.name.toLowerCase(), fm=n.startsWith('fm tone'), lfo=p.group==='lfo';
    if(!fm && !lfo) return value;
    const axis=v=>Math.abs(v*2-1)>.06 ? v*2-1 : 0;
    const bright=axis(t.x), dirty=axis(t.y), evolving=axis(e.y);
    const roll=()=>spread ? rng() : .5;
    const pull=.4+amount*.4, tight=.75+amount*.2;
    let v=value;
    // Moves v towards goal() with a chance (or, with spread 0, a strength) set by the pad.
    function toward(axisValue, goal, strength=pull) {
      const chance=Math.min(1,Math.abs(axisValue)*guidance*(.45+amount*.6));
      if(!chance) return false;
      if(!spread) { v+=(goal()-v)*strength*chance; return true; }
      if(rng()>=chance) return false;
      v+=(goal()-v)*strength;
      return true;
    }
    // Distance from a center, usually staying on the side the parent is already on.
    const away=(center,distance)=>{
      const side=parent>=center ? 1 : -1;
      return center+(parent===center ? (roll()<.5 ? -1 : 1) : roll()<.75 ? side : -side)*distance;
    };

    if(fm && n.endsWith('harmonics')) {
      // Turns harsh quickly: Bright moves moderately, only Dirty reaches the extremes.
      if(bright<0) toward(bright,()=>63+(roll()*2-1)*9);
      if(bright>0) toward(bright,()=>away(63,26*(.15+roll()*.3)));
      if(dirty<0) toward(dirty,()=>63+(roll()*2-1)*2,tight);
      if(dirty>0) toward(dirty,()=>away(63,26*(.55+roll()*.45)));
    } else if(fm && n.endsWith('b level')) {
      // 0-43 fades B1 in, 43-85 crossfades B1 to B2, 85-127 has both modulating.
      if(bright<0) toward(bright,()=>Math.min(v,roll()*36));
      if(bright>0) toward(bright,()=>roll()<.35+bright*.35 ? 85+roll()*42 : 43+roll()*42);
    } else if(fm && n.endsWith('detune')) {
      // Up to 64 adds slow drift, above 64 detunes heavily.
      if(evolving>0) toward(evolving,()=>8+roll()*56);
      if(evolving<0) toward(evolving,()=>roll()*6);
      if(dirty>0) toward(dirty,()=>64+roll()*63);
      if(dirty<0 && v>64) toward(dirty,()=>roll()*64);
    } else if(fm && n.endsWith('offset')) {
      // Tiny offsets beat slowly (Evolving), large ones turn inharmonic (Dirty). Dirty wins.
      // One 7-bit step is assumed to be about 0.016, to be confirmed on hardware.
      const done=dirty>0 && toward(dirty,()=>away(64,24+roll()*39))
        || evolving>0 && toward(evolving,()=>away(64,1+roll()*2),tight);
      if(!done) toward(Math.min(dirty,evolving,0),()=>64,tight);
    } else if(lfo && n.endsWith('depth')) {
      // Living sounds come from slow, shallow LFOs. Deep sweeps are the exception.
      if(evolving<0) toward(evolving,()=>64);
      if(evolving>0) toward(evolving,()=>away(64,roll()<.15+evolving*.2 ? 8+roll()*40*evolving : 1+roll()*5));
    } else if(lfo && n.endsWith('speed')) {
      if(evolving>0) toward(evolving,()=>64+(parent>=64?1:-1)*(2+roll()*14));
    } else if(lfo && n.endsWith('multiplier') && spread && evolving>0) {
      // Stay in the parent's BPM (0-11) or free (12-23) family, favour x1, x2 and x4.
      toward(evolving,()=>(parent>=12?12:0)+Math.floor(roll()*3),1);
    }
    return v;
  }
};

// Fields: name, attack, hold, decay, sustain, release, cutoff, noise, body, transient, sweep.
const shapes = Object.create(null);
for(const [name,a,h,d,s,r,f,n,b,tr,sw] of [
  ['Kick',0,2,35,0,21,83,4,112,65,56],
  ['Snare',0,3,28,0,18,106,94,68,95,16],
  ['Tom',1,3,46,0,28,94,10,110,45,25],
  ['Hi-Hat',0,1,16,0,10,122,110,12,76,0],
  ['Cymbal',1,2,71,0,54,118,104,25,57,0],
  ['Bass',3,127,45,82,21,58,4,108,18,0],
  ['Pluck',1,3,32,0,24,90,8,90,68,8],
  ['Lead',6,127,50,98,35,105,6,104,28,0],
  ['Pad',58,127,82,101,85,80,16,85,6,0],
  ['Texture',35,127,68,79,76,97,68,64,15,12]
]){
  const common={cc_84:a,cc_85:h,cc_86:d,cc_87:s,cc_88:r,cc_16:f};
  shapes[name]={perc:s===0,common,fm_drum:{cc_77:n,cc_59:b,cc_73:tr,cc_42:sw,cc_57:d,cc_71:r},
    wavetone:{cc_59:n,cc_58:r,cc_43:b,cc_47:b*.65}};
}
function resolveShape(name,machine){
  const shape=shapes[name];
  return shape && {perc:shape.perc,targets:{...shape.common,...shape[machine]}};
}
