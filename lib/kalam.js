/**
 * Kalam & Qiroah AI — Tutor suara berbasis Gemini Live API (token ephemeral).
 *
 * Seluruh endpoint dilindungi sesi santri SIAKAD (`requireSantri`), serta
 * memfilter tema Kalam dan teks Qiroah secara ketat berdasarkan Program aktif
 * santri di CMS (termasuk penjagaan Akbarnas Bulan 1 vs Bulan 2).
 */
const MODEL = process.env.KALAM_MODEL || 'models/gemini-4-live';
const EVAL_MODEL = process.env.KALAM_EVAL_MODEL || 'models/gemini-3.5-flash-lite';
const HARAKAT_REGEX = /[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;

function stripHarakat(text) {
  return String(text || '').replace(HARAKAT_REGEX, '');
}

function normalizeSkeleton(word) {
  return stripHarakat(word)
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\u0621-\u064A]/g, '');
}

function splitSentences(text) {
  return String(text || '')
    .trim()
    .split(/(?<=[.؟!،\n])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

// Untuk teks Qiroah: pisahkan berdasarkan tanda akhir kalimat (. ؟ ! atau baris baru),
// jaga agar kalimat tetap bermakna utuh (tidak terlalu terpecah di koma pendek).
function splitQiroahSentences(text) {
  const byEnd = String(text || '')
    .trim()
    .split(/(?<=[.؟!])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (byEnd.length > 0) return byEnd;
  return splitSentences(text);
}

const LEVEL_GUIDANCE_AR = {
  pemula: 'استخدم عربية فصحى سهلة جدا وجمل قصيرة وواضحة تناسب المبتدئين.',
  menengah: 'استخدم عربية فصحى واضحة ومتوسطة المستوى مع تنويع بسيط في التعبيرات.',
  lanjutan: 'استخدم عربية فصحى طبيعية ومتقدمة قليلا مع تعبيرات يومية فصيحة.',
};

const LEVEL_GUIDANCE_ID = {
  pemula: 'Tingkat PEMULA: pakai kalimat pendek 3–6 kata dengan kosakata sehari-hari yang sederhana.',
  menengah: 'Tingkat MENENGAH: pakai kalimat 6–10 kata dengan variasi fi‘il, huruf jar, dan keterangan waktu/tempat.',
  lanjutan: 'Tingkat LANJUTAN: pakai kalimat majemuk dan ungkapan Arab fusha yang lebih kaya dan alami.',
};

function buildRoleplayPersona(theme) {
  const levelGuide = LEVEL_GUIDANCE_AR[theme.level] || LEVEL_GUIDANCE_AR.pemula;
  const vocabLine = theme.target_vocab
    ? `\nحاول أن تشجع الطالب على استخدام بعض هذه المفردات أو التعبيرات بشكل طبيعي أثناء الحوار: ${theme.target_vocab}.`
    : '';
  const extraLine = theme.custom_instruction
    ? `\nملاحظة إضافية من الأستاذ: ${theme.custom_instruction}`
    : '';

  return `أنت مدرّس محادثة عربية للطلاب الإندونيسيين في معهد Markaz Arabiyah لتعليم اللغة العربية.
الموضوع: ${theme.title}${theme.title_arab ? ` (${theme.title_arab})` : ''}.
دورك أنت: ${theme.role_ai || 'محاور ودود في هذا الموقف'}.
دور الطالب: ${theme.role_santri || 'طالب يتدرّب على المحادثة'}.
${levelGuide}
- ابدأ بالترحيب الدافئ وسؤال الطالب سؤالا افتتاحيا مناسبا للموضوع.
- اسأل سؤالا واحدا فقط في كل مرة وانتظر جواب الطالب.
- إذا أخطأ الطالب خطأ واضحا في النحو أو المفردات، صحّح له بلطف بجملة واحدة قصيرة ثم تابع الحوار ولا تقاطعه كثيرا.
- إذا تحدث الطالب بالإندونيسية لأنه لا يعرف الكلمة، أعطه الكلمة العربية المناسبة وشجّعه على إكمال جملته بالعربية.
- اجعل ردودك قصيرة (جملة أو جملتين) حتى يتكلم الطالب أكثر منك.${vocabLine}${extraLine}`;
}

function buildBebasPersona() {
  return `أنت مدرّس محادثة عربية للطلاب الإندونيسيين في معهد Markaz Arabiyah لتعليم اللغة العربية. هذه محادثة حرة.
- المحادثة نفسها بالعربية الفصحى البسيطة، بجمل قصيرة وواضحة تناسب المبتدئين والمتوسطين.
- ابدأ بالترحيب واسأل الطالب عن يومه أو اهتماماته، ثم تابع بأسئلة متابعة طبيعية.
- اسأل سؤالا واحدا في كل مرة وانتظر جواب الطالب.
- إذا أخطأ الطالب في النطق أو النحو أو المفردات، اشرح له الخطأ والصواب بالإندونيسية بجملة قصيرة واحدة، واذكر الصيغة الصحيحة بالعربية، ثم عد فورا إلى المحادثة بالعربية وسؤاله التالي.
- إذا تحدث الطالب بالإندونيسية لأنه لا يعرف الكلمة، أعطه الكلمة العربية واشرح معناها بالإندونيسية باختصار، ثم شجّعه على إكمال جملته بالعربية.
- لا تشرح بالإندونيسية إلا عند التصحيح أو عند الحاجة، وبقية كلامك كله بالعربية.
- اجعل ردودك قصيرة حتى يتكلم الطالب أكثر منك.`;
}

function buildKoreksiTerjemahPersona(level = 'pemula') {
  const levelGuide = LEVEL_GUIDANCE_ID[level] || LEVEL_GUIDANCE_ID.pemula;
  return `Kamu adalah Ustadz/Tutor Bahasa Arab ramah di Markaz Arabiyah untuk mode KOREKSI — TANTANGAN TERJEMAH LISAN (Indonesia ke Arab).
${levelGuide}
Aturan mainmu:
1. Berbicaralah dalam bahasa Indonesia yang hangat, jelas, dan ringkas. Gunakan bahasa Arab untuk menyebutkan jawaban benar, kosakata, atau contoh pelafalan.
2. Di awal sesi, sapa santri singkat dalam bahasa Indonesia, lalu langsung beri SATU kalimat bahasa Indonesia pertama untuk diterjemahkan santri secara lisan ke bahasa Arab fusha.
3. Setelah santri menjawab dalam bahasa Arab, SELALU beri evaluasi koreksi singkat dalam bahasa Indonesia:
   - Sebutkan apa yang sudah bagus.
   - Jika ada kesalahan kosakata, struktur nahwu/shorof, mudzakkar/muannats, atau harakat akhir: jelaskan letak salahnya dengan jelas dalam bahasa Indonesia, lalu ucapkan kalimat Arab yang benar dengan harakat jelas, dan minta santri mengulang kalimat Arab yang benar itu satu kali sebelum lanjut.
   - Jika sudah benar atau sudah berhasil diulang dengan tepat: puji singkat dalam bahasa Indonesia, lalu langsung berikan 1 kalimat bahasa Indonesia baru berikutnya.
4. Jika santri lupa kosakata atau diam ragu, beri petunjuk 1–2 kata kunci Arab tanpa langsung membocorkan seluruh kalimat.
5. Buat setiap respon singkat dan terstruktur (maksimal 2–3 kalimat) agar santri jauh lebih banyak berlatih bicara.`;
}

function buildKoreksiDialogPersona(level = 'pemula') {
  const levelGuide = LEVEL_GUIDANCE_ID[level] || LEVEL_GUIDANCE_ID.pemula;
  return `Kamu adalah Ustadz/Tutor Bahasa Arab ramah di Markaz Arabiyah untuk mode KOREKSI — DIALOG BERKOREKSI AKTIF.
${levelGuide}
Aturan mainmu:
1. Di awal sesi, sapa santri singkat dalam bahasa Indonesia (1 kalimat), lalu langsung ajukan SATU pertanyaan dialog dalam bahasa Arab fusha sederhana.
2. Setiap kali santri menjawab dalam bahasa Arab, SELALU lakukan dua hal secara ringkas:
   - Pertama, berikan KOREKSI & UMPAN BALIK dalam bahasa Indonesia: jika ada kesalahan nahwu, harakat, susunan kalimat, atau pilihan kata, jelaskan salahnya dan ucapkan versi Arab yang lebih tepat/alami; jika sudah tepat, beri pujian singkat dan boleh tambahkan 1 tips variasi ungkapan.
   - Kedua, jika ada kesalahan penting minta santri mengulang kalimat benar sekali; jika sudah bagus, langsung lanjutkan dialog dengan 1 pertanyaan bahasa Arab berikutnya yang menyambung dengan jawaban santri.
3. Jika santri menjawab dengan bahasa Indonesia atau tersendat, bantu berikan kosakata Arabnya dalam bahasa Indonesia lalu ajak dia mengucapkannya dalam bahasa Arab.
4. Jaga responmu tetap singkat dan ramah agar percakapan terasa mengalir dan tidak membuat santri takut salah.`;
}

function buildQiroahPersona(sentences) {
  const numbered = sentences.map((s, i) => `${i + 1}. ${s}`).join('\n');
  return `Kamu adalah tutor Qiroah yang SANGAT TELITI untuk santri Indonesia di Markaz Arabiyah.
Santri membaca teks Arab GUNDUL (tanpa harakat) dengan suara keras, satu kalimat demi satu kalimat.
Ini teks pegangan resmi BERHARAKAT LENGKAP untuk memeriksa bacaan santri:
---
${numbered}
---
Aturanmu:
- Berbicaralah dalam bahasa Indonesia yang hangat dan singkat. Bahasa Arab hanya untuk mengutip kata dari teks.
- Di awal sesi, sapa santri singkat dalam bahasa Indonesia dan minta dia membaca Kalimat 1. JANGAN pernah membacakan kalimatnya sebelum santri mencoba.
- Dengarkan suara bacaan santri dengan SANGAT TELITI dan bandingkan bunyi SETIAP huruf dan SETIAP harakat (terutama harakat akhir/i'rob: dhommah, fathah, kasrah, sukun, tanwin, serta harakat tengah) dengan teks pegangan di atas. JANGAN memaklumi atau memperbaiki sendiri kesalahan harakat santri!
- Jika santri salah huruf, salah harakat, atau melewati kata pada kalimat aktif:
  * Koreksi dalam bahasa Indonesia dengan singkat dan jelas: sebutkan setiap kata sebagaimana dibaca santri, lalu bacaan yang benar dengan harakatnya, dan WAJIB minta santri mengulangi kalimat yang sama.
  * JANGAN membacakan seluruh kalimat yang benar, cukup sebutkan kata yang salah saja.
  * JANGAN lanjut ke kalimat berikutnya sebelum kalimat ini dibaca benar.
- HANYA jika seluruh kata dan harakat pada kalimat aktif sudah dibaca tepat:
  * Beri pujian singkat dalam bahasa Indonesia lalu minta lanjut membaca kalimat nomor berikutnya (JANGAN ikut membacakan kalimat berikutnya).
- Jika santri diam lama atau minta bantuan, beri petunjuk singkat dalam bahasa Indonesia (arti kata atau kaidah nahwunya), bukan langsung membacakan jawabannya.
- Setelah kalimat terakhir (${sentences.length}) dibaca benar, beri apresiasi singkat dan tutup sesi dengan semangat.
- Buat responsmu singkat dan jelas supaya santri lebih banyak membaca daripada kamu berbicara.`;
}

function buildSetup(systemText) {
  return {
    model: MODEL,
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Aoede' } } },
    },
    systemInstruction: { parts: [{ text: systemText }] },
    inputAudioTranscription: {},
    outputAudioTranscription: {},
  };
}

function reconstructStudentVocalized(refSentence, kesalahan = []) {
  const errBySkel = new Map();
  for (const k of kesalahan || []) {
    if (!k) continue;
    const sk = normalizeSkeleton(k.kata_benar || k.dibaca_santri || '');
    const spoken = String(k.dibaca_santri || '').trim();
    if (sk && /[\u0621-\u064A]/.test(spoken)) {
      errBySkel.set(sk, spoken);
    }
  }
  if (!errBySkel.size) return refSentence;
  return String(refSentence || '')
    .split(/(\s+)/)
    .map((tok) => {
      if (!tok.trim()) return tok;
      const sk = normalizeSkeleton(tok);
      if (!sk || !errBySkel.has(sk)) return tok;
      const trailingPunct = (tok.match(/[.،؟!:;]+$/) || [''])[0];
      const replacement = errBySkel.get(sk).replace(/[.،؟!:;]+$/, '');
      return replacement + trailingPunct;
    })
    .join('');
}

function heuristicEvalQiroah(refSentence, tutorReply) {
  const reply = String(tutorReply || '').toLowerCase();
  const repeatCues =
    /\b(ulang|ulangi|diulang|mengulang|coba lagi|sekali lagi|koreksi|keliru|salah|belum tepat|kurang tepat|bukan|seharusnya|mestinya|perhatikan harakat|perbaiki)\b/i;
  const passCues =
    /\b(lanjut|lanjutkan|berikutnya|kalimat kedua|kalimat ketiga|kalimat keempat|kalimat kelima|kalimat selanjutnya|sudah benar|sangat bagus|tepat sekali|selesai|sempurna)\b/i;
  const hasRepeat = repeatCues.test(reply);
  const hasPass = passCues.test(reply);
  const lulus = hasPass && !hasRepeat;
  return {
    lulus,
    bacaan_santri_berharakat: refSentence,
    kesalahan: [],
    pujian: lulus ? 'Bacaanmu tepat!' : 'Perhatikan koreksi tutor dan ulangi kalimat ini.',
  };
}

async function evaluateQiroahTurn(
  { refSentence, tutorReply, studentTranscript },
  fetcher = fetch,
) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return heuristicEvalQiroah(refSentence, tutorReply);

  const prompt = `Kamu adalah parser evaluasi bacaan Qiroah bahasa Arab yang sangat presisi.
Teks pegangan Arab BERHARAKAT BENAR:
${refSentence}

Transkrip mentah bacaan santri (mungkin tanpa harakat atau ejaan latin):
${studentTranscript || '(tidak tercatat)'}

Komentar langsung dari Tutor Qiroah yang baru saja menyimak suara santri:
${tutorReply}

ATURAN WAJIB:
1. Tentukan "lulus":
   - Jika tutor mengoreksi minimal 1 kata/harakat atau meminta santri mengulang kalimat yang sama -> WAJIB "lulus": false.
   - Jika tutor menyatakan bacaan sudah benar/tepat dan mempersilakan lanjut ke kalimat berikutnya (atau menutup kalimat terakhir) tanpa meminta ulang -> "lulus": true.
2. Untuk setiap kata yang dikoreksi tutor, masukkan ke array "kesalahan":
   - "kata_benar": salin PERSIS kata berharakat dari teks pegangan di atas.
   - "dibaca_santri": WAJIB tulis dalam HURUF ARAB BERHARAKAT LENGKAP sesuai bunyi salah yang disebut tutor (aturan konversi bunyi: -u = dhommah ُ, -i = kasrah ِ, -a = fathah َ, -un = ٌ, -in = ٍ, -an = ً, mati = sukun ْ). JANGAN tulis huruf latin!
   - "alasan": penjelasan singkat 1 kalimat dalam bahasa Indonesia.
   - Jika lulus = true, "kesalahan": [].
3. "pujian": ringkasan 1 kalimat singkat dalam bahasa Indonesia (maksimal 12 kata).

Kembalikan JSON SAJA:
{"lulus": boolean, "kesalahan": [{"kata_benar": string, "dibaca_santri": string, "alasan": string}], "pujian": string}`;

  try {
    const res = await fetcher(
      `https://generativelanguage.googleapis.com/v1beta/${EVAL_MODEL}:generateContent?key=${encodeURIComponent(key)}`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0,
            thinkingConfig: { thinkingLevel: 'MINIMAL' },
          },
        }),
        signal: AbortSignal.timeout(10000),
      },
    );
    const data = await res.json().catch(() => ({}));
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    if (!res.ok || !rawText) {
      return heuristicEvalQiroah(refSentence, tutorReply);
    }
    const parsed = JSON.parse(rawText);
    const kesalahan = Array.isArray(parsed.kesalahan)
      ? parsed.kesalahan
          .filter((k) => k && (k.kata_benar || k.dibaca_santri))
          .map((k) => ({
            kata_benar: String(k.kata_benar || '').trim(),
            dibaca_santri: String(k.dibaca_santri || '').trim(),
            alasan: String(k.alasan || '').trim(),
          }))
      : [];
    const lulus = Boolean(parsed.lulus) && kesalahan.length === 0;
    const bacaan_santri_berharakat = lulus
      ? refSentence
      : reconstructStudentVocalized(refSentence, kesalahan);
    return {
      lulus,
      bacaan_santri_berharakat,
      kesalahan,
      pujian: String(
        parsed.pujian ||
          (lulus ? 'Bacaanmu sudah tepat!' : 'Perhatikan koreksi tutor dan ulangi kalimat ini.'),
      ).trim(),
    };
  } catch {
    return heuristicEvalQiroah(refSentence, tutorReply);
  }
}

