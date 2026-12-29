'use client';

import { useEffect, useRef, useState } from 'react';
import { useTheme } from 'next-themes';
import clips from '@/content/figure-data/mat212-clips.json';

type Name = keyof typeof clips;

/** A silent animation. Short clips loop while they are in view, like a GIF; the course intro waits for its play button. */
export function MathClip({ name }: { name: string }) {
  if (!Object.hasOwn(clips, name)) return null;
  return <Clip key={name} name={name as Name} />;
}

function Clip({ name }: { name: Name }) {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [failed, setFailed] = useState(false);
  const { title, caption, steps } = clips[name];
  // The server does not know the theme, so the frame stays empty until the page has loaded.
  useEffect(() => setMounted(true), []);
  const theme = mounted && resolvedTheme === 'dark' ? 'dark' : 'light';
  const base = `/videos/mat212/${theme}/${name}`;

  return (
    <figure className="math-clip" data-failed={failed}>
      <figcaption><strong>{title}</strong> {caption}</figcaption>
      {!failed && (mounted
        ? <Player key={base} base={base} title={title} intro={name === 'course-intro'} onFail={() => setFailed(true)} />
        : <div className="math-clip-player" />)}
      <ol>
        {steps.map(({ alt }, index) => (
          <li key={alt}>
            <span aria-hidden="true">{alt}</span>
            <img loading="lazy" width="960" height="540" src={`${base}-${index + 1}.webp`} alt={alt} />
          </li>
        ))}
      </ol>
    </figure>
  );
}

function Player({ base, title, intro, onFail }: { base: string; title: string; intro: boolean; onFail: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  // Held: the reader has to press play. The intro starts that way, and so does every clip when motion is unwelcome.
  const [held, setHeld] = useState(intro);

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const hold = () => { if (preference.matches) setHeld(true); };
    hold();
    preference.addEventListener('change', hold);
    return () => preference.removeEventListener('change', hold);
  }, []);

  useEffect(() => {
    const player = video.current;
    if (!player) return;
    if (held) {
      player.pause();
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.intersectionRatio < 0.5) {
        player.pause();
        return;
      }
      if (!player.src) player.src = base + '.mp4';
      player.play().catch((error) => {
        // The browser refused to start it by itself, for example in a power-saving mode.
        if (error.name === 'NotAllowedError') setHeld(true);
      });
    }, { threshold: [0, 0.5] });
    observer.observe(player);
    return () => observer.disconnect();
  }, [base, held]);

  return (
    <button type="button" className="math-clip-player" onClick={() => setHeld(!held)}
      aria-label={`${held ? 'Play' : 'Pause'} animation: ${title}`}>
      <video ref={video} poster={base + '-1.webp'} preload="none" muted playsInline loop={!intro}
        onEnded={() => setHeld(true)} onError={onFail} />
      {held && (
        <span className="math-clip-play" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="28" height="28"><path d="M8 5.5v13l11-6.5z" fill="currentColor" /></svg>
        </span>
      )}
    </button>
  );
}
