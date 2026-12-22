/** Le idee: schede da sfogliare, salvare, scrivere, raccogliere e ripassare. */
import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Idea, Item } from '../../shared/types';
import { haptic, toast } from '../lib/actions';
import { today } from '../lib/dates';
import {
  answerUnit,
  collectionContent,
  createCollection,
  dueUnits,
  IDEA_STEPS,
  ideaId,
  ideasOn,
  ITEM_STEPS,
  itemTitle,
  MAX_OWN,
  nextReview,
  noteIdea,
  removeIdea,
  SESSION,
  sourceOfItem,
  toggleIdea,
  toggleInCollection,
  weekDays,
  writeIdea,
  type IdeaSource,
  type Unit,
} from '../lib/ideas';
import { canSpeak, ideaTracks, listen, type Track } from '../lib/speech';
import { getState, setState, useAppState, type SavedIdea } from '../lib/store';
import { openCollect, openDetail, openIdea, openWriter, useUi } from '../lib/ui';
import { Icon, IconBookmark, IconCheck, IconExternal, IconFolder, IconPlus, IconTrash } from '../ui/icons';
import { Sheet } from '../ui/Sheet';
import { DoneNote } from './Interactions';

/* ── Ascolta ────────────────────────────────────────────────────────────── */

/** Pulsante "Ascolta": non compare se il telefono non ha una voce. */
export function ListenButton({ name, tracks, label = 'Ascolta', block, small = true }: { name: string; tracks: () => Track[]; label?: string; block?: boolean; small?: boolean }) {
  if (!canSpeak()) return null;
  return (
    <button class={`btn ghost${small ? ' small' : ''}${block ? ' block' : ''}`} onClick={() => listen(name, tracks())}>
      <Icon name="headphones" size={18} /> {label}
    </button>
  );
}

/* ── Schede da sfogliare ────────────────────────────────────────────────── */

function save(idea: Idea, src: IdeaSource) {
  haptic();
  toast(toggleIdea(idea, src) ? 'Idea salvata · la ripasserai domani' : 'Idea tolta dai salvati');
}

/** Salva l'idea, se serve, e apre la scelta della raccolta. */
function collect(idea: Idea, src: IdeaSource) {
  const id = ideaId(src.itemId, idea);
  if (!getState().ideas[id]) toggleIdea(idea, src);
  openCollect({ ref: `d:${id}`, label: idea.title });
}

export function IdeaButtons({ idea, src }: { idea: Idea; src: IdeaSource }) {
  const s = useAppState();
  const saved = !!s.ideas[ideaId(src.itemId, idea)];
  return (
    <span class="idea-btns">
      <button class="icon-btn" onClick={() => collect(idea, src)} aria-label="Aggiungi a una raccolta">
        <IconFolder size={20} />
      </button>
      <button class="icon-btn" aria-pressed={saved} onClick={() => save(idea, src)} aria-label={saved ? 'Togli l’idea dai salvati' : 'Salva l’idea'}>
        <IconBookmark size={20} fill={saved} />
      </button>
    </span>
  );
}

interface Card {
  idea: Idea;
  src: IdeaSource;
  /** Apre il contenuto da cui viene l'idea. */
  open?: () => void;
}

