/**
 * Lightweight language detector for English and French.
 * Uses stopword scoring - no model call required.
 * Returns 'en', 'fr', or 'unknown' for ambiguous/short text.
 */

const EN_STOPWORDS = new Set([
  'the', 'and', 'of', 'to', 'a', 'in', 'that', 'is', 'it', 'for',
  'on', 'with', 'as', 'at', 'by', 'this', 'from', 'or', 'an', 'be',
  'are', 'was', 'were', 'been', 'have', 'has', 'had', 'do', 'does', 'did',
  'will', 'would', 'could', 'should', 'may', 'might', 'must', 'can', 'shall',
  'about', 'into', 'through', 'during', 'before', 'after', 'above', 'below',
  'between', 'among', 'under', 'over', 'again', 'further', 'then', 'once',
  'here', 'there', 'when', 'where', 'why', 'how', 'all', 'any', 'both',
  'each', 'few', 'more', 'most', 'other', 'some', 'such', 'no', 'nor', 'not',
  'only', 'own', 'same', 'so', 'than', 'too', 'very', 'just', 'now',
  'but', 'if', 'then', 'else', 'when', 'while', 'because', 'since', 'until',
  'than', 'that', 'what', 'which', 'who', 'whom', 'whose', 'however',
  'therefore', 'moreover', 'furthermore', 'nevertheless', 'nonetheless',
  'meanwhile', 'otherwise', 'instead', 'besides', 'also', 'even', 'still',
  'yet', 'already', 'once', 'always', 'often', 'usually', 'sometimes',
  'never', 'ever', 'recently', 'lately', 'today', 'tomorrow', 'yesterday',
  'now', 'then', 'soon', 'later', 'ago', 'before', 'after', 'since', 'until',
  'first', 'last', 'next', 'previous', 'current', 'new', 'old', 'same',
  'different', 'other', 'another', 'each', 'every', 'all', 'some', 'any',
  'no', 'none', 'both', 'either', 'neither', 'one', 'two', 'three', 'four',
  'five', 'many', 'much', 'few', 'several', 'most', 'more', 'less', 'least',
  'very', 'quite', 'rather', 'pretty', 'really', 'truly', 'actually',
  'certainly', 'definitely', 'probably', 'possibly', 'maybe', 'perhaps',
  'seem', 'appear', 'look', 'sound', 'feel', 'taste', 'smell', 'become',
  'get', 'go', 'come', 'take', 'give', 'make', 'do', 'have', 'keep', 'let',
  'put', 'set', 'run', 'walk', 'sit', 'stand', 'lie', 'sleep', 'wake', 'eat',
  'drink', 'read', 'write', 'speak', 'talk', 'listen', 'watch', 'see', 'hear',
  'think', 'know', 'believe', 'understand', 'remember', 'forget', 'learn',
  'teach', 'help', 'try', 'start', 'stop', 'begin', 'end', 'finish', 'complete',
  'open', 'close', 'turn', 'move', 'change', 'stay', 'wait', 'leave', 'enter',
  'find', 'lose', 'win', 'buy', 'sell', 'pay', 'cost', 'spend', 'save', 'earn',
  'work', 'play', 'study', 'live', 'die', 'grow', 'build', 'create', 'destroy',
  'break', 'fix', 'clean', 'wash', 'cook', 'drive', 'fly', 'swim', 'run', 'walk',
]);

