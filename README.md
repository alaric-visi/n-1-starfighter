# N-1 Starfighter — Procedural 3D Technical Showcase

A self-contained **TypeScript + Three.js + Vite** real-time 3D showcase of an N-1 Starfighter featuring blueprint-derived procedural geometry, shader-synthesized surface detail (zero external texture or model files), an animated technical cutaway and exploded-view assembly, a multi-stage flight sequence, and a dusk valley terrain flyover.

![N-1 Starfighter in Dusk Valley Flight](docs/screenshots/dusk-flight.png)

---

## Visual Tour

| Exploded Assembly | Technical Hull Cutaway |
| :---: | :---: |
| ![Exploded Assembly](docs/screenshots/exploded-assembly.png) | ![Hull Cutaway](docs/screenshots/hull-cutaway.png) |
| *All 8 modular airframe systems separated above the reflective landing deck, exposing machined inner rib grids.* | *Upper hull skins faded away to reveal wing ribs, cockpit tub, astromech socket, weapons, and gear bays.* |

| Cockpit & Surface Detail | Engine Isolation & Cutaway |
| :---: | :---: |
| ![Cockpit Close-up](docs/screenshots/cockpit-closeup.png) | ![Engine Cutaway](docs/screenshots/engine-cutaway.png) |
| *Shader-drawn panel joints, flush rivets, edge chipping, Fresnel canopy glass, lit MFDs, pilot, and astromech dome.* | *Holographic Fresnel ghosting of the airframe isolating the 24-blade fan, 3-stage compressor, 2-stage turbine, and glowing nozzle.* |

### Top-Down Planform on Landing Deck

![Top-Down Planform](docs/screenshots/top-down-deck.png)

---

## Technical Highlights

### 1. Blueprint-Driven Procedural Geometry (`src/spec.ts`, `src/geometry.ts`)
- **Zero external 3D assets**: Every mesh is generated mathematically at startup from canonical blueprint proportions (`11.0 m` fuselage length, scaled top/front blueprint stations).
- **Superellipse Hull Lofting**: The fuselage is lofted across 16 longitudinal stations using monotone cubic interpolation (`monotoneCurve`) for half-width, vertical center, half-height, and independent upper/lower superellipse exponents (`nU`, `nL`).
- **Continuous Metric UVs**: Skinned surfaces carry `uv` coordinates in **metres**, ensuring procedural panel seams, rivets, and livery remain scale-consistent across curved surfaces.
- **Modular Ship Architecture (`src/ship/`)**: Divided into 8 independently addressable systems (`hull`, `cockpit`, `droid`, `engines`, `finials`, `weapons`, `gear`, `bays`). Each module constructs its own meshes and returns dedicated frame animators collected by `src/ship/kit.ts`.

### 2. Shader-Synthesized Materials & Surface Detail (`src/render/paint.ts`, `src/materials.ts`)
Detail is computed analytically in GLSL from metric surface coordinates and a small startup-generated tileable noise texture — no texture downloads, crisp at any camera distance:
- **Painted Sheet Metal (`paintedPanels`)**:
  - Randomized staggered panel grids with screen-space derivative (`fwidth`) anti-aliased seams whose contrast is conserved at sub-pixel widths.
  - Flush rivets spaced at `42 mm` pitch along every panel joint, fading smoothly by distance.
  - Per-system livery masks (`hull`, `pod`, `wing`, `finial`, `droid`) combining gold striping, charcoal walkways, and bare-metal edge chipping.
  - Airflow grime streaks, joint dirt accumulation, and exhaust heat-tempering / soot gradients on engine pods and finials.
  - **Double-sided backfaces**: Interior faces automatically shade as primer-coated machined structural rib grids (`0.16 m × 0.12 m` cells) with analytical bump normals (`dFdx`/`dFdy`).
