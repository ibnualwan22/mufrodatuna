import {$, esc, BASE} from './learn-shared.js';
import {io} from './socket.io/socket.io.esm.min.js';

export function initNadzomAdmin(getPassword) {
  const socket=io({path:`${BASE}/socket.io`,autoConnect:false});
  const root=document.createElement('section');root.className='nadzom';root.id='nadzom-admin';
  root.innerHTML=`<div class="section-heading"><div><h2>Nadzom Imrithi</h2><p>Susun bait per bab; pemain melanjutkan baris kedua dari baris pertama.</p></div><button class="button primary" id="n-new">Tambah bait</button></div>
    <p id="n-status" role="status"></p><div id="n-list"></div>
    <form id="n-editor" hidden><h3>Editor bait Nadzom</h3><label for="n-chapter">Bab</label><select id="n-chapter" required></select>
    <label for="n-number">Nomor bait</label><input id="n-number" type="number" min="1" required>
    <label for="n-arabic">Teks Arab (harakat dipertahankan)</label><textarea id="n-arabic" lang="ar" dir="rtl" rows="4" required></textarea>
    <p class="q-muted">Dua baris — pisahkan dengan *** atau baris baru.</p>
    <label for="n-translation">Terjemahan</label><input id="n-translation" maxlength="500">
    <div class="dialog-actions"><button class="button primary" type="submit">Simpan bait</button><button type="button" class="button subtle" id="n-cancel">Batal</button></div></form>`;
  $('editor-panel').append(root);
  let chapters=[], verseById=new Map(), verseChapter=new Map(), versesByChapter=new Map(), draft=null, epoch=0;
  const status=m=>$('n-status').textContent=m;
  const call=(event,data={})=>new Promise((resolve,reject)=>{
    socket.connect();socket.timeout(10000).emit(event,data,(err,r)=>err?reject(new Error('Koneksi terputus. Coba lagi; draf tetap tersedia.')):r?.error?reject(new Error(r.error)):resolve(r));
  });
  const adminCall=(event,data={})=>new Promise((resolve,reject)=>{
    socket.connect();socket.timeout(10000).emit(event,{...data,password:getPassword()},(err,r)=>err?reject(new Error('Koneksi terputus. Coba lagi; draf tetap tersedia.')):r?.error?reject(new Error(r.error)):resolve(r));
  });
  const safe=fn=>async()=>{try{await fn();}catch(e){status(e.message);}};
  async function refresh(){const ticket=epoch;const r=await call('materi:nadzomList');if(ticket!==epoch)return;chapters=r.chapters||[];
    $('n-chapter').innerHTML=chapters.map(c=>`<option value="${esc(c.id)}">${esc(c.title)}</option>`).join('');
    const details=await Promise.all(chapters.map(c=>call('materi:nadzomGet',{chapterId:c.id}).catch(()=>({chapter:{...c,verses:[]}}))));
    if(ticket!==epoch)return;
    verseById=new Map();verseChapter=new Map();versesByChapter=new Map();
    for(const d of details){const ch=d.chapter;const verses=[...(ch.verses||[])].sort((a,b)=>a.number-b.number);versesByChapter.set(String(ch.id),verses);for(const v of verses){verseById.set(String(v.id),v);verseChapter.set(String(v.id),ch.id);}}
    $('n-list').innerHTML=details.map(d=>{const ch=d.chapter;const verses=versesByChapter.get(String(ch.id))||[];
      return `<section class="q-admin-chapter"><h3>${esc(ch.title)}</h3>${verses.map(v=>`<div class="q-row"><div><strong>Bait ${v.number}</strong> · <span lang="ar" dir="rtl">${esc(v.lines?.[0]||v.arabic||'')}</span></div><button type="button" class="text-button" data-n-edit="${esc(v.id)}">Ubah</button><button type="button" class="text-button" data-n-delete="${esc(v.id)}">Hapus</button></div>`).join('')||'<p class="q-muted">Belum ada bait di bab ini.</p>'}</section>`;}).join('')||'<p>Belum ada bait Nadzom.</p>';
  }
  function open(verse,chapterId){draft=verse||null;
    if(verse){$('n-chapter').value=String(verseChapter.get(String(verse.id))??chapterId??'');$('n-number').value=verse.number;$('n-arabic').value=verse.arabic||(verse.lines||[]).join('\n');$('n-translation').value=verse.translation||'';}
    else{$('n-chapter').value=String(chapterId??chapters[0]?.id??'');const list=versesByChapter.get($('n-chapter').value)||[];$('n-number').value=list.length?Math.max(...list.map(v=>v.number))+1:1;$('n-arabic').value='';$('n-translation').value='';}
    $('n-editor').hidden=false;$('n-number').focus();
  }
  $('n-new').onclick=()=>open(null);
  $('n-list').onclick=async e=>{const edit=e.target.closest('[data-n-edit]'),del=e.target.closest('[data-n-delete]');try{
    if(edit){const verse=verseById.get(edit.dataset.nEdit);if(verse)open(verse);}
    if(del&&confirm('Hapus bait ini?')){const id=del.dataset.nDelete;await adminCall('admin:materiNadzomDelete',{id});if(draft&&String(draft.id)===id){draft=null;$('n-editor').hidden=true;}await refresh();status('Bait dihapus.');}
  }catch(err){status(err.message);}};
  $('n-chapter').onchange=()=>{if(!draft){const list=versesByChapter.get($('n-chapter').value)||[];$('n-number').value=list.length?Math.max(...list.map(v=>v.number))+1:1;}};
  $('n-editor').onsubmit=async e=>{e.preventDefault();const chapterId=chapters.find(c=>String(c.id)===$('n-chapter').value)?.id??$('n-chapter').value;const number=Number($('n-number').value);const arabic=$('n-arabic').value.trim();
    if(!Number.isInteger(number)||number<1)return status('Nomor bait harus bilangan bulat minimal 1.');
    if(!arabic)return status('Teks Arab wajib diisi.');
    const button=e.submitter;button.disabled=true;const ticket=epoch;try{await adminCall('admin:materiNadzomSave',{...(draft?.id?{id:draft.id}:{}),chapterId,number,arabic,translation:$('n-translation').value.trim()});if(ticket!==epoch)return;draft=null;$('n-editor').hidden=true;await refresh();status('Bait tersimpan.');}catch(err){status(err.message);}finally{button.disabled=false;}};
  $('n-cancel').onclick=()=>{draft=null;$('n-editor').hidden=true;};
  return {refresh:safe(refresh),reset(){epoch++;socket.disconnect();draft=null;$('n-editor').hidden=true;$('n-list').replaceChildren();status('');}};
}
