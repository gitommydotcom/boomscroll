/**
 * Riconosce se un testo è in italiano contando le parole più comuni di ogni lingua.
 * I modelli piccoli a volte rispondono in spagnolo o in inglese: quei testi non vanno mostrati.
 * Se non ci sono indizi (es. "Mercurio") il testo passa.
 */
const WORDS: Record<string, string> = {
  it: 'in a su se no ma o i due tre il lo la gli le un uno una di che è e ed del dello della dei degli delle nel nello nella nei nelle per con da al allo alla ai agli alle dal dallo dalla dai dalle sul sulla sui sulle tra fra come cosa quale quali qual chi quando dove perché non sono più ha hanno si questo questa questi queste secondo anche era stato stata può essere quanto quanti quante',
  es: 'el los las un una de que y del en con por para al la lo cuál cuáles qué cómo quién quiénes dónde cuándo cuánto es son según su sus más se este esta fue ser está también entre sobre como',
  en: 'in a the of and is to what which who was are for with from how why when where does did by on an that this it its be has have were',
  fr: 'le la les des du et est que qui dans pour par sur une un avec au aux ce cette quel quelle sont pas plus de en',
  de: 'der die das und ist ein eine von mit für den dem was wer wie nicht auf im zu',
  pt: 'o os as um uma de que e do da dos das em no na nos nas por para com qual quais é são não mais foi ao',
};
const SETS = Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, new Set(w.split(' '))]));

export function looksItalian(text: string): boolean {
  if (/[¿¡]/.test(text)) return false;
  const clean = text.toLowerCase().replace(/\bel niño\b/g, ' ');
  const words = clean.match(/\p{L}+/gu) ?? [];
  const score = (l: string) => words.reduce((n, w) => n + (SETS[l].has(w) ? 1 : 0), 0);
  // Le forme con l'apostrofo (l'arte, dell'opera, c'è) sono italiane; quelle francesi pareggiano con le altre parole.
  const elided = (clean.match(/(?<!\p{L})(l|un|dell|nell|all|dall|sull|c|quest|quell|cos|dov|com)['’]\p{L}/gu) ?? []).length;
  const it = score('it') + elided;
  return ['es', 'en', 'fr', 'de', 'pt'].every((l) => score(l) <= it);
}
