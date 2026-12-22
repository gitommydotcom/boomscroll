import { looksItalian } from './lang';
import type { Item, Quiz } from './types';

/** Un quiz si mostra solo se è in italiano. Le risposte possono essere nomi stranieri, ma non frasi intere. */
export const italianQuiz = (q: Quiz | undefined): q is Quiz =>
  !!q && looksItalian(q.q) && !/[¿¡]/.test(q.options.join(' ')) && looksItalian(`${q.q} ${q.options.filter((o) => o.split(' ').length > 4).join(' ')}`);

/**
 * Corregge gli errori dell'IA nelle edizioni già pubblicate, senza riscriverle:
 * quiz in un'altra lingua, titoli tradotti in spagnolo o uguali al nome della fonte.
 */
export function cleanItem(item: Item): Item {
  const badQuiz = !!item.quiz && !italianQuiz(item.quiz);
  const badTitle = !!item.titleIt && !goodTitle(item.titleIt, item.sourceName);
  if (!badQuiz && !badTitle) return item;
  const out = { ...item };
  if (badQuiz) delete out.quiz;
  if (badTitle) delete out.titleIt;
  return out;
}

export const goodTitle = (titleIt: string, sourceName: string) => titleIt.trim().toLowerCase() !== sourceName.trim().toLowerCase() && looksItalian(titleIt);
