import { describe, expect, it } from 'vitest';
import type { Item } from '../../shared/types';
import { answerUnit, collectionContent, createCollection, dueUnits, firstWords, IDEA_STEPS, ideaId, nextReview, removeIdea, searchContent, toggleIdea, toggleInCollection, toMarkdown, weekDays, writeIdea } from './ideas';
import { sentences } from './speech';
import { getState, setState } from './store';

const idea = { title: 'Il sonno fissa i ricordi', text: 'Durante il sonno il cervello rivede la giornata.' };
const src = { itemId: 'a1', source: 'Quanta', url: 'https://ex.org/a', from: 'Perché dormiamo' };

describe('ripasso', () => {
  it('allunga gli intervalli e poi finisce', () => {
    let r: ReturnType<typeof nextReview> = { step: 0, next: '2026-12-01' };
    const days: string[] = [];
    while (r) {
      r = nextReview(r, IDEA_STEPS, true, '2026-12-01');
      if (r) days.push(r.next);
    }
    expect(days).toEqual(['2026-12-04', '2026-12-08', '2026-12-22', '2027-01-30', '2027-05-30']);
  });
  it('se non la ricordi torna domani, un passo indietro', () => {
    expect(nextReview({ step: 3, next: 'x' }, IDEA_STEPS, false, '2026-12-01')).toEqual({ step: 2, next: '2026-12-02' });
  });
  it('mette insieme idee e contenuti, senza clip né scacchi', () => {
    const entry = (id: string, over: Partial<Item>) => ({ item: { id, kind: 'article', title: id, ...over } as Item, savedAt: '', review: { step: 0, next: '2026-12-01' } });
    const saved = { a: entry('a', {}), b: entry('b', { kind: 'chess' }), c: entry('c', { short: true }) };
    const ideas = { d: { id: 'd', title: 't', text: 'x', source: '', savedAt: '', review: { step: 0, next: '2026-11-30' } } };
    expect(dueUnits({ saved, ideas }, '2026-12-02').map((u) => u.id)).toEqual(['d', 'a']);
    expect(dueUnits({ saved, ideas }, '2026-11-30').map((u) => u.id)).toEqual(['d']);
  });
});

describe('idee e raccolte', () => {
  it('salva, raccoglie, cerca, esporta e toglie', () => {
    const id = ideaId('a1', idea);
    expect(toggleIdea(idea, src)).toBe(true);
    const c = createCollection('Mente', [`d:${id}`]);
    const own = writeIdea({ title: '', text: 'Camminare aiuta a pensare. Lo dice anche mia nonna.', source: 'Una conversazione' });
    expect(getState().ideas[own].title).toBe('Camminare aiuta a pensare');
    toggleInCollection(c, `d:${own}`);
    const content = () => collectionContent(getState().collections.find((x) => x.id === c)!, getState());
    expect(content().ideas).toHaveLength(2);
    expect(searchContent(content(), 'PERCHE dormiamo', {}).ideas.map((i) => i.id)).toEqual([id]);
    expect(toMarkdown('Mente', content(), {})).toContain('Fonte: [Perché dormiamo](https://ex.org/a), Quanta');
    removeIdea(id);
    expect(content().ideas.map((i) => i.id)).toEqual([own]);
    expect(getState().collections[0].refs).toEqual([`d:${own}`]);
  });
  it('modificare un’idea non azzera nota e ripasso', () => {
    const id = writeIdea({ title: 'Uno', text: 'Testo', source: '' });
    setState((s) => ({ ideas: { ...s.ideas, [id]: { ...s.ideas[id], note: 'n', review: { step: 3, next: '2027-01-01' } } } }));
    writeIdea({ id, title: 'Due', text: 'Testo nuovo', source: 'Libro' });
    expect(getState().ideas[id]).toMatchObject({ title: 'Due', note: 'n', review: { step: 3 } });
  });
  it('conta un ripasso e non conta "non ripassarla più"', () => {
    const id = writeIdea({ title: 'x', text: 'yyy', source: '' });
    const n = () => Object.values(getState().stats).reduce((a, d) => a + (d.ideas ?? 0), 0);
    const before = n();
    const unit = () => ({ k: 'idea' as const, id, idea: getState().ideas[id] });
    answerUnit(unit(), 'knew');
    expect(n()).toBe(before + 1);
    answerUnit(unit(), 'stop');
    expect(n()).toBe(before + 1);
    expect(getState().ideas[id].review).toBeNull();
  });
  it('accorcia le prime parole senza tagliare a metà', () => {
    expect(firstWords('Una frase molto lunga che continua senza mai fermarsi e poi va avanti ancora', 30)).toBe('Una frase molto lunga che…');
  });
});

describe('settimana e voce', () => {
  it('va da lunedì a domenica', () => {
    expect(weekDays('2026-12-22')).toEqual(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27']);
    expect(weekDays('2026-12-27')[0]).toBe('2026-12-21');
  });
  it('divide in frasi senza perdere parole', () => {
    const t = `Prima frase. Seconda, con "virgolette"! ${'parola '.repeat(80)}fine? Costa 3.5 euro`;
    const out = sentences(t);
    expect(out.every((s) => s.length <= 230)).toBe(true);
    expect(out.join(' ').replace(/\s+/g, '')).toBe(t.replace(/\s+/g, ''));
  });
});
