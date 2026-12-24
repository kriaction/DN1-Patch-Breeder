# Architecture · 1.1.0

[Change guide](DEVELOPMENT.md)

The browser loads classic scripts in document order. The offline builder concatenates the same sources and embeds factory JSON. Scripts share a lexical environment. The asynchronous bootstrap in app.js must run last.

| Layer | Responsibility |
|---|---|
| src/dn2-map.js | Machine definitions, numeric domains, CC/NRPN transport and Custom CC slots |
| src/profile.js | DN2 role inference, envelopes, directional targets and shape registry |
| src/genetics.js | Pure patch transforms, lock predicates, seeded sampling, weighted breeding |
| src/app.js | Active state, history, editor creation, preset workflow and MIDI bindings |
| src/studio.js | Session data, settings, per-card editor, morph, SVG and Audio Lab |
| src/midi-engine.js | MIDI discovery, output, channel, notes, gate release and parameter messages |
| src/presets.js | Local bank, migration and JSON/ZIP exchange |
| src/sw.js | Modular app cache, scoped version cleanup |

Generation combines candidates, rolls an optional cloud seed, copies the resulting parent 16 times and varies unlocked values. Selection order determines the weight vector. Preview and commit use the same mixing function. User patch data and session snapshots are separate. The browser remains the source of truth. No incoming device state is merged.

The profile is the start of device separation. Current transport, machine mapping and editor assumptions still target DN2. A second device requires an adapter, fresh fixtures and hardware verification.
