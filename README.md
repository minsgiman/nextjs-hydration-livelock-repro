# Next.js App Router × Chrome LowPriorityAsyncScriptExecution reproduction

Demonstrates how Chrome's `LowPriorityAsyncScriptExecution` intervention (enabled by
default on desktop since M139, ~Aug 2025) delays the **evaluation** of Next.js App Router
chunk `<script>` tags, because Next emits them as parser-inserted async scripts **without
`fetchpriority`** and provides no config to set it.

In production this happens when `assetPrefix` serves `_next/static` from a CDN on a
**different registrable domain (cross-site)** — the intervention posts the script
evaluation task to a best-effort queue with a 1-second fallback timer
(`third_party/blink/renderer/core/script/script_runner.cc`,
`PostTaskWithLowPriorityUntilTimeout`). On pages that keep the main thread busy during
startup (large bundles, hydration), chunk evaluation is starved until the 1s timer fires.
Combined with React streaming hydration waiting on those exact chunks, we measured
~30,000 React commits / ~1s render storms on production pages (see the linked issue).

This repo is self-contained: instead of setting up a cross-site CDN, it forces the
intervention onto same-origin scripts with a Chrome flag.

## Setup

```bash
npm install
npm run build
npm run start   # http://localhost:3000
```

## Reproduce

1. Launch Chrome with the intervention forced onto same-origin scripts
   (this is exactly what cross-site CDN users get by default):

   ```bash
   # macOS
   open -na "Google Chrome" --args \
     --user-data-dir=/tmp/chrome-repro \
     --enable-features="LowPriorityAsyncScriptExecution:low_pri_async_exec_cross_site_only/false"
   ```

2. Open DevTools → Performance, set **CPU: 6× slowdown** (approximates the parse/hydration
   cost of a production-sized bundle on mid-range hardware).

3. Cold-navigate: `about:blank` → `http://localhost:3000/`.

4. Measure in the console:

   ```js
   const nav = performance.getEntriesByType('navigation')[0];
   nav.loadEventStart - nav.domContentLoadedEventEnd; // DCL→load
   ```

## Control

Repeat with the intervention disabled:

```bash
open -na "Google Chrome" --args \
  --user-data-dir=/tmp/chrome-control \
  --disable-features=LowPriorityAsyncScriptExecution
```

## Results (measured on this repo)

| Chrome flags | DCL→load (CPU 6×) |
| --- | --- |
| intervention forced on | **~119 ms** |
| intervention disabled | ~4 ms |

The gap is entirely chunk-**evaluation** delay (downloads are same-origin and instant).
With production-sized bundles the delay reaches the full 1s fallback timer, and the React
hydration render storm amplifies it (~30k commits) — traces and A/B data in the issue.

## The fix that works (and why it needs framework support)

Chrome excludes scripts with `fetchpriority="high"` from the intervention
(`opt_out_high_fetch_priority_hint` defaults to `true`). But the chunk `<script>` tags are
parser-inserted — their fetch (and priority capture) happens during HTML parsing, so
**no client-side JS can add the attribute in time**, and Next.js has no config for it
(only `crossOrigin` is plumbed through). We currently rewrite the HTML in a custom server
to inject the attribute, which resolves the issue but is a heavy workaround for one
attribute.
