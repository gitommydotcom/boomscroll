/** Idee tenute, raccolte e ripasso: tutto sul telefono. */
import type { Idea, Item, Percorso, PercorsoStep } from '../../shared/types';
import { repairTitle } from '../../shared/titles';
import { addDays, today } from './dates';
import { bumpStats, getState, setState, type Collection, type Review, type SavedEntry, type SavedIdea, type State } from './store';

export const MAX_OWN = 600;

/** Giorni tra un ripasso e l'altro: prima fitti, poi sempre più radi. */
export const IDEA_STEPS = [1, 3, 7, 21, 60, 180];
/** I contenuti salvati si ripassano più di rado, dalla settimana dopo. */
export const ITEM_STEPS = [7, 21, 60, 180];
/** Idee per sessione di ripasso. */
export const SESSION = 5;

export function nextReview(review: Review, steps: number[], knew: boolean, from = today()): Review | null {
  // Non ricordata: si torna indietro di un passo e la si rivede domani.
  if (!knew) return { step: Math.max(0, review.step - 1), next: addDays(from, 1) };
  const step = review.step + 1;
  return step >= steps.length ? null : { step, next: addDays(from, steps[step]) };
}

const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const count = () => bumpStats((d) => ({ ideas: (d.ideas ?? 0) + 1 }));

/** L'id di un'idea dipende dal testo: se l'edizione viene rigenerata non si confonde con un'altra. */
const slug = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 48);
export const ideaId = (itemId: string, idea: Idea) => `${itemId}:${slug(idea.title)}`;

export interface IdeaSource {
  itemId: string;
  source: string;
  sourceId?: string;
  url?: string;
  from?: string;
}

export const sourceOfItem = (item: Item): IdeaSource => ({
  itemId: item.id,
  source: item.sourceName,
  sourceId: item.sourceId,
  url: item.url,
  from: (item.lang.startsWith('it') ? undefined : repairTitle(item.titleIt)) ?? item.title,
});

export const sourceOfStep = (s: PercorsoStep): IdeaSource => ({ itemId: s.itemId, source: s.sourceName, sourceId: s.sourceId, url: s.url, from: s.title });

/** Salva o toglie un'idea. Restituisce true se ora è salvata. */
export function toggleIdea(idea: Idea, src: IdeaSource): boolean {
  const id = ideaId(src.itemId, idea);
  if (getState().ideas[id]) {
    removeIdea(id);
    return false;
  }
  const { itemId: _, ...source } = src;
  setState((s) => ({
    ideas: { ...s.ideas, [id]: { id, title: idea.title, text: idea.text, ...source, savedAt: new Date().toISOString(), review: { step: 0, next: addDays(today(), IDEA_STEPS[0]) } } },
  }));
  count();
  return true;
}

export function writeIdea(v: { id?: string; title: string; text: string; source: string }): string {
  const text = v.text.trim().slice(0, MAX_OWN);
  const title = v.title.trim().slice(0, 95) || firstWords(text);
  const old = v.id ? getState().ideas[v.id] : undefined;
  const id = old?.id ?? `mia:${newId()}`;
  const idea: SavedIdea = old
    ? { ...old, title, text, source: v.source.trim() }
    : { id, own: true, title, text, source: v.source.trim(), savedAt: new Date().toISOString(), review: { step: 0, next: addDays(today(), IDEA_STEPS[0]) } };
  setState((s) => ({ ideas: { ...s.ideas, [id]: idea } }));
  if (!old) count();
  return id;
}

/** Senza titolo valgono le prime parole. */
export function firstWords(text: string, max = 60): string {
  const line = text.trim().split(/(?<=[.!?])\s|\n/)[0].replace(/[.]$/, '');
  if (line.length <= max) return line;
  return `${line.slice(0, max).replace(/\s+\S*$/, '')}…`;
}

