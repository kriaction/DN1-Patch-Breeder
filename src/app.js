// Main UI Controller for DN2 Patch Breeder (1.1.0)

const midi = new MidiEngine();
const poolStore = new PresetPoolStore();

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const VOICING_INTERVALS = {
  single: [0],
  octave: [0, 12],
  fifth: [0, 7],
  maj7: [0, 4, 7, 11],
  min7: [0, 3, 7, 10]
};
const VOICING_LABELS = {
  single: "Single",
  octave: "Oct",
  fifth: "5th",
  maj7: "Maj7",
  min7: "Min7"
};

const PADLOCK_CLOSED_SVG = `<svg class="lock-icon" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M5 6V4.5a3 3 0 1 1 6 0V6h1a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h1zm1.5 0h3V4.5a1.5 1.5 0 0 0-3 0V6z"/></svg>`;
const PADLOCK_OPEN_SVG = `<svg class="lock-icon" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M10.5 4.5a1.5 1.5 0 0 0-3 0V6h4.5a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h2V4.5a3 3 0 1 1 6 0 .75.75 0 0 1-1.5 0z"/></svg>`;

const state = {
  machineKey: "fm_tone",
  lockMachine: false,
  customCcMap: getCustomCcDefaultMap(),
  parentPatch: null,       // Current Parent Patch
  parentLabel: "Loaded from Preset",
  cloud: [],               // 16 child patches (0..15 -> displayed as 1..16)
  activeIndex: -1,         // Currently active patch (-1 = Parent Patch, 0..15 = Child 1..16)
  parentSelected: false,   // Whether Parent Patch is selected (+) for next generation breeding
  selectedChildIndices: [], // Children selected for next generation (cleared after Generate)
  undoStack: [],           // Up to 10-level undo history (Parent + all 16 Children)
  redoStack: [],           // Up to 10-level redo history
  mutationAmount: 0.45,
  xyTimbre: { x: 0.5, y: 0.5 },
  xyEnv: { x: 0.5, y: 0.5 },
  triggerOnSelect: true,   // Controls whether holding a parent/child tile plays gate notes
  rootNoteName: "C",
  octave: 4,               // C4 = MIDI 60 (Digitone default C5)
  voicing: "single",
  lockPitch: false,
  lockSynPage1: false,
  lockSynPage2: false,
  lockSynPage3: false,
  lockSynPage4: false,
  lockFltrPage1: false,
  lockFltrPage2: false,
  lockAmp: false,
  lockFxTrack: false,
  lockFxSend: false,
  lockLfo1: false,
  lockLfo2: false,
  lockLfo3: false,
  manualLockedIds: new Set(),
  customModNames: {},
  lastSavedPresetId: null,
  downloadTargetPresetId: null,
  editingPresetId: null,
  highlightedPresetId: null,
  userBankSelectMode: false,
  selectedUserPresetIds: new Set(),
  synRowOpen: false,
  row2Open: false,
  modRowOpen: false
};

const el = (id) => document.getElementById(id);

function logMsg(msg) {
  const box = el("midiLog");
  if (!box) return;
  const time = new Date().toLocaleTimeString("en-GB", { hour12: false });
  const line = document.createElement("div");
  line.textContent = "[" + time + "] " + msg;
  box.prepend(line);
  while (box.childElementCount > 100) box.lastElementChild.remove();
  const countEl = el("midiLogCount");
  if (countEl) countEl.textContent = String(box.childElementCount);
}

function registerServiceWorker() {
  if (window.__EMBEDDED_FACTORY_PRESETS__ || !("serviceWorker" in navigator)) return;
  const isSecureContext =
    window.location.protocol === "https:" ||
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1";
  if (!isSecureContext) return;

  navigator.serviceWorker.register("./sw.js", { scope: "./" })
    .then(() => {
      logMsg("PWA Service Worker registered (static assets cached).");
    })
    .catch((err) => {
      console.warn("Service Worker registration failed:", err);
    });
}

function getSelectedNotes() {
  const noteIdx = Math.max(0, NOTE_NAMES.indexOf(state.rootNoteName));
  const baseMidi = Math.max(0, Math.min(127, (state.octave + 1) * 12 + noteIdx));
  const intervals = VOICING_INTERVALS[state.voicing] || [0];
  return intervals.map(semi => Math.max(0, Math.min(127, baseMidi + semi)));
}

function updateNoteSelectorDisplay() {
  const label = `${state.rootNoteName}${state.octave}`;
  const vLabel = state.voicing === "single" ? label : `${label} · ${VOICING_LABELS[state.voicing]}`;
  el("noteSelectorLabel").textContent = vLabel;
}

function populateNoteSelector() {
  const rSel = el("rootNoteSelect");
  rSel.innerHTML = "";
  NOTE_NAMES.forEach((n) => {
    const opt = document.createElement("option");
    opt.value = n;
    opt.textContent = n;
    rSel.appendChild(opt);
  });
  rSel.value = state.rootNoteName;

  const oSel = el("octaveSelect");
  oSel.innerHTML = "";
  for (let oct = 0; oct <= 7; oct++) {
    const opt = document.createElement("option");
    opt.value = String(oct);
    opt.textContent = oct === 4 ? "4 (DN2 C5)" : String(oct);
    oSel.appendChild(opt);
  }
  oSel.value = String(state.octave);

  document.querySelectorAll(".voicing-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.voicing === state.voicing);
  });
  updateNoteSelectorDisplay();
}

function setSynRowOpen(open) {
  state.synRowOpen = Boolean(open);
  el("synSectionBody").classList.toggle("hidden", !state.synRowOpen);
  el("toggleSynRowBtn").setAttribute("aria-expanded", String(state.synRowOpen));
  el("synChevron").textContent = state.synRowOpen ? "▾" : "▸";
}

function setRow2Open(open) {
  state.row2Open = Boolean(open);
  ["colFltrBody", "colAmpBody", "colFxBody"].forEach((id) => {
    el(id).classList.toggle("hidden", !state.row2Open);
  });
  document.querySelectorAll("[data-row2-toggle]").forEach((btn) => {
    btn.setAttribute("aria-expanded", String(state.row2Open));
    const chev = btn.querySelector(".row2-chevron");
    if (chev) chev.textContent = state.row2Open ? "▾" : "▸";
  });
}

function setModRowOpen(open) {
  state.modRowOpen = Boolean(open);
  el("modSectionBody").classList.toggle("hidden", !state.modRowOpen);
  el("toggleModRowBtn").setAttribute("aria-expanded", String(state.modRowOpen));
  el("modChevron").textContent = state.modRowOpen ? "▾" : "▸";
}

function currentParamDefs() {
  return getActiveParameterDefs(state.machineKey, { names: state.customModNames, ccMap: state.customCcMap });
}

function getMachineTypeNrpnForKey(machineKey, respectLock = true) {
  if (respectLock && state.lockMachine) return null;
  const resolvedKey = resolveMachineKey(machineKey);
  if (resolvedKey === "custom_cc") return null;
  const mInfo = DN2_MAP.synthMachines[resolvedKey];
  if (!mInfo) return null;
  return (mInfo.nrpnMachineType !== null && mInfo.nrpnMachineType !== undefined)
    ? mInfo.nrpnMachineType
    : null;
}

function currentMachineNrpn() {
  return getMachineTypeNrpnForKey(state.machineKey, true);
}

function updateLockMachineUI() {
  const btn = el("lockMachineBtn");
  const icon = el("lockMachineIcon");
  if (!btn || !icon) return;
  btn.classList.toggle("locked", Boolean(state.lockMachine));
  btn.setAttribute("aria-pressed", String(Boolean(state.lockMachine)));
  icon.textContent = state.lockMachine ? "🔒" : "🔓";
  btn.title = state.lockMachine
    ? "Machine is LOCKED (Randomize All and Preset Load will not overwrite active machine)"
    : "Lock active Machine so Randomize All or Preset Load cannot change it";
}

