import type {
  SmLanguage,
  SmMusicMood,
  SmSceneVisual,
  SmTemplate,
  SmVideoRecipe,
  SmVisualStyle,
} from '@ai-preneur/shared';

/**
 * Fixed sample recipes per template and language: let the owner judge the look and the
 * voice of a campaign before any real content is produced.
 */
type Sample = Omit<SmVideoRecipe, 'template' | 'visualStyle' | 'musicMood' | 'coverTitle'>;

const ID: Record<SmTemplate, Sample> = {
  poin: {
    hook: {
      heading: '',
      text: 'Tiga hal yang bikin konten edukasi gampang diingat',
      narration:
        'Ini contoh gaya video edukasi poin-poin. Ada tiga hal yang bikin konten edukasi gampang diingat.',
    },
    points: [
      {
        heading: 'Singkat',
        text: 'Satu layar, satu ide. Penonton tidak perlu berpikir keras.',
        narration:
          'Pertama, singkat. Satu layar cukup satu ide, jadi penonton tidak perlu berpikir keras.',
      },
      {
        heading: 'Jelas',
        text: 'Pakai bahasa sehari-hari, bukan istilah teknis.',
        narration: 'Kedua, jelas. Pakai bahasa sehari-hari, bukan istilah teknis.',
      },
      {
        heading: 'Berguna',
        text: 'Ada hal yang bisa langsung dicoba hari ini.',
        narration: 'Ketiga, berguna. Selalu ada hal yang bisa langsung dicoba hari ini.',
      },
    ],
    cta: {
      heading: 'Simpan video ini',
      text: 'Mau contoh lainnya?',
      narration: 'Mau contoh lainnya? Simpan video ini dan ikuti akunnya.',
    },
    caption: 'Contoh gaya video edukasi poin-poin.',
    hashtags: ['#contoh'],
  },
  daftar: {
    hook: {
      heading: '',
      text: '3 kesalahan pemula yang paling sering terjadi',
      narration:
        'Ini contoh gaya video hook dan daftar. Tiga kesalahan pemula yang paling sering terjadi.',
    },
    points: [
      {
        heading: 'Terburu-buru',
        text: 'Langsung besar tanpa mencoba skala kecil dulu.',
        narration: 'Satu, terburu-buru. Langsung mulai besar tanpa mencoba skala kecil dulu.',
      },
      {
        heading: 'Tidak mencatat',
        text: 'Tidak tahu apa yang berhasil dan apa yang tidak.',
        narration: 'Dua, tidak mencatat. Akhirnya tidak tahu apa yang berhasil dan apa yang tidak.',
      },
      {
        heading: 'Ikut-ikutan',
        text: 'Meniru orang lain tanpa melihat kondisi sendiri.',
        narration: 'Tiga, ikut-ikutan. Meniru orang lain tanpa melihat kondisi sendiri.',
      },
    ],
    cta: {
      heading: 'Bagikan ke temanmu',
      text: 'Kamu pernah mengalami yang mana?',
      narration: 'Kamu pernah mengalami yang mana? Tulis di komentar ya.',
    },
    caption: 'Contoh gaya video hook dan daftar.',
    hashtags: ['#contoh'],
  },
  kutipan: {
    hook: {
      heading: 'Pegangan untuk pemula',
      text: 'Mulai dari yang kecil, tapi mulai hari ini.',
      narration: 'Ini contoh gaya video kutipan. Mulai dari yang kecil, tapi mulai hari ini.',
    },
    points: [
      {
        heading: '',
        text: 'Langkah kecil yang konsisten mengalahkan rencana besar yang tidak pernah jalan.',
        narration:
          'Langkah kecil yang konsisten selalu mengalahkan rencana besar yang tidak pernah dijalankan.',
      },
    ],
    cta: {
      heading: 'Ikuti untuk motivasi harian',
      text: 'Setuju?',
      narration: 'Setuju? Ikuti akun ini untuk konten berikutnya.',
    },
    caption: 'Contoh gaya video kutipan.',
    hashtags: ['#contoh'],
  },
};

