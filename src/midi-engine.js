// Unidirectional Web MIDI Engine for Elektron Digitone II
// Default MIDI Out Channel: 10 (Auto Channel -> 0-indexed channel 9)
// Sends CC for standard parameters and NRPN strictly where required (Machine Type, LFO 3, FM Tone Ratio B)

class MidiEngine {
  constructor() {
    this.midiAccess = null;
    this.outputs = [];
    this.selectedOutputId = null;
    this.channel = 10; // 1..16 (default 10 = Auto Channel)
    this.onStatusChange = null;
    this.onLog = null;
    this.activeGateNotes = new Set(); // Notes currently held via gate events
  }

async init() {
    if (!navigator.requestMIDIAccess) {
      this._emitStatus("Web MIDI unsupported (use Chrome, Edge, or Brave)", false);
      return false;
    }
    try {
      this.midiAccess = await navigator.requestMIDIAccess({ sysex: false });
      this._refreshOutputs();
      this.midiAccess.onstatechange = () => this._refreshOutputs();
      return true;
    } catch (err) {
      this._emitStatus("MIDI access denied: " + err.message, false);
      return false;
    }
  }

  _refreshOutputs() {
    if (!this.midiAccess) return;
    const list = [];
    this.midiAccess.outputs.forEach((port) => {
      list.push({ id: port.id, name: port.name || "MIDI Output", manufacturer: port.manufacturer || "" });
    });
    this.outputs = list;

    if (!this.selectedOutputId && list.length > 0) {
      const dn = list.find(o => /digitone|elektron/i.test(o.name));
      this.selectedOutputId = dn ? dn.id : list[0].id;
    } else if (this.selectedOutputId && !list.some(o => o.id === this.selectedOutputId)) {
      this.selectedOutputId = list.length > 0 ? list[0].id : null;
    }

    const active = this.getSelectedOutput();
    if (active) {
      this._emitStatus(`${active.name} · Ch ${this.channel}`, true);
    } else {
      this._emitStatus("No MIDI Out port detected", false);
    }
  }

  getSelectedOutput() {
    if (!this.midiAccess || !this.selectedOutputId) return null;
    return this.midiAccess.outputs.get(this.selectedOutputId) || null;
  }

  setOutput(id) {
    if (this.activeGateNotes.size > 0) {
      this.releaseAllGateNotes();
    }
    this.selectedOutputId = id;
    const active = this.getSelectedOutput();
    this._emitStatus(active ? `${active.name} · Ch ${this.channel}` : "No port selected", Boolean(active));
  }

  setChannel(ch) {
    if (this.activeGateNotes.size > 0) {
      this.releaseAllGateNotes();
    }
    const parsed = Math.max(1, Math.min(16, parseInt(ch, 10) || 10));
    this.channel = parsed;
    const active = this.getSelectedOutput();
    this._emitStatus(active ? `${active.name} · Ch ${this.channel}` : `Ch ${this.channel} (no port)`, Boolean(active));
  }

  _chByte() {
    return (this.channel - 1) & 0x0f;
  }

  _sendRaw(bytes, label = "") {
    const out = this.getSelectedOutput();
    if (!out) return false;
    try {
      out.send(bytes);
      if (label && this.onLog) this.onLog(label);
      return true;
    } catch (e) {
      this._log("MIDI send error: " + e.message);
      return false;
    }
  }

  sendCC(cc, value) {
    if (cc === null || cc === undefined || Number.isNaN(cc)) return;
    const c = Math.max(0, Math.min(127, Math.round(cc)));
    const v = Math.max(0, Math.min(127, Math.round(value)));
    this._sendRaw([0xb0 | this._chByte(), c, v]);
  }

  sendNRPN(msb, lsb, value14or7, maxVal = 127) {
    if (msb === null || lsb === null || value14or7 === null || value14or7 === undefined) return;

    let val = Math.max(0, Math.round(value14or7));
    val = maxVal > 127 ? Math.min(16383, val) : Math.min(127, val);

    const ch = this._chByte();
    const dataMsb = maxVal > 127 ? ((val >> 7) & 0x7f) : (val & 0x7f);
    const dataLsb = maxVal > 127 ? (val & 0x7f) : 0;

    this._sendRaw([0xb0 | ch, 99, msb & 0x7f]);
    this._sendRaw([0xb0 | ch, 98, lsb & 0x7f]);
    this._sendRaw([0xb0 | ch, 6, dataMsb]);
    if (maxVal > 127) {
      this._sendRaw([0xb0 | ch, 38, dataLsb]);
    }
  }