function renderCustomCcEditor() {
  const bar = el("customCcEditorBar");
  const grid = el("customCcSlotsGrid");
  if (!bar || !grid) return;

  const isCustom = resolveMachineKey(state.machineKey) === "custom_cc";
  bar.classList.toggle("hidden", !isCustom);
  if (!isCustom) return;

  const baseParams = DN2_MAP.synthMachines.custom_cc?.params || [];
  grid.innerHTML = "";

  baseParams.forEach((p, idx) => {
    const slot = document.createElement("div");
    slot.className = "custom-cc-slot";
    const lbl = document.createElement("label");
    const shortName = p.name.replace(/^Custom CC\s*/i, "");
    lbl.textContent = shortName;
    lbl.title = p.name;

    const inp = document.createElement("input");
    inp.type = "number";
    inp.min = "0";
    inp.max = "127";
    inp.value = String(state.customCcMap[idx] ?? p.cc);
    inp.title = `MIDI CC number (0–127) for ${p.name}`;

    inp.addEventListener("change", () => {
      const parsed = Math.max(0, Math.min(127, parseInt(inp.value, 10) || 0));
      inp.value = String(parsed);
      state.customCcMap[idx] = parsed;
      renderInspector();
      midi.sendPatch(currentActivePatch(), currentParamDefs(), { machineTypeNrpn: currentMachineNrpn() });
      logMsg(`Custom CC slot #${idx + 1} mapped to CC ${parsed}.`);
    });

    slot.appendChild(lbl);
    slot.appendChild(inp);
    grid.appendChild(slot);
  });
}

function currentActivePatch() {
  if (state.activeIndex >= 0 && state.cloud[state.activeIndex]) {
    return state.cloud[state.activeIndex];
  }
  return state.parentPatch || createBasePatchValues(currentParamDefs());
}

function getActiveTargetName() {
  return state.activeIndex >= 0 ? `Child ${state.activeIndex + 1}` : "Parent Patch";
}

function currentLockFlags() {
  return {
    lockPitch: state.lockPitch,
    lockSynPage1: state.lockSynPage1,
    lockSynPage2: state.lockSynPage2,
    lockSynPage3: state.lockSynPage3,
    lockSynPage4: state.lockSynPage4,
    lockFltrPage1: state.lockFltrPage1,
    lockFltrPage2: state.lockFltrPage2,
    lockAmp: state.lockAmp,
    lockFxTrack: state.lockFxTrack,
    lockFxSend: state.lockFxSend,
    lockLfo1: state.lockLfo1,
    lockLfo2: state.lockLfo2,
    lockLfo3: state.lockLfo3,
    preserve: preservedRoles(), manualLockedIds: state.manualLockedIds
  };
}

function getAvailableSynthPages() {
  const defs = currentParamDefs().filter(d => (d.group || "synth") === "synth");
  const pages = new Set();
  defs.forEach((d) => {
    const p = getSynthPageNumber(d);
    if (p >= 1 && p <= 4) pages.add(p);
  });
  return [1, 2, 3, 4].filter(p => pages.has(p));
}

function renderGroupLocks() {
  const container = el("groupLocksContainer");
  if (!container) return;

  const availSynPages = getAvailableSynthPages();
  const items = [
    {
      key: "lockPitch",
      label: "Pitch",
      title: "Locks Tune, Ratios, Octaves & Lin Offsets across oscillators"
    },
    ...availSynPages.map((p) => ({
      key: `lockSynPage${p}`,
      label: `SYN Page ${p}`,
      title: `Locks all parameters on SYN Page ${p}`
    })),
    { key: "lockFltrPage1", label: "FLTR Page 1", title: "Locks Filter Page 1 (Envelope ADSR, Frequency, Resonance, Type, Env Depth)" },
    { key: "lockFltrPage2", label: "FLTR Page 2", title: "Locks Filter Page 2 (Env Delay, Key Tracking, Base, Width, Env Reset)" },
    { key: "lockAmp", label: "AMP", title: "Locks all Amp parameters (Envelope, Pan, Volume)" },
    { key: "lockFxTrack", label: "FX Track", title: "Locks Track FX parameters (Bit Reduction, Overdrive, SRR & Routing)" },
    { key: "lockFxSend", label: "FX Send", title: "Locks Chorus, Delay & Reverb Sends" },
    { key: "lockLfo1", label: "LFO 1", title: "Locks all LFO 1 parameters" },
    { key: "lockLfo2", label: "LFO 2", title: "Locks all LFO 2 parameters" },
    { key: "lockLfo3", label: "LFO 3", title: "Locks all LFO 3 parameters" }
  ];

  container.innerHTML = "";
  items.forEach(({ key, label, title }) => {
    const isLocked = Boolean(state[key]);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "group-lock-btn" + (isLocked ? " locked" : "");
    btn.setAttribute("aria-pressed", String(isLocked));
    btn.title = title;
    btn.innerHTML = `${isLocked ? PADLOCK_CLOSED_SVG : PADLOCK_OPEN_SVG}<span>${label}</span>`;
    btn.addEventListener("click", () => {
      state[key] = !state[key];
      renderGroupLocks();
      renderInspector();
    });
    container.appendChild(btn);
  });
}

// Returns ordered list of all selected candidate patches (Parent first if selected, then selected Children)
function getSelectedCandidatePatches(defs) {
  const candidates = [];
  if (state.parentSelected) {
    candidates.push(state.parentPatch || createBasePatchValues(defs));
  }
  for (const idx of state.selectedChildIndices) {
    if (state.cloud[idx]) {
      candidates.push(state.cloud[idx]);
    }
  }
  return candidates;
}

function computeNextParentPatch() {
  const defs = currentParamDefs();
  const candidates = getSelectedCandidatePatches(defs);
  if (candidates.length === 0) {
    return { ...(state.parentPatch || createBasePatchValues(defs)) };
  }
  if (candidates.length === 1) {
    return { ...candidates[0] };
  }
  return mixSelection(candidates, defs);
}

function populateSelectors() {
  const mSel = el("machineSelect");
  mSel.innerHTML = "";
  Object.entries(DN2_MAP.synthMachines).forEach(([key, info]) => {
    const opt = document.createElement("option");
    opt.value = key;
    opt.textContent = info.label;
    mSel.appendChild(opt);
  });
  mSel.value = state.machineKey;
}

function flashParentAnchor() {
  const bar = el("parentAnchorBar");
  bar.classList.remove("flash");
  void bar.offsetWidth;
  bar.classList.add("flash");
  setTimeout(() => bar.classList.remove("flash"), 450);
}

function updateHistoryButtons() {
  const undoBtn = el("undoGenBtn");
  const redoBtn = el("redoGenBtn");
  if (undoBtn) {
    undoBtn.disabled = state.undoStack.length === 0;
    undoBtn.title = state.undoStack.length > 0
      ? `Undo (${state.undoStack.length}/10 available)`
      : "Nothing to undo";
  }
  if (redoBtn) {
    redoBtn.disabled = state.redoStack.length === 0;
    redoBtn.title = state.redoStack.length > 0
      ? `Redo (${state.redoStack.length}/10 available)`
      : "Nothing to redo";
  }
}

function updateSelectionLabels() {
  renderMix();
  const targetName = getActiveTargetName();
  const badge = el("activeSlotBadge");
  if (badge) {
    badge.textContent = targetName;
    badge.classList.toggle("is-parent", state.activeIndex === -1);
  }
  const resendLabel = el("resendTargetLabel");
  if (resendLabel) {
    resendLabel.textContent = targetName;
  }
  const anchorBar = el("parentAnchorBar");
  if (anchorBar) {
    anchorBar.classList.toggle("active", state.activeIndex === -1);
    anchorBar.classList.toggle("selected-parent", Boolean(state.parentSelected));
  }
  const parentSelBtn = el("parentSelectBtn");
  if (parentSelBtn) {
    parentSelBtn.textContent = state.parentSelected ? "P" : "+";
    parentSelBtn.title = state.parentSelected
      ? "Parent selected for breeding (click to deselect)"
      : "Include Parent Patch in next generation breeding";
  }

  const totalSelected = (state.parentSelected ? 1 : 0) + state.selectedChildIndices.length;
  el("selectedChildrenBadge").textContent = `Selected: ${totalSelected}`;
  el("parentSummaryText").textContent = state.parentLabel;

  const genBtn = el("generateBtn");
  if (genBtn) {
    if (totalSelected === 0) {
      genBtn.textContent = "Generate";
    } else if (totalSelected === 1 && !state.parentSelected) {
      genBtn.textContent = "Promote & Generate";
    } else if (totalSelected === 1 && state.parentSelected) {
      genBtn.textContent = "Generate";
    } else {
      genBtn.textContent = "Breed & Generate";
    }
  }
}

