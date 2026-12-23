/**
 * I percorsi: uno a settimana, 5-7 idee su un tema che non invecchia, prese dalle edizioni
 * in archivio e da fonti diverse. Titolo e introduzione sono scritti a mano, qui sotto.
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { cleanItem } from '../shared/clean';
import { repairTitle } from '../shared/titles';
import type { CategoryId, Edition, Idea, Item, Percorso, PercorsoStep } from '../shared/types';
import { overlap, readPage, type IdeaWriter } from './ideas';
import { DATA_DIR } from './store';

const FILE = join(DATA_DIR, 'percorsi.json');

export interface Theme {
  id: string;
  /** Argomenti (tag) dell'archivio che appartengono al tema. */
  tags: string[];
  /** Il contenuto deve parlarne davvero: titolo o riassunto contengono una di queste parole. */
  about: RegExp;
  /** Categorie ammesse (altrimenti "memoria" pesca anche i chip). */
  cats: CategoryId[];
  title: string;
  intro: string;
}

const MENTE: CategoryId[] = ['psicologia', 'scienza', 'filosofia', 'universita', 'antropologia', 'produttivita', 'abitudini'];
const PASSATO: CategoryId[] = ['storia', 'antropologia', 'curiosita', 'arte', 'universita', 'scienza', 'cultura'];
const NATURA: CategoryId[] = ['natura', 'scienza', 'curiosita', 'universita', 'antropologia'];
const SCIENZA: CategoryId[] = ['scienza', 'universita', 'natura', 'curiosita'];
const ARTE: CategoryId[] = ['arte', 'design', 'cultura', 'storia', 'filosofia', 'produttivita', 'psicologia'];
const ARTE_SCI: CategoryId[] = ['arte', 'design', 'scienza', 'universita', 'curiosita', 'storia', 'natura'];
const LINGUE: CategoryId[] = ['lingue', 'antropologia', 'psicologia', 'scienza', 'cultura', 'storia', 'universita', 'filosofia', 'curiosita'];
const LIBRI: CategoryId[] = ['cultura', 'produttivita', 'filosofia', 'poesia', 'psicologia'];
const CITTA: CategoryId[] = ['design', 'antropologia', 'storia', 'cultura', 'natura', 'psicologia'];
const TECH: CategoryId[] = ['tech', 'scienza', 'storia', 'universita', 'curiosita'];
const VITA: CategoryId[] = ['produttivita', 'abitudini', 'psicologia', 'filosofia'];

