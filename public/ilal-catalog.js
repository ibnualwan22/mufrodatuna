import {icon} from './learn-shared.js';

// Label proses I‘lal (kontrak server: process berisi subset dari lima proses ini).
export const processLabels = {
  qalb:'Bil-qalb (penggantian huruf)',
  naql:'Bin-naql (pemindahan harakat)',
  hadhf:'Bil-ḥadhf (pembuangan)',
  taskin:'Iskān (menjadikan sukun)',
  idgham:'Idghām (melebur huruf sejenis)',
};

export const ilalGames = {
  langkah: {name:'Urutkan Langkah', tag:'SUSUN DARI AWAL', description:'Susun langkah-langkah i‘lal dari bentuk asal sampai bentuk akhir, satu demi satu.', bg:'#f5e8c4', ink:'#806313'},
};

// Illustrations use the same paper tiles, soft colors and outline weight as the other games.
function illustration(mode) {
  if (mode==='langkah') return '<div class="q-card-sentence" lang="ar" dir="rtl"><span>قَوَلَ</span><span class="q-card-active">←</span><span>قَالَ</span></div><span class="q-card-connector"></span><span class="q-card-label">i‘lal</span>';
  return '';
}

export function ilalCards() {
  return Object.entries(ilalGames).map(([mode,g])=>`<a class="game-card ilal-game-card" href="ilal.html?mode=${mode}" data-ilal-game="${mode}" style="--art-bg:${g.bg};--art-ink:${g.ink}"><div class="game-art ilal-card-art" aria-hidden="true">${illustration(mode)}</div><small>${g.tag}</small><h3>${g.name}</h3><p>${g.description}</p><div class="game-bottom"><span>${icon('book')} Pilih kaidah</span><span class="go">${icon('arrow')}</span></div></a>`).join('');
}