// Event-driven hold-to-play binding for Parent Anchor Bar and Child Tiles (zero timers)
function bindTileHoldToPlay(element, onActivate) {
  let isHolding = false;

  const startHold = (ev) => {
    if (ev.button !== undefined && ev.button !== 0) return;
    if (ev.target && ev.target.closest(".parent-badge")) return;
    ev.preventDefault();
    if (isHolding) return;
    isHolding = true;
    element.classList.add("holding");
    try { element.setPointerCapture(ev.pointerId); } catch {}

    const patchToSend = onActivate();
    midi.sendPatch(patchToSend, currentParamDefs(), { machineTypeNrpn: currentMachineNrpn() });
    if (state.triggerOnSelect) {
      midi.gateOnNotes(getSelectedNotes(), 102);
    }
  };

  const stopHold = () => {
    if (!isHolding && midi.activeGateNotes.size === 0) return;
    isHolding = false;
    element.classList.remove("holding");
    midi.releaseAllGateNotes();
  };

  element.addEventListener("pointerdown", startHold);
  element.addEventListener("pointerup", stopHold);
  element.addEventListener("pointercancel", stopHold);
  element.addEventListener("lostpointercapture", stopHold);
}

function renderGrid() {
  const grid = el("patchGrid");
  grid.innerHTML = "";
  const defs = currentParamDefs();

  state.cloud.forEach((patch, idx) => {
    const tile = document.createElement("div");
    const isActive = idx === state.activeIndex;
    const selOrder = state.selectedChildIndices.indexOf(idx);
    const isSelected = selOrder >= 0;

    tile.className = "child-tile" + (isActive ? " active" : "") + (isSelected ? " selected-child" : "");
    const vecs = computeChildVectors(patch, state.parentPatch, defs);
    tile.style.setProperty("--vec-fltr", vecs.filterVec.toFixed(3));
    tile.style.setProperty("--vec-amp", vecs.ampVec.toFixed(3));
    tile.style.setProperty("--vec-fx", vecs.fxVec.toFixed(3));
    tile.style.setProperty("--tile-hue-fltr", String(Math.round(188 + vecs.filterVec * 45)));
    tile.style.setProperty("--tile-hue-amp", String(Math.round(132 + vecs.ampVec * 42)));
    tile.style.setProperty("--tile-hue-fx", String(Math.round(16 + vecs.fxVec * 32)));
    tile.innerHTML = `
      <span class="child-num">${idx + 1}</span>
      <button type="button" class="parent-badge" title="${isSelected ? "Selected #" + (selOrder + 1) + " (click to deselect)" : "Select child for next generation"}">
        ${isSelected ? "S" + (selOrder + 1) : "+"}
      </button>
    `;

    // Hold-to-play on child tile: selects child on pointerdown, sustains note while held, releases on pointerup/cancel/lostpointercapture
    bindTileHoldToPlay(tile, () => {
      state.activeIndex = idx;
      grid.querySelectorAll(".child-tile").forEach((elTile, i) => {
        elTile.classList.toggle("active", i === idx);
      });
      updateSelectionLabels();
      renderInspector();
      return patch;
    });

    tile.addEventListener("contextmenu", (ev) => {
      ev.preventDefault();
      toggleChildSelection(idx);
    });

    const selBtn = tile.querySelector(".parent-badge");
    selBtn.addEventListener("pointerdown", (ev) => {
      ev.stopPropagation();
    });
    selBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      toggleChildSelection(idx);
    });

    tile.querySelector(".child-num").after(signature(patch,defs));
    grid.appendChild(tile);
  });

  sortGrid();
  updateSelectionLabels();
}

function toggleParentSelection() {
  state.parentSelected = !state.parentSelected;
  updateSelectionLabels();
}

function toggleChildSelection(idx) {
  const pos = state.selectedChildIndices.indexOf(idx);
  if (pos >= 0) {
    state.selectedChildIndices.splice(pos, 1);
  } else {
    state.selectedChildIndices.push(idx);
  }
  renderGrid();
}

