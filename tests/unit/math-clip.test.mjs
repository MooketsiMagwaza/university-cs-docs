import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { buildSync } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const clips = JSON.parse(readFileSync('content/figure-data/mat212-clips.json', 'utf8'));
const { outputFiles } = buildSync({
  entryPoints: ['components/visuals/math-clip.tsx'],
  bundle: true,
  write: false,
  platform: 'node',
  external: ['react'],
  jsx: 'automatic',
});
const component = {};
const { createRequire } = await import('node:module');
new Function('module', 'require', outputFiles[0].text)(component, createRequire(import.meta.url));
const render = name => renderToStaticMarkup(createElement(component.exports.MathClip, { name }));

test('unknown clips render nothing and lesson references resolve', () => {
  assert.equal(render('missing'), '');
  assert.equal(render('constructor'), '');
  const root = 'content/docs/sem4/mat212';
  for (const path of readdirSync(root, { recursive: true })) {
    if (!path.endsWith('.mdx')) continue;
    const source = readFileSync(root + '/' + path, 'utf8');
    for (const [, name] of source.matchAll(/<MathClip\s+name=["']([^"']+)["']/g)) {
      assert.ok(Object.hasOwn(clips, name), path + ' references unknown clip ' + name);
    }
  }
});

test('each silent clip has a poster and a complete text sequence before playback', () => {
  assert.ok(Object.keys(clips).length >= 17);
  for (const [name, { title, caption, steps }] of Object.entries(clips)) {
    const html = render(name);
    assert.ok(html.includes(title) && html.includes(caption));
    assert.match(html, /<video [^>]*preload="none"/);
    assert.match(html, /<video [^>]*muted=""/);
    // The page never starts a clip by itself: the script does, when it is in view and motion is welcome.
    assert.doesNotMatch(html, /\.mp4|autoplay/i);
    assert.match(html, /type="range"/);
    assert.ok(steps.length >= 3 && steps.length <= 5);
    assert.ok(existsSync('public/videos/mat212/' + name + '.mp4'));
    steps.forEach(({ alt }, index) => {
      const path = '/videos/mat212/' + name + '-' + (index + 1) + '.webp';
      assert.ok(alt && html.includes(path) && existsSync('public' + path), path);
    });
  }
});
