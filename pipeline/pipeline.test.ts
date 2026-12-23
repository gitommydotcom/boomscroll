import { capSentences, sentenceCase, wellWritten } from './italian';
import { sameStory, unwritten } from './percorsi';
import { describe, expect, it } from 'vitest';
import { clipTitle, keepShort, puzzlePosition, type RawItem } from './fetchers';
import { cleanItem } from '../shared/clean';
import type { Item, Percorso } from '../shared/types';
import { looksItalian } from '../shared/lang';
import { articleText, ideaCandidates, validateIdeas } from './ideas';
import { THEMES } from './percorsi';
import { validate } from './llm';
import { parseFeed } from './rss';
import { buildItem, dedupe, finalize, poemExcerpt, preselect } from './select';
import { YOUTUBE, YOUTUBE_SHORTS, type SourceDef } from './sources';
import { editionDate, htmlToText, normalizeUrl, truncate, youtubeTurn, editionTurn } from './util';

const src = (over: Partial<SourceDef> = {}): SourceDef => ({
  id: 'test',
  name: 'Test',
  type: 'rss',
  category: 'scienza',
  lang: 'en',
  quality: 0.8,
  max: 3,
  ...over,
});

const raw = (over: Partial<RawItem> = {}): RawItem => ({
  source: src(),
  url: 'https://example.org/a',
  title: 'Titolo di prova',
  text: 'Testo di prova abbastanza lungo da superare la soglia minima di quaranta caratteri.',
  kind: 'article',
  lang: 'en',
  ...over,
});

describe('parseFeed', () => {
  it('legge le visualizzazioni dei video YouTube', () => {
    const xml = `<feed xmlns="http://www.w3.org/2005/Atom" xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/">
      <entry><yt:videoId>v1</yt:videoId><title>Video</title><link rel="alternate" href="https://www.youtube.com/watch?v=v1"/>
      <media:group><media:community><media:starRating count="10" average="5.00"/><media:statistics views="12345"/></media:community></media:group></entry>
    </feed>`;
    expect(parseFeed(xml)[0].views).toBe(12345);
  });

  it('legge RSS 2.0 con CDATA, entità e immagini', () => {
    const xml = `<?xml version="1.0"?><rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:media="http://search.yahoo.com/mrss/">
      <channel><title>T</title>
      <item><title><![CDATA[Ciao &amp; benvenuti]]></title><link>https://ex.org/1?utm_source=x</link>
      <pubDate>Wed, 21 Oct 2026 10:00:00 GMT</pubDate>
      <description>&lt;p&gt;Primo &lt;b&gt;paragrafo&lt;/b&gt;&lt;/p&gt;</description>
      <media:content url="https://ex.org/img.jpg" medium="image"/></item>
      <item><title>Secondo</title><link>https://ex.org/2</link>
      <content:encoded><![CDATA[<p>Testo <img src="https://ex.org/b.png"> qui</p>]]></content:encoded></item>
      </channel></rss>`;
    const items = parseFeed(xml);
    expect(items).toHaveLength(2);
    expect(items[0].title).toBe('Ciao & benvenuti');
    expect(items[0].text).toBe('Primo paragrafo');
    expect(items[0].image).toBe('https://ex.org/img.jpg');
    expect(items[0].publishedAt?.toISOString()).toBe('2026-10-21T10:00:00.000Z');
    expect(items[1].image).toBe('https://ex.org/b.png');
  });

  it('legge Atom e i feed YouTube', () => {
    const xml = `<feed xmlns="http://www.w3.org/2005/Atom" xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/">
      <entry><yt:videoId>abc123</yt:videoId><title>Lezione 1</title>
      <link rel="alternate" href="https://www.youtube.com/watch?v=abc123"/>
      <published>2026-10-20T08:00:00+00:00</published>
      <media:group><media:description>Introduzione al corso</media:description>
      <media:thumbnail url="https://i.ytimg.com/vi/abc123/hqdefault.jpg" width="480" height="360"/></media:group></entry>
    </feed>`;
    const [v] = parseFeed(xml);
    expect(v.url).toBe('https://www.youtube.com/watch?v=abc123');
    expect(v.youtubeId).toBe('abc123');
    expect(v.text).toBe('Introduzione al corso');
    expect(v.image).toContain('hqdefault');
  });
});

