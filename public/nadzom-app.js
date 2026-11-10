import {$, esc, mascot, setPose, audio, BASE} from './learn-shared.js';
import {io} from './socket.io/socket.io.esm.min.js';
import {award, shuffle} from './qiroah-core.mjs';

const socket=io({path:`${BASE}/socket.io`,autoConnect:false});
const call=(event,data={})=>new Promise((resolve,reject)=>{socket.connect();socket.timeout(10000).emit(event,data,(err,r)=>err?reject(new Error('Koneksi terputus. Silakan coba lagi.')):r?.error?reject(new Error(r.error)):resolve(r));});

const root=$('nadzom-root');
root.innerHTML=`<div class="section-heading"><div><span class="overline">LATIHAN NADZOM</span><h2>Pilih bab</h2><p>Baca baris pertama baitnya, lalu lanjutkan baris keduanya. Tanpa timer.</p></div><button class="button subtle" id="n-refresh">Muat bab</button></div><p id="n-status" role="status">Memuat bab…</p><div id="n-chapters" class="n-chapters"></div><div id="n-game" hidden><div class="n-top"><button class="text-button" id="n-back">← Pilih bab lain</button><span id="n-progress" role="status"></span></div><h3 id="n-title"></h3><p id="n-score" role="status"></p><div id="n-play"><p class="n-prompt">Lanjutkan bait ini — baris keduanya adalah…</p><p id="n-line1" class="n-ar n-line1" lang="ar" dir="rtl"></p><div id="n-options" class="answer-options"></div><div id="n-feedback" hidden><div id="n-mascot-feedback">${mascot('encourage')}</div><p id="n-full" class="n-ar" lang="ar" dir="rtl"></p><p id="n-translation" class="n-translation"></p><p id="n-feedback-text" role="status" aria-live="polite"></p><button class="button primary" id="n-next">Bait berikutnya</button></div></div><div id="n-result-panel" hidden><h3>Sesi selesai!</h3><p id="n-summary" role="status"></p><div class="n-actions"><button class="button primary" id="n-again">Main lagi</button><button class="button subtle" id="n-other">Pilih bab lain</button></div></div></div>`;
if($('n-mascot'))$('n-mascot').innerHTML=mascot('welcome');

let chapters=[], chapter=null, verses=[], queue=[], round=0, total=0, correctCount=0, active=null, answered=false, state={score:0,streak:0,best:0}, epoch=0;
const status=m=>$('n-status').textContent=m;
function stats(){$('n-score').textContent=`Skor ${state.score} · Streak ${state.streak} jawaban benar beruntun · Terbaik ${state.best}`;}
async function loadChapters(){const ticket=++epoch;$('n-refresh').disabled=true;try{const r=await call('materi:nadzomList');if(ticket!==epoch)return;chapters=r.chapters||[];
  $('n-chapters').innerHTML=chapters.map(c=>`<button class="n-chapter-card" data-n-chapter="${esc(c.id)}"><strong>${esc(c.title)}</strong><small>${c.count} bait</small></button>`).join('');
  status(chapters.length?'Pilih satu bab.':'Belum ada bait Nadzom. Minta admin menambahkan bait.');
}catch(e){status(e.message);}finally{$('n-refresh').disabled=false;}}
$('n-refresh').onclick=loadChapters;
function showPicker(){$('n-game').hidden=true;$('n-chapters').hidden=false;chapter=null;status(chapters.length?'Pilih satu bab.':'Belum ada bait Nadzom. Minta admin menambahkan bait.');}
function begin(){state={score:0,streak:0,best:0};correctCount=0;round=0;queue=shuffle(verses).slice(0,Math.min(10,verses.length));total=queue.length;active=null;
  $('n-title').textContent=chapter.title;$('n-chapters').hidden=true;$('n-game').hidden=false;$('n-result-panel').hidden=true;$('n-play').hidden=false;stats();ask();}
function ask(){active=queue[round];answered=false;$('n-progress').textContent=`Bait ${round+1} / ${total}`;$('n-line1').textContent=active.lines[0];$('n-feedback').hidden=true;setPose($('n-mascot-feedback'),'encourage');
  const distractors=shuffle(verses.filter(v=>v.id!==active.id).map(v=>v.lines[1])).slice(0,3);
  const options=shuffle([active.lines[1],...distractors]);
  $('n-options').replaceChildren(...options.map(value=>{const b=document.createElement('button');b.className='answer-option';b.innerHTML=`<span class="ar" lang="ar" dir="rtl">${esc(value)}</span>`;b.onclick=()=>answer(value,b);return b;}));
}
function answer(value,button){if(!active||answered)return;answered=true;const correct=value===active.lines[1];if(correct)correctCount++;state=award(state,correct);stats();
  $('n-options').querySelectorAll('button').forEach(b=>{b.disabled=true;if(b.querySelector('.ar').textContent===active.lines[1])b.classList.add('correct');});
  if(!correct)button.classList.add('selected');
  $('n-full').textContent=active.lines.join('\n');
  $('n-translation').textContent=active.translation||'';$('n-translation').hidden=!active.translation;
  $('n-feedback-text').textContent=correct?`Tepat sekali! +100. ${state.streak>0&&state.streak%5===0?`${state.streak} jawaban benar beruntun!`:'Satu langkah lebih dekat hafal.'}`:`Belum tepat. Bait lengkapnya ada di atas — baca sekali lagi, lalu lanjut. Streak kembali ke 0; skor yang sudah diperoleh tetap milikmu.`;
  $('n-feedback').hidden=false;setPose($('n-mascot-feedback'),correct?'correct':'thinking',correct);audio.effect(correct?'correct':'wrong');
  $('n-next').textContent=round+1<total?'Bait berikutnya':'Lihat hasil';
}
function next(){round++;if(round>=total){showResult();return;}ask();}
function showResult(){$('n-play').hidden=true;$('n-result-panel').hidden=false;$('n-progress').textContent='Selesai';
  $('n-summary').textContent=`Skor ${state.score} · ${correctCount} benar dari ${total} bait · Streak terbaik ${state.best}.`;
  if(correctCount===total)audio.effect('complete');
}
$('n-next').onclick=next;
$('n-again').onclick=()=>{if(chapter)begin();};
$('n-other').onclick=showPicker;
$('n-back').onclick=showPicker;
$('n-chapters').onclick=async e=>{const b=e.target.closest('[data-n-chapter]');if(!b)return;const ticket=++epoch;try{const r=await call('materi:nadzomGet',{chapterId:b.dataset.nChapter});if(ticket!==epoch)return;chapter=r.chapter;
  verses=(chapter.verses||[]).filter(v=>v.lines&&v.lines.length>=2);
  if(verses.length<2){status(`Bab “${chapter.title}” baru punya ${verses.length} bait yang lengkap, belum cukup untuk permainan (butuh minimal 2 bait).`);return;}
  begin();}catch(err){status(err.message);}};
loadChapters();
