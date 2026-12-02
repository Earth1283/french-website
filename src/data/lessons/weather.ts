import type { Lesson } from '../../types';

export const weatherLessons: Lesson[] = [
  {
    id: 'weather-1',
    title: 'Il Fait Beau — Or Does It?',
    subtitle: 'Weather is the universal French small-talk opener. Master it first.',
    xpReward: 20,
    vocab: [
      {
        id: '0', french: 'Il fait beau',
        english: 'The weather is nice',
        pronunciation: 'il fɛ bo',
        funnyNote: 'Literally "it makes beautiful". French weather uses "faire" not "être". Never say "il est beau" about the weather — that means someone is handsome.',
      },
      {
        id: '1', french: 'Il fait mauvais',
        english: 'The weather is bad',
        pronunciation: 'il fɛ movɛ',
      },
      {
        id: '2', french: 'Il fait chaud',
        english: 'It\'s hot',
        pronunciation: 'il fɛ ʃo',
      },
      {
        id: '3', french: 'Il fait froid',
        english: 'It\'s cold',
        pronunciation: 'il fɛ fʁwa',
      },
      {
        id: '4', french: 'Il pleut',
        english: 'It\'s raining',
        pronunciation: 'il plø',
        funnyNote: '"Pleuvoir" is conjugated in the third person only. It is just "il pleut". That\'s it. The verb exists for no other subject.',
      },
      {
        id: '5', french: 'Il neige',
        english: 'It\'s snowing',
        pronunciation: 'il nɛʒ',
      },
      {
        id: '6', french: 'Il y a du vent',
        english: 'It\'s windy',
        pronunciation: 'il ja dy vɑ̃',
        funnyNote: '"Il y a" = there is/are. "Du soleil" = sunshine. "Du brouillard" = fog. All follow the same pattern.',
      },
      {
        id: '7', french: 'Quel temps fait-il ?',
        english: 'What\'s the weather like?',
        pronunciation: 'kɛl tɑ̃ fɛ til',
        funnyNote: '"Temps" means both "weather" AND "time" in French. Context distinguishes them. Quel temps = what weather. Combien de temps = how much time.',
      },
    ],
    exercises: [
      {
        id: '0', type: 'translation',
        prompt: 'How do you say "It\'s raining"?',
        answer: 'Il pleut',
        hint: 'Pleuvoir only conjugates in third person singular',
        explanation: "Pleuvoir is conjugated only in the il form, with no other subject. Weather verbs are always third-person singular: il pleut, il neige.",
      },
      {
        id: '1', type: 'multiple-choice',
        prompt: '"Il fait chaud" means?',
        answer: 'It\'s hot',
        options: ['It\'s cold', 'It\'s nice', 'It\'s hot', 'It\'s windy'],
        explanation: "Weather uses faire, not être: il fait chaud literally means it makes hot. Il est chaud would describe an object or a person.",
      },
      {
        id: '2', type: 'fill-blank',
        prompt: 'Il y a du ___ (It\'s windy)',
        answer: 'vent',
        hint: '"Du vent" = some wind',
        explanation: "Il y a du + a noun describes conditions. Vent is masculine, so the partitive is du, and the phrase means there is some wind.",
      },
      {
        id: '3', type: 'multiple-choice',
        prompt: 'How do you ask "What\'s the weather like?"',
        answer: 'Quel temps fait-il ?',
        options: ['Quelle heure est-il ?', 'Quel temps fait-il ?', 'Comment ça va ?', 'Quel âge as-tu ?'],
        explanation: "Quel temps fait-il ? asks about the weather. Quelle heure est-il ? asks the time, and the other options are unrelated questions.",
      },
      {
        id: '4', type: 'fill-blank',
        prompt: 'Il fait ___ (The weather is nice)',
        answer: 'beau',
        explanation: "Weather uses faire with an adjective: il fait beau. Il est beau would mean someone is handsome, not that the weather is nice.",
      },
      {
        id: '5', type: 'translation',
        prompt: 'Say "It\'s snowing"',
        answer: 'il neige',
        explanation: "Neiger, like pleuvoir, is a weather verb used only with il. It is conjugated in the third person singular, as il neige.",
      },
    ],
  },
  {
    id: 'weather-2',
    title: 'Seasons, Forecasts & French Complaints',
    subtitle: 'The French have opinions about weather. Many. Loudly expressed.',
    xpReward: 20,
    vocab: [
      {
        id: '0', french: 'le printemps',
        english: 'spring',
        pronunciation: 'lə pʁɛ̃tɑ̃',
        funnyNote: 'French spring is genuinely beautiful. Even Parisians become briefly pleasant.',
      },
      {
        id: '1', french: 'l\'été',
        english: 'summer',
        pronunciation: 'lete',
        funnyNote: 'Paris in August: everyone leaves. July–August is "les grandes vacances". Entire offices close. Plan accordingly.',
      },
      {
        id: '2', french: 'l\'automne',
        english: 'autumn / fall',
        pronunciation: 'lotɔn',
      },
      {
        id: '3', french: 'l\'hiver',
        english: 'winter',
        pronunciation: 'livɛʁ',
      },
      {
        id: '4', french: 'au printemps / en été / en automne / en hiver',
        english: 'in spring / in summer / in autumn / in winter',
        pronunciation: 'o pʁɛ̃tɑ̃ / ɑ̃ ete / ɑ̃ otɔn / ɑ̃ nivɛʁ',
        funnyNote: 'Use "au" before printemps (masculine). Use "en" before the other three. "En hiver" has a liaison: ɑ̃-nivɛʁ.',
      },
      {
        id: '5', french: 'la météo',
        english: 'the weather forecast',
        pronunciation: 'la meteo',
      },
      {
        id: '6', french: 'Il fait combien de degrés ?',
        english: 'What\'s the temperature?',
        pronunciation: 'il fɛ kɔ̃bjɛ̃ də dəɡʁe',
        funnyNote: 'France uses Celsius. 20°C = pleasant. 30°C = borderline canicule. 38°C = everyone complains to the government.',
      },
      {
        id: '7', french: 'une canicule',
        english: 'a heatwave',
        pronunciation: 'yn kanikyl',
        funnyNote: 'The French take canicules seriously after the catastrophic 2003 heatwave. Rightfully so.',
      },
    ],
    exercises: [
      {
        id: '0', type: 'multiple-choice',
        prompt: 'How do you say "in spring"?',
        answer: 'au printemps',
        options: ['en printemps', 'au printemps', 'à le printemps', 'dans printemps'],
        explanation: "Printemps is masculine, so à + le becomes au. Seasons other than spring take en: en été, en automne, en hiver.",
      },
      {
        id: '1', type: 'translation',
        prompt: 'What is "la météo"?',
        answer: 'The weather forecast',
        hint: 'Short for météorologie',
        explanation: "Météo is short for météorologie, and it is the everyday word for the forecast. Speakers use it constantly on the news.",
      },
      {
        id: '2', type: 'multiple-choice',
        prompt: '"En été" means?',
        answer: 'In summer',
        options: ['In autumn', 'In winter', 'In spring', 'In summer'],
        explanation: "Seasons other than printemps take en. Été is a vowel-initial word, so en stays unchanged and no article is used.",
      },
      {
        id: '3', type: 'fill-blank',
        prompt: 'En ___ (in autumn)',
        answer: 'automne',
        explanation: "After en, the seasons take no article: en automne. Only printemps takes au, because it is masculine and starts with a consonant.",
      },
      {
        id: '4', type: 'fill-blank',
        prompt: 'Il fait combien de ___ ? (What\'s the temperature?)',
        answer: 'degrés',
        explanation: "Degrés is the plural of degré. Combien de takes a plural noun, so the question asks how many degrees the temperature is.",
      },
      {
        id: '5', type: 'translation',
        prompt: 'Say "a heatwave"',
        answer: 'une canicule',
        explanation: "Canicule is a feminine noun, so the indefinite article is une. It means a heatwave specifically, not hot weather in general.",
      },
    ],
  },
];