export function removeIdea(id: string) {
  setState((s) => {
    const ideas = { ...s.ideas };
    delete ideas[id];
    return { ideas, collections: dropRef(s.collections, `d:${id}`) };
  });
}

export function noteIdea(id: string, note: string) {
  setState((s) => (s.ideas[id] ? { ideas: { ...s.ideas, [id]: { ...s.ideas[id], note: note.trim() || undefined } } } : {}));
}

/* ── Raccolte ───────────────────────────────────────────────────────────── */

export const dropRef = (list: Collection[], ref: string): Collection[] =>
  list.some((c) => c.refs.includes(ref)) ? list.map((c) => (c.refs.includes(ref) ? { ...c, refs: c.refs.filter((r) => r !== ref) } : c)) : list;

export function createCollection(name: string, refs: string[] = []): string {
  const id = newId();
  setState((s) => ({ collections: [{ id, name: name.trim().slice(0, 60) || 'Senza nome', created: today(), refs }, ...s.collections] }));
  return id;
}

export function renameCollection(id: string, name: string) {
  if (!name.trim()) return;
  setState((s) => ({ collections: s.collections.map((c) => (c.id === id ? { ...c, name: name.trim().slice(0, 60) } : c)) }));
}

/** Elimina la raccolta: quello che contiene resta tra i salvati. */
export function deleteCollection(id: string) {
  setState((s) => ({ collections: s.collections.filter((c) => c.id !== id) }));
}

export function toggleInCollection(id: string, ref: string) {
  setState((s) => ({
    collections: s.collections.map((c) => (c.id !== id ? c : { ...c, refs: c.refs.includes(ref) ? c.refs.filter((r) => r !== ref) : [ref, ...c.refs] })),
  }));
}

export interface Content {
  ideas: SavedIdea[];
  entries: SavedEntry[];
}

export function collectionContent(c: Collection, s: Pick<State, 'ideas' | 'saved'>): Content {
  const ideas: SavedIdea[] = [];
  const entries: SavedEntry[] = [];
  for (const r of c.refs) {
    const id = r.slice(2);
    if (r.startsWith('d:') && s.ideas[id]) ideas.push(s.ideas[id]);
    if (r.startsWith('i:') && s.saved[id]) entries.push(s.saved[id]);
  }
  return { ideas, entries };
}

export const itemTitle = (i: Item) => (i.lang.startsWith('it') ? undefined : repairTitle(i.titleIt)) ?? i.title;

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
/** Ricerca senza accenti né maiuscole: tutte le parole devono comparire. */
export function searchContent(c: Content, q: string, notes: State['notes']): Content {
  const words = norm(q).split(/\s+/).filter(Boolean);
  if (!words.length) return c;
  const has = (...xs: (string | undefined)[]) => {
    const hay = norm(xs.filter(Boolean).join(' '));
    return words.every((w) => hay.includes(w));
  };
  return {
    ideas: c.ideas.filter((i) => has(i.title, i.text, i.source, i.from, i.note)),
    entries: c.entries.filter(({ item: i }) => has(i.title, i.titleIt, i.summary, i.sourceName, ...i.tags, ...(notes[i.id] ?? []).map((n) => n.text))),
  };
}

/** La raccolta in Markdown: si apre in qualunque app di appunti. */
export function toMarkdown(name: string, c: Content, notes: State['notes']): string {
  const out = [`# ${name}`, '', `Esportata da Boomscroll il ${today()}.`];
  const link = (label: string, url?: string) => (url ? `[${label.replace(/[[\]]/g, '')}](${url})` : label);
  if (c.ideas.length) out.push('', '## Idee');
  for (const i of c.ideas) {
    out.push('', `### ${i.title}`, '', i.text);
    const src = [i.from && link(i.from, i.url), i.source].filter(Boolean).join(', ');
    if (src) out.push('', `Fonte: ${src}`);
    if (i.note) out.push('', `> ${i.note.replace(/\n/g, '\n> ')}`);
  }
  if (c.entries.length) out.push('', '## Contenuti');
  for (const { item } of c.entries) {
    out.push('', `### ${itemTitle(item)}`, '', item.summary, '', `Fonte: ${link(item.sourceName, item.url)}`);
    for (const n of notes[item.id] ?? []) out.push('', `> ${n.text.replace(/\n/g, '\n> ')}`);
  }
  return `${out.join('\n')}\n`;
}

