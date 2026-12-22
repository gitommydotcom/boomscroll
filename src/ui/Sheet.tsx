import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { IconClose } from './icons';

interface Layer {
  close: () => void;
  popped: boolean;
}

/** Fogli aperti, dal più in basso: "indietro" ed Esc chiudono solo quello in cima. */
const layers: Layer[] = [];
/** Passi indietro fatti da noi (chiusura con un tocco): non devono chiudere altri fogli. */
let ignore = 0;
if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    if (ignore) {
      ignore--;
      return;
    }
    const top = layers.pop();
    if (!top) return;
    top.popped = true;
    top.close();
  });
  window.addEventListener('keydown', (e) => e.key === 'Escape' && layers.at(-1)?.close());
}

/**
 * Foglio che sale dal basso. Il tasto "indietro" del telefono lo chiude,
 * invece di uscire dalla pagina.
 */
export function Sheet({
  title,
  onClose,
  children,
  full,
}: {
  title?: string;
  onClose: () => void;
  children: ComponentChildren;
  full?: boolean;
}) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const layer: Layer = { close: () => closeRef.current(), popped: false };
    layers.push(layer);
    history.pushState({ sheet: true }, '');
    // Se il foglio ha già dato il fuoco a un campo di testo, non glielo togliamo.
    if (!ref.current?.contains(document.activeElement)) ref.current?.focus();
    return () => {
      if (layer.popped) return;
      const i = layers.indexOf(layer);
      if (i >= 0) layers.splice(i, 1);
      if (history.state?.sheet) {
        ignore++;
        history.back();
      }
    };
  }, []);

  return (
    <>
      <div class="sheet-backdrop" onClick={onClose} />
      <div class={`sheet${full ? ' full' : ''}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
        {!full && <div class="sheet-grip" />}
        <div class="sheet-head">
          <strong>{title}</strong>
          <button class="icon-btn" onClick={onClose} aria-label="Chiudi">
            <IconClose />
          </button>
        </div>
        {children}
      </div>
    </>
  );
}
