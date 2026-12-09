// Materi contoh Fathul Qarib — Fashl Furudhul Wudhu (فُرُوضُ الْوُضُوءِ)
// Dirancang untuk Game Tasykil I'rob, Latihan Membaca (Suara), Eksplorasi, Bedah, dan Detektif.

function target(teks, word, expected, note) {
  const start = teks.indexOf(word);
  if (start < 0 || teks.indexOf(word, start + word.length) >= 0) {
    throw new Error(`Kata target Fathul Qarib tidak unik: ${word}`);
  }
  return { start, end: start + word.length, expected, note };
}

function span(teks, word, jenis, nilai, judul, isi, extra = {}) {
  const start = teks.indexOf(word);
  if (start < 0 || teks.indexOf(word, start + word.length) >= 0) {
    throw new Error(`Span Fathul Qarib tidak unik: ${word}`);
  }
  return { start, end: start + word.length, jenis, nilai, catatan: '', notes: [{ judul, isi }], ...extra };
}

const PASSAGES = [
  {
    judul: 'Enam Fardhu Wudhu (Pembuka)',
    bab: 'Fathul Qarib · Furudhul Wudhu',
    teks: 'فُرُوضُ الْوُضُوءِ سِتَّةُ أَشْيَاءَ: أَوَّلُهَا النِّيَّةُ عِنْدَ غَسْلِ الْوَجْهِ.',
    targets: (t) => [
      target(t, 'فُرُوضُ', 'u', 'Mubtada’ (pokok kalimat) hukumnya rafa‘, ditandai dengan dhammah.'),
      target(t, 'الْوُضُوءِ', 'i', 'Mudhaf ilaih yang disandari فُرُوضُ hukumnya jar, ditandai dengan kasrah.'),
      target(t, 'غَسْلِ', 'i', 'Mudhaf ilaih setelah zharaf عِنْدَ hukumnya jar, ditandai dengan kasrah.'),
      target(t, 'الْوَجْهِ', 'i', 'Mudhaf ilaih dari غَسْلِ hukumnya jar, ditandai dengan kasrah.'),
    ],
    spans: (t) => [
      span(t, 'فُرُوضُ', 'irob', 'mubtada’ marfu‘', 'Kedudukan Kata', 'فُرُوضُ menjadi mubtada’ di awal jumlah ismiyyah sehingga dibaca rafa‘ dengan dhammah.', {
        detektifSalah: 'maf‘ul bih manshub',
        detektifKoreksi: 'فُرُوضُ berada di awal kalimat sebagai pokok bahasan (mubtada’), bukan objek.',
      }),
      span(t, 'الْوُضُوءِ', 'irob', 'mudhaf ilaih majrur', 'Kedudukan Kata', 'الْوُضُوءِ disandarkan kepada فُرُوضُ sehingga dibaca jar dengan kasrah.'),
      span(t, 'غَسْلِ', 'irob', 'mudhaf ilaih majrur', 'Kaidah Zharaf', 'Isim setelah zharaf عِنْدَ berkedudukan sebagai mudhaf ilaih dan dibaca jar.'),
      span(t, 'الْوَجْهِ', 'tanda_irob', 'kasrah', 'Tanda I‘rab', 'الْوَجْهِ adalah isim mufrad dalam keadaan jar, maka tanda jarnya kasrah.'),
    ],
  },
  {
    judul: 'Membasuh Wajah saat Berwudhu',
    bab: 'Fathul Qarib · Furudhul Wudhu',
    teks: 'يَغْسِلُ الْمُسْلِمُ الْوَجْهَ عِنْدَ الْوُضُوءِ.',
    targets: (t) => [
      target(t, 'يَغْسِلُ', 'u', 'Fi‘l mudhari‘ yang sepi dari amil nashab dan jazm dibaca rafa‘ dengan dhammah.'),
      target(t, 'الْمُسْلِمُ', 'u', 'Fa‘il (pelaku yang berwudhu) dibaca rafa‘, tandanya dhammah.'),
      target(t, 'الْوَجْهَ', 'a', 'Maf‘ul bih (anggota yang dibasuh) dibaca nashab, tandanya fathah.'),
      target(t, 'الْوُضُوءِ', 'i', 'Mudhaf ilaih setelah zharaf عِنْدَ dibaca jar, tandanya kasrah.'),
    ],
    spans: (t) => [
      span(t, 'يَغْسِلُ', 'shigot', 'fi‘l mudhari‘', 'Bentuk Kata', 'يَغْسِلُ adalah fi‘l mudhari‘ yang menunjukkan perbuatan membasuh.', {
        detektifSalah: 'fi‘l madhi',
        detektifKoreksi: 'Huruf mudhara‘ah يَ di awal menunjukkan fi‘l mudhari‘, bukan fi‘l madhi.',
      }),
      span(t, 'الْمُسْلِمُ', 'irob', 'fa‘il marfu‘', 'Kedudukan Kata', 'الْمُسْلِمُ adalah pelaku dari يَغْسِلُ sehingga wajib dibaca rafa‘ dengan dhammah.'),
      span(t, 'الْوَجْهَ', 'irob', 'maf‘ul bih manshub', 'Kedudukan Kata', 'الْوَجْهَ adalah objek yang dikenai basuhan sehingga dibaca nashab dengan fathah.'),
      span(t, 'الْوُضُوءِ', 'tanda_irob', 'kasrah', 'Tanda I‘rab', 'الْوُضُوءِ berstatus mudhaf ilaih majrur, tanda jarnya kasrah.'),
    ],
  },
  {
    judul: 'Mengusap Kepala dan Membasuh Kaki',
    bab: 'Fathul Qarib · Furudhul Wudhu',
    teks: 'يَمْسَحُ الْمُتَوَضِّئُ بَعْضَ الرَّأْسِ وَيَغْسِلُ الرِّجْلَ إِلَى الْكَعْبِ.',
    targets: (t) => [
      target(t, 'الْمُتَوَضِّئُ', 'u', 'Fa‘il (orang yang berwudhu) dibaca rafa‘, tandanya dhammah.'),
      target(t, 'بَعْضَ', 'a', 'Maf‘ul bih dari يَمْسَحُ dibaca nashab, tandanya fathah.'),
      target(t, 'الرَّأْسِ', 'i', 'Mudhaf ilaih setelah بَعْضَ dibaca jar, tandanya kasrah.'),
      target(t, 'الرِّجْلَ', 'a', 'Maf‘ul bih dari يَغْسِلُ dibaca nashab, tandanya fathah.'),
      target(t, 'الْكَعْبِ', 'i', 'Isim majrur setelah huruf jar إِلَى dibaca jar, tandanya kasrah.'),
    ],
    spans: (t) => [
      span(t, 'الْمُتَوَضِّئُ', 'irob', 'fa‘il marfu‘', 'Kedudukan Kata', 'الْمُتَوَضِّئُ adalah pelaku perbuatan mengusap, dibaca rafa‘ dengan dhammah.'),
      span(t, 'بَعْضَ', 'irob', 'maf‘ul bih manshub', 'Fikih & Nahwu', 'Fathul Qarib menyebut mengusap sebagian kepala (بَعْضَ الرَّأْسِ); بَعْضَ dibaca fathah karena menjadi maf‘ul bih.'),
      span(t, 'الرَّأْسِ', 'irob', 'mudhaf ilaih majrur', 'Kedudukan Kata', 'الرَّأْسِ disandari kata بَعْضَ sehingga dibaca jar dengan kasrah.'),
      span(t, 'الرِّجْلَ', 'irob', 'maf‘ul bih manshub', 'Kedudukan Kata', 'الرِّجْلَ menjadi objek dari fi‘l يَغْسِلُ sehingga dibaca nashab dengan fathah.', {
        detektifSalah: 'fa‘il marfu‘',
        detektifKoreksi: 'Kaki adalah bagian yang dibasuh (maf‘ul bih), bukan pelaku.',
      }),
      span(t, 'الْكَعْبِ', 'irob', 'isim majrur', 'Huruf Jar', 'الْكَعْبِ didahului huruf jar إِلَى sehingga wajib dibaca jar dengan kasrah.'),
    ],
  },
  {
    judul: 'Kewajiban Tertib dalam Wudhu',
    bab: 'Fathul Qarib · Furudhul Wudhu',
    teks: 'يُلْزِمُ الْفِقْهُ التَّرْتِيبَ فِي أَفْعَالِ الْوُضُوءِ.',
    targets: (t) => [
      target(t, 'الْفِقْهُ', 'u', 'Fa‘il dari يُلْزِمُ dibaca rafa‘, tandanya dhammah.'),
      target(t, 'التَّرْتِيبَ', 'a', 'Maf‘ul bih (yang diwajibkan) dibaca nashab, tandanya fathah.'),
      target(t, 'أَفْعَالِ', 'i', 'Isim majrur setelah huruf jar فِي dibaca jar, tandanya kasrah.'),
      target(t, 'الْوُضُوءِ', 'i', 'Mudhaf ilaih dari أَفْعَالِ dibaca jar, tandanya kasrah.'),
    ],
    spans: (t) => [
      span(t, 'الْفِقْهُ', 'irob', 'fa‘il marfu‘', 'Kedudukan Kata', 'الْفِقْهُ menjadi fa‘il sehingga dibaca rafa‘ dengan dhammah.'),
      span(t, 'التَّرْتِيبَ', 'irob', 'maf‘ul bih manshub', 'Kedudukan Kata', 'التَّرْتِيبَ adalah rukun keenam wudhu; di kalimat ini berkedudukan sebagai maf‘ul bih (nashab/fathah).'),
      span(t, 'أَفْعَالِ', 'irob', 'isim majrur', 'Huruf Jar', 'أَفْعَالِ didahului huruf jar فِي sehingga dibaca jar dengan kasrah.'),
      span(t, 'الْوُضُوءِ', 'irob', 'mudhaf ilaih majrur', 'Kedudukan Kata', 'الْوُضُوءِ menjadi mudhaf ilaih bagi أَفْعَالِ sehingga dibaca jar dengan kasrah.'),
    ],
  },
];

module.exports = PASSAGES.map((p) => ({
  judul: p.judul,
  bab: p.bab,
  teks: p.teks,
  targets: p.targets(p.teks),
  spans: p.spans(p.teks),
}));
