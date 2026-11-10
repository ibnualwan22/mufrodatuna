import {$, esc, BASE} from './learn-shared.js';
import {io} from './socket.io/socket.io.esm.min.js';

export function initShorofAdmin(getPassword) {
  const socket=io({path:`${BASE}/socket.io`,autoConnect:false});
  if(!document.querySelector('link[href="shorof.css"]')){
    const link=document.createElement('link');link.rel='stylesheet';link.href='shorof.css';document.head.append(link);
  }
  const root=document.createElement('section');root.className='shorof';root.id='shorof-admin';
  root.innerHTML=`<div class="section-heading"><div><h2>Shorof (Tasrif)</h2><p>Susun mauzun per bab, lalu isi shighatnya. Fi‘il māḍī wajib diisi — selalu terbuka dalam permainan.</p></div><button class="button primary" id="sh-new">Tambah mauzun</button></div>
  <p id="sh-status" role="status"></p><div id="sh-list"></div>
  <form id="sh-editor" hidden><h3>Editor mauzun Shorof</h3>
  <label for="sh-chapter">Bab</label><select id="sh-chapter"></select>
  <label for="sh-title">Judul mauzun</label><input id="sh-title" required maxlength="200" placeholder="Contoh: نَصَرَ">
  <label for="sh-base">Bentuk dasar</label><input id="sh-base" lang="ar" dir="rtl" required maxlength="200" placeholder="Contoh: نصر">
  <div id="sh-form-fields"></div>
  <p class="sh-muted">Kosongkan isian bila sel memang kosong pada tabel. Bentuk bertanda ⚠ masih perlu verifikasi — ubah teksnya untuk menandainya terverifikasi.</p>
  <div class="dialog-actions"><button class="button primary" type="submit">Simpan mauzun</button><button type="button" class="button subtle" id="sh-cancel">Tutup editor</button></div></form>`;
  $('editor-panel').append(root);
  let chapters=[], fullChapters=[], draft=null, originalForms={}, dirty=false, epoch=0;
  const status=message=>$('sh-status').textContent=message;
  const call=(event,data={})=>new Promise((resolve,reject)=>{
    socket.connect();socket.timeout(10000).emit(event,{...data,password:getPassword()},(err,r)=>err?reject(new Error('Koneksi terputus. Coba lagi; draf tetap tersedia.')):r?.error?reject(new Error(r.error)):resolve(r));
  });
  const safe=fn=>async()=>{try{await fn();}catch(e){status(e.message);}};
  const chapterById=id=>chapters.find(c=>c.id===id);
  const headerById=(ch,id)=>(ch?.columnHeaders||[]).find(h=>h.id===id);
  function syncInputsToDraft(){
    if(!draft)return;
    document.querySelectorAll('[data-sh-form]').forEach(input=>{
      const id=input.dataset.shForm;
      draft.forms[id]={...(draft.forms[id]||{}),arabic:input.value.trim()};
    });
  }
  function buildFormFields(){
    const ch=chapterById($('sh-chapter').value);
    if(!ch){$('sh-form-fields').innerHTML='';return;}
    $('sh-form-fields').innerHTML=ch.shighat.map(id=>{
      const h=headerById(ch,id);
      const form=(draft?.forms||{})[id]||{};
      const hint=form.uncertain?`<p class="sh-uncertain-hint">⚠ perlu verifikasi${form.reason?` — ${esc(form.reason)}`:''}</p>`:'';
      return `<div class="sh-form-field"><label for="sh-form-${esc(id)}">${esc(h?.name||id)}${h?.arabic?` · <span lang="ar" dir="rtl">${esc(h.arabic)}</span>`:''}</label><input id="sh-form-${esc(id)}" data-sh-form="${esc(id)}" lang="ar" dir="rtl" maxlength="200" value="${esc(form.arabic||'')}"${id==='madhi'?' required':''}>${hint}</div>`;
    }).join('');
  }
  async function refresh(){
    const ticket=epoch;
    const r=await call('materi:shorofList',{});
    if(ticket!==epoch)return;
    chapters=r.chapters||[];
    $('sh-chapter').innerHTML=chapters.map(c=>`<option value="${esc(c.id)}">${esc(c.title)}</option>`).join('');
    if(draft?.chapterId)$('sh-chapter').value=draft.chapterId;
    const full=await Promise.all(chapters.map(c=>call('materi:shorofGet',{chapterId:c.id}).catch(()=>null)));
    if(ticket!==epoch)return;
    fullChapters=full.filter(Boolean);
    $('sh-list').innerHTML=fullChapters.map(ch=>`<section class="sh-admin-chapter"><h3>${esc(ch.title)} <small>${esc(ch.pattern)} · ${(ch.mauzuns||[]).length} mauzun</small></h3>${(ch.mauzuns||[]).map(m=>`<div class="sh-row"><div><strong>${esc(m.title)}</strong> <span lang="ar" dir="rtl">${esc(m.base)}</span></div><button type="button" class="text-button" data-sh-edit="${esc(m.id)}">Ubah</button><button type="button" class="text-button" data-sh-delete="${esc(m.id)}">Hapus</button></div>`).join('')||'<p class="sh-muted">Belum ada mauzun di bab ini.</p>'}</section>`).join('')||'<p>Belum ada bab Tasrif.</p>';
    status(chapters.length?'':'Belum ada bab Tasrif.');
  }
  function open(mauzun, chapterId){
    draft=mauzun?{...mauzun,forms:{...(mauzun.forms||{})}}:{chapterId:chapterId||chapters[0]?.id,title:'',base:'',forms:{}};
    originalForms=mauzun?JSON.parse(JSON.stringify(mauzun.forms||{})):{};
    dirty=false;
    $('sh-chapter').value=draft.chapterId||'';
    $('sh-title').value=draft.title||'';
    $('sh-base').value=draft.base||'';
    buildFormFields();
    $('sh-editor').hidden=false;
    $('sh-title').focus();
  }
  const discard=()=>!dirty||confirm('Tutup draf tanpa menyimpan perubahan?');
  function collectForms(){
    const ch=chapterById($('sh-chapter').value);
    const forms={};
    for(const id of ch.shighat){
      const input=document.querySelector(`[data-sh-form="${id}"]`);
      const arabic=(input?.value||'').trim();
      const original=originalForms[id]||{};
      const origArabic=(original.arabic||'').trim();
      if(!arabic){forms[id]={arabic:'',uncertain:false,reason:''};continue;}
      if(arabic!==origArabic){forms[id]={arabic,uncertain:false,reason:''};continue;}
      forms[id]={arabic,uncertain:original.uncertain===true,reason:original.uncertain===true?(original.reason||''):''};
    }
    return forms;
  }
  $('sh-new').onclick=()=>{if(discard())open(null,chapters[0]?.id);};
  $('sh-list').onclick=async e=>{
    const edit=e.target.closest('[data-sh-edit]'),del=e.target.closest('[data-sh-delete]');
    try{
      if(edit&&discard()){
        const id=edit.dataset.shEdit;
        const ch=fullChapters.find(c=>(c.mauzuns||[]).some(m=>m.id===id));
        const m=ch?.mauzuns.find(x=>x.id===id);
        if(m)open(m,ch.id);
      }
      if(del&&confirm('Hapus mauzun ini?')){
        const id=del.dataset.shDelete;
        await call('admin:materiShorofDelete',{id});
        if(draft?.id===id){draft=null;dirty=false;originalForms={};$('sh-editor').hidden=true;}
        await refresh();status('Mauzun dihapus.');
      }
    }catch(err){status(err.message);}
  };
  $('sh-chapter').onchange=()=>{syncInputsToDraft();dirty=true;buildFormFields();};
  $('sh-editor').oninput=()=>{dirty=true;};
  $('sh-editor').onsubmit=async e=>{
    e.preventDefault();
    const chapterId=$('sh-chapter').value;
    if(!chapterId)return status('Pilih bab dahulu.');
    const title=$('sh-title').value.trim();
    const base=$('sh-base').value.trim();
    if(!title||!base)return status('Judul dan bentuk dasar wajib diisi.');
    const forms=collectForms();
    if(!(forms.madhi?.arabic))return status('Fi‘il māḍī wajib diisi — selalu terbuka dalam permainan.');
    const button=e.submitter;button.disabled=true;const ticket=epoch;
    try{
      const r=await call('admin:materiShorofSave',{...(draft?.id?{id:draft.id}:{}),chapterId,title,base,forms});
      if(ticket!==epoch)return;
      open(r.mauzun,r.mauzun.chapter_id||r.mauzun.chapterId);
      await refresh();
      status('Mauzun tersimpan.');
    }catch(err){status(err.message);}
    finally{button.disabled=false;}
  };
  $('sh-cancel').onclick=()=>{if(discard()){dirty=false;$('sh-editor').hidden=true;}};
  window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
  return {refresh:safe(refresh),reset(){epoch++;socket.disconnect();draft=null;originalForms={};dirty=false;$('sh-editor').hidden=true;$('sh-list').replaceChildren();status('');}};
}
