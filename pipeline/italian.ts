/** Rifiniture dell'italiano scritto dall'IA: maiuscole e parole che non esistono. */
import { spawnSync } from 'node:child_process';

const WORD = /[\p{L}\p{N}]+/gu;
const isUpper = (w: string) => w.length > 1 && w === w.toUpperCase() && w !== w.toLowerCase();
const isCap = (w: string) => /^\p{Lu}/u.test(w);
const cap = (s: string) => s.replace(/\p{L}/u, (c) => c.toUpperCase());

/**
 * Un titolo con la maiuscola solo all'inizio. "TUTTO MAIUSCOLO" e "Ogni Parola Maiuscola"
 * si abbassano; nomi propri e sigle si riconoscono perché nella fonte sono sempre maiuscoli.
 */
export function sentenceCase(title: string, source: string): string {
  const words = title.match(WORD) ?? [];
  const long = words.filter((w) => w.length > 3);
  const shouting = words.filter(isUpper).length > words.length / 2;
  const titled = long.length > 1 && long.filter(isCap).length / long.length > 0.6;
  if (!shouting && !titled) return cap(title);
  const forms = new Map<string, string>();
  const lower = new Set<string>();
  // La prima parola di una frase è maiuscola comunque: non dice se è un nome.
  for (const m of source.matchAll(/(^|[.!?:\n]\s*["“«(]?)?([\p{L}\p{N}]+)/gu)) {
    const w = m[2];
    if (!isCap(w)) lower.add(w);
    else if (m[1] === undefined) forms.set(w.toLowerCase(), w);
  }
  const out = title.replace(WORD, (w) => {
    const l = w.toLowerCase();
    if (/\d/.test(w)) return w;
    const known = forms.get(l);
    return known && !lower.has(l) ? known : l;
  });
  return cap(out);
}

/** Prestiti ormai italiani che il dizionario non ha. */
const LOANS = new Set('app chatbot benchmark dataset social smart feed deepfake podcast brand cloud framework booster gaming smartphone streaming online offline startup robot machine learning design designer marketing social network blog video live rover trend mindfulness focus stress feedback computer hacker plugin ominini esopianeti esopianeta eliosfera biodiversità neuroscienze attrattività performatività'.split(' '));
/** Parole tronche che restano sole senza l'apostrofo. */
const ELIDED = /^(l|d|un|c|s|m|t|v|n|gl|dell|nell|all|dall|sull|coll|quell|quest|cos|dov|com|anch|nient|tutt|mezz|sant|bell|buon|grand|quand|quant|senz|\p{L}*ant)$/u;

/** Maiuscola all'inizio di ogni frase; le abbreviazioni corte ("es.", "ecc.") non chiudono una frase. */
export const capSentences = (text: string) => text.replace(/(^["“«]?|\p{L}{4,}["”»)]?[.!?]["”»)]?\s+["“«]?)(\p{Ll})/gu, (_, before: string, c: string) => before + c.toUpperCase());

/** Il genitivo inglese rimasto nel testo: "il mondo’s first". Nei nomi ("McDonald's") va bene. */
const ENGLISH = /(?<!\p{L})\p{Ll}+['’]s(?!\p{L})/u;

let missing = false;
/** Le parole che il dizionario italiano non conosce, nomi propri esclusi. Senza dizionario: nessuna. */
export function unknownWords(text: string): string[] {
  if (missing) return [];
  const r = spawnSync('hunspell', ['-d', 'it_IT', '-i', 'utf-8', '-l'], { input: text.replace(/['’‘]/g, ' '), encoding: 'utf8', timeout: 5000 });
  if (r.error || r.status !== 0) {
    missing = true;
    console.log('  ℹ️  dizionario italiano non disponibile: le idee non passano il controllo delle parole');
    return [];
  }
  return [...new Set(r.stdout.split('\n').filter((w) => w.length > 1 && w === w.toLowerCase() && !LOANS.has(w) && !ELIDED.test(w)))];
}

/**
 * Il titolo deve essere tutto in italiano; nel testo passano al massimo due termini stranieri,
 * e solo se li usa la fonte. "Datasset" o "complexa" non esistono in nessuna lingua: idea scartata.
 */
export function wellWritten(title: string, text: string, source: string): boolean {
  if (ENGLISH.test(`${title} ${text}`)) return false;
  // La maiuscola iniziale non deve nascondere una parola sbagliata.
  const first = /^\p{L}+/u.exec(title)?.[0] ?? '';
  const known = new Set((source.toLowerCase().match(/\p{L}+/gu) ?? []));
  const named = new RegExp(`(?<![.!?:\\n]\\s?)\\b${first}`, 'u').test(source);
  if (unknownWords(first && !named ? first.toLowerCase() + title.slice(first.length) : title).length) return false;
  const odd = unknownWords(text);
  return odd.length <= 2 && odd.every((w) => known.has(w));
}