const EN: Record<SmTemplate, Sample> = {
  poin: {
    hook: {
      heading: '',
      text: 'Three things that make a lesson easy to remember',
      narration:
        'This is a sample of the key points style. Three things that make a lesson easy to remember.',
    },
    points: [
      {
        heading: 'Short',
        text: 'One screen, one idea.',
        narration: 'First, keep it short. One screen, one idea.',
      },
      {
        heading: 'Clear',
        text: 'Everyday words, not jargon.',
        narration: 'Second, keep it clear. Use everyday words, not jargon.',
      },
      {
        heading: 'Useful',
        text: 'Something to try today.',
        narration: 'Third, make it useful. Give people something to try today.',
      },
    ],
    cta: {
      heading: 'Save this video',
      text: 'Want more examples?',
      narration: 'Want more examples? Save this video and follow along.',
    },
    caption: 'Sample of the key points style.',
    hashtags: ['#sample'],
  },
  daftar: {
    hook: {
      heading: '',
      text: '3 beginner mistakes everyone makes',
      narration:
        'This is a sample of the hook and list style. Three beginner mistakes everyone makes.',
    },
    points: [
      {
        heading: 'Rushing',
        text: 'Going big before testing small.',
        narration: 'One, rushing. Going big before testing small.',
      },
      {
        heading: 'No notes',
        text: 'Not knowing what worked.',
        narration: 'Two, no notes. You never know what worked.',
      },
      {
        heading: 'Copying',
        text: 'Following others blindly.',
        narration: 'Three, copying others without thinking.',
      },
    ],
    cta: {
      heading: 'Share with a friend',
      text: 'Which one was you?',
      narration: 'Which one was you? Tell us in the comments.',
    },
    caption: 'Sample of the hook and list style.',
    hashtags: ['#sample'],
  },
  kutipan: {
    hook: {
      heading: 'A rule for beginners',
      text: 'Start small, but start today.',
      narration: 'This is a sample of the quote style. Start small, but start today.',
    },
    points: [
      {
        heading: '',
        text: 'Small steps you keep taking beat big plans you never start.',
        narration: 'Small steps you keep taking will always beat big plans you never start.',
      },
    ],
    cta: {
      heading: 'Follow for more',
      text: 'Agree?',
      narration: 'Agree? Follow for the next one.',
    },
    caption: 'Sample of the quote style.',
    hashtags: ['#sample'],
  },
};

/** Scenes of the `animasi-2d` samples: [hook, ...points, cta]. */
type SampleVisuals = Record<SmTemplate, SmSceneVisual[]>;
const icon = (name: string): SmSceneVisual => ({ scene: 'ikon', icon: name, items: [] });

const VISUALS: Record<SmLanguage, SampleVisuals> = {
  id: {
    poin: [
      icon('gambar-ide'),
      {
        scene: 'banding',
        items: [
          { label: 'Panjang', icon: 'mood-confused' },
          { label: 'Singkat', icon: 'mood-happy' },
        ],
      },
      {
        scene: 'sebab-akibat',
        items: [
          { label: 'Bahasa sehari-hari', icon: 'message' },
          { label: 'Mudah dipahami', icon: 'brain' },
        ],
      },
      {
        scene: 'langkah',
        items: [
          { label: 'Tonton', icon: 'eye' },
          { label: 'Coba', icon: 'tools' },
          { label: 'Berhasil', icon: 'trophy' },
        ],
      },
      icon('bookmark'),
    ],
    daftar: [
      { scene: 'angka', number: '3', icon: 'alert', items: [] },
      icon('rocket'),
      icon('notebook'),
      icon('users'),
      icon('message'),
    ],
    kutipan: [
      icon('gambar-target'),
      { scene: 'kutipan', icon: 'stairs', items: [] },
      icon('heart'),
    ],
  },
  en: {
    poin: [
      icon('gambar-ide'),
      {
        scene: 'banding',
        items: [
          { label: 'Long', icon: 'mood-confused' },
          { label: 'Short', icon: 'mood-happy' },
        ],
      },
      {
        scene: 'sebab-akibat',
        items: [
          { label: 'Everyday words', icon: 'message' },
          { label: 'Easy to follow', icon: 'brain' },
        ],
      },
      {
        scene: 'langkah',
        items: [
          { label: 'Watch', icon: 'eye' },
          { label: 'Try', icon: 'tools' },
          { label: 'Win', icon: 'trophy' },
        ],
      },
      icon('bookmark'),
    ],
    daftar: [
      { scene: 'angka', number: '3', icon: 'alert', items: [] },
      icon('rocket'),
      icon('notebook'),
      icon('users'),
      icon('message'),
    ],
    kutipan: [
      icon('gambar-target'),
      { scene: 'kutipan', icon: 'stairs', items: [] },
      icon('heart'),
    ],
  },
};

const MOODS: Record<SmTemplate, SmMusicMood> = {
  poin: 'santai',
  daftar: 'semangat',
  kutipan: 'serius',
};

export function sampleRecipe(
  template: SmTemplate,
  language: SmLanguage,
  visualStyle: SmVisualStyle = 'teks',
): SmVideoRecipe {
  const base = (language === 'en' ? EN : ID)[template];
  const recipe: SmVideoRecipe = {
    template,
    visualStyle,
    musicMood: MOODS[template],
    coverTitle: '',
    ...base,
  };
  if (visualStyle !== 'animasi-2d') return recipe;
  const visuals = VISUALS[language][template];
  const at = (index: number) => visuals[index];
  return {
    ...recipe,
    hook: { ...recipe.hook, visual: at(0) },
    points: recipe.points.map((point, index) => ({ ...point, visual: at(index + 1) })),
    cta: { ...recipe.cta, visual: at(recipe.points.length + 1) },
  };
}

/** What "Coba dengar" says. */
export const VOICE_PREVIEW_TEXT: Record<SmLanguage, string> = {
  id: 'Halo! Ini contoh suara narasi untuk video campaign kamu. Kecepatan dan nadanya bisa diatur.',
  en: 'Hi! This is a sample of the narration voice for your campaign videos. Speed and pitch can be adjusted.',
};