describe('immagini', () => {
  it('ingrandisce le miniature della BBC', async () => {
    const { upgradeImage } = await import('./images');
    expect(upgradeImage('https://ichef.bbci.co.uk/ace/standard/240/cpsprodpb/x.jpg')).toBe('https://ichef.bbci.co.uk/ace/standard/976/cpsprodpb/x.jpg');
    expect(upgradeImage('https://ex.org/a.jpg')).toBe('https://ex.org/a.jpg');
  });
  it('pulisce le descrizioni dei video', async () => {
    const { cleanVideoText } = await import('./fetchers');
    expect(cleanVideoText('Un video sui buchi neri.\nSponsor: Brilliant https://x.y\n00:00 Intro\nPatreon: …\nAltro testo')).toBe('Un video sui buchi neri.\nAltro testo');
  });
});

describe('util', () => {
  it('normalizza i link togliendo il tracciamento', () => {
    expect(normalizeUrl('http://ex.org/a/?utm_source=x&id=2#top')).toBe('https://ex.org/a/?id=2');
    expect(normalizeUrl('https://ex.org/a/')).toBe('https://ex.org/a');
  });
  it('converte HTML in testo', () => {
    expect(htmlToText('<p>Uno</p><p>Due&nbsp;tre &#8217;</p><script>x()</script>')).toBe('Uno\nDue tre ’');
  });
  it('tronca a fine frase', () => {
    expect(truncate('Prima frase lunga abbastanza. Seconda frase che non ci sta.', 40)).toBe('Prima frase lunga abbastanza.');
  });
});

describe('selezione', () => {
  it('elimina doppioni per link e per titolo simile', () => {
    const items = dedupe([
      raw({ url: 'https://a.org/x', title: 'NASA launches new telescope to study exoplanets' }),
      raw({ url: 'https://a.org/x?utm_source=feed', title: 'Altro' }),
      raw({ url: 'https://b.org/y', title: 'NASA launches a new telescope to study exoplanets', source: src({ quality: 0.9 }) }),
    ]);
    expect(items).toHaveLength(1);
    expect(items[0].url).toBe('https://b.org/y');
  });

  it('usa l’estratto quando l’IA non c’è', () => {
    const item = buildItem(raw(), undefined, new Date('2026-10-22'));
    expect(item.ai).toBe(false);
    expect(item.summary).toContain('Testo di prova');
    expect(item.category).toBe('scienza');
  });

  it('scarta i contenuti poco interessanti ma tiene sempre arte e giochi', () => {
    const now = new Date();
    const mk = (i: number, interest: number, kind: RawItem['kind'] = 'article') => ({
      ...buildItem(raw({ url: `https://ex.org/${i}`, kind }), undefined, now),
      interest,
    });
    const out = finalize([mk(1, 1), mk(2, 4), mk(3, 1, 'artwork'), ...Array.from({ length: 60 }, (_, i) => mk(100 + i, 3))]);
    const ids = out.map((i) => i.url);
    expect(ids).not.toContain('https://ex.org/1');
    expect(ids).toContain('https://ex.org/3');
  });

  it('toglie il Markdown dai testi', async () => {
    const { plain } = await import('./select');
    expect(plain('Progettazione *de novo* di **catalizzatori** e snake_case')).toBe('Progettazione de novo di catalizzatori e snake_case');
  });

  it('mantiene i versi delle poesie', () => {
    expect(poemExcerpt('Verso uno\n\nVerso due\nVerso tre', 2)).toBe('Verso uno\nVerso due');
  });
});

