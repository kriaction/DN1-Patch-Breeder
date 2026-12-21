# DN2 Patch Breeder — Technical Documentation

## 1. Architecture Overview

**DN2 Patch Breeder** is a zero-dependency Vanilla JavaScript Web MIDI application organized into modular ES/browser scripts under `src/`.

### Module Responsibilities

| Module | Responsibility |
| :--- | :--- |
| `src/dn2-map.js` | Declarative parameter schema (`DN2_MAP`) derived from the Digitone II MIDI specification. Defines synth machines (`fm_tone`, `fm_drum`, `wavetone`, `swarmer`, `custom_cc`), filter parameters, shared groups (`amp`, `fx`, `lfo`), CC/NRPN addresses, min/max/default ranges, and transport normalization. |
| `src/midi-engine.js` | Encapsulates `navigator.requestMIDIAccess({ sysex: false })`. Handles 7-bit CC (`0xB0`), 7-bit & 14-bit NRPN (`CC 99` MSB, `CC 98` LSB, `CC 6` Data Entry MSB, `CC 38` Data Entry LSB), and event-driven `noteOn`/`noteOff` gate tracking via `activeGateNotes`. |
| `src/genetics.js` | Pure evolutionary math: base patch instantiation (`createBasePatchValues`), lock evaluation (`isParamLocked`), perceptual X/Y vector biasing, musical guardrails (anti-silence / anti-clipping), linear multi-parent interpolation (`blendChildrenLinear`), and 16-child cloud generation (`generateCloud16`). |
| `src/presets.js` | `PresetPoolStore` backed by `localStorage`. Manages immutable `factory` presets and mutable `user` presets, including single-patch `.json` and multi-preset `.zip` serialization/deserialization. |
| `src/app.js` | Central application state (`state`), DOM event binding, pointer-capture gate handling, parameter inspector rendering (3 collapsible rows: `SYN`, `FLTR / AMP / FX`, `MOD`), and 10-level Undo/Redo state snapshots. |
| `src/index.html` & `src/style.css` | Semantic layout and dark-mode CSS grid system. |
| `scripts/build_offline.py` | Build utility that inlines CSS and JS modules from `src/` into a standalone offline HTML bundle (`dist/dn2-breeder-offline.html`). |

---

## 2. MIDI Specification & Hardware Constraints

### Channel & Pitch Mapping
- **Default MIDI Channel:** `10` (0-indexed `9`), matching Elektron Digitone II's default **Auto Channel**.
- **Pitch Reference:** MIDI Note `60` (`C4` in standard scientific pitch notation) corresponds to `C5` on the Digitone II keyboard/sequencer.

### Synth Machines (`NRPN MSB 1, LSB 106`)
Machines appear in the UI in the same order as on the Elektron Digitone II hardware:

| Order | Key | Label | NRPN Value | Transport Behavior |
| :---: | :--- | :--- | :---: | :--- |
| 1 | `fm_tone` | FM Tone | `0` | Sends `NRPN 1:106 = 0` + FM Tone SYN parameters |
| 2 | `fm_drum` | FM Drum | `2` | Sends `NRPN 1:106 = 2` + FM Drum SYN parameters |
| 3 | `wavetone` | Wavetone | `1` | Sends `NRPN 1:106 = 1` + Wavetone SYN parameters |
| 4 | `swarmer` | Swarmer | `3` | Sends `NRPN 1:106 = 3` + Swarmer SYN parameters |
| 5 | `custom_cc` | Custom CC | *None* | Never sends `NRPN 1:106`; uses customizable CC slots (`0–127`) for SYN parameters so custom firmware machines are never overwritten. |

### Targeted CC vs. NRPN Transport Routing
To maximize hardware responsiveness and compatibility, `normalizeParamTransport()` standardizes on **7-bit MIDI CC** wherever supported by the Digitone II, restricting **NRPN** exclusively to parameters where it is required or provides essential resolution:
- **Standard CC:** Synth page parameters (except FM Tone Ratio B), Filter, Amp, Track FX, FX Sends, LFO 1, and LFO 2.
- **NRPN (7-bit / 14-bit):**
  - **Synth Machine Selection:** `NRPN 1:106` (suppressed when `Custom CC` or `Lock Machine` is active).
  - **LFO 3 (`NRPN 1:58–72`):** No CC mappings exist for LFO 3 on Digitone II; Speed (`1:58`) and Depth (`1:72`) use 14-bit NRPN scaling.
  - **FM Tone Ratio B (`NRPN 1:76`):** Uses NRPN (`0..360`) for continuous fine ratio resolution.