/** In ordine di uscita: si alternano mente, natura, storia, arte, scienza e società. */
export const THEMES: Theme[] = [
  { id: 'memoria', tags: ['memoria', 'ricordi'], about: /ricord|memoria|dimentic|amnesia/i, cats: MENTE, title: 'Come funziona la memoria', intro: 'Perché ricordiamo alcune cose e ne perdiamo altre, visto da chi la studia.' },
  { id: 'archeologia', tags: ['archeologia'], about: /archeolog|scav|ritrovament|antic|tomb/i, cats: PASSATO, title: 'Quello che la terra restituisce', intro: 'Scavi e ritrovamenti che cambiano ciò che credevamo di sapere sul passato.' },
  { id: 'creatività', tags: ['creatività'], about: /creativ|ispirazion|immaginazion/i, cats: ARTE, title: 'Da dove vengono le idee', intro: 'Abitudini, vincoli e coincidenze dietro il lavoro creativo.' },
  { id: 'buchi neri', tags: ['buchi neri', 'materia oscura', 'galassie'], about: /buch[io] ner|materia oscura|galassi/i, cats: SCIENZA, title: 'L’universo che non si vede', intro: 'Buchi neri, materia oscura e galassie lontane: come studiare ciò che non emette luce.' },
  { id: 'sonno', tags: ['sonno'], about: /sonno|dormi|insonnia|sogn/i, cats: MENTE, title: 'Un terzo della vita', intro: 'A cosa serve dormire e che cosa succede quando dormiamo male.' },
  { id: 'medioevo', tags: ['medioevo', 'storia medievale'], about: /mediev|medioev/i, cats: PASSATO, title: 'Il Medioevo senza luoghi comuni', intro: 'Persone, oggetti e idee di un’epoca meno buia di come la raccontano.' },
  { id: 'animali', tags: ['comportamento animale', 'uccelli', 'elefanti'], about: /animal|uccell|elefant|scimm|corv|delfin|comportament/i, cats: NATURA, title: 'Come pensano gli animali', intro: 'Comunicazione, strumenti e legami sociali nel resto del regno animale.' },
  { id: 'colore', tags: ['colore', 'colori', 'luce'], about: /color|pigment|tint|luce/i, cats: ARTE_SCI, title: 'La scienza e l’arte del colore', intro: 'Che cosa vediamo davvero quando vediamo un colore, tra fisica, pittura e percezione.' },
  { id: 'relazioni', tags: ['relazioni', 'amicizia', 'solitudine'], about: /relazion|amic|solitudin|coppi|legam/i, cats: MENTE, title: 'Stare con gli altri', intro: 'Che cosa tiene insieme amicizie, coppie e comunità, e che cosa le allontana.' },
  { id: 'crittografia', tags: ['crittografia'], about: /crittograf|cifr|codic|decifr/i, cats: TECH, title: 'L’arte del segreto', intro: 'Come si nasconde un messaggio e come lo si scopre, dai codici antichi ai computer quantistici.' },
  { id: 'oceano', tags: ['oceano', 'oceani', 'biologia marina', 'balene'], about: /ocean|mar[ei]\b|marin|balen|corall/i, cats: NATURA, title: 'Sotto la superficie', intro: 'La vita e gli equilibri del posto meno esplorato del pianeta.' },
  { id: 'linguaggio', tags: ['linguaggio', 'linguistica', 'lingue', 'lingua'], about: /linguagg|lingu[ae]|parol|grammatic/i, cats: LINGUE, title: 'Le parole e il pensiero', intro: 'Come nascono le lingue, come cambiano e come cambiano noi.' },
  { id: 'coscienza', tags: ['coscienza', 'percezione'], about: /coscienz|percezion|illusion|consapevol/i, cats: MENTE, title: 'Che cosa vuol dire essere svegli', intro: 'Percezione, coscienza e illusioni: il problema più difficile della mente.' },
  { id: 'evoluzione', tags: ['evoluzione', 'evoluzione umana', 'neanderthal'], about: /evolu|neandert|antenat|specie/i, cats: NATURA, title: 'Come siamo diventati così', intro: 'L’evoluzione raccontata da fossili, geni e qualche sorpresa.' },
  { id: 'urbanistica', tags: ['urbanistica', 'città'], about: /citt|urban|quartier|strad|piazz/i, cats: CITTA, title: 'Città fatte per chi ci vive', intro: 'Strade, piazze e scelte che cambiano la vita quotidiana.' },
  { id: 'probabilità', tags: ['probabilità', 'statistica'], about: /probabil|statistic|caso\b|casual/i, cats: SCIENZA, title: 'Ragionare con il caso', intro: 'Perché l’intuito sbaglia con i numeri, e come correggerlo.' },
  { id: 'felicità', tags: ['felicità', 'benessere', 'resilienza'], about: /felic|benessere|resilien|gratitudin/i, cats: MENTE, title: 'Stare bene, secondo la ricerca', intro: 'Che cosa aiuta davvero, e che cosa sembra aiutare soltanto.' },
  { id: 'paleontologia', tags: ['paleontologia', 'dinosauri', 'fossili'], about: /dinosaur|fossil|paleontolog|estint/i, cats: NATURA, title: 'Mondi scomparsi', intro: 'Dinosauri e altri animali estinti: quello che un osso può raccontare.' },
  { id: 'scrittura', tags: ['scrittura', 'lettura'], about: /scriv|scrittur|lettur|legger|lettor/i, cats: LIBRI, title: 'Leggere e scrivere meglio', intro: 'Consigli e riflessioni da chi lo fa per mestiere.' },
  { id: 'marte', tags: ['marte', 'pianeti', 'esopianeti'], about: /mart[ei]|pianet|esopianet/i, cats: SCIENZA, title: 'Altri mondi', intro: 'Pianeti vicini e lontani, e la ricerca di un posto simile al nostro.' },
  { id: 'etica', tags: ['etica'], about: /etic|moral|giust|dilemm/i, cats: MENTE, title: 'Decidere che cosa è giusto', intro: 'Dilemmi vecchi e nuovi, e gli strumenti della filosofia per affrontarli.' },
  { id: 'materiali', tags: ['materiali', 'vetro', 'legno', 'ceramica'], about: /material|vetro|legno|ceramic|metall/i, cats: ARTE_SCI, title: 'Di che cosa sono fatte le cose', intro: 'Vetro, legno, ceramica e materiali nuovi: la materia dietro gli oggetti.' },
  { id: 'apprendimento', tags: ['apprendimento', 'attenzione', 'educazione'], about: /apprend|impar|studi[ao]|attenzion|insegn/i, cats: MENTE, title: 'Imparare a imparare', intro: 'Attenzione, esercizio ed errori: come la conoscenza resta in testa.' },
  { id: 'mitologia', tags: ['mitologia', 'tradizioni'], about: /mit[io]\b|mitolog|leggend|tradizion|folklor/i, cats: PASSATO, title: 'Storie che non muoiono', intro: 'Miti e tradizioni che continuano a spiegare chi siamo.' },
  { id: 'clima', tags: ['clima', 'cambiamento climatico'], about: /clima|riscaldament|emission|temperatur/i, cats: NATURA, title: 'Capire il clima', intro: 'I meccanismi, le prove e le soluzioni, senza allarmismi e senza sconti.' },
  { id: 'fotografia', tags: ['fotografia'], about: /fotograf/i, cats: ARTE, title: 'Imparare a guardare', intro: 'Fotografi e immagini che insegnano a vedere.' },
  { id: 'cervello', tags: ['cervello', 'neuroscienze', 'neuroni'], about: /cervell|neuron|neuroscien|cerebral/i, cats: MENTE, title: 'Dentro il cervello', intro: 'Le scoperte recenti su come pensiamo, sentiamo e decidiamo.' },
  { id: 'biodiversità', tags: ['biodiversità', 'ecosistemi', 'insetti', 'funghi'], about: /biodivers|ecosistem|insett|fung|specie/i, cats: NATURA, title: 'La rete della vita', intro: 'Insetti, funghi e piante: i legami che tengono in piedi un ecosistema.' },
  { id: 'tipografia', tags: ['tipografia', 'branding', 'illustrazione'], about: /tipograf|caratter|font|logo|illustrazion|grafic/i, cats: ARTE, title: 'La forma delle parole', intro: 'Caratteri, segni e immagini: il design che leggiamo ogni giorno.' },
  { id: 'tempo', tags: ['tempo', 'produttività', 'abitudini'], about: /temp[oi]\b|produttiv|abitudin|procrastin/i, cats: VITA, title: 'Usare bene il tempo', intro: 'Meno trucchi, più scelte: idee per giornate che somigliano a ciò che conta.' },
  { id: 'rinascimento', tags: ['rinascimento', 'pittura', "storia dell'arte"], about: /dipint|pittur|quadr|rinasciment|affresc/i, cats: ARTE, title: 'Guardare un quadro', intro: 'Tecniche, committenti e segreti dietro alcune opere.' },
  { id: 'matematica', tags: ['matematica', 'logica'], about: /matematic|teorem|congettur|numer|geometri/i, cats: SCIENZA, title: 'La bellezza della matematica', intro: 'Problemi semplici da dire e difficili da risolvere.' },
];