- **Fadable Cutaway Materials (`cloneFadable`)**: Pre-patched materials with `forceSinglePass = true` and unconditional alpha output so panels can transition seamlessly between opaque shadow-casting and cutaway transparency without mid-animation shader recompilation.
- **Fresnel Canopy Glass (`canopyGlass`)**: Physically based clear glass that remains transparent face-on and mirror-reflective at glancing angles.
- **Holographic Isolation Ghosting**: Non-selected systems transition to a translucent Fresnel wireframe/ghost shader during system isolation (`iso:engines`).

### 3. Custom HDR Post-Processing Pipeline (`src/render/pipeline.ts`)
Designed to hold 60 fps on 8 GB integrated GPUs while preserving high visual fidelity:
- **Single MSAA HDR Scene Target**: Packed `RGB` `UnsignedInt101111Type` render target (half the memory bandwidth of `RGBA16F`) with hardware `PCFShadowMap` shadows and a `DepthTexture` attachment.
- **Front-to-Back Opaque Sorting**: Custom `renderer.setOpaqueSort` sorts opaque draw calls nearest-first so exterior hull skins early-Z reject occluded interior geometry.
- **Depth-Only Contact AO**: Half-resolution screen-space ambient occlusion reconstructed purely from the scene depth buffer (11 golden-angle spiral taps + depth-aware bilateral blur) — no second geometry normal pass required.
- **5-Level Dual-Filter Bloom**: Thresholded downsample pyramid (`threshold = 0.95`, clamped at `24.0`) with additive tent upsampling for engine nozzles, exhaust plumes, and cockpit displays.
- **Filmic Grade & Dither**: Vignette, `ACESFilmicToneMapping`, cool-shadow / warm-highlight split toning, and animated per-frame grain to eliminate 8-bit sky banding.
- **Dynamic Environment Cross-Fade (`src/render/reflections.ts`)**: Dual PMREM cubemaps (studio deck and dusk sky) cross-faded smoothly as the starfighter climbs.

### 4. Flight Simulation & 46.6-Second Choreography (`src/simulation.ts`, `src/choreography.ts`)
- **Deterministic Timeline**: A 46.6-second continuous loop covering exploded assembly, top-down inspection, hull cutaway, astromech hoist & compression, sliding/latching canopy, staggered starboard/port engine spool-up (`21,000 RPM` max, `46 kN` thrust model with quadratic drag up to `1,100 km/h`), engine isolation cutaway, hover lift, landing gear retraction & bay doors, and full-throttle dusk valley flight.
- **Scrubbable Pre-Integrated State**: Rotor spin angles and flight distance are pre-integrated at `240 Hz` and normalized to whole turns so any timestamp `?t=<seconds>` renders deterministically and loops seamlessly.

### 5. Adaptive Quality Tiers & Frame-Rate Governor (`src/quality.ts`)

| Tier | Target Hardware | MSAA | Contact AO | Deck Reflections | Shadow Map | Max DPR |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: |
| **0** | Discrete GPUs | 4× | On | On | 4096² | 2.0 |
| **1** | 8 GB Integrated GPUs *(default)* | 4× | On | On | 2048² | 1.5 |
| **2** | Mobile / Low-Power | 2× | Off | Off | 1024² | 1.0 |

A rolling-median `QualityGovernor` monitors frame times and steps down a tier if sustained frame time exceeds `22 ms`, while automatically reverting the drop if frame pace does not improve by at least 8% (preventing unnecessary degradation on battery-capped 30 fps displays).

#### Reference Performance (Apple M1, 8 GB, 1440×810 Retina)
Measured across 7 keyframes of the sequence (see [GRAPHICS_PLAN.md](GRAPHICS_PLAN.md) for full details):

| Tier | Frame Time | Draw Calls | Estimated GPU Buffers |
| :---: | :---: | :---: | :---: |
| **0** | 24–29 ms | 610–925 | ~290 MB |
| **1 (default)** | 13–15.5 ms *(~58 fps live loop)* | 610–925 | ~150 MB |
| **2** | 5–9 ms | 363–671 | — |

