import {$, esc, mascot, setPose, audio, BASE} from './learn-shared.js';
import {io} from './socket.io/socket.io.esm.min.js';
import {shuffle, award} from './qiroah-core.mjs';

const socket=io({path:`${BASE}/socket.io`,autoConnect:false});
const call=(event,data={})=>new Promise((resolve,reject)=>{socket.connect();socket.timeout(10000).emit(event,data,(err,r)=>err?reject(new Error('Koneksi terputus. Silakan coba lagi.')):r?.error?reject(new Error(r.error)):resolve(r));});

const root=$('shorof-root');
if($('sh-mascot'))$('sh-mascot').innerHTML=mascot('welcome');
root.innerHTML=`<div class="section-heading"><div><span class="overline">PILIH BAB</span><h2>Bab Tasrif</h2><p>Pilih bab, lalu lengkapi shighat yang hilang. Fi‘il māḍī selalu terbuka.</p></div><button class="button subtle" id="sh-refresh">Muat bab</button></div>
<p id="sh-status" role="status">Memuat bab…</p>
<div id="sh-chapters"></div>
<div id="sh-play" hidden>
<div class="sh-play-top"><button class="text-button" id="sh-back">← Pilih bab lain</button><span id="sh-chapter-label"></span></div>
<h2 id="sh-title"></h2>
<p id="sh-pattern" class="sh-pattern"></p>
<p id="sh-score" role="status"></p>
<div class="sh-table-wrap"><table class="sh-table" id="sh-table" dir="rtl"></table></div>
<div id="sh-question" hidden>
<div id="sh-mascot-q">${mascot('encourage')}</div>
<h3 id="sh-prompt"></h3>
<div id="sh-options" class="answer-options"></div>
<p id="sh-feedback" role="status" aria-live="polite"></p>
<p id="sh-uncertain-note" class="sh-uncertain-note" hidden></p>
</div>
<button class="button primary" id="sh-next" hidden>Mauzun berikutnya</button>
</div>
<div id="sh-result" hidden></div>`;

let chapters=[], chapter=null, rounds=[], roundIndex=0, activeCell=null, answered=new Set();
let state={score:0,streak:0,best:0}, correctCount=0, answeredCount=0, totalCells=0, epoch=0;
const status=m=>$('sh-status').textContent=m;
const headerById=id=>(chapter?.columnHeaders||[]).find(h=>h.id===id);
const filledNonMadhi=m=>chapter.shighat.filter(id=>id!=='madhi'&&(m.forms[id]?.arabic||'').trim());
function updateScore(){$('sh-score').textContent=`Skor ${state.score} · Streak ${state.streak} · Terbaik ${state.best} · Mauzun ${roundIndex+1}/${rounds.length} · ${answeredCount}/${totalCells} sel terjawab`;}