/** Schede affiancate: si sfogliano di lato, una idea per volta. */
export function IdeaDeck({ cards, label, foot }: { cards: Card[]; label: string; foot?: (c: Card, i: number) => ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const onScroll = () => {
    const el = ref.current;
    if (!el) return;
    const first = el.firstElementChild as HTMLElement | null;
    const step = (first?.offsetWidth ?? el.clientWidth) + 10;
    // In fondo l'ultima scheda può non arrivare al bordo sinistro.
    const end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
    setAt(end ? cards.length - 1 : Math.min(cards.length - 1, Math.round(el.scrollLeft / step)));
  };
  return (
    <div class="deck-wrap" onClick={(e) => e.stopPropagation()}>
      <div class={`deck${cards.length === 1 ? ' one' : ''}`} ref={ref} onScroll={onScroll} role="group" aria-label={label} tabIndex={0}>
        {cards.map((c, i) => (
          <article class="idea" key={`${c.src.itemId}${c.idea.title}`}>
            <h3>{c.idea.title}</h3>
            <p>{c.idea.text}</p>
            <footer>
              <span class="idea-foot">{foot ? foot(c, i) : `${i + 1} di ${cards.length}`}</span>
              <IdeaButtons idea={c.idea} src={c.src} />
            </footer>
          </article>
        ))}
      </div>
      {cards.length > 1 && (
        <div class="deck-dots" aria-hidden="true">
          {cards.map((c, i) => (
            <i key={`${c.src.itemId}${i}`} class={i === at ? 'on' : ''} />
          ))}
        </div>
      )}
    </div>
  );
}

/** Le idee di un contenuto. */
export function ItemIdeas({ item, title = true }: { item: Item; title?: boolean }) {
  if (!item.ideas?.length) return null;
  const src = sourceOfItem(item);
  return (
    <section class="item-ideas">
      {title && (
        <div class="kicker idea-kicker">
          <Icon name="bulb" size={15} /> {item.ideas.length} idee da tenere
        </div>
      )}
      <IdeaDeck cards={item.ideas.map((idea) => ({ idea, src }))} label={`Idee da ${itemTitle(item)}`} />
    </section>
  );
}

/** Le idee migliori dell'edizione, una per contenuto: il primo assaggio nel feed. */
export function IdeasCard({ items, tracks }: { items: Item[]; tracks: () => Track[] }) {
  const cards = useMemo(() => items.slice(0, 8).map((item) => ({ idea: item.ideas![0], src: sourceOfItem(item), open: () => openDetail(item) })), [items]);
  return (
    <section class="special">
      <div class="kicker">
        <Icon name="bulb" size={15} /> Le idee di questa edizione
      </div>
      <h2>In breve, una alla volta</h2>
      <IdeaDeck
        cards={cards}
        label="Idee dell’edizione"
        foot={(c) => (
          <button class="link" onClick={c.open}>
            {c.src.source}
          </button>
        )}
      />
      <div class="row" style={{ marginTop: '14px' }}>
        <ListenButton name="L’edizione" label="Ascolta l’edizione" tracks={tracks} />
      </div>
    </section>
  );
}

/* ── Liste ──────────────────────────────────────────────────────────────── */

export function IdeaRow({ idea }: { idea: SavedIdea }) {
  return (
    <button class="idea-row" onClick={() => openIdea(idea.id)}>
      <h3>{idea.title}</h3>
      <p>{idea.text}</p>
      <span class="muted small">
        {idea.own ? ['Tua', idea.source].filter(Boolean).join(' · ') : idea.source}
        {idea.note ? ' · con una nota' : ''}
      </span>
    </button>
  );
}

/* ── Ripasso ────────────────────────────────────────────────────────────── */

const daysLabel = (n: number) => (n === 1 ? 'domani' : `tra ${n} giorni`);

/** Prima provi a ricordare, poi giri la scheda. */
export function ReviewFlip({ unit, onNext }: { unit: Unit; onNext?: () => void }) {
  const [flipped, setFlipped] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const item = unit.k === 'item' ? unit.entry.item : null;
  const title = unit.k === 'idea' ? unit.idea.title : itemTitle(unit.entry.item);
  const text = unit.k === 'idea' ? unit.idea.text : unit.entry.item.kind === 'word' && item?.word ? item.word.definitionIt : unit.entry.item.summary;
  const source = unit.k === 'idea' ? (unit.idea.own ? unit.idea.source || 'Un’idea tua' : unit.idea.source) : unit.entry.item.sourceName;
  const note = unit.k === 'idea' ? unit.idea.note : getState().notes[unit.id]?.at(-1)?.text;
  const answer = (a: 'knew' | 'again' | 'stop') => {
    const review = unit.k === 'idea' ? unit.idea.review : unit.entry.review;
    const next = review && a !== 'stop' ? nextReview(review, unit.k === 'idea' ? IDEA_STEPS : ITEM_STEPS, a === 'knew') : null;
    answerUnit(unit, a);
    haptic();
    if (onNext) return onNext();
    setDone(a === 'stop' ? 'Non tornerà più nel ripasso. Resta tra i salvati.' : next ? `Tornerà ${daysLabel(Math.max(1, Math.round((Date.parse(next.next) - Date.parse(today())) / 86_400_000)))}.` : 'La ricordi bene: non serve più ripassarla.');
  };
  if (done) return <DoneNote title="Fatto.">{done}</DoneNote>;
  return (
    <>
      <div class={`rv${flipped ? ' on' : ''}`}>
        <div class="rv-inner">
          <button class="rv-face" onClick={() => setFlipped(true)} aria-hidden={flipped} tabIndex={flipped ? -1 : 0}>
            <span class="muted small">{source}</span>
            <b>{title}</b>
            <span class="muted small">{item?.quiz ? item.quiz.q : 'Prova a spiegarla a parole tue, poi gira la scheda.'}</span>
          </button>
          <div class="rv-face back" aria-hidden={!flipped}>
            <span>{text}</span>
            {note && <span class="muted small rv-note">La tua nota: {note}</span>}
          </div>
        </div>
      </div>
      {flipped ? (
        <>
          <div class="row rv-actions">
            <button class="btn ghost" onClick={() => answer('again')}>
              Da rivedere
            </button>
            <button class="btn" onClick={() => answer('knew')}>
              La ricordavo
            </button>
          </div>
          <div class="row between rv-more">
            <button class="link small" onClick={() => answer('stop')}>
              Non ripassarla più
            </button>
            <button class="link small" onClick={() => (item ? openDetail(item) : openIdea(unit.id))}>
              Apri
            </button>
          </div>
        </>
      ) : (
        <button class="btn block rv-turn" onClick={() => setFlipped(true)}>
          Gira la scheda
        </button>
      )}
    </>
  );
}

/** Ripasso nel feed: una scheda sola, le altre stanno in Pratica. */
export function RecallCard({ unit }: { unit: Unit }) {
  const s = useAppState();
  const left = dueUnits(s).length;
  return (
    <section class="special">
      <div class="kicker">
        <Icon name="cycle" size={15} /> Ripasso
      </div>
      <h2>Te la ricordi?</h2>
      <ReviewFlip unit={unit} />
      {left > 1 && (
        <p class="small" style={{ marginBottom: 0 }}>
          <a href="#/pratica/ripasso">{left === 2 ? 'Un’altra ti aspetta' : `Altre ${Math.min(left - 1, SESSION)} ti aspettano`} in Pratica</a>
        </p>
      )}
    </section>
  );
}

/* ── Obiettivo e settimana ──────────────────────────────────────────────── */

const DAYS = ['L', 'M', 'M', 'G', 'V', 'S', 'D'];
const DAY_NAMES = ['lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato', 'domenica'];

export function WeekPanel() {
  const s = useAppState();
  const t = today();
  const goal = s.settings.ideaGoal;
  const n = ideasOn(s, t);
  const days = weekDays(t);
  const total = days.reduce((sum, d) => sum + ideasOn(s, d), 0);
  const R = 15;
  const C = 2 * Math.PI * R;
  return (
    <section class="panel week">
      <div class="row between">
        <b>{goal ? (n >= goal ? 'Per oggi ci sei' : `Oggi ${n} di ${goal} idee`) : `Oggi ${n} ${n === 1 ? 'idea' : 'idee'}`}</b>
        <span class="muted small">
          {total} {total === 1 ? 'idea' : 'idee'} in settimana
        </span>
      </div>
      <ol>
        {days.map((d, i) => {
          const v = ideasOn(s, d);
          const f = goal ? Math.min(1, v / goal) : v ? 1 : 0;
          return (
            <li key={d} class={d === t ? 'now' : d > t ? 'next' : ''} aria-label={`${DAY_NAMES[i]}: ${v} ${v === 1 ? 'idea' : 'idee'}`}>
              <svg viewBox="0 0 36 36" aria-hidden="true">
                <circle cx="18" cy="18" r={R} />
                {f > 0 && <circle class="fill" cx="18" cy="18" r={R} stroke-dasharray={`${C * f} ${C}`} transform="rotate(-90 18 18)" />}
                {f >= 1 && <path d="m12.5 18.3 3.8 3.8 7.4-7.6" />}
              </svg>
              <span>{DAYS[i]}</span>
            </li>
          );
        })}
      </ol>
      <p class="muted small">Contano le idee che salvi, scrivi o ripassi. Nessuna serie da difendere: ogni settimana riparte.</p>
    </section>
  );
}

/* ── Fogli ──────────────────────────────────────────────────────────────── */

function IdeaSheet({ id }: { id: string }) {
  const s = useAppState();
  const idea = s.ideas[id];
  const [note, setNote] = useState(idea?.note ?? '');
  const close = () => openIdea(null);
  useEffect(() => {
    if (!idea) close();
  }, [!idea]);
  if (!idea) return null;
  const inside = s.collections.filter((c) => c.refs.includes(`d:${id}`));
  const changed = note.trim() !== (idea.note ?? '');
  return (
    <Sheet title={idea.own ? 'Idea tua' : 'Idea'} onClose={close}>
      <h1 class="detail-title" style={{ marginTop: 0 }}>{idea.title}</h1>
      <p class="detail-summary" style={{ whiteSpace: 'pre-line' }}>{idea.text}</p>
      {(idea.source || idea.from) && (
        <p class="muted small">
          {idea.from && (
            <>
              {idea.url ? (
                <a href={idea.url} target="_blank" rel="noopener">
                  {idea.from} <IconExternal size={13} style={{ verticalAlign: '-2px' }} />
                </a>
              ) : (
                idea.from
              )}
              <br />
            </>
          )}
          {idea.source}
        </p>
      )}
      <div class="chips" style={{ margin: '14px 0' }}>
        {inside.map((c) => (
          <a key={c.id} class="chip" href={`#/raccolta/${c.id}`} onClick={close} style={{ textDecoration: 'none', color: 'inherit' }}>
            <IconFolder size={15} /> {c.name}
          </a>
        ))}
        <button class="chip" onClick={() => openCollect({ ref: `d:${id}`, label: idea.title })}>
          <IconPlus size={15} /> Raccolta
        </button>
      </div>
      <label>
        <span class="field-label">Nota</span>
        <textarea value={note} onInput={(e) => setNote(e.currentTarget.value)} placeholder="Perché ti interessa? Dove puoi usarla?" />
      </label>
      {changed && (
        <button
          class="btn small"
          style={{ marginTop: '8px' }}
          onClick={() => {
            noteIdea(id, note);
            toast('Nota salvata');
          }}
        >
          Salva la nota
        </button>
      )}
      <div class="row" style={{ flexWrap: 'wrap', marginTop: '18px' }}>
        <ListenButton name={idea.title} tracks={() => ideaTracks([idea])} />
        {idea.own && (
          <button class="btn ghost small" onClick={() => openWriter({ id })}>
            <Icon name="pen" size={17} /> Modifica
          </button>
        )}
        {!idea.review && (
          <button
            class="btn ghost small"
            onClick={() => {
              setState((st) => ({ ideas: { ...st.ideas, [id]: { ...st.ideas[id], review: { step: 0, next: today() } } } }));
              toast('Torna nel ripasso di oggi');
            }}
          >
            <Icon name="cycle" size={17} /> Ripassala ancora
          </button>
        )}
        <button
          class="btn ghost small"
          onClick={() => {
            if (!confirm(idea.own ? 'Eliminare questa idea?' : 'Togliere questa idea dai salvati?')) return;
            close();
            removeIdea(id);
          }}
        >
          <IconTrash size={17} /> {idea.own ? 'Elimina' : 'Togli'}
        </button>
      </div>
    </Sheet>
  );
}

/** Scrivi un'idea tua: da un libro, da una conversazione, da una giornata. */
function WriteSheet({ target }: { target: { id?: string; source?: string; collection?: string } }) {
  const old = target.id ? getState().ideas[target.id] : undefined;
  const [text, setText] = useState(old?.text ?? '');
  const [title, setTitle] = useState(old?.title ?? '');
  const [source, setSource] = useState(old?.source ?? target.source ?? '');
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => area.current?.focus(), []);
  const close = () => openWriter(null);
  const submit = () => {
    const id = writeIdea({ id: old?.id, title, text, source });
    if (target.collection) toggleInCollection(target.collection, `d:${id}`);
    close();
    toast(old ? 'Idea aggiornata' : 'Idea salvata · la ripasserai domani');
  };
  return (
    <Sheet title={old ? 'Modifica l’idea' : 'Scrivi un’idea'} onClose={close}>
      <label>
        <span class="field-label">L’idea, a parole tue</span>
        <textarea ref={area} rows={5} maxLength={MAX_OWN} value={text} onInput={(e) => setText(e.currentTarget.value)} placeholder="Una sola idea, spiegata come la diresti a un amico" />
      </label>
      <div class="muted small count" aria-live="polite">
        {text.length}/{MAX_OWN}
      </div>
      <label>
        <span class="field-label">Titolo, facoltativo</span>
        <input value={title} maxLength={95} onInput={(e) => setTitle(e.currentTarget.value)} placeholder="Altrimenti valgono le prime parole" />
      </label>
      <label>
        <span class="field-label">Da dove viene, facoltativo</span>
        <input value={source} maxLength={80} onInput={(e) => setSource(e.currentTarget.value)} placeholder="Un libro, una conversazione, un corso" />
      </label>
      <button class="btn block" style={{ marginTop: '18px' }} disabled={text.trim().length < 3} onClick={submit}>
        {old ? 'Salva le modifiche' : 'Salva l’idea'}
      </button>
    </Sheet>
  );
}

