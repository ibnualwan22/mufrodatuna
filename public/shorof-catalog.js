import {icon} from './learn-shared.js';

export const shorofGames = {
  tabel: {name:'Lengkapi Tabel', tag:'ISI SHIGHAT YANG HILANG', description:'Satu mauzun, satu baris tabel. Isi shighat yang hilang dari Tasrif Bab I–VI.', bg:'#f3ecf8', ink:'#8a6fa8'},
};

function illustration() {
  return '<div class="sh-card-table" lang="ar" dir="rtl"><span>فَعَلَ</span><span class="sh-card-hidden">؟</span><span>يَفْعُلُ</span></div>';
}

export function shorofCards() {
  return Object.entries(shorofGames).map(([mode,g])=>`<a class="game-card shorof-game-card" href="shorof.html?mode=${mode}" data-shorof-game="${mode}" style="--art-bg:${g.bg};--art-ink:${g.ink}"><div class="game-art sh-card-art" aria-hidden="true">${illustration()}</div><small>${g.tag}</small><h3>${g.name}</h3><p>${g.description}</p><div class="game-bottom"><span>${icon('book')} Pilih bab</span><span class="go">${icon('arrow')}</span></div></a>`).join('');
}
