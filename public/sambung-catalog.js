import { icon } from './learn-shared.js';

export const sambungGames = {
  surah: {
    name: 'Sambung Ayat — Pilih Surah',
    tag: 'PILIH SURAH · SAMPAI SELESAI',
    description: 'Pilih surah dari Al-Qur’an, lalu sambung terus sampai selesai dengan 5 nyawa.',
    bg: '#fff7df',
    ink: '#90742c',
  },
  random: {
    name: 'Sambung Ayat — Mode Acak',
    tag: 'TANTANGAN ACAK',
    description: 'Dapat potongan awal ayat secara acak (Juz 30 atau semua surah), lalu lanjutkan.',
    bg: '#f5e8c4',
    ink: '#806313',
  },
};

function illustration(mode) {
  if (mode === 'surah') {
    return '<div class="q-card-sentence" lang="ar" dir="rtl"><span>عَمَّ</span><span class="q-card-active">؟</span></div><span class="q-card-label">114 Surah</span>';
  }
  return '<div class="q-card-word" lang="ar" dir="rtl">بِسْمِ</div><span class="q-card-label">Ayat Acak</span>';
}

export function tahfidzCards() {
  return Object.entries(sambungGames).map(([mode, g]) => (
    `<a class="game-card qiroah-game-card" href="sambung-ayat.html?mode=${mode}" data-sambung-game="${mode}" style="--art-bg:${g.bg};--art-ink:${g.ink}">`
    + `<div class="game-art q-card-art" aria-hidden="true">${illustration(mode)}</div>`
    + `<small>${g.tag}</small><h3>${g.name}</h3><p>${g.description}</p>`
    + `<div class="game-bottom"><span>${icon('book')} ${mode === 'surah' ? 'Pilih surah' : 'Mulai acak'}</span><span class="go">${icon('arrow')}</span></div>`
    + `</a>`
  )).join('');
}
