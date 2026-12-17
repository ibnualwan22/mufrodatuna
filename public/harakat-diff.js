/**
 * Utilitas analisis & penandaan kesalahan harakat / kata bahasa Arab
 * untuk Qiroah AI (Opsi B).
 */

const HARAKAT_RE = /[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
const HARAKAT_SINGLE_RE = /[\u064B-\u065F\u0670\u06D6-\u06ED]/;

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[c]);
}

export function stripHarakat(text) {
  return String(text || '').replace(HARAKAT_RE, '');
}

export function normalizeSkeleton(word) {
  return stripHarakat(word)
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\u0621-\u064A]/g, '');
}

/**
 * Memecah kata Arab menjadi klaster [huruf dasar + kumpulan harakatnya]
 * agar bisa membandingkan apakah dua kata berbeda di harakat saja atau di huruf.
 */
export function splitArabicClusters(word) {
  const clean = String(word || '').replace(/\u0640/g, '');
  const clusters = [];
  for (const ch of clean) {
    if (HARAKAT_SINGLE_RE.test(ch)) {
      if (clusters.length > 0) {
        clusters[clusters.length - 1].marks += ch;
        clusters[clusters.length - 1].raw += ch;
      }
    } else if (/[\u0621-\u064A\u0671]/.test(ch)) {
      clusters.push({ base: ch, marks: '', raw: ch });
    }
  }
  return clusters;
}

/**
 * Membandingkan dua kata berharakat: apakah harakatnya berbeda?
 */
export function hasHarakatDiff(expectedWord, spokenWord) {
  const c1 = splitArabicClusters(expectedWord);
  const c2 = splitArabicClusters(spokenWord);
  if (c1.length !== c2.length) return true;
  for (let i = 0; i < c1.length; i++) {
    if (c1[i].base !== c2[i].base) return true;
    const m1 = [...c1[i].marks].sort().join('');
    const m2 = [...c2[i].marks].sort().join('');
    if (m1 !== m2) return true;
  }
  return false;
}

/**
 * Membangun peta lookup skeleton kata -> objek kesalahan dari array kesalahan AI.
 */
function buildMistakeMap(mistakes = []) {
  const map = new Map();
  for (const m of mistakes || []) {
    if (!m) continue;
    const skCorrect = normalizeSkeleton(m.kata_benar || '');
    const skSpoken = normalizeSkeleton(m.dibaca_santri || '');
    if (skCorrect) map.set(skCorrect, m);
    if (skSpoken && !map.has(skSpoken)) map.set(skSpoken, m);
  }
  return map;
}

/**
 * Saat santri salah & sedang MENGULANG:
 * Kartu soal tetap GUNDUL (tanpa bocor harakat), hanya kata yang keliru diberi
 * garis bawah merah lembut sebagai petunjuk lokasi yang harus diperbaiki.
 */
export function renderGundulWithClue(gundulSentence, mistakes = []) {
  const map = buildMistakeMap(mistakes);
  return String(gundulSentence || '')
    .split(/(\s+)/)
    .map((tok) => {
      if (!tok.trim()) return tok;
      const sk = normalizeSkeleton(tok);
      const hit = sk ? map.get(sk) : null;
      if (!hit) return escapeHtml(tok);
      return `<span class="qai-clue-word" title="Perhatikan bacaan kata ini saat mengulang">${escapeHtml(tok)}</span>`;
    })
    .join('');
}

/**
 * Merender teks bacaan santri BERHARAKAT (dari hasil pendengaran AI) dengan
 * menandai setiap kata yang harakat/hurufnya salah berwarna merah tegas.
 */
export function renderStudentReadingHtml(bacaanBerharakat, mistakes = []) {
  const map = buildMistakeMap(mistakes);
  return String(bacaanBerharakat || '')
    .split(/(\s+)/)
    .map((tok) => {
      if (!tok.trim()) return tok;
      const sk = normalizeSkeleton(tok);
      const hit = sk ? map.get(sk) : null;
      if (!hit) return escapeHtml(tok);
      const tip = hit.alasan ? ` title="${escapeHtml(hit.alasan)}"` : '';
      return `<span class="qai-err-word"${tip}>${escapeHtml(tok)}</span>`;
    })
    .join('');
}

/**
 * Opsi B — Saat kalimat LULUS (atau pada Layar Rangkuman Akhir):
 * Menampilkan kalimat BERHARAKAT lengkap dari CMS, dan setiap kata yang pada
 * percobaan sebelumnya sempat salah harakat/huruf diwarnai MERAH agar santri
 * mengingat harakat yang benar!
 */
export function renderVocalizedRevealHtml(vocalizedSentence, priorMistakes = []) {
  const map = buildMistakeMap(priorMistakes);
  return String(vocalizedSentence || '')
    .split(/(\s+)/)
    .map((tok) => {
      if (!tok.trim()) return tok;
      const sk = normalizeSkeleton(tok);
      const hit = sk ? map.get(sk) : null;
      if (!hit) return escapeHtml(tok);
      const tip = hit.dibaca_santri
        ? `Sempat terbaca: ${hit.dibaca_santri}${hit.alasan ? ` (${hit.alasan})` : ''}`
        : hit.alasan || 'Sempat keliru pada percobaan sebelumnya';
      return `<span class="qai-reveal-err" title="${escapeHtml(tip)}">${escapeHtml(tok)}</span>`;
    })
    .join('');
}