describe('validate', () => {
  it('accetta una risposta corretta e scarta categorie non ammesse', () => {
    const v = validate(
      { summary: 'Un riassunto chiaro di almeno venti caratteri.', tags: ['Fisica', 'buchi neri'], interest: 4.6, category: 'arte', quiz: { q: 'Cosa?', options: ['a', 'b', 'c'], answer: 2 } },
      raw(),
    );
    expect(v?.tags).toEqual(['fisica', 'buchi neri']);
    expect(v?.interest).toBe(5);
    expect(v?.category).toBeUndefined();
    expect(v?.quiz?.answer).toBe(2);
  });
  it('accetta la categoria per le fonti generaliste', () => {
    const v = validate({ summary: 'Un riassunto chiaro di almeno venti caratteri.', category: 'arte', interest: 3 }, raw({ source: src({ mixed: true }) }));
    expect(v?.category).toBe('arte');
  });
  it('tratta le stringhe vuote dello schema come valori assenti', () => {
    const v = validate(
      { summary: 'Un riassunto chiaro di almeno venti caratteri.', title_it: '', excerpt_it: '', category: '', interest: 3, quiz: { q: '', options: ['', '', ''], answer: 0 } },
      raw({ lang: 'de' }),
    );
    expect(v?.titleIt).toBeUndefined();
    expect(v?.excerptIt).toBeUndefined();
    expect(v?.quiz).toBeUndefined();
  });
  it('rifiuta riassunti vuoti', () => {
    expect(validate({ summary: '' }, raw())).toBeNull();
  });
});

describe('puzzlePosition', () => {
  it('ricostruisce la posizione e verifica la prima mossa', () => {
    const fen = puzzlePosition('e4 e5 Qh5 Nc6 Bc4 Nf6', 5, 'h5f7');
    expect(fen).toBe('r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4');
    expect(puzzlePosition('e4 e5', 1, 'a1a8')).toBeNull();
  });
});

describe('eventi locali', () => {
  it('tiene gli eventi e scarta la cronaca', async () => {
    const { LOCAL_SOURCES } = await import('./sources');
    const src = LOCAL_SOURCES[0];
    const ok = (t: string) => (src.match ?? []).every((re) => re.test(t)) && !src.exclude?.test(t);
    expect(ok('Grotte di Stiffe: il 15 novembre torna “Calici in Grotta”, alla scoperta del vino')).toBe(true);
    expect(ok('Street Fitness: è subito tutto esaurito per il ritorno all’Aquila')).toBe(true);
    expect(ok('Al Ridotto del Teatro Comunale la rassegna di musica da camera')).toBe(true);
    expect(ok('Pendolare denuncia principio di incendio su un mezzo, le precisazioni di Tua')).toBe(false);
    expect(ok('Assemblea Upi ad Imperia, Caruso: «Evitare tagli alle Province nella legge di bilancio»')).toBe(false);
  });
});

describe('clip brevi', () => {
  const ch = src({ id: 'yt-x', type: 'youtube', kind: 'video' });
  const clips = src({ id: 'yt-x:clip', account: 'yt-x', type: 'youtube', kind: 'video', shorts: true });

  it('i canali normali scartano le Shorts, le fonti di clip tengono solo quelle', () => {
    const short = { url: 'https://www.youtube.com/shorts/abc', title: 'Why ice floats' };
    const long = { url: 'https://www.youtube.com/watch?v=abc', title: 'Why ice floats' };
    expect(keepShort(ch, short, false)).toBe(false);
    expect(keepShort(ch, long, false)).toBe(true);
    expect(keepShort(clips, short, false)).toBe(true);
    expect(keepShort(clips, long, false)).toBe(false);
    // Dalla playlist delle Shorts ogni voce è una clip, anche con il link "watch".
    expect(keepShort(clips, long, true)).toBe(true);
  });

  it('scarta le clip promozionali e toglie gli hashtag', () => {
    expect(keepShort(clips, { url: 'https://www.youtube.com/shorts/a', title: 'New video out now! #shorts' }, true)).toBe(false);
    expect(clipTitle('Why is the sky blue? #shorts #science')).toBe('Why is the sky blue?');
  });

  it('le clip hanno lo stesso account del canale e non tolgono posto agli altri contenuti', () => {
    const now = new Date();
    const articles = Array.from({ length: 5 }, (_, i) => raw({ url: `https://example.org/${i}`, publishedAt: now }));
    const shorts = Array.from({ length: 5 }, (_, i) =>
      raw({ source: clips, url: `https://www.youtube.com/shorts/s${i}`, kind: 'video', publishedAt: now, extra: { short: true, youtubeId: `s${i}` } }),
    );
    const picked = preselect([...articles, ...shorts], now, 14, 5);
    expect(picked.filter((r) => !r.extra?.short)).toHaveLength(5);
    // Al massimo due clip per canale.
    expect(picked.filter((r) => r.extra?.short)).toHaveLength(2);
    const item = buildItem(shorts[0], undefined, now);
    expect(item.sourceId).toBe('yt-x');
    expect(item.short).toBe(true);
  });

  it('le fonti di clip usano la playlist delle Shorts, con il feed del canale come riserva', () => {
    expect(YOUTUBE_SHORTS.length).toBeGreaterThan(20);
    for (const s of YOUTUBE_SHORTS) {
      expect(s.url).toMatch(/playlist_id=UUSH[\w-]{22}$/);
      expect(s.alt?.[0]).toMatch(/channel_id=UC/);
      expect(s.shorts).toBe(true);
      expect(s.account).toBe(s.id.replace(/:clip$/, ''));
    }
  });
});

