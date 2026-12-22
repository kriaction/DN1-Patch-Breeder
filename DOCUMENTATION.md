# DN2 Patch Breeder 1.1 · User guide

[Italian extended guide](DOCUMENTATION.it.md) · [Architecture](ARCHITECTURE.md)

## 1. Workspace

At 1120 CSS pixels and above, the grid, direction panel and editor share one view. Smaller screens stack the panels. The parent bar and tiles select and transmit a sound on press. Play on Click controls note triggering. Preview uses the selected root, octave and voicing. A/B holds the parent and restores the current patch on release. The app does not read hardware patches.

Use + or right-click to select sources. With no selection Generate keeps the parent. One source promotes it. Multiple sources build a weighted parent. Preview Next Parent uses the same mix as Generate. Mutation applies afterwards. The lock controls protect variation and Randomize All, while a newly promoted parent can have different values. Lock Machine suppresses machine transmission and automatic machine switches.

## 2. Sound design

Mutation scales the change. Diversity controls random spread and discrete changes. Guidance scales archetype and directional influence. Free uses only pad guidance. The percussion profiles favor short attacks and zero sustain with positive decay and release. Their targets are experimental MIDI values. Explore varies the rows from conservative to timbral, structural and experimental in original order. Distance, Duration and Brightness sort by normalized parameter difference, AMP decay plus release, and filter frequency.

Keep seed Fixed and reuse the exact same inputs to reproduce a cloud. Without Fixed, Generate rolls a seed after computing the next parent. Live XY edits the active patch from the starting values of each gesture. In the mixer it sends temporary previews. The morph surface uses linear weights for two sources and inverse squared distance for three or more.

Hybrid averages continuous parameters and selects discrete values by family. Blend takes discrete values from the highest weight. Crossover picks a weighted donor for each family. Explicit donors override these modes. All-zero weights are equal.

### FM Tone and LFO pad rules

These come from the Dave Mech Digitone cheat sheet. They act only when a pad is off center, and Guidance scales them.

- **Harmonics:** Clean stays within about 2 steps of center, Bright moves moderately, only Dirty reaches the extremes.
- **B Level:** works by zones. 0–43 fades B1 in, 43–85 crossfades B1 to B2, 85–127 has both. Dark favours the low zone, Bright the upper ones.
- **Ratio offsets:** Evolving uses tiny offsets for slow beating, Dirty large ones. Clean and Static return to 64.
- **Detune:** Evolving uses the 8–64 drift zone, Dirty the heavy zone above 64, Static goes to 0.
- **LFOs on Evolving:** mostly shallow depth, slow speed, multiplier x1 to x4 in the same BPM or free family.

## 3. Editor and recall

Choose a section or search across all sections. Changes restricts the result to differences from the parent. Numbers accept Enter or blur, Escape cancels. White marks show neutral values, orange marks show the parent. Double-click a slider for its default, Shift-drag for precision, or use the arrow button to restore the parent value. Green and blue diagrams show schematic AMP and filter ADSR values. Drag the four handles. LFO indicators assume destination 0 means off and speed/depth 64 are neutral.

Keep stores a session copy. Recalling it replaces the active slot on a compatible machine. Lineage recalls one of 32 generation snapshots. Undo/Redo cover 10 changes. Save writes to browser storage. Export a JSON bank or selected ZIP for backup. Import preset files through Preset Pool. The shape Import and Export buttons are separate.

## 4. Audio Lab

Use headphones at low level and stop external sequencing. List inputs requests permission. Choose the hardware return and press Run 16. The app sends one patch at a time, waits 300 ms, plays MIDI 60 at velocity 90 for approximately 300 ms and measures 1.5 seconds per patch. Stop interrupts the run. The JSON report includes parameters, RMS and spectral centroid frames. No waveform is retained. Effects tails, latency, microphone noise and routing can affect results. Hardware validation is pending.

## 5. MIDI Specification & Hardware Constraints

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
