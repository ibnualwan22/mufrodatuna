import {$, esc, icon, mascot, setPose, audio, BASE} from './learn-shared.js';
import {io} from './socket.io/socket.io.esm.min.js';
import {shuffle, award} from './qiroah-core.mjs';
import {processLabels} from './ilal-catalog.js';

// Game "Urutkan Langkah": susun langkah-langkah i‘lal dari bentuk asal
// sampai bentuk akhir, satu kartu setiap kali, sesuai urutan dari awal.
const socket=io({path:`${BASE}/socket.io`,autoConnect:false});
const call=(event,data={})=>new Promise((resolve,reject)=>{socket.connect();socket.timeout(10000).emit(event,data,(err,r)=>err?reject(new Error('Koneksi terputus. Silakan coba lagi.')):r?.error?reject(new Error(r.error)):resolve(r));});

const TARGET_CARDS=4, MAX_EXAMPLES=8;
const root=$('ilal-root');
if($('ilal-mascot'))$('ilal-mascot').innerHTML=mascot('welcome');
root.innerHTML=`<div class="section-heading il-catalog-heading"><div><span class="overline muted">PILIH KAIDAH</span><h2>Kaidah untuk diurutkan</h2><p class="muted" id="il-status" role="status">Memuat kaidah…</p></div><button class="button subtle" id="il-refresh">Muat ulang</button></div>
<div id="il-picker"></div>
<div id="il-game" hidden>
<div class="il-game-top"><button class="text-button" id="il-back">← Pilih kaidah lain</button><span id="il-mode-label">Urutkan Langkah</span></div>
<h2 id="il-rule-title"></h2><p class="il-process" id="il-rule-process"></p>
<p id="il-progress" class="il-progress" role="status"></p><p id="il-score" class="il-score" role="status"></p>
<div class="il-example"><p class="il-example-label" id="il-example-label" lang="ar" dir="rtl"></p><p id="il-example-text" lang="ar" dir="rtl"></p><p id="il-example-note" class="muted" hidden></p></div>
<h3>Urutan langkahmu</h3><ol id="il-sequence" class="il-sequence"></ol>
<h3>Pilih langkah berikutnya</h3><div id="il-cards" class="il-cards"></div>
<div class="il-feedback-row"><div id="il-mascot">${mascot('encourage')}</div><p id="il-feedback" role="status" aria-live="polite"></p></div>
<div id="il-summary" class="il-summary" hidden></div>
<button class="button primary" id="il-next" hidden>Contoh berikutnya</button>
</div>
<div id="il-result" class="result-layout" hidden><div id="il-result-mascot"></div><span class="overline">SELESAI</span><h1>Jejak i‘lal selesai.</h1><p id="il-result-copy"></p><div class="result-stats"><div class="result-stat"><strong id="il-result-score">0</strong><small>Skor</small></div><div class="result-stat"><strong id="il-result-steps">0/0</strong><small>Langkah benar</small></div><div class="result-stat"><strong id="il-result-streak">0</strong><small>Streak terbaik</small></div></div><div class="result-actions"><button class="button primary" id="il-again">Main lagi</button><button class="button subtle" id="il-pick">Pilih kaidah lain</button></div></div>`;

let groups=[], rules=[], rule=null, queue=[], sessionTotal=0, roundNo=0, round=null;
let state={score:0,streak:0,best:0}, firstTry=0, totalSteps=0, epoch=0;

// Server mengirim group_id pada daftar kaidah (kontrak menyebutnya group).
const groupOf=r=>groups.find(g=>g.id===(r.group_id ?? r.group));
const processText=list=>(list||[]).map(p=>processLabels[p]||p).join(' · ');
// Sisi langkah yang kosong ('' atau null) berarti bentuk antara belum pasti.
const side=v=>(v===null||v===undefined||v==='')?'?':v;
const stepNeedsCheck=s=>(s.before===null||s.before===undefined||s.before==='')||(s.after===null||s.after===undefined||s.after==='');
function stepHtml(s){
  return `<span class="il-step-form" lang="ar" dir="rtl">${esc(side(s.before))} <i>→</i> ${esc(side(s.after))}</span>${stepNeedsCheck(s)?'<small class="il-verify">bentuk antara perlu verifikasi</small>':''}`;
}
function updateScore(){$('il-score').textContent=`Skor ${state.score} · Streak ${state.streak} jawaban benar beruntun · Terbaik ${state.best}`;}
function showPicker(){$('il-game').hidden=true;$('il-result').hidden=true;$('il-picker').hidden=false;document.querySelector('.il-catalog-heading').hidden=false;round=null;}