async function loadChapters(){
  const ticket=++epoch;
  $('sh-refresh').disabled=true;
  try{
    const r=await call('materi:shorofList',{});
    if(ticket!==epoch)return;
    chapters=r.chapters||[];
    $('sh-chapters').innerHTML=chapters.map(c=>`<button class="sh-chapter-card" data-sh-chapter="${esc(c.id)}"><span class="sh-chapter-number">${String(c.number).padStart(2,'0')}</span><span class="sh-chapter-text"><b>${esc(c.title)}</b><small>${esc(c.pattern)}${c.representative?` · contoh ${esc(c.representative)}`:''} · ${c.count} mauzun</small></span><span class="sh-chapter-arrow">→</span></button>`).join('')||'<p>Belum ada bab Tasrif.</p>';
    status(chapters.length?'Pilih bab yang ingin kamu latih.':'Belum ada bab Tasrif. Minta admin menambahkan materi.');
  }catch(e){if(ticket!==epoch)status(e.message);}
  finally{$('sh-refresh').disabled=false;}
}
function showChapters(){
  $('sh-play').hidden=true;$('sh-result').hidden=true;$('sh-chapters').hidden=false;
  status(chapters.length?'Pilih bab yang ingin kamu latih.':'Belum ada bab Tasrif.');
}
async function startChapter(chapterId){
  const ticket=++epoch;
  try{
    const r=await call('materi:shorofGet',{chapterId});
    if(ticket!==epoch)return;
    chapter=r.chapter;
    const playable=(chapter.mauzuns||[]).filter(m=>filledNonMadhi(m).length>0);
    if(!playable.length){status('Bab ini belum memiliki mauzun yang bisa dilatih.');return;}
    rounds=shuffle(playable).slice(0,5).map(m=>({mauzun:m,hidden:shuffle(filledNonMadhi(m)).slice(0,3)}));
    totalCells=rounds.reduce((n,x)=>n+x.hidden.length,0);
    state={score:0,streak:0,best:0};correctCount=0;answeredCount=0;roundIndex=0;
    $('sh-chapters').hidden=true;$('sh-result').hidden=true;$('sh-play').hidden=false;
    $('sh-chapter-label').textContent=`${chapter.title} · Pola ${chapter.pattern}`;
    $('sh-title').textContent=chapter.title;
    $('sh-pattern').textContent=`Pola ${chapter.pattern}${chapter.representative?` · contoh ${chapter.representative}`:''} · ${chapter.mauzuns.length} mauzun`;
    status('');
    renderRound();
  }catch(e){status(e.message);}
}
function renderRound(){
  const round=rounds[roundIndex],m=round.mauzun;
  activeCell=null;answered=new Set();
  $('sh-question').hidden=true;$('sh-next').hidden=true;$('sh-uncertain-note').hidden=true;
  const head=chapter.shighat.map(id=>{
    const h=headerById(id);
    return `<th scope="col"><span class="sh-col-name">${esc(h?.name||id)}</span>${h?.arabic?`<span class="sh-col-ar" lang="ar" dir="rtl">${esc(h.arabic)}</span>`:''}</th>`;
  }).join('');
  const cells=chapter.shighat.map(id=>{
    const h=headerById(id);
    const label=esc(h?.name||id);
    const form=m.forms[id]||{};
    const arabic=(form.arabic||'').trim();
    if(!arabic)return `<td class="sh-empty" data-label="${label}">–</td>`;
    const uncertainAttr=form.uncertain?` title="${esc(form.reason||'Bentuk ini masih perlu verifikasi')}"`:'';
    const uncertainCls=form.uncertain?' sh-uncertain':'';
    if(id==='madhi')return `<td class="sh-open${uncertainCls}" data-label="${label}"${uncertainAttr}><span lang="ar" dir="rtl">${esc(arabic)}</span></td>`;
    if(round.hidden.includes(id)){
      return `<td class="sh-hidden" data-label="${label}"><button type="button" class="sh-hidden-cell" data-sh-cell="${esc(id)}" aria-label="Isi ${label}">?</button></td>`;
    }
    return `<td class="sh-open${uncertainCls}" data-label="${label}"${uncertainAttr}><span lang="ar" dir="rtl">${esc(arabic)}</span></td>`;
  }).join('');
  $('sh-table').innerHTML=`<thead><tr>${head}</tr></thead><tbody><tr>${cells}</tr></tbody>`;
  updateScore();
}
function buildOptions(shighatId){
  const m=rounds[roundIndex].mauzun;
  const correct=(m.forms[shighatId]?.arabic||'').trim();
  const clean=list=>[...new Set(list)].map(a=>(a||'').trim()).filter(a=>a&&a!==correct);
  const pool=[...shuffle(clean((chapter.mauzuns||[]).filter(x=>x.id!==m.id).map(x=>x.forms[shighatId]?.arabic)))];
  if(pool.length<3){
    for(const v of shuffle(clean(chapter.shighat.filter(id=>id!==shighatId).map(id=>m.forms[id]?.arabic))))
      if(pool.length<3&&!pool.includes(v))pool.push(v);
  }
  if(pool.length<3){
    for(const v of shuffle(clean((chapter.mauzuns||[]).filter(x=>x.id!==m.id).flatMap(x=>chapter.shighat.filter(id=>id!==shighatId).map(id=>x.forms[id]?.arabic)))))
      if(pool.length<3&&!pool.includes(v))pool.push(v);
  }
  return shuffle([correct,...pool.slice(0,3)]);
}
function askCell(shighatId){
  if(answered.has(shighatId))return;
  activeCell=shighatId;
  const h=headerById(shighatId);
  $('sh-question').hidden=false;
  $('sh-prompt').textContent=`Shighat apa yang hilang pada kolom ${h?.name||shighatId}?`;
  $('sh-feedback').textContent='Pilih jawabanmu. Tidak perlu terburu-buru.';
  $('sh-uncertain-note').hidden=true;
  setPose($('sh-mascot-q'),'encourage');
  $('sh-options').replaceChildren(...buildOptions(shighatId).map((v,i)=>{
    const b=document.createElement('button');
    b.className='answer-option';
    b.innerHTML=`<span class="option-number">${i+1}</span><span class="ar" lang="ar" dir="rtl">${esc(v)}</span>`;
    b.onclick=()=>answer(v);
    return b;
  }));
  $('sh-question').scrollIntoView({block:'nearest'});
}
function answer(value){
  if(!activeCell||answered.has(activeCell))return;
  const m=rounds[roundIndex].mauzun;
  const form=m.forms[activeCell]||{};
  const correct=(form.arabic||'').trim();
  const isCorrect=value===correct;
  answered.add(activeCell);
  answeredCount++;
  if(isCorrect)correctCount++;
  state=award(state,isCorrect);
  const cell=document.querySelector(`[data-sh-cell="${activeCell}"]`);
  if(cell){
    const td=cell.closest('td');
    const span=document.createElement('span');
    span.lang='ar';span.dir='rtl';span.textContent=correct;
    td.replaceChildren(span);
    td.className=isCorrect?'sh-revealed sh-revealed-correct':'sh-revealed sh-revealed-wrong';
    if(form.uncertain){td.classList.add('sh-uncertain');td.title=form.reason||'Bentuk ini masih perlu verifikasi';}
  }
  $('sh-options').querySelectorAll('button').forEach(b=>{
    b.disabled=true;
    const text=b.querySelector('.ar')?.textContent;
    if(text===correct)b.classList.add('correct');
    if(!isCorrect&&text===value)b.classList.add('incorrect');
  });
  $('sh-feedback').textContent=isCorrect?`Tepat sekali! +100.${state.streak>0&&state.streak%5===0?` ${state.streak} jawaban benar beruntun!`:''}`:`Belum tepat. Bentuk yang benar: ${correct}. Streak kembali ke 0; skor yang sudah diperoleh tetap milikmu.`;
  const note=$('sh-uncertain-note');
  if(form.uncertain){note.hidden=false;note.textContent=`⚠ Bentuk ini masih perlu verifikasi${form.reason?`: ${form.reason}`:'.'}`;}
  else note.hidden=true;
  setPose($('sh-mascot-q'),isCorrect?'correct':'thinking',false);
  audio.effect(isCorrect?'correct':'wrong');
  updateScore();
  if(answered.size===rounds[roundIndex].hidden.length)$('sh-next').hidden=false;
}
function showResult(){
  $('sh-play').hidden=true;
  const r=$('sh-result');
  r.hidden=false;
  r.innerHTML=`<div class="sh-result-card"><span class="overline">SELESAI</span><h2>Bagus sekali!</h2><p>Skor <b>${state.score}</b> · ${correctCount}/${totalCells} sel benar · Streak terbaik ${state.best}</p><div class="sh-result-actions"><button class="button primary" id="sh-again">Main lagi</button><button class="button subtle" id="sh-other">Pilih bab lain</button></div></div>`;
  $('sh-again').onclick=()=>startChapter(chapter.id);
  $('sh-other').onclick=showChapters;
  audio.effect('complete');
}
$('sh-refresh').onclick=loadChapters;
$('sh-chapters').onclick=e=>{const b=e.target.closest('[data-sh-chapter]');if(b)startChapter(b.dataset.shChapter);};
$('sh-back').onclick=showChapters;
$('sh-table').onclick=e=>{const b=e.target.closest('[data-sh-cell]');if(b)askCell(b.dataset.shCell);};
$('sh-table').onkeydown=e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('[data-sh-cell]')){e.preventDefault();e.target.click();}};
$('sh-next').onclick=()=>{roundIndex++;if(roundIndex>=rounds.length)showResult();else renderRound();};
loadChapters();
