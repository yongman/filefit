# FileFit

A browser-local tool for getting images under a submission size limit, organizing photos into a PDF, and redacting screenshot privacy. Processing runs entirely on the device: no account, backend, analytics, file upload, or remote image service.

## Development

Use Node.js 22.12+ (Node 24 is used in CI).

```sh
npm ci
npm run dev
```

Open `http://127.0.0.1:5173/filefit/`.

```sh
npm run check                 # TypeScript, ESLint, Vitest, production build
npx playwright install chromium
npm run test:browser          # Real encoders, downloads, pixels, routing, privacy
```

The app uses Vite, React, TypeScript, plain CSS, Lucide icons, UPNG.js, pdf-lib, and Tesseract.js. No external fonts or CDN assets are needed. PNG optimization is split into a local Worker so it does not block the interface. The PDF and redaction tools load on their routes; pdf-lib loads only when generating a PDF, and OCR code/models only after the user requests recognition.

## Available tools

| Entry under `/filefit/` | Behavior |
| --- | --- |
| `/` | Single-image compression with a configurable upper limit |
| `/compress-200kb/` | Same tool with 200 KB and JPG preselected |
| `/png-to-jpg/` | Same tool with JPG preselected and background-fill disclosure |
| `/images-to-pdf/` | Multi-photo PDF with page sorting, rotation, cropping, quality and optional size limit |
| `/privacy-redact/` | Manual screenshot masking, optional on-device phone/email OCR, flattened PNG/JPG export |

Input supports JPG and PNG by content signature, not filename. EXIF orientations 1–8 are explicitly normalized before preview and encoding. Inputs are limited to 100 MB, 64 million pixels, and 16384 pixels per side; unsupported, damaged, or oversized files receive an actionable error.

Limits use **1 KB = 1024 B**, **1 MB = 1024 KB**. Each encoded Blob is checked against the actual byte limit. JPG uses a quality search from 35% to 96%, retaining original pixel dimensions first. PNG starts with native/lossless encoding, then reduces RGB colors as needed without changing alpha values. Tiny or truncated UPNG output falls back to a valid native Canvas result.

If the original dimensions cannot fit, the app shows the reason and original-size candidate. It computes and measures a smaller candidate, displays the exact dimension change, and requires **explicit acceptance** before enabling download. The user can also switch to JPG or raise the limit. Fit, 1:1, and 2× scrollable previews help check small text. Changing any output setting clears the previous download.

## Multi-photo PDF

Import several JPG/PNG files at once using the picker or drop zone. Invalid files are reported by name while valid files remain usable. Each normalized image becomes one page. Drag a page handle or use the accessible up/down buttons to reorder; rotate in either direction and crop the displayed top/right/bottom/left margins with live sliders. Rotating a cropped page preserves the selected content. Remove individual pages or clear the list.

Previews and exported pages use the same pixel transform. Pages match each image's aspect ratio at 96 dpi, including mixed portrait and landscape images. PDF images use JPEG at the chosen quality, with transparent areas filled white. Original cropped dimensions are retained unless the user explicitly enables a maximum long edge. Preview captions show the actual output dimensions.

An optional total size cap offers 500 KB, 1 MB, 5 MB, and custom values up to 100 MB with the same binary units as image compression. The app measures the **finished PDF Blob**, including PDF overhead. Oversized files cannot be downloaded. Recovery controls lower quality and regenerate, explicitly allow smaller dimensions and regenerate, or return to the page list to remove pages. All edits and settings changes invalidate the previous output.

Import and encoding run one page at a time. A document is limited to 50 pages and 64 million source pixels in total to bound memory use. Per-file import limits above also apply. Temporary canvases are released after encoding, source and preview canvases on removal/unmount, and download URLs on replacement/unmount. Generation is cancellable; cancelled results cannot replace a newer document.

## Screenshot privacy redaction

Paste a clipboard image with Ctrl+V / Cmd+V, drop a JPG/PNG, or use the file picker. Manual masking is available immediately without OCR, connectivity, or model initialization. Draw a rectangle, drag to move, resize with corner handles, or add a centered region and edit pixel coordinates. Arrow keys move a focused rectangle (Shift moves 10 px); Delete removes it. Each region can be enabled, disabled, styled, or deleted independently. Clear all regions or replace the screenshot to start again. Failed replacements preserve the previous screenshot and masks and identify the retained image.

Solid opaque blocks are the default and recommended for sensitive text. Coarse pixelation is also available, but can retain recognizable shapes. The page always warns that automatic recognition may miss information and requires manual checking before export. Order numbers currently require manual marking; automatic rules are explicitly limited to likely phone numbers and email addresses.

The optional recognition button starts a dedicated Worker with Tesseract.js 7, using English and Simplified Chinese models. The worker, all LSTM WASM variants, and both compressed models are copied from pinned npm packages to generated `public/ocr/` by `predev` / `prebuild` and deployed with the site (about 24 MB of static assets; only the required variant is fetched). They are fetched as same-origin static GETs only after recognition is requested, never from a CDN. Image pixels go to the local Worker via `postMessage`, not a network request. OCR text stays inside the worker; only category/geometry returns to the editor. Model caching through IndexedDB is disabled. The older packaged Chinese model emits known warnings about obsolete optional parameters during initialization; these do not prevent recognition and are explicitly accounted for in browser tests.

