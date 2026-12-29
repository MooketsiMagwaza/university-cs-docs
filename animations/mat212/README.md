# MAT212 moving figures

Use Python 3.13 with the packages in requirements.txt. The host needs Noto Sans, Noto Sans Math, ffmpeg with libx264 and ffprobe. Run from the repository root. Set CLIP_THEME to `light` (the default) or `dark`, and render both. Set CLIP_MEDIA to a temporary directory outside the checkout for intermediate files.

```sh
python -B animations/mat212/check.py
python -B animations/mat212/render.py --draft
python -B animations/mat212/render.py
python -B animations/mat212/check.py --media
node --test tests/unit/math-clip.test.mjs
npm run types:check
```

Pass one or more clip names after either render command to rebuild just those clips. The renderer runs up to six scenes at once. Inspect each draft sheet and the motion between holds before rendering at full resolution. The scene receives the shot index and an eased fraction of the move. The camera draws the frame directly, so the script controls the pause length and captures the still at the exact end of the move.

The final pass writes silent MP4s and numbered WebP images under public/videos/mat212/light and public/videos/mat212/dark. The first still doubles as the poster. Keep the last three to five holds in sync with the ordered descriptions in content/figure-data/mat212-clips.json. The media check reports duration and compressed bytes for each file. The colours come from app/styles/tokens.css; change them in both places. The player follows the site theme. Short clips loop by themselves while they are in view, and a click pauses them. The intro waits for its play button. Check the stills with reduced motion, print preview and a blocked video request.