describe('data dell\'edizione', () => {
  it('una sera partita dopo mezzanotte resta del giorno prima', () => {
    // 00:06 a Roma del 3 novembre (23:06 UTC del 2).
    expect(editionDate(new Date('2026-11-02T23:06:00Z'), 'sera')).toBe('2026-11-02');
    expect(editionDate(new Date('2026-11-02T23:06:00Z'), 'mattina')).toBe('2026-11-03');
    expect(editionDate(new Date('2026-11-03T16:00:00Z'), 'sera')).toBe('2026-11-03');
  });
});

describe('turni di YouTube', () => {
  it('ogni canale un\'edizione sì e una no, più quelli falliti prima', () => {
    const t0 = editionTurn('2026-12-22', 2);
    // La sera di un giorno e la mattina dopo sono turni consecutivi.
    expect(editionTurn('2026-12-23', 0)).toBe(t0 + 1);
    const turns = [t0, t0 + 1].map((k) => youtubeTurn([...YOUTUBE, ...YOUTUBE_SHORTS], k, new Set()));
    expect(turns[0].length + turns[1].length).toBe(YOUTUBE.length + YOUTUBE_SHORTS.length);
    // Oltre la settantina di feed YouTube comincia a rifiutare.
    for (const t of turns) expect(t.length).toBeLessThanOrEqual(75);
    const missing = YOUTUBE.find((s) => !turns[0].includes(s))!;
    expect(youtubeTurn(YOUTUBE, t0, new Set([missing.id]))).toContain(missing);
  });
});

describe('lingua dei testi', () => {
  it('riconosce l\'italiano e scarta lo spagnolo e l\'inglese', () => {
    for (const t of ['Qual è l’obiettivo principale dello studio?', 'Chi ha realizzato l\'opera "Serenata"?', 'Cos\'è "El Niño" in realtà?', 'Mercurio', 'Figi estende lo stato di emergenza a causa di El Niño', 'Come The New Yorker racconta la città', 'Un re persiano · Un soldato romano · Il principe Ismaele'])
      expect(looksItalian(t), t).toBe(true);
    for (const t of ['¿Cuál es el tema de la corrección?', 'Qué sugiere la investigación sobre la gestión de la ira', 'What is the main goal of the study?', 'La Fiscalía Europea Investiga un Diputado y Exjefe de Vox', 'Quel est le but de cette étude sur les oiseaux'])
      expect(looksItalian(t), t).toBe(false);
  });
  it('toglie quiz e titoli sbagliati, senza toccare il resto', () => {
    const base = { ...buildItem(raw({ url: 'https://ex.org/q', kind: 'article' }), undefined, new Date()), sourceName: 'SMK · Galleria', titleIt: 'SMK · Galleria' };
    const out = cleanItem({ ...base, quiz: { q: '¿Quién es?', options: ['Un rey', 'El príncipe', 'Un soldado'], answer: 1 } });
    expect(out.quiz).toBeUndefined();
    expect(out.titleIt).toBeUndefined();
    const ok = { ...base, titleIt: 'Il principe Ismaele' };
    expect(cleanItem(ok)).toBe(ok);
  });
});

