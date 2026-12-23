# Changelog

## DN1 Patch Breeder

### [Unreleased]

- Updated the code to DN2 Patch Breeder 1.1.0. It still controls the Digitone II.
- Added FM Tone and LFO pad rules from the Dave Mech Digitone cheat sheet as `DN2Profile.steer` (`src/profile.js`). Bright raises A Level again.
- Fixed the Preserve checkboxes (ADSRs, Rhythm, Timbre), which locked nothing.

### [0.1.0] · 2026-12-23 · Design preview

Documentation only. The code is still the Digitone II version.

- Rewrote the README for the DN1 project: status, design, what is missing and what is next.
- Added pictures of the UI mockup.
- Started separate version numbers for the DN1 project.

## DN2 Patch Breeder (original project)

The versions below belong to [DN2 Patch Breeder](https://github.com/McTower2/DN2-Patch-Breeder), which this project is based on.

## [1.1.0] · 2026-12-19

- Replaced global edge compression, level floors and forced pan/volume pulls with profile-based generation. Zero mutation preserves the incoming parent exactly.
- Added deterministic seeds, independent spread and guidance, Explore rows, ten JSON archetypes and Free mode.
- Added Hybrid, Blend and Crossover, normalized weights, a morph surface and explicit group donors.
- Reworked the desktop into three panels with editable values, neutral and parent marks, envelope handles, search, session favourites and branching history.
- Added local Audio Lab measurements (inside the code but hidden to users), an isolated browser smoke test and engine regression tests.
- Preserved the preset storage key and preset exchange format. Existing sessions and old random sequences cannot be replayed across versions. Scoped service worker cleanup to DN2 caches.
- Hardware listening and calibration pending. Desktop build tested with simulated MIDI.

## [1.0.0] — Initial Public Release
### Added
- **Init Patch Action (`src/index.html`, `src/app.js`):** Added an `Init` button next to `Undo`/`Redo` that resets all patch parameters to their default values while preserving the active Synth Machine and recording an Undo snapshot.
### Changed
- **Targeted MIDI CC / NRPN Transport (`src/midi-engine.js`, `src/dn2-map.js`):** Standardized on 7-bit MIDI CC across standard parameters while reserving NRPN for required cases (LFO 3, Synth Machine selection) and high-resolution ratio control (FM Tone Ratio B), including 14-bit scaling for LFO 3 Speed and Depth.
- **Digitone II Synth Machine Menu Order (`src/dn2-map.js`):** Ordered `synthMachines` to match the Digitone II hardware (`FM Tone`, `FM Drum`, `Wavetone`, `Swarmer`, `Custom CC`).
- **Repository Structure & Documentation:** Organized source modules under `src/`, build tooling under `scripts/`, media assets under `assets/`, and finalized public documentation for GitHub.

## [0.10.0] — Perceptual Bias & Presence Guardrail Refinement
### Changed
- **Perceptual X/Y Parameter Groupings (`src/genetics.js`):** Refined parameter associations for directional perceptual cues (`Dark/Bright`, `Clean/Dirty`, `Short/Long`, `Static/Evolving`) and updated static presence guardrails (volume, sustain, panning) for more musical high-mutation exploration.

## [0.9.6] — Non-Blocking Save Toast & Selective `.zip` User Bank Download
### Added
- **Non-Blocking Auto-Fading Save Toast (`src/index.html`, `src/style.css`, `src/app.js`):** Replaced the blocking Save confirmation modal with a compact top-right toast (`Preset "<name>" saved to preset pool`) that pauses on hover and auto-fades, featuring inline `Show`, `Rename`, `Download`, and `Delete` actions.
- **Selective `.zip` User Bank Download & Import (`src/index.html`, `src/style.css`, `src/presets.js`, `src/app.js`):** Added a `Download User Bank` toggle in the Preset Pool header with per-preset checkboxes and a zero-dependency client-side `.zip` archiver/importer (`dn2-user-bank.zip`).

## [0.9.5] — Parent Selection (+), Adaptive Generate & 10-Level History
### Added
- **Parent Selection Toggle (`src/index.html`, `src/style.css`, `src/app.js`):** Added a `+` selection badge (`P` when active) and right-click toggle on the Parent Patch bar so Parent + Child(ren) can be blended together.
- **Adaptive `Generate` Button (`src/index.html`, `src/style.css`, `src/app.js`):** Widened the primary action button and dynamically updated its label (`Generate`, `Promote & Generate`, `Breed & Generate`) based on selection state.
- **10-Level Undo/Redo History (`src/app.js`, `src/style.css`):** Expanded Undo/Redo stacks to 10 snapshots storing both the Parent Patch and all 16 Children, with disabled states at history boundaries.
### Changed
- **Machine Randomization in `Randomize All` (`src/app.js`):** `Randomize All` also randomizes among standard synth machines unless `Lock Machine` or `Custom CC` is active.

## [0.9.4] — Granular Padlock Toggles
### Changed
- **Highlighted Padlock Icon Buttons (`src/index.html`, `src/style.css`, `src/app.js`):** Replaced group lock checkboxes with interactive open/closed padlock toggle buttons.
- **Granular Parameter Group Locks (`src/genetics.js`, `src/app.js`):** Added dedicated lock groups for `Pitch/Ratio`, dynamic `SYN Page 1–4`, `FLTR Page 1`, `FLTR Page 2`, `AMP`, `FX Track`, `FX Send`, and `LFO 1–3`, with `GRP` indicators in the parameter inspector.

## [0.9.3] — Neutral Startup & Silent Boot
### Added
- **Neutral Playable Default Preset (`src/presets.js`):** Added `Neutral FM Voice` (`fm_tone`) as the default starting patch with centered X/Y pads (`0.5, 0.5`).
### Changed
- **Silent Boot (`src/app.js`):** Loaded the startup patch and centered X/Y pads into the UI on boot without transmitting MIDI messages until the user triggers a note or preview.

## [0.9.2] — Custom Firmware Modes & Machine Lock
### Added
- **Editable `Custom CC` (`src/dn2-map.js`, `src/index.html`, `src/style.css`, `src/app.js`):** Added inline CC slot customization (`0–127`) with sensible defaults and guaranteed `NRPN 1:106` suppression.
- **Lock Machine Toggle (`src/index.html`, `src/app.js`):** Added a topbar `Lock Machine` toggle (`🔓` / `🔒`) preventing preset loads or randomization from overwriting the active machine.

## [0.9.1] — Filter Cleanup & Machine Dropdown
### Changed
- **Generic Filter Mapping (`src/dn2-map.js`):** Consolidated filter parameter definitions into a single filter-agnostic `filterParams` list (`Frequency`, `Resonance`, `Type`, Envelope, Base, Width, Key Tracking, Env Reset) with zero references to non-existent filter-type NRPNs.
- **Topbar Machine Dropdown (`src/index.html`, `src/app.js`):** Replaced the collapsible Machine/Filter drawer with an inline `MACHINE` dropdown.

## [0.8.0] — Baseline Modular Architecture
### Added
- **Preset Pool (`src/presets.js`):** Browser `localStorage` persistence separating read-only Factory presets from User presets, with search, rename, delete, and `.json` import/export.
- **Event-Driven Gate Playback (`src/midi-engine.js`, `src/app.js`):** Zero-timer pointer/keyboard event-driven `noteOn`/`noteOff` tracking (`activeGateNotes`) across Topbar Preview, Parent/Child tiles, and Preset Pool Preview.
- **Note & Chord Voicing Selector:** Popover supporting Root note, Octave (`C4` = MIDI 60 / Digitone II `C5`), and chord voicings (`Single`, `Octave`, `5th`, `Maj7`, `Min7`).
- **Parameter Inspector & Locks:** Three collapsible parameter rows (`SYN`, `FLTR / AMP / FX`, `MOD`) with per-parameter padlocks and group lock toggles.
- **Vector Distance Indicators:** Color-coded bottom bars on each of the 16 child tiles visualizing Filter, Amp, and FX deviation from the Parent patch.

## Known Issues and future development
- some sounds require time and/or multiple click to reach a homogeneous sound