function renderPicker(){
  $('il-picker').innerHTML=groups.map((g,i)=>{
    const rs=rules.filter(r=>(r.group_id ?? r.group)===g.id);
    return `<section class="il-group"><div class="il-group-title"><span class="il-group-number">${String(i+1).padStart(2,'0')}</span><div><small>KELOMPOK · ${esc(g.range||'')}</small><h2>${esc(g.title)}</h2><p class="muted">${esc(g.description||'')}</p></div></div><div class="il-rule-list">${rs.map(r=>`<button class="il-rule-card" data-il-rule="${r.id}"><span class="il-rule-icon">ع</span><span><b>${esc(r.title)}</b><small>${esc(processText(r.process))}</small></span><span class="il-rule-arrow">${icon('arrow')}</span></button>`).join('')||'<p class="muted">Belum ada kaidah pada kelompok ini.</p>'}</div></section>`;
  }).join('')||'<div class="state-panel">Belum ada kaidah I‘lal. Admin dapat menambahkan kaidah pertama.</div>';
}
async function load(){
  const ticket=++epoch;$('il-status').textContent='Memuat kaidah…';
  try{const r=await call('materi:ilalList');if(ticket!==epoch)return;groups=r.groups||[];rules=r.rules||[];renderPicker();$('il-status').textContent=rules.length?'Pilih kaidah yang ingin kamu latih.':'Belum ada kaidah I‘lal. Admin dapat menambahkan kaidah pertama.';}
  catch(e){if(ticket===epoch)$('il-status').textContent=e.message;}
}
async function selectRule(id){
  const ticket=++epoch;
  try{const r=await call('materi:ilalGet',{id:Number(id)});if(ticket!==epoch)return;rule=r.rule;startSession();}
  catch(e){$('il-status').textContent=e.message;}
}
function startSession(){
  state={score:0,streak:0,best:0};firstTry=0;totalSteps=0;roundNo=0;
  queue=shuffle([...(rule.simulation?.examples||[])].filter(e=>(e.steps||[]).length)).slice(0,MAX_EXAMPLES);
  sessionTotal=queue.length;
  $('il-picker').hidden=true;document.querySelector('.il-catalog-heading').hidden=true;
  $('il-game').hidden=false;$('il-result').hidden=true;
  $('il-rule-title').textContent=rule.title;
  $('il-rule-process').textContent=processText(rule.process);
  if(!queue.length){$('il-feedback').textContent='Kaidah ini belum memiliki contoh. Minta admin menambahkan contoh.';$('il-cards').replaceChildren();$('il-sequence').replaceChildren();$('il-example-label').textContent='';$('il-example-text').textContent='';$('il-progress').textContent='';updateScore();return;}
  nextRound();
}
function nextRound(){
  const example=queue.shift();
  if(!example){finish();return;}
  roundNo++;
  const correct=example.steps||[];
  const others=(rule.simulation?.examples||[]).filter(e=>e!==example).flatMap(e=>e.steps||[]);
  const distractors=shuffle(others).slice(0,Math.max(0,TARGET_CARDS-correct.length));
  round={example,cards:shuffle([
    ...correct.map((s,i)=>({step:s,correct:true,index:i,tried:false,done:false,disabled:false})),
    ...distractors.map(s=>({step:s,correct:false,tried:false,done:false,disabled:false})),
  ]),placed:0,total:correct.length};
  totalSteps+=correct.length;
  renderRound();
}
function renderRound(){
  const ex=round.example;
  $('il-progress').textContent=`Contoh ${roundNo} dari ${sessionTotal} · Kaidah: ${rule.title}`;
  updateScore();
  $('il-example-label').textContent=ex.label||'';
  $('il-example-text').textContent=ex.text||'';
  $('il-example-note').hidden=!ex.note;$('il-example-note').textContent=ex.note||'';
  $('il-sequence').replaceChildren();
  $('il-sequence').insertAdjacentHTML('beforeend','<li class="il-seq-empty">Ketuk kartu langkah sesuai urutan dari awal.</li>');
  $('il-cards').replaceChildren(...round.cards.map(card=>{
    const b=document.createElement('button');b.className='il-step-card';b.innerHTML=stepHtml(card.step);
    b.onclick=()=>tapCard(card,b);return b;
  }));
  $('il-feedback').textContent='Susun langkah dari awal: bentuk asal berubah menjadi apa dulu?';
  setPose($('il-mascot'),'encourage');
  $('il-summary').hidden=true;$('il-next').hidden=true;
}
function tapCard(card,el){
  if(!round||card.done||card.disabled)return;
  if(card.correct&&card.index===round.placed){
    card.done=true;round.placed++;
    if(!card.tried)firstTry++;
    state=award(state,true);
    el.disabled=true;el.classList.add('is-placed');
    const li=document.createElement('li');li.className='il-seq-item';
    li.innerHTML=`${stepHtml(card.step)}<span class="il-step-explain"><span lang="ar" dir="rtl">${esc(card.step.arabic||'')}</span><span>${esc(card.step.indonesian||'')}</span></span>`;
    const empty=$('il-sequence').querySelector('.il-seq-empty');if(empty)empty.remove();
    $('il-sequence').append(li);
    $('il-feedback').textContent=card.step.indonesian||'Tepat. Lanjutkan langkah berikutnya.';
    setPose($('il-mascot'),'correct',true);audio.effect('correct');updateScore();
    if(round.placed===round.total)completeRound();
  }else{
    card.tried=true;state=award(state,false);
    el.classList.add('shake');
    setTimeout(()=>el.classList.remove('shake'),450);
    if(!card.correct){card.disabled=true;el.disabled=true;el.classList.add('is-dead');}
    $('il-feedback').textContent=card.correct?'Langkah ini benar, tapi belum gilirannya. Perhatikan bentuk sebelumnya — langkah mana yang mengubahnya dulu?':'Bukan langkah dari contoh ini. Perhatikan perubahan bentuknya dan coba lagi.';
    setPose($('il-mascot'),'thinking');audio.effect('wrong');updateScore();
  }
}
function completeRound(){
  audio.effect('complete');
  const r=rule, d=r.diagram||{};
  $('il-summary').hidden=false;
  $('il-summary').innerHTML=`<h3>Ringkasan kaidah</h3><p><b>${esc(r.title)}</b> — ${esc(r.summary||'')}</p><p>${esc(r.condition||'')}</p><p class="il-diagram" lang="ar" dir="rtl">${esc(d.from||'')} → ${esc(d.to||'')}</p><p class="muted">${esc(r.change||'')}${r.change&&r.outcome?' ':''}${esc(r.outcome||'')}</p><p class="muted">Simulasi: <span lang="ar" dir="rtl">${esc(r.simulation?.arabic||'')}</span> — ${esc(r.simulation?.indonesian||'')}</p>`;
  $('il-feedback').textContent='Semua langkah tersusun urut. Bagus sekali!';
  setPose($('il-mascot'),'complete',true);
  $('il-next').hidden=false;$('il-next').textContent=queue.length?'Contoh berikutnya':'Lihat hasil';
}
function finish(){
  $('il-game').hidden=true;$('il-result').hidden=false;
  $('il-result-mascot').innerHTML=mascot('complete');
  $('il-result-copy').textContent=`Kaidah ${rule.title} selesai. Kamu menyusun ${totalSteps} langkah dari ${sessionTotal} contoh.`;
  $('il-result-score').textContent=state.score;
  $('il-result-steps').textContent=`${firstTry}/${totalSteps}`;
  $('il-result-streak').textContent=state.best;
  audio.effect('complete');
}
$('il-refresh').onclick=load;
$('il-back').onclick=showPicker;
$('il-next').onclick=nextRound;
$('il-again').onclick=startSession;
$('il-pick').onclick=showPicker;
$('il-picker').onclick=e=>{const b=e.target.closest('[data-il-rule]');if(b)selectRule(b.dataset.ilRule);};
load();