function stripMachinePrefix(name, machineLabel) {
  let clean = String(name || "").trim();
  const candidates = [machineLabel, "FM Tone", "FM Drum", "Wavetone", "Swarmer", "Generic"].filter(Boolean);
  for (const prefix of candidates) {
    const re = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, "\$&")}\s*\d*\s*:\s*`, "i");
    clean = clean.replace(re, "");
  }
  return clean.trim() || name;
}

function stripFxTrackPrefix(name) {
  return String(name || "")
    .replace(/^FX\s*:\s*Track\s*:\s*/i, "")
    .replace(/^Track\s*:\s*/i, "")
    .trim() || name;
}

function stripLfoPrefix(name) {
  return String(name || "")
    .replace(/^LFO\s*\d+\s*:\s*/i, "")
    .trim() || name;
}

function buildParamItemElement(def, patch, displayLabel) {
  const val = patch[def.id] ?? def.default ?? 0;
  const min = def.ccMin ?? 0;
  const max = def.ccMax ?? 127;
  const manualLocked = state.manualLockedIds.has(def.id);
  const groupLocked = !manualLocked && isParamLocked(def, currentLockFlags());
  const locked = manualLocked || groupLocked;
  const badgeText = manualLocked
    ? "LOCK"
    : groupLocked
      ? "GRP"
      : (def.cc !== null && def.cc !== undefined ? `CC${def.cc}` : `N${def.nrpnLsb}`);

  const item = document.createElement("div");
  item.className = "param-item" + (locked ? " locked" : "");
  item.innerHTML = `
    <div class="param-head">
      <span class="param-name" ></span>
      <button type="button" class="lock-btn ${locked ? "locked" : ""}" title="${manualLocked ? "Locked individually (click to unlock)" : groupLocked ? "Locked by group toggle (click to also pin individually)" : "Unlocked (click to lock)"}">
        ${locked ? PADLOCK_CLOSED_SVG : PADLOCK_OPEN_SVG}
        <span>${badgeText}</span>
      </button>
    </div>
    <div class="param-controls">
      <input type="range" min="${min}" max="${max}" value="${val}" />
      <input class="param-val" type="number" step="1" />
    </div>
  `;

  const range = item.querySelector("input[type='range']");
  const readout = item.querySelector(".param-val");
  const lockBtn = item.querySelector(".lock-btn");

  item.querySelector(".param-name").textContent=displayLabel;
  item.querySelector(".param-name").title=def.name;
  wireEditor(item, range, readout, def, patch);
  lockBtn.addEventListener("click", () => {
    if (state.manualLockedIds.has(def.id)) {
      state.manualLockedIds.delete(def.id);
    } else {
      state.manualLockedIds.add(def.id);
    }
    renderInspector();
  });

  return item;
}

function renderInspector() {
  drawEnvelopes();
  const machInfo = DN2_MAP.synthMachines[state.machineKey];
  const machineLabel = machInfo?.label || "Synth";

  el("synSectionTitle").textContent = `SYN: ${machineLabel}`;
  renderCustomCcEditor();
  el("fltrSectionTitle").textContent = "FLTR";

  const synTwoColBody = el("synTwoColBody");
  const fltrBody = el("colFltrBody");
  const ampBody = el("colAmpBody");
  const fxBody = el("colFxBody");
  const lfo1Body = el("colLfo1Body");
  const lfo2Body = el("colLfo2Body");
  const lfo3Body = el("colLfo3Body");

  synTwoColBody.innerHTML = "";
  fltrBody.innerHTML = "";
  ampBody.innerHTML = "";
  fxBody.innerHTML = "";
  lfo1Body.innerHTML = "";
  lfo2Body.innerHTML = "";
  lfo3Body.innerHTML = "";

  const defs = currentParamDefs();
  const patch = currentActivePatch();

  defs.forEach((def) => {
    const group = def.group || "synth";
    if (group === "synth") {
      const label = stripMachinePrefix(def.name, machineLabel);
      synTwoColBody.appendChild(buildParamItemElement(def, patch, label));
    } else if (group === "filter") {
      fltrBody.appendChild(buildParamItemElement(def, patch, def.name));
    } else if (group === "amp") {
      ampBody.appendChild(buildParamItemElement(def, patch, def.name));
    } else if (group === "fx") {
      const label = stripFxTrackPrefix(def.name);
      fxBody.appendChild(buildParamItemElement(def, patch, label));
    } else if (group === "lfo") {
      const label = stripLfoPrefix(def.name);
      const card = buildParamItemElement(def, patch, label);
      if (def.lfoIndex === 1 || /^LFO\s*1\b/i.test(def.name)) {
        lfo1Body.appendChild(card);
      } else if (def.lfoIndex === 2 || /^LFO\s*2\b/i.test(def.name)) {
        lfo2Body.appendChild(card);
      } else {
        lfo3Body.appendChild(card);
      }
    }
  });

}

const MAX_HISTORY_LEVELS = 10;

function captureSnapshot() {
  return {
    studio: studioSnapshot(),
    machineKey: state.machineKey,
    parentPatch: state.parentPatch ? { ...state.parentPatch } : null,
    parentLabel: state.parentLabel,
    parentSelected: Boolean(state.parentSelected),
    cloud: state.cloud.map(p => ({ ...p })),
    activeIndex: state.activeIndex,
    selectedChildIndices: [...state.selectedChildIndices]
  };
}

function applySnapshot(snap) {
  if (!snap) return;
  restoreStudio(snap.studio);
  if (snap.machineKey && DN2_MAP.synthMachines[snap.machineKey]) {
    state.machineKey = snap.machineKey;
    el("machineSelect").value = state.machineKey;
  }
  state.parentPatch = snap.parentPatch ? { ...snap.parentPatch } : null;
  state.parentLabel = snap.parentLabel || state.parentLabel;
  state.parentSelected = Boolean(snap.parentSelected);
  state.cloud = snap.cloud.map(p => ({ ...p }));
  state.activeIndex = snap.activeIndex;
  state.selectedChildIndices = [...snap.selectedChildIndices];
  renderGrid();
  renderGroupLocks();
  renderInspector();
  updateHistoryButtons();
  midi.sendPatch(currentActivePatch(), currentParamDefs(), { machineTypeNrpn: currentMachineNrpn() });
}

function pushUndoSnapshot() {
  state.undoStack.push(captureSnapshot());
  if (state.undoStack.length > MAX_HISTORY_LEVELS) {
    state.undoStack.shift();
  }
  state.redoStack = [];
  updateHistoryButtons();
}

// Applies a new Synth Machine to the current patch while preserving compatible parameters (and supporting Undo)
function applyMachineToCurrentPatch(nextMachineKey, silent=false) {
  const prevMachineKey = state.machineKey;
  if (nextMachineKey === prevMachineKey) return;

  if(!silent) pushUndoSnapshot();

  const prevDefs = currentParamDefs();
  const prevDefaults = createBasePatchValues(prevDefs);
  const nextDefs = getActiveParameterDefs(nextMachineKey, {names:state.customModNames,ccMap:state.customCcMap});
  const nextDefaults = createBasePatchValues(nextDefs);

  const migratePatch = (oldPatch) => {
    const migrated = { ...nextDefaults };
    for (const def of nextDefs) {
      if (oldPatch && oldPatch[def.id] !== undefined && oldPatch[def.id] !== null) {
        const min = def.ccMin ?? 0;
        const max = def.ccMax ?? 127;
        if (def.group === "synth" && nextMachineKey !== prevMachineKey) {
          if (oldPatch[def.id] !== prevDefaults[def.id]) {
            migrated[def.id] = Math.max(min, Math.min(max, Math.round(oldPatch[def.id])));
          }
        } else {
          migrated[def.id] = Math.max(min, Math.min(max, Math.round(oldPatch[def.id])));
        }
      }
    }
    return migrated;
  };

  state.machineKey = nextMachineKey;
  el("machineSelect").value = state.machineKey;

  const mInfo = DN2_MAP.synthMachines[state.machineKey];

  state.parentPatch = migratePatch(state.parentPatch);
  const cleanBaseLabel = state.parentLabel.replace(/\s*\[[^\]]+\]\s*$/, "");
  state.parentLabel = `${cleanBaseLabel} [${mInfo.label}]`;

  if (Array.isArray(state.cloud) && state.cloud.length > 0) {
    state.cloud = state.cloud.map(child => migratePatch(child));
  }

  if(silent)return;
  flashParentAnchor();
  renderGrid();
  renderGroupLocks();
  renderInspector();
  midi.sendPatch(currentActivePatch(), nextDefs, { machineTypeNrpn: currentMachineNrpn() });
  logMsg(`Applied ${mInfo.label} to current patch (Undo restores previous state).`);
}

// Generate behavior:
// - 0 selected children: parent stays unchanged, 16 new children generated from parent
// - 1 selected child: selected child becomes new parent unchanged, 16 children generated with mutation weight
// - 2+ selected children: weighted mix becomes new parent, 16 children generated with mutation weight
// - Selection is cleared after Generate
function handleGenerate() {
  pushUndoSnapshot();
  const defs = currentParamDefs();
  const candidates = getSelectedCandidatePatches(defs);
  const totalSelected = candidates.length;

  let nextParent;
  let logText;

  if (totalSelected === 0) {
    nextParent = { ...(state.parentPatch || createBasePatchValues(defs)) };
    logText = "Generated 16 children from unchanged Parent Patch.";
  } else if (totalSelected === 1 && state.parentSelected) {
    nextParent = { ...(state.parentPatch || createBasePatchValues(defs)) };
    logText = "Generated 16 children from selected Parent Patch.";
  } else if (totalSelected === 1) {
    const idx = state.selectedChildIndices[0];
    nextParent = { ...(state.cloud[idx] || state.parentPatch || createBasePatchValues(defs)) };
    state.parentPatch = nextParent;
    state.parentLabel = `Promoted from Child ${idx + 1}`;
    flashParentAnchor();
    logText = `Child ${idx + 1} became new Parent Patch; generated 16 children.`;
  } else {
    nextParent = mixSelection(candidates, defs);
    state.parentPatch = nextParent;
    const parts = [];
    if (state.parentSelected) parts.push("Parent");
    state.selectedChildIndices.forEach(i => parts.push(String(i + 1)));
    const labelStr = parts.join(" + ");
    state.parentLabel = `Blended (${labelStr})`;
    flashParentAnchor();
    logText = `${el("mode").value} mix of (${labelStr}) became new Parent Patch; generated 16 children.`;
  }

  if (!el("fixed").checked) rollSeed();
  state.cloud = generateCloud16(nextParent, defs, {
    mutationAmount: state.mutationAmount,
    xyTimbre: state.xyTimbre,
    xyEnv: state.xyEnv,
    ...generationSettings(), lockFlags: currentLockFlags()
  });
  state.parentSelected = false;
  state.selectedChildIndices = [];
  state.activeIndex = -1;

  renderGrid();
  renderInspector();
  midi.sendPatch(state.parentPatch, defs, { machineTypeNrpn: currentMachineNrpn() });
  logMsg(logText);
  rememberGeneration();
}

function handleInitPatch() {
  pushUndoSnapshot();

  const defs = currentParamDefs();
  const basePatch = createBasePatchValues(defs);
  const mLabel = DN2_MAP.synthMachines[state.machineKey]?.label || state.machineKey;

  if (state.activeIndex >= 0 && state.cloud[state.activeIndex]) {
    state.cloud[state.activeIndex] = basePatch;
  } else {
    state.parentPatch = basePatch;
    state.parentLabel = `Init [${mLabel}]`;
    flashParentAnchor();
  }

  renderGrid();
  renderGroupLocks();
  renderInspector();
  midi.sendPatch(basePatch, defs, { machineTypeNrpn: currentMachineNrpn() });
  logMsg(`Initialized patch to defaults [${mLabel}] on Ch ${midi.channel}`);
}

function handleRandomizeAll() {
  pushUndoSnapshot();

  const resolvedCur = resolveMachineKey(state.machineKey);
  const canRandomizeMachine = !state.lockMachine && resolvedCur !== "custom_cc";
  let switchedMachineLabel = null;

  if (canRandomizeMachine) {
    const standardMachines = Object.keys(DN2_MAP.synthMachines).filter(k => k !== "custom_cc");
    if (standardMachines.length > 0) {
      const pickedKey = standardMachines[Math.floor(Math.random() * standardMachines.length)];
      if (pickedKey !== resolvedCur) {
        applyMachineToCurrentPatch(pickedKey,true);
        el("machineSelect").value = state.machineKey;
        switchedMachineLabel = DN2_MAP.synthMachines[pickedKey]?.label || pickedKey;
      }
    }
  }

  const defs = currentParamDefs();
  const base = currentActivePatch();
  const randomized = randomizeAllParams(base, defs, currentLockFlags());

  if (state.activeIndex >= 0 && state.cloud[state.activeIndex]) {
    state.cloud[state.activeIndex] = randomized;
  } else {
    state.parentPatch = randomized;
    const mLabel = DN2_MAP.synthMachines[state.machineKey]?.label || state.machineKey;
    state.parentLabel = switchedMachineLabel ? `Randomized Parent [${mLabel}]` : "Randomized Parent";
    flashParentAnchor();
  }

  renderGrid();
  renderGroupLocks();
  renderInspector();
  midi.sendPatch(randomized, defs, { machineTypeNrpn: currentMachineNrpn() });
  const machNote = switchedMachineLabel ? ` + switched machine to ${switchedMachineLabel}` : "";
  logMsg(`Randomized all unlocked parameters on ${getActiveTargetName()}${machNote}.`);
}

function loadPresetById(presetId, sendImmediately = true, autoCollapseDrawer = false) {
  const preset = poolStore.getById(presetId);
  if (!preset) return;

  if (state.parentPatch) {
    pushUndoSnapshot();
  }

  if (!state.lockMachine) {
    state.machineKey = resolveMachineKey(preset.machine);
    el("machineSelect").value = state.machineKey;
  } else {
    logMsg(`Lock Machine active: kept "${DN2_MAP.synthMachines[state.machineKey]?.label || state.machineKey}" when loading "${preset.name}".`);
  }

  if (preset.xyTimbre) {
    state.xyTimbre = { ...preset.xyTimbre };
    syncXyVisuals("timbre");
  }
  if (preset.xyEnv) {
    state.xyEnv = { ...preset.xyEnv };
    syncXyVisuals("env");
  }

  const defs = currentParamDefs();
  const parentVals = createBasePatchValues(defs);
  for (const [k, v] of Object.entries(preset.values || {})) {
    const def=defs.find(d=>d.id===k);
    if(def && Number.isFinite(v))parentVals[k]=quantize(v,def);
  }

  const mInfo = DN2_MAP.synthMachines[state.machineKey];
  session.branch=0;
  state.parentPatch = parentVals;
  state.parentLabel = `${preset.name} (${mInfo.label})`;
  state.parentSelected = false;
  state.selectedChildIndices = [];
  state.cloud = generateCloud16(parentVals, defs, {
    mutationAmount: state.mutationAmount,
    xyTimbre: state.xyTimbre,
    xyEnv: state.xyEnv,
    ...generationSettings(), lockFlags: currentLockFlags()
  });
  state.activeIndex = -1;

  flashParentAnchor();
  renderGrid();
  renderGroupLocks();
  renderInspector();

  if (sendImmediately) {
    midi.sendPatch(state.parentPatch, defs, { machineTypeNrpn: currentMachineNrpn() });
  }
  logMsg(`Loaded "${preset.name}" (${mInfo.label}) as Parent Patch + 16 children.`);
}

function setupXyPad(padId, puckId, readoutId, stateKey) {
  const pad = el(padId);
  const puck = el(puckId);
  const readout = el(readoutId);
  let dragging = false;

  const updateFromClient = (clientX, clientY) => {
    const rect = pad.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const yTopToBottom = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    const y = 1 - yTopToBottom;
    state[stateKey] = { x, y };
    liveXY();
    puck.style.left = `${(x * 100).toFixed(1)}%`;
    puck.style.top = `${(yTopToBottom * 100).toFixed(1)}%`;
    readout.textContent = `${Math.round(x * 100)}% · ${Math.round(y * 100)}%`;
  };

  pad.addEventListener("pointerdown", (e) => {
    dragging = true;
    pad.setPointerCapture(e.pointerId);
    updateFromClient(e.clientX, e.clientY);
  });

  pad.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    updateFromClient(e.clientX, e.clientY);
  });

  pad.addEventListener("lostpointercapture", () => { dragging=false; });
  pad.addEventListener("pointerup", () => {
    const finishDrag = () => {
    if (!dragging) return;
    dragging = false;
    endLiveXY();
  };

  pad.addEventListener("lostpointercapture", finishDrag);
  pad.addEventListener("pointerup", finishDrag);
  pad.addEventListener("pointercancel", finishDrag);
  });
}

function syncXyVisuals(which) {
  if (which === "timbre") {
    el("xyTimbrePuck").style.left = `${(state.xyTimbre.x * 100).toFixed(1)}%`;
    el("xyTimbrePuck").style.top = `${((1 - state.xyTimbre.y) * 100).toFixed(1)}%`;
    el("xyTimbreReadout").textContent = `${Math.round(state.xyTimbre.x * 100)}% · ${Math.round(state.xyTimbre.y * 100)}%`;
  } else if (which === "env") {
    el("xyEnvPuck").style.left = `${(state.xyEnv.x * 100).toFixed(1)}%`;
    el("xyEnvPuck").style.top = `${((1 - state.xyEnv.y) * 100).toFixed(1)}%`;
    el("xyEnvReadout").textContent = `${Math.round(state.xyEnv.x * 100)}% · ${Math.round(state.xyEnv.y * 100)}%`;
  }
}

let saveToastFadeTimer = null;
let saveToastHideTimer = null;

function triggerBlobDownload(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function triggerJsonDownload(filename, jsonString) {
  triggerBlobDownload(filename, new Blob([jsonString], { type: "application/json" }));
}

function clearSaveToastTimers() {
  if (saveToastFadeTimer) {
    clearTimeout(saveToastFadeTimer);
    saveToastFadeTimer = null;
  }
  if (saveToastHideTimer) {
    clearTimeout(saveToastHideTimer);
    saveToastHideTimer = null;
  }
}

function hideSaveToast() {
  clearSaveToastTimers();
  const banner = el("saveToastBanner");
  banner.classList.remove("fading");
  banner.classList.add("hidden");
  el("saveToastRenameRow").classList.add("hidden");
  el("saveToastActions").classList.remove("hidden");
}

function scheduleSaveToastAutoFade(delayMs = 4500) {
  clearSaveToastTimers();
  const banner = el("saveToastBanner");
  banner.classList.remove("fading");
  saveToastFadeTimer = setTimeout(() => {
    banner.classList.add("fading");
    saveToastHideTimer = setTimeout(() => {
      hideSaveToast();
    }, 460);
  }, delayMs);
}

function showSaveToastForPreset(preset) {
  state.lastSavedPresetId = preset.id;
  el("saveToastText").textContent = `Preset "${preset.name}" saved to preset pool`;
  el("saveToastRenameInput").value = preset.name;
  el("saveToastRenameRow").classList.add("hidden");
  el("saveToastActions").classList.remove("hidden");
  const banner = el("saveToastBanner");
  banner.classList.remove("hidden", "fading");
  scheduleSaveToastAutoFade(4800);
}

function saveCurrentPatchWithToast() {
  const mLabel = DN2_MAP.synthMachines[state.machineKey]?.label || state.machineKey;
  const defaultName = `${mLabel} Patch`;
  const saved = poolStore.saveMainPatch({
    name: defaultName,
    machine: state.machineKey,
    xyTimbre: state.xyTimbre,
    xyEnv: state.xyEnv,
    values: currentActivePatch()
  });

  showSaveToastForPreset(saved);
  logMsg(`Saved ${getActiveTargetName()} as "${saved.name}" in Preset Pool.`);
}

function hideDownloadChoiceBar() {
  state.downloadTargetPresetId = null;
  el("downloadChoiceBar").classList.add("hidden");
}

function showDownloadChoiceBar(preset) {
  state.downloadTargetPresetId = preset.id;
  const userCount = poolStore.getUserPresets().length;
  el("downloadChoiceText").textContent = `Download "${preset.name}" or all ${userCount} user preset(s) (factory presets excluded)?`;
  el("dlAllUserPresetsBtn").disabled = userCount === 0;
  el("dlAllUserPresetsBtn").textContent = `All My Presets (${userCount})`;
  el("downloadChoiceBar").classList.remove("hidden");
}

function updateUserBankSelectionControls() {
  const userPresets = poolStore.getUserPresets();
  const validUserIds = new Set(userPresets.map(p => p.id));
  for (const id of Array.from(state.selectedUserPresetIds)) {
    if (!validUserIds.has(id)) {
      state.selectedUserPresetIds.delete(id);
    }
  }

  const toggleBtn = el("toggleUserBankSelectBtn");
  const dlZipBtn = el("downloadSelectedBankBtn");
  const cancelBtn = el("cancelUserBankSelectBtn");

  toggleBtn.disabled = userPresets.length === 0;
  if (state.userBankSelectMode) {
    toggleBtn.classList.add("hidden");
    dlZipBtn.classList.remove("hidden");
    cancelBtn.classList.remove("hidden");
    const count = state.selectedUserPresetIds.size;
    dlZipBtn.textContent = `Download ZIP (${count})`;
    dlZipBtn.disabled = count === 0;
  } else {
    toggleBtn.classList.remove("hidden");
    dlZipBtn.classList.add("hidden");
    cancelBtn.classList.add("hidden");
  }
}

function enterUserBankSelectMode() {
  const userPresets = poolStore.getUserPresets();
  if (userPresets.length === 0) return;
  state.userBankSelectMode = true;
  state.selectedUserPresetIds = new Set(userPresets.map(p => p.id));
  renderPresetPool();
}

function exitUserBankSelectMode() {
  state.userBankSelectMode = false;
  state.selectedUserPresetIds.clear();
  renderPresetPool();
}

function openPresetPoolModal(highlightId = null) {
  state.editingPresetId = null;
  state.highlightedPresetId = highlightId;
  state.userBankSelectMode = false;
  state.selectedUserPresetIds.clear();
  el("poolSearchInput").value = "";
  renderPresetPool();
  el("presetPoolBackdrop").classList.remove("hidden");
  if (highlightId) {
    requestAnimationFrame(() => {
      const targetRow = el("presetPoolList").querySelector(`[data-preset-id="${highlightId}"]`);
      if (targetRow) {
        targetRow.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    });
  }
}

function renderPresetPool() {
  const listEl = el("presetPoolList");
  const query = (el("poolSearchInput").value || "").trim().toLowerCase();
  const all = poolStore.getAll();
  const userCount = poolStore.getUserPresets().length;
  const factoryCount = all.length - userCount;

  el("poolCountCaption").textContent = `${all.length} total (${userCount} user · ${factoryCount} factory) · Hold Preview to sustain note`;
  hideDownloadChoiceBar();
  updateUserBankSelectionControls();

  const filtered = all.filter((item) => {
    if (!query) return true;
    const mLabel = (DN2_MAP.synthMachines[item.machine]?.label || item.machine).toLowerCase();
    return item.name.toLowerCase().includes(query) || mLabel.includes(query);
  });

  listEl.innerHTML = "";
  if (filtered.length === 0) {
    listEl.innerHTML = `<div class="preset-sub" style="padding:12px; text-align:center;">No matching presets found.</div>`;
    return;
  }

  filtered.forEach((item) => {
    const row = document.createElement("div");
    const isFactory = item.origin === "factory";
    row.dataset.presetId = item.id;
    row.className = `preset-row ${isFactory ? "factory" : "user"}${state.highlightedPresetId === item.id ? " highlighted-preset" : ""}`;

    if (state.userBankSelectMode && !isFactory) {
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.className = "preset-select-cb";
      cb.checked = state.selectedUserPresetIds.has(item.id);
      cb.title = `Include "${item.name}" in .zip download`;
      cb.addEventListener("change", () => {
        if (cb.checked) {
          state.selectedUserPresetIds.add(item.id);
        } else {
          state.selectedUserPresetIds.delete(item.id);
        }
        updateUserBankSelectionControls();
      });
      row.appendChild(cb);
    }

    const mLabel = DN2_MAP.synthMachines[item.machine]?.label || item.machine;
    const isRenaming = state.editingPresetId === item.id;

    const meta = document.createElement("div");
    meta.className = "preset-meta";

    const titleLine = document.createElement("div");
    titleLine.className = "preset-title-line";

    if (isRenaming) {
      const inp = document.createElement("input");
      inp.type = "text";
      inp.className = "preset-rename-input";
      inp.value = item.name;
      const finishRename = () => {
        if (inp.value.trim()) {
          poolStore.renamePreset(item.id, inp.value.trim());
        }
        state.editingPresetId = null;
        renderPresetPool();
      };
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") finishRename();
        if (e.key === "Escape") {
          state.editingPresetId = null;
          renderPresetPool();
        }
      });
      inp.addEventListener("blur", finishRename);
      titleLine.appendChild(inp);
      setTimeout(() => { inp.focus(); inp.select(); }, 0);
    } else {
      const nameSpan = document.createElement("span");
      nameSpan.className = "preset-name";
      nameSpan.textContent = item.name;
      titleLine.appendChild(nameSpan);
    }

    const badge = document.createElement("span");
    badge.className = `preset-origin-badge ${isFactory ? "factory" : "user"}`;
    badge.textContent = isFactory ? "Factory" : "User";
    titleLine.appendChild(badge);

    const sub = document.createElement("div");
    sub.className = "preset-sub";
    sub.textContent = `${mLabel} · ${item.savedAt}`;

    meta.appendChild(titleLine);
    meta.appendChild(sub);

    const actions = document.createElement("div");
    actions.className = "preset-actions";

    // Hold Preview inside Preset Pool
    const previewBtn = document.createElement("button");
    previewBtn.type = "button";
    previewBtn.className = "cyan-btn";
    previewBtn.textContent = "Preview";
    previewBtn.title = "Hold down to send preset and sustain note; release to stop";

    const startPoolPreview = (e) => {
      e.preventDefault();
      if (previewBtn.classList.contains("holding")) return;
      previewBtn.classList.add("holding");
      try { previewBtn.setPointerCapture(e.pointerId); } catch {}
      const machKey = state.lockMachine ? resolveMachineKey(state.machineKey) : resolveMachineKey(item.machine);
      const defs = getActiveParameterDefs(machKey, { names: state.customModNames, ccMap: state.customCcMap });
      const fullValues = createBasePatchValues(defs);
      Object.assign(fullValues, item.values || {});
      midi.sendPatch(fullValues, defs, {
        machineTypeNrpn: getMachineTypeNrpnForKey(machKey, true)
      });
      midi.gateOnNotes(getSelectedNotes(), 105);
      logMsg(`Previewing preset "${item.name}" — Gate ON`);
    };

    const stopPoolPreview = () => {
      if (!previewBtn.classList.contains("holding") && midi.activeGateNotes.size === 0) return;
      previewBtn.classList.remove("holding");
      const released = midi.releaseAllGateNotes();
      if (released.length > 0) {
        logMsg(`Preset preview Gate OFF`);
      }
    };

    previewBtn.addEventListener("pointerdown", startPoolPreview);
    previewBtn.addEventListener("pointerup", stopPoolPreview);
    previewBtn.addEventListener("pointercancel", stopPoolPreview);
    previewBtn.addEventListener("lostpointercapture", stopPoolPreview);

    const loadBtn = document.createElement("button");
    loadBtn.type = "button";
    loadBtn.className = "primary";
    loadBtn.textContent = "Load";
    loadBtn.addEventListener("click", () => {
      stopPoolPreview();
      state.highlightedPresetId = null;
      el("presetPoolBackdrop").classList.add("hidden");
      loadPresetById(item.id, true, false);
    });

    const renameBtn = document.createElement("button");
    renameBtn.type = "button";
    renameBtn.textContent = "Rename";
    renameBtn.addEventListener("click", () => {
      state.editingPresetId = item.id;
      renderPresetPool();
    });

    const dlBtn = document.createElement("button");
    dlBtn.type = "button";
    dlBtn.textContent = "Download";
    dlBtn.addEventListener("click", () => {
      showDownloadChoiceBar(item);
    });

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.textContent = "Delete";
    delBtn.addEventListener("click", () => {
      poolStore.deletePreset(item.id);
      state.selectedUserPresetIds.delete(item.id);
      if (state.highlightedPresetId === item.id) {
        state.highlightedPresetId = null;
      }
      renderPresetPool();
      logMsg(`Removed "${item.name}" from Preset Pool.`);
    });

    actions.appendChild(previewBtn);
    actions.appendChild(loadBtn);
    actions.appendChild(renameBtn);
    actions.appendChild(dlBtn);
    actions.appendChild(delBtn);

    row.appendChild(meta);
    row.appendChild(actions);
    listEl.appendChild(row);
  });
}

function bindEvents() {
  midi.onStatusChange = (text, ok) => {
    el("midiStatusText").textContent = text;
    el("midiStatus").className = "status-pill" + (ok ? " ok" : "");

    const sel = el("midiOutSelect");
    const prev = sel.value;
    sel.innerHTML = "";
    midi.outputs.forEach((o) => {
      const opt = document.createElement("option");
      opt.value = o.id;
      opt.textContent = o.name;
      sel.appendChild(opt);
    });
    if (midi.selectedOutputId) sel.value = midi.selectedOutputId;
    else if (prev) sel.value = prev;
  };

  midi.onLog = logMsg;

  // Bottom collapsible row toggles
  el("toggleSynRowBtn").addEventListener("click", () => setSynRowOpen(!state.synRowOpen));
  document.querySelectorAll("[data-row2-toggle]").forEach((btn) => {
    btn.addEventListener("click", () => setRow2Open(!state.row2Open));
  });
  el("toggleModRowBtn").addEventListener("click", () => setModRowOpen(!state.modRowOpen));

  // Help popover
  el("helpToggleBtn").addEventListener("click", () => el("helpPopover").classList.toggle("hidden"));
  el("closeHelpBtn").addEventListener("click", () => el("helpPopover").classList.add("hidden"));

  // Note & Chord selector popover
  el("noteSelectorBtn").addEventListener("click", (e) => {
    e.stopPropagation();
    el("noteSelectorPopover").classList.toggle("hidden");
  });
  el("noteSelectorPopover").addEventListener("click", (e) => e.stopPropagation());
  document.addEventListener("click", () => {
    el("noteSelectorPopover").classList.add("hidden");
  });

  el("rootNoteSelect").addEventListener("change", (e) => {
    state.rootNoteName = e.target.value;
    updateNoteSelectorDisplay();
  });
  el("octaveSelect").addEventListener("change", (e) => {
    const parsed = parseInt(e.target.value, 10);
    state.octave = Number.isNaN(parsed) ? 4 : parsed;
    updateNoteSelectorDisplay();
  });
  document.querySelectorAll(".voicing-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.voicing = btn.dataset.voicing;
      document.querySelectorAll(".voicing-btn").forEach(b => b.classList.toggle("active", b === btn));
      updateNoteSelectorDisplay();
    });
  });

  // Hold preview helper for any hold button
  const bindHoldButton = (btn, patchResolver, logPrefix) => {
    const startHold = (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      if (btn.classList.contains("holding")) return;
      btn.classList.add("holding");
      try { btn.setPointerCapture(e.pointerId); } catch {}
      const targetPatch = patchResolver();
      midi.sendPatch(targetPatch, currentParamDefs(), { machineTypeNrpn: currentMachineNrpn() });
      const notes = getSelectedNotes();
      midi.gateOnNotes(notes, 105);
      logMsg(`${logPrefix} Gate ON (${notes.join(", ")})`);
    };

    const stopHold = () => {
      if (btn.classList.contains("holding")) {
        btn.classList.remove("holding");
      }
      const released = midi.releaseAllGateNotes();
      if (released.length > 0) {
        logMsg(`${logPrefix} Gate OFF`);
      }
    };

    btn.addEventListener("pointerdown", startHold);
    btn.addEventListener("pointerup", stopHold);
    btn.addEventListener("pointercancel", stopHold);
    btn.addEventListener("lostpointercapture", stopHold);
    return stopHold;
  };

  const stopTopHold = bindHoldButton(
    el("previewGateBtn"),
    () => currentActivePatch(),
    "Preview"
  );

  const stopNextParentHold = bindHoldButton(
    el("previewNextParentBtn"),
    () => computeNextParentPatch(),
    "Preview Next Parent"
  );

  // Parent Patch Anchor Bar: event-driven hold-to-play + '+' toggle for Parent + Child breeding
  const parentAnchorBar = el("parentAnchorBar");
  bindTileHoldToPlay(parentAnchorBar, () => {
    state.activeIndex = -1;
    renderGrid();
    renderInspector();
    return state.parentPatch || currentActivePatch();
  });

  parentAnchorBar.addEventListener("contextmenu", (ev) => {
    ev.preventDefault();
    toggleParentSelection();
  });

  const parentSelectBtn = el("parentSelectBtn");
  if (parentSelectBtn) {
    parentSelectBtn.addEventListener("pointerdown", (ev) => {
      ev.stopPropagation();
    });
    parentSelectBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      toggleParentSelection();
    });
  }

  // Global safety listeners so held gate notes always release cleanly on window/focus/visibility/key events
  const releaseAllActiveHolds = () => {
    stopTopHold();
    stopNextParentHold();
    parentAnchorBar.classList.remove("holding");
    document.querySelectorAll(".child-tile.holding").forEach(t => t.classList.remove("holding"));
    midi.releaseAllGateNotes();
  };

  window.addEventListener("pointerup", releaseAllActiveHolds);
  window.addEventListener("pointercancel", releaseAllActiveHolds);
  window.addEventListener("blur", releaseAllActiveHolds);
  window.addEventListener("pagehide", releaseAllActiveHolds);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      releaseAllActiveHolds();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      el("noteSelectorPopover").classList.add("hidden");
      hideSaveToast();
      state.highlightedPresetId = null;
      state.userBankSelectMode = false;
      el("presetPoolBackdrop").classList.add("hidden");
      releaseAllActiveHolds();
    }
  });

  el("midiOutSelect").addEventListener("change", (e) => midi.setOutput(e.target.value));
  el("midiChInput").addEventListener("change", (e) => midi.setChannel(e.target.value));
  el("triggerOnSelectCb").addEventListener("change", (e) => {
    state.triggerOnSelect = e.target.checked;
    logMsg(`Play on Click ${state.triggerOnSelect ? "ENABLED" : "DISABLED"}.`);
  });

  // Machine selector applies synth architecture to current patch (Undo restores previous state)
  el("machineSelect").addEventListener("change", (e) => {
    applyMachineToCurrentPatch(e.target.value);
  });

  el("lockMachineBtn").addEventListener("click", () => {
    state.lockMachine = !state.lockMachine;
    updateLockMachineUI();
    logMsg(`Machine Lock ${state.lockMachine ? "ENABLED" : "DISABLED"}.`);
  });

  el("resetCustomCcBtn").addEventListener("click", () => {
    state.customCcMap = getCustomCcDefaultMap();
    renderCustomCcEditor();
    renderInspector();
    midi.sendPatch(currentActivePatch(), currentParamDefs(), { machineTypeNrpn: currentMachineNrpn() });
    logMsg("Reset Custom CC assignments to sensible defaults.");
  });

  el("savePresetBtn").addEventListener("click", saveCurrentPatchWithToast);

  const toastBanner = el("saveToastBanner");
  toastBanner.addEventListener("pointerenter", () => {
    clearSaveToastTimers();
    toastBanner.classList.remove("fading");
  });
  toastBanner.addEventListener("pointerleave", () => {
    if (!toastBanner.classList.contains("hidden") && el("saveToastRenameRow").classList.contains("hidden")) {
      scheduleSaveToastAutoFade(2800);
    }
  });

  el("saveToastShowBtn").addEventListener("click", () => {
    const targetId = state.lastSavedPresetId;
    hideSaveToast();
    openPresetPoolModal(targetId);
  });

  el("saveToastRenameBtn").addEventListener("click", () => {
    clearSaveToastTimers();
    toastBanner.classList.remove("fading");
    const preset = poolStore.getById(state.lastSavedPresetId);
    if (!preset) return;
    el("saveToastRenameInput").value = preset.name;
    el("saveToastActions").classList.add("hidden");
    el("saveToastRenameRow").classList.remove("hidden");
    el("saveToastRenameInput").focus();
    el("saveToastRenameInput").select();
  });

  const commitToastRename = () => {
    const newName = el("saveToastRenameInput").value.trim();
    if (newName && state.lastSavedPresetId) {
      poolStore.renamePreset(state.lastSavedPresetId, newName);
      el("saveToastText").textContent = `Preset "${newName}" saved to preset pool`;
      logMsg(`Renamed saved preset to "${newName}".`);
    }
    el("saveToastRenameRow").classList.add("hidden");
    el("saveToastActions").classList.remove("hidden");
    scheduleSaveToastAutoFade(3600);
  };

  el("saveToastRenameApplyBtn").addEventListener("click", commitToastRename);
  el("saveToastRenameCancelBtn").addEventListener("click", () => {
    el("saveToastRenameRow").classList.add("hidden");
    el("saveToastActions").classList.remove("hidden");
    scheduleSaveToastAutoFade(3200);
  });
  el("saveToastRenameInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commitToastRename();
    } else if (e.key === "Escape") {
      e.preventDefault();
      el("saveToastRenameRow").classList.add("hidden");
      el("saveToastActions").classList.remove("hidden");
      scheduleSaveToastAutoFade(3200);
    }
  });

  el("saveToastDownloadBtn").addEventListener("click", () => {
    const preset = poolStore.getById(state.lastSavedPresetId);
    if (!preset) return;
    const safeSlug = preset.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "dn2-patch";
    triggerJsonDownload(`${safeSlug}.json`, poolStore.exportSingleJSON(preset));
    logMsg(`Downloaded single preset file "${safeSlug}.json".`);
    scheduleSaveToastAutoFade(2400);
  });

  el("saveToastDeleteBtn").addEventListener("click", () => {
    const preset = poolStore.getById(state.lastSavedPresetId);
    if (preset) {
      poolStore.deletePreset(preset.id);
      logMsg(`Deleted "${preset.name}" from Preset Pool.`);
    }
    state.lastSavedPresetId = null;
    hideSaveToast();
  });

  el("saveToastCloseBtn").addEventListener("click", hideSaveToast);

  el("openPoolBtn").addEventListener("click", () => openPresetPoolModal(null));

  el("closePoolBtn").addEventListener("click", () => {
    midi.releaseAllGateNotes();
    state.editingPresetId = null;
    state.highlightedPresetId = null;
    state.userBankSelectMode = false;
    el("presetPoolBackdrop").classList.add("hidden");
  });

  el("presetPoolBackdrop").addEventListener("click", (e) => {
    if (e.target === el("presetPoolBackdrop")) {
      midi.releaseAllGateNotes();
      state.editingPresetId = null;
      state.highlightedPresetId = null;
      state.userBankSelectMode = false;
      el("presetPoolBackdrop").classList.add("hidden");
    }
  });

  el("toggleUserBankSelectBtn").addEventListener("click", enterUserBankSelectMode);
  el("cancelUserBankSelectBtn").addEventListener("click", exitUserBankSelectMode);
  el("downloadSelectedBankBtn").addEventListener("click", () => {
    const selectedPresets = poolStore.getUserPresets().filter(p => state.selectedUserPresetIds.has(p.id));
    if (selectedPresets.length === 0) return;
    const zipBlob = poolStore.exportPresetsZipBlob(selectedPresets);
    triggerBlobDownload("dn2-user-bank.zip", zipBlob);
    logMsg(`Downloaded ${selectedPresets.length} user preset(s) as dn2-user-bank.zip.`);
    exitUserBankSelectMode();
  });

  el("poolSearchInput").addEventListener("input", renderPresetPool);

  el("loadFilesBtn").addEventListener("click", () => el("loadPresetFilesInput").click());
  el("loadPresetFilesInput").addEventListener("change", async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    let totalImported = 0;
    for (const file of files) {
      try {
        if (file.name.toLowerCase().endsWith(".zip")) {
          const buf = await file.arrayBuffer();
          const added = await poolStore.importFromZipBuffer(buf);
          totalImported += added.length;
        } else {
          const text = await file.text();
          const added = poolStore.importFromJSONText(text);
          totalImported += added.length;
        }
      } catch (err) {
        logMsg(`Failed to load "${file.name}": ${err.message}`);
      }
    }
    renderPresetPool();
    if (totalImported > 0) {
      logMsg(`Loaded ${totalImported} preset(s) from ${files.length} file(s) into Preset Pool.`);
    }
    e.target.value = "";
  });

  el("cancelDownloadChoiceBtn").addEventListener("click", hideDownloadChoiceBar);

  el("dlSinglePresetBtn").addEventListener("click", () => {
    const target = poolStore.getById(state.downloadTargetPresetId);
    if (!target) return;
    const slug = target.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "dn2-preset";
    triggerJsonDownload(`${slug}.json`, poolStore.exportSingleJSON(target));
    logMsg(`Downloaded preset "${target.name}" (${slug}.json).`);
    hideDownloadChoiceBar();
  });

  el("dlAllUserPresetsBtn").addEventListener("click", () => {
    const userItems = poolStore.getUserPresets();
    if (userItems.length === 0) return;
    triggerJsonDownload("dn2-user-presets.json", poolStore.exportAllUserPresetsJSON());
    logMsg(`Downloaded ${userItems.length} user preset(s) to dn2-user-presets.json (factory presets excluded).`);
    hideDownloadChoiceBar();
  });

  el("undoGenBtn").addEventListener("click", () => {
    if (state.undoStack.length === 0) return;
    state.redoStack.push(captureSnapshot());
    if (state.redoStack.length > MAX_HISTORY_LEVELS) {
      state.redoStack.shift();
    }
    const snapToApply = state.undoStack.pop();
    applySnapshot(snapToApply);
    logMsg(`Undid change (${state.undoStack.length} undo step(s) remaining).`);
  });

  el("redoGenBtn").addEventListener("click", () => {
    if (state.redoStack.length === 0) return;
    state.undoStack.push(captureSnapshot());
    if (state.undoStack.length > MAX_HISTORY_LEVELS) {
      state.undoStack.shift();
    }
    const snapToApply = state.redoStack.pop();
    applySnapshot(snapToApply);
    logMsg(`Redid change (${state.redoStack.length} redo step(s) remaining).`);
  });

  el("mutationSlider").addEventListener("input", (e) => {
    const pct = parseInt(e.target.value, 10);
    state.mutationAmount = pct / 100;
    el("mutationVal").textContent = `${pct}%`;
  });

  el("randomizeAllBtn").addEventListener("click", handleRandomizeAll);
  el("initPatchBtn").addEventListener("click", handleInitPatch);
  el("generateBtn").addEventListener("click", handleGenerate);

  el("resetXyBtn").addEventListener("click", () => {
    state.xyTimbre = { x: 0.5, y: 0.5 };
    state.xyEnv = { x: 0.5, y: 0.5 };
    syncXyVisuals("timbre");
    syncXyVisuals("env");
  });

  renderGroupLocks();

  el("resendPatchBtn").addEventListener("click", () => {
    midi.sendPatch(currentActivePatch(), currentParamDefs(), { machineTypeNrpn: currentMachineNrpn() });
  });
}

(async function initApp() {
  await poolStore.init();

  populateNoteSelector();
  populateSelectors();
  updateLockMachineUI();
  setupXyPad("xyTimbrePad", "xyTimbrePuck", "xyTimbreReadout", "xyTimbre");
  setupXyPad("xyEnvPad", "xyEnvPuck", "xyEnvReadout", "xyEnv");
  initStudio();
  bindEvents();

  setSynRowOpen(true);
  setRow2Open(true);
  setModRowOpen(true);

  state.xyTimbre = { x: 0.5, y: 0.5 };
  state.xyEnv = { x: 0.5, y: 0.5 };
  syncXyVisuals("timbre");
  syncXyVisuals("env");

  const startupPreset = poolStore.getById("preset_neutral_fm_voice") || poolStore.getAll()[0];
  if (startupPreset) {
    loadPresetById(startupPreset.id, false, false);
    state.xyTimbre = { x: 0.5, y: 0.5 };
    state.xyEnv = { x: 0.5, y: 0.5 };
    syncXyVisuals("timbre");
    syncXyVisuals("env");
  } else {
    const defs = currentParamDefs();
    state.parentPatch = createBasePatchValues(defs);
    state.cloud = generateCloud16(state.parentPatch, defs, {
      mutationAmount: state.mutationAmount,
      xyTimbre: state.xyTimbre,
      xyEnv: state.xyEnv,
      ...generationSettings(), lockFlags: currentLockFlags()
    });
    renderGrid();
    renderInspector();
  }

  updateHistoryButtons();

  // Silent boot: initialize Web MIDI ports without transmitting patch or note MIDI until user triggers sound
  await midi.init();
  registerServiceWorker();
})();