import { icon } from './learn-shared.js';

export const kalamGames = {
  tema: {
    name: 'Roleplay Bertema',
    tag: 'SIMULASI DIALOG PROGRAM',
    description: 'Berlatih percakapan Arab sesuai tema programmu (di pasar, perkenalan, kelas, dan lainnya).',
    bg: '#fff6db',
    ink: '#a18736',
    cta: 'Pilih tema',
  },
  bebas: {
    name: 'Obrolan Bebas',
    tag: 'MUHADATSAH HURRAH',
    description: 'Ngobrol santai dalam bahasa Arab fusha sederhana tentang keseharian dan minatmu.',
    bg: '#eef4e8',
    ink: '#76915c',
    cta: 'Mulai obrolan',
  },
  koreksi: {
    name: 'Mode Koreksi',
    tag: 'TERJEMAH LISAN & DIALOG',
    description: 'Ustadz AI mengajak menerjemahkan atau berdialog Arab dan mengoreksi kesalahanmu dalam bahasa Indonesia.',
    bg: '#fbefeb',
    ink: '#b26b54',
    cta: 'Latihan koreksi',
  },
};

function illustration(mode) {
  if (mode === 'tema') {
    return '<span class="art-chat" lang="ar" dir="rtl">فِي السُّوقِ</span>';
  }
  if (mode === 'bebas') {
    return `<span class="art-icon">${icon('chat')}</span><span class="sound-bars"><i></i><i></i><i></i><i></i></span>`;
  }
  return `<span class="art-tile" lang="ar" dir="rtl">تَصْحِيحٌ</span><span class="art-check">${icon('check')}</span>`;
}

export function kalamCards(allowedModes = null) {
  const allowed = Array.isArray(allowedModes) && allowedModes.length ? new Set(allowedModes) : null;
  return Object.entries(kalamGames)
    .filter(([mode]) => !allowed || allowed.has(mode))
    .map(
      ([mode, g]) =>
        `<a class="game-card kalam-game-card" href="kalam.html?mode=${mode}" data-kalam-game="${mode}" style="--art-bg:${g.bg};--art-ink:${g.ink}"><div class="game-art" aria-hidden="true">${illustration(mode)}</div><small>${g.tag}</small><h3>${g.name}</h3><p>${g.description}</p><div class="game-bottom"><span>${icon('chat')} ${g.cta}</span><span class="go">${icon('arrow')}</span></div></a>`,
    )
    .join('');
}
