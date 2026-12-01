# Handicraft Performance Report

**Status:** BUILD-ONLY VERIFIED.

## Build Evidence

- Production build passes.
- 2141 modules transformed.
- Main bundle: 529.44 kB minified.
- Gift Box 3D Studio: 641.63 kB minified.
- Both exceed Vite's 500 kB chunk warning threshold.

## Findings

- The 3D studio is already route-component split, but remains a large chunk.
- Three.js and related scene code should be measured for first-load and interaction cost.
- Product assets are copied into `dist/src/assets`; verify image formats and sizes in production.
- Main bundle splitting may be improved through targeted route and dependency analysis.
- No browser Lighthouse, Core Web Vitals, or peak-load testing was performed.

## Not Modified

The 3D studio was preserved. No visual redesign or feature removal was performed.