### Filter Parameters (No Filter-Type NRPN)
- **Hardware Rule:** Elektron Digitone II does **not** expose an NRPN to switch the active filter type (`NRPN 1:107` does not exist on the hardware and is never sent).
- **Supported Filter Controls:** Only valid filter CCs are mapped and transmitted using generic filter-agnostic labels:
  - `CC 16`: Frequency
  - `CC 17`: Resonance
  - `CC 18`: Type (continuous/morph/mode parameter within the active filter)
  - Filter Envelope (`Attack`, `Decay`, `Sustain`, `Release`, `Depth`), `Base`, `Width`, `Key Tracking`, `Env Reset`.

---

## 3. Evolutionary Algorithm & Guardrails (`src/genetics.js`)

### Breeding Logic
1. **0 Selected Patches:** `nextParent = currentParent`. Generates 16 children mutated around `nextParent`.
2. **1 Selected Patch:** `nextParent = selectedPatch`. Generates 16 children mutated around `nextParent`.
3. **2+ Selected Patches (Parent and/or Children):** `nextParent = blendChildrenLinear(selectedPatches)`. Computes an equal-weight linear average across all selected patches (rounding discrete integers) and generates 16 children around the blended result.

### X/Y Perceptual Pads
- **Timbre Pad (`xyTimbre`):**
  - **X-axis (`0.0 → 1.0`):** Dark ↔ Bright (biases filter frequency, harmonics, FM modulation depth, and high-frequency content).
  - **Y-axis (`0.0 → 1.0`):** Clean/Soft ↔ Hard/Dirty (biases resonance, overdrive, bit/sample-rate reduction, and wavefolding/feedback).
- **Time Pad (`xyEnv`):**
  - **X-axis (`0.0 → 1.0`):** Short/Perc ↔ Long/Pad (biases amp/filter decay, release, and sustain).
  - **Y-axis (`0.0 → 1.0`):** Static ↔ Evolving (biases modulation depths, LFO activity, and time-varying movement).
- **FM Tone rules from the Dave Mech Digitone cheat sheet:**
  - **B Level** is treated by zones, not as a linear amount: 0–43 fades B1 in, 43–85 crossfades B1 to B2, 85–127 has both. Dark favours the low B1 zone; Bright favours 85–127 or a full single operator.
  - **Harmonics** gets harsh fast: Clean keeps it within about ±2 of center, Bright makes moderate moves, and only Dirty reaches the extremes.
  - **Ratio offsets:** tiny offsets (1–3 CC steps from 64, about 0.01–0.04) are used by Evolving for slow beating; large offsets belong to Dirty; Clean and Static pull back to 64.
  - **Detune:** Evolving nudges it into the 8–64 drift zone, Static pulls it to 0, Dirty allows the heavy zone above 64, Clean keeps it at 64 or below.
  - **LFOs on Evolving** go slow and shallow: depth mostly 1–6 steps from center (occasionally deeper), speed 2–16 from stop, multiplier x1–x4 in the same BPM/free family.

### Coded Guardrails & Locks
- **Presence Guardrails:** Key presence parameters (`Amp Volume`, `Amp Sustain`, `Amp Decay`, etc.) operate within safe musical bounds when `mutationAmount` is high to avoid silent or clipping patches, and gradually relax toward full parameter freedom as `mutationAmount` is lowered for fine-tuning.
- **User Locks:** Any parameter covered by an active GUI padlock toggle (`Pitch/Ratio`, dynamic `SYN Page 1–4`, `FLTR Page 1`, `FLTR Page 2`, `AMP`, `FX Track`, `FX Send`, `LFO 1–3`, or individual parameter padlocks) is strictly preserved (`delta = 0`).

---

## 4. Event-Driven Gate Engine (`src/midi-engine.js`)

All preview triggers (Topbar `Preview`, `Preview Next Parent`, Preset Pool `Preview`, and Parent/Child tiles when *Play on Click* is active) follow a **zero-timer** lifecycle:
- **Start (`pointerdown`):** Sends patch parameters, registers notes in `activeGateNotes`, and transmits `Note On`.
- **Stop (`pointerup`, `pointercancel`, `lostpointercapture`, `window.blur`, `Escape`):** Flushes `activeGateNotes` with `Note Off` messages. No `setTimeout` is ever used to cut notes.
