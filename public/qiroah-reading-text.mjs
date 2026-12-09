// Harakat can disappear without changing decomposed hamza/madda into alif.
export const hideVowels=value=>value.replace(/[\u064B-\u0652\u0670]/gu,'');

export function finalVowel(word){
  const last=word.match(/[\p{L}][\p{M}]*$/u)?.[0]||'';
  const endings=last.match(/[\u064B-\u0650\u0652]/gu)||[];
  return endings.length===1?({'َ':'a','ِ':'i','ُ':'u'}[endings[0]]||null):null;
}

export function splitSentenceQuestions(data) {
  const teks = data?.teks || '';
  const targets = data?.targets || [];
  if (!teks || !targets.length) return [];

  const segments = [];
  const boundaryRe = /[.؟!\n]+/g;
  let last = 0;
  let match;
  while ((match = boundaryRe.exec(teks)) !== null) {
    const end = match.index + match[0].length;
    if (teks.slice(last, end).trim()) segments.push({ start: last, end });
    last = end;
  }
  if (last < teks.length && teks.slice(last).trim()) segments.push({ start: last, end: teks.length });
  if (!segments.length) segments.push({ start: 0, end: teks.length });

  const questions = [];
  for (const seg of segments) {
    const segTargets = targets.filter(t => t.start >= seg.start && t.end <= seg.end);
    if (!segTargets.length) continue;
    const rawSlice = teks.slice(seg.start, seg.end);
    const leadingWs = rawSlice.match(/^\s*/)[0].length;
    const trailingWs = rawSlice.match(/\s*$/)[0].length;
    const offsetBase = seg.start + leadingWs;
    const sentenceEnd = Math.max(offsetBase, seg.end - trailingWs);
    questions.push({
      textId: data.textId,
      judul: data.judul,
      offsetBase,
      sentenceText: teks.slice(offsetBase, sentenceEnd),
      targets: segTargets.map(t => ({
        ...t,
        relStart: t.start - offsetBase,
        relEnd: t.end - offsetBase,
      })),
    });
  }
  return questions;
}
