# Living ASCII Portrait — True-Color Edition

**Live Demo (GitHub Pages):** https://rishisharma029.github.io/living-ascii-portrait-color/

An interactive, full-viewport HTML5 `<canvas>` ASCII portrait renderer that preserves full RGB photographic color, golden-hour warmth, and living depth against a pure `#000000` canvas.

---

## Highlights

- **True-Color Photographic ASCII**: Maps pixel luminance to the 23-step density ramp `` .,:;irsXA253hMHGS#9B&@ `` while scaling original RGB ratios with proportional highlight shoulder rolloff — keeping rose-gold skin tones, red bangles, floral fabric, and hair highlights faithful without hue clipping.
- **Zero-Allocation Render Loop**: Pre-caches quantized 6-bit-per-channel RGB CSS strings in a 262,144-entry `COLOR_CACHE` LUT (`script.js`) for smooth HiDPI (`devicePixelRatio` up to `3×`) animation frames.
- **Exact Aspect-Ratio Compensation**: Dynamically measures actual rendered monospace advance width (`measureFontRatio`) paired with `1.02` line height scaling so facial proportions stay natural across platforms and zoom levels.
- **Multi-Layered Living Atmosphere**:
  - **Cascading Reveal (`2.8s`)**: Sweeps smoothly top-to-bottom across organically staggered columns with a subtle luminous crest.
  - **Organic Living Shimmer**: Continuous dual-wave luminance breathing with subtle `±1` character shifts.
  - **Photo-Tinted Aura & Phosphor Bloom**: Propagates silhouette edge distance and nearest-pixel color outward into drifting mist glyphs (`.,:·'\``), paired with a blurred `lighter` optical bloom buffer, Sobel-edge rim lighting, subtle mouse-driven parallax, and floating ambient motes.
- **Zero-Chrome Viewport**: Opens 100% clean for screen recording; pressing `H` (or moving the cursor to reveal the top-right toggle pill) opens a sleek tuning drawer in real time.

---

## Controls & Shortcuts

| Input | Action |
| :--- | :--- |
| **`H`** / Top-right pill / **`Esc`** | Toggle / close the hidden Tuning Panel |
| **Scroll Wheel** | Smooth cursor-anchored zoom (`0.5×` – `6.0×`) |
| **Double-Click** | Toggle between `2.4×` close-up inspect and full fit view |
| **`+`** / **`-`** | Step zoom in / out around viewport center |
| **`0`** | Reset zoom and pan to default framing |
| **Click + Drag** | Pan smoothly across the portrait |
| **Single Click** | Spawn a radial luminous shockwave ripple |
| **`R`** | Replay the `2.8s` cascading reveal animation |

---

## Real-Time Tuning Panel (`H`)

Includes four instant color modes — **Photo** (true color), **Golden**, **Rose**, and **Noir** (monochrome) — plus eight live sliders:

| Parameter | Default | Range | Effect |
| :--- | :---: | :---: | :--- |
| **Contrast** | `1.16` | `0.50 – 2.50` | Midtone definition around facial features |
| **Brightness** | `+0.01` | `-0.40 – +0.40` | Overall exposure lift / dim |
| **Saturation** | `1.00` | `0.00 – 2.00` | Color intensity around luminance |
| **Darkness Threshold** | `0.025` | `0.000 – 0.300` | Cut-off below which near-black stays empty `#000000` |
| **Density (Cols)** | `180` | `80 – 240` | Horizontal character column resolution |
| **Shimmer Speed** | `1.00` | `0.00 – 2.50` | Speed of organic character luminance breathing |
| **Aura Glow** | `0.78` | `0.00 – 2.00` | Strength of mist halo, ambient motes, and optical bloom |
| **Rim Light** | `0.45` | `0.00 – 2.00` | Sobel edge highlight accent along hair, jewelry & sleeves |

---

## Project Structure

```text
.
├── index.html      # Full-viewport canvas shell & hidden tuning drawer
├── style.css       # Pure #000000 overflow-hidden layout & UI styling
├── script.js       # True-color HiDPI ASCII engine, aura, bloom & camera controls
├── portrait.png    # Background-isolated portrait pre-tuned for dark canvas contrast
└── .nojekyll       # Ensures direct static asset serving on GitHub Pages
```

---

## Run Locally

Because the renderer samples `portrait.png` via `<canvas>.getImageData()`, browsers require serving over local HTTP(S) rather than opening `index.html` directly via `file://`:

```bash
# Using Node.js (npx)
npx serve . -l 5500

# Or using Python
python -m http.server 5500
```

Then open [http://localhost:5500](http://localhost:5500) in any modern desktop browser. Also deploys zero-build to any static host or GitHub Pages.