---

## Project Structure

```text
src/
├── main.ts                 # Entry point, animation loop, URL params & governor wiring
├── stage.ts                # Scene graph, lighting, deck reflection & pipeline orchestration
├── spec.ts                 # Blueprint dimensions, superellipse hull curves, pilot ergonomics, gear bays
├── simulation.ts           # Mechanical & flight physics (droid hoist, canopy, spool, thrust, gear, pitch)
├── choreography.ts         # 46.6s camera & presentation timeline + 240 Hz pre-integrated tables
├── camera.ts               # Spherical-to-Cartesian camera pose solver
├── geometry.ts             # Procedural lofting, lathe, tube, and skin geometry helpers
├── math.ts                 # Interpolation, smoothstep, monotone cubic splines
├── materials.ts            # Material registry, highlight and holographic ghost shaders
├── quality.ts              # Quality tiers & adaptive QualityGovernor
├── devtools.ts             # Development console helpers (__n1.seek / __n1.measure)
├── render/
│   ├── paint.ts            # Procedural sheet metal, rivets, livery, wear, worn metal & canopy shaders
│   ├── pipeline.ts         # MSAA HDR scene target, depth-only AO, 5-level bloom, ACES grade
│   ├── reflections.ts      # Studio & dusk PMREM environment maps
│   ├── noise.ts            # Startup tileable noise texture & GLSL helpers
│   └── screen.ts           # Fullscreen post-processing material helper
├── ship/
│   ├── index.ts            # Top-level starfighter builder
│   ├── kit.ts              # Part/mesh registry and presentation state types
│   ├── presentation.ts     # Exploded offsets, cutaway fades, isolation ghosting & active highlights
│   ├── hull.ts             # Fuselage shells, nose cone, tail spike, wings & internal ribs/stringers
│   ├── cockpit.ts          # Cockpit tub, seat, harness, sliding canopy & frame
│   ├── displays.ts         # Emissive multi-function cockpit displays & console switches
│   ├── pilot.ts            # Articulated procedural pilot & flight helmet
│   ├── droid.ts            # Astromech socket, hoist, rotating dome & panel details
│   ├── engines.ts          # Nacelles, 24-blade fan, 3-stage compressor, 2-stage turbine, plumbing
│   ├── exhaust.ts          # Glowing nozzles & volumetric-style shaped exhaust plumes
│   ├── weapons.ts          # Twin laser cannons & ventral proton torpedo launcher
│   ├── gear.ts             # Retractable tripod landing gear with oleo struts & hydraulics
│   └── bays.ts             # Gear bay interiors & articulated bay doors
└── world/
    ├── deck.ts             # Reflective landing pad with planar mirror pass & pad markings
    ├── keylight.ts         # Directional shadow-casting key light transitioning studio → dusk
    ├── terrain.ts          # Procedural dusk valley: hills, patchwork crops, tree canopy, river, settlements
    ├── sky.ts              # Atmospheric sunset gradient sky dome
    ├── clouds.ts           # Instanced volumetric-style dusk cloud deck
    └── streaks.ts          # Instanced high-speed airflow streaks
```

---

## Getting Started

### Prerequisites
- Node.js 18+ and npm

### Run Locally
```bash
npm install
npm run dev
```

### Production Build & Preview
```bash
npm run typecheck
npm run build
npm run preview
```

### URL Parameters & DevTools
- `?tier=0|1|2` — Lock the rendering quality tier (`0` highest, `1` default on integrated GPUs, `2` lightweight).
- `?t=<seconds>` — Freeze the sequence at a specific timestamp (e.g., `?tier=0&t=22.8` for the engine cutaway, `?tier=0&t=35.5` for dusk flight).
- In development mode, `window.__n1.seek(t)` and `window.__n1.measure(t)` are exposed in the browser console to jump to any frame and benchmark render time.
