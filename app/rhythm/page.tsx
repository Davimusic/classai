/*"use client";
import { useState, useRef, useEffect, useLayoutEffect, useCallback, useMemo, memo } from "react";
import * as Tone from "tone";

// ═══════════════════════════════════════════════════════════════════════════
// TIPOS Y CONSTANTES
// ═══════════════════════════════════════════════════════════════════════════
type Figure = "whole" | "half" | "quarter" | "eighth" | "sixteenth" | "thirtysecond" | "sixtyfourth";
type InstrumentType = "kick" | "snare" | "hihat-closed" | "hihat-open" | "clap" | "clave" | "tom-high" | "tom-low" | "cowbell" | "rimshot";
type ExportScope = "part" | "parts" | "score" | "midi-part" | "midi-score" | "xml-part" | "xml-score" | "audio-part" | "audio-score";
interface Track { id: string; type: InstrumentType; label: string; emoji: string; volume: number; muted: boolean; solo: boolean; steps: boolean[]; }
const AUTHOR = "German David Fajardo";
const AUTHOR_LINE = "Aprendizaje asincrónico de alto nivel";
const APP_NAME = "Secuenciador NEXUS";
const INSTRUMENTS: Record<InstrumentType, { label: string; emoji: string; note?: string; duration: string; velocity?: number; midiNote: number }> = {
  "kick": { label: "Bombo", emoji: "🥁", note: "C1", duration: "8n", midiNote: 36 },
  "snare": { label: "Caja", emoji: "🪘", duration: "8n", midiNote: 38 },
  "hihat-closed": { label: "Hi-Hat Cerrado", emoji: "🔔", duration: "16n", velocity: 0.7, midiNote: 42 },
  "hihat-open": { label: "Hi-Hat Abierto", emoji: "🔔", duration: "8n", velocity: 0.8, midiNote: 46 },
  "clap": { label: "Palmas", emoji: "👏", duration: "8n", midiNote: 39 },
  "clave": { label: "Clave", emoji: "🎵", note: "C6", duration: "16n", velocity: 0.8, midiNote: 75 },
  "tom-high": { label: "Tom Agudo", emoji: "🪘", note: "G2", duration: "8n", midiNote: 50 },
  "tom-low": { label: "Tom Grave", emoji: "🪘", note: "C2", duration: "8n", midiNote: 45 },
  "cowbell": { label: "Cencerro", emoji: "🐄", note: "C5", duration: "8n", velocity: 0.6, midiNote: 56 },
  "rimshot": { label: "Aro", emoji: "🥢", note: "C4", duration: "16n", velocity: 0.9, midiNote: 37 },
};
const X_HEADS = new Set<InstrumentType>(["hihat-closed", "hihat-open", "clave", "cowbell", "rimshot"]);
const FIGURE_ORDER: Figure[] = ["whole", "half", "quarter", "eighth", "sixteenth", "thirtysecond", "sixtyfourth"];
const FIGURE_NAMES: Record<Figure, string> = { whole: "redonda", half: "blanca", quarter: "negra", eighth: "corchea", sixteenth: "semicorchea", thirtysecond: "fusa", sixtyfourth: "semifusa" };
const FIGURE_PLURAL: Record<Figure, string> = { whole: "redondas", half: "blancas", quarter: "negras", eighth: "corcheas", sixteenth: "semicorcheas", thirtysecond: "fusas", sixtyfourth: "semifusas" };
const DURATION_MAP: Record<Figure, string> = { whole: "1n", half: "2n", quarter: "4n", eighth: "8n", sixteenth: "16n", thirtysecond: "32n", sixtyfourth: "64n" };
const CELL = 40;
const isPow2 = (n: number) => n > 0 && (n & (n - 1)) === 0;
function figureSteps(figure: Figure, dotted: boolean, effIdx: number): number {
  const base = Math.pow(2, effIdx - FIGURE_ORDER.indexOf(figure));
  return dotted ? base * 1.5 : base;
}
function createTrack(type: InstrumentType, total: number): Track {
  const inst = INSTRUMENTS[type];
  return { id: Math.random().toString(36).slice(2, 11), type, label: inst.label, emoji: inst.emoji, volume: -5, muted: false, solo: false, steps: new Array(total).fill(false) };
}
const seedSteps = (onsets: number[], total = 32) => Array.from({ length: total }, (_, i) => onsets.includes(i));
function rescaleSteps(old: boolean[], scale: number, total: number): boolean[] {
  const out = new Array(total).fill(false);
  if (scale === 1) { for (let i = 0; i < Math.min(old.length, total); i++) out[i] = !!old[i]; return out; }
  for (let i = 0; i < total; i++) out[i] = i % scale === 0 ? !!old[i / scale] : false;
  return out;
}
const slugify = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// ═══════════════════════════════════════════════════════════════════════════
// ICONOS DE FIGURAS MUSICALES (SVG)
// ═══════════════════════════════════════════════════════════════════════════
const FigureIcon = ({ figure, size = 20, color = "currentColor", dotted = false }: { figure: Figure; size?: number; color?: string; dotted?: boolean }) => {
  const p = { width: size, height: size, viewBox: "0 0 24 24" };
  if (figure === "whole") return (<svg {...p}><ellipse cx="10" cy="14" rx="6.5" ry="4.3" fill="none" stroke={color} strokeWidth="2.4" />{dotted && <circle cx="20.5" cy="14" r="1.7" fill={color} />}</svg>);
  const head = (filled: boolean) => (<ellipse cx="8.5" cy="18" rx="4.6" ry="3.3" transform="rotate(-20 8.5 18)" fill={filled ? color : "none"} stroke={color} strokeWidth={filled ? 0 : 1.8} />);
  const stem = <rect x="12.2" y="2.5" width="1.6" height="15.5" fill={color} />;
  const dot = dotted ? <circle cx="21.5" cy="18.5" r="1.7" fill={color} /> : null;
  if (figure === "half") return <svg {...p}>{head(false)}{stem}{dot}</svg>;
  if (figure === "quarter") return <svg {...p}>{head(true)}{stem}{dot}</svg>;
  const flags = FIGURE_ORDER.indexOf(figure) - 2;
  const gap = flags === 4 ? 3.2 : flags === 3 ? 3.6 : 4.4;
  return (<svg {...p}>{head(true)}{stem}{Array.from({ length: flags }).map((_, i) => { const y = 2.5 + i * gap; return (<path key={i} d={`M13.8 ${y} C 14.6 ${y + 3}, 20 ${y + 4}, 18.2 ${y + 9}`} stroke={color} strokeWidth="1.9" fill="none" strokeLinecap="round" />); })}{dot}</svg>);
};
const SilenceGlyph = ({ figure, color, dotted }: { figure: Figure; color: string; dotted: boolean }) => {
  const dot = dotted ? <circle cx="20.5" cy="12" r="1.7" fill={color} /> : null;
  if (figure === "whole") return <><line x1="3" y1="9" x2="21" y2="9" stroke={color} strokeWidth="1.5" /><rect x="7" y="9" width="10" height="5" fill={color} />{dot}</>;
  if (figure === "half") return <><line x1="3" y1="15" x2="21" y2="15" stroke={color} strokeWidth="1.5" /><rect x="7" y="10" width="10" height="5" fill={color} />{dot}</>;
  if (figure === "quarter") return <><path d="M9 3 L14 9 L10 13 L14 17 Q 10 17 10 21" stroke={color} strokeWidth="2" fill="none" strokeLinejoin="round" strokeLinecap="round" />{dot}</>;
  const flags = FIGURE_ORDER.indexOf(figure) - 2;
  const stemX = (y: number) => 15 - ((y - 3) * 5) / 18;
  return (<><line x1="15" y1="3" x2="10" y2="21" stroke={color} strokeWidth="1.6" strokeLinecap="round" />{Array.from({ length: flags }).map((_, i) => { const cy = 6 + i * 5; const sx = stemX(cy); return (<g key={i}><circle cx={sx - 4} cy={cy} r="2" fill={color} /><path d={`M${sx - 4} ${cy} Q ${sx - 1.5} ${cy + 0.5} ${sx} ${cy - 2}`} stroke={color} strokeWidth="1.4" fill="none" /></g>); })}{dot}</>);
};
const SilenceIcon = ({ figure, size = 20, color = "currentColor", dotted = false }: { figure: Figure; size?: number; color?: string; dotted?: boolean }) => (
  <svg width={size} height={size} viewBox="0 0 24 24"><SilenceGlyph figure={figure} color={color} dotted={dotted} /></svg>
);

// ═══════════════════════════════════════════════════════════════════════════
// MOTOR DE NOTACIÓN RÍTMICA
// ═══════════════════════════════════════════════════════════════════════════
interface Candidate { figure: Figure; dotted: boolean; steps: number }
interface Meter { beats: number; division: number; effIdx: number; unitSteps: number; beatSteps: number; measureSteps: number; groups: number; compound: boolean; weights: number[]; candidates: Candidate[]; }
interface NotationElement { type: "note" | "rest"; figure: Figure; dotted: boolean; tied: boolean; measureRest: boolean; startStep: number; endStep: number; onsetStep: number; }
function makeMeter(beats: number, division: number, effIdx: number): Meter {
  const stepsPerWhole = Math.pow(2, effIdx);
  const unitSteps = stepsPerWhole / division;
  const measureSteps = unitSteps * beats;
  const compound = division >= 8 && beats >= 6 && beats % 3 === 0;
  const beatSteps = compound ? unitSteps * 3 : unitSteps;
  const groups = measureSteps / beatSteps;
  const weights: number[] = new Array(measureSteps + 1).fill(0);
  for (let pos = 0; pos <= measureSteps; pos++) {
    if (pos === 0 || pos === measureSteps) { weights[pos] = 100; continue; }
    if (pos % beatSteps === 0) { weights[pos] = groups >= 4 && groups % 2 === 0 && pos === measureSteps / 2 ? 90 : 80; continue; }
    const r = pos % beatSteps;
    if (compound && r % unitSteps === 0) weights[pos] = 30 - r / unitSteps;
    else { const pow2 = r & -r; weights[pos] = 10 + Math.log2(pow2); }
  }
  const candidates: Candidate[] = [];
  for (let k = 0; k <= effIdx; k++) {
    const d = figureSteps(FIGURE_ORDER[k], false, effIdx);
    candidates.push({ figure: FIGURE_ORDER[k], dotted: false, steps: d });
    if (d >= 2) candidates.push({ figure: FIGURE_ORDER[k], dotted: true, steps: d * 1.5 });
  }
  return { beats, division, effIdx, unitSteps, beatSteps, measureSteps, groups, compound, weights, candidates };
}
function isValidNote(p: number, d: number, m: Meter): boolean {
  const b = m.beatSteps;
  const beatStart = Math.floor(p / b) * b;
  const dotted = !isPow2(d);
  const base = dotted ? (d * 2) / 3 : d;
  if (p + d <= beatStart + b) {
    const rel = p - beatStart;
    const parent = Math.min(base * 2, b);
    return Math.floor(rel / parent) === Math.floor((rel + d - 1) / parent) && rel % Math.max(1, base / 2) === 0;
  }
  if (p % b !== 0) return false;
  if (m.compound && d % b !== 0) return false;
  for (let t = p + 1; t < p + d; t++) if (m.weights[t] > m.weights[p]) return false;
  return true;
}
function isValidRest(p: number, d: number, m: Meter): boolean {
  const b = m.beatSteps, M = m.measureSteps;
  const dotted = !isPow2(d);
  const halfBar = m.groups >= 4 && m.groups % 2 === 0 ? M / 2 : 0;
  if (d > b) return d === halfBar && p % d === 0;
  if (!m.compound) {
    if (!dotted) return p % d === 0;
    const node = (d * 4) / 3;
    return node <= b && p % node === 0;
  }
  if (d === b) return p % b === 0;
  if (dotted) return false;
  if (d === 2 * m.unitSteps) return p % b === 0;
  if (d > m.unitSteps) return false;
  return p % d === 0;
}
function splitSpan(start: number, end: number, m: Meter, kind: "note" | "rest"): Candidate[] {
  const valid = kind === "note" ? isValidNote : isValidRest;
  const L = end - start;
  const cost: number[] = new Array(L + 1).fill(Infinity);
  const choice: (Candidate | null)[] = new Array(L + 1).fill(null);
  cost[L] = 0;
  for (let i = L - 1; i >= 0; i--) {
    const p = start + i;
    for (const c of m.candidates) {
      const next = i + c.steps;
      if (next > L || cost[next] === Infinity) continue;
      if (!valid(p, c.steps, m)) continue;
      const v = 1000 + (c.dotted ? 20 : 0) + (100 - m.weights[p]) * 0.5 + cost[next];
      if (v < cost[i]) { cost[i] = v; choice[i] = c; }
    }
  }
  const result: Candidate[] = [];
  let i = 0;
  while (i < L) { const c = choice[i] ?? { figure: FIGURE_ORDER[m.effIdx], dotted: false, steps: 1 }; result.push(c); i += c.steps; }
  return result;
}
function patternToNotation(rawSteps: boolean[], m: Meter, measures: number): NotationElement[] {
  const total = m.measureSteps * measures;
  const steps = Array.from({ length: total }, (_, i) => !!rawSteps[i]);
  const out: NotationElement[] = [];
  for (let ms = 0; ms < measures; ms++) {
    const off = ms * m.measureSteps;
    const onsets: number[] = [];
    for (let i = 0; i < m.measureSteps; i++) if (steps[off + i]) onsets.push(i);
    const pushRests = (from: number, to: number) => {
      if (to <= from) return;
      if (from === 0 && to === m.measureSteps) { out.push({ type: "rest", figure: "whole", dotted: false, tied: false, measureRest: true, startStep: off, endStep: off + to, onsetStep: off }); return; }
      let pos = from;
      for (const c of splitSpan(from, to, m, "rest")) { out.push({ type: "rest", figure: c.figure, dotted: c.dotted, tied: false, measureRest: false, startStep: off + pos, endStep: off + pos + c.steps, onsetStep: off + pos }); pos += c.steps; }
    };
    const pushNote = (from: number, to: number) => {
      let pos = from;
      splitSpan(from, to, m, "note").forEach((c, idx) => { out.push({ type: "note", figure: c.figure, dotted: c.dotted, tied: idx > 0, measureRest: false, startStep: off + pos, endStep: off + pos + c.steps, onsetStep: off + from }); pos += c.steps; });
    };
    if (onsets.length === 0) { pushRests(0, m.measureSteps); continue; }
    pushRests(0, onsets[0]);
    onsets.forEach((o, idx) => { const nextOnset = idx + 1 < onsets.length ? onsets[idx + 1] : m.measureSteps; pushNote(o, nextOnset); });
  }
  return out;
}
function countLabel(inMeasure: number, m: Meter): string {
  if (m.compound) {
    const b = m.beatSteps, u = m.unitSteps;
    const r = inMeasure % b;
    if (r === 0) return String(Math.floor(inMeasure / b) + 1);
    if (r === u) return "la";
    if (r === 2 * u) return "li";
    const frac = r / b;
    if (Math.abs(frac - 0.5) < 1e-6) return "y";
    return "·";
  }
  const u = m.unitSteps;
  const r = inMeasure % u;
  if (r === 0) return String(Math.floor(inMeasure / u) + 1);
  const frac = r / u;
  if (Math.abs(frac - 0.5) < 1e-6) return "y";
  if (Math.abs(frac - 0.25) < 1e-6) return "e";
  if (Math.abs(frac - 0.75) < 1e-6) return "a";
  if (Math.abs(frac - 0.125) < 1e-6) return "ti";
  if (Math.abs(frac - 0.375) < 1e-6) return "ka";
  if (Math.abs(frac - 0.625) < 1e-6) return "da";
  if (Math.abs(frac - 0.875) < 1e-6) return "mi";
  return "·";
}

// ═══════════════════════════════════════════════════════════════════════════
// GENERADOR DE MIDI (sin dependencias externas)
// ═══════════════════════════════════════════════════════════════════════════
const MIDI_PPQ = 480;          // ticks por negra
const MIDI_GAP = 6;            // ticks mínimos de aire entre golpes (evita fusiones)
const MIDI_CHANNEL = 9;        // canal GM de percusión (canal 10 en base 1)

interface MidiOptions {
  mode?: "performance" | "notation"; // golpes cortos (como suena) o duraciones escritas (como el PDF)
  gate?: number;                     // 0..1 · fracción del hueco disponible que ocupa la nota
  respectMuteSolo?: boolean;
  markers?: boolean;
}
interface MidiEvent { tick: number; order: number; data: number[] }

function writeVarLen(value: number): number[] {
  const bytes: number[] = [];
  let v = Math.max(0, Math.round(value));
  bytes.unshift(v & 0x7f);
  v >>= 7;
  while (v > 0) { bytes.unshift((v & 0x7f) | 0x80); v >>= 7; }
  return bytes;
}
// push sin spread: soporta pistas de cualquier tamaño
function pushBytes(dst: number[], src: number[]): void {
  for (let i = 0; i < src.length; i++) dst.push(src[i]);
}
function midiMeta(type: number, text: string): number[] {
  const chars: number[] = [];
  for (const ch of text) { const c = ch.codePointAt(0) ?? 63; chars.push(c < 256 ? c : 63); }
  return [0xff, type, ...writeVarLen(chars.length), ...chars];
}
function durationToTicks(duration: string, ppq: number): number {
  const quarters: Record<string, number> = {
    "1n": 4, "2n": 2, "4n": 1, "8n": 0.5, "16n": 0.25, "32n": 0.125, "64n": 0.0625,
  };
  return Math.max(1, Math.round((quarters[duration] ?? 0.25) * ppq));
}
function trackVelocity(track: Track): number {
  const inst = INSTRUMENTS[track.type];
  const gain = Math.pow(10, track.volume / 20); // dB → ganancia lineal
  return Math.max(1, Math.min(127, Math.round((inst.velocity ?? 0.8) * gain * 127)));
}
// Ordena por tick y escribe deltas reales. order: off(2) antes que on(3) en el mismo tick.
function renderMidiTrack(events: MidiEvent[]): number[] {
  events.sort((a, b) => a.tick - b.tick || a.order - b.order);
  const out: number[] = [];
  let last = 0;
  for (const ev of events) {
    pushBytes(out, writeVarLen(ev.tick - last));
    pushBytes(out, ev.data);
    last = ev.tick;
  }
  pushBytes(out, writeVarLen(0));
  pushBytes(out, [0xff, 0x2f, 0x00]); // End of track
  return out;
}

function generateMidi(
  tracks: Track[], meter: Meter, measures: number, bpm: number,
  scope: "part" | "score", trackId?: string, opts: MidiOptions = {}
): Blob {
  const { mode = "performance", gate = 0.9, respectMuteSolo = true, markers = true } = opts;
  const PPQ = MIDI_PPQ;
  const stepsPerQuarter = Math.pow(2, meter.effIdx) / 4;
  const ticksPerStep = PPQ / stepsPerQuarter;      // 1920 / 2^effIdx → siempre entero
  const totalSteps = meter.measureSteps * measures;
  const totalTicks = Math.round(totalSteps * ticksPerStep);

  let list = scope === "part" && trackId ? tracks.filter(t => t.id === trackId) : [...tracks];
  if (scope === "score" && respectMuteSolo) {
    const anySolo = list.some(t => t.solo);
    const audible = list.filter(t => (anySolo ? t.solo : !t.muted));
    if (audible.length > 0) list = audible;
  }

  // ── Pista 0: tempo, compás y marcadores de compás ──
  const conductor: MidiEvent[] = [];
  const mpb = Math.round(60000000 / Math.max(1, bpm));
  conductor.push({ tick: 0, order: 0, data: [0xff, 0x51, 0x03, (mpb >> 16) & 255, (mpb >> 8) & 255, mpb & 255] });
  const clocks = Math.max(1, Math.round((24 * meter.beatSteps) / stepsPerQuarter)); // 6/8 → 36, no 24
  conductor.push({ tick: 0, order: 1, data: [0xff, 0x58, 0x04, meter.beats, Math.round(Math.log2(meter.division)), clocks, 8] });
  conductor.push({ tick: 0, order: 2, data: midiMeta(0x03, APP_NAME) });
  conductor.push({ tick: 0, order: 3, data: midiMeta(0x01, `1 paso = ${FIGURE_NAMES[FIGURE_ORDER[meter.effIdx]]} · cuantizar a 1/${Math.pow(2, meter.effIdx)}`) });
  if (markers) {
    for (let m = 0; m < measures; m++) {
      conductor.push({ tick: Math.round(m * meter.measureSteps * ticksPerStep), order: 4, data: midiMeta(0x06, `Compás ${m + 1}`) });
    }
  }
  const chunks: number[][] = [renderMidiTrack(conductor)];

  // ── Una pista por instrumento ──
  for (const track of list) {
    const inst = INSTRUMENTS[track.type];
    const note = inst.midiNote;
    const vel = trackVelocity(track);
    const events: MidiEvent[] = [
      { tick: 0, order: 0, data: midiMeta(0x03, track.label) },
      { tick: 0, order: 1, data: [0xc0 | MIDI_CHANNEL, 0x00] },
    ];

    // Ataques: en "performance" salen del GRID; en "notation" del pentagrama (ligaduras fusionadas)
    const hits: { start: number; nominal: number }[] = [];
    if (mode === "notation") {
      const notation = patternToNotation(track.steps, meter, measures);
      let i = 0;
      while (i < notation.length) {
        const el = notation[i];
        if (el.type === "rest") { i++; continue; }
        let end = el.endStep, j = i + 1;
        while (j < notation.length && notation[j].type === "note" && notation[j].onsetStep === el.onsetStep) { end = notation[j].endStep; j++; }
        hits.push({ start: Math.round(el.startStep * ticksPerStep), nominal: Math.round((end - el.startStep) * ticksPerStep) });
        i = j;
      }
    } else {
      const nominal = durationToTicks(inst.duration, PPQ); // misma duración que usa el transporte y el WAV
      for (let s = 0; s < totalSteps; s++) if (track.steps[s]) hits.push({ start: Math.round(s * ticksPerStep), nominal });
    }

    hits.forEach((h, k) => {
      const next = k + 1 < hits.length ? hits[k + 1].start : totalTicks;
      const room = Math.max(1, next - h.start - MIDI_GAP);        // aire obligatorio antes del siguiente golpe
      const len = Math.max(1, Math.min(h.nominal, Math.round(room * gate)));
      events.push({ tick: h.start, order: 3, data: [0x90 | MIDI_CHANNEL, note, vel] });
      events.push({ tick: h.start + len, order: 2, data: [0x80 | MIDI_CHANNEL, note, 0] });
    });

    chunks.push(renderMidiTrack(events));
  }

  // ── Ensamblado SMF formato 1 ──
  const data: number[] = [];
  pushBytes(data, [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1,
    (chunks.length >> 8) & 255, chunks.length & 255, (PPQ >> 8) & 255, PPQ & 255]);
  for (const chunk of chunks) {
    pushBytes(data, [0x4d, 0x54, 0x72, 0x6b,
      (chunk.length >>> 24) & 255, (chunk.length >>> 16) & 255, (chunk.length >>> 8) & 255, chunk.length & 255]);
    pushBytes(data, chunk);
  }
  return new Blob([new Uint8Array(data)], { type: "audio/midi" });
}

// ═══════════════════════════════════════════════════════════════════════════
// GENERADOR DE MUSICXML
// ═══════════════════════════════════════════════════════════════════════════
function figureToMusicXMLType(figure: Figure): string {
  const map: Record<Figure, string> = {
    whole: "whole", half: "half", quarter: "quarter", eighth: "eighth",
    sixteenth: "16th", thirtysecond: "32nd", sixtyfourth: "64th"
  };
  return map[figure];
}

function generateMusicXML(tracks: Track[], meter: Meter, measures: number, bpm: number, scope: "part" | "score", trackId?: string): Blob {
  const tracksToExport = scope === "part" && trackId ? tracks.filter(t => t.id === trackId) : tracks;

  // divisions = unidades por NEGRA. 1 paso = 4 unidades SIEMPRE (4/4, 6/8, 2/2…)
  const divisions = Math.pow(2, meter.effIdx);
  const stepsPerQuarter = Math.pow(2, meter.effIdx) / 4;
  const perStep = divisions / stepsPerQuarter; // = 4

  const notations = tracksToExport.map(t => patternToNotation(t.steps, meter, measures));
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  let xml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="3.1">
<work><work-title>${esc(APP_NAME)}</work-title></work>
<identification>
<creator type="composer">${esc(AUTHOR)}</creator>
<encoding><software>${esc(APP_NAME)}</software><encoding-date>${new Date().toISOString().split("T")[0]}</encoding-date></encoding>
</identification>
<part-list>`;

  tracksToExport.forEach((track, idx) => {
    xml += `<score-part id="P${idx + 1}"><part-name>${esc(track.label)}</part-name></score-part>`;
  });
  xml += `</part-list>`;

  tracksToExport.forEach((track, partIdx) => {
    const notation = notations[partIdx];
    const xHead = X_HEADS.has(track.type);
    xml += `<part id="P${partIdx + 1}">`;
    let cursor = 0;

    for (let measure = 0; measure < measures; measure++) {
      const measureEnd = (measure + 1) * meter.measureSteps;
      xml += `<measure number="${measure + 1}">`;

      if (measure === 0) {
        xml += `<attributes><divisions>${divisions}</divisions><key><fifths>0</fifths></key>`;
        xml += `<time><beats>${meter.beats}</beats><beat-type>${meter.division}</beat-type></time>`;
        xml += `<clef><sign>percussion</sign></clef></attributes>`;
        xml += `<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${bpm}</per-minute></metronome></direction-type><sound tempo="${bpm}"/></direction>`;
      }

      while (cursor < notation.length && notation[cursor].startStep < measureEnd) {
        const el = notation[cursor];
        const duration = Math.round((el.endStep - el.startStep) * perStep);
        const xmlType = figureToMusicXMLType(el.figure);

        if (el.type === "note") {
          const next = notation[cursor + 1];
          const tieStop = el.tied; // continuación de una ligadura
          const tieStart = !!next && next.type === "note" && next.tied && next.onsetStep === el.onsetStep;

          xml += `<note><unpitched><display-step>C</display-step><display-octave>4</display-octave></unpitched>`;
          xml += `<duration>${duration}</duration>`;
          if (tieStop) xml += `<tie type="stop"/>`;
          if (tieStart) xml += `<tie type="start"/>`;
          xml += `<type>${xmlType}</type>`;
          if (el.dotted) xml += `<dot/>`;
          if (xHead) xml += `<notehead>x</notehead>`;
          xml += `<stem>up</stem>`;
          if (tieStop || tieStart) {
            xml += `<notations>`;
            if (tieStop) xml += `<tied type="stop"/>`;
            if (tieStart) xml += `<tied type="start"/>`;
            xml += `</notations>`;
          }
          xml += `</note>`;
        } else {
          xml += `<note><rest${el.measureRest ? ' measure="yes"' : ""}/><duration>${duration}</duration><type>${xmlType}</type>`;
          if (el.dotted) xml += `<dot/>`;
          xml += `</note>`;
        }
        cursor++;
      }
      xml += `</measure>`;
    }
    xml += `</part>`;
  });

  xml += `</score-partwise>`;
  return new Blob([xml], { type: "application/xml" });
}

// ═══════════════════════════════════════════════════════════════════════════
// GENERADOR DE AUDIO WAV (usando Tone.js OfflineContext)
// ═══════════════════════════════════════════════════════════════════════════
async function generateAudio(tracks: Track[], meter: Meter, measures: number, bpm: number, scope: "part" | "score", trackId?: string): Promise<Blob> {
  const tracksToExport = scope === "part" && trackId ? tracks.filter(t => t.id === trackId) : tracks;
  const totalSteps = meter.measureSteps * measures;

  // Duración de 1 paso en segundos — misma matemática que el MIDI y el transporte:
  // la negra dura 60/bpm y contiene 2^effIdx / 4 pasos (correcto en 4/4, 6/8, 7/8…).
  const safeBpm = Math.max(30, Math.min(260, bpm || 90));
  const stepsPerQuarter = Math.max(0.25, Math.pow(2, meter.effIdx) / 4);
  const stepDuration = (60 / safeBpm) / stepsPerQuarter;

  // +1.5 s de cola para que se oiga el release del último golpe
  let totalDuration = totalSteps * stepDuration + 1.5;
  if (!isFinite(totalDuration) || totalDuration <= 0) totalDuration = 1;
  totalDuration = Math.max(0.5, Math.min(600, totalDuration));

  // Tone.Offline crea el OfflineAudioContext con la firma correcta, lo pone como
  // contexto global durante el callback (los sintes nacen DENTRO de él) y restaura
  // el contexto en vivo al terminar. Devuelve un ToneAudioBuffer.
  const rendered = await Tone.Offline(({ transport }) => {
    transport.bpm.value = safeBpm; // para que "8n", "16n"… se conviertan al tempo real

    tracksToExport.forEach(track => {
      const inst = INSTRUMENTS[track.type];
      let synth: any;
      switch (track.type) {
        case "kick":
        case "tom-high":
        case "tom-low":
          synth = new Tone.MembraneSynth({
            pitchDecay: 0.05,
            octaves: 4,
            envelope: { attack: 0.001, decay: 0.4, sustain: 0.01, release: 1 },
            volume: track.volume,
          }).toDestination();
          break;
        case "snare":
        case "clap":
          synth = new Tone.NoiseSynth({
            noise: { type: track.type === "clap" ? "pink" : "white" },
            envelope: { attack: 0.001, decay: track.type === "clap" ? 0.15 : 0.1, sustain: 0, release: 0.1 },
            volume: track.volume,
          }).toDestination();
          break;
        case "hihat-closed":
        case "hihat-open":
          synth = new Tone.NoiseSynth({
            noise: { type: "white" },
            envelope: { attack: 0.001, decay: track.type === "hihat-open" ? 0.3 : 0.05, sustain: 0, release: 0.1 },
            volume: track.volume,
          }).toDestination();
          break;
        case "clave":
        case "cowbell":
        case "rimshot":
          synth = new Tone.Synth({
            oscillator: { type: track.type === "clave" ? "sine" : "square" },
            envelope: { attack: 0.001, decay: 0.05, sustain: 0, release: 0.05 },
            volume: track.volume,
          }).toDestination();
          break;
        default:
          synth = new Tone.MembraneSynth({ volume: track.volume }).toDestination();
      }

      const isNoise = track.type === "snare" || track.type === "clap" || track.type.includes("hihat");
      const velocity = inst.velocity ?? 1;

      for (let step = 0; step < totalSteps; step++) {
        if (!track.steps[step]) continue;
        const noteTime = step * stepDuration; // tiempo absoluto dentro del render
        if (isNoise) synth.triggerAttackRelease(inst.duration, noteTime, velocity);
        else synth.triggerAttackRelease(inst.note || "C2", inst.duration, noteTime, velocity);
      }
    });
    // No hace falta transport.start(): todos los golpes están en tiempo absoluto.
  }, totalDuration);

  const buffer = rendered.get();
  if (!buffer) throw new Error("El render offline no devolvió audio");
  return new Blob([bufferToWav(buffer)], { type: "audio/wav" });
}

function bufferToWav(buffer: AudioBuffer): ArrayBuffer {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const format = 1;
  const bitDepth = 16;
  const bytesPerSample = bitDepth / 8;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = buffer.length * blockAlign;
  const headerSize = 44;
  const totalSize = headerSize + dataSize;

  const arrayBuffer = new ArrayBuffer(totalSize);
  const view = new DataView(arrayBuffer);

  writeString(view, 0, "RIFF");
  view.setUint32(4, totalSize - 8, true);
  writeString(view, 8, "WAVE");
  writeString(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, format, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);
  writeString(view, 36, "data");
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let i = 0; i < numChannels; i++) {
    channels.push(buffer.getChannelData(i));
  }

  let offset = 44;
  for (let i = 0; i < buffer.length; i++) {
    for (let channel = 0; channel < numChannels; channel++) {
      const sample = Math.max(-1, Math.min(1, channels[channel][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7FFF, true);
      offset += 2;
    }
  }

  return arrayBuffer;
}

function writeString(view: DataView, offset: number, string: string): void {
  for (let i = 0; i < string.length; i++) {
    view.setUint8(offset + i, string.charCodeAt(i));
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// GEOMETRÍA DE GRABADO (compartida por pantalla y PDF)
// ═══════════════════════════════════════════════════════════════════════════
const SC = { SYS_H: 152, STAFF_Y: 86, STEM_TOP: 38, BEAM_Y: 36.5, BEAM_H: 4, BEAM_GAP: 6.5, COUNT_Y: 124, NUM_Y: 18, PAD_R: 10, LEFT_FIRST: 66, LEFT_REST: 42, INSET: 9, PLAY_TOP: 28, PLAY_H: 104 };
const FS = { GAP: 104, TOP: 18, LABEL_W: 96 };
const fullSystemHeight = (n: number) => FS.TOP + SC.SYS_H + Math.max(0, n - 1) * FS.GAP;
interface ScoreSlot { el: NotationElement; idx: number; x: number; w: number; headX: number; flags: number }
interface ScoreBeam { x1: number; x2: number; y: number }
interface ScoreMeasure { idx: number; x: number; w: number; slots: ScoreSlot[]; beams: ScoreBeam[]; flags: { x: number; n: number }[] }
interface ScoreSystem { start: number; count: number; left: number; width: number; measures: ScoreMeasure[] }
interface ScoreLayout { systems: ScoreSystem[]; mps: number }
interface FullSystem { start: number; count: number; left: number; width: number; measures: { idx: number; x: number; w: number }[]; staves: { measures: ScoreMeasure[] }[] }
interface FullLayout { systems: FullSystem[]; mps: number }
type ElemRef = { el: NotationElement; idx: number };
function measureElementLists(notation: NotationElement[], m: Meter, measures: number): ElemRef[][] {
  const per: ElemRef[][] = [];
  let p = 0;
  for (let mm = 0; mm < measures; mm++) {
    const end = (mm + 1) * m.measureSteps;
    const arr: ElemRef[] = [];
    while (p < notation.length && notation[p].startStep < end) { arr.push({ el: notation[p], idx: p }); p++; }
    per.push(arr);
  }
  return per;
}
function layoutMeasure(arr: ElemRef[], mi: number, mx: number, mw: number, minEl: number, m: Meter): ScoreMeasure {
  const nat = (d: number) => Math.max(minEl, 12 + 13 * Math.sqrt(d));
  const avail = mw - 8;
  const nats = arr.map(a => nat(a.el.endStep - a.el.startStep));
  const tot = nats.reduce((a, b) => a + b, 0) || 1;
  let ws = nats.map(n => Math.max(minEl, (n * avail) / tot));
  if (ws.reduce((a, b) => a + b, 0) > avail + 0.5) ws = arr.map(() => avail / Math.max(1, arr.length));
  let cur = mx + 4;
  const slots: ScoreSlot[] = [];
  arr.forEach((a, i) => {
    const w = ws[i];
    const headX = a.el.measureRest ? mx + mw / 2 : cur + SC.INSET;
    const flags = a.el.type === "note" ? Math.max(0, FIGURE_ORDER.indexOf(a.el.figure) - 2) : 0;
    slots.push({ el: a.el, idx: a.idx, x: cur, w, headX, flags });
    cur += w;
  });
  const beams: ScoreBeam[] = [];
  const flagsL: { x: number; n: number }[] = [];
  let g: ScoreSlot[] = [];
  const flush = () => {
    if (!g.length) return;
    if (g.length === 1) flagsL.push({ x: g[0].headX + 4.6, n: g[0].flags });
    else {
      for (let lv = 1; lv <= 4; lv++) {
        let run: ScoreSlot[] = [];
        const flushRun = () => {
          if (!run.length) return;
          const y = SC.BEAM_Y + (lv - 1) * SC.BEAM_GAP;
          if (run.length >= 2) beams.push({ x1: run[0].headX + 4.6, x2: run[run.length - 1].headX + 4.6, y });
          else { const sx = run[0].headX + 4.6; const last = run[0] === g[g.length - 1]; beams.push(last ? { x1: sx - 7, x2: sx, y } : { x1: sx, x2: sx + 7, y }); }
          run = [];
        };
        for (const sl of g) { if (sl.flags >= lv) run.push(sl); else flushRun(); }
        flushRun();
      }
    }
    g = [];
  };
  for (const sl of slots) {
    const e = sl.el;
    const ok = e.type === "note" && sl.flags > 0;
    if (ok && g.length) {
      const prev = g[g.length - 1].el;
      if (prev.endStep !== e.startStep || Math.floor(prev.startStep / m.beatSteps) !== Math.floor(e.startStep / m.beatSteps)) flush();
    }
    if (ok) g.push(sl); else flush();
  }
  flush();
  return { idx: mi, x: mx, w: mw, slots, beams, flags: flagsL };
}
function buildScoreLayout(notation: NotationElement[], m: Meter, measures: number, width: number): ScoreLayout {
  const minEl = width < 400 ? 16 : width < 640 ? 19 : 22;
  const per = measureElementLists(notation, m, measures);
  const minWs = per.map(a => a.length * minEl + 16);
  const globalMin = Math.max(...minWs, 80);
  let mps = 1;
  for (const c of [4, 2, 1]) { if (c <= measures && SC.LEFT_FIRST + c * globalMin + SC.PAD_R <= width) { mps = c; break; } }
  const systems: ScoreSystem[] = [];
  for (let s = 0; s < measures; s += mps) {
    const count = Math.min(mps, measures - s);
    const left = s === 0 ? SC.LEFT_FIRST : SC.LEFT_REST;
    const mw = Math.max((width - left - SC.PAD_R) / count, Math.max(...minWs.slice(s, s + count)));
    const sysW = left + count * mw + SC.PAD_R;
    const measuresL: ScoreMeasure[] = [];
    for (let k = 0; k < count; k++) measuresL.push(layoutMeasure(per[s + k], s + k, left + k * mw, mw, minEl, m));
    systems.push({ start: s, count, left, width: sysW, measures: measuresL });
  }
  return { systems, mps };
}
function buildFullScoreLayout(notations: NotationElement[][], m: Meter, measures: number, width: number): FullLayout {
  const minEl = width < 380 ? 15 : width < 620 ? 18 : 21;
  const pers = notations.map(n => measureElementLists(n, m, measures));
  const minWs: number[] = [];
  for (let mm = 0; mm < measures; mm++) minWs.push(Math.max(80, ...pers.map(p => (p[mm]?.length ?? 0) * minEl + 16)));
  const globalMin = Math.max(...minWs, 80);
  let mps = 1;
  for (const c of [4, 2, 1]) { if (c <= measures && SC.LEFT_FIRST + c * globalMin + SC.PAD_R <= width) { mps = c; break; } }
  const systems: FullSystem[] = [];
  for (let s = 0; s < measures; s += mps) {
    const count = Math.min(mps, measures - s);
    const left = s === 0 ? SC.LEFT_FIRST : SC.LEFT_REST;
    const mw = Math.max((width - left - SC.PAD_R) / count, Math.max(...minWs.slice(s, s + count)));
    const sysW = left + count * mw + SC.PAD_R;
    const measuresMeta = Array.from({ length: count }, (_, k) => ({ idx: s + k, x: left + k * mw, w: mw }));
    const staves = pers.map(per => ({ measures: Array.from({ length: count }, (_, k) => layoutMeasure(per[s + k] ?? [], s + k, left + k * mw, mw, minEl, m)) }));
    systems.push({ start: s, count, left, width: sysW, measures: measuresMeta, staves });
  }
  return { systems, mps };
}

// ═══════════════════════════════════════════════════════════════════════════
// GENERADOR DE PDF VECTORIAL (sin dependencias)
// ═══════════════════════════════════════════════════════════════════════════
const PDF_INK = "#18181b"; const PDF_MUTED = "#6b7280"; const PDF_FAINT = "#a1a1aa"; const PDF_VIOLET = "#6d28d9"; const PDF_LOOPFILL = "#f3eeff"; const PDF_RULE = "#d4d4d8";
function pdfColor(hex: string, stroke: boolean): string { const n = parseInt(hex.slice(1), 16); const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255; return `${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} ${stroke ? "RG" : "rg"}`; }
function pdfEsc(s: string): string { let out = ""; for (const ch of s) { const c = ch.charCodeAt(0); if (ch === "(" || ch === ")" || ch === "\\") out += "\\" + ch; else if (c < 256) out += ch; else out += "-"; } return out; }
const HELV_NARROW: Record<string, number> = { " ": 0.278, "i": 0.222, "l": 0.222, "j": 0.222, "t": 0.278, "f": 0.278, "r": 0.333, "m": 0.833, "w": 0.722, "I": 0.278, "L": 0.556, "M": 0.833, "W": 0.944, ".": 0.278, ",": 0.278, ":": 0.278, "·": 0.278, "-": 0.333, "/": 0.278, "=": 0.584, "(": 0.333, ")": 0.333 };
function pdfTextWidth(s: string, size: number, font: string): number { const times = font === "F3" || font === "F4"; let w = 0; for (const ch of s) { if (!times && HELV_NARROW[ch] !== undefined) w += HELV_NARROW[ch]; else if (/[0-9]/.test(ch)) w += times ? 0.5 : 0.556; else if (/[A-ZÁÉÍÓÚÑÜ]/.test(ch)) w += times ? 0.68 : 0.68; else if (/[a-záéíóúñü]/.test(ch)) w += times ? 0.48 : 0.556; else w += 0.3; } return w * size; }
class PdfPen {
  ops: string[] = [];
  constructor(private ox: number, private oy: number, private s: number) {}
  private X(v: number) { return (this.ox + v * this.s).toFixed(2); }
  private Y(v: number) { return (this.oy - v * this.s).toFixed(2); }
  line(x1: number, y1: number, x2: number, y2: number, w: number, color: string) { this.ops.push(`${pdfColor(color, true)} ${(w * this.s).toFixed(2)} w 1 J 1 j ${this.X(x1)} ${this.Y(y1)} m ${this.X(x2)} ${this.Y(y2)} l S`); }
  rect(x: number, y: number, w: number, h: number, color: string) { this.ops.push(`${pdfColor(color, false)} ${this.X(x)} ${this.Y(y + h)} ${(w * this.s).toFixed(2)} ${(h * this.s).toFixed(2)} re f`); }
  curve(p0: number[], c1: number[], c2: number[], p1: number[], w: number, color: string) { this.ops.push(`${pdfColor(color, true)} ${(w * this.s).toFixed(2)} w 1 J 1 j ${this.X(p0[0])} ${this.Y(p0[1])} m ${this.X(c1[0])} ${this.Y(c1[1])} ${this.X(c2[0])} ${this.Y(c2[1])} ${this.X(p1[0])} ${this.Y(p1[1])} c S`); }
  quad(x0: number, y0: number, qx: number, qy: number, x1: number, y1: number, w: number, color: string) { this.curve([x0, y0], [x0 + (2 / 3) * (qx - x0), y0 + (2 / 3) * (qy - y0)], [x1 + (2 / 3) * (qx - x1), y1 + (2 / 3) * (qy - y1)], [x1, y1], w, color); }
  ellipse(cx: number, cy: number, rx: number, ry: number, rot: number, filled: boolean, color: string, lw: number) {
    const k = 0.5522847498; const a = (rot * Math.PI) / 180, co = Math.cos(a), si = Math.sin(a);
    const P = (dx: number, dy: number) => [cx + dx * co - dy * si, cy + dx * si + dy * co];
    const p0 = P(rx, 0), p1 = P(0, ry), p2 = P(-rx, 0), p3 = P(0, -ry);
    const segs = [[P(rx, k * ry), P(k * rx, ry), p1], [P(-k * rx, ry), P(-rx, k * ry), p2], [P(-rx, -k * ry), P(-k * rx, -ry), p3], [P(k * rx, -ry), P(rx, -k * ry), p0]];
    let d = `${this.X(p0[0])} ${this.Y(p0[1])} m`;
    for (const s of segs) d += ` ${this.X(s[0][0])} ${this.Y(s[0][1])} ${this.X(s[1][0])} ${this.Y(s[1][1])} ${this.X(s[2][0])} ${this.Y(s[2][1])} c`;
    d += " h";
    this.ops.push(filled ? `${pdfColor(color, false)} ${d} f` : `${pdfColor(color, true)} ${(lw * this.s).toFixed(2)} w ${d} S`);
  }
  circle(cx: number, cy: number, r: number, color: string) { this.ellipse(cx, cy, r, r, 0, true, color, 0); }
  text(s: string, x: number, y: number, size: number, font: string, color: string, align: "left" | "center" | "right" = "left") {
    const fs = size * this.s; const w = pdfTextWidth(s, fs, font);
    const tx = align === "center" ? this.ox + x * this.s - w / 2 : align === "right" ? this.ox + x * this.s - w : this.ox + x * this.s;
    this.ops.push(`BT ${pdfColor(color, false)} /${font} ${fs.toFixed(2)} Tf ${tx.toFixed(2)} ${this.Y(y)} Td (${pdfEsc(s)}) Tj ET`);
  }
}
interface PdfPage { w: number; h: number; ops: string[] }
interface PdfMeta { title: string; author: string; subject: string }
class PdfDoc {
  pages: PdfPage[] = []; ops: string[] = []; y: number; contLabel = "";
  constructor(public PW: number, public PH: number, public M: number) { this.y = M; }
  get contentW() { return this.PW - this.M * 2; }
  text(s: string, x: number, yTop: number, size: number, font: string, color: string, align: "left" | "center" | "right" = "left") { const w = pdfTextWidth(s, size, font); const tx = align === "center" ? this.M + (this.contentW - w) / 2 : align === "right" ? this.PW - this.M - w : x; this.ops.push(`BT ${pdfColor(color, false)} /${font} ${size.toFixed(2)} Tf ${tx.toFixed(2)} ${(this.PH - yTop).toFixed(2)} Td (${pdfEsc(s)}) Tj ET`); }
  rule(yTop: number, w: number, color: string, x1?: number, x2?: number) { this.ops.push(`${pdfColor(color, true)} ${w} w ${(x1 ?? this.M).toFixed(2)} ${(this.PH - yTop).toFixed(2)} m ${(x2 ?? this.PW - this.M).toFixed(2)} ${(this.PH - yTop).toFixed(2)} l S`); }
  newPage() { this.pages.push({ w: this.PW, h: this.PH, ops: this.ops }); this.ops = []; this.y = this.M + (this.contLabel ? 26 : 0); if (this.contLabel) this.text(`${this.contLabel} · continuación`, this.M, this.M + 12, 8.5, "F2", PDF_MUTED); }
  ensure(h: number) { if (this.y + h > this.PH - this.M - 26) this.newPage(); }
  tempoMark(x: number, yTop: number, bpm: number) { const pen = new PdfPen(x, this.PH - yTop, 1); pen.ellipse(5, 0, 4.4, 3.2, -18, true, PDF_INK, 0); pen.line(8.9, -2, 8.9, -17, 1.5, PDF_INK); pen.text(`= ${bpm}`, 14, 3.5, 11, "F2", PDF_INK); this.ops.push(...pen.ops); }
  add(pen: PdfPen) { this.ops.push(...pen.ops); }
  finish() { if (this.ops.length || this.pages.length === 0) this.pages.push({ w: this.PW, h: this.PH, ops: this.ops }); this.ops = []; }
}
function buildPdfBlob(pages: PdfPage[], meta: PdfMeta): Blob {
  const objs: string[] = []; const pageRefs: string[] = [];
  pages.forEach((_, i) => pageRefs.push(`${7 + i * 2} 0 R`));
  objs[0] = `<< /Type /Catalog /Pages 2 0 R >>`;
  objs[1] = `<< /Type /Pages /Kids [${pageRefs.join(" ")}] /Count ${pages.length} >>`;
  objs[2] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>`;
  objs[3] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>`;
  objs[4] = `<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>`;
  objs[5] = `<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold /Encoding /WinAnsiEncoding >>`;
  pages.forEach((pg, i) => {
    const pageNum = 7 + i * 2; const contentNum = pageNum + 1; const content = pg.ops.join("\n");
    objs[pageNum - 1] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pg.w.toFixed(2)} ${pg.h.toFixed(2)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R /F4 6 0 R >> >> /Contents ${contentNum} 0 R >>`;
    objs[contentNum - 1] = `<< /Length ${content.length} >>\nstream\n${content}\nendstream`;
  });
  const infoNum = objs.length + 1;
  objs.push(`<< /Title (${pdfEsc(meta.title)}) /Author (${pdfEsc(meta.author)}) /Subject (${pdfEsc(meta.subject)}) /Creator (${pdfEsc(APP_NAME)}) /Producer (${pdfEsc(APP_NAME)}) >>`);
  let pdf = "%PDF-1.4\n"; const offsets: number[] = [];
  objs.forEach((body, i) => { offsets[i] = pdf.length; pdf += `${i + 1} 0 obj\n${body}\nendobj\n`; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  offsets.forEach(o => { pdf += `${String(o).padStart(10, "0")} 00000 n \n`; });
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info ${infoNum} 0 R >>\nstartxref\n${xref}\n%%EOF`;
  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i) & 0xff;
  return new Blob([bytes], { type: "application/pdf" });
}
interface PdfStaffOpts { measures: ScoreMeasure[]; notation: NotationElement[]; posMap: Map<number, { si: number; headX: number }>; si: number; sysLeft: number; sysWidth: number; sysStart: number; sysCount: number; meter: Meter; timeSig: { beats: number; division: number }; xStyle: boolean; showTimeSig: boolean; showMeasureNumbers: boolean; showBarlines: boolean; isLastSystem: boolean; loopEnabled: boolean; loopStart: number; loopEnd: number; showLoopShade: boolean; }
function drawPdfStaff(pen: PdfPen, o: PdfStaffOpts) {
  const endX = o.sysWidth - SC.PAD_R;
  if (o.showLoopShade && o.loopEnabled) {
    const from = Math.max(o.loopStart - 1, o.sysStart); const to = Math.min(o.loopEnd, o.sysStart + o.sysCount);
    if (to > from) {
      const x1 = o.measures[from - o.sysStart].x; const last = o.measures[to - 1 - o.sysStart]; const x2 = last.x + last.w;
      pen.rect(x1, SC.PLAY_TOP - 8, x2 - x1, SC.PLAY_H + 16, PDF_LOOPFILL);
      pen.line(x1, SC.PLAY_TOP - 8, x2, SC.PLAY_TOP - 8, 1.6, PDF_VIOLET);
      pen.text("REPETIR", x1 + 3, SC.PLAY_TOP - 12, 7, "F2", PDF_VIOLET);
    }
  }
  pen.line(o.sysLeft, SC.STAFF_Y, endX, SC.STAFF_Y, 1.4, PDF_INK);
  pen.rect(12, SC.STAFF_Y - 11, 3.2, 22, PDF_INK); pen.rect(19, SC.STAFF_Y - 11, 3.2, 22, PDF_INK);
  if (o.showTimeSig) { pen.text(String(o.timeSig.beats), 46, SC.STAFF_Y - 2.5, 17, "F4", PDF_INK, "center"); pen.text(String(o.timeSig.division), 46, SC.STAFF_Y + 15.5, 17, "F4", PDF_INK, "center"); }
  for (const me of o.measures) {
    const inLoop = o.loopEnabled && me.idx + 1 >= o.loopStart && me.idx + 1 <= o.loopEnd;
    if (o.showMeasureNumbers) pen.text(String(me.idx + 1), me.x + 3, SC.NUM_Y, 10.5, "F2", inLoop ? PDF_VIOLET : PDF_FAINT);
    if (o.showBarlines) pen.line(me.x, SC.STAFF_Y - 13, me.x, SC.STAFF_Y + 13, 1.2, PDF_INK);
    for (const sl of me.slots) {
      const e = sl.el; const hx = sl.headX; const sx = hx + 4.6;
      const filled = e.figure !== "whole" && e.figure !== "half"; const hasStem = e.figure !== "whole";
      if (e.type === "note") {
        if (o.xStyle) {
          if (!filled) pen.ellipse(hx, SC.STAFF_Y, 7.2, 5.6, 0, false, PDF_INK, 1.6);
          pen.line(hx - 4.6, SC.STAFF_Y - 4.6, hx + 4.6, SC.STAFF_Y + 4.6, 2.6, PDF_INK);
          pen.line(hx - 4.6, SC.STAFF_Y + 4.6, hx + 4.6, SC.STAFF_Y - 4.6, 2.6, PDF_INK);
        } else pen.ellipse(hx, SC.STAFF_Y, e.figure === "whole" ? 6.8 : 5.4, e.figure === "whole" ? 4.6 : 3.9, -18, filled, PDF_INK, 1.8);
        if (hasStem) pen.line(sx, SC.STAFF_Y - 3, sx, SC.STEM_TOP, 1.6, PDF_INK);
        if (e.dotted) pen.circle(hx + 11.5, SC.STAFF_Y - 4.5, 1.8, PDF_INK);
      } else if (e.measureRest || e.figure === "whole") { pen.rect(hx - 8, SC.STAFF_Y, 16, 5, PDF_INK); if (e.dotted) pen.circle(hx + 12, SC.STAFF_Y + 2.5, 1.8, PDF_INK); }
      else if (e.figure === "half") { pen.rect(hx - 8, SC.STAFF_Y - 5, 16, 5, PDF_INK); if (e.dotted) pen.circle(hx + 12, SC.STAFF_Y - 2.5, 1.8, PDF_INK); }
      else {
        const gx = (u: number) => hx - 16.2 + 1.35 * u; const gy = (v: number) => SC.STAFF_Y - 16.2 + 1.35 * v;
        if (e.figure === "quarter") { pen.line(gx(9), gy(3), gx(14), gy(9), 2.7, PDF_INK); pen.line(gx(14), gy(9), gx(10), gy(13), 2.7, PDF_INK); pen.line(gx(10), gy(13), gx(14), gy(17), 2.7, PDF_INK); pen.quad(gx(14), gy(17), gx(10), gy(17), gx(10), gy(21), 2.7, PDF_INK); }
        else {
          pen.line(gx(15), gy(3), gx(10), gy(21), 2.16, PDF_INK);
          const nf = FIGURE_ORDER.indexOf(e.figure) - 2;
          for (let i = 0; i < nf; i++) { const cy = 6 + i * 5; const stx = 15 - ((cy - 3) * 5) / 18; pen.circle(gx(stx - 4), gy(cy), 2.7, PDF_INK); pen.quad(gx(stx - 4), gy(cy), gx(stx - 1.5), gy(cy + 0.5), gx(stx), gy(cy - 2), 1.89, PDF_INK); }
        }
        if (e.dotted) pen.circle(gx(20.5), gy(12), 2.3, PDF_INK);
      }
      if (!e.tied && !e.measureRest) pen.text(countLabel(e.startStep % o.meter.measureSteps, o.meter), hx, SC.COUNT_Y, 10.5, e.type === "note" ? "F2" : "F1", e.type === "note" ? PDF_MUTED : PDF_FAINT, "center");
    }
    for (const b of me.beams) pen.rect(b.x1, b.y, Math.max(1.5, b.x2 - b.x1), SC.BEAM_H, PDF_INK);
    for (const f of me.flags) for (let j = 0; j < f.n; j++) { const y = SC.STEM_TOP + j * SC.BEAM_GAP; pen.curve([f.x, y], [f.x + 1, y + 4], [f.x + 7.5, y + 5], [f.x + 5.5, y + 10.5], 2, PDF_INK); }
  }
  for (const me of o.measures) for (const sl of me.slots) {
    const e = sl.el;
    if (e.type === "note" && e.tied) {
      const prev = o.posMap.get(sl.idx - 1);
      if (prev) { if (prev.si === o.si) pen.quad(prev.headX + 7, SC.STAFF_Y + 9, (prev.headX + sl.headX) / 2, SC.STAFF_Y + 21, sl.headX - 7, SC.STAFF_Y + 9, 1.6, PDF_INK); else pen.quad(o.sysLeft, SC.STAFF_Y + 15, (o.sysLeft + sl.headX) / 2, SC.STAFF_Y + 21, sl.headX - 7, SC.STAFF_Y + 9, 1.6, PDF_INK); }
    }
    const next = o.notation[sl.idx + 1];
    if (e.type === "note" && next?.tied) { const np = o.posMap.get(sl.idx + 1); if (np && np.si !== o.si) pen.quad(sl.headX + 7, SC.STAFF_Y + 9, (sl.headX + endX) / 2, SC.STAFF_Y + 21, endX, SC.STAFF_Y + 15, 1.6, PDF_INK); }
  }
  if (o.showBarlines) { if (o.isLastSystem) { pen.line(endX - 7, SC.STAFF_Y - 13, endX - 7, SC.STAFF_Y + 13, 1.2, PDF_INK); pen.rect(endX - 3.5, SC.STAFF_Y - 13, 3.5, 26, PDF_INK); } else pen.line(endX, SC.STAFF_Y - 13, endX, SC.STAFF_Y + 13, 1.2, PDF_INK); }
}

// ═══════════════════════════════════════════════════════════════════════════
// DISPLAY DE TRANSPORTE
// ═══════════════════════════════════════════════════════════════════════════
function BeatDisplay({ currentStep, countInBeat, meter, measures, compact = false }: { currentStep: number; countInBeat: number; meter: Meter; measures: number; compact?: boolean }) {
  const counting = countInBeat > 0; const playing = currentStep >= 0;
  const ms = meter.measureSteps;
  const measure = playing ? Math.floor(currentStep / ms) + 1 : 0;
  const inM = playing ? currentStep % ms : 0;
  const beat = counting ? countInBeat : Math.floor(inM / meter.beatSteps) + 1;
  const syll = counting ? String(countInBeat) : playing ? countLabel(inM, meter) : "–";
  const live = counting || playing;
  return (
    <div className={`flex items-center select-none ${compact ? "gap-1.5" : "gap-2 sm:gap-3"}`} title="Compás · tiempos (el 1 lleva acento) · subdivisión">
      <div className="flex flex-col items-center leading-none">
        <span className={`text-[9px] uppercase font-bold tracking-wider ${counting ? "text-cyan-500 dark:text-cyan-400" : "text-zinc-400"}`}>{counting ? "Conteo" : "Compás"}</span>
        <span className={`font-mono font-black ${compact ? "text-sm" : "text-lg"} ${counting ? "text-cyan-500 dark:text-cyan-400" : playing ? "text-violet-600 dark:text-violet-400" : "text-zinc-400"}`}>
          {counting ? countInBeat : playing ? measure : "–"}<span className="text-zinc-400 text-[10px] font-bold">/{counting ? meter.groups : measures}</span>
        </span>
      </div>
      <div className="flex items-center gap-1 flex-wrap max-w-[120px]">
        {Array.from({ length: meter.groups }).map((_, i) => {
          const active = live && i === beat - 1; const passed = live && i < beat - 1;
          return (<span key={active ? `${counting ? "c" : measure}-${i}` : i} className={`rounded-full ${i === 0 ? "ring-2 ring-violet-400/60" : ""} ${compact ? "w-2 h-2" : "w-2.5 h-2.5 sm:w-3 sm:h-3"} ${active ? (counting ? "bg-cyan-400 rf-pop shadow-[0_0_10px_rgba(34,211,238,.8)]" : "bg-amber-400 rf-pop shadow-[0_0_10px_rgba(251,191,36,.8)]") : passed ? "bg-violet-400" : "bg-zinc-300 dark:bg-zinc-700"}`} />);
        })}
      </div>
      <span className={`font-mono font-bold text-center rounded py-0.5 ${compact ? "w-5 text-xs" : "w-6 text-sm"} ${counting ? "bg-cyan-400/20 text-cyan-600 dark:text-cyan-300" : playing ? "bg-amber-400/20 text-amber-600 dark:text-amber-300" : "bg-zinc-200/70 text-zinc-400 dark:bg-zinc-800"}`}>{syll}</span>
    </div>
  );
}
const MetronomeIcon = ({ size = 18 }: { size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d="M9 3h6l3 18H6L9 3z" /><path d="M12 14L17 6" /><circle cx="12" cy="14" r="1.5" fill="currentColor" stroke="none" /></svg>);
const SpeakerIcon = ({ muted, size = 18 }: { muted: boolean; size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" stroke="none" />{muted ? <><line x1="16" y1="9" x2="22" y2="15" /><line x1="22" y1="9" x2="16" y2="15" /></> : <><path d="M15.5 8.5a5 5 0 010 7" /><path d="M18.5 5.5a9 9 0 010 13" /></>}</svg>);
const CountInIcon = ({ size = 18 }: { size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>);
const HelpIcon = ({ size = 18 }: { size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="12" cy="12" r="9.2" /><path d="M9.2 9.2a2.9 2.9 0 015.6 1c0 2-2.8 2.4-2.8 4" /><circle cx="12" cy="17.4" r="1.1" fill="currentColor" stroke="none" /></svg>);
const DownloadIcon = ({ size = 16 }: { size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12" /><path d="M7.5 10.5L12 15l4.5-4.5" /><path d="M4 19h16" /></svg>);
const PartsIcon = ({ size = 18 }: { size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="8" height="16" rx="1.5" /><rect x="13" y="4" width="8" height="16" rx="1.5" /><path d="M5.5 9h3M5.5 12h3M15.5 9h3M15.5 12h3" /></svg>);
const ScoreIcon = ({ size = 18 }: { size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round"><path d="M5 4v16" strokeWidth="2.4" /><path d="M8 6h12M8 10h12M8 14h12M8 18h12" /><circle cx="12" cy="10" r="1.5" fill="currentColor" stroke="none" /><circle cx="16" cy="18" r="1.5" fill="currentColor" stroke="none" /></svg>);
const ChevronLeft = () => (<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>);
const ChevronRight = () => (<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18l6-6-6-6" /></svg>);

// ═══════════════════════════════════════════════════════════════════════════
// MENÚ DESPLEGABLE DE EXPORTACIÓN
// ═══════════════════════════════════════════════════════════════════════════
const ExportMenu = ({ onExport, disabled, variant = "main", onViewScore }: { onExport: (scope: ExportScope) => void; disabled: boolean; variant?: "main" | "part" | "score"; onViewScore?: () => void; }) => {
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const mainBtnClass = variant === "main"
    ? "h-10 px-3 sm:px-4 rounded-full text-sm font-bold border border-cyan-400/60 text-cyan-700 dark:text-cyan-200 bg-cyan-500/10 hover:bg-cyan-500/20 transition flex items-center gap-2 touch-manipulation disabled:opacity-50"
    : variant === "score"
    ? "h-9 px-3 rounded-full text-xs font-bold text-white bg-gradient-to-r from-cyan-600 to-violet-600 hover:brightness-110 transition shadow-[0_0_16px_rgba(34,211,238,.35)] flex items-center gap-1.5 touch-manipulation disabled:opacity-50"
    : "h-9 px-3 rounded-full text-xs font-bold text-white bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:brightness-110 transition shadow-[0_0_16px_rgba(139,92,246,.4)] flex items-center gap-1.5 touch-manipulation disabled:opacity-50";

  const label = variant === "main" ? "Exportar" : variant === "score" ? "Director" : "Partes";

  return (
    <div ref={menuRef} className="relative">
      <button
        onClick={() => setIsOpen(!isOpen)}
        disabled={disabled}
        className={mainBtnClass}
      >
        <DownloadIcon size={variant === "main" ? 16 : 14} />
        <span className="hidden sm:inline">{label}</span>
        <span className="text-[10px] opacity-70">▼</span>
      </button>
      {isOpen && (
        <div className="absolute right-0 mt-2 w-64 bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-xl shadow-2xl z-50 overflow-hidden">
          <div className="px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border-b border-zinc-200 dark:border-zinc-700">
            <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">Formatos disponibles</span>
          </div>
          <div className="max-h-96 overflow-y-auto rf-scroll">
            
            <div className="px-2 pt-2 pb-1">
              <span className="text-[9px] font-bold uppercase text-zinc-400 px-2">📄 Partitura PDF</span>
            </div>
            {variant === "main" && onViewScore && (
  <>
    <button 
      onClick={() => { onViewScore(); setIsOpen(false); }} 
      className="w-full px-4 py-2.5 text-left text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2 bg-gradient-to-r from-cyan-500/10 to-violet-500/10 border-b border-zinc-200 dark:border-zinc-700"
    >
      <ScoreIcon size={14} /> 
      <span className="font-bold">Ver Score del director</span>
      <span className="ml-auto text-[9px] text-cyan-600 dark:text-cyan-300">Vista previa</span>
    </button>
    <div className="px-2 pt-2 pb-1">
      <span className="text-[9px] font-bold uppercase text-zinc-400 px-2">📥 Descargar archivos</span>
    </div>
  </>
)}
            {variant !== "part" && (
              <button onClick={() => { onExport("parts"); setIsOpen(false); }} className="w-full px-4 py-2 text-left text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2">
                <PartsIcon size={14} /> <span>Partes individuales</span>
              </button>
            )}
            {variant !== "part" && (
              <button onClick={() => { onExport("score"); setIsOpen(false); }} className="w-full px-4 py-2 text-left text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2">
                <ScoreIcon size={14} /> <span>Score del director</span>
              </button>
            )}
            {variant === "part" && (
              <button onClick={() => { onExport("part"); setIsOpen(false); }} className="w-full px-4 py-2 text-left text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2">
                <DownloadIcon size={14} /> <span>Parte individual</span>
              </button>
            )}

            
            <div className="px-2 pt-2 pb-1 border-t border-zinc-200 dark:border-zinc-700">
              <span className="text-[9px] font-bold uppercase text-zinc-400 px-2">🎹 MIDI</span>
            </div>
            {variant !== "part" && (
              <button onClick={() => { onExport("midi-score"); setIsOpen(false); }} className="w-full px-4 py-2 text-left text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2">
                <ScoreIcon size={14} /> <span>Score completo</span>
              </button>
            )}
            {variant !== "score" && (
              <button onClick={() => { onExport("midi-part"); setIsOpen(false); }} className="w-full px-4 py-2 text-left text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2">
                <DownloadIcon size={14} /> <span>Solo parte actual</span>
              </button>
            )}

            
            <div className="px-2 pt-2 pb-1 border-t border-zinc-200 dark:border-zinc-700">
              <span className="text-[9px] font-bold uppercase text-zinc-400 px-2">🎼 MusicXML</span>
            </div>
            {variant !== "part" && (
              <button onClick={() => { onExport("xml-score"); setIsOpen(false); }} className="w-full px-4 py-2 text-left text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2">
                <ScoreIcon size={14} /> <span>Score completo</span>
              </button>
            )}
            {variant !== "score" && (
              <button onClick={() => { onExport("xml-part"); setIsOpen(false); }} className="w-full px-4 py-2 text-left text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2">
                <DownloadIcon size={14} /> <span>Solo parte actual</span>
              </button>
            )}

            
            <div className="px-2 pt-2 pb-1 border-t border-zinc-200 dark:border-zinc-700">
              <span className="text-[9px] font-bold uppercase text-zinc-400 px-2">🔊 Audio WAV</span>
            </div>
            {variant !== "part" && (
              <button onClick={() => { onExport("audio-score"); setIsOpen(false); }} className="w-full px-4 py-2 text-left text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2">
                <ScoreIcon size={14} /> <span>Score completo</span>
              </button>
            )}
            {variant !== "score" && (
              <button onClick={() => { onExport("audio-part"); setIsOpen(false); }} className="w-full px-4 py-2 text-left text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2">
                <DownloadIcon size={14} /> <span>Solo parte actual</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════════════
// CONTENIDO DE UN PENTAGRAMA
// ═══════════════════════════════════════════════════════════════════════════
interface StaffContentProps { measures: ScoreMeasure[]; notation: NotationElement[]; posMap: Map<number, { si: number; headX: number }>; si: number; sysLeft: number; sysWidth: number; sysStart: number; sysCount: number; meter: Meter; effIdx: number; xStyle: boolean; currentStep: number; hitSeq: number; timeSig: { beats: number; division: number } | null; showMeasureNumbers?: boolean; showBarlines?: boolean; isLastSystem?: boolean; loopEnabled: boolean; loopStart: number; loopEnd: number; showLoopShade?: boolean; activeMeasure: number; onEdit?: (el: NotationElement) => void; onLoopTap?: (m: number) => void; }
function StaffContent(p: StaffContentProps) {
  const AMBER = "#f59e0b"; const VIOLET = "#8b5cf6";
  const endX = p.sysWidth - SC.PAD_R;
  const showNums = p.showMeasureNumbers !== false; const showBars = p.showBarlines !== false; const showShade = p.showLoopShade !== false;
  const loopShade = () => {
    if (!showShade || !p.loopEnabled) return null;
    const from = Math.max(p.loopStart - 1, p.sysStart); const to = Math.min(p.loopEnd, p.sysStart + p.sysCount);
    if (to <= from) return null;
    const x1 = p.measures[from - p.sysStart].x; const last = p.measures[to - 1 - p.sysStart]; const x2 = last.x + last.w;
    return (<g pointerEvents="none"><rect x={x1} y={SC.PLAY_TOP - 8} width={x2 - x1} height={SC.PLAY_H + 16} fill={VIOLET} opacity={0.07} /><line x1={x1} y1={SC.PLAY_TOP - 8} x2={x2} y2={SC.PLAY_TOP - 8} stroke={VIOLET} strokeWidth={2} opacity={0.55} /><text x={x1 + 2} y={SC.PLAY_TOP - 12} fontSize={10} fontWeight={700} fill={VIOLET}>⟲</text></g>);
  };
  const renderSlot = (sl: ScoreSlot) => {
    const e = sl.el; const active = p.currentStep >= e.startStep && p.currentStep < e.endStep;
    const isNote = e.type === "note"; const ink = active && isNote ? AMBER : "currentColor"; const restInk = active && !isNote ? AMBER : "currentColor";
    const hx = sl.headX; const sx = hx + 4.6; const filled = e.figure !== "whole" && e.figure !== "half"; const hasStem = e.figure !== "whole";
    const value = e.endStep - e.startStep;
    const name = e.measureRest ? "Silencio de compás completo" : `${isNote ? "Nota" : "Silencio"} de ${FIGURE_NAMES[e.figure]}${e.dotted ? " con puntillo" : ""}${e.tied ? " (ligada)" : ""}`;
    return (
      <g key={sl.idx} onClick={p.onEdit ? () => p.onEdit!(e) : undefined} className={p.onEdit ? "cursor-pointer" : undefined}>
        <title>{`${name} = ${value} ${value === 1 ? FIGURE_NAMES[FIGURE_ORDER[p.effIdx]] : FIGURE_PLURAL[FIGURE_ORDER[p.effIdx]]}${p.onEdit ? ` · clic para ${isNote ? "quitar" : "poner"} el golpe` : ""}`}</title>
        <rect x={sl.x} y={SC.PLAY_TOP} width={sl.w} height={SC.PLAY_H} fill="transparent" />
        {active && !isNote && <rect x={sl.x} y={SC.PLAY_TOP} width={sl.w} height={SC.PLAY_H} rx={4} fill={AMBER} opacity={0.1} />}
        {active && isNote && <circle cx={hx} cy={SC.STAFF_Y} r={13} fill={AMBER} opacity={0.16} />}
        {active && isNote && p.hitSeq > 0 && (<circle key={p.hitSeq} cx={hx} cy={SC.STAFF_Y} r={10} fill="none" stroke={AMBER} strokeWidth={2} className="rf-ripple" />)}
        {isNote ? (<>{p.xStyle ? (<>{!filled && <ellipse cx={hx} cy={SC.STAFF_Y} rx={7.2} ry={5.6} fill="none" stroke={ink} strokeWidth={1.6} />}<line x1={hx - 4.6} y1={SC.STAFF_Y - 4.6} x2={hx + 4.6} y2={SC.STAFF_Y + 4.6} stroke={ink} strokeWidth={2.6} strokeLinecap="round" /><line x1={hx - 4.6} y1={SC.STAFF_Y + 4.6} x2={hx + 4.6} y2={SC.STAFF_Y - 4.6} stroke={ink} strokeWidth={2.6} strokeLinecap="round" /></>) : (<ellipse cx={hx} cy={SC.STAFF_Y} rx={e.figure === "whole" ? 6.8 : 5.4} ry={e.figure === "whole" ? 4.6 : 3.9} transform={`rotate(-18 ${hx} ${SC.STAFF_Y})`} fill={filled ? ink : "none"} stroke={ink} strokeWidth={filled ? 0 : 1.8} />)}{hasStem && <line x1={sx} y1={SC.STAFF_Y - 3} x2={sx} y2={SC.STEM_TOP} stroke={ink} strokeWidth={1.6} />}{e.dotted && <circle cx={hx + 11.5} cy={SC.STAFF_Y - 4.5} r={1.8} fill={ink} />}</>)
        : e.measureRest || e.figure === "whole" ? (<><rect x={hx - 8} y={SC.STAFF_Y} width={16} height={5} fill={restInk} />{e.dotted && <circle cx={hx + 12} cy={SC.STAFF_Y + 2.5} r={1.8} fill={restInk} />}</>)
        : e.figure === "half" ? (<><rect x={hx - 8} y={SC.STAFF_Y - 5} width={16} height={5} fill={restInk} />{e.dotted && <circle cx={hx + 12} cy={SC.STAFF_Y - 2.5} r={1.8} fill={restInk} />}</>)
        : (<g transform={`translate(${hx - 16.2} ${SC.STAFF_Y - 16.2}) scale(1.35)`}><SilenceGlyph figure={e.figure} color={restInk} dotted={e.dotted} /></g>)}
        {!e.tied && !e.measureRest && (<text x={hx} y={SC.COUNT_Y} textAnchor="middle" fontSize={10.5} fontWeight={isNote ? 700 : 400} fill="currentColor" opacity={isNote ? 0.8 : 0.35}>{countLabel(e.startStep % p.meter.measureSteps, p.meter)}</text>)}
      </g>
    );
  };
  const ties = p.measures.flatMap(me => me.slots).flatMap(sl => {
    const e = sl.el; const paths: string[] = [];
    if (e.type === "note" && e.tied) {
      const prev = p.posMap.get(sl.idx - 1);
      if (prev) { if (prev.si === p.si) paths.push(`M ${prev.headX + 7} ${SC.STAFF_Y + 9} Q ${(prev.headX + sl.headX) / 2} ${SC.STAFF_Y + 21} ${sl.headX - 7} ${SC.STAFF_Y + 9}`); else paths.push(`M ${p.sysLeft} ${SC.STAFF_Y + 15} Q ${(p.sysLeft + sl.headX) / 2} ${SC.STAFF_Y + 21} ${sl.headX - 7} ${SC.STAFF_Y + 9}`); }
    }
    const next = p.notation[sl.idx + 1];
    if (e.type === "note" && next?.tied) { const np = p.posMap.get(sl.idx + 1); if (np && np.si !== p.si) paths.push(`M ${sl.headX + 7} ${SC.STAFF_Y + 9} Q ${(sl.headX + endX) / 2} ${SC.STAFF_Y + 21} ${endX} ${SC.STAFF_Y + 15}`); }
    return paths.map((d, i) => <path key={`${sl.idx}-${i}`} d={d} fill="none" stroke="currentColor" strokeWidth={1.6} opacity={0.9} />);
  });
  return (
    <>{loopShade()}
    <line x1={p.sysLeft} y1={SC.STAFF_Y} x2={endX} y2={SC.STAFF_Y} stroke="currentColor" strokeWidth={1.4} />
    <rect x={12} y={SC.STAFF_Y - 11} width={3.2} height={22} fill="currentColor" /><rect x={19} y={SC.STAFF_Y - 11} width={3.2} height={22} fill="currentColor" />
    {p.timeSig && (<><text x={46} y={SC.STAFF_Y - 2.5} textAnchor="middle" fontSize={17} fontWeight={800} fill="currentColor" fontFamily="Georgia, serif">{p.timeSig.beats}</text><text x={46} y={SC.STAFF_Y + 15.5} textAnchor="middle" fontSize={17} fontWeight={800} fill="currentColor" fontFamily="Georgia, serif">{p.timeSig.division}</text></>)}
    {p.measures.map(me => {
      const inLoop = p.loopEnabled && me.idx + 1 >= p.loopStart && me.idx + 1 <= p.loopEnd; const isActive = me.idx === p.activeMeasure;
      return (
        <g key={me.idx}>
          {showNums && (<g onClick={p.onLoopTap ? (e) => { e.stopPropagation(); p.onLoopTap!(me.idx + 1); } : undefined} className={p.onLoopTap ? "cursor-pointer" : undefined}>
            {p.onLoopTap && <title>{`Compás ${me.idx + 1} · toca para fijar el loop aquí, toca otro para extenderlo`}</title>}
            <rect x={me.x} y={3} width={28} height={19} fill="transparent" />
            <text x={me.x + 3} y={SC.NUM_Y} fontSize={10.5} fontWeight={700} fill={isActive ? AMBER : inLoop ? VIOLET : "currentColor"} opacity={isActive || inLoop ? 1 : 0.45}>{me.idx + 1}{inLoop ? " ⟲" : ""}</text>
          </g>)}
          {showBars && <line x1={me.x} y1={SC.STAFF_Y - 13} x2={me.x} y2={SC.STAFF_Y + 13} stroke="currentColor" strokeWidth={1.2} opacity={0.85} />}
          {me.slots.map(renderSlot)}
          {me.beams.map((b, i) => (<rect key={i} x={b.x1} y={b.y} width={Math.max(1.5, b.x2 - b.x1)} height={SC.BEAM_H} rx={0.5} fill="currentColor" />))}
          {me.flags.flatMap((f, i) => Array.from({ length: f.n }).map((_, j) => (<path key={`${i}-${j}`} d={`M ${f.x} ${SC.STEM_TOP + j * SC.BEAM_GAP} C ${f.x + 1} ${SC.STEM_TOP + 4 + j * SC.BEAM_GAP}, ${f.x + 7.5} ${SC.STEM_TOP + 5 + j * SC.BEAM_GAP}, ${f.x + 5.5} ${SC.STEM_TOP + 10.5 + j * SC.BEAM_GAP}`} stroke="currentColor" strokeWidth={2} fill="none" strokeLinecap="round" />)))}
        </g>
      );
    })}
    {ties}
    {showBars && (p.isLastSystem ? (<><line x1={endX - 7} y1={SC.STAFF_Y - 13} x2={endX - 7} y2={SC.STAFF_Y + 13} stroke="currentColor" strokeWidth={1.2} /><rect x={endX - 3.5} y={SC.STAFF_Y - 13} width={3.5} height={26} fill="currentColor" /></>) : (<line x1={endX} y1={SC.STAFF_Y - 13} x2={endX} y2={SC.STAFF_Y + 13} stroke="currentColor" strokeWidth={1.2} opacity={0.85} />))}
    </>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// PARTE INDIVIDUAL
// ═══════════════════════════════════════════════════════════════════════════
interface RhythmScoreProps { track: Track; partNumber: number; partTotal: number; audible: boolean; notation: NotationElement[]; meter: Meter; measures: number; effIdx: number; bpm: number; timeSig: { beats: number; division: number }; currentStep: number; countInBeat: number; hitSeq: number; isPlaying: boolean; loopEnabled: boolean; loopStart: number; loopEnd: number; regionStartStep: number; regionSteps: number; playOffsetSteps: number; onLoopTap: (measure: number) => void; scrollRef: React.RefObject<HTMLDivElement | null>; onEdit: (el: NotationElement) => void; userScrolledRef: React.MutableRefObject<number>; }
function RhythmScore({ track, partNumber, partTotal, audible, notation, meter, measures, effIdx, bpm, timeSig, currentStep, countInBeat, hitSeq, isPlaying, loopEnabled, loopStart, loopEnd, regionStartStep, regionSteps, playOffsetSteps, onLoopTap, scrollRef, onEdit, userScrolledRef }: RhythmScoreProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const paperRef = useRef<HTMLDivElement>(null);
  const playRef = useRef<HTMLDivElement>(null);
  const sysRefs = useRef<(HTMLDivElement | null)[]>([]);
  const offsetsRef = useRef<{ left: number; top: number }[]>([]);
  const lastSysRef = useRef(-1);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = wrapRef.current; if (!el) return;
    const ro = new ResizeObserver(entries => { const w = Math.floor(entries[0].contentRect.width); setWidth(prev => (Math.abs(prev - w) > 1 ? w : prev)); });
    ro.observe(el); return () => ro.disconnect();
  }, []);
  const layout = useMemo(() => (width > 40 ? buildScoreLayout(notation, meter, measures, width) : null), [notation, meter, measures, width]);
  const posMap = useMemo(() => { const map = new Map<number, { si: number; headX: number }>(); layout?.systems.forEach((sys, si) => sys.measures.forEach(me => me.slots.forEach(sl => map.set(sl.idx, { si, headX: sl.headX })))); return map; }, [layout]);
  useLayoutEffect(() => { offsetsRef.current = (layout?.systems ?? []).map((_, i) => { const el = sysRefs.current[i]; return el ? { left: el.offsetLeft, top: el.offsetTop } : { left: 0, top: 0 }; }); }, [layout]);
  const stepToXY = useCallback((s: number) => {
    if (!layout) return null;
    const ms = meter.measureSteps; const mi = Math.max(0, Math.min(measures - 1, Math.floor(s / ms)));
    const si = layout.systems.findIndex(y => mi >= y.start && mi < y.start + y.count);
    if (si < 0) return null;
    const sys = layout.systems[si]; const me = sys.measures[mi - sys.start];
    const slot = me.slots.find(t => s >= t.el.startStep && s < t.el.endStep) ?? me.slots[me.slots.length - 1];
    if (!slot) return null;
    const dur = slot.el.endStep - slot.el.startStep; const rel = Math.max(0, Math.min(1, (s - slot.el.startStep) / dur));
    return { si, x: slot.x + rel * slot.w };
  }, [layout, meter.measureSteps, measures]);
  useEffect(() => {
    const el = playRef.current; if (!el || !isPlaying || !layout) return;
    const ticksPerStep = (Tone.Transport.PPQ * 4) / Math.pow(2, effIdx);
    let raf = 0;
    const tick = () => {
      const s = Tone.Transport.ticks / ticksPerStep - playOffsetSteps;
      if (s < 0) el.style.opacity = "0";
      else {
        const pos = stepToXY(regionStartStep + (s % Math.max(1, regionSteps)));
        const off = pos ? offsetsRef.current[pos.si] : null;
        if (pos && off) { el.style.opacity = "1"; el.style.transform = `translate(${off.left + pos.x}px, ${off.top + SC.PLAY_TOP}px)`; }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, [isPlaying, layout, effIdx, stepToXY, regionStartStep, regionSteps, playOffsetSteps]);
  useEffect(() => {
    const el = playRef.current; if (!el || isPlaying) return;
    if (currentStep < 0 || !layout) { el.style.opacity = "0"; return; }
    const pos = stepToXY(currentStep); const off = pos ? offsetsRef.current[pos.si] : null;
    if (pos && off) { el.style.opacity = "0.5"; el.style.transform = `translate(${off.left + pos.x}px, ${off.top + SC.PLAY_TOP}px)`; }
  }, [currentStep, isPlaying, layout, stepToXY]);
  useEffect(() => {
    if (!isPlaying) { lastSysRef.current = -1; return; }
    if (currentStep < 0 || !layout) return;
    if (Date.now() - userScrolledRef.current < 3000) return;
    const mi = Math.floor(currentStep / meter.measureSteps);
    const si = layout.systems.findIndex(y => mi >= y.start && mi < y.start + y.count);
    if (si < 0 || si === lastSysRef.current) return;
    lastSysRef.current = si;
    const sysEl = sysRefs.current[si]; const cont = scrollRef.current;
    if (!sysEl || !cont) return;
    const sr = sysEl.getBoundingClientRect(); const cr = cont.getBoundingClientRect();
    if (sr.top < cr.top + 8 || sr.bottom > cr.bottom - 8) cont.scrollBy({ top: sr.top - cr.top - 16, behavior: "smooth" });
  }, [currentStep, isPlaying, layout, meter.measureSteps, scrollRef, userScrolledRef]);
  const activeMeasure = currentStep >= 0 ? Math.floor(currentStep / meter.measureSteps) : -1;
  return (
    <div ref={paperRef} className="relative bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 rounded-md shadow-lg border border-zinc-300 dark:border-zinc-700 px-3 py-5 sm:px-8 sm:py-8">
      <div className="flex items-start justify-between gap-2 mb-1">
        <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">Parte {partNumber} / {partTotal}</span>
        {!audible ? <span className="text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 rounded bg-rose-500/15 text-rose-600 dark:text-rose-300 border border-rose-500/30">{track.muted ? "Silenciada" : "Fuera del solo"}</span> : track.solo && <span className="text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 rounded bg-amber-400/20 text-amber-600 dark:text-amber-300 border border-amber-400/40">Solo</span>}
      </div>
      <div className="text-center font-serif text-lg sm:text-2xl font-bold tracking-wide">{track.label}</div>
      <div className="text-center text-[10px] sm:text-xs uppercase tracking-[0.25em] text-zinc-500 dark:text-zinc-400">Lectura rítmica · {timeSig.beats}/{timeSig.division}</div>
      <div className="text-center text-[10px] sm:text-[11px] text-zinc-400 dark:text-zinc-500 mb-4 font-serif italic">{AUTHOR} · {AUTHOR_LINE}</div>
      <div className="flex items-center justify-between mb-2 text-xs sm:text-sm font-semibold">
        <span className="font-serif">♩ = {bpm}</span>
        {countInBeat > 0 ? <span className="text-cyan-600 dark:text-cyan-300 text-[11px] sm:text-xs font-bold uppercase tracking-wider rf-blink">Conteo previo · {countInBeat}</span> : loopEnabled && <span className="text-violet-600 dark:text-violet-300 text-[11px] sm:text-xs font-bold uppercase tracking-wider">⟲ Loop compases {loopStart}–{loopEnd}</span>}
      </div>
      <div ref={wrapRef} className="w-full transition-opacity duration-200" style={{ opacity: audible ? 1 : 0.4 }}>
        {layout?.systems.map((sys, si) => (
          <div key={si} ref={el => { sysRefs.current[si] = el; }} className="mb-1">
            <svg width={sys.width} height={SC.SYS_H} viewBox={`0 0 ${sys.width} ${SC.SYS_H}`} className="block max-w-none select-none">
              <StaffContent measures={sys.measures} notation={notation} posMap={posMap} si={si} sysLeft={sys.left} sysWidth={sys.width} sysStart={sys.start} sysCount={sys.count} meter={meter} effIdx={effIdx} xStyle={X_HEADS.has(track.type)} currentStep={currentStep} hitSeq={hitSeq} timeSig={si === 0 ? timeSig : null} isLastSystem={si === layout.systems.length - 1} loopEnabled={loopEnabled} loopStart={loopStart} loopEnd={loopEnd} activeMeasure={activeMeasure} onEdit={onEdit} onLoopTap={onLoopTap} />
            </svg>
          </div>
        ))}
      </div>
      <div ref={playRef} className="absolute left-0 top-0 w-[2px] rounded-full bg-amber-500 pointer-events-none opacity-0" style={{ height: SC.PLAY_H, boxShadow: "0 0 8px rgba(245,158,11,0.8)" }} />
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// SCORE DEL DIRECTOR
// ═══════════════════════════════════════════════════════════════════════════
interface FullScoreProps { tracks: Track[]; notations: NotationElement[][]; meter: Meter; measures: number; effIdx: number; bpm: number; timeSig: { beats: number; division: number }; currentStep: number; countInBeat: number; hits: Record<string, number>; isPlaying: boolean; loopEnabled: boolean; loopStart: number; loopEnd: number; regionStartStep: number; regionSteps: number; playOffsetSteps: number; onLoopTap: (measure: number) => void; onEdit: (trackId: string, el: NotationElement) => void; scrollRef: React.RefObject<HTMLDivElement | null>; userScrolledRef: React.MutableRefObject<number>; }
function FullScore({ tracks, notations, meter, measures, effIdx, bpm, timeSig, currentStep, countInBeat, hits, isPlaying, loopEnabled, loopStart, loopEnd, regionStartStep, regionSteps, playOffsetSteps, onLoopTap, onEdit, scrollRef, userScrolledRef }: FullScoreProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const playRef = useRef<HTMLDivElement>(null);
  const sysRefs = useRef<(HTMLDivElement | null)[]>([]);
  const offsetsRef = useRef<{ left: number; top: number }[]>([]);
  const lastSysRef = useRef(-1);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => { const el = wrapRef.current; if (!el) return; const ro = new ResizeObserver(entries => { const w = Math.floor(entries[0].contentRect.width); setWidth(prev => (Math.abs(prev - w) > 1 ? w : prev)); }); ro.observe(el); return () => ro.disconnect(); }, []);
  const labelW = width > 0 && width < 480 ? 64 : FS.LABEL_W;
  const musicW = Math.max(160, width - labelW);
  const n = Math.max(1, tracks.length);
  const sysH = fullSystemHeight(n);
  const layout = useMemo(() => (width > 140 && tracks.length > 0 ? buildFullScoreLayout(notations, meter, measures, musicW) : null), [notations, meter, measures, musicW, width, tracks.length]);
  const posMaps = useMemo(() => tracks.map((_, ti) => { const map = new Map<number, { si: number; headX: number }>(); layout?.systems.forEach((sys, si) => sys.staves[ti]?.measures.forEach(me => me.slots.forEach(sl => map.set(sl.idx, { si, headX: sl.headX })))); return map; }), [layout, tracks]);
  useLayoutEffect(() => { offsetsRef.current = (layout?.systems ?? []).map((_, i) => { const el = sysRefs.current[i]; return el ? { left: el.offsetLeft, top: el.offsetTop } : { left: 0, top: 0 }; }); }, [layout]);
  const stepToXY = useCallback((s: number) => {
    if (!layout) return null;
    const ms = meter.measureSteps; const mi = Math.max(0, Math.min(measures - 1, Math.floor(s / ms)));
    const si = layout.systems.findIndex(y => mi >= y.start && mi < y.start + y.count);
    if (si < 0) return null;
    const sys = layout.systems[si]; const me = sys.measures[mi - sys.start];
    const rel = Math.max(0, Math.min(1, (s - mi * ms) / ms));
    return { si, x: labelW + me.x + rel * me.w };
  }, [layout, meter.measureSteps, measures, labelW]);
  useEffect(() => {
    const el = playRef.current; if (!el || !isPlaying || !layout) return;
    const ticksPerStep = (Tone.Transport.PPQ * 4) / Math.pow(2, effIdx);
    let raf = 0;
    const tick = () => {
      const s = Tone.Transport.ticks / ticksPerStep - playOffsetSteps;
      if (s < 0) el.style.opacity = "0";
      else { const pos = stepToXY(regionStartStep + (s % Math.max(1, regionSteps))); const off = pos ? offsetsRef.current[pos.si] : null; if (pos && off) { el.style.opacity = "1"; el.style.transform = `translate(${off.left + pos.x}px, ${off.top + FS.TOP + 20}px)`; } }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, [isPlaying, layout, effIdx, stepToXY, regionStartStep, regionSteps, playOffsetSteps]);
  useEffect(() => { const el = playRef.current; if (!el || isPlaying) return; if (currentStep < 0 || !layout) { el.style.opacity = "0"; return; } const pos = stepToXY(currentStep); const off = pos ? offsetsRef.current[pos.si] : null; if (pos && off) { el.style.opacity = "0.5"; el.style.transform = `translate(${off.left + pos.x}px, ${off.top + FS.TOP + 20}px)`; } }, [currentStep, isPlaying, layout, stepToXY]);
  useEffect(() => {
    if (!isPlaying) { lastSysRef.current = -1; return; }
    if (currentStep < 0 || !layout) return;
    if (Date.now() - userScrolledRef.current < 3000) return;
    const mi = Math.floor(currentStep / meter.measureSteps);
    const si = layout.systems.findIndex(y => mi >= y.start && mi < y.start + y.count);
    if (si < 0 || si === lastSysRef.current) return;
    lastSysRef.current = si;
    const sysEl = sysRefs.current[si]; const cont = scrollRef.current;
    if (!sysEl || !cont) return;
    const sr = sysEl.getBoundingClientRect(); const cr = cont.getBoundingClientRect();
    if (sr.top < cr.top + 8 || sr.bottom > cr.bottom - 8) cont.scrollBy({ top: sr.top - cr.top - 16, behavior: "smooth" });
  }, [currentStep, isPlaying, layout, meter.measureSteps, scrollRef, userScrolledRef]);
  const activeMeasure = currentStep >= 0 ? Math.floor(currentStep / meter.measureSteps) : -1;
  const anySolo = tracks.some(t => t.solo);
  const VIOLET = "#8b5cf6"; const AMBER = "#f59e0b";
  const topLine = FS.TOP + SC.STAFF_Y; const botLine = FS.TOP + (n - 1) * FS.GAP + SC.STAFF_Y;
  const shortLabel = (s: string) => { const max = labelW < 80 ? 9 : 14; return s.length > max ? s.slice(0, max - 1) + "…" : s; };
  return (
    <div className="relative bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 rounded-md shadow-lg border border-zinc-300 dark:border-zinc-700 px-3 py-5 sm:px-8 sm:py-8">
      <div className="text-center font-serif text-xl sm:text-3xl font-bold tracking-wide">Score del director</div>
      <div className="text-center text-[10px] sm:text-xs uppercase tracking-[0.25em] text-zinc-500 dark:text-zinc-400 mt-1">{APP_NAME} · {timeSig.beats}/{timeSig.division} · {measures} compás{measures > 1 ? "es" : ""} · {tracks.length} pista{tracks.length > 1 ? "s" : ""}</div>
      <div className="text-center text-[10px] sm:text-[12px] text-zinc-500 dark:text-zinc-400 mb-4 font-serif italic">{AUTHOR} · {AUTHOR_LINE}</div>
      <div className="flex items-center justify-between mb-3 text-xs sm:text-sm font-semibold">
        <span className="font-serif">♩ = {bpm}</span>
        {countInBeat > 0 ? <span className="text-cyan-600 dark:text-cyan-300 text-[11px] sm:text-xs font-bold uppercase tracking-wider rf-blink">Conteo previo · {countInBeat}</span> : loopEnabled && <span className="text-violet-600 dark:text-violet-300 text-[11px] sm:text-xs font-bold uppercase tracking-wider">⟲ Loop compases {loopStart}–{loopEnd}</span>}
      </div>
      {tracks.length === 0 && (<div className="py-14 text-center text-zinc-400 text-sm">No hay pistas todavía. Agrega una pista o genera un patrón para ver el score del director.</div>)}
      <div ref={wrapRef} className="w-full">
        {layout?.systems.map((sys, si) => {
          const svgW = Math.max(width, labelW + sys.width);
          const isLast = si === layout.systems.length - 1; const endX = labelW + sys.width - SC.PAD_R;
          const loopFrom = Math.max(loopStart - 1, sys.start); const loopTo = Math.min(loopEnd, sys.start + sys.count);
          const lx1 = loopTo > loopFrom ? labelW + sys.measures[loopFrom - sys.start].x : 0;
          const lx2 = loopTo > loopFrom ? labelW + sys.measures[loopTo - 1 - sys.start].x + sys.measures[loopTo - 1 - sys.start].w : 0;
          return (
            <div key={si} ref={el => { sysRefs.current[si] = el; }} className="mb-3">
              <svg width={svgW} height={sysH} viewBox={`0 0 ${svgW} ${sysH}`} className="block max-w-none select-none">
                {loopEnabled && loopTo > loopFrom && (<g pointerEvents="none"><rect x={lx1} y={FS.TOP + SC.PLAY_TOP - 6} width={lx2 - lx1} height={botLine + 40 - (FS.TOP + SC.PLAY_TOP - 6)} fill={VIOLET} opacity={0.06} /><line x1={lx1} y1={FS.TOP + SC.PLAY_TOP - 6} x2={lx2} y2={FS.TOP + SC.PLAY_TOP - 6} stroke={VIOLET} strokeWidth={2} opacity={0.5} /><text x={lx1 + 3} y={12} fontSize={9} fontWeight={700} fill={VIOLET}>⟲ REPETIR</text></g>)}
                <path d={`M ${labelW - 8} ${topLine - 14} q -6 4 -6 ${(botLine - topLine + 28) / 2} q 0 ${(botLine - topLine + 28) / 2} 6 ${(botLine - topLine + 28) / 2}`} fill="none" stroke="currentColor" strokeWidth={2} opacity={0.85} />
                <line x1={labelW - 3} y1={topLine - 14} x2={labelW - 3} y2={botLine + 14} stroke="currentColor" strokeWidth={2.6} />
                {sys.measures.map(me => (<line key={me.idx} x1={labelW + me.x} y1={topLine - 13} x2={labelW + me.x} y2={botLine + 13} stroke="currentColor" strokeWidth={1.2} opacity={0.85} />))}
                {isLast ? (<><line x1={endX - 7} y1={topLine - 13} x2={endX - 7} y2={botLine + 13} stroke="currentColor" strokeWidth={1.2} /><rect x={endX - 3.5} y={topLine - 13} width={3.5} height={botLine - topLine + 26} fill="currentColor" /></>) : (<line x1={endX} y1={topLine - 13} x2={endX} y2={botLine + 13} stroke="currentColor" strokeWidth={1.2} opacity={0.85} />)}
                {tracks.map((t, ti) => {
                  const audible = anySolo ? t.solo : !t.muted;
                  return (
                    <g key={t.id}>
                      <text x={labelW - 14} y={FS.TOP + ti * FS.GAP + SC.STAFF_Y + 3.5} textAnchor="end" fontSize={labelW < 80 ? 8.5 : 10} fontWeight={700} fill={t.solo ? AMBER : "currentColor"} opacity={audible ? 0.9 : 0.4}>{shortLabel(t.label)}</text>
                      <g transform={`translate(${labelW}, ${FS.TOP + ti * FS.GAP})`} opacity={audible ? 1 : 0.38}>
                        <StaffContent measures={sys.staves[ti]?.measures ?? []} notation={notations[ti] ?? []} posMap={posMaps[ti] ?? new Map()} si={si} sysLeft={sys.left} sysWidth={sys.width} sysStart={sys.start} sysCount={sys.count} meter={meter} effIdx={effIdx} xStyle={X_HEADS.has(t.type)} currentStep={currentStep} hitSeq={hits[t.id] ?? 0} timeSig={si === 0 ? timeSig : null} showMeasureNumbers={ti === 0} showBarlines={false} showLoopShade={false} loopEnabled={loopEnabled} loopStart={loopStart} loopEnd={loopEnd} activeMeasure={activeMeasure} onEdit={(el) => onEdit(t.id, el)} onLoopTap={ti === 0 ? onLoopTap : undefined} />
                      </g>
                    </g>
                  );
                })}
              </svg>
            </div>
          );
        })}
      </div>
      <div ref={playRef} className="absolute left-0 top-0 w-[2px] rounded-full bg-amber-500 pointer-events-none opacity-0" style={{ height: Math.max(60, sysH - 34), boxShadow: "0 0 8px rgba(245,158,11,0.8)" }} />
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// CELDAS MEMOIZADAS
// ═══════════════════════════════════════════════════════════════════════════
interface StepCellProps { i: number; active: boolean; isCurrent: boolean; measureStart: boolean; beatStart: boolean; onToggle: (i: number) => void; }
const StepCell = memo(function StepCell({ i, active, isCurrent, measureStart, beatStart, onToggle }: StepCellProps) {
  return (
    <button onClick={() => onToggle(i)} style={{ width: CELL, minWidth: CELL }}
      className={`shrink-0 h-full flex items-center justify-center border-r touch-manipulation ${measureStart ? "border-l-4 border-l-zinc-600 dark:border-l-zinc-300 border-r-zinc-200 dark:border-r-zinc-800" : beatStart ? "border-l-2 border-l-zinc-400 dark:border-l-zinc-500 border-r-zinc-200 dark:border-r-zinc-800" : "border-r-zinc-200 dark:border-r-zinc-800"} ${isCurrent ? "bg-amber-100 dark:bg-amber-900/40" : "hover:bg-zinc-100 dark:hover:bg-zinc-800"}`}
      title={`Paso ${i + 1}`}>
      {active ? <span className="block w-4 h-4 rounded-full bg-gradient-to-br from-violet-600 to-fuchsia-600" /> : <span className="block w-2 h-2 rounded-full bg-zinc-300 dark:bg-zinc-700" />}
    </button>
  );
});
interface HeaderCellProps { i: number; measureSteps: number; beatSteps: number; unitSteps: number; meter: Meter; effFigure: Figure; isCurrent: boolean; }
const HeaderCell = memo(function HeaderCell({ i, measureSteps, beatSteps, unitSteps, meter, effFigure, isCurrent }: HeaderCellProps) {
  const inMeasure = i % measureSteps;
  const measureNumber = Math.floor(i / measureSteps) + 1;
  const isMeasureStart = inMeasure === 0;
  const isUnitStart = inMeasure % unitSteps === 0;
  const isGroupStart = inMeasure % beatSteps === 0;
  return (
    <div style={{ width: CELL, minWidth: CELL }} title={`Paso ${i + 1}: ${FIGURE_NAMES[effFigure]}`}
      className={`shrink-0 h-full flex flex-col items-center justify-start pt-1 gap-0.5 border-r ${isMeasureStart ? "border-l-4 border-l-zinc-600 dark:border-l-zinc-300 border-r-zinc-300 dark:border-r-zinc-600 bg-zinc-200/80 dark:bg-zinc-800" : isGroupStart ? "border-l-2 border-l-zinc-400 dark:border-l-zinc-500 border-r-zinc-300 dark:border-r-zinc-600 bg-zinc-100 dark:bg-zinc-900" : "border-r-zinc-200 dark:border-r-zinc-800"} ${isCurrent ? "!bg-amber-200/70 dark:!bg-amber-900/40" : ""}`}>
      {isMeasureStart && <span className="text-xl font-black bg-gradient-to-br from-violet-600 to-fuchsia-500 bg-clip-text text-transparent leading-none mb-1">{measureNumber}</span>}
      <span className={`text-[11px] leading-none ${isUnitStart ? "font-bold text-zinc-700 dark:text-zinc-200" : "text-zinc-400"}`}>{countLabel(inMeasure, meter)}</span>
      <FigureIcon figure={effFigure} size={16} color={isCurrent ? "#d97706" : "#71717a"} />
    </div>
  );
});

// ═══════════════════════════════════════════════════════════════════════════
// COMPONENTE PRINCIPAL
// ═══════════════════════════════════════════════════════════════════════════
interface Toast { msg: string; action?: { label: string; fn: () => void } }
interface HistoryEntry { tracks: Track[]; baseFigure: Figure; timeSig: { beats: number; division: number }; measures: number; grid: { ms: number; measures: number } }
let NEXUS_INSTANCES = 0;
export default function RhythmPage() {
  const [bpm, setBpm] = useState(90);
  const [timeSig, setTimeSig] = useState({ beats: 4, division: 4 });
  const [baseFigure, setBaseFigure] = useState<Figure>("sixteenth");
  const [measures, setMeasures] = useState(2);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentStep, setCurrentStep] = useState(-1);
  const [countInBeat, setCountInBeat] = useState(0);
  const [showCreate, setShowCreate] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showFullScore, setShowFullScore] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [exporting, setExporting] = useState<ExportScope | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [countIn, setCountIn] = useState(true);
  const [masterMute, setMasterMute] = useState(false);
  const [metronomeOn, setMetronomeOn] = useState(false);
  const [metroVolume, setMetroVolume] = useState(-6);
  const [loopEnabled, setLoopEnabled] = useState(true);
  const [loopStart, setLoopStart] = useState(1);
  const [loopEnd, setLoopEnd] = useState(2);
  const loopAnchorRef = useRef<number | null>(null);
  const [focusedTrackId, setFocusedTrackId] = useState<string | null>(null);
  const [hits, setHits] = useState<Record<string, number>>({});
  const [canUndo, setCanUndo] = useState(false);
  const [randomSettings, setRandomSettings] = useState({ density: 35, minFigure: "whole" as Figure, activeInstruments: ["kick", "snare", "hihat-closed"] as InstrumentType[], clearUnselected: false });
  const [tracks, setTracks] = useState<Track[]>([
    { id: "1", type: "kick", label: "Bombo", emoji: "🥁", volume: -2, muted: false, solo: false, steps: seedSteps([0, 8, 16, 24]) },
    { id: "2", type: "snare", label: "Caja", emoji: "🪘", volume: -3, muted: false, solo: false, steps: seedSteps([4, 12, 20, 28]) },
    { id: "3", type: "hihat-closed", label: "Hi-Hat", emoji: "🔔", volume: -5, muted: false, solo: false, steps: seedSteps([0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30]) },
  ]);
  const tracksRef = useRef<Track[]>(tracks);
  const isPlayingRef = useRef(false);
  const metronomeRef = useRef(metronomeOn);
  const metroVolRef = useRef(metroVolume);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const modalBodyRef = useRef<HTMLDivElement>(null);
  const fullBodyRef = useRef<HTMLDivElement>(null);
  const laneRef = useRef<HTMLDivElement>(null);
  const loopDragRef = useRef<{ mode: "new" | "start" | "end"; anchor: number } | null>(null);
  const sequenceRef = useRef<any>(null);
  const metroSeqRef = useRef<any>(null);
  const countInSeqRef = useRef<any>(null);
  const synthsRef = useRef<Map<string, any>>(new Map());
  const metroSynthRef = useRef<any>(null);
  const userScrolledRef = useRef(0);
  const historyRef = useRef<HistoryEntry[]>([]);

  useEffect(() => { tracksRef.current = tracks; }, [tracks]);
  useEffect(() => { isPlayingRef.current = isPlaying; }, [isPlaying]);
  useEffect(() => { metronomeRef.current = metronomeOn; }, [metronomeOn]);
  useEffect(() => { Tone.Destination.mute = masterMute; }, [masterMute]);
  useEffect(() => { document.title = `${APP_NAME} · Lectura rítmica`; }, []);
  useEffect(() => { metroVolRef.current = metroVolume; if (metroSynthRef.current && !metroSynthRef.current.disposed) metroSynthRef.current.volume.value = metroVolume; }, [metroVolume]);
  useEffect(() => { if (window.innerWidth < 640) setControlsVisible(false); }, []);
  useEffect(() => { if (!toast) return; const t = window.setTimeout(() => setToast(null), toast.action ? 6500 : 2800); return () => window.clearTimeout(t); }, [toast]);
  useEffect(() => {
    NEXUS_INSTANCES++;
    if (NEXUS_INSTANCES > 1) console.warn(`[${APP_NAME}] Hay ${NEXUS_INSTANCES} instancias montadas.`);
    return () => { NEXUS_INSTANCES--; };
  }, []);
  useEffect(() => {
    const els = [scrollContainerRef.current, modalBodyRef.current, fullBodyRef.current].filter(Boolean) as HTMLElement[];
    const mark = () => { userScrolledRef.current = Date.now(); };
    els.forEach(el => el.addEventListener("wheel", mark, { passive: true }));
    els.forEach(el => el.addEventListener("touchmove", mark, { passive: true }));
    els.forEach(el => el.addEventListener("pointerdown", mark));
    return () => { els.forEach(el => { el.removeEventListener("wheel", mark); el.removeEventListener("touchmove", mark); el.removeEventListener("pointerdown", mark); }); };
  });

  const effIdx = Math.max(FIGURE_ORDER.indexOf(baseFigure), Math.round(Math.log2(timeSig.division)));
  const effFigure = FIGURE_ORDER[effIdx];
  const meter = useMemo(() => makeMeter(timeSig.beats, timeSig.division, effIdx), [timeSig.beats, timeSig.division, effIdx]);
  const totalSteps = meter.measureSteps * measures;
  const regionStartStep = loopEnabled ? (loopStart - 1) * meter.measureSteps : 0;
  const regionSteps = Math.max(1, loopEnabled ? (Math.min(loopEnd, measures) - loopStart + 1) * meter.measureSteps : totalSteps);
  const playOffsetSteps = countIn ? meter.measureSteps : 0;
  const notations = useMemo(() => tracks.map(t => patternToNotation(t.steps, meter, measures)), [tracks, meter, measures]);
  const anySolo = tracks.some(t => t.solo);
  const isAudible = useCallback((t: Track) => (anySolo ? t.solo : !t.muted), [anySolo]);
  const gridRef = useRef({ ms: meter.measureSteps, measures });

  useEffect(() => {
    const prev = gridRef.current;
    const newMs = meter.measureSteps;
    const newTotal = newMs * measures;
    setTracks(ts => ts.map(t => {
      if (t.steps.length === newTotal) return t;
      const out = new Array(newTotal).fill(false);
      if (newMs !== prev.ms && prev.ms > 0) {
        const scale = newMs / prev.ms;
        const oldMeasures = Math.floor(t.steps.length / prev.ms);
        for (let m = 0; m < Math.min(oldMeasures, measures); m++) {
          for (let i = 0; i < prev.ms; i++) {
            if (t.steps[m * prev.ms + i]) { const ni = Math.round(i * scale); if (ni < newMs) out[m * newMs + ni] = true; }
          }
        }
      } else for (let i = 0; i < Math.min(t.steps.length, newTotal); i++) out[i] = !!t.steps[i];
      return { ...t, steps: out };
    }));
    gridRef.current = { ms: newMs, measures };
  }, [meter.measureSteps, measures]);

  useEffect(() => { setLoopEnd(prev => Math.min(prev, measures)); setLoopStart(prev => Math.min(prev, measures)); }, [measures]);
  useEffect(() => {
    if (currentStep >= 0 && scrollContainerRef.current && Date.now() - userScrolledRef.current > 3000) {
      const container = scrollContainerRef.current;
      container.scrollTo({ left: Math.max(0, currentStep * CELL - container.clientWidth / 3), behavior: "auto" });
    }
  }, [currentStep]);
  useEffect(() => {
    if (!focusedTrackId && !showCreate && !showHelp && !showFullScore) return;
    const handleKeyDown = (e: KeyboardEvent) => { if (e.key === "Escape") { setShowCreate(false); setShowHelp(false); setShowFullScore(false); setFocusedTrackId(null); } };
    window.addEventListener("keydown", handleKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", handleKeyDown); document.body.style.overflow = prevOverflow; };
  }, [focusedTrackId, showCreate, showHelp, showFullScore]);

  const pushHistory = useCallback(() => {
    historyRef.current.push({ tracks, baseFigure, timeSig, measures, grid: { ...gridRef.current } });
    if (historyRef.current.length > 30) historyRef.current.shift();
    setCanUndo(true);
  }, [tracks, baseFigure, timeSig, measures]);
  const undo = useCallback(() => {
    const h = historyRef.current.pop();
    if (!h) return;
    gridRef.current = h.grid;
    setTimeSig(h.timeSig);
    setBaseFigure(h.baseFigure);
    setMeasures(h.measures);
    setTracks(h.tracks);
    setCanUndo(historyRef.current.length > 0);
  }, []);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); undo(); } };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [undo]);

  const getSynthForTrack = useCallback((trackId: string, type: InstrumentType) => {
    const existing = synthsRef.current.get(trackId);
    if (existing && !existing.disposed) return existing;
    let synth: any;
    switch (type) {
      case "kick": case "tom-high": case "tom-low": synth = new Tone.MembraneSynth({ pitchDecay: 0.05, octaves: 4, envelope: { attack: 0.001, decay: 0.4, sustain: 0.01, release: 1 }, volume: -2 }).toDestination(); break;
      case "snare": case "clap": synth = new Tone.NoiseSynth({ noise: { type: type === "clap" ? "pink" : "white" }, envelope: { attack: 0.001, decay: type === "clap" ? 0.15 : 0.1, sustain: 0, release: 0.1 }, volume: -3 }).toDestination(); break;
      case "hihat-closed": case "hihat-open": synth = new Tone.NoiseSynth({ noise: { type: "white" }, envelope: { attack: 0.001, decay: type === "hihat-open" ? 0.3 : 0.05, sustain: 0, release: 0.1 }, volume: -5 }).toDestination(); break;
      case "clave": case "cowbell": case "rimshot": synth = new Tone.Synth({ oscillator: { type: type === "clave" ? "sine" : "square" }, envelope: { attack: 0.001, decay: 0.05, sustain: 0, release: 0.05 }, volume: -4 }).toDestination(); break;
      default: synth = new Tone.MembraneSynth().toDestination();
    }
    synthsRef.current.set(trackId, synth);
    return synth;
  }, []);
  const getMetroSynth = useCallback(() => {
    if (!metroSynthRef.current || metroSynthRef.current.disposed) {
      metroSynthRef.current = new Tone.Synth({ oscillator: { type: "triangle" }, envelope: { attack: 0.001, decay: 0.06, sustain: 0, release: 0.03 }, volume: metroVolRef.current }).toDestination();
    }
    return metroSynthRef.current;
  }, []);
  const finishPlayback = useCallback(() => { Tone.Transport.stop(); Tone.Transport.position = 0; setIsPlaying(false); setCurrentStep(-1); setCountInBeat(0); }, []);
  useEffect(() => {
    Tone.Transport.bpm.value = bpm;
    return () => {
      sequenceRef.current?.dispose(); sequenceRef.current = null;
      metroSeqRef.current?.dispose(); metroSeqRef.current = null;
      countInSeqRef.current?.dispose(); countInSeqRef.current = null;
      synthsRef.current.forEach(s => { try { s.dispose(); } catch {} });
      synthsRef.current.clear();
      try { metroSynthRef.current?.dispose(); } catch {}
      metroSynthRef.current = null;
      Tone.Destination.mute = false;
      Tone.Transport.stop();
      Tone.Transport.cancel();
    };
  }, []);
  useEffect(() => { Tone.Transport.bpm.value = bpm; }, [bpm]);

  const setupSequence = useCallback(() => {
    sequenceRef.current?.dispose(); sequenceRef.current = null;
    metroSeqRef.current?.dispose(); metroSeqRef.current = null;
    countInSeqRef.current?.dispose(); countInSeqRef.current = null;
    Tone.Transport.cancel();
    Tone.Transport.loop = false;
    const ms = meter.measureSteps;
    const rStart = loopEnabled ? (loopStart - 1) * ms : 0;
    const rCount = Math.max(1, loopEnabled ? (Math.min(loopEnd, measures) - loopStart + 1) * ms : totalSteps);
    const stepSec = Tone.Time(DURATION_MAP[effFigure]).toSeconds();
    const beatSec = stepSec * meter.beatSteps;
    const offsetSec = countIn ? ms * stepSec : 0;
    const metroSynth = getMetroSynth();
    const lastStep = rStart + rCount - 1;
    if (countIn) {
      countInSeqRef.current = new Tone.Sequence((time: number, i: number) => {
        const accent = i === 0;
        metroSynth.triggerAttackRelease(accent ? 1660 : 1100, "64n", time, accent ? 1 : 0.55);
        Tone.Draw.schedule(() => setCountInBeat(i + 1), time);
      }, Array.from({ length: meter.groups }, (_, i) => i), beatSec);
      countInSeqRef.current.loop = false;
      countInSeqRef.current.start(0);
      Tone.Transport.scheduleOnce((time: number) => { Tone.Draw.schedule(() => setCountInBeat(0), time); }, offsetSec);
    }
    const stepArray = Array.from({ length: rCount }, (_, i) => rStart + i);
    sequenceRef.current = new Tone.Sequence((time: number, step: number) => {
      const currentTracks = tracksRef.current;
      const solo = currentTracks.some(t => t.solo);
      Tone.Draw.schedule(() => setCurrentStep(step), time);
      currentTracks.forEach(track => {
        if (!track.steps[step]) return;
        const audible = solo ? track.solo : !track.muted;
        if (!audible) return;
        const synth = getSynthForTrack(track.id, track.type);
        const inst = INSTRUMENTS[track.type];
        synth.volume.value = track.volume;
        if (track.type === "snare" || track.type === "clap" || track.type.includes("hihat")) (synth as any).triggerAttackRelease(inst.duration, time, inst.velocity);
        else (synth as any).triggerAttackRelease(inst.note || "C2", inst.duration, time, inst.velocity);
        Tone.Draw.schedule(() => setHits(p => ({ ...p, [track.id]: (p[track.id] ?? 0) + 1 })), time);
      });
      if (!loopEnabled && step === lastStep) Tone.Draw.schedule(() => finishPlayback(), time + stepSec);
    }, stepArray, DURATION_MAP[effFigure]);
    sequenceRef.current.loop = loopEnabled;
    sequenceRef.current.start(offsetSec);
    const beatStart = rStart / meter.beatSteps;
    const beatCount = Math.max(1, Math.round(rCount / meter.beatSteps));
    metroSeqRef.current = new Tone.Sequence((time: number, i: number) => {
      if (!metronomeRef.current) return;
      const absBeat = beatStart + i;
      const accent = absBeat % meter.groups === 0;
      metroSynth.triggerAttackRelease(accent ? 1660 : 1100, "64n", time, accent ? 1 : 0.5);
    }, Array.from({ length: beatCount }, (_, i) => i), beatSec);
    metroSeqRef.current.loop = loopEnabled;
    metroSeqRef.current.start(offsetSec);
  }, [totalSteps, effFigure, meter.measureSteps, meter.beatSteps, meter.groups, loopEnabled, loopStart, loopEnd, measures, countIn, getSynthForTrack, getMetroSynth, finishPlayback]);

  useEffect(() => {
    const wasPlaying = isPlayingRef.current;
    const savedTicks = Tone.Transport.ticks;
    setupSequence();
    if (wasPlaying) {
      const tps = (Tone.Transport.PPQ * 4) / Math.pow(2, effIdx);
      const offsetSteps = countIn ? meter.measureSteps : 0;
      const rel = Math.max(0, savedTicks / tps - offsetSteps);
      const within = loopEnabled ? rel % Math.max(1, regionSteps) : Math.min(rel, Math.max(0, totalSteps - 1));
      Tone.Transport.stop();
      Tone.Transport.ticks = (offsetSteps + within) * tps;
      Tone.Transport.start();
    }
  }, [setupSequence, loopEnabled, regionSteps, effIdx, countIn, meter.measureSteps, totalSteps]);

  const stopPlayback = () => { Tone.Transport.stop(); Tone.Transport.position = 0; setIsPlaying(false); setCurrentStep(-1); setCountInBeat(0); };
  const togglePlay = async () => {
    if (isPlaying) { Tone.Transport.pause(); setIsPlaying(false); }
    else { await Tone.start(); if (Tone.Transport.state === "stopped") { Tone.Transport.position = 0; setCurrentStep(-1); setCountInBeat(0); } Tone.Transport.start(); setIsPlaying(true); }
  };
  const toggleLoop = () => { if (loopEnabled) setLoopEnabled(false); else { setLoopStart(1); setLoopEnd(measures); loopAnchorRef.current = 1; setLoopEnabled(true); } };
  const addTrack = () => setTracks(prev => [...prev, createTrack("kick", totalSteps)]);
  const removeTrack = (id: string) => {
    pushHistory();
    setTracks(prev => prev.filter(t => t.id !== id));
    if (focusedTrackId === id) setFocusedTrackId(null);
    setToast({ msg: "Pista eliminada", action: { label: "Deshacer", fn: undo } });
  };
  const updateTrack = (id: string, updates: Partial<Track>) => {
    setTracks(prev => prev.map(t => {
      if (t.id !== id) return t;
      const updated = { ...t, ...updates };
      if (updates.type) { updated.label = INSTRUMENTS[updates.type].label; updated.emoji = INSTRUMENTS[updates.type].emoji; }
      return updated;
    }));
  };
  const setStep = (trackId: string, stepIdx: number, value?: boolean) => {
    setTracks(prev => prev.map(t => {
      if (t.id !== trackId) return t;
      const newSteps = Array.from({ length: totalSteps }, (_, i) => !!t.steps[i]);
      newSteps[stepIdx] = value === undefined ? !newSteps[stepIdx] : value;
      return { ...t, steps: newSteps };
    }));
  };
  const clearPatterns = () => {
    pushHistory();
    setTracks(prev => prev.map(t => ({ ...t, steps: new Array(totalSteps).fill(false) })));
    setToast({ msg: "Patrones vaciados", action: { label: "Deshacer", fn: undo } });
  };
  const applyRandomAndClose = () => {
    const selected = randomSettings.activeInstruments;
    if (selected.length === 0) return;
    pushHistory();
    const minIdx = FIGURE_ORDER.indexOf(randomSettings.minFigure);
    const targetEffIdx = Math.max(effIdx, minIdx);
    const targetMeter = makeMeter(timeSig.beats, timeSig.division, targetEffIdx);
    const targetTotal = targetMeter.measureSteps * measures;
    const scale = Math.pow(2, targetEffIdx - effIdx);
    const mult = Math.pow(2, targetEffIdx - minIdx);
    const density = randomSettings.density;
    setTracks(prev => {
      let next = prev.map(t => ({ ...t, steps: rescaleSteps(t.steps, scale, targetTotal) }));
      selected.forEach(type => { if (!next.some(t => t.type === type)) next = [...next, createTrack(type, targetTotal)]; });
      return next.map(t => {
        if (selected.includes(t.type)) { const steps = new Array(targetTotal).fill(false).map((_, i) => i % mult === 0 && Math.random() * 100 < density); return { ...t, steps }; }
        if (randomSettings.clearUnselected) return { ...t, steps: new Array(targetTotal).fill(false) };
        return t;
      });
    });
    if (targetEffIdx !== effIdx) setBaseFigure(FIGURE_ORDER[targetEffIdx]);
    setShowCreate(false);
    setToast({ msg: "Patrón generado", action: { label: "Deshacer", fn: undo } });
  };
  const toggleRandomInstrument = (key: InstrumentType) => {
    setRandomSettings(p => ({ ...p, activeInstruments: p.activeInstruments.includes(key) ? p.activeInstruments.filter(i => i !== key) : [...p.activeInstruments, key] }));
  };
  const missingTracks = randomSettings.activeInstruments.filter(ty => !tracks.some(t => t.type === ty));
  const measureAt = (clientX: number) => { const el = laneRef.current; if (!el) return 1; const rect = el.getBoundingClientRect(); const m = Math.floor((clientX - rect.left) / (meter.measureSteps * CELL)) + 1; return Math.max(1, Math.min(measures, m)); };
  const onLaneDown = (e: React.PointerEvent) => { const m = measureAt(e.clientX); loopDragRef.current = { mode: "new", anchor: m }; loopAnchorRef.current = m; laneRef.current?.setPointerCapture(e.pointerId); setLoopEnabled(true); setLoopStart(m); setLoopEnd(m); };
  const onLaneMove = (e: React.PointerEvent) => { const d = loopDragRef.current; if (!d) return; const m = measureAt(e.clientX); if (d.mode === "new") { setLoopStart(Math.min(d.anchor, m)); setLoopEnd(Math.max(d.anchor, m)); } else if (d.mode === "start") setLoopStart(Math.min(m, loopEnd)); else setLoopEnd(Math.max(m, loopStart)); };
  const onLaneUp = () => { loopDragRef.current = null; };
  const onHandleDown = (mode: "start" | "end") => (e: React.PointerEvent) => { e.stopPropagation(); loopDragRef.current = { mode, anchor: 0 }; laneRef.current?.setPointerCapture(e.pointerId); };
  const handleScoreLoopTap = (m: number) => { if (!loopEnabled) { loopAnchorRef.current = m; setLoopEnabled(true); setLoopStart(m); setLoopEnd(m); } else { const a = loopAnchorRef.current ?? loopStart; setLoopStart(Math.min(a, m)); setLoopEnd(Math.max(a, m)); } };
  const makeStepToggle = useCallback((trackId: string) => (i: number) => setStep(trackId, i), []);

  // ═══════════════════════════════════════════════════════════════════════════
  // FUNCIÓN UNIFICADA DE EXPORTACIÓN (PDF + MIDI + MusicXML + Audio)
  // ═══════════════════════════════════════════════════════════════════════════
  const exportFile = useCallback(async (scope: ExportScope, trackId?: string) => {
    if (exporting) return;
    if (tracks.length === 0) { setToast({ msg: "Agrega al menos una pista para exportar" }); return; }

    setExporting(scope);

    // Mensaje de carga según el formato
    const loadingMsg: Record<ExportScope, string> = {
      "part": "Grabando la parte…",
      "parts": "Grabando las partes de cada instrumento…",
      "score": "Grabando el score del director…",
      "midi-part": "Generando MIDI de la parte…",
      "midi-score": "Generando MIDI del score…",
      "xml-part": "Generando MusicXML de la parte…",
      "xml-score": "Generando MusicXML del score…",
      "audio-part": "Renderizando audio de la parte…",
      "audio-score": "Renderizando audio del score…",
    };
    setToast({ msg: loadingMsg[scope] });

    window.setTimeout(async () => {
      try {
        let blob: Blob;
        let filename = "";
        let title = "";

        // ─── MIDI ───
        if (scope === "midi-part" || scope === "midi-score") {
          const t = scope === "midi-part" ? (tracks.find(x => x.id === (trackId ?? focusedTrackId)) ?? tracks[0]) : null;
          blob = generateMidi(tracks, meter, measures, bpm, scope === "midi-part" ? "part" : "score", t?.id);
          filename = scope === "midi-part" ? `nexus-midi-${slugify(t?.label || "parte")}.mid` : `nexus-midi-score-${timeSig.beats}-${timeSig.division}.mid`;
          title = scope === "midi-part" ? `${t?.label} · MIDI` : `Score completo · MIDI`;
        }
        // ─── MusicXML ───
        else if (scope === "xml-part" || scope === "xml-score") {
          const t = scope === "xml-part" ? (tracks.find(x => x.id === (trackId ?? focusedTrackId)) ?? tracks[0]) : null;
          blob = generateMusicXML(tracks, meter, measures, bpm, scope === "xml-part" ? "part" : "score", t?.id);
          filename = scope === "xml-part" ? `nexus-musicxml-${slugify(t?.label || "parte")}.xml` : `nexus-musicxml-score-${timeSig.beats}-${timeSig.division}.xml`;
          title = scope === "xml-part" ? `${t?.label} · MusicXML` : `Score completo · MusicXML`;
        }
        // ─── Audio WAV ───
        else if (scope === "audio-part" || scope === "audio-score") {
          const t = scope === "audio-part" ? (tracks.find(x => x.id === (trackId ?? focusedTrackId)) ?? tracks[0]) : null;
          blob = await generateAudio(tracks, meter, measures, bpm, scope === "audio-part" ? "part" : "score", t?.id);
          filename = scope === "audio-part" ? `nexus-audio-${slugify(t?.label || "parte")}.wav` : `nexus-audio-score-${timeSig.beats}-${timeSig.division}.wav`;
          title = scope === "audio-part" ? `${t?.label} · Audio WAV` : `Score completo · Audio WAV`;
        }
        // ─── PDF ───
        else {
          const PW = 595.28, PH = 841.89, M = 46, scale = 0.8;
          const metaRight = `1 paso = ${FIGURE_NAMES[effFigure]}${loopEnabled ? `  ·  Repetir ${loopStart}-${loopEnd}` : ""}`;
          const newDoc = () => new PdfDoc(PW, PH, M);

          const buildPart = (t: Track, ti: number, total: number): PdfPage[] => {
            const doc = newDoc();
            doc.contLabel = `${t.label} · parte ${ti + 1}`;
            const notation = notations[ti] ?? [];
            doc.text(t.label, 0, M + 22, 22, "F4", PDF_INK, "center");
            doc.text(`PARTE ${ti + 1} DE ${total} · ${timeSig.beats}/${timeSig.division} · ${measures} COMPÁS${measures > 1 ? "ES" : ""}`, 0, M + 38, 8.5, "F2", PDF_MUTED, "center");
            doc.text(`${AUTHOR} · ${AUTHOR_LINE}`, 0, M + 53, 9.5, "F3", PDF_FAINT, "center");
            doc.tempoMark(M, M + 74, bpm);
            doc.text(metaRight, 0, M + 74, 8.5, "F1", PDF_MUTED, "right");
            doc.rule(M + 84, 0.8, PDF_RULE);
            doc.y = M + 98;
            const layout = buildScoreLayout(notation, meter, measures, doc.contentW / scale);
            const posMap = new Map<number, { si: number; headX: number }>();
            layout.systems.forEach((sys, si) => sys.measures.forEach(me => me.slots.forEach(sl => posMap.set(sl.idx, { si, headX: sl.headX }))));
            layout.systems.forEach((sys, si) => {
              const h = SC.SYS_H * scale;
              doc.ensure(h + 6);
              const pen = new PdfPen(M, PH - doc.y, scale);
              drawPdfStaff(pen, { measures: sys.measures, notation, posMap, si, sysLeft: sys.left, sysWidth: sys.width, sysStart: sys.start, sysCount: sys.count, meter, timeSig, xStyle: X_HEADS.has(t.type), showTimeSig: si === 0, showMeasureNumbers: true, showBarlines: true, isLastSystem: si === layout.systems.length - 1, loopEnabled, loopStart, loopEnd, showLoopShade: true });
              doc.add(pen);
              doc.y += h + 6;
            });
            doc.finish();
            return doc.pages;
          };

          const buildScore = (): PdfPage[] => {
            const doc = newDoc();
            doc.contLabel = "Score del director";
            const n = tracks.length;
            const musicW = doc.contentW / scale - FS.LABEL_W;
            doc.text("Score del director", 0, M + 26, 26, "F4", PDF_INK, "center");
            doc.text(`${APP_NAME.toUpperCase()} · ${timeSig.beats}/${timeSig.division} · ${measures} COMPÁS${measures > 1 ? "ES" : ""} · ${n} PISTA${n > 1 ? "S" : ""}`, 0, M + 44, 8.5, "F2", PDF_MUTED, "center");
            doc.text(`${AUTHOR} · ${AUTHOR_LINE}`, 0, M + 60, 10, "F3", PDF_FAINT, "center");
            doc.tempoMark(M, M + 82, bpm);
            doc.text(metaRight, 0, M + 82, 8.5, "F1", PDF_MUTED, "right");
            doc.text(`Pistas: ${tracks.map(t => t.label).join(" · ")}`, M, M + 98, 8.5, "F1", PDF_FAINT);
            doc.rule(M + 108, 0.8, PDF_RULE);
            doc.y = M + 122;
            const layout = buildFullScoreLayout(notations, meter, measures, musicW);
            const posMaps = tracks.map((_, ti) => { const map = new Map<number, { si: number; headX: number }>(); layout.systems.forEach((sys, si) => sys.staves[ti]?.measures.forEach(me => me.slots.forEach(sl => map.set(sl.idx, { si, headX: sl.headX })))); return map; });
            const sysH = fullSystemHeight(n);
            layout.systems.forEach((sys, si) => {
              const h = sysH * scale;
              doc.ensure(h + 10);
              const base = new PdfPen(M, PH - doc.y, scale);
              const topLine = FS.TOP + SC.STAFF_Y; const botLine = FS.TOP + (n - 1) * FS.GAP + SC.STAFF_Y;
              const endX = FS.LABEL_W + sys.width - SC.PAD_R; const isLast = si === layout.systems.length - 1;
              const lf = Math.max(loopStart - 1, sys.start); const lt = Math.min(loopEnd, sys.start + sys.count);
              if (loopEnabled && lt > lf) { const x1 = FS.LABEL_W + sys.measures[lf - sys.start].x; const lastM = sys.measures[lt - 1 - sys.start]; const x2 = FS.LABEL_W + lastM.x + lastM.w; base.rect(x1, FS.TOP + SC.PLAY_TOP - 6, x2 - x1, botLine + 40 - (FS.TOP + SC.PLAY_TOP - 6), PDF_LOOPFILL); base.line(x1, FS.TOP + SC.PLAY_TOP - 6, x2, FS.TOP + SC.PLAY_TOP - 6, 1.6, PDF_VIOLET); base.text("REPETIR", x1 + 3, 12, 8, "F2", PDF_VIOLET); }
              base.line(FS.LABEL_W - 3, topLine - 14, FS.LABEL_W - 3, botLine + 14, 2.6, PDF_INK);
              base.line(FS.LABEL_W - 9, topLine - 14, FS.LABEL_W - 3, topLine - 14, 2, PDF_INK);
              base.line(FS.LABEL_W - 9, botLine + 14, FS.LABEL_W - 3, botLine + 14, 2, PDF_INK);
              for (const me of sys.measures) base.line(FS.LABEL_W + me.x, topLine - 13, FS.LABEL_W + me.x, botLine + 13, 1.2, PDF_INK);
              if (isLast) { base.line(endX - 7, topLine - 13, endX - 7, botLine + 13, 1.2, PDF_INK); base.rect(endX - 3.5, topLine - 13, 3.5, botLine - topLine + 26, PDF_INK); }
              else base.line(endX, topLine - 13, endX, botLine + 13, 1.2, PDF_INK);
              doc.add(base);
              tracks.forEach((t, ti) => {
                const labelPen = new PdfPen(M, PH - doc.y - (FS.TOP + ti * FS.GAP) * scale, scale);
                labelPen.text(t.label, FS.LABEL_W - 14, SC.STAFF_Y + 3.5, 10, "F2", t.solo ? PDF_VIOLET : PDF_INK, "right");
                doc.add(labelPen);
                const pen = new PdfPen(M + FS.LABEL_W * scale, PH - doc.y - (FS.TOP + ti * FS.GAP) * scale, scale);
                drawPdfStaff(pen, { measures: sys.staves[ti]?.measures ?? [], notation: notations[ti] ?? [], posMap: posMaps[ti], si, sysLeft: sys.left, sysWidth: sys.width, sysStart: sys.start, sysCount: sys.count, meter, timeSig, xStyle: X_HEADS.has(t.type), showTimeSig: si === 0, showMeasureNumbers: ti === 0, showBarlines: false, isLastSystem: false, loopEnabled, loopStart, loopEnd, showLoopShade: false });
                doc.add(pen);
              });
              doc.y += h + 10;
            });
            doc.finish();
            return doc.pages;
          };

          let pages: PdfPage[] = [];
          if (scope === "part") {
            const t = tracks.find(x => x.id === (trackId ?? focusedTrackId)) ?? tracks[0];
            const ti = tracks.findIndex(x => x.id === t.id);
            pages = buildPart(t, ti, tracks.length);
            filename = `nexus-parte-${slugify(t.label)}.pdf`;
            title = `${t.label} · Parte ${ti + 1} de ${tracks.length}`;
          } else if (scope === "parts") {
            const segments = tracks.map((t, ti) => ({ t, ti, pages: buildPart(t, ti, tracks.length) }));
            const cover = newDoc();
            cover.text("Partes individuales", 0, M + 26, 26, "F4", PDF_INK, "center");
            cover.text(`${APP_NAME.toUpperCase()} · ${timeSig.beats}/${timeSig.division} · ${measures} COMPÁS${measures > 1 ? "ES" : ""} · ${tracks.length} PARTE${tracks.length > 1 ? "S" : ""}`, 0, M + 44, 8.5, "F2", PDF_MUTED, "center");
            cover.text(`${AUTHOR} · ${AUTHOR_LINE}`, 0, M + 60, 10, "F3", PDF_FAINT, "center");
            cover.tempoMark(M, M + 82, bpm);
            cover.text(metaRight, 0, M + 82, 8.5, "F1", PDF_MUTED, "right");
            cover.rule(M + 92, 0.8, PDF_RULE);
            cover.text("Índice de partes", M, M + 114, 12, "F4", PDF_INK);
            cover.text("pág.", PW - M, M + 114, 8.5, "F2", PDF_FAINT, "right");
            cover.rule(M + 120, 0.5, PDF_RULE);
            const coverPageCount = Math.max(1, Math.ceil((tracks.length * 24 + 160) / (PH - M * 2)));
            let idxCursor = coverPageCount + 1;
            const index = segments.map(s => { const start = idxCursor; idxCursor += s.pages.length; return { label: s.t.label, start, count: s.pages.length, hits: s.t.steps.filter(Boolean).length, muted: s.t.muted, solo: s.t.solo }; });
            index.forEach((row, i) => {
              const ry = M + 142 + i * 24;
              cover.text(`${i + 1}.  ${row.label}`, M, ry, 13, "F4", PDF_INK);
              const state = row.muted ? "silenciada" : row.solo ? "solo" : "activa";
              cover.text(`${row.hits} golpe${row.hits === 1 ? "" : "s"} · ${state}`, PW - M - 62, ry, 9, "F1", PDF_FAINT, "right");
              cover.text(String(row.start), PW - M, ry, 11, "F2", PDF_VIOLET, "right");
              cover.rule(ry + 7, 0.4, PDF_RULE);
            });
            const noteY = M + 152 + index.length * 24;
            cover.text("Cada parte comienza en una página nueva.", M, noteY, 8.5, "F1", PDF_FAINT);
            cover.finish();
            pages = [...cover.pages, ...segments.flatMap(s => s.pages)];
            filename = `nexus-partes-${timeSig.beats}-${timeSig.division}.pdf`;
            title = `Partes individuales · ${timeSig.beats}/${timeSig.division}`;
          } else {
            pages = buildScore();
            filename = `nexus-score-director-${timeSig.beats}-${timeSig.division}.pdf`;
            title = `Score del director · ${timeSig.beats}/${timeSig.division}`;
          }

          const dateStr = new Date().toLocaleDateString("es-ES");
          const foot = `${APP_NAME} · ${AUTHOR} · ${AUTHOR_LINE} · ${dateStr}`;
          pages.forEach((pg, i) => {
            pg.ops.push(`${pdfColor(PDF_RULE, true)} 0.6 w ${M.toFixed(2)} 40 m ${(PW - M).toFixed(2)} 40 l S`);
            pg.ops.push(`BT ${pdfColor(PDF_FAINT, false)} /F1 7 Tf ${M.toFixed(2)} 28 Td (${pdfEsc(foot)}) Tj ET`);
            const label = `Página ${i + 1} de ${pages.length}`;
            const lw = pdfTextWidth(label, 7.5, "F2");
            pg.ops.push(`BT ${pdfColor(PDF_MUTED, false)} /F2 7.5 Tf ${(PW - M - lw).toFixed(2)} 28 Td (${pdfEsc(label)}) Tj ET`);
          });
          blob = buildPdfBlob(pages, { title, author: AUTHOR, subject: AUTHOR_LINE });
        }

        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 5000);

        setToast({ msg: `${title} descargado correctamente` });
      } catch (error) {
        console.error(error);
        setToast({ msg: "Error al generar el archivo" });
      } finally {
        setExporting(null);
      }
    }, 60);
  }, [exporting, tracks, notations, meter, measures, bpm, timeSig, effFigure, loopEnabled, loopStart, loopEnd, focusedTrackId]);

  const selectCls = "bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2 py-1.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-violet-500";
  const focusedTrack = focusedTrackId ? tracks.find(t => t.id === focusedTrackId) ?? null : null;
  const focusedIdx = focusedTrack ? tracks.findIndex(t => t.id === focusedTrack.id) : -1;
  const loopLeft = (loopStart - 1) * meter.measureSteps * CELL;
  const loopWidth = (loopEnd - loopStart + 1) * meter.measureSteps * CELL;
  const gotoPart = (delta: number) => { if (tracks.length === 0 || focusedIdx < 0) return; const i = (focusedIdx + delta + tracks.length) % tracks.length; setFocusedTrackId(tracks[i].id); };

  const MSButtons = ({ t, size = "md" }: { t: Track; size?: "sm" | "md" }) => {
    const dim = size === "sm" ? "w-7 h-7 text-[10px]" : "w-8 h-8 text-xs";
    return (
      <div className="flex gap-1 shrink-0">
        <button onClick={() => updateTrack(t.id, { muted: !t.muted })} title={t.muted ? "Quitar silencio" : "Silenciar esta pista"} className={`${dim} flex items-center justify-center rounded-lg font-bold border transition touch-manipulation ${t.muted ? "bg-rose-100 text-rose-600 border-rose-300 dark:bg-rose-900/30 dark:border-rose-800" : "bg-white text-zinc-600 border-zinc-300 hover:bg-zinc-100 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700"}`}>M</button>
        <button onClick={() => updateTrack(t.id, { solo: !t.solo })} title={t.solo ? "Quitar solo" : "Sonar solo esta pista"} className={`${dim} flex items-center justify-center rounded-lg font-bold border transition touch-manipulation ${t.solo ? "bg-gradient-to-br from-amber-400 to-orange-500 text-white border-transparent shadow-[0_0_10px_rgba(251,191,36,.6)]" : "bg-white text-zinc-600 border-zinc-300 hover:bg-amber-50 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700"}`}>S</button>
      </div>
    );
  };

  const transportBar = (compact: boolean) => (
    <>
      <button onClick={togglePlay} title={isPlaying ? "Pausar" : "Reproducir"} className={`${compact ? "h-9 w-9" : "h-10 w-10"} flex items-center justify-center rounded-full transition touch-manipulation text-white ${isPlaying ? "bg-gradient-to-br from-amber-400 to-orange-500" : "bg-gradient-to-br from-violet-600 to-fuchsia-600"}`}>
        {isPlaying ? <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h4v14H6zM14 5h4v14h-4z" /></svg> : <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>}
      </button>
      <button onClick={stopPlayback} title="Detener" className={`${compact ? "h-9 w-9" : "h-10 w-10"} flex items-center justify-center rounded-full bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 transition touch-manipulation`}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2" /></svg>
      </button>
      <button onClick={() => setCountIn(v => !v)} title="Conteo previo de un compás" className={`${compact ? "h-9 w-9" : "h-10 w-10"} flex items-center justify-center rounded-full transition touch-manipulation ${countIn ? "bg-gradient-to-br from-cyan-500 to-sky-600 text-white" : "bg-zinc-200 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"}`}>
        <CountInIcon size={16} />
      </button>
      <button onClick={() => setMetronomeOn(v => !v)} title="Metrónomo (acento en el 1er tiempo)" className={`${compact ? "h-9 w-9" : "h-10 w-10"} flex items-center justify-center rounded-full transition touch-manipulation ${metronomeOn ? "bg-gradient-to-br from-violet-600 to-fuchsia-600 text-white" : "bg-zinc-200 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"}`}>
        <MetronomeIcon size={16} />
      </button>
      {(metronomeOn || countIn) && (
        <div className="flex items-center gap-1.5 px-2 py-1 rounded-full bg-white/70 dark:bg-zinc-800/70 border border-zinc-200 dark:border-zinc-700" title="Volumen del metrónomo y del conteo">
          <input type="range" min={-40} max={12} step={1} value={metroVolume} onChange={(e) => setMetroVolume(Number(e.target.value))} className="w-20 sm:w-28 accent-fuchsia-500 cursor-pointer" />
          <span className="text-[9px] font-mono font-bold w-8 text-center text-zinc-500 dark:text-zinc-400">{metroVolume > 0 ? "+" : ""}{metroVolume}dB</span>
        </div>
      )}
      <button onClick={() => setMasterMute(v => !v)} title={masterMute ? "Activar audio" : "Silenciar todo"} className={`${compact ? "h-9 w-9" : "h-10 w-10"} flex items-center justify-center rounded-full transition touch-manipulation ${masterMute ? "bg-gradient-to-br from-rose-500 to-red-600 text-white" : "bg-zinc-200 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"}`}>
        <SpeakerIcon muted={masterMute} size={16} />
      </button>
      <button onClick={toggleLoop} title="Repetir (por defecto: todo lo creado)" className={`${compact ? "h-9" : "h-10"} px-2.5 flex items-center gap-1 rounded-full text-xs font-bold transition touch-manipulation ${loopEnabled ? "bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white" : "bg-zinc-200 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"}`}>
        ⟲ {loopEnabled ? `${loopStart}–${loopEnd}` : "Loop"}
      </button>
      <button onClick={undo} disabled={!canUndo} title="Deshacer (Ctrl/Cmd+Z)" className={`${compact ? "h-9" : "h-10"} px-2.5 flex items-center gap-1 rounded-full text-xs font-bold transition touch-manipulation ${canUndo ? "bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 hover:bg-zinc-300" : "bg-zinc-100 text-zinc-300 dark:bg-zinc-900 dark:text-zinc-600 cursor-not-allowed"}`}>
        ↩ Deshacer
      </button>
      <div className="flex items-center gap-1.5">
        <span className="text-[10px] sm:text-xs font-bold uppercase text-zinc-500">Tempo</span>
        <input type="number" min={30} max={260} value={bpm} onChange={(e) => setBpm(Math.max(30, Math.min(260, Number(e.target.value) || 90)))} className="w-14 bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2 py-1 text-center font-mono font-bold text-sm focus:ring-2 focus:ring-violet-500 outline-none" />
      </div>
      <BeatDisplay currentStep={currentStep} countInBeat={countInBeat} meter={meter} measures={measures} compact />
    </>
  );

  return (
    <div className="relative min-h-screen bg-zinc-100 dark:bg-[#07050d] p-2 sm:p-4 lg:p-6 text-zinc-900 dark:text-zinc-100 font-sans">
      <style>{`
@keyframes rf-flash { from { opacity: 1 } to { opacity: 0 } }
@keyframes rf-pop { 0% { transform: scale(1) } 35% { transform: scale(1.4) } 100% { transform: scale(1) } }
@keyframes rf-ripple { from { transform: scale(.55); opacity: .8 } to { transform: scale(2.1); opacity: 0 } }
@keyframes rf-blink { 0%,100% { opacity: 1 } 50% { opacity: .35 } }
@keyframes rf-drift { 0%,100% { transform: translate3d(0,0,0) scale(1) } 50% { transform: translate3d(6%,4%,0) scale(1.12) } }
@keyframes rf-drift2 { 0%,100% { transform: translate3d(0,0,0) scale(1.05) } 50% { transform: translate3d(-7%,-5%,0) scale(.95) } }
@keyframes rf-toast { from { opacity: 0; transform: translate(-50%, 14px) } to { opacity: 1; transform: translate(-50%, 0) } }
.rf-flash { animation: rf-flash .38s ease-out forwards }
.rf-pop { animation: rf-pop .2s ease-out }
.rf-ripple { animation: rf-ripple .45s ease-out forwards; transform-box: fill-box; transform-origin: center }
.rf-blink { animation: rf-blink 1s ease-in-out infinite }
.rf-drift { animation: rf-drift 26s ease-in-out infinite }
.rf-drift2 { animation: rf-drift2 32s ease-in-out infinite }
.rf-toast { animation: rf-toast .28s cubic-bezier(.2,.9,.3,1.2) both }
@media (prefers-reduced-motion: reduce) { .rf-flash,.rf-pop,.rf-ripple,.rf-blink,.rf-drift,.rf-drift2,.rf-toast { animation: none } }
.rf-scroll::-webkit-scrollbar { height: 10px; width: 10px }
.rf-scroll::-webkit-scrollbar-track { background: rgba(139,92,246,.10); border-radius: 8px }
.rf-scroll::-webkit-scrollbar-thumb { background: linear-gradient(180deg, rgba(139,92,246,.75), rgba(217,70,239,.75)); border-radius: 8px; border: 2px solid transparent; background-clip: content-box }
.rf-scroll::-webkit-scrollbar-thumb:hover { background: linear-gradient(180deg, rgba(167,139,250,1), rgba(232,121,249,1)); background-clip: content-box }
.rf-scroll { scrollbar-width: thin; scrollbar-color: rgba(167,139,250,.8) rgba(139,92,246,.10) }
      `}</style>
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-48 -left-40 h-[40rem] w-[40rem] rounded-full bg-violet-600/25 dark:bg-violet-600/30 blur-[130px] rf-drift" />
        <div className="absolute top-1/4 -right-52 h-[36rem] w-[36rem] rounded-full bg-cyan-500/20 dark:bg-cyan-500/25 blur-[130px] rf-drift2" />
        <div className="absolute -bottom-56 left-1/4 h-[34rem] w-[34rem] rounded-full bg-fuchsia-500/15 dark:bg-fuchsia-600/20 blur-[140px] rf-drift" />
      </div>
      <div className="mx-auto max-w-7xl space-y-4 sm:space-y-6">
       
        <div className="bg-white/85 dark:bg-zinc-900/75 backdrop-blur-xl p-3 sm:p-4 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_8px_40px_-12px_rgba(88,28,135,.35)]">
          <div className="flex flex-wrap items-start gap-3">
            <div className="mr-auto">
              <h1 className="text-lg sm:text-2xl font-black tracking-tight flex items-center gap-2"><span className="bg-gradient-to-r from-violet-600 via-fuchsia-500 to-cyan-500 bg-clip-text text-transparent">Secuenciador NEXUS</span></h1>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1.5 pl-2 pr-2.5 py-1 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white shadow-[0_0_14px_rgba(139,92,246,.45)]"><span className="text-[8px] font-bold uppercase tracking-widest opacity-75">Compás</span><span className="font-mono text-sm font-black leading-none">{timeSig.beats}/{timeSig.division}</span></span>
                <span className="px-2 py-1 rounded-lg text-[10px] font-bold capitalize bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30">{FIGURE_NAMES[effFigure]}</span>
                <span className="px-2 py-1 rounded-lg text-[10px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">{measures} compás{measures > 1 ? "es" : ""}</span>
                {meter.compound && <span className="px-2 py-1 rounded-lg text-[10px] font-bold bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300 border border-fuchsia-500/30">compuesto</span>}
                {loopEnabled && <span className="px-2 py-1 rounded-lg text-[10px] font-bold bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-500/30">⟲ {loopStart}–{loopEnd}</span>}
                {anySolo && <span className="px-2 py-1 rounded-lg text-[10px] font-bold bg-amber-400/20 text-amber-700 dark:text-amber-300 border border-amber-400/40">Solo activo</span>}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
  <button onClick={() => setShowHelp(true)} title="Guía de valores y lectura"
    className="h-10 w-10 flex items-center justify-center rounded-full bg-white/70 dark:bg-zinc-800/70 border border-zinc-300 dark:border-zinc-700 text-zinc-500 dark:text-zinc-300 hover:text-violet-600 hover:border-violet-400 transition touch-manipulation">
    <HelpIcon />
  </button>

 
  <button
    onClick={() => { setFocusedTrackId(null); setShowFullScore(true); }}
    title="Abrir el score del director"
    className="h-10 px-4 rounded-full text-sm font-bold border border-cyan-400/60 text-cyan-700 dark:text-cyan-200 bg-cyan-500/10 hover:bg-cyan-500/20 transition flex items-center gap-2 touch-manipulation"
  >
    <ScoreIcon size={16} />
    <span className="hidden sm:inline">Score</span>
  </button>
  

  <button onClick={() => setShowCreate(true)}
    className="h-10 px-4 rounded-full text-sm font-bold text-white bg-gradient-to-r from-violet-600 via-fuchsia-600 to-violet-600 hover:brightness-110 transition shadow-[0_0_22px_rgba(139,92,246,.45)] flex items-center gap-2 touch-manipulation">
    🎲 <span className="hidden sm:inline">Crear patrón</span>
  </button>
</div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 sm:gap-3 bg-zinc-100/80 dark:bg-zinc-950/70 p-2 rounded-xl border border-zinc-200 dark:border-zinc-800">
            <BeatDisplay currentStep={currentStep} countInBeat={countInBeat} meter={meter} measures={measures} />
            <div className="hidden md:block w-px h-7 bg-zinc-300 dark:bg-zinc-700" />
            {transportBar(false)}
          </div>
        </div>

        
        <div className="bg-white/90 dark:bg-zinc-900/80 backdrop-blur-xl rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_8px_40px_-12px_rgba(88,28,135,.35)] overflow-hidden">
          <div className="flex">
            <div className={`shrink-0 border-r-2 border-zinc-300 dark:border-zinc-700 bg-zinc-50/90 dark:bg-zinc-950/80 transition-[width] duration-200 ${controlsVisible ? "w-44 sm:w-64 xl:w-72" : "w-10"}`}>
              <div className={`h-6 flex items-center border-b border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900 ${controlsVisible ? "px-2 gap-1.5" : "justify-center"}`}>
                <button onClick={toggleLoop} title="Repetir (por defecto: todo lo creado)" className={`text-[11px] font-bold px-1.5 rounded transition touch-manipulation ${loopEnabled ? "bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white" : "bg-zinc-200 dark:bg-zinc-800 text-zinc-500 hover:text-violet-600"}`}>⟲</button>
                {controlsVisible && (loopEnabled ? (<><span className="text-[10px] font-mono font-bold text-violet-600 dark:text-violet-300">{loopStart}–{loopEnd}</span><button onClick={() => setLoopEnabled(false)} className="ml-auto text-zinc-400 hover:text-rose-500 text-sm leading-none px-1 touch-manipulation" title="Quitar loop">×</button></>) : (<span className="text-[9px] uppercase tracking-wider text-zinc-400 truncate">Loop: arrastra →</span>))}
              </div>
              <div className={`h-16 flex items-end border-b-2 border-zinc-300 dark:border-zinc-700 ${controlsVisible ? "p-2 sm:p-3 justify-between" : "justify-center pb-2"}`}>
                {controlsVisible && <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-zinc-500">Pista / Controles</span>}
                <button onClick={() => setControlsVisible(v => !v)} title={controlsVisible ? "Ocultar controles" : "Mostrar controles de pista"} className="p-1 text-zinc-400 hover:text-violet-600 hover:bg-violet-50 dark:hover:bg-violet-900/20 rounded transition touch-manipulation">{controlsVisible ? <ChevronLeft /> : <ChevronRight />}</button>
              </div>
              <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {tracks.length === 0 && <div className={`text-center text-zinc-500 text-sm ${controlsVisible ? "p-6" : "p-2 text-xs"}`}>{controlsVisible ? "No hay pistas" : "–"}</div>}
                {tracks.map((track) => controlsVisible ? (
                  <div key={track.id} className={`relative p-2 sm:p-3 flex flex-col justify-center gap-1.5 sm:gap-2 h-[104px] ${!isAudible(track) ? "opacity-40" : ""}`}>
                    <div className="flex items-center gap-1.5">
                      <select value={track.type} onChange={(e) => updateTrack(track.id, { type: e.target.value as InstrumentType })} className="flex-1 min-w-0 bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-lg px-1.5 sm:px-2 py-1.5 text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-violet-500">
                        {Object.entries(INSTRUMENTS).map(([key, data]) => <option key={key} value={key}>{data.emoji} {data.label}</option>)}
                      </select>
                      <button onClick={() => setFocusedTrackId(track.id)} className="shrink-0 p-1.5 text-zinc-400 hover:text-violet-600 hover:bg-violet-50 dark:hover:bg-violet-900/20 rounded transition touch-manipulation" title="Abrir la parte de este instrumento"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></svg></button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <MSButtons t={track} />
                      <input type="range" min="-20" max="6" value={track.volume} onChange={(e) => updateTrack(track.id, { volume: Number(e.target.value) })} className="flex-1 min-w-0 h-1.5 bg-zinc-300 dark:bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-fuchsia-500" />
                      <button onClick={() => removeTrack(track.id)} className="shrink-0 p-1.5 text-zinc-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/20 rounded transition touch-manipulation" title="Eliminar"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" /></svg></button>
                    </div>
                    {(hits[track.id] ?? 0) > 0 && <div key={hits[track.id]} className="absolute inset-0 rf-flash bg-fuchsia-500/15 pointer-events-none" />}
                  </div>
                ) : (
                  <div key={track.id} className={`relative h-[104px] flex flex-col items-center justify-center gap-1.5 ${!isAudible(track) ? "opacity-40" : ""}`}>
                    <button onClick={() => setFocusedTrackId(track.id)} title={`${track.label} — abrir parte`} className="text-xl leading-none touch-manipulation hover:scale-110 transition-transform">{track.emoji}</button>
                    <MSButtons t={track} size="sm" />
                    {(hits[track.id] ?? 0) > 0 && <div key={hits[track.id]} className="absolute inset-0 rf-flash bg-fuchsia-500/15 pointer-events-none" />}
                  </div>
                ))}
              </div>
            </div>
            <div className="flex-1 overflow-x-auto rf-scroll" ref={scrollContainerRef}>
              <div className="relative min-w-max">
                <div ref={laneRef} onPointerDown={onLaneDown} onPointerMove={onLaneMove} onPointerUp={onLaneUp} onPointerCancel={onLaneUp} className="relative h-6 bg-zinc-100 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 cursor-pointer touch-none select-none" style={{ width: totalSteps * CELL }} title="Arrastra para elegir la zona que se repetirá">
                  {Array.from({ length: measures }).map((_, i) => (<div key={i} className="absolute top-0 bottom-0 border-l border-zinc-300/60 dark:border-zinc-700/60 pointer-events-none" style={{ left: i * meter.measureSteps * CELL }} />))}
                  {!loopEnabled && (<span className="absolute inset-0 flex items-center justify-center text-[10px] uppercase tracking-wider text-zinc-400 pointer-events-none">⟲ Arrastra aquí para repetir una zona</span>)}
                  {loopEnabled && (
                    <div className="absolute top-0.5 bottom-0.5 rounded bg-gradient-to-r from-violet-500/35 to-fuchsia-500/35 border-x-2 border-violet-500" style={{ left: loopLeft, width: loopWidth }}>
                      <span className="absolute inset-0 flex items-center justify-center text-[10px] font-bold text-violet-700 dark:text-violet-200 pointer-events-none">⟲ {loopStart}–{loopEnd}</span>
                      <div onPointerDown={onHandleDown("start")} className="absolute left-0 top-0 bottom-0 w-4 -ml-1.5 cursor-col-resize flex items-center justify-center touch-none" title="Mover el inicio"><div className="w-1.5 h-4 rounded-full bg-violet-600" /></div>
                      <div onPointerDown={onHandleDown("end")} className="absolute right-0 top-0 bottom-0 w-4 -mr-1.5 cursor-col-resize flex items-center justify-center touch-none" title="Mover el final"><div className="w-1.5 h-4 rounded-full bg-fuchsia-600" /></div>
                    </div>
                  )}
                </div>
                <div className="flex h-16 bg-zinc-50 dark:bg-zinc-950 border-b-2 border-zinc-300 dark:border-zinc-700">
                  {Array.from({ length: totalSteps }).map((_, i) => (
                    <HeaderCell key={i} i={i} measureSteps={meter.measureSteps} beatSteps={meter.beatSteps} unitSteps={meter.unitSteps} meter={meter} effFigure={effFigure} isCurrent={currentStep === i} />
                  ))}
                </div>
                <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
                  {tracks.map((track, tIdx) => {
                    const notation = notations[tIdx] ?? [];
                    const hitSeq = hits[track.id] ?? 0;
                    const stepToggle = makeStepToggle(track.id);
                    return (
                      <div key={track.id} className={`relative h-[104px] ${!isAudible(track) ? "opacity-40" : ""}`}>
                        <div className="flex h-[60px]">
                          {notation.map((el, idx) => {
                            const value = el.endStep - el.startStep;
                            const width = value * CELL;
                            const isCurrent = currentStep >= el.startStep && currentStep < el.endStep;
                            const isMeasureStart = el.startStep % meter.measureSteps === 0;
                            const isNote = el.type === "note";
                            const name = el.measureRest ? "Silencio de compás completo" : `${isNote ? "Nota" : "Silencio"} de ${FIGURE_NAMES[el.figure]}${el.dotted ? " con puntillo" : ""}`;
                            const label = `${name}${el.tied ? " (ligada)" : ""} = ${value} ${value === 1 ? FIGURE_NAMES[effFigure] : FIGURE_PLURAL[effFigure]}`;
                            return (
                              <button key={idx} onClick={() => (isNote ? setStep(track.id, el.onsetStep, false) : setStep(track.id, el.startStep, true))}
                                className={`relative h-full shrink-0 flex items-center justify-center border-r transition-colors duration-75 touch-manipulation ${isMeasureStart ? "border-l-4 border-l-zinc-600 dark:border-l-zinc-300 border-r-zinc-300 dark:border-r-zinc-600" : "border-r-zinc-300 dark:border-r-zinc-600"} ${isNote ? isCurrent ? "bg-gradient-to-br from-amber-300 to-amber-500 shadow-[0_0_18px_rgba(245,158,11,0.6)] z-10" : el.tied ? "bg-violet-500/70 hover:bg-violet-500" : "bg-gradient-to-br from-violet-600 to-fuchsia-600 hover:brightness-110" : isCurrent ? "bg-amber-100/70 dark:bg-amber-900/20" : "bg-zinc-50 hover:bg-zinc-100 dark:bg-zinc-900 dark:hover:bg-zinc-800"}`}
                                style={{ width, minWidth: width }} title={label}>
                                {isNote && isCurrent && hitSeq > 0 && <span key={hitSeq} className="absolute inset-0 rf-flash bg-white/60 pointer-events-none" />}
                                {el.tied && <span className={`absolute left-1 top-1 text-[10px] leading-none ${isCurrent ? "text-zinc-800/80" : "text-white/90"}`}>⌒</span>}
                                {isNote ? <FigureIcon figure={el.figure} size={28} color={isCurrent ? "#1c1917" : "white"} dotted={el.dotted} /> : <SilenceIcon figure={el.figure} size={28} color={isCurrent ? "#d97706" : "#71717a"} dotted={el.dotted} />}
                                <span className={`absolute right-1 bottom-0.5 text-[9px] font-mono leading-none ${isNote ? (isCurrent ? "text-zinc-800" : "text-white/80") : "text-zinc-400"}`}>{value}</span>
                              </button>
                            );
                          })}
                        </div>
                        <div className="flex h-11 border-t border-zinc-200 dark:border-zinc-800">
                          {Array.from({ length: totalSteps }).map((_, i) => (
                            <StepCell key={i} i={i} active={!!track.steps[i]} isCurrent={currentStep === i} measureStart={i % meter.measureSteps === 0} beatStart={i % meter.beatSteps === 0} onToggle={stepToggle} />
                          ))}
                        </div>
                        {hitSeq > 0 && <div key={hitSeq} className="absolute inset-0 rf-flash bg-fuchsia-500/10 pointer-events-none z-20" />}
                      </div>
                    );
                  })}
                </div>
                {loopEnabled && (<div className="absolute bottom-0 pointer-events-none border-x-2 border-violet-500/40 bg-violet-500/5" style={{ left: loopLeft, width: loopWidth, top: 24 }} />)}
              </div>
            </div>
          </div>
          <div className="p-3 sm:p-4 bg-zinc-50/90 dark:bg-zinc-950/80 border-t border-zinc-200 dark:border-zinc-800 flex flex-wrap gap-3 justify-between items-center">
            <button onClick={addTrack} className="inline-flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:brightness-110 text-white text-sm font-bold rounded-lg transition shadow-[0_0_18px_rgba(139,92,246,.4)] touch-manipulation"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>Agregar Pista</button>
            <button onClick={clearPatterns} className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-zinc-600 hover:text-rose-600 hover:bg-rose-50 dark:text-zinc-400 dark:hover:text-rose-400 dark:hover:bg-rose-900/20 rounded-lg transition touch-manipulation">🗑️ Limpiar patrones</button>
          </div>
        </div>

        
        {showCreate && (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4" onClick={(e) => { if (e.target === e.currentTarget) setShowCreate(false); }}>
            <div role="dialog" aria-modal="true" aria-label="Crear patrón" className="bg-white dark:bg-zinc-900 w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto rf-scroll rounded-t-2xl sm:rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-2xl">
              <div className="flex items-center justify-between p-4 border-b border-zinc-200 dark:border-zinc-800 bg-gradient-to-r from-violet-600/10 to-fuchsia-600/10">
                <div><h2 className="text-lg font-black flex items-center gap-2">🎲 Crear patrón</h2><p className="text-xs text-zinc-500">Ajusta la cuadrícula y elige los instrumentos: se crean pistas si faltan</p></div>
                <button onClick={() => setShowCreate(false)} className="p-2 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 rounded-full transition touch-manipulation" title="Cerrar (Esc)"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6L6 18M6 6l12 12" /></svg></button>
              </div>
              <div className="p-4 space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-xl bg-zinc-100/80 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800">
                  <div>
                    <label className="block text-xs font-bold uppercase text-zinc-500 mb-1.5">Compás</label>
                    <div className="flex items-center gap-1">
                      <select value={timeSig.beats} onChange={(e) => setTimeSig(p => ({ ...p, beats: Number(e.target.value) }))} className={`${selectCls} flex-1 font-mono font-bold`}>{Array.from({ length: 12 }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n}</option>)}</select>
                      <span className="text-zinc-400 font-bold">/</span>
                      <select value={timeSig.division} onChange={(e) => setTimeSig(p => ({ ...p, division: Number(e.target.value) }))} className={`${selectCls} flex-1 font-mono font-bold`}>{[1, 2, 4, 8, 16, 32].map(n => <option key={n} value={n}>{n}</option>)}</select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase text-zinc-500 mb-1.5">Subdivisión</label>
                    <select value={baseFigure} onChange={(e) => setBaseFigure(e.target.value as Figure)} className={`${selectCls} w-full`}>
                      <option value="quarter">Negra (1/4)</option><option value="eighth">Corchea (1/8)</option><option value="sixteenth">Semicorchea (1/16)</option><option value="thirtysecond">Fusa (1/32)</option><option value="sixtyfourth">Semifusa (1/64)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase text-zinc-500 mb-1.5">Compases</label>
                    <select value={measures} onChange={(e) => setMeasures(Number(e.target.value))} className={`${selectCls} w-full`}>{[1, 2, 4, 8, 16].map(n => <option key={n} value={n}>{n}</option>)}</select>
                  </div>
                  <p className="sm:col-span-3 text-[11px] text-zinc-500">Cuadrícula actual: 1 paso = <strong className="text-violet-600 dark:text-violet-300">{FIGURE_NAMES[effFigure]}</strong> · {totalSteps} pasos en {measures} compás(es).</p>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-2"><label className="text-xs font-bold uppercase text-zinc-500">Densidad</label><span className="text-sm font-mono font-bold text-fuchsia-600 dark:text-fuchsia-400">{randomSettings.density}%</span></div>
                  <input type="range" min="5" max="95" value={randomSettings.density} onChange={(e) => setRandomSettings(p => ({ ...p, density: Number(e.target.value) }))} className="w-full accent-fuchsia-500" />
                  <div className="flex justify-between text-[10px] text-zinc-400 mt-1"><span>Sutil · más silencios</span><span>Denso · más golpes</span></div>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-2"><label className="text-xs font-bold uppercase text-zinc-500">Figura mínima</label><span className="text-[10px] text-zinc-400">redonda → semifusa</span></div>
                  <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                    {FIGURE_ORDER.map(f => (<button key={f} onClick={() => setRandomSettings(p => ({ ...p, minFigure: f }))} className={`flex flex-col items-center gap-1 py-2 rounded-lg border text-[10px] sm:text-[11px] font-semibold capitalize transition touch-manipulation ${randomSettings.minFigure === f ? "bg-gradient-to-br from-violet-600 to-fuchsia-600 border-transparent text-white shadow-[0_0_14px_rgba(139,92,246,.4)]" : "bg-white dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-violet-400"}`}><FigureIcon figure={f} size={20} color={randomSettings.minFigure === f ? "white" : "currentColor"} />{FIGURE_NAMES[f]}</button>))}
                  </div>
                  {FIGURE_ORDER.indexOf(randomSettings.minFigure) > effIdx && (<p className="mt-2 text-[11px] text-amber-600 dark:text-amber-400">La cuadrícula se refinará a {FIGURE_NAMES[FIGURE_ORDER[Math.max(effIdx, FIGURE_ORDER.indexOf(randomSettings.minFigure))]]} para admitir esa figura.</p>)}
                </div>
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-bold uppercase text-zinc-500">Instrumentos <span className="text-fuchsia-500">({randomSettings.activeInstruments.length})</span></label>
                    <div className="flex gap-2">
                      <button onClick={() => setRandomSettings(p => ({ ...p, activeInstruments: Object.keys(INSTRUMENTS) as InstrumentType[] }))} className="text-[11px] font-bold text-violet-600 dark:text-violet-300 hover:underline touch-manipulation">Todos</button>
                      <button onClick={() => setRandomSettings(p => ({ ...p, activeInstruments: [] }))} className="text-[11px] font-bold text-zinc-400 hover:underline touch-manipulation">Ninguno</button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {Object.entries(INSTRUMENTS).map(([key, data]) => {
  const active = randomSettings.activeInstruments.includes(key as InstrumentType);
  const hasTrack = tracks.some(t => t.type === key);
  return (
    <button
      key={key}
      onClick={() => toggleRandomInstrument(key as InstrumentType)}
      title={hasTrack ? "Ya existe una pista de este instrumento" : "Se creará una pista nueva"}
      className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg border text-xs font-semibold transition touch-manipulation ${
        active
          ? "bg-violet-50 dark:bg-violet-900/30 border-violet-500 text-violet-700 dark:text-violet-200"
          : "bg-white dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400 hover:border-zinc-400"
      }`}
    >
      <span>{data.emoji}</span>
      <span className="truncate">{data.label}</span>
      {hasTrack && <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 shrink-0" />}
      {active && <span className="ml-auto text-fuchsia-500">✓</span>}
    </button>
  );
})}
                  </div>
                  <label className="mt-3 flex items-center gap-2 text-xs text-zinc-500 cursor-pointer">
                    <input type="checkbox" checked={randomSettings.clearUnselected} onChange={(e) => setRandomSettings(p => ({ ...p, clearUnselected: e.target.checked }))} className="rounded border-zinc-300 text-violet-600 focus:ring-violet-500" />
                    Vaciar también los instrumentos no seleccionados
                  </label>
                </div>
              </div>
              <div className="p-4 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 space-y-3">
                <p className="text-[11px] text-zinc-500">{missingTracks.length > 0 ? `＋ Se crearán ${missingTracks.length} pista(s): ${missingTracks.map(t => INSTRUMENTS[t].label).join(", ")}.` : "Se regenerarán los patrones de los instrumentos seleccionados."}</p>
                <div className="flex gap-3">
                  <button onClick={() => setShowCreate(false)} className="flex-1 py-2.5 rounded-lg text-sm font-bold bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 transition touch-manipulation">Cerrar</button>
                  <button onClick={applyRandomAndClose} disabled={randomSettings.activeInstruments.length === 0} className="flex-1 py-2.5 rounded-lg text-sm font-bold bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:brightness-110 text-white transition shadow-[0_0_18px_rgba(139,92,246,.4)] touch-manipulation disabled:opacity-40 disabled:cursor-not-allowed">✨ Aplicar</button>
                </div>
              </div>
            </div>
          </div>
        )}

        
        {showHelp && (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4" onClick={(e) => { if (e.target === e.currentTarget) setShowHelp(false); }}>
            <div role="dialog" aria-modal="true" aria-label="Guía de valores y lectura" className="bg-white dark:bg-zinc-900 w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto rf-scroll rounded-t-2xl sm:rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-2xl">
              <div className="flex items-center justify-between p-4 border-b border-zinc-200 dark:border-zinc-800 bg-gradient-to-r from-cyan-500/10 to-violet-600/10">
                <div><h2 className="text-lg font-black flex items-center gap-2">📖 Valores y lectura</h2><p className="text-xs text-zinc-500">1 paso = {FIGURE_NAMES[effFigure]} · {timeSig.beats}/{timeSig.division}</p></div>
                <button onClick={() => setShowHelp(false)} className="p-2 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 rounded-full transition touch-manipulation" title="Cerrar (Esc)"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6L6 18M6 6l12 12" /></svg></button>
              </div>
              <div className="p-4 space-y-5">
                <div>
                  <h3 className="text-xs font-bold uppercase text-zinc-500 mb-2">Figuras y silencios en la cuadrícula actual</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {FIGURE_ORDER.slice(0, effIdx + 1).map(f => (<div key={f} className="flex items-center gap-3 p-2 rounded-lg bg-zinc-100/70 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800"><FigureIcon figure={f} size={26} /><SilenceIcon figure={f} size={26} /><span className="text-sm capitalize font-semibold">{FIGURE_NAMES[f]}</span><span className="ml-auto font-mono text-sm font-bold text-violet-600 dark:text-violet-300">{figureSteps(f, false, effIdx)} pasos</span></div>))}
                  </div>
                </div>
                {effIdx > 0 && (
                  <div>
                    <h3 className="text-xs font-bold uppercase text-zinc-500 mb-2">Con puntillo (×1.5)</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {FIGURE_ORDER.slice(0, effIdx).map(f => (<div key={`${f}-dot`} className="flex items-center gap-3 p-2 rounded-lg bg-zinc-100/70 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800"><FigureIcon figure={f} size={26} dotted /><span className="text-sm capitalize font-semibold">{FIGURE_NAMES[f]} con puntillo</span><span className="ml-auto font-mono text-sm font-bold text-fuchsia-600 dark:text-fuchsia-300">{figureSteps(f, true, effIdx)} pasos</span></div>))}
                    </div>
                  </div>
                )}
                <div>
                  <h3 className="text-xs font-bold uppercase text-zinc-500 mb-2">Partes, score y exportación</h3>
                  <ul className="space-y-2 text-sm text-zinc-600 dark:text-zinc-300">
                    <li className="flex gap-2"><span className="text-violet-500 font-bold">•</span><span><strong>PDF partes:</strong> un solo archivo con la parte de <em>cada</em> instrumento, cada una empezando en página nueva, con índice.</span></li>
                    <li className="flex gap-2"><span className="text-cyan-500 font-bold">•</span><span><strong>PDF score:</strong> la vista del director — todos los pentagramas unidos por llave.</span></li>
                    <li className="flex gap-2"><span className="text-fuchsia-500 font-bold">•</span><span><strong>MIDI:</strong> archivo estándar para abrir en cualquier DAW (Ableton, Logic, MuseScore).</span></li>
                    <li className="flex gap-2"><span className="text-emerald-500 font-bold">•</span><span><strong>MusicXML:</strong> formato universal para editar en programas de notación (Finale, Sibelius, MuseScore).</span></li>
                    <li className="flex gap-2"><span className="text-amber-500 font-bold">•</span><span><strong>Audio WAV:</strong> renderizado offline con los sonidos reales de cada instrumento.</span></li>
                    <li className="flex gap-2"><span className="text-rose-500 font-bold">•</span><span><strong>👁 en cada pista:</strong> abre la parte individual, con M/S y su propia exportación.</span></li>
                  </ul>
                </div>
              </div>
              <div className="p-4 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950">
                <button onClick={() => setShowHelp(false)} className="w-full py-2.5 rounded-lg text-sm font-bold bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:brightness-110 text-white transition touch-manipulation">Entendido</button>
              </div>
            </div>
          </div>
        )}

       
        {showFullScore && (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-stretch sm:items-center justify-center sm:p-4" onClick={(e) => { if (e.target === e.currentTarget) setShowFullScore(false); }}>
            <div role="dialog" aria-modal="true" aria-label="Score del director" className="bg-white dark:bg-zinc-900 w-full h-full sm:h-auto sm:max-h-[94vh] sm:max-w-6xl sm:rounded-2xl flex flex-col border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden">
              <div className="flex items-center justify-between gap-2 p-3 sm:p-4 border-b border-zinc-200 dark:border-zinc-800 bg-gradient-to-r from-cyan-500/10 to-violet-600/10">
                <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                  <span className="shrink-0 text-cyan-600 dark:text-cyan-300"><ScoreIcon size={26} /></span>
                  <div className="min-w-0"><h2 className="text-base sm:text-xl font-black truncate">Score del director</h2><p className="hidden sm:block text-sm text-zinc-500">Todos los pentagramas · {timeSig.beats}/{timeSig.division} · {tracks.length} pista{tracks.length > 1 ? "s" : ""}</p></div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <ExportMenu onExport={exportFile} disabled={exporting !== null} variant="score" />
                  <button onClick={() => setShowFullScore(false)} className="p-2 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 rounded-full transition touch-manipulation" title="Cerrar (Esc)"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6L6 18M6 6l12 12" /></svg></button>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:gap-3 px-3 py-2 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950">{transportBar(true)}</div>
              <div className="flex items-center gap-2 overflow-x-auto rf-scroll px-3 py-5 border-b border-zinc-200 dark:border-zinc-800 bg-white/60 dark:bg-zinc-900/60">
                <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 shrink-0">Balance</span>
                {tracks.map(t => (<div key={t.id} className={`flex items-center gap-1.5 shrink-0 pl-2 pr-1.5 py-2.5 rounded-full border ${isAudible(t) ? "border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800" : "border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-950 opacity-60"}`}><span className="text-lg leading-none">{t.emoji}</span><span className="text-sm font-semibold max-w-[92px] truncate">{t.label}</span><MSButtons t={t} size="sm" /></div>))}
                {tracks.length === 0 && <span className="text-xs text-zinc-400">Sin pistas</span>}
              </div>
              <div ref={fullBodyRef} className="flex-1 overflow-auto rf-scroll bg-zinc-200/70 dark:bg-black p-2 sm:p-6">
                <FullScore tracks={tracks} notations={notations} meter={meter} measures={measures} effIdx={effIdx} bpm={bpm} timeSig={timeSig} currentStep={currentStep} countInBeat={countInBeat} hits={hits} isPlaying={isPlaying} loopEnabled={loopEnabled} loopStart={loopStart} loopEnd={loopEnd} regionStartStep={regionStartStep} regionSteps={regionSteps} playOffsetSteps={playOffsetSteps} onLoopTap={handleScoreLoopTap} onEdit={(trackId, el) => el.type === "note" ? setStep(trackId, el.onsetStep, false) : setStep(trackId, el.startStep, true)} scrollRef={fullBodyRef} userScrolledRef={userScrolledRef} />
              </div>
            </div>
          </div>
        )}

        
        {focusedTrack && (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-stretch sm:items-center justify-center sm:p-4" onClick={(e) => { if (e.target === e.currentTarget) setFocusedTrackId(null); }}>
            <div role="dialog" aria-modal="true" aria-label={`Parte de ${focusedTrack.label}`} className="bg-white dark:bg-zinc-900 w-full h-full sm:h-auto sm:max-h-[92vh] sm:max-w-5xl sm:rounded-2xl flex flex-col border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden">
              <div className="flex items-center justify-between gap-2 p-3 sm:p-4 border-b border-zinc-200 dark:border-zinc-800">
                <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                  <span className="text-2xl sm:text-3xl shrink-0">{focusedTrack.emoji}</span>
                  <div className="min-w-0"><h2 className="text-base sm:text-xl font-bold truncate">{focusedTrack.label}</h2><p className="text-[11px] sm:text-sm text-zinc-500 truncate">Parte {focusedIdx + 1} de {tracks.length} · {timeSig.beats}/{timeSig.division}</p></div>
                  <MSButtons t={focusedTrack} />
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <ExportMenu onExport={(scope) => exportFile(scope, focusedTrack.id)} disabled={exporting !== null} variant="part" />
                  <button onClick={() => { setFocusedTrackId(null); setShowFullScore(true); }} title="Abrir el score del director" className="h-9 px-3 rounded-full text-xs font-bold border border-cyan-400/60 text-cyan-700 dark:text-cyan-200 bg-cyan-500/10 hover:bg-cyan-500/20 transition flex items-center gap-1.5 touch-manipulation"><ScoreIcon size={14} /> <span className="hidden sm:inline">Score</span></button>
                  <button onClick={() => setFocusedTrackId(null)} className="p-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-full transition touch-manipulation" title="Cerrar (Esc)"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6L6 18M6 6l12 12" /></svg></button>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:gap-3 px-3 py-2 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950">
                {transportBar(true)}
                <div className="flex items-center gap-1 ml-auto">
                  <button onClick={() => gotoPart(-1)} title="Parte anterior" className="h-9 w-9 flex items-center justify-center rounded-full bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300 transition touch-manipulation"><ChevronLeft /></button>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 px-1">Parte</span>
                  <button onClick={() => gotoPart(1)} title="Parte siguiente" className="h-9 w-9 flex items-center justify-center rounded-full bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300 transition touch-manipulation"><ChevronRight /></button>
                </div>
              </div>
              <div ref={modalBodyRef} className="flex-1 overflow-auto rf-scroll bg-zinc-200/70 dark:bg-black p-2 sm:p-6">
                <RhythmScore track={focusedTrack} partNumber={focusedIdx + 1} partTotal={tracks.length} audible={isAudible(focusedTrack)} notation={notations[focusedIdx] ?? []} meter={meter} measures={measures} effIdx={effIdx} bpm={bpm} timeSig={timeSig} currentStep={currentStep} countInBeat={countInBeat} hitSeq={hits[focusedTrack.id] ?? 0} isPlaying={isPlaying} loopEnabled={loopEnabled} loopStart={loopStart} loopEnd={loopEnd} regionStartStep={regionStartStep} regionSteps={regionSteps} playOffsetSteps={playOffsetSteps} onLoopTap={handleScoreLoopTap} scrollRef={modalBodyRef} onEdit={(el) => el.type === "note" ? setStep(focusedTrack.id, el.onsetStep, false) : setStep(focusedTrack.id, el.startStep, true)} userScrolledRef={userScrolledRef} />
              </div>
            </div>
          </div>
        )}

       
        {toast && (
          <div className="fixed bottom-4 left-1/2 z-[60] rf-toast" style={{ transform: "translateX(-50%)" }}>
            <div className="flex items-center gap-3 px-4 py-2.5 rounded-full bg-zinc-900/95 text-white border border-violet-500/40 shadow-[0_0_30px_rgba(139,92,246,.45)] backdrop-blur">
              {exporting && <span className="w-3.5 h-3.5 rounded-full border-2 border-cyan-300 border-t-transparent animate-spin" />}
              <span className="text-sm font-semibold whitespace-nowrap">{toast.msg}</span>
              {toast.action && (<button onClick={() => { toast.action?.fn(); setToast(null); }} className="text-xs font-bold text-cyan-300 hover:text-cyan-200 underline underline-offset-2 touch-manipulation">{toast.action.label}</button>)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}*/

/*"use client";
import { useState, useRef, useEffect, useLayoutEffect, useCallback, useMemo, useDeferredValue, useSyncExternalStore, memo } from "react";
import * as Tone from "tone";

// ═══════════════════════════════════════════════════════════════════════════
// TIPOS Y CONSTANTES
// ═══════════════════════════════════════════════════════════════════════════
type Figure = "whole" | "half" | "quarter" | "eighth" | "sixteenth" | "thirtysecond" | "sixtyfourth";
type InstrumentType = "kick" | "snare" | "hihat-closed" | "hihat-open" | "clap" | "clave" | "tom-high" | "tom-low" | "cowbell" | "rimshot";
type ExportScope = "part" | "parts" | "score" | "midi-part" | "midi-score" | "xml-part" | "xml-score" | "audio-part" | "audio-score";
interface Track { id: string; type: InstrumentType; label: string; emoji: string; volume: number; muted: boolean; solo: boolean; steps: boolean[]; }

const AUTHOR = "German David Fajardo";
const AUTHOR_LINE = "Aprendizaje asincrónico de alto nivel";
const APP_NAME = "Secuenciador NEXUS";

const INSTRUMENTS: Record<InstrumentType, { label: string; emoji: string; note?: string; duration: string; velocity?: number; midiNote: number }> = {
  "kick": { label: "Bombo", emoji: "🥁", note: "C1", duration: "8n", midiNote: 36 },
  "snare": { label: "Caja", emoji: "🪘", duration: "8n", midiNote: 38 },
  "hihat-closed": { label: "Hi-Hat Cerrado", emoji: "🔔", duration: "16n", velocity: 0.7, midiNote: 42 },
  "hihat-open": { label: "Hi-Hat Abierto", emoji: "🔔", duration: "8n", velocity: 0.8, midiNote: 46 },
  "clap": { label: "Palmas", emoji: "👏", duration: "8n", midiNote: 39 },
  "clave": { label: "Clave", emoji: "🎵", note: "C6", duration: "16n", velocity: 0.8, midiNote: 75 },
  "tom-high": { label: "Tom Agudo", emoji: "🪘", note: "G2", duration: "8n", midiNote: 50 },
  "tom-low": { label: "Tom Grave", emoji: "🪘", note: "C2", duration: "8n", midiNote: 45 },
  "cowbell": { label: "Cencerro", emoji: "🐄", note: "C5", duration: "8n", velocity: 0.6, midiNote: 56 },
  "rimshot": { label: "Aro", emoji: "🥢", note: "C4", duration: "16n", velocity: 0.9, midiNote: 37 },
};
const X_HEADS = new Set<InstrumentType>(["hihat-closed", "hihat-open", "clave", "cowbell", "rimshot"]);
const FIGURE_ORDER: Figure[] = ["whole", "half", "quarter", "eighth", "sixteenth", "thirtysecond", "sixtyfourth"];
const FIGURE_NAMES: Record<Figure, string> = { whole: "redonda", half: "blanca", quarter: "negra", eighth: "corchea", sixteenth: "semicorchea", thirtysecond: "fusa", sixtyfourth: "semifusa" };
const FIGURE_PLURAL: Record<Figure, string> = { whole: "redondas", half: "blancas", quarter: "negras", eighth: "corcheas", sixteenth: "semicorcheas", thirtysecond: "fusas", sixtyfourth: "semifusas" };
const DURATION_MAP: Record<Figure, string> = { whole: "1n", half: "2n", quarter: "4n", eighth: "8n", sixteenth: "16n", thirtysecond: "32n", sixtyfourth: "64n" };
const CELL = 40;
const LANE_H = 24;
const HEAD_H = 64;
const ROW_H = 104;
const NOTATION_H = 60;
const STEP_H = 44;
const WIN_BLOCK = 16;      // cuantización de la ventana visible (evita re-renders por píxel)
const WIN_OVERSCAN = 12;   // pasos extra a cada lado

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const compasesWord = (n: number) => (n === 1 ? "compás" : "compases");
const fmtMs = (v: number) => (v >= 10 ? v.toFixed(0) : v >= 1 ? v.toFixed(1) : v.toFixed(2));
const fmtPct = (v: number) => (v >= 10 ? String(Math.round(v)) : v.toFixed(1));

const isPow2 = (n: number) => n > 0 && (n & (n - 1)) === 0;
function figureSteps(figure: Figure, dotted: boolean, effIdx: number): number {
  const base = Math.pow(2, effIdx - FIGURE_ORDER.indexOf(figure));
  return dotted ? base * 1.5 : base;
}
function createTrack(type: InstrumentType, total: number): Track {
  const inst = INSTRUMENTS[type];
  return { id: Math.random().toString(36).slice(2, 11), type, label: inst.label, emoji: inst.emoji, volume: -5, muted: false, solo: false, steps: new Array(total).fill(false) };
}
const seedSteps = (onsets: number[], total = 32) => Array.from({ length: total }, (_, i) => onsets.includes(i));
function rescaleSteps(old: boolean[], scale: number, total: number): boolean[] {
  const out = new Array(total).fill(false);
  if (scale === 1) { for (let i = 0; i < Math.min(old.length, total); i++) out[i] = !!old[i]; return out; }
  for (let i = 0; i < total; i++) out[i] = i % scale === 0 ? !!old[i / scale] : false;
  return out;
}
const slugify = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// ═══════════════════════════════════════════════════════════════════════════
// RELOJ ÚNICO · audio → buffer → un rAF → DOM imperativo
// React sólo se enterra de lo discreto; la posición continua nunca pasa por él.
// ═══════════════════════════════════════════════════════════════════════════
interface FrameInfo { step: number; intStep: number; playing: boolean; countIn: number; dt: number; }
interface ReadoutSnap { measure: number; beat: number; syll: string; countIn: number; playing: boolean; total: number; groups: number; }
const IDLE_SNAP: ReadoutSnap = { measure: 0, beat: 0, syll: "–", countIn: 0, playing: false, total: 1, groups: 4 };

class NexusClock {
  private frameSubs = new Set<(f: FrameInfo) => void>();
  private stateSubs = new Set<() => void>();
  private snap: ReadoutSnap = IDLE_SNAP;
  onFrame = (cb: (f: FrameInfo) => void) => { this.frameSubs.add(cb); return () => { this.frameSubs.delete(cb); }; };
  emitFrame = (f: FrameInfo) => { this.frameSubs.forEach(cb => { try { cb(f); } catch {} }); };
  subscribe = (cb: () => void) => { this.stateSubs.add(cb); return () => { this.stateSubs.delete(cb); }; };
  getSnapshot = () => this.snap;
  publish = (n: ReadoutSnap) => {
    const s = this.snap;
    if (s.measure === n.measure && s.beat === n.beat && s.syll === n.syll && s.countIn === n.countIn && s.playing === n.playing && s.total === n.total && s.groups === n.groups) return;
    this.snap = n;
    this.stateSubs.forEach(cb => cb());
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// ICONOS DE FIGURAS MUSICALES (SVG)
// ═══════════════════════════════════════════════════════════════════════════
const FigureIcon = ({ figure, size = 20, color = "currentColor", dotted = false }: { figure: Figure; size?: number; color?: string; dotted?: boolean }) => {
  const p = { width: size, height: size, viewBox: "0 0 24 24" };
  if (figure === "whole") return (<svg {...p}><ellipse cx="10" cy="14" rx="6.5" ry="4.3" fill="none" stroke={color} strokeWidth="2.4" />{dotted && <circle cx="20.5" cy="14" r="1.7" fill={color} />}</svg>);
  const head = (filled: boolean) => (<ellipse cx="8.5" cy="18" rx="4.6" ry="3.3" transform="rotate(-20 8.5 18)" fill={filled ? color : "none"} stroke={color} strokeWidth={filled ? 0 : 1.8} />);
  const stem = <rect x="12.2" y="2.5" width="1.6" height="15.5" fill={color} />;
  const dot = dotted ? <circle cx="21.5" cy="18.5" r="1.7" fill={color} /> : null;
  if (figure === "half") return <svg {...p}>{head(false)}{stem}{dot}</svg>;
  if (figure === "quarter") return <svg {...p}>{head(true)}{stem}{dot}</svg>;
  const flags = FIGURE_ORDER.indexOf(figure) - 2;
  const gap = flags === 4 ? 3.2 : flags === 3 ? 3.6 : 4.4;
  return (<svg {...p}>{head(true)}{stem}{Array.from({ length: flags }).map((_, i) => { const y = 2.5 + i * gap; return (<path key={i} d={`M13.8 ${y} C 14.6 ${y + 3}, 20 ${y + 4}, 18.2 ${y + 9}`} stroke={color} strokeWidth="1.9" fill="none" strokeLinecap="round" />); })}{dot}</svg>);
};
const SilenceGlyph = ({ figure, color, dotted }: { figure: Figure; color: string; dotted: boolean }) => {
  const dot = dotted ? <circle cx="20.5" cy="12" r="1.7" fill={color} /> : null;
  if (figure === "whole") return <><line x1="3" y1="9" x2="21" y2="9" stroke={color} strokeWidth="1.5" /><rect x="7" y="9" width="10" height="5" fill={color} />{dot}</>;
  if (figure === "half") return <><line x1="3" y1="15" x2="21" y2="15" stroke={color} strokeWidth="1.5" /><rect x="7" y="10" width="10" height="5" fill={color} />{dot}</>;
  if (figure === "quarter") return <><path d="M9 3 L14 9 L10 13 L14 17 Q 10 17 10 21" stroke={color} strokeWidth="2" fill="none" strokeLinejoin="round" strokeLinecap="round" />{dot}</>;
  const flags = FIGURE_ORDER.indexOf(figure) - 2;
  const stemX = (y: number) => 15 - ((y - 3) * 5) / 18;
  return (<><line x1="15" y1="3" x2="10" y2="21" stroke={color} strokeWidth="1.6" strokeLinecap="round" />{Array.from({ length: flags }).map((_, i) => { const cy = 6 + i * 5; const sx = stemX(cy); return (<g key={i}><circle cx={sx - 4} cy={cy} r="2" fill={color} /><path d={`M${sx - 4} ${cy} Q ${sx - 1.5} ${cy + 0.5} ${sx} ${cy - 2}`} stroke={color} strokeWidth="1.4" fill="none" /></g>); })}{dot}</>);
};
const SilenceIcon = ({ figure, size = 20, color = "currentColor", dotted = false }: { figure: Figure; size?: number; color?: string; dotted?: boolean }) => (
  <svg width={size} height={size} viewBox="0 0 24 24"><SilenceGlyph figure={figure} color={color} dotted={dotted} /></svg>
);

// ═══════════════════════════════════════════════════════════════════════════
// MOTOR DE NOTACIÓN RÍTMICA (intacto)
// ═══════════════════════════════════════════════════════════════════════════
interface Candidate { figure: Figure; dotted: boolean; steps: number }
interface Meter { beats: number; division: number; effIdx: number; unitSteps: number; beatSteps: number; measureSteps: number; groups: number; compound: boolean; weights: number[]; candidates: Candidate[]; }
interface NotationElement { type: "note" | "rest"; figure: Figure; dotted: boolean; tied: boolean; measureRest: boolean; startStep: number; endStep: number; onsetStep: number; }

function makeMeter(beats: number, division: number, effIdx: number): Meter {
  const stepsPerWhole = Math.pow(2, effIdx);
  const unitSteps = stepsPerWhole / division;
  const measureSteps = unitSteps * beats;
  const compound = division >= 8 && beats >= 6 && beats % 3 === 0;
  const beatSteps = compound ? unitSteps * 3 : unitSteps;
  const groups = measureSteps / beatSteps;
  const weights: number[] = new Array(measureSteps + 1).fill(0);
  for (let pos = 0; pos <= measureSteps; pos++) {
    if (pos === 0 || pos === measureSteps) { weights[pos] = 100; continue; }
    if (pos % beatSteps === 0) { weights[pos] = groups >= 4 && groups % 2 === 0 && pos === measureSteps / 2 ? 90 : 80; continue; }
    const r = pos % beatSteps;
    if (compound && r % unitSteps === 0) weights[pos] = 30 - r / unitSteps;
    else { const pow2 = r & -r; weights[pos] = 10 + Math.log2(pow2); }
  }
  const candidates: Candidate[] = [];
  for (let k = 0; k <= effIdx; k++) {
    const d = figureSteps(FIGURE_ORDER[k], false, effIdx);
    candidates.push({ figure: FIGURE_ORDER[k], dotted: false, steps: d });
    if (d >= 2) candidates.push({ figure: FIGURE_ORDER[k], dotted: true, steps: d * 1.5 });
  }
  return { beats, division, effIdx, unitSteps, beatSteps, measureSteps, groups, compound, weights, candidates };
}
function isValidNote(p: number, d: number, m: Meter): boolean {
  const b = m.beatSteps;
  const beatStart = Math.floor(p / b) * b;
  const dotted = !isPow2(d);
  const base = dotted ? (d * 2) / 3 : d;
  if (p + d <= beatStart + b) {
    const rel = p - beatStart;
    const parent = Math.min(base * 2, b);
    return Math.floor(rel / parent) === Math.floor((rel + d - 1) / parent) && rel % Math.max(1, base / 2) === 0;
  }
  if (p % b !== 0) return false;
  if (m.compound && d % b !== 0) return false;
  for (let t = p + 1; t < p + d; t++) if (m.weights[t] > m.weights[p]) return false;
  return true;
}
function isValidRest(p: number, d: number, m: Meter): boolean {
  const b = m.beatSteps, M = m.measureSteps;
  const dotted = !isPow2(d);
  const halfBar = m.groups >= 4 && m.groups % 2 === 0 ? M / 2 : 0;
  if (d > b) return d === halfBar && p % d === 0;
  if (!m.compound) {
    if (!dotted) return p % d === 0;
    const node = (d * 4) / 3;
    return node <= b && p % node === 0;
  }
  if (d === b) return p % b === 0;
  if (dotted) return false;
  if (d === 2 * m.unitSteps) return p % b === 0;
  if (d > m.unitSteps) return false;
  return p % d === 0;
}
function splitSpan(start: number, end: number, m: Meter, kind: "note" | "rest"): Candidate[] {
  const valid = kind === "note" ? isValidNote : isValidRest;
  const L = end - start;
  const cost: number[] = new Array(L + 1).fill(Infinity);
  const choice: (Candidate | null)[] = new Array(L + 1).fill(null);
  cost[L] = 0;
  for (let i = L - 1; i >= 0; i--) {
    const p = start + i;
    for (const c of m.candidates) {
      const next = i + c.steps;
      if (next > L || cost[next] === Infinity) continue;
      if (!valid(p, c.steps, m)) continue;
      const v = 1000 + (c.dotted ? 20 : 0) + (100 - m.weights[p]) * 0.5 + cost[next];
      if (v < cost[i]) { cost[i] = v; choice[i] = c; }
    }
  }
  const result: Candidate[] = [];
  let i = 0;
  while (i < L) { const c = choice[i] ?? { figure: FIGURE_ORDER[m.effIdx], dotted: false, steps: 1 }; result.push(c); i += c.steps; }
  return result;
}
function patternToNotation(rawSteps: boolean[], m: Meter, measures: number): NotationElement[] {
  const total = m.measureSteps * measures;
  const steps = Array.from({ length: total }, (_, i) => !!rawSteps[i]);
  const out: NotationElement[] = [];
  for (let ms = 0; ms < measures; ms++) {
    const off = ms * m.measureSteps;
    const onsets: number[] = [];
    for (let i = 0; i < m.measureSteps; i++) if (steps[off + i]) onsets.push(i);
    const pushRests = (from: number, to: number) => {
      if (to <= from) return;
      if (from === 0 && to === m.measureSteps) { out.push({ type: "rest", figure: "whole", dotted: false, tied: false, measureRest: true, startStep: off, endStep: off + to, onsetStep: off }); return; }
      let pos = from;
      for (const c of splitSpan(from, to, m, "rest")) { out.push({ type: "rest", figure: c.figure, dotted: c.dotted, tied: false, measureRest: false, startStep: off + pos, endStep: off + pos + c.steps, onsetStep: off + pos }); pos += c.steps; }
    };
    const pushNote = (from: number, to: number) => {
      let pos = from;
      splitSpan(from, to, m, "note").forEach((c, idx) => { out.push({ type: "note", figure: c.figure, dotted: c.dotted, tied: idx > 0, measureRest: false, startStep: off + pos, endStep: off + pos + c.steps, onsetStep: off + from }); pos += c.steps; });
    };
    if (onsets.length === 0) { pushRests(0, m.measureSteps); continue; }
    pushRests(0, onsets[0]);
    onsets.forEach((o, idx) => { const nextOnset = idx + 1 < onsets.length ? onsets[idx + 1] : m.measureSteps; pushNote(o, nextOnset); });
  }
  return out;
}
function countLabel(inMeasure: number, m: Meter): string {
  if (m.compound) {
    const b = m.beatSteps, u = m.unitSteps;
    const r = inMeasure % b;
    if (r === 0) return String(Math.floor(inMeasure / b) + 1);
    if (r === u) return "la";
    if (r === 2 * u) return "li";
    const frac = r / b;
    if (Math.abs(frac - 0.5) < 1e-6) return "y";
    return "·";
  }
  const u = m.unitSteps;
  const r = inMeasure % u;
  if (r === 0) return String(Math.floor(inMeasure / u) + 1);
  const frac = r / u;
  if (Math.abs(frac - 0.5) < 1e-6) return "y";
  if (Math.abs(frac - 0.25) < 1e-6) return "e";
  if (Math.abs(frac - 0.75) < 1e-6) return "a";
  if (Math.abs(frac - 0.125) < 1e-6) return "ti";
  if (Math.abs(frac - 0.375) < 1e-6) return "ka";
  if (Math.abs(frac - 0.625) < 1e-6) return "da";
  if (Math.abs(frac - 0.875) < 1e-6) return "mi";
  return "·";
}

// ═══════════════════════════════════════════════════════════════════════════
// GENERADOR DE MIDI (intacto)
// ═══════════════════════════════════════════════════════════════════════════
const MIDI_PPQ = 480;
const MIDI_GAP = 6;
const MIDI_CHANNEL = 9;
interface MidiOptions { mode?: "performance" | "notation"; gate?: number; respectMuteSolo?: boolean; markers?: boolean; }
interface MidiEvent { tick: number; order: number; data: number[] }
function writeVarLen(value: number): number[] {
  const bytes: number[] = [];
  let v = Math.max(0, Math.round(value));
  bytes.unshift(v & 0x7f);
  v >>= 7;
  while (v > 0) { bytes.unshift((v & 0x7f) | 0x80); v >>= 7; }
  return bytes;
}
function pushBytes(dst: number[], src: number[]): void { for (let i = 0; i < src.length; i++) dst.push(src[i]); }
function midiMeta(type: number, text: string): number[] {
  const chars: number[] = [];
  for (const ch of text) { const c = ch.codePointAt(0) ?? 63; chars.push(c < 256 ? c : 63); }
  return [0xff, type, ...writeVarLen(chars.length), ...chars];
}
function durationToTicks(duration: string, ppq: number): number {
  const quarters: Record<string, number> = { "1n": 4, "2n": 2, "4n": 1, "8n": 0.5, "16n": 0.25, "32n": 0.125, "64n": 0.0625 };
  return Math.max(1, Math.round((quarters[duration] ?? 0.25) * ppq));
}
function trackVelocity(track: Track): number {
  const inst = INSTRUMENTS[track.type];
  const gain = Math.pow(10, track.volume / 20);
  return Math.max(1, Math.min(127, Math.round((inst.velocity ?? 0.8) * gain * 127)));
}
function renderMidiTrack(events: MidiEvent[]): number[] {
  events.sort((a, b) => a.tick - b.tick || a.order - b.order);
  const out: number[] = [];
  let last = 0;
  for (const ev of events) { pushBytes(out, writeVarLen(ev.tick - last)); pushBytes(out, ev.data); last = ev.tick; }
  pushBytes(out, writeVarLen(0));
  pushBytes(out, [0xff, 0x2f, 0x00]);
  return out;
}
function generateMidi(tracks: Track[], meter: Meter, measures: number, bpm: number, scope: "part" | "score", trackId?: string, opts: MidiOptions = {}): Blob {
  const { mode = "performance", gate = 0.9, respectMuteSolo = true, markers = true } = opts;
  const PPQ = MIDI_PPQ;
  const stepsPerQuarter = Math.pow(2, meter.effIdx) / 4;
  const ticksPerStep = PPQ / stepsPerQuarter;
  const totalSteps = meter.measureSteps * measures;
  const totalTicks = Math.round(totalSteps * ticksPerStep);
  let list = scope === "part" && trackId ? tracks.filter(t => t.id === trackId) : [...tracks];
  if (scope === "score" && respectMuteSolo) {
    const anySolo = list.some(t => t.solo);
    const audible = list.filter(t => (anySolo ? t.solo : !t.muted));
    if (audible.length > 0) list = audible;
  }
  const conductor: MidiEvent[] = [];
  const mpb = Math.round(60000000 / Math.max(1, bpm));
  conductor.push({ tick: 0, order: 0, data: [0xff, 0x51, 0x03, (mpb >> 16) & 255, (mpb >> 8) & 255, mpb & 255] });
  const clocks = Math.max(1, Math.round((24 * meter.beatSteps) / stepsPerQuarter));
  conductor.push({ tick: 0, order: 1, data: [0xff, 0x58, 0x04, meter.beats, Math.round(Math.log2(meter.division)), clocks, 8] });
  conductor.push({ tick: 0, order: 2, data: midiMeta(0x03, APP_NAME) });
  conductor.push({ tick: 0, order: 3, data: midiMeta(0x01, `1 paso = ${FIGURE_NAMES[FIGURE_ORDER[meter.effIdx]]} · cuantizar a 1/${Math.pow(2, meter.effIdx)}`) });
  if (markers) for (let m = 0; m < measures; m++) conductor.push({ tick: Math.round(m * meter.measureSteps * ticksPerStep), order: 4, data: midiMeta(0x06, `Compás ${m + 1}`) });
  const chunks: number[][] = [renderMidiTrack(conductor)];
  for (const track of list) {
    const inst = INSTRUMENTS[track.type];
    const note = inst.midiNote;
    const vel = trackVelocity(track);
    const events: MidiEvent[] = [
      { tick: 0, order: 0, data: midiMeta(0x03, track.label) },
      { tick: 0, order: 1, data: [0xc0 | MIDI_CHANNEL, 0x00] },
    ];
    const hits: { start: number; nominal: number }[] = [];
    if (mode === "notation") {
      const notation = patternToNotation(track.steps, meter, measures);
      let i = 0;
      while (i < notation.length) {
        const el = notation[i];
        if (el.type === "rest") { i++; continue; }
        let end = el.endStep, j = i + 1;
        while (j < notation.length && notation[j].type === "note" && notation[j].onsetStep === el.onsetStep) { end = notation[j].endStep; j++; }
        hits.push({ start: Math.round(el.startStep * ticksPerStep), nominal: Math.round((end - el.startStep) * ticksPerStep) });
        i = j;
      }
    } else {
      const nominal = durationToTicks(inst.duration, PPQ);
      for (let s = 0; s < totalSteps; s++) if (track.steps[s]) hits.push({ start: Math.round(s * ticksPerStep), nominal });
    }
    hits.forEach((h, k) => {
      const next = k + 1 < hits.length ? hits[k + 1].start : totalTicks;
      const room = Math.max(1, next - h.start - MIDI_GAP);
      const len = Math.max(1, Math.min(h.nominal, Math.round(room * gate)));
      events.push({ tick: h.start, order: 3, data: [0x90 | MIDI_CHANNEL, note, vel] });
      events.push({ tick: h.start + len, order: 2, data: [0x80 | MIDI_CHANNEL, note, 0] });
    });
    chunks.push(renderMidiTrack(events));
  }
  const data: number[] = [];
  pushBytes(data, [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, (chunks.length >> 8) & 255, chunks.length & 255, (PPQ >> 8) & 255, PPQ & 255]);
  for (const chunk of chunks) {
    pushBytes(data, [0x4d, 0x54, 0x72, 0x6b, (chunk.length >>> 24) & 255, (chunk.length >>> 16) & 255, (chunk.length >>> 8) & 255, chunk.length & 255]);
    pushBytes(data, chunk);
  }
  return new Blob([new Uint8Array(data)], { type: "audio/midi" });
}

// ═══════════════════════════════════════════════════════════════════════════
// GENERADOR DE MUSICXML (intacto)
// ═══════════════════════════════════════════════════════════════════════════
function figureToMusicXMLType(figure: Figure): string {
  const map: Record<Figure, string> = { whole: "whole", half: "half", quarter: "quarter", eighth: "eighth", sixteenth: "16th", thirtysecond: "32nd", sixtyfourth: "64th" };
  return map[figure];
}
function generateMusicXML(tracks: Track[], meter: Meter, measures: number, bpm: number, scope: "part" | "score", trackId?: string): Blob {
  const tracksToExport = scope === "part" && trackId ? tracks.filter(t => t.id === trackId) : tracks;
  const divisions = Math.pow(2, meter.effIdx);
  const stepsPerQuarter = Math.pow(2, meter.effIdx) / 4;
  const perStep = divisions / stepsPerQuarter;
  const notations = tracksToExport.map(t => patternToNotation(t.steps, meter, measures));
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  let xml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="3.1">
<work><work-title>${esc(APP_NAME)}</work-title></work>
<identification>
<creator type="composer">${esc(AUTHOR)}</creator>
<encoding><software>${esc(APP_NAME)}</software><encoding-date>${new Date().toISOString().split("T")[0]}</encoding-date></encoding>
</identification>
<part-list>`;
  tracksToExport.forEach((track, idx) => { xml += `<score-part id="P${idx + 1}"><part-name>${esc(track.label)}</part-name></score-part>`; });
  xml += `</part-list>`;
  tracksToExport.forEach((track, partIdx) => {
    const notation = notations[partIdx];
    const xHead = X_HEADS.has(track.type);
    xml += `<part id="P${partIdx + 1}">`;
    let cursor = 0;
    for (let measure = 0; measure < measures; measure++) {
      const measureEnd = (measure + 1) * meter.measureSteps;
      xml += `<measure number="${measure + 1}">`;
      if (measure === 0) {
        xml += `<attributes><divisions>${divisions}</divisions><key><fifths>0</fifths></key>`;
        xml += `<time><beats>${meter.beats}</beats><beat-type>${meter.division}</beat-type></time>`;
        xml += `<clef><sign>percussion</sign></clef></attributes>`;
        xml += `<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${bpm}</per-minute></metronome></direction-type><sound tempo="${bpm}"/></direction>`;
      }
      while (cursor < notation.length && notation[cursor].startStep < measureEnd) {
        const el = notation[cursor];
        const duration = Math.round((el.endStep - el.startStep) * perStep);
        const xmlType = figureToMusicXMLType(el.figure);
        if (el.type === "note") {
          const next = notation[cursor + 1];
          const tieStop = el.tied;
          const tieStart = !!next && next.type === "note" && next.tied && next.onsetStep === el.onsetStep;
          xml += `<note><unpitched><display-step>C</display-step><display-octave>4</display-octave></unpitched>`;
          xml += `<duration>${duration}</duration>`;
          if (tieStop) xml += `<tie type="stop"/>`;
          if (tieStart) xml += `<tie type="start"/>`;
          xml += `<type>${xmlType}</type>`;
          if (el.dotted) xml += `<dot/>`;
          if (xHead) xml += `<notehead>x</notehead>`;
          xml += `<stem>up</stem>`;
          if (tieStop || tieStart) {
            xml += `<notations>`;
            if (tieStop) xml += `<tied type="stop"/>`;
            if (tieStart) xml += `<tied type="start"/>`;
            xml += `</notations>`;
          }
          xml += `</note>`;
        } else {
          xml += `<note><rest${el.measureRest ? ' measure="yes"' : ""}/><duration>${duration}</duration><type>${xmlType}</type>`;
          if (el.dotted) xml += `<dot/>`;
          xml += `</note>`;
        }
        cursor++;
      }
      xml += `</measure>`;
    }
    xml += `</part>`;
  });
  xml += `</score-partwise>`;
  return new Blob([xml], { type: "application/xml" });
}

// ═══════════════════════════════════════════════════════════════════════════
// GENERADOR DE AUDIO WAV (intacto)
// ═══════════════════════════════════════════════════════════════════════════
async function generateAudio(tracks: Track[], meter: Meter, measures: number, bpm: number, scope: "part" | "score", trackId?: string): Promise<Blob> {
  const tracksToExport = scope === "part" && trackId ? tracks.filter(t => t.id === trackId) : tracks;
  const totalSteps = meter.measureSteps * measures;
  const safeBpm = Math.max(30, Math.min(260, bpm || 90));
  const stepsPerQuarter = Math.max(0.25, Math.pow(2, meter.effIdx) / 4);
  const stepDuration = (60 / safeBpm) / stepsPerQuarter;
  let totalDuration = totalSteps * stepDuration + 1.5;
  if (!isFinite(totalDuration) || totalDuration <= 0) totalDuration = 1;
  totalDuration = Math.max(0.5, Math.min(600, totalDuration));
  const rendered = await Tone.Offline(({ transport }) => {
    transport.bpm.value = safeBpm;
    tracksToExport.forEach(track => {
      const inst = INSTRUMENTS[track.type];
      let synth: any;
      switch (track.type) {
        case "kick": case "tom-high": case "tom-low":
          synth = new Tone.MembraneSynth({ pitchDecay: 0.05, octaves: 4, envelope: { attack: 0.001, decay: 0.4, sustain: 0.01, release: 1 }, volume: track.volume }).toDestination(); break;
        case "snare": case "clap":
          synth = new Tone.NoiseSynth({ noise: { type: track.type === "clap" ? "pink" : "white" }, envelope: { attack: 0.001, decay: track.type === "clap" ? 0.15 : 0.1, sustain: 0, release: 0.1 }, volume: track.volume }).toDestination(); break;
        case "hihat-closed": case "hihat-open":
          synth = new Tone.NoiseSynth({ noise: { type: "white" }, envelope: { attack: 0.001, decay: track.type === "hihat-open" ? 0.3 : 0.05, sustain: 0, release: 0.1 }, volume: track.volume }).toDestination(); break;
        case "clave": case "cowbell": case "rimshot":
          synth = new Tone.Synth({ oscillator: { type: track.type === "clave" ? "sine" : "square" }, envelope: { attack: 0.001, decay: 0.05, sustain: 0, release: 0.05 }, volume: track.volume }).toDestination(); break;
        default: synth = new Tone.MembraneSynth({ volume: track.volume }).toDestination();
      }
      const isNoise = track.type === "snare" || track.type === "clap" || track.type.includes("hihat");
      const velocity = inst.velocity ?? 1;
      for (let step = 0; step < totalSteps; step++) {
        if (!track.steps[step]) continue;
        const noteTime = step * stepDuration;
        if (isNoise) synth.triggerAttackRelease(inst.duration, noteTime, velocity);
        else synth.triggerAttackRelease(inst.note || "C2", inst.duration, noteTime, velocity);
      }
    });
  }, totalDuration);
  const buffer = rendered.get();
  if (!buffer) throw new Error("El render offline no devolvió audio");
  return new Blob([bufferToWav(buffer)], { type: "audio/wav" });
}
function bufferToWav(buffer: AudioBuffer): ArrayBuffer {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const bitDepth = 16;
  const bytesPerSample = bitDepth / 8;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = buffer.length * blockAlign;
  const totalSize = 44 + dataSize;
  const arrayBuffer = new ArrayBuffer(totalSize);
  const view = new DataView(arrayBuffer);
  writeString(view, 0, "RIFF");
  view.setUint32(4, totalSize - 8, true);
  writeString(view, 8, "WAVE");
  writeString(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);
  writeString(view, 36, "data");
  view.setUint32(40, dataSize, true);
  const channels: Float32Array[] = [];
  for (let i = 0; i < numChannels; i++) channels.push(buffer.getChannelData(i));
  let offset = 44;
  for (let i = 0; i < buffer.length; i++) {
    for (let channel = 0; channel < numChannels; channel++) {
      const sample = Math.max(-1, Math.min(1, channels[channel][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return arrayBuffer;
}
function writeString(view: DataView, offset: number, string: string): void {
  for (let i = 0; i < string.length; i++) view.setUint8(offset + i, string.charCodeAt(i));
}

// ═══════════════════════════════════════════════════════════════════════════
// GEOMETRÍA DE GRABADO (intacta)
// ═══════════════════════════════════════════════════════════════════════════
const SC = { SYS_H: 152, STAFF_Y: 86, STEM_TOP: 38, BEAM_Y: 36.5, BEAM_H: 4, BEAM_GAP: 6.5, COUNT_Y: 124, NUM_Y: 18, PAD_R: 10, LEFT_FIRST: 66, LEFT_REST: 42, INSET: 9, PLAY_TOP: 28, PLAY_H: 104 };
const FS = { GAP: 104, TOP: 18, LABEL_W: 96 };
const fullSystemHeight = (n: number) => FS.TOP + SC.SYS_H + Math.max(0, n - 1) * FS.GAP;
interface ScoreSlot { el: NotationElement; idx: number; x: number; w: number; headX: number; flags: number }
interface ScoreBeam { x1: number; x2: number; y: number }
interface ScoreMeasure { idx: number; x: number; w: number; slots: ScoreSlot[]; beams: ScoreBeam[]; flags: { x: number; n: number }[] }
interface ScoreSystem { start: number; count: number; left: number; width: number; measures: ScoreMeasure[] }
interface ScoreLayout { systems: ScoreSystem[]; mps: number }
interface FullSystem { start: number; count: number; left: number; width: number; measures: { idx: number; x: number; w: number }[]; staves: { measures: ScoreMeasure[] }[] }
interface FullLayout { systems: FullSystem[]; mps: number }
type ElemRef = { el: NotationElement; idx: number };

function measureElementLists(notation: NotationElement[], m: Meter, measures: number): ElemRef[][] {
  const per: ElemRef[][] = [];
  let p = 0;
  for (let mm = 0; mm < measures; mm++) {
    const end = (mm + 1) * m.measureSteps;
    const arr: ElemRef[] = [];
    while (p < notation.length && notation[p].startStep < end) { arr.push({ el: notation[p], idx: p }); p++; }
    per.push(arr);
  }
  return per;
}
function layoutMeasure(arr: ElemRef[], mi: number, mx: number, mw: number, minEl: number, m: Meter): ScoreMeasure {
  const nat = (d: number) => Math.max(minEl, 12 + 13 * Math.sqrt(d));
  const avail = mw - 8;
  const nats = arr.map(a => nat(a.el.endStep - a.el.startStep));
  const tot = nats.reduce((a, b) => a + b, 0) || 1;
  let ws = nats.map(n => Math.max(minEl, (n * avail) / tot));
  if (ws.reduce((a, b) => a + b, 0) > avail + 0.5) ws = arr.map(() => avail / Math.max(1, arr.length));
  let cur = mx + 4;
  const slots: ScoreSlot[] = [];
  arr.forEach((a, i) => {
    const w = ws[i];
    const headX = a.el.measureRest ? mx + mw / 2 : cur + SC.INSET;
    const flags = a.el.type === "note" ? Math.max(0, FIGURE_ORDER.indexOf(a.el.figure) - 2) : 0;
    slots.push({ el: a.el, idx: a.idx, x: cur, w, headX, flags });
    cur += w;
  });
  const beams: ScoreBeam[] = [];
  const flagsL: { x: number; n: number }[] = [];
  let g: ScoreSlot[] = [];
  const flush = () => {
    if (!g.length) return;
    if (g.length === 1) flagsL.push({ x: g[0].headX + 4.6, n: g[0].flags });
    else {
      for (let lv = 1; lv <= 4; lv++) {
        let run: ScoreSlot[] = [];
        const flushRun = () => {
          if (!run.length) return;
          const y = SC.BEAM_Y + (lv - 1) * SC.BEAM_GAP;
          if (run.length >= 2) beams.push({ x1: run[0].headX + 4.6, x2: run[run.length - 1].headX + 4.6, y });
          else { const sx = run[0].headX + 4.6; const last = run[0] === g[g.length - 1]; beams.push(last ? { x1: sx - 7, x2: sx, y } : { x1: sx, x2: sx + 7, y }); }
          run = [];
        };
        for (const sl of g) { if (sl.flags >= lv) run.push(sl); else flushRun(); }
        flushRun();
      }
    }
    g = [];
  };
  for (const sl of slots) {
    const e = sl.el;
    const ok = e.type === "note" && sl.flags > 0;
    if (ok && g.length) {
      const prev = g[g.length - 1].el;
      if (prev.endStep !== e.startStep || Math.floor(prev.startStep / m.beatSteps) !== Math.floor(e.startStep / m.beatSteps)) flush();
    }
    if (ok) g.push(sl); else flush();
  }
  flush();
  return { idx: mi, x: mx, w: mw, slots, beams, flags: flagsL };
}
function buildScoreLayout(notation: NotationElement[], m: Meter, measures: number, width: number): ScoreLayout {
  const minEl = width < 400 ? 16 : width < 640 ? 19 : 22;
  const per = measureElementLists(notation, m, measures);
  const minWs = per.map(a => a.length * minEl + 16);
  const globalMin = Math.max(...minWs, 80);
  let mps = 1;
  for (const c of [4, 2, 1]) { if (c <= measures && SC.LEFT_FIRST + c * globalMin + SC.PAD_R <= width) { mps = c; break; } }
  const systems: ScoreSystem[] = [];
  for (let s = 0; s < measures; s += mps) {
    const count = Math.min(mps, measures - s);
    const left = s === 0 ? SC.LEFT_FIRST : SC.LEFT_REST;
    const mw = Math.max((width - left - SC.PAD_R) / count, Math.max(...minWs.slice(s, s + count)));
    const sysW = left + count * mw + SC.PAD_R;
    const measuresL: ScoreMeasure[] = [];
    for (let k = 0; k < count; k++) measuresL.push(layoutMeasure(per[s + k], s + k, left + k * mw, mw, minEl, m));
    systems.push({ start: s, count, left, width: sysW, measures: measuresL });
  }
  return { systems, mps };
}
function buildFullScoreLayout(notations: NotationElement[][], m: Meter, measures: number, width: number): FullLayout {
  const minEl = width < 380 ? 15 : width < 620 ? 18 : 21;
  const pers = notations.map(n => measureElementLists(n, m, measures));
  const minWs: number[] = [];
  for (let mm = 0; mm < measures; mm++) minWs.push(Math.max(80, ...pers.map(p => (p[mm]?.length ?? 0) * minEl + 16)));
  const globalMin = Math.max(...minWs, 80);
  let mps = 1;
  for (const c of [4, 2, 1]) { if (c <= measures && SC.LEFT_FIRST + c * globalMin + SC.PAD_R <= width) { mps = c; break; } }
  const systems: FullSystem[] = [];
  for (let s = 0; s < measures; s += mps) {
    const count = Math.min(mps, measures - s);
    const left = s === 0 ? SC.LEFT_FIRST : SC.LEFT_REST;
    const mw = Math.max((width - left - SC.PAD_R) / count, Math.max(...minWs.slice(s, s + count)));
    const sysW = left + count * mw + SC.PAD_R;
    const measuresMeta = Array.from({ length: count }, (_, k) => ({ idx: s + k, x: left + k * mw, w: mw }));
    const staves = pers.map(per => ({ measures: Array.from({ length: count }, (_, k) => layoutMeasure(per[s + k] ?? [], s + k, left + k * mw, mw, minEl, m)) }));
    systems.push({ start: s, count, left, width: sysW, measures: measuresMeta, staves });
  }
  return { systems, mps };
}

// ═══════════════════════════════════════════════════════════════════════════
// GENERADOR DE PDF VECTORIAL (intacto)
// ═══════════════════════════════════════════════════════════════════════════
const PDF_INK = "#18181b"; const PDF_MUTED = "#6b7280"; const PDF_FAINT = "#a1a1aa"; const PDF_VIOLET = "#6d28d9"; const PDF_LOOPFILL = "#f3eeff"; const PDF_RULE = "#d4d4d8";
function pdfColor(hex: string, stroke: boolean): string { const n = parseInt(hex.slice(1), 16); const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255; return `${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} ${stroke ? "RG" : "rg"}`; }
function pdfEsc(s: string): string { let out = ""; for (const ch of s) { const c = ch.charCodeAt(0); if (ch === "(" || ch === ")" || ch === "\\") out += "\\" + ch; else if (c < 256) out += ch; else out += "-"; } return out; }
const HELV_NARROW: Record<string, number> = { " ": 0.278, "i": 0.222, "l": 0.222, "j": 0.222, "t": 0.278, "f": 0.278, "r": 0.333, "m": 0.833, "w": 0.722, "I": 0.278, "L": 0.556, "M": 0.833, "W": 0.944, ".": 0.278, ",": 0.278, ":": 0.278, "·": 0.278, "-": 0.333, "/": 0.278, "=": 0.584, "(": 0.333, ")": 0.333 };
function pdfTextWidth(s: string, size: number, font: string): number { const times = font === "F3" || font === "F4"; let w = 0; for (const ch of s) { if (!times && HELV_NARROW[ch] !== undefined) w += HELV_NARROW[ch]; else if (/[0-9]/.test(ch)) w += times ? 0.5 : 0.556; else if (/[A-ZÁÉÍÓÚÑÜ]/.test(ch)) w += times ? 0.68 : 0.68; else if (/[a-záéíóúñü]/.test(ch)) w += times ? 0.48 : 0.556; else w += 0.3; } return w * size; }
class PdfPen {
  ops: string[] = [];
  constructor(private ox: number, private oy: number, private s: number) {}
  private X(v: number) { return (this.ox + v * this.s).toFixed(2); }
  private Y(v: number) { return (this.oy - v * this.s).toFixed(2); }
  line(x1: number, y1: number, x2: number, y2: number, w: number, color: string) { this.ops.push(`${pdfColor(color, true)} ${(w * this.s).toFixed(2)} w 1 J 1 j ${this.X(x1)} ${this.Y(y1)} m ${this.X(x2)} ${this.Y(y2)} l S`); }
  rect(x: number, y: number, w: number, h: number, color: string) { this.ops.push(`${pdfColor(color, false)} ${this.X(x)} ${this.Y(y + h)} ${(w * this.s).toFixed(2)} ${(h * this.s).toFixed(2)} re f`); }
  curve(p0: number[], c1: number[], c2: number[], p1: number[], w: number, color: string) { this.ops.push(`${pdfColor(color, true)} ${(w * this.s).toFixed(2)} w 1 J 1 j ${this.X(p0[0])} ${this.Y(p0[1])} m ${this.X(c1[0])} ${this.Y(c1[1])} ${this.X(c2[0])} ${this.Y(c2[1])} ${this.X(p1[0])} ${this.Y(p1[1])} c S`); }
  quad(x0: number, y0: number, qx: number, qy: number, x1: number, y1: number, w: number, color: string) { this.curve([x0, y0], [x0 + (2 / 3) * (qx - x0), y0 + (2 / 3) * (qy - y0)], [x1 + (2 / 3) * (qx - x1), y1 + (2 / 3) * (qy - y1)], [x1, y1], w, color); }
  ellipse(cx: number, cy: number, rx: number, ry: number, rot: number, filled: boolean, color: string, lw: number) {
    const k = 0.5522847498; const a = (rot * Math.PI) / 180, co = Math.cos(a), si = Math.sin(a);
    const P = (dx: number, dy: number) => [cx + dx * co - dy * si, cy + dx * si + dy * co];
    const p0 = P(rx, 0), p1 = P(0, ry), p2 = P(-rx, 0), p3 = P(0, -ry);
    const segs = [[P(rx, k * ry), P(k * rx, ry), p1], [P(-k * rx, ry), P(-rx, k * ry), p2], [P(-rx, -k * ry), P(-k * rx, -ry), p3], [P(k * rx, -ry), P(rx, -k * ry), p0]];
    let d = `${this.X(p0[0])} ${this.Y(p0[1])} m`;
    for (const s of segs) d += ` ${this.X(s[0][0])} ${this.Y(s[0][1])} ${this.X(s[1][0])} ${this.Y(s[1][1])} ${this.X(s[2][0])} ${this.Y(s[2][1])} c`;
    d += " h";
    this.ops.push(filled ? `${pdfColor(color, false)} ${d} f` : `${pdfColor(color, true)} ${(lw * this.s).toFixed(2)} w ${d} S`);
  }
  circle(cx: number, cy: number, r: number, color: string) { this.ellipse(cx, cy, r, r, 0, true, color, 0); }
  text(s: string, x: number, y: number, size: number, font: string, color: string, align: "left" | "center" | "right" = "left") {
    const fs = size * this.s; const w = pdfTextWidth(s, fs, font);
    const tx = align === "center" ? this.ox + x * this.s - w / 2 : align === "right" ? this.ox + x * this.s - w : this.ox + x * this.s;
    this.ops.push(`BT ${pdfColor(color, false)} /${font} ${fs.toFixed(2)} Tf ${tx.toFixed(2)} ${this.Y(y)} Td (${pdfEsc(s)}) Tj ET`);
  }
}
interface PdfPage { w: number; h: number; ops: string[] }
interface PdfMeta { title: string; author: string; subject: string }
class PdfDoc {
  pages: PdfPage[] = []; ops: string[] = []; y: number; contLabel = "";
  constructor(public PW: number, public PH: number, public M: number) { this.y = M; }
  get contentW() { return this.PW - this.M * 2; }
  text(s: string, x: number, yTop: number, size: number, font: string, color: string, align: "left" | "center" | "right" = "left") { const w = pdfTextWidth(s, size, font); const tx = align === "center" ? this.M + (this.contentW - w) / 2 : align === "right" ? this.PW - this.M - w : x; this.ops.push(`BT ${pdfColor(color, false)} /${font} ${size.toFixed(2)} Tf ${tx.toFixed(2)} ${(this.PH - yTop).toFixed(2)} Td (${pdfEsc(s)}) Tj ET`); }
  rule(yTop: number, w: number, color: string, x1?: number, x2?: number) { this.ops.push(`${pdfColor(color, true)} ${w} w ${(x1 ?? this.M).toFixed(2)} ${(this.PH - yTop).toFixed(2)} m ${(x2 ?? this.PW - this.M).toFixed(2)} ${(this.PH - yTop).toFixed(2)} l S`); }
  newPage() { this.pages.push({ w: this.PW, h: this.PH, ops: this.ops }); this.ops = []; this.y = this.M + (this.contLabel ? 26 : 0); if (this.contLabel) this.text(`${this.contLabel} · continuación`, this.M, this.M + 12, 8.5, "F2", PDF_MUTED); }
  ensure(h: number) { if (this.y + h > this.PH - this.M - 26) this.newPage(); }
  tempoMark(x: number, yTop: number, bpm: number) { const pen = new PdfPen(x, this.PH - yTop, 1); pen.ellipse(5, 0, 4.4, 3.2, -18, true, PDF_INK, 0); pen.line(8.9, -2, 8.9, -17, 1.5, PDF_INK); pen.text(`= ${bpm}`, 14, 3.5, 11, "F2", PDF_INK); this.ops.push(...pen.ops); }
  add(pen: PdfPen) { this.ops.push(...pen.ops); }
  finish() { if (this.ops.length || this.pages.length === 0) this.pages.push({ w: this.PW, h: this.PH, ops: this.ops }); this.ops = []; }
}
function buildPdfBlob(pages: PdfPage[], meta: PdfMeta): Blob {
  const objs: string[] = []; const pageRefs: string[] = [];
  pages.forEach((_, i) => pageRefs.push(`${7 + i * 2} 0 R`));
  objs[0] = `<< /Type /Catalog /Pages 2 0 R >>`;
  objs[1] = `<< /Type /Pages /Kids [${pageRefs.join(" ")}] /Count ${pages.length} >>`;
  objs[2] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>`;
  objs[3] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>`;
  objs[4] = `<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>`;
  objs[5] = `<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold /Encoding /WinAnsiEncoding >>`;
  pages.forEach((pg, i) => {
    const pageNum = 7 + i * 2; const contentNum = pageNum + 1; const content = pg.ops.join("\n");
    objs[pageNum - 1] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pg.w.toFixed(2)} ${pg.h.toFixed(2)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R /F4 6 0 R >> >> /Contents ${contentNum} 0 R >>`;
    objs[contentNum - 1] = `<< /Length ${content.length} >>\nstream\n${content}\nendstream`;
  });
  const infoNum = objs.length + 1;
  objs.push(`<< /Title (${pdfEsc(meta.title)}) /Author (${pdfEsc(meta.author)}) /Subject (${pdfEsc(meta.subject)}) /Creator (${pdfEsc(APP_NAME)}) /Producer (${pdfEsc(APP_NAME)}) >>`);
  let pdf = "%PDF-1.4\n"; const offsets: number[] = [];
  objs.forEach((body, i) => { offsets[i] = pdf.length; pdf += `${i + 1} 0 obj\n${body}\nendobj\n`; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  offsets.forEach(o => { pdf += `${String(o).padStart(10, "0")} 00000 n \n`; });
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info ${infoNum} 0 R >>\nstartxref\n${xref}\n%%EOF`;
  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i) & 0xff;
  return new Blob([bytes], { type: "application/pdf" });
}
interface PdfStaffOpts { measures: ScoreMeasure[]; notation: NotationElement[]; posMap: Map<number, { si: number; headX: number }>; si: number; sysLeft: number; sysWidth: number; sysStart: number; sysCount: number; meter: Meter; timeSig: { beats: number; division: number }; xStyle: boolean; showTimeSig: boolean; showMeasureNumbers: boolean; showBarlines: boolean; isLastSystem: boolean; loopEnabled: boolean; loopStart: number; loopEnd: number; showLoopShade: boolean; }
function drawPdfStaff(pen: PdfPen, o: PdfStaffOpts) {
  const endX = o.sysWidth - SC.PAD_R;
  if (o.showLoopShade && o.loopEnabled) {
    const from = Math.max(o.loopStart - 1, o.sysStart); const to = Math.min(o.loopEnd, o.sysStart + o.sysCount);
    if (to > from) {
      const x1 = o.measures[from - o.sysStart].x; const last = o.measures[to - 1 - o.sysStart]; const x2 = last.x + last.w;
      pen.rect(x1, SC.PLAY_TOP - 8, x2 - x1, SC.PLAY_H + 16, PDF_LOOPFILL);
      pen.line(x1, SC.PLAY_TOP - 8, x2, SC.PLAY_TOP - 8, 1.6, PDF_VIOLET);
      pen.text("REPETIR", x1 + 3, SC.PLAY_TOP - 12, 7, "F2", PDF_VIOLET);
    }
  }
  pen.line(o.sysLeft, SC.STAFF_Y, endX, SC.STAFF_Y, 1.4, PDF_INK);
  pen.rect(12, SC.STAFF_Y - 11, 3.2, 22, PDF_INK); pen.rect(19, SC.STAFF_Y - 11, 3.2, 22, PDF_INK);
  if (o.showTimeSig) { pen.text(String(o.timeSig.beats), 46, SC.STAFF_Y - 2.5, 17, "F4", PDF_INK, "center"); pen.text(String(o.timeSig.division), 46, SC.STAFF_Y + 15.5, 17, "F4", PDF_INK, "center"); }
  for (const me of o.measures) {
    const inLoop = o.loopEnabled && me.idx + 1 >= o.loopStart && me.idx + 1 <= o.loopEnd;
    if (o.showMeasureNumbers) pen.text(String(me.idx + 1), me.x + 3, SC.NUM_Y, 10.5, "F2", inLoop ? PDF_VIOLET : PDF_FAINT);
    if (o.showBarlines) pen.line(me.x, SC.STAFF_Y - 13, me.x, SC.STAFF_Y + 13, 1.2, PDF_INK);
    for (const sl of me.slots) {
      const e = sl.el; const hx = sl.headX; const sx = hx + 4.6;
      const filled = e.figure !== "whole" && e.figure !== "half"; const hasStem = e.figure !== "whole";
      if (e.type === "note") {
        if (o.xStyle) {
          if (!filled) pen.ellipse(hx, SC.STAFF_Y, 7.2, 5.6, 0, false, PDF_INK, 1.6);
          pen.line(hx - 4.6, SC.STAFF_Y - 4.6, hx + 4.6, SC.STAFF_Y + 4.6, 2.6, PDF_INK);
          pen.line(hx - 4.6, SC.STAFF_Y + 4.6, hx + 4.6, SC.STAFF_Y - 4.6, 2.6, PDF_INK);
        } else pen.ellipse(hx, SC.STAFF_Y, e.figure === "whole" ? 6.8 : 5.4, e.figure === "whole" ? 4.6 : 3.9, -18, filled, PDF_INK, 1.8);
        if (hasStem) pen.line(sx, SC.STAFF_Y - 3, sx, SC.STEM_TOP, 1.6, PDF_INK);
        if (e.dotted) pen.circle(hx + 11.5, SC.STAFF_Y - 4.5, 1.8, PDF_INK);
      } else if (e.measureRest || e.figure === "whole") { pen.rect(hx - 8, SC.STAFF_Y, 16, 5, PDF_INK); if (e.dotted) pen.circle(hx + 12, SC.STAFF_Y + 2.5, 1.8, PDF_INK); }
      else if (e.figure === "half") { pen.rect(hx - 8, SC.STAFF_Y - 5, 16, 5, PDF_INK); if (e.dotted) pen.circle(hx + 12, SC.STAFF_Y - 2.5, 1.8, PDF_INK); }
      else {
        const gx = (u: number) => hx - 16.2 + 1.35 * u; const gy = (v: number) => SC.STAFF_Y - 16.2 + 1.35 * v;
        if (e.figure === "quarter") { pen.line(gx(9), gy(3), gx(14), gy(9), 2.7, PDF_INK); pen.line(gx(14), gy(9), gx(10), gy(13), 2.7, PDF_INK); pen.line(gx(10), gy(13), gx(14), gy(17), 2.7, PDF_INK); pen.quad(gx(14), gy(17), gx(10), gy(17), gx(10), gy(21), 2.7, PDF_INK); }
        else {
          pen.line(gx(15), gy(3), gx(10), gy(21), 2.16, PDF_INK);
          const nf = FIGURE_ORDER.indexOf(e.figure) - 2;
          for (let i = 0; i < nf; i++) { const cy = 6 + i * 5; const stx = 15 - ((cy - 3) * 5) / 18; pen.circle(gx(stx - 4), gy(cy), 2.7, PDF_INK); pen.quad(gx(stx - 4), gy(cy), gx(stx - 1.5), gy(cy + 0.5), gx(stx), gy(cy - 2), 1.89, PDF_INK); }
        }
        if (e.dotted) pen.circle(gx(20.5), gy(12), 2.3, PDF_INK);
      }
      if (!e.tied && !e.measureRest) pen.text(countLabel(e.startStep % o.meter.measureSteps, o.meter), hx, SC.COUNT_Y, 10.5, e.type === "note" ? "F2" : "F1", e.type === "note" ? PDF_MUTED : PDF_FAINT, "center");
    }
    for (const b of me.beams) pen.rect(b.x1, b.y, Math.max(1.5, b.x2 - b.x1), SC.BEAM_H, PDF_INK);
    for (const f of me.flags) for (let j = 0; j < f.n; j++) { const y = SC.STEM_TOP + j * SC.BEAM_GAP; pen.curve([f.x, y], [f.x + 1, y + 4], [f.x + 7.5, y + 5], [f.x + 5.5, y + 10.5], 2, PDF_INK); }
  }
  for (const me of o.measures) for (const sl of me.slots) {
    const e = sl.el;
    if (e.type === "note" && e.tied) {
      const prev = o.posMap.get(sl.idx - 1);
      if (prev) { if (prev.si === o.si) pen.quad(prev.headX + 7, SC.STAFF_Y + 9, (prev.headX + sl.headX) / 2, SC.STAFF_Y + 21, sl.headX - 7, SC.STAFF_Y + 9, 1.6, PDF_INK); else pen.quad(o.sysLeft, SC.STAFF_Y + 15, (o.sysLeft + sl.headX) / 2, SC.STAFF_Y + 21, sl.headX - 7, SC.STAFF_Y + 9, 1.6, PDF_INK); }
    }
    const next = o.notation[sl.idx + 1];
    if (e.type === "note" && next?.tied) { const np = o.posMap.get(sl.idx + 1); if (np && np.si !== o.si) pen.quad(sl.headX + 7, SC.STAFF_Y + 9, (sl.headX + endX) / 2, SC.STAFF_Y + 21, endX, SC.STAFF_Y + 15, 1.6, PDF_INK); }
  }
  if (o.showBarlines) { if (o.isLastSystem) { pen.line(endX - 7, SC.STAFF_Y - 13, endX - 7, SC.STAFF_Y + 13, 1.2, PDF_INK); pen.rect(endX - 3.5, SC.STAFF_Y - 13, 3.5, 26, PDF_INK); } else pen.line(endX, SC.STAFF_Y - 13, endX, SC.STAFF_Y + 13, 1.2, PDF_INK); }
}

// ═══════════════════════════════════════════════════════════════════════════
// ICONOS DE INTERFAZ
// ═══════════════════════════════════════════════════════════════════════════
const MetronomeIcon = ({ size = 18 }: { size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d="M9 3h6l3 18H6L9 3z" /><path d="M12 14L17 6" /><circle cx="12" cy="14" r="1.5" fill="currentColor" stroke="none" /></svg>);
const SpeakerIcon = ({ muted, size = 18 }: { muted: boolean; size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" stroke="none" />{muted ? <><line x1="16" y1="9" x2="22" y2="15" /><line x1="22" y1="9" x2="16" y2="15" /></> : <><path d="M15.5 8.5a5 5 0 010 7" /><path d="M18.5 5.5a9 9 0 010 13" /></>}</svg>);
const CountInIcon = ({ size = 18 }: { size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>);
const HelpIcon = ({ size = 18 }: { size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="12" cy="12" r="9.2" /><path d="M9.2 9.2a2.9 2.9 0 015.6 1c0 2-2.8 2.4-2.8 4" /><circle cx="12" cy="17.4" r="1.1" fill="currentColor" stroke="none" /></svg>);
const DownloadIcon = ({ size = 16 }: { size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12" /><path d="M7.5 10.5L12 15l4.5-4.5" /><path d="M4 19h16" /></svg>);
const PartsIcon = ({ size = 18 }: { size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="8" height="16" rx="1.5" /><rect x="13" y="4" width="8" height="16" rx="1.5" /><path d="M5.5 9h3M5.5 12h3M15.5 9h3M15.5 12h3" /></svg>);
const ScoreIcon = ({ size = 18 }: { size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round"><path d="M5 4v16" strokeWidth="2.4" /><path d="M8 6h12M8 10h12M8 14h12M8 18h12" /><circle cx="12" cy="10" r="1.5" fill="currentColor" stroke="none" /><circle cx="16" cy="18" r="1.5" fill="currentColor" stroke="none" /></svg>);
const GaugeIcon = ({ size = 18 }: { size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M3.5 17a9 9 0 1117 0" /><path d="M12 13.6l4.2-4.2" /><circle cx="12" cy="15" r="1.7" fill="currentColor" stroke="none" /></svg>);
const BoltIcon = ({ size = 16 }: { size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor"><path d="M13.5 2L4 13.2h6.1L9.4 22 20 10.4h-6.6z" /></svg>);
const EyeIcon = ({ size = 16 }: { size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></svg>);
const TrashIcon = ({ size = 16 }: { size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" /></svg>);
const CloseIcon = ({ size = 20 }: { size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6L6 18M6 6l12 12" /></svg>);
const ChevronLeft = () => (<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>);
const ChevronRight = () => (<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18l6-6-6-6" /></svg>);

// ═══════════════════════════════════════════════════════════════════════════
// LECTURA DE TRANSPORTE · único display de compás / pulso / sílaba
// Se suscribe al reloj: sólo este subárbol se actualiza durante la reproducción.
// ═══════════════════════════════════════════════════════════════════════════
const TransportReadout = memo(function TransportReadout({ clock, compact = false }: { clock: NexusClock; compact?: boolean }) {
  const s = useSyncExternalStore(clock.subscribe, clock.getSnapshot, clock.getSnapshot);
  const counting = s.countIn > 0;
  const live = counting || s.playing;
  const beat = counting ? s.countIn : s.beat;
  return (
    <div className={`flex items-center select-none ${compact ? "gap-1.5" : "gap-2 sm:gap-3"}`} title="Compás · pulso (el 1 lleva acento) · sílaba de subdivisión">
      <div className="flex flex-col items-center leading-none">
        <span className={`text-[9px] uppercase font-bold tracking-wider ${counting ? "text-cyan-500 dark:text-cyan-400" : "text-zinc-400"}`}>{counting ? "Conteo" : "Compás"}</span>
        <span className={`font-mono font-black ${compact ? "text-sm" : "text-lg"} ${counting ? "text-cyan-500 dark:text-cyan-400" : s.playing ? "text-violet-600 dark:text-violet-400" : "text-zinc-400"}`}>
          {counting ? s.countIn : s.playing ? s.measure : "–"}<span className="text-zinc-400 text-[10px] font-bold">/{counting ? s.groups : s.total}</span>
        </span>
      </div>
      <div className="flex items-center gap-1 flex-wrap max-w-[120px]">
        {Array.from({ length: s.groups }).map((_, i) => {
          const active = live && i === beat - 1; const passed = live && i < beat - 1;
          return (<span key={i} className={`rounded-full ${i === 0 ? "ring-2 ring-violet-400/60" : ""} ${compact ? "w-2 h-2" : "w-2.5 h-2.5 sm:w-3 sm:h-3"} ${active ? (counting ? "bg-cyan-400 shadow-[0_0_10px_rgba(34,211,238,.8)] scale-125" : "bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,.8)] scale-125") : passed ? "bg-violet-400" : "bg-zinc-300 dark:bg-zinc-700"} transition-transform duration-75`} />);
        })}
      </div>
      <span className={`font-mono font-bold text-center rounded py-0.5 ${compact ? "w-6 text-xs" : "w-7 text-sm"} ${counting ? "bg-cyan-400/20 text-cyan-600 dark:text-cyan-300" : s.playing ? "bg-amber-400/20 text-amber-600 dark:text-amber-300" : "bg-zinc-200/70 text-zinc-400 dark:bg-zinc-800"}`}>{counting ? String(s.countIn) : s.syll}</span>
    </div>
  );
});

// ═══════════════════════════════════════════════════════════════════════════
// MENÚ DE EXPORTACIÓN
// ═══════════════════════════════════════════════════════════════════════════
const ExportMenu = ({ onExport, disabled, variant = "main", onViewScore }: { onExport: (scope: ExportScope) => void; disabled: boolean; variant?: "main" | "part" | "score"; onViewScore?: () => void; }) => {
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setIsOpen(false); };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);
  const mainBtnClass = variant === "main"
    ? "h-10 px-3 sm:px-4 rounded-full text-sm font-bold border border-cyan-400/60 text-cyan-700 dark:text-cyan-200 bg-cyan-500/10 hover:bg-cyan-500/20 transition flex items-center gap-2 touch-manipulation disabled:opacity-50"
    : variant === "score"
      ? "h-9 px-3 rounded-full text-xs font-bold text-white bg-gradient-to-r from-cyan-600 to-violet-600 hover:brightness-110 transition shadow-[0_0_16px_rgba(34,211,238,.35)] flex items-center gap-1.5 touch-manipulation disabled:opacity-50"
      : "h-9 px-3 rounded-full text-xs font-bold text-white bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:brightness-110 transition shadow-[0_0_16px_rgba(139,92,246,.4)] flex items-center gap-1.5 touch-manipulation disabled:opacity-50";
  const label = variant === "main" ? "Exportar" : variant === "score" ? "Director" : "Partes";
  const item = "w-full px-4 py-2 text-left text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2 transition";
  return (
    <div ref={menuRef} className="relative">
      <button onClick={() => setIsOpen(!isOpen)} disabled={disabled} className={mainBtnClass}>
        <DownloadIcon size={variant === "main" ? 16 : 14} />
        <span className="hidden sm:inline">{label}</span>
        <span className="text-[10px] opacity-70">▼</span>
      </button>
      {isOpen && (
        <div className="absolute right-0 mt-2 w-64 bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-xl shadow-2xl z-50 overflow-hidden">
          <div className="px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border-b border-zinc-200 dark:border-zinc-700">
            <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">Formatos disponibles</span>
          </div>
          <div className="max-h-96 overflow-y-auto nx-scroll">
            <div className="px-2 pt-2 pb-1"><span className="text-[9px] font-bold uppercase text-zinc-400 px-2">📄 Partitura PDF</span></div>
            {variant === "main" && onViewScore && (
              <>
                <button onClick={() => { onViewScore(); setIsOpen(false); }} className={`${item} bg-gradient-to-r from-cyan-500/10 to-violet-500/10 border-b border-zinc-200 dark:border-zinc-700`}>
                  <ScoreIcon size={14} /><span className="font-bold">Ver Score del director</span><span className="ml-auto text-[9px] text-cyan-600 dark:text-cyan-300">Vista</span>
                </button>
                <div className="px-2 pt-2 pb-1"><span className="text-[9px] font-bold uppercase text-zinc-400 px-2">📥 Descargar</span></div>
              </>
            )}
            {variant !== "part" && <button onClick={() => { onExport("parts"); setIsOpen(false); }} className={item}><PartsIcon size={14} /> <span>Partes individuales</span></button>}
            {variant !== "part" && <button onClick={() => { onExport("score"); setIsOpen(false); }} className={item}><ScoreIcon size={14} /> <span>Score del director</span></button>}
            {variant === "part" && <button onClick={() => { onExport("part"); setIsOpen(false); }} className={item}><DownloadIcon size={14} /> <span>Parte individual</span></button>}
            <div className="px-2 pt-2 pb-1 border-t border-zinc-200 dark:border-zinc-700"><span className="text-[9px] font-bold uppercase text-zinc-400 px-2">🎹 MIDI</span></div>
            {variant !== "part" && <button onClick={() => { onExport("midi-score"); setIsOpen(false); }} className={item}><ScoreIcon size={14} /> <span>Score completo</span></button>}
            {variant !== "score" && <button onClick={() => { onExport("midi-part"); setIsOpen(false); }} className={item}><DownloadIcon size={14} /> <span>Solo parte actual</span></button>}
            <div className="px-2 pt-2 pb-1 border-t border-zinc-200 dark:border-zinc-700"><span className="text-[9px] font-bold uppercase text-zinc-400 px-2">🎼 MusicXML</span></div>
            {variant !== "part" && <button onClick={() => { onExport("xml-score"); setIsOpen(false); }} className={item}><ScoreIcon size={14} /> <span>Score completo</span></button>}
            {variant !== "score" && <button onClick={() => { onExport("xml-part"); setIsOpen(false); }} className={item}><DownloadIcon size={14} /> <span>Solo parte actual</span></button>}
            <div className="px-2 pt-2 pb-1 border-t border-zinc-200 dark:border-zinc-700"><span className="text-[9px] font-bold uppercase text-zinc-400 px-2">🔊 Audio WAV</span></div>
            {variant !== "part" && <button onClick={() => { onExport("audio-score"); setIsOpen(false); }} className={item}><ScoreIcon size={14} /> <span>Score completo</span></button>}
            {variant !== "score" && <button onClick={() => { onExport("audio-part"); setIsOpen(false); }} className={item}><DownloadIcon size={14} /> <span>Solo parte actual</span></button>}
          </div>
        </div>
      )}
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════════════
// CONTENIDO DE UN PENTAGRAMA (estático: el resaltado lo pinta el reloj)
// ═══════════════════════════════════════════════════════════════════════════
interface StaffContentProps { measures: ScoreMeasure[]; notation: NotationElement[]; posMap: Map<number, { si: number; headX: number }>; si: number; sysLeft: number; sysWidth: number; sysStart: number; sysCount: number; meter: Meter; effIdx: number; xStyle: boolean; timeSig: { beats: number; division: number } | null; showMeasureNumbers?: boolean; showBarlines?: boolean; isLastSystem?: boolean; loopEnabled: boolean; loopStart: number; loopEnd: number; showLoopShade?: boolean; onEdit?: (el: NotationElement) => void; onLoopTap?: (m: number) => void; }
function StaffContent(p: StaffContentProps) {
  const VIOLET = "#8b5cf6";
  const endX = p.sysWidth - SC.PAD_R;
  const showNums = p.showMeasureNumbers !== false; const showBars = p.showBarlines !== false; const showShade = p.showLoopShade !== false;
  const loopShade = () => {
    if (!showShade || !p.loopEnabled) return null;
    const from = Math.max(p.loopStart - 1, p.sysStart); const to = Math.min(p.loopEnd, p.sysStart + p.sysCount);
    if (to <= from) return null;
    const x1 = p.measures[from - p.sysStart].x; const last = p.measures[to - 1 - p.sysStart]; const x2 = last.x + last.w;
    return (<g pointerEvents="none"><rect x={x1} y={SC.PLAY_TOP - 8} width={x2 - x1} height={SC.PLAY_H + 16} fill={VIOLET} opacity={0.07} /><line x1={x1} y1={SC.PLAY_TOP - 8} x2={x2} y2={SC.PLAY_TOP - 8} stroke={VIOLET} strokeWidth={2} opacity={0.55} /><text x={x1 + 2} y={SC.PLAY_TOP - 12} fontSize={10} fontWeight={700} fill={VIOLET}>⟲</text></g>);
  };
  const renderSlot = (sl: ScoreSlot) => {
    const e = sl.el;
    const isNote = e.type === "note"; const ink = "currentColor";
    const hx = sl.headX; const sx = hx + 4.6; const filled = e.figure !== "whole" && e.figure !== "half"; const hasStem = e.figure !== "whole";
    const value = e.endStep - e.startStep;
    const name = e.measureRest ? "Silencio de compás completo" : `${isNote ? "Nota" : "Silencio"} de ${FIGURE_NAMES[e.figure]}${e.dotted ? " con puntillo" : ""}${e.tied ? " (ligada)" : ""}`;
    return (
      <g key={sl.idx} onClick={p.onEdit ? () => p.onEdit!(e) : undefined} className={p.onEdit ? "cursor-pointer" : undefined}>
        <title>{`${name} = ${value} ${value === 1 ? FIGURE_NAMES[FIGURE_ORDER[p.effIdx]] : FIGURE_PLURAL[FIGURE_ORDER[p.effIdx]]}${p.onEdit ? ` · clic para ${isNote ? "quitar" : "poner"} el golpe` : ""}`}</title>
        <rect x={sl.x} y={SC.PLAY_TOP} width={sl.w} height={SC.PLAY_H} fill="transparent" />
        {isNote ? (<>{p.xStyle ? (<>{!filled && <ellipse cx={hx} cy={SC.STAFF_Y} rx={7.2} ry={5.6} fill="none" stroke={ink} strokeWidth={1.6} />}<line x1={hx - 4.6} y1={SC.STAFF_Y - 4.6} x2={hx + 4.6} y2={SC.STAFF_Y + 4.6} stroke={ink} strokeWidth={2.6} strokeLinecap="round" /><line x1={hx - 4.6} y1={SC.STAFF_Y + 4.6} x2={hx + 4.6} y2={SC.STAFF_Y - 4.6} stroke={ink} strokeWidth={2.6} strokeLinecap="round" /></>) : (<ellipse cx={hx} cy={SC.STAFF_Y} rx={e.figure === "whole" ? 6.8 : 5.4} ry={e.figure === "whole" ? 4.6 : 3.9} transform={`rotate(-18 ${hx} ${SC.STAFF_Y})`} fill={filled ? ink : "none"} stroke={ink} strokeWidth={filled ? 0 : 1.8} />)}{hasStem && <line x1={sx} y1={SC.STAFF_Y - 3} x2={sx} y2={SC.STEM_TOP} stroke={ink} strokeWidth={1.6} />}{e.dotted && <circle cx={hx + 11.5} cy={SC.STAFF_Y - 4.5} r={1.8} fill={ink} />}</>)
          : e.measureRest || e.figure === "whole" ? (<><rect x={hx - 8} y={SC.STAFF_Y} width={16} height={5} fill={ink} />{e.dotted && <circle cx={hx + 12} cy={SC.STAFF_Y + 2.5} r={1.8} fill={ink} />}</>)
            : e.figure === "half" ? (<><rect x={hx - 8} y={SC.STAFF_Y - 5} width={16} height={5} fill={ink} />{e.dotted && <circle cx={hx + 12} cy={SC.STAFF_Y - 2.5} r={1.8} fill={ink} />}</>)
              : (<g transform={`translate(${hx - 16.2} ${SC.STAFF_Y - 16.2}) scale(1.35)`}><SilenceGlyph figure={e.figure} color={ink} dotted={e.dotted} /></g>)}
        {!e.tied && !e.measureRest && (<text x={hx} y={SC.COUNT_Y} textAnchor="middle" fontSize={10.5} fontWeight={isNote ? 700 : 400} fill="currentColor" opacity={isNote ? 0.8 : 0.35}>{countLabel(e.startStep % p.meter.measureSteps, p.meter)}</text>)}
      </g>
    );
  };
  const ties = p.measures.flatMap(me => me.slots).flatMap(sl => {
    const e = sl.el; const paths: string[] = [];
    if (e.type === "note" && e.tied) {
      const prev = p.posMap.get(sl.idx - 1);
      if (prev) { if (prev.si === p.si) paths.push(`M ${prev.headX + 7} ${SC.STAFF_Y + 9} Q ${(prev.headX + sl.headX) / 2} ${SC.STAFF_Y + 21} ${sl.headX - 7} ${SC.STAFF_Y + 9}`); else paths.push(`M ${p.sysLeft} ${SC.STAFF_Y + 15} Q ${(p.sysLeft + sl.headX) / 2} ${SC.STAFF_Y + 21} ${sl.headX - 7} ${SC.STAFF_Y + 9}`); }
    }
    const next = p.notation[sl.idx + 1];
    if (e.type === "note" && next?.tied) { const np = p.posMap.get(sl.idx + 1); if (np && np.si !== p.si) paths.push(`M ${sl.headX + 7} ${SC.STAFF_Y + 9} Q ${(sl.headX + endX) / 2} ${SC.STAFF_Y + 21} ${endX} ${SC.STAFF_Y + 15}`); }
    return paths.map((d, i) => <path key={`${sl.idx}-${i}`} d={d} fill="none" stroke="currentColor" strokeWidth={1.6} opacity={0.9} />);
  });
  return (
    <>{loopShade()}
      <line x1={p.sysLeft} y1={SC.STAFF_Y} x2={endX} y2={SC.STAFF_Y} stroke="currentColor" strokeWidth={1.4} />
      <rect x={12} y={SC.STAFF_Y - 11} width={3.2} height={22} fill="currentColor" /><rect x={19} y={SC.STAFF_Y - 11} width={3.2} height={22} fill="currentColor" />
      {p.timeSig && (<><text x={46} y={SC.STAFF_Y - 2.5} textAnchor="middle" fontSize={17} fontWeight={800} fill="currentColor" fontFamily="Georgia, serif">{p.timeSig.beats}</text><text x={46} y={SC.STAFF_Y + 15.5} textAnchor="middle" fontSize={17} fontWeight={800} fill="currentColor" fontFamily="Georgia, serif">{p.timeSig.division}</text></>)}
      {p.measures.map(me => {
        const inLoop = p.loopEnabled && me.idx + 1 >= p.loopStart && me.idx + 1 <= p.loopEnd;
        return (
          <g key={me.idx}>
            {showNums && (<g onClick={p.onLoopTap ? (e) => { e.stopPropagation(); p.onLoopTap!(me.idx + 1); } : undefined} className={p.onLoopTap ? "cursor-pointer" : undefined}>
              {p.onLoopTap && <title>{`Compás ${me.idx + 1} · toca para fijar el loop aquí, toca otro para extenderlo`}</title>}
              <rect x={me.x} y={3} width={28} height={19} fill="transparent" />
              <text x={me.x + 3} y={SC.NUM_Y} fontSize={10.5} fontWeight={700} fill={inLoop ? VIOLET : "currentColor"} opacity={inLoop ? 1 : 0.45}>{me.idx + 1}{inLoop ? " ⟲" : ""}</text>
            </g>)}
            {showBars && <line x1={me.x} y1={SC.STAFF_Y - 13} x2={me.x} y2={SC.STAFF_Y + 13} stroke="currentColor" strokeWidth={1.2} opacity={0.85} />}
            {me.slots.map(renderSlot)}
            {me.beams.map((b, i) => (<rect key={i} x={b.x1} y={b.y} width={Math.max(1.5, b.x2 - b.x1)} height={SC.BEAM_H} rx={0.5} fill="currentColor" />))}
            {me.flags.flatMap((f, i) => Array.from({ length: f.n }).map((_, j) => (<path key={`${i}-${j}`} d={`M ${f.x} ${SC.STEM_TOP + j * SC.BEAM_GAP} C ${f.x + 1} ${SC.STEM_TOP + 4 + j * SC.BEAM_GAP}, ${f.x + 7.5} ${SC.STEM_TOP + 5 + j * SC.BEAM_GAP}, ${f.x + 5.5} ${SC.STEM_TOP + 10.5 + j * SC.BEAM_GAP}`} stroke="currentColor" strokeWidth={2} fill="none" strokeLinecap="round" />)))}
          </g>
        );
      })}
      {ties}
      {showBars && (p.isLastSystem ? (<><line x1={endX - 7} y1={SC.STAFF_Y - 13} x2={endX - 7} y2={SC.STAFF_Y + 13} stroke="currentColor" strokeWidth={1.2} /><rect x={endX - 3.5} y={SC.STAFF_Y - 13} width={3.5} height={26} fill="currentColor" /></>) : (<line x1={endX} y1={SC.STAFF_Y - 13} x2={endX} y2={SC.STAFF_Y + 13} stroke="currentColor" strokeWidth={1.2} opacity={0.85} />))}
    </>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// PARTE INDIVIDUAL · playhead y resaltado imperativos vía reloj único
// ═══════════════════════════════════════════════════════════════════════════
interface RhythmScoreProps { clock: NexusClock; track: Track; partNumber: number; partTotal: number; audible: boolean; notation: NotationElement[]; meter: Meter; measures: number; effIdx: number; bpm: number; timeSig: { beats: number; division: number }; loopEnabled: boolean; loopStart: number; loopEnd: number; onLoopTap: (measure: number) => void; scrollRef: React.RefObject<HTMLDivElement | null>; onEdit: (el: NotationElement) => void; userScrolledRef: React.MutableRefObject<number>; }
function RhythmScore({ clock, track, partNumber, partTotal, audible, notation, meter, measures, effIdx, bpm, timeSig, loopEnabled, loopStart, loopEnd, onLoopTap, scrollRef, onEdit, userScrolledRef }: RhythmScoreProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const playRef = useRef<HTMLDivElement>(null);
  const sysRefs = useRef<(HTMLDivElement | null)[]>([]);
  const hlRefs = useRef<(SVGGElement | null)[]>([]);
  const offsetsRef = useRef<{ left: number; top: number }[]>([]);
  const lastHlRef = useRef(-1);
  const lastSysRef = useRef(-1);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = wrapRef.current; if (!el) return;
    const ro = new ResizeObserver(entries => { const w = Math.floor(entries[0].contentRect.width); setWidth(prev => (Math.abs(prev - w) > 1 ? w : prev)); });
    ro.observe(el); return () => ro.disconnect();
  }, []);
  const layout = useMemo(() => (width > 40 ? buildScoreLayout(notation, meter, measures, width) : null), [notation, meter, measures, width]);
  const posMap = useMemo(() => { const map = new Map<number, { si: number; headX: number }>(); layout?.systems.forEach((sys, si) => sys.measures.forEach(me => me.slots.forEach(sl => map.set(sl.idx, { si, headX: sl.headX })))); return map; }, [layout]);
  useLayoutEffect(() => {
    offsetsRef.current = (layout?.systems ?? []).map((_, i) => { const el = sysRefs.current[i]; return el ? { left: el.offsetLeft, top: el.offsetTop } : { left: 0, top: 0 }; });
    lastHlRef.current = -1; lastSysRef.current = -1;
  }, [layout]);
  const layoutRef = useRef(layout); layoutRef.current = layout;
  const msRef = useRef(meter.measureSteps); msRef.current = meter.measureSteps;
  const measuresRef = useRef(measures); measuresRef.current = measures;

  const locate = useCallback((s: number) => {
    const L = layoutRef.current; if (!L) return null;
    const ms = msRef.current; const mi = clamp(Math.floor(s / ms), 0, measuresRef.current - 1);
    const si = L.systems.findIndex(y => mi >= y.start && mi < y.start + y.count);
    if (si < 0) return null;
    const sys = L.systems[si]; const me = sys.measures[mi - sys.start];
    const slot = me.slots.find(t => s >= t.el.startStep && s < t.el.endStep) ?? me.slots[me.slots.length - 1];
    if (!slot) return null;
    const dur = slot.el.endStep - slot.el.startStep; const rel = clamp((s - slot.el.startStep) / dur, 0, 1);
    return { si, slot, x: slot.x + rel * slot.w };
  }, []);

  useEffect(() => clock.onFrame((f) => {
    const el = playRef.current; const L = layoutRef.current;
    if (!el || !L) return;
    if (f.step < 0) {
      el.style.opacity = "0";
      if (lastHlRef.current >= 0) { const g = hlRefs.current[lastHlRef.current]; if (g) g.setAttribute("opacity", "0"); lastHlRef.current = -1; }
      lastSysRef.current = -1;
      return;
    }
    const pos = locate(f.step);
    if (!pos) return;
    const off = offsetsRef.current[pos.si];
    if (off) { el.style.opacity = f.playing ? "1" : "0.5"; el.style.transform = `translate(${off.left + pos.x}px, ${off.top + SC.PLAY_TOP}px)`; }
    const key = pos.si * 100000 + pos.slot.idx;
    if (key !== lastHlRef.current) {
      if (lastHlRef.current >= 0) { const prev = hlRefs.current[Math.floor(lastHlRef.current / 100000)]; if (prev) prev.setAttribute("opacity", "0"); }
      const g = hlRefs.current[pos.si];
      if (g) {
        const isNote = pos.slot.el.type === "note";
        const r = g.children[0] as SVGRectElement; const c = g.children[1] as SVGCircleElement;
        r.setAttribute("x", String(pos.slot.x)); r.setAttribute("width", String(pos.slot.w));
        r.setAttribute("opacity", isNote ? "0.1" : "0.14");
        c.setAttribute("cx", String(pos.slot.headX)); c.setAttribute("opacity", isNote ? "0.22" : "0");
        g.setAttribute("opacity", "1");
      }
      lastHlRef.current = key;
    }
    if (f.playing && pos.si !== lastSysRef.current && Date.now() - userScrolledRef.current > 3000) {
      lastSysRef.current = pos.si;
      const sysEl = sysRefs.current[pos.si]; const cont = scrollRef.current;
      if (sysEl && cont) {
        const sr = sysEl.getBoundingClientRect(); const cr = cont.getBoundingClientRect();
        if (sr.top < cr.top + 8 || sr.bottom > cr.bottom - 8) cont.scrollBy({ top: sr.top - cr.top - 16, behavior: "smooth" });
      }
    }
  }), [clock, locate, scrollRef, userScrolledRef]);

  return (
    <div className="relative bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 rounded-md shadow-lg border border-zinc-300 dark:border-zinc-700 px-3 py-5 sm:px-8 sm:py-8">
      <div className="flex items-start justify-between gap-2 mb-1">
        <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">Parte {partNumber} / {partTotal}</span>
        {!audible ? <span className="text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 rounded bg-rose-500/15 text-rose-600 dark:text-rose-300 border border-rose-500/30">{track.muted ? "Silenciada" : "Fuera del solo"}</span> : track.solo && <span className="text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 rounded bg-amber-400/20 text-amber-600 dark:text-amber-300 border border-amber-400/40">Solo</span>}
      </div>
      <div className="text-center font-serif text-lg sm:text-2xl font-bold tracking-wide">{track.label}</div>
      <div className="text-center text-[10px] sm:text-xs uppercase tracking-[0.25em] text-zinc-500 dark:text-zinc-400">Lectura rítmica · {timeSig.beats}/{timeSig.division}</div>
      <div className="text-center text-[10px] sm:text-[11px] text-zinc-400 dark:text-zinc-500 mb-4 font-serif italic">{AUTHOR} · {AUTHOR_LINE}</div>
      <div className="flex items-center justify-between mb-2 text-xs sm:text-sm font-semibold">
        <span className="font-serif">♩ = {bpm}</span>
        {loopEnabled && <span className="text-violet-600 dark:text-violet-300 text-[11px] sm:text-xs font-bold uppercase tracking-wider">⟲ Loop {loopStart}–{loopEnd}</span>}
      </div>
      <div ref={wrapRef} className="w-full transition-opacity duration-200" style={{ opacity: audible ? 1 : 0.4 }}>
        {layout?.systems.map((sys, si) => (
          <div key={si} ref={el => { sysRefs.current[si] = el; }} className="mb-1">
            <svg width={sys.width} height={SC.SYS_H} viewBox={`0 0 ${sys.width} ${SC.SYS_H}`} className="block max-w-none select-none">
              <StaffContent measures={sys.measures} notation={notation} posMap={posMap} si={si} sysLeft={sys.left} sysWidth={sys.width} sysStart={sys.start} sysCount={sys.count} meter={meter} effIdx={effIdx} xStyle={X_HEADS.has(track.type)} timeSig={si === 0 ? timeSig : null} isLastSystem={si === layout.systems.length - 1} loopEnabled={loopEnabled} loopStart={loopStart} loopEnd={loopEnd} onEdit={onEdit} onLoopTap={onLoopTap} />
              <g ref={el => { hlRefs.current[si] = el; }} opacity="0" pointerEvents="none">
                <rect x="0" y={SC.PLAY_TOP} width="10" height={SC.PLAY_H} rx="4" fill="#f59e0b" opacity="0.12" />
                <circle cx="0" cy={SC.STAFF_Y} r="13" fill="#f59e0b" opacity="0.22" />
              </g>
            </svg>
          </div>
        ))}
      </div>
      <div ref={playRef} className="absolute left-0 top-0 w-[2px] rounded-full bg-amber-500 pointer-events-none opacity-0" style={{ height: SC.PLAY_H, boxShadow: "0 0 8px rgba(245,158,11,0.8)" }} />
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// SCORE DEL DIRECTOR · playhead y resaltados imperativos vía reloj único
// ═══════════════════════════════════════════════════════════════════════════
interface FullScoreProps { clock: NexusClock; tracks: Track[]; notations: NotationElement[][]; meter: Meter; measures: number; effIdx: number; bpm: number; timeSig: { beats: number; division: number }; loopEnabled: boolean; loopStart: number; loopEnd: number; onLoopTap: (measure: number) => void; onEdit: (trackId: string, el: NotationElement) => void; scrollRef: React.RefObject<HTMLDivElement | null>; userScrolledRef: React.MutableRefObject<number>; }
function FullScore({ clock, tracks, notations, meter, measures, effIdx, bpm, timeSig, loopEnabled, loopStart, loopEnd, onLoopTap, onEdit, scrollRef, userScrolledRef }: FullScoreProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const playRef = useRef<HTMLDivElement>(null);
  const sysRefs = useRef<(HTMLDivElement | null)[]>([]);
  const hlRefs = useRef<(SVGGElement | null)[]>([]);
  const offsetsRef = useRef<{ left: number; top: number }[]>([]);
  const lastHlRef = useRef<number[]>([]);
  const lastSysRef = useRef(-1);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => { const el = wrapRef.current; if (!el) return; const ro = new ResizeObserver(entries => { const w = Math.floor(entries[0].contentRect.width); setWidth(prev => (Math.abs(prev - w) > 1 ? w : prev)); }); ro.observe(el); return () => ro.disconnect(); }, []);
  const labelW = width > 0 && width < 480 ? 64 : FS.LABEL_W;
  const musicW = Math.max(160, width - labelW);
  const n = Math.max(1, tracks.length);
  const sysH = fullSystemHeight(n);
  const layout = useMemo(() => (width > 140 && tracks.length > 0 ? buildFullScoreLayout(notations, meter, measures, musicW) : null), [notations, meter, measures, musicW, width, tracks.length]);
  const posMaps = useMemo(() => tracks.map((_, ti) => { const map = new Map<number, { si: number; headX: number }>(); layout?.systems.forEach((sys, si) => sys.staves[ti]?.measures.forEach(me => me.slots.forEach(sl => map.set(sl.idx, { si, headX: sl.headX })))); return map; }), [layout, tracks]);
  useLayoutEffect(() => {
    offsetsRef.current = (layout?.systems ?? []).map((_, i) => { const el = sysRefs.current[i]; return el ? { left: el.offsetLeft, top: el.offsetTop } : { left: 0, top: 0 }; });
    lastHlRef.current = []; lastSysRef.current = -1;
  }, [layout, tracks.length]);
  const layoutRef = useRef(layout); layoutRef.current = layout;
  const msRef = useRef(meter.measureSteps); msRef.current = meter.measureSteps;
  const measuresRef = useRef(measures); measuresRef.current = measures;
  const labelWRef = useRef(labelW); labelWRef.current = labelW;
  const tracksRef = useRef(tracks); tracksRef.current = tracks;

  useEffect(() => clock.onFrame((f) => {
    const el = playRef.current; const L = layoutRef.current;
    if (!el || !L) return;
    if (f.step < 0) {
      el.style.opacity = "0";
      hlRefs.current.forEach(g => g?.setAttribute("opacity", "0"));
      lastHlRef.current = []; lastSysRef.current = -1;
      return;
    }
    const ms = msRef.current;
    const mi = clamp(Math.floor(f.step / ms), 0, measuresRef.current - 1);
    const si = L.systems.findIndex(y => mi >= y.start && mi < y.start + y.count);
    if (si < 0) return;
    const sys = L.systems[si]; const me = sys.measures[mi - sys.start];
    const rel = clamp((f.step - mi * ms) / ms, 0, 1);
    const off = offsetsRef.current[si];
    if (off) { el.style.opacity = f.playing ? "1" : "0.5"; el.style.transform = `translate(${off.left + labelWRef.current + me.x + rel * me.w}px, ${off.top + FS.TOP + 20}px)`; }
    tracksRef.current.forEach((_, ti) => {
      const staff = sys.staves[ti]; if (!staff) return;
      const mm = staff.measures[mi - sys.start]; if (!mm) return;
      const slot = mm.slots.find(t => f.intStep >= t.el.startStep && f.intStep < t.el.endStep) ?? mm.slots[mm.slots.length - 1];
      if (!slot) return;
      const key = si * 100000 + slot.idx;
      if (lastHlRef.current[ti] === key) return;
      const idx = ti * L.systems.length + si;
      const g = hlRefs.current[idx];
      if (g) {
        const isNote = slot.el.type === "note";
        const r = g.children[0] as SVGRectElement; const c = g.children[1] as SVGCircleElement;
        r.setAttribute("x", String(slot.x)); r.setAttribute("width", String(slot.w));
        r.setAttribute("opacity", isNote ? "0.1" : "0.14");
        c.setAttribute("cx", String(slot.headX)); c.setAttribute("opacity", isNote ? "0.22" : "0");
        g.setAttribute("opacity", "1");
      }
      const prevSi = lastHlRef.current[ti] === undefined ? -1 : Math.floor(lastHlRef.current[ti] / 100000);
      if (prevSi >= 0 && prevSi !== si) { const pg = hlRefs.current[ti * L.systems.length + prevSi]; pg?.setAttribute("opacity", "0"); }
      lastHlRef.current[ti] = key;
    });
    if (f.playing && si !== lastSysRef.current && Date.now() - userScrolledRef.current > 3000) {
      lastSysRef.current = si;
      const sysEl = sysRefs.current[si]; const cont = scrollRef.current;
      if (sysEl && cont) {
        const sr = sysEl.getBoundingClientRect(); const cr = cont.getBoundingClientRect();
        if (sr.top < cr.top + 8 || sr.bottom > cr.bottom - 8) cont.scrollBy({ top: sr.top - cr.top - 16, behavior: "smooth" });
      }
    }
  }), [clock, scrollRef, userScrolledRef]);

  const anySolo = tracks.some(t => t.solo);
  const VIOLET = "#8b5cf6"; const AMBER = "#f59e0b";
  const topLine = FS.TOP + SC.STAFF_Y; const botLine = FS.TOP + (n - 1) * FS.GAP + SC.STAFF_Y;
  const shortLabel = (s: string) => { const max = labelW < 80 ? 9 : 14; return s.length > max ? s.slice(0, max - 1) + "…" : s; };
  return (
    <div className="relative bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 rounded-md shadow-lg border border-zinc-300 dark:border-zinc-700 px-3 py-5 sm:px-8 sm:py-8">
      <div className="text-center font-serif text-xl sm:text-3xl font-bold tracking-wide">Score del director</div>
      <div className="text-center text-[10px] sm:text-xs uppercase tracking-[0.25em] text-zinc-500 dark:text-zinc-400 mt-1">{APP_NAME} · {timeSig.beats}/{timeSig.division} · {measures} {compasesWord(measures)} · {tracks.length} pista{tracks.length > 1 ? "s" : ""}</div>
      <div className="text-center text-[10px] sm:text-[12px] text-zinc-500 dark:text-zinc-400 mb-4 font-serif italic">{AUTHOR} · {AUTHOR_LINE}</div>
      <div className="flex items-center justify-between mb-3 text-xs sm:text-sm font-semibold">
        <span className="font-serif">♩ = {bpm}</span>
        {loopEnabled && <span className="text-violet-600 dark:text-violet-300 text-[11px] sm:text-xs font-bold uppercase tracking-wider">⟲ Loop {loopStart}–{loopEnd}</span>}
      </div>
      {tracks.length === 0 && (<div className="py-14 text-center text-zinc-400 text-sm">No hay pistas todavía. Agrega una pista o genera un patrón para ver el score del director.</div>)}
      <div ref={wrapRef} className="w-full">
        {layout?.systems.map((sys, si) => {
          const svgW = Math.max(width, labelW + sys.width);
          const isLast = si === layout.systems.length - 1; const endX = labelW + sys.width - SC.PAD_R;
          const loopFrom = Math.max(loopStart - 1, sys.start); const loopTo = Math.min(loopEnd, sys.start + sys.count);
          const lx1 = loopTo > loopFrom ? labelW + sys.measures[loopFrom - sys.start].x : 0;
          const lx2 = loopTo > loopFrom ? labelW + sys.measures[loopTo - 1 - sys.start].x + sys.measures[loopTo - 1 - sys.start].w : 0;
          return (
            <div key={si} ref={el => { sysRefs.current[si] = el; }} className="mb-3">
              <svg width={svgW} height={sysH} viewBox={`0 0 ${svgW} ${sysH}`} className="block max-w-none select-none">
                {loopEnabled && loopTo > loopFrom && (<g pointerEvents="none"><rect x={lx1} y={FS.TOP + SC.PLAY_TOP - 6} width={lx2 - lx1} height={botLine + 40 - (FS.TOP + SC.PLAY_TOP - 6)} fill={VIOLET} opacity={0.06} /><line x1={lx1} y1={FS.TOP + SC.PLAY_TOP - 6} x2={lx2} y2={FS.TOP + SC.PLAY_TOP - 6} stroke={VIOLET} strokeWidth={2} opacity={0.5} /><text x={lx1 + 3} y={12} fontSize={9} fontWeight={700} fill={VIOLET}>⟲ REPETIR</text></g>)}
                <path d={`M ${labelW - 8} ${topLine - 14} q -6 4 -6 ${(botLine - topLine + 28) / 2} q 0 ${(botLine - topLine + 28) / 2} 6 ${(botLine - topLine + 28) / 2}`} fill="none" stroke="currentColor" strokeWidth={2} opacity={0.85} />
                <line x1={labelW - 3} y1={topLine - 14} x2={labelW - 3} y2={botLine + 14} stroke="currentColor" strokeWidth={2.6} />
                {sys.measures.map(me => (<line key={me.idx} x1={labelW + me.x} y1={topLine - 13} x2={labelW + me.x} y2={botLine + 13} stroke="currentColor" strokeWidth={1.2} opacity={0.85} />))}
                {isLast ? (<><line x1={endX - 7} y1={topLine - 13} x2={endX - 7} y2={botLine + 13} stroke="currentColor" strokeWidth={1.2} /><rect x={endX - 3.5} y={topLine - 13} width={3.5} height={botLine - topLine + 26} fill="currentColor" /></>) : (<line x1={endX} y1={topLine - 13} x2={endX} y2={botLine + 13} stroke="currentColor" strokeWidth={1.2} opacity={0.85} />)}
                {tracks.map((t, ti) => {
                  const audible = anySolo ? t.solo : !t.muted;
                  return (
                    <g key={t.id}>
                      <text x={labelW - 14} y={FS.TOP + ti * FS.GAP + SC.STAFF_Y + 3.5} textAnchor="end" fontSize={labelW < 80 ? 8.5 : 10} fontWeight={700} fill={t.solo ? AMBER : "currentColor"} opacity={audible ? 0.9 : 0.4}>{shortLabel(t.label)}</text>
                      <g transform={`translate(${labelW}, ${FS.TOP + ti * FS.GAP})`} opacity={audible ? 1 : 0.38}>
                        <StaffContent measures={sys.staves[ti]?.measures ?? []} notation={notations[ti] ?? []} posMap={posMaps[ti] ?? new Map()} si={si} sysLeft={sys.left} sysWidth={sys.width} sysStart={sys.start} sysCount={sys.count} meter={meter} effIdx={effIdx} xStyle={X_HEADS.has(t.type)} timeSig={si === 0 ? timeSig : null} showMeasureNumbers={ti === 0} showBarlines={false} showLoopShade={false} loopEnabled={loopEnabled} loopStart={loopStart} loopEnd={loopEnd} onEdit={(el) => onEdit(t.id, el)} onLoopTap={ti === 0 ? onLoopTap : undefined} />
                        <g ref={el => { hlRefs.current[ti * layout.systems.length + si] = el; }} opacity="0" pointerEvents="none">
                          <rect x="0" y={SC.PLAY_TOP} width="10" height={SC.PLAY_H} rx="4" fill="#f59e0b" opacity="0.12" />
                          <circle cx="0" cy={SC.STAFF_Y} r="13" fill="#f59e0b" opacity="0.22" />
                        </g>
                      </g>
                    </g>
                  );
                })}
              </svg>
            </div>
          );
        })}
      </div>
      <div ref={playRef} className="absolute left-0 top-0 w-[2px] rounded-full bg-amber-500 pointer-events-none opacity-0" style={{ height: Math.max(60, sysH - 34), boxShadow: "0 0 8px rgba(245,158,11,0.8)" }} />
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// CELDAS MEMOIZADAS · sin props de reproducción → memo real
// ═══════════════════════════════════════════════════════════════════════════
interface StepCellProps { i: number; active: boolean; measureStart: boolean; beatStart: boolean; onToggle: (i: number) => void; }
const StepCell = memo(function StepCell({ i, active, measureStart, beatStart, onToggle }: StepCellProps) {
  return (
    <button onClick={() => onToggle(i)} style={{ width: CELL, minWidth: CELL }}
      className={`shrink-0 h-full flex items-center justify-center border-r touch-manipulation ${measureStart ? "border-l-4 border-l-zinc-600 dark:border-l-zinc-300 border-r-zinc-200 dark:border-r-zinc-800" : beatStart ? "border-l-2 border-l-zinc-400 dark:border-l-zinc-500 border-r-zinc-200 dark:border-r-zinc-800" : "border-r-zinc-200 dark:border-r-zinc-800"} hover:bg-zinc-100 dark:hover:bg-zinc-800`}
      title={`Paso ${i + 1}`}>
      {active ? <span className="block w-4 h-4 rounded-full bg-gradient-to-br from-violet-600 to-fuchsia-600" /> : <span className="block w-2 h-2 rounded-full bg-zinc-300 dark:bg-zinc-700" />}
    </button>
  );
});
interface HeaderCellProps { i: number; meter: Meter; effFigure: Figure; }
const HeaderCell = memo(function HeaderCell({ i, meter, effFigure }: HeaderCellProps) {
  const inMeasure = i % meter.measureSteps;
  const measureNumber = Math.floor(i / meter.measureSteps) + 1;
  const isMeasureStart = inMeasure === 0;
  const isUnitStart = inMeasure % meter.unitSteps === 0;
  const isGroupStart = inMeasure % meter.beatSteps === 0;
  return (
    <div style={{ width: CELL, minWidth: CELL }} title={`Paso ${i + 1}: ${FIGURE_NAMES[effFigure]}`}
      className={`shrink-0 h-full flex flex-col items-center justify-start pt-1 gap-0.5 border-r ${isMeasureStart ? "border-l-4 border-l-zinc-600 dark:border-l-zinc-300 border-r-zinc-300 dark:border-r-zinc-600 bg-zinc-200/80 dark:bg-zinc-800" : isGroupStart ? "border-l-2 border-l-zinc-400 dark:border-l-zinc-500 border-r-zinc-300 dark:border-r-zinc-600 bg-zinc-100 dark:bg-zinc-900" : "border-r-zinc-200 dark:border-r-zinc-800"}`}>
      {isMeasureStart && <span className="text-xl font-black bg-gradient-to-br from-violet-600 to-fuchsia-500 bg-clip-text text-transparent leading-none mb-1">{measureNumber}</span>}
      <span className={`text-[11px] leading-none ${isUnitStart ? "font-bold text-zinc-700 dark:text-zinc-200" : "text-zinc-400"}`}>{countLabel(inMeasure, meter)}</span>
      <FigureIcon figure={effFigure} size={16} color="#71717a" />
    </div>
  );
});
interface NotationRowProps { notation: NotationElement[]; meter: Meter; effFigure: Figure; start: number; end: number; onEdit: (el: NotationElement) => void; }
const NotationRow = memo(function NotationRow({ notation, meter, effFigure, start, end, onEdit }: NotationRowProps) {
  let first = 0;
  while (first < notation.length && notation[first].endStep <= start) first++;
  let last = first;
  while (last < notation.length && notation[last].startStep < end) last++;
  const lead = first < notation.length ? notation[first].startStep : start;
  const tail = last > first ? notation[last - 1].endStep : lead;
  const total = meter.measureSteps * Math.max(1, Math.ceil((notation[notation.length - 1]?.endStep ?? meter.measureSteps) / meter.measureSteps));
  return (
    <div className="flex h-[60px] relative">
      {lead > 0 && <div style={{ width: lead * CELL, minWidth: lead * CELL }} className="shrink-0 h-full" />}
      {notation.slice(first, last).map((el, k) => {
        const idx = first + k;
        const value = el.endStep - el.startStep;
        const width = value * CELL;
        const isMeasureStart = el.startStep % meter.measureSteps === 0;
        const isNote = el.type === "note";
        const name = el.measureRest ? "Silencio de compás completo" : `${isNote ? "Nota" : "Silencio"} de ${FIGURE_NAMES[el.figure]}${el.dotted ? " con puntillo" : ""}`;
        const label = `${name}${el.tied ? " (ligada)" : ""} = ${value} ${value === 1 ? FIGURE_NAMES[effFigure] : FIGURE_PLURAL[effFigure]}`;
        return (
          <button key={idx} onClick={() => onEdit(el)}
            className={`relative h-full shrink-0 flex items-center justify-center border-r transition-colors duration-75 touch-manipulation ${isMeasureStart ? "border-l-4 border-l-zinc-600 dark:border-l-zinc-300 border-r-zinc-300 dark:border-r-zinc-600" : "border-r-zinc-300 dark:border-r-zinc-600"} ${isNote ? el.tied ? "bg-violet-500/70 hover:bg-violet-500" : "bg-gradient-to-br from-violet-600 to-fuchsia-600 hover:brightness-110" : "bg-zinc-50 hover:bg-zinc-100 dark:bg-zinc-900 dark:hover:bg-zinc-800"}`}
            style={{ width, minWidth: width }} title={label}>
            {el.tied && <span className="absolute left-1 top-1 text-[10px] leading-none text-white/90">⌒</span>}
            {isNote ? <FigureIcon figure={el.figure} size={28} color="white" dotted={el.dotted} /> : <SilenceIcon figure={el.figure} size={28} color="#71717a" dotted={el.dotted} />}
            <span className={`absolute right-1 bottom-0.5 text-[9px] font-mono leading-none ${isNote ? "text-white/80" : "text-zinc-400"}`}>{value}</span>
          </button>
        );
      })}
      {total > tail && <div style={{ width: (total - tail) * CELL, minWidth: (total - tail) * CELL }} className="shrink-0 h-full" />}
    </div>
  );
});
const MSButtons = memo(function MSButtons({ track, size = "md", onFlag }: { track: Track; size?: "sm" | "md"; onFlag: (id: string, key: "muted" | "solo") => void }) {
  const dim = size === "sm" ? "w-7 h-7 text-[10px]" : "w-8 h-8 text-xs";
  return (
    <div className="flex gap-1 shrink-0">
      <button onClick={() => onFlag(track.id, "muted")} title={track.muted ? "Quitar silencio" : "Silenciar esta pista"} className={`${dim} flex items-center justify-center rounded-lg font-bold border transition touch-manipulation ${track.muted ? "bg-rose-100 text-rose-600 border-rose-300 dark:bg-rose-900/30 dark:border-rose-800" : "bg-white text-zinc-600 border-zinc-300 hover:bg-zinc-100 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700"}`}>M</button>
      <button onClick={() => onFlag(track.id, "solo")} title={track.solo ? "Quitar solo" : "Sonar solo esta pista"} className={`${dim} flex items-center justify-center rounded-lg font-bold border transition touch-manipulation ${track.solo ? "bg-gradient-to-br from-amber-400 to-orange-500 text-white border-transparent shadow-[0_0_10px_rgba(251,191,36,.6)]" : "bg-white text-zinc-600 border-zinc-300 hover:bg-amber-50 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700"}`}>S</button>
    </div>
  );
});

// ═══════════════════════════════════════════════════════════════════════════
// FONDO · gradientes radiales suaves, sin filter:blur ni backdrop-filter
// ═══════════════════════════════════════════════════════════════════════════
type Quality = "high" | "balanced" | "light";
const QUALITY_LABEL: Record<Quality, string> = { high: "Alta", balanced: "Equilibrada", light: "Ligera" };
const GRAIN_URL = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='140' height='140' filter='url(%23n)' opacity='.55'/%3E%3C/svg%3E\")";
const Backdrop = memo(function Backdrop({ quality, drift }: { quality: Quality; drift: boolean }) {
  if (quality === "light") return null;
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="absolute inset-0" style={{ backgroundImage: "radial-gradient(58rem 40rem at 10% -10%, rgba(139,92,246,.30), transparent 62%), radial-gradient(52rem 38rem at 104% 20%, rgba(34,211,238,.24), transparent 64%), radial-gradient(46rem 34rem at 26% 110%, rgba(217,70,239,.22), transparent 62%)" }} />
      {quality === "high" && (
        <>
          <div className="absolute -left-48 -top-48 h-[46rem] w-[46rem] nx-drift-a" style={{ background: "radial-gradient(closest-side, rgba(139,92,246,.30), transparent 72%)", animationPlayState: drift ? "running" : "paused", willChange: "transform" }} />
          <div className="absolute -right-56 top-1/4 h-[42rem] w-[42rem] nx-drift-b" style={{ background: "radial-gradient(closest-side, rgba(34,211,238,.26), transparent 72%)", animationPlayState: drift ? "running" : "paused", willChange: "transform" }} />
        </>
      )}
      <div className="absolute inset-0 opacity-[0.045]" style={{ backgroundImage: GRAIN_URL, backgroundSize: "140px 140px" }} />
    </div>
  );
});

// ═══════════════════════════════════════════════════════════════════════════
// MEDICIÓN REAL DE RENDIMIENTO
// ═══════════════════════════════════════════════════════════════════════════
type DeviceTier = "low" | "mid" | "high" | "ultra";
type PerfStatus = "idle" | "ok" | "tight" | "saturated" | "throttled";
interface DeviceSignals { cores: number; memoryGB: number; heapMB: number; mobile: boolean; dpr: number; reducedMotion: boolean; uncertainty: number; }
interface PerfMetrics { commitP95: number; commitAvg: number; commits: number; busyMs: number; baselineMs: number; dropped: number; longMs: number; longCount: number; audioLoad: number | null; underruns: number; samples: number; }
interface CapacityInfo {
  maxTracks: number; recommended: number; uiCap: number; audioCap: number; memCap: number;
  binding: "ui" | "audio" | "memoria" | "techo"; source: "medido" | "estimado";
  msPerCell: number; cellsPerTrack: number; cellsFixed: number; budgetMs: number;
  perTrackMs: number; commitAt: (n: number) => number; wavBudgetMB: number;
}
const HARD_MAX_TRACKS = 32;
const MIN_TRACKS = 2;
const FRAME_SAFETY = 0.5;
const TIER_LABEL: Record<DeviceTier, string> = { low: "Básico", mid: "Medio", high: "Potente", ultra: "Alto rendimiento" };
const PRIOR_MS_PER_KCELL: Record<DeviceTier, number> = { low: 20, mid: 11, high: 6.5, ultra: 4.5 };
const EMPTY_METRICS: PerfMetrics = { commitP95: 0, commitAvg: 0, commits: 0, busyMs: 0, baselineMs: 16.7, dropped: 0, longMs: 0, longCount: 0, audioLoad: null, underruns: 0, samples: 0 };
const STATUS_STYLE: Record<PerfStatus, { chip: string; bar: string; dot: string; label: string; note: string }> = {
  idle: { chip: "bg-zinc-500/15 text-zinc-600 dark:text-zinc-300 border-zinc-500/30", bar: "bg-gradient-to-r from-zinc-400 to-zinc-500", dot: "bg-zinc-400", label: "En reposo", note: "Reproduce para medir en vivo." },
  ok: { chip: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30", bar: "bg-gradient-to-r from-emerald-400 to-cyan-500", dot: "bg-emerald-400", label: "Holgado", note: "Sobra presupuesto de frame." },
  tight: { chip: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30", bar: "bg-gradient-to-r from-amber-400 to-orange-500", dot: "bg-amber-400", label: "Ajustado", note: "Cerca del presupuesto: evita añadir muchas más pistas." },
  saturated: { chip: "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30", bar: "bg-gradient-to-r from-rose-500 to-red-600", dot: "bg-rose-400", label: "Saturado", note: "El hilo principal no da abasto: baja calidad o activa modo ligero." },
  throttled: { chip: "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/30", bar: "bg-gradient-to-r from-cyan-400 to-sky-500", dot: "bg-cyan-400", label: "Cadencia limitada", note: "El navegador va a menos Hz (batería / bajo consumo). No es saturación." },
};
const BINDING_LABEL: Record<CapacityInfo["binding"], string> = { ui: "Coste de dibujo medido", audio: "Voces de audio", memoria: "Memoria disponible", techo: `Techo de la app (${HARD_MAX_TRACKS})` };

function readDeviceSignals(): DeviceSignals {
  const nav: any = typeof navigator !== "undefined" ? navigator : {};
  const perfMem: any = typeof performance !== "undefined" ? (performance as any).memory : undefined;
  const coresRaw = Number(nav.hardwareConcurrency) || 0;
  const memRaw = Number(nav.deviceMemory) || 0;
  const heapMB = perfMem?.jsHeapSizeLimit ? perfMem.jsHeapSizeLimit / 1048576 : 0;
  const mm = typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia.bind(window) : null;
  const coarse = mm ? mm("(pointer: coarse)").matches : false;
  const small = typeof screen !== "undefined" ? Math.min(screen.width, screen.height) < 900 : false;
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(String(nav.userAgent ?? "")) || (coarse && small);
  let unknown = 0; if (!coresRaw) unknown++; if (!memRaw) unknown++;
  return {
    cores: coresRaw || (mobile ? 4 : 8), memoryGB: memRaw || (mobile ? 3 : 8), heapMB, mobile,
    dpr: typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1,
    reducedMotion: mm ? mm("(prefers-reduced-motion: reduce)").matches : false,
    uncertainty: unknown === 0 ? 1 : unknown === 1 ? 0.92 : 0.85,
  };
}
function tierFromSignals(s: DeviceSignals): DeviceTier {
  let score = 0;
  score += s.cores >= 12 ? 3 : s.cores >= 8 ? 2.5 : s.cores >= 6 ? 2 : s.cores >= 4 ? 1.2 : 0.5;
  score += s.memoryGB >= 8 ? 3 : s.memoryGB >= 4 ? 2 : s.memoryGB >= 2 ? 1 : 0.3;
  score += s.heapMB >= 3000 ? 1.5 : s.heapMB >= 1500 ? 1 : s.heapMB > 0 ? 0.4 : 0.8;
  if (s.mobile) score *= 0.55;
  if (s.dpr > 2.5) score *= 0.9;
  return score >= 6.5 ? "ultra" : score >= 4.5 ? "high" : score >= 2.6 ? "mid" : "low";
}
function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  return sorted[clamp(Math.floor(sorted.length * p), 0, sorted.length - 1)];
}
function estimateBaseline(deltas: number[]): number {
  if (deltas.length < 8) return 16.7;
  const s = [...deltas].sort((a, b) => a - b);
  const fast = percentile(s, 0.1) || 16.7;
  const known = [4.17, 8.33, 11.11, 16.67, 33.33, 50];
  let best = fast, bestD = Infinity;
  for (const k of known) { const d = Math.abs(k - fast) / k; if (d < bestD) { bestD = d; best = k; } }
  return bestD < 0.22 ? best : fast;
}
function statusOf(m: PerfMetrics, playing: boolean): PerfStatus {
  if (!playing && m.commits < 2) return "idle";
  const baseline = m.baselineMs || 16.7;
  const frameUse = m.commitP95 / baseline;
  const occ = m.busyMs / 1000;
  if (frameUse > 0.85 || occ > 0.55 || m.longCount >= 2 || m.underruns > 0 || (m.audioLoad !== null && m.audioLoad > 0.85)) return "saturated";
  if (frameUse > 0.5 || occ > 0.3 || m.dropped > 0.2 || (m.audioLoad !== null && m.audioLoad > 0.6)) return "tight";
  if (baseline >= 30 && frameUse < 0.35 && occ < 0.2 && m.dropped < 0.15) return "throttled";
  return "ok";
}
interface UsePerfArgs {
  active: boolean; playing: boolean; trackCount: number;
  visibleSteps: number; notationPerTrack: number; scoreOpen: boolean; lite: boolean;
  getAudioContext?: () => AudioContext | null;
}
function useNexusPerf(args: UsePerfArgs) {
  const [signals, setSignals] = useState<DeviceSignals | null>(null);
  const [metrics, setMetrics] = useState<PerfMetrics>(EMPTY_METRICS);
  const [history, setHistory] = useState<number[]>([]);
  const [adaptive, setAdaptive] = useState(1);
  const commitsRef = useRef<{ t: number; ms: number }[]>([]);
  const framesRef = useRef<number[]>([]);
  const longRef = useRef<{ t: number; ms: number }[]>([]);
  const underrunsRef = useRef(0);
  const streakRef = useRef({ bad: 0, good: 0 });
  const argsRef = useRef(args); argsRef.current = args;

  const pushCommit = useCallback((ms: number) => {
    if (!isFinite(ms) || ms < 0) return;
    const t = now();
    const arr = commitsRef.current;
    arr.push({ t, ms });
    while (arr.length && t - arr[0].t > 3000) arr.shift();
    if (arr.length > 400) arr.splice(0, arr.length - 400);
  }, []);
  const pushFrameDelta = useCallback((d: number) => {
    if (d > 0 && d < 500) framesRef.current.push(d);
    if (framesRef.current.length > 300) framesRef.current.shift();
  }, []);

  useEffect(() => { setSignals(readDeviceSignals()); }, []);
  useEffect(() => {
    if (!args.active) { framesRef.current = []; longRef.current = []; return; }
    let po: PerformanceObserver | null = null;
    try {
      po = new PerformanceObserver(list => { const t = now(); for (const e of list.getEntries()) longRef.current.push({ t, ms: e.duration }); });
      po.observe({ entryTypes: ["longtask"] } as any);
    } catch { po = null; }
    let rc: any = null;
    try { rc = (argsRef.current.getAudioContext?.() as any)?.renderCapacity ?? null; } catch { rc = null; }
    const onUnderrun = () => { underrunsRef.current++; };
    if (rc) { try { rc.updateInterval = 500; const p = rc.start?.(); if (p && typeof p.catch === "function") p.catch(() => {}); rc.addEventListener?.("underrun", onUnderrun); } catch {} }
    const id = window.setInterval(() => {
      const t = now();
      const cs = commitsRef.current.filter(c => t - c.t <= 1000);
      const costs = cs.map(c => c.ms).sort((a, b) => a - b);
      const busyMs = Math.min(1000, cs.reduce((a, c) => a + c.ms, 0));
      const ls = longRef.current.filter(l => t - l.t <= 1000);
      longRef.current = ls;
      const longMs = ls.reduce((a, l) => a + l.ms, 0);
      const frames = framesRef.current;
      const baselineMs = estimateBaseline(frames);
      const dropped = frames.length ? frames.filter(d => d > baselineMs * 1.6).length / frames.length : 0;
      let audioLoad: number | null = null;
      if (rc) { const v = Number(rc.averageLoad); audioLoad = isFinite(v) ? v : null; }
      const m: PerfMetrics = {
        commitP95: percentile(costs, 0.95), commitAvg: costs.length ? costs.reduce((a, b) => a + b, 0) / costs.length : 0,
        commits: cs.length, busyMs: Math.max(busyMs, Math.min(1000, longMs)),
        baselineMs, dropped, longMs, longCount: ls.length,
        audioLoad, underruns: underrunsRef.current, samples: commitsRef.current.length,
      };
      underrunsRef.current = 0;
      framesRef.current = [];
      setMetrics(m);
      setHistory(h => [...h.slice(-47), m.commitP95]);
      const st = statusOf(m, true);
      if (st === "saturated") { streakRef.current.bad++; streakRef.current.good = 0; }
      else if (st === "ok" || st === "throttled") { streakRef.current.good++; streakRef.current.bad = 0; }
      if (streakRef.current.bad >= 2) { streakRef.current.bad = 0; setAdaptive(a => Math.max(0.5, +(a - 0.15).toFixed(3))); }
      if (streakRef.current.good >= 3) { streakRef.current.good = 0; setAdaptive(a => Math.min(1, +(a + 0.15).toFixed(3))); }
    }, 1000);
    return () => {
      window.clearInterval(id); po?.disconnect();
      try { rc?.removeEventListener?.("underrun", onUnderrun); const p = rc?.stop?.(); if (p && typeof p.catch === "function") p.catch(() => {}); } catch {}
    };
  }, [args.active]);

  const tier = useMemo(() => (signals ? tierFromSignals(signals) : "mid"), [signals]);
  const status: PerfStatus = args.active ? statusOf(metrics, args.playing) : "idle";
  const capacity: CapacityInfo = useMemo(() => {
    const s = signals ?? readDeviceSignals();
    const cellsPerTrack = Math.max(1, args.visibleSteps + (args.lite ? 0 : args.notationPerTrack * 3) + (args.scoreOpen && !args.lite ? args.notationPerTrack * 2.5 : 0));
    const cellsFixed = args.visibleSteps + 60;
    const totalCells = cellsFixed + Math.max(1, args.trackCount) * cellsPerTrack;
    const measured = metrics.samples >= 6 && metrics.commitP95 > 0.05;
    const msPerCell = measured ? clamp(metrics.commitP95 / totalCells, 0.0002, 0.6) : (PRIOR_MS_PER_KCELL[tier] / 1000) * s.uncertainty;
    const baseline = metrics.baselineMs || 16.7;
    const budgetMs = baseline * FRAME_SAFETY * adaptive;
    const uiCap = Math.floor((budgetMs / msPerCell - cellsFixed) / cellsPerTrack);
    const audioCap = clamp(Math.round((6 + s.cores * 3) * (s.mobile ? 0.7 : 1)), 8, 64);
    const memCap = clamp(Math.floor((s.memoryGB * 1024 * 0.12) / 1.1), 6, 64);
    const raw = Math.min(uiCap, audioCap, memCap, HARD_MAX_TRACKS);
    const maxTracks = clamp(raw, MIN_TRACKS, HARD_MAX_TRACKS);
    const binding: CapacityInfo["binding"] = raw >= HARD_MAX_TRACKS ? "techo" : uiCap <= audioCap && uiCap <= memCap ? "ui" : audioCap <= memCap ? "audio" : "memoria";
    const wavBudgetMB = clamp(s.heapMB ? s.heapMB * 0.22 : s.memoryGB * 1024 * 0.1, 48, 320);
    return {
      maxTracks, recommended: Math.max(MIN_TRACKS, Math.floor(maxTracks * 0.75)),
      uiCap, audioCap, memCap, binding, source: measured ? "medido" : "estimado",
      msPerCell, cellsPerTrack, cellsFixed, budgetMs,
      perTrackMs: cellsPerTrack * msPerCell,
      commitAt: (n: number) => (cellsFixed + n * cellsPerTrack) * msPerCell,
      wavBudgetMB,
    };
  }, [signals, tier, adaptive, metrics.samples, metrics.commitP95, metrics.baselineMs, args.visibleSteps, args.notationPerTrack, args.scoreOpen, args.lite, args.trackCount]);

  const recalibrate = useCallback(() => {
    commitsRef.current = []; framesRef.current = []; longRef.current = [];
    streakRef.current = { bad: 0, good: 0 };
    setAdaptive(1); setHistory([]); setMetrics(EMPTY_METRICS); setSignals(readDeviceSignals());
  }, []);
  const frameUse = metrics.commitP95 > 0 ? metrics.commitP95 / (metrics.baselineMs || 16.7) : capacity.commitAt(args.trackCount) / (metrics.baselineMs || 16.7);
  return { ready: signals !== null, signals, tier, tierLabel: TIER_LABEL[tier], metrics, history, status, capacity, adaptive, frameUse, occupancy: metrics.busyMs / 1000, pushCommit, pushFrameDelta, recalibrate };
}
type NexusPerf = ReturnType<typeof useNexusPerf>;

const Sparkline = ({ values, budget }: { values: number[]; budget: number }) => {
  const w = 260, h = 46;
  if (values.length < 2) return <div className="h-[46px] flex items-center justify-center text-[11px] text-zinc-400">Esperando muestras…</div>;
  const max = Math.max(budget, ...values, 0.5) * 1.15;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - (v / max) * h}`).join(" ");
  const yB = h - (budget / max) * h;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-[46px]" preserveAspectRatio="none">
      <defs><linearGradient id="nxSpark" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stopColor="#22d3ee" /><stop offset="60%" stopColor="#a78bfa" /><stop offset="100%" stopColor="#e879f9" /></linearGradient></defs>
      <line x1="0" y1={yB} x2={w} y2={yB} stroke="#f43f5e" strokeWidth="1" strokeDasharray="4 4" opacity="0.6" />
      <polyline points={pts} fill="none" stroke="url(#nxSpark)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
};
const CapacityBadge = ({ perf, trackCount, onOpen }: { perf: NexusPerf; trackCount: number; onOpen: () => void }) => {
  if (!perf.ready) return null;
  const st = STATUS_STYLE[perf.status];
  const use = clamp(perf.frameUse * 100, 0, 100);
  return (
    <button onClick={onOpen} title={`${st.label} · commit ${fmtMs(perf.metrics.commitP95 || perf.capacity.commitAt(trackCount))} ms · ${perf.capacity.source}`}
      className={`inline-flex items-center gap-1.5 pl-2 pr-2 py-1 rounded-lg border text-[10px] font-bold transition touch-manipulation hover:brightness-110 ${st.chip}`}>
      <GaugeIcon size={12} />
      <span className="font-mono">{trackCount}/{perf.capacity.maxTracks}</span>
      <span className="hidden sm:inline opacity-70">· {fmtPct(use)}%</span>
      <span className="w-8 h-1.5 rounded-full bg-zinc-300/70 dark:bg-zinc-700/70 overflow-hidden">
        <span className={`block h-full rounded-full ${st.bar}`} style={{ width: `${Math.max(4, use)}%` }} />
      </span>
    </button>
  );
};
const CapacityPanel = ({ perf, trackCount, lite, onLite, quality, onQuality, autoTune, onAutoTune, onClose, visibleSteps, totalSteps, stepsPerSecond, effFigureName, measures }: { perf: NexusPerf; trackCount: number; lite: boolean; onLite: (v: boolean) => void; quality: Quality; onQuality: (q: Quality) => void; autoTune: boolean; onAutoTune: (v: boolean) => void; onClose: () => void; visibleSteps: number; totalSteps: number; stepsPerSecond: number; effFigureName: string; measures: number; }) => {
  const st = STATUS_STYLE[perf.status];
  const cap = perf.capacity; const m = perf.metrics;
  const commit = m.commitP95 || cap.commitAt(trackCount);
  const baseline = m.baselineMs || 16.7;
  const usePct = clamp((commit / baseline) * 100, 0, 150);
  const R = 52, ARC = Math.PI * R;
  const hz = Math.round(1000 / baseline);
  const rows: { k: string; v: string }[] = [
    { k: "Núcleos lógicos", v: perf.signals ? String(perf.signals.cores) : "–" },
    { k: "Memoria", v: perf.signals ? `${perf.signals.memoryGB} GB` : "–" },
    { k: "Nivel del equipo", v: perf.tierLabel },
    { k: "Fuente del cálculo", v: cap.source === "medido" ? "Medido en vivo" : "Estimación previa" },
    { k: "Commit p95", v: `${fmtMs(commit)} ms` },
    { k: "Presupuesto de frame", v: `${fmtMs(cap.budgetMs)} ms` },
    { k: "Coste por pista", v: `${fmtMs(cap.perTrackMs)} ms` },
    { k: "Ventana dibujada", v: `${visibleSteps} de ${totalSteps} pasos` },
    { k: "Cuadrícula", v: `${effFigureName} · ${measures} ${compasesWord(measures)}` },
    { k: "Velocidad", v: `${stepsPerSecond.toFixed(1)} pasos/s` },
    { k: "Margen adaptativo", v: `${Math.round(perf.adaptive * 100)} %` },
    { k: "Techo WAV", v: `${Math.round(cap.wavBudgetMB)} MB` },
  ];
  const toggleCls = (on: boolean) => `w-full flex items-center gap-3 p-3 rounded-xl border text-left transition touch-manipulation ${on ? "bg-gradient-to-r from-cyan-500/15 to-violet-600/15 border-cyan-400/50" : "bg-white dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 hover:border-violet-400"}`;
  const switchCls = (on: boolean) => `shrink-0 w-11 h-6 rounded-full p-0.5 transition ${on ? "bg-gradient-to-r from-cyan-500 to-violet-600" : "bg-zinc-300 dark:bg-zinc-700"}`;
  return (
    <div className="fixed inset-0 z-[55] bg-black/75 flex items-end sm:items-center justify-center sm:p-4" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label="Rendimiento del dispositivo" className="bg-white dark:bg-zinc-900 w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto nx-scroll rounded-t-2xl sm:rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-2xl">
        <div className="flex items-center justify-between p-4 border-b border-zinc-200 dark:border-zinc-800 bg-gradient-to-r from-cyan-500/10 via-violet-600/10 to-fuchsia-600/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="shrink-0 w-10 h-10 rounded-xl flex items-center justify-center text-white bg-gradient-to-br from-cyan-500 via-violet-600 to-fuchsia-600 shadow-[0_0_18px_rgba(139,92,246,.45)]"><GaugeIcon size={20} /></span>
            <div className="min-w-0">
              <h2 className="text-lg font-black leading-tight">Rendimiento real</h2>
              <p className="text-xs text-zinc-500 truncate">Un reloj, ventana visible y dibujo imperativo</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 rounded-full transition touch-manipulation" title="Cerrar (Esc)"><CloseIcon /></button>
        </div>
        <div className="p-4 space-y-4">
          <div className="flex flex-col sm:flex-row items-center gap-4 p-4 rounded-xl bg-zinc-100/80 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800">
            <svg viewBox="0 0 140 86" className="w-[190px] shrink-0 text-zinc-900 dark:text-zinc-100">
              <defs><linearGradient id="nxGauge" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stopColor="#22d3ee" /><stop offset="52%" stopColor="#a78bfa" /><stop offset="100%" stopColor="#f43f5e" /></linearGradient></defs>
              <path d="M18 70 A52 52 0 0 1 122 70" fill="none" stroke="currentColor" strokeWidth="12" strokeLinecap="round" opacity={0.14} />
              <path d="M18 70 A52 52 0 0 1 122 70" fill="none" stroke="url(#nxGauge)" strokeWidth="12" strokeLinecap="round"
                strokeDasharray={`${ARC} ${ARC}`} strokeDashoffset={ARC * (1 - Math.min(1, usePct / 100))} style={{ transition: "stroke-dashoffset .5s cubic-bezier(.2,.9,.3,1)" }} />
              <text x="70" y="60" textAnchor="middle" fontSize="25" fontWeight="800" fill="currentColor">{fmtPct(usePct)}%</text>
              <text x="70" y="76" textAnchor="middle" fontSize="8" fontWeight="700" fill="currentColor" opacity={0.55}>DEL FRAME USADO</text>
            </svg>
            <div className="flex-1 w-full space-y-2">
              <div className={`inline-flex items-center gap-2 px-2.5 py-1 rounded-lg border text-xs font-bold ${st.chip}`}>
                <span className={`w-2 h-2 rounded-full ${st.dot} ${perf.status === "saturated" ? "nx-blink" : ""}`} />{st.label}
                <span className="opacity-70 font-normal">· {cap.source}</span>
              </div>
              <p className="text-sm text-zinc-600 dark:text-zinc-300">
                Dibujar esta pantalla cuesta <strong className="text-violet-600 dark:text-violet-300">{fmtMs(commit)} ms</strong> y el navegador da <strong>{fmtMs(baseline)} ms</strong> por frame ({hz} Hz). {st.note}
              </p>
              <p className="text-[11px] text-zinc-500">
                Caben <strong>{cap.maxTracks} pistas</strong> ({cap.recommended} cómodas). Limita: <strong>{BINDING_LABEL[cap.binding]}</strong>.
              </p>
            </div>
          </div>
          <div className="p-3 rounded-xl bg-zinc-100/70 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800">
            <div className="flex items-center justify-between mb-1">
              <h3 className="text-xs font-bold uppercase text-zinc-500">Coste de dibujo · últimos 48 s</h3>
              <span className="text-[10px] text-rose-500 font-semibold">— presupuesto</span>
            </div>
            <Sparkline values={perf.history} budget={cap.budgetMs} />
          </div>
          <div>
            <h3 className="text-xs font-bold uppercase text-zinc-500 mb-2">Telemetría en vivo</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                { k: "Refresco", v: `${hz} Hz`, warn: false },
                { k: "Frames largos", v: `${Math.round(m.dropped * 100)} %`, warn: m.dropped > 0.2 },
                { k: "Hilo principal", v: `${fmtPct(perf.occupancy * 100)} %`, warn: perf.occupancy > 0.4 },
                { k: "Tareas >50 ms", v: String(m.longCount), warn: m.longCount >= 1 },
                { k: "Commits/s", v: String(m.commits), warn: false },
                { k: "Commit medio", v: `${fmtMs(m.commitAvg)} ms`, warn: false },
                { k: "Carga audio", v: m.audioLoad === null ? "no expuesta" : `${Math.round(m.audioLoad * 100)} %`, warn: (m.audioLoad ?? 0) > 0.6 },
                { k: "Cortes audio", v: String(m.underruns), warn: m.underruns > 0 },
              ].map(x => (
                <div key={x.k} className={`p-2.5 rounded-lg border ${x.warn ? "bg-amber-500/10 border-amber-500/30" : "bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800"}`}>
                  <div className="text-[9px] font-bold uppercase tracking-wider text-zinc-500">{x.k}</div>
                  <div className={`font-mono text-sm font-black ${x.warn ? "text-amber-600 dark:text-amber-300" : "text-zinc-800 dark:text-zinc-100"}`}>{x.v}</div>
                </div>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] text-zinc-500">La reproducción ya no re-renderiza la cuadrícula: el playhead y los destellos se pintan por transform. Un refresco de 30 Hz con hilo libre es ahorro de batería, no saturación.</p>
          </div>
          <div>
            <h3 className="text-xs font-bold uppercase text-zinc-500 mb-2">Medición</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-1.5 p-3 rounded-xl bg-zinc-100/70 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800">
              {rows.map(r => (
                <div key={r.k} className="flex items-baseline justify-between gap-2 text-[11px]">
                  <span className="text-zinc-500 truncate">{r.k}</span>
                  <span className="font-mono font-bold text-zinc-800 dark:text-zinc-100 shrink-0">{r.v}</span>
                </div>
              ))}
            </div>
          </div>
          <div>
            <h3 className="text-xs font-bold uppercase text-zinc-500 mb-2">Calidad visual</h3>
            <div className="grid grid-cols-3 gap-2">
              {(["high", "balanced", "light"] as Quality[]).map(q => (
                <button key={q} onClick={() => onQuality(q)}
                  className={`py-2.5 rounded-lg border text-xs font-bold transition touch-manipulation ${quality === q ? "bg-gradient-to-br from-violet-600 to-fuchsia-600 border-transparent text-white shadow-[0_0_14px_rgba(139,92,246,.4)]" : "bg-white dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-violet-400"}`}>
                  {QUALITY_LABEL[q]}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] text-zinc-500">Alta añade luces en movimiento; Equilibrada las deja fijas; Ligera usa superficies planas. Ninguna usa desenfoque en vivo.</p>
          </div>
          <button onClick={() => onLite(!lite)} className={toggleCls(lite)}>
            <span className={`shrink-0 w-9 h-9 rounded-lg flex items-center justify-center ${lite ? "text-white bg-gradient-to-br from-cyan-500 to-violet-600" : "text-zinc-400 bg-zinc-100 dark:bg-zinc-900"}`}><BoltIcon size={16} /></span>
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-bold">Modo ligero {lite ? "· activado" : ""}</span>
              <span className="block text-[11px] text-zinc-500">Oculta la fila de notación y los destellos. Cuadrícula, audio y score intactos.</span>
            </span>
            <span className={switchCls(lite)}><span className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${lite ? "translate-x-5" : ""}`} /></span>
          </button>
          <button onClick={() => onAutoTune(!autoTune)} className={toggleCls(autoTune)}>
            <span className={`shrink-0 w-9 h-9 rounded-lg flex items-center justify-center ${autoTune ? "text-white bg-gradient-to-br from-emerald-500 to-cyan-600" : "text-zinc-400 bg-zinc-100 dark:bg-zinc-900"}`}><GaugeIcon size={16} /></span>
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-bold">Auto-ajuste {autoTune ? "· activado" : ""}</span>
              <span className="block text-[11px] text-zinc-500">Solo con saturación real: baja calidad y luego activa modo ligero. Nunca borra pistas.</span>
            </span>
            <span className={switchCls(autoTune)}><span className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${autoTune ? "translate-x-5" : ""}`} /></span>
          </button>
        </div>
        <div className="p-4 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 flex gap-3">
          <button onClick={perf.recalibrate} className="flex-1 py-2.5 rounded-lg text-sm font-bold bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 transition touch-manipulation">Recalibrar</button>
          <button onClick={onClose} className="flex-1 py-2.5 rounded-lg text-sm font-bold bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:brightness-110 text-white transition shadow-[0_0_18px_rgba(139,92,246,.4)] touch-manipulation">Entendido</button>
        </div>
      </div>
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════════════
// COMPONENTE PRINCIPAL
// ═══════════════════════════════════════════════════════════════════════════
interface Toast { msg: string; action?: { label: string; fn: () => void } }
interface HistoryEntry { tracks: Track[]; baseFigure: Figure; timeSig: { beats: number; division: number }; measures: number; grid: { ms: number; measures: number } }
interface PulseEvent { time: number; step: number; tracks: string[]; countIn?: number }
let NEXUS_INSTANCES = 0;

export default function RhythmPage() {
  const renderStartRef = useRef(0);
  renderStartRef.current = now();

  const clockRef = useRef<NexusClock | null>(null);
  if (!clockRef.current) clockRef.current = new NexusClock();
  const clock = clockRef.current;

  const [bpm, setBpm] = useState(90);
  const [timeSig, setTimeSig] = useState({ beats: 4, division: 4 });
  const [baseFigure, setBaseFigure] = useState<Figure>("sixteenth");
  const [measures, setMeasures] = useState(2);
  const [isPlaying, setIsPlaying] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showFullScore, setShowFullScore] = useState(false);
  const [showPerf, setShowPerf] = useState(false);
  const [quality, setQuality] = useState<Quality>("balanced");
  const [lite, setLite] = useState(false);
  const [autoTune, setAutoTune] = useState(true);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [exporting, setExporting] = useState<ExportScope | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [countIn, setCountIn] = useState(true);
  const [masterMute, setMasterMute] = useState(false);
  const [metronomeOn, setMetronomeOn] = useState(false);
  const [metroVolume, setMetroVolume] = useState(-6);
  const [loopEnabled, setLoopEnabled] = useState(true);
  const [loopStart, setLoopStart] = useState(1);
  const [loopEnd, setLoopEnd] = useState(2);
  const [focusedTrackId, setFocusedTrackId] = useState<string | null>(null);
  const [canUndo, setCanUndo] = useState(false);
  const [win, setWin] = useState({ start: 0, count: 64 });
  const [viewportPx, setViewportPx] = useState(900);
  const [randomSettings, setRandomSettings] = useState({ density: 35, minFigure: "whole" as Figure, activeInstruments: ["kick", "snare", "hihat-closed"] as InstrumentType[], clearUnselected: false });
  const [tracks, setTracks] = useState<Track[]>([
    { id: "1", type: "kick", label: "Bombo", emoji: "🥁", volume: -2, muted: false, solo: false, steps: seedSteps([0, 8, 16, 24]) },
    { id: "2", type: "snare", label: "Caja", emoji: "🪘", volume: -3, muted: false, solo: false, steps: seedSteps([4, 12, 20, 28]) },
    { id: "3", type: "hihat-closed", label: "Hi-Hat", emoji: "🔔", volume: -5, muted: false, solo: false, steps: seedSteps([0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30]) },
  ]);

  const tracksRef = useRef<Track[]>(tracks);
  const isPlayingRef = useRef(false);
  const metronomeRef = useRef(metronomeOn);
  const metroVolRef = useRef(metroVolume);
  const liteRef = useRef(lite);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const gridInnerRef = useRef<HTMLDivElement>(null);
  const gridPlayRef = useRef<HTMLDivElement>(null);
  const modalBodyRef = useRef<HTMLDivElement>(null);
  const fullBodyRef = useRef<HTMLDivElement>(null);
  const laneRef = useRef<HTMLDivElement>(null);
  const loopDragRef = useRef<{ mode: "new" | "start" | "end"; anchor: number } | null>(null);
  const loopAnchorRef = useRef<number | null>(null);
  const sequenceRef = useRef<any>(null);
  const metroSeqRef = useRef<any>(null);
  const countInSeqRef = useRef<any>(null);
  const synthsRef = useRef<Map<string, { type: InstrumentType; synth: any; vol: number }>>(new Map());
  const metroSynthRef = useRef<any>(null);
  const userScrolledRef = useRef(0);
  const historyRef = useRef<HistoryEntry[]>([]);
  const toggleCacheRef = useRef(new Map<string, (i: number) => void>());
  const editCacheRef = useRef(new Map<string, (el: NotationElement) => void>());
  const notationCacheRef = useRef(new Map<string, { steps: boolean[]; meter: Meter; measures: number; out: NotationElement[] }>());
  const queueRef = useRef<PulseEvent[]>([]);
  const flashRef = useRef(new Map<string, number>());
  const rowFlashRef = useRef(new Map<string, HTMLDivElement>());
  const laneFlashRef = useRef(new Map<string, HTMLDivElement>());
  const rowHlRef = useRef(new Map<string, HTMLDivElement>());
  const lastHlIdxRef = useRef(new Map<string, number>());
  const pausedStepRef = useRef(-1);
  const countInValRef = useRef(0);
  const lastAutoScrollRef = useRef(0);
  const viewportPxRef = useRef(900);
  const winRef = useRef(win);
  const lastScrollRef = useRef(-1);

  const effIdx = Math.max(FIGURE_ORDER.indexOf(baseFigure), Math.round(Math.log2(timeSig.division)));
  const effFigure = FIGURE_ORDER[effIdx];
  const meter = useMemo(() => makeMeter(timeSig.beats, timeSig.division, effIdx), [timeSig.beats, timeSig.division, effIdx]);
  const totalSteps = meter.measureSteps * measures;
  const totalStepsRef = useRef(totalSteps);
  const regionStartStep = loopEnabled ? (loopStart - 1) * meter.measureSteps : 0;
  const regionSteps = Math.max(1, loopEnabled ? (Math.min(loopEnd, measures) - loopStart + 1) * meter.measureSteps : totalSteps);
  const playOffsetSteps = countIn ? meter.measureSteps : 0;
  const regionRef = useRef({ start: regionStartStep, count: regionSteps, offset: playOffsetSteps });
  const ticksPerStepRef = useRef((Tone.Transport.PPQ * 4) / Math.pow(2, effIdx));
  const meterRef = useRef(meter); meterRef.current = meter;
  const measuresRef = useRef(measures); measuresRef.current = measures;

  // Notación diferida + memoizada por pista: editar una celda no recalcula las demás
  const deferredTracks = useDeferredValue(tracks);
  const notations = useMemo(() => deferredTracks.map(t => {
    const c = notationCacheRef.current.get(t.id);
    if (c && c.steps === t.steps && c.meter === meter && c.measures === measures) return c.out;
    const out = patternToNotation(t.steps, meter, measures);
    notationCacheRef.current.set(t.id, { steps: t.steps, meter, measures, out });
    return out;
  }), [deferredTracks, meter, measures]);
  const notationIdx = useMemo(() => notations.map(n => {
    const arr = new Int32Array(totalSteps).fill(-1);
    n.forEach((el, i) => { for (let s = el.startStep; s < el.endStep && s < totalSteps; s++) arr[s] = i; });
    return arr;
  }), [notations, totalSteps]);
  const notationIdxRef = useRef(notationIdx); notationIdxRef.current = notationIdx;
  const notationsRef = useRef(notations); notationsRef.current = notations;
  const deferredIdsRef = useRef(deferredTracks.map(t => t.id)); deferredIdsRef.current = deferredTracks.map(t => t.id);
  const hitCounts = useMemo(() => tracks.map(t => t.steps.reduce((a, b) => a + (b ? 1 : 0), 0)), [tracks]);
  const avgNotation = useMemo(() => (notations.length ? notations.reduce((a, n) => a + n.length, 0) / notations.length : 0), [notations]);
  const anySolo = tracks.some(t => t.solo);
  const isAudible = useCallback((t: Track) => (anySolo ? t.solo : !t.muted), [anySolo]);
  const stepsPerSecond = (bpm / 60) * (Math.pow(2, effIdx) / 4);
  const reducedFx = lite || quality === "light";
  const reducedFxRef = useRef(reducedFx); reducedFxRef.current = reducedFx;

  const getRawAudioContext = useCallback((): AudioContext | null => {
    try { return ((Tone.getContext() as unknown as { rawContext?: AudioContext }).rawContext as AudioContext) ?? null; } catch { return null; }
  }, []);
  const perf = useNexusPerf({
    active: isPlaying || showPerf, playing: isPlaying, trackCount: tracks.length,
    visibleSteps: Math.min(win.count, totalSteps), notationPerTrack: avgNotation,
    scoreOpen: showFullScore || !!focusedTrackId, lite, getAudioContext: getRawAudioContext,
  });
  const maxTracks = perf.capacity.maxTracks;
  const freeSlots = Math.max(0, maxTracks - tracks.length);
  const pushCommitRef = useRef(perf.pushCommit); pushCommitRef.current = perf.pushCommit;
  const pushDeltaRef = useRef(perf.pushFrameDelta); pushDeltaRef.current = perf.pushFrameDelta;
  const perfActiveRef = useRef(isPlaying || showPerf); perfActiveRef.current = isPlaying || showPerf;

  useLayoutEffect(() => { pushCommitRef.current(now() - renderStartRef.current); });

  useEffect(() => { tracksRef.current = tracks; }, [tracks]);
  useEffect(() => { isPlayingRef.current = isPlaying; }, [isPlaying]);
  useEffect(() => { metronomeRef.current = metronomeOn; }, [metronomeOn]);
  useEffect(() => { liteRef.current = lite; }, [lite]);
  useEffect(() => { totalStepsRef.current = totalSteps; }, [totalSteps]);
  useEffect(() => { winRef.current = win; }, [win]);
  useEffect(() => { viewportPxRef.current = viewportPx; }, [viewportPx]);
  useEffect(() => { regionRef.current = { start: regionStartStep, count: regionSteps, offset: playOffsetSteps }; }, [regionStartStep, regionSteps, playOffsetSteps]);
  useEffect(() => { ticksPerStepRef.current = (Tone.Transport.PPQ * 4) / Math.pow(2, effIdx); }, [effIdx]);
  useEffect(() => { Tone.Destination.mute = masterMute; }, [masterMute]);
  useEffect(() => { document.title = `${APP_NAME} · Lectura rítmica`; }, []);
  useEffect(() => { metroVolRef.current = metroVolume; if (metroSynthRef.current && !metroSynthRef.current.disposed) metroSynthRef.current.volume.value = metroVolume; }, [metroVolume]);
  useEffect(() => { if (typeof window !== "undefined" && window.innerWidth < 640) setControlsVisible(false); }, []);
  useEffect(() => { if (!toast) return; const t = window.setTimeout(() => setToast(null), toast.action ? 6500 : 2800); return () => window.clearTimeout(t); }, [toast]);
  useEffect(() => {
    NEXUS_INSTANCES++;
    if (NEXUS_INSTANCES > 1) console.warn(`[${APP_NAME}] Hay ${NEXUS_INSTANCES} instancias montadas.`);
    return () => { NEXUS_INSTANCES--; };
  }, []);
  useEffect(() => {
    try {
      Tone.Draw.expiration = 0.12;   // lo visual que llega tarde se descarta, no se acumula
      Tone.Draw.anticipation = 0.008;
    } catch {}
  }, []);
  useEffect(() => {
    if (!perf.ready) return;
    if (perf.signals?.reducedMotion) setQuality("light");
    try { Tone.getContext().lookAhead = perf.tier === "low" ? 0.22 : perf.tier === "mid" ? 0.16 : 0.12; } catch {}
  }, [perf.ready, perf.tier, perf.signals?.reducedMotion]);
  useEffect(() => {
    if (!autoTune || perf.status !== "saturated") return;
    if (quality === "high") { setQuality("balanced"); setToast({ msg: "Auto-ajuste: calidad equilibrada" }); }
    else if (!lite) { setLite(true); setToast({ msg: "Auto-ajuste: modo ligero activado", action: { label: "Deshacer", fn: () => setLite(false) } }); }
    else if (quality !== "light") { setQuality("light"); setToast({ msg: "Auto-ajuste: calidad ligera" }); }
  }, [perf.status, autoTune, quality, lite]);

  const toggleLite = useCallback(() => { setLite(v => !v); }, []);
  const setLiteValue = useCallback((v: boolean) => { setLite(v); }, []);

  // Medición del viewport (cacheada: no se lee geometría en el bucle)
  useLayoutEffect(() => {
    const el = scrollContainerRef.current; if (!el) return;
    const ro = new ResizeObserver(entries => { const w = Math.floor(entries[0].contentRect.width); setViewportPx(prev => (Math.abs(prev - w) > 2 ? w : prev)); });
    ro.observe(el); return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const els = [scrollContainerRef.current, modalBodyRef.current, fullBodyRef.current].filter(Boolean) as HTMLElement[];
    const mark = () => { userScrolledRef.current = Date.now(); };
    els.forEach(el => { el.addEventListener("wheel", mark, { passive: true }); el.addEventListener("touchmove", mark, { passive: true }); el.addEventListener("pointerdown", mark); });
    return () => { els.forEach(el => { el.removeEventListener("wheel", mark); el.removeEventListener("touchmove", mark); el.removeEventListener("pointerdown", mark); }); };
  }, [focusedTrackId, showFullScore]);

  const gridRef = useRef({ ms: meter.measureSteps, measures });
  useEffect(() => {
    const prev = gridRef.current;
    const newMs = meter.measureSteps;
    const newTotal = newMs * measures;
    setTracks(ts => ts.map(t => {
      if (t.steps.length === newTotal) return t;
      const out = new Array(newTotal).fill(false);
      if (newMs !== prev.ms && prev.ms > 0) {
        const scale = newMs / prev.ms;
        const oldMeasures = Math.floor(t.steps.length / prev.ms);
        for (let m = 0; m < Math.min(oldMeasures, measures); m++) {
          for (let i = 0; i < prev.ms; i++) {
            if (t.steps[m * prev.ms + i]) { const ni = Math.round(i * scale); if (ni < newMs) out[m * newMs + ni] = true; }
          }
        }
      } else for (let i = 0; i < Math.min(t.steps.length, newTotal); i++) out[i] = !!t.steps[i];
      return { ...t, steps: out };
    }));
    gridRef.current = { ms: newMs, measures };
    if (scrollContainerRef.current) scrollContainerRef.current.scrollLeft = 0;
    setWin(w => ({ ...w, start: 0 }));
    lastHlIdxRef.current.clear();
  }, [meter.measureSteps, measures]);
  useEffect(() => { setLoopEnd(prev => Math.min(prev, measures)); setLoopStart(prev => Math.min(prev, measures)); }, [measures]);
  useEffect(() => {
    if (!focusedTrackId && !showCreate && !showHelp && !showFullScore && !showPerf) return;
    const handleKeyDown = (e: KeyboardEvent) => { if (e.key === "Escape") { setShowCreate(false); setShowHelp(false); setShowFullScore(false); setShowPerf(false); setFocusedTrackId(null); } };
    window.addEventListener("keydown", handleKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", handleKeyDown); document.body.style.overflow = prevOverflow; };
  }, [focusedTrackId, showCreate, showHelp, showFullScore, showPerf]);

  const pushHistory = useCallback(() => {
    historyRef.current.push({ tracks, baseFigure, timeSig, measures, grid: { ...gridRef.current } });
    if (historyRef.current.length > 30) historyRef.current.shift();
    setCanUndo(true);
  }, [tracks, baseFigure, timeSig, measures]);
  const undo = useCallback(() => {
    const h = historyRef.current.pop();
    if (!h) return;
    gridRef.current = h.grid;
    setTimeSig(h.timeSig); setBaseFigure(h.baseFigure); setMeasures(h.measures); setTracks(h.tracks);
    setCanUndo(historyRef.current.length > 0);
  }, []);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); undo(); } };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [undo]);

  const getSynthForTrack = useCallback((trackId: string, type: InstrumentType) => {
    const existing = synthsRef.current.get(trackId);
    if (existing && existing.type === type && !existing.synth.disposed) return existing;
    if (existing) { try { existing.synth.dispose(); } catch {} synthsRef.current.delete(trackId); }
    let synth: any;
    switch (type) {
      case "kick": case "tom-high": case "tom-low": synth = new Tone.MembraneSynth({ pitchDecay: 0.05, octaves: 4, envelope: { attack: 0.001, decay: 0.4, sustain: 0.01, release: 1 }, volume: -2 }).toDestination(); break;
      case "snare": case "clap": synth = new Tone.NoiseSynth({ noise: { type: type === "clap" ? "pink" : "white" }, envelope: { attack: 0.001, decay: type === "clap" ? 0.15 : 0.1, sustain: 0, release: 0.1 }, volume: -3 }).toDestination(); break;
      case "hihat-closed": case "hihat-open": synth = new Tone.NoiseSynth({ noise: { type: "white" }, envelope: { attack: 0.001, decay: type === "hihat-open" ? 0.3 : 0.05, sustain: 0, release: 0.1 }, volume: -5 }).toDestination(); break;
      case "clave": case "cowbell": case "rimshot": synth = new Tone.Synth({ oscillator: { type: type === "clave" ? "sine" : "square" }, envelope: { attack: 0.001, decay: 0.05, sustain: 0, release: 0.05 }, volume: -4 }).toDestination(); break;
      default: synth = new Tone.MembraneSynth().toDestination();
    }
    const entry = { type, synth, vol: NaN };
    synthsRef.current.set(trackId, entry);
    return entry;
  }, []);
  useEffect(() => {
    const ids = new Set(tracks.map(t => t.id));
    synthsRef.current.forEach((entry, id) => { if (!ids.has(id)) { try { entry.synth.dispose(); } catch {} synthsRef.current.delete(id); } });
    notationCacheRef.current.forEach((_, id) => { if (!ids.has(id)) notationCacheRef.current.delete(id); });
    toggleCacheRef.current.forEach((_, id) => { if (!ids.has(id)) toggleCacheRef.current.delete(id); });
    editCacheRef.current.forEach((_, id) => { if (!ids.has(id)) editCacheRef.current.delete(id); });
    flashRef.current.forEach((_, id) => { if (!ids.has(id)) flashRef.current.delete(id); });
    lastHlIdxRef.current.forEach((_, id) => { if (!ids.has(id)) lastHlIdxRef.current.delete(id); });
  }, [tracks]);
  const getMetroSynth = useCallback(() => {
    if (!metroSynthRef.current || metroSynthRef.current.disposed) {
      metroSynthRef.current = new Tone.Synth({ oscillator: { type: "triangle" }, envelope: { attack: 0.001, decay: 0.06, sustain: 0, release: 0.03 }, volume: metroVolRef.current }).toDestination();
    }
    return metroSynthRef.current;
  }, []);
  const finishPlayback = useCallback(() => {
    Tone.Transport.stop(); Tone.Transport.position = 0;
    queueRef.current = []; pausedStepRef.current = -1; countInValRef.current = 0;
    setIsPlaying(false);
  }, []);

  useEffect(() => {
    Tone.Transport.bpm.value = bpm;
    return () => {
      sequenceRef.current?.dispose(); sequenceRef.current = null;
      metroSeqRef.current?.dispose(); metroSeqRef.current = null;
      countInSeqRef.current?.dispose(); countInSeqRef.current = null;
      synthsRef.current.forEach(entry => { try { entry.synth.dispose(); } catch {} });
      synthsRef.current.clear();
      try { metroSynthRef.current?.dispose(); } catch {}
      metroSynthRef.current = null;
      queueRef.current = [];
      Tone.Destination.mute = false;
      Tone.Transport.stop(); Tone.Transport.cancel();
    };
  }, []);
  useEffect(() => { Tone.Transport.bpm.value = bpm; }, [bpm]);

  const setupSequence = useCallback(() => {
    sequenceRef.current?.dispose(); sequenceRef.current = null;
    metroSeqRef.current?.dispose(); metroSeqRef.current = null;
    countInSeqRef.current?.dispose(); countInSeqRef.current = null;
    Tone.Transport.cancel();
    Tone.Transport.loop = false;
    queueRef.current = [];
    const ms = meter.measureSteps;
    const rStart = loopEnabled ? (loopStart - 1) * ms : 0;
    const rCount = Math.max(1, loopEnabled ? (Math.min(loopEnd, measures) - loopStart + 1) * ms : totalSteps);
    const stepSec = Tone.Time(DURATION_MAP[effFigure]).toSeconds();
    const beatSec = stepSec * meter.beatSteps;
    const offsetSec = countIn ? ms * stepSec : 0;
    const metroSynth = getMetroSynth();
    const lastStep = rStart + rCount - 1;
    if (countIn) {
      countInSeqRef.current = new Tone.Sequence((time: number, i: number) => {
        const accent = i === 0;
        metroSynth.triggerAttackRelease(accent ? 1660 : 1100, "64n", time, accent ? 1 : 0.55);
        queueRef.current.push({ time, step: -1, tracks: [], countIn: i + 1 });
      }, Array.from({ length: meter.groups }, (_, i) => i), beatSec);
      countInSeqRef.current.loop = false;
      countInSeqRef.current.start(0);
      Tone.Transport.scheduleOnce((time: number) => { queueRef.current.push({ time, step: -1, tracks: [], countIn: 0 }); }, offsetSec);
    }
    const stepArray = Array.from({ length: rCount }, (_, i) => rStart + i);
    sequenceRef.current = new Tone.Sequence((time: number, step: number) => {
      const currentTracks = tracksRef.current;
      const solo = currentTracks.some(t => t.solo);
      const fired: string[] = [];
      for (const track of currentTracks) {
        if (!track.steps[step]) continue;
        if (!(solo ? track.solo : !track.muted)) continue;
        const entry = getSynthForTrack(track.id, track.type);
        const inst = INSTRUMENTS[track.type];
        if (entry.vol !== track.volume) { entry.synth.volume.value = track.volume; entry.vol = track.volume; }
        if (track.type === "snare" || track.type === "clap" || track.type.includes("hihat")) entry.synth.triggerAttackRelease(inst.duration, time, inst.velocity);
        else entry.synth.triggerAttackRelease(inst.note || "C2", inst.duration, time, inst.velocity);
        fired.push(track.id);
      }
      // El callback de audio sólo encola: ni setState ni DOM aquí.
      queueRef.current.push({ time, step, tracks: fired });
      if (!loopEnabled && step === lastStep) Tone.Draw.schedule(() => finishPlayback(), time + stepSec);
    }, stepArray, DURATION_MAP[effFigure]);
    sequenceRef.current.loop = loopEnabled;
    sequenceRef.current.start(offsetSec);
    const beatStart = rStart / meter.beatSteps;
    const beatCount = Math.max(1, Math.round(rCount / meter.beatSteps));
    metroSeqRef.current = new Tone.Sequence((time: number, i: number) => {
      if (!metronomeRef.current) return;
      const absBeat = beatStart + i;
      const accent = absBeat % meter.groups === 0;
      metroSynth.triggerAttackRelease(accent ? 1660 : 1100, "64n", time, accent ? 1 : 0.5);
    }, Array.from({ length: beatCount }, (_, i) => i), beatSec);
    metroSeqRef.current.loop = loopEnabled;
    metroSeqRef.current.start(offsetSec);
  }, [totalSteps, effFigure, meter.measureSteps, meter.beatSteps, meter.groups, loopEnabled, loopStart, loopEnd, measures, countIn, getSynthForTrack, getMetroSynth, finishPlayback]);

  useEffect(() => {
    const wasPlaying = isPlayingRef.current;
    const savedTicks = Tone.Transport.ticks;
    setupSequence();
    if (wasPlaying) {
      const tps = ticksPerStepRef.current;
      const offsetSteps = countIn ? meter.measureSteps : 0;
      const rel = Math.max(0, savedTicks / tps - offsetSteps);
      const within = loopEnabled ? rel % Math.max(1, regionSteps) : Math.min(rel, Math.max(0, totalSteps - 1));
      Tone.Transport.stop();
      Tone.Transport.ticks = (offsetSteps + within) * tps;
      Tone.Transport.start();
    }
  }, [setupSequence, loopEnabled, regionSteps, countIn, meter.measureSteps, totalSteps]);

  // ── BUCLE ÚNICO: drena el buffer, mueve playheads, pinta destellos y ventana ──
  useEffect(() => {
    let raf = 0; let last = now();
    const loop = () => {
      const t = now();
      const dt = Math.min(64, t - last); last = t;
      if (perfActiveRef.current) pushDeltaRef.current(dt);
      const playing = isPlayingRef.current;
      const audioNow = Tone.now();
      const q = queueRef.current;
      let drained = false;
      while (q.length && q[0].time <= audioNow) {
        const ev = q.shift()!;
        drained = true;
        if (ev.countIn !== undefined) countInValRef.current = ev.countIn;
        if (ev.step >= 0 && !reducedFxRef.current) for (const id of ev.tracks) flashRef.current.set(id, 1);
      }
      const region = regionRef.current;
      let stepF = -1;
      if (playing) {
        const s = Tone.Transport.ticks / ticksPerStepRef.current - region.offset;
        stepF = s < 0 ? -1 : region.start + (s % Math.max(1, region.count));
        if (stepF >= 0) pausedStepRef.current = stepF;
      } else if (pausedStepRef.current >= 0) stepF = pausedStepRef.current;
      const intStep = stepF >= 0 ? Math.floor(stepF) : -1;

      const cont = scrollContainerRef.current;
      const scrollLeft = cont ? cont.scrollLeft : 0;
      const scrollChanged = Math.abs(scrollLeft - lastScrollRef.current) > 0.5;
      lastScrollRef.current = scrollLeft;

      // Destellos: decaimiento exponencial, sólo transform/opacity
      const decay = Math.pow(0.0015, dt / 380);
      flashRef.current.forEach((v, id) => {
        const nv = v * decay;
        const show = nv > 0.004 ? nv : 0;
        flashRef.current.set(id, show);
        const a = rowFlashRef.current.get(id); if (a) a.style.opacity = show ? show.toFixed(3) : "0";
        const b = laneFlashRef.current.get(id); if (b) b.style.opacity = show ? (show * 0.9).toFixed(3) : "0";
      });

      // Playhead de la cuadrícula + resaltado de la figura activa
      const gp = gridPlayRef.current;
      if (gp) {
        if (stepF < 0) gp.style.opacity = "0";
        else { gp.style.opacity = playing ? "1" : "0.55"; gp.style.transform = `translate3d(${stepF * CELL}px,0,0)`; }
      }
      const ids = deferredIdsRef.current;
      const idxMaps = notationIdxRef.current;
      const notes = notationsRef.current;
      for (let i = 0; i < ids.length; i++) {
        const id = ids[i];
        const el = rowHlRef.current.get(id); if (!el) continue;
        const map = idxMaps[i]; const not = notes[i];
        if (!map || !not || intStep < 0 || liteRef.current) { el.style.opacity = "0"; lastHlIdxRef.current.set(id, -1); continue; }
        const ei = map[intStep] ?? -1;
        if (ei < 0) { el.style.opacity = "0"; lastHlIdxRef.current.set(id, -1); continue; }
        if (lastHlIdxRef.current.get(id) !== ei) {
          const e = not[ei];
          el.style.width = `${(e.endStep - e.startStep) * CELL}px`;
          el.style.transform = `translate3d(${e.startStep * CELL}px,0,0)`;
          el.style.opacity = e.type === "note" ? "1" : "0.5";
          lastHlIdxRef.current.set(id, ei);
        }
      }

      // Ventana visible cuantizada + auto-scroll
      if (cont) {
        const vw = viewportPxRef.current || cont.clientWidth || 900;
        if (playing && stepF >= 0 && t - lastAutoScrollRef.current > 220 && Date.now() - userScrolledRef.current > 3000) {
          const x = stepF * CELL;
          if (x < scrollLeft + vw * 0.12 || x > scrollLeft + vw * 0.82) {
            cont.scrollLeft = Math.max(0, x - vw * 0.3);
            lastAutoScrollRef.current = t;
          }
        }
        const total = totalStepsRef.current;
        const need = Math.ceil(vw / CELL) + WIN_OVERSCAN * 2;
        const count = Math.min(total, Math.max(WIN_BLOCK * 2, Math.ceil(need / WIN_BLOCK) * WIN_BLOCK));
        const rawStart = Math.floor((cont.scrollLeft / CELL - WIN_OVERSCAN) / WIN_BLOCK) * WIN_BLOCK;
        const start = clamp(rawStart, 0, Math.max(0, total - count));
        const cur = winRef.current;
        if (start !== cur.start || count !== cur.count) { winRef.current = { start, count }; setWin({ start, count }); }
      }

      const m = meterRef.current;
      const inM = intStep >= 0 ? intStep % m.measureSteps : 0;
      clock.publish({
        measure: intStep >= 0 ? Math.floor(intStep / m.measureSteps) + 1 : 0,
        beat: intStep >= 0 ? Math.floor(inM / m.beatSteps) + 1 : 0,
        syll: intStep >= 0 ? countLabel(inM, m) : "–",
        countIn: countInValRef.current,
        playing: playing && intStep >= 0,
        total: measuresRef.current,
        groups: m.groups,
      });
      if (playing || drained || scrollChanged || stepF >= 0) clock.emitFrame({ step: stepF, intStep, playing, countIn: countInValRef.current, dt });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [clock]);

  const stopPlayback = () => {
    Tone.Transport.stop(); Tone.Transport.position = 0;
    queueRef.current = []; pausedStepRef.current = -1; countInValRef.current = 0;
    setIsPlaying(false);
    if (scrollContainerRef.current) scrollContainerRef.current.scrollLeft = 0;
  };
  const togglePlay = async () => {
    if (isPlaying) { Tone.Transport.pause(); setIsPlaying(false); }
    else {
      await Tone.start();
      if (Tone.Transport.state === "stopped") { Tone.Transport.position = 0; pausedStepRef.current = -1; countInValRef.current = 0; queueRef.current = []; }
      Tone.Transport.start(); setIsPlaying(true);
    }
  };
  const toggleLoop = () => { if (loopEnabled) setLoopEnabled(false); else { setLoopStart(1); setLoopEnd(measures); loopAnchorRef.current = 1; setLoopEnabled(true); } };

  const setStep = useCallback((trackId: string, stepIdx: number, value?: boolean) => {
    setTracks(prev => prev.map(t => {
      if (t.id !== trackId) return t;
      const n = Array.from({ length: totalStepsRef.current }, (_, i) => !!t.steps[i]);
      n[stepIdx] = value === undefined ? !n[stepIdx] : value;
      return { ...t, steps: n };
    }));
  }, []);
  const stepToggleFor = useCallback((id: string) => {
    let f = toggleCacheRef.current.get(id);
    if (!f) { f = (i: number) => setStep(id, i); toggleCacheRef.current.set(id, f); }
    return f;
  }, [setStep]);
  const notationEditFor = useCallback((id: string) => {
    let f = editCacheRef.current.get(id);
    if (!f) { f = (el: NotationElement) => (el.type === "note" ? setStep(id, el.onsetStep, false) : setStep(id, el.startStep, true)); editCacheRef.current.set(id, f); }
    return f;
  }, [setStep]);
  const toggleFlag = useCallback((id: string, key: "muted" | "solo") => {
    setTracks(prev => prev.map(t => (t.id === id ? { ...t, [key]: !t[key] } : t)));
  }, []);
  const updateTrack = useCallback((id: string, updates: Partial<Track>) => {
    setTracks(prev => prev.map(t => {
      if (t.id !== id) return t;
      const updated = { ...t, ...updates };
      if (updates.type) { updated.label = INSTRUMENTS[updates.type].label; updated.emoji = INSTRUMENTS[updates.type].emoji; }
      return updated;
    }));
  }, []);
  const addTrack = () => {
    if (tracks.length >= maxTracks) {
      setToast({ msg: `Límite seguro: ${maxTracks} pistas con esta cuadrícula`, action: { label: "Ver rendimiento", fn: () => setShowPerf(true) } });
      return;
    }
    setTracks(prev => [...prev, createTrack("kick", totalSteps)]);
  };
  const removeTrack = (id: string) => {
    pushHistory();
    setTracks(prev => prev.filter(t => t.id !== id));
    if (focusedTrackId === id) setFocusedTrackId(null);
    setToast({ msg: "Pista eliminada", action: { label: "Deshacer", fn: undo } });
  };
  const clearPatterns = () => {
    pushHistory();
    setTracks(prev => prev.map(t => ({ ...t, steps: new Array(totalSteps).fill(false) })));
    setToast({ msg: "Patrones vaciados", action: { label: "Deshacer", fn: undo } });
  };
  const applyRandomAndClose = () => {
    const selected = randomSettings.activeInstruments;
    if (selected.length === 0) return;
    pushHistory();
    const minIdx = FIGURE_ORDER.indexOf(randomSettings.minFigure);
    const targetEffIdx = Math.max(effIdx, minIdx);
    const targetMeter = makeMeter(timeSig.beats, timeSig.division, targetEffIdx);
    const targetTotal = targetMeter.measureSteps * measures;
    const scale = Math.pow(2, targetEffIdx - effIdx);
    const mult = Math.pow(2, targetEffIdx - minIdx);
    const density = randomSettings.density;
    let skipped = 0;
    setTracks(prev => {
      let next = prev.map(t => ({ ...t, steps: rescaleSteps(t.steps, scale, targetTotal) }));
      const slots = Math.max(0, maxTracks - next.length);
      let created = 0; skipped = 0;
      selected.forEach(type => {
        if (next.some(t => t.type === type)) return;
        if (created < slots) { next = [...next, createTrack(type, targetTotal)]; created++; } else skipped++;
      });
      return next.map(t => {
        if (selected.includes(t.type)) { const steps = new Array(targetTotal).fill(false).map((_, i) => i % mult === 0 && Math.random() * 100 < density); return { ...t, steps }; }
        if (randomSettings.clearUnselected) return { ...t, steps: new Array(targetTotal).fill(false) };
        return t;
      });
    });
    if (targetEffIdx !== effIdx) setBaseFigure(FIGURE_ORDER[targetEffIdx]);
    setShowCreate(false);
    setToast({
      msg: skipped > 0 ? `Patrón generado · ${skipped} instrumento(s) omitidos por el límite` : "Patrón generado",
      action: skipped > 0 ? { label: "Ver rendimiento", fn: () => setShowPerf(true) } : { label: "Deshacer", fn: undo },
    });
  };
  const toggleRandomInstrument = (key: InstrumentType) => {
    setRandomSettings(p => ({ ...p, activeInstruments: p.activeInstruments.includes(key) ? p.activeInstruments.filter(i => i !== key) : [...p.activeInstruments, key] }));
  };
  const missingTracks = randomSettings.activeInstruments.filter(ty => !tracks.some(t => t.type === ty));
  const measureAt = (clientX: number) => { const el = laneRef.current; if (!el) return 1; const rect = el.getBoundingClientRect(); const m = Math.floor((clientX - rect.left) / (meter.measureSteps * CELL)) + 1; return Math.max(1, Math.min(measures, m)); };
  const onLaneDown = (e: React.PointerEvent) => { const m = measureAt(e.clientX); loopDragRef.current = { mode: "new", anchor: m }; loopAnchorRef.current = m; laneRef.current?.setPointerCapture(e.pointerId); setLoopEnabled(true); setLoopStart(m); setLoopEnd(m); };
  const onLaneMove = (e: React.PointerEvent) => { const d = loopDragRef.current; if (!d) return; const m = measureAt(e.clientX); if (d.mode === "new") { setLoopStart(Math.min(d.anchor, m)); setLoopEnd(Math.max(d.anchor, m)); } else if (d.mode === "start") setLoopStart(Math.min(m, loopEnd)); else setLoopEnd(Math.max(m, loopStart)); };
  const onLaneUp = () => { loopDragRef.current = null; };
  const onHandleDown = (mode: "start" | "end") => (e: React.PointerEvent) => { e.stopPropagation(); loopDragRef.current = { mode, anchor: 0 }; laneRef.current?.setPointerCapture(e.pointerId); };
  const handleScoreLoopTap = (m: number) => { if (!loopEnabled) { loopAnchorRef.current = m; setLoopEnabled(true); setLoopStart(m); setLoopEnd(m); } else { const a = loopAnchorRef.current ?? loopStart; setLoopStart(Math.min(a, m)); setLoopEnd(Math.max(a, m)); } };

  // ═══════════════════════════════════════════════════════════════════════════
  // EXPORTACIÓN (idéntica: MIDI · MusicXML · WAV · PDF vectorial)
  // ═══════════════════════════════════════════════════════════════════════════
  const exportFile = useCallback(async (scope: ExportScope, trackId?: string) => {
    if (exporting) return;
    if (tracks.length === 0) { setToast({ msg: "Agrega al menos una pista para exportar" }); return; }
    setExporting(scope);
    const loadingMsg: Record<ExportScope, string> = {
      "part": "Grabando la parte…", "parts": "Grabando las partes…", "score": "Grabando el score del director…",
      "midi-part": "Generando MIDI de la parte…", "midi-score": "Generando MIDI del score…",
      "xml-part": "Generando MusicXML de la parte…", "xml-score": "Generando MusicXML del score…",
      "audio-part": "Renderizando audio de la parte…", "audio-score": "Renderizando audio del score…",
    };
    setToast({ msg: loadingMsg[scope] });
    window.setTimeout(async () => {
      try {
        let blob: Blob; let filename = ""; let title = "";
        if (scope === "midi-part" || scope === "midi-score") {
          const t = scope === "midi-part" ? (tracks.find(x => x.id === (trackId ?? focusedTrackId)) ?? tracks[0]) : null;
          blob = generateMidi(tracks, meter, measures, bpm, scope === "midi-part" ? "part" : "score", t?.id, { mode: "performance" });
          filename = scope === "midi-part" ? `nexus-midi-${slugify(t?.label || "parte")}.mid` : `nexus-midi-score-${timeSig.beats}-${timeSig.division}.mid`;
          title = scope === "midi-part" ? `${t?.label} · MIDI` : `Score completo · MIDI`;
        } else if (scope === "xml-part" || scope === "xml-score") {
          const t = scope === "xml-part" ? (tracks.find(x => x.id === (trackId ?? focusedTrackId)) ?? tracks[0]) : null;
          blob = generateMusicXML(tracks, meter, measures, bpm, scope === "xml-part" ? "part" : "score", t?.id);
          filename = scope === "xml-part" ? `nexus-musicxml-${slugify(t?.label || "parte")}.xml` : `nexus-musicxml-score-${timeSig.beats}-${timeSig.division}.xml`;
          title = scope === "xml-part" ? `${t?.label} · MusicXML` : `Score completo · MusicXML`;
        } else if (scope === "audio-part" || scope === "audio-score") {
          const spq = Math.max(0.25, Math.pow(2, effIdx) / 4);
          const durSec = Math.min(600, totalSteps * (60 / Math.max(30, Math.min(260, bpm))) / spq + 1.5);
          const estMB = (durSec * 48000 * 2 * 4) / 1048576;
          if (estMB > perf.capacity.wavBudgetMB) {
            setToast({ msg: `WAV demasiado grande (~${Math.round(estMB)} MB). Reduce compases o exporta por partes.`, action: { label: "Ver", fn: () => setShowPerf(true) } });
            return;
          }
          const t = scope === "audio-part" ? (tracks.find(x => x.id === (trackId ?? focusedTrackId)) ?? tracks[0]) : null;
          blob = await generateAudio(tracks, meter, measures, bpm, scope === "audio-part" ? "part" : "score", t?.id);
          filename = scope === "audio-part" ? `nexus-audio-${slugify(t?.label || "parte")}.wav` : `nexus-audio-score-${timeSig.beats}-${timeSig.division}.wav`;
          title = scope === "audio-part" ? `${t?.label} · Audio WAV` : `Score completo · Audio WAV`;
        } else {
          const PW = 595.28, PH = 841.89, M = 46, scale = 0.8;
          const metaRight = `1 paso = ${FIGURE_NAMES[effFigure]}${loopEnabled ? `  ·  Repetir ${loopStart}-${loopEnd}` : ""}`;
          const newDoc = () => new PdfDoc(PW, PH, M);
          const buildPart = (t: Track, ti: number, total: number): PdfPage[] => {
            const doc = newDoc();
            doc.contLabel = `${t.label} · parte ${ti + 1}`;
            const notation = notations[ti] ?? [];
            doc.text(t.label, 0, M + 22, 22, "F4", PDF_INK, "center");
            doc.text(`PARTE ${ti + 1} DE ${total} · ${timeSig.beats}/${timeSig.division} · ${measures} ${compasesWord(measures).toUpperCase()}`, 0, M + 38, 8.5, "F2", PDF_MUTED, "center");
            doc.text(`${AUTHOR} · ${AUTHOR_LINE}`, 0, M + 53, 9.5, "F3", PDF_FAINT, "center");
            doc.tempoMark(M, M + 74, bpm);
            doc.text(metaRight, 0, M + 74, 8.5, "F1", PDF_MUTED, "right");
            doc.rule(M + 84, 0.8, PDF_RULE);
            doc.y = M + 98;
            const layout = buildScoreLayout(notation, meter, measures, doc.contentW / scale);
            const posMap = new Map<number, { si: number; headX: number }>();
            layout.systems.forEach((sys, si) => sys.measures.forEach(me => me.slots.forEach(sl => posMap.set(sl.idx, { si, headX: sl.headX }))));
            layout.systems.forEach((sys, si) => {
              const h = SC.SYS_H * scale;
              doc.ensure(h + 6);
              const pen = new PdfPen(M, PH - doc.y, scale);
              drawPdfStaff(pen, { measures: sys.measures, notation, posMap, si, sysLeft: sys.left, sysWidth: sys.width, sysStart: sys.start, sysCount: sys.count, meter, timeSig, xStyle: X_HEADS.has(t.type), showTimeSig: si === 0, showMeasureNumbers: true, showBarlines: true, isLastSystem: si === layout.systems.length - 1, loopEnabled, loopStart, loopEnd, showLoopShade: true });
              doc.add(pen); doc.y += h + 6;
            });
            doc.finish(); return doc.pages;
          };
          const buildScore = (): PdfPage[] => {
            const doc = newDoc();
            doc.contLabel = "Score del director";
            const n = tracks.length;
            const musicW = doc.contentW / scale - FS.LABEL_W;
            doc.text("Score del director", 0, M + 26, 26, "F4", PDF_INK, "center");
            doc.text(`${APP_NAME.toUpperCase()} · ${timeSig.beats}/${timeSig.division} · ${measures} ${compasesWord(measures).toUpperCase()} · ${n} PISTA${n > 1 ? "S" : ""}`, 0, M + 44, 8.5, "F2", PDF_MUTED, "center");
            doc.text(`${AUTHOR} · ${AUTHOR_LINE}`, 0, M + 60, 10, "F3", PDF_FAINT, "center");
            doc.tempoMark(M, M + 82, bpm);
            doc.text(metaRight, 0, M + 82, 8.5, "F1", PDF_MUTED, "right");
            doc.text(`Pistas: ${tracks.map(t => t.label).join(" · ")}`, M, M + 98, 8.5, "F1", PDF_FAINT);
            doc.rule(M + 108, 0.8, PDF_RULE);
            doc.y = M + 122;
            const layout = buildFullScoreLayout(notations, meter, measures, musicW);
            const posMaps = tracks.map((_, ti) => { const map = new Map<number, { si: number; headX: number }>(); layout.systems.forEach((sys, si) => sys.staves[ti]?.measures.forEach(me => me.slots.forEach(sl => map.set(sl.idx, { si, headX: sl.headX })))); return map; });
            const sysH = fullSystemHeight(n);
            layout.systems.forEach((sys, si) => {
              const h = sysH * scale;
              doc.ensure(h + 10);
              const base = new PdfPen(M, PH - doc.y, scale);
              const topLine = FS.TOP + SC.STAFF_Y; const botLine = FS.TOP + (n - 1) * FS.GAP + SC.STAFF_Y;
              const endX = FS.LABEL_W + sys.width - SC.PAD_R; const isLast = si === layout.systems.length - 1;
              const lf = Math.max(loopStart - 1, sys.start); const lt = Math.min(loopEnd, sys.start + sys.count);
              if (loopEnabled && lt > lf) { const x1 = FS.LABEL_W + sys.measures[lf - sys.start].x; const lastM = sys.measures[lt - 1 - sys.start]; const x2 = FS.LABEL_W + lastM.x + lastM.w; base.rect(x1, FS.TOP + SC.PLAY_TOP - 6, x2 - x1, botLine + 40 - (FS.TOP + SC.PLAY_TOP - 6), PDF_LOOPFILL); base.line(x1, FS.TOP + SC.PLAY_TOP - 6, x2, FS.TOP + SC.PLAY_TOP - 6, 1.6, PDF_VIOLET); base.text("REPETIR", x1 + 3, 12, 8, "F2", PDF_VIOLET); }
              base.line(FS.LABEL_W - 3, topLine - 14, FS.LABEL_W - 3, botLine + 14, 2.6, PDF_INK);
              base.line(FS.LABEL_W - 9, topLine - 14, FS.LABEL_W - 3, topLine - 14, 2, PDF_INK);
              base.line(FS.LABEL_W - 9, botLine + 14, FS.LABEL_W - 3, botLine + 14, 2, PDF_INK);
              for (const me of sys.measures) base.line(FS.LABEL_W + me.x, topLine - 13, FS.LABEL_W + me.x, botLine + 13, 1.2, PDF_INK);
              if (isLast) { base.line(endX - 7, topLine - 13, endX - 7, botLine + 13, 1.2, PDF_INK); base.rect(endX - 3.5, topLine - 13, 3.5, botLine - topLine + 26, PDF_INK); }
              else base.line(endX, topLine - 13, endX, botLine + 13, 1.2, PDF_INK);
              doc.add(base);
              tracks.forEach((t, ti) => {
                const labelPen = new PdfPen(M, PH - doc.y - (FS.TOP + ti * FS.GAP) * scale, scale);
                labelPen.text(t.label, FS.LABEL_W - 14, SC.STAFF_Y + 3.5, 10, "F2", t.solo ? PDF_VIOLET : PDF_INK, "right");
                doc.add(labelPen);
                const pen = new PdfPen(M + FS.LABEL_W * scale, PH - doc.y - (FS.TOP + ti * FS.GAP) * scale, scale);
                drawPdfStaff(pen, { measures: sys.staves[ti]?.measures ?? [], notation: notations[ti] ?? [], posMap: posMaps[ti], si, sysLeft: sys.left, sysWidth: sys.width, sysStart: sys.start, sysCount: sys.count, meter, timeSig, xStyle: X_HEADS.has(t.type), showTimeSig: si === 0, showMeasureNumbers: ti === 0, showBarlines: false, isLastSystem: false, loopEnabled, loopStart, loopEnd, showLoopShade: false });
                doc.add(pen);
              });
              doc.y += h + 10;
            });
            doc.finish(); return doc.pages;
          };
          let pages: PdfPage[] = [];
          if (scope === "part") {
            const t = tracks.find(x => x.id === (trackId ?? focusedTrackId)) ?? tracks[0];
            const ti = tracks.findIndex(x => x.id === t.id);
            pages = buildPart(t, ti, tracks.length);
            filename = `nexus-parte-${slugify(t.label)}.pdf`;
            title = `${t.label} · Parte ${ti + 1} de ${tracks.length}`;
          } else if (scope === "parts") {
            const segments = tracks.map((t, ti) => ({ t, ti, pages: buildPart(t, ti, tracks.length) }));
            const cover = newDoc();
            cover.text("Partes individuales", 0, M + 26, 26, "F4", PDF_INK, "center");
            cover.text(`${APP_NAME.toUpperCase()} · ${timeSig.beats}/${timeSig.division} · ${measures} ${compasesWord(measures).toUpperCase()} · ${tracks.length} PARTE${tracks.length > 1 ? "S" : ""}`, 0, M + 44, 8.5, "F2", PDF_MUTED, "center");
            cover.text(`${AUTHOR} · ${AUTHOR_LINE}`, 0, M + 60, 10, "F3", PDF_FAINT, "center");
            cover.tempoMark(M, M + 82, bpm);
            cover.text(metaRight, 0, M + 82, 8.5, "F1", PDF_MUTED, "right");
            cover.rule(M + 92, 0.8, PDF_RULE);
            cover.text("Índice de partes", M, M + 114, 12, "F4", PDF_INK);
            cover.text("pág.", PW - M, M + 114, 8.5, "F2", PDF_FAINT, "right");
            cover.rule(M + 120, 0.5, PDF_RULE);
            const coverPageCount = Math.max(1, Math.ceil((tracks.length * 24 + 160) / (PH - M * 2)));
            let idxCursor = coverPageCount + 1;
            const index = segments.map(s => { const start = idxCursor; idxCursor += s.pages.length; return { label: s.t.label, start, hits: s.t.steps.filter(Boolean).length, muted: s.t.muted, solo: s.t.solo }; });
            index.forEach((row, i) => {
              const ry = M + 142 + i * 24;
              cover.text(`${i + 1}.  ${row.label}`, M, ry, 13, "F4", PDF_INK);
              const state = row.muted ? "silenciada" : row.solo ? "solo" : "activa";
              cover.text(`${row.hits} golpe${row.hits === 1 ? "" : "s"} · ${state}`, PW - M - 62, ry, 9, "F1", PDF_FAINT, "right");
              cover.text(String(row.start), PW - M, ry, 11, "F2", PDF_VIOLET, "right");
              cover.rule(ry + 7, 0.4, PDF_RULE);
            });
            cover.text("Cada parte comienza en una página nueva.", M, M + 152 + index.length * 24, 8.5, "F1", PDF_FAINT);
            cover.finish();
            pages = [...cover.pages, ...segments.flatMap(s => s.pages)];
            filename = `nexus-partes-${timeSig.beats}-${timeSig.division}.pdf`;
            title = `Partes individuales · ${timeSig.beats}/${timeSig.division}`;
          } else {
            pages = buildScore();
            filename = `nexus-score-director-${timeSig.beats}-${timeSig.division}.pdf`;
            title = `Score del director · ${timeSig.beats}/${timeSig.division}`;
          }
          const dateStr = new Date().toLocaleDateString("es-ES");
          const foot = `${APP_NAME} · ${AUTHOR} · ${AUTHOR_LINE} · ${dateStr}`;
          pages.forEach((pg, i) => {
            pg.ops.push(`${pdfColor(PDF_RULE, true)} 0.6 w ${M.toFixed(2)} 40 m ${(PW - M).toFixed(2)} 40 l S`);
            pg.ops.push(`BT ${pdfColor(PDF_FAINT, false)} /F1 7 Tf ${M.toFixed(2)} 28 Td (${pdfEsc(foot)}) Tj ET`);
            const label = `Página ${i + 1} de ${pages.length}`;
            const lw = pdfTextWidth(label, 7.5, "F2");
            pg.ops.push(`BT ${pdfColor(PDF_MUTED, false)} /F2 7.5 Tf ${(PW - M - lw).toFixed(2)} 28 Td (${pdfEsc(label)}) Tj ET`);
          });
          blob = buildPdfBlob(pages, { title, author: AUTHOR, subject: AUTHOR_LINE });
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url; a.download = filename;
        document.body.appendChild(a); a.click(); a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 5000);
        setToast({ msg: `${title} descargado correctamente` });
      } catch (error) {
        console.error(error);
        setToast({ msg: "Error al generar el archivo" });
      } finally { setExporting(null); }
    }, 60);
  }, [exporting, tracks, notations, meter, measures, bpm, timeSig, effFigure, effIdx, totalSteps, loopEnabled, loopStart, loopEnd, focusedTrackId, perf.capacity.wavBudgetMB]);

  const selectCls = "bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2 py-1.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-violet-500";
  const focusedTrack = focusedTrackId ? tracks.find(t => t.id === focusedTrackId) ?? null : null;
  const focusedIdx = focusedTrack ? tracks.findIndex(t => t.id === focusedTrack.id) : -1;
  const loopLeft = (loopStart - 1) * meter.measureSteps * CELL;
  const loopWidth = (loopEnd - loopStart + 1) * meter.measureSteps * CELL;
  const gotoPart = (delta: number) => { if (tracks.length === 0 || focusedIdx < 0) return; const i = (focusedIdx + delta + tracks.length) % tracks.length; setFocusedTrackId(tracks[i].id); };
  const overBudget = tracks.length > maxTracks;
  const winStart = clamp(win.start, 0, Math.max(0, totalSteps - 1));
  const winEnd = Math.min(totalSteps, winStart + win.count);
  const leadPx = winStart * CELL;
  const tailPx = Math.max(0, (totalSteps - winEnd) * CELL);

  const transportBar = (compact: boolean) => (
    <>
      <button onClick={togglePlay} title={isPlaying ? "Pausar" : "Reproducir"} className={`${compact ? "h-9 w-9" : "h-10 w-10"} flex items-center justify-center rounded-full transition touch-manipulation text-white ${isPlaying ? "bg-gradient-to-br from-amber-400 to-orange-500" : "bg-gradient-to-br from-violet-600 to-fuchsia-600"}`}>
        {isPlaying ? <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h4v14H6zM14 5h4v14h-4z" /></svg> : <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>}
      </button>
      <button onClick={stopPlayback} title="Detener" className={`${compact ? "h-9 w-9" : "h-10 w-10"} flex items-center justify-center rounded-full bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 transition touch-manipulation`}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2" /></svg>
      </button>
      <button onClick={() => setCountIn(v => !v)} title="Conteo previo de un compás" className={`${compact ? "h-9 w-9" : "h-10 w-10"} flex items-center justify-center rounded-full transition touch-manipulation ${countIn ? "bg-gradient-to-br from-cyan-500 to-sky-600 text-white" : "bg-zinc-200 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"}`}><CountInIcon size={16} /></button>
      <button onClick={() => setMetronomeOn(v => !v)} title="Metrónomo (acento en el 1er tiempo)" className={`${compact ? "h-9 w-9" : "h-10 w-10"} flex items-center justify-center rounded-full transition touch-manipulation ${metronomeOn ? "bg-gradient-to-br from-violet-600 to-fuchsia-600 text-white" : "bg-zinc-200 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"}`}><MetronomeIcon size={16} /></button>
      {(metronomeOn || countIn) && (
        <div className="flex items-center gap-1.5 px-2 py-1 rounded-full bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700" title="Volumen del metrónomo y del conteo">
          <input type="range" min={-40} max={12} step={1} value={metroVolume} onChange={(e) => setMetroVolume(Number(e.target.value))} className="w-20 sm:w-28 accent-fuchsia-500 cursor-pointer" />
          <span className="text-[9px] font-mono font-bold w-8 text-center text-zinc-500 dark:text-zinc-400">{metroVolume > 0 ? "+" : ""}{metroVolume}dB</span>
        </div>
      )}
      <button onClick={() => setMasterMute(v => !v)} title={masterMute ? "Activar audio" : "Silenciar todo"} className={`${compact ? "h-9 w-9" : "h-10 w-10"} flex items-center justify-center rounded-full transition touch-manipulation ${masterMute ? "bg-gradient-to-br from-rose-500 to-red-600 text-white" : "bg-zinc-200 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"}`}><SpeakerIcon muted={masterMute} size={16} /></button>
      <button onClick={toggleLoop} title="Repetir (por defecto: todo lo creado)" className={`${compact ? "h-9" : "h-10"} px-2.5 flex items-center gap-1 rounded-full text-xs font-bold transition touch-manipulation ${loopEnabled ? "bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white" : "bg-zinc-200 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"}`}>⟲ {loopEnabled ? `${loopStart}–${loopEnd}` : "Loop"}</button>
      <button onClick={toggleLite} title={lite ? "Modo ligero activado" : "Modo ligero: ocultar notación y destellos"} className={`${compact ? "h-9" : "h-10"} px-2.5 flex items-center gap-1 rounded-full text-xs font-bold transition touch-manipulation ${lite ? "bg-gradient-to-r from-cyan-500 to-violet-600 text-white shadow-[0_0_14px_rgba(34,211,238,.4)]" : "bg-zinc-200 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"}`}><BoltIcon size={14} /> <span className="hidden sm:inline">Ligero</span></button>
      <button onClick={undo} disabled={!canUndo} title="Deshacer (Ctrl/Cmd+Z)" className={`${compact ? "h-9" : "h-10"} px-2.5 flex items-center gap-1 rounded-full text-xs font-bold transition touch-manipulation ${canUndo ? "bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 hover:bg-zinc-300" : "bg-zinc-100 text-zinc-300 dark:bg-zinc-900 dark:text-zinc-600 cursor-not-allowed"}`}>↩ Deshacer</button>
      <div className="flex items-center gap-1.5">
        <span className="text-[10px] sm:text-xs font-bold uppercase text-zinc-500">Tempo</span>
        <input type="number" min={30} max={260} value={bpm} onChange={(e) => setBpm(Math.max(30, Math.min(260, Number(e.target.value) || 90)))} className="w-14 bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2 py-1 text-center font-mono font-bold text-sm focus:ring-2 focus:ring-violet-500 outline-none" />
        <input type="range" min={30} max={260} value={bpm} onChange={(e) => setBpm(Number(e.target.value))} className="w-20 sm:w-28 accent-violet-500 cursor-pointer" title="Tempo" />
      </div>
      <TransportReadout clock={clock} compact={compact} />
    </>
  );

  return (
    <div className="relative min-h-screen bg-zinc-100 dark:bg-[#07050d] p-2 sm:p-4 lg:p-6 text-zinc-900 dark:text-zinc-100 font-sans">
      <style>{`
        @keyframes nx-pop { 0% { transform: scale(1) } 35% { transform: scale(1.4) } 100% { transform: scale(1) } }
        @keyframes nx-blink { 0%,100% { opacity: 1 } 50% { opacity: .35 } }
        @keyframes nx-drift-a { 0%,100% { transform: translate3d(0,0,0) } 50% { transform: translate3d(7%,5%,0) } }
        @keyframes nx-drift-b { 0%,100% { transform: translate3d(0,0,0) } 50% { transform: translate3d(-8%,-6%,0) } }
        @keyframes nx-toast { from { opacity: 0; transform: translate(-50%, 14px) } to { opacity: 1; transform: translate(-50%, 0) } }
        .nx-pop { animation: nx-pop .2s ease-out }
        .nx-blink { animation: nx-blink 1s ease-in-out infinite }
        .nx-drift-a { animation: nx-drift-a 44s ease-in-out infinite }
        .nx-drift-b { animation: nx-drift-b 58s ease-in-out infinite }
        .nx-toast { animation: nx-toast .28s cubic-bezier(.2,.9,.3,1.2) both }
        @media (prefers-reduced-motion: reduce) { .nx-pop,.nx-blink,.nx-drift-a,.nx-drift-b,.nx-toast { animation: none } }
        .nx-scroll::-webkit-scrollbar { height: 10px; width: 10px }
        .nx-scroll::-webkit-scrollbar-track { background: rgba(139,92,246,.10); border-radius: 8px }
        .nx-scroll::-webkit-scrollbar-thumb { background: linear-gradient(180deg, rgba(139,92,246,.75), rgba(217,70,239,.75)); border-radius: 8px; border: 2px solid transparent; background-clip: content-box }
        .nx-scroll::-webkit-scrollbar-thumb:hover { background: linear-gradient(180deg, rgba(167,139,250,1), rgba(232,121,249,1)); background-clip: content-box }
        .nx-scroll { scrollbar-width: thin; scrollbar-color: rgba(167,139,250,.8) rgba(139,92,246,.10) }
      `}</style>

      <Backdrop quality={quality} drift={!isPlaying} />

      <div className="mx-auto max-w-7xl space-y-4 sm:space-y-6">
        
        <div className="bg-white/95 dark:bg-zinc-900/95 p-3 sm:p-4 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_8px_40px_-12px_rgba(88,28,135,.35)]">
          <div className="flex flex-wrap items-start gap-3">
            <div className="mr-auto">
              <h1 className="text-lg sm:text-2xl font-black tracking-tight flex items-center gap-2"><span className="bg-gradient-to-r from-violet-600 via-fuchsia-500 to-cyan-500 bg-clip-text text-transparent">Secuenciador NEXUS</span></h1>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1.5 pl-2 pr-2.5 py-1 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white shadow-[0_0_14px_rgba(139,92,246,.45)]"><span className="text-[8px] font-bold uppercase tracking-widest opacity-75">Compás</span><span className="font-mono text-sm font-black leading-none">{timeSig.beats}/{timeSig.division}</span></span>
                <span className="px-2 py-1 rounded-lg text-[10px] font-bold capitalize bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30">{FIGURE_NAMES[effFigure]}</span>
                <span className="px-2 py-1 rounded-lg text-[10px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">{measures} {compasesWord(measures)}</span>
                {meter.compound && <span className="px-2 py-1 rounded-lg text-[10px] font-bold bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300 border border-fuchsia-500/30">compuesto</span>}
                {loopEnabled && <span className="px-2 py-1 rounded-lg text-[10px] font-bold bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-500/30">⟲ {loopStart}–{loopEnd}</span>}
                {anySolo && <span className="px-2 py-1 rounded-lg text-[10px] font-bold bg-amber-400/20 text-amber-700 dark:text-amber-300 border border-amber-400/40">Solo activo</span>}
                {lite && <span className="px-2 py-1 rounded-lg text-[10px] font-bold bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30">⚡ Ligero</span>}
                <CapacityBadge perf={perf} trackCount={tracks.length} onOpen={() => setShowPerf(true)} />
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              
              <button onClick={() => setShowPerf(true)} title="Rendimiento medido y límite de pistas" className="h-10 w-10 flex items-center justify-center rounded-full bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 text-zinc-500 dark:text-zinc-300 hover:text-cyan-600 hover:border-cyan-400 transition touch-manipulation"><GaugeIcon /></button>
              <button onClick={() => setShowHelp(true)} title="Guía de valores y lectura" className="h-10 w-10 flex items-center justify-center rounded-full bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 text-zinc-500 dark:text-zinc-300 hover:text-violet-600 hover:border-violet-400 transition touch-manipulation"><HelpIcon /></button>
              <button onClick={() => { setFocusedTrackId(null); setShowFullScore(true); }} title="Abrir el score del director" className="h-10 px-4 rounded-full text-sm font-bold border border-cyan-400/60 text-cyan-700 dark:text-cyan-200 bg-cyan-500/10 hover:bg-cyan-500/20 transition flex items-center gap-2 touch-manipulation"><ScoreIcon size={16} /><span className="hidden sm:inline">Score</span></button>
              <ExportMenu onExport={exportFile} disabled={exporting !== null} variant="main" onViewScore={() => { setFocusedTrackId(null); setShowFullScore(true); }} />
              <button onClick={() => setShowCreate(true)} className="h-10 px-4 rounded-full text-sm font-bold text-white bg-gradient-to-r from-violet-600 via-fuchsia-600 to-violet-600 hover:brightness-110 transition shadow-[0_0_22px_rgba(139,92,246,.45)] flex items-center gap-2 touch-manipulation">🎲 <span className="hidden sm:inline">Crear patrón</span></button>
            </div>
          </div>

          
          <div className="mt-3 flex flex-wrap items-center gap-2 sm:gap-3 bg-zinc-100/90 dark:bg-zinc-950/80 p-2 rounded-xl border border-zinc-200 dark:border-zinc-800">
            {transportBar(false)}
          </div>
        </div>

        
        <div className="bg-white/95 dark:bg-zinc-900/95 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_8px_40px_-12px_rgba(88,28,135,.35)] overflow-hidden">
          <div className="flex">
            <div className={`shrink-0 border-r-2 border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 transition-[width] duration-200 ${controlsVisible ? "w-44 sm:w-64 xl:w-72" : "w-10"}`}>
              <div className={`flex items-center border-b border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900 ${controlsVisible ? "px-2 gap-1.5" : "justify-center"}`} style={{ height: LANE_H }}>
                <button onClick={toggleLoop} title="Repetir" className={`text-[11px] font-bold px-1.5 rounded transition touch-manipulation ${loopEnabled ? "bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white" : "bg-zinc-200 dark:bg-zinc-800 text-zinc-500 hover:text-violet-600"}`}>⟲</button>
                {controlsVisible && (loopEnabled ? (<><span className="text-[10px] font-mono font-bold text-violet-600 dark:text-violet-300">{loopStart}–{loopEnd}</span><button onClick={() => setLoopEnabled(false)} className="ml-auto text-zinc-400 hover:text-rose-500 text-sm leading-none px-1 touch-manipulation" title="Quitar loop">×</button></>) : (<span className="text-[9px] uppercase tracking-wider text-zinc-400 truncate">Loop: arrastra →</span>))}
              </div>
              <div className={`flex items-end border-b-2 border-zinc-300 dark:border-zinc-700 ${controlsVisible ? "p-2 sm:p-3 justify-between" : "justify-center pb-2"}`} style={{ height: HEAD_H }}>
                {controlsVisible && <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-zinc-500">Pista / Controles</span>}
                <button onClick={() => setControlsVisible(v => !v)} title={controlsVisible ? "Ocultar controles" : "Mostrar controles"} className="p-1 text-zinc-400 hover:text-violet-600 hover:bg-violet-50 dark:hover:bg-violet-900/20 rounded transition touch-manipulation">{controlsVisible ? <ChevronLeft /> : <ChevronRight />}</button>
              </div>
              <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {tracks.length === 0 && <div className={`text-center text-zinc-500 text-sm ${controlsVisible ? "p-6" : "p-2 text-xs"}`}>{controlsVisible ? "No hay pistas" : "–"}</div>}
                {tracks.map((track) => controlsVisible ? (
                  <div key={track.id} className={`relative p-2 sm:p-3 flex flex-col justify-center gap-1.5 sm:gap-2 ${!isAudible(track) ? "opacity-40" : ""}`} style={{ height: ROW_H }}>
                    <div className="flex items-center gap-1.5">
                      <select value={track.type} onChange={(e) => updateTrack(track.id, { type: e.target.value as InstrumentType })} className="flex-1 min-w-0 bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-lg px-1.5 sm:px-2 py-1.5 text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-violet-500">
                        {Object.entries(INSTRUMENTS).map(([key, data]) => <option key={key} value={key}>{data.emoji} {data.label}</option>)}
                      </select>
                      <button onClick={() => setFocusedTrackId(track.id)} className="shrink-0 p-1.5 text-zinc-400 hover:text-violet-600 hover:bg-violet-50 dark:hover:bg-violet-900/20 rounded transition touch-manipulation" title="Abrir la parte"><EyeIcon /></button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <MSButtons track={track} onFlag={toggleFlag} />
                      <input type="range" min="-20" max="6" value={track.volume} onChange={(e) => updateTrack(track.id, { volume: Number(e.target.value) })} className="flex-1 min-w-0 h-1.5 bg-zinc-300 dark:bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-fuchsia-500" />
                      <button onClick={() => removeTrack(track.id)} className="shrink-0 p-1.5 text-zinc-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/20 rounded transition touch-manipulation" title="Eliminar"><TrashIcon /></button>
                    </div>
                    <div ref={el => { if (el) laneFlashRef.current.set(track.id, el); else laneFlashRef.current.delete(track.id); }} className="absolute inset-0 bg-fuchsia-500/20 pointer-events-none" style={{ opacity: 0 }} />
                  </div>
                ) : (
                  <div key={track.id} className={`relative flex flex-col items-center justify-center gap-1.5 ${!isAudible(track) ? "opacity-40" : ""}`} style={{ height: ROW_H }}>
                    <button onClick={() => setFocusedTrackId(track.id)} title={`${track.label} — abrir parte`} className="text-xl leading-none touch-manipulation hover:scale-110 transition-transform">{track.emoji}</button>
                    <MSButtons track={track} size="sm" onFlag={toggleFlag} />
                    <div ref={el => { if (el) laneFlashRef.current.set(track.id, el); else laneFlashRef.current.delete(track.id); }} className="absolute inset-0 bg-fuchsia-500/20 pointer-events-none" style={{ opacity: 0 }} />
                  </div>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-x-auto nx-scroll" ref={scrollContainerRef}>
              <div className="relative min-w-max" ref={gridInnerRef} style={{ width: totalSteps * CELL }}>
                <div ref={laneRef} onPointerDown={onLaneDown} onPointerMove={onLaneMove} onPointerUp={onLaneUp} onPointerCancel={onLaneUp} className="relative bg-zinc-100 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 cursor-pointer touch-none select-none" style={{ width: totalSteps * CELL, height: LANE_H }} title="Arrastra para elegir la zona que se repetirá">
                  {Array.from({ length: measures }).map((_, i) => (<div key={i} className="absolute top-0 bottom-0 border-l border-zinc-300/60 dark:border-zinc-700/60 pointer-events-none" style={{ left: i * meter.measureSteps * CELL }} />))}
                  {!loopEnabled && (<span className="absolute inset-0 flex items-center justify-center text-[10px] uppercase tracking-wider text-zinc-400 pointer-events-none">⟲ Arrastra aquí para repetir una zona</span>)}
                  {loopEnabled && (
                    <div className="absolute top-0.5 bottom-0.5 rounded bg-gradient-to-r from-violet-500/35 to-fuchsia-500/35 border-x-2 border-violet-500" style={{ left: loopLeft, width: loopWidth }}>
                      <span className="absolute inset-0 flex items-center justify-center text-[10px] font-bold text-violet-700 dark:text-violet-200 pointer-events-none">⟲ {loopStart}–{loopEnd}</span>
                      <div onPointerDown={onHandleDown("start")} className="absolute left-0 top-0 bottom-0 w-4 -ml-1.5 cursor-col-resize flex items-center justify-center touch-none" title="Mover el inicio"><div className="w-1.5 h-4 rounded-full bg-violet-600" /></div>
                      <div onPointerDown={onHandleDown("end")} className="absolute right-0 top-0 bottom-0 w-4 -mr-1.5 cursor-col-resize flex items-center justify-center touch-none" title="Mover el final"><div className="w-1.5 h-4 rounded-full bg-fuchsia-600" /></div>
                    </div>
                  )}
                </div>

                
                <div className="flex bg-zinc-50 dark:bg-zinc-950 border-b-2 border-zinc-300 dark:border-zinc-700" style={{ height: HEAD_H }}>
                  {leadPx > 0 && <div style={{ width: leadPx, minWidth: leadPx }} className="shrink-0" />}
                  {Array.from({ length: Math.max(0, winEnd - winStart) }).map((_, k) => {
                    const i = winStart + k;
                    return <HeaderCell key={i} i={i} meter={meter} effFigure={effFigure} />;
                  })}
                  {tailPx > 0 && <div style={{ width: tailPx, minWidth: tailPx }} className="shrink-0" />}
                </div>

                <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
                  {tracks.map((track, tIdx) => {
                    const notation = notations[tIdx] ?? [];
                    const density = Math.round(((hitCounts[tIdx] ?? 0) / Math.max(1, totalSteps)) * 100);
                    return (
                      <div key={track.id} className={`relative ${!isAudible(track) ? "opacity-40" : ""}`} style={{ height: ROW_H }}>
                        {lite ? (
                          <div className="flex items-center gap-3 px-3 bg-zinc-50 dark:bg-zinc-950" style={{ height: NOTATION_H, width: Math.min(totalSteps * CELL, 620) }}>
                            <span className="text-lg leading-none">{track.emoji}</span>
                            <span className="text-[11px] font-bold text-zinc-600 dark:text-zinc-300 whitespace-nowrap">{hitCounts[tIdx] ?? 0} golpes</span>
                            <span className="w-28 h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden shrink-0">
                              <span className="block h-full rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-500" style={{ width: `${Math.max(2, density)}%` }} />
                            </span>
                            <span className="text-[10px] uppercase tracking-wider text-zinc-400 truncate">⚡ Notación oculta</span>
                          </div>
                        ) : (
                          <div className="relative" style={{ height: NOTATION_H }}>
                            <NotationRow notation={notation} meter={meter} effFigure={effFigure} start={winStart} end={winEnd} onEdit={notationEditFor(track.id)} />
                            <div ref={el => { if (el) rowHlRef.current.set(track.id, el); else rowHlRef.current.delete(track.id); }}
                              className="absolute left-0 top-0 h-full pointer-events-none rounded-[3px]"
                              style={{ opacity: 0, width: CELL, background: "rgba(245,158,11,.38)", boxShadow: "0 0 0 2px #f59e0b, 0 0 18px rgba(245,158,11,.65)" }} />
                          </div>
                        )}
                        <div className="flex border-t border-zinc-200 dark:border-zinc-800" style={{ height: STEP_H }}>
                          {leadPx > 0 && <div style={{ width: leadPx, minWidth: leadPx }} className="shrink-0" />}
                          {Array.from({ length: Math.max(0, winEnd - winStart) }).map((_, k) => {
                            const i = winStart + k;
                            return <StepCell key={i} i={i} active={!!track.steps[i]} measureStart={i % meter.measureSteps === 0} beatStart={i % meter.beatSteps === 0} onToggle={stepToggleFor(track.id)} />;
                          })}
                          {tailPx > 0 && <div style={{ width: tailPx, minWidth: tailPx }} className="shrink-0" />}
                        </div>
                        <div ref={el => { if (el) rowFlashRef.current.set(track.id, el); else rowFlashRef.current.delete(track.id); }} className="absolute inset-0 bg-fuchsia-500/15 pointer-events-none z-20" style={{ opacity: 0 }} />
                      </div>
                    );
                  })}
                </div>

                {loopEnabled && (<div className="absolute bottom-0 pointer-events-none border-x-2 border-violet-500/40 bg-violet-500/5" style={{ left: loopLeft, width: loopWidth, top: LANE_H }} />)}
                
                <div ref={gridPlayRef} className="absolute pointer-events-none z-30" style={{ left: 0, top: LANE_H, bottom: 0, width: CELL, opacity: 0, willChange: "transform" }}>
                  <div className="absolute inset-0 bg-amber-400/15 border-x border-amber-400/50" />
                  <div className="absolute left-1/2 top-0 bottom-0 w-[2px] -ml-[1px] bg-amber-500" style={{ boxShadow: "0 0 10px rgba(245,158,11,.9)" }} />
                </div>
              </div>
            </div>
          </div>

          <div className="p-3 sm:p-4 bg-zinc-50 dark:bg-zinc-950 border-t border-zinc-200 dark:border-zinc-800 flex flex-wrap gap-3 justify-between items-center">
            <div className="flex flex-wrap items-center gap-2">
              <button onClick={addTrack} className="inline-flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:brightness-110 text-white text-sm font-bold rounded-lg transition shadow-[0_0_18px_rgba(139,92,246,.4)] touch-manipulation">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>Agregar Pista
              </button>
              {perf.ready && (
                <button onClick={() => setShowPerf(true)} title="Límite calculado con el coste de dibujo medido"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition touch-manipulation ${tracks.length >= maxTracks ? STATUS_STYLE.tight.chip : STATUS_STYLE.ok.chip}`}>
                  <GaugeIcon size={13} /><span className="font-mono">{tracks.length} / {maxTracks}</span> pistas
                </button>
              )}
              {overBudget && (
                <span className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-rose-500/10 text-rose-600 dark:text-rose-300 border border-rose-500/30">
                  Por encima del límite seguro
                  {!lite && <button onClick={toggleLite} className="underline underline-offset-2 font-bold touch-manipulation">Activar modo ligero</button>}
                </span>
              )}
            </div>
            <button onClick={clearPatterns} className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-zinc-600 hover:text-rose-600 hover:bg-rose-50 dark:text-zinc-400 dark:hover:text-rose-400 dark:hover:bg-rose-900/20 rounded-lg transition touch-manipulation">🗑️ Limpiar patrones</button>
          </div>
        </div>

       
        {showCreate && (
          <div className="fixed inset-0 z-50 bg-black/75 flex items-end sm:items-center justify-center sm:p-4" onClick={(e) => { if (e.target === e.currentTarget) setShowCreate(false); }}>
            <div role="dialog" aria-modal="true" aria-label="Crear patrón" className="bg-white dark:bg-zinc-900 w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto nx-scroll rounded-t-2xl sm:rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-2xl">
              <div className="flex items-center justify-between p-4 border-b border-zinc-200 dark:border-zinc-800 bg-gradient-to-r from-violet-600/10 to-fuchsia-600/10">
                <div><h2 className="text-lg font-black flex items-center gap-2">🎲 Crear patrón</h2><p className="text-xs text-zinc-500">Ajusta la cuadrícula y elige los instrumentos</p></div>
                <button onClick={() => setShowCreate(false)} className="p-2 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 rounded-full transition touch-manipulation" title="Cerrar (Esc)"><CloseIcon /></button>
              </div>
              <div className="p-4 space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-xl bg-zinc-100/80 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800">
                  <div>
                    <label className="block text-xs font-bold uppercase text-zinc-500 mb-1.5">Compás</label>
                    <div className="flex items-center gap-1">
                      <select value={timeSig.beats} onChange={(e) => setTimeSig(p => ({ ...p, beats: Number(e.target.value) }))} className={`${selectCls} flex-1 font-mono font-bold`}>{Array.from({ length: 12 }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n}</option>)}</select>
                      <span className="text-zinc-400 font-bold">/</span>
                      <select value={timeSig.division} onChange={(e) => setTimeSig(p => ({ ...p, division: Number(e.target.value) }))} className={`${selectCls} flex-1 font-mono font-bold`}>{[1, 2, 4, 8, 16, 32].map(n => <option key={n} value={n}>{n}</option>)}</select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase text-zinc-500 mb-1.5">Subdivisión</label>
                    <select value={baseFigure} onChange={(e) => setBaseFigure(e.target.value as Figure)} className={`${selectCls} w-full`}>
                      <option value="quarter">Negra (1/4)</option><option value="eighth">Corchea (1/8)</option><option value="sixteenth">Semicorchea (1/16)</option><option value="thirtysecond">Fusa (1/32)</option><option value="sixtyfourth">Semifusa (1/64)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase text-zinc-500 mb-1.5">Compases</label>
                    <select value={measures} onChange={(e) => setMeasures(Number(e.target.value))} className={`${selectCls} w-full`}>{[1, 2, 4, 8, 16].map(n => <option key={n} value={n}>{n}</option>)}</select>
                  </div>
                  <p className="sm:col-span-3 text-[11px] text-zinc-500">1 paso = <strong className="text-violet-600 dark:text-violet-300">{FIGURE_NAMES[effFigure]}</strong> · {totalSteps} pasos en {measures} {compasesWord(measures)} · {stepsPerSecond.toFixed(1)} pasos/s.</p>
                  {perf.ready && (
                    <p className="sm:col-span-3 text-[11px] flex items-center gap-1.5 text-zinc-500">
                      <GaugeIcon size={13} />
                      <span>Este equipo admite <strong className="text-cyan-600 dark:text-cyan-300">{maxTracks} pistas</strong> · huecos libres: <strong>{freeSlots}</strong> · fuente: {perf.capacity.source}.</span>
                    </p>
                  )}
                </div>
                <div>
                  <div className="flex items-center justify-between mb-2"><label className="text-xs font-bold uppercase text-zinc-500">Densidad</label><span className="text-sm font-mono font-bold text-fuchsia-600 dark:text-fuchsia-400">{randomSettings.density}%</span></div>
                  <input type="range" min="5" max="95" value={randomSettings.density} onChange={(e) => setRandomSettings(p => ({ ...p, density: Number(e.target.value) }))} className="w-full accent-fuchsia-500" />
                  <div className="flex justify-between text-[10px] text-zinc-400 mt-1"><span>Sutil · más silencios</span><span>Denso · más golpes</span></div>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-2"><label className="text-xs font-bold uppercase text-zinc-500">Figura mínima</label><span className="text-[10px] text-zinc-400">redonda → semifusa</span></div>
                  <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                    {FIGURE_ORDER.map(f => (<button key={f} onClick={() => setRandomSettings(p => ({ ...p, minFigure: f }))} className={`flex flex-col items-center gap-1 py-2 rounded-lg border text-[10px] sm:text-[11px] font-semibold capitalize transition touch-manipulation ${randomSettings.minFigure === f ? "bg-gradient-to-br from-violet-600 to-fuchsia-600 border-transparent text-white shadow-[0_0_14px_rgba(139,92,246,.4)]" : "bg-white dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-violet-400"}`}><FigureIcon figure={f} size={20} color={randomSettings.minFigure === f ? "white" : "currentColor"} />{FIGURE_NAMES[f]}</button>))}
                  </div>
                  {FIGURE_ORDER.indexOf(randomSettings.minFigure) > effIdx && (<p className="mt-2 text-[11px] text-amber-600 dark:text-amber-400">La cuadrícula se refinará a {FIGURE_NAMES[FIGURE_ORDER[Math.max(effIdx, FIGURE_ORDER.indexOf(randomSettings.minFigure))]]}.</p>)}
                </div>
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-bold uppercase text-zinc-500">Instrumentos <span className="text-fuchsia-500">({randomSettings.activeInstruments.length})</span></label>
                    <div className="flex gap-2">
                      <button onClick={() => setRandomSettings(p => ({ ...p, activeInstruments: Object.keys(INSTRUMENTS) as InstrumentType[] }))} className="text-[11px] font-bold text-violet-600 dark:text-violet-300 hover:underline touch-manipulation">Todos</button>
                      <button onClick={() => setRandomSettings(p => ({ ...p, activeInstruments: [] }))} className="text-[11px] font-bold text-zinc-400 hover:underline touch-manipulation">Ninguno</button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {Object.entries(INSTRUMENTS).map(([key, data]) => {
                      const active = randomSettings.activeInstruments.includes(key as InstrumentType);
                      const hasTrack = tracks.some(t => t.type === key);
                      return (
                        <button key={key} onClick={() => toggleRandomInstrument(key as InstrumentType)} title={hasTrack ? "Ya existe una pista de este instrumento" : "Se creará una pista nueva"}
                          className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg border text-xs font-semibold transition touch-manipulation ${active ? "bg-violet-50 dark:bg-violet-900/30 border-violet-500 text-violet-700 dark:text-violet-200" : "bg-white dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400 hover:border-zinc-400"}`}>
                          <span>{data.emoji}</span><span className="truncate">{data.label}</span>
                          {hasTrack && <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 shrink-0" />}
                          {active && <span className="ml-auto text-fuchsia-500">✓</span>}
                        </button>
                      );
                    })}
                  </div>
                  <label className="mt-3 flex items-center gap-2 text-xs text-zinc-500 cursor-pointer">
                    <input type="checkbox" checked={randomSettings.clearUnselected} onChange={(e) => setRandomSettings(p => ({ ...p, clearUnselected: e.target.checked }))} className="rounded border-zinc-300 text-violet-600 focus:ring-violet-500" />
                    Vaciar también los instrumentos no seleccionados
                  </label>
                </div>
              </div>
              <div className="p-4 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 space-y-3">
                <p className="text-[11px] text-zinc-500">{missingTracks.length > 0 ? `＋ Se crearán ${Math.min(missingTracks.length, freeSlots)} pista(s): ${missingTracks.slice(0, freeSlots).map(t => INSTRUMENTS[t].label).join(", ") || "ninguna"}.` : "Se regenerarán los patrones seleccionados."}</p>
                {missingTracks.length > freeSlots && <p className="text-[11px] text-amber-600 dark:text-amber-400">⚠ {missingTracks.length - freeSlots} instrumento(s) no caben en el límite seguro. Activa el modo ligero o reduce compases.</p>}
                <div className="flex gap-3">
                  <button onClick={() => setShowCreate(false)} className="flex-1 py-2.5 rounded-lg text-sm font-bold bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 transition touch-manipulation">Cerrar</button>
                  <button onClick={applyRandomAndClose} disabled={randomSettings.activeInstruments.length === 0} className="flex-1 py-2.5 rounded-lg text-sm font-bold bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:brightness-110 text-white transition shadow-[0_0_18px_rgba(139,92,246,.4)] touch-manipulation disabled:opacity-40 disabled:cursor-not-allowed">✨ Aplicar</button>
                </div>
              </div>
            </div>
          </div>
        )}

        
        {showHelp && (
          <div className="fixed inset-0 z-50 bg-black/75 flex items-end sm:items-center justify-center sm:p-4" onClick={(e) => { if (e.target === e.currentTarget) setShowHelp(false); }}>
            <div role="dialog" aria-modal="true" aria-label="Guía de valores y lectura" className="bg-white dark:bg-zinc-900 w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto nx-scroll rounded-t-2xl sm:rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-2xl">
              <div className="flex items-center justify-between p-4 border-b border-zinc-200 dark:border-zinc-800 bg-gradient-to-r from-cyan-500/10 to-violet-600/10">
                <div><h2 className="text-lg font-black flex items-center gap-2">📖 Valores y lectura</h2><p className="text-xs text-zinc-500">1 paso = {FIGURE_NAMES[effFigure]} · {timeSig.beats}/{timeSig.division}</p></div>
                <button onClick={() => setShowHelp(false)} className="p-2 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 rounded-full transition touch-manipulation" title="Cerrar (Esc)"><CloseIcon /></button>
              </div>
              <div className="p-4 space-y-5">
                <div>
                  <h3 className="text-xs font-bold uppercase text-zinc-500 mb-2">Figuras y silencios</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {FIGURE_ORDER.slice(0, effIdx + 1).map(f => (<div key={f} className="flex items-center gap-3 p-2 rounded-lg bg-zinc-100/70 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800"><FigureIcon figure={f} size={26} /><SilenceIcon figure={f} size={26} /><span className="text-sm capitalize font-semibold">{FIGURE_NAMES[f]}</span><span className="ml-auto font-mono text-sm font-bold text-violet-600 dark:text-violet-300">{figureSteps(f, false, effIdx)} pasos</span></div>))}
                  </div>
                </div>
                {effIdx > 0 && (
                  <div>
                    <h3 className="text-xs font-bold uppercase text-zinc-500 mb-2">Con puntillo (×1.5)</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {FIGURE_ORDER.slice(0, effIdx).map(f => (<div key={`${f}-dot`} className="flex items-center gap-3 p-2 rounded-lg bg-zinc-100/70 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800"><FigureIcon figure={f} size={26} dotted /><span className="text-sm capitalize font-semibold">{FIGURE_NAMES[f]} con puntillo</span><span className="ml-auto font-mono text-sm font-bold text-fuchsia-600 dark:text-fuchsia-300">{figureSteps(f, true, effIdx)} pasos</span></div>))}
                    </div>
                  </div>
                )}
                <div>
                  <h3 className="text-xs font-bold uppercase text-zinc-500 mb-2">Cómo se dibuja</h3>
                  <ul className="space-y-2 text-sm text-zinc-600 dark:text-zinc-300">
                    <li className="flex gap-2"><span className="text-cyan-500 font-bold">•</span><span>El audio se programa con precisión de muestra y <strong>no toca la interfaz</strong>: sólo deja un aviso en una cola.</span></li>
                    <li className="flex gap-2"><span className="text-violet-500 font-bold">•</span><span>Un <strong>único bucle de animación</strong> mueve el playhead, el resaltado de figura y los destellos. La cuadrícula no se re-renderiza al reproducir.</span></li>
                    <li className="flex gap-2"><span className="text-fuchsia-500 font-bold">•</span><span>Sólo se dibujan los pasos <strong>visibles</strong>: 16 compases en semifusa cuestan lo mismo que 2 en semicorchea.</span></li>
                  </ul>
                </div>
                <div>
                  <h3 className="text-xs font-bold uppercase text-zinc-500 mb-2">Exportación</h3>
                  <ul className="space-y-2 text-sm text-zinc-600 dark:text-zinc-300">
                    <li className="flex gap-2"><span className="text-violet-500 font-bold">•</span><span><strong>PDF partes:</strong> un archivo con la parte de cada instrumento e índice.</span></li>
                    <li className="flex gap-2"><span className="text-cyan-500 font-bold">•</span><span><strong>PDF score:</strong> la vista del director, todos los pentagramas unidos por llave.</span></li>
                    <li className="flex gap-2"><span className="text-fuchsia-500 font-bold">•</span><span><strong>MIDI:</strong> golpes cortos como suenan, con aire entre notas para que el DAW no las fusione.</span></li>
                    <li className="flex gap-2"><span className="text-emerald-500 font-bold">•</span><span><strong>MusicXML:</strong> notación exacta con ligaduras, para MuseScore / Sibelius / Finale.</span></li>
                    <li className="flex gap-2"><span className="text-amber-500 font-bold">•</span><span><strong>WAV:</strong> render offline con los sonidos reales.</span></li>
                  </ul>
                </div>
              </div>
              <div className="p-4 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950">
                <button onClick={() => setShowHelp(false)} className="w-full py-2.5 rounded-lg text-sm font-bold bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:brightness-110 text-white transition touch-manipulation">Entendido</button>
              </div>
            </div>
          </div>
        )}

        
        {showFullScore && (
          <div className="fixed inset-0 z-50 bg-black/75 flex items-stretch sm:items-center justify-center sm:p-4" onClick={(e) => { if (e.target === e.currentTarget) setShowFullScore(false); }}>
            <div role="dialog" aria-modal="true" aria-label="Score del director" className="bg-white dark:bg-zinc-900 w-full h-full sm:h-auto sm:max-h-[94vh] sm:max-w-6xl sm:rounded-2xl flex flex-col border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden">
              <div className="flex items-center justify-between gap-2 p-3 sm:p-4 border-b border-zinc-200 dark:border-zinc-800 bg-gradient-to-r from-cyan-500/10 to-violet-600/10">
                <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                  <span className="shrink-0 text-cyan-600 dark:text-cyan-300"><ScoreIcon size={26} /></span>
                  <div className="min-w-0"><h2 className="text-base sm:text-xl font-black truncate">Score del director</h2><p className="hidden sm:block text-sm text-zinc-500">{timeSig.beats}/{timeSig.division} · {tracks.length} pista{tracks.length > 1 ? "s" : ""}</p></div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <ExportMenu onExport={exportFile} disabled={exporting !== null} variant="score" />
                  <button onClick={() => setShowFullScore(false)} className="p-2 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 rounded-full transition touch-manipulation" title="Cerrar (Esc)"><CloseIcon size={22} /></button>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:gap-3 px-3 py-2 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950">{transportBar(true)}</div>
              <div className="flex items-center gap-2 overflow-x-auto nx-scroll px-3 py-4 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
                <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 shrink-0">Balance</span>
                {tracks.map(t => (<div key={t.id} className={`flex items-center gap-1.5 shrink-0 pl-2 pr-1.5 py-2 rounded-full border ${isAudible(t) ? "border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800" : "border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-950 opacity-60"}`}><span className="text-lg leading-none">{t.emoji}</span><span className="text-sm font-semibold max-w-[92px] truncate">{t.label}</span><MSButtons track={t} size="sm" onFlag={toggleFlag} /></div>))}
                {tracks.length === 0 && <span className="text-xs text-zinc-400">Sin pistas</span>}
              </div>
              <div ref={fullBodyRef} className="flex-1 overflow-auto nx-scroll bg-zinc-200 dark:bg-black p-2 sm:p-6">
                <FullScore clock={clock} tracks={tracks} notations={notations} meter={meter} measures={measures} effIdx={effIdx} bpm={bpm} timeSig={timeSig} loopEnabled={loopEnabled} loopStart={loopStart} loopEnd={loopEnd} onLoopTap={handleScoreLoopTap} onEdit={(trackId, el) => notationEditFor(trackId)(el)} scrollRef={fullBodyRef} userScrolledRef={userScrolledRef} />
              </div>
            </div>
          </div>
        )}

        
        {focusedTrack && (
          <div className="fixed inset-0 z-50 bg-black/75 flex items-stretch sm:items-center justify-center sm:p-4" onClick={(e) => { if (e.target === e.currentTarget) setFocusedTrackId(null); }}>
            <div role="dialog" aria-modal="true" aria-label={`Parte de ${focusedTrack.label}`} className="bg-white dark:bg-zinc-900 w-full h-full sm:h-auto sm:max-h-[92vh] sm:max-w-5xl sm:rounded-2xl flex flex-col border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden">
              <div className="flex items-center justify-between gap-2 p-3 sm:p-4 border-b border-zinc-200 dark:border-zinc-800">
                <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                  <span className="text-2xl sm:text-3xl shrink-0">{focusedTrack.emoji}</span>
                  <div className="min-w-0"><h2 className="text-base sm:text-xl font-bold truncate">{focusedTrack.label}</h2><p className="text-[11px] sm:text-sm text-zinc-500 truncate">Parte {focusedIdx + 1} de {tracks.length} · {timeSig.beats}/{timeSig.division}</p></div>
                  <MSButtons track={focusedTrack} onFlag={toggleFlag} />
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <ExportMenu onExport={(scope) => exportFile(scope, focusedTrack.id)} disabled={exporting !== null} variant="part" />
                  <button onClick={() => { setFocusedTrackId(null); setShowFullScore(true); }} title="Abrir el score del director" className="h-9 px-3 rounded-full text-xs font-bold border border-cyan-400/60 text-cyan-700 dark:text-cyan-200 bg-cyan-500/10 hover:bg-cyan-500/20 transition flex items-center gap-1.5 touch-manipulation"><ScoreIcon size={14} /> <span className="hidden sm:inline">Score</span></button>
                  <button onClick={() => setFocusedTrackId(null)} className="p-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-full transition touch-manipulation" title="Cerrar (Esc)"><CloseIcon size={22} /></button>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:gap-3 px-3 py-2 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950">
                {transportBar(true)}
                <div className="flex items-center gap-1 ml-auto">
                  <button onClick={() => gotoPart(-1)} title="Parte anterior" className="h-9 w-9 flex items-center justify-center rounded-full bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300 transition touch-manipulation"><ChevronLeft /></button>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 px-1">Parte</span>
                  <button onClick={() => gotoPart(1)} title="Parte siguiente" className="h-9 w-9 flex items-center justify-center rounded-full bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300 transition touch-manipulation"><ChevronRight /></button>
                </div>
              </div>
              <div ref={modalBodyRef} className="flex-1 overflow-auto nx-scroll bg-zinc-200 dark:bg-black p-2 sm:p-6">
                <RhythmScore clock={clock} track={focusedTrack} partNumber={focusedIdx + 1} partTotal={tracks.length} audible={isAudible(focusedTrack)} notation={notations[focusedIdx] ?? []} meter={meter} measures={measures} effIdx={effIdx} bpm={bpm} timeSig={timeSig} loopEnabled={loopEnabled} loopStart={loopStart} loopEnd={loopEnd} onLoopTap={handleScoreLoopTap} scrollRef={modalBodyRef} onEdit={notationEditFor(focusedTrack.id)} userScrolledRef={userScrolledRef} />
              </div>
            </div>
          </div>
        )}

        
        {showPerf && (
          <CapacityPanel perf={perf} trackCount={tracks.length} lite={lite} onLite={setLiteValue} quality={quality} onQuality={setQuality} autoTune={autoTune} onAutoTune={setAutoTune} onClose={() => setShowPerf(false)} visibleSteps={Math.min(win.count, totalSteps)} totalSteps={totalSteps} stepsPerSecond={stepsPerSecond} effFigureName={FIGURE_NAMES[effFigure]} measures={measures} />
        )}

        
        {toast && (
          <div className="fixed bottom-4 left-1/2 z-[60] nx-toast" style={{ transform: "translateX(-50%)" }}>
            <div className="flex items-center gap-3 px-4 py-2.5 rounded-full bg-zinc-900/95 text-white border border-violet-500/40 shadow-[0_0_30px_rgba(139,92,246,.45)]">
              {exporting && <span className="w-3.5 h-3.5 rounded-full border-2 border-cyan-300 border-t-transparent animate-spin" />}
              <span className="text-sm font-semibold whitespace-nowrap">{toast.msg}</span>
              {toast.action && (<button onClick={() => { toast.action?.fn(); setToast(null); }} className="text-xs font-bold text-cyan-300 hover:text-cyan-200 underline underline-offset-2 touch-manipulation">{toast.action.label}</button>)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}*/

"use client";
// ═══════════════════════════════════════════════════════════════════════════
// SECUENCIADOR NEXUS · arquitectura corregida
//   · Un solo archivo, mismas funciones, distinta arquitectura:
//   · El bucle rAF vive FUERA de React (PlaybackRenderer) y nunca hace setState.
//   · El audio se programa con Tone.Part (2 objetos) en vez de cientos de schedule().
//   · Notación incremental por compás (NotationEngine): editar una celda no
//     recalcula toda la pista.
//   · La cuadrícula es un componente aislado (GridPanel) con su propio estado
//     de ventana/scroll/controles: hacer scroll NO re-renderiza la página.
//   · Virtualización horizontal Y vertical: 32 pistas cuestan como ~8 filas.
//   · Telemetría completa sólo con el panel abierto; en reproducción hay un
//     vigilante externo de 2 contadores (sin arrays, sin sorts, sin setState).
//   · Score/parte usan índices tipados O(1) por frame en vez de búsquedas.
// ═══════════════════════════════════════════════════════════════════════════
import { useState, useRef, useEffect, useLayoutEffect, useCallback, useMemo, useDeferredValue, useSyncExternalStore, memo } from "react";
import * as Tone from "tone";

// ═══════════════════════════════════════════════════════════════════════════
// TIPOS Y CONSTANTES
// ═══════════════════════════════════════════════════════════════════════════
type Figure = "whole" | "half" | "quarter" | "eighth" | "sixteenth" | "thirtysecond" | "sixtyfourth";
type InstrumentType = "kick" | "snare" | "hihat-closed" | "hihat-open" | "clap" | "clave" | "tom-high" | "tom-low" | "cowbell" | "rimshot";
type ExportScope = "part" | "parts" | "score" | "midi-part" | "midi-score" | "xml-part" | "xml-score" | "audio-part" | "audio-score";
type TupletK = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 9;
type SwingLevel = "8n" | "16n";
interface Track { id: string; type: InstrumentType; label: string; emoji: string; volume: number; muted: boolean; solo: boolean; steps: boolean[]; cuts: boolean[]; }
const AUTHOR = "German David Fajardo";
const AUTHOR_LINE = "Aprendizaje asincrónico de alto nivel";
const APP_NAME = "Secuenciador NEXUS";
const INSTRUMENTS: Record<InstrumentType, { label: string; emoji: string; note?: string; duration: string; velocity?: number; midiNote: number }> = {
  "kick":           { label: "Bombo",          emoji: "🥁", note: "C1", duration: "8n", midiNote: 36 },
  "snare":          { label: "Caja",           emoji: "🪘", duration: "8n", midiNote: 38 },
  "hihat-closed":   { label: "Hi-Hat Cerrado", emoji: "🔔", duration: "16n", velocity: 0.7, midiNote: 42 },
  "hihat-open":     { label: "Hi-Hat Abierto", emoji: "🔔", duration: "8n", velocity: 0.8, midiNote: 46 },
  "clap":           { label: "Palmas",         emoji: "👏", duration: "8n", midiNote: 39 },
  "clave":          { label: "Clave",          emoji: "🎵", note: "C6", duration: "16n", velocity: 0.8, midiNote: 75 },
  "tom-high":       { label: "Tom Agudo",      emoji: "🪘", note: "G2", duration: "8n", midiNote: 50 },
  "tom-low":        { label: "Tom Grave",      emoji: "🪘", note: "C2", duration: "8n", midiNote: 45 },
  "cowbell":        { label: "Cencerro",       emoji: "🐄", note: "C5", duration: "8n", velocity: 0.6, midiNote: 56 },
  "rimshot":        { label: "Aro",            emoji: "🥢", note: "C4", duration: "16n", velocity: 0.9, midiNote: 37 },
};
const X_HEADS = new Set<InstrumentType>(["hihat-closed", "hihat-open", "clave", "cowbell", "rimshot"]);
const FIGURE_ORDER: Figure[] = ["whole", "half", "quarter", "eighth", "sixteenth", "thirtysecond", "sixtyfourth"];
const FIGURE_NAMES: Record<Figure, string> = { whole: "redonda", half: "blanca", quarter: "negra", eighth: "corchea", sixteenth: "semicorchea", thirtysecond: "fusa", sixtyfourth: "semifusa" };
const FIGURE_PLURAL: Record<Figure, string> = { whole: "redondas", half: "blancas", quarter: "negras", eighth: "corcheas", sixteenth: "semicorcheas", thirtysecond: "fusas", sixtyfourth: "semifusas" };
const FIGURE_STYLE: Record<Figure, { solid: string; bright: string; text: string }> = {
  whole:        { solid: "#0284c7", bright: "#38bdf8", text: "#075985" },
  half:         { solid: "#0d9488", bright: "#2dd4bf", text: "#115e59" },
  quarter:      { solid: "#7c3aed", bright: "#a78bfa", text: "#5b21b6" },
  eighth:       { solid: "#c026d3", bright: "#e879f9", text: "#86198f" },
  sixteenth:    { solid: "#d97706", bright: "#fbbf24", text: "#92400e" },
  thirtysecond: { solid: "#e11d48", bright: "#fb7185", text: "#9f1239" },
  sixtyfourth:  { solid: "#4d7c0f", bright: "#a3e635", text: "#3f6212" },
};
const TUPLET_NAMES: Record<number, string> = { 1: "recto", 2: "duillo", 3: "tresillo", 4: "cuatrillo", 5: "quintillo", 6: "sextillo", 7: "septillo", 9: "novillo" };
const SIMPLE_TUPLETS: TupletK[] = [1, 3, 5, 6, 7, 9];
const COMPOUND_TUPLETS: TupletK[] = [1, 2, 4];
function tupletNormal(k: number, compound: boolean): number {
  if (k === 1) return 0;
  if (compound) return 3;
  return Math.pow(2, Math.floor(Math.log2(k)));
}
const syllClass = (s: string, tupletInner = false) => /^[0-9]+$/.test(s) ? (tupletInner ? "text-orange-600 dark:text-orange-300" : "text-violet-600 dark:text-violet-300") : s === "y" ? "text-fuchsia-600 dark:text-fuchsia-300" : s === "e" || s === "a" ? "text-amber-600 dark:text-amber-300" : s === "la" || s === "li" ? "text-teal-600 dark:text-teal-300" : s === "·" || s === "–" ? "text-zinc-400" : "text-rose-600 dark:text-rose-300";
interface ReadingView { scale: number; colors: boolean; syllables: boolean; ticks: boolean; zebra: boolean; names: boolean; }
const DEFAULT_VIEW: ReadingView = { scale: 1, colors: true, syllables: true, ticks: true, zebra: true, names: true };
const CELL = 40;
const LANE_H = 24;
const HEAD_H = 64;
const NOTATION_H_BASE = 88;
const STEP_H = 44;
const WIN_BLOCK = 16;
const WIN_OVERSCAN = 12;
const TRACK_OVERSCAN = 2;
const GRID_MAX_H = "min(72vh, 780px)";
const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const compasesWord = (n: number) => (n === 1 ? "compás" : "compases");
const fmtMs = (v: number) => (v >= 10 ? v.toFixed(0) : v >= 1 ? v.toFixed(1) : v.toFixed(2));
const fmtPct = (v: number) => (v >= 10 ? String(Math.round(v)) : v.toFixed(1));
const isPow2 = (n: number) => n > 0 && (n & (n - 1)) === 0;
function figureSteps(figure: Figure, dotted: boolean, effIdx: number): number {
  const base = Math.pow(2, effIdx - FIGURE_ORDER.indexOf(figure));
  return dotted ? base * 1.5 : base;
}
function createTrack(type: InstrumentType, total: number): Track {
  const inst = INSTRUMENTS[type];
  return { id: Math.random().toString(36).slice(2, 11), type, label: inst.label, emoji: inst.emoji, volume: -5, muted: false, solo: false, steps: new Array(total).fill(false), cuts: new Array(total).fill(false) };
}
const seedSteps = (onsets: number[], total = 32) => Array.from({ length: total }, (_, i) => onsets.includes(i));
const slugify = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// ═══════════════════════════════════════════════════════════════════════════
// RELOJ ÚNICO · audio → buffer → un rAF externo → DOM imperativo
// ═══════════════════════════════════════════════════════════════════════════
interface FrameInfo { step: number; intStep: number; playing: boolean; countIn: number; dt: number; }
interface ReadoutSnap { measure: number; beat: number; syll: string; countIn: number; playing: boolean; total: number; groups: number; }
const IDLE_SNAP: ReadoutSnap = { measure: 0, beat: 0, syll: "–", countIn: 0, playing: false, total: 1, groups: 4 };
class NexusClock {
  private frameSubs = new Set<(f: FrameInfo) => void>();
  private stateSubs = new Set<() => void>();
  private snap: ReadoutSnap = IDLE_SNAP;
  onFrame = (cb: (f: FrameInfo) => void) => { this.frameSubs.add(cb); return () => { this.frameSubs.delete(cb); }; };
  emitFrame = (f: FrameInfo) => { this.frameSubs.forEach(cb => { try { cb(f); } catch {} }); };
  subscribe = (cb: () => void) => { this.stateSubs.add(cb); return () => { this.stateSubs.delete(cb); }; };
  getSnapshot = () => this.snap;
  publish = (n: ReadoutSnap) => {
    const s = this.snap;
    if (s.measure === n.measure && s.beat === n.beat && s.syll === n.syll && s.countIn === n.countIn && s.playing === n.playing && s.total === n.total && s.groups === n.groups) return;
    this.snap = n;
    this.stateSubs.forEach(cb => cb());
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// ICONOS DE FIGURAS MUSICALES
// ═══════════════════════════════════════════════════════════════════════════
const FigureIcon = ({ figure, size = 20, color = "currentColor", dotted = false }: { figure: Figure; size?: number; color?: string; dotted?: boolean }) => {
  const p = { width: size, height: size, viewBox: "0 0 24 24" };
  if (figure === "whole") return (<svg {...p}><ellipse cx="10" cy="14" rx="6.5" ry="4.3" fill="none" stroke={color} strokeWidth="2.6" />{dotted && <circle cx="20.5" cy="14" r="1.8" fill={color} />}</svg>);
  const head = (filled: boolean) => (<ellipse cx="8.5" cy="18" rx="5" ry="3.6" transform="rotate(-20 8.5 18)" fill={filled ? color : "none"} stroke={color} strokeWidth={filled ? 0 : 2} />);
  const stem = <rect x="12.2" y="2.5" width="1.9" height="15.5" fill={color} />;
  const dot = dotted ? <circle cx="21.5" cy="18.5" r="1.8" fill={color} /> : null;
  if (figure === "half") return <svg {...p}>{head(false)}{stem}{dot}</svg>;
  if (figure === "quarter") return <svg {...p}>{head(true)}{stem}{dot}</svg>;
  const flags = FIGURE_ORDER.indexOf(figure) - 2;
  const gap = flags === 4 ? 3.2 : flags === 3 ? 3.6 : 4.4;
  return (<svg {...p}>{head(true)}{stem}{Array.from({ length: flags }).map((_, i) => { const y = 2.5 + i * gap; return (<path key={i} d={`M14.1 ${y} C 14.9 ${y + 3}, 20.3 ${y + 4}, 18.4 ${y + 9}`} stroke={color} strokeWidth="2.2" fill="none" strokeLinecap="round" />); })}{dot}</svg>);
};
const SilenceGlyph = ({ figure, color, dotted }: { figure: Figure; color: string; dotted: boolean }) => {
  const dot = dotted ? <circle cx="20.5" cy="12" r="1.8" fill={color} /> : null;
  if (figure === "whole") return <><line x1="3" y1="9" x2="21" y2="9" stroke={color} strokeWidth="1.7" /><rect x="7" y="9" width="10" height="5" fill={color} />{dot}</>;
  if (figure === "half") return <><line x1="3" y1="15" x2="21" y2="15" stroke={color} strokeWidth="1.7" /><rect x="7" y="10" width="10" height="5" fill={color} />{dot}</>;
  if (figure === "quarter") return <><path d="M9 3 L14 9 L10 13 L14 17 Q 10 17 10 21" stroke={color} strokeWidth="2.3" fill="none" strokeLinejoin="round" strokeLinecap="round" /></>;
  const flags = FIGURE_ORDER.indexOf(figure) - 2;
  const stemX = (y: number) => 15 - ((y - 3) * 5) / 18;
  return (<><line x1="15" y1="3" x2="10" y2="21" stroke={color} strokeWidth="1.8" strokeLinecap="round" />{Array.from({ length: flags }).map((_, i) => { const cy = 6 + i * 5; const sx = stemX(cy); return (<g key={i}><circle cx={sx - 4} cy={cy} r="2.1" fill={color} /><path d={`M${sx - 4} ${cy} Q ${sx - 1.5} ${cy + 0.5} ${sx} ${cy - 2}`} stroke={color} strokeWidth="1.6" fill="none" /></g>); })}{dot}</>);
};
const SilenceIcon = ({ figure, size = 20, color = "currentColor", dotted = false }: { figure: Figure; size?: number; color?: string; dotted?: boolean }) => (
  <svg width={size} height={size} viewBox="0 0 24 24"><SilenceGlyph figure={figure} color={color} dotted={dotted} /></svg>
);

// ═══════════════════════════════════════════════════════════════════════════
// MOTOR DE NOTACIÓN RÍTMICA · binario + grupos irregulares con corchetes
// ═══════════════════════════════════════════════════════════════════════════
interface Candidate { figure: Figure; dotted: boolean; steps: number }
interface Meter { beats: number; division: number; effIdx: number; unitSteps: number; beatSteps: number; measureSteps: number; groups: number; compound: boolean; weights: number[]; candidates: Candidate[]; k: number; normal: number; figIdx: number; beatQuarters: number; stepQuarters: number; }
interface TupletInfo { k: number; normal: number; group: number; first: boolean; last: boolean }
interface NotationElement { type: "note" | "rest"; figure: Figure; dotted: boolean; tied: boolean; measureRest: boolean; startStep: number; endStep: number; onsetStep: number; tuplet?: TupletInfo }
function makeMeter(beats: number, division: number, binEffIdx: number, k: number): Meter {
  const compound = division >= 8 && beats >= 6 && beats % 3 === 0;
  const allowed = compound ? COMPOUND_TUPLETS : SIMPLE_TUPLETS;
  if (!allowed.includes(k as TupletK)) k = 1;
  const groups = compound ? beats / 3 : beats;
  const beatQuarters = (compound ? 3 : 1) * 4 / division;
  if (k > 1) {
    const normal = tupletNormal(k, compound);
    const figIdx = clamp(Math.round(Math.log2((4 * normal) / beatQuarters)), 0, 6);
    const measureSteps = k * groups;
    const weights: number[] = new Array(measureSteps + 1).fill(0);
    for (let p = 0; p <= measureSteps; p++) {
      if (p % k === 0) { weights[p] = 100; continue; }
      const r = p % k; const pow2 = r & -r; weights[p] = 10 + Math.log2(pow2);
    }
    return { beats, division, effIdx: figIdx, unitSteps: k, beatSteps: k, measureSteps, groups, compound, weights, candidates: [], k, normal, figIdx, beatQuarters, stepQuarters: beatQuarters / k };
  }
  const effIdx = binEffIdx;
  const stepsPerWhole = Math.pow(2, effIdx);
  const unitSteps = stepsPerWhole / division;
  const measureSteps = unitSteps * beats;
  const beatSteps = compound ? unitSteps * 3 : unitSteps;
  const weights: number[] = new Array(measureSteps + 1).fill(0);
  for (let pos = 0; pos <= measureSteps; pos++) {
    if (pos === 0 || pos === measureSteps) { weights[pos] = 100; continue; }
    if (pos % beatSteps === 0) { weights[pos] = groups >= 4 && groups % 2 === 0 && pos === measureSteps / 2 ? 90 : 80; continue; }
    const r = pos % beatSteps;
    if (compound && r % unitSteps === 0) weights[pos] = 30 - r / unitSteps;
    else { const pow2 = r & -r; weights[pos] = 10 + Math.log2(pow2); }
  }
  const candidates: Candidate[] = [];
  for (let kk = 0; kk <= effIdx; kk++) {
    const d = figureSteps(FIGURE_ORDER[kk], false, effIdx);
    candidates.push({ figure: FIGURE_ORDER[kk], dotted: false, steps: d });
    if (d >= 2) candidates.push({ figure: FIGURE_ORDER[kk], dotted: true, steps: d * 1.5 });
  }
  return { beats, division, effIdx, unitSteps, beatSteps, measureSteps, groups, compound, weights, candidates, k: 1, normal: 0, figIdx: effIdx, beatQuarters, stepQuarters: 4 / Math.pow(2, effIdx) };
}
function isValidNote(p: number, d: number, m: Meter): boolean {
  const b = m.beatSteps;
  const beatStart = Math.floor(p / b) * b;
  const dotted = !isPow2(d);
  const base = dotted ? (d * 2) / 3 : d;
  if (p + d <= beatStart + b) {
    const rel = p - beatStart;
    const parent = Math.min(base * 2, b);
    return Math.floor(rel / parent) === Math.floor((rel + d - 1) / parent) && rel % Math.max(1, base / 2) === 0;
  }
  if (p % b !== 0) return false;
  if (m.compound && d % b !== 0) return false;
  for (let t = p + 1; t < p + d; t++) if (m.weights[t] > m.weights[p]) return false;
  return true;
}
function isValidRest(p: number, d: number, m: Meter): boolean {
  const b = m.beatSteps, M = m.measureSteps;
  const dotted = !isPow2(d);
  const halfBar = m.groups >= 4 && m.groups % 2 === 0 ? M / 2 : 0;
  if (d > b) return d === halfBar && p % d === 0;
  if (!m.compound) {
    if (!dotted) return p % d === 0;
    const node = (d * 4) / 3;
    return node <= b && p % node === 0;
  }
  if (d === b) return p % b === 0;
  if (dotted) return false;
  if (d === 2 * m.unitSteps) return p % b === 0;
  if (d > m.unitSteps) return false;
  return p % d === 0;
}
function splitSpan(start: number, end: number, m: Meter, kind: "note" | "rest"): Candidate[] {
  const valid = kind === "note" ? isValidNote : isValidRest;
  const L = end - start;
  const cost: number[] = new Array(L + 1).fill(Infinity);
  const choice: (Candidate | null)[] = new Array(L + 1).fill(null);
  cost[L] = 0;
  for (let i = L - 1; i >= 0; i--) {
    const p = start + i;
    for (const c of m.candidates) {
      const next = i + c.steps;
      if (next > L || cost[next] === Infinity) continue;
      if (!valid(p, c.steps, m)) continue;
      const v = 1000 + (c.dotted ? 20 : 0) + (100 - m.weights[p]) * 0.5 + cost[next];
      if (v < cost[i]) { cost[i] = v; choice[i] = c; }
    }
  }
  const result: Candidate[] = [];
  let i = 0;
  while (i < L) { const c = choice[i] ?? { figure: FIGURE_ORDER[m.effIdx], dotted: false, steps: 1 }; result.push(c); i += c.steps; }
  return result;
}
function tupletCandidates(k: number): { steps: number; dotted: boolean }[] {
  const maxBase = k === 2 ? 1 : k === 3 ? 2 : k === 6 || k === 7 ? 4 : 2;
  const out: { steps: number; dotted: boolean }[] = [];
  for (let b = 1; b <= maxBase; b *= 2) out.push({ steps: b, dotted: false });
  if (maxBase >= 2 && 3 < k) out.push({ steps: 3, dotted: true });
  return out;
}
function splitTupletSpan(from: number, to: number, k: number): { steps: number; dotted: boolean }[] {
  const cands = tupletCandidates(k);
  const L = to - from;
  const cost: number[] = new Array(L + 1).fill(Infinity);
  const choice: ({ steps: number; dotted: boolean } | null)[] = new Array(L + 1).fill(null);
  cost[L] = 0;
  for (let i = L - 1; i >= 0; i--) {
    const p = from + i;
    for (const c of cands) {
      const next = i + c.steps;
      if (next > L || cost[next] === Infinity) continue;
      const base = c.dotted ? (c.steps * 2) / 3 : c.steps;
      const align = base > 1 && p % base !== 0 ? 6 : 0;
      const v = 1000 + (c.dotted ? 18 : 0) + align + cost[next];
      if (v < cost[i]) { cost[i] = v; choice[i] = c; }
    }
  }
  const result: { steps: number; dotted: boolean }[] = [];
  let i = 0;
  while (i < L) { const c = choice[i] ?? { steps: 1, dotted: false }; result.push(c); i += c.steps; }
  return result;
}
// ── Notación de UN compás (unidad de caché incremental) ──
function notationMeasureBinary(steps: boolean[], cuts: boolean[] | undefined, m: Meter, ms: number): NotationElement[] {
  const out: NotationElement[] = [];
  const off = ms * m.measureSteps;
  const onsets: number[] = [];
  for (let i = 0; i < m.measureSteps; i++) if (steps[off + i]) onsets.push(i);
  const pushRests = (from: number, to: number) => {
    if (to <= from) return;
    if (from === 0 && to === m.measureSteps) { out.push({ type: "rest", figure: "whole", dotted: false, tied: false, measureRest: true, startStep: off, endStep: off + to, onsetStep: off }); return; }
    let pos = from;
    for (const c of splitSpan(from, to, m, "rest")) { out.push({ type: "rest", figure: c.figure, dotted: c.dotted, tied: false, measureRest: false, startStep: off + pos, endStep: off + pos + c.steps, onsetStep: off + pos }); pos += c.steps; }
  };
  const pushNote = (from: number, to: number) => {
    let pos = from;
    splitSpan(from, to, m, "note").forEach((c, idx) => { out.push({ type: "note", figure: c.figure, dotted: c.dotted, tied: idx > 0, measureRest: false, startStep: off + pos, endStep: off + pos + c.steps, onsetStep: off + from }); pos += c.steps; });
  };
  if (onsets.length === 0) { pushRests(0, m.measureSteps); return out; }
  pushRests(0, onsets[0]);
  onsets.forEach((o, idx) => {
    const nextOnset = idx + 1 < onsets.length ? onsets[idx + 1] : m.measureSteps;
    let end = nextOnset;
    for (let c = o + 1; c < nextOnset; c++) { if (cuts?.[off + c]) { end = c; break; } }
    pushNote(o, end);
    pushRests(end, nextOnset);
  });
  return out;
}
function notationMeasureTuplet(steps: boolean[], cuts: boolean[] | undefined, m: Meter, ms: number): NotationElement[] {
  const out: NotationElement[] = [];
  const k = m.k, figIdx = m.figIdx;
  const beatFig = FIGURE_ORDER[clamp(Math.round(Math.log2(m.division)), 0, 6)];
  const beatDotted = m.compound;
  const off = ms * m.measureSteps;
  const onsets: number[] = [];
  for (let i = 0; i < m.measureSteps; i++) if (steps[off + i]) onsets.push(i);
  if (onsets.length === 0) { out.push({ type: "rest", figure: "whole", dotted: false, tied: false, measureRest: true, startStep: off, endStep: off + m.measureSteps, onsetStep: off }); return out; }
  const spans: { kind: "note" | "rest"; from: number; to: number }[] = [];
  if (onsets[0] > 0) spans.push({ kind: "rest", from: 0, to: onsets[0] });
  onsets.forEach((o, idx) => {
    const next = idx + 1 < onsets.length ? onsets[idx + 1] : m.measureSteps;
    let end = next;
    for (let c = o + 1; c < next; c++) { if (cuts?.[off + c]) { end = c; break; } }
    spans.push({ kind: "note", from: o, to: end });
    if (end < next) spans.push({ kind: "rest", from: end, to: next });
  });
  for (const sp of spans) {
    let pos = sp.from; let pieceIdx = 0;
    while (pos < sp.to) {
      const b = Math.floor(pos / k);
      const a = Math.max(pos, b * k);
      const z = Math.min(sp.to, (b + 1) * k);
      const group = ms * m.groups + b;
      if (a === b * k && z === (b + 1) * k) {
        out.push({ type: sp.kind, figure: beatFig, dotted: beatDotted, tied: sp.kind === "note" && pieceIdx > 0, measureRest: false, startStep: off + a, endStep: off + z, onsetStep: off + sp.from });
        pieceIdx++; pos = z;
      } else {
        for (const c of splitTupletSpan(a - b * k, z - b * k, k)) {
          const base = c.dotted ? (c.steps * 2) / 3 : c.steps;
          const f = FIGURE_ORDER[Math.max(0, figIdx - Math.round(Math.log2(base)))];
          out.push({ type: sp.kind, figure: f, dotted: c.dotted, tied: sp.kind === "note" && pieceIdx > 0, measureRest: false, startStep: off + pos, endStep: off + pos + c.steps, onsetStep: off + sp.from, tuplet: { k, normal: m.normal, group, first: false, last: false } });
          pos += c.steps; pieceIdx++;
        }
      }
    }
  }
  for (let i = 0; i < out.length; i++) {
    const t = out[i].tuplet; if (!t) continue;
    const prev = out[i - 1]?.tuplet; const next = out[i + 1]?.tuplet;
    if (!prev || prev.group !== t.group) t.first = true;
    if (!next || next.group !== t.group) t.last = true;
  }
  return out;
}
function patternToNotation(steps: boolean[], cuts: boolean[] | undefined, m: Meter, measures: number): NotationElement[] {
  const fn = m.k > 1 ? notationMeasureTuplet : notationMeasureBinary;
  const out: NotationElement[] = [];
  for (let ms = 0; ms < measures; ms++) out.push(...fn(steps, cuts, m, ms));
  return out;
}
// ── Caché incremental por compás: editar una celda sólo recalcula su compás ──
function sameSlice(a: boolean[] | undefined, b: boolean[] | undefined, off: number, len: number): boolean {
  for (let i = 0; i < len; i++) if (!!a?.[off + i] !== !!b?.[off + i]) return false;
  return true;
}
class NotationEngine {
  private cache = new Map<string, { meter: Meter; measures: number; steps: boolean[]; cuts: boolean[]; per: NotationElement[][]; out: NotationElement[] }>();
  get(track: Track, meter: Meter, measures: number): NotationElement[] {
    const c = this.cache.get(track.id);
    if (c && c.meter === meter && c.measures === measures && c.steps === track.steps && c.cuts === track.cuts) return c.out;
    const ms = meter.measureSteps;
    const fn = meter.k > 1 ? notationMeasureTuplet : notationMeasureBinary;
    const per: NotationElement[][] = [];
    for (let mm = 0; mm < measures; mm++) {
      const off = mm * ms;
      if (c && c.meter === meter && c.per[mm] && sameSlice(c.steps, track.steps, off, ms) && sameSlice(c.cuts, track.cuts, off, ms)) per.push(c.per[mm]);
      else per.push(fn(track.steps, track.cuts, meter, mm));
    }
    const out: NotationElement[] = [];
    for (const p of per) out.push(...p);
    this.cache.set(track.id, { meter, measures, steps: track.steps, cuts: track.cuts, per, out });
    return out;
  }
  prune(ids: Set<string>) { this.cache.forEach((_, id) => { if (!ids.has(id)) this.cache.delete(id); }); }
}
function countLabel(inMeasure: number, m: Meter): string {
  if (m.k > 1) {
    const pos = inMeasure % m.k;
    if (pos === 0) return String(Math.floor(inMeasure / m.k) + 1);
    if (m.k === 3) return pos === 1 ? "la" : "li";
    if (m.k === 2) return "y";
    return String(pos + 1);
  }
  if (m.compound) {
    const b = m.beatSteps, u = m.unitSteps;
    const r = inMeasure % b;
    if (r === 0) return String(Math.floor(inMeasure / b) + 1);
    if (r === u) return "la";
    if (r === 2 * u) return "li";
    const frac = r / b;
    if (Math.abs(frac - 0.5) < 1e-6) return "y";
    return "·";
  }
  const u = m.unitSteps;
  const r = inMeasure % u;
  if (r === 0) return String(Math.floor(inMeasure / u) + 1);
  const frac = r / u;
  if (Math.abs(frac - 0.5) < 1e-6) return "y";
  if (Math.abs(frac - 0.25) < 1e-6) return "e";
  if (Math.abs(frac - 0.75) < 1e-6) return "a";
  if (Math.abs(frac - 0.125) < 1e-6) return "ti";
  if (Math.abs(frac - 0.375) < 1e-6) return "ka";
  if (Math.abs(frac - 0.625) < 1e-6) return "da";
  if (Math.abs(frac - 0.875) < 1e-6) return "mi";
  return "·";
}

// ═══════════════════════════════════════════════════════════════════════════
// MAPA DE TIEMPO · única fuente de verdad del reloj
// ═══════════════════════════════════════════════════════════════════════════
interface TimeMap { q: Float64Array; ticks: Float64Array; ppq: number; totalSteps: number; stepQ: number; beatQ: number; measureQ: number; swing: number; swingLevel: SwingLevel; }
function swingAvailable(m: Meter, level: SwingLevel): boolean {
  if (m.k !== 1) return false;
  const unit = Math.pow(2, m.effIdx) / (level === "8n" ? 8 : 16);
  return Number.isInteger(unit) && unit >= 1 && m.beatSteps % (unit * 2) === 0;
}
function buildTimeMap(m: Meter, measures: number, swing: number, level: SwingLevel): TimeMap {
  const totalSteps = m.measureSteps * measures;
  const q = new Float64Array(totalSteps + 1);
  const stepQ = m.stepQuarters;
  for (let i = 0; i <= totalSteps; i++) q[i] = i * stepQ;
  let effSwing = 50;
  if (swingAvailable(m, level) && swing > 50) {
    const unit = Math.pow(2, m.effIdx) / (level === "8n" ? 8 : 16);
    const pair = unit * 2;
    const r = clamp(swing, 50, 75) / 100;
    for (let p = 0; p + pair <= totalSteps; p += pair) {
      const q0 = q[p]; const dur = q[p + pair] - q0;
      for (let j = 1; j < pair; j++) {
        const rel = j / pair;
        const w = rel < 0.5 ? rel * 2 * r : r + (rel - 0.5) * 2 * (1 - r);
        q[p + j] = q0 + w * dur;
      }
    }
    effSwing = swing;
  }
  let ppq = 480;
  const need = m.k > 1 ? m.division * m.k : Math.pow(2, m.effIdx);
  while (((ppq * 4) % need) !== 0 && ppq < 20160) ppq += 480;
  const ticks = new Float64Array(totalSteps + 1);
  for (let i = 0; i <= totalSteps; i++) ticks[i] = Math.round(q[i] * ppq);
  return { q, ticks, ppq, totalSteps, stepQ, beatQ: m.beatQuarters, measureQ: m.beatQuarters * m.groups, swing: effSwing, swingLevel: level };
}
function tickAtStep(map: TimeMap, f: number): number {
  const i = clamp(Math.floor(f), 0, map.totalSteps - 1);
  const fr = clamp(f - i, 0, 1);
  return map.ticks[i] + fr * (map.ticks[i + 1] - map.ticks[i]);
}
function quarterAtStep(map: TimeMap, f: number): number {
  const i = clamp(Math.floor(f), 0, map.totalSteps - 1);
  const fr = clamp(f - i, 0, 1);
  return map.q[i] + fr * (map.q[i + 1] - map.q[i]);
}
function stepAtTick(map: TimeMap, t: number): number {
  const T = map.ticks;
  if (t <= 0) return 0;
  if (t >= T[map.totalSteps]) return map.totalSteps;
  let lo = 0, hi = map.totalSteps;
  while (lo + 1 < hi) { const mid = (lo + hi) >> 1; if (T[mid] <= t) lo = mid; else hi = mid; }
  const d = T[hi] - T[lo];
  return lo + (d > 0 ? (t - T[lo]) / d : 0);
}
interface Region { start: number; count: number; offsetTicks: number; startTick: number; lenTick: number; loop: boolean; }
interface PulseEvent { time: number; step: number; tracks: string[]; countIn?: number }

// ═══════════════════════════════════════════════════════════════════════════
// RENDERIZADOR DE REPRODUCCIÓN · rAF externo, DOM imperativo, CERO setState
//   Vigilancia de jank con 2 contadores (sin arrays ni sorts por frame).
// ═══════════════════════════════════════════════════════════════════════════
interface RendererConfig {
  timeMap: TimeMap; region: Region; meter: Meter; measures: number; totalSteps: number;
  ids: string[]; notations: NotationElement[][]; notationIdx: Int32Array[];
  lite: boolean; reducedFx: boolean;
}
class PlaybackRenderer {
  cfg: RendererConfig | null = null;
  playing = false;
  queue: PulseEvent[] = [];
  pausedStep = -1; pausedQuarter = -1; lastQuarter = -1; countInVal = 0;
  userScrolledAt = 0; viewportPx = 900;
  perfActive = false;
  onPerfFrame: ((dt: number) => void) | null = null;
  onSaturate: (() => void) | null = null;
  scrollEl: HTMLDivElement | null = null;
  leftScrollEl: HTMLDivElement | null = null;
  gridPlayEl: HTMLDivElement | null = null;
  gridPlayLabelEl: HTMLSpanElement | null = null;
  gridHeadEl: HTMLDivElement | null = null;
  leftHeadEl: HTMLDivElement | null = null;
  private rowFlash = new Map<string, HTMLDivElement>();
  private laneFlash = new Map<string, HTMLDivElement>();
  private rowHl = new Map<string, HTMLDivElement>();
  private flash = new Map<string, number>();
  private lastHlIdx = new Map<string, number>();
  private raf = 0; private last = 0;
  private lastVScroll = -1; private lastScroll = -1; private lastAutoScroll = 0; private lastSyll = "";
  private wdFrames = 0; private wdJank = 0; private wdLast = 0; private wdBad = 0;
  constructor(private clock: NexusClock) {}
  registerRowFlash(id: string, el: HTMLDivElement | null) { if (el) this.rowFlash.set(id, el); else this.rowFlash.delete(id); }
  registerLaneFlash(id: string, el: HTMLDivElement | null) { if (el) this.laneFlash.set(id, el); else this.laneFlash.delete(id); }
  registerRowHl(id: string, el: HTMLDivElement | null) { if (el) this.rowHl.set(id, el); else this.rowHl.delete(id); this.lastHlIdx.delete(id); }
  pruneTracks(ids: Set<string>) {
    const del = (m: Map<string, unknown>) => m.forEach((_, id) => { if (!ids.has(id)) m.delete(id); });
    del(this.rowFlash); del(this.laneFlash); del(this.rowHl); del(this.flash); del(this.lastHlIdx);
  }
  clearHighlights() { this.lastHlIdx.clear(); }
  resetPlayback() {
    this.queue.length = 0; this.pausedStep = -1; this.countInVal = 0;
    this.lastQuarter = -1; this.pausedQuarter = -1; this.flash.clear();
  }
  start() {
    this.last = now(); this.wdLast = this.last;
    const loop = () => { this.tick(); this.raf = requestAnimationFrame(loop); };
    this.raf = requestAnimationFrame(loop);
  }
  stop() { cancelAnimationFrame(this.raf); }
  private tick() {
    const t = now();
    const dt = Math.min(64, t - this.last); this.last = t;
    if (this.perfActive && this.onPerfFrame) this.onPerfFrame(dt);
    // Vigilante externo: 2 contadores, evaluación cada 2 s, sin asignaciones.
    this.wdFrames++; if (dt > 50) this.wdJank++;
    if (t - this.wdLast > 2000) {
      const ratio = this.wdJank / Math.max(1, this.wdFrames);
      this.wdBad = ratio > 0.22 ? this.wdBad + 1 : 0;
      if (this.wdBad >= 2 && this.playing) { this.wdBad = 0; this.onSaturate?.(); }
      this.wdFrames = 0; this.wdJank = 0; this.wdLast = t;
    }
    const cfg = this.cfg;
    if (!cfg) return;
    const playing = this.playing;
    const audioNow = Tone.now();
    const q = this.queue;
    let drained = false;
    while (q.length && q[0].time <= audioNow) {
      const ev = q.shift()!;
      drained = true;
      if (ev.countIn !== undefined) this.countInVal = ev.countIn;
      if (ev.step >= 0 && !cfg.reducedFx) for (const id of ev.tracks) this.flash.set(id, 1);
    }
    const map = cfg.timeMap;
    const reg = cfg.region;
    let stepF = -1;
    if (playing) {
      const ticks = Tone.Transport.ticks;
      if (ticks >= reg.offsetTicks) {
        let rel = ticks - reg.offsetTicks - reg.startTick;
        if (reg.loop && reg.lenTick > 0) rel = ((rel % reg.lenTick) + reg.lenTick) % reg.lenTick;
        stepF = stepAtTick(map, reg.startTick + rel);
        if (stepF >= reg.start + reg.count) stepF = reg.start + reg.count - 0.0001;
      }
      if (stepF >= 0) { this.pausedStep = stepF; this.lastQuarter = quarterAtStep(map, stepF); }
      else this.lastQuarter = -1;
    } else if (this.pausedStep >= 0) stepF = this.pausedStep;
    const intStep = stepF >= 0 ? Math.floor(stepF) : -1;
    const cont = this.scrollEl;
    const scrollLeft = cont ? cont.scrollLeft : 0;
    const scrollChanged = Math.abs(scrollLeft - this.lastScroll) > 0.5;
    this.lastScroll = scrollLeft;
    const vTop = cont ? cont.scrollTop : 0;
    if (vTop !== this.lastVScroll) {
      this.lastVScroll = vTop;
      const ls = this.leftScrollEl;
      if (ls && ls.scrollTop !== vTop) ls.scrollTop = vTop;
      const shadow = vTop > 2 ? "0 8px 18px -10px rgba(88,28,135,.55)" : "none";
      if (this.gridHeadEl) this.gridHeadEl.style.boxShadow = shadow;
      if (this.leftHeadEl) this.leftHeadEl.style.boxShadow = shadow;
    }
    const decay = Math.pow(0.0015, dt / 380);
    this.flash.forEach((v, id) => {
      const nv = v * decay;
      const show = nv > 0.004 ? nv : 0;
      this.flash.set(id, show);
      const a = this.rowFlash.get(id); if (a) a.style.opacity = show ? show.toFixed(3) : "0";
      const b = this.laneFlash.get(id); if (b) b.style.opacity = show ? (show * 0.9).toFixed(3) : "0";
    });
    const gp = this.gridPlayEl;
    if (gp) {
      if (stepF < 0) gp.style.opacity = "0";
      else { gp.style.opacity = playing ? "1" : "0.55"; gp.style.transform = `translate3d(${stepF * CELL}px,0,0)`; }
    }
    const ids = cfg.ids;
    const idxMaps = cfg.notationIdx;
    const notes = cfg.notations;
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      const el = this.rowHl.get(id); if (!el) continue;
      const mp = idxMaps[i]; const not = notes[i];
      if (!mp || !not || intStep < 0 || cfg.lite) { el.style.opacity = "0"; this.lastHlIdx.set(id, -1); continue; }
      const ei = mp[intStep] ?? -1;
      if (ei < 0) { el.style.opacity = "0"; this.lastHlIdx.set(id, -1); continue; }
      if (this.lastHlIdx.get(id) !== ei) {
        const e = not[ei];
        el.style.width = `${(e.endStep - e.startStep) * CELL}px`;
        el.style.transform = `translate3d(${e.startStep * CELL}px,0,0)`;
        el.style.opacity = e.type === "note" ? "1" : "0.5";
        this.lastHlIdx.set(id, ei);
      }
    }
    if (cont) {
      const vw = this.viewportPx || cont.clientWidth || 900;
      if (playing && stepF >= 0 && t - this.lastAutoScroll > 220 && Date.now() - this.userScrolledAt > 3000) {
        const x = stepF * CELL;
        if (x < scrollLeft + vw * 0.12 || x > scrollLeft + vw * 0.82) {
          cont.scrollLeft = Math.max(0, x - vw * 0.3);
          this.lastAutoScroll = t;
        }
      }
    }
    const m = cfg.meter;
    const inM = intStep >= 0 ? intStep % m.measureSteps : 0;
    const syllNow = intStep >= 0 ? countLabel(inM, m) : "";
    const lbl = this.gridPlayLabelEl;
    if (lbl && syllNow !== this.lastSyll) { lbl.textContent = syllNow; this.lastSyll = syllNow; }
    this.clock.publish({
      measure: intStep >= 0 ? Math.floor(intStep / m.measureSteps) + 1 : 0,
      beat: intStep >= 0 ? Math.floor(inM / m.beatSteps) + 1 : 0,
      syll: intStep >= 0 ? syllNow : "–",
      countIn: this.countInVal,
      playing: playing && intStep >= 0,
      total: cfg.measures,
      groups: m.groups,
    });
    if (playing || drained || scrollChanged || stepF >= 0) this.clock.emitFrame({ step: stepF, intStep, playing, countIn: this.countInVal, dt });
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// GENERADOR DE MIDI
// ═══════════════════════════════════════════════════════════════════════════
const MIDI_CHANNEL = 9;
const DURATION_QUARTERS: Record<string, number> = { "1n": 4, "2n": 2, "4n": 1, "8n": 0.5, "16n": 0.25, "32n": 0.125, "64n": 0.0625 };
interface MidiOptions { mode?: "performance" | "notation"; gate?: number; respectMuteSolo?: boolean; markers?: boolean; }
interface MidiEvent { tick: number; order: number; data: number[] }
function writeVarLen(value: number): number[] {
  const bytes: number[] = [];
  let v = Math.max(0, Math.round(value));
  bytes.unshift(v & 0x7f);
  v >>= 7;
  while (v > 0) { bytes.unshift((v & 0x7f) | 0x80); v >>= 7; }
  return bytes;
}
function pushBytes(dst: number[], src: number[]): void { for (let i = 0; i < src.length; i++) dst.push(src[i]); }
function midiMeta(type: number, text: string): number[] {
  const chars: number[] = [];
  for (const ch of text) { const c = ch.codePointAt(0) ?? 63; chars.push(c < 256 ? c : 63); }
  return [0xff, type, ...writeVarLen(chars.length), ...chars];
}
function durationToTicks(duration: string, ppq: number): number {
  return Math.max(1, Math.round((DURATION_QUARTERS[duration] ?? 0.25) * ppq));
}
function trackVelocity(track: Track): number {
  const inst = INSTRUMENTS[track.type];
  const gain = Math.pow(10, track.volume / 20);
  return Math.max(1, Math.min(127, Math.round((inst.velocity ?? 0.8) * gain * 127)));
}
function renderMidiTrack(events: MidiEvent[]): number[] {
  events.sort((a, b) => a.tick - b.tick || a.order - b.order);
  const out: number[] = [];
  let last = 0;
  for (const ev of events) { pushBytes(out, writeVarLen(ev.tick - last)); pushBytes(out, ev.data); last = ev.tick; }
  pushBytes(out, writeVarLen(0));
  pushBytes(out, [0xff, 0x2f, 0x00]);
  return out;
}
function generateMidi(tracks: Track[], meter: Meter, measures: number, bpm: number, scope: "part" | "score", trackId: string | undefined, opts: MidiOptions, map: TimeMap): Blob {
  const { mode = "performance", gate = 0.9, respectMuteSolo = true, markers = true } = opts;
  const PPQ = map.ppq;
  const totalSteps = map.totalSteps;
  const totalTicks = map.ticks[totalSteps];
  const MIDI_GAP = Math.max(2, Math.round(PPQ / 80));
  let list = scope === "part" && trackId ? tracks.filter(t => t.id === trackId) : [...tracks];
  if (scope === "score" && respectMuteSolo) {
    const anySolo = list.some(t => t.solo);
    const audible = list.filter(t => (anySolo ? t.solo : !t.muted));
    if (audible.length > 0) list = audible;
  }
  const conductor: MidiEvent[] = [];
  const mpb = Math.round(60000000 / Math.max(1, bpm));
  conductor.push({ tick: 0, order: 0, data: [0xff, 0x51, 0x03, (mpb >> 16) & 255, (mpb >> 8) & 255, mpb & 255] });
  const clocks = Math.max(1, Math.round(24 * map.beatQ));
  conductor.push({ tick: 0, order: 1, data: [0xff, 0x58, 0x04, meter.beats, Math.round(Math.log2(meter.division)), clocks, 8] });
  conductor.push({ tick: 0, order: 2, data: midiMeta(0x03, APP_NAME) });
  const feelTxt = `${meter.k > 1 ? ` · ${TUPLET_NAMES[meter.k]} ${meter.k}:${meter.normal}` : ""}${map.swing > 50 ? ` · Swing ${map.swing}% (${map.swingLevel === "8n" ? "corcheas" : "semicorcheas"})` : ""}`;
  conductor.push({ tick: 0, order: 3, data: midiMeta(0x01, `1 paso = ${FIGURE_NAMES[FIGURE_ORDER[meter.effIdx]]}${feelTxt}`) });
  if (markers) for (let m = 0; m < measures; m++) conductor.push({ tick: map.ticks[m * meter.measureSteps], order: 4, data: midiMeta(0x06, `Compás ${m + 1}`) });
  const chunks: number[][] = [renderMidiTrack(conductor)];
  for (const track of list) {
    const inst = INSTRUMENTS[track.type];
    const note = inst.midiNote;
    const vel = trackVelocity(track);
    const events: MidiEvent[] = [
      { tick: 0, order: 0, data: midiMeta(0x03, track.label) },
      { tick: 0, order: 1, data: [0xc0 | MIDI_CHANNEL, 0x00] },
    ];
    const hits: { start: number; nominal: number }[] = [];
    if (mode === "notation") {
      const notation = patternToNotation(track.steps, track.cuts, meter, measures);
      let i = 0;
      while (i < notation.length) {
        const el = notation[i];
        if (el.type === "rest") { i++; continue; }
        let end = el.endStep, j = i + 1;
        while (j < notation.length && notation[j].type === "note" && notation[j].onsetStep === el.onsetStep) { end = notation[j].endStep; j++; }
        hits.push({ start: map.ticks[el.startStep], nominal: map.ticks[end] - map.ticks[el.startStep] });
        i = j;
      }
    } else {
      const instDurTicks = durationToTicks(inst.duration, PPQ);
      for (let s = 0; s < totalSteps; s++) {
        if (!track.steps[s]) continue;
        const mEnd = Math.min((Math.floor(s / meter.measureSteps) + 1) * meter.measureSteps, totalSteps);
        let limit = mEnd;
        for (let i = s + 1; i < mEnd; i++) { if (track.steps[i] || track.cuts?.[i]) { limit = i; break; } }
        hits.push({ start: map.ticks[s], nominal: Math.max(1, Math.min(instDurTicks, map.ticks[limit] - map.ticks[s])) });
      }
    }
    hits.forEach((h, k) => {
      const next = k + 1 < hits.length ? hits[k + 1].start : totalTicks;
      const room = Math.max(1, next - h.start - MIDI_GAP);
      const len = Math.max(1, Math.min(h.nominal, Math.round(room * gate)));
      events.push({ tick: h.start, order: 3, data: [0x90 | MIDI_CHANNEL, note, vel] });
      events.push({ tick: h.start + len, order: 2, data: [0x80 | MIDI_CHANNEL, note, 0] });
    });
    chunks.push(renderMidiTrack(events));
  }
  const data: number[] = [];
  pushBytes(data, [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, (chunks.length >> 8) & 255, chunks.length & 255, (PPQ >> 8) & 255, PPQ & 255]);
  for (const chunk of chunks) {
    pushBytes(data, [0x4d, 0x54, 0x72, 0x6b, (chunk.length >>> 24) & 255, (chunk.length >>> 16) & 255, (chunk.length >>> 8) & 255, chunk.length & 255]);
    pushBytes(data, chunk);
  }
  return new Blob([new Uint8Array(data)], { type: "audio/midi" });
}

// ═══════════════════════════════════════════════════════════════════════════
// GENERADOR DE MUSICXML
// ═══════════════════════════════════════════════════════════════════════════
function figureToMusicXMLType(figure: Figure): string {
  const map: Record<Figure, string> = { whole: "whole", half: "half", quarter: "quarter", eighth: "eighth", sixteenth: "16th", thirtysecond: "32nd", sixtyfourth: "64th" };
  return map[figure];
}
function generateMusicXML(tracks: Track[], meter: Meter, measures: number, bpm: number, scope: "part" | "score", trackId: string | undefined, swing: number, swingLevel: SwingLevel): Blob {
  const tracksToExport = scope === "part" && trackId ? tracks.filter(t => t.id === trackId) : tracks;
  const divisions = meter.k > 1 ? meter.division * meter.k : Math.pow(2, meter.effIdx);
  const perStep = divisions * meter.stepQuarters;
  const notations = tracksToExport.map(t => patternToNotation(t.steps, t.cuts, meter, measures));
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const timeMod = (el: NotationElement) => el.tuplet ? `<time-modification><actual-notes>${el.tuplet.k}</actual-notes><normal-notes>${el.tuplet.normal}</normal-notes></time-modification>` : "";
  let xml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="3.1">
<work><work-title>${esc(APP_NAME)}</work-title></work>
<identification>
<creator type="composer">${esc(AUTHOR)}</creator>
<encoding><software>${esc(APP_NAME)}</software><encoding-date>${new Date().toISOString().split("T")[0]}</encoding-date></encoding>
</identification>
<part-list>`;
  tracksToExport.forEach((track, idx) => { xml += `<score-part id="P${idx + 1}"><part-name>${esc(track.label)}</part-name></score-part>`; });
  xml += `</part-list>`;
  tracksToExport.forEach((track, partIdx) => {
    const notation = notations[partIdx];
    const xHead = X_HEADS.has(track.type);
    xml += `<part id="P${partIdx + 1}">`;
    let cursor = 0;
    for (let measure = 0; measure < measures; measure++) {
      const measureEnd = (measure + 1) * meter.measureSteps;
      xml += `<measure number="${measure + 1}">`;
      if (measure === 0) {
        xml += `<attributes><divisions>${divisions}</divisions><key><fifths>0</fifths></key>`;
        xml += `<time><beats>${meter.beats}</beats><beat-type>${meter.division}</beat-type></time>`;
        xml += `<clef><sign>percussion</sign></clef></attributes>`;
        xml += `<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${bpm}</per-minute></metronome></direction-type><sound tempo="${bpm}"/></direction>`;
        if (swing > 50) xml += `<direction placement="above"><direction-type><words>Swing ${swing}% · ${swingLevel === "8n" ? "corcheas" : "semicorcheas"}</words></direction-type></direction>`;
      }
      while (cursor < notation.length && notation[cursor].startStep < measureEnd) {
        const el = notation[cursor];
        const duration = Math.round((el.endStep - el.startStep) * perStep);
        const xmlType = figureToMusicXMLType(el.figure);
        const tupStart = !!el.tuplet?.first;
        const tupStop = !!el.tuplet?.last;
        if (el.type === "note") {
          const next = notation[cursor + 1];
          const tieStop = el.tied;
          const tieStart = !!next && next.type === "note" && next.tied && next.onsetStep === el.onsetStep;
          xml += `<note><unpitched><display-step>C</display-step><display-octave>4</display-octave></unpitched>`;
          xml += `<duration>${duration}</duration>`;
          if (tieStop) xml += `<tie type="stop"/>`;
          if (tieStart) xml += `<tie type="start"/>`;
          xml += `<type>${xmlType}</type>`;
          if (el.dotted) xml += `<dot/>`;
          xml += timeMod(el);
          xml += `<stem>up</stem>`;
          if (xHead) xml += `<notehead>x</notehead>`;
          if (tieStop || tieStart || tupStart || tupStop) {
            xml += `<notations>`;
            if (tieStop) xml += `<tied type="stop"/>`;
            if (tieStart) xml += `<tied type="start"/>`;
            if (tupStart) xml += `<tuplet number="1" type="start" bracket="yes"/>`;
            if (tupStop) xml += `<tuplet number="1" type="stop"/>`;
            xml += `</notations>`;
          }
          xml += `</note>`;
        } else {
          xml += `<note><rest${el.measureRest ? ' measure="yes"' : ""}/><duration>${duration}</duration><type>${xmlType}</type>`;
          if (el.dotted) xml += `<dot/>`;
          xml += timeMod(el);
          if (tupStart || tupStop) {
            xml += `<notations>`;
            if (tupStart) xml += `<tuplet number="1" type="start" bracket="yes"/>`;
            if (tupStop) xml += `<tuplet number="1" type="stop"/>`;
            xml += `</notations>`;
          }
          xml += `</note>`;
        }
        cursor++;
      }
      xml += `</measure>`;
    }
    xml += `</part>`;
  });
  xml += `</score-partwise>`;
  return new Blob([xml], { type: "application/xml" });
}

// ═══════════════════════════════════════════════════════════════════════════
// GENERADOR DE AUDIO WAV
// ═══════════════════════════════════════════════════════════════════════════
async function generateAudio(tracks: Track[], meter: Meter, measures: number, bpm: number, scope: "part" | "score", trackId: string | undefined, map: TimeMap): Promise<Blob> {
  const tracksToExport = scope === "part" && trackId ? tracks.filter(t => t.id === trackId) : tracks;
  const totalSteps = map.totalSteps;
  const safeBpm = Math.max(30, Math.min(260, bpm || 90));
  const secPerQuarter = 60 / safeBpm;
  let totalDuration = map.q[totalSteps] * secPerQuarter + 1.5;
  if (!isFinite(totalDuration) || totalDuration <= 0) totalDuration = 1;
  totalDuration = Math.max(0.5, Math.min(600, totalDuration));
  const rendered = await Tone.Offline(() => {
    tracksToExport.forEach(track => {
      const inst = INSTRUMENTS[track.type];
      let synth: any;
      switch (track.type) {
        case "kick": case "tom-high": case "tom-low":
          synth = new Tone.MembraneSynth({ pitchDecay: 0.05, octaves: 4, envelope: { attack: 0.001, decay: 0.4, sustain: 0.01, release: 1 }, volume: track.volume }).toDestination(); break;
        case "snare": case "clap":
          synth = new Tone.NoiseSynth({ noise: { type: track.type === "clap" ? "pink" : "white" }, envelope: { attack: 0.001, decay: track.type === "clap" ? 0.15 : 0.1, sustain: 0, release: 0.1 }, volume: track.volume }).toDestination(); break;
        case "hihat-closed": case "hihat-open":
          synth = new Tone.NoiseSynth({ noise: { type: "white" }, envelope: { attack: 0.001, decay: track.type === "hihat-open" ? 0.3 : 0.05, sustain: 0, release: 0.1 }, volume: track.volume }).toDestination(); break;
        case "clave": case "cowbell": case "rimshot":
          synth = new Tone.Synth({ oscillator: { type: track.type === "clave" ? "sine" : "square" }, envelope: { attack: 0.001, decay: 0.05, sustain: 0, release: 0.05 }, volume: track.volume }).toDestination(); break;
        default: synth = new Tone.MembraneSynth({ volume: track.volume }).toDestination();
      }
      const isNoise = track.type === "snare" || track.type === "clap" || track.type.includes("hihat");
      const velocity = inst.velocity ?? 1;
      const instDurSec = (DURATION_QUARTERS[inst.duration] ?? 0.25) * secPerQuarter;
      for (let step = 0; step < totalSteps; step++) {
        if (!track.steps[step]) continue;
        const mEnd = Math.min((Math.floor(step / meter.measureSteps) + 1) * meter.measureSteps, totalSteps);
        let limit = mEnd;
        for (let i = step + 1; i < mEnd; i++) { if (track.steps[i] || track.cuts?.[i]) { limit = i; break; } }
        const durSec = Math.max(0.02, Math.min(instDurSec, (map.q[limit] - map.q[step]) * secPerQuarter));
        const noteTime = map.q[step] * secPerQuarter;
        if (isNoise) synth.triggerAttackRelease(durSec, noteTime, velocity);
        else synth.triggerAttackRelease(inst.note || "C2", durSec, noteTime, velocity);
      }
    });
  }, totalDuration);
  const buffer = rendered.get();
  if (!buffer) throw new Error("El render offline no devolvió audio");
  return new Blob([bufferToWav(buffer)], { type: "audio/wav" });
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
}

function bufferToWav(buffer: AudioBuffer): ArrayBuffer {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const bitDepth = 16;
  const bytesPerSample = bitDepth / 8;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = buffer.length * blockAlign;
  const totalSize = 44 + dataSize;
  const arrayBuffer = new ArrayBuffer(totalSize);
  const view = new DataView(arrayBuffer);
  writeAscii(view, 0, "RIFF");
  view.setUint32(4, totalSize - 8, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);
  writeAscii(view, 36, "data");
  view.setUint32(40, dataSize, true);
  const channels: Float32Array[] = [];
  for (let i = 0; i < numChannels; i++) channels.push(buffer.getChannelData(i));
  let offset = 44;
  for (let i = 0; i < buffer.length; i++) {
    for (let channel = 0; channel < numChannels; channel++) {
      const sample = Math.max(-1, Math.min(1, channels[channel][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return arrayBuffer;
}
function writeString(view: DataView, offset: number, string: string): void {
  for (let i = 0; i < string.length; i++) view.setUint8(offset + i, string.charCodeAt(i));
}

// ═══════════════════════════════════════════════════════════════════════════
// GEOMETRÍA DE GRABADO
// ═══════════════════════════════════════════════════════════════════════════
const SC = { SYS_H: 152, STAFF_Y: 86, STEM_TOP: 38, BEAM_Y: 36.5, BEAM_H: 4, BEAM_GAP: 6.5, COUNT_Y: 124, NUM_Y: 18, PAD_R: 10, LEFT_FIRST: 66, LEFT_REST: 42, INSET: 9, PLAY_TOP: 28, PLAY_H: 104 };
const FS = { GAP: 104, TOP: 18, LABEL_W: 96 };
const fullSystemHeight = (n: number) => FS.TOP + SC.SYS_H + Math.max(0, n - 1) * FS.GAP;
interface ScoreSlot { el: NotationElement; idx: number; x: number; w: number; headX: number; flags: number }
interface ScoreBeam { x1: number; x2: number; y: number }
interface ScoreTuplet { x1: number; x2: number; k: number; normal: number }
interface ScoreMeasure { idx: number; x: number; w: number; slots: ScoreSlot[]; beams: ScoreBeam[]; flags: { x: number; n: number }[]; tuplets: ScoreTuplet[] }
interface ScoreSystem { start: number; count: number; left: number; width: number; measures: ScoreMeasure[] }
interface ScoreLayout { systems: ScoreSystem[]; mps: number }
interface FullSystem { start: number; count: number; left: number; width: number; measures: { idx: number; x: number; w: number }[]; staves: { measures: ScoreMeasure[] }[] }
interface FullLayout { systems: FullSystem[]; mps: number }
type ElemRef = { el: NotationElement; idx: number };
function measureElementLists(notation: NotationElement[], m: Meter, measures: number): ElemRef[][] {
  const per: ElemRef[][] = [];
  let p = 0;
  for (let mm = 0; mm < measures; mm++) {
    const end = (mm + 1) * m.measureSteps;
    const arr: ElemRef[] = [];
    while (p < notation.length && notation[p].startStep < end) { arr.push({ el: notation[p], idx: p }); p++; }
    per.push(arr);
  }
  return per;
}
function layoutMeasure(arr: ElemRef[], mi: number, mx: number, mw: number, minEl: number, m: Meter): ScoreMeasure {
  const nat = (d: number) => Math.max(minEl, 12 + 13 * Math.sqrt(d));
  const avail = mw - 8;
  const nats = arr.map(a => nat(a.el.endStep - a.el.startStep));
  const tot = nats.reduce((a, b) => a + b, 0) || 1;
  let ws = nats.map(n => Math.max(minEl, (n * avail) / tot));
  if (ws.reduce((a, b) => a + b, 0) > avail + 0.5) ws = arr.map(() => avail / Math.max(1, arr.length));
  let cur = mx + 4;
  const slots: ScoreSlot[] = [];
  arr.forEach((a, i) => {
    const w = ws[i];
    const headX = a.el.measureRest ? mx + mw / 2 : cur + SC.INSET;
    const flags = a.el.type === "note" ? Math.max(0, FIGURE_ORDER.indexOf(a.el.figure) - 2) : 0;
    slots.push({ el: a.el, idx: a.idx, x: cur, w, headX, flags });
    cur += w;
  });
  const beams: ScoreBeam[] = [];
  const flagsL: { x: number; n: number }[] = [];
  let g: ScoreSlot[] = [];
  const flush = () => {
    if (!g.length) return;
    if (g.length === 1) flagsL.push({ x: g[0].headX + 4.6, n: g[0].flags });
    else {
      for (let lv = 1; lv <= 4; lv++) {
        let run: ScoreSlot[] = [];
        const flushRun = () => {
          if (!run.length) return;
          const y = SC.BEAM_Y + (lv - 1) * SC.BEAM_GAP;
          if (run.length >= 2) beams.push({ x1: run[0].headX + 4.6, x2: run[run.length - 1].headX + 4.6, y });
          else { const sx = run[0].headX + 4.6; const last = run[0] === g[g.length - 1]; beams.push(last ? { x1: sx - 7, x2: sx, y } : { x1: sx, x2: sx + 7, y }); }
          run = [];
        };
        for (const sl of g) { if (sl.flags >= lv) run.push(sl); else flushRun(); }
        flushRun();
      }
    }
    g = [];
  };
  for (const sl of slots) {
    const e = sl.el;
    const ok = e.type === "note" && sl.flags > 0;
    if (ok && g.length) {
      const prev = g[g.length - 1].el;
      if (prev.endStep !== e.startStep || Math.floor(prev.startStep / m.beatSteps) !== Math.floor(e.startStep / m.beatSteps)) flush();
    }
    if (ok) g.push(sl); else flush();
  }
  flush();
  const tuplets: ScoreTuplet[] = [];
  let tg: ScoreSlot[] = [];
  const flushT = () => {
    if (tg.length) { const t = tg[0].el.tuplet!; tuplets.push({ x1: tg[0].headX - 6, x2: tg[tg.length - 1].headX + 8, k: t.k, normal: t.normal }); }
    tg = [];
  };
  for (const sl of slots) {
    const t = sl.el.tuplet;
    if (t) { if (tg.length && tg[tg.length - 1].el.tuplet!.group !== t.group) flushT(); tg.push(sl); }
    else flushT();
  }
  flushT();
  return { idx: mi, x: mx, w: mw, slots, beams, flags: flagsL, tuplets };
}
function buildScoreLayout(notation: NotationElement[], m: Meter, measures: number, width: number): ScoreLayout {
  const minEl = width < 400 ? 16 : width < 640 ? 19 : 22;
  const per = measureElementLists(notation, m, measures);
  const minWs = per.map(a => a.length * minEl + 16);
  const globalMin = Math.max(...minWs, 80);
  let mps = 1;
  for (const c of [4, 2, 1]) { if (c <= measures && SC.LEFT_FIRST + c * globalMin + SC.PAD_R <= width) { mps = c; break; } }
  const systems: ScoreSystem[] = [];
  for (let s = 0; s < measures; s += mps) {
    const count = Math.min(mps, measures - s);
    const left = s === 0 ? SC.LEFT_FIRST : SC.LEFT_REST;
    const mw = Math.max((width - left - SC.PAD_R) / count, Math.max(...minWs.slice(s, s + count)));
    const sysW = left + count * mw + SC.PAD_R;
    const measuresL: ScoreMeasure[] = [];
    for (let k = 0; k < count; k++) measuresL.push(layoutMeasure(per[s + k], s + k, left + k * mw, mw, minEl, m));
    systems.push({ start: s, count, left, width: sysW, measures: measuresL });
  }
  return { systems, mps };
}
function buildFullScoreLayout(notations: NotationElement[][], m: Meter, measures: number, width: number): FullLayout {
  const minEl = width < 380 ? 15 : width < 620 ? 18 : 21;
  const pers = notations.map(n => measureElementLists(n, m, measures));
  const minWs: number[] = [];
  for (let mm = 0; mm < measures; mm++) minWs.push(Math.max(80, ...pers.map(p => (p[mm]?.length ?? 0) * minEl + 16)));
  const globalMin = Math.max(...minWs, 80);
  let mps = 1;
  for (const c of [4, 2, 1]) { if (c <= measures && SC.LEFT_FIRST + c * globalMin + SC.PAD_R <= width) { mps = c; break; } }
  const systems: FullSystem[] = [];
  for (let s = 0; s < measures; s += mps) {
    const count = Math.min(mps, measures - s);
    const left = s === 0 ? SC.LEFT_FIRST : SC.LEFT_REST;
    const mw = Math.max((width - left - SC.PAD_R) / count, Math.max(...minWs.slice(s, s + count)));
    const sysW = left + count * mw + SC.PAD_R;
    const measuresMeta = Array.from({ length: count }, (_, k) => ({ idx: s + k, x: left + k * mw, w: mw }));
    const staves = pers.map(per => ({ measures: Array.from({ length: count }, (_, k) => layoutMeasure(per[s + k] ?? [], s + k, left + k * mw, mw, minEl, m)) }));
    systems.push({ start: s, count, left, width: sysW, measures: measuresMeta, staves });
  }
  return { systems, mps };
}
// ── Índices planos O(1) para el bucle de reproducción del score ──
// ── Índices planos O(1) para el bucle de reproducción del score ──
interface StaffLookup { byStep: Int32Array; x: Float64Array; w: Float64Array; headX: Float64Array; start: Int32Array; end: Int32Array; si: Int32Array; gidx: Int32Array; }
function makeLookup(total: number, totalSteps: number): StaffLookup {
  return { byStep: new Int32Array(totalSteps).fill(-1), x: new Float64Array(total), w: new Float64Array(total), headX: new Float64Array(total), start: new Int32Array(total), end: new Int32Array(total), si: new Int32Array(total), gidx: new Int32Array(total) };
}
function fillLookup(lookup: StaffLookup, measures: ScoreMeasure[], si: number, totalSteps: number, cursor: { n: number }) {
  for (const me of measures) for (const sl of me.slots) {
    const i = cursor.n++;
    lookup.x[i] = sl.x; lookup.w[i] = sl.w; lookup.headX[i] = sl.headX;
    lookup.start[i] = sl.el.startStep; lookup.end[i] = sl.el.endStep;
    lookup.si[i] = si; lookup.gidx[i] = sl.idx;
    const a = Math.max(0, sl.el.startStep), b = Math.min(totalSteps, sl.el.endStep);
    for (let s = a; s < b; s++) lookup.byStep[s] = i;
  }
}
function countPartSlots(layout: ScoreLayout): number {
  let n = 0;
  for (const sys of layout.systems) for (const me of sys.measures) n += me.slots.length;
  return n;
}
function countFullSlots(layout: FullLayout, ti: number): number {
  let n = 0;
  for (const sys of layout.systems) for (const me of sys.staves[ti]?.measures ?? []) n += me.slots.length;
  return n;
}
function buildPartLookup(layout: ScoreLayout, totalSteps: number): StaffLookup {
  const lk = makeLookup(countPartSlots(layout), totalSteps);
  const cursor = { n: 0 };
  layout.systems.forEach((sys, si) => fillLookup(lk, sys.measures, si, totalSteps, cursor));
  return lk;
}
function buildFullLookups(layout: FullLayout, trackCount: number, totalSteps: number): StaffLookup[] {
  return Array.from({ length: trackCount }, (_, ti) => {
    const lk = makeLookup(countFullSlots(layout, ti), totalSteps);
    const cursor = { n: 0 };
    layout.systems.forEach((sys, si) => fillLookup(lk, sys.staves[ti]?.measures ?? [], si, totalSteps, cursor));
    return lk;
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// GENERADOR DE PDF VECTORIAL
// ═══════════════════════════════════════════════════════════════════════════
const PDF_INK = "#18181b"; const PDF_MUTED = "#6b7280"; const PDF_FAINT = "#a1a1aa"; const PDF_VIOLET = "#6d28d9"; const PDF_LOOPFILL = "#f3eeff"; const PDF_RULE = "#d4d4d8";
function pdfColor(hex: string, stroke: boolean): string { const n = parseInt(hex.slice(1), 16); const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255; return `${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} ${stroke ? "RG" : "rg"}`; }
function pdfEsc(s: string): string { let out = ""; for (const ch of s) { const c = ch.charCodeAt(0); if (ch === "(" || ch === ")" || ch === "\\") out += "\\" + ch; else if (c < 256) out += ch; else out += "-"; } return out; }
const HELV_NARROW: Record<string, number> = { " ": 0.278, "i": 0.222, "l": 0.222, "j": 0.222, "t": 0.278, "f": 0.278, "r": 0.333, "m": 0.833, "w": 0.722, "I": 0.278, "L": 0.556, "M": 0.833, "W": 0.944, ".": 0.278, ",": 0.278, ":": 0.278, "·": 0.278, "-": 0.333, "/": 0.278, "=": 0.584, "(": 0.333, ")": 0.333 };
function pdfTextWidth(s: string, size: number, font: string): number { const times = font === "F3" || font === "F4"; let w = 0; for (const ch of s) { if (!times && HELV_NARROW[ch] !== undefined) w += HELV_NARROW[ch]; else if (/[0-9]/.test(ch)) w += times ? 0.5 : 0.556; else if (/[A-ZÁÉÍÓÚÑÜ]/.test(ch)) w += times ? 0.68 : 0.68; else if (/[a-záéíóúñü]/.test(ch)) w += times ? 0.48 : 0.556; else w += 0.3; } return w * size; }
class PdfPen {
  ops: string[] = [];
  constructor(private ox: number, private oy: number, private s: number) {}
  private X(v: number) { return (this.ox + v * this.s).toFixed(2); }
  private Y(v: number) { return (this.oy - v * this.s).toFixed(2); }
  line(x1: number, y1: number, x2: number, y2: number, w: number, color: string) { this.ops.push(`${pdfColor(color, true)} ${(w * this.s).toFixed(2)} w 1 J 1 j ${this.X(x1)} ${this.Y(y1)} m ${this.X(x2)} ${this.Y(y2)} l S`); }
  rect(x: number, y: number, w: number, h: number, color: string) { this.ops.push(`${pdfColor(color, false)} ${this.X(x)} ${this.Y(y + h)} ${(w * this.s).toFixed(2)} ${(h * this.s).toFixed(2)} re f`); }
  curve(p0: number[], c1: number[], c2: number[], p1: number[], w: number, color: string) { this.ops.push(`${pdfColor(color, true)} ${(w * this.s).toFixed(2)} w 1 J 1 j ${this.X(p0[0])} ${this.Y(p0[1])} m ${this.X(c1[0])} ${this.Y(c1[1])} c ${this.X(c2[0])} ${this.Y(c2[1])} c ${this.X(p1[0])} ${this.Y(p1[1])} c S`); }
  quad(x0: number, y0: number, qx: number, qy: number, x1: number, y1: number, w: number, color: string) { this.curve([x0, y0], [x0 + (2 / 3) * (qx - x0), y0 + (2 / 3) * (qy - y0)], [x1 + (2 / 3) * (qx - x1), y1 + (2 / 3) * (qy - y1)], [x1, y1], w, color); }
  ellipse(cx: number, cy: number, rx: number, ry: number, rot: number, filled: boolean, color: string, lw: number) {
    const k = 0.5522847498; const a = (rot * Math.PI) / 180, co = Math.cos(a), si = Math.sin(a);
    const P = (dx: number, dy: number) => [cx + dx * co - dy * si, cy + dx * si + dy * co];
    const p0 = P(rx, 0), p1 = P(0, ry), p2 = P(-rx, 0), p3 = P(0, -ry);
    const segs = [[P(rx, k * ry), P(k * rx, ry), p1], [P(-k * rx, ry), P(-rx, k * ry), p2], [P(-rx, -k * ry), P(-k * rx, -ry), p3], [P(k * rx, -ry), P(rx, -k * ry), p0]];
    let d = `${this.X(p0[0])} ${this.Y(p0[1])} m`;
    for (const s of segs) d += ` ${this.X(s[0][0])} ${this.Y(s[0][1])} ${this.X(s[1][0])} ${this.Y(s[1][1])} ${this.X(s[2][0])} ${this.Y(s[2][1])} c`;
    d += " h";
    this.ops.push(filled ? `${pdfColor(color, false)} ${d} f` : `${pdfColor(color, true)} ${(lw * this.s).toFixed(2)} w ${d} S`);
  }
  circle(cx: number, cy: number, r: number, color: string) { this.ellipse(cx, cy, r, r, 0, true, color, 0); }
  text(s: string, x: number, y: number, size: number, font: string, color: string, align: "left" | "center" | "right" = "left") {
    const fs = size * this.s; const w = pdfTextWidth(s, fs, font);
    const tx = align === "center" ? this.ox + x * this.s - w / 2 : align === "right" ? this.ox + x * this.s - w : this.ox + x * this.s;
    this.ops.push(`BT ${pdfColor(color, false)} /${font} ${fs.toFixed(2)} Tf ${tx.toFixed(2)} ${this.Y(y)} Td (${pdfEsc(s)}) Tj ET`);
  }
}
interface PdfPage { w: number; h: number; ops: string[] }
interface PdfMeta { title: string; author: string; subject: string }
class PdfDoc {
  pages: PdfPage[] = []; ops: string[] = []; y: number; contLabel = "";
  constructor(public PW: number, public PH: number, public M: number) { this.y = M; }
  get contentW() { return this.PW - this.M * 2; }
  text(s: string, x: number, yTop: number, size: number, font: string, color: string, align: "left" | "center" | "right" = "left") { const w = pdfTextWidth(s, size, font); const tx = align === "center" ? this.M + (this.contentW - w) / 2 : align === "right" ? this.PW - this.M - w : x; this.ops.push(`BT ${pdfColor(color, false)} /${font} ${size.toFixed(2)} Tf ${tx.toFixed(2)} ${(this.PH - yTop).toFixed(2)} Td (${pdfEsc(s)}) Tj ET`); }
  rule(yTop: number, w: number, color: string, x1?: number, x2?: number) { this.ops.push(`${pdfColor(color, true)} ${w} w ${(x1 ?? this.M).toFixed(2)} ${(this.PH - yTop).toFixed(2)} m ${(x2 ?? this.PW - this.M).toFixed(2)} ${(this.PH - yTop).toFixed(2)} l S`); }
  newPage() { this.pages.push({ w: this.PW, h: this.PH, ops: this.ops }); this.ops = []; this.y = this.M + (this.contLabel ? 26 : 0); if (this.contLabel) this.text(`${this.contLabel} · continuación`, this.M, this.M + 12, 8.5, "F2", PDF_MUTED); }
  ensure(h: number) { if (this.y + h > this.PH - this.M - 26) this.newPage(); }
  tempoMark(x: number, yTop: number, bpm: number) { const pen = new PdfPen(x, this.PH - yTop, 1); pen.ellipse(5, 0, 4.4, 3.2, -18, true, PDF_INK, 0); pen.line(8.9, -2, 8.9, -17, 1.5, PDF_INK); pen.text(`= ${bpm}`, 14, 3.5, 11, "F2", PDF_INK); this.ops.push(...pen.ops); }
  add(pen: PdfPen) { this.ops.push(...pen.ops); }
  finish() { if (this.ops.length || this.pages.length === 0) this.pages.push({ w: this.PW, h: this.PH, ops: this.ops }); this.ops = []; }
}
function buildPdfBlob(pages: PdfPage[], meta: PdfMeta): Blob {
  const objs: string[] = []; const pageRefs: string[] = [];
  pages.forEach((_, i) => pageRefs.push(`${7 + i * 2} 0 R`));
  objs[0] = `<< /Type /Catalog /Pages 2 0 R >>`;
  objs[1] = `<< /Type /Pages /Kids [${pageRefs.join(" ")}] /Count ${pages.length} >>`;
  objs[2] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>`;
  objs[3] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>`;
  objs[4] = `<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>`;
  objs[5] = `<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold /Encoding /WinAnsiEncoding >>`;
  pages.forEach((pg, i) => {
    const pageNum = 7 + i * 2; const contentNum = pageNum + 1; const content = pg.ops.join("\n");
    objs[pageNum - 1] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pg.w.toFixed(2)} ${pg.h.toFixed(2)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R /F4 6 0 R >> >> /Contents ${contentNum} 0 R >>`;
    objs[contentNum - 1] = `<< /Length ${content.length} >>\nstream\n${content}\nendstream`;
  });
  const infoNum = objs.length + 1;
  objs.push(`<< /Title (${pdfEsc(meta.title)}) /Author (${pdfEsc(meta.author)}) /Subject (${pdfEsc(meta.subject)}) /Creator (${pdfEsc(APP_NAME)}) /Producer (${pdfEsc(APP_NAME)}) >>`);
  let pdf = "%PDF-1.4\n"; const offsets: number[] = [];
  objs.forEach((body, i) => { offsets[i] = pdf.length; pdf += `${i + 1} 0 obj\n${body}\nendobj\n`; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  offsets.forEach(o => { pdf += `${String(o).padStart(10, "0")} 00000 n \n`; });
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info ${infoNum} 0 R >>\nstartxref\n${xref}\n%%EOF`;
  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i) & 0xff;
  return new Blob([bytes], { type: "application/pdf" });
}
interface PdfStaffOpts { measures: ScoreMeasure[]; notation: NotationElement[]; posMap: Map<number, { si: number; headX: number }>; si: number; sysLeft: number; sysWidth: number; sysStart: number; sysCount: number; meter: Meter; timeSig: { beats: number; division: number }; xStyle: boolean; showTimeSig: boolean; showMeasureNumbers: boolean; showBarlines: boolean; isLastSystem: boolean; loopEnabled: boolean; loopStart: number; loopEnd: number; showLoopShade: boolean; }
function drawPdfStaff(pen: PdfPen, o: PdfStaffOpts) {
  const endX = o.sysWidth - SC.PAD_R;
  if (o.showLoopShade && o.loopEnabled) {
    const from = Math.max(o.loopStart - 1, o.sysStart); const to = Math.min(o.loopEnd, o.sysStart + o.sysCount);
    if (to > from) {
      const x1 = o.measures[from - o.sysStart].x; const last = o.measures[to - 1 - o.sysStart]; const x2 = last.x + last.w;
      pen.rect(x1, SC.PLAY_TOP - 8, x2 - x1, SC.PLAY_H + 16, PDF_LOOPFILL);
      pen.line(x1, SC.PLAY_TOP - 8, x2, SC.PLAY_TOP - 8, 1.6, PDF_VIOLET);
      pen.text("REPETIR", x1 + 3, SC.PLAY_TOP - 12, 7, "F2", PDF_VIOLET);
    }
  }
  pen.line(o.sysLeft, SC.STAFF_Y, endX, SC.STAFF_Y, 1.4, PDF_INK);
  pen.rect(12, SC.STAFF_Y - 11, 3.2, 22, PDF_INK); pen.rect(19, SC.STAFF_Y - 11, 3.2, 22, PDF_INK);
  if (o.showTimeSig) { pen.text(String(o.timeSig.beats), 46, SC.STAFF_Y - 2.5, 17, "F4", PDF_INK, "center"); pen.text(String(o.timeSig.division), 46, SC.STAFF_Y + 15.5, 17, "F4", PDF_INK, "center"); }
  for (const me of o.measures) {
    const inLoop = o.loopEnabled && me.idx + 1 >= o.loopStart && me.idx + 1 <= o.loopEnd;
    if (o.showMeasureNumbers) pen.text(String(me.idx + 1), me.x + 3, SC.NUM_Y, 10.5, "F2", inLoop ? PDF_VIOLET : PDF_FAINT);
    if (o.showBarlines) pen.line(me.x, SC.STAFF_Y - 13, me.x, SC.STAFF_Y + 13, 1.2, PDF_INK);
    for (const sl of me.slots) {
      const e = sl.el; const hx = sl.headX; const sx = hx + 4.6;
      const filled = e.figure !== "whole" && e.figure !== "half"; const hasStem = e.figure !== "whole";
      if (e.type === "note") {
        if (o.xStyle) {
          if (!filled) pen.ellipse(hx, SC.STAFF_Y, 7.2, 5.6, 0, false, PDF_INK, 1.6);
          pen.line(hx - 4.6, SC.STAFF_Y - 4.6, hx + 4.6, SC.STAFF_Y + 4.6, 2.6, PDF_INK);
          pen.line(hx - 4.6, SC.STAFF_Y + 4.6, hx + 4.6, SC.STAFF_Y - 4.6, 2.6, PDF_INK);
        } else pen.ellipse(hx, SC.STAFF_Y, e.figure === "whole" ? 6.8 : 5.4, e.figure === "whole" ? 4.6 : 3.9, -18, filled, PDF_INK, 1.8);
        if (hasStem) pen.line(sx, SC.STAFF_Y - 3, sx, SC.STEM_TOP, 1.6, PDF_INK);
        if (e.dotted) pen.circle(hx + 11.5, SC.STAFF_Y - 4.5, 1.8, PDF_INK);
      } else if (e.measureRest || e.figure === "whole") { pen.rect(hx - 8, SC.STAFF_Y, 16, 5, PDF_INK); if (e.dotted) pen.circle(hx + 12, SC.STAFF_Y + 2.5, 1.8, PDF_INK); }
      else if (e.figure === "half") { pen.rect(hx - 8, SC.STAFF_Y - 5, 16, 5, PDF_INK); if (e.dotted) pen.circle(hx + 12, SC.STAFF_Y - 2.5, 1.8, PDF_INK); }
      else {
        const gx = (u: number) => hx - 16.2 + 1.35 * u; const gy = (v: number) => SC.STAFF_Y - 16.2 + 1.35 * v;
        if (e.figure === "quarter") { pen.line(gx(9), gy(3), gx(14), gy(9), 2.7, PDF_INK); pen.line(gx(14), gy(9), gx(10), gy(13), 2.7, PDF_INK); pen.line(gx(10), gy(13), gx(14), gy(17), 2.7, PDF_INK); pen.quad(gx(14), gy(17), gx(10), gy(17), gx(10), gy(21), 2.7, PDF_INK); }
        else {
          pen.line(gx(15), gy(3), gx(10), gy(21), 2.16, PDF_INK);
          const nf = FIGURE_ORDER.indexOf(e.figure) - 2;
          for (let i = 0; i < nf; i++) { const cy = 6 + i * 5; const stx = 15 - ((cy - 3) * 5) / 18; pen.circle(gx(stx - 4), gy(cy), 2.7, PDF_INK); pen.quad(gx(stx - 4), gy(cy), gx(stx - 1.5), gy(cy + 0.5), gx(stx), gy(cy - 2), 1.89, PDF_INK); }
        }
        if (e.dotted) pen.circle(gx(20.5), gy(12), 2.3, PDF_INK);
      }
      if (!e.tied && !e.measureRest) pen.text(countLabel(e.startStep % o.meter.measureSteps, o.meter), hx, SC.COUNT_Y, 10.5, e.type === "note" ? "F2" : "F1", e.type === "note" ? PDF_MUTED : PDF_FAINT, "center");
    }
    for (const b of me.beams) pen.rect(b.x1, b.y, Math.max(1.5, b.x2 - b.x1), SC.BEAM_H, PDF_INK);
    for (const f of me.flags) for (let j = 0; j < f.n; j++) { const y = SC.STEM_TOP + j * SC.BEAM_GAP; pen.curve([f.x, y], [f.x + 1, y + 4], [f.x + 7.5, y + 5], [f.x + 5.5, y + 10.5], 2, PDF_INK); }
    for (const t of me.tuplets) {
      const y = SC.BEAM_Y - 8;
      pen.line(t.x1, y, t.x2, y, 1.2, PDF_INK);
      pen.line(t.x1, y, t.x1, y + 5, 1.2, PDF_INK);
      pen.line(t.x2, y, t.x2, y + 5, 1.2, PDF_INK);
      pen.text(String(t.k), (t.x1 + t.x2) / 2, y - 3, 9.5, "F2", PDF_INK, "center");
    }
  }
  for (const me of o.measures) for (const sl of me.slots) {
    const e = sl.el;
    if (e.type === "note" && e.tied) {
      const prev = o.posMap.get(sl.idx - 1);
      if (prev) { if (prev.si === o.si) pen.quad(prev.headX + 7, SC.STAFF_Y + 9, (prev.headX + sl.headX) / 2, SC.STAFF_Y + 21, sl.headX - 7, SC.STAFF_Y + 9, 1.6, PDF_INK); else pen.quad(o.sysLeft, SC.STAFF_Y + 15, (o.sysLeft + sl.headX) / 2, SC.STAFF_Y + 21, sl.headX - 7, SC.STAFF_Y + 9, 1.6, PDF_INK); }
    }
    const next = o.notation[sl.idx + 1];
    if (e.type === "note" && next?.tied) { const np = o.posMap.get(sl.idx + 1); if (np && np.si !== o.si) pen.quad(sl.headX + 7, SC.STAFF_Y + 9, (sl.headX + endX) / 2, SC.STAFF_Y + 21, endX, SC.STAFF_Y + 15, 1.6, PDF_INK); }
  }
  if (o.showBarlines) { if (o.isLastSystem) { pen.line(endX - 7, SC.STAFF_Y - 13, endX - 7, SC.STAFF_Y + 13, 1.2, PDF_INK); pen.rect(endX - 3.5, SC.STAFF_Y - 13, 3.5, 26, PDF_INK); } else pen.line(endX, SC.STAFF_Y - 13, endX, SC.STAFF_Y + 13, 1.2, PDF_INK); }
}

// ═══════════════════════════════════════════════════════════════════════════
// ICONOS DE INTERFAZ
// ═══════════════════════════════════════════════════════════════════════════
const MetronomeIcon = ({ size = 18 }: { size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d="M9 3h6l3 18H6L9 3z" /><path d="M12 14L17 6" /><circle cx="12" cy="14" r="1.5" fill="currentColor" stroke="none" /></svg>);
const SpeakerIcon = ({ muted, size = 18 }: { muted: boolean; size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" stroke="none" />{muted ? <><line x1="16" y1="9" x2="22" y2="15" /><line x1="22" y1="9" x2="16" y2="15" /></> : <><path d="M15.5 8.5a5 5 0 010 7" /><path d="M18.5 5.5a9 9 0 010 13" /></>}</svg>);
const CountInIcon = ({ size = 18 }: { size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>);
const HelpIcon = ({ size = 18 }: { size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="12" cy="12" r="9.2" /><path d="M9.2 9.2a2.9 2.9 0 015.6 1c0 2-2.8 2.4-2.8 4" /><circle cx="12" cy="17.4" r="1.1" fill="currentColor" stroke="none" /></svg>);
const DownloadIcon = ({ size = 16 }: { size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12" /><path d="M7.5 10.5L12 15l4.5-4.5" /><path d="M4 19h16" /></svg>);
const PartsIcon = ({ size = 18 }: { size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="8" height="16" rx="1.5" /><rect x="13" y="4" width="8" height="16" rx="1.5" /><path d="M5.5 9h3M5.5 12h3M15.5 9h3M15.5 12h3" /></svg>);
const ScoreIcon = ({ size = 18 }: { size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round"><path d="M5 4v16" strokeWidth="2.4" /><path d="M8 6h12M8 10h12M8 14h12M8 18h12" /><circle cx="12" cy="10" r="1.5" fill="currentColor" stroke="none" /><circle cx="16" cy="18" r="1.5" fill="currentColor" stroke="none" /></svg>);
const GaugeIcon = ({ size = 18 }: { size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M3.5 17a9 9 0 1117 0" /><path d="M12 13.6l4.2-4.2" /><circle cx="12" cy="15" r="1.7" fill="currentColor" stroke="none" /></svg>);
const BoltIcon = ({ size = 16 }: { size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor"><path d="M13.5 2L4 13.2h6.1L9.4 22 20 10.4h-6.6z" /></svg>);
const EyeIcon = ({ size = 16 }: { size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></svg>);
const TrashIcon = ({ size = 16 }: { size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" /></svg>);
const CloseIcon = ({ size = 20 }: { size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6L6 18M6 6l12 12" /></svg>);
const ChevronLeft = () => (<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>);
const ChevronRight = () => (<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18l6-6-6-6" /></svg>);

// ═══════════════════════════════════════════════════════════════════════════
// LECTURA DE TRANSPORTE
// ═══════════════════════════════════════════════════════════════════════════
const TransportReadout = memo(function TransportReadout({ clock, compact = false }: { clock: NexusClock; compact?: boolean }) {
  const s = useSyncExternalStore(clock.subscribe, clock.getSnapshot, clock.getSnapshot);
  const counting = s.countIn > 0;
  const live = counting || s.playing;
  const beat = counting ? s.countIn : s.beat;
  return (
    <div className={`flex items-center select-none ${compact ? "gap-1.5" : "gap-2 sm:gap-3"}`} title="Compás · pulso (el 1 lleva acento) · sílaba de subdivisión">
      <div className="flex flex-col items-center leading-none">
        <span className={`text-[9px] uppercase font-bold tracking-wider ${counting ? "text-cyan-500 dark:text-cyan-400" : "text-zinc-400"}`}>{counting ? "Conteo" : "Compás"}</span>
        <span className={`font-mono font-black ${compact ? "text-sm" : "text-lg"} ${counting ? "text-cyan-500 dark:text-cyan-400" : s.playing ? "text-violet-600 dark:text-violet-400" : "text-zinc-400"}`}>
          {counting ? s.countIn : s.playing ? s.measure : "–"}<span className="text-zinc-400 text-[10px] font-bold">/{counting ? s.groups : s.total}</span>
        </span>
      </div>
      <div className="flex items-center gap-1 flex-wrap max-w-[120px]">
        {Array.from({ length: s.groups }).map((_, i) => {
          const active = live && i === beat - 1; const passed = live && i < beat - 1;
          return (<span key={i} className={`rounded-full ${i === 0 ? "ring-2 ring-violet-400/60" : ""} ${compact ? "w-2 h-2" : "w-2.5 h-2.5 sm:w-3 sm:h-3"} ${active ? (counting ? "bg-cyan-400 shadow-[0_0_10px_rgba(34,211,238,.8)] scale-125" : "bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,.8)] scale-125") : passed ? "bg-violet-400" : "bg-zinc-300 dark:bg-zinc-700"} transition-transform duration-75`} />);
        })}
      </div>
      <span className={`font-mono font-black text-center rounded-md py-1 ${compact ? "w-8 text-sm" : "w-10 text-base"} ${counting ? "bg-cyan-400/20 text-cyan-600 dark:text-cyan-300" : s.playing ? "bg-amber-400/25 text-amber-700 dark:text-amber-300 ring-1 ring-amber-400/50" : "bg-zinc-200/70 text-zinc-400 dark:bg-zinc-800"}`}>{counting ? String(s.countIn) : s.syll}</span>
    </div>
  );
});

// ═══════════════════════════════════════════════════════════════════════════
// MENÚ DE EXPORTACIÓN
// ═══════════════════════════════════════════════════════════════════════════
const ExportMenu = ({ onExport, disabled, variant = "part" }: { onExport: (scope: ExportScope) => void; disabled: boolean; variant?: "part" | "score"; }) => {
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setIsOpen(false); };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);
  const mainBtnClass = variant === "score"
    ? "h-9 px-3 rounded-full text-xs font-bold text-white bg-gradient-to-r from-cyan-600 to-violet-600 hover:brightness-110 transition shadow-[0_0_16px_rgba(34,211,238,.35)] flex items-center gap-1.5 touch-manipulation disabled:opacity-50"
    : "h-9 px-3 rounded-full text-xs font-bold text-white bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:brightness-110 transition shadow-[0_0_16px_rgba(139,92,246,.4)] flex items-center gap-1.5 touch-manipulation disabled:opacity-50";
  const label = variant === "score" ? "Director" : "Partes";
  const item = "w-full px-4 py-2 text-left text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2 transition";
  return (
    <div ref={menuRef} className="relative">
      <button onClick={() => setIsOpen(!isOpen)} disabled={disabled} className={mainBtnClass}>
        <DownloadIcon size={14} />
        <span className="hidden sm:inline">{label}</span>
        <span className="text-[10px] opacity-70">▼</span>
      </button>
      {isOpen && (
        <div className="absolute right-0 mt-2 w-64 bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-xl shadow-2xl z-50 overflow-hidden">
          <div className="px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border-b border-zinc-200 dark:border-zinc-700">
            <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">Formatos disponibles</span>
          </div>
          <div className="max-h-96 overflow-y-auto nx-scroll">
            <div className="px-2 pt-2 pb-1"><span className="text-[9px] font-bold uppercase text-zinc-400 px-2">📄 Partitura PDF</span></div>
            {variant !== "part" && <button onClick={() => { onExport("parts"); setIsOpen(false); }} className={item}><PartsIcon size={14} /> <span>Partes individuales</span></button>}
            {variant !== "part" && <button onClick={() => { onExport("score"); setIsOpen(false); }} className={item}><ScoreIcon size={14} /> <span>Score del director</span></button>}
            {variant === "part" && <button onClick={() => { onExport("part"); setIsOpen(false); }} className={item}><DownloadIcon size={14} /> <span>Parte individual</span></button>}
            <div className="px-2 pt-2 pb-1 border-t border-zinc-200 dark:border-zinc-700"><span className="text-[9px] font-bold uppercase text-zinc-400 px-2">🎹 MIDI</span></div>
            {variant !== "part" && <button onClick={() => { onExport("midi-score"); setIsOpen(false); }} className={item}><ScoreIcon size={14} /> <span>Score completo</span></button>}
            {variant !== "score" && <button onClick={() => { onExport("midi-part"); setIsOpen(false); }} className={item}><DownloadIcon size={14} /> <span>Solo parte actual</span></button>}
            <div className="px-2 pt-2 pb-1 border-t border-zinc-200 dark:border-zinc-700"><span className="text-[9px] font-bold uppercase text-zinc-400 px-2">🎼 MusicXML</span></div>
            {variant !== "part" && <button onClick={() => { onExport("xml-score"); setIsOpen(false); }} className={item}><ScoreIcon size={14} /> <span>Score completo</span></button>}
            {variant !== "score" && <button onClick={() => { onExport("xml-part"); setIsOpen(false); }} className={item}><DownloadIcon size={14} /> <span>Solo parte actual</span></button>}
            <div className="px-2 pt-2 pb-1 border-t border-zinc-200 dark:border-zinc-700"><span className="text-[9px] font-bold uppercase text-zinc-400 px-2">🔊 Audio WAV</span></div>
            {variant !== "part" && <button onClick={() => { onExport("audio-score"); setIsOpen(false); }} className={item}><ScoreIcon size={14} /> <span>Score completo</span></button>}
            {variant !== "score" && <button onClick={() => { onExport("audio-part"); setIsOpen(false); }} className={item}><DownloadIcon size={14} /> <span>Solo parte actual</span></button>}
          </div>
        </div>
      )}
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════════════
// BARRA DE LECTURA
// ═══════════════════════════════════════════════════════════════════════════
const ViewToggle = ({ on, onClick, title, children }: { on: boolean; onClick: () => void; title: string; children: React.ReactNode }) => (
  <button aria-pressed={on} onClick={onClick} title={title}
    className={`h-8 px-2.5 rounded-full text-[11px] font-bold border transition touch-manipulation flex items-center gap-1.5 shrink-0 ${on ? "bg-violet-600/15 border-violet-500/60 text-violet-700 dark:text-violet-200" : "bg-white dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400 hover:border-violet-400"}`}>
    <span className={`w-1.5 h-1.5 rounded-full ${on ? "bg-violet-500 shadow-[0_0_6px_rgba(139,92,246,.8)]" : "bg-zinc-300 dark:bg-zinc-600"}`} />{children}
  </button>
);
const ReadingLegend = memo(function ReadingLegend({ effIdx, meter, view, onView, focus, onFocus, counts, onReset }: { effIdx: number; meter: Meter; view: ReadingView; onView: (p: Partial<ReadingView>) => void; focus: Figure | null; onFocus: (f: Figure | null) => void; counts: Record<Figure, number>; onReset: () => void; }) {
  const guideLen = meter.k > 1 ? meter.k : meter.compound ? 3 : Math.min(8, meter.unitSteps);
  const guide = Array.from({ length: guideLen }, (_, i) => countLabel(i, meter));
  const entries: { f: Figure; dotted: boolean; steps: number; pulse?: boolean }[] = meter.k > 1
    ? (() => {
      const fi = meter.figIdx;
      const beatF = FIGURE_ORDER[clamp(Math.round(Math.log2(meter.division)), 0, 6)];
      const arr: { f: Figure; dotted: boolean; steps: number; pulse?: boolean }[] = [{ f: FIGURE_ORDER[fi], dotted: false, steps: 1 }];
      if (meter.k >= 3) arr.push({ f: FIGURE_ORDER[Math.max(0, fi - 1)], dotted: false, steps: 2 });
      if (tupletCandidates(meter.k).some(c => c.dotted)) arr.push({ f: FIGURE_ORDER[Math.max(0, fi - 1)], dotted: true, steps: 3 });
      arr.push({ f: beatF, dotted: meter.compound, steps: meter.k, pulse: true });
      return arr;
    })()
    : FIGURE_ORDER.slice(0, effIdx + 1).map(f => ({ f, dotted: false, steps: figureSteps(f, false, effIdx) }));
  return (
    <div className="bg-white/95 dark:bg-zinc-900/95 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_8px_40px_-12px_rgba(88,28,135,.35)] p-3 sm:p-4 space-y-2.5">
      <div className="flex items-center gap-2 overflow-x-auto nx-scroll pb-1">
        <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-400 shrink-0">Figuras<br /><span className="normal-case font-semibold text-zinc-400/80">{meter.k > 1 ? `${TUPLET_NAMES[meter.k]} ${meter.k}:${meter.normal}` : "toca para resaltar"}</span></span>
        {entries.map(en => {
          const fs = FIGURE_STYLE[en.f];
          const active = focus === en.f;
          const n = en.steps;
          const label = `${FIGURE_NAMES[en.f]}${en.dotted ? " con puntillo" : ""}${en.pulse ? " (pulso recto)" : meter.k > 1 ? " dentro del grupo" : ""}`;
          return (
            <button key={`${en.f}-${en.dotted}-${en.steps}`} onClick={() => onFocus(active ? null : en.f)} aria-pressed={active}
              title={`${label} = ${n} ${n === 1 ? "paso" : "pasos"} · ${counts[en.f]} en la cuadrícula`}
              className={`shrink-0 flex items-center gap-2 pl-2 pr-2.5 py-1.5 rounded-xl border-2 transition touch-manipulation ${active ? "text-white shadow-lg" : "bg-white dark:bg-zinc-800 hover:brightness-105"}`}
              style={active ? { background: fs.solid, borderColor: fs.solid, boxShadow: `0 4px 18px ${fs.solid}66` } : { borderColor: `${fs.solid}55` }}>
              <FigureIcon figure={en.f} size={24} color={active ? "#fff" : fs.solid} dotted={en.dotted} />
              <span className="flex flex-col items-start leading-none gap-0.5">
                <span className={`text-[11px] font-bold capitalize ${active ? "text-white" : "text-zinc-700 dark:text-zinc-200"}`}>{FIGURE_NAMES[en.f]}{en.dotted ? " ·" : ""}{en.pulse ? " ♩" : ""}</span>
                <span className={`text-[9px] font-mono font-bold ${active ? "text-white/80" : "text-zinc-400"}`}>{n} {n === 1 ? "paso" : "pasos"}</span>
              </span>
              {counts[en.f] > 0 && <span className={`text-[9px] font-mono font-black px-1.5 py-0.5 rounded-full ${active ? "bg-white/25 text-white" : "text-white"}`} style={active ? undefined : { background: fs.solid }}>×{counts[en.f]}</span>}
            </button>
          );
        })}
        {focus && <button onClick={() => onFocus(null)} className="shrink-0 h-8 px-2.5 rounded-full text-[11px] font-bold bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-300 transition touch-manipulation">Ver todas</button>}
        <span className="ml-auto shrink-0 flex items-center gap-1 pl-3 border-l border-zinc-200 dark:border-zinc-800" title="Así se cuenta cada pulso: el número cae en el pulso, las sílabas en las subdivisiones">
          <span className="text-[9px] font-bold uppercase tracking-wider text-zinc-400 mr-1">Conteo</span>
          {guide.map((s, i) => <span key={i} className={`w-6 h-6 flex items-center justify-center rounded-md text-[11px] font-black font-mono ${i === 0 ? "ring-2 ring-violet-400/60" : ""} bg-zinc-100 dark:bg-zinc-800 ${syllClass(s, meter.k > 1 && i > 0 && /^[0-9]+$/.test(s))}`}>{s}</span>)}
        </span>
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-400 shrink-0">Vista</span>
        <div className="flex items-center gap-1.5 h-8 pl-2 pr-2.5 rounded-full bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700" title="Tamaño de las figuras en la fila de notación">
          <FigureIcon figure="quarter" size={Math.round(18 * view.scale)} color="#8b5cf6" />
          <input type="range" min={0.8} max={1.6} step={0.05} value={view.scale} onChange={(e) => onView({ scale: Number(e.target.value) })} className="w-20 sm:w-28 accent-violet-500 cursor-pointer" aria-label="Tamaño de figuras" />
          <span className="text-[9px] font-mono font-bold text-zinc-400 w-8">{Math.round(view.scale * 100)}%</span>
        </div>
        <ViewToggle on={view.colors} onClick={() => onView({ colors: !view.colors })} title="Color fijo por duración (frío = larga, cálido = corta). Apágalo para leer en tinta, como partitura.">Colores</ViewToggle>
        <ViewToggle on={view.syllables} onClick={() => onView({ syllables: !view.syllables })} title="Sílaba de conteo al inicio de cada figura">Sílabas</ViewToggle>
        <ViewToggle on={view.ticks} onClick={() => onView({ ticks: !view.ticks })} title="Marcas internas: cada figura larga muestra los pulsos que contiene">Pulsos internos</ViewToggle>
        <ViewToggle on={view.zebra} onClick={() => onView({ zebra: !view.zebra })} title="Compases alternados con fondo suave para no perderse">Zebra</ViewToggle>
        <ViewToggle on={view.names} onClick={() => onView({ names: !view.names })} title="Nombre de la figura debajo del símbolo (cuando cabe)">Nombres</ViewToggle>
        <button onClick={onReset} title="Restaurar la vista de lectura" className="h-8 px-2.5 rounded-full text-[11px] font-bold bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-300 dark:hover:bg-zinc-700 transition touch-manipulation">↺ Vista</button>
      </div>
    </div>
  );
});

// ═══════════════════════════════════════════════════════════════════════════
// CONTENIDO DE UN PENTAGRAMA
// ═══════════════════════════════════════════════════════════════════════════
interface StaffContentProps { measures: ScoreMeasure[]; notation: NotationElement[]; posMap: Map<number, { si: number; headX: number }>; si: number; sysLeft: number; sysWidth: number; sysStart: number; sysCount: number; meter: Meter; effIdx: number; xStyle: boolean; timeSig: { beats: number; division: number } | null; cuts: boolean[]; showMeasureNumbers?: boolean; showBarlines?: boolean; isLastSystem?: boolean; loopEnabled: boolean; loopStart: number; loopEnd: number; showLoopShade?: boolean; onEdit?: (el: NotationElement) => void; onLoopTap?: (m: number) => void; }
function StaffContent(p: StaffContentProps) {
  const VIOLET = "#8b5cf6";
  const endX = p.sysWidth - SC.PAD_R;
  const showNums = p.showMeasureNumbers !== false; const showBars = p.showBarlines !== false; const showShade = p.showLoopShade !== false;
  const loopShade = () => {
    if (!showShade || !p.loopEnabled) return null;
    const from = Math.max(p.loopStart - 1, p.sysStart); const to = Math.min(p.loopEnd, p.sysStart + p.sysCount);
    if (to <= from) return null;
    const x1 = p.measures[from - p.sysStart].x; const last = p.measures[to - 1 - p.sysStart]; const x2 = last.x + last.w;
    return (<g pointerEvents="none"><rect x={x1} y={SC.PLAY_TOP - 8} width={x2 - x1} height={SC.PLAY_H + 16} fill={VIOLET} opacity={0.07} /><line x1={x1} y1={SC.PLAY_TOP - 8} x2={x2} y2={SC.PLAY_TOP - 8} stroke={VIOLET} strokeWidth={2} opacity={0.55} /><text x={x1 + 2} y={SC.PLAY_TOP - 12} fontSize={10} fontWeight={700} fill={VIOLET}>⟲</text></g>);
  };
  const renderSlot = (sl: ScoreSlot) => {
    const e = sl.el;
    const isNote = e.type === "note"; const ink = "currentColor";
    const hx = sl.headX; const sx = hx + 4.6; const filled = e.figure !== "whole" && e.figure !== "half"; const hasStem = e.figure !== "whole";
    const value = e.endStep - e.startStep;
    const cutRest = !isNote && !!p.cuts?.[e.startStep];
    const name = e.measureRest ? "Silencio de compás completo" : `${isNote ? "Nota" : "Silencio"} de ${FIGURE_NAMES[e.figure]}${e.dotted ? " con puntillo" : ""}${e.tied ? " (ligada)" : ""}${e.tuplet ? ` · ${TUPLET_NAMES[e.tuplet.k]} ${e.tuplet.k}:${e.tuplet.normal}` : ""}`;
    const editHint = p.onEdit ? (cutRest ? " · silencio articulado: clic para devolver la duración" : isNote ? " · clic para quitar el golpe" : " · clic para poner el golpe") : "";
    return (
      <g key={sl.idx} onClick={p.onEdit ? () => p.onEdit!(e) : undefined} className={p.onEdit ? "cursor-pointer" : undefined}>
        <title>{`${name} = ${value} ${value === 1 ? FIGURE_NAMES[FIGURE_ORDER[p.effIdx]] : FIGURE_PLURAL[FIGURE_ORDER[p.effIdx]]}${editHint}`}</title>
        <rect x={sl.x} y={SC.PLAY_TOP} width={sl.w} height={SC.PLAY_H} fill="transparent" />
        {isNote ? (<>{p.xStyle ? (<>{!filled && <ellipse cx={hx} cy={SC.STAFF_Y} rx={7.6} ry={6} fill="none" stroke={ink} strokeWidth={1.7} />}<line x1={hx - 4.8} y1={SC.STAFF_Y - 4.8} x2={hx + 4.8} y2={SC.STAFF_Y + 4.8} stroke={ink} strokeWidth={2.8} strokeLinecap="round" /><line x1={hx - 4.8} y1={SC.STAFF_Y + 4.8} x2={hx + 4.8} y2={SC.STAFF_Y - 4.8} stroke={ink} strokeWidth={2.8} strokeLinecap="round" /></>) : (<ellipse cx={hx} cy={SC.STAFF_Y} rx={e.figure === "whole" ? 7.4 : 6} ry={e.figure === "whole" ? 5 : 4.4} transform={`rotate(-18 ${hx} ${SC.STAFF_Y})`} fill={filled ? ink : "none"} stroke={ink} strokeWidth={filled ? 0 : 2} />)}{hasStem && <line x1={sx} y1={SC.STAFF_Y - 3} x2={sx} y2={SC.STEM_TOP} stroke={ink} strokeWidth={1.8} />}{e.dotted && <circle cx={hx + 12} cy={SC.STAFF_Y - 4.5} r={2} fill={ink} />}</>)
          : e.measureRest || e.figure === "whole" ? (<><rect x={hx - 8} y={SC.STAFF_Y} width={16} height={5} fill={ink} />{e.dotted && <circle cx={hx + 12} cy={SC.STAFF_Y + 2.5} r={1.8} fill={ink} />}</>)
            : e.figure === "half" ? (<><rect x={hx - 8} y={SC.STAFF_Y - 5} width={16} height={5} fill={ink} />{e.dotted && <circle cx={hx + 12} cy={SC.STAFF_Y - 2.5} r={1.8} fill={ink} />}</>)
              : (<g transform={`translate(${hx - 16.2} ${SC.STAFF_Y - 16.2}) scale(1.35)`}><SilenceGlyph figure={e.figure} color={ink} dotted={e.dotted} /></g>)}
        {cutRest && <text x={sl.x + 2} y={SC.PLAY_TOP + 12} fontSize={10} fill="currentColor" opacity={0.7}>✂</text>}
        {!e.tied && !e.measureRest && (<text x={hx} y={SC.COUNT_Y} textAnchor="middle" fontSize={12.5} fontWeight={isNote ? 800 : 500} fill="currentColor" opacity={isNote ? 0.85 : 0.38}>{countLabel(e.startStep % p.meter.measureSteps, p.meter)}</text>)}
      </g>
    );
  };
  const ties = p.measures.flatMap(me => me.slots).flatMap(sl => {
    const e = sl.el; const paths: string[] = [];
    if (e.type === "note" && e.tied) {
      const prev = p.posMap.get(sl.idx - 1);
      if (prev) { if (prev.si === p.si) paths.push(`M ${prev.headX + 7} ${SC.STAFF_Y + 9} Q ${(prev.headX + sl.headX) / 2} ${SC.STAFF_Y + 21} ${sl.headX - 7} ${SC.STAFF_Y + 9}`); else paths.push(`M ${p.sysLeft} ${SC.STAFF_Y + 15} Q ${(p.sysLeft + sl.headX) / 2} ${SC.STAFF_Y + 21} ${sl.headX - 7} ${SC.STAFF_Y + 9}`); }
    }
    const next = p.notation[sl.idx + 1];
    if (e.type === "note" && next?.tied) { const np = p.posMap.get(sl.idx + 1); if (np && np.si !== p.si) paths.push(`M ${sl.headX + 7} ${SC.STAFF_Y + 9} Q ${(sl.headX + endX) / 2} ${SC.STAFF_Y + 21} ${endX} ${SC.STAFF_Y + 15}`); }
    return paths.map((d, i) => <path key={`${sl.idx}-${i}`} d={d} fill="none" stroke="currentColor" strokeWidth={1.8} opacity={0.9} />);
  });
  return (
    <>{loopShade()}
      <line x1={p.sysLeft} y1={SC.STAFF_Y} x2={endX} y2={SC.STAFF_Y} stroke="currentColor" strokeWidth={1.6} />
      <rect x={12} y={SC.STAFF_Y - 11} width={3.2} height={22} fill="currentColor" /><rect x={19} y={SC.STAFF_Y - 11} width={3.2} height={22} fill="currentColor" />
      {p.timeSig && (<><text x={46} y={SC.STAFF_Y - 2.5} textAnchor="middle" fontSize={17} fontWeight={800} fill="currentColor" fontFamily="Georgia, serif">{p.timeSig.beats}</text><text x={46} y={SC.STAFF_Y + 15.5} textAnchor="middle" fontSize={17} fontWeight={800} fill="currentColor" fontFamily="Georgia, serif">{p.timeSig.division}</text></>)}
      {p.measures.map(me => {
        const inLoop = p.loopEnabled && me.idx + 1 >= p.loopStart && me.idx + 1 <= p.loopEnd;
        return (
          <g key={me.idx}>
            {showNums && (<g onClick={p.onLoopTap ? (e) => { e.stopPropagation(); p.onLoopTap!(me.idx + 1); } : undefined} className={p.onLoopTap ? "cursor-pointer" : undefined}>
              {p.onLoopTap && <title>{`Compás ${me.idx + 1} · toca para fijar el loop aquí, toca otro para extenderlo`}</title>}
              <rect x={me.x} y={3} width={28} height={19} fill="transparent" />
              <text x={me.x + 3} y={SC.NUM_Y} fontSize={11} fontWeight={700} fill={inLoop ? VIOLET : "currentColor"} opacity={inLoop ? 1 : 0.5}>{me.idx + 1}{inLoop ? " ⟲" : ""}</text>
            </g>)}
            {showBars && <line x1={me.x} y1={SC.STAFF_Y - 13} x2={me.x} y2={SC.STAFF_Y + 13} stroke="currentColor" strokeWidth={1.2} opacity={0.85} />}
            {me.slots.map(renderSlot)}
            {me.beams.map((b, i) => (<rect key={i} x={b.x1} y={b.y} width={Math.max(1.5, b.x2 - b.x1)} height={SC.BEAM_H} rx={0.5} fill="currentColor" />))}
            {me.flags.flatMap((f, i) => Array.from({ length: f.n }).map((_, j) => (<path key={`${i}-${j}`} d={`M ${f.x} ${SC.STEM_TOP + j * SC.BEAM_GAP} C ${f.x + 1} ${SC.STEM_TOP + 4 + j * SC.BEAM_GAP}, ${f.x + 7.5} ${SC.STEM_TOP + 5 + j * SC.BEAM_GAP}, ${f.x + 5.5} ${SC.STEM_TOP + 10.5 + j * SC.BEAM_GAP}`} stroke="currentColor" strokeWidth={2.1} fill="none" strokeLinecap="round" />)))}
            {me.tuplets.map((t, i) => {
              const y = SC.BEAM_Y - 8;
              return (<g key={`t${i}`} pointerEvents="none" opacity={0.85}>
                <line x1={t.x1} y1={y} x2={t.x2} y2={y} stroke="currentColor" strokeWidth={1.2} />
                <line x1={t.x1} y1={y} x2={t.x1} y2={y + 5} stroke="currentColor" strokeWidth={1.2} />
                <line x1={t.x2} y1={y} x2={t.x2} y2={y + 5} stroke="currentColor" strokeWidth={1.2} />
                <text x={(t.x1 + t.x2) / 2} y={y - 3} textAnchor="middle" fontSize={10} fontWeight={800} fill="currentColor">{t.k}</text>
              </g>);
            })}
          </g>
        );
      })}
      {ties}
      {showBars && (p.isLastSystem ? (<><line x1={endX - 7} y1={SC.STAFF_Y - 13} x2={endX - 7} y2={SC.STAFF_Y + 13} stroke="currentColor" strokeWidth={1.2} /><rect x={endX - 3.5} y={SC.STAFF_Y - 13} width={3.5} height={26} fill="currentColor" /></>) : (<line x1={endX} y1={SC.STAFF_Y - 13} x2={endX} y2={SC.STAFF_Y + 13} stroke="currentColor" strokeWidth={1.2} opacity={0.85} />))}
    </>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// PARTE INDIVIDUAL · búsqueda O(1) por frame con índices tipados
// ═══════════════════════════════════════════════════════════════════════════
interface RhythmScoreProps { clock: NexusClock; track: Track; partNumber: number; partTotal: number; audible: boolean; notation: NotationElement[]; meter: Meter; measures: number; effIdx: number; bpm: number; timeSig: { beats: number; division: number }; loopEnabled: boolean; loopStart: number; loopEnd: number; onLoopTap: (measure: number) => void; scrollRef: React.RefObject<HTMLDivElement | null>; onEdit: (el: NotationElement) => void; userScrolledRef: React.MutableRefObject<number>; }
const RhythmScore = memo(function RhythmScore({ clock, track, partNumber, partTotal, audible, notation, meter, measures, effIdx, bpm, timeSig, loopEnabled, loopStart, loopEnd, onLoopTap, scrollRef, onEdit, userScrolledRef }: RhythmScoreProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const playRef = useRef<HTMLDivElement>(null);
  const sysRefs = useRef<(HTMLDivElement | null)[]>([]);
  const hlRefs = useRef<(SVGGElement | null)[]>([]);
  const offsetsRef = useRef<{ left: number; top: number }[]>([]);
  const lastHlRef = useRef(-1);
  const lastSysRef = useRef(-1);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = wrapRef.current; if (!el) return;
    const ro = new ResizeObserver(entries => { const w = Math.floor(entries[0].contentRect.width); setWidth(prev => (Math.abs(prev - w) > 1 ? w : prev)); });
    ro.observe(el); return () => ro.disconnect();
  }, []);
  const layout = useMemo(() => (width > 40 ? buildScoreLayout(notation, meter, measures, width) : null), [notation, meter, measures, width]);
  const posMap = useMemo(() => { const map = new Map<number, { si: number; headX: number }>(); layout?.systems.forEach((sys, si) => sys.measures.forEach(me => me.slots.forEach(sl => map.set(sl.idx, { si, headX: sl.headX })))); return map; }, [layout]);
  const totalSteps = meter.measureSteps * measures;
  const lookup = useMemo(() => (layout ? buildPartLookup(layout, totalSteps) : null), [layout, totalSteps]);
  useLayoutEffect(() => {
    offsetsRef.current = (layout?.systems ?? []).map((_, i) => { const el = sysRefs.current[i]; return el ? { left: el.offsetLeft, top: el.offsetTop } : { left: 0, top: 0 }; });
    lastHlRef.current = -1; lastSysRef.current = -1;
  }, [layout]);
  const lookupRef = useRef(lookup); lookupRef.current = lookup;
  const notationRef = useRef(notation); notationRef.current = notation;
  useEffect(() => clock.onFrame((f) => {
    const el = playRef.current; const L = lookupRef.current;
    if (!el || !L) return;
    if (f.step < 0 || f.intStep < 0) {
      el.style.opacity = "0";
      if (lastHlRef.current >= 0) { const g = hlRefs.current[Math.floor(lastHlRef.current / 100000)]; if (g) g.setAttribute("opacity", "0"); lastHlRef.current = -1; }
      lastSysRef.current = -1;
      return;
    }
    const idx = L.byStep[f.intStep];
    if (idx < 0) return;
    const si = L.si[idx];
    const dur = L.end[idx] - L.start[idx];
    const rel = clamp((f.step - L.start[idx]) / Math.max(1, dur), 0, 1);
    const x = L.x[idx] + rel * L.w[idx];
    const off = offsetsRef.current[si];
    if (off) { el.style.opacity = f.playing ? "1" : "0.5"; el.style.transform = `translate(${off.left + x}px, ${off.top + SC.PLAY_TOP}px)`; }
    const key = si * 100000 + L.gidx[idx];
    if (key !== lastHlRef.current) {
      if (lastHlRef.current >= 0) { const prev = hlRefs.current[Math.floor(lastHlRef.current / 100000)]; if (prev) prev.setAttribute("opacity", "0"); }
      const g = hlRefs.current[si];
      if (g) {
        const e = notationRef.current[L.gidx[idx]];
        const isNote = e?.type === "note";
        const r = g.children[0] as SVGRectElement; const c = g.children[1] as SVGCircleElement;
        r.setAttribute("x", String(L.x[idx])); r.setAttribute("width", String(L.w[idx]));
        r.setAttribute("opacity", isNote ? "0.16" : "0.14");
        c.setAttribute("cx", String(L.headX[idx])); c.setAttribute("opacity", isNote ? "0.3" : "0");
        g.setAttribute("opacity", "1");
      }
      lastHlRef.current = key;
    }
    if (f.playing && si !== lastSysRef.current && Date.now() - userScrolledRef.current > 3000) {
      lastSysRef.current = si;
      const sysEl = sysRefs.current[si]; const cont = scrollRef.current;
      if (sysEl && cont) {
        const sr = sysEl.getBoundingClientRect(); const cr = cont.getBoundingClientRect();
        if (sr.top < cr.top + 8 || sr.bottom > cr.bottom - 8) cont.scrollBy({ top: sr.top - cr.top - 16, behavior: "smooth" });
      }
    }
  }), [clock, scrollRef, userScrolledRef]);
  return (
    <div className="relative bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 rounded-md shadow-lg border border-zinc-300 dark:border-zinc-700 px-3 py-5 sm:px-8 sm:py-8">
      <div className="flex items-start justify-between gap-2 mb-1">
        <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">Parte {partNumber} / {partTotal}</span>
        {!audible ? <span className="text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 rounded bg-rose-500/15 text-rose-600 dark:text-rose-300 border border-rose-500/30">{track.muted ? "Silenciada" : "Fuera del solo"}</span> : track.solo && <span className="text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 rounded bg-amber-400/20 text-amber-600 dark:text-amber-300 border border-amber-400/40">Solo</span>}
      </div>
      <div className="text-center font-serif text-lg sm:text-2xl font-bold tracking-wide">{track.label}</div>
      <div className="text-center text-[10px] sm:text-xs uppercase tracking-[0.25em] text-zinc-500 dark:text-zinc-400">Lectura rítmica · {timeSig.beats}/{timeSig.division}{meter.k > 1 ? ` · ${TUPLET_NAMES[meter.k]} ${meter.k}:${meter.normal}` : ""}</div>
      <div className="text-center text-[10px] sm:text-[11px] text-zinc-400 dark:text-zinc-500 mb-4 font-serif italic">{AUTHOR} · {AUTHOR_LINE}</div>
      <div className="flex items-center justify-between mb-2 text-xs sm:text-sm font-semibold">
        <span className="font-serif">♩ = {bpm}</span>
        {loopEnabled && <span className="text-violet-600 dark:text-violet-300 text-[11px] sm:text-xs font-bold uppercase tracking-wider">⟲ Loop {loopStart}–{loopEnd}</span>}
      </div>
      <div ref={wrapRef} className="w-full transition-opacity duration-200" style={{ opacity: audible ? 1 : 0.4 }}>
        {layout?.systems.map((sys, si) => (
          <div key={si} ref={el => { sysRefs.current[si] = el; }} className="mb-1">
            <svg width={sys.width} height={SC.SYS_H} viewBox={`0 0 ${sys.width} ${SC.SYS_H}`} className="block max-w-none select-none">
              <StaffContent measures={sys.measures} notation={notation} posMap={posMap} si={si} sysLeft={sys.left} sysWidth={sys.width} sysStart={sys.start} sysCount={sys.count} meter={meter} effIdx={effIdx} xStyle={X_HEADS.has(track.type)} timeSig={si === 0 ? timeSig : null} cuts={track.cuts} isLastSystem={si === layout.systems.length - 1} loopEnabled={loopEnabled} loopStart={loopStart} loopEnd={loopEnd} onEdit={onEdit} onLoopTap={onLoopTap} />
              <g ref={el => { hlRefs.current[si] = el; }} opacity="0" pointerEvents="none">
                <rect x="0" y={SC.PLAY_TOP} width="10" height={SC.PLAY_H} rx="4" fill="#f59e0b" opacity="0.16" />
                <circle cx="0" cy={SC.STAFF_Y} r="14" fill="#f59e0b" opacity="0.3" />
              </g>
            </svg>
          </div>
        ))}
      </div>
      <div ref={playRef} className="absolute left-0 top-0 w-[3px] rounded-full bg-amber-500 pointer-events-none opacity-0" style={{ height: SC.PLAY_H, boxShadow: "0 0 8px rgba(245,158,11,0.8)" }} />
    </div>
  );
});

// ═══════════════════════════════════════════════════════════════════════════
// SCORE DEL DIRECTOR · índices tipados por pista, O(1) por frame
// ═══════════════════════════════════════════════════════════════════════════
interface FullScoreProps { clock: NexusClock; tracks: Track[]; notations: NotationElement[][]; meter: Meter; measures: number; effIdx: number; bpm: number; timeSig: { beats: number; division: number }; loopEnabled: boolean; loopStart: number; loopEnd: number; onLoopTap: (measure: number) => void; onEdit: (trackId: string, el: NotationElement) => void; scrollRef: React.RefObject<HTMLDivElement | null>; userScrolledRef: React.MutableRefObject<number>; }
const FullScore = memo(function FullScore({ clock, tracks, notations, meter, measures, effIdx, bpm, timeSig, loopEnabled, loopStart, loopEnd, onLoopTap, onEdit, scrollRef, userScrolledRef }: FullScoreProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const playRef = useRef<HTMLDivElement>(null);
  const sysRefs = useRef<(HTMLDivElement | null)[]>([]);
  const hlRefs = useRef<(SVGGElement | null)[]>([]);
  const offsetsRef = useRef<{ left: number; top: number }[]>([]);
  const lastHlRef = useRef<number[]>([]);
  const lastSysRef = useRef(-1);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => { const el = wrapRef.current; if (!el) return; const ro = new ResizeObserver(entries => { const w = Math.floor(entries[0].contentRect.width); setWidth(prev => (Math.abs(prev - w) > 1 ? w : prev)); }); ro.observe(el); return () => ro.disconnect(); }, []);
  const labelW = width > 0 && width < 480 ? 64 : FS.LABEL_W;
  const musicW = Math.max(160, width - labelW);
  const n = Math.max(1, tracks.length);
  const sysH = fullSystemHeight(n);
  const layout = useMemo(() => (width > 140 && tracks.length > 0 ? buildFullScoreLayout(notations, meter, measures, musicW) : null), [notations, meter, measures, musicW, width, tracks.length]);
  const posMaps = useMemo(() => tracks.map((_, ti) => { const map = new Map<number, { si: number; headX: number }>(); layout?.systems.forEach((sys, si) => sys.staves[ti]?.measures.forEach(me => me.slots.forEach(sl => map.set(sl.idx, { si, headX: sl.headX })))); return map; }), [layout, tracks]);
  const totalSteps = meter.measureSteps * measures;
  const lookups = useMemo(() => (layout ? buildFullLookups(layout, tracks.length, totalSteps) : null), [layout, tracks.length, totalSteps]);
  const measureMeta = useMemo(() => {
    if (!layout) return null;
    const sysOf = new Int32Array(measures); const mx = new Float64Array(measures); const mw = new Float64Array(measures);
    layout.systems.forEach((sys, si) => sys.measures.forEach(me => { sysOf[me.idx] = si; mx[me.idx] = me.x; mw[me.idx] = me.w; }));
    return { sysOf, mx, mw };
  }, [layout, measures]);
  useLayoutEffect(() => {
    offsetsRef.current = (layout?.systems ?? []).map((_, i) => { const el = sysRefs.current[i]; return el ? { left: el.offsetLeft, top: el.offsetTop } : { left: 0, top: 0 }; });
    lastHlRef.current = []; lastSysRef.current = -1;
  }, [layout, tracks.length]);
  const lookupsRef = useRef(lookups); lookupsRef.current = lookups;
  const metaRef = useRef(measureMeta); metaRef.current = measureMeta;
  const layoutRef = useRef(layout); layoutRef.current = layout;
  const msRef = useRef(meter.measureSteps); msRef.current = meter.measureSteps;
  const measuresRef = useRef(measures); measuresRef.current = measures;
  const labelWRef = useRef(labelW); labelWRef.current = labelW;
  const trackCountRef = useRef(tracks.length); trackCountRef.current = tracks.length;
  useEffect(() => clock.onFrame((f) => {
    const el = playRef.current; const L = layoutRef.current; const lks = lookupsRef.current; const meta = metaRef.current;
    if (!el || !L || !lks || !meta) return;
    if (f.step < 0 || f.intStep < 0) {
      el.style.opacity = "0";
      hlRefs.current.forEach(g => g?.setAttribute("opacity", "0"));
      lastHlRef.current = []; lastSysRef.current = -1;
      return;
    }
    const ms = msRef.current;
    const mi = clamp(Math.floor(f.step / ms), 0, measuresRef.current - 1);
    const si = meta.sysOf[mi];
    const rel = clamp((f.step - mi * ms) / ms, 0, 1);
    const off = offsetsRef.current[si];
    if (off) { el.style.opacity = f.playing ? "1" : "0.5"; el.style.transform = `translate(${off.left + labelWRef.current + meta.mx[mi] + rel * meta.mw[mi]}px, ${off.top + FS.TOP + 20}px)`; }
    const sysCount = L.systems.length;
    for (let ti = 0; ti < trackCountRef.current; ti++) {
      const lk = lks[ti]; if (!lk) continue;
      const idx = lk.byStep[f.intStep];
      if (idx < 0) continue;
      const slotSi = lk.si[idx];
      const key = slotSi * 100000 + lk.gidx[idx];
      if (lastHlRef.current[ti] === key) continue;
      const g = hlRefs.current[ti * sysCount + slotSi];
      if (g) {
        const isNote = lk.end[idx] > lk.start[idx] && notations[ti]?.[lk.gidx[idx]]?.type === "note";
        const r = g.children[0] as SVGRectElement; const c = g.children[1] as SVGCircleElement;
        r.setAttribute("x", String(lk.x[idx])); r.setAttribute("width", String(lk.w[idx]));
        r.setAttribute("opacity", isNote ? "0.16" : "0.14");
        c.setAttribute("cx", String(lk.headX[idx])); c.setAttribute("opacity", isNote ? "0.3" : "0");
        g.setAttribute("opacity", "1");
      }
      const prevSi = lastHlRef.current[ti] === undefined ? -1 : Math.floor(lastHlRef.current[ti] / 100000);
      if (prevSi >= 0 && prevSi !== slotSi) { const pg = hlRefs.current[ti * sysCount + prevSi]; pg?.setAttribute("opacity", "0"); }
      lastHlRef.current[ti] = key;
    }
    if (f.playing && si !== lastSysRef.current && Date.now() - userScrolledRef.current > 3000) {
      lastSysRef.current = si;
      const sysEl = sysRefs.current[si]; const cont = scrollRef.current;
      if (sysEl && cont) {
        const sr = sysEl.getBoundingClientRect(); const cr = cont.getBoundingClientRect();
        if (sr.top < cr.top + 8 || sr.bottom > cr.bottom - 8) cont.scrollBy({ top: sr.top - cr.top - 16, behavior: "smooth" });
      }
    }
  }), [clock, scrollRef, userScrolledRef, notations]);
  const anySolo = tracks.some(t => t.solo);
  const VIOLET = "#8b5cf6"; const AMBER = "#f59e0b";
  const topLine = FS.TOP + SC.STAFF_Y; const botLine = FS.TOP + (n - 1) * FS.GAP + SC.STAFF_Y;
  const shortLabel = (s: string) => { const max = labelW < 80 ? 9 : 14; return s.length > max ? s.slice(0, max - 1) + "…" : s; };
  return (
    <div className="relative bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 rounded-md shadow-lg border border-zinc-300 dark:border-zinc-700 px-3 py-5 sm:px-8 sm:py-8">
      <div className="text-center font-serif text-xl sm:text-3xl font-bold tracking-wide">Score del director</div>
      <div className="text-center text-[10px] sm:text-xs uppercase tracking-[0.25em] text-zinc-500 dark:text-zinc-400 mt-1">{APP_NAME} · {timeSig.beats}/{timeSig.division}{meter.k > 1 ? ` · ${TUPLET_NAMES[meter.k]} ${meter.k}:${meter.normal}` : ""} · {measures} {compasesWord(measures)} · {tracks.length} pista{tracks.length > 1 ? "s" : ""}</div>
      <div className="text-center text-[10px] sm:text-[12px] text-zinc-500 dark:text-zinc-400 mb-4 font-serif italic">{AUTHOR} · {AUTHOR_LINE}</div>
      <div className="flex items-center justify-between mb-3 text-xs sm:text-sm font-semibold">
        <span className="font-serif">♩ = {bpm}</span>
        {loopEnabled && <span className="text-violet-600 dark:text-violet-300 text-[11px] sm:text-xs font-bold uppercase tracking-wider">⟲ Loop {loopStart}–{loopEnd}</span>}
      </div>
      {tracks.length === 0 && (<div className="py-14 text-center text-zinc-400 text-sm">No hay pistas todavía. Agrega una pista o genera un patrón para ver el score del director.</div>)}
      <div ref={wrapRef} className="w-full">
        {layout?.systems.map((sys, si) => {
          const svgW = Math.max(width, labelW + sys.width);
          const isLast = si === layout.systems.length - 1; const endX = labelW + sys.width - SC.PAD_R;
          const loopFrom = Math.max(loopStart - 1, sys.start); const loopTo = Math.min(loopEnd, sys.start + sys.count);
          const lx1 = loopTo > loopFrom ? labelW + sys.measures[loopFrom - sys.start].x : 0;
          const lx2 = loopTo > loopFrom ? labelW + sys.measures[loopTo - 1 - sys.start].x + sys.measures[loopTo - 1 - sys.start].w : 0;
          return (
            <div key={si} ref={el => { sysRefs.current[si] = el; }} className="mb-3">
              <svg width={svgW} height={sysH} viewBox={`0 0 ${svgW} ${sysH}`} className="block max-w-none select-none">
                {loopEnabled && loopTo > loopFrom && (<g pointerEvents="none"><rect x={lx1} y={FS.TOP + SC.PLAY_TOP - 6} width={lx2 - lx1} height={botLine + 40 - (FS.TOP + SC.PLAY_TOP - 6)} fill={VIOLET} opacity={0.06} /><line x1={lx1} y1={FS.TOP + SC.PLAY_TOP - 6} x2={lx2} y2={FS.TOP + SC.PLAY_TOP - 6} stroke={VIOLET} strokeWidth={2} opacity={0.5} /><text x={lx1 + 3} y={12} fontSize={9} fontWeight={700} fill={VIOLET}>⟲ REPETIR</text></g>)}
                <path d={`M ${labelW - 8} ${topLine - 14} q -6 4 -6 ${(botLine - topLine + 28) / 2} q 0 ${(botLine - topLine + 28) / 2} 6 ${(botLine - topLine + 28) / 2}`} fill="none" stroke="currentColor" strokeWidth={2} opacity={0.85} />
                <line x1={labelW - 3} y1={topLine - 14} x2={labelW - 3} y2={botLine + 14} stroke="currentColor" strokeWidth={2.6} />
                {sys.measures.map(me => (<line key={me.idx} x1={labelW + me.x} y1={topLine - 13} x2={labelW + me.x} y2={botLine + 13} stroke="currentColor" strokeWidth={1.2} opacity={0.85} />))}
                {isLast ? (<><line x1={endX - 7} y1={topLine - 13} x2={endX - 7} y2={botLine + 13} stroke="currentColor" strokeWidth={1.2} /><rect x={endX - 3.5} y={topLine - 13} width={3.5} height={botLine - topLine + 26} fill="currentColor" /></>) : (<line x1={endX} y1={topLine - 13} x2={endX} y2={botLine + 13} stroke="currentColor" strokeWidth={1.2} opacity={0.85} />)}
                {tracks.map((t, ti) => {
                  const audible = anySolo ? t.solo : !t.muted;
                  return (
                    <g key={t.id}>
                      <text x={labelW - 14} y={FS.TOP + ti * FS.GAP + SC.STAFF_Y + 3.5} textAnchor="end" fontSize={labelW < 80 ? 8.5 : 10} fontWeight={700} fill={t.solo ? AMBER : "currentColor"} opacity={audible ? 0.9 : 0.4}>{shortLabel(t.label)}</text>
                      <g transform={`translate(${labelW}, ${FS.TOP + ti * FS.GAP})`} opacity={audible ? 1 : 0.38}>
                        <StaffContent measures={sys.staves[ti]?.measures ?? []} notation={notations[ti] ?? []} posMap={posMaps[ti] ?? new Map()} si={si} sysLeft={sys.left} sysWidth={sys.width} sysStart={sys.start} sysCount={sys.count} meter={meter} effIdx={effIdx} xStyle={X_HEADS.has(t.type)} timeSig={si === 0 ? timeSig : null} cuts={t.cuts} showMeasureNumbers={ti === 0} showBarlines={false} showLoopShade={false} loopEnabled={loopEnabled} loopStart={loopStart} loopEnd={loopEnd} onEdit={(el) => onEdit(t.id, el)} onLoopTap={ti === 0 ? onLoopTap : undefined} />
                        <g ref={el => { hlRefs.current[ti * layout.systems.length + si] = el; }} opacity="0" pointerEvents="none">
                          <rect x="0" y={SC.PLAY_TOP} width="10" height={SC.PLAY_H} rx="4" fill="#f59e0b" opacity="0.16" />
                          <circle cx="0" cy={SC.STAFF_Y} r="14" fill="#f59e0b" opacity="0.3" />
                        </g>
                      </g>
                    </g>
                  );
                })}
              </svg>
            </div>
          );
        })}
      </div>
      <div ref={playRef} className="absolute left-0 top-0 w-[3px] rounded-full bg-amber-500 pointer-events-none opacity-0" style={{ height: Math.max(60, sysH - 34), boxShadow: "0 0 8px rgba(245,158,11,0.8)" }} />
    </div>
  );
});

// ═══════════════════════════════════════════════════════════════════════════
// CELDAS MEMOIZADAS
// ═══════════════════════════════════════════════════════════════════════════
interface StepCellProps { i: number; active: boolean; measureStart: boolean; beatStart: boolean; parity: boolean; zebraOn: boolean; onToggle: (i: number) => void; }
const StepCell = memo(function StepCell({ i, active, measureStart, beatStart, parity, zebraOn, onToggle }: StepCellProps) {
  return (
    <button onClick={() => onToggle(i)} style={{ width: CELL, minWidth: CELL }}
      className={`shrink-0 h-full flex items-center justify-center border-r touch-manipulation ${measureStart ? "border-l-4 border-l-zinc-600 dark:border-l-zinc-300 border-r-zinc-200 dark:border-r-zinc-800" : beatStart ? "border-l-2 border-l-zinc-400 dark:border-l-zinc-500 border-r-zinc-200 dark:border-r-zinc-800" : "border-r-zinc-200 dark:border-r-zinc-800"} ${zebraOn && parity && !measureStart && !beatStart ? "bg-zinc-100/70 dark:bg-zinc-800/30" : ""} hover:bg-violet-50 dark:hover:bg-violet-950/30`}
      title={`Paso ${i + 1} · ${active ? "golpe activo — clic para quitar" : "silencio — clic para poner golpe"}`}>
      {active
        ? <span className={`block w-3 h-3 rounded-full bg-violet-600 dark:bg-violet-400 transition-transform duration-100 ${beatStart ? "ring-2 ring-violet-400/40 dark:ring-violet-300/30" : ""}`} />
        : <span className="block w-1 h-1 rounded-full bg-zinc-300 dark:bg-zinc-600" />}
    </button>
  );
});
interface HeaderCellProps { i: number; meter: Meter; effFigure: Figure; zebraOn: boolean; colorsOn: boolean; }
const HeaderCell = memo(function HeaderCell({ i, meter, effFigure, zebraOn, colorsOn }: HeaderCellProps) {
  const inMeasure = i % meter.measureSteps;
  const measureNumber = Math.floor(i / meter.measureSteps) + 1;
  const isMeasureStart = inMeasure === 0;
  const isUnitStart = inMeasure % meter.unitSteps === 0;
  const isGroupStart = inMeasure % meter.beatSteps === 0;
  const syll = countLabel(inMeasure, meter);
  const parity = Math.floor(i / meter.measureSteps) % 2 === 1;
  const tInner = meter.k > 1 && inMeasure % meter.k > 0 && /^[0-9]+$/.test(syll);
  const syllCls = colorsOn ? syllClass(syll, tInner) : isUnitStart ? "text-zinc-700 dark:text-zinc-200" : "text-zinc-400";
  return (
    <div style={{ width: CELL, minWidth: CELL }} title={`Paso ${i + 1}: ${FIGURE_NAMES[effFigure]}${meter.k > 1 ? ` (${TUPLET_NAMES[meter.k]})` : ""}`}
      className={`shrink-0 h-full flex flex-col items-center justify-start pt-1 gap-0.5 border-r ${isMeasureStart ? "border-l-4 border-l-zinc-600 dark:border-l-zinc-300 border-r-zinc-300 dark:border-r-zinc-600 bg-zinc-200/80 dark:bg-zinc-800" : isGroupStart ? "border-l-2 border-l-zinc-400 dark:border-l-zinc-500 border-r-zinc-300 dark:border-r-zinc-600 bg-zinc-100 dark:bg-zinc-900" : `border-r-zinc-200 dark:border-r-zinc-800 ${zebraOn && parity ? "bg-zinc-100/70 dark:bg-zinc-800/40" : ""}`}`}>
      {isMeasureStart ? <span className="text-[11px] font-black bg-gradient-to-br from-violet-600 to-fuchsia-600 text-white rounded px-1.5 leading-4 shadow-sm">{measureNumber}</span> : <span className="h-4" />}
      <span className={`leading-none ${isGroupStart ? "text-[13px] font-black" : isUnitStart ? "text-[11px] font-bold" : "text-[10px] font-semibold"} ${syllCls}`}>{syll}</span>
      <FigureIcon figure={effFigure} size={14} color="#a1a1aa" />
    </div>
  );
});
interface NotationRowProps { notation: NotationElement[]; meter: Meter; effFigure: Figure; start: number; end: number; onEdit: (el: NotationElement, stepIdx: number) => void; view: ReadingView; focus: Figure | null; cuts: boolean[]; }
const NotationRow = memo(function NotationRow({ notation, meter, effFigure, start, end, onEdit, view, focus, cuts }: NotationRowProps) {
  let first = 0;
  while (first < notation.length && notation[first].endStep <= start) first++;
  let last = first;
  while (last < notation.length && notation[last].startStep < end) last++;
  const lead = first < notation.length ? notation[first].startStep : start;
  const tail = last > first ? notation[last - 1].endStep : lead;
  const total = meter.measureSteps * Math.max(1, Math.ceil((notation[notation.length - 1]?.endStep ?? meter.measureSteps) / meter.measureSteps));
  const H = Math.round(NOTATION_H_BASE * view.scale);
  const icon = Math.round(34 * view.scale);
  const winPx0 = start * CELL, winPx1 = end * CELL;
  const ties: { x1: number; x2: number; key: number }[] = [];
  for (let k = first; k < last; k++) {
    const el = notation[k];
    if (el.type === "note" && el.tied && k > 0) {
      const prev = notation[k - 1];
      const x1 = (prev.startStep + (prev.endStep - prev.startStep) / 2) * CELL;
      const x2 = (el.startStep + (el.endStep - el.startStep) / 2) * CELL;
      if (x2 >= winPx0 && x1 <= winPx1) ties.push({ x1, x2, key: k });
    }
  }
  const tupletBrackets: { x1: number; x2: number; k: number; key: number }[] = [];
  for (let k = first; k < last; k++) {
    const t = notation[k].tuplet;
    if (!t) continue;
    let e = k;
    while (e + 1 < notation.length && notation[e + 1].tuplet?.group === t.group) e++;
    const x1 = notation[k].startStep * CELL, x2 = notation[e].endStep * CELL;
    if (x2 >= winPx0 && x1 <= winPx1) tupletBrackets.push({ x1, x2, k: t.k, key: k });
    k = e;
  }
  return (
    <div className="flex relative" style={{ height: H }}>
      {lead > 0 && <div style={{ width: lead * CELL, minWidth: lead * CELL }} className="shrink-0 h-full" />}
      {notation.slice(first, last).map((el, k) => {
        const idx = first + k;
        const value = el.endStep - el.startStep;
        const width = value * CELL;
        const isMeasureStart = el.startStep % meter.measureSteps === 0;
        const isBeatStart = el.startStep % meter.beatSteps === 0;
        const isNote = el.type === "note";
        const fs = FIGURE_STYLE[el.figure];
        const dim = focus !== null && focus !== el.figure;
        const hit = focus === el.figure;
        const syll = countLabel(el.startStep % meter.measureSteps, meter);
        const tInner = meter.k > 1 && (el.startStep % meter.measureSteps) % meter.k > 0 && /^[0-9]+$/.test(syll);
        const cutRest = !isNote && !!cuts?.[el.startStep];
        const name = el.measureRest ? "Silencio de compás completo" : `${isNote ? "Nota" : "Silencio"} de ${FIGURE_NAMES[el.figure]}${el.dotted ? " con puntillo" : ""}${el.tuplet ? ` · ${TUPLET_NAMES[el.tuplet.k]} ${el.tuplet.k}:${el.tuplet.normal}` : ""}`;
        const editHint = isNote
          ? (value > 1 ? "clic en el inicio: quitar y unir con la anterior · clic en la cola ✂: cortar con silencio" : "clic para quitar el golpe")
          : cutRest ? "silencio articulado ✂ · clic en el primer paso para devolver la duración" : "clic para poner un golpe en ese punto";
        const label = `${name}${el.tied ? " (ligada)" : ""} = ${value} ${value === 1 ? FIGURE_NAMES[effFigure] : FIGURE_PLURAL[effFigure]} · ${editHint}`;
        const beatTicks: number[] = [];
        if (view.ticks && isNote) for (let b = Math.ceil(el.startStep / meter.beatSteps) * meter.beatSteps; b < el.endStep; b += meter.beatSteps) if (b > el.startStep) beatTicks.push((b - el.startStep) * CELL);
        const unitTicks: number[] = [];
        if (view.ticks && isNote && value >= meter.unitSteps * 2) for (let u = Math.ceil(el.startStep / meter.unitSteps) * meter.unitSteps; u < el.endStep; u += meter.unitSteps) if (u > el.startStep && u % meter.beatSteps !== 0) unitTicks.push((u - el.startStep) * CELL);
        return (
          <button key={idx}
            onClick={(ev) => {
              const rect = ev.currentTarget.getBoundingClientRect();
              const pos = clamp(Math.floor((ev.clientX - rect.left) / CELL), 0, value - 1);
              onEdit(el, el.startStep + pos);
            }}
            title={label}
            className={`relative h-full shrink-0 flex flex-col items-center justify-center border-r touch-manipulation transition-opacity duration-150 overflow-hidden ${isMeasureStart ? "border-l-4 border-l-zinc-500 dark:border-l-zinc-400 border-r-zinc-300 dark:border-r-zinc-600" : isBeatStart ? "border-l-2 border-l-zinc-400/80 dark:border-l-zinc-500 border-r-zinc-300 dark:border-r-zinc-600" : "border-r-zinc-300 dark:border-r-zinc-600"} ${isNote ? (view.colors ? "text-white hover:brightness-110" : "bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:brightness-125") : "bg-[#faf6ee] dark:bg-zinc-900 hover:bg-[#f3ecdd] dark:hover:bg-zinc-800"}`}
            style={{
              width,
              minWidth: width,
              opacity: dim ? 0.22 : 1,
              backgroundColor: isNote && view.colors ? fs.solid : undefined,
              backgroundImage: !isNote
                ? "repeating-linear-gradient(135deg, rgba(120,113,108,.09) 0 5px, transparent 5px 11px)"
                : "none",
              boxShadow: hit ? `inset 0 0 0 2px ${fs.bright}` : el.tuplet ? `inset 0 2px 0 ${fs.bright}` : undefined,
            }}>
            {unitTicks.map(x => <span key={`u${x}`} className="absolute top-1 bottom-1 w-px bg-white/15 pointer-events-none" style={{ left: x }} />)}
            {beatTicks.map(x => <span key={`b${x}`} className="absolute top-0 bottom-0 w-px bg-white/30 pointer-events-none" style={{ left: x }} />)}
            {cutRest && <span className="absolute left-0.5 top-0.5 text-[10px] leading-none pointer-events-none text-zinc-600 dark:text-zinc-300 font-bold">✂</span>}
            {cutRest && <span className="absolute left-0 top-0 bottom-0 w-[3px] bg-zinc-500/60 dark:bg-zinc-300/50 pointer-events-none" />}
            {el.tuplet?.first && <span className={`absolute right-1 top-0.5 text-[9px] font-black leading-none pointer-events-none px-1 rounded ${isNote ? "bg-white/25 text-white" : "bg-orange-500/20 text-orange-600 dark:text-orange-300"}`}>{el.tuplet.k}</span>}
            {view.syllables && !el.tied && !el.measureRest && (
              <span className={`absolute left-1 top-0.5 text-[10px] font-black leading-none pointer-events-none ${cutRest ? "pl-3" : ""} ${isNote ? (isBeatStart ? "text-white" : "text-white/75") : view.colors ? syllClass(syll, tInner) : "text-zinc-400"}`}>{syll}</span>
            )}
            {el.tied && <span className={`absolute left-1 top-0.5 text-[9px] font-bold leading-none pointer-events-none ${isNote ? "text-white/85" : "text-zinc-400"}`}>⌒ ligada</span>}
            {isNote
              ? <FigureIcon figure={el.figure} size={icon} color="currentColor" dotted={el.dotted} />
              : view.colors
                ? (<><span className="dark:hidden"><SilenceIcon figure={el.figure} size={icon} color={fs.text} dotted={el.dotted} /></span><span className="hidden dark:block"><SilenceIcon figure={el.figure} size={icon} color={fs.bright} dotted={el.dotted} /></span></>)
                : <SilenceIcon figure={el.figure} size={icon} color="currentColor" dotted={el.dotted} />}
            {view.names && width >= 64 && !el.measureRest && (
              <span className={`mt-0.5 text-[8.5px] font-bold uppercase tracking-wide leading-none pointer-events-none ${isNote ? "text-white/85" : "text-zinc-500 dark:text-zinc-400"}`}>{FIGURE_NAMES[el.figure]}{el.dotted ? " ·" : ""}</span>
            )}
            <span className={`absolute right-1 bottom-0.5 text-[9px] font-mono font-bold leading-none pointer-events-none ${isNote ? "text-white/80" : "text-zinc-400"}`}>{value}</span>
          </button>
        );
      })}
      {total > tail && <div style={{ width: (total - tail) * CELL, minWidth: (total - tail) * CELL }} className="shrink-0 h-full" />}
      {(ties.length > 0 || tupletBrackets.length > 0) && (
        <svg className="absolute inset-0 pointer-events-none" width={total * CELL} height={H} viewBox={`0 0 ${total * CELL} ${H}`}>
          {tupletBrackets.map(t => (
            <g key={`tb${t.key}`}>
              <line x1={t.x1 + 2} y1={2.5} x2={t.x2 - 2} y2={2.5} stroke="rgba(24,24,27,0.55)" strokeWidth={2} />
              <line x1={t.x1 + 2} y1={2.5} x2={t.x1 + 2} y2={7} stroke="rgba(24,24,27,0.55)" strokeWidth={2} />
              <line x1={t.x2 - 2} y1={2.5} x2={t.x2 - 2} y2={7} stroke="rgba(24,24,27,0.55)" strokeWidth={2} />
              <text x={(t.x1 + t.x2) / 2} y={13} textAnchor="middle" fontSize={10} fontWeight={800} fill="rgba(24,24,27,0.7)">{t.k}</text>
            </g>
          ))}
          {ties.map(t => {
            const d = `M ${t.x1} 14 Q ${(t.x1 + t.x2) / 2} 3 ${t.x2} 14`;
            return (
              <g key={t.key}>
                <path d={d} fill="none" stroke="rgba(24,24,27,0.65)" strokeWidth={5.5} strokeLinecap="round" />
                <path d={d} fill="none" stroke="#ffffff" strokeWidth={2.4} strokeLinecap="round" />
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
});
const MSButtons = memo(function MSButtons({ track, size = "md", onFlag }: { track: Track; size?: "sm" | "md"; onFlag: (id: string, key: "muted" | "solo") => void }) {
  const dim = size === "sm" ? "w-7 h-7 text-[10px]" : "w-8 h-8 text-xs";
  return (
    <div className="flex gap-1 shrink-0">
      <button onClick={() => onFlag(track.id, "muted")} title={track.muted ? "Quitar silencio" : "Silenciar esta pista"} className={`${dim} flex items-center justify-center rounded-lg font-bold border transition touch-manipulation ${track.muted ? "bg-rose-100 text-rose-600 border-rose-300 dark:bg-rose-900/30 dark:border-rose-800" : "bg-white text-zinc-600 border-zinc-300 hover:bg-zinc-100 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700"}`}>M</button>
      <button onClick={() => onFlag(track.id, "solo")} title={track.solo ? "Quitar solo" : "Sonar solo esta pista"} className={`${dim} flex items-center justify-center rounded-lg font-bold border transition touch-manipulation ${track.solo ? "bg-gradient-to-br from-amber-400 to-orange-500 text-white border-transparent shadow-[0_0_10px_rgba(251,191,36,.6)]" : "bg-white text-zinc-600 border-zinc-300 hover:bg-amber-50 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700"}`}>S</button>
    </div>
  );
});

// ═══════════════════════════════════════════════════════════════════════════
// FONDO
// ═══════════════════════════════════════════════════════════════════════════
type Quality = "high" | "balanced" | "light";
const QUALITY_LABEL: Record<Quality, string> = { high: "Alta", balanced: "Equilibrada", light: "Ligera" };
const GRAIN_URL = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='140' height='140' filter='url(%23n)' opacity='.55'/%3E%3C/svg%3E\")";
const Backdrop = memo(function Backdrop({ quality, drift }: { quality: Quality; drift: boolean }) {
  if (quality === "light") return null;
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="absolute inset-0" style={{ backgroundImage: "radial-gradient(58rem 40rem at 10% -10%, rgba(139,92,246,.30), transparent 62%), radial-gradient(52rem 38rem at 104% 20%, rgba(34,211,238,.24), transparent 64%), radial-gradient(46rem 34rem at 26% 110%, rgba(217,70,239,.22), transparent 62%)" }} />
      {quality === "high" && (
        <>
          <div className="absolute -left-48 -top-48 h-[46rem] w-[46rem] nx-drift-a" style={{ background: "radial-gradient(closest-side, rgba(139,92,246,.30), transparent 72%)", animationPlayState: drift ? "running" : "paused", willChange: "transform" }} />
          <div className="absolute -right-56 top-1/4 h-[42rem] w-[42rem] nx-drift-b" style={{ background: "radial-gradient(closest-side, rgba(34,211,238,.26), transparent 72%)", animationPlayState: drift ? "running" : "paused", willChange: "transform" }} />
        </>
      )}
      <div className="absolute inset-0 opacity-[0.045]" style={{ backgroundImage: GRAIN_URL, backgroundSize: "140px 140px" }} />
    </div>
  );
});

// ═══════════════════════════════════════════════════════════════════════════
// MEDICIÓN DE RENDIMIENTO · completa SÓLO con el panel abierto (opt-in)
//   En reproducción, el vigilante del renderizador externo cubre la seguridad.
// ═══════════════════════════════════════════════════════════════════════════
type DeviceTier = "low" | "mid" | "high" | "ultra";
type PerfStatus = "idle" | "ok" | "tight" | "saturated" | "throttled";
interface DeviceSignals { cores: number; memoryGB: number; heapMB: number; mobile: boolean; dpr: number; reducedMotion: boolean; uncertainty: number; }
interface PerfMetrics { commitP95: number; commitAvg: number; commits: number; busyMs: number; baselineMs: number; dropped: number; longMs: number; longCount: number; audioLoad: number | null; underruns: number; samples: number; }
interface CapacityInfo {
  maxTracks: number; recommended: number; uiCap: number; audioCap: number; memCap: number;
  binding: "ui" | "audio" | "memoria" | "techo"; source: "medido" | "estimado";
  msPerCell: number; cellsPerTrack: number; cellsFixed: number; budgetMs: number;
  perTrackMs: number; commitAt: (n: number) => number; wavBudgetMB: number;
}
const HARD_MAX_TRACKS = 32;
const MIN_TRACKS = 2;
const FRAME_SAFETY = 0.5;
const TIER_LABEL: Record<DeviceTier, string> = { low: "Básico", mid: "Medio", high: "Potente", ultra: "Alto rendimiento" };
const PRIOR_MS_PER_KCELL: Record<DeviceTier, number> = { low: 20, mid: 11, high: 6.5, ultra: 4.5 };
const EMPTY_METRICS: PerfMetrics = { commitP95: 0, commitAvg: 0, commits: 0, busyMs: 0, baselineMs: 16.7, dropped: 0, longMs: 0, longCount: 0, audioLoad: null, underruns: 0, samples: 0 };
const STATUS_STYLE: Record<PerfStatus, { chip: string; bar: string; dot: string; label: string; note: string }> = {
  idle: { chip: "bg-zinc-500/15 text-zinc-600 dark:text-zinc-300 border-zinc-500/30", bar: "bg-gradient-to-r from-zinc-400 to-zinc-500", dot: "bg-zinc-400", label: "En reposo", note: "Abre este panel durante la reproducción para medir en vivo." },
  ok: { chip: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30", bar: "bg-gradient-to-r from-emerald-400 to-cyan-500", dot: "bg-emerald-400", label: "Holgado", note: "Sobra presupuesto de frame." },
  tight: { chip: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30", bar: "bg-gradient-to-r from-amber-400 to-orange-500", dot: "bg-amber-400", label: "Ajustado", note: "Cerca del presupuesto: evita añadir muchas más pistas." },
  saturated: { chip: "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30", bar: "bg-gradient-to-r from-rose-500 to-red-600", dot: "bg-rose-400", label: "Saturado", note: "El hilo principal no da abasto: baja calidad o activa modo ligero." },
  throttled: { chip: "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/30", bar: "bg-gradient-to-r from-cyan-400 to-sky-500", dot: "bg-cyan-400", label: "Cadencia limitada", note: "El navegador va a menos Hz (batería / bajo consumo). No es saturación." },
};
const BINDING_LABEL: Record<CapacityInfo["binding"], string> = { ui: "Coste de dibujo medido", audio: "Voces de audio", memoria: "Memoria disponible", techo: `Techo de la app (${HARD_MAX_TRACKS})` };
function readDeviceSignals(): DeviceSignals {
  const nav: any = typeof navigator !== "undefined" ? navigator : {};
  const perfMem: any = typeof performance !== "undefined" ? (performance as any).memory : undefined;
  const coresRaw = Number(nav.hardwareConcurrency) || 0;
  const memRaw = Number(nav.deviceMemory) || 0;
  const heapMB = perfMem?.jsHeapSizeLimit ? perfMem.jsHeapSizeLimit / 1048576 : 0;
  const mm = typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia.bind(window) : null;
  const coarse = mm ? mm("(pointer: coarse)").matches : false;
  const small = typeof screen !== "undefined" ? Math.min(screen.width, screen.height) < 900 : false;
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(String(nav.userAgent ?? "")) || (coarse && small);
  let unknown = 0; if (!coresRaw) unknown++; if (!memRaw) unknown++;
  return {
    cores: coresRaw || (mobile ? 4 : 8), memoryGB: memRaw || (mobile ? 3 : 8), heapMB, mobile,
    dpr: typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1,
    reducedMotion: mm ? mm("(prefers-reduced-motion: reduce)").matches : false,
    uncertainty: unknown === 0 ? 1 : unknown === 1 ? 0.92 : 0.85,
  };
}
function tierFromSignals(s: DeviceSignals): DeviceTier {
  let score = 0;
  score += s.cores >= 12 ? 3 : s.cores >= 8 ? 2.5 : s.cores >= 6 ? 2 : s.cores >= 4 ? 1.2 : 0.5;
  score += s.memoryGB >= 8 ? 3 : s.memoryGB >= 4 ? 2 : s.memoryGB >= 2 ? 1 : 0.3;
  score += s.heapMB >= 3000 ? 1.5 : s.heapMB >= 1500 ? 1 : s.heapMB > 0 ? 0.4 : 0.8;
  if (s.mobile) score *= 0.55;
  if (s.dpr > 2.5) score *= 0.9;
  return score >= 6.5 ? "ultra" : score >= 4.5 ? "high" : score >= 2.6 ? "mid" : "low";
}
function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  return sorted[clamp(Math.floor(sorted.length * p), 0, sorted.length - 1)];
}
function estimateBaseline(deltas: number[]): number {
  if (deltas.length < 8) return 16.7;
  const s = [...deltas].sort((a, b) => a - b);
  const fast = percentile(s, 0.1) || 16.7;
  const known = [4.17, 8.33, 11.11, 16.67, 33.33, 50];
  let best = fast, bestD = Infinity;
  for (const k of known) { const d = Math.abs(k - fast) / k; if (d < bestD) { bestD = d; best = k; } }
  return bestD < 0.22 ? best : fast;
}
function statusOf(m: PerfMetrics, playing: boolean): PerfStatus {
  if (!playing && m.commits < 2) return "idle";
  const baseline = m.baselineMs || 16.7;
  const frameUse = m.commitP95 / baseline;
  const occ = m.busyMs / 1000;
  if (frameUse > 0.85 || occ > 0.55 || m.longCount >= 2 || m.underruns > 0 || (m.audioLoad !== null && m.audioLoad > 0.85)) return "saturated";
  if (frameUse > 0.5 || occ > 0.3 || m.dropped > 0.2 || (m.audioLoad !== null && m.audioLoad > 0.6)) return "tight";
  if (baseline >= 30 && frameUse < 0.35 && occ < 0.2 && m.dropped < 0.15) return "throttled";
  return "ok";
}
interface UsePerfArgs {
  active: boolean; playing: boolean; trackCount: number;
  visibleSteps: number; notationPerTrack: number; scoreOpen: boolean; lite: boolean;
  getAudioContext?: () => AudioContext | null;
}
function useNexusPerf(args: UsePerfArgs) {
  const [signals, setSignals] = useState<DeviceSignals | null>(null);
  const [metrics, setMetrics] = useState<PerfMetrics>(EMPTY_METRICS);
  const [history, setHistory] = useState<number[]>([]);
  const [adaptive, setAdaptive] = useState(1);
  const commitsRef = useRef<{ t: number; ms: number }[]>([]);
  const framesRef = useRef<number[]>([]);
  const longRef = useRef<{ t: number; ms: number }[]>([]);
  const underrunsRef = useRef(0);
  const streakRef = useRef({ bad: 0, good: 0 });
  const argsRef = useRef(args); argsRef.current = args;
  const pushCommit = useCallback((ms: number) => {
    if (!isFinite(ms) || ms < 0) return;
    const t = now();
    const arr = commitsRef.current;
    arr.push({ t, ms });
    while (arr.length && t - arr[0].t > 3000) arr.shift();
    if (arr.length > 400) arr.splice(0, arr.length - 400);
  }, []);
  const pushFrameDelta = useCallback((d: number) => {
    if (d > 0 && d < 500) framesRef.current.push(d);
    if (framesRef.current.length > 300) framesRef.current.shift();
  }, []);
  useEffect(() => { setSignals(readDeviceSignals()); }, []);
  useEffect(() => {
    if (!args.active) { framesRef.current = []; longRef.current = []; commitsRef.current = []; return; }
    let po: PerformanceObserver | null = null;
    try {
      po = new PerformanceObserver(list => { const t = now(); for (const e of list.getEntries()) longRef.current.push({ t, ms: e.duration }); });
      po.observe({ entryTypes: ["longtask"] } as any);
    } catch { po = null; }
    let rc: any = null;
    try { rc = (argsRef.current.getAudioContext?.() as any)?.renderCapacity ?? null; } catch { rc = null; }
    const onUnderrun = () => { underrunsRef.current++; };
    if (rc) { try { rc.updateInterval = 500; const p = rc.start?.(); if (p && typeof p.catch === "function") p.catch(() => {}); rc.addEventListener?.("underrun", onUnderrun); } catch {} }
    const id = window.setInterval(() => {
      const t = now();
      const cs = commitsRef.current.filter(c => t - c.t <= 1000);
      const costs = cs.map(c => c.ms).sort((a, b) => a - b);
      const busyMs = Math.min(1000, cs.reduce((a, c) => a + c.ms, 0));
      const ls = longRef.current.filter(l => t - l.t <= 1000);
      longRef.current = ls;
      const longMs = ls.reduce((a, l) => a + l.ms, 0);
      const frames = framesRef.current;
      const baselineMs = estimateBaseline(frames);
      const dropped = frames.length ? frames.filter(d => d > baselineMs * 1.6).length / frames.length : 0;
      let audioLoad: number | null = null;
      if (rc) { const v = Number(rc.averageLoad); audioLoad = isFinite(v) ? v : null; }
            const m: PerfMetrics = {
        commitP95: percentile(costs, 0.95),
        commitAvg: costs.length ? costs.reduce((a, c) => a + c, 0) / costs.length : 0,
        commits: cs.length, busyMs: Math.max(busyMs, Math.min(1000, longMs)),
        baselineMs, dropped, longMs, longCount: ls.length,
        audioLoad, underruns: underrunsRef.current, samples: commitsRef.current.length,
      };
      underrunsRef.current = 0;
      framesRef.current = [];
      setMetrics(m);
      setHistory(h => [...h.slice(-47), m.commitP95]);
      const st = statusOf(m, argsRef.current.playing);
      if (st === "saturated") { streakRef.current.bad++; streakRef.current.good = 0; }
      else if (st === "ok" || st === "throttled") { streakRef.current.good++; streakRef.current.bad = 0; }
      if (streakRef.current.bad >= 2) { streakRef.current.bad = 0; setAdaptive(a => Math.max(0.5, +(a - 0.15).toFixed(3))); }
      if (streakRef.current.good >= 3) { streakRef.current.good = 0; setAdaptive(a => Math.min(1, +(a + 0.15).toFixed(3))); }
    }, 1000);
    return () => {
      window.clearInterval(id); po?.disconnect();
      try { rc?.removeEventListener?.("underrun", onUnderrun); const p = rc?.stop?.(); if (p && typeof p.catch === "function") p.catch(() => {}); } catch {}
    };
  }, [args.active]);
  const tier = useMemo(() => (signals ? tierFromSignals(signals) : "mid"), [signals]);
  const status: PerfStatus = args.active ? statusOf(metrics, args.playing) : "idle";
  const capacity: CapacityInfo = useMemo(() => {
    const s = signals ?? readDeviceSignals();
    const cellsPerTrack = Math.max(1, args.visibleSteps + (args.lite ? 0 : args.notationPerTrack * 3) + (args.scoreOpen && !args.lite ? args.notationPerTrack * 2.5 : 0));
    const cellsFixed = args.visibleSteps + 60;
    const totalCells = cellsFixed + Math.max(1, args.trackCount) * cellsPerTrack;
    const measured = metrics.samples >= 6 && metrics.commitP95 > 0.05;
    const msPerCell = measured ? clamp(metrics.commitP95 / totalCells, 0.0002, 0.6) : (PRIOR_MS_PER_KCELL[tier] / 1000) * s.uncertainty;
    const baseline = metrics.baselineMs || 16.7;
    const budgetMs = baseline * FRAME_SAFETY * adaptive;
    const uiCap = Math.floor((budgetMs / msPerCell - cellsFixed) / cellsPerTrack);
    const audioCap = clamp(Math.round((6 + s.cores * 3) * (s.mobile ? 0.7 : 1)), 8, 64);
    const memCap = clamp(Math.floor((s.memoryGB * 1024 * 0.12) / 1.1), 6, 64);
    const raw = Math.min(uiCap, audioCap, memCap, HARD_MAX_TRACKS);
    const maxTracks = clamp(raw, MIN_TRACKS, HARD_MAX_TRACKS);
    const binding: CapacityInfo["binding"] = raw >= HARD_MAX_TRACKS ? "techo" : uiCap <= audioCap && uiCap <= memCap ? "ui" : audioCap <= memCap ? "audio" : "memoria";
    const wavBudgetMB = clamp(s.heapMB ? s.heapMB * 0.22 : s.memoryGB * 1024 * 0.1, 48, 320);
    return {
      maxTracks, recommended: Math.max(MIN_TRACKS, Math.floor(maxTracks * 0.75)),
      uiCap, audioCap, memCap, binding, source: measured ? "medido" : "estimado",
      msPerCell, cellsPerTrack, cellsFixed, budgetMs,
      perTrackMs: cellsPerTrack * msPerCell,
      commitAt: (n: number) => (cellsFixed + n * cellsPerTrack) * msPerCell,
      wavBudgetMB,
    };
  }, [signals, tier, adaptive, metrics.samples, metrics.commitP95, metrics.baselineMs, args.visibleSteps, args.notationPerTrack, args.scoreOpen, args.lite, args.trackCount]);
  const recalibrate = useCallback(() => {
    commitsRef.current = []; framesRef.current = []; longRef.current = [];
    streakRef.current = { bad: 0, good: 0 };
    setAdaptive(1); setHistory([]); setMetrics(EMPTY_METRICS); setSignals(readDeviceSignals());
  }, []);
  const frameUse = metrics.commitP95 > 0 ? metrics.commitP95 / (metrics.baselineMs || 16.7) : capacity.commitAt(args.trackCount) / (metrics.baselineMs || 16.7);
  return { ready: signals !== null, signals, tier, tierLabel: TIER_LABEL[tier], metrics, history, status, capacity, adaptive, frameUse, occupancy: metrics.busyMs / 1000, pushCommit, pushFrameDelta, recalibrate };
}
type NexusPerf = ReturnType<typeof useNexusPerf>;
const Sparkline = ({ values, budget }: { values: number[]; budget: number }) => {
  const w = 260, h = 46;
  if (values.length < 2) return <div className="h-[46px] flex items-center justify-center text-[11px] text-zinc-400">Esperando muestras…</div>;
  const max = Math.max(budget, ...values, 0.5) * 1.15;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - (v / max) * h}`).join(" ");
  const yB = h - (budget / max) * h;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-[46px]" preserveAspectRatio="none">
      <defs><linearGradient id="nxSpark" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stopColor="#22d3ee" /><stop offset="60%" stopColor="#a78bfa" /><stop offset="100%" stopColor="#e879f9" /></linearGradient></defs>
      <line x1="0" y1={yB} x2={w} y2={yB} stroke="#f43f5e" strokeWidth="1" strokeDasharray="4 4" opacity="0.6" />
      <polyline points={pts} fill="none" stroke="url(#nxSpark)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
};
const CapacityBadge = memo(function CapacityBadge({ perf, trackCount, onOpen }: { perf: NexusPerf; trackCount: number; onOpen: () => void }) {
  if (!perf.ready) return null;
  const st = STATUS_STYLE[perf.status];
  const use = clamp(perf.frameUse * 100, 0, 100);
  return (
    <button onClick={onOpen} title={`${st.label} · commit ${fmtMs(perf.metrics.commitP95 || perf.capacity.commitAt(trackCount))} ms · ${perf.capacity.source}`}
      className={`inline-flex items-center gap-1.5 pl-2 pr-2 py-1 rounded-lg border text-[10px] font-bold transition touch-manipulation hover:brightness-110 ${st.chip}`}>
      <GaugeIcon size={12} />
      <span className="font-mono">{trackCount}/{perf.capacity.maxTracks}</span>
      <span className="hidden sm:inline opacity-70">· {fmtPct(use)}%</span>
      <span className="w-8 h-1.5 rounded-full bg-zinc-300/70 dark:bg-zinc-700/70 overflow-hidden">
        <span className={`block h-full rounded-full ${st.bar}`} style={{ width: `${Math.max(4, use)}%` }} />
      </span>
    </button>
  );
});
const CapacityPanel = ({ perf, trackCount, lite, onLite, quality, onQuality, autoTune, onAutoTune, onClose, visibleSteps, totalSteps, stepsPerSecond, effFigureName, measures }: { perf: NexusPerf; trackCount: number; lite: boolean; onLite: (v: boolean) => void; quality: Quality; onQuality: (q: Quality) => void; autoTune: boolean; onAutoTune: (v: boolean) => void; onClose: () => void; visibleSteps: number; totalSteps: number; stepsPerSecond: number; effFigureName: string; measures: number; }) => {
  const st = STATUS_STYLE[perf.status];
  const cap = perf.capacity; const m = perf.metrics;
  const commit = m.commitP95 || cap.commitAt(trackCount);
  const baseline = m.baselineMs || 16.7;
  const usePct = clamp((commit / baseline) * 100, 0, 150);
  const R = 52, ARC = Math.PI * R;
  const hz = Math.round(1000 / baseline);
  const rows: { k: string; v: string }[] = [
    { k: "Núcleos lógicos", v: perf.signals ? String(perf.signals.cores) : "–" },
    { k: "Memoria", v: perf.signals ? `${perf.signals.memoryGB} GB` : "–" },
    { k: "Nivel del equipo", v: perf.tierLabel },
    { k: "Fuente del cálculo", v: cap.source === "medido" ? "Medido en vivo" : "Estimación previa" },
    { k: "Commit p95", v: `${fmtMs(commit)} ms` },
    { k: "Presupuesto de frame", v: `${fmtMs(cap.budgetMs)} ms` },
    { k: "Coste por pista", v: `${fmtMs(cap.perTrackMs)} ms` },
    { k: "Ventana dibujada", v: `${visibleSteps} de ${totalSteps} pasos` },
    { k: "Cuadrícula", v: `${effFigureName} · ${measures} ${compasesWord(measures)}` },
    { k: "Velocidad", v: `${stepsPerSecond.toFixed(1)} pasos/s` },
    { k: "Margen adaptativo", v: `${Math.round(perf.adaptive * 100)} %` },
    { k: "Techo WAV", v: `${Math.round(cap.wavBudgetMB)} MB` },
  ];
  const toggleCls = (on: boolean) => `w-full flex items-center gap-3 p-3 rounded-xl border text-left transition touch-manipulation ${on ? "bg-gradient-to-r from-cyan-500/15 to-violet-600/15 border-cyan-400/50" : "bg-white dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 hover:border-violet-400"}`;
  const switchCls = (on: boolean) => `shrink-0 w-11 h-6 rounded-full p-0.5 transition ${on ? "bg-gradient-to-r from-cyan-500 to-violet-600" : "bg-zinc-300 dark:bg-zinc-700"}`;
  return (
    <div className="fixed inset-0 z-[55] bg-black/75 flex items-end sm:items-center justify-center sm:p-4" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label="Rendimiento del dispositivo" className="bg-white dark:bg-zinc-900 w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto nx-scroll rounded-t-2xl sm:rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-2xl">
        <div className="flex items-center justify-between p-4 border-b border-zinc-200 dark:border-zinc-800 bg-gradient-to-r from-cyan-500/10 via-violet-600/10 to-fuchsia-600/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="shrink-0 w-10 h-10 rounded-xl flex items-center justify-center text-white bg-gradient-to-br from-cyan-500 via-violet-600 to-fuchsia-600 shadow-[0_0_18px_rgba(139,92,246,.45)]"><GaugeIcon size={20} /></span>
            <div className="min-w-0">
              <h2 className="text-lg font-black leading-tight">Rendimiento real</h2>
              <p className="text-xs text-zinc-500 truncate">Reloj externo · ventana visible · notación incremental</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 rounded-full transition touch-manipulation" title="Cerrar (Esc)"><CloseIcon /></button>
        </div>
        <div className="p-4 space-y-4">
          <div className="flex flex-col sm:flex-row items-center gap-4 p-4 rounded-xl bg-zinc-100/80 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800">
            <svg viewBox="0 0 140 86" className="w-[190px] shrink-0 text-zinc-900 dark:text-zinc-100">
              <defs><linearGradient id="nxGauge" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stopColor="#22d3ee" /><stop offset="52%" stopColor="#a78bfa" /><stop offset="100%" stopColor="#f43f5e" /></linearGradient></defs>
              <path d="M18 70 A52 52 0 0 1 122 70" fill="none" stroke="currentColor" strokeWidth="12" strokeLinecap="round" opacity={0.14} />
              <path d="M18 70 A52 52 0 0 1 122 70" fill="none" stroke="url(#nxGauge)" strokeWidth="12" strokeLinecap="round"
                strokeDasharray={`${ARC} ${ARC}`} strokeDashoffset={ARC * (1 - Math.min(1, usePct / 100))} style={{ transition: "stroke-dashoffset .5s cubic-bezier(.2,.9,.3,1)" }} />
              <text x="70" y="60" textAnchor="middle" fontSize="25" fontWeight="800" fill="currentColor">{fmtPct(usePct)}%</text>
              <text x="70" y="76" textAnchor="middle" fontSize="8" fontWeight="700" fill="currentColor" opacity={0.55}>DEL FRAME USADO</text>
            </svg>
            <div className="flex-1 w-full space-y-2">
              <div className={`inline-flex items-center gap-2 px-2.5 py-1 rounded-lg border text-xs font-bold ${st.chip}`}>
                <span className={`w-2 h-2 rounded-full ${st.dot} ${perf.status === "saturated" ? "nx-blink" : ""}`} />{st.label}
                <span className="opacity-70 font-normal">· {cap.source}</span>
              </div>
              <p className="text-sm text-zinc-600 dark:text-zinc-300">
                Dibujar esta pantalla cuesta <strong className="text-violet-600 dark:text-violet-300">{fmtMs(commit)} ms</strong> y el navegador da <strong>{fmtMs(baseline)} ms</strong> por frame ({hz} Hz). {st.note}
              </p>
              <p className="text-[11px] text-zinc-500">
                Caben <strong>{cap.maxTracks} pistas</strong> ({cap.recommended} cómodas). Limita: <strong>{BINDING_LABEL[cap.binding]}</strong>.
              </p>
            </div>
          </div>
          <div className="p-3 rounded-xl bg-zinc-100/70 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800">
            <div className="flex items-center justify-between mb-1">
              <h3 className="text-xs font-bold uppercase text-zinc-500">Coste de dibujo · últimos 48 s</h3>
              <span className="text-[10px] text-rose-500 font-semibold">— presupuesto</span>
            </div>
            <Sparkline values={perf.history} budget={cap.budgetMs} />
          </div>
          <div>
            <h3 className="text-xs font-bold uppercase text-zinc-500 mb-2">Telemetría en vivo</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                { k: "Refresco", v: `${hz} Hz`, warn: false },
                { k: "Frames largos", v: `${Math.round(m.dropped * 100)} %`, warn: m.dropped > 0.2 },
                { k: "Hilo principal", v: `${fmtPct(perf.occupancy * 100)} %`, warn: perf.occupancy > 0.4 },
                { k: "Tareas >50 ms", v: String(m.longCount), warn: m.longCount >= 1 },
                { k: "Commits/s", v: String(m.commits), warn: false },
                { k: "Commit medio", v: `${fmtMs(m.commitAvg)} ms`, warn: false },
                { k: "Carga audio", v: m.audioLoad === null ? "no expuesta" : `${Math.round(m.audioLoad * 100)} %`, warn: (m.audioLoad ?? 0) > 0.6 },
                { k: "Cortes audio", v: String(m.underruns), warn: m.underruns > 0 },
              ].map(x => (
                <div key={x.k} className={`p-2.5 rounded-lg border ${x.warn ? "bg-amber-500/10 border-amber-500/30" : "bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800"}`}>
                  <div className="text-[9px] font-bold uppercase tracking-wider text-zinc-500">{x.k}</div>
                  <div className={`font-mono text-sm font-black ${x.warn ? "text-amber-600 dark:text-amber-300" : "text-zinc-800 dark:text-zinc-100"}`}>{x.v}</div>
                </div>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] text-zinc-500">La telemetría completa sólo se mide con este panel abierto: durante la reproducción normal un vigilante externo de coste casi nulo protege la fluidez y dispara el auto-ajuste si hace falta.</p>
          </div>
          <div>
            <h3 className="text-xs font-bold uppercase text-zinc-500 mb-2">Medición</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-1.5 p-3 rounded-xl bg-zinc-100/70 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800">
              {rows.map(r => (
                <div key={r.k} className="flex items-baseline justify-between gap-2 text-[11px]">
                  <span className="text-zinc-500 truncate">{r.k}</span>
                  <span className="font-mono font-bold text-zinc-800 dark:text-zinc-100 shrink-0">{r.v}</span>
                </div>
              ))}
            </div>
          </div>
          <div>
            <h3 className="text-xs font-bold uppercase text-zinc-500 mb-2">Calidad visual</h3>
            <div className="grid grid-cols-3 gap-2">
              {(["high", "balanced", "light"] as Quality[]).map(q => (
                <button key={q} onClick={() => onQuality(q)}
                  className={`py-2.5 rounded-lg border text-xs font-bold transition touch-manipulation ${quality === q ? "bg-gradient-to-br from-violet-600 to-fuchsia-600 border-transparent text-white shadow-[0_0_14px_rgba(139,92,246,.4)]" : "bg-white dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-violet-400"}`}>
                  {QUALITY_LABEL[q]}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] text-zinc-500">Alta añade luces en movimiento; Equilibrada las deja fijas; Ligera usa superficies planas. Ninguna usa desenfoque en vivo.</p>
          </div>
          <button onClick={() => onLite(!lite)} className={toggleCls(lite)}>
            <span className={`shrink-0 w-9 h-9 rounded-lg flex items-center justify-center ${lite ? "text-white bg-gradient-to-br from-cyan-500 to-violet-600" : "text-zinc-400 bg-zinc-100 dark:bg-zinc-900"}`}><BoltIcon size={16} /></span>
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-bold">Modo ligero {lite ? "· activado" : ""}</span>
              <span className="block text-[11px] text-zinc-500">Oculta la fila de notación y los destellos. Cuadrícula, audio y score intactos.</span>
            </span>
            <span className={switchCls(lite)}><span className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${lite ? "translate-x-5" : ""}`} /></span>
          </button>
          <button onClick={() => onAutoTune(!autoTune)} className={toggleCls(autoTune)}>
            <span className={`shrink-0 w-9 h-9 rounded-lg flex items-center justify-center ${autoTune ? "text-white bg-gradient-to-br from-emerald-500 to-cyan-600" : "text-zinc-400 bg-zinc-100 dark:bg-zinc-900"}`}><GaugeIcon size={16} /></span>
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-bold">Auto-ajuste {autoTune ? "· activado" : ""}</span>
              <span className="block text-[11px] text-zinc-500">Solo con saturación real: baja calidad y luego activa modo ligero. Nunca borra pistas.</span>
            </span>
            <span className={switchCls(autoTune)}><span className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${autoTune ? "translate-x-5" : ""}`} /></span>
          </button>
        </div>
        <div className="p-4 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 flex gap-3">
          <button onClick={perf.recalibrate} className="flex-1 py-2.5 rounded-lg text-sm font-bold bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 transition touch-manipulation">Recalibrar</button>
          <button onClick={onClose} className="flex-1 py-2.5 rounded-lg text-sm font-bold bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:brightness-110 text-white transition shadow-[0_0_18px_rgba(139,92,246,.4)] touch-manipulation">Entendido</button>
        </div>
      </div>
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════════════
// BARRA DE TRANSPORTE · componente aislado y memoizado
// ═══════════════════════════════════════════════════════════════════════════
interface TransportProps {
  clock: NexusClock; isPlaying: boolean; onTogglePlay: () => void; onStop: () => void;
  countIn: boolean; onCountIn: () => void; metronomeOn: boolean; onMetronome: () => void;
  metroVolume: number; onMetroVolume: (v: number) => void; masterMute: boolean; onMasterMute: () => void;
  loopEnabled: boolean; loopStart: number; loopEnd: number; onToggleLoop: () => void;
  lite: boolean; onToggleLite: () => void; canUndo: boolean; onUndo: () => void;
  bpm: number; onBpm: (v: number) => void;
}
const TransportBar = memo(function TransportBar(p: TransportProps & { compact?: boolean }) {
  const compact = p.compact;
  return (
    <>
      <button onClick={p.onTogglePlay} title={p.isPlaying ? "Pausar" : "Reproducir"} className={`${compact ? "h-9 w-9" : "h-10 w-10"} flex items-center justify-center rounded-full transition touch-manipulation text-white ${p.isPlaying ? "bg-gradient-to-br from-amber-400 to-orange-500" : "bg-gradient-to-br from-violet-600 to-fuchsia-600"}`}>
        {p.isPlaying ? <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h4v14H6zM14 5h4v14h-4z" /></svg> : <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>}
      </button>
      <button onClick={p.onStop} title="Detener" className={`${compact ? "h-9 w-9" : "h-10 w-10"} flex items-center justify-center rounded-full bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 transition touch-manipulation`}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2" /></svg>
      </button>
      <button onClick={p.onCountIn} title="Conteo previo de un compás" className={`${compact ? "h-9 w-9" : "h-10 w-10"} flex items-center justify-center rounded-full transition touch-manipulation ${p.countIn ? "bg-gradient-to-br from-cyan-500 to-sky-600 text-white" : "bg-zinc-200 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"}`}><CountInIcon size={16} /></button>
      <button onClick={p.onMetronome} title="Metrónomo (acento en el 1er tiempo)" className={`${compact ? "h-9 w-9" : "h-10 w-10"} flex items-center justify-center rounded-full transition touch-manipulation ${p.metronomeOn ? "bg-gradient-to-br from-violet-600 to-fuchsia-600 text-white" : "bg-zinc-200 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"}`}><MetronomeIcon size={16} /></button>
      {(p.metronomeOn || p.countIn) && (
        <div className="flex items-center gap-1.5 px-2 py-1 rounded-full bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700" title="Volumen del metrónomo y del conteo">
          <input type="range" min={-40} max={12} step={1} value={p.metroVolume} onChange={(e) => p.onMetroVolume(Number(e.target.value))} className="w-20 sm:w-28 accent-fuchsia-500 cursor-pointer" />
          <span className="text-[9px] font-mono font-bold w-8 text-center text-zinc-500 dark:text-zinc-400">{p.metroVolume > 0 ? "+" : ""}{p.metroVolume}dB</span>
        </div>
      )}
      <button onClick={p.onMasterMute} title={p.masterMute ? "Activar audio" : "Silenciar todo"} className={`${compact ? "h-9 w-9" : "h-10 w-10"} flex items-center justify-center rounded-full transition touch-manipulation ${p.masterMute ? "bg-gradient-to-br from-rose-500 to-red-600 text-white" : "bg-zinc-200 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"}`}><SpeakerIcon muted={p.masterMute} size={16} /></button>
      <button onClick={p.onToggleLoop} title="Repetir (por defecto: todo lo creado)" className={`${compact ? "h-9" : "h-10"} px-2.5 flex items-center gap-1 rounded-full text-xs font-bold transition touch-manipulation ${p.loopEnabled ? "bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white" : "bg-zinc-200 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"}`}>⟲ {p.loopEnabled ? `${p.loopStart}–${p.loopEnd}` : "Loop"}</button>
      <button onClick={p.onToggleLite} title={p.lite ? "Modo ligero activado" : "Modo ligero: ocultar notación y destellos"} className={`${compact ? "h-9" : "h-10"} px-2.5 flex items-center gap-1 rounded-full text-xs font-bold transition touch-manipulation ${p.lite ? "bg-gradient-to-r from-cyan-500 to-violet-600 text-white shadow-[0_0_14px_rgba(34,211,238,.4)]" : "bg-zinc-200 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"}`}><BoltIcon size={14} /> <span className="hidden sm:inline">Ligero</span></button>
      <button onClick={p.onUndo} disabled={!p.canUndo} title="Deshacer (Ctrl/Cmd+Z)" className={`${compact ? "h-9" : "h-10"} px-2.5 flex items-center gap-1 rounded-full text-xs font-bold transition touch-manipulation ${p.canUndo ? "bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 hover:bg-zinc-300" : "bg-zinc-100 text-zinc-300 dark:bg-zinc-900 dark:text-zinc-600 cursor-not-allowed"}`}>↩ Deshacer</button>
      <div className="flex items-center gap-1.5">
        <span className="text-[10px] sm:text-xs font-bold uppercase text-zinc-500">Tempo</span>
        <input type="number" min={30} max={260} value={p.bpm} onChange={(e) => p.onBpm(Math.max(30, Math.min(260, Number(e.target.value) || 90)))} className="w-14 bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2 py-1 text-center font-mono font-bold text-sm focus:ring-2 focus:ring-violet-500 outline-none" />
        <input type="range" min={30} max={260} value={p.bpm} onChange={(e) => p.onBpm(Number(e.target.value))} className="w-20 sm:w-28 accent-violet-500 cursor-pointer" title="Tempo" />
      </div>
      <TransportReadout clock={p.clock} compact={compact} />
    </>
  );
});

// ═══════════════════════════════════════════════════════════════════════════
// PANEL DE CUADRÍCULA · estado de ventana/scroll/controles 100% local
//   Virtualización horizontal (pasos) y vertical (pistas). El scroll no
//   sale de este componente: la página entera no se re-renderiza al scrollear.
// ═══════════════════════════════════════════════════════════════════════════
interface GridPanelProps {
  renderer: PlaybackRenderer;
  tracks: Track[]; notations: NotationElement[][]; hitCounts: number[]; anySolo: boolean;
  meter: Meter; effFigure: Figure; totalSteps: number; measures: number;
  view: ReadingView; figureFocus: Figure | null; lite: boolean;
  loopEnabled: boolean; loopStart: number; loopEnd: number;
  onLoopChange: (start: number, end: number, enabled: boolean, anchor?: number) => void;
  stepToggleFor: (id: string) => (i: number) => void;
  notationEditFor: (id: string) => (el: NotationElement, stepIdx?: number) => void;
  toggleFlag: (id: string, key: "muted" | "solo") => void;
  updateTrack: (id: string, updates: Partial<Track>) => void;
  removeTrack: (id: string) => void;
  onOpenPart: (id: string) => void;
  onAddTrack: () => void; onClearPatterns: () => void; onShowPerf: () => void; onToggleLite: () => void;
  maxTracks: number; perfReady: boolean;
  gridStatsRef: React.MutableRefObject<{ visibleSteps: number }>;
}
const GridPanel = memo(function GridPanel(p: GridPanelProps) {
  const { renderer, tracks, notations, hitCounts, anySolo, meter, effFigure, totalSteps, measures, view, figureFocus, lite } = p;
  const [controlsVisible, setControlsVisible] = useState(true);
  const [win, setWin] = useState({ start: 0, count: 64 });
  const [trackWin, setTrackWin] = useState({ start: 0, count: 12 });
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const leftColRef = useRef<HTMLDivElement>(null);
  const leftScrollRef = useRef<HTMLDivElement>(null);
  const laneRef = useRef<HTMLDivElement>(null);
  const loopDragRef = useRef<{ mode: "new" | "start" | "end"; anchor: number } | null>(null);
  const notationH = Math.round(NOTATION_H_BASE * view.scale);
  const rowH = notationH + STEP_H;
  const headerH = LANE_H + HEAD_H;
  const isAudible = useCallback((t: Track) => (anySolo ? t.solo : !t.muted), [anySolo]);
  useEffect(() => { if (typeof window !== "undefined" && window.innerWidth < 640) setControlsVisible(false); }, []);
  // ── Recalcular ventanas bajo demanda (scroll/resize), nunca por frame ──
  const recompute = useCallback(() => {
    const cont = scrollContainerRef.current; if (!cont) return;
    const vw = cont.clientWidth || 900;
    renderer.viewportPx = vw;
    const need = Math.ceil(vw / CELL) + WIN_OVERSCAN * 2;
    const count = Math.min(totalSteps, Math.max(WIN_BLOCK * 2, Math.ceil(need / WIN_BLOCK) * WIN_BLOCK));
    const rawStart = Math.floor((cont.scrollLeft / CELL - WIN_OVERSCAN) / WIN_BLOCK) * WIN_BLOCK;
    const start = clamp(rawStart, 0, Math.max(0, totalSteps - count));
    setWin(w => (w.start === start && w.count === count ? w : { start, count }));
    const n = tracks.length;
    const tCount = Math.min(n, Math.max(4, Math.ceil((cont.clientHeight || 600) / rowH) + TRACK_OVERSCAN * 2));
    const tRaw = Math.floor(Math.max(0, cont.scrollTop - headerH) / rowH) - TRACK_OVERSCAN;
    const tStart = clamp(tRaw, 0, Math.max(0, n - tCount));
    setTrackWin(w => (w.start === tStart && w.count === tCount ? w : { start: tStart, count: tCount }));
  }, [totalSteps, tracks.length, rowH, headerH, renderer]);
  const recomputeRef = useRef(recompute); recomputeRef.current = recompute;
  useEffect(() => { recompute(); }, [recompute]);
  useEffect(() => {
    const cont = scrollContainerRef.current; if (!cont) return;
    let pending = 0;
    const onScroll = () => {
      if (pending) return;
      pending = requestAnimationFrame(() => { pending = 0; recomputeRef.current(); });
    };
    cont.addEventListener("scroll", onScroll, { passive: true });
    const ro = new ResizeObserver(onScroll);
    ro.observe(cont);
    const mark = () => { renderer.userScrolledAt = Date.now(); };
    cont.addEventListener("wheel", mark, { passive: true });
    cont.addEventListener("touchmove", mark, { passive: true });
    cont.addEventListener("pointerdown", mark);
    return () => { cont.removeEventListener("scroll", onScroll); ro.disconnect(); cont.removeEventListener("wheel", mark); cont.removeEventListener("touchmove", mark); cont.removeEventListener("pointerdown", mark); if (pending) cancelAnimationFrame(pending); };
  }, [renderer]);
  // ── Al cambiar la rejilla: volver al inicio (igual que antes) ──
  useEffect(() => {
    const cont = scrollContainerRef.current;
    if (cont) cont.scrollLeft = 0;
    renderer.clearHighlights();
    recomputeRef.current();
  }, [meter.measureSteps, meter.beatSteps, meter.groups, measures, renderer]);
  // ── Rueda sobre la columna izquierda → scroll de la cuadrícula ──
  useEffect(() => {
    const left = leftColRef.current; const cont = scrollContainerRef.current;
    if (!left || !cont) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      cont.scrollTop += e.deltaY;
      cont.scrollLeft += e.deltaX;
      renderer.userScrolledAt = Date.now();
    };
    left.addEventListener("wheel", onWheel, { passive: false });
    return () => left.removeEventListener("wheel", onWheel);
  }, [renderer]);
  useEffect(() => { p.gridStatsRef.current.visibleSteps = Math.min(win.count, totalSteps); }, [win.count, totalSteps, p.gridStatsRef]);
  const winStart = clamp(win.start, 0, Math.max(0, totalSteps - 1));
  const winEnd = Math.min(totalSteps, winStart + win.count);
  const leadPx = winStart * CELL;
  const tailPx = Math.max(0, (totalSteps - winEnd) * CELL);
  const tStart = clamp(trackWin.start, 0, Math.max(0, tracks.length - 1));
  const tEnd = Math.min(tracks.length, tStart + trackWin.count);
  const leadTPx = tStart * rowH;
  const tailTPx = Math.max(0, (tracks.length - tEnd) * rowH);
  const loopLeft = (p.loopStart - 1) * meter.measureSteps * CELL;
  const loopWidth = (p.loopEnd - p.loopStart + 1) * meter.measureSteps * CELL;
  const measureAt = (clientX: number) => { const el = laneRef.current; if (!el) return 1; const rect = el.getBoundingClientRect(); const m = Math.floor((clientX - rect.left) / (meter.measureSteps * CELL)) + 1; return Math.max(1, Math.min(measures, m)); };
  const onLaneDown = (e: React.PointerEvent) => { const m = measureAt(e.clientX); loopDragRef.current = { mode: "new", anchor: m }; laneRef.current?.setPointerCapture(e.pointerId); p.onLoopChange(m, m, true, m); };
  const onLaneMove = (e: React.PointerEvent) => { const d = loopDragRef.current; if (!d) return; const m = measureAt(e.clientX); if (d.mode === "new") p.onLoopChange(Math.min(d.anchor, m), Math.max(d.anchor, m), true); else if (d.mode === "start") p.onLoopChange(Math.min(m, p.loopEnd), p.loopEnd, true); else p.onLoopChange(p.loopStart, Math.max(m, p.loopStart), true); };
  const onLaneUp = () => { loopDragRef.current = null; };
  const onHandleDown = (mode: "start" | "end") => (e: React.PointerEvent) => { e.stopPropagation(); loopDragRef.current = { mode, anchor: 0 }; laneRef.current?.setPointerCapture(e.pointerId); };
  const overBudget = tracks.length > p.maxTracks;
  return (
    <div className="bg-white/95 dark:bg-zinc-900/95 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_8px_40px_-12px_rgba(88,28,135,.35)] overflow-hidden">
      <div className="flex items-stretch">
        <div ref={leftColRef} className={`shrink-0 border-r-2 border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 transition-[width] duration-200 flex flex-col ${controlsVisible ? "w-44 sm:w-64 xl:w-72" : "w-10"}`} style={{ maxHeight: GRID_MAX_H }}>
          <div ref={el => { renderer.leftHeadEl = el; }} className="shrink-0 relative z-10">
            <div className={`flex items-center border-b border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900 ${controlsVisible ? "px-2 gap-1.5" : "justify-center"}`} style={{ height: LANE_H }}>
              <button onClick={() => p.onLoopChange(p.loopStart, p.loopEnd, !p.loopEnabled, 1)} title="Repetir" className={`text-[11px] font-bold px-1.5 rounded transition touch-manipulation ${p.loopEnabled ? "bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white" : "bg-zinc-200 dark:bg-zinc-800 text-zinc-500 hover:text-violet-600"}`}>⟲</button>
              {controlsVisible && (p.loopEnabled ? (<><span className="text-[10px] font-mono font-bold text-violet-600 dark:text-violet-300">{p.loopStart}–{p.loopEnd}</span><button onClick={() => p.onLoopChange(p.loopStart, p.loopEnd, false)} className="ml-auto text-zinc-400 hover:text-rose-500 text-sm leading-none px-1 touch-manipulation" title="Quitar loop">×</button></>) : (<span className="text-[9px] uppercase tracking-wider text-zinc-400 truncate">Loop: arrastra →</span>))}
            </div>
            <div className={`flex items-end border-b-2 border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 ${controlsVisible ? "p-2 sm:p-3 justify-between" : "justify-center pb-2"}`} style={{ height: HEAD_H }}>
              {controlsVisible && <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-zinc-500">Pista / Controles</span>}
              <button onClick={() => setControlsVisible(v => !v)} title={controlsVisible ? "Ocultar controles" : "Mostrar controles"} className="p-1 text-zinc-400 hover:text-violet-600 hover:bg-violet-50 dark:hover:bg-violet-900/20 rounded transition touch-manipulation">{controlsVisible ? <ChevronLeft /> : <ChevronRight />}</button>
            </div>
          </div>
          <div ref={el => { renderer.leftScrollEl = el; leftScrollRef.current = el; }} className="flex-1 min-h-0 overflow-hidden">
            <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {tracks.length === 0 && <div className={`text-center text-zinc-500 text-sm ${controlsVisible ? "p-6" : "p-2 text-xs"}`}>{controlsVisible ? "No hay pistas" : "–"}</div>}
              {leadTPx > 0 && <div style={{ height: leadTPx }} />}
              {tracks.slice(tStart, tEnd).map((track) => controlsVisible ? (
                <div key={track.id} className={`relative p-2 sm:p-3 flex flex-col justify-center gap-1.5 sm:gap-2 ${!isAudible(track) ? "opacity-40" : ""}`} style={{ height: rowH }}>
                  <div className="flex items-center gap-1.5">
                    <select value={track.type} onChange={(e) => p.updateTrack(track.id, { type: e.target.value as InstrumentType })} className="flex-1 min-w-0 bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-lg px-1.5 sm:px-2 py-1.5 text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-violet-500">
                      {Object.entries(INSTRUMENTS).map(([key, data]) => <option key={key} value={key}>{data.emoji} {data.label}</option>)}
                    </select>
                    <button onClick={() => p.onOpenPart(track.id)} className="shrink-0 p-1.5 text-zinc-400 hover:text-violet-600 hover:bg-violet-50 dark:hover:bg-violet-900/20 rounded transition touch-manipulation" title="Abrir la parte"><EyeIcon /></button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <MSButtons track={track} onFlag={p.toggleFlag} />
                    <input type="range" min="-20" max="6" value={track.volume} onChange={(e) => p.updateTrack(track.id, { volume: Number(e.target.value) })} className="flex-1 min-w-0 h-1.5 bg-zinc-300 dark:bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-fuchsia-500" />
                    <button onClick={() => p.removeTrack(track.id)} className="shrink-0 p-1.5 text-zinc-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/20 rounded transition touch-manipulation" title="Eliminar"><TrashIcon /></button>
                  </div>
                  <div ref={el => renderer.registerLaneFlash(track.id, el)} className="absolute inset-0 bg-fuchsia-500/20 pointer-events-none" style={{ opacity: 0 }} />
                </div>
              ) : (
                <div key={track.id} className={`relative flex flex-col items-center justify-center gap-1.5 ${!isAudible(track) ? "opacity-40" : ""}`} style={{ height: rowH }}>
                  <button onClick={() => p.onOpenPart(track.id)} title={`${track.label} — abrir parte`} className="text-xl leading-none touch-manipulation hover:scale-110 transition-transform">{track.emoji}</button>
                  <MSButtons track={track} size="sm" onFlag={p.toggleFlag} />
                  <div ref={el => renderer.registerLaneFlash(track.id, el)} className="absolute inset-0 bg-fuchsia-500/20 pointer-events-none" style={{ opacity: 0 }} />
                </div>
              ))}
              {tailTPx > 0 && <div style={{ height: tailTPx }} />}
            </div>
            <div style={{ height: 14 }} />
          </div>
        </div>
        <div className="flex-1 overflow-auto overscroll-contain nx-scroll" ref={el => { renderer.scrollEl = el; scrollContainerRef.current = el; }} style={{ maxHeight: GRID_MAX_H }}>
          <div className="relative min-w-max" style={{ width: totalSteps * CELL }}>
            <div ref={el => { renderer.gridHeadEl = el; }} className="sticky top-0 z-40">
              <div ref={laneRef} onPointerDown={onLaneDown} onPointerMove={onLaneMove} onPointerUp={onLaneUp} onPointerCancel={onLaneUp} className="relative bg-zinc-100 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 cursor-pointer touch-none select-none" style={{ width: totalSteps * CELL, height: LANE_H }} title="Arrastra para elegir la zona que se repetirá">
                {Array.from({ length: measures }).map((_, i) => (<div key={i} className="absolute top-0 bottom-0 border-l border-zinc-300/60 dark:border-zinc-700/60 pointer-events-none" style={{ left: i * meter.measureSteps * CELL }} />))}
                {!p.loopEnabled && (<span className="absolute inset-0 flex items-center justify-center text-[10px] uppercase tracking-wider text-zinc-400 pointer-events-none">⟲ Arrastra aquí para repetir una zona</span>)}
                {p.loopEnabled && (
                  <div className="absolute top-0.5 bottom-0.5 rounded bg-gradient-to-r from-violet-500/35 to-fuchsia-500/35 border-x-2 border-violet-500" style={{ left: loopLeft, width: loopWidth }}>
                    <span className="absolute inset-0 flex items-center justify-center text-[10px] font-bold text-violet-700 dark:text-violet-200 pointer-events-none">⟲ {p.loopStart}–{p.loopEnd}</span>
                    <div onPointerDown={onHandleDown("start")} className="absolute left-0 top-0 bottom-0 w-4 -ml-1.5 cursor-col-resize flex items-center justify-center touch-none" title="Mover el inicio"><div className="w-1.5 h-4 rounded-full bg-violet-600" /></div>
                    <div onPointerDown={onHandleDown("end")} className="absolute right-0 top-0 bottom-0 w-4 -mr-1.5 cursor-col-resize flex items-center justify-center touch-none" title="Mover el final"><div className="w-1.5 h-4 rounded-full bg-fuchsia-600" /></div>
                  </div>
                )}
              </div>
              <div className="flex bg-zinc-50 dark:bg-zinc-950 border-b-2 border-zinc-300 dark:border-zinc-700" style={{ height: HEAD_H }}>
                {leadPx > 0 && <div style={{ width: leadPx, minWidth: leadPx }} className="shrink-0" />}
                {Array.from({ length: Math.max(0, winEnd - winStart) }).map((_, k) => {
                  const i = winStart + k;
                  return <HeaderCell key={i} i={i} meter={meter} effFigure={effFigure} zebraOn={view.zebra} colorsOn={view.colors} />;
                })}
                {tailPx > 0 && <div style={{ width: tailPx, minWidth: tailPx }} className="shrink-0" />}
              </div>
            </div>
            <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {leadTPx > 0 && <div style={{ height: leadTPx }} />}
              {tracks.slice(tStart, tEnd).map((track, k) => {
                const tIdx = tStart + k;
                const notation = notations[tIdx] ?? [];
                const density = Math.round(((hitCounts[tIdx] ?? 0) / Math.max(1, totalSteps)) * 100);
                return (
                  <div key={track.id} className={`relative ${!isAudible(track) ? "opacity-40" : ""}`} style={{ height: rowH }}>
                    {lite ? (
                      <div className="flex items-center gap-3 px-3 bg-zinc-50 dark:bg-zinc-950" style={{ height: notationH, width: Math.min(totalSteps * CELL, 620) }}>
                        <span className="text-lg leading-none">{track.emoji}</span>
                        <span className="text-[11px] font-bold text-zinc-600 dark:text-zinc-300 whitespace-nowrap">{hitCounts[tIdx] ?? 0} golpes</span>
                        <span className="w-28 h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden shrink-0">
                          <span className="block h-full rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-500" style={{ width: `${Math.max(2, density)}%` }} />
                        </span>
                        <span className="text-[10px] uppercase tracking-wider text-zinc-400 truncate">⚡ Notación oculta</span>
                      </div>
                    ) : (
                      <div className="relative" style={{ height: notationH }}>
                        <NotationRow notation={notation} meter={meter} effFigure={effFigure} start={winStart} end={winEnd} onEdit={p.notationEditFor(track.id)} view={view} focus={figureFocus} cuts={track.cuts} />
                        <div ref={el => renderer.registerRowHl(track.id, el)}
                          className="absolute left-0 top-0 h-full pointer-events-none rounded-[3px]"
                          style={{ opacity: 0, width: CELL, background: "rgba(245,158,11,.32)", boxShadow: "0 0 0 2px #f59e0b, 0 0 20px rgba(245,158,11,.7)" }} />
                      </div>
                    )}
                    <div className="flex border-t border-zinc-200 dark:border-zinc-800" style={{ height: STEP_H }}>
                      {leadPx > 0 && <div style={{ width: leadPx, minWidth: leadPx }} className="shrink-0" />}
                      {Array.from({ length: Math.max(0, winEnd - winStart) }).map((_, kk) => {
                        const i = winStart + kk;
                        return <StepCell key={i} i={i} active={!!track.steps[i]} measureStart={i % meter.measureSteps === 0} beatStart={i % meter.beatSteps === 0} parity={Math.floor(i / meter.measureSteps) % 2 === 1} zebraOn={view.zebra} onToggle={p.stepToggleFor(track.id)} />;
                      })}
                      {tailPx > 0 && <div style={{ width: tailPx, minWidth: tailPx }} className="shrink-0" />}
                    </div>
                    <div ref={el => renderer.registerRowFlash(track.id, el)} className="absolute inset-0 bg-fuchsia-500/15 pointer-events-none z-20" style={{ opacity: 0 }} />
                  </div>
                );
              })}
              {tailTPx > 0 && <div style={{ height: tailTPx }} />}
            </div>
            {p.loopEnabled && (<div className="absolute bottom-0 pointer-events-none border-x-2 border-violet-500/40 bg-violet-500/5" style={{ left: loopLeft, width: loopWidth, top: LANE_H }} />)}
            <div ref={el => { renderer.gridPlayEl = el; }} className="absolute pointer-events-none z-30" style={{ left: 0, top: LANE_H, bottom: 0, width: CELL, opacity: 0, willChange: "transform" }}>
              <div className="absolute inset-0 bg-amber-400/15 border-x border-amber-400/50" />
              <div className="absolute left-1/2 top-0 bottom-0 w-[2px] -ml-[1px] bg-amber-500" style={{ boxShadow: "0 0 10px rgba(245,158,11,.9)" }} />
              <span ref={el => { renderer.gridPlayLabelEl = el; }} className="absolute top-1 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded-md bg-amber-500 text-white text-[11px] font-black font-mono leading-none shadow-[0_2px_10px_rgba(245,158,11,.7)]">1</span>
            </div>
          </div>
        </div>
      </div>
      <div className="p-3 sm:p-4 bg-zinc-50 dark:bg-zinc-950 border-t border-zinc-200 dark:border-zinc-800 flex flex-wrap gap-3 justify-between items-center">
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={p.onAddTrack} className="inline-flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:brightness-110 text-white text-sm font-bold rounded-lg transition shadow-[0_0_18px_rgba(139,92,246,.4)] touch-manipulation">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>Agregar Pista
          </button>
          {p.perfReady && (
            <button onClick={p.onShowPerf} title="Límite calculado con el coste de dibujo medido"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition touch-manipulation ${tracks.length >= p.maxTracks ? STATUS_STYLE.tight.chip : STATUS_STYLE.ok.chip}`}>
              <GaugeIcon size={13} /><span className="font-mono">{tracks.length} / {p.maxTracks}</span> pistas
            </button>
          )}
          {overBudget && (
            <span className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-rose-500/10 text-rose-600 dark:text-rose-300 border border-rose-500/30">
              Por encima del límite seguro
              {!lite && <button onClick={p.onToggleLite} className="underline underline-offset-2 font-bold touch-manipulation">Activar modo ligero</button>}
            </span>
          )}
        </div>
        <button onClick={p.onClearPatterns} className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-zinc-600 hover:text-rose-600 hover:bg-rose-50 dark:text-zinc-400 dark:hover:text-rose-400 dark:hover:bg-rose-900/20 rounded-lg transition touch-manipulation">🗑️ Limpiar patrones</button>
      </div>
    </div>
  );
});

// ═══════════════════════════════════════════════════════════════════════════
// MODAL: CREAR PATRÓN · ajustes de aleatoriedad 100% locales
// ═══════════════════════════════════════════════════════════════════════════
interface RandomSettings { density: number; minFigure: Figure; activeInstruments: InstrumentType[]; }
interface CreateModalProps {
  tracks: Track[]; meter: Meter; effIdx: number; effFigure: Figure; tuplet: number;
  timeSig: { beats: number; division: number }; setTimeSig: React.Dispatch<React.SetStateAction<{ beats: number; division: number }>>;
  baseFigure: Figure; setBaseFigure: (f: Figure) => void;
  measures: number; setMeasures: (n: number) => void;
  setTuplet: (n: number) => void;
  swing: number; setSwing: (n: number) => void; swingLevel: SwingLevel; setSwingLevel: (l: SwingLevel) => void;
  totalSteps: number; stepsPerSecond: number; maxTracks: number; freeSlots: number; perfReady: boolean; capacitySource: string;
  onApply: (s: RandomSettings) => void; onClose: () => void;
}
const CreateModal = memo(function CreateModal(p: CreateModalProps) {
  const [settings, setSettings] = useState<RandomSettings>(() => ({ density: 35, minFigure: "whole", activeInstruments: Array.from(new Set(p.tracks.map(t => t.type))) }));
  const { meter, effIdx, tuplet, timeSig } = p;
  const swingOk = swingAvailable(meter, p.swingLevel);
  const binEffIdx = Math.max(FIGURE_ORDER.indexOf(p.baseFigure), Math.round(Math.log2(timeSig.division)));
  const missingTracks = settings.activeInstruments.filter(ty => !p.tracks.some(t => t.type === ty));
  const toggleInstrument = (key: InstrumentType) => setSettings(s => ({ ...s, activeInstruments: s.activeInstruments.includes(key) ? s.activeInstruments.filter(i => i !== key) : [...s.activeInstruments, key] }));
  const selectCls = "bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2 py-1.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-violet-500";
  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-end sm:items-center justify-center sm:p-4" onClick={(e) => { if (e.target === e.currentTarget) p.onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label="Crear patrón" className="bg-white dark:bg-zinc-900 w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto nx-scroll rounded-t-2xl sm:rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-2xl">
        <div className="flex items-center justify-between p-4 border-b border-zinc-200 dark:border-zinc-800 bg-gradient-to-r from-violet-600/10 to-fuchsia-600/10">
          <div><h2 className="text-lg font-black flex items-center gap-2">🎲 Crear patrón</h2><p className="text-xs text-zinc-500">Ajusta la cuadrícula, el pulso y el groove</p></div>
          <button onClick={p.onClose} className="p-2 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 rounded-full transition touch-manipulation" title="Cerrar (Esc)"><CloseIcon /></button>
        </div>
        <div className="p-4 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-xl bg-zinc-100/80 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800">
            <div>
              <label className="block text-xs font-bold uppercase text-zinc-500 mb-1.5">Compás</label>
              <div className="flex items-center gap-1">
                <select value={timeSig.beats} onChange={(e) => p.setTimeSig(prev => ({ ...prev, beats: Number(e.target.value) }))} className={`${selectCls} flex-1 font-mono font-bold`}>{Array.from({ length: 12 }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n}</option>)}</select>
                <span className="text-zinc-400 font-bold">/</span>
                <select value={timeSig.division} onChange={(e) => p.setTimeSig(prev => ({ ...prev, division: Number(e.target.value) }))} className={`${selectCls} flex-1 font-mono font-bold`}>{[1, 2, 4, 8, 16, 32].map(n => <option key={n} value={n}>{n}</option>)}</select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-zinc-500 mb-1.5">Subdivisión {tuplet > 1 && "(fijada por el grupo)"}</label>
              <select value={p.baseFigure} disabled={tuplet > 1} onChange={(e) => p.setBaseFigure(e.target.value as Figure)} className={`${selectCls} w-full disabled:opacity-40`}>
                <option value="quarter">Negra (1/4)</option><option value="eighth">Corchea (1/8)</option><option value="sixteenth">Semicorchea (1/16)</option><option value="thirtysecond">Fusa (1/32)</option><option value="sixtyfourth">Semifusa (1/64)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-zinc-500 mb-1.5">Compases</label>
              <select value={p.measures} onChange={(e) => p.setMeasures(Number(e.target.value))} className={`${selectCls} w-full`}>{[1, 2, 4, 8, 16].map(n => <option key={n} value={n}>{n}</option>)}</select>
            </div>
            <p className="sm:col-span-3 text-[11px] text-zinc-500">1 paso = <strong className="text-violet-600 dark:text-violet-300">{FIGURE_NAMES[p.effFigure]}{tuplet > 1 ? ` de ${TUPLET_NAMES[tuplet]}` : ""}</strong> · {p.totalSteps} pasos en {p.measures} {compasesWord(p.measures)} · {p.stepsPerSecond.toFixed(1)} pasos/s.</p>
            {p.perfReady && (
              <p className="sm:col-span-3 text-[11px] flex items-center gap-1.5 text-zinc-500">
                <GaugeIcon size={13} />
                <span>Este equipo admite <strong className="text-cyan-600 dark:text-cyan-300">{p.maxTracks} pistas</strong> · huecos libres: <strong>{p.freeSlots}</strong> · fuente: {p.capacitySource}.</span>
              </p>
            )}
          </div>
          <div className="p-3 rounded-xl bg-zinc-100/80 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold uppercase text-zinc-500 mb-1.5">División del pulso</label>
                <select value={tuplet} onChange={(e) => p.setTuplet(Number(e.target.value))} className={`${selectCls} w-full`}>
                  {(meter.compound ? COMPOUND_TUPLETS : SIMPLE_TUPLETS).map(k => (
                    <option key={k} value={k}>{k === 1 ? "Recto (binario)" : `${TUPLET_NAMES[k][0].toUpperCase()}${TUPLET_NAMES[k].slice(1)} · ${k}:${tupletNormal(k, meter.compound)}`}</option>
                  ))}
                </select>
                <p className="mt-1 text-[10px] text-zinc-400">{meter.compound ? "En compás compuesto: duillo (2:3) y cuatrillo (4:3)." : "3:2 · 5:4 · 6:4 · 7:4 · 9:8 — k notas en el tiempo de las rectas."}</p>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-zinc-500 mb-1.5">Swing <span className="font-mono text-fuchsia-600 dark:text-fuchsia-400">{p.swing > 50 && swingOk ? `${p.swing}%` : "recto"}</span></label>
                <input type="range" min={50} max={75} step={1} value={p.swing} disabled={!swingOk} onChange={(e) => p.setSwing(Number(e.target.value))} className="w-full accent-fuchsia-500 disabled:opacity-40" />
                <div className="flex items-center gap-2 mt-1">
                  <select value={p.swingLevel} disabled={!swingOk} onChange={(e) => p.setSwingLevel(e.target.value as SwingLevel)} className={`${selectCls} text-xs disabled:opacity-40`}>
                    <option value="8n">Corcheas</option>
                    <option value="16n" disabled={binEffIdx < 4}>Semicorcheas</option>
                  </select>
                  <span className="text-[10px] text-zinc-400">{swingOk ? "50% = recto · 66% ≈ shuffle" : tuplet > 1 ? "No aplica con grupo irregular" : "No compatible con este compás"}</span>
                </div>
              </div>
            </div>
            <p className="text-[11px] text-zinc-500">El <strong>grupo irregular</strong> cambia la rejilla y se escribe con corchete y número (tresillo, quintillo…). El <strong>swing</strong> solo cambia cómo suena: la partitura se escribe recta y se exporta con la indicación «Swing». Shuffle clásico = tresillo con golpes en el paso 1 y el 3 de cada pulso.</p>
          </div>
          <div>
            <div className="flex items-center justify-between mb-2"><label className="text-xs font-bold uppercase text-zinc-500">Densidad</label><span className="text-sm font-mono font-bold text-fuchsia-600 dark:text-fuchsia-400">{settings.density}%</span></div>
            <input type="range" min="5" max="95" value={settings.density} onChange={(e) => setSettings(s => ({ ...s, density: Number(e.target.value) }))} className="w-full accent-fuchsia-500" />
            <div className="flex justify-between text-[10px] text-zinc-400 mt-1"><span>Sutil · más silencios</span><span>Denso · más golpes</span></div>
          </div>
          <div className={tuplet > 1 ? "opacity-40 pointer-events-none" : ""}>
            <div className="flex items-center justify-between mb-2"><label className="text-xs font-bold uppercase text-zinc-500">Figura mínima {tuplet > 1 && "· la fija el grupo"}</label><span className="text-[10px] text-zinc-400">redonda → semifusa</span></div>
            <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
              {FIGURE_ORDER.map(f => (<button key={f} onClick={() => setSettings(s => ({ ...s, minFigure: f }))} className={`flex flex-col items-center gap-1 py-2 rounded-lg border text-[10px] sm:text-[11px] font-semibold capitalize transition touch-manipulation ${settings.minFigure === f ? "bg-gradient-to-br from-violet-600 to-fuchsia-600 border-transparent text-white shadow-[0_0_14px_rgba(139,92,246,.4)]" : "bg-white dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-violet-400"}`}><FigureIcon figure={f} size={20} color={settings.minFigure === f ? "white" : "currentColor"} />{FIGURE_NAMES[f]}</button>))}
            </div>
            {tuplet === 1 && FIGURE_ORDER.indexOf(settings.minFigure) > effIdx && (<p className="mt-2 text-[11px] text-amber-600 dark:text-amber-400">La cuadrícula se refinará a {FIGURE_NAMES[FIGURE_ORDER[Math.max(effIdx, FIGURE_ORDER.indexOf(settings.minFigure))]]}.</p>)}
          </div>
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-bold uppercase text-zinc-500">Instrumentos <span className="text-fuchsia-500">({settings.activeInstruments.length})</span></label>
              <div className="flex gap-2">
                <button onClick={() => setSettings(s => ({ ...s, activeInstruments: Object.keys(INSTRUMENTS) as InstrumentType[] }))} className="text-[11px] font-bold text-violet-600 dark:text-violet-300 hover:underline touch-manipulation">Todos</button>
                <button onClick={() => setSettings(s => ({ ...s, activeInstruments: [] }))} className="text-[11px] font-bold text-zinc-400 hover:underline touch-manipulation">Ninguno</button>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {Object.entries(INSTRUMENTS).map(([key, data]) => {
                const active = settings.activeInstruments.includes(key as InstrumentType);
                const hasTrack = p.tracks.some(t => t.type === key);
                return (
                  <button key={key} onClick={() => toggleInstrument(key as InstrumentType)} title={hasTrack ? "Ya existe una pista de este instrumento" : "Se creará una pista nueva"}
                    className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg border text-xs font-semibold transition touch-manipulation ${active ? "bg-violet-50 dark:bg-violet-900/30 border-violet-500 text-violet-700 dark:text-violet-200" : "bg-white dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400 hover:border-zinc-400"}`}>
                    <span>{data.emoji}</span><span className="truncate">{data.label}</span>
                    {hasTrack && <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 shrink-0" />}
                    {active && <span className="ml-auto text-fuchsia-500">✓</span>}
                  </button>
                );
              })}
            </div>
            <p className="mt-3 text-[11px] text-zinc-500">La zona de pistas quedará exactamente con los instrumentos marcados: se conservan sus ajustes, se crean los que faltan y se eliminan los demás (puedes deshacer).</p>
          </div>
        </div>
        <div className="p-4 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 space-y-3">
          <p className="text-[11px] text-zinc-500">{missingTracks.length > 0 ? `＋ Se crearán ${Math.min(missingTracks.length, p.freeSlots)} pista(s): ${missingTracks.slice(0, p.freeSlots).map(t => INSTRUMENTS[t].label).join(", ") || "ninguna"}.` : "Se regenerarán los patrones seleccionados."}</p>
          {missingTracks.length > p.freeSlots && <p className="text-[11px] text-amber-600 dark:text-amber-400">⚠ {missingTracks.length - p.freeSlots} instrumento(s) no caben en el límite seguro. Activa el modo ligero o reduce compases.</p>}
          <div className="flex gap-3">
            <button onClick={p.onClose} className="flex-1 py-2.5 rounded-lg text-sm font-bold bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 transition touch-manipulation">Cerrar</button>
            <button onClick={() => p.onApply(settings)} disabled={settings.activeInstruments.length === 0} className="flex-1 py-2.5 rounded-lg text-sm font-bold bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:brightness-110 text-white transition shadow-[0_0_18px_rgba(139,92,246,.4)] touch-manipulation disabled:opacity-40 disabled:cursor-not-allowed">✨ Aplicar</button>
          </div>
        </div>
      </div>
    </div>
  );
});

// ═══════════════════════════════════════════════════════════════════════════
// MODAL: GUÍA
// ═══════════════════════════════════════════════════════════════════════════
const HelpModal = memo(function HelpModal({ effIdx, effFigure, tuplet, onClose }: { effIdx: number; effFigure: Figure; tuplet: number; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-end sm:items-center justify-center sm:p-4" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label="Guía de valores y lectura" className="bg-white dark:bg-zinc-900 w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto nx-scroll rounded-t-2xl sm:rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-2xl">
        <div className="flex items-center justify-between p-4 border-b border-zinc-200 dark:border-zinc-800 bg-gradient-to-r from-cyan-500/10 to-violet-600/10">
          <div><h2 className="text-lg font-black flex items-center gap-2">📖 Valores y lectura</h2><p className="text-xs text-zinc-500">1 paso = {FIGURE_NAMES[effFigure]}{tuplet > 1 ? ` de ${TUPLET_NAMES[tuplet]}` : ""}</p></div>
          <button onClick={onClose} className="p-2 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 rounded-full transition touch-manipulation" title="Cerrar (Esc)"><CloseIcon /></button>
        </div>
        <div className="p-4 space-y-5">
          <div>
            <h3 className="text-xs font-bold uppercase text-zinc-500 mb-2">Figuras y silencios</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {FIGURE_ORDER.slice(0, effIdx + 1).map(f => (<div key={f} className="flex items-center gap-3 p-2 rounded-lg bg-zinc-100/70 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800"><FigureIcon figure={f} size={26} /><SilenceIcon figure={f} size={26} /><span className="text-sm capitalize font-semibold">{FIGURE_NAMES[f]}</span><span className="ml-auto font-mono text-sm font-bold text-violet-600 dark:text-violet-300">{figureSteps(f, false, effIdx)} pasos</span></div>))}
            </div>
          </div>
          <div>
            <h3 className="text-xs font-bold uppercase text-zinc-500 mb-2">Grupos irregulares · tresillos, quintillos, septillos…</h3>
            <ul className="space-y-2 text-sm text-zinc-600 dark:text-zinc-300">
              <li className="flex gap-2"><span className="text-orange-500 font-bold">•</span><span>En «Crear patrón → División del pulso» eliges <strong>k notas en el tiempo de las rectas</strong>: tresillo 3:2, quintillo 5:4, sextillo 6:4, septillo 7:4, novillo 9:8 (y duillo 2:3 / cuatrillo 4:3 en compás compuesto).</span></li>
              <li className="flex gap-2"><span className="text-orange-500 font-bold">•</span><span>Cada pulso se divide en <strong>k pasos iguales</strong>. El conteo usa <strong>1 · la · li</strong> en el tresillo y <strong>números 1-2-3-4-5…</strong> dentro del pulso en los demás grupos.</span></li>
              <li className="flex gap-2"><span className="text-orange-500 font-bold">•</span><span>La notación agrupa con <strong>corchete y número</strong>. Dentro del grupo se combinan valores (negra+corchea en tresillo, 2+2+1 en quintillo); un tramo que ocupa el pulso entero se escribe como figura recta, sin corchete.</span></li>
              <li className="flex gap-2"><span className="text-orange-500 font-bold">•</span><span><strong>Shuffle</strong> = tresillo con golpes en el paso 1 y el 3 de cada pulso: el «salto» del swing nace del tresillo.</span></li>
              <li className="flex gap-2"><span className="text-orange-500 font-bold">•</span><span>Al cambiar de rejilla, los patrones se <strong>re-cuantizan proporcionalmente por pulso</strong> (y puedes deshacer).</span></li>
            </ul>
          </div>
          <div>
            <h3 className="text-xs font-bold uppercase text-zinc-500 mb-2">Swing</h3>
            <ul className="space-y-2 text-sm text-zinc-600 dark:text-zinc-300">
              <li className="flex gap-2"><span className="text-teal-500 font-bold">•</span><span>El swing <strong>retrasa la segunda mitad de cada par</strong> (corcheas o semicorcheas): 50% = recto, 62% = swing suave, 66% ≈ tresillo, 75% = swing duro.</span></li>
              <li className="flex gap-2"><span className="text-teal-500 font-bold">•</span><span>Es un <strong>feel de interpretación</strong>: la partitura y el MusicXML se escriben rectos con la indicación «Swing»; el MIDI y el WAV salen con el swing real aplicado.</span></li>
              <li className="flex gap-2"><span className="text-teal-500 font-bold">•</span><span>No se aplica sobre grupos irregulares ni sobre compases compuestos (que ya traen su propia subdivisión ternaria).</span></li>
            </ul>
          </div>
          <div>
            <h3 className="text-xs font-bold uppercase text-zinc-500 mb-2">Silencios articulados ✂</h3>
            <ul className="space-y-2 text-sm text-zinc-600 dark:text-zinc-300">
              <li className="flex gap-2"><span className="text-rose-500 font-bold">•</span><span>Toca <strong>la cola de una figura</strong> en la fila de notación: la nota se corta ahí y el silencio se calcula solo hasta el próximo golpe, sin mover nada de lo ya editado.</span></li>
              <li className="flex gap-2"><span className="text-rose-500 font-bold">•</span><span>Toca <strong>el primer paso del silencio marcado con ✂</strong> para quitar el corte: la nota recupera su duración y se vuelve a ligar.</span></li>
              <li className="flex gap-2"><span className="text-rose-500 font-bold">•</span><span>Tocar <strong>el inicio de la figura</strong> sigue quitando el golpe y uniéndolo con la figura anterior, como siempre.</span></li>
              <li className="flex gap-2"><span className="text-rose-500 font-bold">•</span><span>Tocar cualquier otro paso de un silencio pone un golpe exactamente ahí.</span></li>
            </ul>
          </div>
          <div>
            <h3 className="text-xs font-bold uppercase text-zinc-500 mb-2">Color por duración</h3>
            <p className="text-[11px] text-zinc-500 mb-2">Cada figura tiene un color fijo: del frío (larga) al cálido (corta). Toca una figura en la barra de lectura para resaltarla en todas las pistas; apaga «Colores» para leer en tinta, como en partitura.</p>
            <div className="flex flex-wrap gap-2">
              {FIGURE_ORDER.slice(0, effIdx + 1).map(f => (
                <span key={`${f}-color`} className="inline-flex items-center gap-1.5 pl-1.5 pr-2.5 py-1 rounded-lg text-white text-[11px] font-bold capitalize" style={{ background: FIGURE_STYLE[f].solid }}>
                  <FigureIcon figure={f} size={18} color="#fff" />{FIGURE_NAMES[f]}
                </span>
              ))}
            </div>
          </div>
          {effIdx > 0 && tuplet === 1 && (
            <div>
              <h3 className="text-xs font-bold uppercase text-zinc-500 mb-2">Con puntillo (×1.5)</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {FIGURE_ORDER.slice(0, effIdx).map(f => (<div key={`${f}-dot`} className="flex items-center gap-3 p-2 rounded-lg bg-zinc-100/70 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800"><FigureIcon figure={f} size={26} dotted /><span className="text-sm capitalize font-semibold">{FIGURE_NAMES[f]} con puntillo</span><span className="ml-auto font-mono text-sm font-bold text-fuchsia-600 dark:text-fuchsia-300">{figureSteps(f, true, effIdx)} pasos</span></div>))}
              </div>
            </div>
          )}
          <div>
            <h3 className="text-xs font-bold uppercase text-zinc-500 mb-2">Cómo se dibuja</h3>
            <ul className="space-y-2 text-sm text-zinc-600 dark:text-zinc-300">
              <li className="flex gap-2"><span className="text-cyan-500 font-bold">•</span><span>El audio se programa con precisión de muestra sobre un <strong>mapa de tiempo único</strong> (grupos irregulares + swing) con <strong>Tone.Part</strong>: dos objetos programados en vez de cientos de eventos sueltos.</span></li>
              <li className="flex gap-2"><span className="text-violet-500 font-bold">•</span><span>Un <strong>reloj de animación externo a React</strong> mueve el playhead, el resaltado de figura y los destellos. La reproducción no re-renderiza ningún componente.</span></li>
              <li className="flex gap-2"><span className="text-fuchsia-500 font-bold">•</span><span>Sólo se dibujan los pasos y pistas <strong>visibles</strong>: 16 compases en semifusa cuestan lo mismo que 2 en semicorchea, y 32 pistas cuestan como las que caben en pantalla.</span></li>
              <li className="flex gap-2"><span className="text-amber-500 font-bold">•</span><span>La notación es <strong>incremental por compás</strong>: editar una celda sólo recalcula el compás tocado, no toda la pista.</span></li>
            </ul>
          </div>
          <div>
            <h3 className="text-xs font-bold uppercase text-zinc-500 mb-2">Exportación</h3>
            <ul className="space-y-2 text-sm text-zinc-600 dark:text-zinc-300">
              <li className="flex gap-2"><span className="text-violet-500 font-bold">•</span><span><strong>PDF partes:</strong> un archivo con la parte de cada instrumento e índice, con corchetes de grupo.</span></li>
              <li className="flex gap-2"><span className="text-cyan-500 font-bold">•</span><span><strong>PDF score:</strong> la vista del director, todos los pentagramas unidos por llave.</span></li>
              <li className="flex gap-2"><span className="text-fuchsia-500 font-bold">•</span><span><strong>MIDI:</strong> tiempos reales del mapa (swing y grupos incluidos), con aire entre notas para que el DAW no las fusione.</span></li>
              <li className="flex gap-2"><span className="text-emerald-500 font-bold">•</span><span><strong>MusicXML:</strong> notación exacta con ligaduras, silencios, <strong>time-modification y corchetes de tuplet</strong>, para MuseScore / Sibelius / Finale.</span></li>
              <li className="flex gap-2"><span className="text-amber-500 font-bold">•</span><span><strong>WAV:</strong> render offline con los sonidos reales, los cortes audibles y el swing aplicado.</span></li>
            </ul>
          </div>
        </div>
        <div className="p-4 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950">
          <button onClick={onClose} className="w-full py-2.5 rounded-lg text-sm font-bold bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:brightness-110 text-white transition touch-manipulation">Entendido</button>
        </div>
      </div>
    </div>
  );
});

// ═══════════════════════════════════════════════════════════════════════════
// MODALES DE SCORE Y PARTE
// ═══════════════════════════════════════════════════════════════════════════
interface ScoreModalProps {
  clock: NexusClock; renderer: PlaybackRenderer; tp: TransportProps;
  tracks: Track[]; notations: NotationElement[][]; meter: Meter; measures: number; effIdx: number; bpm: number;
  timeSig: { beats: number; division: number }; tuplet: number; swingPct: number;
  loopEnabled: boolean; loopStart: number; loopEnd: number; onLoopTap: (m: number) => void;
  notationEditFor: (id: string) => (el: NotationElement, stepIdx?: number) => void;
  toggleFlag: (id: string, key: "muted" | "solo") => void; anySolo: boolean;
  onExport: (scope: ExportScope) => void; exporting: ExportScope | null; onClose: () => void;
}
const ScoreModal = memo(function ScoreModal(p: ScoreModalProps) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const userScrolledRef = useRef(0);
  useEffect(() => {
    const el = bodyRef.current; if (!el) return;
    const mark = () => { userScrolledRef.current = Date.now(); p.renderer.userScrolledAt = Date.now(); };
    el.addEventListener("wheel", mark, { passive: true });
    el.addEventListener("touchmove", mark, { passive: true });
    el.addEventListener("pointerdown", mark);
    return () => { el.removeEventListener("wheel", mark); el.removeEventListener("touchmove", mark); el.removeEventListener("pointerdown", mark); };
  }, [p.renderer]);
  const isAudible = (t: Track) => (p.anySolo ? t.solo : !t.muted);
  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-stretch sm:items-center justify-center sm:p-4" onClick={(e) => { if (e.target === e.currentTarget) p.onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label="Score del director" className="bg-white dark:bg-zinc-900 w-full h-full sm:h-auto sm:max-h-[94vh] sm:max-w-6xl sm:rounded-2xl flex flex-col border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-2 p-3 sm:p-4 border-b border-zinc-200 dark:border-zinc-800 bg-gradient-to-r from-cyan-500/10 to-violet-600/10">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <span className="shrink-0 text-cyan-600 dark:text-cyan-300"><ScoreIcon size={26} /></span>
            <div className="min-w-0"><h2 className="text-base sm:text-xl font-black truncate">Score del director</h2><p className="hidden sm:block text-sm text-zinc-500">{p.timeSig.beats}/{p.timeSig.division}{p.tuplet > 1 ? ` · ${TUPLET_NAMES[p.tuplet]} ${p.tuplet}:${p.meter.normal}` : ""}{p.swingPct > 50 ? ` · Swing ${p.swingPct}%` : ""} · {p.tracks.length} pista{p.tracks.length > 1 ? "s" : ""}</p></div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <ExportMenu onExport={p.onExport} disabled={p.exporting !== null} variant="score" />
            <button onClick={p.onClose} className="p-2 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 rounded-full transition touch-manipulation" title="Cerrar (Esc)"><CloseIcon size={22} /></button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3 px-3 py-2 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950"><TransportBar {...p.tp} compact /></div>
        <div className="flex items-center gap-2 overflow-x-auto nx-scroll px-3 py-4 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
          <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 shrink-0">Balance</span>
          {p.tracks.map(t => (<div key={t.id} className={`flex items-center gap-1.5 shrink-0 pl-2 pr-1.5 py-2 rounded-full border ${isAudible(t) ? "border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800" : "border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-950 opacity-60"}`}><span className="text-lg leading-none">{t.emoji}</span><span className="text-sm font-semibold max-w-[92px] truncate">{t.label}</span><MSButtons track={t} size="sm" onFlag={p.toggleFlag} /></div>))}
          {p.tracks.length === 0 && <span className="text-xs text-zinc-400">Sin pistas</span>}
        </div>
        <div ref={bodyRef} className="flex-1 overflow-auto nx-scroll bg-zinc-200 dark:bg-black p-2 sm:p-6">
          <FullScore clock={p.clock} tracks={p.tracks} notations={p.notations} meter={p.meter} measures={p.measures} effIdx={p.effIdx} bpm={p.bpm} timeSig={p.timeSig} loopEnabled={p.loopEnabled} loopStart={p.loopStart} loopEnd={p.loopEnd} onLoopTap={p.onLoopTap} onEdit={(trackId, el) => p.notationEditFor(trackId)(el)} scrollRef={bodyRef} userScrolledRef={userScrolledRef} />
        </div>
      </div>
    </div>
  );
});
interface PartModalProps {
  clock: NexusClock; renderer: PlaybackRenderer; tp: TransportProps;
  track: Track; partIdx: number; partTotal: number; audible: boolean; notation: NotationElement[];
  meter: Meter; measures: number; effIdx: number; bpm: number; timeSig: { beats: number; division: number }; tuplet: number;
  loopEnabled: boolean; loopStart: number; loopEnd: number; onLoopTap: (m: number) => void;
  onEdit: (el: NotationElement, stepIdx?: number) => void;
  toggleFlag: (id: string, key: "muted" | "solo") => void;
  onExport: (scope: ExportScope) => void; exporting: ExportScope | null;
  onGoto: (delta: number) => void; onOpenScore: () => void; onClose: () => void;
}
const PartModal = memo(function PartModal(p: PartModalProps) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const userScrolledRef = useRef(0);
  useEffect(() => {
    const el = bodyRef.current; if (!el) return;
    const mark = () => { userScrolledRef.current = Date.now(); p.renderer.userScrolledAt = Date.now(); };
    el.addEventListener("wheel", mark, { passive: true });
    el.addEventListener("touchmove", mark, { passive: true });
    el.addEventListener("pointerdown", mark);
    return () => { el.removeEventListener("wheel", mark); el.removeEventListener("touchmove", mark); el.removeEventListener("pointerdown", mark); };
  }, [p.renderer]);
  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-stretch sm:items-center justify-center sm:p-4" onClick={(e) => { if (e.target === e.currentTarget) p.onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={`Parte de ${p.track.label}`} className="bg-white dark:bg-zinc-900 w-full h-full sm:h-auto sm:max-h-[92vh] sm:max-w-5xl sm:rounded-2xl flex flex-col border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-2 p-3 sm:p-4 border-b border-zinc-200 dark:border-zinc-800">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <span className="text-2xl sm:text-3xl shrink-0">{p.track.emoji}</span>
            <div className="min-w-0"><h2 className="text-base sm:text-xl font-bold truncate">{p.track.label}</h2><p className="text-[11px] sm:text-sm text-zinc-500 truncate">Parte {p.partIdx + 1} de {p.partTotal} · {p.timeSig.beats}/{p.timeSig.division}{p.tuplet > 1 ? ` · ${TUPLET_NAMES[p.tuplet]}` : ""}</p></div>
            <MSButtons track={p.track} onFlag={p.toggleFlag} />
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <ExportMenu onExport={p.onExport} disabled={p.exporting !== null} variant="part" />
            <button onClick={p.onOpenScore} title="Abrir el score del director" className="h-9 px-3 rounded-full text-xs font-bold border border-cyan-400/60 text-cyan-700 dark:text-cyan-200 bg-cyan-500/10 hover:bg-cyan-500/20 transition flex items-center gap-1.5 touch-manipulation"><ScoreIcon size={14} /> <span className="hidden sm:inline">Score</span></button>
            <button onClick={p.onClose} className="p-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-full transition touch-manipulation" title="Cerrar (Esc)"><CloseIcon size={22} /></button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3 px-3 py-2 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950">
          <TransportBar {...p.tp} compact />
          <div className="flex items-center gap-1 ml-auto">
            <button onClick={() => p.onGoto(-1)} title="Parte anterior" className="h-9 w-9 flex items-center justify-center rounded-full bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300 transition touch-manipulation"><ChevronLeft /></button>
            <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 px-1">Parte</span>
            <button onClick={() => p.onGoto(1)} title="Parte siguiente" className="h-9 w-9 flex items-center justify-center rounded-full bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300 transition touch-manipulation"><ChevronRight /></button>
          </div>
        </div>
        <div ref={bodyRef} className="flex-1 overflow-auto nx-scroll bg-zinc-200 dark:bg-black p-2 sm:p-6">
          <RhythmScore clock={p.clock} track={p.track} partNumber={p.partIdx + 1} partTotal={p.partTotal} audible={p.audible} notation={p.notation} meter={p.meter} measures={p.measures} effIdx={p.effIdx} bpm={p.bpm} timeSig={p.timeSig} loopEnabled={p.loopEnabled} loopStart={p.loopStart} loopEnd={p.loopEnd} onLoopTap={p.onLoopTap} scrollRef={bodyRef} onEdit={p.onEdit} userScrolledRef={userScrolledRef} />
        </div>
      </div>
    </div>
  );
});

// ═══════════════════════════════════════════════════════════════════════════
// COMPONENTE PRINCIPAL · orquestador delgado
// ═══════════════════════════════════════════════════════════════════════════
interface Toast { msg: string; action?: { label: string; fn: () => void } }
interface HistoryEntry { tracks: Track[]; baseFigure: Figure; timeSig: { beats: number; division: number }; measures: number; tuplet: number; swing: number; swingLevel: SwingLevel; grid: { ms: number; measures: number; beatSteps: number; groups: number } }
let NEXUS_INSTANCES = 0;
export default function RhythmPage() {
  const renderStartRef = useRef(0);
  renderStartRef.current = now();
  const clockRef = useRef<NexusClock | null>(null);
  if (!clockRef.current) clockRef.current = new NexusClock();
  const clock = clockRef.current;
  const rendererRef = useRef<PlaybackRenderer | null>(null);
  if (!rendererRef.current) rendererRef.current = new PlaybackRenderer(clock);
  const renderer = rendererRef.current;
  const engineRef = useRef<NotationEngine | null>(null);
  if (!engineRef.current) engineRef.current = new NotationEngine();
  const engine = engineRef.current;
  const [bpm, setBpm] = useState(90);
  const [timeSig, setTimeSig] = useState({ beats: 4, division: 4 });
  const [baseFigure, setBaseFigure] = useState<Figure>("sixteenth");
  const [tuplet, setTuplet] = useState<number>(1);
  const [swing, setSwing] = useState(50);
  const [swingLevel, setSwingLevel] = useState<SwingLevel>("8n");
  const [measures, setMeasures] = useState(2);
  const [isPlaying, setIsPlaying] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showFullScore, setShowFullScore] = useState(false);
  const [showPerf, setShowPerf] = useState(false);
  const [quality, setQuality] = useState<Quality>("balanced");
  const [lite, setLite] = useState(false);
  const [autoTune, setAutoTune] = useState(true);
  const [exporting, setExporting] = useState<ExportScope | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [countIn, setCountIn] = useState(true);
  const [masterMute, setMasterMute] = useState(false);
  const [metronomeOn, setMetronomeOn] = useState(false);
  const [metroVolume, setMetroVolume] = useState(-6);
  const [loopEnabled, setLoopEnabled] = useState(true);
  const [loopStart, setLoopStart] = useState(1);
  const [loopEnd, setLoopEnd] = useState(2);
  const [focusedTrackId, setFocusedTrackId] = useState<string | null>(null);
  const [canUndo, setCanUndo] = useState(false);
  const [view, setView] = useState<ReadingView>(DEFAULT_VIEW);
  const [figureFocus, setFigureFocus] = useState<Figure | null>(null);
  const [tracks, setTracks] = useState<Track[]>([
    { id: "1", type: "kick", label: "Bombo", emoji: "🥁", volume: -2, muted: false, solo: false, steps: seedSteps([0, 8, 16, 24]), cuts: new Array(32).fill(false) },
    { id: "2", type: "snare", label: "Caja", emoji: "🪘", volume: -3, muted: false, solo: false, steps: seedSteps([4, 12, 20, 28]), cuts: new Array(32).fill(false) },
    { id: "3", type: "hihat-closed", label: "Hi-Hat", emoji: "🔔", volume: -5, muted: false, solo: false, steps: seedSteps([0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30]), cuts: new Array(32).fill(false) },
  ]);
  const tracksRef = useRef<Track[]>(tracks);
  const isPlayingRef = useRef(false);
  const metronomeRef = useRef(metronomeOn);
  const metroVolRef = useRef(metroVolume);
  const qualityRef = useRef(quality); qualityRef.current = quality;
  const liteRef = useRef(lite); liteRef.current = lite;
  const autoTuneRef = useRef(autoTune); autoTuneRef.current = autoTune;
  const loopAnchorRef = useRef<number | null>(null);
  const synthsRef = useRef<Map<string, { type: InstrumentType; synth: any; vol: number }>>(new Map());
  const metroSynthRef = useRef<any>(null);
  //const partRef = useRef<Tone.Part<number> | null>(null);
  //const metroPartRef = useRef<Tone.Part<number> | null>(null);
  const historyRef = useRef<HistoryEntry[]>([]);
  const toggleCacheRef = useRef(new Map<string, (i: number) => void>());
  const editCacheRef = useRef(new Map<string, (el: NotationElement, stepIdx?: number) => void>());
  const gridStatsRef = useRef({ visibleSteps: 64 });
  const binEffIdx = Math.max(FIGURE_ORDER.indexOf(baseFigure), Math.round(Math.log2(timeSig.division)));
  const meter = useMemo(() => makeMeter(timeSig.beats, timeSig.division, binEffIdx, tuplet), [timeSig.beats, timeSig.division, binEffIdx, tuplet]);
  const effIdx = meter.effIdx;
  const effFigure = FIGURE_ORDER[effIdx];
  const totalSteps = meter.measureSteps * measures;
  const totalStepsRef = useRef(totalSteps);
  const timeMap = useMemo(() => buildTimeMap(meter, measures, swing, swingLevel), [meter, measures, swing, swingLevel]);
  const timeMapRef = useRef(timeMap); timeMapRef.current = timeMap;
  const region = useMemo<Region>(() => {
    const ms = meter.measureSteps;
    const start = loopEnabled ? (loopStart - 1) * ms : 0;
    const count = Math.max(1, loopEnabled ? (Math.min(loopEnd, measures) - loopStart + 1) * ms : totalSteps);
    const offsetTicks = countIn ? Math.round(timeMap.measureQ * timeMap.ppq) : 0;
    const startTick = timeMap.ticks[start];
    const lenTick = timeMap.ticks[Math.min(totalSteps, start + count)] - startTick;
    return { start, count, offsetTicks, startTick, lenTick, loop: loopEnabled };
  }, [meter, loopEnabled, loopStart, loopEnd, measures, countIn, timeMap, totalSteps]);
  const meterRef = useRef(meter); meterRef.current = meter;
  const measuresRef = useRef(measures); measuresRef.current = measures;
  const deferredTracks = useDeferredValue(tracks);
  // ── Notación incremental: sólo se recalcula el compás editado ──
  const notations = useMemo(() => deferredTracks.map(t => engine.get(t, meter, measures)), [deferredTracks, meter, measures, engine]);
  const notationIdx = useMemo(() => notations.map(n => {
    const arr = new Int32Array(totalSteps).fill(-1);
    n.forEach((el, i) => { for (let s = el.startStep; s < el.endStep && s < totalSteps; s++) arr[s] = i; });
    return arr;
  }), [notations, totalSteps]);
  const hitCounts = useMemo(() => tracks.map(t => t.steps.reduce((a, b) => a + (b ? 1 : 0), 0)), [tracks]);
  const avgNotation = useMemo(() => (notations.length ? notations.reduce((a, n) => a + n.length, 0) / notations.length : 0), [notations]);
  const figureCounts = useMemo(() => {
    const c = { whole: 0, half: 0, quarter: 0, eighth: 0, sixteenth: 0, thirtysecond: 0, sixtyfourth: 0 } as Record<Figure, number>;
    notations.forEach(n => n.forEach(e => { if (e.type === "note") c[e.figure]++; }));
    return c;
  }, [notations]);
  const anySolo = tracks.some(t => t.solo);
  const stepsPerSecond = (bpm / 60) / meter.stepQuarters;
  const reducedFx = lite || quality === "light";
  const patchView = useCallback((p: Partial<ReadingView>) => setView(v => ({ ...v, ...p })), []);
  const resetView = useCallback(() => { setView(DEFAULT_VIEW); setFigureFocus(null); }, []);
  const getRawAudioContext = useCallback((): AudioContext | null => {
    try { return ((Tone.getContext() as unknown as { rawContext?: AudioContext }).rawContext as AudioContext) ?? null; } catch { return null; }
  }, []);
  // ── Telemetría completa SÓLO con el panel abierto ──
  const perf = useNexusPerf({
    active: showPerf, playing: isPlaying, trackCount: tracks.length,
    visibleSteps: gridStatsRef.current.visibleSteps, notationPerTrack: avgNotation,
    scoreOpen: showFullScore || !!focusedTrackId, lite, getAudioContext: getRawAudioContext,
  });
  const maxTracks = perf.capacity.maxTracks;
  const freeSlots = Math.max(0, maxTracks - tracks.length);
  const pushCommitRef = useRef(perf.pushCommit); pushCommitRef.current = perf.pushCommit;
  const pushDeltaRef = useRef(perf.pushFrameDelta); pushDeltaRef.current = perf.pushFrameDelta;
  const perfActiveRef = useRef(showPerf); perfActiveRef.current = showPerf;
  useLayoutEffect(() => { if (perfActiveRef.current) pushCommitRef.current(now() - renderStartRef.current); });
  // ── Configuración del renderizador externo: asignación barata, sin re-suscribir ──
  useLayoutEffect(() => {
    renderer.cfg = {
      timeMap, region, meter, measures, totalSteps,
      ids: deferredTracks.map(t => t.id), notations, notationIdx,
      lite, reducedFx,
    };
  }, [renderer, timeMap, region, meter, measures, totalSteps, deferredTracks, notations, notationIdx, lite, reducedFx]);
  useEffect(() => {
    renderer.perfActive = showPerf;
    renderer.onPerfFrame = showPerf ? (dt: number) => pushDeltaRef.current(dt) : null;
  }, [renderer, showPerf]);
  useEffect(() => {
    renderer.onSaturate = () => {
      if (!autoTuneRef.current) return;
      if (qualityRef.current === "high") { setQuality("balanced"); setToast({ msg: "Auto-ajuste: calidad equilibrada" }); }
      else if (!liteRef.current) { setLite(true); setToast({ msg: "Auto-ajuste: modo ligero activado", action: { label: "Deshacer", fn: () => setLite(false) } }); }
      else if (qualityRef.current !== "light") { setQuality("light"); setToast({ msg: "Auto-ajuste: calidad ligera" }); }
    };
    return () => { renderer.onSaturate = null; };
  }, [renderer]);
  useEffect(() => { renderer.start(); return () => renderer.stop(); }, [renderer]);
  useEffect(() => { tracksRef.current = tracks; }, [tracks]);
  useEffect(() => { isPlayingRef.current = isPlaying; renderer.playing = isPlaying; }, [isPlaying, renderer]);
  useEffect(() => { metronomeRef.current = metronomeOn; }, [metronomeOn]);
  useEffect(() => { totalStepsRef.current = totalSteps; }, [totalSteps]);
  useEffect(() => { Tone.Destination.mute = masterMute; }, [masterMute]);
  useEffect(() => { document.title = `${APP_NAME} · Lectura rítmica`; }, []);
  useEffect(() => { metroVolRef.current = metroVolume; if (metroSynthRef.current && !metroSynthRef.current.disposed) metroSynthRef.current.volume.value = metroVolume; }, [metroVolume]);
  useEffect(() => { if (!toast) return; const t = window.setTimeout(() => setToast(null), toast.action ? 6500 : 2800); return () => window.clearTimeout(t); }, [toast]);
  useEffect(() => {
    NEXUS_INSTANCES++;
    if (NEXUS_INSTANCES > 1) console.warn(`[${APP_NAME}] Hay ${NEXUS_INSTANCES} instancias montadas.`);
    return () => { NEXUS_INSTANCES--; };
  }, []);
  useEffect(() => {
    try { Tone.Draw.expiration = 0.12; Tone.Draw.anticipation = 0.008; } catch {}
  }, []);
  useEffect(() => {
    if (!perf.ready) return;
    if (perf.signals?.reducedMotion) setQuality("light");
    try { Tone.getContext().lookAhead = perf.tier === "low" ? 0.22 : perf.tier === "mid" ? 0.16 : 0.12; } catch {}
  }, [perf.ready, perf.tier, perf.signals?.reducedMotion]);
  const toggleLite = useCallback(() => { setLite(v => !v); }, []);
  const setLiteValue = useCallback((v: boolean) => { setLite(v); }, []);
  useEffect(() => {
    if (!focusedTrackId && !showCreate && !showHelp && !showFullScore && !showPerf) return;
    const handleKeyDown = (e: KeyboardEvent) => { if (e.key === "Escape") { setShowCreate(false); setShowHelp(false); setShowFullScore(false); setShowPerf(false); setFocusedTrackId(null); } };
    window.addEventListener("keydown", handleKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", handleKeyDown); document.body.style.overflow = prevOverflow; };
  }, [focusedTrackId, showCreate, showHelp, showFullScore, showPerf]);
  const pushHistory = useCallback(() => {
    historyRef.current.push({ tracks, baseFigure, timeSig, measures, tuplet, swing, swingLevel, grid: { ...gridRef.current } });
    if (historyRef.current.length > 30) historyRef.current.shift();
    setCanUndo(true);
  }, [tracks, baseFigure, timeSig, measures, tuplet, swing, swingLevel]);
  const undo = useCallback(() => {
    const h = historyRef.current.pop();
    if (!h) return;
    gridRef.current = h.grid;
    setTimeSig(h.timeSig); setBaseFigure(h.baseFigure); setMeasures(h.measures); setTracks(h.tracks);
    setTuplet(h.tuplet); setSwing(h.swing); setSwingLevel(h.swingLevel);
    setCanUndo(historyRef.current.length > 0);
  }, []);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); undo(); } };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [undo]);
  const getSynthForTrack = useCallback((trackId: string, type: InstrumentType) => {
    const existing = synthsRef.current.get(trackId);
    if (existing && existing.type === type && !existing.synth.disposed) return existing;
    if (existing) { try { existing.synth.dispose(); } catch {} synthsRef.current.delete(trackId); }
    let synth: any;
    switch (type) {
      case "kick": case "tom-high": case "tom-low": synth = new Tone.MembraneSynth({ pitchDecay: 0.05, octaves: 4, envelope: { attack: 0.001, decay: 0.4, sustain: 0.01, release: 1 }, volume: -2 }).toDestination(); break;
      case "snare": case "clap": synth = new Tone.NoiseSynth({ noise: { type: type === "clap" ? "pink" : "white" }, envelope: { attack: 0.001, decay: type === "clap" ? 0.15 : 0.1, sustain: 0, release: 0.1 }, volume: -3 }).toDestination(); break;
      case "hihat-closed": case "hihat-open": synth = new Tone.NoiseSynth({ noise: { type: "white" }, envelope: { attack: 0.001, decay: type === "hihat-open" ? 0.3 : 0.05, sustain: 0, release: 0.1 }, volume: -5 }).toDestination(); break;
      case "clave": case "cowbell": case "rimshot": synth = new Tone.Synth({ oscillator: { type: type === "clave" ? "sine" : "square" }, envelope: { attack: 0.001, decay: 0.05, sustain: 0, release: 0.05 }, volume: -4 }).toDestination(); break;
      default: synth = new Tone.MembraneSynth().toDestination();
    }
    const entry = { type, synth, vol: NaN };
    synthsRef.current.set(trackId, entry);
    return entry;
  }, []);
  useEffect(() => {
    const ids = new Set(tracks.map(t => t.id));
    synthsRef.current.forEach((entry, id) => { if (!ids.has(id)) { try { entry.synth.dispose(); } catch {} synthsRef.current.delete(id); } });
    engine.prune(ids);
    renderer.pruneTracks(ids);
    toggleCacheRef.current.forEach((_, id) => { if (!ids.has(id)) toggleCacheRef.current.delete(id); });
    editCacheRef.current.forEach((_, id) => { if (!ids.has(id)) editCacheRef.current.delete(id); });
  }, [tracks, engine, renderer]);
  const getMetroSynth = useCallback(() => {
    if (!metroSynthRef.current || metroSynthRef.current.disposed) {
      metroSynthRef.current = new Tone.Synth({ oscillator: { type: "triangle" }, envelope: { attack: 0.001, decay: 0.06, sustain: 0, release: 0.03 }, volume: metroVolRef.current }).toDestination();
    }
    return metroSynthRef.current;
  }, []);
  const finishPlayback = useCallback(() => {
    Tone.Transport.stop(); Tone.Transport.position = 0;
    renderer.resetPlayback();
    setIsPlaying(false);
  }, [renderer]);
    useEffect(() => {
    Tone.Transport.bpm.value = bpm;
    return () => {
      synthsRef.current.forEach(entry => { try { entry.synth.dispose(); } catch {} });
      synthsRef.current.clear();
      try { metroSynthRef.current?.dispose(); } catch {}
      metroSynthRef.current = null;
      renderer.queue.length = 0;
      Tone.Destination.mute = false;
      Tone.Transport.stop(); Tone.Transport.cancel(); Tone.Transport.loop = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { Tone.Transport.bpm.value = bpm; }, [bpm]);
  // ── Programación con Tone.Part: 2 objetos en vez de cientos de schedule() ──
    // ── Programación por eventos en ticks del mapa: swing y grupos irregulares
  //    suenan con precisión de muestra; el gate respeta cortes y next-onset ──
    // ── Programación por eventos en ticks del mapa: swing y grupos irregulares
  //    suenan con precisión de muestra; el gate respeta cortes y next-onset ──
  const setupSequence = useCallback(() => {
    Tone.Transport.cancel();
    Tone.Transport.loop = false;
    renderer.queue.length = 0;
    const map = timeMapRef.current;
    const m = meterRef.current;
    Tone.Transport.PPQ = map.ppq;
    const ms = m.measureSteps;
    const rStart = loopEnabled ? (loopStart - 1) * ms : 0;
    const rEnd = loopEnabled ? Math.min(loopEnd, measures) * ms : totalSteps;
    const offsetTicks = countIn ? Math.round(map.measureQ * map.ppq) : 0;
    const beatTicks = Math.round(map.beatQ * map.ppq);
    const metroSynth = getMetroSynth();
    if (countIn) {
      for (let i = 0; i < m.groups; i++) {
        Tone.Transport.schedule((time: number) => {
          const accent = i === 0;
          metroSynth.triggerAttackRelease(accent ? 1660 : 1100, "64n", time, accent ? 1 : 0.55);
          renderer.queue.push({ time, step: -1, tracks: [], countIn: i + 1 });
        }, `${i * beatTicks}i`);
      }
      Tone.Transport.scheduleOnce((time: number) => {
        renderer.queue.push({ time, step: -1, tracks: [], countIn: 0 });
      }, `${offsetTicks}i`);
    }
    for (let step = rStart; step < rEnd; step++) {
      Tone.Transport.schedule((time: number) => {
        const currentTracks = tracksRef.current;
        const solo = currentTracks.some(t => t.solo);
        const fired: string[] = [];
        const mp = timeMapRef.current;
        const mm = meterRef.current;
        const bpmNow = Tone.Transport.bpm.value;
        for (const track of currentTracks) {
          if (!track.steps[step]) continue;
          if (!(solo ? track.solo : !track.muted)) continue;
          const entry = getSynthForTrack(track.id, track.type);
          const inst = INSTRUMENTS[track.type];
          if (entry.vol !== track.volume) { entry.synth.volume.value = track.volume; entry.vol = track.volume; }
          const mEnd = Math.min((Math.floor(step / mm.measureSteps) + 1) * mm.measureSteps, mp.totalSteps);
          let limit = mEnd;
          for (let i = step + 1; i < mEnd; i++) { if (track.steps[i] || track.cuts?.[i]) { limit = i; break; } }
          const instSec = Tone.Time(inst.duration).toSeconds();
          const durSec = Math.max(0.03, Math.min(instSec, (mp.q[limit] - mp.q[step]) * (60 / bpmNow)));
          if (track.type === "snare" || track.type === "clap" || track.type.includes("hihat")) entry.synth.triggerAttackRelease(durSec, time, inst.velocity);
          else entry.synth.triggerAttackRelease(inst.note || "C2", durSec, time, inst.velocity);
          fired.push(track.id);
        }
        renderer.queue.push({ time, step, tracks: fired });
      }, `${offsetTicks + map.ticks[step]}i`);
    }
    const groups = m.groups;
    for (let b = Math.floor(rStart / m.beatSteps); b < Math.ceil(rEnd / m.beatSteps); b++) {
      Tone.Transport.schedule((time: number) => {
        if (!metronomeRef.current) return;
        const accent = b % groups === 0;
        metroSynth.triggerAttackRelease(accent ? 1660 : 1100, "64n", time, accent ? 1 : 0.5);
      }, `${offsetTicks + map.ticks[b * m.beatSteps]}i`);
    }
    if (loopEnabled) {
      Tone.Transport.loop = true;
      Tone.Transport.loopStart = `${offsetTicks + map.ticks[rStart]}i`;
      Tone.Transport.loopEnd = `${offsetTicks + map.ticks[rEnd]}i`;
    } else {
      Tone.Transport.scheduleOnce((time: number) => { Tone.Draw.schedule(() => finishPlayback(), time); }, `${offsetTicks + map.ticks[totalSteps]}i`);
    }
  }, [totalSteps, loopEnabled, loopStart, loopEnd, measures, countIn, getSynthForTrack, getMetroSynth, finishPlayback, timeMap, renderer]);
  // ── Reconstrucción preservando la POSICIÓN MUSICAL (en cuartos) ──
  useEffect(() => {
    const wasPlaying = isPlayingRef.current;
    const keepQ = renderer.lastQuarter;
    const pausedQ = renderer.pausedQuarter;
    setupSequence();
    const map = timeMapRef.current;
    const m = meterRef.current;
    const offsetTicks = countIn ? Math.round(map.measureQ * map.ppq) : 0;
    const rStart = loopEnabled ? (loopStart - 1) * m.measureSteps : 0;
    const rEnd = loopEnabled ? Math.min(loopEnd, measures) * m.measureSteps : totalSteps;
    const qStart = map.q[rStart];
    const qEnd = map.q[Math.min(rEnd, map.totalSteps)];
    const clampQ = (q: number) => clamp(q, qStart, Math.max(qStart, qEnd - 1e-4));
    if (wasPlaying) {
      Tone.Transport.stop();
      const t = keepQ >= 0 ? offsetTicks + Math.round(clampQ(keepQ) * map.ppq) : 0;
      Tone.Transport.ticks = t;
      Tone.Transport.start();
    } else {
      Tone.Transport.stop();
      if (pausedQ >= 0) {
        const cq = clampQ(pausedQ);
        Tone.Transport.ticks = offsetTicks + Math.round(cq * map.ppq);
        renderer.pausedStep = stepAtTick(map, Math.round(cq * map.ppq));
      } else {
        Tone.Transport.ticks = 0;
        renderer.pausedStep = -1;
      }
    }
  }, [setupSequence, loopEnabled, loopStart, loopEnd, countIn, measures, totalSteps, timeMap, renderer]);
  const stopPlayback = useCallback(() => {
    Tone.Transport.stop(); Tone.Transport.position = 0;
    renderer.resetPlayback();
    setIsPlaying(false);
    if (renderer.scrollEl) renderer.scrollEl.scrollLeft = 0;
  }, [renderer]);
  const togglePlay = useCallback(async () => {
    if (isPlayingRef.current) {
      Tone.Transport.pause();
      renderer.pausedQuarter = renderer.lastQuarter;
      setIsPlaying(false);
    } else {
      await Tone.start();
      if (Tone.Transport.state === "stopped" && renderer.pausedQuarter < 0) {
        Tone.Transport.position = 0;
        renderer.pausedStep = -1; renderer.countInVal = 0; renderer.queue.length = 0;
      }
      Tone.Transport.start();
      setIsPlaying(true);
    }
  }, [renderer]);
  const toggleLoop = useCallback(() => {
    setLoopEnabled(prev => {
      if (prev) return false;
      setLoopStart(1); setLoopEnd(measuresRef.current); loopAnchorRef.current = 1;
      return true;
    });
  }, []);
  const onLoopChange = useCallback((start: number, end: number, enabled: boolean, anchor?: number) => {
    if (anchor !== undefined) loopAnchorRef.current = anchor;
    setLoopStart(start); setLoopEnd(end); setLoopEnabled(enabled);
  }, []);
  const setStep = useCallback((trackId: string, stepIdx: number, value?: boolean) => {
    setTracks(prev => prev.map(t => {
      if (t.id !== trackId) return t;
      const total = totalStepsRef.current;
      const n = Array.from({ length: total }, (_, i) => !!t.steps[i]);
      const nv = value === undefined ? !n[stepIdx] : value;
      n[stepIdx] = nv;
      let cuts = t.cuts && t.cuts.length === total ? t.cuts : new Array(total).fill(false);
      if (nv && cuts[stepIdx]) { cuts = Array.from({ length: total }, (_, i) => !!cuts[i]); cuts[stepIdx] = false; }
      return { ...t, steps: n, cuts };
    }));
  }, []);
  const setCut = useCallback((trackId: string, stepIdx: number, value: boolean) => {
    setTracks(prev => prev.map(t => {
      if (t.id !== trackId) return t;
      const total = totalStepsRef.current;
      if (t.steps[stepIdx]) return t;
      const cuts = Array.from({ length: total }, (_, i) => !!(t.cuts?.[i]));
      if (cuts[stepIdx] === value) return t;
      cuts[stepIdx] = value;
      return { ...t, cuts };
    }));
  }, []);
  const removeOnsetAndCuts = useCallback((trackId: string, onset: number) => {
    setTracks(prev => prev.map(t => {
      if (t.id !== trackId) return t;
      const total = totalStepsRef.current;
      const ms = meterRef.current.measureSteps;
      const steps = Array.from({ length: total }, (_, i) => !!t.steps[i]);
      const cuts = Array.from({ length: total }, (_, i) => !!(t.cuts?.[i]));
      let next = total;
      for (let i = onset + 1; i < total; i++) { if (steps[i]) { next = i; break; } }
      const mEnd = (Math.floor(onset / ms) + 1) * ms;
      const limit = Math.min(next, mEnd, total);
      steps[onset] = false;
      for (let i = onset + 1; i < limit; i++) cuts[i] = false;
      return { ...t, steps, cuts };
    }));
  }, []);
  const handleNotationEdit = useCallback((id: string, el: NotationElement, clickedStep?: number) => {
    const track = tracksRef.current.find(t => t.id === id);
    if (!track) return;
    if (el.type === "note") {
      const onset = el.onsetStep;
      if (clickedStep !== undefined && clickedStep > onset && !track.steps[clickedStep]) setCut(id, clickedStep, true);
      else removeOnsetAndCuts(id, onset);
    } else {
      if (track.cuts?.[el.startStep] && (clickedStep === undefined || clickedStep === el.startStep)) setCut(id, el.startStep, false);
      else setStep(id, clickedStep ?? el.startStep, true);
    }
  }, [setStep, setCut, removeOnsetAndCuts]);
  const stepToggleFor = useCallback((id: string) => {
    let f = toggleCacheRef.current.get(id);
    if (!f) { f = (i: number) => setStep(id, i); toggleCacheRef.current.set(id, f); }
    return f;
  }, [setStep]);
  const notationEditFor = useCallback((id: string) => {
    let f = editCacheRef.current.get(id);
    if (!f) { f = (el: NotationElement, stepIdx?: number) => handleNotationEdit(id, el, stepIdx); editCacheRef.current.set(id, f); }
    return f;
  }, [handleNotationEdit]);
  const toggleFlag = useCallback((id: string, key: "muted" | "solo") => {
    setTracks(prev => prev.map(t => (t.id === id ? { ...t, [key]: !t[key] } : t)));
  }, []);
  const updateTrack = useCallback((id: string, updates: Partial<Track>) => {
    setTracks(prev => prev.map(t => {
      if (t.id !== id) return t;
      const updated = { ...t, ...updates };
      if (updates.type) { updated.label = INSTRUMENTS[updates.type].label; updated.emoji = INSTRUMENTS[updates.type].emoji; }
      return updated;
    }));
  }, []);
  const addTrack = useCallback(() => {
    if (tracksRef.current.length >= maxTracks) {
      setToast({ msg: `Límite seguro: ${maxTracks} pistas con esta cuadrícula`, action: { label: "Ver rendimiento", fn: () => setShowPerf(true) } });
      return;
    }
    setTracks(prev => [...prev, createTrack("kick", totalStepsRef.current)]);
  }, [maxTracks]);
  const removeTrack = useCallback((id: string) => {
    pushHistory();
    setTracks(prev => prev.filter(t => t.id !== id));
    setFocusedTrackId(prev => (prev === id ? null : prev));
    setToast({ msg: "Pista eliminada", action: { label: "Deshacer", fn: undo } });
  }, [pushHistory, undo]);
  const clearPatterns = useCallback(() => {
    pushHistory();
    setTracks(prev => prev.map(t => ({ ...t, steps: new Array(totalStepsRef.current).fill(false), cuts: new Array(totalStepsRef.current).fill(false) })));
    setToast({ msg: "Patrones vaciados", action: { label: "Deshacer", fn: undo } });
  }, [pushHistory, undo]);
  const applyRandom = useCallback((settings: RandomSettings) => {
    const selected = settings.activeInstruments;
    if (selected.length === 0) return;
    pushHistory();
    const currentTracks = tracksRef.current;
    const m = meterRef.current;
    const minIdx = FIGURE_ORDER.indexOf(settings.minFigure);
    const targetEffIdx = tuplet > 1 ? effIdx : Math.max(effIdx, minIdx);
    const targetMeter = makeMeter(timeSig.beats, timeSig.division, targetEffIdx, tuplet);
    const targetTotal = targetMeter.measureSteps * measures;
    const mult = tuplet > 1 ? 1 : Math.pow(2, targetEffIdx - minIdx);
    const density = settings.density;
    const freshSteps = () => new Array(targetTotal).fill(false).map((_, i) => i % mult === 0 && Math.random() * 100 < density);
    let skipped = 0;
    const next: Track[] = [];
    selected.forEach(type => {
      if (next.length >= maxTracks) { skipped++; return; }
      const existing = currentTracks.find(t => t.type === type);
      next.push(existing
        ? { ...existing, steps: freshSteps(), cuts: new Array(targetTotal).fill(false) }
        : { ...createTrack(type, targetTotal), steps: freshSteps() });
    });
    const keptIds = new Set(next.map(t => t.id));
    const removed = currentTracks.filter(t => !keptIds.has(t.id)).length;
    setTracks(next);
    if (tuplet === 1 && targetEffIdx !== effIdx) setBaseFigure(FIGURE_ORDER[targetEffIdx]);
    setFocusedTrackId(prev => (prev && !keptIds.has(prev) ? null : prev));
    loopAnchorRef.current = 1;
    setLoopStart(1);
    setLoopEnd(measures);
    setLoopEnabled(true);
    setShowCreate(false);
    setToast({
      msg: skipped > 0
        ? `Idea creada · ${skipped} instrumento(s) omitidos por el límite`
        : removed > 0
          ? `Idea creada · ${next.length} pistas · ${removed} fuera de la selección eliminadas`
          : `Idea creada · loop 1–${measures}`,
      action: skipped > 0 ? { label: "Ver rendimiento", fn: () => setShowPerf(true) } : { label: "Deshacer", fn: undo },
    });
  }, [pushHistory, tuplet, effIdx, timeSig.beats, timeSig.division, measures, maxTracks, undo]);
  const openCreate = useCallback(() => { setShowCreate(true); }, []);
  const handleScoreLoopTap = useCallback((m: number) => {
    setLoopEnabled(prev => {
      if (!prev) { loopAnchorRef.current = m; setLoopStart(m); setLoopEnd(m); return true; }
      const a = loopAnchorRef.current ?? 1;
      setLoopStart(Math.min(a, m)); setLoopEnd(Math.max(a, m));
      return prev;
    });
  }, []);
  // ── Re-cuantización proporcional POR PULSO al cambiar rejilla / grupo ──
  const gridRef = useRef({ ms: meter.measureSteps, measures, beatSteps: meter.beatSteps, groups: meter.groups });
  useEffect(() => {
    const prev = gridRef.current;
    const newMs = meter.measureSteps;
    const newTotal = newMs * measures;
    const newK = meter.beatSteps;
    const newGroups = meter.groups;
    setTracks(ts => ts.map(t => {
      if (t.steps.length === newTotal && prev.ms === newMs && prev.beatSteps === newK) return t;
      const out = new Array(newTotal).fill(false);
      const outCuts = new Array(newTotal).fill(false);
      const oldCuts = t.cuts ?? [];
      if (newMs !== prev.ms && prev.ms > 0) {
        const oldMeasures = Math.floor(t.steps.length / prev.ms);
        if (prev.groups === newGroups && prev.beatSteps > 0) {
          for (let m = 0; m < Math.min(oldMeasures, measures); m++) {
            for (let b = 0; b < newGroups; b++) {
              for (let i = 0; i < prev.beatSteps; i++) {
                const src = m * prev.ms + b * prev.beatSteps + i;
                const ni = Math.round((i * newK) / prev.beatSteps);
                if (ni < newK) {
                  const dst = m * newMs + b * newK + ni;
                  if (t.steps[src]) out[dst] = true;
                  else if (oldCuts[src]) outCuts[dst] = true;
                }
              }
            }
          }
        } else {
          const scale = newMs / prev.ms;
          for (let m = 0; m < Math.min(oldMeasures, measures); m++) {
            for (let i = 0; i < prev.ms; i++) {
              const src = m * prev.ms + i;
              const ni = Math.round(i * scale);
              if (ni < newMs) {
                const dst = m * newMs + ni;
                if (t.steps[src]) out[dst] = true;
                else if (oldCuts[src]) outCuts[dst] = true;
              }
            }
          }
        }
        for (let i = 0; i < newTotal; i++) if (out[i]) outCuts[i] = false;
      } else {
        for (let i = 0; i < Math.min(t.steps.length, newTotal); i++) { out[i] = !!t.steps[i]; outCuts[i] = !!oldCuts[i] && !out[i]; }
      }
      return { ...t, steps: out, cuts: outCuts };
    }));
    gridRef.current = { ms: newMs, measures, beatSteps: newK, groups: newGroups };
  }, [meter.measureSteps, meter.beatSteps, meter.groups, measures]);
  useEffect(() => { setLoopEnd(prev => Math.min(prev, measures)); setLoopStart(prev => Math.min(prev, measures)); }, [measures]);
  // ═══════════════════════════════════════════════════════════════════════
  // EXPORTACIÓN
  // ═══════════════════════════════════════════════════════════════════════
  const exportFile = useCallback(async (scope: ExportScope, trackId?: string) => {
    if (exporting) return;
    if (tracks.length === 0) { setToast({ msg: "Agrega al menos una pista para exportar" }); return; }
    setExporting(scope);
    const loadingMsg: Record<ExportScope, string> = {
      "part": "Grabando la parte…", "parts": "Grabando las partes…", "score": "Grabando el score del director…",
      "midi-part": "Generando MIDI de la parte…", "midi-score": "Generando MIDI del score…",
      "xml-part": "Generando MusicXML de la parte…", "xml-score": "Generando MusicXML del score…",
      "audio-part": "Renderizando audio de la parte…", "audio-score": "Renderizando audio del score…",
    };
    setToast({ msg: loadingMsg[scope] });
    window.setTimeout(async () => {
      try {
        let blob: Blob; let filename = ""; let title = "";
        const feelSuffix = `${tuplet > 1 ? `-${TUPLET_NAMES[tuplet]}` : ""}${timeMap.swing > 50 ? `-swing${timeMap.swing}` : ""}`;
        if (scope === "midi-part" || scope === "midi-score") {
          const t = scope === "midi-part" ? (tracks.find(x => x.id === (trackId ?? focusedTrackId)) ?? tracks[0]) : null;
          blob = generateMidi(tracks, meter, measures, bpm, scope === "midi-part" ? "part" : "score", t?.id, { mode: "performance" }, timeMap);
          filename = scope === "midi-part" ? `nexus-midi-${slugify(t?.label || "parte")}${feelSuffix}.mid` : `nexus-midi-score-${timeSig.beats}-${timeSig.division}${feelSuffix}.mid`;
          title = scope === "midi-part" ? `${t?.label} · MIDI` : `Score completo · MIDI`;
        } else if (scope === "xml-part" || scope === "xml-score") {
          const t = scope === "xml-part" ? (tracks.find(x => x.id === (trackId ?? focusedTrackId)) ?? tracks[0]) : null;
          blob = generateMusicXML(tracks, meter, measures, bpm, scope === "xml-part" ? "part" : "score", t?.id, timeMap.swing, swingLevel);
          filename = scope === "xml-part" ? `nexus-musicxml-${slugify(t?.label || "parte")}${feelSuffix}.xml` : `nexus-musicxml-score-${timeSig.beats}-${timeSig.division}${feelSuffix}.xml`;
          title = scope === "xml-part" ? `${t?.label} · MusicXML` : `Score completo · MusicXML`;
        } else if (scope === "audio-part" || scope === "audio-score") {
          const durSec = Math.min(600, timeMap.q[totalSteps] * (60 / Math.max(30, Math.min(260, bpm))) + 1.5);
          const estMB = (durSec * 48000 * 2 * 4) / 1048576;
          if (estMB > perf.capacity.wavBudgetMB) {
            setToast({ msg: `WAV demasiado grande (~${Math.round(estMB)} MB). Reduce compases o exporta por partes.`, action: { label: "Ver", fn: () => setShowPerf(true) } });
            return;
          }
          const t = scope === "audio-part" ? (tracks.find(x => x.id === (trackId ?? focusedTrackId)) ?? tracks[0]) : null;
          blob = await generateAudio(tracks, meter, measures, bpm, scope === "audio-part" ? "part" : "score", t?.id, timeMap);
          filename = scope === "audio-part" ? `nexus-audio-${slugify(t?.label || "parte")}${feelSuffix}.wav` : `nexus-audio-score-${timeSig.beats}-${timeSig.division}${feelSuffix}.wav`;
          title = scope === "audio-part" ? `${t?.label} · Audio WAV` : `Score completo · Audio WAV`;
        } else {
          const PW = 595.28, PH = 841.89, M = 46, scale = 0.8;
          const feelTxt = `${tuplet > 1 ? `  ·  ${TUPLET_NAMES[tuplet]} ${tuplet}:${meter.normal}` : ""}${timeMap.swing > 50 ? `  ·  Swing ${timeMap.swing}%` : ""}`;
          const metaRight = `1 paso = ${FIGURE_NAMES[effFigure]}${feelTxt}${loopEnabled ? `  ·  Repetir ${loopStart}-${loopEnd}` : ""}`;
          const newDoc = () => new PdfDoc(PW, PH, M);
          const buildPart = (t: Track, ti: number, total: number): PdfPage[] => {
            const doc = newDoc();
            doc.contLabel = `${t.label} · parte ${ti + 1}`;
            const notation = notations[ti] ?? [];
            doc.text(t.label, 0, M + 22, 22, "F4", PDF_INK, "center");
            doc.text(`PARTE ${ti + 1} DE ${total} · ${timeSig.beats}/${timeSig.division} · ${measures} ${compasesWord(measures).toUpperCase()}`, 0, M + 38, 8.5, "F2", PDF_MUTED, "center");
            doc.text(`${AUTHOR} · ${AUTHOR_LINE}`, 0, M + 53, 9.5, "F3", PDF_FAINT, "center");
            doc.tempoMark(M, M + 74, bpm);
            doc.text(metaRight, 0, M + 74, 8.5, "F1", PDF_MUTED, "right");
            doc.rule(M + 84, 0.8, PDF_RULE);
            doc.y = M + 98;
            const layout = buildScoreLayout(notation, meter, measures, doc.contentW / scale);
            const posMap = new Map<number, { si: number; headX: number }>();
            layout.systems.forEach((sys, si) => sys.measures.forEach(me => me.slots.forEach(sl => posMap.set(sl.idx, { si, headX: sl.headX }))));
            layout.systems.forEach((sys, si) => {
              const h = SC.SYS_H * scale;
              doc.ensure(h + 6);
              const pen = new PdfPen(M, PH - doc.y, scale);
              drawPdfStaff(pen, { measures: sys.measures, notation, posMap, si, sysLeft: sys.left, sysWidth: sys.width, sysStart: sys.start, sysCount: sys.count, meter, timeSig, xStyle: X_HEADS.has(t.type), showTimeSig: si === 0, showMeasureNumbers: true, showBarlines: true, isLastSystem: si === layout.systems.length - 1, loopEnabled, loopStart, loopEnd, showLoopShade: true });
              doc.add(pen); doc.y += h + 6;
            });
            doc.finish(); return doc.pages;
          };
          const buildScore = (): PdfPage[] => {
            const doc = newDoc();
            doc.contLabel = "Score del director";
            const n = tracks.length;
            const musicW = doc.contentW / scale - FS.LABEL_W;
            doc.text("Score del director", 0, M + 26, 26, "F4", PDF_INK, "center");
            doc.text(`${APP_NAME.toUpperCase()} · ${timeSig.beats}/${timeSig.division} · ${measures} ${compasesWord(measures).toUpperCase()} · ${n} PISTA${n > 1 ? "S" : ""}`, 0, M + 44, 8.5, "F2", PDF_MUTED, "center");
            doc.text(`${AUTHOR} · ${AUTHOR_LINE}`, 0, M + 60, 10, "F3", PDF_FAINT, "center");
            doc.tempoMark(M, M + 82, bpm);
            doc.text(metaRight, 0, M + 82, 8.5, "F1", PDF_MUTED, "right");
            doc.text(`Pistas: ${tracks.map(t => t.label).join(" · ")}`, M, M + 98, 8.5, "F1", PDF_FAINT);
            doc.rule(M + 108, 0.8, PDF_RULE);
            doc.y = M + 122;
            const layout = buildFullScoreLayout(notations, meter, measures, musicW);
            const posMaps = tracks.map((_, ti) => { const map = new Map<number, { si: number; headX: number }>(); layout.systems.forEach((sys, si) => sys.staves[ti]?.measures.forEach(me => me.slots.forEach(sl => map.set(sl.idx, { si, headX: sl.headX })))); return map; });
            const sysH = fullSystemHeight(n);
            layout.systems.forEach((sys, si) => {
              const h = sysH * scale;
              doc.ensure(h + 10);
              const base = new PdfPen(M, PH - doc.y, scale);
              const topLine = FS.TOP + SC.STAFF_Y; const botLine = FS.TOP + (n - 1) * FS.GAP + SC.STAFF_Y;
              const endX = FS.LABEL_W + sys.width - SC.PAD_R; const isLast = si === layout.systems.length - 1;
              const lf = Math.max(loopStart - 1, sys.start); const lt = Math.min(loopEnd, sys.start + sys.count);
              if (loopEnabled && lt > lf) { const x1 = FS.LABEL_W + sys.measures[lf - sys.start].x; const lastM = sys.measures[lt - 1 - sys.start]; const x2 = FS.LABEL_W + lastM.x + lastM.w; base.rect(x1, FS.TOP + SC.PLAY_TOP - 6, x2 - x1, botLine + 40 - (FS.TOP + SC.PLAY_TOP - 6), PDF_LOOPFILL); base.line(x1, FS.TOP + SC.PLAY_TOP - 6, x2, FS.TOP + SC.PLAY_TOP - 6, 1.6, PDF_VIOLET); base.text("REPETIR", x1 + 3, 12, 8, "F2", PDF_VIOLET); }
              base.line(FS.LABEL_W - 3, topLine - 14, FS.LABEL_W - 3, botLine + 14, 2.6, PDF_INK);
              base.line(FS.LABEL_W - 9, topLine - 14, FS.LABEL_W - 3, topLine - 14, 2, PDF_INK);
              base.line(FS.LABEL_W - 9, botLine + 14, FS.LABEL_W - 3, botLine + 14, 2, PDF_INK);
              for (const me of sys.measures) base.line(FS.LABEL_W + me.x, topLine - 13, FS.LABEL_W + me.x, botLine + 13, 1.2, PDF_INK);
              if (isLast) { base.line(endX - 7, topLine - 13, endX - 7, botLine + 13, 1.2, PDF_INK); base.rect(endX - 3.5, topLine - 13, 3.5, botLine - topLine + 26, PDF_INK); }
              else base.line(endX, topLine - 13, endX, botLine + 13, 1.2, PDF_INK);
              doc.add(base);
              tracks.forEach((t, ti) => {
                const labelPen = new PdfPen(M, PH - doc.y - (FS.TOP + ti * FS.GAP) * scale, scale);
                labelPen.text(t.label, FS.LABEL_W - 14, SC.STAFF_Y + 3.5, 10, "F2", t.solo ? PDF_VIOLET : PDF_INK, "right");
                doc.add(labelPen);
                const pen = new PdfPen(M + FS.LABEL_W * scale, PH - doc.y - (FS.TOP + ti * FS.GAP) * scale, scale);
                drawPdfStaff(pen, { measures: sys.staves[ti]?.measures ?? [], notation: notations[ti] ?? [], posMap: posMaps[ti], si, sysLeft: sys.left, sysWidth: sys.width, sysStart: sys.start, sysCount: sys.count, meter, timeSig, xStyle: X_HEADS.has(t.type), showTimeSig: si === 0, showMeasureNumbers: ti === 0, showBarlines: false, isLastSystem: false, loopEnabled, loopStart, loopEnd, showLoopShade: false });
                doc.add(pen);
              });
              doc.y += h + 10;
            });
            doc.finish(); return doc.pages;
          };
          let pages: PdfPage[] = [];
          if (scope === "part") {
            const t = tracks.find(x => x.id === (trackId ?? focusedTrackId)) ?? tracks[0];
            const ti = tracks.findIndex(x => x.id === t.id);
            pages = buildPart(t, ti, tracks.length);
            filename = `nexus-parte-${slugify(t.label)}${feelSuffix}.pdf`;
            title = `${t.label} · Parte ${ti + 1} de ${tracks.length}`;
          } else if (scope === "parts") {
            const segments = tracks.map((t, ti) => ({ t, ti, pages: buildPart(t, ti, tracks.length) }));
            const cover = newDoc();
            cover.text("Partes individuales", 0, M + 26, 26, "F4", PDF_INK, "center");
            cover.text(`${APP_NAME.toUpperCase()} · ${timeSig.beats}/${timeSig.division} · ${measures} ${compasesWord(measures).toUpperCase()} · ${tracks.length} PARTE${tracks.length > 1 ? "S" : ""}`, 0, M + 44, 8.5, "F2", PDF_MUTED, "center");
            cover.text(`${AUTHOR} · ${AUTHOR_LINE}`, 0, M + 60, 10, "F3", PDF_FAINT, "center");
            cover.tempoMark(M, M + 82, bpm);
            cover.text(metaRight, 0, M + 82, 8.5, "F1", PDF_MUTED, "right");
            cover.rule(M + 92, 0.8, PDF_RULE);
            cover.text("Índice de partes", M, M + 114, 12, "F4", PDF_INK);
            cover.text("pág.", PW - M, M + 114, 8.5, "F2", PDF_FAINT, "right");
            cover.rule(M + 120, 0.5, PDF_RULE);
            const coverPageCount = Math.max(1, Math.ceil((tracks.length * 24 + 160) / (PH - M * 2)));
            let idxCursor = coverPageCount + 1;
            const index = segments.map(s => { const start = idxCursor; idxCursor += s.pages.length; return { label: s.t.label, start, hits: s.t.steps.filter(Boolean).length, muted: s.t.muted, solo: s.t.solo }; });
            index.forEach((row, i) => {
              const ry = M + 142 + i * 24;
              cover.text(`${i + 1}.  ${row.label}`, M, ry, 13, "F4", PDF_INK);
              const state = row.muted ? "silenciada" : row.solo ? "solo" : "activa";
              cover.text(`${row.hits} golpe${row.hits === 1 ? "" : "s"} · ${state}`, PW - M - 62, ry, 9, "F1", PDF_FAINT, "right");
              cover.text(String(row.start), PW - M, ry, 11, "F2", PDF_VIOLET, "right");
              cover.rule(ry + 7, 0.4, PDF_RULE);
            });
            cover.text("Cada parte comienza en una página nueva.", M, M + 152 + index.length * 24, 8.5, "F1", PDF_FAINT);
            cover.finish();
            pages = [...cover.pages, ...segments.flatMap(s => s.pages)];
            filename = `nexus-partes-${timeSig.beats}-${timeSig.division}${feelSuffix}.pdf`;
            title = `Partes individuales · ${timeSig.beats}/${timeSig.division}`;
          } else {
            pages = buildScore();
            filename = `nexus-score-director-${timeSig.beats}-${timeSig.division}${feelSuffix}.pdf`;
            title = `Score del director · ${timeSig.beats}/${timeSig.division}`;
          }
          const dateStr = new Date().toLocaleDateString("es-ES");
          const foot = `${APP_NAME} · ${AUTHOR} · ${AUTHOR_LINE} · ${dateStr}`;
          pages.forEach((pg, i) => {
            pg.ops.push(`${pdfColor(PDF_RULE, true)} 0.6 w ${M.toFixed(2)} 40 m ${(PW - M).toFixed(2)} 40 l S`);
            pg.ops.push(`BT ${pdfColor(PDF_FAINT, false)} /F1 7 Tf ${M.toFixed(2)} 28 Td (${pdfEsc(foot)}) Tj ET`);
            const label = `Página ${i + 1} de ${pages.length}`;
            const lw = pdfTextWidth(label, 7.5, "F2");
            pg.ops.push(`BT ${pdfColor(PDF_MUTED, false)} /F2 7.5 Tf ${(PW - M - lw).toFixed(2)} 28 Td (${pdfEsc(label)}) Tj ET`);
          });
          blob = buildPdfBlob(pages, { title, author: AUTHOR, subject: AUTHOR_LINE });
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url; a.download = filename;
        document.body.appendChild(a); a.click(); a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 5000);
        setToast({ msg: `${title} descargado correctamente` });
      } catch (error) {
        console.error(error);
        setToast({ msg: "Error al generar el archivo" });
      } finally { setExporting(null); }
    }, 60);
  }, [exporting, tracks, notations, meter, measures, bpm, timeSig, effFigure, totalSteps, loopEnabled, loopStart, loopEnd, focusedTrackId, perf.capacity.wavBudgetMB, timeMap, tuplet, swingLevel]);
  const focusedTrack = focusedTrackId ? tracks.find(t => t.id === focusedTrackId) ?? null : null;
  const focusedIdx = focusedTrack ? tracks.findIndex(t => t.id === focusedTrack.id) : -1;
  const gotoPart = useCallback((delta: number) => {
    const ts = tracksRef.current;
    if (ts.length === 0) return;
    setFocusedTrackId(prev => {
      const idx = ts.findIndex(t => t.id === prev);
      if (idx < 0) return prev;
      return ts[(idx + delta + ts.length) % ts.length].id;
    });
  }, []);
  const onOpenPart = useCallback((id: string) => setFocusedTrackId(id), []);
  const onShowPerf = useCallback(() => setShowPerf(true), []);
  const onCloseCreate = useCallback(() => setShowCreate(false), []);
  const onCloseHelp = useCallback(() => setShowHelp(false), []);
  const onCloseScore = useCallback(() => setShowFullScore(false), []);
  const onClosePart = useCallback(() => setFocusedTrackId(null), []);
  const onClosePerf = useCallback(() => setShowPerf(false), []);
  const onOpenScoreFromPart = useCallback(() => { setFocusedTrackId(null); setShowFullScore(true); }, []);
  const onOpenScore = useCallback(() => { setFocusedTrackId(null); setShowFullScore(true); }, []);
  const onCountIn = useCallback(() => setCountIn(v => !v), []);
  const onMetronome = useCallback(() => setMetronomeOn(v => !v), []);
  const onMasterMute = useCallback(() => setMasterMute(v => !v), []);
  const onBpm = useCallback((v: number) => setBpm(v), []);
  const tp = useMemo<TransportProps>(() => ({
    clock, isPlaying, onTogglePlay: togglePlay, onStop: stopPlayback,
    countIn, onCountIn, metronomeOn, onMetronome, metroVolume, onMetroVolume: setMetroVolume,
    masterMute, onMasterMute, loopEnabled, loopStart, loopEnd, onToggleLoop: toggleLoop,
    lite, onToggleLite: toggleLite, canUndo, onUndo: undo, bpm, onBpm,
  }), [clock, isPlaying, togglePlay, stopPlayback, countIn, onCountIn, metronomeOn, onMetronome, metroVolume, masterMute, onMasterMute, loopEnabled, loopStart, loopEnd, toggleLoop, lite, toggleLite, canUndo, undo, bpm, onBpm]);
  return (
    <div className="relative min-h-screen bg-zinc-100 dark:bg-[#07050d] p-2 sm:p-4 lg:p-6 text-zinc-900 dark:text-zinc-100 font-sans">
      <style>{`
@keyframes nx-pop { 0% { transform: scale(1) } 35% { transform: scale(1.4) } 100% { transform: scale(1) } }
@keyframes nx-blink { 0%,100% { opacity: 1 } 50% { opacity: .35 } }
@keyframes nx-drift-a { 0%,100% { transform: translate3d(0,0,0) } 50% { transform: translate3d(7%,5%,0) } }
@keyframes nx-drift-b { 0%,100% { transform: translate3d(0,0,0) } 50% { transform: translate3d(-8%,-6%,0) } }
@keyframes nx-toast { from { opacity: 0; transform: translate(-50%, 14px) } to { opacity: 1; transform: translate(-50%, 0) } }
.nx-pop { animation: nx-pop .2s ease-out }
.nx-blink { animation: nx-blink 1s ease-in-out infinite }
.nx-drift-a { animation: nx-drift-a 44s ease-in-out infinite }
.nx-drift-b { animation: nx-drift-b 58s ease-in-out infinite }
.nx-toast { animation: nx-toast .28s cubic-bezier(.2,.9,.3,1.2) both }
@media (prefers-reduced-motion: reduce) { .nx-pop,.nx-blink,.nx-drift-a,.nx-drift-b,.nx-toast { animation: none } }
.nx-scroll::-webkit-scrollbar { height: 10px; width: 10px }
.nx-scroll::-webkit-scrollbar-track { background: rgba(139,92,246,.10); border-radius: 8px }
.nx-scroll::-webkit-scrollbar-thumb { background: linear-gradient(180deg, rgba(139,92,246,.75), rgba(217,70,239,.75)); border-radius: 8px; border: 2px solid transparent; background-clip: content-box }
.nx-scroll::-webkit-scrollbar-thumb:hover { background: linear-gradient(180deg, rgba(167,139,250,1), rgba(232,121,249,1)); background-clip: content-box }
.nx-scroll { scrollbar-width: thin; scrollbar-color: rgba(167,139,250,.8) rgba(139,92,246,.10) }
`}</style>
      <Backdrop quality={quality} drift={!isPlaying} />
      <div className="mx-auto max-w-7xl space-y-4 sm:space-y-6">
        {/* Cabecera */}
        <div className="bg-white/95 dark:bg-zinc-900/95 p-3 sm:p-4 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_8px_40px_-12px_rgba(88,28,135,.35)]">
          <div className="flex flex-wrap items-start gap-3">
            <div className="mr-auto">
              <h1 className="text-lg sm:text-2xl font-black tracking-tight flex items-center gap-2"><span className="bg-gradient-to-r from-violet-600 via-fuchsia-500 to-cyan-500 bg-clip-text text-transparent">Secuenciador NEXUS</span></h1>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1.5 pl-2 pr-2.5 py-1 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white shadow-[0_0_14px_rgba(139,92,246,.45)]"><span className="text-[8px] font-bold uppercase tracking-widest opacity-75">Compás</span><span className="font-mono text-sm font-black leading-none">{timeSig.beats}/{timeSig.division}</span></span>
                <span className="px-2 py-1 rounded-lg text-[10px] font-bold capitalize bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30">{FIGURE_NAMES[effFigure]}</span>
                {tuplet > 1 && <button onClick={openCreate} title="Grupo irregular activo · clic para ajustar" className="px-2 py-1 rounded-lg text-[10px] font-bold capitalize bg-orange-500/15 text-orange-700 dark:text-orange-300 border border-orange-500/30 hover:brightness-110 transition touch-manipulation">{TUPLET_NAMES[tuplet]} {tuplet}:{meter.normal}</button>}
                {timeMap.swing > 50 && <button onClick={openCreate} title="Swing de interpretación (la partitura se escribe recta) · clic para ajustar" className="px-2 py-1 rounded-lg text-[10px] font-bold bg-teal-500/15 text-teal-700 dark:text-teal-300 border border-teal-500/30 hover:brightness-110 transition touch-manipulation">Swing {timeMap.swing}% · {swingLevel === "8n" ? "♪" : "♬"}</button>}
                <span className="px-2 py-1 rounded-lg text-[10px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">{measures} {compasesWord(measures)}</span>
                {meter.compound && <span className="px-2 py-1 rounded-lg text-[10px] font-bold bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300 border border-fuchsia-500/30">compuesto</span>}
                {loopEnabled && <span className="px-2 py-1 rounded-lg text-[10px] font-bold bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-500/30">⟲ {loopStart}–{loopEnd}</span>}
                {anySolo && <span className="px-2 py-1 rounded-lg text-[10px] font-bold bg-amber-400/20 text-amber-700 dark:text-amber-300 border border-amber-400/40">Solo activo</span>}
                {figureFocus && <span className="px-2 py-1 rounded-lg text-[10px] font-bold text-white capitalize" style={{ background: FIGURE_STYLE[figureFocus].solid }}>Resaltando: {FIGURE_NAMES[figureFocus]}</span>}
                {lite && <span className="px-2 py-1 rounded-lg text-[10px] font-bold bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30">⚡ Ligero</span>}
                <CapacityBadge perf={perf} trackCount={tracks.length} onOpen={onShowPerf} />
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button onClick={onShowPerf} title="Rendimiento medido y límite de pistas" className="h-10 w-10 flex items-center justify-center rounded-full bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 text-zinc-500 dark:text-zinc-300 hover:text-cyan-600 hover:border-cyan-400 transition touch-manipulation"><GaugeIcon /></button>
              <button onClick={() => setShowHelp(true)} title="Guía de valores y lectura" className="h-10 w-10 flex items-center justify-center rounded-full bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 text-zinc-500 dark:text-zinc-300 hover:text-violet-600 hover:border-violet-400 transition touch-manipulation"><HelpIcon /></button>
              <button onClick={onOpenScore} title="Abrir el score del director (y exportar desde allí)" className="h-10 px-4 rounded-full text-sm font-bold border border-cyan-400/60 text-cyan-700 dark:text-cyan-200 bg-cyan-500/10 hover:bg-cyan-500/20 transition flex items-center gap-2 touch-manipulation"><ScoreIcon size={16} /><span className="hidden sm:inline">Score</span></button>
              <button onClick={openCreate} className="h-10 px-4 rounded-full text-sm font-bold text-white bg-gradient-to-r from-violet-600 via-fuchsia-600 to-violet-600 hover:brightness-110 transition shadow-[0_0_22px_rgba(139,92,246,.45)] flex items-center gap-2 touch-manipulation">🎲 <span className="hidden sm:inline">Crear patrón</span></button>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 sm:gap-3 bg-zinc-100/90 dark:bg-zinc-950/80 p-2 rounded-xl border border-zinc-200 dark:border-zinc-800">
            <TransportBar {...tp} />
          </div>
        </div>
        <ReadingLegend effIdx={effIdx} meter={meter} view={view} onView={patchView} focus={figureFocus} onFocus={setFigureFocus} counts={figureCounts} onReset={resetView} />
        <GridPanel
          renderer={renderer}
          tracks={deferredTracks} notations={notations} hitCounts={hitCounts} anySolo={anySolo}
          meter={meter} effFigure={effFigure} totalSteps={totalSteps} measures={measures}
          view={view} figureFocus={figureFocus} lite={lite}
          loopEnabled={loopEnabled} loopStart={loopStart} loopEnd={loopEnd}
          onLoopChange={onLoopChange}
          stepToggleFor={stepToggleFor} notationEditFor={notationEditFor}
          toggleFlag={toggleFlag} updateTrack={updateTrack} removeTrack={removeTrack}
          onOpenPart={onOpenPart}
          onAddTrack={addTrack} onClearPatterns={clearPatterns} onShowPerf={onShowPerf} onToggleLite={toggleLite}
          maxTracks={maxTracks} perfReady={perf.ready}
          gridStatsRef={gridStatsRef}
        />
        {showCreate && (
          <CreateModal
            tracks={tracks} meter={meter} effIdx={effIdx} effFigure={effFigure} tuplet={tuplet}
            timeSig={timeSig} setTimeSig={setTimeSig}
            baseFigure={baseFigure} setBaseFigure={setBaseFigure}
            measures={measures} setMeasures={setMeasures}
            setTuplet={setTuplet}
            swing={swing} setSwing={setSwing} swingLevel={swingLevel} setSwingLevel={setSwingLevel}
            totalSteps={totalSteps} stepsPerSecond={stepsPerSecond}
            maxTracks={maxTracks} freeSlots={freeSlots} perfReady={perf.ready} capacitySource={perf.capacity.source}
            onApply={applyRandom} onClose={onCloseCreate}
          />
        )}
        {showHelp && <HelpModal effIdx={effIdx} effFigure={effFigure} tuplet={tuplet} onClose={onCloseHelp} />}
        {showFullScore && (
          <ScoreModal
            clock={clock} renderer={renderer} tp={tp}
            tracks={tracks} notations={notations} meter={meter} measures={measures} effIdx={effIdx} bpm={bpm}
            timeSig={timeSig} tuplet={tuplet} swingPct={timeMap.swing}
            loopEnabled={loopEnabled} loopStart={loopStart} loopEnd={loopEnd} onLoopTap={handleScoreLoopTap}
            notationEditFor={notationEditFor} toggleFlag={toggleFlag} anySolo={anySolo}
            onExport={exportFile} exporting={exporting} onClose={onCloseScore}
          />
        )}
        {focusedTrack && (
          <PartModal
            clock={clock} renderer={renderer} tp={tp}
            track={focusedTrack} partIdx={focusedIdx} partTotal={tracks.length}
            audible={anySolo ? focusedTrack.solo : !focusedTrack.muted}
            notation={notations[focusedIdx] ?? []}
            meter={meter} measures={measures} effIdx={effIdx} bpm={bpm} timeSig={timeSig} tuplet={tuplet}
            loopEnabled={loopEnabled} loopStart={loopStart} loopEnd={loopEnd} onLoopTap={handleScoreLoopTap}
            onEdit={notationEditFor(focusedTrack.id)} toggleFlag={toggleFlag}
            onExport={(scope) => exportFile(scope, focusedTrack.id)} exporting={exporting}
            onGoto={gotoPart} onOpenScore={onOpenScoreFromPart} onClose={onClosePart}
          />
        )}
        {showPerf && (
          <CapacityPanel perf={perf} trackCount={tracks.length} lite={lite} onLite={setLiteValue} quality={quality} onQuality={setQuality} autoTune={autoTune} onAutoTune={setAutoTune} onClose={onClosePerf} visibleSteps={Math.min(gridStatsRef.current.visibleSteps, totalSteps)} totalSteps={totalSteps} stepsPerSecond={stepsPerSecond} effFigureName={FIGURE_NAMES[effFigure]} measures={measures} />
        )}
        {toast && (
          <div className="fixed bottom-4 left-1/2 z-[60] nx-toast" style={{ transform: "translateX(-50%)" }}>
            <div className="flex items-center gap-3 px-4 py-2.5 rounded-full bg-zinc-900/95 text-white border border-violet-500/40 shadow-[0_0_30px_rgba(139,92,246,.45)]">
              {exporting && <span className="w-3.5 h-3.5 rounded-full border-2 border-cyan-300 border-t-transparent animate-spin" />}
              <span className="text-sm font-semibold whitespace-nowrap">{toast.msg}</span>
              {toast.action && (<button onClick={() => { toast.action?.fn(); setToast(null); }} className="text-xs font-bold text-cyan-300 hover:text-cyan-200 underline underline-offset-2 touch-manipulation">{toast.action.label}</button>)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}