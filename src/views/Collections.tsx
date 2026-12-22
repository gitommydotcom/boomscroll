/** Idee e raccolte: le schede del profilo e la pagina di una raccolta. */
import { useState } from 'preact/hooks';
import { IdeaRow, ListenButton } from '../cards/Ideas';
import { MiniRow } from '../cards/ItemCards';
import { toast } from '../lib/actions';
import { collectionContent, createCollection, deleteCollection, renameCollection, searchContent, toMarkdown } from '../lib/ideas';
import { ideaTracks, itemTracks } from '../lib/speech';
import { useAppState } from '../lib/store';
import { openWriter } from '../lib/ui';
import { Icon, IconBack, IconFolder, IconPlus, IconSearch } from '../ui/icons';

export function SearchBox({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <label class="row" style={{ position: 'relative' }}>
      <span class="sr-only">{label}</span>
      <span style={{ position: 'absolute', left: '12px', color: 'var(--ink-3)', display: 'flex' }}>
        <IconSearch size={18} />
      </span>
      <input type="search" value={value} onInput={(e) => onChange(e.currentTarget.value)} placeholder={label} style={{ paddingLeft: '38px' }} />
    </label>
  );
}

/** Tutte le idee tenute, le tue e quelle dai contenuti. */
export function IdeasTab() {
  const s = useAppState();
  const [which, setWhich] = useState<'tutte' | 'tue' | 'fonti'>('tutte');
  const [q, setQ] = useState('');
  const all = Object.values(s.ideas).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  const own = all.filter((i) => i.own).length;
  const picked = all.filter((i) => which === 'tutte' || (which === 'tue') === !!i.own);
  const list = searchContent({ ideas: picked, entries: [] }, q, s.notes).ideas;
  return (
    <>
      <button class="btn block" style={{ margin: '14px 0 12px' }} onClick={() => openWriter({})}>
        <Icon name="pen" size={18} /> Scrivi un’idea
      </button>
      {!all.length ? (
        <div class="empty">
          <h3>Ancora nessuna idea</h3>
          <p>Salva quelle che trovi nei contenuti, oppure scrivine una tua: da un libro, da una conversazione, da una giornata.</p>
        </div>
      ) : (
        <>
          {all.length > 5 && <SearchBox value={q} onChange={setQ} label="Cerca tra le idee" />}
          {own > 0 && own < all.length && (
            <div class="chips" style={{ marginTop: '12px' }}>
              {(
                [
                  ['tutte', `Tutte (${all.length})`],
                  ['tue', `Tue (${own})`],
                  ['fonti', `Dai contenuti (${all.length - own})`],
                ] as const
              ).map(([k, l]) => (
                <button key={k} class="chip" aria-pressed={which === k} onClick={() => setWhich(k)}>
                  {l}
                </button>
              ))}
            </div>
          )}
          {list.map((i) => (
            <IdeaRow key={i.id} idea={i} />
          ))}
          {!list.length && <p class="muted">Nessun risultato.</p>}
        </>
      )}
    </>
  );
}

export function CollectionsTab() {
  const s = useAppState();
  const [name, setName] = useState('');
  return (
    <>
      <form
        class="row"
        style={{ margin: '14px 0' }}
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          createCollection(name);
          setName('');
        }}
      >
        <input value={name} maxLength={60} onInput={(e) => setName(e.currentTarget.value)} placeholder="Nuova raccolta" aria-label="Nome della nuova raccolta" />
        <button class="btn" disabled={!name.trim()}>
          Crea
        </button>
      </form>
      {!s.collections.length ? (
        <div class="empty">
          <h3>Ancora nessuna raccolta</h3>
          <p>Raggruppa idee e contenuti per tema: un progetto, un viaggio, una domanda che ti gira in testa.</p>
        </div>
      ) : (
        <div class="tiles">
          {s.collections.map((c) => {
            const { ideas, entries } = collectionContent(c, s);
            const img = entries.find((e) => e.item.image)?.item.image;
            const n = ideas.length + entries.length;
            return (
              <a key={c.id} class="tile coll" href={`#/raccolta/${c.id}`}>
                <span class="coll-pic">{img ? <img src={img} alt="" loading="lazy" referrerpolicy="no-referrer" /> : <IconFolder size={26} />}</span>
                <h3>{c.name}</h3>
                <p>{n ? [ideas.length && `${ideas.length} ${ideas.length === 1 ? 'idea' : 'idee'}`, entries.length && `${entries.length} ${entries.length === 1 ? 'contenuto' : 'contenuti'}`].filter(Boolean).join(', ') : 'Vuota'}</p>
              </a>
            );
          })}
        </div>
      )}
    </>
  );
}

function download(name: string, text: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }));
  a.download = `${name.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'raccolta'}.md`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast('Raccolta esportata');
}

export function CollectionPage({ id }: { id: string }) {
  const s = useAppState();
  const [q, setQ] = useState('');
  const c = s.collections.find((x) => x.id === id);
  const back = (
    <a href="#/tu/raccolte" class="row muted back">
      <IconBack size={18} /> Raccolte
    </a>
  );
  if (!c) {
    return (
      <div class="screen">
        <div class="page">
          {back}
          <div class="empty">
            <h3>Questa raccolta non c’è più</h3>
          </div>
        </div>
      </div>
    );
  }
  const all = collectionContent(c, s);
  const list = searchContent(all, q, s.notes);
  const n = all.ideas.length + all.entries.length;
  return (
    <div class="screen">
      <div class="page">
        {back}
        <h1 class="page-title">{c.name}</h1>
        <p class="page-sub">{n ? `${n} ${n === 1 ? 'elemento' : 'elementi'}` : 'Ancora vuota'}</p>
        <div class="row" style={{ flexWrap: 'wrap', gap: '8px' }}>
          <button class="btn small" onClick={() => openWriter({ collection: c.id })}>
            <IconPlus size={17} /> Idea
          </button>
          {n > 0 && (
            <>
              <ListenButton name={c.name} tracks={() => [...ideaTracks(all.ideas), ...itemTracks(all.entries.map((e) => e.item))]} />
              <button class="btn ghost small" onClick={() => download(c.name, toMarkdown(c.name, all, s.notes))}>
                Esporta
              </button>
            </>
          )}
          <button
            class="btn ghost small"
            onClick={() => {
              const name = prompt('Nome della raccolta', c.name);
              if (name) renameCollection(c.id, name);
            }}
          >
            Rinomina
          </button>
          <button
            class="btn ghost small"
            onClick={() => {
              if (!confirm('Eliminare la raccolta? Idee e contenuti restano tra i salvati.')) return;
              location.hash = '#/tu/raccolte';
              deleteCollection(c.id);
            }}
          >
            Elimina
          </button>
        </div>
        {n > 5 && (
          <div style={{ marginTop: '14px' }}>
            <SearchBox value={q} onChange={setQ} label="Cerca nella raccolta" />
          </div>
        )}
        {!n && (
          <div class="empty">
            <p>Tocca la cartella su un’idea, oppure “Aggiungi a una raccolta” nel menu di un contenuto.</p>
          </div>
        )}
        {list.ideas.length > 0 && <h2 class="section-title">Idee</h2>}
        {list.ideas.map((i) => (
          <IdeaRow key={i.id} idea={i} />
        ))}
        {list.entries.length > 0 && <h2 class="section-title">Contenuti</h2>}
        {list.entries.map((e) => (
          <MiniRow key={e.item.id} item={e.item} />
        ))}
        {n > 0 && !list.ideas.length && !list.entries.length && <p class="muted">Nessun risultato.</p>}
      </div>
    </div>
  );
}