const good = (i: Item) => ['article', 'paper', 'video'].includes(i.kind) && !i.short && i.category !== 'notizie' && i.category !== 'vicino' && i.ai && (i.interest ?? 0) >= 4;

/** Fuori tema quasi ovunque: notizie sull'IA, lezioni a puntate, aste, idee regalo. */
const OFF_TOPIC = /\b(AI|IA|LLM|robot|agenti|chip|regal[oi]|asta|venduto|webcast|lezione \d+)\b/i;

/** I contenuti dell'archivio adatti a un tema: i migliori, uno per fonte. */
export function themeItems(theme: Theme, archive: Item[], used: Set<string>): Item[] {
  const tags = new Set(theme.tags);
  // Prima il tag principale, poi gli affini; a parità, conta la qualità.
  const score = (i: Item) => (i.tags.includes(theme.tags[0]) ? 0.3 : 0) + (theme.about.test(i.titleIt ?? i.title) ? 0.5 : 0) + i.quality + (i.interest ?? 3) / 5 + (i.ideas ? 0.2 : 0) + (i.image ? 0.05 : 0);
  const sources = new Set<string>();
  const out: Item[] = [];
  for (const i of archive.filter((x) => good(x) && !used.has(x.id) && theme.cats.includes(x.category) && (theme.cats === TECH || !OFF_TOPIC.test(x.titleIt ?? x.title)) && theme.about.test(`${x.titleIt ?? x.title} ${x.summary}`) && x.tags.some((t) => tags.has(t))).sort((a, b) => score(b) - score(a))) {
    if (sources.has(i.sourceId) || out.some((o) => overlap(o.summary, i.summary) > 0.55)) continue;
    sources.add(i.sourceId);
    out.push(i);
  }
  return out;
}