/** In quali raccolte sta un'idea o un contenuto. */
function CollectSheet({ target }: { target: { ref: string; label: string } }) {
  const s = useAppState();
  const [name, setName] = useState('');
  const close = () => openCollect(null);
  const add = () => {
    createCollection(name, [target.ref]);
    toast(`Aggiunta a “${name.trim()}”`);
    setName('');
  };
  return (
    <Sheet title="Aggiungi a una raccolta" onClose={close}>
      <p class="muted small" style={{ marginTop: 0 }}>{target.label}</p>
      {s.collections.map((c) => {
        const on = c.refs.includes(target.ref);
        const n = collectionContent(c, s);
        const tot = n.ideas.length + n.entries.length;
        return (
          <button key={c.id} class="pick" role="checkbox" aria-checked={on} onClick={() => toggleInCollection(c.id, target.ref)}>
            <IconFolder size={22} />
            <span>
              <b>{c.name}</b>
              <span class="muted small">
                {tot} {tot === 1 ? 'elemento' : 'elementi'}
              </span>
            </span>
            <i class="pick-box">{on && <IconCheck size={16} />}</i>
          </button>
        );
      })}
      <form
        class="row"
        style={{ marginTop: '14px' }}
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) add();
        }}
      >
        <input value={name} maxLength={60} onInput={(e) => setName(e.currentTarget.value)} placeholder="Nuova raccolta" aria-label="Nome della nuova raccolta" />
        <button class="btn" disabled={!name.trim()}>
          Crea
        </button>
      </form>
      <button class="btn block ghost" style={{ marginTop: '14px' }} onClick={close}>
        Fatto
      </button>
    </Sheet>
  );
}

export function IdeaSheets() {
  const { idea, writing, collecting } = useUi();
  return (
    <>
      {idea && <IdeaSheet id={idea} key={`i-${idea}`} />}
      {writing && <WriteSheet target={writing} key={`w-${writing.id ?? 'nuova'}`} />}
      {collecting && <CollectSheet target={collecting} key={`c-${collecting.ref}`} />}
    </>
  );
}