describe('idee', () => {
  const source = 'I ricercatori hanno seguito 1.200 persone per 15 anni e hanno misurato la memoria dopo il sonno.';
  const idea = (titolo: string, testo: string) => ({ titolo, testo });
  const A = idea('Il sonno fissa i ricordi della giornata', 'Mentre dormiamo il cervello ripassa ciò che è successo e lo sposta in una memoria più stabile. Per questo studiare e poi dormire funziona meglio che restare svegli.');
  const B = idea('Le interruzioni contano più delle ore', 'Svegliarsi spesso spezza le fasi in cui i ricordi si consolidano. Due persone che dormono lo stesso tempo possono ricordare in modo molto diverso.');
  it('tiene le idee buone, in italiano e diverse tra loro', () => {
    expect(validateIdeas([A, B, A], source).map((i) => i.title)).toEqual([A.titolo, B.titolo]);
  });
  it('scarta numeri inventati, altre lingue, titoli vuoti e frasi sull\'articolo', () => {
    const bad = [
      idea('Dormire poco fa dimenticare di più', `${A.testo} Succede nel 73% dei casi.`),
      idea('El sueño fija los recuerdos del día', 'Mientras dormimos el cerebro repasa lo que ha pasado y lo guarda en una memoria más estable para el futuro de las personas.'),
      idea('Conclusione', A.testo),
      idea('Il sonno è utile per tutti', `L'articolo spiega che ${A.testo}`),
      idea('Troppo corta per dire qualcosa', 'Dormire fa bene.'),
    ];
    expect(validateIdeas(bad, source)).toEqual([]);
    expect(validateIdeas([idea(A.titolo, `${A.testo} Lo studio ha seguito 1200 persone.`)], source)).toHaveLength(1);
  });
  it('legge i paragrafi di un articolo senza menu e avvisi', () => {
    const p = 'Un paragrafo abbastanza lungo da essere testo vero e proprio, non un menu.';
    expect(articleText(`<nav><p>${p}</p></nav><article><p>${p}</p><p>Breve</p><p>Iscriviti alla newsletter per ricevere ogni settimana i nostri articoli.</p></article>`)).toBe(p);
  });
  it('i temi dei percorsi sono tutti diversi', () => {
    expect(new Set(THEMES.map((t) => t.id)).size).toBe(THEMES.length);
  });
});

describe('rifiniture delle idee', () => {
  it('abbassa le maiuscole ma tiene nomi e sigle', () => {
    const src = 'Researchers at MIT said that Thoreau was a curious man. The discoveries of MIT surprised them.';
    expect(sentenceCase('SCOPERTE STRAORDINARIE DAL MIT NEL 2026', src)).toBe('Scoperte straordinarie dal MIT nel 2026');
    expect(sentenceCase('La Curiosità Come Fonte d’Ispirazione per Thoreau', src)).toBe('La curiosità come fonte d’ispirazione per Thoreau');
    expect(sentenceCase('I ricordi cambiano a Londra', src)).toBe('I ricordi cambiano a Londra');
  });
  it('riconosce due contenuti sulla stessa notizia', () => {
    expect(sameStory('La tomba di Khaemwaset.', 'Il principe Khaemwaset restaurava monumenti.')).toBe(true);
    expect(sameStory('La tomba di Khaemwaset.', 'Una spada trovata in Francia.')).toBe(false);
  });
});

describe('rifiniture delle idee', () => {
  it('mette la maiuscola a inizio frase, non dopo le abbreviazioni', () => {
    expect(capSentences('l’idea è questa. piccole dosi (es. caffè) aiutano. "ogni giorno conta."')).toBe('L’idea è questa. Piccole dosi (es. caffè) aiutano. "Ogni giorno conta."');
  });
  it('scarta il genitivo inglese ma non i nomi', () => {
    expect(wellWritten('Il primo egittologo', 'Fu il mondo’s first a farlo.', 'the world’s first')).toBe(false);
    expect(wellWritten('Il panino di McDonald’s', 'La catena McDonald’s apre a Roma.', 'McDonald’s Roma')).toBe(true);
  });
  it('non ricava idee da cronaca e oroscopo', () => {
    const item = (id: string, category: string, title: string) => ({ id, category, title, kind: 'article', quality: 0.8 }) as unknown as Item;
    expect(ideaCandidates([item('a', 'notizie', 'Fatti'), item('b', 'produttivita', 'Sagittario'), item('c', 'scienza', 'Leone marino'), item('d', 'vicino', 'Città')], 9).map((i) => i.id)).toEqual(['c']);
  });
  it('riconosce le tappe senza idea scritta', () => {
    const step = (title: string, idea: string) => ({ title, idea: { title: idea, text: '' } });
    expect(unwritten({ steps: [step('A', 'A'), step('B', 'Un’idea')] } as unknown as Percorso)).toBe(1);
  });
});
