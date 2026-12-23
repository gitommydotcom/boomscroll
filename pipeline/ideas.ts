/**
 * Le idee: 2-4 schede, ognuna con un'idea sola, ricavate dai contenuti migliori dell'edizione.
 * Un'idea si pubblica solo se è scritta in italiano, sta in piedi da sola, non ripete le altre
 * e non contiene numeri assenti dal testo della fonte.
 */
import { looksItalian } from '../shared/lang';
import type { Idea, Item } from '../shared/types';
import type { RawItem } from './fetchers';
import { capSentences, sentenceCase, wellWritten } from './italian';
import { ProviderDown, providers, str, type AiTask, type Provider } from './llm';
import { decodeEntities, http, htmlToText, sleep } from './util';

const TASK: AiTask = {
  // Quattro idee ne occupano circa 600: oltre, il modello si sta ripetendo.
  maxTokens: 1000,
  system: `Sei il redattore di Boomscroll. Ricevi un testo e ne ricavi le IDEE più utili e durature, in italiano.

Un'idea è una sola: una scoperta, un principio, una spiegazione o un consiglio che vale la pena ricordare tra un anno.

Regole:
- SEMPRE almeno 2 idee, al massimo 4, tutte diverse tra loro. Meglio 2 buone che 4 ripetitive.
- titolo: l'idea in una frase breve, da 3 a 9 parole, scritta come una frase normale (mai tutto maiuscolo). Deve dire l'idea, non l'argomento: "I ricordi cambiano ogni volta che li richiami", non "La memoria".
- testo: 2 o 3 frasi, da 25 a 60 parole. Si capisce da solo, senza aver letto altro: spiega il perché o il come, con un esempio se il testo lo dà.
- usa SOLO informazioni presenti nel testo ricevuto: niente dati, nomi o cifre inventati.
- scrivi SEMPRE in italiano semplice e corretto, anche se il testo è in un'altra lingua. Niente "l'articolo", "l'autore dice", "in questo video".

Rispondi SOLO con {"items": [{"id": "...", "idee": [{"titolo": "...", "testo": "..."}]}]}.`,
  schema: {
    type: 'object',
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: str,
            idee: { type: 'array', minItems: 2, maxItems: 4, items: { type: 'object', properties: { titolo: str, testo: str }, required: ['titolo', 'testo'] } },
          },
          required: ['id', 'idee'],
        },
      },
    },
    required: ['items'],
  },
};

/** Testo massimo per richiesta: di più non entra nel contesto del modello locale. */
const MAX_TEXT = 4200;
/** Sotto questa lunghezza il testo è troppo scarno per ricavarne più idee: resta il riassunto. */
export const MIN_TEXT = 700;

const words = (s: string) => new Set((s.toLowerCase().match(/\p{L}{4,}/gu) ?? []));
export function overlap(a: string, b: string): number {
  const A = words(a);
  const B = words(b);
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const w of A) if (B.has(w)) n++;
  return n / Math.min(A.size, B.size);
}

/** Le cifre di un testo, senza separatori: "1,5" e "1.5" coincidono. */
const numbers = (s: string) => (s.match(/\d[\d.,]*\d|\d/g) ?? []).map((n) => n.replace(/[.,]/g, '')).filter((n) => n.length > 1);

