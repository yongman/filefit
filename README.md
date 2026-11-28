# FileFit

A browser-local tool for getting images under a submission size limit and organizing photos into a PDF. Processing runs entirely on the device: no account, backend, analytics, file upload, or remote image service.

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

The app uses Vite, React, TypeScript, plain CSS, Lucide icons, UPNG.js, and pdf-lib. No external fonts or CDN assets are needed. PNG optimization is split into a local Worker so it does not block the interface. The PDF tool and its styles load on their route; pdf-lib loads only when generating a PDF.

## Available tools

| Entry under `/filefit/` | Behavior |
| --- | --- |
| `/` | Single-image compression with a configurable upper limit |
| `/compress-200kb/` | Same tool with 200 KB and JPG preselected |
| `/png-to-jpg/` | Same tool with JPG preselected and background-fill disclosure |
| `/images-to-pdf/` | Multi-photo PDF with page sorting, rotation, cropping, quality and optional size limit |
| `/privacy-redact/` | Clearly labeled placeholder for the next feature |

Input supports JPG and PNG by content signature, not filename. EXIF orientations 1–8 are explicitly normalized before preview and encoding. Inputs are limited to 100 MB, 64 million pixels, and 16384 pixels per side; unsupported, damaged, or oversized files receive an actionable error.

Limits use **1 KB = 1024 B**, **1 MB = 1024 KB**. Each encoded Blob is checked against the actual byte limit. JPG uses a quality search from 35% to 96%, retaining original pixel dimensions first. PNG starts with native/lossless encoding, then reduces RGB colors as needed without changing alpha values. Tiny or truncated UPNG output falls back to a valid native Canvas result.

If the original dimensions cannot fit, the app shows the reason and original-size candidate. It computes and measures a smaller candidate, displays the exact dimension change, and requires **explicit acceptance** before enabling download. The user can also switch to JPG or raise the limit. Fit, 1:1, and 2× scrollable previews help check small text. Changing any output setting clears the previous download.

## Multi-photo PDF

Import several JPG/PNG files at once using the picker or drop zone. Invalid files are reported by name while valid files remain usable. Each normalized image becomes one page. Drag a page handle or use the accessible up/down buttons to reorder; rotate in either direction and crop the displayed top/right/bottom/left margins with live sliders. Rotating a cropped page preserves the selected content. Remove individual pages or clear the list.

Previews and exported pages use the same pixel transform. Pages match each image's aspect ratio at 96 dpi, including mixed portrait and landscape images. PDF images use JPEG at the chosen quality, with transparent areas filled white. Original cropped dimensions are retained unless the user explicitly enables a maximum long edge. Preview captions show the actual output dimensions.

An optional total size cap offers 500 KB, 1 MB, 5 MB, and custom values up to 100 MB with the same binary units as image compression. The app measures the **finished PDF Blob**, including PDF overhead. Oversized files cannot be downloaded. Recovery controls lower quality and regenerate, explicitly allow smaller dimensions and regenerate, or return to the page list to remove pages. All edits and settings changes invalidate the previous output.

Import and encoding run one page at a time. A document is limited to 50 pages and 64 million source pixels in total to bound memory use. Per-file import limits above also apply. Temporary canvases are released after encoding, source and preview canvases on removal/unmount, and download URLs on replacement/unmount. Generation is cancellable; cancelled results cannot replace a newer document.

## Architecture and extension points

- `src/lib/exif.ts`: bounded EXIF parsing, decoder normalization, and orientation transforms.
- `src/lib/image.ts`: local decoding, file validation, normalized Canvas and preview.
- `src/lib/compression.ts`: encoder-independent quality search, limit enforcement, and resize proposals.
- `src/lib/browser-compression.ts`: Canvas encoding and Worker lifecycle/cancellation.
- `src/workers/png.worker.ts`: PNG lossless optimization and RGB quantization.
- `src/features/compress/`: shared compression UI for all three entry routes.
- `src/features/pdf/`: independently lazy-loaded PDF UI, immutable page edits, shared preview/export rasterizer, and on-demand PDF assembly.
- `src/features/redact/RedactPage.tsx`: independently lazy-loaded slot for the upcoming redaction tool.
- `src/routes.ts`: base-aware route registry.

Object URLs are revoked after use and on unmount; decoded bitmaps, temporary canvases, and Workers are released. Files and settings are not persisted. Static application code is fetched from the site; imported images, filenames, and pixel data are not sent over the network.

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