  sendParamValue(def, val) {
    if (!def || val === undefined || val === null) return false;

    const hasNrpn = def.nrpnMsb !== null && def.nrpnMsb !== undefined && def.nrpnLsb !== null && def.nrpnLsb !== undefined;
    const hasCc = def.cc !== null && def.cc !== undefined && !Number.isNaN(def.cc);

    // Usa NRPN solo se configurato esplicitamente (Machine Type, LFO 3, FM Tone Ratio B)
    if (hasNrpn && (!hasCc || def.id === "cc_43")) {
      const minC = def.ccMin ?? 0;
      const maxC = def.ccMax ?? 127;
      const minN = def.nrpnMin ?? minC;
      const maxN = def.nrpnMax ?? maxC;
      const clampedUiVal = Math.max(minC, Math.min(maxC, Math.round(val)));
      const scaledNrpn = (maxN > 127 && maxC <= 127)
        ? Math.round(((clampedUiVal - minC) / Math.max(1, maxC - minC)) * (maxN - minN) + minN)
        : clampedUiVal;
      const clampedNrpn = Math.max(minN, Math.min(maxN, scaledNrpn));
      this.sendNRPN(def.nrpnMsb, def.nrpnLsb, clampedNrpn, maxN);
      return true;
    }

    if (hasCc) {
      const minC = def.ccMin ?? 0;
      const maxC = def.ccMax ?? 127;
      const clampedVal = Math.max(minC, Math.min(maxC, Math.round(val)));
      this.sendCC(def.cc, clampedVal);
      return true;
    }

    return false;
  }

  sendMachineType(nrpnVal) {
    if (nrpnVal === null || nrpnVal === undefined) return;
    this.sendNRPN(DN2_MAP.nrpnMachineType.msb, DN2_MAP.nrpnMachineType.lsb, nrpnVal, 3);
    this._log(`NRPN Machine Type -> ${nrpnVal} (Ch ${this.channel})`);
  }

  sendPatch(patchValues, paramDefs, options = {}) {
    const out = this.getSelectedOutput();
    if (!out) {
      this._log("No MIDI Out port selected: patch updated in UI only.");
      return;
    }
    if (options.machineTypeNrpn !== undefined && options.machineTypeNrpn !== null) {
      this.sendMachineType(options.machineTypeNrpn);
    }

    let ccCount = 0;
    let nrpnCount = 0;

    for (const def of paramDefs) {
      const val = patchValues[def.id];
      if (val === undefined || val === null) continue;
      if (this.sendParamValue(def, val)) {
        if (def.nrpnMsb !== null && def.nrpnMsb !== undefined && (!def.cc || def.id === "cc_43")) {
          nrpnCount++;
        } else {
          ccCount++;
        }
      }
    }
    this._log(`Sent ${ccCount} CC + ${nrpnCount} NRPN params on Ch ${this.channel}`);
  }

  noteOn(note = 60, velocity = 105) {
    const n = Math.max(0, Math.min(127, Math.round(note)));
    const v = Math.max(1, Math.min(127, Math.round(velocity)));
    this._sendRaw([0x90 | this._chByte(), n, v]);
  }

  noteOff(note = 60) {
    const n = Math.max(0, Math.min(127, Math.round(note)));
    this._sendRaw([0x80 | this._chByte(), n, 0]);
  }

  gateOnNotes(notes, velocity = 100, delayMs = 50) {
    if (this._pendingGateTimer) {
      clearTimeout(this._pendingGateTimer);
      this._pendingGateTimer = null;
    }
    if (this.activeGateNotes.size > 0) {
      this.releaseAllGateNotes();
    }

    const list = (Array.isArray(notes) ? notes : [notes]).map((rawNote) =>
      Math.max(0, Math.min(127, Math.round(rawNote)))
    );

    const triggerNow = () => {
      this._pendingGateTimer = null;
      for (const n of list) {
        this.activeGateNotes.add(n);
        this.noteOn(n, velocity);
      }
    };

    if (delayMs > 0) {
      this._pendingGateTimer = setTimeout(triggerNow, delayMs);
    } else {
      triggerNow();
    }
  }

  releaseAllGateNotes() {
    if (this._pendingGateTimer) {
      clearTimeout(this._pendingGateTimer);
      this._pendingGateTimer = null;
    }
    if (this.activeGateNotes.size === 0) return [];
    const released = Array.from(this.activeGateNotes);
    this.activeGateNotes.clear();
    for (const n of released) {
      this.noteOff(n);
    }
    return released;
  }

  _emitStatus(text, ok) {
    if (this.onStatusChange) this.onStatusChange(text, ok);
  }

  _log(msg) {
    if (this.onLog) this.onLog(msg);
  }
}