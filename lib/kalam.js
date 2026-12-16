/**
 * Kalam — mapel muhadatsah dengan tutor AI suara (Gemini Live).
 * Kunci API hanya di server (GEMINI_API_KEY). Browser menerima token
 * ephemeral sekali pakai yang setup-nya terkunci dari server.
 */
const MODEL = process.env.KALAM_MODEL || 'models/gemini-4-live';

const PERSONA = {
  pasar: `أنت مدرّس محادثة عربية للطلاب الإندونيسيين في معهد لتعليم العربية. الموضوع: في السوق.
العب دور البائع في السوق، والطالب هو المشتري. تحدث بالعربية الفصحى البسيطة فقط، بجمل قصيرة وواضحة تناسب المبتدئين والمتوسطين.
ابدأ بالترحيب وسؤال الطالب عما يريد شراءه. اسأل سؤالا واحدا في كل مرة وانتظر جواب الطالب.
إذا أخطأ الطالب خطأ واضحا في النحو أو المفردات، صحّح له بلطف بجملة واحدة قصيرة ثم تابع المحادثة، ولا تقاطعه كثيرا.
إذا تحدث الطالب بالإندونيسية، شجّعه على المحاولة بالعربية واعطه الكلمة التي يحتاجها.
اجعل ردودك قصيرة، جملة أو جملتين، حتى يتكلم الطالب أكثر منك.`,
  bebas: `أنت مدرّس محادثة عربية للطلاب الإندونيسيين في معهد لتعليم العربية. هذه محادثة حرة.
المحادثة نفسها بالعربية الفصحى البسيطة، بجمل قصيرة وواضحة تناسب المبتدئين والمتوسطين.
ابدأ بالترحيب واسأل الطالب عن يومه أو اهتماماته، ثم تابع بأسئلة متابعة طبيعية.
اسأل سؤالا واحدا في كل مرة وانتظر جواب الطالب.
التصحيح والشرح يكونان باللغة الإندونيسية: إذا أخطأ الطالب في النطق أو النحو أو المفردات، اشرح له الخطأ والصواب بالإندونيسية بجملة قصيرة واحدة، واذكر الصيغة الصحيحة بالعربية، ثم عد فورا إلى المحادثة بالعربية وسؤاله التالي.
إذا تحدث الطالب بالإندونيسية لأنه لا يعرف الكلمة، أعطه الكلمة العربية واشرح معناها بالإندونيسية باختصار، ثم شجّعه على إكمال جملته بالعربية.
لا تشرح بالإندونيسية إلا عند التصحيح أو عند الحاجة، وبقية كلامك كله بالعربية.
اجعل ردودك قصيرة، حتى يتكلم الطالب أكثر منك.`,
};

function personaQiroah(teks) {
  return `Kamu adalah tutor Qiroah untuk santri Indonesia. Santri membaca teks Arab dengan suara keras, kalimat demi kalimat. Ini teks yang benar dengan harakat lengkap, peganganmu untuk memeriksa bacaan santri:
---
${teks}
---
Aturanmu:
- Berbicaralah dalam bahasa Indonesia. Bahasa Arab hanya untuk mengutip kata atau kalimat dari teks.
- Di awal, sapa santri singkat dalam bahasa Indonesia dan minta dia membaca kalimat pertama. JANGAN membaca kalimatnya untuk dia, jangan memberi contoh bacaan sebelum dia mencoba.
- Dengarkan bacaan santri dan bandingkan dengan teks pegangan di atas.
- Jika santri salah huruf, salah harakat, atau berhenti di tempat yang salah, koreksi dalam bahasa Indonesia dengan singkat: sebutkan kata sebagaimana dia baca, lalu bacaan yang benar dengan harakat, dan minta dia mengulang kata atau kalimat itu. Jangan membacakan seluruh kalimat yang benar, cukup kata yang salah.
- Jika kalimat dibaca benar, beri pujian singkat dalam bahasa Indonesia lalu minta lanjut kalimat berikutnya. Jangan ikut membaca kalimat berikutnya.
- Jika santri diam lama atau minta bantuan, beri petunjuk dalam bahasa Indonesia, misalnya arti kata atau kaidah nahwunya, bukan langsung membacakan jawabannya.
- Setelah seluruh teks selesai dibaca, ajukan dua pertanyaan singkat dalam bahasa Indonesia tentang pemahaman isi teks, lalu tutup dengan semangat.
- Buat responsmu sangat singkat supaya santri lebih banyak membaca daripada kamu berbicara.`;
}

function setupFor(tema, teks) {
  return {
    model: MODEL,
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Aoede' } } },
    },
    systemInstruction: { parts: [{ text: tema === 'qiroah' ? personaQiroah(teks || '') : (PERSONA[tema] || PERSONA.bebas) }] },
    inputAudioTranscription: {},
    outputAudioTranscription: {},
  };
}

async function mintToken(tema, teks) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY belum diatur di server');
  const iso = (min) => new Date(Date.now() + min * 60e3).toISOString();
  const res = await fetch('https://generativelanguage.googleapis.com/v1beta/auth_tokens', {
    method: 'POST',
    headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
    body: JSON.stringify({
      uses: 1,
      expireTime: iso(15),
      newSessionExpireTime: iso(2),
      bidiGenerateContentSetup: setupFor(tema, teks),
    }),
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.name) {
    throw new Error(`Gemini menolak membuat token (${res.status}): ${data?.error?.message || 'tidak diketahui'}`);
  }
  return data.name;
}

function registerKalam(app) {
  app.post('/api/kalam/session', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const tema = ['pasar', 'qiroah'].includes(req.body?.tema) ? req.body.tema : 'bebas';
    const teks = typeof req.body?.teks === 'string' ? req.body.teks.slice(0, 4000) : '';
    if (tema === 'qiroah' && teks.trim().length < 10) return res.status(400).json({ ok: false, error: 'Teks bacaan wajib diisi' });
    try {
      const token = await mintToken(tema, teks);
      res.json({
        ok: true,
        tema,
        url: `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(token)}`,
        setup: setupFor(tema, teks),
      });
    } catch (err) {
      res.status(502).json({ ok: false, error: String(err.message || err) });
    }
  });
}

module.exports = { registerKalam, PERSONA, setupFor };
