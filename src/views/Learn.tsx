/** Ripasso quotidiano e percorsi a tema: due strumenti di Pratica. */
import { useEffect, useMemo, useState } from 'preact/hooks';
import { categoryMeta } from '../../shared/categories';
import type { Percorso } from '../../shared/types';
import { IdeaButtons, ListenButton, ReviewFlip, WeekPanel } from '../cards/Ideas';
import { DoneNote } from '../cards/Interactions';
import { exerciseDone, toast } from '../lib/actions';
import { fetchPercorsi } from '../lib/data';
import { today } from '../lib/dates';
import { collectPercorso, dueUnits, MAX_OWN, reachStep, SESSION, sourceOfStep, writeIdea } from '../lib/ideas';
import { ideaTracks } from '../lib/speech';
import { getState, useAppState } from '../lib/store';
import { Icon, IconBack, IconCheck, IconExternal } from '../ui/icons';

export function Review() {
  const s = useAppState();
  // La sessione si decide all'apertura: quello che rispondi non cambia le schede successive.
  const [round, setRound] = useState(0);
  const units = useMemo(() => dueUnits(getState()).slice(0, SESSION), [round]);
  const [at, setAt] = useState(0);
  const left = dueUnits(s).length;
  const next = () => {
    if (at + 1 === units.length) exerciseDone('ripasso');
    setAt(at + 1);
  };
  const waiting = Object.values(s.ideas).filter((i) => i.review).length + Object.values(s.saved).filter((e) => e.review).length;
  const unit = units[at];
  return (
    <>
      {unit ? (
        <>
          <p class="page-sub">
            Scheda {at + 1} di {units.length}
          </p>
          <div class="segs" aria-hidden="true">
            {units.map((u, i) => (
              <i key={u.id} class={i < at ? 'on' : i === at ? 'now' : ''} />
            ))}
          </div>
          <ReviewFlip key={unit.id} unit={unit} onNext={next} />
        </>
      ) : units.length ? (
        <div class="panel" style={{ marginTop: '8px' }}>
          <DoneNote title="Ripasso finito.">{left ? `Ne restano ${left}: possono aspettare domani.` : 'Per oggi non c’è altro da ripassare.'}</DoneNote>
          <div class="row" style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
            {left > 0 && (
              <button
                class="btn ghost"
                onClick={() => {
                  setAt(0);
                  setRound(round + 1);
                }}
              >
                Altre {Math.min(left, SESSION)}
              </button>
            )}
            <a class="btn" href="#/pratica">
              Basta così
            </a>
          </div>
        </div>
      ) : (
        <div class="empty">
          <h3>Niente da ripassare oggi</h3>
          <p>{waiting ? `${waiting} schede torneranno nei prossimi giorni.` : 'Salva qualche idea dal feed: da domani la ritrovi qui.'}</p>
        </div>
      )}
      <div style={{ marginTop: '24px' }}>
        <WeekPanel />
      </div>
    </>
  );
}

function usePercorsi(): Percorso[] | null {
  const [list, setList] = useState<Percorso[] | null>(null);
  useEffect(() => {
    fetchPercorsi().then(setList);
  }, []);
  return list;
}

export function Percorsi() {
  const s = useAppState();
  const list = usePercorsi();
  if (!list) return <p class="muted">Carico…</p>;
  if (!list.length) {
    return (
      <div class="empty">
        <h3>Il primo percorso arriva presto</h3>
        <p>Ne esce uno a settimana, insieme a una delle edizioni.</p>
      </div>
    );
  }
  return (
    <div class="stack">
      {list.map((p) => {
        const st = s.percorsi[p.id];
        return (
          <a key={p.id} class="panel perc" href={`#/pratica/percorsi/${p.id}`}>
            <h3>{p.title}</h3>
            <p>{p.intro}</p>
            <span class="muted small">
              {st?.done ? (
                <>
                  <IconCheck size={14} style={{ verticalAlign: '-2px' }} /> Finito
                </>
              ) : st?.step ? (
                `Sei all’idea ${Math.min(st.step + 1, p.steps.length)} di ${p.steps.length}`
              ) : (
                `${p.steps.length} idee, circa ${Math.max(3, Math.round(p.steps.length * 0.7))} minuti`
              )}
            </span>
          </a>
        );
      })}
    </div>
  );
}

