import { useEffect, useRef, useState } from 'react';
import { Headphones, Pause, Play, RotateCcw } from 'lucide-react';
import { classroomApi } from '../../services/classroom';
import { Button } from '../ui/Button';

function timeLabel(seconds: number) {
  const whole = Math.floor(seconds);
  return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0');
}

export function RecordingPlayer({ source, maxPlays, allowSeeking, allowRateChange = false }: {
  source: File | string;
  maxPlays: number | null;
  allowSeeking: boolean;
  allowRateChange?: boolean;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const lastTime = useRef(0);
  const playPending = useRef<symbol>();
  const [url, setUrl] = useState('');
  const [duration, setDuration] = useState(0);
  const [time, setTime] = useState(0);
  const [used, setUsed] = useState(0);
  const [started, setStarted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [rate, setRate] = useState(1);
  const exhausted = maxPlays !== null && used >= maxPlays && !started;

  useEffect(() => {
    const controller = new AbortController();
    const media = audio.current;
    let objectUrl = '';
    lastTime.current = 0;
    playPending.current = undefined;
    setUrl('');
    setDuration(0);
    setTime(0);
    setUsed(0);
    setStarted(false);
    setPlaying(false);
    setReady(false);
    setError('');
    const data = typeof source === 'string' ? classroomApi.getAudio(source, controller.signal) : Promise.resolve(source);
    data.then(blob => {
      if (controller.signal.aborted) return;
      objectUrl = URL.createObjectURL(blob);
      setUrl(objectUrl);
    }).catch(() => {
      if (!controller.signal.aborted) setError('We couldn’t load this recording.');
    });
    return () => {
      controller.abort();
      playPending.current = undefined;
      media?.pause();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [source, retry]);

  useEffect(() => {
    if (audio.current) audio.current.playbackRate = allowRateChange ? rate : 1;
  }, [url, allowRateChange, rate]);

  async function togglePlayback() {
    const media = audio.current;
    if (!media || !ready || exhausted || playPending.current) return;
    if (!media.paused && !media.ended) {
      media.pause();
      return;
    }
    if (!started && (media.ended || !allowSeeking)) {
      lastTime.current = 0;
      media.currentTime = 0;
    }
    const request = Symbol();
    playPending.current = request;
    setError('');
    try {
      await media.play();
      if (playPending.current !== request) return;
      if (!started) {
        setStarted(true);
        setUsed(count => count + 1);
      }
    } catch {
      if (playPending.current === request) setError('Playback couldn’t start. Try playing the recording again.');
    } finally {
      if (playPending.current === request) playPending.current = undefined;
    }
  }

  const title = playing ? 'Playing recording' : started ? 'Recording paused' :
    exhausted ? 'No plays left' : ready ? 'Ready to listen' : error ? 'Recording unavailable' : 'Loading recording…';
  const playLabel = playing ? 'Pause audio' : started ? 'Resume audio' : used ? 'Replay audio' : 'Play audio';

  return (
    <section className="card p-4 space-y-3" aria-label="Audio recording">
      <audio ref={audio} src={url || undefined} preload="metadata"
        onLoadedMetadata={event => {
          setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0);
          setReady(true);
        }}
        onDurationChange={event => {
          if (Number.isFinite(event.currentTarget.duration)) setDuration(event.currentTarget.duration);
        }}
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onEnded={() => { setStarted(false); setPlaying(false); }}
        onTimeUpdate={event => {
          const media = event.currentTarget;
          if (!media.seeking) {
            lastTime.current = media.currentTime;
            setTime(media.currentTime);
          }
        }}
        onSeeking={event => {
          const media = event.currentTarget;
          if ((!allowSeeking || exhausted) && Math.abs(media.currentTime - lastTime.current) > 0.15) {
            media.currentTime = lastTime.current;
          }
        }}
        onError={() => {
          if (url) {
            setReady(false);
            setError('This browser couldn’t play the recording.');
          }
        }} />
      <div className="flex items-center gap-3">
        <span className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0"
          style={{ background: 'var(--accent-tint)', color: 'var(--accent)' }} aria-hidden="true">
          <Headphones size={20} />
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-primary" role="status">{title}</p>
          <p className="text-xs text-muted">{maxPlays === null ? 'Unlimited plays' : `${used} / ${maxPlays} plays used`}</p>
        </div>
        <Button size="sm" aria-label={playLabel} disabled={!ready || exhausted} onClick={() => void togglePlayback()}>
          {playing ? <Pause size={15} /> : used && !started ? <RotateCcw size={15} /> : <Play size={15} />}
          {playing ? 'Pause' : started ? 'Resume' : used ? 'Replay' : 'Play'}
        </Button>
      </div>
      <div className="flex items-center gap-3 text-xs text-muted tabular-nums">
        <span>{timeLabel(time)}</span>
        {allowSeeking ? (
          <input type="range" className="flex-1 min-w-0 accent-[var(--accent)]" min={0} max={duration || 1} step={0.1}
            value={Math.min(time, duration)} disabled={!duration || exhausted} aria-label="Seek in recording"
            aria-valuetext={timeLabel(time) + ' of ' + timeLabel(duration)} onChange={event => {
              const media = audio.current;
              if (media && !exhausted) {
                media.currentTime = Number(event.target.value);
                setTime(media.currentTime);
              }
            }} />
        ) : (
          <progress className="flex-1 min-w-0 h-1.5 accent-[var(--accent)]"
            aria-label="Recording progress" max={duration || 1} value={Math.min(time, duration)} />
        )}
        <span>{duration ? timeLabel(duration) : '–:––'}</span>
      </div>
      <div className="flex items-center justify-between flex-wrap gap-2">
        {!allowSeeking && <span className="text-xs text-muted">Seeking disabled</span>}
        {allowRateChange && (
          <label className="text-xs text-muted flex items-center gap-2">
            Speed
            <select className="ios-input text-xs px-2 py-1" value={rate} onChange={event => setRate(Number(event.target.value))}>
              <option value={0.75}>0.75×</option>
              <option value={0.9}>0.9×</option>
              <option value={1}>1×</option>
            </select>
          </label>
        )}
      </div>
      {error && (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-xs text-danger" role="alert">{error}</p>
          {!url && <Button size="sm" variant="ghost" onClick={() => setRetry(value => value + 1)}>Retry</Button>}
        </div>
      )}
    </section>
  );
}