/* ── Ripasso ────────────────────────────────────────────────────────────── */

export type Unit = { k: 'idea'; id: string; idea: SavedIdea } | { k: 'item'; id: string; entry: SavedEntry };

/** Che cosa ripassare oggi: idee e contenuti salvati, dal più in ritardo. */
export function dueUnits(s: Pick<State, 'ideas' | 'saved'>, t = today()): Unit[] {
  const units: { u: Unit; next: string }[] = [];
  for (const i of Object.values(s.ideas)) if (i.review && i.review.next <= t) units.push({ u: { k: 'idea', id: i.id, idea: i }, next: i.review.next });
  for (const e of Object.values(s.saved)) {
    // Mosse di scacchi, vignette e clip non hanno un'idea da ricordare.
    if (e.review && e.review.next <= t && !['chess', 'comic'].includes(e.item.kind) && !e.item.short) units.push({ u: { k: 'item', id: e.item.id, entry: e }, next: e.review.next });
  }
  return units.sort((a, b) => a.next.localeCompare(b.next) || (a.u.k === 'idea' ? -1 : 1)).map((x) => x.u);
}

export function answerUnit(u: Unit, answer: 'knew' | 'again' | 'stop') {
  setState((s) => {
    if (u.k === 'idea') {
      const i = s.ideas[u.id];
      if (!i) return {};
      const review = answer === 'stop' || !i.review ? null : nextReview(i.review, IDEA_STEPS, answer === 'knew');
      return { ideas: { ...s.ideas, [u.id]: { ...i, review } } };
    }
    const e = s.saved[u.id];
    if (!e) return {};
    const review = answer === 'stop' || !e.review ? null : nextReview(e.review, ITEM_STEPS, answer === 'knew');
    return { saved: { ...s.saved, [u.id]: { ...e, review } } };
  });
  if (answer !== 'stop') count();
}

/* ── Obiettivo e settimana ──────────────────────────────────────────────── */

export const ideasOn = (s: Pick<State, 'stats'>, day: string) => s.stats[day]?.ideas ?? 0;

/** Da lunedì a domenica della settimana in corso. Niente serie: ogni settimana riparte. */
export function weekDays(t = today()): string[] {
  const dow = (new Date(`${t}T12:00:00`).getDay() + 6) % 7;
  return Array.from({ length: 7 }, (_, i) => addDays(t, i - dow));
}

/* ── Percorsi ───────────────────────────────────────────────────────────── */

export function reachStep(p: Percorso, step: number) {
  setState((s) => {
    const cur = s.percorsi[p.id] ?? { step: 0 };
    const done = step >= p.steps.length ? (cur.done ?? today()) : cur.done;
    return { percorsi: { ...s.percorsi, [p.id]: { step: Math.min(step, p.steps.length), ...(done ? { done } : {}) } } };
  });
}

/** Salva tutte le idee del percorso in una raccolta con lo stesso nome (una sola volta). */
export function collectPercorso(p: Percorso): string {
  for (const st of p.steps) if (!getState().ideas[ideaId(st.itemId, st.idea)]) toggleIdea(st.idea, sourceOfStep(st));
  const refs = p.steps.map((st) => `d:${ideaId(st.itemId, st.idea)}`);
  const same = getState().collections.find((c) => c.name === p.title);
  if (!same) return createCollection(p.title, refs);
  setState((s) => ({ collections: s.collections.map((c) => (c.id === same.id ? { ...c, refs: [...new Set([...c.refs, ...refs])] } : c)) }));
  return same.id;
}
