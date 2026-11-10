import {$, esc, BASE} from './learn-shared.js';
import {io} from './socket.io/socket.io.esm.min.js';
import {processLabels} from './ilal-catalog.js';

const PROCESS_ORDER=['qalb','naql','hadhf','taskin','idgham'];

export function initIlalAdmin(getPassword) {
  const socket=io({path:`${BASE}/socket.io`,autoConnect:false});
  const root=document.createElement('section');root.className='ilal';root.id='ilal-admin';
  root.innerHTML=`<div class="section-heading"><div><h2>Ilal</h2><p>Susun kaidah i‘lal beserta contoh dan langkah-langkahnya.</p></div><button class="button primary" id="il-new">Tambah kaidah</button></div>
    <p id="il-status" role="status"></p><div id="il-list"></div>
    <form id="il-editor" hidden><h3>Editor kaidah I‘lal</h3>
    <label for="il-group">Kelompok</label><select id="il-group"></select>
    <label for="il-title">Judul kaidah</label><input id="il-title" required maxlength="200">
    <label for="il-summary">Ringkasan</label><textarea id="il-summary" rows="2" maxlength="2000" required></textarea>
    <label for="il-condition">Syarat</label><textarea id="il-condition" rows="2" maxlength="2000" required></textarea>
    <label for="il-change">Perubahan</label><textarea id="il-change" rows="2" maxlength="2000" required></textarea>
    <label for="il-outcome">Hasil</label><textarea id="il-outcome" rows="2" maxlength="2000" required></textarea>
    <fieldset class="il-process-field"><legend>Jenis proses</legend>${PROCESS_ORDER.map(p=>`<label><input type="checkbox" value="${p}" data-il-process> ${processLabels[p]}</label>`).join('')}</fieldset>
    <label for="il-diagram-from">Diagram · bentuk asal</label><input id="il-diagram-from" lang="ar" dir="rtl" maxlength="200" required>
    <label for="il-diagram-from-label">Diagram · label asal</label><input id="il-diagram-from-label" maxlength="200">
    <label for="il-diagram-to">Diagram · bentuk hasil</label><input id="il-diagram-to" lang="ar" dir="rtl" maxlength="200" required>
    <label for="il-diagram-to-label">Diagram · label hasil</label><input id="il-diagram-to-label" maxlength="200">
    <label for="il-notes">Catatan (satu catatan per baris)</label><textarea id="il-notes" rows="3" maxlength="5000"></textarea>
    <label for="il-pages">Halaman sumber (angka dipisah koma)</label><input id="il-pages" maxlength="200" placeholder="Contoh: 115, 116">
    <label for="il-sim-arabic">Rumusan simulasi (Arab)</label><textarea id="il-sim-arabic" lang="ar" dir="rtl" rows="2" maxlength="2000" required></textarea>
    <label for="il-sim-indonesian">Terjemahan simulasi</label><textarea id="il-sim-indonesian" rows="2" maxlength="2000" required></textarea>
    <div class="il-examples-heading"><h4>Contoh &amp; langkah</h4><button type="button" class="button subtle" id="il-ex-add">+ Tambah contoh</button></div>
    <div id="il-examples"></div>
    <div class="dialog-actions"><button class="button primary" type="submit">Simpan kaidah</button><button type="button" class="button subtle" id="il-cancel">Tutup editor</button></div></form>`;
  $('editor-panel').append(root);
  let draft=null, groups=[], epoch=0, dirty=false;
  const status=message=>$('il-status').textContent=message;
  const call=(event,data={})=>new Promise((resolve,reject)=>{
    socket.connect();socket.timeout(10000).emit(event,{...data,password:getPassword()},(err,r)=>err?reject(new Error('Koneksi terputus. Coba lagi; draf tetap tersedia.')):r?.error?reject(new Error(r.error)):resolve(r));
  });
  const safe=fn=>async()=>{try{await fn();}catch(e){status(e.message);}};
  async function refresh(){
    const ticket=epoch;const r=await call('materi:ilalList');if(ticket!==epoch)return;
    groups=r.groups||[];
    $('il-group').innerHTML=groups.map(g=>`<option value="${esc(g.id)}">${esc(g.title)}${g.range?` · ${esc(g.range)}`:''}</option>`).join('');
    $('il-list').innerHTML=groups.map(g=>{
      const rs=(r.rules||[]).filter(x=>(x.group_id ?? x.group)===g.id);
      return `<section class="il-admin-group"><h3>${esc(g.title)}${g.range?` <small>${esc(g.range)}</small>`:''}</h3>${rs.map(x=>`<div class="il-row"><div><strong>${esc(x.title)}</strong><small>${esc((x.process||[]).map(p=>processLabels[p]||p).join(' · '))}</small></div><button type="button" class="text-button" data-il-edit="${x.id}">Ubah</button><button type="button" class="text-button" data-il-delete="${x.id}">Hapus</button></div>`).join('')||'<p class="muted">Belum ada kaidah.</p>'}</section>`;
    }).join('')||'<p>Belum ada kaidah I‘lal.</p>';
  }
  function renderExamples(){
    $('il-examples').innerHTML=draft.simulation.examples.map((ex,ei)=>`<div class="il-example-editor" data-il-ex="${ei}">
      <div class="il-example-head"><b>Contoh ${ei+1}</b><button type="button" class="text-button" data-il-ex-remove="${ei}">Hapus contoh</button></div>
      <label>Label contoh</label><input data-il-ex-field="label" data-il-ex="${ei}" value="${esc(ex.label||'')}" maxlength="200" placeholder="Contoh: سَيَرَ → سَارَ" lang="ar" dir="rtl">
      <label>Halaman sumber</label><input data-il-ex-field="page" data-il-ex="${ei}" value="${ex.page??''}" inputmode="numeric" placeholder="Contoh: 115">
      <label>Teks contoh</label><input data-il-ex-field="text" data-il-ex="${ei}" value="${esc(ex.text||'')}" maxlength="2000" placeholder="Contoh: سَارَ أَصْلُهُ سَيَرَ" lang="ar" dir="rtl">
      <label>Catatan contoh</label><input data-il-ex-field="note" data-il-ex="${ei}" value="${esc(ex.note||'')}" maxlength="2000">
      <div class="il-steps">${ex.steps.map((s,si)=>`<div class="il-step-editor">
        <b>Langkah ${si+1}</b>
        <label>Bentuk sebelum</label><input data-il-step-field="before" data-il-ex="${ei}" data-il-step="${si}" value="${esc(s.before??'')}" lang="ar" dir="rtl" maxlength="200">
        <label>Bentuk sesudah</label><input data-il-step-field="after" data-il-ex="${ei}" data-il-step="${si}" value="${esc(s.after??'')}" lang="ar" dir="rtl" maxlength="200">
        <label>Penjelasan Arab</label><input data-il-step-field="arabic" data-il-ex="${ei}" data-il-step="${si}" value="${esc(s.arabic||'')}" lang="ar" dir="rtl" maxlength="2000">
        <label>Penjelasan</label><input data-il-step-field="indonesian" data-il-ex="${ei}" data-il-step="${si}" value="${esc(s.indonesian||'')}" maxlength="2000">
        <button type="button" class="text-button" data-il-step-remove="${si}" data-il-ex="${ei}">Hapus langkah</button>
      </div>`).join('')}</div>
      <button type="button" class="button subtle" data-il-step-add="${ei}">+ Tambah langkah</button>
    </div>`).join('');
  }
  function blankRule(){return {group:groups[0]?.id||'',title:'',summary:'',condition:'',change:'',outcome:'',process:[],diagram:{from:'',fromLabel:'',to:'',toLabel:''},notes:[],sourcePages:[],simulation:{arabic:'',indonesian:'',examples:[{label:'',page:null,kind:'steps',text:'',note:'',steps:[{before:'',after:'',arabic:'',indonesian:''}]}]}};}
  function open(rule){
    draft=JSON.parse(JSON.stringify(rule));
    if(!draft.simulation)draft.simulation={arabic:'',indonesian:'',examples:[]};
    if(!draft.simulation.examples.length)draft.simulation.examples=blankRule().simulation.examples;
    draft.simulation.examples.forEach(ex=>{if(!ex.steps)ex.steps=[];ex.kind='steps';});
    dirty=false;
    $('il-group').value=draft.group ?? draft.group_id ?? '';
    $('il-title').value=draft.title||'';
    $('il-summary').value=draft.summary||'';
    $('il-condition').value=draft.condition||'';
    $('il-change').value=draft.change||'';
    $('il-outcome').value=draft.outcome||'';
    document.querySelectorAll('[data-il-process]').forEach(c=>{c.checked=(draft.process||[]).includes(c.value);});
    $('il-diagram-from').value=draft.diagram?.from||'';
    $('il-diagram-from-label').value=draft.diagram?.fromLabel||'';
    $('il-diagram-to').value=draft.diagram?.to||'';
    $('il-diagram-to-label').value=draft.diagram?.toLabel||'';
    $('il-notes').value=(draft.notes||[]).join('\n');
    $('il-pages').value=(draft.sourcePages||[]).join(', ');
    $('il-sim-arabic').value=draft.simulation.arabic||'';
    $('il-sim-indonesian').value=draft.simulation.indonesian||'';
    renderExamples();
    $('il-editor').hidden=false;$('il-title').focus();
  }
  const discard=()=>!dirty||confirm('Tutup draf tanpa menyimpan perubahan?');
  $('il-new').onclick=()=>{if(discard())open(blankRule());};
  $('il-list').onclick=async e=>{const edit=e.target.closest('[data-il-edit]'),del=e.target.closest('[data-il-delete]');try{
    if(edit&&discard()){const ticket=epoch,r=await call('materi:ilalGet',{id:Number(edit.dataset.ilEdit)});if(ticket===epoch)open(r.rule);}
    if(del&&confirm('Hapus kaidah ini beserta semua contoh dan langkahnya?')){const id=Number(del.dataset.ilDelete);await call('admin:materiIlalDelete',{id});if(draft?.id===id){draft=null;dirty=false;$('il-editor').hidden=true;}await refresh();status('Kaidah dihapus.');}
  }catch(err){status(err.message);}};
  $('il-ex-add').onclick=()=>{draft.simulation.examples.push({label:'',page:null,kind:'steps',text:'',note:'',steps:[{before:'',after:'',arabic:'',indonesian:''}]});dirty=true;renderExamples();};
  $('il-examples').oninput=e=>{
    const exField=e.target.dataset.ilExField,stepField=e.target.dataset.ilStepField;
    if(exField===undefined&&stepField===undefined)return;
    const ei=Number(e.target.dataset.ilEx),ex=draft.simulation.examples[ei];
    if(!ex)return;
    if(stepField!==undefined){const si=Number(e.target.dataset.ilStep);if(ex.steps[si])ex.steps[si][stepField]=e.target.value;}
    else if(exField==='page'){const n=parseInt(e.target.value,10);ex.page=Number.isSafeInteger(n)&&n>0?n:null;}
    else ex[exField]=e.target.value;
    dirty=true;
  };
  $('il-examples').onclick=e=>{
    const stepAdd=e.target.closest('[data-il-step-add]'),exRemove=e.target.closest('[data-il-ex-remove]'),stepRemove=e.target.closest('[data-il-step-remove]');
    if(stepAdd){const ei=Number(stepAdd.dataset.ilStepAdd);draft.simulation.examples[ei].steps.push({before:'',after:'',arabic:'',indonesian:''});dirty=true;renderExamples();}
    if(stepRemove){const ei=Number(stepRemove.dataset.ilEx),si=Number(stepRemove.dataset.ilStepRemove);draft.simulation.examples[ei].steps.splice(si,1);dirty=true;renderExamples();}
    if(exRemove){const ei=Number(exRemove.dataset.ilExRemove);draft.simulation.examples.splice(ei,1);dirty=true;renderExamples();}
  };
  $('il-editor').oninput=()=>{dirty=true;};
  $('il-editor').onsubmit=async e=>{
    e.preventDefault();
    const process=[...document.querySelectorAll('[data-il-process]:checked')].map(c=>c.value);
    if(!process.length)return status('Pilih minimal satu jenis proses.');
    const payload={
      ...(draft.id?{id:draft.id}:{}),
      group:$('il-group').value,
      title:$('il-title').value.trim(),
      summary:$('il-summary').value.trim(),
      condition:$('il-condition').value.trim(),
      change:$('il-change').value.trim(),
      outcome:$('il-outcome').value.trim(),
      process,
      diagram:{from:$('il-diagram-from').value.trim(),fromLabel:$('il-diagram-from-label').value.trim(),to:$('il-diagram-to').value.trim(),toLabel:$('il-diagram-to-label').value.trim()},
      notes:$('il-notes').value.split('\n').map(s=>s.trim()).filter(Boolean),
      sourcePages:$('il-pages').value.split(',').map(s=>parseInt(s.trim(),10)).filter(n=>Number.isSafeInteger(n)&&n>0),
      simulation:{arabic:$('il-sim-arabic').value.trim(),indonesian:$('il-sim-indonesian').value.trim(),examples:draft.simulation.examples},
    };
    if(!payload.title||!payload.summary||!payload.condition||!payload.change||!payload.outcome)return status('Judul, ringkasan, syarat, perubahan, dan hasil wajib diisi.');
    if(!payload.diagram.from||!payload.diagram.to)return status('Diagram asal dan hasil wajib diisi.');
    if(!payload.simulation.arabic||!payload.simulation.indonesian)return status('Rumusan dan terjemahan simulasi wajib diisi.');
    if(!payload.simulation.examples.length)return status('Simulasi wajib memiliki minimal satu contoh.');
    for(const ex of payload.simulation.examples){
      if(!ex.label.trim()||!ex.text.trim())return status('Setiap contoh wajib memiliki label dan teks.');
      if(!ex.steps.length)return status('Setiap contoh wajib memiliki minimal satu langkah.');
      for(const s of ex.steps){
        if(!s.arabic.trim()||!s.indonesian.trim())return status('Setiap langkah wajib memiliki penjelasan Arab dan Indonesia.');
        if(!s.before.trim()&&!s.after.trim())return status('Setiap langkah wajib memiliki minimal satu bentuk (sebelum/sesudah).');
      }
    }
    const button=e.submitter;button.disabled=true;const ticket=epoch;
    try{const r=await call('admin:materiIlalSave',payload);if(ticket!==epoch)return;open(r.rule);await refresh();status('Kaidah tersimpan.');}
    catch(err){status(err.message);}
    finally{button.disabled=false;}
  };
  $('il-cancel').onclick=()=>{if(discard()){dirty=false;$('il-editor').hidden=true;}};
  window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
  return {refresh:safe(refresh),reset(){epoch++;socket.disconnect();draft=null;dirty=false;$('il-editor').hidden=true;$('il-list').replaceChildren();status('');}};
}
