'use client';

import { useEffect, useId, useRef, useState } from 'react';
import clips from '@/content/figure-data/mat212-clips.json';

export function MathClip({ name, loop = true }: { name: string; loop?: boolean }) {
  if (!Object.hasOwn(clips, name)) return null;
  return <Player loop={loop && name !== "course-intro"} key={name} name={name as keyof typeof clips} />;
}

function Player({ name, loop }: { name: keyof typeof clips; loop: boolean }) {
  const { title, caption, steps } = clips[name];
  const base = `/videos/mat212/${name}`;
  const video = useRef<HTMLVideoElement>(null);
  const pendingSeek = useRef<number | null>(null);
  const id = useId();
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [position, setPosition] = useState(0);

  const stopped = useRef(false);

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const player = video.current;
    if (!player || !('IntersectionObserver' in window)) return;
    let visible = false;
    function sync() {
      if (!visible || preference.matches || stopped.current) {
        player?.pause();
      } else if (player && !player.ended) {
        if (!player.src) player.src = base + '.mp4';
        void player.play().catch(() => setPlaying(false));
      }
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.intersectionRatio >= 0.5;
      sync();
    }, { threshold: [0, 0.5] });
    observer.observe(player);
    preference.addEventListener('change', sync);
    return () => {
      observer.disconnect();
      preference.removeEventListener('change', sync);
      player.pause();
    };
  }, [base]);

  function play(replay: boolean) {
    const player = video.current;
    if (!player) return;
    if (!player.src) player.src = base + '.mp4';
    if (replay || player.ended) {
      pendingSeek.current = null;
      player.currentTime = 0;
    }
    stopped.current = !replay && !player.paused;
    if (stopped.current) player.pause();
    else void player.play().catch(error => {
      if (error.name !== 'AbortError') setFailed(true);
    });
  }

  return (
    <figure className="math-clip">
      <figcaption><strong>{title}</strong> {caption}</figcaption>
      {failed ? <p role="status">Playback failed. Follow the stills below.</p> : (
        <div className="math-clip-player">
          <video ref={video} poster={base + '-1.webp'} preload="none" muted playsInline loop={loop}
            aria-label={title} aria-describedby={id}
            onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
            onEnded={() => { stopped.current = true; setPlaying(false); }} onError={() => setFailed(true)}
            onLoadedMetadata={({ currentTarget }) => {
              if (pendingSeek.current !== null) {
                currentTarget.currentTime = pendingSeek.current * currentTarget.duration;
                pendingSeek.current = null;
              }
            }}
            onTimeUpdate={({ currentTarget }) => {
              if (currentTarget.duration) setPosition(currentTarget.currentTime / currentTarget.duration);
            }} />
          <div className="math-clip-controls">
            <button type="button" onClick={() => play(false)}>{playing ? 'Pause' : 'Play'}</button>
            <button type="button" onClick={() => play(true)}>Replay</button>
            <input type="range" min={0} max={1} step={0.01} value={position}
              aria-label="Video position" aria-valuetext={Math.round(position * 100) + '%'}
              onChange={event => {
                const player = video.current;
                if (!player) return;
                const fraction = event.target.valueAsNumber;
                setPosition(fraction);
                if (player.paused) stopped.current = true;
                if (!player.src) player.src = base + '.mp4';
                if (player.readyState) player.currentTime = fraction * player.duration;
                else {
                  if (pendingSeek.current === null) player.load();
                  pendingSeek.current = fraction;
                }
              }} />
          </div>
        </div>
      )}
      <button className="math-clip-toggle" type="button" aria-expanded={expanded || failed}
        aria-controls={id} disabled={failed} onClick={() => setExpanded(!expanded)}>
        Step by step
      </button>
      <ol id={id} data-open={expanded || failed}>
        {steps.map(({ alt }, index) => (
          <li key={alt}>
            <span aria-hidden="true">{alt}</span>
            <img loading="lazy" width="1280" height="720" src={base + '-' + (index + 1) + '.webp'} alt={alt} />
          </li>
        ))}
      </ol>
    </figure>
  );
}