export function PercorsoView({ id }: { id: string }) {
  const s = useAppState();
  const list = usePercorsi();
  const p = list?.find((x) => x.id === id);
  const start = getState().percorsi[id];
  const [at, setAt] = useState(start && !start.done ? start.step : 0);
  const [text, setText] = useState('');
  const [kept, setKept] = useState(false);
  const [collection, setCollection] = useState<string | null>(null);
  useEffect(() => {
    document.querySelector('.screen')?.scrollTo(0, 0);
  }, [at]);
  if (!list) return <p class="muted">Carico…</p>;
  if (!p) return <div class="empty">Percorso non disponibile.</div>;
  const step = p.steps[at];
  const go = (n: number) => {
    if (n > at) {
      reachStep(p, n);
      if (n === p.steps.length && !s.percorsi[p.id]?.done) exerciseDone(`percorso:${p.id}`);
    }
    setAt(n);
  };
  return (
    <>
      <h1 class="page-title">{p.title}</h1>
      <p class="page-sub">{p.intro}</p>
      <div class="segs" aria-label={`Idea ${Math.min(at + 1, p.steps.length)} di ${p.steps.length}`}>
        {p.steps.map((x, i) => (
          <i key={x.itemId} class={i < at ? 'on' : i === at ? 'now' : ''} />
        ))}
      </div>
      {step ? (
        <>
          <article class="step" key={step.itemId}>
            {step.image && <StepImage src={step.image} />}
            <div class="step-body">
              <span class="cat-tag" style={{ color: 'var(--ink-3)' }}>
                <Icon name={categoryMeta(step.category).icon} size={13} /> {categoryMeta(step.category).label}
              </span>
              <h2>{step.idea.title}</h2>
              <p>{step.idea.text}</p>
              <footer>
                <a class="small" href={step.url} target="_blank" rel="noopener">
                  {step.sourceName} <IconExternal size={13} style={{ verticalAlign: '-2px' }} />
                </a>
                <IdeaButtons idea={step.idea} src={sourceOfStep(step)} />
              </footer>
            </div>
          </article>
          <div class="row" style={{ marginTop: '14px' }}>
            {at > 0 && (
              <button class="btn ghost" onClick={() => go(at - 1)}>
                Indietro
              </button>
            )}
            <button class="btn" style={{ flex: 1 }} onClick={() => go(at + 1)}>
              {at + 1 === p.steps.length ? 'Concludi' : 'Avanti'}
            </button>
          </div>
          {at === 0 && (
            <div style={{ marginTop: '12px' }}>
              <ListenButton name={p.title} label="Ascolta il percorso" block small={false} tracks={() => ideaTracks(p.steps.map((x) => x.idea))} />
            </div>
          )}
        </>
      ) : (
        <div class="panel">
          <DoneNote title="Percorso finito." />
          {kept ? (
            <p class="muted">La tua idea è tra quelle da ripassare: torna domani.</p>
          ) : (
            <>
              <label>
                <span class="field-label">Qual è l’idea che ti porti via?</span>
                <textarea value={text} maxLength={MAX_OWN} onInput={(e) => setText(e.currentTarget.value)} placeholder="Scrivila a parole tue: è il modo migliore per ricordarla" />
              </label>
              <button
                class="btn block"
                style={{ marginTop: '10px' }}
                disabled={text.trim().length < 3}
                onClick={() => {
                  writeIdea({ title: '', text, source: `Percorso: ${p.title}` });
                  setKept(true);
                }}
              >
                Salva la mia idea
              </button>
            </>
          )}
          {collection ? (
            <a class="btn ghost block" style={{ marginTop: '10px' }} href={`#/raccolta/${collection}`}>
              Apri la raccolta
            </a>
          ) : (
            <button
              class="btn ghost block"
              style={{ marginTop: '10px' }}
              onClick={() => {
                setCollection(collectPercorso(p));
                toast('Idee salvate in una raccolta');
              }}
            >
              Salva tutte le idee in una raccolta
            </button>
          )}
          <button class="btn ghost block" style={{ marginTop: '10px' }} onClick={() => setAt(0)}>
            Rileggi dall’inizio
          </button>
        </div>
      )}
      <a href="#/pratica/percorsi" class="row muted small" style={{ textDecoration: 'none', marginTop: '20px' }}>
        <IconBack size={16} /> Tutti i percorsi
      </a>
    </>
  );
}

function StepImage({ src }: { src: string }) {
  const [ok, setOk] = useState(true);
  return ok ? <img src={src} alt="" referrerpolicy="no-referrer" onError={() => setOk(false)} /> : null;
}

/** Da mostrare in cima a Pratica: il percorso di questa settimana, se non è finito. */
export function useCurrentPercorso(): Percorso | null {
  const s = useAppState();
  const list = usePercorsi();
  const p = list?.[0];
  return p && !s.percorsi[p.id]?.done && p.date <= today() ? p : null;
}
