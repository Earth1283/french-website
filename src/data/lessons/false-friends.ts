import type { Lesson } from '../../types';

export const falseFriendsLessons: Lesson[] = [
  {
    id: 'false-friends-1',
    title: 'Words That Will Betray You',
    subtitle: '"Librairie" is not a library. "Actuellement" is not "actually". These words are traps.',
    xpReward: 30,
    vocab: [
      {
        id: '0', french: 'Préservatif',
        english: 'Contraceptive (NOT "preservative")',
        pronunciation: 'pʁezɛʁvatif',
        funnyNote: '"Conservateur" is the word you want for food preservatives. "Préservatif" means something very different — a common trap for English speakers.',
      },
      {
        id: '1', french: 'Blessé(e)',
        english: 'Injured (NOT "blessed")',
        pronunciation: 'blɛse',
        example: 'Il est blessé.',
        exampleTranslation: 'He is injured.',
        funnyNote: 'Do not say "Je suis blessé" thinking you\'re saying "I\'m blessed". You\'re telling people you\'re hurt.',
      },
      {
        id: '2', french: 'Librairie',
        english: 'Bookshop (NOT "library")',
        pronunciation: 'libʁɛʁi',
        funnyNote: 'A library is "une bibliothèque". A bookshop is "une librairie". Ask for directions to a "librairie" expecting to borrow books and you\'ll end up buying them.',
      },
      {
        id: '3', french: 'Sensible',
        english: 'Sensitive (NOT "sensible")',
        pronunciation: 'sɑ̃sibl',
        funnyNote: 'Describing yourself as "très sensible" means very emotional/sensitive, not very reasonable.',
      },
      {
        id: '4', french: 'Rester',
        english: 'To stay (NOT "to rest")',
        pronunciation: 'ʁɛste',
        funnyNote: '"Je veux rester ici" = I want to stay here. NOT I want to rest here. "Se reposer" means to rest.',
      },
      {
        id: '5', french: 'Attendre',
        english: 'To wait (NOT "to attend")',
        pronunciation: 'atɑ̃dʁ',
        funnyNote: '"J\'attends" = I\'m waiting. Not "I\'m attending". Very different.',
      },
      {
        id: '6', french: 'Actuellement',
        english: 'Currently (NOT "actually")',
        pronunciation: 'aktyɛlmɑ̃',
        funnyNote: '"Actuellement je travaille à Paris" = Currently I work in Paris. "En fait" is "actually".',
      },
      {
        id: '7', french: 'Demander',
        english: 'To ask (NOT "to demand")',
        pronunciation: 'dəmɑ̃de',
        funnyNote: '"Je demande" sounds aggressive in English but it just means "I\'m asking". Breathe.',
      },
      {
        id: '8', french: 'Gentil(le)',
        english: 'Kind/Nice (NOT "gentle")',
        pronunciation: 'ʒɑ̃ti',
        funnyNote: '"Il est très gentil" = He is very kind. "Doux" means gentle.',
      },
      {
        id: '9', french: 'Passer un examen',
        english: 'To take an exam (NOT "to pass an exam")',
        pronunciation: 'pase œ̃ ɛɡzamɛ̃',
        funnyNote: 'You\'ve "passed" an exam in English. In French, "passer un examen" just means to sit/take it. "Réussir un examen" = to pass it.',
      },
    ],
    exercises: [
      {
        id: '0', type: 'multiple-choice',
        prompt: 'A tourist asks a grocer for "des préservatifs" thinking it means preservatives. What do they actually mean in French?',
        answer: 'Contraceptives',
        options: ['Food additives', 'Bandages', 'Contraceptives', 'Vitamins'],
        explanation: "Préservatif means condom, not food preservative. The food word is conservateur, and the English cognate misleads.",
      },
      {
        id: '1', type: 'multiple-choice',
        prompt: 'What does "librairie" mean?',
        answer: 'Bookshop',
        options: ['Library', 'Bookshop', 'Book club', 'Reading room'],
        explanation: "Librairie means bookshop. A library is une bibliothèque, the word the false friend would tempt you toward.",
      },
      {
        id: '2', type: 'multiple-choice',
        prompt: '"Actuellement" means:',
        answer: 'Currently',
        options: ['Actually', 'In actuality', 'Currently', 'In reality'],
        explanation: "Actuellement means currently, not actually. For actually, use en fait.",
      },
      {
        id: '3', type: 'multiple-choice',
        prompt: '"Je suis blessé" means:',
        answer: 'I\'m hurt/injured',
        options: ['I\'m blessed', 'I\'m surprised', 'I\'m hurt/injured', 'I\'m offended'],
        explanation: "Blessé means injured, from blesser to hurt. The English word blessed corresponds to béni, not blessé.",
      },
      {
        id: '4', type: 'translation',
        prompt: 'Which French word means "to wait" (not "to attend")?',
        answer: 'attendre',
        hint: 'The deceptive cognate of "attend"',
        explanation: "Attendre means to wait, as in attendre le bus. Assister à is the French for attend, as at an event.",
      },
      {
        id: '5', type: 'fill-blank',
        prompt: 'Je suis ___ (I\'m injured, NOT "blessed")',
        answer: 'blessé',
        explanation: "Blessé is a past participle used as an adjective, meaning injured. Je suis blessé describes a person who is hurt.",
      },
      {
        id: '6', type: 'fill-blank',
        prompt: 'Je vais ___ à la maison (I\'m going to stay home, NOT "rest")',
        answer: 'rester',
        explanation: "Rester means to stay in a place. Se reposer is the verb for resting, so the two are distinct.",
      },
      {
        id: '7', type: 'translation',
        prompt: 'How do you say "to ask" (NOT "to demand")?',
        answer: 'demander',
        explanation: "Demander means to ask, for a question or request. Exiger is the stronger verb for demanding.",
      },
    ],
  },
];
