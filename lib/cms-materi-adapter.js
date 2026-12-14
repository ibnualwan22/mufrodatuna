const tasykil = require('./qiroah-tasykil');

function listQiroahTexts(resolved) {
  return (resolved.qiroahTexts || []).map((t) => {
    const readingCfg = buildQiroahReading(t, true);
    const tasykilTargets = tasykil.buildTasykilTargets(formatQiroahText(t), readingCfg);
    return {
      id: t.id,
      judul: t.judul,
      bab: t.bab || 'Materi',
      urutan: t.urutan || 0,
      versi: t.versi || 1,
      span_count: (t.spans || []).length,
      detective_count: (t.spans || []).filter((s) => s.detektif_salah && String(s.detektif_salah).trim()).length,
      reading_ready: readingCfg.ready,
      reading_count: readingCfg.targets.length,
      tasykil_ready: tasykilTargets.length > 0,
      tasykil_count: tasykilTargets.length,
    };
  });
}

function formatQiroahText(t) {
  return {
    id: t.id,
    judul: t.judul,
    teks: t.teks,
    bab: t.bab || 'Materi',
    urutan: t.urutan || 0,
    versi: t.versi || 1,
    spans: (t.spans || []).map((s, idx) => ({
      id: s.id || idx + 1,
      text_id: t.id,
      start: Number(s.start),
      end: Number(s.end),
      jenis: s.jenis,
      nilai: s.nilai,
      catatan: s.catatan || '',
      detektif_salah: s.detektif_salah || '',
      detektif_koreksi: s.detektif_koreksi || '',
      notes: Array.isArray(s.notes) ? s.notes : [],
    })),
    relations: (t.relations || []).map((r, idx) => ({
      id: r.id || idx + 1,
      jenis: r.jenis,
      dari: String(r.dari),
      ke: String(r.ke),
      label: r.label,
      catatan: r.catatan || '',
    })),
  };
}

function getQiroahText(resolved, id) {
  const numId = Number(id);
  const found = (resolved.qiroahTexts || []).find((t) => t.id === numId);
  if (!found) throw new Error('Teks Qiroah tidak ditemukan pada program Anda.');
  return formatQiroahText(found);
}

function buildQiroahReading(t, withKeys = false) {
  const targets = (t.reading_targets || []).map((target, idx) => ({
    id: target.id || idx + 1,
    start: Number(target.start),
    end: Number(target.end),
    position: target.position ?? idx,
    word: String(t.teks || '').slice(Number(target.start), Number(target.end)),
    ...(withKeys ? { expected: target.expected, note: target.note || '' } : {}),
  }));
  const ready = targets.length > 0;
  return {
    textId: t.id,
    revision: t.reading_revision || 1,
    sourceVersion: t.reading_source_version || t.versi || 1,
    ready,
    targets,
  };
}

function getQiroahReading(resolved, id, withKeys = false) {
  const numId = Number(id);
  const found = (resolved.qiroahTexts || []).find((t) => t.id === numId);
  if (!found) throw new Error('Teks Qiroah tidak ditemukan pada program Anda.');
  return buildQiroahReading(found, withKeys);
}

function getQiroahTasykil(resolved, id, withKeys = false) {
  const numId = Number(id);
  const found = (resolved.qiroahTexts || []).find((t) => t.id === numId);
  if (!found) throw new Error('Teks Qiroah tidak ditemukan pada program Anda.');
  const text = formatQiroahText(found);
  const readingCfg = buildQiroahReading(found, true);
  const targets = tasykil.buildTasykilTargets(text, readingCfg);
  return {
    textId: text.id,
    judul: text.judul,
    bab: text.bab,
    versi: text.versi,
    teks: text.teks,
    ready: targets.length > 0,
    targets: targets.map((t) => ({
      ...t,
      ...(!withKeys ? { expected: undefined, note: undefined } : {}),
    })),
  };
}

function listNadzomChapters(resolved) {
  return (resolved.nadzomChapters || []).map((c) => ({
    id: c.id,
    title: c.title,
    position: c.position || 0,
    count: (c.verses || []).length,
  }));
}

function getNadzomChapter(resolved, chapterId) {
  const found = (resolved.nadzomChapters || []).find((c) => c.id === String(chapterId));
  if (!found) throw new Error('Bab Nadzom tidak ditemukan pada program Anda.');
  return {
    id: found.id,
    title: found.title,
    position: found.position || 0,
    verses: found.verses || [],
  };
}

function listShorofChapters(resolved) {
  return (resolved.shorofChapters || []).map((c) => ({
    id: c.id,
    number: c.number,
    title: c.title,
    pattern: c.pattern || '',
    representative: c.representative || '',
    source: c.source || '',
    shighat: c.shighat || [],
    columnHeaders: c.columnHeaders || [],
    count: (c.mauzuns || []).length,
  }));
}

function getShorofChapter(resolved, chapterId) {
  const found = (resolved.shorofChapters || []).find((c) => c.id === String(chapterId));
  if (!found) throw new Error('Bab Tasrif tidak ditemukan pada program Anda.');
  return {
    id: found.id,
    number: found.number,
    title: found.title,
    pattern: found.pattern || '',
    representative: found.representative || '',
    source: found.source || '',
    shighat: found.shighat || [],
    columnHeaders: found.columnHeaders || [],
    mauzuns: found.mauzuns || [],
  };
}

function listIlalGroups(resolved) {
  const rules = resolved.ilalRules || [];
  return (resolved.ilalGroups || []).map((g) => ({
    id: g.id,
    title: g.title,
    range: g.range || '',
    description: g.description || '',
    position: g.position || 0,
    count: rules.filter((r) => r.group_id === g.id).length,
  }));
}

function listIlalRules(resolved) {
  return (resolved.ilalRules || []).map((r) => ({
    id: r.id,
    group_id: r.group_id,
    title: r.title,
    summary: r.summary || '',
    process: r.process || [],
  }));
}

function getIlalRule(resolved, id) {
  const numId = Number(id);
  const found = (resolved.ilalRules || []).find((r) => r.id === numId);
  if (!found) throw new Error('Kaidah I‘lal tidak ditemukan pada program Anda.');
  return {
    ...found,
    process: found.process || [],
    diagram: found.diagram || {},
    notes: found.notes || [],
    sourcePages: found.sourcePages || [],
    simulation: found.simulation || {},
  };
}

module.exports = {
  listQiroahTexts,
  getQiroahText,
  getQiroahReading,
  getQiroahTasykil,
  listNadzomChapters,
  getNadzomChapter,
  listShorofChapters,
  getShorofChapter,
  listIlalGroups,
  listIlalRules,
  getIlalRule,
};
