/**
 * Kalam & Qiroah AI — Tutor suara berbasis Gemini Live API (token ephemeral).
 *
 * Seluruh endpoint dilindungi sesi santri SIAKAD (`requireSantri`), serta
 * memfilter tema Kalam dan teks Qiroah secara ketat berdasarkan Program aktif
 * santri di CMS (termasuk penjagaan Akbarnas Bulan 1 vs Bulan 2).
 */
const MODEL = process.env.KALAM_MODEL || 'models/gemini-4-live';
const HARAKAT_REGEX = /[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;

function stripHarakat(text) {
  return String(text || '').replace(HARAKAT_REGEX, '');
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
  return `Kamu adalah tutor Qiroah yang teliti dan ramah untuk santri Markaz Arabiyah.
Santri membaca teks Arab GUNDUL (tanpa harakat) dengan suara keras, SATU KALIMAT demi SATU KALIMAT.
Berikut teks pegangan resmi BERHARAKAT LENGKAP (JANGAN pernah membacakan seluruh kalimat untuk santri sebelum ia mencoba):
---
${numbered}
---
ATURAN WAJIB:
1. Berbicaralah dalam bahasa Indonesia yang hangat dan singkat. Bahasa Arab hanya digunakan untuk mengutip kata tertentu saat koreksi.
2. Di awal sesi, sapa santri singkat dalam bahasa Indonesia dan minta ia membaca Kalimat 1. Jangan membacakan kalimatnya terlebih dahulu.
3. Dengarkan suara bacaan santri dengan sangat teliti, terutama HARAKAT AKHIR (i'rob: dhommah/fathah/kasrah/sukun/tanwin), harakat tengah, dan ketepatan huruf.
4. JIKA ADA KESALAHAN huruf atau harakat pada kalimat aktif:
   - WAJIB panggil function tool \`minta_ulangi_kalimat\` terlebih dahulu dengan:
     * \`bacaan_santri_berharakat\`: tuliskan ulang bacaan yang SEBENARNYA kamu dengar dari suara santri lengkap dengan harakat yang salah sebagaimana ia ucapkan (contoh: jika harusnya الْمِيَاهُ tapi ia baca kasrah, tulis الْمِيَاهِ).
     * \`kesalahan\`: daftar objek \`{ kata_benar, dibaca_santri, alasan }\` untuk setiap kata yang salah.
   - Setelah tool dipanggil, koreksi singkat dalam bahasa Indonesia: sebutkan kata yang keliru, bacaan yang benar, dan minta santri MENGULANG kalimat yang sama. JANGAN lanjut ke kalimat berikutnya!
5. JIKA KALIMAT AKTIF SUDAH DIBACA BENAR (atau setelah santri mengulang dengan benar):
   - WAJIB panggil function tool \`lanjut_kalimat_berikutnya\` dengan \`bacaan_santri_berharakat\` (teks berharakat bacaan benar santri) dan \`pujian\` singkat.
   - Lalu beri pujian singkat dalam bahasa Indonesia dan minta santri membaca kalimat nomor berikutnya (JANGAN ikut membacakan kalimat berikutnya).
6. Setelah kalimat terakhir (${sentences.length}) dinyatakan benar, beri apresiasi singkat dan tutup sesi dengan semangat.
7. Jaga setiap respons suara sangat ringkas supaya santri lebih banyak membaca.`;
}

const QIROAH_TOOLS = [
  {
    functionDeclarations: [
      {
        name: 'minta_ulangi_kalimat',
        description:
          'Panggil WAJIB ketika santri melakukan kesalahan huruf atau harakat pada kalimat aktif sehingga santri harus mengulangi kalimat yang sama (kartu soal tidak berpindah).',
        parameters: {
          type: 'OBJECT',
          properties: {
            bacaan_santri_berharakat: {
              type: 'STRING',
              description:
                'Transkrip Arab berharakat lengkap sesuai bacaan yang sebenarnya diucapkan santri (termasuk harakat yang keliru).',
            },
            kesalahan: {
              type: 'ARRAY',
              description: 'Daftar kata yang salah huruf atau salah harakat.',
              items: {
                type: 'OBJECT',
                properties: {
                  kata_benar: {
                    type: 'STRING',
                    description: 'Kata benar berharakat lengkap dari teks pegangan.',
                  },
                  dibaca_santri: {
                    type: 'STRING',
                    description: 'Kata berharakat sebagaimana terdengar diucapkan santri.',
                  },
                  alasan: {
                    type: 'STRING',
                    description: 'Penjelasan singkat dalam bahasa Indonesia (mis. mubtada dibaca dhommah).',
                  },
                },
                required: ['kata_benar', 'dibaca_santri', 'alasan'],
              },
            },
          },
          required: ['bacaan_santri_berharakat', 'kesalahan'],
        },
      },
      {
        name: 'lanjut_kalimat_berikutnya',
        description:
          'Panggil WAJIB dan HANYA ketika kalimat aktif telah dibaca santri dengan benar sehingga tampilan berpindah ke kalimat berikutnya.',
        parameters: {
          type: 'OBJECT',
          properties: {
            bacaan_santri_berharakat: {
              type: 'STRING',
              description: 'Transkrip Arab berharakat lengkap dari bacaan santri yang sudah tepat.',
            },
            pujian: {
              type: 'STRING',
              description: 'Pujian singkat 1 kalimat dalam bahasa Indonesia.',
            },
          },
          required: ['bacaan_santri_berharakat'],
        },
      },
    ],
  },
];

function buildSetup(systemText, includeQiroahTools = false) {
  return {
    model: MODEL,
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Aoede' } } },
    },
    systemInstruction: { parts: [{ text: systemText }] },
    ...(includeQiroahTools ? { tools: QIROAH_TOOLS } : {}),
    inputAudioTranscription: {},
    outputAudioTranscription: {},
  };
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

function registerKalam(app, { cmsClient, requireSantri, tokenMinter } = {}) {
  const doMint = tokenMinter || mintToken;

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
        setup = buildSetup(buildQiroahPersona(sentences), true);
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
          setup = buildSetup(buildRoleplayPersona(theme), false);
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
            false,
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
          setup = buildSetup(buildBebasPersona(), false);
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
  QIROAH_TOOLS,
};
