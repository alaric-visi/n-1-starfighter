# Graphics upgrade plan

Goal: far more visual detail, while still running at 60 fps on an 8 GB computer.
Reference machine: Apple M1, 8 GB, 1440×810 window on a Retina display.

## 1. Where the original spends its budget

| Tier | Frame time | Draw calls | Finding |
|---|---|---|---|
| 0 (best) | 49–52 ms (about 20 fps) | 630–890 | Unusable on 8 GB Apple silicon |
| 1 (default) | 9–11 ms | 320–500 | Fine, but flat white surfaces and an empty background |

Waste to reclaim first:

1. Two 4× MSAA HDR targets are allocated; only one is ever drawn into with geometry.
2. `GTAOPass` draws the whole ship a second time just to get normals.
3. The variance shadow map stores and blurs several full-size float targets.
4. Every mesh carries an ink-outline copy, doubling vertices and draw calls.
5. 46 speed streaks and 30 clouds are each separate objects and draw calls.
6. Hull shells are permanently flagged transparent, so they never cast shadows and overdraw each other.

## 2. Rule: detail comes from maths, not memory

Panel lines, rivets, paint, wear and terrain are computed in shaders from surface
coordinates in metres. They stay sharp at any distance and need no texture downloads.
The only textures are small ones generated at start-up.

## 3. Work

**A. Refactor**
- Split the 1,400-line `buildStarfighter` function into one module per ship system.
- Give each system its own animator, replacing optional fields on a shared record.
- Move quality tiers and the frame-rate governor out of `main.ts`.
- Remove duplicated wing maths, camera blending, noise GLSL and dead code.

**B. Rendering pipeline**
- One MSAA scene target, ambient occlusion from its depth buffer, bloom, filmic grade.
- Hardware-filtered shadow map, with the hull casting shadows.
- Studio and dusk reflections, cross-faded as the ship climbs.

**C. Ship**
- Paint: panel lines, rivets, livery, wear, heat staining, ribbed inner skins.
- Cockpit: lit displays, switches, harness, detailed pilot.
- Astromech: panels, lenses, dome detail.
- Engines: twisted blades, stators, injectors, plumbing, glowing nozzle, shaped exhaust.
- Landing gear, bays, weapons and airframe: fasteners, hydraulics, wiring, stringers.
- Smooth-edged hull cutouts and a fairer hull curve.

**D. World**
- Studio: reflective deck with landing-pad markings and a lit backdrop.
- Flight: dusk sky, lit hills, crops, tree canopy, river reflections, settlements, clouds.

## 4. Budget and safety net

| Tier | Used for | Target |
|---|---|---|
| 0 | Discrete GPUs | Everything on, full Retina resolution |
| 1 | 8 GB integrated GPUs (default) | Under 16.6 ms, all detail kept |
| 2 | Phones, small or slow devices | Lower resolution, no occlusion or reflections |

The governor still drops a tier automatically if frames run slow. It undoes the drop if that did not
help, for example when a browser caps the page at 30 fps to save battery.

## 5. Results

All work in section 3 is done. Measured on the reference machine, across seven moments of the sequence.

| Tier | Frame time before | Frame time after | Draw calls after | Graphics buffers (calculated) |
|---|---|---|---|---|
| 0 | 49-52 ms | 24-29 ms | 610-925 | about 800 MB before, 290 MB after |
| 1 (default) | 9-11 ms | 13-15.5 ms | 610-925 | about 350 MB before, 150 MB after |
| 2 | not measured | 5-9 ms | 363-671 | not calculated |

- Tier 1 costs more per frame than before, but stays inside the 16.6 ms needed for 60 fps.
- One full live loop at tier 1 averaged 57.9 fps, with no frame over 60 ms. The original averaged 55.1 fps.
  These are single runs with other apps open, so treat them as similar rather than as a gain.
- Buffer sizes are worked out from resolution and format; they are not a reading of total memory use.
- Not tested on an Intel or Windows computer with 8 GB.