const EMPTY_TITLE = /^(idea|punto|concetto|introduzione|conclusion[ei]|riassunto|sintesi|importanza)\b/i;
const META = /\b(l['’]articolo|l['’]autore|l['’]autrice|questo (articolo|video|testo|saggio)|il (video|testo|saggio) (spiega|descrive|parla|mostra))\b/i;

const tidy = (x: unknown) => (typeof x === 'string' ? x.replace(/(\*\*|__|`)/g, '').replace(/\s+/g, ' ').trim() : '');

export function validateIdeas(raw: unknown, source: string, why?: Record<string, number>): Idea[] {
  if (!Array.isArray(raw)) return [];
  const known = new Set(numbers(source));
  const out: Idea[] = [];
  const drop = (reason: string) => void (why && (why[reason] = (why[reason] ?? 0) + 1));
  for (const r of raw) {
    const title = sentenceCase(tidy(r?.titolo ?? r?.title).replace(/^["“«]|["”»]$/g, '').replace(/^\d+[.)]\s*/, '').replace(/[.:]$/, ''), source);
    const text = capSentences(tidy(r?.testo ?? r?.text));
    if (title.length < 10 || title.length > 95 || EMPTY_TITLE.test(title)) drop('titolo');
    else if (text.length < 90 || text.length > 520 || !/[.!?»”)]$/.test(text)) drop('lunghezza');
    else if (!looksItalian(title) || !looksItalian(text)) drop('lingua');
    else if (META.test(`${title} ${text}`)) drop('parla dell’articolo');
    else if (numbers(`${title} ${text}`).some((n) => !known.has(n))) drop('numeri');
    else if (out.some((o) => overlap(o.text, text) > 0.6 || overlap(o.title, title) > 0.75)) drop('ripetuta');
    else if (!wellWritten(title, text, source)) drop('parole sbagliate');
    else out.push({ title, text });
    if (out.length === 4) break;
  }
  return out;
}

/** Il testo di una pagina, per leggerla e ricavarne idee (non viene pubblicato). */
export function articleText(html: string): string {
  const body = html.replace(/<(script|style|noscript|nav|header|footer|aside|form|figure|svg)\b[\s\S]*?<\/\1>/gi, ' ');
  const main = /<article\b[\s\S]*<\/article>/i.exec(body)?.[0] ?? /<main\b[\s\S]*<\/main>/i.exec(body)?.[0] ?? body;
  const paragraphs = [...main.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((m) => htmlToText(decodeEntities(m[1])).replace(/\s+/g, ' '))
    .filter((p) => p.length > 60 && !/\b(cookie|newsletter|subscribe|sign up|iscriviti|all rights reserved|privacy policy)\b/i.test(p));
  return paragraphs.join('\n').slice(0, MAX_TEXT);
}

export async function readPage(url: string): Promise<string> {
  try {
    const res = await http(url, { timeoutMs: 12_000, headers: { Accept: 'text/html' } });
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('html')) return '';
    return articleText((await res.text()).slice(0, 900_000));
  } catch {
    return '';
  }
}

/** Una sola richiesta per contenuto; se un servizio smette di funzionare si passa al successivo. */
export class IdeaWriter {
  private queue: Provider[] = process.env.BOOMSCROLL_NO_AI ? [] : providers();
  /** Quante idee sono state scartate, e perché. */
  readonly dropped: Record<string, number> = {};
  constructor(private deadline: number) {}
  get available() {
    return this.queue.length > 0 && Date.now() < this.deadline;
  }
  async write(title: string, lang: string, text: string): Promise<Idea[]> {
    while (this.available) {
      const p = this.queue[0];
      try {
        const out = await p.complete([{ id: 'i0', lang, title, text }], TASK);
        if (p.pauseMs) await sleep(p.pauseMs);
        return validateIdeas(out[0]?.idee ?? out[0]?.ideas, `${title}\n${text}`, this.dropped);
      } catch (e) {
        if (!(e instanceof ProviderDown)) {
          console.log(`  ⚠️  idee: ${(e as Error).message}`);
          return [];
        }
        console.log(`  ⚠️  ${p.name} non disponibile: ${(e as Error).message}`);
        this.queue.shift();
      }
    }
    return [];
  }
}

/**
 * La cronaca resta fuori: invecchia in un giorno e parla di persone reali, e un'idea riscritta
 * male può attribuire a qualcuno il contrario di ciò che ha detto. Fuori anche l'oroscopo.
 */
const NO_IDEAS = new Set(['notizie', 'vicino']);
const HOROSCOPE = /^(ariete|toro|gemelli|cancro|leone|vergine|bilancia|scorpione|sagittario|capricorno|acquario|pesci|oroscopo\b.*)$/i;

export function ideaCandidates(items: Item[], max: number): Item[] {
  const score = (i: Item) => i.quality + (i.interest ?? 3) / 5 - (i.category === 'divertimento' ? 0.5 : 0) - (i.kind === 'video' ? 0.1 : 0);
  const perCat = new Map<string, number>();
  return [...items]
    .filter((i) => ['article', 'paper', 'video'].includes(i.kind) && !i.short && !NO_IDEAS.has(i.category) && !HOROSCOPE.test(i.title.trim()))
    .sort((a, b) => score(b) - score(a))
    .filter((i) => {
      const n = perCat.get(i.category) ?? 0;
      perCat.set(i.category, n + 1);
      return n < 4;
    })
    .slice(0, max);
}

/** Aggiunge le idee ai contenuti migliori dell'edizione, entro il tempo dato. */
export async function addIdeas(items: Item[], raws: Map<string, RawItem>, writer: IdeaWriter, target = 20): Promise<number> {
  let done = 0;
  let tried = 0;
  // Qualche candidato in più: alcune pagine non si leggono o hanno troppo poco testo.
  for (const item of ideaCandidates(items, target * 2)) {
    if (done >= target || !writer.available) break;
    const feed = raws.get(item.id)?.text ?? '';
    const page = item.kind === 'video' || feed.length >= 2400 ? '' : await readPage(item.url);
    const text = page.length > feed.length ? page : feed;
    if (text.length < MIN_TEXT) continue;
    const started = Date.now();
    tried++;
    const ideas = await writer.write(item.title, item.lang, text);
    console.log(`  💡 ${ideas.length} idee in ${((Date.now() - started) / 1000).toFixed(1)}s · ${item.title.slice(0, 60)}`);
    if (ideas.length < 2) continue;
    item.ideas = ideas;
    done++;
  }
  console.log(`💡 Idee: ${done} contenuti su ${tried} provati, ${items.reduce((n, i) => n + (i.ideas?.length ?? 0), 0)} schede. Scartate: ${JSON.stringify(writer.dropped)}`);
  return done;
}
