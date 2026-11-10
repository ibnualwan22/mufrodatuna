import {icon} from './learn-shared.js';

export const nadzomGames = {
  lanjutkan: {name:'Lanjutkan Nadzom', tag:'INGAT BAIT BERIKUTNYA', description:'Diberi baris pertama sebuah bait Imrithi. Pilih baris keduanya yang benar.', bg:'#f5e8c4', ink:'#806313'},
};

function illustration() {
  return '<span class="art-icon">'+icon('book')+'</span>';
}

export function nadzomCards() {
  return Object.entries(nadzomGames).map(([mode,g])=>`<a class="game-card nadzom-game-card" href="nadzom.html?mode=${mode}" data-nadzom-game="${mode}" style="--art-bg:${g.bg};--art-ink:${g.ink}"><div class="game-art" aria-hidden="true">${illustration()}</div><small>${g.tag}</small><h3>${g.name}</h3><p>${g.description}</p><div class="game-bottom"><span>${icon('book')} Pilih bab</span><span class="go">${icon('arrow')}</span></div></a>`).join('');
}
