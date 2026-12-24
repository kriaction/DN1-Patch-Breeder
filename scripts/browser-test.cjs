// Offline smoke test. Uses an isolated temporary browser profile with no real MIDI.
const fs=require('node:fs'),path=require('node:path'),url=require('node:url'),{spawnSync}=require('node:child_process');
const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'dn2-smoke-'));
const browser=process.env.BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const check=()=>{
 const $=id=>document.getElementById(id);
 const ok=(v,msg)=>{if(!v)throw Error(msg)};
 const metrics=()=>[...document.querySelectorAll('main .panel')].map(n=>[n.clientWidth,n.scrollWidth,n.clientHeight,n.scrollHeight]);
 const result=[Array.from(document.querySelectorAll("*")).filter(n=>n.getBoundingClientRect().right>innerWidth+1).slice(0,12).map(n=>n.id||n.className),metrics(),innerWidth,innerHeight,document.documentElement.scrollWidth,document.documentElement.scrollHeight];
 try{
 ok(state.cloud.length===16,'cloud');
 ok(window.mockSent.length===0,'silent boot');
 ok(document.documentElement.scrollWidth<=innerWidth,'horizontal overflow');
 const unchanged={...state.parentPatch};
 for(const preset of poolStore.factoryPresets)loadPresetById(preset.id,false,false);
 loadPresetById('preset_neutral_fm_voice',false,false);
 ok(JSON.stringify(unchanged)===JSON.stringify(state.parentPatch),'preset round trip');
 ok(document.querySelectorAll('.signature').length===16,'tiles');
 $('star').click();toggleChildSelection(1);toggleChildSelection(3);$('mixBtn').click();
 ok($('weights').children.length===2,'weights');
 $('fixed').checked=true;$('shape').value='Kick';const next=computeNextParentPatch();
 $('generateBtn').click();ok(JSON.stringify(next)===JSON.stringify(state.parentPatch),'preview');
 $('undoGenBtn').click();ok(state.selectedChildIndices.length===2,'undo');$('redoGenBtn').click();
 $('shelf').value='0';$('shelf').onchange({target:$('shelf')});
 const num=document.querySelector('[data-pid=cc_90] .param-val');num.value=94;num.onblur();ok(state.parentPatch.cc_90===94,'edit');
 for(const k of Object.keys(DN2_MAP.synthMachines)){applyMachineToCurrentPatch(k);handleGenerate();ok(state.cloud.length===16,'machine')}
 ok(window.mockSent.length>0,'MIDI');
 ok(window.mockSent.flat().every(Number.isFinite),'invalid MIDI');
 result.push('OK');
 }catch(e){result.push(e.stack)}
 document.getElementById('report').textContent='REPORT'+JSON.stringify(result)+'END';
};

const mock = `<script>
 window.mockSent=[];
 Object.defineProperty(navigator,'requestMIDIAccess',{value:async()=>({outputs:new Map([['demo',{name:'Demo',id:'demo',send:v=>mockSent.push([...v])}]])})});
 window.onerror=(message)=>document.title='ERROR '+message;
 window.onunhandledrejection=e=>document.title='ERROR '+e.reason;
</script>`;
const html=fs.readFileSync(path.join(__dirname,'../DN2_patch_breeder_offline.html'),'utf8')
 .replace('<head>','<head>'+mock)
 .replace('</body>','<span hidden id="report"></span><script>setTimeout('+check.toString()+',600)</script></body>');
const file=path.join(root,'ui.html');
fs.writeFileSync(file,html);
for(const size of ['1440,900','1366,768','500,844']){
 const res=spawnSync(browser,['--headless=new','--disable-gpu','--no-first-run','--disable-background-networking','--user-data-dir='+path.join(root,'profile'),'--window-size='+size,'--virtual-time-budget=1500','--dump-dom',url.pathToFileURL(file).href],{encoding:'utf8',timeout:20000,maxBuffer:5000000,windowsHide:true});
 if(res.error)throw res.error;
 const report=res.stdout.match(/REPORT\[.*?END/)?.[0];
 console.log(size,report);
 if(!report?.includes('"OK"')||res.stdout.includes('<title>ERROR'))throw Error(res.stdout.match(/<title>[^<]+/)?.[0]||res.stderr.slice(-500));
}
