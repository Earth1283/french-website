import type { Lesson } from '../../types';

export const smalltalkLessons: Lesson[] = [
  {
    id: 'smalltalk-1',
    title: 'Weather: The Universal Icebreaker',
    subtitle: 'Talking about weather transcends all cultural barriers. Even the French respect this.',
    xpReward: 20,
    vocab: [
      {
        id: '0', french: 'Il fait beau',
        english: 'The weather is nice / It\'s nice out',
        pronunciation: 'il fɛ bo',
        funnyNote: 'Say this on a gray Paris day and watch the French nod politely while internally disagreeing.',
      },
      {
        id: '1', french: 'Il fait mauvais',
        english: 'The weather is bad',
        pronunciation: 'il fɛ movɛ',
      },
      {
        id: '2', french: 'Il pleut',
        english: 'It\'s raining',
        pronunciation: 'il plø',
      },
      {
        id: '3', french: 'Il fait chaud / froid',
        english: 'It\'s hot / cold',
        pronunciation: 'il fɛ ʃo / fʁwa',
        funnyNote: 'France has actual seasons. "Il fait chaud" in August in Paris — you\'ll need this.',
      },
      {
        id: '4', french: 'Il neige',
        english: 'It\'s snowing',
        pronunciation: 'il nɛʒ',
      },
    ],
    exercises: [
      {
        id: '0', type: 'multiple-choice',
        prompt: 'It\'s a beautiful sunny day. What do you say?',
        answer: 'Il fait beau !',
        options: ['Il fait mauvais', 'Il fait beau !', 'Il pleut', 'Il fait froid'],
        explanation: "Il fait beau is the standard expression for nice weather. Mauvais means bad, and froid means cold.",
      },
      {
        id: '1', type: 'translation',
        prompt: 'How do you say "It\'s cold"?',
        answer: 'Il fait froid',
        hint: '"Il fait" + the temperature adjective',
        explanation: "Il fait froid uses the impersonal il fait, not être or avoir, to describe temperature.",
      },
      {
        id: '2', type: 'multiple-choice',
        prompt: 'You\'re sweating in July. What do you say?',
        answer: 'Il fait chaud',
        options: ['Il fait froid', 'Il fait chaud', 'Il neige', 'Il pleut'],
        explanation: "Il fait chaud is the impersonal weather expression for hot. Il pleut and il neige describe precipitation, not temperature.",
      },
      {
        id: '3', type: 'fill-blank',
        prompt: 'Il fait ___ (It\'s hot)',
        answer: 'chaud',
        explanation: "Chaud is the adjective for hot in the impersonal weather structure il fait.",
      },
      {
        id: '4', type: 'fill-blank',
        prompt: 'Il ___ (It\'s snowing)',
        answer: 'neige',
        explanation: "Neige is the conjugated form of neiger, so il neige means it's snowing. The subject is il.",
      },
      {
        id: '5', type: 'translation',
        prompt: 'How do you say "The weather is bad"?',
        answer: 'il fait mauvais',
        explanation: "Il fait mauvais is the impersonal structure for bad weather. Mauvais does not change for gender here.",
      },
    ],
  },
  {
    id: 'smalltalk-2',
    title: 'Opinions, Emotions & Compliments',
    subtitle: 'Express yourself. Poorly but enthusiastically.',
    xpReward: 20,
    vocab: [
      {
        id: '0', french: 'C\'est magnifique !',
        english: 'It\'s magnificent!',
        pronunciation: 'sɛ maɲifik',
        funnyNote: 'Use this freely. The Eiffel Tower. A really good croissant. A sunset. All magnifique.',
      },
      {
        id: '1', french: 'C\'est incroyable !',
        english: 'It\'s incredible!',
        pronunciation: 'sɛ tɛ̃kʁwajabl',
      },
      {
        id: '2', french: 'Je suis fatigué(e)',
        english: 'I\'m tired',
        pronunciation: 'ʒə sɥi fatiɡe',
        funnyNote: 'The universal state of a tourist.',
      },
      {
        id: '3', french: 'Je suis content(e)',
        english: 'I\'m happy',
        pronunciation: 'ʒə sɥi kɔ̃tɑ̃',
        funnyNote: '"Content" in French means happy/satisfied — NOT the English "content" (which would be "contenu").',
      },
      {
        id: '4', french: 'Vous êtes très sympa',
        english: 'You\'re very kind/nice',
        pronunciation: 'vu zɛt tʁɛ sɛ̃pa',
        funnyNote: '"Sympa" (short for sympathique) is the French word for "nice person". A powerful compliment.',
      },
      {
        id: '5', french: 'J\'adore ça !',
        english: 'I love that!',
        pronunciation: 'ʒadɔʁ sa',
      },
      {
        id: '6', french: 'Je n\'aime pas trop ça',
        english: 'I don\'t really like that',
        pronunciation: 'ʒə nɛm pa tʁo sa',
        funnyNote: 'The polite French way of saying something is terrible.',
      },
    ],
    exercises: [
      {
        id: '0', type: 'multiple-choice',
        prompt: 'Your host is very kind. What do you say?',
        answer: 'Vous êtes très sympa',
        options: ['Vous êtes très bon', 'Vous êtes très sympa', 'Merci pour ça', 'Très bien vous'],
        explanation: "Vous êtes très sympa uses the formal vous, matching a host. Bon describes quality, and merci pour ça is a thank-you, not a compliment about the person.",
      },
      {
        id: '1', type: 'translation',
        prompt: 'How do you say "I\'m tired"?',
        answer: 'Je suis fatigué',
        hint: 'Use "Je suis" + the adjective. Mind the accents.',
        explanation: "Fatigué is the masculine form. A woman says je suis fatiguée, with the -e for agreement.",
      },
      {
        id: '2', type: 'fill-blank',
        prompt: '"C\'est ___ !" (It\'s magnificent!)',
        answer: 'magnifique',
        hint: 'The French cognate of "magnificent"',
        explanation: "Magnifique is the French equivalent of magnificent, the cognate given in the hint. Use it with c'est as a general exclamation.",
      },
      {
        id: '3', type: 'multiple-choice',
        prompt: 'How do you politely say you don\'t really like something?',
        answer: 'Je n\'aime pas trop ça',
        options: ['Je n\'aime pas trop ça', 'C\'est incroyable !', 'J\'adore ça !', 'Vous êtes très sympa'],
        explanation: "Je n'aime pas trop ça is the polite way to say you don't really like it. The other options express enthusiasm or compliments.",
      },
      {
        id: '4', type: 'fill-blank',
        prompt: 'J\'___ ça ! (I love that!)',
        answer: 'adore',
        explanation: "Adorer is the verb to love, and adore is its first-person singular form in this exclamation.",
      },
      {
        id: '5', type: 'translation',
        prompt: 'Say "I\'m happy" (you are a man)',
        answer: 'je suis content',
        explanation: "Content means happy or satisfied, not contained. The masculine form is content, and a woman says je suis contente.",
      },
    ],
  },
];