const FR_STOPWORDS = new Set([
  'le', 'la', 'les', 'de', 'et', 'à', 'un', 'une', 'est', 'qui', 'que',
  'dans', 'pour', 'sur', 'avec', 'par', 'ce', 'cette', 'ces', 'son', 'sa',
  'ses', 'mon', 'ma', 'mes', 'ton', 'ta', 'tes', 'notre', 'votre', 'leur',
  'ils', 'elles', 'nous', 'vous', 'je', 'tu', 'il', 'elle', 'on', 'me', 'te',
  'se', 'y', 'en', 'du', 'au', 'aux', 'des', 'mais', 'ou', 'donc', 'car',
  'or', 'ni', 'plus', 'moins', 'très', 'bien', 'mal', 'peu', 'beaucoup',
  'aussi', 'alors', 'quand', 'où', 'comment', 'pourquoi', 'si', 'comme',
  'sans', 'sous', 'entre', 'vers', 'depuis', 'pendant', 'avant', 'après',
  'contre', 'chez', 'devant', 'derrière', 'loin', 'près', 'ici', 'là',
  'maintenant', 'aujourd\'hui', 'hier', 'demain', 'depuis', 'jusqu\'à',
  'toujours', 'souvent', 'parfois', 'rarement', 'jamais', 'déjà', 'encore',
  'bientôt', 'tard', 'tôt', 'longtemps', 'brèvement', 'vite', 'lentement',
  'bien', 'mal', 'mieux', 'pire', 'meilleur', 'pire', 'grand', 'petit',
  'nouveau', 'vieux', 'jeune', 'vieux', 'bon', 'mauvais', 'beau', 'laid',
  'chaud', 'froid', 'propre', 'sale', 'plein', 'vide', 'ouvert', 'fermé',
  'facile', 'difficile', 'possible', 'impossible', 'vrai', 'faux', 'juste',
  'injuste', 'libre', 'occupé', 'calme', 'bruyant', 'clair', 'sombre',
  'sec', 'mouillé', 'doux', 'dur', 'lourd', 'léger', 'fort', 'faible',
  'rapide', 'lent', 'court', 'long', 'large', 'étroit', 'haut', 'bas',
  'près', 'loin', 'dedans', 'dehors', 'dessus', 'dessous', 'devant', 'derrière',
  'gauche', 'droite', 'milieu', 'bord', 'coin', 'côté', 'face', 'dos',
  'premier', 'dernier', 'seul', 'ensemble', 'tous', 'chacun', 'quelqu\'un',
  'personne', 'tout', 'rien', 'autre', 'même', 'différent', 'pareil',
  'tel', 'telle', 'tels', 'telles', 'autant', 'autant', 'combien', 'plusieurs',
  'certains', 'certaines', 'plusieurs', 'chaque', 'n\'importe', 'n\'importe',
  'quoi', 'quel', 'quelle', 'quels', 'quelles', 'combien', 'combien',
  'où', 'quand', 'comment', 'pourquoi', 'combien', 'qui', 'que', 'quoi',
  'dont', 'où', 'lequel', 'laquelle', 'lesquels', 'lesquelles', 'auquel',
  'à laquelle', 'auxquels', 'auxquelles', 'duquel', 'de laquelle', 'desquels',
  'desquelles', 'ceci', 'cela', 'ce', 'ça', 'celui', 'celle', 'ceux', 'celles',
  'mien', 'mienne', 'miens', 'miennes', 'tien', 'tienne', 'tiens', 'tiennes',
  'sien', 'sienne', 'siens', 'siennes', 'nôtre', 'nôtres', 'vôtre', 'vôtres',
  'leur', 'leurs', 'moi', 'toi', 'lui', 'elle', 'nous', 'vous', 'eux', 'elles',
  'me', 'te', 'se', 'nous', 'vous', 'le', 'la', 'les', 'lui', 'leur', 'y', 'en',
  'je', 'tu', 'il', 'elle', 'on', 'nous', 'vous', 'ils', 'elles', 'ai', 'as', 'a',
  'avons', 'avez', 'ont', 'étais', 'était', 'étions', 'étiez', 'étaient', 'aurai',
  'auras', 'aura', 'aurons', 'aurez', 'auront', 'sois', 'soit', 'soyons', 'soyez',
  'soient', 'avais', 'avait', 'avions', 'aviez', 'avaient', 'aurais', 'aurait',
  'aurions', 'auriez', 'auraient', 'fus', 'fut', 'fûmes', 'fûtes', 'furent',
  'serai', 'seras', 'sera', 'serons', 'serez', 'seront', 'serais', 'serait',
  'serions', 'seriez', 'seraient', 'aille', 'ailles', 'aille', 'allions', 'alliez',
  'aillent', 'allai', 'allas', 'alla', 'allâmes', 'allâtes', 'allèrent', 'irai',
  'iras', 'ira', 'irons', 'irez', 'iront', 'irais', 'irait', 'irions', 'iriez',
  'iraient', 'vais', 'vas', 'va', 'allons', 'allez', 'vont', 'allais', 'allait',
  'allions', 'alliez', 'allaient', 'irai', 'iras', 'ira', 'irons', 'irez',
  'iront', 'fais', 'fais', 'fait', 'faisons', 'faites', 'font', 'faisais',
  'faisait', 'faisions', 'faisiez', 'faisaient', 'ferai', 'feras', 'fera',
  'ferons', 'ferez', 'feront', 'ferais', 'ferait', 'ferions', 'feriez',
  'feraient', 'vais', 'vas', 'va', 'allons', 'allez', 'vont', 'venais',
  'venait', 'venions', 'veniez', 'venaient', 'viendrai', 'viendras', 'viendra',
  'viendrons', 'viendrez', 'viendront', 'vienne', 'viennes', 'vienne', 'venions',
  'veniez', 'viennent', 'vins', 'vint', 'vînmes', 'vîntes', 'vinrent', 'viendrai',
  'viendras', 'viendra', 'viendrons', 'viendrez', 'viendront', 'veuille',
  'veuilles', 'veuille', 'voulions', 'vouliez', 'veulent', 'voulus', 'voulut',
  'voulûmes', 'voulûtes', 'voulurent', 'voudrai', 'voudras', 'voudra', 'voudrons',
  'voudrez', 'voudront', 'voudrais', 'voudrait', 'voudrions', 'voudriez', 'voudraient',
  'sais', 'sais', 'sait', 'savons', 'savez', 'savent', 'savais', 'savait',
  'savions', 'saviez', 'savaient', 'saurai', 'sauras', 'saura', 'saurons',
  'saurez', 'sauront', 'sache', 'saches', 'sache', 'sachions', 'sachiez',
  'sachent', 'sus', 'sut', 'sûmes', 'sûtes', 'surent', 'saurai', 'sauras', 'saura',
  'saurons', 'saurez', 'sauront', 'dois', 'dois', 'doit', 'devons', 'devez', 'doivent',
  'devais', 'devait', 'devions', 'deviez', 'devaient', 'devrai', 'devras', 'devra',
  'devrons', 'devrez', 'devront', 'doive', 'doives', 'doive', 'devions', 'deviez',
  'doivent', 'dus', 'dut', 'dûmes', 'dûtes', 'durent', 'devrai', 'devras', 'devra',
  'devrons', 'devrez', 'devront', 'puis', 'peux', 'peut', 'pouvons', 'pouvez', 'peuvent',
  'pouvais', 'pouvait', 'pouvions', 'pouviez', 'pouvaient', 'pourrai', 'pourras', 'pourra',
  'pourrons', 'pourrez', 'pourront', 'puisse', 'puisses', 'puisse', 'pussions', 'puissiez',
  'puissent', 'pus', 'put', 'pûmes', 'pûtes', 'purent', 'pourrai', 'pourras', 'pourra',
  'pourrons', 'pourrez', 'pourront', 'vaux', 'vaux', 'vaut', 'valons', 'valez', 'valent',
  'valais', 'valait', 'valions', 'valiez', 'valaient', 'vaudrai', 'vaudras', 'vaudra',
  'vaudrons', 'vaudrez', 'vaudront', 'vaille', 'vailles', 'vaille', 'valions', 'valiez',
  'vaillent', 'valus', 'valut', 'valûmes', 'valûtes', 'valurent', 'vaudrai', 'vaudras',
  'vaudra', 'vaudrons', 'vaudrez', 'vaudront', 'suis', 'es', 'est', 'sommes', 'êtes', 'sont',
  'étais', 'était', 'étions', 'étiez', 'étaient', 'serai', 'seras', 'sera', 'serons', 'serez',
  'seront', 'sois', 'soit', 'soyons', 'soyez', 'soient', 'fus', 'fut', 'fûmes', 'fûtes', 'furent',
  'sois', 'soit', 'soyons', 'soyez', 'soient', 'ayons', 'ayez', 'aient', 'eu', 'eûmes', 'eûtes',
  'eurent', 'aie', 'aies', 'ait', 'ayons', 'ayez', 'aient', 'étais', 'était', 'étions', 'étiez',
  'étaient', 'aurai', 'auras', 'aura', 'aurons', 'aurez', 'auront', 'aie', 'aies', 'ait', 'ayons',
  'ayez', 'aient', 'étais', 'était', 'étions', 'étiez', 'étaient', 'serai', 'seras', 'sera',
  'serons', 'serez', 'seront', 'fus', 'fut', 'fûmes', 'fûtes', 'furent', 'sois', 'soit', 'soyons',
  'soyez', 'soient',
]);

