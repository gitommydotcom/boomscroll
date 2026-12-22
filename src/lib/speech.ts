/**
 * Ascolto: la voce è quella del telefono (sintesi vocale del browser), senza servizi esterni.
 * Le frasi si leggono una alla volta: alcune versioni di Chrome si fermano sui testi lunghi.
 */
import { useEffect, useState } from 'preact/hooks';
import type { Item } from '../../shared/types';
import { itemTitle } from './ideas';
import { getState, updateSettings, type SavedIdea } from './store';

export interface Track {
  title: string;
  text: string;
}

interface Player {
  name: string;
  tracks: Track[];
  index: number;
  playing: boolean;
}

export const canSpeak = () => typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined';

let player: Player | null = null;
/** Frasi del brano in corso e quella da leggere. */
let chunks: string[] = [];
let at = 0;
/** Cambia a ogni avvio o pausa: gli eventi delle frasi interrotte si ignorano. */
let run = 0;
let lock: { release(): Promise<void> } | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Frasi di lunghezza adatta alla voce. */
export function sentences(text: string, max = 220): string[] {
  const out: string[] = [];
  for (const s of text.replace(/\s+/g, ' ').match(/[^.!?…]+[.!?…]*["”»)]*\s*|[.!?…]+/g) ?? []) {
    let rest = s.trim();
    while (rest.length > max) {
      const cut = rest.lastIndexOf(',', max) > max / 3 ? rest.lastIndexOf(',', max) + 1 : rest.lastIndexOf(' ', max);
      const pos = cut > 0 ? cut : max;
      out.push(rest.slice(0, pos).trim());
      rest = rest.slice(pos).trim();
    }
    if (!/[\p{L}\p{N}]/u.test(rest)) continue;
    // "3.5" o "Dott. Rossi": un pezzetto si attacca alla frase precedente.
    if (rest.length < 8 && out.length && out[out.length - 1].length + rest.length < max) out[out.length - 1] += ` ${rest}`;
    else out.push(rest);
  }
  return out;
}

/** La migliore voce italiana disponibile. */
function voice(): SpeechSynthesisVoice | undefined {
  const it = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('it'));
  const score = (v: SpeechSynthesisVoice) => (/premium|enhanced|natural|migliorat|siri/i.test(v.name) ? 4 : 0) + (/google/i.test(v.name) ? 2 : 0) + (/eloquence|compact/i.test(v.voiceURI) ? -2 : 0) + (v.default ? 1 : 0);
  return it.sort((a, b) => score(b) - score(a))[0];
}

async function keepAwake(on: boolean) {
  // Con lo schermo spento la voce del telefono di solito si ferma: finché legge, resta acceso.
  try {
    if (on && !lock) lock = (await (navigator as unknown as { wakeLock?: { request(t: 'screen'): Promise<typeof lock> } }).wakeLock?.request('screen')) ?? null;
    else if (!on && lock) {
      const l = lock;
      lock = null;
      await l.release();
    }
  } catch {
    // non disponibile: la lettura funziona lo stesso
  }
}

function speakNext(token: number) {
  if (!player || token !== run || !player.playing) return;
  if (at >= chunks.length) {
    if (player.index + 1 >= player.tracks.length) return stopSpeech();
    load(player.index + 1);
    emit();
  }
  const u = new SpeechSynthesisUtterance(chunks[at]);
  u.lang = 'it-IT';
  const v = voice();
  if (v) u.voice = v;
  u.rate = getState().settings.voiceRate;
  u.onend = () => {
    if (token !== run) return;
    at++;
    speakNext(token);
  };
  u.onerror = (e) => {
    if (token !== run || e.error === 'interrupted' || e.error === 'canceled') return;
    pauseSpeech();
  };
  speechSynthesis.speak(u);
}

function load(index: number) {
  if (!player) return;
  const t = player.tracks[index];
  player = { ...player, index };
  chunks = sentences(/[.!?…]$/.test(t.title) ? `${t.title} ${t.text}` : `${t.title}. ${t.text}`);
  at = 0;
}

function start() {
  if (!player) return;
  speechSynthesis.cancel();
  player = { ...player, playing: true };
  const token = ++run;
  keepAwake(true);
  speakNext(token);
  emit();
}

export function listen(name: string, tracks: Track[]) {
  if (!canSpeak() || !tracks.length) return;
  player = { name, tracks, index: 0, playing: true };
  load(0);
  start();
}

export function pauseSpeech() {
  if (!player) return;
  run++;
  speechSynthesis.cancel();
  player = { ...player, playing: false };
  keepAwake(false);
  emit();
}

/** Riprende dalla frase in cui si era fermata. */
export const resumeSpeech = () => start();

export function skipTrack(delta: 1 | -1) {
  if (!player) return;
  const next = player.index + delta;
  if (next >= player.tracks.length) return stopSpeech();
  const playing = player.playing;
  load(Math.max(0, next));
  if (playing) start();
  else emit();
}

export function stopSpeech() {
  run++;
  player = null;
  speechSynthesis.cancel();
  keepAwake(false);
  emit();
}

export const RATES = [0.9, 1, 1.15, 1.3, 1.5];
export function cycleRate() {
  const cur = RATES.indexOf(getState().settings.voiceRate);
  updateSettings({ voiceRate: RATES[(cur + 1) % RATES.length] });
  // La velocità vale dalla frase in corso.
  if (player?.playing) start();
}

export function usePlayer(): Player | null {
  const [, tick] = useState(0);
  useEffect(() => {
    const f = () => tick((x) => x + 1);
    listeners.add(f);
    return () => {
      listeners.delete(f);
    };
  }, []);
  return player;
}

/* ── Che cosa leggere ───────────────────────────────────────────────────── */

const SPOKEN = new Set(['article', 'paper', 'video', 'artwork', 'image', 'event']);

export const itemTracks = (items: Item[]): Track[] =>
  items.filter((i) => SPOKEN.has(i.kind) && !i.short && (i.ai || i.lang.startsWith('it'))).map((i) => ({ title: itemTitle(i), text: `${i.summary} Da ${i.sourceName}.` }));

export const ideaTracks = (ideas: Pick<SavedIdea, 'title' | 'text'>[]): Track[] => ideas.map((i) => ({ title: i.title, text: i.text }));