export async function readPercorsi(): Promise<Percorso[]> {
  try {
    return JSON.parse(await readFile(FILE, 'utf8')) as Percorso[];
  } catch {
    return [];
  }
}

async function archive(): Promise<Item[]> {
  const dir = join(DATA_DIR, 'editions');
  const seen = new Map<string, Item>();
  for (const f of (await readdir(dir)).filter((x) => x.endsWith('.json')).sort().reverse()) {
    const e = JSON.parse(await readFile(join(dir, f), 'utf8')) as Edition;
    for (const i of e.items) if (!seen.has(i.id)) seen.set(i.id, cleanItem(i));
  }
  return [...seen.values()];
}

const STEPS = 6;
const MIN_STEPS = 5;

async function ideaOf(item: Item, theme: Theme, writer: IdeaWriter): Promise<Idea | null> {
  const about = (i: Idea) => overlap(`${theme.title} ${theme.tags.join(' ')}`, `${i.title} ${i.text}`);
  const best = (list: Idea[]) => [...list].sort((a, b) => about(b) - about(a))[0];
  if (item.ideas?.length) return best(item.ideas);
  if (writer.available) {
    const page = item.kind === 'video' ? '' : await readPage(item.url);
    const text = page.length > 500 ? page : [item.summary, item.excerptIt ?? item.excerpt].filter(Boolean).join('\n');
    const ideas = await writer.write(item.title, item.lang, text);
    if (ideas.length) return best(ideas);
  }
  // Senza IA l'idea è il riassunto già pubblicato.
  const title = item.lang.startsWith('it') ? item.title : repairTitle(item.titleIt);
  return title && item.summary.length >= 90 ? { title, text: item.summary } : null;
}

/** Nomi propri lunghi di un testo: due contenuti che ne condividono uno raccontano la stessa notizia. */
const names = (s: string) => new Set((s.match(/(?<=\p{Ll}[ ’'])\p{Lu}\p{Ll}{5,}/gu) ?? []).filter((w) => !/^(Universit|Antich|Medioevo|Rinascimento)/.test(w)));
export const sameStory = (a: string, b: string) => [...names(a)].some((n) => names(b).has(n));

/** Le tappe rimaste senza un'idea scritta dall'IA: al suo posto c'è il riassunto. */
export const unwritten = (p: Percorso) => p.steps.filter((s) => s.idea.title === s.title).length;

/** Crea il percorso della settimana, se manca o se l'IA non era riuscita a scriverne le idee. Restituisce quello nuovo. */
export async function weeklyPercorso(week: string, date: string, writer: IdeaWriter, dry = false): Promise<Percorso | null> {
  const all = await readPercorsi();
  const current = all.find((p) => p.id === week);
  if (current && (unwritten(current) <= 2 || !writer.available)) return null;
  const list = all.filter((p) => p !== current);
  const items = await archive();
  const used = new Set(list.flatMap((p) => p.steps.map((s) => s.itemId)));
  // Il tema meno usato, nell'ordine dell'elenco, con abbastanza materiale nuovo.
  const times = (t: Theme) => list.filter((p) => p.theme === t.id).length;
  for (const theme of [...THEMES].sort((a, b) => times(a) - times(b))) {
    const candidates = themeItems(theme, items, used);
    if (candidates.length < MIN_STEPS + 1) continue;
    const steps: PercorsoStep[] = [];
    for (const item of candidates) {
      if (steps.length === STEPS) break;
      const idea = await ideaOf(item, theme, writer);
      if (!idea || steps.some((s) => overlap(s.idea.text, idea.text) > 0.55 || sameStory(`${s.title}. ${s.idea.text}`, `${item.titleIt ?? item.title}. ${idea.text}`))) continue;
      steps.push({
        idea,
        itemId: item.id,
        title: (item.lang.startsWith('it') ? undefined : repairTitle(item.titleIt)) ?? item.title,
        url: item.url,
        sourceId: item.sourceId,
        sourceName: item.sourceName,
        category: item.category,
        ...(item.image ? { image: item.image } : {}),
      });
    }
    if (steps.length < MIN_STEPS) continue;
    const percorso: Percorso = { id: week, theme: theme.id, title: theme.title, intro: theme.intro, date, steps };
    if (current && unwritten(percorso) >= unwritten(current)) return null;
    console.log(`🧭 Percorso ${week}: ${theme.title} (${steps.length} idee da ${steps.map((s) => s.sourceName).join(', ')})`);
    if (!dry) await writeFile(FILE, JSON.stringify([percorso, ...list], null, 1));
    return percorso;
  }
  return null;
}