const WORD_RE = /\b[a-zàâçéèêëîïôûùüÿñæœ']+\b/gi;

function score(text: string, stopwords: Set<string>): number {
  const words = text.match(WORD_RE);
  if (!words || words.length === 0) return 0;
  let matches = 0;
  for (const w of words) {
    if (stopwords.has(w.toLowerCase())) matches++;
  }
  return matches / words.length;
}

export type DetectedLanguage = 'en' | 'fr' | 'unknown';

/**
 * Detects the language of the given text.
 * Returns 'en', 'fr', or 'unknown' if confidence is too low.
 * @param text - Text to analyze (minimum ~20 chars recommended)
 * @returns Detected language or 'unknown'
 */
export function detectLanguage(text: string): DetectedLanguage {
  const enScore = score(text, EN_STOPWORDS);
  const frScore = score(text, FR_STOPWORDS);

  const MIN_CONFIDENCE = 0.05;
  const MIN_MARGIN = 0.02;

  if (enScore > frScore + MIN_MARGIN && enScore > MIN_CONFIDENCE) return 'en';
  if (frScore > enScore + MIN_MARGIN && frScore > MIN_CONFIDENCE) return 'fr';
  return 'unknown';
}

/**
 * Returns confidence scores for both languages.
 * Useful for debugging or when you need the raw scores.
 */
export function getLanguageScores(text: string): { en: number; fr: number } {
  return { en: score(text, EN_STOPWORDS), fr: score(text, FR_STOPWORDS) };
}