OCR uses white-backed input at up to a 2400 px long edge and scales boxes back to source coordinates, with outward padding. Matches spanning several OCR words cover the complete word bounds. Recognition preserves manual edits made while it runs. It is cancellable and has a 90-second timeout; failures, unavailable models, or offline use leave manual editing and export available. Cancelling, replacing the image, or unmounting terminates the owned OCR worker and its nested Tesseract worker. OCR is assistance, not a guarantee: blur, small text, unusual phone formats, and OCR errors can cause missed or false matches.

Export rasterizes enabled masks into a **fresh Canvas at original dimensions**, encodes PNG or JPG, and removes optional output container metadata. PNG keeps only IHDR/PLTE/tRNS/IDAT/IEND chunks; JPG drops application headers and comments, and both formats discard trailing bytes. Source EXIF, PNG text, thumbnails, original image bytes, OCR text, and editor geometry are never embedded. PNG retains transparency outside masks; JPG fills it white. Reopening the image cannot remove the masks as layers. All mask/format edits invalidate the old download; a final decoded-image preview helps users check the actual result.

Tests use a real native Canvas in Vitest for pixel coverage, clipping, pixelation, alpha, encoder round trips, and metadata stripping. Chromium tests also reimport exported files, exercise real OCR/WASM and graceful degradation, and audit all requests (including nested worker requests) for same-origin GETs without user data.

## Architecture and extension points

- `src/lib/exif.ts`: bounded EXIF parsing, decoder normalization, and orientation transforms.
- `src/lib/image.ts`: local decoding, file validation, normalized Canvas and preview.
- `src/lib/compression.ts`: encoder-independent quality search, limit enforcement, and resize proposals.
- `src/lib/browser-compression.ts`: Canvas encoding and Worker lifecycle/cancellation.
- `src/workers/png.worker.ts`: PNG lossless optimization and RGB quantization.
- `src/features/compress/`: shared compression UI for all three entry routes.
- `src/features/pdf/`: independently lazy-loaded PDF UI, immutable page edits, shared preview/export rasterizer, and on-demand PDF assembly.
- `src/features/redact/`: lazy-loaded redaction editor, immutable geometry, extensible sensitive-text matchers, owned OCR workers, pixel rasterizer, and metadata allowlist.
- `scripts/ocr-assets.mjs`: reproducible same-origin OCR asset preparation from locked npm dependencies.
- `src/routes.ts`: base-aware route registry.

Object URLs are revoked after use and on unmount; decoded bitmaps, temporary canvases, and Workers are released. Files and tool settings are not persisted. Only an explicitly selected interface language is saved locally. Static application code is fetched from the site; imported images, filenames, and pixel data are not sent over the network.

## Interface languages

All five entry routes default to English, including in a Chinese browser. The header's keyboard-accessible **English / 中文** buttons switch immediately to English or Simplified Chinese. An explicit selection is stored under `filefit.language.v1` in `localStorage`, so it survives navigation, refreshes, and subsequent visits. Invalid or unreadable preferences fall back to English. When storage is blocked or full, switching still works for the current page.

`src/i18n/catalog.ts` is the shared typed catalog: original Simplified Chinese text is the message key, with a required English translation and named `{parameters}`. Use `useI18n().t(key, values)` for current UI text. Store `Message` descriptors for errors, progress, and results, then render them with `text(message)`; do not store already translated strings or add a language dependency to image/worker cleanup effects. `UserError` carries known validation messages; unexpected browser/library failures use a translated recovery message. Interface switching updates the document language, route title, metadata description, and accessibility labels without remounting tools or releasing their images, edits, previews, or generated downloads.

The existing detailed browser regressions explicitly select Chinese and retain all pixel, EXIF, PDF, OCR, metadata, and network assertions. `tests/browser/language.spec.ts` adds clean English visits with Chinese browser preferences, every direct entry, both switch directions, persistence, invalid/blocked storage, translated dynamic states, and preservation of work during PDF/OCR operations. It checks widths of 1440, 390, and 320 CSS pixels and decoded exports. The automated browser target is Chromium; Firefox, WebKit/Safari, physical mobile devices, and assistive-technology sessions are not covered. The Browser plugin is unavailable in the development runtime; validation uses the repository's Playwright workflow.

## GitHub Pages and release

`npm run build` sets Vite's base to `/filefit/` and creates a real `index.html` in each tool directory, plus `404.html` and `.nojekyll`. Known tool URLs support direct navigation and refresh; the hosting server may canonicalize a directory URL by appending `/`.

The repository's Pages publishing source must be **GitHub Actions**. `.github/workflows/ci.yml` checks PRs and pushes to `main`, including Chromium browser tests. `.github/workflows/cd.yml` builds, validates, and deploys on pushes to `main`, `v*.*.*` tags, or manual dispatch.

Before pushing a `v*.*.*` release tag, check the `github-pages` environment's deployment policies.
Keep selected branches and tags enabled, with both `main` (type: branch) and `v*.*.*` (type: tag).
Confirm both rules are present so the release tag can deploy to Pages.

For a release, the tag must exactly match `package.json`:

```sh
git tag -a v0.1.0 -m "Release v0.1.0"
git push origin v0.1.0
```

Tag builds upload `filefit-0.1.0-web.tar.gz` and `filefit-0.1.0-web.tar.gz.sha256` as a workflow artifact. A separate release job downloads the archive, verifies its SHA-256 checksum, and creates or updates the GitHub Release. The checksum includes the archive filename and can also be verified using `sha256sum -c`. Re-running a release updates the two assets.

The Pages environment must allow the desired branch/tag to deploy; any custom domain belongs in the repository's Pages settings. This feature PR supplies the workflows but does not publish a release tag.