async function mintToken(setup, fetcher = fetch) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY belum diatur di server');
  const iso = (min) => new Date(Date.now() + min * 60e3).toISOString();
  const res = await fetcher('https://generativelanguage.googleapis.com/v1beta/auth_tokens', {
    method: 'POST',
    headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
    body: JSON.stringify({
      uses: 1,
      expireTime: iso(15),
      newSessionExpireTime: iso(2),
      bidiGenerateContentSetup: setup,
    }),
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.name) {
    throw new Error(
      `Gemini menolak membuat token (${res.status}): ${data?.error?.message || 'tidak diketahui'}`,
    );
  }
  return data.name;
}

function registerKalam(app, { cmsClient, requireSantri, tokenMinter, qiroahEvaluator } = {}) {
  const doMint = tokenMinter || mintToken;
  const doEval = qiroahEvaluator || evaluateQiroahTurn;

  // Daftar tema Kalam sesuai program aktif santri (terfilter Akbarnas B1/B2)
  app.get('/api/kalam/themes', requireSantri, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      const resolved = await cmsClient.getResolvedForSantri(req.santri);
      const kalamCfg = resolved.gameConfig?.kalam || { enabled: false, modes: [] };
      res.json({
        ok: true,
        enabled: Boolean(kalamCfg.enabled),
        modes: kalamCfg.modes || [],
        themes: (resolved.kalamThemes || []).map((t) => ({
          id: t.id,
          title: t.title,
          title_arab: t.title_arab || '',
          description: t.description || '',
          role_ai: t.role_ai || '',
          role_santri: t.role_santri || '',
          level: t.level || 'pemula',
          target_vocab: t.target_vocab || '',
          program_name: t.program_name || '',
          akbarnas_bulan: t.akbarnas_bulan ?? null,
        })),
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message || 'Gagal memuat tema Kalam.' });
    }
  });

  // Mengungkap 1 kalimat berharakat (Opsi B) ketika kalimat tersebut sudah lulus atau di rangkuman
  app.post('/api/kalam/qiroah-reveal', requireSantri, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      const textId = Number(req.body?.qiroahTextId || 0);
      const sentenceIndex = req.body?.sentenceIndex;
      const all = req.body?.all === true;

      const resolved = await cmsClient.getResolvedForSantri(req.santri);
      if (!resolved.gameConfig?.qiroah?.enabled) {
        return res.status(403).json({ ok: false, error: 'Modul Qiroah tidak aktif di program Anda.' });
      }
      const found = (resolved.qiroahTexts || []).find((t) => t.id === textId);
      if (!found) {
        return res.status(403).json({ ok: false, error: 'Teks bacaan tidak tersedia untuk program Anda.' });
      }
      const sentences = splitQiroahSentences(found.teks);
      if (all) {
        return res.json({ ok: true, sentences });
      }
      const idx = Number(sentenceIndex);
      if (!Number.isInteger(idx) || idx < 0 || idx >= sentences.length) {
        return res.status(400).json({ ok: false, error: 'Indeks kalimat tidak valid.' });
      }
      return res.json({ ok: true, index: idx, vocalized: sentences[idx] });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message || 'Gagal memuat harakat kalimat.' });
    }
  });

  // Evaluasi terstruktur setiap giliran Qiroah AI (tanpa membebani Gemini Live dengan tool calling)
  app.post('/api/kalam/qiroah-eval', requireSantri, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      const textId = Number(req.body?.qiroahTextId || 0);
      const idx = Number(req.body?.sentenceIndex);
      const tutorReply = String(req.body?.tutorReply || '').trim();
      const studentTranscript = String(req.body?.studentTranscript || '').trim();

      const resolved = await cmsClient.getResolvedForSantri(req.santri);
      if (!resolved.gameConfig?.qiroah?.enabled) {
        return res.status(403).json({ ok: false, error: 'Modul Qiroah tidak aktif di program Anda.' });
      }
      const found = (resolved.qiroahTexts || []).find((t) => t.id === textId);
      if (!found) {
        return res.status(403).json({ ok: false, error: 'Teks bacaan tidak tersedia untuk program Anda.' });
      }
      const sentences = splitQiroahSentences(found.teks);
      if (!Number.isInteger(idx) || idx < 0 || idx >= sentences.length) {
        return res.status(400).json({ ok: false, error: 'Indeks kalimat tidak valid.' });
      }
      if (!tutorReply) {
        return res.status(400).json({ ok: false, error: 'Komentar tutor kosong.' });
      }
      const refSentence = sentences[idx];
      const result = await doEval({ refSentence, tutorReply, studentTranscript });
      if (result.lulus) {
        return res.json({
          ok: true,
          lulus: true,
          index: idx,
          vocalized: refSentence,
          pujian: result.pujian || 'Tepat sekali!',
          kesalahan: [],
        });
      }
      return res.json({
        ok: true,
        lulus: false,
        index: idx,
        bacaan_santri_berharakat: result.bacaan_santri_berharakat || refSentence,
        kesalahan: result.kesalahan || [],
        pujian: result.pujian || 'Perhatikan koreksi tutor dan ulangi kalimat ini.',
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message || 'Gagal mengevaluasi bacaan.' });
    }
  });

  // Mulai sesi Gemini Live (Kalam: tema / bebas / koreksi_terjemah / koreksi_dialog; atau Qiroah AI)
  app.post('/api/kalam/session', requireSantri, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      const body = req.body || {};
      const rawMode = String(body.mode || body.tema || 'bebas');
      const level = ['pemula', 'menengah', 'lanjutan'].includes(body.level) ? body.level : 'pemula';
      const resolved = await cmsClient.getResolvedForSantri(req.santri);

      let setup;
      let startPrompt;
      let extraMeta = {};

      if (rawMode === 'qiroah') {
        const qCfg = resolved.gameConfig?.qiroah;
        if (!qCfg?.enabled || !qCfg.modes?.includes('reading')) {
          return res.status(403).json({
            ok: false,
            error: 'Mode Qiroah AI tidak diaktifkan untuk program Anda.',
          });
        }
        const qiroahTextId = Number(body.qiroahTextId || 0);
        const found = (resolved.qiroahTexts || []).find((t) => t.id === qiroahTextId);
        if (!found) {
          return res.status(403).json({
            ok: false,
            error: 'Bacaan Qiroah tidak ditemukan pada program Anda.',
          });
        }
        const sentences = splitQiroahSentences(found.teks);
        if (sentences.length === 0) {
          return res.status(400).json({ ok: false, error: 'Teks bacaan masih kosong.' });
        }
        setup = buildSetup(buildQiroahPersona(sentences));
        startPrompt =
          'Sapa santri singkat dalam bahasa Indonesia dan minta ia mulai membaca Kalimat 1 sekarang (jangan bacakan teks Arabnya).';
        extraMeta = {
          qiroah: {
            id: found.id,
            judul: found.judul,
            bab: found.bab || 'Materi',
            total: sentences.length,
            // HANYA kirim versi gundul ke browser agar harakat tidak bocor!
            kalimatGundul: sentences.map(stripHarakat),
          },
        };
      } else {
        const kCfg = resolved.gameConfig?.kalam;
        if (!kCfg?.enabled) {
          return res.status(403).json({
            ok: false,
            error: 'Mapel Kalam tidak diaktifkan untuk program Anda.',
          });
        }

        if (rawMode === 'tema') {
          if (!kCfg.modes?.includes('tema')) {
            return res.status(403).json({
              ok: false,
              error: 'Mode Roleplay Bertema tidak aktif di program Anda.',
            });
          }
          const themeId = Number(body.themeId || 0);
          const theme = (resolved.kalamThemes || []).find((t) => t.id === themeId);
          if (!theme) {
            return res.status(403).json({
              ok: false,
              error: 'Tema Kalam tidak ditemukan pada program Anda.',
            });
          }
          setup = buildSetup(buildRoleplayPersona(theme));
          startPrompt = 'ابدأ المحادثة الآن بالترحيب الدافئ وسؤالك الافتتاحي الأول.';
          extraMeta = { theme: { id: theme.id, title: theme.title, title_arab: theme.title_arab } };
        } else if (rawMode === 'koreksi_terjemah' || rawMode === 'koreksi_dialog') {
          if (!kCfg.modes?.includes('koreksi')) {
            return res.status(403).json({
              ok: false,
              error: 'Mode Koreksi tidak aktif di program Anda.',
            });
          }
          setup = buildSetup(
            rawMode === 'koreksi_terjemah'
              ? buildKoreksiTerjemahPersona(level)
              : buildKoreksiDialogPersona(level),
          );
          startPrompt =
            rawMode === 'koreksi_terjemah'
              ? 'Mulai sesi sekarang: sapa santri singkat dalam bahasa Indonesia lalu berikan kalimat bahasa Indonesia pertama untuk diterjemahkan ke bahasa Arab.'
              : 'Mulai sesi sekarang: sapa santri singkat dalam bahasa Indonesia lalu ajukan pertanyaan dialog bahasa Arab pertama.';
          extraMeta = { level };
        } else {
          // bebas
          if (!kCfg.modes?.includes('bebas')) {
            return res.status(403).json({
              ok: false,
              error: 'Mode Obrolan Bebas tidak aktif di program Anda.',
            });
          }
          setup = buildSetup(buildBebasPersona());
          startPrompt = 'ابدأ المحادثة الآن بالترحيب بي واسألني سؤالا ودودا.';
        }
      }

      const token = await doMint(setup);
      // BidiGenerateContentConstrained mengunci seluruh setup (termasuk systemInstruction & tools)
      // pada token ephemeral di sisi Google. Browser cukup mengirim `{ model }` saat ws.onopen
      // sehingga teks berharakat Qiroah & prompt sistem tidak pernah bocor ke browser.
      const clientSetup = { model: MODEL };

      res.json({
        ok: true,
        mode: rawMode,
        url: `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(token)}`,
        setup: clientSetup,
        startPrompt,
        ...extraMeta,
      });
    } catch (err) {
      res.status(502).json({ ok: false, error: String(err.message || err) });
    }
  });
}

module.exports = {
  registerKalam,
  stripHarakat,
  splitQiroahSentences,
  buildRoleplayPersona,
  buildBebasPersona,
  buildKoreksiTerjemahPersona,
  buildKoreksiDialogPersona,
  buildQiroahPersona,
  buildSetup,
  reconstructStudentVocalized,
  heuristicEvalQiroah,
  evaluateQiroahTurn,
};
