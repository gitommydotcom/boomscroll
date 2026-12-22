import { useEffect } from 'preact/hooks';
import { cycleRate, pauseSpeech, resumeSpeech, skipTrack, stopSpeech, usePlayer } from '../lib/speech';
import { stopVideo } from '../lib/ui';
import { useAppState } from '../lib/store';
import { IconClose, IconPause, IconPlayFill, IconSkip } from './icons';

/** Il lettore, sopra la barra di navigazione: resta mentre giri per l'app. */
export function MiniPlayer() {
  const p = usePlayer();
  const s = useAppState();
  const playing = !!p?.playing;
  useEffect(() => {
    // Una cosa sola alla volta: se parte la voce si ferma il video.
    if (playing) stopVideo();
  }, [playing]);
  if (!p) return null;
  return (
    <div class="player" role="region" aria-label="Ascolto">
      <span class="player-text">
        <b>{p.tracks[p.index].title}</b>
        <span>
          {p.tracks.length > 1 ? `${p.index + 1} di ${p.tracks.length} · ` : ''}
          {p.name}
        </span>
      </span>
      <button class="player-rate" onClick={cycleRate} aria-label={`Velocità ${s.settings.voiceRate}`}>
        {String(s.settings.voiceRate).replace('.', ',')}×
      </button>
      <button class="icon-btn" onClick={playing ? pauseSpeech : resumeSpeech} aria-label={playing ? 'Pausa' : 'Riprendi'}>
        {playing ? <IconPause size={22} /> : <IconPlayFill size={22} />}
      </button>
      {p.tracks.length > 1 && (
        <button class="icon-btn" onClick={() => skipTrack(1)} aria-label="Avanti">
          <IconSkip size={20} />
        </button>
      )}
      <button class="icon-btn" onClick={stopSpeech} aria-label="Chiudi l’ascolto">
        <IconClose size={19} />
      </button>
    </div>
  );
}
