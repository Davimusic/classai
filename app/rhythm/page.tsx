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
// SECUENCIADOR NEXUS · dinámica por golpe + FORMA MUSICAL REAL + EVALUACIÓN
//   · steps:(0|1|2|3)[] · arts:(0|1|2)[] · vels[]  (acento / ghost / staccato)
//   · CALDERÓN POR PASO · REPETICIONES ‖: :‖ · CAMBIOS DE TEMPO reales.
//   · Anacrusa, compás final incompleto, cambios de compás, casillas 1ª/2ª.
//   · EVALUACIÓN DE LECTURA: tapping / micrófono · dictado · test de lectura.
//   · rAF externo a React · notación incremental · virtualización doble.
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
/** 0 = silencio · 1 = normal · 2 = acento · 3 = ghost */
type StepValue = 0 | 1 | 2 | 3;
/** 0 = normal · 1 = staccato · 2 = tenuto */
type Articulation = 0 | 1 | 2;
interface Track { id: string; type: InstrumentType; label: string; emoji: string; volume: number; muted: boolean; solo: boolean; steps: StepValue[]; cuts: boolean[]; arts: Articulation[]; vels: number[]; }
interface Dynamics { on: boolean; accent: number; ghost: number; staccato: number; gate: number; humanize: number; }
const DEFAULT_DYN: Dynamics = { on: true, accent: 1.35, ghost: 0.35, staccato: 0.45, gate: 1, humanize: 0 };
const LEVEL_NAMES: Record<StepValue, string> = { 0: "silencio", 1: "normal", 2: "acento", 3: "ghost" };
const ART_NAMES: Record<Articulation, string> = { 0: "normal", 1: "staccato", 2: "tenuto" };
// ── FORMA ──
interface FormMod { beats?: number; division?: number; tempo?: number; repeatStart?: boolean; repeatEnd?: boolean; ending?: 0 | 1 | 2 }
/** fermatas: paso global → intensidad 1 (breve) · 2 (normal) · 3 (largo) */
interface Form { pickup: number; shortFinal: boolean; mods: Record<number, FormMod>; fermatas: Record<number, number> }
const DEFAULT_FORM: Form = { pickup: 0, shortFinal: false, mods: {}, fermatas: {} };
interface Segment { idx: number; start: number; steps: number; meter: Meter; kind: "pickup" | "full" | "final"; tempo: number; repeatStart: boolean; repeatEnd: boolean; ending: 0 | 1 | 2 }
interface SegMap { segs: Segment[]; totalSteps: number; segOf: Int32Array; inSeg: Int32Array }
const FERMATA_NAMES = ["sin calderón", "calderón breve", "calderón normal", "calderón largo"];
const FERMATA_BEATS = [0, 0.5, 1, 2];
const DURATION_QUARTERS: Record<string, number> = { "1n": 4, "2n": 2, "4n": 1, "8n": 0.5, "16n": 0.25, "32n": 0.125, "64n": 0.0625 };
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
const FERM_H = 26;
const HEAD_H = 66;
const NOTATION_H_BASE = 96;
const STEP_H = 44;
const VEL_H = 26;
const WIN_BLOCK = 16;
const WIN_OVERSCAN = 12;
const TRACK_OVERSCAN = 2;
const GRID_MAX_H = "min(72vh, 780px)";
const SETTINGS_KEY = "nexus-create-settings-v2";
const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const compasesWord = (n: number) => (n === 1 ? "compás" : "compases");
const fmtMs = (v: number) => (v >= 10 ? v.toFixed(0) : v >= 1 ? v.toFixed(1) : v.toFixed(2));
const fmtPct = (v: number) => (v >= 10 ? String(Math.round(v)) : v.toFixed(1));
const isPow2 = (n: number) => n > 0 && (n & (n - 1)) === 0;
const defVel = (type: InstrumentType) => INSTRUMENTS[type].velocity ?? 0.9;
function figureSteps(figure: Figure, dotted: boolean, effIdx: number): number {
const base = Math.pow(2, effIdx - FIGURE_ORDER.indexOf(figure));
return dotted ? base * 1.5 : base;
}
const newTrackId = () => Math.random().toString(36).slice(2, 11);
function createTrack(type: InstrumentType, total: number, id: string): Track {
const inst = INSTRUMENTS[type];
return { id, type, label: inst.label, emoji: inst.emoji, volume: -5, muted: false, solo: false, steps: new Array(total).fill(0), cuts: new Array(total).fill(false), arts: new Array(total).fill(0), vels: new Array(total).fill(inst.velocity ?? 0.9) };
}
function seedTrack(id: string, type: InstrumentType, volume: number, total: number, pattern: [number, StepValue][], arts: [number, Articulation][] = [], label?: string): Track {
const t = createTrack(type, total, id);
t.volume = volume;
if (label) t.label = label;
pattern.forEach(([i, v]) => { if (i < total) t.steps[i] = v; });
arts.forEach(([i, a]) => { if (i < total) t.arts[i] = a; });
return t;
}
const slugify = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
// ═══════════════════════════════════════════════════════════════════════════
// DINÁMICA POR GOLPE
// ═══════════════════════════════════════════════════════════════════════════
function levelMul(lv: StepValue, dyn: Dynamics): number {
if (!dyn.on) return 1;
return lv === 2 ? dyn.accent : lv === 3 ? dyn.ghost : 1;
}
function hitVel(t: Track, step: number, dyn: Dynamics, jitter = true): number {
const base = t.vels?.[step] ?? defVel(t.type);
let v = base * levelMul((t.steps[step] ?? 0) as StepValue, dyn);
if (dyn.on && jitter && dyn.humanize > 0) v *= 1 + (Math.random() * 2 - 1) * dyn.humanize;
return clamp(v, 0.02, 1);
}
function midiVel(t: Track, step: number, dyn: Dynamics): number {
const gain = Math.pow(10, t.volume / 20);
return clamp(Math.round(hitVel(t, step, dyn, false) * gain * 127), 1, 127);
}
// ═══════════════════════════════════════════════════════════════════════════
// RELOJ ÚNICO
// ═══════════════════════════════════════════════════════════════════════════
interface FrameInfo { step: number; intStep: number; playing: boolean; countIn: number; dt: number; pass: number }
interface ReadoutSnap { measure: number; beat: number; syll: string; countIn: number; playing: boolean; total: number; groups: number; tempo: number; pass: number }
const IDLE_SNAP: ReadoutSnap = { measure: 0, beat: 0, syll: "–", countIn: 0, playing: false, total: 1, groups: 4, tempo: 90, pass: 1 };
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
if (s.measure === n.measure && s.beat === n.beat && s.syll === n.syll && s.countIn === n.countIn && s.playing === n.playing && s.total === n.total && s.groups === n.groups && s.tempo === n.tempo && s.pass === n.pass) return;
this.snap = n;
this.stateSubs.forEach(cb => cb());
};
}
// ═══════════════════════════════════════════════════════════════════════════
// ICONOS MUSICALES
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
/** Calderón real: arco con punto dentro */
const FermataGlyph = ({ size = 18, color = "currentColor" }: { size?: number; color?: string }) => (
<svg width={size} height={size} viewBox="0 0 24 24" fill="none"><path d="M3 19 C3 5.5, 21 5.5, 21 19" stroke={color} strokeWidth="2.3" strokeLinecap="round" /><circle cx="12" cy="15.6" r="2.3" fill={color} /></svg>
);
/** Marca metronómica real: negra + "= N" */
const TempoMarkIcon = ({ bpm, size = 13, color = "currentColor" }: { bpm: number; size?: number; color?: string }) => (
<span className="inline-flex items-center gap-[2px] leading-none" style={{ color }}>
<svg width={size} height={size + 3} viewBox="0 0 14 17" fill="none"><ellipse cx="4.6" cy="13.4" rx="4.1" ry="3" transform="rotate(-18 4.6 13.4)" fill={color} /><rect x="8" y="1.5" width="1.5" height="12" fill={color} /></svg>
<span className="font-bold tabular-nums" style={{ fontSize: size - 1 }}>= {bpm}</span>
</span>
);
// ═══════════════════════════════════════════════════════════════════════════
// MOTOR DE NOTACIÓN
// ═══════════════════════════════════════════════════════════════════════════
interface Candidate { figure: Figure; dotted: boolean; steps: number }
interface Meter { beats: number; division: number; effIdx: number; unitSteps: number; beatSteps: number; measureSteps: number; groups: number; compound: boolean; weights: number[]; candidates: Candidate[]; k: number; normal: number; figIdx: number; beatQuarters: number; stepQuarters: number; }
interface TupletInfo { k: number; normal: number; group: number; first: boolean; last: boolean }
interface NotationElement { type: "note" | "rest"; figure: Figure; dotted: boolean; tied: boolean; measureRest: boolean; startStep: number; endStep: number; onsetStep: number; tuplet?: TupletInfo; level: StepValue; art: Articulation; vel: number; segIdx: number; fermata: number }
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
function notationMeasureBinary(t: Track, m: Meter, off: number, len: number, segIdx: number): NotationElement[] {
const out: NotationElement[] = [];
const steps = t.steps, cuts = t.cuts;
const onsets: number[] = [];
for (let i = 0; i < len; i++) if (steps[off + i]) onsets.push(i);
const onsetData = (o: number) => ({ level: (steps[off + o] ?? 0) as StepValue, art: (t.arts?.[off + o] ?? 0) as Articulation, vel: t.vels?.[off + o] ?? defVel(t.type) });
const pushRests = (from: number, to: number) => {
if (to <= from) return;
if (from === 0 && to === len && len === m.measureSteps) { out.push({ type: "rest", figure: "whole", dotted: false, tied: false, measureRest: true, startStep: off, endStep: off + to, onsetStep: off, level: 0, art: 0, vel: 0, segIdx, fermata: 0 }); return; }
let pos = from;
for (const c of splitSpan(from, to, m, "rest")) { out.push({ type: "rest", figure: c.figure, dotted: c.dotted, tied: false, measureRest: false, startStep: off + pos, endStep: off + pos + c.steps, onsetStep: off + pos, level: 0, art: 0, vel: 0, segIdx, fermata: 0 }); pos += c.steps; }
};
const pushNote = (from: number, to: number) => {
let pos = from;
const d = onsetData(from);
splitSpan(from, to, m, "note").forEach((c, idx) => { out.push({ type: "note", figure: c.figure, dotted: c.dotted, tied: idx > 0, measureRest: false, startStep: off + pos, endStep: off + pos + c.steps, onsetStep: off + from, level: d.level, art: d.art, vel: d.vel, segIdx, fermata: 0 }); pos += c.steps; });
};
if (onsets.length === 0) pushRests(0, len);
else {
pushRests(0, onsets[0]);
onsets.forEach((o, idx) => {
const nextOnset = idx + 1 < onsets.length ? onsets[idx + 1] : len;
let end = nextOnset;
for (let c = o + 1; c < nextOnset; c++) { if (cuts?.[off + c]) { end = c; break; } }
pushNote(o, end);
pushRests(end, nextOnset);
});
}
return out;
}
function markTupletEnds(out: NotationElement[]) {
for (let i = 0; i < out.length; i++) {
const t2 = out[i].tuplet; if (!t2) continue;
const prev = out[i - 1]?.tuplet; const next = out[i + 1]?.tuplet;
if (!prev || prev.group !== t2.group) t2.first = true;
if (!next || next.group !== t2.group) t2.last = true;
}
}
function notationMeasureTuplet(t: Track, m: Meter, off: number, len: number, segIdx: number): NotationElement[] {
const out: NotationElement[] = [];
const steps = t.steps, cuts = t.cuts;
const k = m.k, figIdx = m.figIdx;
const beatFig = FIGURE_ORDER[clamp(Math.round(Math.log2(m.division)), 0, 6)];
const beatDotted = m.compound;
const onsets: number[] = [];
for (let i = 0; i < len; i++) if (steps[off + i]) onsets.push(i);
if (onsets.length === 0) {
if (len === m.measureSteps) { out.push({ type: "rest", figure: "whole", dotted: false, tied: false, measureRest: true, startStep: off, endStep: off + len, onsetStep: off, level: 0, art: 0, vel: 0, segIdx, fermata: 0 }); return out; }
let pos = 0;
while (pos < len) {
const b = Math.floor(pos / k), a = pos, z = Math.min(len, (b + 1) * k);
for (const c of splitTupletSpan(a - b * k, z - b * k, k)) {
const base = c.dotted ? (c.steps * 2) / 3 : c.steps;
const f = FIGURE_ORDER[Math.max(0, figIdx - Math.round(Math.log2(base)))];
out.push({ type: "rest", figure: f, dotted: c.dotted, tied: false, measureRest: false, startStep: off + pos, endStep: off + pos + c.steps, onsetStep: off + pos, tuplet: { k, normal: m.normal, group: segIdx * m.groups + b, first: false, last: false }, level: 0, art: 0, vel: 0, segIdx, fermata: 0 });
pos += c.steps;
}
}
markTupletEnds(out);
return out;
}
const spans: { kind: "note" | "rest"; from: number; to: number }[] = [];
if (onsets[0] > 0) spans.push({ kind: "rest", from: 0, to: onsets[0] });
onsets.forEach((o, idx) => {
const next = idx + 1 < onsets.length ? onsets[idx + 1] : len;
let end = next;
for (let c = o + 1; c < next; c++) { if (cuts?.[off + c]) { end = c; break; } }
spans.push({ kind: "note", from: o, to: end });
if (end < next) spans.push({ kind: "rest", from: end, to: next });
});
for (const sp of spans) {
const d = sp.kind === "note" ? { level: (steps[off + sp.from] ?? 0) as StepValue, art: (t.arts?.[off + sp.from] ?? 0) as Articulation, vel: t.vels?.[off + sp.from] ?? defVel(t.type) } : { level: 0 as StepValue, art: 0 as Articulation, vel: 0 };
let pos = sp.from; let pieceIdx = 0;
while (pos < sp.to) {
const b = Math.floor(pos / k);
const a = Math.max(pos, b * k);
const z = Math.min(sp.to, (b + 1) * k);
const group = segIdx * m.groups + b;
if (a === b * k && z === (b + 1) * k) {
out.push({ type: sp.kind, figure: beatFig, dotted: beatDotted, tied: sp.kind === "note" && pieceIdx > 0, measureRest: false, startStep: off + a, endStep: off + z, onsetStep: off + sp.from, level: d.level, art: d.art, vel: d.vel, segIdx, fermata: 0 });
pieceIdx++; pos = z;
} else {
for (const c of splitTupletSpan(a - b * k, z - b * k, k)) {
const base = c.dotted ? (c.steps * 2) / 3 : c.steps;
const f = FIGURE_ORDER[Math.max(0, figIdx - Math.round(Math.log2(base)))];
out.push({ type: sp.kind, figure: f, dotted: c.dotted, tied: sp.kind === "note" && pieceIdx > 0, measureRest: false, startStep: off + pos, endStep: off + pos + c.steps, onsetStep: off + sp.from, tuplet: { k, normal: m.normal, group, first: false, last: false }, level: d.level, art: d.art, vel: d.vel, segIdx, fermata: 0 });
pos += c.steps; pieceIdx++;
}
}
}
}
markTupletEnds(out);
return out;
}
/** Marca el calderón sobre la figura (nota O silencio) que contiene ese paso */
function applyFermatas(els: NotationElement[], fermatas: Record<number, number>, from: number, to: number) {
for (const key in fermatas) {
const s = Number(key);
if (s < from || s >= to) continue;
const f = clamp(fermatas[s] ?? 0, 0, 3);
if (!f) continue;
const el = els.find(e => s >= e.startStep && s < e.endStep);
if (el) el.fermata = Math.max(el.fermata, f);
}
}
function patternToNotation(t: Track, sm: SegMap, fermatas: Record<number, number>): NotationElement[] {
const out: NotationElement[] = [];
for (const s of sm.segs) {
const fn = s.meter.k > 1 ? notationMeasureTuplet : notationMeasureBinary;
const per = fn(t, s.meter, s.start, s.steps, s.idx);
applyFermatas(per, fermatas, s.start, s.start + s.steps);
out.push(...per);
}
return out;
}
function sameSlice(a: boolean[] | undefined, b: boolean[] | undefined, off: number, len: number): boolean {
for (let i = 0; i < len; i++) if (!!a?.[off + i] !== !!b?.[off + i]) return false;
return true;
}
function sameNums(a: number[] | undefined, b: number[] | undefined, off: number, len: number): boolean {
for (let i = 0; i < len; i++) if ((a?.[off + i] ?? 0) !== (b?.[off + i] ?? 0)) return false;
return true;
}
class NotationEngine {
private cache = new Map<string, { sig: string; steps: StepValue[]; cuts: boolean[]; arts: Articulation[]; vels: number[]; per: NotationElement[][]; out: NotationElement[] }>();
get(track: Track, sm: SegMap, fermatas: Record<number, number>): NotationElement[] {
const fsig = Object.keys(fermatas).sort((a, b) => Number(a) - Number(b)).map(k => `${k}:${fermatas[Number(k)]}`).join(",");
const sig = sm.segs.map(s => `${s.start}:${s.steps}:${s.meter.beats}/${s.meter.division}:${s.meter.k}`).join("|") + "#" + fsig;
const c = this.cache.get(track.id);
if (c && c.sig === sig && c.steps === track.steps && c.cuts === track.cuts && c.arts === track.arts && c.vels === track.vels) return c.out;
const per: NotationElement[][] = [];
for (const s of sm.segs) {
const fn = s.meter.k > 1 ? notationMeasureTuplet : notationMeasureBinary;
const reuse = c && c.sig === sig && c.per[s.idx]
&& sameNums(c.steps, track.steps, s.start, s.steps) && sameSlice(c.cuts, track.cuts, s.start, s.steps)
&& sameNums(c.arts, track.arts, s.start, s.steps) && sameNums(c.vels, track.vels, s.start, s.steps);
if (reuse) per.push(c.per[s.idx]);
else {
const arr = fn(track, s.meter, s.start, s.steps, s.idx);
applyFermatas(arr, fermatas, s.start, s.start + s.steps);
per.push(arr);
}
}
const out: NotationElement[] = [];
for (const p of per) out.push(...p);
this.cache.set(track.id, { sig, steps: track.steps, cuts: track.cuts, arts: track.arts, vels: track.vels, per, out });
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
// SEGMENT MAP
// ═══════════════════════════════════════════════════════════════════════════
function buildSegMap(form: Form, measures: number, beats: number, division: number, binEffIdx: number, tuplet: number, bpm: number): SegMap {
const segs: Segment[] = [];
const cache = new Map<string, Meter>();
let start = 0, tempo = bpm;
for (let i = 0; i < measures; i++) {
const mod = form.mods[i] ?? {};
const b = clamp(mod.beats ?? beats, 1, 12), d = mod.division ?? division;
const key = `${b}/${d}`;
let m = cache.get(key);
if (!m) { m = makeMeter(b, d, binEffIdx, tuplet); cache.set(key, m); }
let steps = m.measureSteps;
let kind: Segment["kind"] = "full";
if (i === 0 && form.pickup > 0) { steps = clamp(form.pickup, 1, Math.max(1, m.measureSteps - 1)); kind = "pickup"; }
else if (i === measures - 1 && form.shortFinal && form.pickup > 0 && measures > 1) { steps = clamp(m.measureSteps - form.pickup, 1, m.measureSteps); kind = "final"; }
if (mod.tempo && mod.tempo > 0) tempo = clamp(Math.round(mod.tempo), 30, 260);
segs.push({ idx: i, start, steps, meter: m, kind, tempo, repeatStart: !!mod.repeatStart, repeatEnd: !!mod.repeatEnd, ending: (mod.ending ?? 0) as 0 | 1 | 2 });
start += steps;
}
const segOf = new Int32Array(Math.max(1, start));
const inSeg = new Int32Array(Math.max(1, start));
segs.forEach(s => { for (let i = 0; i < s.steps; i++) { segOf[s.start + i] = s.idx; inSeg[s.start + i] = i; } });
return { segs, totalSteps: start, segOf, inSeg };
}
function segSignature(sm: SegMap): string { return sm.segs.map(s => `${s.steps}:${s.meter.beats}/${s.meter.division}:${s.meter.beatSteps}:${s.meter.groups}`).join("|"); }
// ═══════════════════════════════════════════════════════════════════════════
// MAPA DE TIEMPO · el calderón estira el paso donde se coloca
// ═══════════════════════════════════════════════════════════════════════════
interface TimeMap { q: Float64Array; ticks: Float64Array; ppq: number; totalSteps: number; swing: number; swingLevel: SwingLevel }
function swingAvailable(m: Meter, level: SwingLevel): boolean {
if (m.k !== 1) return false;
const unit = Math.pow(2, m.effIdx) / (level === "8n" ? 8 : 16);
return Number.isInteger(unit) && unit >= 1 && m.beatSteps % (unit * 2) === 0;
}
function buildTimeMap(sm: SegMap, fermatas: Record<number, number>, swing: number, level: SwingLevel): TimeMap {
const total = sm.totalSteps;
const q = new Float64Array(total + 1);
let base = 0;
let anySwing = false;
for (const s of sm.segs) {
const m = s.meter;
for (let i = 0; i < s.steps; i++) q[s.start + i] = base + i * m.stepQuarters;
if (swingAvailable(m, level) && swing > 50 && s.steps >= 2) {
const unit = Math.pow(2, m.effIdx) / (level === "8n" ? 8 : 16);
const pair = unit * 2;
const r = clamp(swing, 50, 75) / 100;
for (let p = 0; p + pair <= s.steps; p += pair) {
const q0 = q[s.start + p]; const dur = pair * m.stepQuarters;
for (let j = 1; j < pair; j++) {
const rel = j / pair;
const w = rel < 0.5 ? rel * 2 * r : r + (rel - 0.5) * 2 * (1 - r);
q[s.start + p + j] = q0 + w * dur;
}
}
anySwing = true;
}
base += s.steps * m.stepQuarters;
// calderones de este compás: estiran el paso exacto donde están
for (let i = 0; i < s.steps; i++) {
const g = s.start + i;
const f = clamp(fermatas[g] ?? 0, 0, 3);
if (!f) continue;
const hold = FERMATA_BEATS[f] * m.beatQuarters;
for (let j = g + 1; j <= total; j++) q[j] += hold;
base += hold;
}
}
q[total] = base;
let ppq = 480;
const needs = Array.from(new Set(sm.segs.map(s => s.meter.k > 1 ? s.meter.division * s.meter.k : Math.pow(2, s.meter.effIdx))));
const ok = (p: number) => needs.every(n => ((p * 4) % n) === 0);
while (!ok(ppq) && ppq < 20160) ppq += 480;
const ticks = new Float64Array(total + 1);
for (let i = 0; i <= total; i++) ticks[i] = Math.round(q[i] * ppq);
return { q, ticks, ppq, totalSteps: total, swing: anySwing ? swing : 50, swingLevel: level };
}
function stepAtTick(T: Float64Array, len: number, t: number): number {
if (t <= 0) return 0;
if (t >= T[len]) return len;
let lo = 0, hi = len;
while (lo + 1 < hi) { const mid = (lo + hi) >> 1; if (T[mid] <= t) lo = mid; else hi = mid; }
const d = T[hi] - T[lo];
return lo + (d > 0 ? (t - T[lo]) / d : 0);
}
function buildPlayOrder(segs: Segment[]): { occ: number[]; passes: number[] } {
const occ: number[] = []; const passes: number[] = [];
let i = 0, pass = 1, from = -1, guard = 0;
while (i < segs.length && guard++ < 8192) {
const s = segs[i];
if (s.repeatStart && from < 0) from = i;
const skip = s.ending !== 0 && from >= 0 && s.ending !== pass;
if (!skip) { occ.push(i); passes.push(pass); }
if (s.repeatEnd && from >= 0) {
if (pass === 1) { pass = 2; i = from; continue; }
pass = 1; from = -1;
}
i++;
}
if (!occ.length) segs.forEach(s => { occ.push(s.idx); passes.push(1); });
return { occ, passes };
}
interface PlayMap { steps: Int32Array; ticks: Float64Array; qs: Float64Array; segAt: Int32Array; passAt: Int32Array; len: number; totalTicks: number; totalQ: number }
function buildPlayMap(sm: SegMap, map: TimeMap, occ: number[], passes: number[]): PlayMap {
let len = 0;
occ.forEach(si => { len += sm.segs[si]?.steps ?? 0; });
len = Math.max(1, len);
const steps = new Int32Array(len), segAt = new Int32Array(len), passAt = new Int32Array(len);
const qs = new Float64Array(len + 1), ticks = new Float64Array(len + 1);
let p = 0, tq = 0;
occ.forEach((si, k) => {
const s = sm.segs[si]; if (!s) return;
const q0 = map.q[s.start];
for (let i = 0; i < s.steps && p < len; i++) {
steps[p] = s.start + i; segAt[p] = si; passAt[p] = passes[k] ?? 1;
qs[p] = tq + (map.q[s.start + i] - q0);
p++;
}
tq += map.q[s.start + s.steps] - q0;
});
for (; p < len; p++) { steps[p] = steps[Math.max(0, p - 1)] ?? 0; qs[p] = tq; }
qs[len] = tq;
for (let i = 0; i <= len; i++) ticks[i] = Math.round(qs[i] * map.ppq);
return { steps, ticks, qs, segAt, passAt, len, totalTicks: ticks[len], totalQ: tq };
}
function hitRoomQ(t: Track, step: number, map: TimeMap, sm: SegMap): number {
const seg = sm.segs[sm.segOf[step]] ?? sm.segs[0];
if (!seg) return 0.25;
const end = seg.start + seg.steps;
let limit = end;
for (let i = step + 1; i < end; i++) { if (t.steps[i] || t.cuts?.[i]) { limit = i; break; } }
return Math.max(seg.meter.stepQuarters * 0.5, map.q[limit] - map.q[step]);
}
function hitDurQ(t: Track, step: number, map: TimeMap, sm: SegMap, dyn: Dynamics): number {
const room = hitRoomQ(t, step, map, sm);
const instQ = DURATION_QUARTERS[INSTRUMENTS[t.type].duration] ?? 0.25;
const art = dyn.on ? ((t.arts?.[step] ?? 0) as Articulation) : 0;
if (art === 1) return Math.max(0.03, Math.min(instQ, room) * dyn.staccato);
if (art === 2) return Math.max(0.03, room * 0.98);
return Math.max(0.03, Math.min(instQ, room) * dyn.gate);
}
interface PulseEvent { time: number; step: number; tracks: string[]; countIn?: number; vel?: number }
// ═══════════════════════════════════════════════════════════════════════════
// RENDERIZADOR DE REPRODUCCIÓN
// ═══════════════════════════════════════════════════════════════════════════
interface RendererConfig {
sm: SegMap; play: PlayMap; offsetTicks: number; loop: boolean;
ids: string[]; notations: NotationElement[][]; notationIdx: Int32Array[];
lite: boolean; reducedFx: boolean;
}
class PlaybackRenderer {
cfg: RendererConfig | null = null;
playing = false;
queue: PulseEvent[] = [];
pausedPos = -1; lastPos = -1; pausedStep = -1; countInVal = 0; passVal = 1;
userScrolledAt = 0; viewportPx = 900;
perfActive = false; syncMs = 0;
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
this.queue.length = 0; this.pausedPos = -1; this.lastPos = -1; this.pausedStep = -1;
this.countInVal = 0; this.passVal = 1; this.flash.clear();
}
start() {
this.last = now(); this.wdLast = this.last;
const loop = () => { this.tick(); this.raf = requestAnimationFrame(loop); };
this.raf = requestAnimationFrame(loop);
}
stop() { cancelAnimationFrame(this.raf); }
private leadSeconds(): number {
let la = 0;
try { la = Number(Tone.getContext().lookAhead) || 0; } catch { la = 0; }
return Math.max(0, la) + this.syncMs / 1000;
}
private audibleTime(): number {
let ct = 0;
try { ct = Tone.getContext().currentTime; } catch { ct = Tone.now(); }
return ct - this.syncMs / 1000;
}
private tick() {
const t = now();
const dt = Math.min(64, t - this.last); this.last = t;
if (this.perfActive && this.onPerfFrame) this.onPerfFrame(dt);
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
const audioNow = this.audibleTime();
const q = this.queue;
let drained = false;
while (q.length && q[0].time <= audioNow) {
const ev = q.shift()!;
drained = true;
if (ev.countIn !== undefined) this.countInVal = ev.countIn;
if (ev.step >= 0 && !cfg.reducedFx) for (const id of ev.tracks) this.flash.set(id, 0.35 + 0.65 * (ev.vel ?? 0.8));
}
const play = cfg.play;
let pos = -1;
if (playing) {
const rate = (Math.max(1, Tone.Transport.bpm.value) / 60) * (play.totalTicks / Math.max(1e-6, play.totalQ));
const ticks = Tone.Transport.ticks - this.leadSeconds() * (isFinite(rate) && rate > 0 ? rate : 480);
if (ticks >= cfg.offsetTicks) {
let rel = ticks - cfg.offsetTicks;
if (cfg.loop && play.totalTicks > 0) rel = ((rel % play.totalTicks) + play.totalTicks) % play.totalTicks;
pos = stepAtTick(play.ticks, play.len, rel);
if (pos >= play.len) pos = play.len - 0.0001;
}
if (pos >= 0) { this.pausedPos = pos; this.lastPos = pos; this.passVal = play.passAt[Math.floor(pos)] ?? 1; }
} else if (this.pausedPos >= 0) pos = Math.min(this.pausedPos, play.len - 0.0001);
const pi = pos >= 0 ? Math.floor(pos) : -1;
const stepF = pi >= 0 ? (play.steps[pi] ?? 0) + (pos - pi) : -1;
if (stepF >= 0) this.pausedStep = stepF;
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
const sm = cfg.sm;
const seg = intStep >= 0 ? sm.segs[sm.segOf[intStep]] : undefined;
const inM = intStep >= 0 && seg ? sm.inSeg[intStep] : 0;
const syllNow = intStep >= 0 && seg ? countLabel(inM, seg.meter) : "";
const lbl = this.gridPlayLabelEl;
if (lbl && syllNow !== this.lastSyll) { lbl.textContent = syllNow; this.lastSyll = syllNow; }
this.clock.publish({
measure: seg ? seg.idx + 1 : 0,
beat: seg ? Math.floor(inM / seg.meter.beatSteps) + 1 : 0,
syll: intStep >= 0 ? syllNow : "–",
countIn: this.countInVal,
playing: playing && intStep >= 0,
total: sm.segs.length,
groups: seg ? seg.meter.groups : 4,
tempo: seg ? seg.tempo : 90,
pass: this.passVal,
});
if (playing || drained || scrollChanged || stepF >= 0) this.clock.emitFrame({ step: stepF, intStep, playing, countIn: this.countInVal, dt, pass: this.passVal });
}
}
// ═══════════════════════════════════════════════════════════════════════════
// MIDI
// ═══════════════════════════════════════════════════════════════════════════
const MIDI_CHANNEL = 9;
interface MidiOptions { gate?: number; respectMuteSolo?: boolean; markers?: boolean }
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
function renderMidiTrack(events: MidiEvent[]): number[] {
events.sort((a, b) => a.tick - b.tick || a.order - b.order);
const out: number[] = [];
let last = 0;
for (const ev of events) { pushBytes(out, writeVarLen(ev.tick - last)); pushBytes(out, ev.data); last = ev.tick; }
pushBytes(out, writeVarLen(0));
pushBytes(out, [0xff, 0x2f, 0x00]);
return out;
}
function tempoEvent(tick: number, bpm: number, order = 0): MidiEvent {
const mpb = Math.round(60000000 / clamp(bpm, 1, 400));
return { tick, order, data: [0xff, 0x51, 0x03, (mpb >> 16) & 255, (mpb >> 8) & 255, mpb & 255] };
}
function timeSigEvent(tick: number, m: Meter, order = 1): MidiEvent {
const clocks = Math.max(1, Math.round(24 * m.beatQuarters));
return { tick, order, data: [0xff, 0x58, 0x04, m.beats, Math.round(Math.log2(m.division)), clocks, 8] };
}
function generateMidi(tracks: Track[], sm: SegMap, map: TimeMap, play: PlayMap, bpm: number, scope: "part" | "score", trackId: string | undefined, opts: MidiOptions, dyn: Dynamics): Blob {
const { gate = 0.9, respectMuteSolo = true, markers = true } = opts;
const PPQ = map.ppq;
const totalTicks = play.totalTicks;
const MIDI_GAP = Math.max(2, Math.round(PPQ / 80));
let list = scope === "part" && trackId ? tracks.filter(t => t.id === trackId) : [...tracks];
if (scope === "score" && respectMuteSolo) {
const anySolo = list.some(t => t.solo);
const audible = list.filter(t => (anySolo ? t.solo : !t.muted));
if (audible.length > 0) list = audible;
}
const conductor: MidiEvent[] = [tempoEvent(0, sm.segs[0]?.tempo ?? bpm), timeSigEvent(0, sm.segs[0]?.meter ?? makeMeter(4, 4, 4, 1))];
conductor.push({ tick: 0, order: 2, data: midiMeta(0x03, APP_NAME) });
const m0 = sm.segs[0]?.meter;
const feelTxt = `${m0 && m0.k > 1 ? ` · ${TUPLET_NAMES[m0.k]} ${m0.k}:${m0.normal}` : ""}${map.swing > 50 ? ` · Swing ${map.swing}%` : ""}${dyn.on ? ` · Acento ${Math.round(dyn.accent * 100)}% · Ghost ${Math.round(dyn.ghost * 100)}%` : ""}`;
conductor.push({ tick: 0, order: 3, data: midiMeta(0x01, `Forma: ${sm.segs.length} compases${sm.segs[0]?.kind === "pickup" ? " con anacrusa" : ""}${feelTxt}`) });
let prevTempo = sm.segs[0]?.tempo ?? bpm;
let prevMeter = sm.segs[0]?.meter;
for (let p = 0; p < play.len; p++) {
const seg = sm.segs[play.segAt[p]];
if (!seg || play.steps[p] !== seg.start) continue;
if (seg.tempo !== prevTempo) { conductor.push(tempoEvent(play.ticks[p], seg.tempo, 4)); prevTempo = seg.tempo; }
if (seg.meter !== prevMeter) { conductor.push(timeSigEvent(play.ticks[p], seg.meter, 5)); prevMeter = seg.meter; }
if (markers) conductor.push({ tick: play.ticks[p], order: 6, data: midiMeta(0x06, `Compás ${seg.idx + 1}${play.passAt[p] > 1 ? ` (vuelta ${play.passAt[p]})` : ""}${seg.kind === "pickup" ? " · anacrusa" : ""}${seg.repeatStart ? " · abre repeticion" : ""}${seg.repeatEnd ? " · cierra repeticion" : ""}`) });
}
const chunks: number[][] = [renderMidiTrack(conductor)];
for (const track of list) {
const inst = INSTRUMENTS[track.type];
const note = inst.midiNote;
const events: MidiEvent[] = [
{ tick: 0, order: 0, data: midiMeta(0x03, track.label) },
{ tick: 0, order: 1, data: [0xc0 | MIDI_CHANNEL, 0x00] },
];
const hits: { start: number; nominal: number; vel: number }[] = [];
for (let p = 0; p < play.len; p++) {
const s = play.steps[p];
if (!track.steps[s]) continue;
const durTicks = Math.max(1, Math.round(hitDurQ(track, s, map, sm, dyn) * PPQ));
hits.push({ start: play.ticks[p], nominal: durTicks, vel: midiVel(track, s, dyn) });
}
hits.forEach((h, k) => {
const next = k + 1 < hits.length ? hits[k + 1].start : totalTicks;
const room = Math.max(1, next - h.start - MIDI_GAP);
const len = Math.max(1, Math.min(h.nominal, Math.round(room * gate)));
events.push({ tick: h.start, order: 3, data: [0x90 | MIDI_CHANNEL, note, h.vel] });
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
// MUSICXML · calderón en notas Y silencios, repeticiones y casillas reales
// ═══════════════════════════════════════════════════════════════════════════
function figureToMusicXMLType(figure: Figure): string {
const map: Record<Figure, string> = { whole: "whole", half: "half", quarter: "quarter", eighth: "eighth", sixteenth: "16th", thirtysecond: "32nd", sixtyfourth: "64th" };
return map[figure];
}
function generateMusicXML(tracks: Track[], sm: SegMap, fermatas: Record<number, number>, bpm: number, scope: "part" | "score", trackId: string | undefined, swing: number, swingLevel: SwingLevel, dyn: Dynamics): Blob {
const tracksToExport = scope === "part" && trackId ? tracks.filter(t => t.id === trackId) : tracks;
let divisions = 480;
const needs = Array.from(new Set(sm.segs.map(s => s.meter.k > 1 ? s.meter.division * s.meter.k : Math.pow(2, s.meter.effIdx))));
const ok = (d: number) => needs.every(n => (d * 4) % n === 0);
while (!ok(divisions) && divisions < 20160) divisions += 480;
const notations = tracksToExport.map(t => patternToNotation(t, sm, fermatas));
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
let prevMeter: Meter | undefined;
let prevTempo = 0;
sm.segs.forEach((seg, mi) => {
const measureEnd = seg.start + seg.steps;
const m = seg.meter;
const implicit = seg.kind !== "full";
xml += `<measure number="${seg.idx + 1}"${implicit ? ' implicit="yes"' : ""}>`;
const meterChanged = !prevMeter || prevMeter.beats !== m.beats || prevMeter.division !== m.division;
if (mi === 0 || meterChanged) {
xml += `<attributes>`;
if (mi === 0) xml += `<divisions>${divisions}</divisions><key><fifths>0</fifths></key>`;
xml += `<time><beats>${m.beats}</beats><beat-type>${m.division}</beat-type></time>`;
if (mi === 0) xml += `<clef><sign>percussion</sign></clef>`;
xml += `</attributes>`;
}
if (mi === 0 || seg.tempo !== prevTempo) {
xml += `<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${seg.tempo}</per-minute></metronome></direction-type><sound tempo="${seg.tempo}"/></direction>`;
}
if (mi === 0 && swing > 50) xml += `<direction placement="above"><direction-type><words>Swing ${swing}% · ${swingLevel === "8n" ? "corcheas" : "semicorcheas"}</words></direction-type></direction>`;
if (seg.repeatStart) xml += `<barline location="left"><bar-style>heavy-light</bar-style><repeat direction="forward"/></barline>`;
if (seg.ending) xml += `<barline location="left"><ending number="${seg.ending}" type="start"/></barline>`;
prevMeter = m; prevTempo = seg.tempo;
const perStep = divisions * m.stepQuarters;
while (cursor < notation.length && notation[cursor].startStep < measureEnd) {
const el = notation[cursor];
const duration = Math.max(1, Math.round((el.endStep - el.startStep) * perStep));
const xmlType = figureToMusicXMLType(el.figure);
const tupStart = !!el.tuplet?.first;
const tupStop = !!el.tuplet?.last;
const isOnset = !el.tied;
const ghost = isOnset && el.level === 3;
const artXml: string[] = [];
if (isOnset && el.level === 2) artXml.push("<accent/>");
if (isOnset && el.art === 1) artXml.push("<staccato/>");
if (isOnset && el.art === 2) artXml.push("<tenuto/>");
const ferm = el.fermata ? `<fermata type="upright"/>` : "";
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
if (xHead || ghost) xml += `<notehead${ghost ? ' parentheses="yes"' : ""}>${xHead ? "x" : "normal"}</notehead>`;
if (tieStop || tieStart || tupStart || tupStop || artXml.length || ferm) {
xml += `<notations>`;
if (artXml.length) xml += `<articulations>${artXml.join("")}</articulations>`;
if (ferm) xml += ferm;
if (tieStop) xml += `<tied type="stop"/>`;
if (tieStart) xml += `<tied type="start"/>`;
if (tupStart) xml += `<tuplet number="1" type="start" bracket="yes"/>`;
if (tupStop) xml += `<tuplet number="1" type="stop"/>`;
xml += `</notations>`;
}
if (isOnset) xml += `<play><other-play type="velocity">${midiVel(track, el.onsetStep, dyn)}</other-play></play>`;
xml += `</note>`;
} else {
xml += `<note><rest${el.measureRest ? ' measure="yes"' : ""}/><duration>${duration}</duration><type>${xmlType}</type>`;
if (el.dotted) xml += `<dot/>`;
xml += timeMod(el);
if (tupStart || tupStop || ferm) {
xml += `<notations>`;
if (ferm) xml += ferm;
if (tupStart) xml += `<tuplet number="1" type="start" bracket="yes"/>`;
if (tupStop) xml += `<tuplet number="1" type="stop"/>`;
xml += `</notations>`;
}
xml += `</note>`;
}
cursor++;
}
if (seg.ending) xml += `<barline location="right"><ending number="${seg.ending}" type="stop"/></barline>`;
if (seg.repeatEnd) xml += `<barline location="right"><bar-style>light-heavy</bar-style><repeat direction="backward"/></barline>`;
xml += `</measure>`;
});
xml += `</part>`;
});
xml += `</score-partwise>`;
return new Blob([xml], { type: "application/xml" });
}
// ═══════════════════════════════════════════════════════════════════════════
// WAV
// ═══════════════════════════════════════════════════════════════════════════
function playSeconds(sm: SegMap, play: PlayMap): { at: Float64Array; total: number } {
const at = new Float64Array(play.len + 1);
let sec = 0;
for (let p = 0; p < play.len; p++) {
at[p] = sec;
const seg = sm.segs[play.segAt[p]];
const tempo = clamp(seg?.tempo ?? 90, 30, 260);
sec += (play.qs[p + 1] - play.qs[p]) * (60 / tempo);
}
at[play.len] = sec;
return { at, total: sec };
}
async function generateAudio(tracks: Track[], sm: SegMap, map: TimeMap, play: PlayMap, scope: "part" | "score", trackId: string | undefined, dyn: Dynamics): Promise<Blob> {
const tracksToExport = scope === "part" && trackId ? tracks.filter(t => t.id === trackId) : tracks;
const { at, total } = playSeconds(sm, play);
let totalDuration = total + 1.5;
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
for (let p = 0; p < play.len; p++) {
const step = play.steps[p];
if (!track.steps[step]) continue;
const seg = sm.segs[play.segAt[p]];
const tempo = clamp(seg?.tempo ?? 90, 30, 260);
const velocity = hitVel(track, step, dyn);
const durSec = Math.max(0.02, hitDurQ(track, step, map, sm, dyn) * (60 / tempo));
const noteTime = at[p];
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
// ═══════════════════════════════════════════════════════════════════════════
// GEOMETRÍA DE GRABADO
// ═══════════════════════════════════════════════════════════════════════════
const SC = { SYS_H: 184, STAFF_Y: 112, STEM_TOP: 66, BEAM_Y: 64.5, BEAM_H: 4, BEAM_GAP: 6.5, COUNT_Y: 150, NUM_Y: 44, PAD_R: 12, LEFT_FIRST: 66, LEFT_REST: 44, INSET: 12, PLAY_TOP: 52, PLAY_H: 108, VOLTA_Y: 28, TEMPO_Y: 14 };
const FS = { GAP: 124, TOP: 26, LABEL_W: 96 };
const fullSystemHeight = (n: number) => FS.TOP + SC.SYS_H + Math.max(0, n - 1) * FS.GAP;
interface ScoreSlot { el: NotationElement; idx: number; x: number; w: number; headX: number; flags: number }
interface ScoreBeam { x1: number; x2: number; y: number }
interface ScoreTuplet { x1: number; x2: number; k: number; normal: number }
interface ScoreMeasure { idx: number; x: number; w: number; seg: Segment; slots: ScoreSlot[]; beams: ScoreBeam[]; flags: { x: number; n: number }[]; tuplets: ScoreTuplet[]; showMeter: boolean; showTempo: boolean }
interface ScoreSystem { start: number; count: number; left: number; width: number; measures: ScoreMeasure[] }
interface ScoreLayout { systems: ScoreSystem[]; mps: number }
interface FullSystem { start: number; count: number; left: number; width: number; measures: { idx: number; x: number; w: number }[]; staves: { measures: ScoreMeasure[] }[] }
interface FullLayout { systems: FullSystem[]; mps: number }
type ElemRef = { el: NotationElement; idx: number };
function measureElementLists(notation: NotationElement[], sm: SegMap): ElemRef[][] {
const per: ElemRef[][] = [];
let p = 0;
for (const s of sm.segs) {
const end = s.start + s.steps;
const arr: ElemRef[] = [];
while (p < notation.length && notation[p].startStep < end) { arr.push({ el: notation[p], idx: p }); p++; }
per.push(arr);
}
return per;
}
function layoutMeasure(arr: ElemRef[], seg: Segment, mx: number, mw: number, minEl: number, showMeter: boolean, showTempo: boolean): ScoreMeasure {
const m = seg.meter;
const nat = (d: number) => Math.max(minEl, 12 + 13 * Math.sqrt(d));
const avail = mw - 10;
const nats = arr.map(a => nat(a.el.endStep - a.el.startStep));
const tot = nats.reduce((a, b) => a + b, 0) || 1;
let ws = nats.map(n => Math.max(minEl, (n * avail) / tot));
if (ws.reduce((a, b) => a + b, 0) > avail + 0.5) ws = arr.map(() => avail / Math.max(1, arr.length));
let cur = mx + 5;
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
if (prev.endStep !== e.startStep || Math.floor((prev.startStep - seg.start) / m.beatSteps) !== Math.floor((e.startStep - seg.start) / m.beatSteps)) flush();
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
return { idx: seg.idx, x: mx, w: mw, seg, slots, beams, flags: flagsL, tuplets, showMeter, showTempo };
}
function buildScoreLayout(notation: NotationElement[], sm: SegMap, width: number): ScoreLayout {
const minEl = width < 400 ? 16 : width < 640 ? 19 : 22;
const per = measureElementLists(notation, sm);
const minWs = per.map((a, i) => a.length * minEl + 24 + (sm.segs[i].repeatStart || sm.segs[i].repeatEnd ? 18 : 0));
const globalMin = Math.max(...minWs, 90);
const measures = sm.segs.length;
let mps = 1;
for (const c of [4, 2, 1]) { if (c <= measures && SC.LEFT_FIRST + c * globalMin + SC.PAD_R <= width) { mps = c; break; } }
const systems: ScoreSystem[] = [];
for (let s = 0; s < measures; s += mps) {
const count = Math.min(mps, measures - s);
const left = s === 0 ? SC.LEFT_FIRST : SC.LEFT_REST;
const mw = Math.max((width - left - SC.PAD_R) / count, Math.max(...minWs.slice(s, s + count)));
const sysW = left + count * mw + SC.PAD_R;
const measuresL: ScoreMeasure[] = [];
for (let k = 0; k < count; k++) {
const i = s + k;
const seg = sm.segs[i];
const prev = sm.segs[i - 1];
const showMeter = i === 0 || !prev || prev.meter.beats !== seg.meter.beats || prev.meter.division !== seg.meter.division;
const showTempo = i === 0 || !prev || prev.tempo !== seg.tempo;
measuresL.push(layoutMeasure(per[i], seg, left + k * mw, mw, minEl, showMeter, showTempo));
}
systems.push({ start: s, count, left, width: sysW, measures: measuresL });
}
return { systems, mps };
}
function buildFullScoreLayout(notations: NotationElement[][], sm: SegMap, width: number): FullLayout {
const minEl = width < 380 ? 15 : width < 620 ? 18 : 21;
const pers = notations.map(n => measureElementLists(n, sm));
const measures = sm.segs.length;
const minWs: number[] = [];
for (let mm = 0; mm < measures; mm++) minWs.push(Math.max(90, ...pers.map(p => (p[mm]?.length ?? 0) * minEl + 24)));
const globalMin = Math.max(...minWs, 90);
let mps = 1;
for (const c of [4, 2, 1]) { if (c <= measures && SC.LEFT_FIRST + c * globalMin + SC.PAD_R <= width) { mps = c; break; } }
const systems: FullSystem[] = [];
for (let s = 0; s < measures; s += mps) {
const count = Math.min(mps, measures - s);
const left = s === 0 ? SC.LEFT_FIRST : SC.LEFT_REST;
const mw = Math.max((width - left - SC.PAD_R) / count, Math.max(...minWs.slice(s, s + count)));
const sysW = left + count * mw + SC.PAD_R;
const measuresMeta = Array.from({ length: count }, (_, k) => ({ idx: s + k, x: left + k * mw, w: mw }));
const staves = pers.map(per => ({
measures: Array.from({ length: count }, (_, k) => {
const i = s + k; const seg = sm.segs[i]; const prev = sm.segs[i - 1];
const showMeter = i === 0 || !prev || prev.meter.beats !== seg.meter.beats || prev.meter.division !== seg.meter.division;
const showTempo = i === 0 || !prev || prev.tempo !== seg.tempo;
return layoutMeasure(per[i] ?? [], seg, left + k * mw, mw, minEl, showMeter, showTempo);
}),
}));
systems.push({ start: s, count, left, width: sysW, measures: measuresMeta, staves });
}
return { systems, mps };
}
interface StaffLookup { byStep: Int32Array; x: Float64Array; w: Float64Array; headX: Float64Array; start: Int32Array; end: Int32Array; si: Int32Array; gidx: Int32Array; }
function makeLookup(total: number, totalSteps: number): StaffLookup {
return { byStep: new Int32Array(Math.max(1, totalSteps)).fill(-1), x: new Float64Array(total), w: new Float64Array(total), headX: new Float64Array(total), start: new Int32Array(total), end: new Int32Array(total), si: new Int32Array(total), gidx: new Int32Array(total) };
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
// PDF VECTORIAL
// ═══════════════════════════════════════════════════════════════════════════
const PDF_INK = "#18181b"; const PDF_MUTED = "#6b7280"; const PDF_FAINT = "#a1a1aa"; const PDF_VIOLET = "#6d28d9"; const PDF_LOOPFILL = "#f3eeff"; const PDF_RULE = "#d4d4d8"; const PDF_AMBER = "#b45309";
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
curve(p0: number[], c1: number[], c2: number[], p1: number[], w: number, color: string) {
this.ops.push(`${pdfColor(color, true)} ${(w * this.s).toFixed(2)} w 1 J 1 j ${this.X(p0[0])} ${this.Y(p0[1])} m ${this.X(c1[0])} ${this.Y(c1[1])} ${this.X(c2[0])} ${this.Y(c2[1])} ${this.X(p1[0])} ${this.Y(p1[1])} c S`);
}
quad(x0: number, y0: number, qx: number, qy: number, x1: number, y1: number, w: number, color: string) { this.curve([x0, y0], [x0 + (2 / 3) * (qx - x0), y0 + (2 / 3) * (qy - y0)], [x1 + (2 / 3) * (qx - x1), y1 + (2 / 3) * (qy - y1)], [x1, y1], w, color); }
ellipse(cx: number, cy: number, rx: number, ry: number, rot: number, filled: boolean, color: string, lw: number) {
const k = 0.5522847498; const a = (rot * Math.PI) / 180, co = Math.cos(a), si = Math.sin(a);
const P = (dx: number, dy: number) => [cx + dx * co - dy * si, cy + dx * si + dy * co];
const p0 = P(rx, 0), p1 = P(0, ry), p2 = P(-rx, 0), p3 = P(-rx, -ry);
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
/** ♩ = N  (marca metronómica real) */
tempoMarkAt(x: number, y: number, bpm: number, scale = 1) {
this.ellipse(x + 4.4 * scale, y, 4.2 * scale, 3.1 * scale, -18, true, PDF_INK, 0);
this.line(x + 8 * scale, y - 1.5 * scale, x + 8 * scale, y - 14 * scale, 1.5 * scale, PDF_INK);
this.text(`= ${bpm}`, x + 12 * scale, y + 3.4 * scale, 11.5 * scale, "F2", PDF_INK);
}
/** calderón: arco + punto */
fermataAt(cx: number, baseY: number, scale = 1) {
const w = 9.5 * scale, h = 13 * scale;
this.curve([cx - w, baseY], [cx - w, baseY - h], [cx + w, baseY - h], [cx + w, baseY], 1.9 * scale, PDF_INK);
this.circle(cx, baseY - 3.2 * scale, 1.9 * scale, PDF_INK);
}
repeatAt(x: number, forward: boolean, top: number, bottom: number, dotYs: number[]) {
if (forward) {
this.rect(x, top, 3.6, bottom - top, PDF_INK);
this.line(x + 6.5, top, x + 6.5, bottom, 1.2, PDF_INK);
dotYs.forEach(dy => this.circle(x + 11, dy, 1.8, PDF_INK));
} else {
dotYs.forEach(dy => this.circle(x - 11, dy, 1.8, PDF_INK));
this.line(x - 6.5, top, x - 6.5, bottom, 1.2, PDF_INK);
this.rect(x - 3.6, top, 3.6, bottom - top, PDF_INK);
}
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
tempoMark(x: number, yTop: number, bpm: number) { const pen = new PdfPen(x, this.PH - yTop, 1); pen.tempoMarkAt(0, 0, bpm); this.ops.push(...pen.ops); }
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
objs[contentNum - 1] = `<< /Length ${content.length} >>
stream
${content}
endstream`;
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
interface PdfStaffOpts { measures: ScoreMeasure[]; notation: NotationElement[]; posMap: Map<number, { si: number; headX: number }>; si: number; sysLeft: number; sysWidth: number; sysStart: number; sysCount: number; xStyle: boolean; showFirstMeter: boolean; showMeasureNumbers: boolean; showBarlines: boolean; isLastSystem: boolean; loopEnabled: boolean; loopStart: number; loopEnd: number; showLoopShade: boolean }
function drawPdfStaff(pen: PdfPen, o: PdfStaffOpts) {
const endX = o.sysWidth - SC.PAD_R;
const top = SC.STAFF_Y - 13, bottom = SC.STAFF_Y + 13;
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
if (o.showFirstMeter) {
const m0 = o.measures[0]?.seg.meter;
if (m0) { pen.text(String(m0.beats), 46, SC.STAFF_Y - 2.5, 17, "F4", PDF_INK, "center"); pen.text(String(m0.division), 46, SC.STAFF_Y + 15.5, 17, "F4", PDF_INK, "center"); }
}
for (const me of o.measures) {
const seg = me.seg;
const inLoop = o.loopEnabled && me.idx + 1 >= o.loopStart && me.idx + 1 <= o.loopEnd;
if (me.showTempo) pen.tempoMarkAt(me.x + 2, SC.TEMPO_Y, seg.tempo, 0.85);
if (seg.ending) {
pen.line(me.x + 2, SC.VOLTA_Y, me.x + me.w - 2, SC.VOLTA_Y, 1.4, PDF_VIOLET);
pen.line(me.x + 2, SC.VOLTA_Y, me.x + 2, SC.VOLTA_Y + 8, 1.4, PDF_VIOLET);
pen.text(`${seg.ending}.`, me.x + 6, SC.VOLTA_Y + 10, 10, "F2", PDF_VIOLET);
}
if (o.showMeasureNumbers) pen.text(seg.kind === "pickup" ? "Anac." : String(me.idx + 1), me.x + 3, SC.NUM_Y, 10.5, "F2", inLoop ? PDF_VIOLET : PDF_FAINT);
if (me.showMeter && !o.showFirstMeter) {
pen.text(String(seg.meter.beats), me.x + 13, SC.STAFF_Y - 2.5, 14, "F4", PDF_INK, "center");
pen.text(String(seg.meter.division), me.x + 13, SC.STAFF_Y + 12.5, 14, "F4", PDF_INK, "center");
}
if (o.showBarlines && !seg.repeatStart) pen.line(me.x, top, me.x, bottom, 1.2, PDF_INK);
if (seg.repeatStart) pen.repeatAt(me.x, true, top, bottom, [SC.STAFF_Y - 4.5, SC.STAFF_Y + 4.5]);
for (const sl of me.slots) {
const e = sl.el; const hx = sl.headX; const sx = hx + 4.6;
const filled = e.figure !== "whole" && e.figure !== "half"; const hasStem = e.figure !== "whole";
const ghost = e.type === "note" && e.level === 3;
const ink = ghost ? PDF_MUTED : PDF_INK;
if (e.type === "note") {
if (o.xStyle) {
if (!filled) pen.ellipse(hx, SC.STAFF_Y, 7.2, 5.6, 0, false, ink, 1.6);
pen.line(hx - 4.6, SC.STAFF_Y - 4.6, hx + 4.6, SC.STAFF_Y + 4.6, 2.6, ink);
pen.line(hx - 4.6, SC.STAFF_Y + 4.6, hx + 4.6, SC.STAFF_Y - 4.6, 2.6, ink);
} else pen.ellipse(hx, SC.STAFF_Y, e.figure === "whole" ? 6.8 : 5.4, e.figure === "whole" ? 4.6 : 3.9, -18, filled, ink, 1.8);
if (hasStem) pen.line(sx, SC.STAFF_Y - 3, sx, SC.STEM_TOP, 1.6, ink);
if (e.dotted) pen.circle(hx + 11.5, SC.STAFF_Y - 4.5, 1.8, ink);
if (!e.tied) {
if (e.level === 2) { pen.line(hx - 5, SC.STEM_TOP - 10, hx + 5, SC.STEM_TOP - 6, 1.4, PDF_INK); pen.line(hx + 5, SC.STEM_TOP - 6, hx - 5, SC.STEM_TOP - 2, 1.4, PDF_INK); }
if (e.art === 1) pen.circle(hx, SC.STAFF_Y + 11, 1.6, PDF_INK);
if (e.art === 2) pen.line(hx - 4, SC.STAFF_Y + 11, hx + 4, SC.STAFF_Y + 11, 1.6, PDF_INK);
}
if (ghost) { pen.text("(", hx - 14, SC.STAFF_Y + 5, 14, "F1", PDF_MUTED); pen.text(")", hx + 8, SC.STAFF_Y + 5, 14, "F1", PDF_MUTED); }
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
if (e.fermata) pen.fermataAt(hx, SC.STEM_TOP - (e.tuplet ? 18 : 4), 0.85 + e.fermata * 0.08);
if (!e.tied && !e.measureRest) pen.text(countLabel(e.startStep - seg.start, seg.meter), hx, SC.COUNT_Y, 10.5, e.type === "note" ? "F2" : "F1", e.type === "note" ? PDF_MUTED : PDF_FAINT, "center");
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
if (seg.repeatEnd) pen.repeatAt(me.x + me.w, false, top, bottom, [SC.STAFF_Y - 4.5, SC.STAFF_Y + 4.5]);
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
if (o.showBarlines) {
const lastSeg = o.measures[o.measures.length - 1]?.seg;
if (o.isLastSystem && !lastSeg?.repeatEnd) { pen.line(endX - 7, top, endX - 7, bottom, 1.2, PDF_INK); pen.rect(endX - 3.5, top, 3.5, bottom - top, PDF_INK); }
else if (!lastSeg?.repeatEnd) pen.line(endX, top, endX, bottom, 1.2, PDF_INK);
}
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
const FormIcon = ({ size = 18 }: { size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round"><path d="M4 5v14M20 5v14" strokeWidth="2.4" /><circle cx="7.5" cy="9" r="1.2" fill="currentColor" stroke="none" /><circle cx="7.5" cy="15" r="1.2" fill="currentColor" stroke="none" /><path d="M10 12h8" /><path d="M16 8l3 4-3 4" /></svg>);
const ChevronLeft = () => (<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>);
const ChevronRight = () => (<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18l6-6-6-6" /></svg>);
const TargetIcon = ({ size = 18 }: { size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" /></svg>);
const MicIcon = ({ size = 16, off = false }: { size?: number; off?: boolean }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="9" y="2.5" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0013 0M12 17.5V21" />{off && <line x1="3" y1="3" x2="21" y2="21" stroke="currentColor" strokeWidth="2.2" />}</svg>);
// ═══════════════════════════════════════════════════════════════════════════
// LECTURA DE TRANSPORTE
// ═══════════════════════════════════════════════════════════════════════════
const TransportReadout = memo(function TransportReadout({ clock, compact = false }: { clock: NexusClock; compact?: boolean }) {
const s = useSyncExternalStore(clock.subscribe, clock.getSnapshot, clock.getSnapshot);
const counting = s.countIn > 0;
const live = counting || s.playing;
const beat = counting ? s.countIn : s.beat;
return (
<div className={`flex items-center select-none ${compact ? "gap-1.5" : "gap-2 sm:gap-3"}`} title="Compás · pulso · sílaba · tempo local · vuelta">
<div className="flex flex-col items-center leading-none">
<span className={`text-[9px] uppercase font-bold tracking-wider ${counting ? "text-cyan-500 dark:text-cyan-400" : "text-zinc-400"}`}>{counting ? "Conteo" : "Compás"}</span>
<span className={`font-mono font-black ${compact ? "text-sm" : "text-lg"} ${counting ? "text-cyan-500 dark:text-cyan-400" : s.playing ? "text-violet-600 dark:text-violet-400" : "text-zinc-400"}`}>
{counting ? s.countIn : s.playing ? s.measure : "–"}<span className="text-zinc-400 text-[10px] font-bold">/{counting ? s.groups : s.total}</span>
</span>
</div>
<div className="flex items-center gap-1 flex-wrap max-w-[120px]">
{Array.from({ length: Math.min(12, s.groups) }).map((_, i) => {
const active = live && i === beat - 1; const passed = live && i < beat - 1;
return (<span key={i} className={`rounded-full ${i === 0 ? "ring-2 ring-violet-400/60" : ""} ${compact ? "w-2 h-2" : "w-2.5 h-2.5 sm:w-3 sm:h-3"} ${active ? (counting ? "bg-cyan-400 shadow-[0_0_10px_rgba(34,211,238,.8)] scale-125" : "bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,.8)] scale-125") : passed ? "bg-violet-400" : "bg-zinc-300 dark:bg-zinc-700"} transition-transform duration-75`} />);
})}
</div>
<span className={`font-mono font-black text-center rounded-md py-1 ${compact ? "w-8 text-sm" : "w-10 text-base"} ${counting ? "bg-cyan-400/20 text-cyan-600 dark:text-cyan-300" : s.playing ? "bg-amber-400/25 text-amber-700 dark:text-amber-300 ring-1 ring-amber-400/50" : "bg-zinc-200/70 text-zinc-400 dark:bg-zinc-800"}`}>{counting ? String(s.countIn) : s.syll}</span>
{!compact && <span className="px-1.5 py-1 rounded-md bg-teal-500/15 border border-teal-500/30" title="Tempo del compás actual"><TempoMarkIcon bpm={s.tempo} size={12} color="#0f766e" /></span>}
{s.pass > 1 && <span className="font-mono text-[10px] font-black px-1.5 py-1 rounded-md bg-fuchsia-500/20 text-fuchsia-700 dark:text-fuchsia-300 border border-fuchsia-500/40" title="Vuelta de la repetición">vuelta {s.pass}</span>}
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
<span className="ml-auto shrink-0 flex items-center gap-1 pl-3 border-l border-zinc-200 dark:border-zinc-800" title="Así se cuenta cada pulso">
<span className="text-[9px] font-bold uppercase tracking-wider text-zinc-400 mr-1">Conteo</span>
{guide.map((s, i) => <span key={i} className={`w-6 h-6 flex items-center justify-center rounded-md text-[11px] font-black font-mono ${i === 0 ? "ring-2 ring-violet-400/60" : ""} bg-zinc-100 dark:bg-zinc-800 ${syllClass(s, meter.k > 1 && i > 0 && /^[0-9]+$/.test(s))}`}>{s}</span>)}
</span>
</div>
<div className="flex items-center gap-2 flex-wrap">
<span className="text-[10px] font-bold uppercase tracking-widest text-zinc-400 shrink-0">Vista</span>
<div className="flex items-center gap-1.5 h-8 pl-2 pr-2.5 rounded-full bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700" title="Tamaño de las figuras">
<FigureIcon figure="quarter" size={Math.round(18 * view.scale)} color="#8b5cf6" />
<input type="range" min={0.8} max={1.6} step={0.05} value={view.scale} onChange={(e) => onView({ scale: Number(e.target.value) })} className="w-20 sm:w-28 accent-violet-500 cursor-pointer" aria-label="Tamaño de figuras" />
<span className="text-[9px] font-mono font-bold text-zinc-400 w-8">{Math.round(view.scale * 100)}%</span>
</div>
<ViewToggle on={view.colors} onClick={() => onView({ colors: !view.colors })} title="Color fijo por duración">Colores</ViewToggle>
<ViewToggle on={view.syllables} onClick={() => onView({ syllables: !view.syllables })} title="Sílaba de conteo">Sílabas</ViewToggle>
<ViewToggle on={view.ticks} onClick={() => onView({ ticks: !view.ticks })} title="Marcas internas de pulso">Pulsos internos</ViewToggle>
<ViewToggle on={view.zebra} onClick={() => onView({ zebra: !view.zebra })} title="Compases alternados">Zebra</ViewToggle>
<ViewToggle on={view.names} onClick={() => onView({ names: !view.names })} title="Nombre de la figura">Nombres</ViewToggle>
<button onClick={onReset} title="Restaurar la vista" className="h-8 px-2.5 rounded-full text-[11px] font-bold bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-300 dark:hover:bg-zinc-700 transition touch-manipulation">↺ Vista</button>
</div>
</div>
);
});
// ═══════════════════════════════════════════════════════════════════════════
// PANEL DE DINÁMICA
// ═══════════════════════════════════════════════════════════════════════════
interface DynCounts { accent: number; ghost: number; staccato: number; tenuto: number }
const DynSlider = ({ label, value, min, max, step, color, fmt, onChange, title }: { label: string; value: number; min: number; max: number; step: number; color: string; fmt: (v: number) => string; onChange: (v: number) => void; title: string }) => (
<label className="flex flex-col gap-1 w-[124px] sm:w-[132px] shrink-0" title={title}>
<span className="flex items-baseline justify-between gap-1">
<span className="text-[9px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">{label}</span>
<span className="text-[10px] font-mono font-black" style={{ color }}>{fmt(value)}</span>
</span>
<input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full cursor-pointer" style={{ accentColor: color }} />
</label>
);
const DynamicsPanel = memo(function DynamicsPanel({ dyn, onDyn, brush, onBrush, artBrush, onArtBrush, velLane, onVelLane, counts, onReset, onHumanize, onNormalize }: { dyn: Dynamics; onDyn: (p: Partial<Dynamics>) => void; brush: StepValue; onBrush: (v: StepValue) => void; artBrush: Articulation; onArtBrush: (a: Articulation) => void; velLane: boolean; onVelLane: (v: boolean) => void; counts: DynCounts; onReset: () => void; onHumanize: () => void; onNormalize: () => void; }) {
const brushes: { v: StepValue; label: string; glyph: string; on: string; off: string }[] = [
{ v: 1, label: "Normal", glyph: "●", on: "bg-violet-600 border-violet-600 text-white shadow-[0_0_12px_rgba(139,92,246,.5)]", off: "border-violet-400/50 text-violet-600 dark:text-violet-300 hover:bg-violet-50 dark:hover:bg-violet-900/20" },
{ v: 2, label: "Acento", glyph: "＞", on: "bg-amber-500 border-amber-500 text-white shadow-[0_0_12px_rgba(245,158,11,.55)]", off: "border-amber-400/60 text-amber-600 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-900/20" },
{ v: 3, label: "Ghost", glyph: "◌", on: "bg-sky-500 border-sky-500 text-white shadow-[0_0_12px_rgba(14,165,233,.5)]", off: "border-sky-400/60 text-sky-600 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-900/20" },
{ v: 0, label: "Borrar", glyph: "✕", on: "bg-rose-500 border-rose-500 text-white shadow-[0_0_12px_rgba(244,63,94,.5)]", off: "border-rose-400/50 text-rose-500 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-900/20" },
];
const arts: { a: Articulation; label: string; glyph: string; on: string }[] = [
{ a: 0, label: "Normal", glyph: "♩", on: "bg-zinc-700 border-zinc-700 text-white dark:bg-zinc-200 dark:border-zinc-200 dark:text-zinc-900" },
{ a: 1, label: "Staccato", glyph: "•", on: "bg-fuchsia-600 border-fuchsia-600 text-white shadow-[0_0_12px_rgba(192,38,211,.5)]" },
{ a: 2, label: "Tenuto", glyph: "–", on: "bg-teal-600 border-teal-600 text-white shadow-[0_0_12px_rgba(13,148,136,.5)]" },
];
return (
<div className="bg-white/95 dark:bg-zinc-900/95 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_8px_40px_-12px_rgba(88,28,135,.35)] p-3 sm:p-4 space-y-2.5">
<div className="flex items-center gap-2 flex-wrap">
<span className="text-[10px] font-bold uppercase tracking-widest text-zinc-400 shrink-0">Dinámica<br /><span className="normal-case font-semibold text-zinc-400/80">por golpe</span></span>
<button onClick={() => onDyn({ on: !dyn.on })} aria-pressed={dyn.on} title="Activa o aplana la dinámica"
className={`h-8 px-3 rounded-full text-[11px] font-bold border transition touch-manipulation flex items-center gap-1.5 ${dyn.on ? "bg-gradient-to-r from-amber-500/20 to-fuchsia-600/20 border-amber-400/60 text-amber-700 dark:text-amber-300" : "bg-zinc-200 dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-500"}`}>
<span className={`w-1.5 h-1.5 rounded-full ${dyn.on ? "bg-amber-500 shadow-[0_0_6px_rgba(245,158,11,.9)]" : "bg-zinc-400"}`} />
{dyn.on ? "Dinámica activa" : "Dinámica plana"}
</button>
<span className="flex items-center gap-1.5 text-[10px] font-mono font-bold">
<span className="px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-400/40" title="Acentos">＞ ×{counts.accent}</span>
<span className="px-1.5 py-0.5 rounded-md bg-sky-500/15 text-sky-600 dark:text-sky-300 border border-sky-400/40" title="Ghosts">◌ ×{counts.ghost}</span>
<span className="px-1.5 py-0.5 rounded-md bg-fuchsia-500/15 text-fuchsia-600 dark:text-fuchsia-300 border border-fuchsia-400/40" title="Staccatos">• ×{counts.staccato}</span>
<span className="px-1.5 py-0.5 rounded-md bg-teal-500/15 text-teal-600 dark:text-teal-300 border border-teal-400/40" title="Tenutos">– ×{counts.tenuto}</span>
</span>
<span className="ml-auto flex items-center gap-1.5">
<button onClick={onHumanize} title="Dinámica fina aleatoria por golpe" className="h-8 px-2.5 rounded-full text-[11px] font-bold bg-gradient-to-r from-cyan-500/15 to-violet-600/15 border border-cyan-400/50 text-cyan-700 dark:text-cyan-300 hover:brightness-110 transition touch-manipulation">🎲 Humanizar</button>
<button onClick={onNormalize} title="Todo a nivel normal, sin articulación" className="h-8 px-2.5 rounded-full text-[11px] font-bold bg-zinc-200 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-300 transition touch-manipulation">≡ Normalizar</button>
<button onClick={onReset} title="Restaurar reguladores y pinceles" className="h-8 px-2.5 rounded-full text-[11px] font-bold bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-300 dark:hover:bg-zinc-700 transition touch-manipulation">↺ Reset</button>
</span>
</div>
<div className="flex items-start gap-3 flex-wrap">
<div className="flex flex-col gap-1">
<span className="text-[9px] font-bold uppercase tracking-wider text-zinc-400">Pincel de golpe <span className="normal-case font-semibold">(teclas 1·2·3·0)</span></span>
<div className="flex items-center gap-1.5">
{brushes.map(b => (
<button key={b.v} onClick={() => onBrush(b.v)} aria-pressed={brush === b.v} title={`Pintar ${b.label.toLowerCase()}`}
className={`h-9 px-2.5 rounded-xl border-2 text-[11px] font-bold transition touch-manipulation flex items-center gap-1.5 bg-white dark:bg-zinc-800 ${brush === b.v ? b.on : b.off}`}>
<span className="text-[13px] leading-none">{b.glyph}</span>{b.label}
</button>
))}
</div>
</div>
<div className="flex flex-col gap-1">
<span className="text-[9px] font-bold uppercase tracking-wider text-zinc-400">Articulación del pincel</span>
<div className="flex items-center gap-1.5">
{arts.map(a => (
<button key={a.a} onClick={() => onArtBrush(a.a)} aria-pressed={artBrush === a.a} title={`Los golpes nuevos nacen ${a.label.toLowerCase()}`}
className={`h-9 px-2.5 rounded-xl border-2 text-[11px] font-bold transition touch-manipulation flex items-center gap-1.5 bg-white dark:bg-zinc-800 ${artBrush === a.a ? a.on : "border-zinc-300 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400 hover:border-zinc-400"}`}>
<span className="text-[13px] leading-none">{a.glyph}</span>{a.label}
</button>
))}
</div>
</div>
<div className="flex items-end gap-3 flex-wrap">
<DynSlider label="Acento" value={Math.round(dyn.accent * 100)} min={100} max={200} step={5} color="#f59e0b" fmt={(v) => `${v}%`} onChange={(v) => onDyn({ accent: v / 100 })} title="Velocidad del acento ＞" />
<DynSlider label="Ghost" value={Math.round(dyn.ghost * 100)} min={10} max={70} step={5} color="#0ea5e9" fmt={(v) => `${v}%`} onChange={(v) => onDyn({ ghost: v / 100 })} title="Velocidad del ghost ◌" />
<DynSlider label="Staccato" value={Math.round(dyn.staccato * 100)} min={15} max={80} step={5} color="#c026d3" fmt={(v) => `${v}%`} onChange={(v) => onDyn({ staccato: v / 100 })} title="Duración del staccato •" />
<DynSlider label="Gate normal" value={Math.round(dyn.gate * 100)} min={40} max={100} step={5} color="#8b5cf6" fmt={(v) => `${v}%`} onChange={(v) => onDyn({ gate: v / 100 })} title="Duración del golpe normal" />
<DynSlider label="Humanize" value={Math.round(dyn.humanize * 100)} min={0} max={25} step={1} color="#14b8a6" fmt={(v) => `±${v}%`} onChange={(v) => onDyn({ humanize: v / 100 })} title="Variación aleatoria de velocidad" />
<button onClick={() => onVelLane(!velLane)} aria-pressed={velLane} title="Lane de velocidad por golpe"
className={`h-9 px-3 rounded-xl border-2 text-[11px] font-bold transition touch-manipulation flex items-center gap-1.5 ${velLane ? "bg-gradient-to-r from-violet-600 to-fuchsia-600 border-transparent text-white shadow-[0_0_12px_rgba(139,92,246,.45)]" : "bg-white dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400 hover:border-violet-400"}`}>
<span className="flex items-end gap-[2px] h-3.5"><span className="w-[3px] h-1.5 bg-current rounded-sm" /><span className="w-[3px] h-3 bg-current rounded-sm" /><span className="w-[3px] h-2 bg-current rounded-sm" /><span className="w-[3px] h-3.5 bg-current rounded-sm" /></span>
Lane velocity
</button>
</div>
</div>
<p className="text-[10px] text-zinc-400 leading-snug">
<strong className="text-zinc-500 dark:text-zinc-300">Clic</strong> aplica el pincel · <strong className="text-zinc-500 dark:text-zinc-300">Shift+clic</strong> articulación · <strong className="text-zinc-500 dark:text-zinc-300">clic derecho</strong> nivel · <strong className="text-zinc-500 dark:text-zinc-300">Alt+clic</strong> calderón en ese paso · arrastra la lane velocity para la dinámica fina.
</p>
</div>
);
});
// ═══════════════════════════════════════════════════════════════════════════
// PANEL DE FORMA
// ═══════════════════════════════════════════════════════════════════════════
interface FormCounts { meter: number; tempo: number; fermata: number; repeats: number; voltas: number }
const FormPanel = memo(function FormPanel({ form, sm, selected, onSelect, onForm, onMod, onReset, onRepeatAll, onClearFermatas, counts, baseBeats, baseDivision, baseBpm }: { form: Form; sm: SegMap; selected: number; onSelect: (i: number) => void; onForm: (p: Partial<Form>) => void; onMod: (i: number, p: FormMod | null) => void; onReset: () => void; onRepeatAll: () => void; onClearFermatas: () => void; counts: FormCounts; baseBeats: number; baseDivision: number; baseBpm: number }) {
const seg = sm.segs[clamp(selected, 0, sm.segs.length - 1)];
const mod = form.mods[selected] ?? {};
const maxPickup = Math.max(1, (sm.segs[0]?.meter.measureSteps ?? 16) - 1);
const selCls = "bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2 py-1.5 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-violet-500";
const toggle = (on: boolean, color: string) => `h-8 px-2.5 rounded-lg border-2 text-[11px] font-bold transition touch-manipulation flex items-center gap-1.5 ${on ? color : "bg-white dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400 hover:border-zinc-400"}`;
return (
<div className="bg-white/95 dark:bg-zinc-900/95 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_8px_40px_-12px_rgba(88,28,135,.35)] p-3 sm:p-4 space-y-2.5">
<div className="flex items-center gap-2 flex-wrap">
<span className="text-[10px] font-bold uppercase tracking-widest text-zinc-400 shrink-0 flex items-center gap-1.5"><FormIcon size={14} />Forma</span>
<span className="flex items-center gap-1.5 text-[10px] font-mono font-bold flex-wrap">
<span className="px-1.5 py-0.5 rounded-md bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-400/40" title="Compases con compás propio">compás ×{counts.meter}</span>
<span className="px-1.5 py-0.5 rounded-md bg-teal-500/15 text-teal-700 dark:text-teal-300 border border-teal-400/40" title="Cambios de tempo">tempo ×{counts.tempo}</span>
<span className="px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-400/40 flex items-center gap-1" title="Calderones colocados"><FermataGlyph size={11} /> ×{counts.fermata}</span>
<span className="px-1.5 py-0.5 rounded-md bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-400/40" title="Repeticiones">‖: ×{counts.repeats}</span>
<span className="px-1.5 py-0.5 rounded-md bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300 border border-fuchsia-400/40" title="Casillas">1ª2ª ×{counts.voltas}</span>
</span>
<span className="ml-auto flex items-center gap-1.5">
<button onClick={onRepeatAll} title="‖: en el primer compás y :‖ en el último" className="h-8 px-2.5 rounded-full text-[11px] font-bold bg-gradient-to-r from-violet-600/15 to-fuchsia-600/15 border border-violet-400/50 text-violet-700 dark:text-violet-300 hover:brightness-110 transition touch-manipulation">‖: Repetir todo :‖</button>
<button onClick={onReset} title="Borrar toda la forma" className="h-8 px-2.5 rounded-full text-[11px] font-bold bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-300 dark:hover:bg-zinc-700 transition touch-manipulation">↺ Limpiar forma</button>
</span>
</div>
<div className="flex items-end gap-3 flex-wrap">
<label className="flex flex-col gap-1" title="Pasos de anacrusa: el primer compás se acorta">
<span className="text-[9px] font-bold uppercase tracking-wider text-zinc-400">Anacrusa (pasos)</span>
<span className="flex items-center gap-1">
<button onClick={() => onForm({ pickup: Math.max(0, form.pickup - 1) })} className="w-8 h-8 rounded-lg bg-zinc-200 dark:bg-zinc-800 font-black text-zinc-600 dark:text-zinc-300 hover:bg-zinc-300 transition touch-manipulation">−</button>
<span className={`w-12 text-center font-mono font-black text-sm py-1.5 rounded-lg border ${form.pickup > 0 ? "bg-amber-500/15 border-amber-400/50 text-amber-700 dark:text-amber-300" : "bg-zinc-100 dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700 text-zinc-400"}`}>{form.pickup}</span>
<button onClick={() => onForm({ pickup: Math.min(maxPickup, form.pickup + 1) })} className="w-8 h-8 rounded-lg bg-zinc-200 dark:bg-zinc-800 font-black text-zinc-600 dark:text-zinc-300 hover:bg-zinc-300 transition touch-manipulation">+</button>
</span>
</label>
<button onClick={() => onForm({ shortFinal: !form.shortFinal })} aria-pressed={form.shortFinal} disabled={form.pickup === 0}
title="El último compás complementa la anacrusa"
className={`${toggle(form.shortFinal, "bg-amber-500 border-amber-500 text-white shadow-[0_0_12px_rgba(245,158,11,.5)]")} disabled:opacity-40`}>◐ Final complementario</button>
<div className={`flex items-center gap-2 h-9 px-3 rounded-xl border-2 ${counts.fermata ? "bg-amber-500/15 border-amber-400/60" : "bg-white dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700"}`} title="Calderón: se coloca paso a paso en la lane 𝄐 de la cuadrícula, o con Alt+clic sobre cualquier celda. Sirve para notas y para silencios.">
<FermataGlyph size={17} color={counts.fermata ? "#b45309" : "#a1a1aa"} />
<span className="text-[11px] font-bold text-zinc-600 dark:text-zinc-300">Calderón · lane 𝄐 o Alt+clic</span>
{counts.fermata > 0 && <button onClick={onClearFermatas} className="text-[10px] font-bold text-rose-500 hover:text-rose-600 underline underline-offset-2 touch-manipulation">quitar todos</button>}
</div>
</div>
<div className="flex items-center gap-1.5 overflow-x-auto nx-scroll pb-1.5">
{sm.segs.map(s => {
const m = form.mods[s.idx] ?? {};
const on = s.idx === selected;
const badges: string[] = [];
if (s.kind === "pickup") badges.push("Anac");
if (s.kind === "final") badges.push("◐");
if (m.beats || m.division) badges.push(`${s.meter.beats}/${s.meter.division}`);
if (m.tempo) badges.push(`♩${s.tempo}`);
if (s.repeatStart) badges.push("‖:");
if (s.repeatEnd) badges.push(":‖");
if (s.ending) badges.push(`${s.ending}ª`);
let ferm = 0;
for (let i = s.start; i < s.start + s.steps; i++) if (form.fermatas[i]) ferm++;
if (ferm) badges.push(`𝄐${ferm}`);
return (
<button key={s.idx} onClick={() => onSelect(s.idx)} aria-pressed={on}
title={`Compás ${s.idx + 1} · ${s.steps} pasos · ${s.meter.beats}/${s.meter.division} · ♩=${s.tempo}`}
className={`shrink-0 min-w-[54px] px-2 py-1.5 rounded-xl border-2 transition touch-manipulation flex flex-col items-center gap-0.5 ${on ? "bg-gradient-to-br from-violet-600 to-fuchsia-600 border-transparent text-white shadow-[0_0_14px_rgba(139,92,246,.5)]" : "bg-white dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-violet-400"}`}>
<span className="text-[12px] font-black font-mono leading-none">{s.idx + 1}</span>
<span className={`text-[8px] font-bold leading-none flex gap-0.5 flex-wrap justify-center max-w-[76px] ${on ? "text-white/85" : "text-zinc-400"}`}>{badges.length ? badges.join(" ") : `${s.meter.beats}/${s.meter.division}`}</span>
</button>
);
})}
</div>
{seg && (
<div className="flex items-end gap-2.5 flex-wrap p-2.5 rounded-xl bg-zinc-100/80 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800">
<span className="text-[11px] font-black text-violet-600 dark:text-violet-300 shrink-0 py-1.5">Compás {selected + 1}{seg.kind === "pickup" ? " · anacrusa" : seg.kind === "final" ? " · final corto" : ""}</span>
<label className="flex flex-col gap-1" title="Compás propio de este compás">
<span className="text-[9px] font-bold uppercase tracking-wider text-zinc-400">Compás</span>
<span className="flex items-center gap-1">
<select value={mod.beats ?? 0} onChange={(e) => { const v = Number(e.target.value); onMod(selected, { ...mod, beats: v || undefined }); }} className={`${selCls} w-16 font-mono`}>
<option value={0}>hereda {baseBeats}</option>
{Array.from({ length: 12 }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n}</option>)}
</select>
<span className="text-zinc-400 font-bold">/</span>
<select value={mod.division ?? 0} onChange={(e) => { const v = Number(e.target.value); onMod(selected, { ...mod, division: v || undefined }); }} className={`${selCls} w-20 font-mono`}>
<option value={0}>hereda {baseDivision}</option>
{[1, 2, 4, 8, 16, 32].map(n => <option key={n} value={n}>{n}</option>)}
</select>
</span>
</label>
<label className="flex flex-col gap-1" title="Cambio de tempo desde este compás (se escribe ♩ = N sobre el pentagrama)">
<span className="text-[9px] font-bold uppercase tracking-wider text-zinc-400">Tempo</span>
<span className="flex items-center gap-1.5">
<input type="number" min={30} max={260} value={mod.tempo ?? ""} placeholder={`${baseBpm}`} onChange={(e) => { const v = Number(e.target.value); onMod(selected, { ...mod, tempo: v >= 30 ? clamp(Math.round(v), 30, 260) : undefined }); }} className={`${selCls} w-20 font-mono`} />
{mod.tempo ? <TempoMarkIcon bpm={seg.tempo} size={13} color="#0f766e" /> : <span className="text-[10px] text-zinc-400">hereda</span>}
{mod.tempo && <button onClick={() => onMod(selected, { ...mod, tempo: undefined })} title="Volver a heredar" className="w-7 h-7 rounded-lg bg-zinc-200 dark:bg-zinc-800 text-zinc-500 hover:text-rose-500 text-xs font-bold touch-manipulation">×</button>}
</span>
</label>
<div className="flex flex-col gap-1">
<span className="text-[9px] font-bold uppercase tracking-wider text-zinc-400">Repetición</span>
<span className="flex items-center gap-1.5">
<button onClick={() => onMod(selected, { ...mod, repeatStart: !mod.repeatStart })} aria-pressed={!!mod.repeatStart} title="Abrir repetición ‖:" className={toggle(!!mod.repeatStart, "bg-violet-600 border-violet-600 text-white")}>‖: abre</button>
<button onClick={() => onMod(selected, { ...mod, repeatEnd: !mod.repeatEnd })} aria-pressed={!!mod.repeatEnd} title="Cerrar repetición :‖" className={toggle(!!mod.repeatEnd, "bg-violet-600 border-violet-600 text-white")}>:‖ cierra</button>
</span>
</div>
<label className="flex flex-col gap-1" title="Casilla de 1ª o 2ª vez">
<span className="text-[9px] font-bold uppercase tracking-wider text-zinc-400">Casilla</span>
<select value={mod.ending ?? 0} onChange={(e) => { const v = Number(e.target.value) as 0 | 1 | 2; onMod(selected, { ...mod, ending: v || undefined }); }} className={`${selCls} w-32`}>
<option value={0}>ninguna</option><option value={1}>1ª vez</option><option value={2}>2ª vez</option>
</select>
</label>
<button onClick={() => onMod(selected, null)} title="Quitar los ajustes de este compás" className="h-8 px-2.5 rounded-lg text-[11px] font-bold bg-rose-500/10 border border-rose-400/40 text-rose-600 dark:text-rose-300 hover:bg-rose-500/20 transition touch-manipulation">Limpiar compás</button>
</div>
)}
<p className="text-[10px] text-zinc-400 leading-snug">
Las repeticiones se dibujan como <strong className="text-zinc-500 dark:text-zinc-300">barras reales</strong> (gruesa + fina + dos puntos) y se tocan de verdad. El <strong className="text-zinc-500 dark:text-zinc-300">calderón</strong> se pone paso a paso en la lane 𝄐 y sirve también sobre silencios. Con el loop manual activo manda el loop; al apagarlo, manda la forma.
</p>
</div>
);
});
// ═══════════════════════════════════════════════════════════════════════════
// PENTAGRAMA · calderón real, tempo real, barras de repetición reales
// ═══════════════════════════════════════════════════════════════════════════
interface StaffContentProps { measures: ScoreMeasure[]; notation: NotationElement[]; posMap: Map<number, { si: number; headX: number }>; si: number; sysLeft: number; sysWidth: number; sysStart: number; sysCount: number; effIdx: number; xStyle: boolean; showFirstMeter: boolean; cuts: boolean[]; showMeasureNumbers?: boolean; showBarlines?: boolean; isLastSystem?: boolean; loopEnabled: boolean; loopStart: number; loopEnd: number; showLoopShade?: boolean; onEdit?: (el: NotationElement) => void; onLoopTap?: (m: number) => void; onSelectMeasure?: (m: number) => void; countMode?: "syll" | "num" | "off";}
function StaffContent(p: StaffContentProps) {
const VIOLET = "#8b5cf6";
const endX = p.sysWidth - SC.PAD_R;
const top = SC.STAFF_Y - 13, bottom = SC.STAFF_Y + 13;
const showNums = p.showMeasureNumbers !== false; const showBars = p.showBarlines !== false; const showShade = p.showLoopShade !== false;
const loopShade = () => {
if (!showShade || !p.loopEnabled) return null;
const from = Math.max(p.loopStart - 1, p.sysStart); const to = Math.min(p.loopEnd, p.sysStart + p.sysCount);
if (to <= from) return null;
const x1 = p.measures[from - p.sysStart].x; const last = p.measures[to - 1 - p.sysStart]; const x2 = last.x + last.w;
return (<g pointerEvents="none"><rect x={x1} y={SC.PLAY_TOP - 8} width={x2 - x1} height={SC.PLAY_H + 16} fill={VIOLET} opacity={0.07} /><line x1={x1} y1={SC.PLAY_TOP - 8} x2={x2} y2={SC.PLAY_TOP - 8} stroke={VIOLET} strokeWidth={2} opacity={0.55} /><text x={x1 + 2} y={SC.PLAY_TOP - 12} fontSize={10} fontWeight={700} fill={VIOLET}>⟲</text></g>);
};
const renderSlot = (sl: ScoreSlot, seg: Segment) => {
const e = sl.el;
const isNote = e.type === "note"; const ink = "currentColor";
const hx = sl.headX; const sx = hx + 4.6; const filled = e.figure !== "whole" && e.figure !== "half"; const hasStem = e.figure !== "whole";
const value = e.endStep - e.startStep;
const ghost = isNote && e.level === 3;
const cutRest = !isNote && !!p.cuts?.[e.startStep];
const dynTxt = isNote ? `${e.level === 2 ? " · acento ＞" : e.level === 3 ? " · ghost ◌" : ""}${e.art === 1 ? " · staccato •" : e.art === 2 ? " · tenuto –" : ""} · vel ${Math.round(e.vel * 100)}%` : "";
const name = e.measureRest ? "Silencio de compás completo" : `${isNote ? "Nota" : "Silencio"} de ${FIGURE_NAMES[e.figure]}${e.dotted ? " con puntillo" : ""}${e.tied ? " (ligada)" : ""}${e.tuplet ? ` · ${TUPLET_NAMES[e.tuplet.k]} ${e.tuplet.k}:${e.tuplet.normal}` : ""}${e.fermata ? ` · ${FERMATA_NAMES[e.fermata]}` : ""}${dynTxt}`;
const editHint = p.onEdit ? (cutRest ? " · silencio articulado: clic para devolver la duración" : isNote ? " · clic para quitar el golpe" : " · clic para poner el golpe") : "";
const fy = SC.STEM_TOP - (e.tuplet ? 18 : 4);
const fscale = 0.85 + e.fermata * 0.08;
const fw = 9.5 * fscale, fh = 13 * fscale;
return (
<g key={sl.idx} onClick={p.onEdit ? () => p.onEdit!(e) : undefined} className={p.onEdit ? "cursor-pointer" : undefined}>
<title>{`${name} = ${value} ${value === 1 ? FIGURE_NAMES[FIGURE_ORDER[p.effIdx]] : FIGURE_PLURAL[FIGURE_ORDER[p.effIdx]]}${editHint}`}</title>
<rect x={sl.x} y={SC.PLAY_TOP} width={sl.w} height={SC.PLAY_H} fill="transparent" />
{isNote ? (<><g opacity={ghost ? 0.55 : 1}>{p.xStyle ? (<>{!filled && <ellipse cx={hx} cy={SC.STAFF_Y} rx={7.6} ry={6} fill="none" stroke={ink} strokeWidth={1.7} />}<line x1={hx - 4.8} y1={SC.STAFF_Y - 4.8} x2={hx + 4.8} y2={SC.STAFF_Y + 4.8} stroke={ink} strokeWidth={2.8} strokeLinecap="round" /><line x1={hx - 4.8} y1={SC.STAFF_Y + 4.8} x2={hx + 4.8} y2={SC.STAFF_Y - 4.8} stroke={ink} strokeWidth={2.8} strokeLinecap="round" /></>) : (<ellipse cx={hx} cy={SC.STAFF_Y} rx={e.figure === "whole" ? 7.4 : 6} ry={e.figure === "whole" ? 5 : 4.4} transform={`rotate(-18 ${hx} ${SC.STAFF_Y})`} fill={filled ? ink : "none"} stroke={ink} strokeWidth={filled ? 0 : 2} />)}{hasStem && <line x1={sx} y1={SC.STAFF_Y - 3} x2={sx} y2={SC.STEM_TOP} stroke={ink} strokeWidth={1.8} />}</g>{e.dotted && <circle cx={hx + 12} cy={SC.STAFF_Y - 4.5} r={2} fill={ink} />}{!e.tied && e.level === 2 && <path d={`M ${hx - 5} ${SC.STEM_TOP - 10} L ${hx + 5} ${SC.STEM_TOP - 6} L ${hx - 5} ${SC.STEM_TOP - 2}`} fill="none" stroke={ink} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />}{!e.tied && e.art === 1 && <circle cx={hx} cy={SC.STAFF_Y + 11} r={1.7} fill={ink} />}{!e.tied && e.art === 2 && <line x1={hx - 4} y1={SC.STAFF_Y + 11} x2={hx + 4} y2={SC.STAFF_Y + 11} stroke={ink} strokeWidth={1.6} strokeLinecap="round" />}{ghost && <g fill={ink} opacity={0.75} fontSize={15} fontFamily="Georgia, serif"><text x={hx - 14} y={SC.STAFF_Y + 5}>(</text><text x={hx + 8} y={SC.STAFF_Y + 5}>)</text></g>}</>)
: e.measureRest || e.figure === "whole" ? (<><rect x={hx - 8} y={SC.STAFF_Y} width={16} height={5} fill={ink} />{e.dotted && <circle cx={hx + 12} cy={SC.STAFF_Y + 2.5} r={1.8} fill={ink} />}</>)
: e.figure === "half" ? (<><rect x={hx - 8} y={SC.STAFF_Y - 5} width={16} height={5} fill={ink} />{e.dotted && <circle cx={hx + 12} cy={SC.STAFF_Y - 2.5} r={1.8} fill={ink} />}</>)
: (<g transform={`translate(${hx - 16.2} ${SC.STAFF_Y - 16.2}) scale(1.35)`}><SilenceGlyph figure={e.figure} color={ink} dotted={e.dotted} /></g>)}
{e.fermata > 0 && (
<g pointerEvents="none">
<title>{FERMATA_NAMES[e.fermata]}</title>
<path d={`M ${hx - fw} ${fy} C ${hx - fw} ${fy - fh}, ${hx + fw} ${fy - fh}, ${hx + fw} ${fy}`} fill="none" stroke={ink} strokeWidth={1.9} strokeLinecap="round" />
<circle cx={hx} cy={fy - 3.2} r={1.9 * fscale} fill={ink} />
</g>
)}
{cutRest && <text x={sl.x + 2} y={SC.PLAY_TOP + 12} fontSize={10} fill="currentColor" opacity={0.7}>✂</text>}
{!e.tied && !e.measureRest && p.countMode !== "off" && (() => {
  const inSeg = e.startStep - seg.start;
  const txt = p.countMode === "num" ? (inSeg % seg.meter.beatSteps === 0 ? String(Math.floor(inSeg / seg.meter.beatSteps) + 1) : "") : countLabel(inSeg, seg.meter);
  return txt ? <text x={hx} y={SC.COUNT_Y} textAnchor="middle" fontSize={12.5} fontWeight={isNote ? 800 : 500} fill="currentColor" opacity={isNote ? 0.85 : 0.38}>{txt}</text> : null;
})()}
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
const repeatBars = (x: number, forward: boolean, key: string) => (
<g key={key} pointerEvents="none">
<title>{forward ? "Inicio de repetición ‖:" : "Fin de repetición :‖"}</title>
{forward ? (<>
<rect x={x} y={top} width={3.6} height={bottom - top} fill="currentColor" />
<line x1={x + 6.5} y1={top} x2={x + 6.5} y2={bottom} stroke="currentColor" strokeWidth={1.2} />
<circle cx={x + 11} cy={SC.STAFF_Y - 4.5} r={1.8} fill="currentColor" />
<circle cx={x + 11} cy={SC.STAFF_Y + 4.5} r={1.8} fill="currentColor" />
</>) : (<>
<circle cx={x - 11} cy={SC.STAFF_Y - 4.5} r={1.8} fill="currentColor" />
<circle cx={x - 11} cy={SC.STAFF_Y + 4.5} r={1.8} fill="currentColor" />
<line x1={x - 6.5} y1={top} x2={x - 6.5} y2={bottom} stroke="currentColor" strokeWidth={1.2} />
<rect x={x - 3.6} y={top} width={3.6} height={bottom - top} fill="currentColor" />
</>)}
</g>
);
const firstMeter = p.measures[0]?.seg.meter;
const lastSeg = p.measures[p.measures.length - 1]?.seg;
return (
<>{loopShade()}
<line x1={p.sysLeft} y1={SC.STAFF_Y} x2={endX} y2={SC.STAFF_Y} stroke="currentColor" strokeWidth={1.6} />
<rect x={12} y={SC.STAFF_Y - 11} width={3.2} height={22} fill="currentColor" /><rect x={19} y={SC.STAFF_Y - 11} width={3.2} height={22} fill="currentColor" />
{p.showFirstMeter && firstMeter && (<><text x={46} y={SC.STAFF_Y - 2.5} textAnchor="middle" fontSize={17} fontWeight={800} fill="currentColor" fontFamily="Georgia, serif">{firstMeter.beats}</text><text x={46} y={SC.STAFF_Y + 15.5} textAnchor="middle" fontSize={17} fontWeight={800} fill="currentColor" fontFamily="Georgia, serif">{firstMeter.division}</text></>)}
{p.measures.map(me => {
const seg = me.seg;
const inLoop = p.loopEnabled && me.idx + 1 >= p.loopStart && me.idx + 1 <= p.loopEnd;
const tx = me.x + 2;
return (
<g key={me.idx}>
{me.showTempo && (
<g pointerEvents="none">
<title>{`Cambio de tempo: negra = ${seg.tempo}`}</title>
<ellipse cx={tx + 3.8} cy={SC.TEMPO_Y} rx={3.6} ry={2.7} transform={`rotate(-18 ${tx + 3.8} ${SC.TEMPO_Y})`} fill="currentColor" />
<rect x={tx + 6.6} y={SC.TEMPO_Y - 12} width={1.4} height={11.4} fill="currentColor" />
<text x={tx + 11} y={SC.TEMPO_Y + 3} fontSize={11.5} fontWeight={800} fill="currentColor" fontFamily="Georgia, serif">= {seg.tempo}</text>
</g>
)}
{seg.ending && (<g pointerEvents="none"><line x1={me.x + 2} y1={SC.VOLTA_Y} x2={me.x + me.w - 2} y2={SC.VOLTA_Y} stroke={VIOLET} strokeWidth={1.4} /><line x1={me.x + 2} y1={SC.VOLTA_Y} x2={me.x + 2} y2={SC.VOLTA_Y + 8} stroke={VIOLET} strokeWidth={1.4} /><text x={me.x + 6} y={SC.VOLTA_Y + 10} fontSize={10} fontWeight={800} fill={VIOLET}>{seg.ending}.</text></g>)}
{showNums && (<g onClick={p.onSelectMeasure ? (e) => { e.stopPropagation(); p.onSelectMeasure!(me.idx); } : p.onLoopTap ? (e) => { e.stopPropagation(); p.onLoopTap!(me.idx + 1); } : undefined} className={p.onSelectMeasure || p.onLoopTap ? "cursor-pointer" : undefined}>
<title>{`Compás ${me.idx + 1} · ${seg.meter.beats}/${seg.meter.division} · ♩=${seg.tempo}${p.onSelectMeasure ? " · toca para editarlo en el panel Forma" : ""}`}</title>
<rect x={me.x} y={SC.NUM_Y - 13} width={36} height={18} fill="transparent" />
<text x={me.x + 3} y={SC.NUM_Y} fontSize={11} fontWeight={700} fill={inLoop ? VIOLET : "currentColor"} opacity={inLoop ? 1 : 0.55}>{seg.kind === "pickup" ? "Anac." : me.idx + 1}{inLoop ? " ⟲" : ""}</text>
</g>)}
{me.showMeter && !p.showFirstMeter && (<g pointerEvents="none"><text x={me.x + 13} y={SC.STAFF_Y - 2.5} textAnchor="middle" fontSize={14} fontWeight={800} fill="currentColor" fontFamily="Georgia, serif">{seg.meter.beats}</text><text x={me.x + 13} y={SC.STAFF_Y + 12.5} textAnchor="middle" fontSize={14} fontWeight={800} fill="currentColor" fontFamily="Georgia, serif">{seg.meter.division}</text></g>)}
{showBars && !seg.repeatStart && <line x1={me.x} y1={top} x2={me.x} y2={bottom} stroke="currentColor" strokeWidth={1.2} opacity={0.85} />}
{seg.repeatStart && repeatBars(me.x, true, `rs${me.idx}`)}
{me.slots.map(sl => renderSlot(sl, seg))}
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
{seg.repeatEnd && repeatBars(me.x + me.w, false, `re${me.idx}`)}
</g>
);
})}
{ties}
{showBars && (p.isLastSystem && !lastSeg?.repeatEnd ? (<><line x1={endX - 7} y1={top} x2={endX - 7} y2={bottom} stroke="currentColor" strokeWidth={1.2} /><rect x={endX - 3.5} y={top} width={3.5} height={bottom - top} fill="currentColor" /></>) : !lastSeg?.repeatEnd ? (<line x1={endX} y1={top} x2={endX} y2={bottom} stroke="currentColor" strokeWidth={1.2} opacity={0.85} />) : null)}
</>
);
}
// ═══════════════════════════════════════════════════════════════════════════
// PARTE INDIVIDUAL
// ═══════════════════════════════════════════════════════════════════════════
interface RhythmScoreProps { clock: NexusClock; track: Track; partNumber: number; partTotal: number; audible: boolean; notation: NotationElement[]; sm: SegMap; effIdx: number; bpm: number; loopEnabled: boolean; loopStart: number; loopEnd: number; onLoopTap: (measure: number) => void; scrollRef: React.RefObject<HTMLDivElement | null>; onEdit: (el: NotationElement) => void; onSelectMeasure: (m: number) => void; userScrolledRef: React.MutableRefObject<number>; }
const RhythmScore = memo(function RhythmScore({ clock, track, partNumber, partTotal, audible, notation, sm, effIdx, bpm, loopEnabled, loopStart, loopEnd, onLoopTap, scrollRef, onEdit, onSelectMeasure, userScrolledRef }: RhythmScoreProps) {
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
const layout = useMemo(() => (width > 40 ? buildScoreLayout(notation, sm, width) : null), [notation, sm, width]);
const posMap = useMemo(() => { const map = new Map<number, { si: number; headX: number }>(); layout?.systems.forEach((sys, si) => sys.measures.forEach(me => me.slots.forEach(sl => map.set(sl.idx, { si, headX: sl.headX })))); return map; }, [layout]);
const lookup = useMemo(() => (layout ? buildPartLookup(layout, sm.totalSteps) : null), [layout, sm.totalSteps]);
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
const m0 = sm.segs[0]?.meter;
return (
<div className="relative bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 rounded-md shadow-lg border border-zinc-300 dark:border-zinc-700 px-3 py-5 sm:px-8 sm:py-8">
<div className="flex items-start justify-between gap-2 mb-1">
<span className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">Parte {partNumber} / {partTotal}</span>
{!audible ? <span className="text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 rounded bg-rose-500/15 text-rose-600 dark:text-rose-300 border border-rose-500/30">{track.muted ? "Silenciada" : "Fuera del solo"}</span> : track.solo && <span className="text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 rounded bg-amber-400/20 text-amber-600 dark:text-amber-300 border border-amber-400/40">Solo</span>}
</div>
<div className="text-center font-serif text-lg sm:text-2xl font-bold tracking-wide">{track.label}</div>
<div className="text-center text-[10px] sm:text-xs uppercase tracking-[0.25em] text-zinc-500 dark:text-zinc-400">Lectura rítmica · {m0?.beats}/{m0?.division}{m0 && m0.k > 1 ? ` · ${TUPLET_NAMES[m0.k]} ${m0.k}:${m0.normal}` : ""}{sm.segs[0]?.kind === "pickup" ? " · con anacrusa" : ""}</div>
<div className="text-center text-[10px] sm:text-[11px] text-zinc-400 dark:text-zinc-500 mb-4 font-serif italic">{AUTHOR} · {AUTHOR_LINE}</div>
<div className="flex items-center justify-between mb-2 text-xs sm:text-sm font-semibold">
<span className="flex items-center gap-1 font-serif"><FigureIcon figure="quarter" size={15} /> = {bpm}</span>
{loopEnabled && <span className="text-violet-600 dark:text-violet-300 text-[11px] sm:text-xs font-bold uppercase tracking-wider">⟲ Loop {loopStart}–{loopEnd}</span>}
</div>
<div ref={wrapRef} className="w-full transition-opacity duration-200" style={{ opacity: audible ? 1 : 0.4 }}>
{layout?.systems.map((sys, si) => (
<div key={si} ref={el => { sysRefs.current[si] = el; }} className="mb-1">
<svg width={sys.width} height={SC.SYS_H} viewBox={`0 0 ${sys.width} ${SC.SYS_H}`} className="block max-w-none select-none">
<StaffContent measures={sys.measures} notation={notation} posMap={posMap} si={si} sysLeft={sys.left} sysWidth={sys.width} sysStart={sys.start} sysCount={sys.count} effIdx={effIdx} xStyle={X_HEADS.has(track.type)} showFirstMeter={si === 0} cuts={track.cuts} isLastSystem={si === layout.systems.length - 1} loopEnabled={loopEnabled} loopStart={loopStart} loopEnd={loopEnd} onEdit={onEdit} onLoopTap={onLoopTap} onSelectMeasure={onSelectMeasure} />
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
// SCORE DEL DIRECTOR
// ═══════════════════════════════════════════════════════════════════════════
interface FullScoreProps { clock: NexusClock; tracks: Track[]; notations: NotationElement[][]; sm: SegMap; effIdx: number; bpm: number; loopEnabled: boolean; loopStart: number; loopEnd: number; onLoopTap: (measure: number) => void; onEdit: (trackId: string, el: NotationElement) => void; onSelectMeasure: (m: number) => void; scrollRef: React.RefObject<HTMLDivElement | null>; userScrolledRef: React.MutableRefObject<number>; }
const FullScore = memo(function FullScore({ clock, tracks, notations, sm, effIdx, bpm, loopEnabled, loopStart, loopEnd, onLoopTap, onEdit, onSelectMeasure, scrollRef, userScrolledRef }: FullScoreProps) {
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
const measures = sm.segs.length;
const layout = useMemo(() => (width > 140 && tracks.length > 0 ? buildFullScoreLayout(notations, sm, musicW) : null), [notations, sm, musicW, width, tracks.length]);
const posMaps = useMemo(() => tracks.map((_, ti) => { const map = new Map<number, { si: number; headX: number }>(); layout?.systems.forEach((sys, si) => sys.staves[ti]?.measures.forEach(me => me.slots.forEach(sl => map.set(sl.idx, { si, headX: sl.headX })))); return map; }), [layout, tracks]);
const lookups = useMemo(() => (layout ? buildFullLookups(layout, tracks.length, sm.totalSteps) : null), [layout, tracks.length, sm.totalSteps]);
const measureMeta = useMemo(() => {
if (!layout) return null;
const sysOf = new Int32Array(measures); const mx = new Float64Array(measures); const mw = new Float64Array(measures);
layout.systems.forEach((sys, si) => sys.measures.forEach((me, k) => { const idx = sys.start + k; sysOf[idx] = si; mx[idx] = me.x; mw[idx] = me.w; }));
return { sysOf, mx, mw };
}, [layout, measures]);
useLayoutEffect(() => {
offsetsRef.current = (layout?.systems ?? []).map((_, i) => { const el = sysRefs.current[i]; return el ? { left: el.offsetLeft, top: el.offsetTop } : { left: 0, top: 0 }; });
lastHlRef.current = []; lastSysRef.current = -1;
}, [layout, tracks.length]);
const lookupsRef = useRef(lookups); lookupsRef.current = lookups;
const metaRef = useRef(measureMeta); metaRef.current = measureMeta;
const layoutRef = useRef(layout); layoutRef.current = layout;
const smRef = useRef(sm); smRef.current = sm;
const labelWRef = useRef(labelW); labelWRef.current = labelW;
const trackCountRef = useRef(tracks.length); trackCountRef.current = tracks.length;
const notationsRef = useRef(notations); notationsRef.current = notations;
useEffect(() => clock.onFrame((f) => {
const el = playRef.current; const L = layoutRef.current; const lks = lookupsRef.current; const meta = metaRef.current; const S = smRef.current;
if (!el || !L || !lks || !meta) return;
if (f.step < 0 || f.intStep < 0) {
el.style.opacity = "0";
hlRefs.current.forEach(g => g?.setAttribute("opacity", "0"));
lastHlRef.current = []; lastSysRef.current = -1;
return;
}
const mi = clamp(S.segOf[f.intStep] ?? 0, 0, S.segs.length - 1);
const seg = S.segs[mi];
const si = meta.sysOf[mi];
const rel = clamp((f.step - seg.start) / Math.max(1, seg.steps), 0, 1);
const off = offsetsRef.current[si];
if (off) { el.style.opacity = f.playing ? "1" : "0.5"; el.style.transform = `translate(${off.left + labelWRef.current + meta.mx[mi] + rel * meta.mw[mi]}px, ${off.top + FS.TOP + SC.PLAY_TOP}px)`; }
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
const isNote = notationsRef.current[ti]?.[lk.gidx[idx]]?.type === "note";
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
}), [clock, scrollRef, userScrolledRef]);
const anySolo = tracks.some(t => t.solo);
const VIOLET = "#8b5cf6"; const AMBER = "#f59e0b";
const topLine = FS.TOP + SC.STAFF_Y; const botLine = FS.TOP + (n - 1) * FS.GAP + SC.STAFF_Y;
const shortLabel = (s: string) => { const max = labelW < 80 ? 9 : 14; return s.length > max ? s.slice(0, max - 1) + "…" : s; };
const m0 = sm.segs[0]?.meter;
return (
<div className="relative bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 rounded-md shadow-lg border border-zinc-300 dark:border-zinc-700 px-3 py-5 sm:px-8 sm:py-8">
<div className="text-center font-serif text-xl sm:text-3xl font-bold tracking-wide">Score del director</div>
<div className="text-center text-[10px] sm:text-xs uppercase tracking-[0.25em] text-zinc-500 dark:text-zinc-400 mt-1">{APP_NAME} · {m0?.beats}/{m0?.division}{m0 && m0.k > 1 ? ` · ${TUPLET_NAMES[m0.k]} ${m0.k}:${m0.normal}` : ""} · {measures} {compasesWord(measures)} · {tracks.length} pista{tracks.length > 1 ? "s" : ""}</div>
<div className="text-center text-[10px] sm:text-[12px] text-zinc-500 dark:text-zinc-400 mb-4 font-serif italic">{AUTHOR} · {AUTHOR_LINE}</div>
<div className="flex items-center justify-between mb-3 text-xs sm:text-sm font-semibold">
<span className="flex items-center gap-1 font-serif"><FigureIcon figure="quarter" size={15} /> = {bpm}</span>
{loopEnabled && <span className="text-violet-600 dark:text-violet-300 text-[11px] sm:text-xs font-bold uppercase tracking-wider">⟲ Loop {loopStart}–{loopEnd}</span>}
</div>
{tracks.length === 0 && (<div className="py-14 text-center text-zinc-400 text-sm">No hay pistas todavía.</div>)}
<div ref={wrapRef} className="w-full">
{layout?.systems.map((sys, si) => {
const svgW = Math.max(width, labelW + sys.width);
const isLast = si === layout.systems.length - 1; const endX = labelW + sys.width - SC.PAD_R;
const loopFrom = Math.max(loopStart - 1, sys.start); const loopTo = Math.min(loopEnd, sys.start + sys.count);
const lx1 = loopTo > loopFrom ? labelW + sys.measures[loopFrom - sys.start].x : 0;
const lx2 = loopTo > loopFrom ? labelW + sys.measures[loopTo - 1 - sys.start].x + sys.measures[loopTo - 1 - sys.start].w : 0;
const lastSeg = sm.segs[sys.start + sys.count - 1];
const gTop = topLine - 13, gBot = botLine + 13;
return (
<div key={si} ref={el => { sysRefs.current[si] = el; }} className="mb-3">
<svg width={svgW} height={sysH} viewBox={`0 0 ${svgW} ${sysH}`} className="block max-w-none select-none">
{loopEnabled && loopTo > loopFrom && (<g pointerEvents="none"><rect x={lx1} y={FS.TOP + SC.PLAY_TOP - 6} width={lx2 - lx1} height={botLine + 40 - (FS.TOP + SC.PLAY_TOP - 6)} fill={VIOLET} opacity={0.06} /><line x1={lx1} y1={FS.TOP + SC.PLAY_TOP - 6} x2={lx2} y2={FS.TOP + SC.PLAY_TOP - 6} stroke={VIOLET} strokeWidth={2} opacity={0.5} /><text x={lx1 + 3} y={12} fontSize={9} fontWeight={700} fill={VIOLET}>⟲ REPETIR</text></g>)}
<path d={`M ${labelW - 8} ${topLine - 14} q -6 4 -6 ${(botLine - topLine + 28) / 2} q 0 ${(botLine - topLine + 28) / 2} 6 ${(botLine - topLine + 28) / 2}`} fill="none" stroke="currentColor" strokeWidth={2} opacity={0.85} />
<line x1={labelW - 3} y1={topLine - 14} x2={labelW - 3} y2={botLine + 14} stroke="currentColor" strokeWidth={2.6} />
{sys.measures.map((me, k) => {
const seg = sm.segs[sys.start + k];
const x = labelW + me.x;
const dotYs = tracks.map((_, ti) => [FS.TOP + ti * FS.GAP + SC.STAFF_Y - 4.5, FS.TOP + ti * FS.GAP + SC.STAFF_Y + 4.5]).flat();
return (<g key={me.idx}>
{!seg.repeatStart && <line x1={x} y1={gTop} x2={x} y2={gBot} stroke="currentColor" strokeWidth={1.2} opacity={0.85} />}
{seg.repeatStart && (<g pointerEvents="none"><title>Inicio de repetición ‖:</title><rect x={x} y={gTop} width={3.6} height={gBot - gTop} fill="currentColor" /><line x1={x + 6.5} y1={gTop} x2={x + 6.5} y2={gBot} stroke="currentColor" strokeWidth={1.2} />{dotYs.map((dy, i) => <circle key={i} cx={x + 11} cy={dy} r={1.8} fill="currentColor" />)}</g>)}
{seg.repeatEnd && (<g pointerEvents="none"><title>Fin de repetición :‖</title>{dotYs.map((dy, i) => <circle key={i} cx={x + me.w - 11} cy={dy} r={1.8} fill="currentColor" />)}<line x1={x + me.w - 6.5} y1={gTop} x2={x + me.w - 6.5} y2={gBot} stroke="currentColor" strokeWidth={1.2} /><rect x={x + me.w - 3.6} y={gTop} width={3.6} height={gBot - gTop} fill="currentColor" /></g>)}
{seg.ending && (<g pointerEvents="none"><line x1={x + 2} y1={FS.TOP + SC.VOLTA_Y} x2={x + me.w - 2} y2={FS.TOP + SC.VOLTA_Y} stroke={VIOLET} strokeWidth={1.4} /><line x1={x + 2} y1={FS.TOP + SC.VOLTA_Y} x2={x + 2} y2={FS.TOP + SC.VOLTA_Y + 8} stroke={VIOLET} strokeWidth={1.4} /><text x={x + 6} y={FS.TOP + SC.VOLTA_Y + 10} fontSize={10} fontWeight={800} fill={VIOLET}>{seg.ending}.</text></g>)}
</g>);
})}
{isLast && !lastSeg?.repeatEnd ? (<><line x1={endX - 7} y1={gTop} x2={endX - 7} y2={gBot} stroke="currentColor" strokeWidth={1.2} /><rect x={endX - 3.5} y={gTop} width={3.5} height={gBot - gTop} fill="currentColor" /></>) : !lastSeg?.repeatEnd ? (<line x1={endX} y1={gTop} x2={endX} y2={gBot} stroke="currentColor" strokeWidth={1.2} opacity={0.85} />) : null}
{tracks.map((t, ti) => {
const audible = anySolo ? t.solo : !t.muted;
return (
<g key={t.id}>
<text x={labelW - 14} y={FS.TOP + ti * FS.GAP + SC.STAFF_Y + 3.5} textAnchor="end" fontSize={labelW < 80 ? 8.5 : 10} fontWeight={700} fill={t.solo ? AMBER : "currentColor"} opacity={audible ? 0.9 : 0.4}>{shortLabel(t.label)}</text>
<g transform={`translate(${labelW}, ${FS.TOP + ti * FS.GAP})`} opacity={audible ? 1 : 0.38}>
<StaffContent measures={sys.staves[ti]?.measures ?? []} notation={notations[ti] ?? []} posMap={posMaps[ti] ?? new Map()} si={si} sysLeft={sys.left} sysWidth={sys.width} sysStart={sys.start} sysCount={sys.count} effIdx={effIdx} xStyle={X_HEADS.has(t.type)} showFirstMeter={si === 0} cuts={t.cuts} showMeasureNumbers={ti === 0} showBarlines={false} showLoopShade={false} loopEnabled={loopEnabled} loopStart={loopStart} loopEnd={loopEnd} onEdit={(el) => onEdit(t.id, el)} onLoopTap={ti === 0 ? onLoopTap : undefined} onSelectMeasure={ti === 0 ? onSelectMeasure : undefined} />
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
<div ref={playRef} className="absolute left-0 top-0 w-[3px] rounded-full bg-amber-500 pointer-events-none opacity-0" style={{ height: Math.max(60, sysH - 44), boxShadow: "0 0 8px rgba(245,158,11,0.8)" }} />
</div>
);
});
// ═══════════════════════════════════════════════════════════════════════════
// CELDAS
// ═══════════════════════════════════════════════════════════════════════════
interface StepCellProps { i: number; value: StepValue; art: Articulation; vel: number; measureStart: boolean; beatStart: boolean; parity: boolean; zebraOn: boolean; fermata: number; onPaint: (i: number, shift: boolean, alt: boolean) => void; onCycle: (i: number) => void; }
const StepCell = memo(function StepCell({ i, value, art, vel, measureStart, beatStart, parity, zebraOn, fermata, onPaint, onCycle }: StepCellProps) {
const active = value > 0;
const size = Math.round((value === 2 ? 16 : value === 3 ? 9 : 12) * (0.7 + 0.3 * clamp(vel, 0, 1)));
const dotCls = value === 2
? "bg-amber-400 ring-2 ring-amber-300/70 shadow-[0_0_10px_rgba(251,191,36,.8)]"
: value === 3
? "bg-transparent border-2 border-sky-400/80 opacity-80"
: `bg-violet-600 dark:bg-violet-400 ${beatStart ? "ring-2 ring-violet-400/40 dark:ring-violet-300/30" : ""}`;
return (
<button
onClick={(e) => onPaint(i, e.shiftKey, e.altKey)}
onContextMenu={(e) => { e.preventDefault(); onCycle(i); }}
style={{ width: CELL, minWidth: CELL }}
className={`relative shrink-0 h-full flex items-center justify-center border-r touch-manipulation ${measureStart ? "border-l-4 border-l-zinc-600 dark:border-l-zinc-300 border-r-zinc-200 dark:border-r-zinc-800" : beatStart ? "border-l-2 border-l-zinc-400 dark:border-l-zinc-500 border-r-zinc-200 dark:border-r-zinc-800" : "border-r-zinc-200 dark:border-r-zinc-800"} ${fermata ? "bg-amber-400/10" : zebraOn && parity && !measureStart && !beatStart ? "bg-zinc-100/70 dark:bg-zinc-800/30" : ""} hover:bg-violet-50 dark:hover:bg-violet-950/30`}
title={`Paso ${i + 1} · ${LEVEL_NAMES[value]}${active && art ? ` · ${ART_NAMES[art]}` : ""}${active ? ` · vel ${Math.round(vel * 100)}%` : ""}${fermata ? ` · ${FERMATA_NAMES[fermata]}` : ""} — clic: pincel · Shift: articulación · derecho: nivel · Alt: calderón`}>
{active && art === 1 && <span className="absolute top-[3px] left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-fuchsia-500 pointer-events-none" />}
{active && art === 2 && <span className="absolute bottom-[3px] left-1/2 -translate-x-1/2 w-2.5 h-[2px] rounded-full bg-teal-500 pointer-events-none" />}
{active
? <span className={`block rounded-full transition-transform duration-100 ${dotCls}`} style={{ width: size, height: size }} />
: <span className="block w-1 h-1 rounded-full bg-zinc-300 dark:bg-zinc-600" />}
{value === 2 && <span className="absolute top-[2px] right-[3px] text-[8px] font-black leading-none text-amber-500 pointer-events-none">›</span>}
{fermata > 0 && <span className="absolute bottom-[1px] right-[1px] pointer-events-none text-amber-600 dark:text-amber-400"><FermataGlyph size={10 + fermata} /></span>}
</button>
);
});
interface HeaderCellProps { i: number; seg: Segment; inSeg: number; effFigure: Figure; zebraOn: boolean; colorsOn: boolean; selected: boolean; tempoChange: boolean; onSelect: (m: number) => void; }
const HeaderCell = memo(function HeaderCell({ i, seg, inSeg, effFigure, zebraOn, colorsOn, selected, tempoChange, onSelect }: HeaderCellProps) {
const m = seg.meter;
const isMeasureStart = inSeg === 0;
const isUnitStart = inSeg % m.unitSteps === 0;
const isGroupStart = inSeg % m.beatSteps === 0;
const syll = countLabel(inSeg, m);
const parity = seg.idx % 2 === 1;
const tInner = m.k > 1 && inSeg % m.k > 0 && /^[0-9]+$/.test(syll);
const syllCls = colorsOn ? syllClass(syll, tInner) : isUnitStart ? "text-zinc-700 dark:text-zinc-200" : "text-zinc-400";
return (
<div style={{ width: CELL, minWidth: CELL }} title={`Paso ${i + 1} · compás ${seg.idx + 1} (${m.beats}/${m.division}, ♩=${seg.tempo})`}
className={`shrink-0 h-full flex flex-col items-center justify-start pt-1 gap-0.5 border-r ${isMeasureStart ? "border-l-4 border-l-zinc-600 dark:border-l-zinc-300 border-r-zinc-300 dark:border-r-zinc-600 bg-zinc-200/80 dark:bg-zinc-800" : isGroupStart ? "border-l-2 border-l-zinc-400 dark:border-l-zinc-500 border-r-zinc-300 dark:border-r-zinc-600 bg-zinc-100 dark:bg-zinc-900" : `border-r-zinc-200 dark:border-r-zinc-800 ${zebraOn && parity ? "bg-zinc-100/70 dark:bg-zinc-800/40" : ""}`}`}>
{isMeasureStart ? (
<button onClick={() => onSelect(seg.idx)} title={`Editar la forma del compás ${seg.idx + 1}`}
className={`text-[10px] font-black rounded px-1 leading-4 shadow-sm touch-manipulation transition ${selected ? "bg-gradient-to-br from-amber-400 to-orange-500 text-white ring-2 ring-amber-300" : "bg-gradient-to-br from-violet-600 to-fuchsia-600 text-white hover:brightness-110"}`}>
{seg.kind === "pickup" ? "A" : seg.idx + 1}
</button>
) : <span className="h-4" />}
<span className={`leading-none ${isGroupStart ? "text-[13px] font-black" : isUnitStart ? "text-[11px] font-bold" : "text-[10px] font-semibold"} ${syllCls}`}>{syll}</span>
{isMeasureStart && tempoChange
? <TempoMarkIcon bpm={seg.tempo} size={9} color="#0f766e" />
: <FigureIcon figure={effFigure} size={12} color="#a1a1aa" />}
</div>
);
});
// ── LANE DE CALDERÓN · un clic pone el calderón donde quieras ──
interface FermataLaneProps { start: number; end: number; totalSteps: number; fermatas: Record<number, number>; onToggle: (i: number) => void; onCycle: (i: number) => void; }
const FermataLane = memo(function FermataLane({ start, end, totalSteps, fermatas, onToggle, onCycle }: FermataLaneProps) {
const leadPx = start * CELL;
const tailPx = Math.max(0, (totalSteps - end) * CELL);
return (
<div className="relative flex bg-amber-50/70 dark:bg-amber-950/15 border-b border-amber-300/50 dark:border-amber-700/40 select-none" style={{ height: FERM_H, width: totalSteps * CELL }} title="Lane de calderón · clic para poner/quitar · clic derecho para cambiar la duración">
{leadPx > 0 && <div style={{ width: leadPx, minWidth: leadPx }} className="shrink-0" />}
{Array.from({ length: Math.max(0, end - start) }).map((_, k) => {
const i = start + k;
const f = fermatas[i] ?? 0;
return (
<button key={i}
onClick={() => onToggle(i)}
onContextMenu={(e) => { e.preventDefault(); onCycle(i); }}
style={{ width: CELL, minWidth: CELL }}
className={`shrink-0 h-full flex items-center justify-center border-r border-amber-300/30 dark:border-amber-700/25 touch-manipulation transition ${f ? "bg-amber-400/25 hover:bg-amber-400/35" : "hover:bg-amber-300/20"}`}
title={f ? `Paso ${i + 1} · ${FERMATA_NAMES[f]} · clic para quitar, clic derecho para cambiar` : `Paso ${i + 1} · clic para poner calderón (vale también sobre silencios)`}>
{f ? <span className="text-amber-700 dark:text-amber-300"><FermataGlyph size={12 + f * 2} /></span> : <span className="block w-1 h-1 rounded-full bg-amber-500/30" />}
</button>
);
})}
{tailPx > 0 && <div style={{ width: tailPx, minWidth: tailPx }} className="shrink-0" />}
</div>
);
});
interface VelocityLaneProps { track: Track; start: number; end: number; totalSteps: number; onVel: (id: string, i: number, v: number) => void; }
const VelocityLane = memo(function VelocityLane({ track, start, end, totalSteps, onVel }: VelocityLaneProps) {
const ref = useRef<HTMLDivElement>(null);
const dragRef = useRef(false);
const apply = (clientX: number, clientY: number) => {
const el = ref.current; if (!el) return;
const r = el.getBoundingClientRect();
const i = clamp(Math.floor((clientX - r.left) / CELL), 0, totalSteps - 1);
if (!track.steps[i]) return;
const v = clamp(1 - (clientY - r.top) / VEL_H, 0.05, 1);
onVel(track.id, i, Math.round(v * 100) / 100);
};
const leadPx = start * CELL;
const tailPx = Math.max(0, (totalSteps - end) * CELL);
return (
<div ref={ref}
className="relative flex border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50/90 dark:bg-zinc-950/70 cursor-ns-resize touch-none select-none"
style={{ height: VEL_H, width: totalSteps * CELL }}
onPointerDown={(e) => { dragRef.current = true; e.currentTarget.setPointerCapture(e.pointerId); apply(e.clientX, e.clientY); }}
onPointerMove={(e) => { if (dragRef.current) apply(e.clientX, e.clientY); }}
onPointerUp={() => { dragRef.current = false; }}
onPointerCancel={() => { dragRef.current = false; }}
title="Lane de velocidad · arrastra en vertical sobre un golpe">
{leadPx > 0 && <div style={{ width: leadPx, minWidth: leadPx }} className="shrink-0" />}
{Array.from({ length: Math.max(0, end - start) }).map((_, k) => {
const i = start + k;
const lv = (track.steps[i] ?? 0) as StepValue;
const v = track.vels?.[i] ?? defVel(track.type);
const h = Math.max(2, Math.round(v * (VEL_H - 8)));
const color = lv === 2 ? "bg-amber-400" : lv === 3 ? "bg-sky-400" : "bg-violet-500";
return (
<div key={i} className="shrink-0 h-full flex items-end justify-center border-r border-zinc-200/60 dark:border-zinc-800/60" style={{ width: CELL, minWidth: CELL }}>
{lv > 0
? <span className={`block rounded-t-sm ${color} opacity-90`} style={{ width: CELL - 14, height: h }} title={`Paso ${i + 1} · vel ${Math.round(v * 100)}%`} />
: <span className="block w-1 h-[2px] rounded-full bg-zinc-300 dark:bg-zinc-700 mb-[2px]" />}
</div>
);
})}
{tailPx > 0 && <div style={{ width: tailPx, minWidth: tailPx }} className="shrink-0" />}
<span className="absolute left-1 top-0.5 text-[8px] font-black uppercase tracking-wider text-zinc-400 pointer-events-none">vel</span>
</div>
);
});
interface NotationRowProps { notation: NotationElement[]; sm: SegMap; effFigure: Figure; start: number; end: number; onEdit: (el: NotationElement, stepIdx: number, shift?: boolean) => void; view: ReadingView; focus: Figure | null; cuts: boolean[]; }
const NotationRow = memo(function NotationRow({ notation, sm, effFigure, start, end, onEdit, view, focus, cuts }: NotationRowProps) {
let first = 0;
while (first < notation.length && notation[first].endStep <= start) first++;
let last = first;
while (last < notation.length && notation[last].startStep < end) last++;
const lead = first < notation.length ? notation[first].startStep : start;
const tail = last > first ? notation[last - 1].endStep : lead;
const total = sm.totalSteps;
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
// barras de repetición reales dentro de la ventana visible
const repeats: { x: number; forward: boolean; key: string }[] = [];
sm.segs.forEach(s => {
if (s.repeatStart) { const x = s.start * CELL; if (x >= winPx0 - 20 && x <= winPx1 + 20) repeats.push({ x, forward: true, key: `s${s.idx}` }); }
if (s.repeatEnd) { const x = (s.start + s.steps) * CELL; if (x >= winPx0 - 20 && x <= winPx1 + 20) repeats.push({ x, forward: false, key: `e${s.idx}` }); }
});
const voltas: { x1: number; x2: number; n: number; key: number }[] = [];
sm.segs.forEach(s => {
if (!s.ending) return;
const x1 = s.start * CELL, x2 = (s.start + s.steps) * CELL;
if (x2 >= winPx0 && x1 <= winPx1) voltas.push({ x1, x2, n: s.ending, key: s.idx });
});
const bTop = 16, bBot = H - 6, mid = (bTop + bBot) / 2;
return (
<div className="flex relative" style={{ height: H }}>
{lead > 0 && <div style={{ width: lead * CELL, minWidth: lead * CELL }} className="shrink-0 h-full" />}
{notation.slice(first, last).map((el, k) => {
const idx = first + k;
const value = el.endStep - el.startStep;
const width = value * CELL;
const seg = sm.segs[el.segIdx] ?? sm.segs[0];
const m = seg.meter;
const inSeg = el.startStep - seg.start;
const isMeasureStart = inSeg === 0;
const isBeatStart = inSeg % m.beatSteps === 0;
const isNote = el.type === "note";
const fs = FIGURE_STYLE[el.figure];
const dim = focus !== null && focus !== el.figure;
const hit = focus === el.figure;
const ghost = isNote && el.level === 3;
const accent = isNote && el.level === 2;
const mark = isNote && !el.tied ? `${accent ? "›" : ""}${el.art === 1 ? (accent ? " •" : "•") : el.art === 2 ? (accent ? " –" : "–") : ""}` : "";
const syll = countLabel(inSeg, m);
const tInner = m.k > 1 && inSeg % m.k > 0 && /^[0-9]+$/.test(syll);
const cutRest = !isNote && !!cuts?.[el.startStep];
const dynTxt = isNote ? `${accent ? " · acento ＞" : ghost ? " · ghost ◌" : ""}${el.art === 1 ? " · staccato •" : el.art === 2 ? " · tenuto –" : ""} · vel ${Math.round(el.vel * 100)}%` : "";
const name = el.measureRest ? "Silencio de compás completo" : `${isNote ? "Nota" : "Silencio"} de ${FIGURE_NAMES[el.figure]}${el.dotted ? " con puntillo" : ""}${el.tuplet ? ` · ${TUPLET_NAMES[el.tuplet.k]} ${el.tuplet.k}:${el.tuplet.normal}` : ""}${el.fermata ? ` · ${FERMATA_NAMES[el.fermata]}` : ""}${dynTxt}`;
const editHint = isNote
? (value > 1 ? "clic en el inicio: quitar · clic en la cola ✂: cortar · Shift+clic: articulación" : "clic para quitar el golpe · Shift+clic: articulación")
: cutRest ? "silencio articulado ✂ · clic para devolver la duración" : "clic para poner un golpe en ese punto";
const label = `${name}${el.tied ? " (ligada)" : ""} = ${value} ${value === 1 ? FIGURE_NAMES[effFigure] : FIGURE_PLURAL[effFigure]} · ${editHint}`;
const beatTicks: number[] = [];
if (view.ticks && isNote) for (let b = seg.start + Math.ceil(inSeg / m.beatSteps) * m.beatSteps; b < el.endStep; b += m.beatSteps) if (b > el.startStep) beatTicks.push((b - el.startStep) * CELL);
const unitTicks: number[] = [];
if (view.ticks && isNote && value >= m.unitSteps * 2) for (let u = seg.start + Math.ceil(inSeg / m.unitSteps) * m.unitSteps; u < el.endStep; u += m.unitSteps) if (u > el.startStep && (u - seg.start) % m.beatSteps !== 0) unitTicks.push((u - el.startStep) * CELL);
return (
<button key={idx}
onClick={(ev) => {
const rect = ev.currentTarget.getBoundingClientRect();
const pos = clamp(Math.floor((ev.clientX - rect.left) / CELL), 0, value - 1);
onEdit(el, el.startStep + pos, ev.shiftKey);
}}
title={label}
className={`relative h-full shrink-0 flex flex-col items-center justify-center border-r touch-manipulation transition-opacity duration-150 overflow-hidden ${isMeasureStart ? "border-l-4 border-l-zinc-500 dark:border-l-zinc-400 border-r-zinc-300 dark:border-r-zinc-600" : isBeatStart ? "border-l-2 border-l-zinc-400/80 dark:border-l-zinc-500 border-r-zinc-300 dark:border-r-zinc-600" : "border-r-zinc-300 dark:border-r-zinc-600"} ${isNote ? (view.colors ? "text-white hover:brightness-110" : "bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:brightness-125") : "bg-[#faf6ee] dark:bg-zinc-900 hover:bg-[#f3ecdd] dark:hover:bg-zinc-800"}`}
style={{
width,
minWidth: width,
opacity: dim ? 0.22 : ghost ? 0.78 : 1,
backgroundColor: isNote && view.colors ? fs.solid : undefined,
backgroundImage: !isNote ? "repeating-linear-gradient(135deg, rgba(120,113,108,.09) 0 5px, transparent 5px 11px)" : "none",
boxShadow: hit ? `inset 0 0 0 2px ${fs.bright}` : accent ? "inset 0 0 0 2px rgba(245,158,11,.85)" : el.tuplet ? `inset 0 2px 0 ${fs.bright}` : undefined,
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
{mark && <span className={`absolute left-1/2 -translate-x-1/2 text-[11px] font-black leading-none pointer-events-none ${isNote ? "text-white" : "text-zinc-500"}`} style={{ top: `calc(50% - ${icon / 2 + 12}px)` }}>{mark}</span>}
{el.fermata > 0 && (
<span className={`absolute left-1/2 -translate-x-1/2 pointer-events-none ${isNote ? "text-white" : "text-zinc-700 dark:text-zinc-200"}`} style={{ top: 2 }} title={FERMATA_NAMES[el.fermata]}>
<FermataGlyph size={16 + el.fermata * 2} />
</span>
)}
{isNote
? <span className={`flex items-center gap-0.5 pointer-events-none ${ghost ? "opacity-70" : ""}`} style={{ marginTop: el.fermata ? 10 : 0 }}>{ghost && <span className="text-[15px] font-bold leading-none">(</span>}<FigureIcon figure={el.figure} size={icon} color="currentColor" dotted={el.dotted} />{ghost && <span className="text-[15px] font-bold leading-none">)</span>}</span>
: view.colors
? (<><span className="dark:hidden" style={{ marginTop: el.fermata ? 10 : 0 }}><SilenceIcon figure={el.figure} size={icon} color={fs.text} dotted={el.dotted} /></span><span className="hidden dark:block" style={{ marginTop: el.fermata ? 10 : 0 }}><SilenceIcon figure={el.figure} size={icon} color={fs.bright} dotted={el.dotted} /></span></>)
: <span style={{ marginTop: el.fermata ? 10 : 0 }}><SilenceIcon figure={el.figure} size={icon} color="currentColor" dotted={el.dotted} /></span>}
{view.names && width >= 64 && !el.measureRest && (
<span className={`mt-0.5 text-[8.5px] font-bold uppercase tracking-wide leading-none pointer-events-none ${isNote ? "text-white/85" : "text-zinc-500 dark:text-zinc-400"}`}>{ghost ? "ghost" : FIGURE_NAMES[el.figure]}{el.dotted ? " ·" : ""}</span>
)}
<span className={`absolute right-1 bottom-0.5 text-[9px] font-mono font-bold leading-none pointer-events-none ${isNote ? "text-white/80" : "text-zinc-400"}`}>{value}</span>
</button>
);
})}
{total > tail && <div style={{ width: (total - tail) * CELL, minWidth: (total - tail) * CELL }} className="shrink-0 h-full" />}
{(ties.length > 0 || tupletBrackets.length > 0 || repeats.length > 0 || voltas.length > 0) && (
<svg className="absolute inset-0 pointer-events-none text-zinc-900 dark:text-zinc-100" width={total * CELL} height={H} viewBox={`0 0 ${total * CELL} ${H}`}>
{voltas.map(v => (
<g key={`v${v.key}`}>
<line x1={v.x1 + 2} y1={1.5} x2={v.x2 - 2} y2={1.5} stroke="#8b5cf6" strokeWidth={1.6} />
<line x1={v.x1 + 2} y1={1.5} x2={v.x1 + 2} y2={9} stroke="#8b5cf6" strokeWidth={1.6} />
<text x={v.x1 + 6} y={10} fontSize={9} fontWeight={800} fill="#8b5cf6">{v.n}.</text>
</g>
))}
{tupletBrackets.map(t => (
<g key={`tb${t.key}`}>
<line x1={t.x1 + 2} y1={13.5} x2={t.x2 - 2} y2={13.5} stroke="currentColor" strokeWidth={1.6} opacity={0.6} />
<line x1={t.x1 + 2} y1={13.5} x2={t.x1 + 2} y2={18} stroke="currentColor" strokeWidth={1.6} opacity={0.6} />
<line x1={t.x2 - 2} y1={13.5} x2={t.x2 - 2} y2={18} stroke="currentColor" strokeWidth={1.6} opacity={0.6} />
<text x={(t.x1 + t.x2) / 2} y={23} textAnchor="middle" fontSize={9} fontWeight={800} fill="currentColor" opacity={0.75}>{t.k}</text>
</g>
))}
{ties.map(t => {
const d = `M ${t.x1} 26 Q ${(t.x1 + t.x2) / 2} 15 ${t.x2} 26`;
return (
<g key={t.key}>
<path d={d} fill="none" stroke="rgba(24,24,27,0.6)" strokeWidth={5} strokeLinecap="round" />
<path d={d} fill="none" stroke="#ffffff" strokeWidth={2.2} strokeLinecap="round" />
</g>
);
})}
{repeats.map(r => (
<g key={r.key}>
{r.forward ? (<>
<rect x={r.x} y={bTop} width={3.6} height={bBot - bTop} fill="currentColor" />
<line x1={r.x + 6.5} y1={bTop} x2={r.x + 6.5} y2={bBot} stroke="currentColor" strokeWidth={1.3} />
<circle cx={r.x + 11} cy={mid - 7} r={2.1} fill="currentColor" />
<circle cx={r.x + 11} cy={mid + 7} r={2.1} fill="currentColor" />
</>) : (<>
<circle cx={r.x - 11} cy={mid - 7} r={2.1} fill="currentColor" />
<circle cx={r.x - 11} cy={mid + 7} r={2.1} fill="currentColor" />
<line x1={r.x - 6.5} y1={bTop} x2={r.x - 6.5} y2={bBot} stroke="currentColor" strokeWidth={1.3} />
<rect x={r.x - 3.6} y={bTop} width={3.6} height={bBot - bTop} fill="currentColor" />
</>)}
</g>
))}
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
// RENDIMIENTO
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
tight: { chip: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30", bar: "bg-gradient-to-r from-amber-400 to-orange-500", dot: "bg-amber-400", label: "Ajustado", note: "Cerca del presupuesto." },
saturated: { chip: "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30", bar: "bg-gradient-to-r from-rose-500 to-red-600", dot: "bg-rose-400", label: "Saturado", note: "Baja calidad o activa modo ligero." },
throttled: { chip: "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/30", bar: "bg-gradient-to-r from-cyan-400 to-sky-500", dot: "bg-cyan-400", label: "Cadencia limitada", note: "El navegador va a menos Hz. No es saturación." },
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
visibleSteps: number; notationPerTrack: number; scoreOpen: boolean; lite: boolean; velLane: boolean;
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
const cellsPerTrack = Math.max(1, args.visibleSteps + (args.lite ? 0 : args.notationPerTrack * 3) + (args.scoreOpen && !args.lite ? args.notationPerTrack * 2.5 : 0) + (args.velLane ? args.visibleSteps * 0.35 : 0));
const cellsFixed = args.visibleSteps * 1.4 + 90;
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
}, [signals, tier, adaptive, metrics.samples, metrics.commitP95, metrics.baselineMs, args.visibleSteps, args.notationPerTrack, args.scoreOpen, args.lite, args.velLane, args.trackCount]);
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
const ARC = Math.PI * 52;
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
<p className="text-[11px] text-zinc-500">Caben <strong>{cap.maxTracks} pistas</strong> ({cap.recommended} cómodas). Limita: <strong>{BINDING_LABEL[cap.binding]}</strong>.</p>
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
</div>
<button onClick={() => onLite(!lite)} className={toggleCls(lite)}>
<span className={`shrink-0 w-9 h-9 rounded-lg flex items-center justify-center ${lite ? "text-white bg-gradient-to-br from-cyan-500 to-violet-600" : "text-zinc-400 bg-zinc-100 dark:bg-zinc-900"}`}><BoltIcon size={16} /></span>
<span className="flex-1 min-w-0">
<span className="block text-sm font-bold">Modo ligero {lite ? "· activado" : ""}</span>
<span className="block text-[11px] text-zinc-500">Oculta la fila de notación y los destellos.</span>
</span>
<span className={switchCls(lite)}><span className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${lite ? "translate-x-5" : ""}`} /></span>
</button>
<button onClick={() => onAutoTune(!autoTune)} className={toggleCls(autoTune)}>
<span className={`shrink-0 w-9 h-9 rounded-lg flex items-center justify-center ${autoTune ? "text-white bg-gradient-to-br from-emerald-500 to-cyan-600" : "text-zinc-400 bg-zinc-100 dark:bg-zinc-900"}`}><GaugeIcon size={16} /></span>
<span className="flex-1 min-w-0">
<span className="block text-sm font-bold">Auto-ajuste {autoTune ? "· activado" : ""}</span>
<span className="block text-[11px] text-zinc-500">Solo con saturación real. Nunca borra pistas.</span>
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
// TRANSPORTE
// ═══════════════════════════════════════════════════════════════════════════
interface TransportProps {
clock: NexusClock; isPlaying: boolean; onTogglePlay: () => void; onStop: () => void;
countIn: boolean; onCountIn: () => void; metronomeOn: boolean; onMetronome: () => void;
metroVolume: number; onMetroVolume: (v: number) => void; masterMute: boolean; onMasterMute: () => void;
loopEnabled: boolean; loopStart: number; loopEnd: number; onToggleLoop: () => void;
lite: boolean; onToggleLite: () => void; canUndo: boolean; onUndo: () => void;
bpm: number; onBpm: (v: number) => void;
syncMs: number; onSyncMs: (v: number) => void;
formActive: boolean;
}
const TransportBar = memo(function TransportBar(p: TransportProps & { compact?: boolean }) {
const compact = p.compact;
const nudge = (d: number) => p.onSyncMs(clamp(p.syncMs + d, -100, 300));
return (
<>
<button onClick={p.onTogglePlay} title={p.isPlaying ? "Pausar" : "Reproducir"} className={`${compact ? "h-9 w-9" : "h-10 w-10"} flex items-center justify-center rounded-full transition touch-manipulation text-white ${p.isPlaying ? "bg-gradient-to-br from-amber-400 to-orange-500" : "bg-gradient-to-br from-violet-600 to-fuchsia-600"}`}>
{p.isPlaying ? <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h4v14H6zM14 5h4v14h-4z" /></svg> : <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>}
</button>
<button onClick={p.onStop} title="Detener" className={`${compact ? "h-9 w-9" : "h-10 w-10"} flex items-center justify-center rounded-full bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 transition touch-manipulation`}>
<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2" /></svg>
</button>
<button onClick={p.onCountIn} title="Conteo previo de un compás" className={`${compact ? "h-9 w-9" : "h-10 w-10"} flex items-center justify-center rounded-full transition touch-manipulation ${p.countIn ? "bg-gradient-to-br from-cyan-500 to-sky-600 text-white" : "bg-zinc-200 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"}`}><CountInIcon size={16} /></button>
<button onClick={p.onMetronome} title="Metrónomo" className={`${compact ? "h-9 w-9" : "h-10 w-10"} flex items-center justify-center rounded-full transition touch-manipulation ${p.metronomeOn ? "bg-gradient-to-br from-violet-600 to-fuchsia-600 text-white" : "bg-zinc-200 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"}`}><MetronomeIcon size={16} /></button>
{(p.metronomeOn || p.countIn) && (
<div className="flex items-center gap-1.5 px-2 py-1 rounded-full bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700" title="Volumen del metrónomo">
<input type="range" min={-40} max={12} step={1} value={p.metroVolume} onChange={(e) => p.onMetroVolume(Number(e.target.value))} className="w-20 sm:w-28 accent-fuchsia-500 cursor-pointer" />
<span className="text-[9px] font-mono font-bold w-8 text-center text-zinc-500 dark:text-zinc-400">{p.metroVolume > 0 ? "+" : ""}{p.metroVolume}dB</span>
</div>
)}
<button onClick={p.onMasterMute} title={p.masterMute ? "Activar audio" : "Silenciar todo"} className={`${compact ? "h-9 w-9" : "h-10 w-10"} flex items-center justify-center rounded-full transition touch-manipulation ${p.masterMute ? "bg-gradient-to-br from-rose-500 to-red-600 text-white" : "bg-zinc-200 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"}`}><SpeakerIcon muted={p.masterMute} size={16} /></button>
<button onClick={p.onToggleLoop} title={p.formActive ? "Loop manual: manda sobre las repeticiones de la forma" : "Repetir la zona elegida"} className={`${compact ? "h-9" : "h-10"} px-2.5 flex items-center gap-1 rounded-full text-xs font-bold transition touch-manipulation ${p.loopEnabled ? "bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white" : p.formActive ? "bg-gradient-to-r from-violet-500/20 to-fuchsia-500/20 text-violet-700 dark:text-violet-300 border border-violet-400/50" : "bg-zinc-200 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"}`}>⟲ {p.loopEnabled ? `${p.loopStart}–${p.loopEnd}` : p.formActive ? "Forma" : "Loop"}</button>
<button onClick={p.onToggleLite} title="Modo ligero" className={`${compact ? "h-9" : "h-10"} px-2.5 flex items-center gap-1 rounded-full text-xs font-bold transition touch-manipulation ${p.lite ? "bg-gradient-to-r from-cyan-500 to-violet-600 text-white shadow-[0_0_14px_rgba(34,211,238,.4)]" : "bg-zinc-200 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"}`}><BoltIcon size={14} /> <span className="hidden sm:inline">Ligero</span></button>
<button onClick={p.onUndo} disabled={!p.canUndo} title="Deshacer (Ctrl/Cmd+Z)" className={`${compact ? "h-9" : "h-10"} px-2.5 flex items-center gap-1 rounded-full text-xs font-bold transition touch-manipulation ${p.canUndo ? "bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 hover:bg-zinc-300" : "bg-zinc-100 text-zinc-300 dark:bg-zinc-900 dark:text-zinc-600 cursor-not-allowed"}`}>↩ Deshacer</button>
<div className="flex items-center gap-1.5">
<span className="text-[10px] sm:text-xs font-bold uppercase text-zinc-500">Tempo</span>
<input type="number" min={30} max={260} value={p.bpm} onChange={(e) => p.onBpm(Math.max(30, Math.min(260, Number(e.target.value) || 90)))} className="w-14 bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2 py-1 text-center font-mono font-bold text-sm focus:ring-2 focus:ring-violet-500 outline-none" />
<input type="range" min={30} max={260} value={p.bpm} onChange={(e) => p.onBpm(Number(e.target.value))} className="w-20 sm:w-28 accent-violet-500 cursor-pointer" title="Tempo base" />
</div>
<div className={`flex items-center gap-1 rounded-full border ${p.syncMs !== 0 ? "border-teal-400/60 bg-teal-500/10" : "border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800"} ${compact ? "h-9 pl-2 pr-1" : "h-10 pl-2.5 pr-1.5"}`}
title="Sincronía audio ↔ visual. Doble clic en el número para volver a 0.">
<span className="text-[9px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 hidden sm:inline">Sincronía</span>
<button onClick={() => nudge(-5)} title="Adelantar lo visual 5 ms" className="w-6 h-6 flex items-center justify-center rounded-full text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 transition touch-manipulation text-xs font-black">◀</button>
<button onDoubleClick={() => p.onSyncMs(0)} className="font-mono text-[11px] font-black w-14 text-center text-teal-700 dark:text-teal-300 touch-manipulation" title="Doble clic: 0 ms">{p.syncMs > 0 ? "+" : ""}{p.syncMs}ms</button>
<button onClick={() => nudge(5)} title="Retrasar lo visual 5 ms" className="w-6 h-6 flex items-center justify-center rounded-full text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 transition touch-manipulation text-xs font-black">▶</button>
</div>
<TransportReadout clock={p.clock} compact={compact} />
</>
);
});
// ═══════════════════════════════════════════════════════════════════════════
// CUADRÍCULA
// ═══════════════════════════════════════════════════════════════════════════
interface GridPanelProps {
renderer: PlaybackRenderer;
tracks: Track[]; notations: NotationElement[][]; hitCounts: number[]; anySolo: boolean;
sm: SegMap; effFigure: Figure; fermatas: Record<number, number>;
view: ReadingView; figureFocus: Figure | null; lite: boolean; velLane: boolean;
loopEnabled: boolean; loopStart: number; loopEnd: number;
selectedMeasure: number; onSelectMeasure: (m: number) => void;
onLoopChange: (start: number, end: number, enabled: boolean, anchor?: number) => void;
onFermataToggle: (i: number) => void; onFermataCycle: (i: number) => void;
paintFor: (id: string) => (i: number, shift: boolean, alt: boolean) => void;
cycleFor: (id: string) => (i: number) => void;
onVel: (id: string, i: number, v: number) => void;
notationEditFor: (id: string) => (el: NotationElement, stepIdx?: number, shift?: boolean) => void;
toggleFlag: (id: string, key: "muted" | "solo") => void;
updateTrack: (id: string, updates: Partial<Track>) => void;
removeTrack: (id: string) => void;
onOpenPart: (id: string) => void;
onAddTrack: () => void; onClearPatterns: () => void; onShowPerf: () => void; onToggleLite: () => void;
maxTracks: number; perfReady: boolean;
gridStatsRef: React.MutableRefObject<{ visibleSteps: number }>;
}
const GridPanel = memo(function GridPanel(p: GridPanelProps) {
const { renderer, tracks, notations, hitCounts, anySolo, sm, effFigure, view, figureFocus, lite, velLane, fermatas } = p;
const totalSteps = sm.totalSteps;
const [controlsVisible, setControlsVisible] = useState(true);
const [win, setWin] = useState({ start: 0, count: 64 });
const [trackWin, setTrackWin] = useState({ start: 0, count: 12 });
const scrollContainerRef = useRef<HTMLDivElement>(null);
const leftColRef = useRef<HTMLDivElement>(null);
const leftScrollRef = useRef<HTMLDivElement>(null);
const laneRef = useRef<HTMLDivElement>(null);
const loopDragRef = useRef<{ mode: "new" | "start" | "end"; anchor: number } | null>(null);
const notationH = Math.round(NOTATION_H_BASE * view.scale);
const rowH = notationH + STEP_H + (velLane ? VEL_H : 0);
const headerH = LANE_H + FERM_H + HEAD_H;
const playTop = LANE_H + FERM_H;
const isAudible = useCallback((t: Track) => (anySolo ? t.solo : !t.muted), [anySolo]);
useEffect(() => { if (typeof window !== "undefined" && window.innerWidth < 640) setControlsVisible(false); }, []);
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
useEffect(() => {
const cont = scrollContainerRef.current;
if (cont) cont.scrollLeft = 0;
renderer.clearHighlights();
recomputeRef.current();
}, [sm, renderer]);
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
const ls = sm.segs[clamp(p.loopStart - 1, 0, sm.segs.length - 1)];
const le = sm.segs[clamp(p.loopEnd - 1, 0, sm.segs.length - 1)];
const loopLeft = (ls?.start ?? 0) * CELL;
const loopWidth = Math.max(CELL, ((le?.start ?? 0) + (le?.steps ?? 1) - (ls?.start ?? 0)) * CELL);
const measureAt = (clientX: number) => {
const el = laneRef.current; if (!el) return 1;
const rect = el.getBoundingClientRect();
const step = clamp(Math.floor((clientX - rect.left) / CELL), 0, totalSteps - 1);
return (sm.segOf[step] ?? 0) + 1;
};
const onLaneDown = (e: React.PointerEvent) => { const m = measureAt(e.clientX); loopDragRef.current = { mode: "new", anchor: m }; laneRef.current?.setPointerCapture(e.pointerId); p.onLoopChange(m, m, true, m); };
const onLaneMove = (e: React.PointerEvent) => { const d = loopDragRef.current; if (!d) return; const m = measureAt(e.clientX); if (d.mode === "new") p.onLoopChange(Math.min(d.anchor, m), Math.max(d.anchor, m), true); else if (d.mode === "start") p.onLoopChange(Math.min(m, p.loopEnd), p.loopEnd, true); else p.onLoopChange(p.loopStart, Math.max(m, p.loopStart), true); };
const onLaneUp = () => { loopDragRef.current = null; };
const onHandleDown = (mode: "start" | "end") => (e: React.PointerEvent) => { e.stopPropagation(); loopDragRef.current = { mode, anchor: 0 }; laneRef.current?.setPointerCapture(e.pointerId); };
const overBudget = tracks.length > p.maxTracks;
const fermCount = Object.keys(fermatas).length;
return (
<div className="bg-white/95 dark:bg-zinc-900/95 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_8px_40px_-12px_rgba(88,28,135,.35)] overflow-hidden">
<div className="flex items-stretch">
<div ref={leftColRef} className={`shrink-0 border-r-2 border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 transition-[width] duration-200 flex flex-col ${controlsVisible ? "w-44 sm:w-64 xl:w-72" : "w-10"}`} style={{ maxHeight: GRID_MAX_H }}>
<div ref={el => { renderer.leftHeadEl = el; }} className="shrink-0 relative z-10">
<div className={`flex items-center border-b border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900 ${controlsVisible ? "px-2 gap-1.5" : "justify-center"}`} style={{ height: LANE_H }}>
<button onClick={() => p.onLoopChange(p.loopStart, p.loopEnd, !p.loopEnabled, 1)} title="Loop manual" className={`text-[11px] font-bold px-1.5 rounded transition touch-manipulation ${p.loopEnabled ? "bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white" : "bg-zinc-200 dark:bg-zinc-800 text-zinc-500 hover:text-violet-600"}`}>⟲</button>
{controlsVisible && (p.loopEnabled ? (<><span className="text-[10px] font-mono font-bold text-violet-600 dark:text-violet-300">{p.loopStart}–{p.loopEnd}</span><button onClick={() => p.onLoopChange(p.loopStart, p.loopEnd, false)} className="ml-auto text-zinc-400 hover:text-rose-500 text-sm leading-none px-1 touch-manipulation" title="Quitar loop manual">×</button></>) : (<span className="text-[9px] uppercase tracking-wider text-zinc-400 truncate">Loop: arrastra →</span>))}
</div>
<div className={`flex items-center border-b border-amber-300/50 dark:border-amber-700/40 bg-amber-50/80 dark:bg-amber-950/25 ${controlsVisible ? "px-2 gap-1.5" : "justify-center"}`} style={{ height: FERM_H }} title="Lane de calderón: clic en cualquier paso para ponerlo o quitarlo. Vale sobre notas y sobre silencios.">
<span className="text-amber-700 dark:text-amber-300 shrink-0"><FermataGlyph size={15} /></span>
{controlsVisible && <span className="text-[9px] font-bold uppercase tracking-wider text-amber-700/80 dark:text-amber-300/80 truncate">Calderón · clic {fermCount > 0 ? `· ${fermCount}` : ""}</span>}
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
<div ref={laneRef} onPointerDown={onLaneDown} onPointerMove={onLaneMove} onPointerUp={onLaneUp} onPointerCancel={onLaneUp} className="relative bg-zinc-100 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 cursor-pointer touch-none select-none" style={{ width: totalSteps * CELL, height: LANE_H }} title="Arrastra para elegir la zona del loop manual">
{sm.segs.map(s => (<div key={s.idx} className="absolute top-0 bottom-0 border-l border-zinc-300/60 dark:border-zinc-700/60 pointer-events-none" style={{ left: s.start * CELL }} />))}
{sm.segs.filter(s => s.repeatStart || s.repeatEnd || s.ending).map(s => (
<div key={`f${s.idx}`} className="absolute top-0 bottom-0 pointer-events-none bg-violet-500/10" style={{ left: s.start * CELL, width: s.steps * CELL }}>
<span className="absolute inset-0 flex items-center justify-center text-[8px] font-black text-violet-600 dark:text-violet-300">{s.repeatStart ? "‖:" : ""}{s.ending ? `${s.ending}ª` : ""}{s.repeatEnd ? ":‖" : ""}</span>
</div>
))}
{!p.loopEnabled && (<span className="absolute inset-0 flex items-center justify-center text-[10px] uppercase tracking-wider text-zinc-400 pointer-events-none">⟲ Arrastra aquí para un loop manual · la forma se respeta al soltarlo</span>)}
{p.loopEnabled && (
<div className="absolute top-0.5 bottom-0.5 rounded bg-gradient-to-r from-violet-500/35 to-fuchsia-500/35 border-x-2 border-violet-500" style={{ left: loopLeft, width: loopWidth }}>
<span className="absolute inset-0 flex items-center justify-center text-[10px] font-bold text-violet-700 dark:text-violet-200 pointer-events-none">⟲ {p.loopStart}–{p.loopEnd}</span>
<div onPointerDown={onHandleDown("start")} className="absolute left-0 top-0 bottom-0 w-4 -ml-1.5 cursor-col-resize flex items-center justify-center touch-none" title="Mover el inicio"><div className="w-1.5 h-4 rounded-full bg-violet-600" /></div>
<div onPointerDown={onHandleDown("end")} className="absolute right-0 top-0 bottom-0 w-4 -mr-1.5 cursor-col-resize flex items-center justify-center touch-none" title="Mover el final"><div className="w-1.5 h-4 rounded-full bg-fuchsia-600" /></div>
</div>
)}
</div>
<FermataLane start={winStart} end={winEnd} totalSteps={totalSteps} fermatas={fermatas} onToggle={p.onFermataToggle} onCycle={p.onFermataCycle} />
<div className="flex bg-zinc-50 dark:bg-zinc-950 border-b-2 border-zinc-300 dark:border-zinc-700" style={{ height: HEAD_H }}>
{leadPx > 0 && <div style={{ width: leadPx, minWidth: leadPx }} className="shrink-0" />}
{Array.from({ length: Math.max(0, winEnd - winStart) }).map((_, k) => {
const i = winStart + k;
const si = sm.segOf[i] ?? 0;
const seg = sm.segs[si] ?? sm.segs[0];
const prev = sm.segs[si - 1];
return <HeaderCell key={i} i={i} seg={seg} inSeg={sm.inSeg[i] ?? 0} effFigure={effFigure} zebraOn={view.zebra} colorsOn={view.colors} selected={seg.idx === p.selectedMeasure} tempoChange={!prev || prev.tempo !== seg.tempo} onSelect={p.onSelectMeasure} />;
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
<NotationRow notation={notation} sm={sm} effFigure={effFigure} start={winStart} end={winEnd} onEdit={p.notationEditFor(track.id)} view={view} focus={figureFocus} cuts={track.cuts} />
<div ref={el => renderer.registerRowHl(track.id, el)}
className="absolute left-0 top-0 h-full pointer-events-none rounded-[3px]"
style={{ opacity: 0, width: CELL, background: "rgba(245,158,11,.32)", boxShadow: "0 0 0 2px #f59e0b, 0 0 20px rgba(245,158,11,.7)" }} />
</div>
)}
<div className="flex border-t border-zinc-200 dark:border-zinc-800" style={{ height: STEP_H }}>
{leadPx > 0 && <div style={{ width: leadPx, minWidth: leadPx }} className="shrink-0" />}
{Array.from({ length: Math.max(0, winEnd - winStart) }).map((_, kk) => {
const i = winStart + kk;
const si = sm.segOf[i] ?? 0;
const seg = sm.segs[si] ?? sm.segs[0];
const inSeg = sm.inSeg[i] ?? 0;
return <StepCell key={i} i={i} value={(track.steps[i] ?? 0) as StepValue} art={(track.arts?.[i] ?? 0) as Articulation} vel={track.vels?.[i] ?? defVel(track.type)} measureStart={inSeg === 0} beatStart={inSeg % seg.meter.beatSteps === 0} parity={si % 2 === 1} zebraOn={view.zebra} fermata={fermatas[i] ?? 0} onPaint={p.paintFor(track.id)} onCycle={p.cycleFor(track.id)} />;
})}
{tailPx > 0 && <div style={{ width: tailPx, minWidth: tailPx }} className="shrink-0" />}
</div>
{velLane && <VelocityLane track={track} start={winStart} end={winEnd} totalSteps={totalSteps} onVel={p.onVel} />}
<div ref={el => renderer.registerRowFlash(track.id, el)} className="absolute inset-0 bg-fuchsia-500/15 pointer-events-none z-20" style={{ opacity: 0 }} />
</div>
);
})}
{tailTPx > 0 && <div style={{ height: tailTPx }} />}
</div>
{p.loopEnabled && (<div className="absolute bottom-0 pointer-events-none border-x-2 border-violet-500/40 bg-violet-500/5" style={{ left: loopLeft, width: loopWidth, top: playTop }} />)}
<div ref={el => { renderer.gridPlayEl = el; }} className="absolute pointer-events-none z-30" style={{ left: 0, top: playTop, bottom: 0, width: CELL, opacity: 0, willChange: "transform" }}>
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
// CREAR PATRÓN · ajustes persistentes (controlados por el padre)
// ═══════════════════════════════════════════════════════════════════════════
interface RandomSettings { density: number; minFigure: Figure; activeInstruments: InstrumentType[]; accentPct: number; ghostPct: number; staccatoPct: number; pickup: number; shortFinal: boolean; meterChangePct: number; tempoChangePct: number; tempoSpread: number; fermataPct: number; repeats: boolean; voltas: boolean; }
const DEFAULT_SETTINGS: RandomSettings = {
density: 35, minFigure: "whole", activeInstruments: ["kick", "snare", "hihat-closed"],
accentPct: 18, ghostPct: 12, staccatoPct: 10,
pickup: 0, shortFinal: false, meterChangePct: 0, tempoChangePct: 0, tempoSpread: 12, fermataPct: 0, repeats: false, voltas: false,
};
interface CreateModalProps {
tracks: Track[]; meter: Meter; effIdx: number; effFigure: Figure; tuplet: number; form: Form;
settings: RandomSettings; onSettings: (s: RandomSettings) => void; onResetSettings: () => void;
timeSig: { beats: number; division: number }; setTimeSig: React.Dispatch<React.SetStateAction<{ beats: number; division: number }>>;
baseFigure: Figure; setBaseFigure: (f: Figure) => void;
measures: number; setMeasures: (n: number) => void;
setTuplet: (n: number) => void;
swing: number; setSwing: (n: number) => void; swingLevel: SwingLevel; setSwingLevel: (l: SwingLevel) => void;
totalSteps: number; stepsPerSecond: number; maxTracks: number; freeSlots: number; perfReady: boolean; capacitySource: string; bpm: number;
onApply: (s: RandomSettings) => void; onClose: () => void;
}
const CreateModal = memo(function CreateModal(p: CreateModalProps) {
const settings = p.settings;
const setSettings = (updater: (s: RandomSettings) => RandomSettings) => p.onSettings(updater(settings));
const { meter, effIdx, tuplet, timeSig } = p;
const swingOk = swingAvailable(meter, p.swingLevel);
const binEffIdx = Math.max(FIGURE_ORDER.indexOf(p.baseFigure), Math.round(Math.log2(timeSig.division)));
const missingTracks = settings.activeInstruments.filter(ty => !p.tracks.some(t => t.type === ty));
const toggleInstrument = (key: InstrumentType) => setSettings(s => ({ ...s, activeInstruments: s.activeInstruments.includes(key) ? s.activeInstruments.filter(i => i !== key) : [...s.activeInstruments, key] }));
const selectCls = "bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-lg px-2 py-1.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-violet-500";
const maxPickup = Math.max(1, meter.measureSteps - 1);
const canVolta = settings.repeats && p.measures >= 4;
const slider = (label: string, value: number, min: number, max: number, color: string, onChange: (v: number) => void, suffix = "%") => (
<div>
<div className="flex items-center justify-between mb-1"><span className="text-[11px] font-bold" style={{ color }}>{label}</span><span className="text-[11px] font-mono font-bold" style={{ color }}>{value}{suffix}</span></div>
<input type="range" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full" style={{ accentColor: color }} />
</div>
);
return (
<div className="fixed inset-0 z-50 bg-black/75 flex items-end sm:items-center justify-center sm:p-4" onClick={(e) => { if (e.target === e.currentTarget) p.onClose(); }}>
<div role="dialog" aria-modal="true" aria-label="Crear patrón" className="bg-white dark:bg-zinc-900 w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto nx-scroll rounded-t-2xl sm:rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-2xl">
<div className="flex items-center justify-between p-4 border-b border-zinc-200 dark:border-zinc-800 bg-gradient-to-r from-violet-600/10 to-fuchsia-600/10">
<div><h2 className="text-lg font-black flex items-center gap-2">🎲 Crear patrón</h2><p className="text-xs text-zinc-500">Tus ajustes se conservan entre aperturas y al recargar</p></div>
<div className="flex items-center gap-1.5">
<button onClick={p.onResetSettings} title="Volver a los ajustes de fábrica de este panel" className="h-8 px-2.5 rounded-full text-[11px] font-bold bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-300 transition touch-manipulation">↺ Ajustes</button>
<button onClick={p.onClose} className="p-2 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 rounded-full transition touch-manipulation" title="Cerrar (Esc)"><CloseIcon /></button>
</div>
</div>
<div className="p-4 space-y-5">
<div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-xl bg-zinc-100/80 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800">
<div>
<label className="block text-xs font-bold uppercase text-zinc-500 mb-1.5">Compás base</label>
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
</div>
<div>
<label className="block text-xs font-bold uppercase text-zinc-500 mb-1.5">Swing <span className="font-mono text-fuchsia-600 dark:text-fuchsia-400">{p.swing > 50 && swingOk ? `${p.swing}%` : "recto"}</span></label>
<input type="range" min={50} max={75} step={1} value={p.swing} disabled={!swingOk} onChange={(e) => p.setSwing(Number(e.target.value))} className="w-full accent-fuchsia-500 disabled:opacity-40" />
<div className="flex items-center gap-2 mt-1">
<select value={p.swingLevel} disabled={!swingOk} onChange={(e) => p.setSwingLevel(e.target.value as SwingLevel)} className={`${selectCls} text-xs disabled:opacity-40`}>
<option value="8n">Corcheas</option>
<option value="16n" disabled={binEffIdx < 4}>Semicorcheas</option>
</select>
<span className="text-[10px] text-zinc-400">{swingOk ? "50% = recto · 66% ≈ shuffle" : "No compatible"}</span>
</div>
</div>
</div>
</div>
<div className="p-3 rounded-xl bg-gradient-to-br from-violet-500/10 to-fuchsia-500/10 border border-violet-400/40 space-y-3">
<div className="flex items-center gap-2">
<FormIcon size={16} />
<label className="text-xs font-bold uppercase text-violet-700 dark:text-violet-300">Forma del ejercicio</label>
<span className="text-[10px] text-zinc-500 ml-auto">todo editable a mano después</span>
</div>
<div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
{slider("Anacrusa (pasos)", settings.pickup, 0, maxPickup, "#f59e0b", (v) => setSettings(s => ({ ...s, pickup: v })), " pasos")}
<div className="flex flex-col justify-end gap-1.5">
<button onClick={() => setSettings(s => ({ ...s, shortFinal: !s.shortFinal }))} disabled={settings.pickup === 0} aria-pressed={settings.shortFinal}
className={`h-9 px-3 rounded-lg border-2 text-[11px] font-bold transition touch-manipulation ${settings.shortFinal ? "bg-amber-500 border-amber-500 text-white" : "bg-white dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-500"} disabled:opacity-40`}>◐ Compás final complementario</button>
<button onClick={() => setSettings(s => ({ ...s, repeats: !s.repeats, voltas: !s.repeats ? false : s.voltas }))} aria-pressed={settings.repeats}
className={`h-9 px-3 rounded-lg border-2 text-[11px] font-bold transition touch-manipulation ${settings.repeats ? "bg-violet-600 border-violet-600 text-white" : "bg-white dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-500"}`}>‖: Repetición con barras reales :‖</button>
</div>
{slider("Cambios de compás", settings.meterChangePct, 0, 60, "#0891b2", (v) => setSettings(s => ({ ...s, meterChangePct: v })))}
{slider("Cambios de tempo", settings.tempoChangePct, 0, 60, "#0d9488", (v) => setSettings(s => ({ ...s, tempoChangePct: v })))}
{slider("Salto de tempo", settings.tempoSpread, 4, 40, "#14b8a6", (v) => setSettings(s => ({ ...s, tempoSpread: v })), " bpm")}
{slider("Calderones", settings.fermataPct, 0, 40, "#b45309", (v) => setSettings(s => ({ ...s, fermataPct: v })))}
</div>
<button onClick={() => setSettings(s => ({ ...s, voltas: !s.voltas }))} disabled={!canVolta} aria-pressed={settings.voltas}
className={`w-full h-9 px-3 rounded-lg border-2 text-[11px] font-bold transition touch-manipulation ${settings.voltas ? "bg-fuchsia-600 border-fuchsia-600 text-white" : "bg-white dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-500"} disabled:opacity-40`}>
1ª / 2ª casilla {canVolta ? "(saltos reales en la 2ª vuelta)" : "· activa la repetición y usa 4+ compases"}
</button>
<p className="text-[10px] text-zinc-500">Los calderones generados caen sobre notas o silencios al azar; después puedes moverlos o quitarlos uno a uno en la lane 𝄐 de la cuadrícula.</p>
</div>
<div>
<div className="flex items-center justify-between mb-2"><label className="text-xs font-bold uppercase text-zinc-500">Densidad</label><span className="text-sm font-mono font-bold text-fuchsia-600 dark:text-fuchsia-400">{settings.density}%</span></div>
<input type="range" min="5" max="95" value={settings.density} onChange={(e) => setSettings(s => ({ ...s, density: Number(e.target.value) }))} className="w-full accent-fuchsia-500" />
<div className="flex justify-between text-[10px] text-zinc-400 mt-1"><span>Sutil · más silencios</span><span>Denso · más golpes</span></div>
</div>
<div className="p-3 rounded-xl bg-zinc-100/80 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800">
<div className="flex items-center justify-between mb-2"><label className="text-xs font-bold uppercase text-zinc-500">Dinámica del patrón</label><span className="text-[10px] text-zinc-400">probabilidad por golpe</span></div>
<div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
{slider("＞ Acentos", settings.accentPct, 0, 60, "#f59e0b", (v) => setSettings(s => ({ ...s, accentPct: v })))}
{slider("◌ Ghosts", settings.ghostPct, 0, 60, "#0ea5e9", (v) => setSettings(s => ({ ...s, ghostPct: v })))}
{slider("• Staccato", settings.staccatoPct, 0, 60, "#c026d3", (v) => setSettings(s => ({ ...s, staccatoPct: v })))}
</div>
</div>
<div className={tuplet > 1 ? "opacity-40 pointer-events-none" : ""}>
<div className="flex items-center justify-between mb-2"><label className="text-xs font-bold uppercase text-zinc-500">Figura mínima {tuplet > 1 && "· la fija el grupo"}</label><span className="text-[10px] text-zinc-400">redonda → semifusa</span></div>
<div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
{FIGURE_ORDER.map(f => (<button key={f} onClick={() => setSettings(s => ({ ...s, minFigure: f }))} className={`flex flex-col items-center gap-1 py-2 rounded-lg border text-[10px] sm:text-[11px] font-semibold capitalize transition touch-manipulation ${settings.minFigure === f ? "bg-gradient-to-br from-violet-600 to-fuchsia-600 border-transparent text-white shadow-[0_0_14px_rgba(139,92,246,.4)]" : "bg-white dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-violet-400"}`}><FigureIcon figure={f} size={20} color={settings.minFigure === f ? "white" : "currentColor"} />{FIGURE_NAMES[f]}</button>))}
</div>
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
</div>
</div>
<div className="p-4 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 space-y-3">
<p className="text-[11px] text-zinc-500">{missingTracks.length > 0 ? `＋ Se crearán ${Math.min(missingTracks.length, p.freeSlots)} pista(s): ${missingTracks.slice(0, p.freeSlots).map(t => INSTRUMENTS[t].label).join(", ") || "ninguna"}.` : "Se regenerarán los patrones y la forma con los ajustes de arriba."}</p>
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
// GUÍA
// ═══════════════════════════════════════════════════════════════════════════
const HelpModal = memo(function HelpModal({ effIdx, effFigure, tuplet, onClose }: { effIdx: number; effFigure: Figure; tuplet: number; onClose: () => void }) {
return (
<div className="fixed inset-0 z-50 bg-black/75 flex items-end sm:items-center justify-center sm:p-4" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
<div role="dialog" aria-modal="true" aria-label="Guía" className="bg-white dark:bg-zinc-900 w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto nx-scroll rounded-t-2xl sm:rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-2xl">
<div className="flex items-center justify-between p-4 border-b border-zinc-200 dark:border-zinc-800 bg-gradient-to-r from-cyan-500/10 to-violet-600/10">
<div><h2 className="text-lg font-black flex items-center gap-2">📖 Valores, forma y lectura</h2><p className="text-xs text-zinc-500">1 paso = {FIGURE_NAMES[effFigure]}{tuplet > 1 ? ` de ${TUPLET_NAMES[tuplet]}` : ""}</p></div>
<button onClick={onClose} className="p-2 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 rounded-full transition touch-manipulation" title="Cerrar (Esc)"><CloseIcon /></button>
</div>
<div className="p-4 space-y-5">
<div>
<h3 className="text-xs font-bold uppercase text-zinc-500 mb-2">Calderón 𝄐 · dónde quieras, también en silencios</h3>
<ul className="space-y-2 text-sm text-zinc-600 dark:text-zinc-300">
<li className="flex gap-2"><span className="text-amber-500 font-bold">•</span><span>La cuadrícula tiene una <strong>lane 𝄐</strong> justo encima de los números de compás: <strong>un clic</strong> en cualquier paso pone el calderón, otro clic lo quita, y el <strong>clic derecho</strong> alterna breve → normal → largo. También vale <strong>Alt+clic</strong> sobre cualquier celda de pista.</span></li>
<li className="flex gap-2"><span className="text-amber-500 font-bold">•</span><span>Se dibuja como calderón real —<strong>arco con punto dentro</strong>— encima de la figura que contiene ese paso, sea <strong>nota o silencio</strong>, en la cuadrícula, la parte, el score y el PDF.</span></li>
<li className="flex gap-2"><span className="text-amber-500 font-bold">•</span><span>Suena de verdad: estira el tiempo de todas las pistas en ese punto. En MusicXML sale como <code>&lt;fermata/&gt;</code> sobre la nota o el silencio correspondiente.</span></li>
</ul>
</div>
<div>
<h3 className="text-xs font-bold uppercase text-zinc-500 mb-2">Forma del ejercicio</h3>
<ul className="space-y-2 text-sm text-zinc-600 dark:text-zinc-300">
<li className="flex gap-2"><span className="text-violet-500 font-bold">•</span><span><strong>Repetencias ‖: :‖:</strong> se dibujan como barras reales (gruesa + fina + dos puntos) en la fila de notación, en el score y en el PDF, y se tocan de verdad: el playhead vuelve al ‖:.</span></li>
<li className="flex gap-2"><span className="text-fuchsia-500 font-bold">•</span><span><strong>Casillas 1ª/2ª:</strong> corchete con número sobre el compás; en la 2ª vuelta se salta la casilla 1ª.</span></li>
<li className="flex gap-2"><span className="text-teal-500 font-bold">•</span><span><strong>Cambios de tempo:</strong> se escriben como marca metronómica real (negra + «= N») sobre el pentagrama, en la cabecera de la cuadrícula y en el PDF; suenan y se exportan.</span></li>
<li className="flex gap-2"><span className="text-cyan-500 font-bold">•</span><span><strong>Anacrusa y compás final incompleto</strong>, y <strong>cambios de compás</strong> por compás con su cifra indicadora propia.</span></li>
<li className="flex gap-2"><span className="text-emerald-500 font-bold">•</span><span><strong>Crear patrón recuerda tus ajustes:</strong> todos los deslizadores y opciones se conservan al cerrar y volver a abrir, y también al recargar la página. «↺ Ajustes» los devuelve a los valores de fábrica.</span></li>
</ul>
</div>
<div>
<h3 className="text-xs font-bold uppercase text-zinc-500 mb-2">Dinámica y articulación por golpe</h3>
<ul className="space-y-2 text-sm text-zinc-600 dark:text-zinc-300">
<li className="flex gap-2"><span className="text-amber-500 font-bold">•</span><span>Nivel: silencio, normal, <strong>acento ＞</strong> o <strong>ghost ◌</strong>. Clic derecho alterna el nivel; el pincel pinta directo (teclas 1·2·3·0).</span></li>
<li className="flex gap-2"><span className="text-fuchsia-500 font-bold">•</span><span>Articulación: normal, <strong>staccato •</strong> o <strong>tenuto –</strong>. Shift+clic la alterna.</span></li>
<li className="flex gap-2"><span className="text-sky-500 font-bold">•</span><span>La <strong>lane velocity</strong> edita la dinámica fina arrastrando en vertical.</span></li>
</ul>
</div>
<div>
<h3 className="text-xs font-bold uppercase text-zinc-500 mb-2">Evaluar lectura 🎯 xxxxxxx</h3>
<ul className="space-y-2 text-sm text-zinc-600 dark:text-zinc-300">
<li className="flex gap-2"><span className="text-emerald-500 font-bold">•</span><span><strong>Lectura en voz alta:</strong> se genera una parte monofónica, suena el conteo y el metrónomo, y tú marcas cada golpe con <strong>Espacio</strong>, clic o toque (o con el <strong>micrófono</strong>: palmas y golpes). Se compara contra el tiempo exacto de la partitura.</span></li>
<li className="flex gap-2"><span className="text-cyan-500 font-bold">•</span><span><strong>Dictado rítmico:</strong> escuchas el patrón oculto y lo escribes en la cuadrícula; se corrige golpe por golpe.</span></li>
<li className="flex gap-2"><span className="text-fuchsia-500 font-bold">•</span><span><strong>Test de lectura:</strong> figuras, sílabas de conteo y número de golpes por compás.</span></li>
<li className="flex gap-2"><span className="text-amber-500 font-bold">•</span><span><strong>Calibración:</strong> toca 8 pulsos junto al clic para compensar la latencia de tu dispositivo. El informe separa <strong>sincronía con el clic</strong> de <strong>precisión interna</strong>, y guarda la condición de lectura (colores, sílabas, nombres…) para comparar sistemas.</span></li>
</ul>
</div>
<div>
<h3 className="text-xs font-bold uppercase text-zinc-500 mb-2">Figuras y silencios</h3>
<div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
{FIGURE_ORDER.slice(0, effIdx + 1).map(f => (<div key={f} className="flex items-center gap-3 p-2 rounded-lg bg-zinc-100/70 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800"><FigureIcon figure={f} size={26} /><SilenceIcon figure={f} size={26} /><span className="text-sm capitalize font-semibold">{FIGURE_NAMES[f]}</span><span className="ml-auto font-mono text-sm font-bold text-violet-600 dark:text-violet-300">{figureSteps(f, false, effIdx)} pasos</span></div>))}
</div>
</div>
<div>
<h3 className="text-xs font-bold uppercase text-zinc-500 mb-2">Exportación</h3>
<ul className="space-y-2 text-sm text-zinc-600 dark:text-zinc-300">
<li className="flex gap-2"><span className="text-violet-500 font-bold">•</span><span><strong>PDF</strong> con calderones, barras de repetición, casillas, marcas de tempo y dinámica.</span></li>
<li className="flex gap-2"><span className="text-fuchsia-500 font-bold">•</span><span><strong>MIDI</strong> con el orden expandido, tempos y compases en cada cambio y velocidad por golpe.</span></li>
<li className="flex gap-2"><span className="text-emerald-500 font-bold">•</span><span><strong>MusicXML</strong> con <code>fermata</code>, <code>repeat</code>, <code>ending</code>, compases implícitos y articulaciones.</span></li>
<li className="flex gap-2"><span className="text-amber-500 font-bold">•</span><span><strong>WAV</strong> con la forma, los calderones y toda la dinámica aplicados.</span></li>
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
// MODALES
// ═══════════════════════════════════════════════════════════════════════════
interface ScoreModalProps {
clock: NexusClock; renderer: PlaybackRenderer; tp: TransportProps;
tracks: Track[]; notations: NotationElement[][]; sm: SegMap; effIdx: number; bpm: number; tuplet: number; swingPct: number;
loopEnabled: boolean; loopStart: number; loopEnd: number; onLoopTap: (m: number) => void;
notationEditFor: (id: string) => (el: NotationElement, stepIdx?: number, shift?: boolean) => void;
onSelectMeasure: (m: number) => void;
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
const m0 = p.sm.segs[0]?.meter;
return (
<div className="fixed inset-0 z-50 bg-black/75 flex items-stretch sm:items-center justify-center sm:p-4" onClick={(e) => { if (e.target === e.currentTarget) p.onClose(); }}>
<div role="dialog" aria-modal="true" aria-label="Score del director" className="bg-white dark:bg-zinc-900 w-full h-full sm:h-auto sm:max-h-[94vh] sm:max-w-6xl sm:rounded-2xl flex flex-col border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden">
<div className="flex items-center justify-between gap-2 p-3 sm:p-4 border-b border-zinc-200 dark:border-zinc-800 bg-gradient-to-r from-cyan-500/10 to-violet-600/10">
<div className="flex items-center gap-2 sm:gap-3 min-w-0">
<span className="shrink-0 text-cyan-600 dark:text-cyan-300"><ScoreIcon size={26} /></span>
<div className="min-w-0"><h2 className="text-base sm:text-xl font-black truncate">Score del director</h2><p className="hidden sm:block text-sm text-zinc-500">{m0?.beats}/{m0?.division}{p.tuplet > 1 ? ` · ${TUPLET_NAMES[p.tuplet]}` : ""}{p.swingPct > 50 ? ` · Swing ${p.swingPct}%` : ""} · {p.tracks.length} pista{p.tracks.length > 1 ? "s" : ""}</p></div>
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
<FullScore clock={p.clock} tracks={p.tracks} notations={p.notations} sm={p.sm} effIdx={p.effIdx} bpm={p.bpm} loopEnabled={p.loopEnabled} loopStart={p.loopStart} loopEnd={p.loopEnd} onLoopTap={p.onLoopTap} onEdit={(trackId, el) => p.notationEditFor(trackId)(el)} onSelectMeasure={p.onSelectMeasure} scrollRef={bodyRef} userScrolledRef={userScrolledRef} />
</div>
</div>
</div>
);
});
interface PartModalProps {
clock: NexusClock; renderer: PlaybackRenderer; tp: TransportProps;
track: Track; partIdx: number; partTotal: number; audible: boolean; notation: NotationElement[];
sm: SegMap; effIdx: number; bpm: number; tuplet: number;
loopEnabled: boolean; loopStart: number; loopEnd: number; onLoopTap: (m: number) => void;
onEdit: (el: NotationElement, stepIdx?: number, shift?: boolean) => void;
onSelectMeasure: (m: number) => void;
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
const m0 = p.sm.segs[0]?.meter;
return (
<div className="fixed inset-0 z-50 bg-black/75 flex items-stretch sm:items-center justify-center sm:p-4" onClick={(e) => { if (e.target === e.currentTarget) p.onClose(); }}>
<div role="dialog" aria-modal="true" aria-label={`Parte de ${p.track.label}`} className="bg-white dark:bg-zinc-900 w-full h-full sm:h-auto sm:max-h-[92vh] sm:max-w-5xl sm:rounded-2xl flex flex-col border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden">
<div className="flex items-center justify-between gap-2 p-3 sm:p-4 border-b border-zinc-200 dark:border-zinc-800">
<div className="flex items-center gap-2 sm:gap-3 min-w-0">
<span className="text-2xl sm:text-3xl shrink-0">{p.track.emoji}</span>
<div className="min-w-0"><h2 className="text-base sm:text-xl font-bold truncate">{p.track.label}</h2><p className="text-[11px] sm:text-sm text-zinc-500 truncate">Parte {p.partIdx + 1} de {p.partTotal} · {m0?.beats}/{m0?.division}{p.tuplet > 1 ? ` · ${TUPLET_NAMES[p.tuplet]}` : ""}</p></div>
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
<RhythmScore clock={p.clock} track={p.track} partNumber={p.partIdx + 1} partTotal={p.partTotal} audible={p.audible} notation={p.notation} sm={p.sm} effIdx={p.effIdx} bpm={p.bpm} loopEnabled={p.loopEnabled} loopStart={p.loopStart} loopEnd={p.loopEnd} onLoopTap={p.onLoopTap} scrollRef={bodyRef} onEdit={p.onEdit} onSelectMeasure={p.onSelectMeasure} userScrolledRef={userScrolledRef} />
</div>
</div>
</div>
);
});
// ═══════════════════════════════════════════════════════════════════════════
// EVALUACIÓN DE LECTURA RÍTMICA · motor puro + suite (todo en este archivo)
// ═══════════════════════════════════════════════════════════════════════════
type EvalTool = "read" | "exec" | "dict" | "test";
type EvVerdict = "perfect" | "good" | "early" | "late" | "miss";
type EvCat = "figuras" | "duraciones" | "conteo" | "lectura" | "estructura";
type CountStyle = "syll" | "num" | "off";
type MicRoute = "phones" | "speakers";
interface EvHit { step: number; t: number; obs: number | null; err: number | null; tau: number; sc: number; v: EvVerdict; syll: string; fig: Figure }
interface EvReport { score: number; grade: string; letter: string; timing: number; coverage: number; clean: number; bias: number; stability: number; drift: number; streak: number; avgAbs: number; internal: number; hits: EvHit[]; extras: number[]; nExp: number; nObs: number; bySyll: { k: string; n: number; ms: number }[]; byFig: { k: string; n: number; ms: number }[]; tips: string[] }
interface EvOnset { t: number; step: number; syll: string; fig: Figure; dotted: boolean; level: StepValue }
interface EvExercise { id: string; seed: number; level: number; source: "gen" | "current"; track: Track; form: Form; sm: SegMap; play: PlayMap; timeMap: TimeMap; notation: NotationElement[]; expected: EvOnset[]; total: number; sylls: string[]; measureSteps: number; measures: number; bpm: number; timeSig: { beats: number; division: number }; baseFigure: Figure; condition: ReadingView; label: string }
interface EvSession { id: string; at: number; tool: EvalTool; score: number; level: number; meter: string; bpm: number; seed: number; cond: ReadingView; extra: string }
interface EvQ { prompt: string; cat: EvCat; diff: 1 | 2 | 3; fig?: Figure; dotted?: boolean; rest?: boolean; steps?: number[]; grids?: { label: string; steps: number[]; bs: number }[]; options: string[]; answer: number; explain: string }
interface EvalApi {
  enter(): void; exit(): void; load(ex: EvExercise): void;
  play(mode: "preview" | "eval", metro: boolean): Promise<{ t0: number; total: number; countIn: number }>;
  stop(): void; setView(v: ReadingView): void; setMetronome(v: boolean): void; toggleMute(): void; isMuted(): boolean;
  onFrame(cb: (f: FrameInfo) => void): () => void; rawCtx(): AudioContext | null; toast(m: string): void; current(): EvExercise | null;
}
const EV_LEVELS = [
  { id: 1, label: "1 · Pulso", desc: "Negras y corcheas", subdiv: "8", accent: 0, dotted: false, density: 58, bpm: 76 },
  { id: 2, label: "2 · Corcheas", desc: "Síncopa suave + silencios", subdiv: "8", accent: 0, dotted: false, density: 66, bpm: 84 },
  { id: 3, label: "3 · Semicorcheas", desc: "Subdivisión doble + acentos", subdiv: "16", accent: 16, dotted: false, density: 56, bpm: 88 },
  { id: 4, label: "4 · Síncopa", desc: "Puntillos y densidad alta", subdiv: "16", accent: 22, dotted: true, density: 68, bpm: 92 },
];
const EV_TOL: Record<string, { label: string; cap: number }> = { wide: { label: "Amplia · 200 ms", cap: 0.2 }, normal: { label: "Normal · 150 ms", cap: 0.15 }, strict: { label: "Estricta · 90 ms", cap: 0.09 } };
const EV_HKEY = "nexus-eval-history-v1";
const EV_CKEY = "nexus-eval-calib-v1";
const EV_MKEY = "nexus-eval-mastery-v1";
const EV_VERDICT: Record<EvVerdict, { c: string; label: string }> = {
  perfect: { c: "#10b981", label: "Exacto" }, good: { c: "#22d3ee", label: "Bien" }, early: { c: "#f59e0b", label: "Adelantado" }, late: { c: "#fb923c", label: "Atrasado" }, miss: { c: "#f43f5e", label: "Omitido" },
};
const EV_CATS: EvCat[] = ["figuras", "duraciones", "conteo", "lectura", "estructura"];
const EV_CAT_LABEL: Record<EvCat, string> = { figuras: "Figuras y silencios", duraciones: "Duraciones y equivalencias", conteo: "Conteo y sílabas", lectura: "Lectura de patrones", estructura: "Estructura por compases" };
const EV_CAT_COLOR: Record<EvCat, string> = { figuras: "#a78bfa", duraciones: "#22d3ee", conteo: "#fbbf24", lectura: "#34d399", estructura: "#f472b6" };
function evRng(seed: number) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const evSeed = () => Math.floor(Math.random() * 0xffffffff);
const evMedian = (a: number[]) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
function describeEval(track: Track, form: Form, sm: SegMap, play: PlayMap, timeMap: TimeMap, cond: ReadingView, meta: { measures: number; bpm: number; timeSig: { beats: number; division: number }; baseFigure: Figure; level: number; seed: number; source: "gen" | "current" }): EvExercise {
  const { at, total } = playSeconds(sm, play);
  const notation = patternToNotation(track, sm, form.fermatas ?? {});
  const expected: EvOnset[] = [];
  for (let p = 0; p < play.len; p++) {
    const step = play.steps[p]; const lv = (track.steps[step] ?? 0) as StepValue;
    if (!lv) continue;
    const seg = sm.segs[play.segAt[p]];
    const el = notation.find(e => e.type === "note" && e.onsetStep === step && !e.tied);
    expected.push({ t: at[p], step, syll: seg ? countLabel(sm.inSeg[step], seg.meter) : "·", fig: el?.figure ?? "quarter", dotted: !!el?.dotted, level: lv });
  }
  const sylls: string[] = [];
  for (let s = 0; s < sm.totalSteps; s++) { const seg = sm.segs[sm.segOf[s]] ?? sm.segs[0]; sylls.push(countLabel(sm.inSeg[s], seg.meter)); }
  return { id: `ev-${meta.seed.toString(36)}-${Date.now().toString(36)}`, seed: meta.seed, level: meta.level, source: meta.source, track, form, sm, play, timeMap, notation, expected, total, sylls, measureSteps: sm.segs[0]?.meter.measureSteps ?? 16, measures: meta.measures, bpm: meta.bpm, timeSig: meta.timeSig, baseFigure: meta.baseFigure, condition: cond, label: track.label };
}
function buildEvalExercise(levelId: number, seed: number, opts: { beats: number; division: number; measures: number; bpm: number; density: number; condition: ReadingView }): EvExercise {
  const level = EV_LEVELS.find(l => l.id === levelId) ?? EV_LEVELS[0];
  const rng = evRng(seed);
  const beats = clamp(opts.beats, 2, 12), division = opts.division, measures = clamp(opts.measures, 1, 16), bpm = clamp(opts.bpm, 40, 200);
  const baseFigure: Figure = level.subdiv === "16" ? "sixteenth" : "eighth";
  const binEffIdx = Math.max(FIGURE_ORDER.indexOf(baseFigure), Math.round(Math.log2(division)));
  const meter = makeMeter(beats, division, binEffIdx, 1);
  const form: Form = { pickup: 0, shortFinal: false, mods: {}, fermatas: {} };
  const sm = buildSegMap(form, measures, beats, division, binEffIdx, 1, bpm);
  const track = createTrack("rimshot", sm.totalSteps, `eval-${seed.toString(36)}`);
  track.label = "Parte de lectura"; track.emoji = "🎼"; track.volume = -4;
  const beat = meter.beatSteps, unit = meter.unitSteps, compound = meter.compound;
  const noteDurs = compound ? [beat, unit] : level.subdiv === "16" ? [beat, Math.max(1, beat / 2), Math.max(1, beat / 4)] : [beat, Math.max(1, beat / 2)];
  const restDurs = compound ? [beat, unit] : [beat, Math.max(1, beat / 2)];
  const density = clamp(opts.density, 10, 95) / 100;
  for (const seg of sm.segs) {
    let pos = 0, restRun = 0, notes = 0;
    while (pos < seg.steps) {
      const remain = seg.steps - pos;
      const wantNote = restRun >= 1 ? true : rng() < density;
      let pool = (wantNote ? noteDurs : restDurs).filter(d => d <= remain && Number.isInteger(d) && d >= 1);
      if (level.dotted && !compound && wantNote && pos % beat === 0 && Number.isInteger(beat * 1.5) && beat * 1.5 <= remain && rng() < 0.22) pool = [beat * 1.5];
      if (!pool.length) pool = [Math.min(remain, Math.max(1, unit))];
      const aligned = pool.filter(d => d < beat || pos % beat === 0);
      const use = aligned.length ? aligned : pool;
      const dur = use[Math.floor(rng() * use.length)];
      if (wantNote) { track.steps[seg.start + pos] = (level.accent > 0 && rng() * 100 < level.accent && pos % beat === 0 ? 2 : 1) as StepValue; notes++; restRun = 0; } else restRun++;
      pos += dur;
    }
    if (notes === 0) track.steps[seg.start] = 1;
  }
  const timeMap = buildTimeMap(sm, {}, 50, "8n");
  const order = buildPlayOrder(sm.segs);
  const play = buildPlayMap(sm, timeMap, order.occ, order.passes);
  return describeEval(track, form, sm, play, timeMap, opts.condition, { measures, bpm, timeSig: { beats, division }, baseFigure, level: levelId, seed, source: "gen" });
}
function matchOnsets(E: number[], O: number[], cap: number) {
  const used = new Array(O.length).fill(false);
  const obs: (number | null)[] = []; const taus: number[] = [];
  let j = 0;
  for (let i = 0; i < E.length; i++) {
    const prev = i > 0 ? E[i] - E[i - 1] : Infinity;
    const next = i < E.length - 1 ? E[i + 1] - E[i] : Infinity;
    const ioi = Math.min(prev, next);
    const tau = clamp(0.5 * (isFinite(ioi) ? ioi : 0.4), 0.05, cap);
    taus.push(tau);
    while (j < O.length && (used[j] || O[j] < E[i] - tau)) j++;
    let best = -1, bd = Infinity;
    for (let k = j; k < O.length && O[k] <= E[i] + tau; k++) { if (used[k]) continue; const d = Math.abs(O[k] - E[i]); if (d < bd) { bd = d; best = k; } }
    if (best >= 0 && bd <= tau) { used[best] = true; obs.push(O[best]); } else obs.push(null);
  }
  const extras = O.filter((_, k) => !used[k]);
  return { obs, taus, extras };
}
function scoreEval(ex: EvExercise, observed: number[], cap: number): EvReport {
  const E = ex.expected.map(e => e.t);
  const { obs, taus, extras } = matchOnsets(E, observed, cap);
  const hits: EvHit[] = ex.expected.map((e, i) => {
    const o = obs[i]; const tau = taus[i];
    if (o === null) return { step: e.step, t: e.t, obs: null, err: null, tau, sc: 0, v: "miss", syll: e.syll, fig: e.fig };
    const err = o - e.t; const sc = Math.max(0, 1 - Math.abs(err) / tau);
    const v: EvVerdict = Math.abs(err) <= tau / 3 ? "perfect" : sc >= 0.5 ? "good" : err < 0 ? "early" : "late";
    return { step: e.step, t: e.t, obs: o, err, tau, sc, v, syll: e.syll, fig: e.fig };
  });
  const matched = hits.filter(h => h.err !== null);
  const errs = matched.map(h => h.err as number);
  const timing = hits.length ? hits.reduce((a, h) => a + h.sc, 0) / hits.length : 0;
  const coverage = hits.length ? matched.length / hits.length : 0;
  const clean = Math.max(0, 1 - (hits.length ? extras.length / hits.length : extras.length ? 1 : 0));
  const score = Math.round(100 * (0.55 * timing + 0.3 * coverage + 0.15 * clean));
  const bias = evMedian(errs) * 1000;
  const centered = errs.map(e => e * 1000 - bias);
  const stability = centered.length ? Math.sqrt(centered.reduce((a, b) => a + b * b, 0) / centered.length) : 0;
  let drift = 0;
  if (matched.length >= 4) {
    const xs = matched.map(h => h.t), ys = matched.map(h => (h.err as number) * 1000);
    const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
    let num = 0, den = 0;
    for (let i = 0; i < xs.length; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2; }
    drift = den > 0 ? (num / den) * 10 : 0;
  }
  let streak = 0, best = 0;
  hits.forEach(h => { if (h.sc >= 0.5) { streak++; best = Math.max(best, streak); } else streak = 0; });
  const avgAbs = errs.length ? (errs.reduce((a, b) => a + Math.abs(b), 0) / errs.length) * 1000 : 0;
  const internal = Math.round(100 * (hits.length ? hits.reduce((a, h) => a + (h.err === null ? 0 : Math.max(0, 1 - Math.abs(h.err * 1000 - bias) / (h.tau * 1000))), 0) / hits.length : 0) * 0.85 + 15 * coverage);
  const agg = (key: (h: EvHit) => string) => { const m = new Map<string, { n: number; ms: number }>(); matched.forEach(h => { const k = key(h); const c = m.get(k) ?? { n: 0, ms: 0 }; c.n++; c.ms += Math.abs(h.err as number) * 1000; m.set(k, c); }); return Array.from(m, ([k, v]) => ({ k, n: v.n, ms: v.ms / v.n })).sort((a, b) => b.ms - a.ms); };
  const bySyll = agg(h => h.syll), byFig = agg(h => FIGURE_NAMES[h.fig]);
  const grade = score >= 95 ? "Sobresaliente" : score >= 85 ? "Notable" : score >= 70 ? "Bien" : score >= 55 ? "En progreso" : "A practicar";
  const letter = score >= 95 ? "A+" : score >= 85 ? "A" : score >= 70 ? "B" : score >= 55 ? "C" : "D";
  const tips: string[] = [];
  const miss = hits.length - matched.length;
  if (miss > 0) tips.push(`Omitiste ${miss} ${miss === 1 ? "golpe" : "golpes"}. Cuenta en voz alta las sílabas antes de tocar.`);
  if (extras.length > 0) tips.push(`${extras.length} ${extras.length === 1 ? "golpe de más" : "golpes de más"}: respeta los silencios, valen tanto como las notas.`);
  if (Math.abs(bias) > 25) tips.push(bias > 0 ? `Tiendes a atrasarte ${fmtMs(Math.abs(bias))} ms. Anticipa mentalmente el pulso.` : `Tiendes a adelantarte ${fmtMs(Math.abs(bias))} ms. Escucha un conteo más antes de entrar.`);
  if (Math.abs(drift) > 12) tips.push(drift > 0 ? "Te vas frenando con el paso de los compases: mantén el pulso interno." : "Te aceleras progresivamente: apoya el pulso en el metrónomo.");
  if (stability > 45) tips.push(`Precisión irregular (±${fmtMs(stability)} ms). Practica más lento y sube el tempo de a poco.`);
  if (bySyll[0] && bySyll[0].ms > 40) tips.push(`Tu punto débil es la sílaba «${bySyll[0].k}» (${fmtMs(bySyll[0].ms)} ms de error medio). Aísla ese pulso.`);
  if (!tips.length) tips.push("Lectura sólida y estable. Sube de nivel o aumenta el tempo para seguir creciendo.");
  return { score, grade, letter, timing, coverage, clean, bias, stability, drift, streak: best, avgAbs, internal, hits, extras, nExp: hits.length, nObs: observed.length, bySyll, byFig, tips };
}
function dictScore(target: StepValue[], answer: number[]) {
  const cells = target.map((t, i) => { const a = answer[i] ? 1 : 0; const e = t ? 1 : 0; return a === e ? (e ? "hit" : "ok") : e ? "miss" : "extra"; });
  const nT = target.filter(Boolean).length, nA = answer.filter(Boolean).length;
  const correct = cells.filter(c => c === "hit").length;
  const recall = nT ? correct / nT : 1, precision = nA ? correct / nA : nT ? 0 : 1;
  const score = Math.round(100 * (0.6 * recall + 0.4 * precision));
  return { score, cells, correct, missed: cells.filter(c => c === "miss").length, extra: cells.filter(c => c === "extra").length, nT, nA };
}
// ── Banco de ítems escalable: generadores por categoría + blueprint + refuerzo adaptativo ──
type EvMastery = Record<string, { ok: number; n: number }>;
function evLoadMastery(): EvMastery { try { const r = localStorage.getItem(EV_MKEY); const o = r ? JSON.parse(r) : {}; return o && typeof o === "object" ? o : {}; } catch { return {}; } }
function evSaveMastery(m: EvMastery) { try { localStorage.setItem(EV_MKEY, JSON.stringify(m)); } catch {} }
const EV_BLUEPRINT: Record<number, Record<EvCat, number>> = {
  1: { figuras: 3, duraciones: 2, conteo: 2, lectura: 3, estructura: 0.5 },
  2: { figuras: 2, duraciones: 3, conteo: 3, lectura: 2, estructura: 1 },
  3: { figuras: 1.5, duraciones: 3, conteo: 3, lectura: 2.5, estructura: 2 },
  4: { figuras: 1, duraciones: 3, conteo: 2.5, lectura: 2.5, estructura: 3 },
};
function buildEvTest(ex: EvExercise, seed: number, level: number, nItems: number, mastery: EvMastery): EvQ[] {
  const rng = evRng(seed ^ 0x9e3779b9);
  const pick = <T,>(a: T[]): T => a[Math.floor(rng() * a.length)];
  const m0 = ex.sm.segs[0]?.meter ?? makeMeter(4, 4, 4, 1);
  const effIdx = m0.effIdx;
  const guideLen = m0.k > 1 ? m0.k : m0.compound ? 3 : Math.min(8, m0.unitSteps);
  const guide = Array.from({ length: guideLen }, (_, i) => countLabel(i, m0));
  const seg0 = ex.sm.segs[0];
  const slice = Array.from({ length: seg0.steps }, (_, i) => (ex.track.steps[seg0.start + i] ? 1 : 0));
  const onsets0 = slice.map((s, i) => (s ? i : -1)).filter(i => i >= 0);
  const noteFigs = Array.from(new Set(ex.notation.filter(e => e.type === "note").map(e => e.figure)));
  const restFigs = Array.from(new Set(ex.notation.filter(e => e.type === "rest" && !e.measureRest).map(e => e.figure)));
  const useFigs = noteFigs.length ? noteFigs : (["quarter", "eighth"] as Figure[]);
  const shuffle = (correct: string, pool: string[]) => {
    const set = Array.from(new Set(pool.filter(x => x !== correct)));
    const opts = [correct];
    while (opts.length < 4 && set.length) opts.push(set.splice(Math.floor(rng() * set.length), 1)[0]);
    let n = 1; while (opts.length < 4) opts.push(`opción ${n++}`);
    for (let i = opts.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [opts[i], opts[j]] = [opts[j], opts[i]]; }
    return { options: opts, answer: opts.indexOf(correct) };
  };
  const stepsTxt = (n: number) => `${n} ${n === 1 ? "paso" : "pasos"}`;
  const figName = (f: Figure, dotted = false) => `${FIGURE_NAMES[f]}${dotted ? " con puntillo" : ""}`;
  const gens: { cat: EvCat; diff: 1 | 2 | 3; make: () => EvQ | null }[] = [
    { cat: "figuras", diff: 1, make: () => { const f = pick(useFigs); const s = shuffle(FIGURE_NAMES[f], useFigs.concat(FIGURE_ORDER.slice(0, 5)).map(x => FIGURE_NAMES[x])); return { prompt: "¿Qué figura es esta?", cat: "figuras", diff: 1, fig: f, ...s, explain: `Es una ${FIGURE_NAMES[f]}: dura ${stepsTxt(figureSteps(f, false, effIdx))} en esta cuadrícula (1 paso = ${FIGURE_NAMES[FIGURE_ORDER[effIdx]]}).` }; } },
    { cat: "figuras", diff: 1, make: () => { const f = pick(restFigs.length ? restFigs : useFigs); const s = shuffle("Silencio de " + FIGURE_NAMES[f], (restFigs.length ? restFigs : useFigs).concat(FIGURE_ORDER.slice(0, 5)).map(x => "Silencio de " + FIGURE_NAMES[x])); return { prompt: "Este signo indica…", cat: "figuras", diff: 1, fig: f, rest: true, ...s, explain: `Es el silencio de ${FIGURE_NAMES[f]}: se cuenta, dura ${stepsTxt(figureSteps(f, false, effIdx))} y no se golpea.` }; } },
    { cat: "duraciones", diff: 1, make: () => { const f = pick(useFigs); const st = figureSteps(f, false, effIdx); const s = shuffle(stepsTxt(st), [stepsTxt(st * 2), stepsTxt(Math.max(1, st / 2)), stepsTxt(st + 1), stepsTxt(st * 4)]); return { prompt: `¿Cuántos pasos ocupa una ${FIGURE_NAMES[f]} aquí?`, cat: "duraciones", diff: 1, fig: f, ...s, explain: `1 paso = ${FIGURE_NAMES[FIGURE_ORDER[effIdx]]}. La ${FIGURE_NAMES[f]} ocupa ${st}.` }; } },
    { cat: "duraciones", diff: 2, make: () => { const dottedEl = ex.notation.find(e => e.dotted); const f = dottedEl?.figure ?? (Number.isInteger(m0.beatSteps * 1.5) ? "quarter" : null); if (!f) return null; const base = figureSteps(f, false, effIdx); const d = base * 1.5; if (!Number.isInteger(d)) return null; const s = shuffle(stepsTxt(d), [stepsTxt(base), stepsTxt(base * 2), stepsTxt(d + 1), stepsTxt(Math.max(1, d - 1))]); return { prompt: `¿Cuántos pasos dura una ${FIGURE_NAMES[f]} con puntillo aquí?`, cat: "duraciones", diff: 2, fig: f, dotted: true, ...s, explain: `El puntillo añade la mitad: ${base} + ${base / 2} = ${d} pasos.` }; } },
    { cat: "duraciones", diff: 2, make: () => { const avail = FIGURE_ORDER.slice(0, effIdx + 1); if (avail.length < 2) return null; const bi = Math.floor(rng() * (avail.length - 1)); const si = bi + 1 + Math.floor(rng() * (avail.length - bi - 1)); const big = avail[bi], small = avail[si]; const ratio = figureSteps(big, false, effIdx) / figureSteps(small, false, effIdx); if (!Number.isInteger(ratio) || ratio < 2 || ratio > 16) return null; const s = shuffle(String(ratio), [String(ratio * 2), String(Math.max(1, ratio / 2)), String(ratio + 1), String(ratio + 2)]); return { prompt: `¿Cuántas ${FIGURE_PLURAL[small]} equivalen a una ${FIGURE_NAMES[big]}?`, cat: "duraciones", diff: 2, ...s, explain: `${FIGURE_NAMES[big]} = ${figureSteps(big, false, effIdx)} pasos; ${FIGURE_NAMES[small]} = ${figureSteps(small, false, effIdx)}. Caben ${ratio}.` }; } },
    { cat: "duraciones", diff: 2, make: () => m0.compound ? { prompt: "Este compás es compuesto. ¿Cuántas corcheas forman un pulso?", cat: "duraciones", diff: 2, ...shuffle("3", ["2", "4", "6"]), explain: `En ${m0.beats}/${m0.division} el pulso se agrupa de a 3 corcheas: se cuenta «1 · la · li».` } : null },
    { cat: "conteo", diff: 1, make: () => { const gi = 1 + Math.floor(rng() * Math.max(1, guideLen - 1)); const gs = guide[gi] ?? "y"; const s = shuffle(gs, guide.concat(["e", "a", "la", "li"])); return { prompt: `En ${ex.timeSig.beats}/${ex.timeSig.division}, ¿qué sílaba cae en la posición ${gi + 1} del pulso?`, cat: "conteo", diff: 1, ...s, explain: `El conteo es ${guide.join(" · ")}. La posición ${gi + 1} se cuenta «${gs}».` }; } },
    { cat: "conteo", diff: 2, make: () => { if (onsets0.length < 2) return null; const k = 1 + Math.floor(rng() * onsets0.length); const pos = onsets0[k - 1]; const sy = countLabel(pos, m0); const s = shuffle(sy, guide.concat(["e", "a", "la", "li"])); return { prompt: `Mira el compás: ¿en qué sílaba cae el ${k}.º golpe?`, cat: "conteo", diff: 2, steps: slice, ...s, explain: `El golpe ${k} está en la posición ${pos + 1} del compás: se cuenta «${sy}». Cuenta toda la cuadrícula en voz alta antes de responder.` }; } },
    { cat: "lectura", diff: 1, make: () => { const n = onsets0.length; const s = shuffle(String(n), [String(Math.max(0, n - 1)), String(n + 1), String(n + 2), String(Math.max(0, n - 2))]); return { prompt: "¿Cuántos golpes tiene este compás?", cat: "lectura", diff: 1, steps: slice, ...s, explain: `Hay ${n} golpes; los huecos son silencios y no se tocan.` }; } },
    { cat: "lectura", diff: 2, make: () => { const half = Math.max(1, Math.floor(seg0.steps / 2)); const first = rng() < 0.5; const sub = first ? slice.slice(0, half) : slice.slice(half); const n = sub.filter(Boolean).length; const s = shuffle(String(n), [String(n + 1), String(Math.max(0, n - 1)), String(n + 2)]); return { prompt: `¿Cuántos golpes caen en la ${first ? "primera" : "segunda"} mitad del compás?`, cat: "lectura", diff: 2, steps: slice, ...s, explain: `La ${first ? "primera" : "segunda"} mitad contiene ${n} golpes. Cuenta por pulsos, no de memoria.` }; } },
    { cat: "lectura", diff: 2, make: () => { const rests = ex.notation.filter(e => e.segIdx === 0 && e.type === "rest" && !e.measureRest); if (!rests.length) return null; const longest = rests.reduce((a, b) => ((b.endStep - b.startStep) > (a.endStep - a.startStep) ? b : a)); const d = longest.endStep - longest.startStep; const correct = `${FIGURE_NAMES[longest.figure]}${longest.dotted ? " con puntillo" : ""} (${stepsTxt(d)})`; const pool = rests.map(r => `${FIGURE_NAMES[r.figure]}${r.dotted ? " con puntillo" : ""} (${stepsTxt(r.endStep - r.startStep)})`).concat(FIGURE_ORDER.slice(0, 5).map(f => `${FIGURE_NAMES[f]} (${stepsTxt(figureSteps(f, false, effIdx))})`)); const s = shuffle(correct, pool); return { prompt: "¿Cuál es el silencio más largo de este compás?", cat: "lectura", diff: 2, steps: slice, ...s, explain: `El silencio más largo dura ${d} pasos: ${correct}. Los silencios se cuentan igual que las notas.` }; } },
    { cat: "estructura", diff: 2, make: () => { const cands = [m0.beatSteps, m0.beatSteps / 2, m0.beatSteps * 1.5].filter(d => Number.isInteger(d) && d >= 1 && d < seg0.steps); if (!cands.length) return null; const d = pick(cands); const used = seg0.steps - d; let name: string | null = null; for (const f of FIGURE_ORDER) { if (figureSteps(f, false, effIdx) === d) { name = FIGURE_NAMES[f]; break; } if (figureSteps(f, false, effIdx) * 1.5 === d) { name = FIGURE_NAMES[f] + " con puntillo"; break; } } if (!name) return null; const pool = FIGURE_ORDER.slice(0, 5).map(f => FIGURE_NAMES[f]).concat(FIGURE_ORDER.slice(0, 4).map(f => FIGURE_NAMES[f] + " con puntillo")); const s = shuffle(name, pool); return { prompt: `A este compás de ${ex.timeSig.beats}/${ex.timeSig.division} le falta el final. ¿Qué figura completa el compás?`, cat: "estructura", diff: 2, steps: slice.slice(0, used), ...s, explain: `El compás tiene ${seg0.steps} pasos y ya hay ${used}: faltan ${d} = ${name}.` }; } },
    { cat: "estructura", diff: 3, make: () => { const M = Math.min(4, ex.sm.segs.length); if (M < 2) return null; const grids = ex.sm.segs.slice(0, M).map(seg => ({ label: `Compás ${seg.idx + 1}`, steps: Array.from({ length: seg.steps }, (_, i) => (ex.track.steps[seg.start + i] ? 1 : 0)), bs: seg.meter.beatSteps })); const per = grids.map(g => g.steps.filter(Boolean).length); const total = per.reduce((a, b) => a + b, 0); if (total < 3) return null; const k = 1 + Math.floor(rng() * total); let acc = 0, mi = 0; for (let i = 0; i < M; i++) { acc += per[i]; if (k <= acc) { mi = i; break; } } const s = shuffle(String(mi + 1), Array.from({ length: M + 1 }, (_, i) => String(i + 1))); return { prompt: `¿En qué compás cae el ${k}.º golpe del patrón?`, cat: "estructura", diff: 3, grids, ...s, explain: `Golpes por compás: ${per.map((n, i) => `${i + 1}→${n}`).join(" · ")}. El ${k}.º cae en el compás ${mi + 1}.` }; } },
  ];
  const pool: { q: EvQ; w: number }[] = [];
  const seen = new Set<string>();
  const lv = clamp(level, 1, 4);
  const weak = (c: EvCat) => { const m = mastery[c]; return m && m.n >= 3 ? clamp(1 - m.ok / m.n, 0, 1) : 0.45; };
  for (const g of gens) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const q = g.make();
      if (!q) break;
      const key = q.prompt + "|" + q.answer;
      if (seen.has(key)) continue;
      seen.add(key);
      const diffFit = 1 - 0.18 * Math.abs(q.diff - clamp(lv, 1, 3));
      pool.push({ q, w: EV_BLUEPRINT[lv][q.cat] * (0.6 + weak(q.cat)) * diffFit });
      break;
    }
  }
  const out: EvQ[] = [];
  const n = Math.min(nItems, pool.length);
  while (out.length < n && pool.length) {
    const total = pool.reduce((a, p) => a + p.w, 0);
    let r = rng() * total, idx = 0;
    for (let i = 0; i < pool.length; i++) { r -= pool[i].w; if (r <= 0) { idx = i; break; } }
    out.push(pool.splice(idx, 1)[0].q);
  }
  return out;
}
function evLoadHist(): EvSession[] { try { const r = localStorage.getItem(EV_HKEY); const a = r ? JSON.parse(r) : []; return Array.isArray(a) ? a : []; } catch { return []; } }
function evSaveHist(a: EvSession[]) { try { localStorage.setItem(EV_HKEY, JSON.stringify(a.slice(0, 60))); } catch {} }
function evLoadCal(): Record<string, number> { try { const r = localStorage.getItem(EV_CKEY); return r ? JSON.parse(r) : {}; } catch { return {}; } }
function evSaveCal(o: Record<string, number>) { try { localStorage.setItem(EV_CKEY, JSON.stringify(o)); } catch {} }
function evDownload(name: string, blob: Blob) { const u = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); }
function evCSV(rows: EvSession[]) {
  const head = ["fecha", "herramienta", "puntaje", "nivel", "compas", "bpm", "semilla", "colores", "silabas", "pulsos", "zebra", "nombres", "escala", "detalle"];
  const lines = rows.map(r => [new Date(r.at).toISOString(), r.tool, r.score, r.level, r.meter, r.bpm, r.seed, r.cond.colors ? 1 : 0, r.cond.syllables ? 1 : 0, r.cond.ticks ? 1 : 0, r.cond.zebra ? 1 : 0, r.cond.names ? 1 : 0, r.cond.scale, `"${r.extra.replace(/"/g, '""')}"`].join(","));
  return new Blob([head.join(",") + "\n" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
}
// ── Micrófono: worklet con guarda espectral opcional + fallback ──
const sensToMin = (s: number) => 0.006 + (100 - s) * 0.0007;
const MIC_WORKLET_SRC = `
class NexusOnset extends AudioWorkletProcessor {
  constructor() {
    super();
    this.floor = 0.004; this.prev = 0; this.last = -1; this.min = 0.03; this.refr = 0.05; this.guard = 0; this.n = 0;
    this.hpPrev = 0; this.xPrev = 0;
    this.port.onmessage = e => { const d = e.data || {}; if (d.min !== undefined) this.min = d.min; if (d.refr !== undefined) this.refr = d.refr; if (d.guard !== undefined) this.guard = d.guard; };
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    let peak = 0, sum = 0, hi = 0, pi = 0;
    for (let i = 0; i < ch.length; i++) {
      const x = ch[i]; const a = Math.abs(x);
      if (a > peak) { peak = a; pi = i; }
      sum += x * x;
      const hp = 0.72 * (this.hpPrev + x - this.xPrev);
      this.hpPrev = hp; this.xPrev = x;
      hi += hp * hp;
    }
    const rms = Math.sqrt(sum / ch.length);
    const thr = Math.max(this.floor * 4.2, this.min);
    const t = currentTime;
    const bright = !this.guard || sum < 1e-9 || hi > 0.16 * sum;
    if (bright && peak > thr && (peak > this.prev * 1.35 || peak > thr * 1.9) && t - this.last > this.refr) {
      this.last = t;
      this.port.postMessage({ type: "onset", t: t + pi / sampleRate });
    }
    this.prev = peak;
    if (peak < thr) this.floor = this.floor * 0.995 + rms * 0.005;
    if ((this.n++ & 3) === 0) this.port.postMessage({ type: "level", v: rms });
    return true;
  }
}
registerProcessor("nexus-onset", NexusOnset);
`;
// ── Pentagrama de evaluación con veredictos ──
const EvStaff = memo(function EvStaff({ ex, cond, report, api, hidden, hiddenTitle, countMode }: { ex: EvExercise; cond: ReadingView; report: EvReport | null; api: EvalApi; hidden: boolean; hiddenTitle?: string; countMode: CountStyle }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const playRef = useRef<HTMLDivElement>(null);
  const sysRefs = useRef<(HTMLDivElement | null)[]>([]);
  const offRef = useRef<{ left: number; top: number }[]>([]);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = wrapRef.current; if (!el) return;
    setWidth(el.clientWidth || 0);
    const ro = new ResizeObserver(en => { const w = Math.floor(en[0].contentRect.width); setWidth(p => (Math.abs(p - w) > 1 ? w : p)); });
    ro.observe(el); return () => ro.disconnect();
  }, [hidden]);
  const layout = useMemo(() => (width > 40 ? buildScoreLayout(ex.notation, ex.sm, width) : null), [ex, width]);
  const posMap = useMemo(() => { const m = new Map<number, { si: number; headX: number }>(); layout?.systems.forEach((s, si) => s.measures.forEach(me => me.slots.forEach(sl => m.set(sl.idx, { si, headX: sl.headX })))); return m; }, [layout]);
  const lookup = useMemo(() => (layout ? buildPartLookup(layout, ex.sm.totalSteps) : null), [layout, ex.sm.totalSteps]);
  useLayoutEffect(() => { offRef.current = (layout?.systems ?? []).map((_, i) => { const el = sysRefs.current[i]; return el ? { left: el.offsetLeft, top: el.offsetTop } : { left: 0, top: 0 }; }); }, [layout]);
  const lkRef = useRef(lookup); lkRef.current = lookup;
  useEffect(() => api.onFrame(f => {
    const el = playRef.current; const L = lkRef.current; if (!el || !L) return;
    if (f.step < 0 || f.intStep < 0) { el.style.opacity = "0"; return; }
    const idx = L.byStep[f.intStep]; if (idx < 0) return;
    const dur = L.end[idx] - L.start[idx];
    const rel = clamp((f.step - L.start[idx]) / Math.max(1, dur), 0, 1);
    const off = offRef.current[L.si[idx]];
    if (off) { el.style.opacity = f.playing ? "1" : "0.45"; el.style.transform = `translate(${off.left + L.x[idx] + rel * L.w[idx]}px, ${off.top + SC.PLAY_TOP}px)`; }
  }), [api]);
  const verdictByStep = useMemo(() => { const m = new Map<number, EvHit>(); report?.hits.forEach(h => m.set(h.step, h)); return m; }, [report]);
  const effIdx = ex.sm.segs[0]?.meter.effIdx ?? 4;
  return (
    <div className="relative bg-[#fdfcf8] text-zinc-900 rounded-xl border border-zinc-300 shadow-[0_10px_40px_-14px_rgba(0,0,0,.55)] px-3 py-4 sm:px-6 sm:py-5 overflow-hidden">
      <div className="flex items-center justify-between gap-2 mb-1">
        <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-zinc-400">{ex.source === "current" ? "Patrón actual" : `Ejercicio · semilla ${ex.seed.toString(36)}`}</span>
        <span className="flex items-center gap-1 font-serif text-sm font-bold"><FigureIcon figure="quarter" size={14} /> = {ex.bpm}</span>
      </div>
      <div className="text-center font-serif text-xl font-bold tracking-wide">{hidden ? (hiddenTitle ?? "Dictado rítmico") : ex.label}</div>
      <div className="text-center text-[10px] uppercase tracking-[0.25em] text-zinc-500 mb-3">{ex.timeSig.beats}/{ex.timeSig.division} · {ex.measures} {compasesWord(ex.measures)} · lectura rítmica</div>
      {hidden ? (
        <div className="h-[150px] flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-zinc-300 bg-zinc-100/70">
          <span className="text-3xl">👂</span>
          <span className="text-sm font-bold text-zinc-500">{hiddenTitle ? "Repítelo de memoria con el clic o el micrófono" : "Escucha y escribe el patrón abajo"}</span>
          <span className="text-[11px] text-zinc-400">La partitura se revela al terminar o al pedir la respuesta</span>
        </div>
      ) : (
        <div ref={wrapRef} className="w-full">
          {layout?.systems.map((sys, si) => (
            <div key={si} ref={el => { sysRefs.current[si] = el; }}>
              <svg width={sys.width} height={SC.SYS_H} viewBox={`0 0 ${sys.width} ${SC.SYS_H}`} className="block max-w-none select-none">
                <StaffContent measures={sys.measures} notation={ex.notation} posMap={posMap} si={si} sysLeft={sys.left} sysWidth={sys.width} sysStart={sys.start} sysCount={sys.count} effIdx={effIdx} xStyle={X_HEADS.has(ex.track.type)} showFirstMeter={si === 0} cuts={ex.track.cuts} isLastSystem={si === layout.systems.length - 1} loopEnabled={false} loopStart={1} loopEnd={ex.measures} countMode={countMode} />
                {cond.names && sys.measures.flatMap(me => me.slots.filter(sl => !sl.el.tied).map(sl => <text key={`n${sl.idx}`} x={sl.headX} y={SC.COUNT_Y + 16} textAnchor="middle" fontSize={8.5} fontWeight={700} fill="#a1a1aa">{sl.el.measureRest ? "compás" : FIGURE_NAMES[sl.el.figure]}{sl.el.dotted ? " ·" : ""}</text>))}
                {report && sys.measures.flatMap(me => me.slots.map(sl => {
                  const h = verdictByStep.get(sl.el.onsetStep);
                  if (!h || sl.el.type !== "note" || sl.el.tied) return null;
                  const c = EV_VERDICT[h.v].c;
                  return (<g key={`v${sl.idx}`} pointerEvents="none">
                    <circle cx={sl.headX} cy={SC.STAFF_Y} r={13} fill="none" stroke={c} strokeWidth={2.6} opacity={0.9} />
                    <text x={sl.headX} y={SC.PLAY_TOP - 4} textAnchor="middle" fontSize={10} fontWeight={800} fill={c}>{h.err === null ? "✕" : `${h.err > 0 ? "+" : ""}${Math.round(h.err * 1000)}`}</text>
                  </g>);
                }))}
              </svg>
            </div>
          ))}
        </div>
      )}
      <div ref={playRef} className="absolute left-0 top-0 w-[3px] rounded-full bg-amber-500 pointer-events-none opacity-0" style={{ height: SC.PLAY_H, boxShadow: "0 0 10px rgba(245,158,11,.9)" }} />
    </div>
  );
});
// ── Suite de evaluación ──
function EvalSuite({ api, onClose }: { api: EvalApi; onClose: () => void }) {
  const [tool, setTool] = useState<EvalTool>("read");
  const [level, setLevel] = useState(1);
  const [beats, setBeats] = useState(4);
  const [division, setDivision] = useState(4);
  const [measures, setMeasures] = useState(4);
  const [bpm, setBpm] = useState(76);
  const [density, setDensity] = useState(58);
  const [tol, setTol] = useState("normal");
  const [input, setInput] = useState<"tap" | "mic">("tap");
  const [micRoute, setMicRoute] = useState<MicRoute>("phones");
  const [sens, setSens] = useState(55);
  const [listenModel, setListenModel] = useState(true);
  const [metro, setMetro] = useState(true);
  const [liveFb, setLiveFb] = useState(false);
  const [countStyle, setCountStyle] = useState<CountStyle>("syll");
  const [hideExec, setHideExec] = useState(true);
  const [nQ, setNQ] = useState(8);
  const [cond, setCond] = useState<ReadingView>({ ...DEFAULT_VIEW });
  const [seed, setSeed] = useState(() => evSeed());
  const [ex, setEx] = useState<EvExercise | null>(null);
  const [phase, setPhase] = useState<"idle" | "preview" | "eval" | "calib" | "done">("idle");
  const [report, setReport] = useState<EvReport | null>(null);
  const [taps, setTaps] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [liveMsg, setLiveMsg] = useState("");
  const [liveChip, setLiveChip] = useState(-1);
  const [liveCount, setLiveCount] = useState(0);
  const [dictAns, setDictAns] = useState<number[]>([]);
  const [dictRep, setDictRep] = useState<ReturnType<typeof dictScore> | null>(null);
  const [reveal, setReveal] = useState(false);
  const [listens, setListens] = useState(0);
  const [qs, setQs] = useState<EvQ[]>([]);
  const [qi, setQi] = useState(0);
  const [qAns, setQAns] = useState<(number | null)[]>([]);
  const [mastery, setMastery] = useState<EvMastery>({});
  const [hist, setHist] = useState<EvSession[]>([]);
  const [showHist, setShowHist] = useState(false);
  const [calMsg, setCalMsg] = useState("");
  const [micOn, setMicOn] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micMode, setMicMode] = useState<"worklet" | "raf" | null>(null);
  const [muted, setMuted] = useState(false);
  const [flash, setFlash] = useState(0);
  const apiRef = useRef(api); apiRef.current = api;
  const exRef = useRef(ex); exRef.current = ex;
  const phaseRef = useRef(phase); phaseRef.current = phase;
  const toolRef = useRef(tool); toolRef.current = tool;
  const t0Ref = useRef(0); const tapsRef = useRef<number[]>([]); const startedRef = useRef(false);
  const timersRef = useRef<number[]>([]); const rafRef = useRef(0);
  const micSeqRef = useRef(0);
  const micRef = useRef<{ stream: MediaStream; nodes: AudioNode[]; node: AudioWorkletNode | null; an: AnalyserNode | null; buf: Float32Array } | null>(null);
  const micModuleRef = useRef<Promise<void> | null>(null);
  const micStateRef = useRef({ floor: 0.004, prev: 0, last: 0, hpPrev: 0, xPrev: 0 });
  const condRef = useRef(cond); condRef.current = cond;
  const tolRef = useRef(tol); tolRef.current = tol;
  const liveRef = useRef(liveFb); liveRef.current = liveFb;
  const inputRef = useRef(input); inputRef.current = input;
  const routeRef = useRef(micRoute); routeRef.current = micRoute;
  const sensRef = useRef(sens); sensRef.current = sens;
  const masteryRef = useRef(mastery); masteryRef.current = mastery;
  const liveChipRef = useRef(-1); const lastCountRef = useRef(0);
  const stripRef = useRef<HTMLDivElement>(null);
  const chipEls = useRef<(HTMLDivElement | null)[]>([]);
  const clearTimers = () => { timersRef.current.forEach(t => window.clearTimeout(t)); timersRef.current = []; };
  const later = (fn: () => void, ms: number) => { const t = window.setTimeout(fn, ms); timersRef.current.push(t); return t; };
  const calKey = () => (inputRef.current === "mic" ? `mic-${routeRef.current}` : "tap");
  const offsetMs = () => (evLoadCal()[calKey()] ?? 0);
  const saveSession = useCallback((t: EvalTool, score: number, extra: string) => {
    const e = exRef.current; if (!e) return;
    const s: EvSession = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, at: Date.now(), tool: t, score, level: e.level, meter: `${e.timeSig.beats}/${e.timeSig.division}`, bpm: e.bpm, seed: e.seed, cond: { ...condRef.current }, extra };
    setHist(h => { const n = [s, ...h].slice(0, 60); evSaveHist(n); return n; });
  }, []);
  const chips = useMemo(() => {
    if (!ex) return [] as { idx: number; type: "note" | "rest"; figure: Figure; dotted: boolean; syll: string; beat: number; measure: number; start: number; end: number; k: number }[];
    const out: { idx: number; type: "note" | "rest"; figure: Figure; dotted: boolean; syll: string; beat: number; measure: number; start: number; end: number; k: number }[] = [];
    ex.notation.forEach((el, idx) => {
      if (el.tied) return;
      const seg = ex.sm.segs[el.segIdx] ?? ex.sm.segs[0];
      const inSeg = el.startStep - seg.start;
      out.push({ idx, type: el.type, figure: el.figure, dotted: el.dotted, syll: countLabel(inSeg, seg.meter), beat: Math.floor(inSeg / seg.meter.beatSteps) + 1, measure: seg.idx + 1, start: el.startStep, end: el.endStep, k: el.tuplet?.k ?? 0 });
    });
    return out;
  }, [ex]);
  const chipOfStep = useMemo(() => {
    const a = new Int32Array(Math.max(1, ex?.sm.totalSteps ?? 1)).fill(-1);
    chips.forEach((c, i) => { for (let s = c.start; s < c.end && s < a.length; s++) a[s] = i; });
    for (let s = 1; s < a.length; s++) if (a[s] < 0) a[s] = a[s - 1];
    return a;
  }, [chips, ex]);
  const chipsRef = useRef(chips); chipsRef.current = chips;
  const chipOfStepRef = useRef(chipOfStep); chipOfStepRef.current = chipOfStep;
  useEffect(() => { liveChipRef.current = -1; setLiveChip(-1); lastCountRef.current = 0; setLiveCount(0); }, [ex]);
  useEffect(() => {
    const c = stripRef.current; const el = chipEls.current[liveChip];
    if (!c || !el) return;
    c.scrollTo({ left: Math.max(0, el.offsetLeft - c.clientWidth / 2 + el.clientWidth / 2), behavior: "smooth" });
  }, [liveChip]);
  useEffect(() => {
    apiRef.current.enter();
    setHist(evLoadHist());
    setMastery(evLoadMastery());
    const e = buildEvalExercise(1, evSeed(), { beats: 4, division: 4, measures: 4, bpm: 76, density: 58, condition: { ...DEFAULT_VIEW } });
    setSeed(e.seed); setEx(e); apiRef.current.load(e);
    setMuted(apiRef.current.isMuted());
    return () => { micSeqRef.current++; clearTimers(); cancelAnimationFrame(rafRef.current); stopMic(); apiRef.current.stop(); apiRef.current.exit(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!ex || phase === "eval" || phase === "preview" || phase === "calib") return;
    const t = window.setTimeout(() => {
      const e = buildEvalExercise(level, seed, { beats, division, measures, bpm, density, condition: cond });
      setEx(e); apiRef.current.load(e); setReport(null); setDictRep(null); setReveal(false); setDictAns(new Array(e.sm.totalSteps).fill(0)); setQs([]); setQi(0); setQAns([]); setPhase("idle");
    }, 160);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level, seed, beats, division, measures, bpm, density]);
  useEffect(() => { apiRef.current.setView(cond); }, [cond]);
  useEffect(() => {
    if (ex && tool === "dict") { setDictAns(new Array(ex.sm.totalSteps).fill(0)); setDictRep(null); setReveal(false); setListens(0); }
    if (tool === "test" && ex) { const items = buildEvTest(ex, seed, level, nQ, masteryRef.current); setQs(items); setQi(0); setQAns(new Array(items.length).fill(null)); }
    if (tool === "exec") { setReport(null); setListens(0); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool, ex, seed, nQ]);
  useEffect(() => api.onFrame(f => {
    if (f.countIn !== lastCountRef.current) { lastCountRef.current = f.countIn; setLiveCount(f.countIn); }
    const e = exRef.current;
    if (e && f.intStep >= 0) {
      const ci = chipOfStepRef.current[f.intStep] ?? -1;
      if (ci >= 0 && ci !== liveChipRef.current) { liveChipRef.current = ci; setLiveChip(ci); }
    }
    const ph = phaseRef.current;
    if (ph === "eval" || ph === "calib") {
      if (f.playing || f.countIn > 0) startedRef.current = true;
      if (startedRef.current && !f.playing && f.countIn === 0) finalize();
      if (t0Ref.current) setElapsed(Math.max(0, (now() - t0Ref.current) / 1000));
    }
  }), [api]); // eslint-disable-line react-hooks/exhaustive-deps
  const stopMic = () => {
    cancelAnimationFrame(rafRef.current);
    const m = micRef.current;
    if (m) {
      try {
        m.stream.getTracks().forEach(t => t.stop());
        if (m.node) m.node.port.onmessage = null;
        m.nodes.forEach(n => { try { n.disconnect(); } catch {} });
      } catch {}
      micRef.current = null;
    }
    setMicOn(false); setMicLevel(0); setMicMode(null);
  };
  const registerTap = useCallback((ts: number) => {
    const ph = phaseRef.current;
    if (ph !== "eval" && ph !== "calib") return;
    tapsRef.current.push(ts);
    setTaps(tapsRef.current.length);
    setFlash(v => v + 1);
    if (liveRef.current && ph === "eval" && exRef.current && t0Ref.current) {
      const rel = (ts - t0Ref.current) / 1000 - (evLoadCal()[inputRef.current === "mic" ? `mic-${routeRef.current}` : "tap"] ?? 0) / 1000;
      let best = Infinity, bs = "", bt = 0;
      exRef.current.expected.forEach(e => { const d = Math.abs(rel - e.t); if (d < best) { best = d; bs = e.syll; bt = e.t; } });
      setLiveMsg(best < 0.25 ? `${bs} · ${rel - bt > 0 ? "+" : ""}${Math.round((rel - bt) * 1000)} ms` : "fuera de pulso");
    }
  }, []);
  const finalize = useCallback(() => {
    const ph = phaseRef.current;
    if (ph !== "eval" && ph !== "calib") return;
    clearTimers();
    apiRef.current.stop();
    const e = exRef.current;
    const rel = tapsRef.current.map(t => (t - t0Ref.current) / 1000);
    const key = inputRef.current === "mic" ? `mic-${routeRef.current}` : "tap";
    const off0 = evLoadCal()[key] ?? 0;
    if (ph === "calib") {
      const beatSec = 60 / (e?.bpm ?? 90);
      const errs: number[] = [];
      rel.forEach(r => { if (r < -0.3) return; const k = Math.round(r / beatSec); if (k < 0) return; errs.push(r - k * beatSec); });
      if (errs.length < 6) { setCalMsg(`Faltan pulsos (${errs.length}/6). Inténtalo de nuevo siguiendo el clic.`); setPhase("done"); return; }
      const off = Math.round(evMedian(errs) * 1000);
      const cal = evLoadCal(); cal[key] = off; evSaveCal(cal);
      const routeTxt = inputRef.current === "mic" ? (routeRef.current === "phones" ? "micrófono con audífonos" : "micrófono en altavoces") : "tap";
      setCalMsg(`Calibrado: ${off > 0 ? "+" : ""}${off} ms para ${routeTxt}. Se aplicará a tus lecturas y ejecuciones en este modo.`);
      setPhase("done");
      return;
    }
    if (!e) { setPhase("done"); return; }
    const obs = rel.map(r => r - off0 / 1000).filter(r => r > -0.35).sort((a, b) => a - b);
    const rep = scoreEval(e, obs, EV_TOL[tolRef.current].cap);
    setReport(rep); setPhase("done");
    saveSession(toolRef.current === "exec" ? "exec" : "read", rep.score, `bias ${Math.round(rep.bias)}ms · σ ${Math.round(rep.stability)}ms · ${rep.nObs} taps · ${key}`);
  }, [saveSession]);
  const beginEval = useCallback(async () => {
    tapsRef.current = []; setTaps(0); setElapsed(0); setLiveMsg(""); startedRef.current = false;
    liveChipRef.current = -1; setLiveChip(-1); lastCountRef.current = 0; setLiveCount(0);
    setPhase("eval"); phaseRef.current = "eval";
    try {
      const info = await apiRef.current.play("eval", metro);
      t0Ref.current = info.t0;
      later(() => finalize(), (info.countIn + info.total + 0.8) * 1000);
    } catch { apiRef.current.toast("No se pudo iniciar el audio"); setPhase("idle"); }
  }, [metro, finalize]);
  const startRead = useCallback(async () => {
    if (phase === "eval" || phase === "preview" || phase === "calib") return;
    setReport(null); setCalMsg("");
    if (listenModel) {
      setPhase("preview"); phaseRef.current = "preview";
      try {
        const info = await apiRef.current.play("preview", metro);
        later(() => { later(() => beginEval(), 900); }, (info.countIn + info.total + 0.35) * 1000);
      } catch { setPhase("idle"); }
    } else beginEval();
  }, [phase, listenModel, metro, beginEval]);
  const startExec = useCallback(async (withModel: boolean) => {
    if (phase === "eval" || phase === "preview" || phase === "calib") return;
    setReport(null); setCalMsg("");
    if (!withModel) { beginEval(); return; }
    setPhase("preview"); phaseRef.current = "preview"; setListens(l => l + 1);
    try {
      const info = await apiRef.current.play("preview", metro);
      later(() => { later(() => beginEval(), 900); }, (info.countIn + info.total + 0.35) * 1000);
    } catch { setPhase("idle"); }
  }, [phase, metro, beginEval]);
  const startCal = useCallback(async () => {
    if (phase === "eval" || phase === "preview" || phase === "calib") return;
    tapsRef.current = []; setTaps(0); startedRef.current = false; setCalMsg("");
    setPhase("calib"); phaseRef.current = "calib";
    try {
      const info = await apiRef.current.play("eval", true);
      t0Ref.current = info.t0;
      later(() => finalize(), (info.countIn + Math.min(info.total, 8 * 60 / (exRef.current?.bpm ?? 90)) + 0.6) * 1000);
    } catch { setPhase("idle"); }
  }, [phase, finalize]);
  const cancel = useCallback(() => { clearTimers(); apiRef.current.stop(); setPhase("idle"); phaseRef.current = "idle"; liveChipRef.current = -1; setLiveChip(-1); lastCountRef.current = 0; setLiveCount(0); }, []);
  const preview = useCallback(async () => {
    if (phase === "eval" || phase === "calib") return;
    setPhase("preview"); phaseRef.current = "preview"; setListens(l => l + 1);
    try { const info = await apiRef.current.play("preview", metro); later(() => setPhase("idle"), (info.countIn + info.total + 0.4) * 1000); } catch { setPhase("idle"); }
  }, [phase, metro]);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      e.preventDefault();
      const ph = phaseRef.current;
      if (ph === "eval" || ph === "calib") registerTap(e.timeStamp || now());
      else if (ph === "idle" && tool === "read") startRead();
      else if (ph === "idle" && tool === "exec") startExec(true);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [registerTap, startRead, startExec, tool]);
  const enableMic = useCallback(async () => {
    const route = routeRef.current;
    const seq = ++micSeqRef.current;
    const ctx = apiRef.current.rawCtx();
    if (!ctx || !navigator.mediaDevices?.getUserMedia) { apiRef.current.toast("Micrófono no disponible en este navegador"); setInput("tap"); return; }
    try {
      await Tone.start();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: route === "speakers"
          ? { echoCancellation: true, noiseSuppression: false, autoGainControl: false }
          : { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      if (seq !== micSeqRef.current) { stream.getTracks().forEach(t => t.stop()); return; }
      const nodes: AudioNode[] = [];
      const src = ctx.createMediaStreamSource(stream); nodes.push(src);
      const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = route === "speakers" ? 1500 : 1400; hp.Q.value = 0.7; nodes.push(hp);
      src.connect(hp);
      let tail: AudioNode = hp;
      if (route === "speakers") {
        for (const [f, g] of [[1660, -26], [3300, -18], [4980, -14]] as [number, number][]) {
          const notch = ctx.createBiquadFilter(); notch.type = "peaking"; notch.frequency.value = f; notch.Q.value = 9; notch.gain.value = g;
          tail.connect(notch); tail = notch; nodes.push(notch);
        }
      }
      let node: AudioWorkletNode | null = null;
      let an: AnalyserNode | null = null;
      if (ctx.audioWorklet) {
        try {
          if (!micModuleRef.current) {
            const url = URL.createObjectURL(new Blob([MIC_WORKLET_SRC], { type: "application/javascript" }));
            micModuleRef.current = ctx.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url));
          }
          await micModuleRef.current;
          if (seq !== micSeqRef.current) { stream.getTracks().forEach(t => t.stop()); nodes.forEach(n => { try { n.disconnect(); } catch {} }); return; }
          node = new AudioWorkletNode(ctx, "nexus-onset");
          node.port.onmessage = ev => {
            const d = ev.data;
            if (d?.type === "onset") registerTap(now() + (d.t - ctx.currentTime) * 1000);
            else if (d?.type === "level") setMicLevel(p => (Math.abs(p - d.v) > 0.004 ? d.v : p));
          };
          node.port.postMessage({ min: sensToMin(sensRef.current), refr: 0.05, guard: route === "speakers" ? 1 : 0 });
          const mute = ctx.createGain(); mute.gain.value = 0;
          tail.connect(node); node.connect(mute); mute.connect(ctx.destination);
          nodes.push(node, mute);
        } catch { node = null; micModuleRef.current = null; }
      }
      const buf = new Float32Array(512);
      if (!node) {
        an = ctx.createAnalyser(); an.fftSize = 512; an.smoothingTimeConstant = 0;
        tail.connect(an); nodes.push(an);
        micStateRef.current = { floor: 0.004, prev: 0, last: 0, hpPrev: 0, xPrev: 0 };
      }
      micRef.current = { stream, nodes, node, an, buf };
      setMicOn(true); setMicMode(node ? "worklet" : "raf");
      if (!(evLoadCal()[`mic-${route}`] !== undefined)) apiRef.current.toast(route === "phones" ? "Audífonos puestos: calibra la latencia de este modo" : "Modo altavoces: usa palmas y calibra este modo");
      if (!node && an) {
        const a = an;
        const loop = () => {
          const m = micRef.current; if (!m || m.an !== a) return;
          a.getFloatTimeDomainData(m.buf as any);
          let peak = 0, sum = 0, hi = 0;
          const st = micStateRef.current;
          for (let i = 0; i < m.buf.length; i++) {
            const x = m.buf[i]; const v = Math.abs(x); if (v > peak) peak = v; sum += x * x;
            const hpv = 0.72 * (st.hpPrev + x - st.xPrev); st.hpPrev = hpv; st.xPrev = x; hi += hpv * hpv;
          }
          const rms = Math.sqrt(sum / m.buf.length);
          const thr = Math.max(st.floor * 4.2, sensToMin(sensRef.current));
          const t = now();
          const bright = routeRef.current !== "speakers" || sum < 1e-9 || hi > 0.16 * sum;
          if (bright && peak > thr && (peak > st.prev * 1.35 || peak > thr * 1.9) && t - st.last > 50) {
            st.last = t;
            registerTap(t - (m.buf.length / (ctx.sampleRate * 2)) * 1000);
          }
          st.prev = peak;
          if (peak < thr) st.floor = st.floor * 0.97 + rms * 0.03;
          setMicLevel(p => (Math.abs(p - rms) > 0.004 ? rms : p));
          rafRef.current = requestAnimationFrame(loop);
        };
        rafRef.current = requestAnimationFrame(loop);
      }
    } catch { apiRef.current.toast("Permiso de micrófono denegado · seguimos con tap"); setInput("tap"); stopMic(); }
  }, [registerTap]);
  useEffect(() => { if (input === "mic") { stopMic(); enableMic(); } else stopMic(); }, [input, micRoute, enableMic]);
  useEffect(() => { micRef.current?.node?.port.postMessage({ min: sensToMin(sens) }); }, [sens]);
  const newSeed = () => { setSeed(evSeed()); setReport(null); setCalMsg(""); };
  const useCurrent = () => { const e = apiRef.current.current(); if (!e) { apiRef.current.toast("No hay pistas en el secuenciador"); return; } setEx(e); apiRef.current.load(e); setReport(null); setPhase("idle"); setBpm(e.bpm); setMeasures(e.measures); setBeats(e.timeSig.beats); setDivision(e.timeSig.division); };
  const checkDict = () => { if (!ex) return; const r = dictScore(ex.track.steps, dictAns); setDictRep(r); setReveal(true); saveSession("dict", r.score, `${r.correct}/${r.nT} golpes · ${r.extra} de más`); };
  const answerQ = (i: number) => {
    if (qAns[qi] !== null) return;
    const n = [...qAns]; n[qi] = i; setQAns(n);
    if (qi === qs.length - 1) {
      const ok = n.filter((a, k) => a === qs[k].answer).length;
      const sc = Math.round((ok / qs.length) * 100);
      const next: EvMastery = { ...masteryRef.current };
      qs.forEach((q, k) => { const c = next[q.cat] ?? { ok: 0, n: 0 }; c.n++; if (n[k] === q.answer) c.ok++; next[q.cat] = c; });
      setMastery(next); evSaveMastery(next);
      const weakest = EV_CATS.filter(c => next[c]?.n >= 2).sort((a, b) => (next[a].ok / next[a].n) - (next[b].ok / next[b].n))[0];
      saveSession("test", sc, `${ok}/${qs.length} correctas${weakest ? ` · refuerzo: ${EV_CAT_LABEL[weakest]}` : ""}`);
    }
  };
  const busy = phase === "eval" || phase === "preview" || phase === "calib";
  const railBtn = (on: boolean) => `h-8 px-2.5 rounded-lg text-[11px] font-bold border transition touch-manipulation ${on ? "bg-violet-600 border-violet-600 text-white shadow-[0_0_10px_rgba(139,92,246,.5)]" : "bg-zinc-800 border-zinc-700 text-zinc-400 hover:border-violet-400"}`;
  const selCls = "w-full bg-zinc-800 border border-zinc-700 rounded-lg px-2 py-1.5 text-xs font-bold text-zinc-100 focus:outline-none focus:ring-2 focus:ring-violet-500";
  const qDone = qs.length > 0 && qAns[qs.length - 1] !== null;
  const testScore = qs.length ? Math.round((qAns.filter((a, k) => a === qs[k]?.answer).length / qs.length) * 100) : 0;
  const simLabel = (s: number) => s >= 90 ? "Muy parecido" : s >= 75 ? "Parecido" : s >= 60 ? "Aproximado" : "Diferente";
  const showScore = !(tool === "dict" && !reveal) && !(tool === "exec" && hideExec && phase === "eval");
  const live = liveChip >= 0 ? chips[liveChip] : null;
  const captureActive = phase === "eval" || phase === "calib";
  const chipLabel = (c: { syll: string; beat: number }) => countStyle === "syll" ? c.syll : countStyle === "num" ? String(c.beat) : "";
  const sessionCats = useMemo(() => {
    const m = new Map<EvCat, { ok: number; n: number }>();
    qs.forEach((q, i) => { const c = m.get(q.cat) ?? { ok: 0, n: 0 }; c.n++; if (qAns[i] === q.answer) c.ok++; m.set(q.cat, c); });
    return Array.from(m, ([cat, v]) => ({ cat, ...v }));
  }, [qs, qAns]);
  const renderGrid = (steps: number[], bs: number, keyPrefix: string) => (
    <div className="flex justify-center gap-1 py-2 flex-wrap">
      {steps.map((s, i) => <span key={`${keyPrefix}${i}`} className={`w-8 h-10 rounded-md border-2 flex items-center justify-center ${s ? "bg-violet-600 border-violet-500" : "bg-zinc-800 border-zinc-700"} ${bs > 0 && i % bs === 0 ? "border-l-4 border-l-cyan-400" : ""}`}>{s ? <span className="w-3 h-3 rounded-full bg-white" /> : <span className="w-1 h-1 rounded-full bg-zinc-600" />}</span>)}
    </div>
  );
  return (
    <div className="fixed inset-0 z-[70] bg-black/85 backdrop-blur-sm flex items-stretch justify-center p-0 sm:p-3" onClick={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <style>{`
.ev-scroll::-webkit-scrollbar{height:9px;width:9px}
.ev-scroll::-webkit-scrollbar-track{background:rgba(139,92,246,.12);border-radius:8px}
.ev-scroll::-webkit-scrollbar-thumb{background:linear-gradient(180deg,#8b5cf6,#22d3ee);border-radius:8px;border:2px solid transparent;background-clip:content-box}
.ev-scroll::-webkit-scrollbar-thumb:hover{background:linear-gradient(180deg,#a78bfa,#67e8f9);background-clip:content-box}
.ev-scroll{scrollbar-width:thin;scrollbar-color:#8b5cf6 rgba(139,92,246,.12)}
@keyframes ev-pop{0%{transform:scale(1)}40%{transform:scale(.965)}100%{transform:scale(1)}}
@keyframes ev-ring{0%{opacity:.85;transform:scale(.9)}100%{opacity:0;transform:scale(1.5)}}
.ev-pop{animation:ev-pop .16s ease-out}
.ev-ring{animation:ev-ring .45s ease-out forwards}
`}</style>
      <div role="dialog" aria-modal="true" aria-label="Evaluar lectura rítmica" className="w-full max-w-[1400px] h-full sm:h-auto sm:max-h-[96vh] flex flex-col rounded-none sm:rounded-2xl overflow-hidden border border-zinc-800 shadow-2xl" style={{ background: "linear-gradient(160deg,#0b0714 0%,#120b22 45%,#0a0f1c 100%)" }}>
        <div className="flex flex-wrap items-center gap-2 px-3 sm:px-4 py-2.5 border-b border-zinc-800 bg-gradient-to-r from-emerald-500/10 via-violet-600/10 to-cyan-500/10">
          <span className="shrink-0 w-9 h-9 rounded-xl flex items-center justify-center text-white bg-gradient-to-br from-emerald-500 via-cyan-500 to-violet-600 shadow-[0_0_16px_rgba(16,185,129,.45)]"><TargetIcon size={19} /></span>
          <div className="min-w-0 mr-auto">
            <h2 className="text-base sm:text-lg font-black text-zinc-100 leading-tight">Evaluar lectura rítmica</h2>
            <p className="text-[10px] sm:text-[11px] text-zinc-500 truncate">{phase === "eval" ? (tool === "exec" ? "repitiendo el modelo" : "grabando tus golpes") : phase === "preview" ? "escuchando el modelo" : phase === "calib" ? "calibrando latencia" : "listo"} · tap = referencia de precisión</p>
          </div>
          <div className="flex items-center gap-1 bg-zinc-900/80 border border-zinc-800 rounded-full p-1">
            {([["read", "🎯 Lectura"], ["exec", "🥁 Ejecución"], ["dict", "👂 Dictado"], ["test", "📖 Test"]] as [EvalTool, string][]).map(([k, l]) => (
              <button key={k} onClick={() => { if (!busy) setTool(k); }} disabled={busy} className={`h-8 px-2 sm:px-3 rounded-full text-[11px] font-bold transition touch-manipulation disabled:opacity-40 ${tool === k ? "bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white shadow-[0_0_12px_rgba(139,92,246,.5)]" : "text-zinc-400 hover:text-zinc-100"}`}>{l}</button>
            ))}
          </div>
          <button onClick={() => { const m = !muted; setMuted(m); apiRef.current.toggleMute(); }} title={muted ? "Activar todo el audio" : "Silenciar todo"} className={`h-9 w-9 flex items-center justify-center rounded-full border transition touch-manipulation ${muted ? "bg-rose-500 border-rose-500 text-white" : "bg-zinc-800 border-zinc-700 text-zinc-300 hover:border-cyan-400"}`}><SpeakerIcon muted={muted} size={16} /></button>
          <button onClick={() => setShowHist(v => !v)} title="Historial de sesiones" className={`h-9 px-3 rounded-full text-[11px] font-bold border transition touch-manipulation ${showHist ? "bg-cyan-500 border-cyan-500 text-white" : "bg-zinc-800 border-zinc-700 text-zinc-300 hover:border-cyan-400"}`}>📊 <span className="hidden sm:inline">Historial</span> {hist.length}</button>
          <button onClick={() => { if (!busy) onClose(); }} disabled={busy} className="p-2 rounded-full text-zinc-400 hover:text-white hover:bg-zinc-800 transition touch-manipulation disabled:opacity-30" title="Cerrar (Esc)"><CloseIcon /></button>
        </div>
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
          <div className="lg:w-[290px] shrink-0 border-b lg:border-b-0 lg:border-r border-zinc-800 bg-zinc-950/60 overflow-y-auto ev-scroll max-h-[34vh] lg:max-h-none p-3 space-y-3">
            <div>
              <span className="text-[9px] font-bold uppercase tracking-widest text-zinc-500">Ejercicio</span>
              <div className="mt-1.5 space-y-2">
                <select value={level} onChange={e => { const l = EV_LEVELS.find(x => x.id === Number(e.target.value))!; setLevel(l.id); setBpm(l.bpm); setDensity(l.density); }} disabled={busy} className={selCls}>
                  {EV_LEVELS.map(l => <option key={l.id} value={l.id}>{l.label} — {l.desc}</option>)}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block"><span className="text-[9px] font-bold uppercase text-zinc-500">Compás</span>
                    <select value={`${beats}/${division}`} onChange={e => { const [b, d] = e.target.value.split("/").map(Number); setBeats(b); setDivision(d); }} disabled={busy} className={selCls}>
                      {["4/4", "3/4", "2/4", "6/8"].map(m => <option key={m} value={m}>{m}</option>)}
                    </select></label>
                  <label className="block"><span className="text-[9px] font-bold uppercase text-zinc-500">Compases</span>
                    <select value={measures} onChange={e => setMeasures(Number(e.target.value))} disabled={busy} className={selCls}>{[2, 4, 8].map(n => <option key={n} value={n}>{n}</option>)}</select></label>
                </div>
                <label className="block"><span className="flex justify-between text-[9px] font-bold uppercase text-zinc-500"><span>Tempo</span><span className="font-mono text-cyan-400">{bpm} bpm</span></span>
                  <input type="range" min={50} max={140} value={bpm} disabled={busy} onChange={e => setBpm(Number(e.target.value))} className="w-full accent-cyan-500" /></label>
                <label className="block"><span className="flex justify-between text-[9px] font-bold uppercase text-zinc-500"><span>Densidad</span><span className="font-mono text-fuchsia-400">{density}%</span></span>
                  <input type="range" min={25} max={90} value={density} disabled={busy} onChange={e => setDensity(Number(e.target.value))} className="w-full accent-fuchsia-500" /></label>
                <div className="flex gap-1.5">
                  <button onClick={newSeed} disabled={busy} className="flex-1 h-8 rounded-lg text-[11px] font-bold bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white hover:brightness-110 transition touch-manipulation disabled:opacity-40">🎲 Nuevo</button>
                  <button onClick={useCurrent} disabled={busy} className="flex-1 h-8 rounded-lg text-[11px] font-bold bg-zinc-800 border border-zinc-700 text-zinc-300 hover:border-cyan-400 transition touch-manipulation disabled:opacity-40">Usar actual</button>
                </div>
              </div>
            </div>
            <div>
              <span className="text-[9px] font-bold uppercase tracking-widest text-zinc-500">Captura</span>
              <div className="mt-1.5 flex gap-1.5">
                <button onClick={() => setInput("tap")} className={railBtn(input === "tap")}>⌨️ Tap · referencia</button>
                <button onClick={() => setInput("mic")} className={`${railBtn(input === "mic")} flex items-center gap-1`}><MicIcon size={12} /> Mic</button>
              </div>
              {input === "mic" && (
                <div className="mt-2 space-y-1.5">
                  <div className="flex gap-1.5">
                    <button onClick={() => setMicRoute("phones")} className={railBtn(micRoute === "phones")}>🎧 Audífonos</button>
                    <button onClick={() => setMicRoute("speakers")} className={railBtn(micRoute === "speakers")}>🔊 Altavoces</button>
                  </div>
                  <p className="text-[9px] text-zinc-500 leading-snug">{micRoute === "phones" ? "El metrónomo no llega al micrófono: es la ruta más precisa. Recomendada." : "Cancelación de eco del navegador + filtros contra el clic del metrónomo + guarda espectral. Usa palmas (no golpes graves) y espera a que el eco se estabilice."}</p>
                  <div className="flex items-center gap-2 text-[10px] font-bold">
                    <span className={`w-2 h-2 rounded-full ${micOn ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,.9)]" : "bg-rose-500"}`} />
                    <span className="text-zinc-400">{micOn ? (micMode === "worklet" ? "Worklet · ~3 ms" : "Estándar · ~15 ms") : "Sin señal · reintenta"}</span>
                  </div>
                  <div className="h-2 rounded-full bg-zinc-800 overflow-hidden"><div className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400 transition-[width] duration-75" style={{ width: `${clamp(micLevel * 420, 2, 100)}%` }} /></div>
                  <label className="block"><span className="flex justify-between text-[9px] font-bold uppercase text-zinc-500"><span>Sensibilidad</span><span className="font-mono text-emerald-400">{sens}</span></span>
                    <input type="range" min={10} max={95} value={sens} onChange={e => setSens(Number(e.target.value))} className="w-full accent-emerald-500" /></label>
                  <p className="text-[9px] text-amber-400/90 leading-snug">El micrófono es una aproximación calibrable. Para figuras rápidas, el tap con clic o Espacio sigue siendo la referencia.</p>
                </div>
              )}
              <label className="block mt-2"><span className="text-[9px] font-bold uppercase text-zinc-500">Tolerancia</span>
                <select value={tol} onChange={e => setTol(e.target.value)} className={selCls}>{Object.entries(EV_TOL).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
              <button onClick={startCal} disabled={busy} className="mt-2 w-full h-8 rounded-lg text-[11px] font-bold bg-gradient-to-r from-amber-500/20 to-orange-500/20 border border-amber-400/50 text-amber-300 hover:brightness-110 transition touch-manipulation disabled:opacity-40">🎚 Calibrar · {calKey()} ({offsetMs() > 0 ? "+" : ""}{offsetMs()} ms)</button>
            </div>
            <div>
              <span className="text-[9px] font-bold uppercase tracking-widest text-zinc-500">Sistema de conteo <span className="normal-case text-zinc-600">· tú eliges la guía</span></span>
              <select value={countStyle} onChange={e => { const v = e.target.value as CountStyle; setCountStyle(v); setCond(c => ({ ...c, syllables: v !== "off" })); }} className={`${selCls} mt-1.5`}>
                <option value="syll">Sílabas (1 · te · 2 · te / 1 · y · e · a)</option>
                <option value="num">Solo números de pulso (subdivides tú)</option>
                <option value="off">Sin conteo escrito</option>
              </select>
              <p className="mt-1 text-[9px] text-zinc-500 leading-snug">Ningún sistema se impone: la figura actual se ilumina y tú la llamas en voz alta como prefieras.</p>
            </div>
            {tool === "test" && (
              <div>
                <span className="text-[9px] font-bold uppercase tracking-widest text-zinc-500">Test adaptativo</span>
                <label className="block mt-1.5"><span className="text-[9px] font-bold uppercase text-zinc-500">Preguntas por sesión</span>
                  <select value={nQ} onChange={e => setNQ(Number(e.target.value))} className={selCls}>{[6, 8, 10, 12].map(n => <option key={n} value={n}>{n}</option>)}</select></label>
                <p className="mt-1 text-[9px] text-zinc-500 leading-snug">Banco de ítems por categorías con blueprint según nivel. Tus categorías débiles reciben más peso en la próxima sesión (se guarda entre visitas).</p>
              </div>
            )}
            <div>
              <span className="text-[9px] font-bold uppercase tracking-widest text-zinc-500">Sesión</span>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {tool === "read" && <button onClick={() => setListenModel(v => !v)} className={railBtn(listenModel)}>Escuchar modelo</button>}
                <button onClick={() => { setMetro(v => !v); apiRef.current.setMetronome(!metro); }} className={railBtn(metro)}>Metrónomo</button>
                <button onClick={() => setLiveFb(v => !v)} className={railBtn(liveFb)}>Feedback en vivo</button>
                {tool === "exec" && <button onClick={() => setHideExec(v => !v)} className={railBtn(hideExec)}>Ocultar al repetir</button>}
              </div>
            </div>
            <div>
              <span className="text-[9px] font-bold uppercase tracking-widest text-zinc-500">Condición de lectura <span className="normal-case text-zinc-600">· se guarda</span></span>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {(["colors", "ticks", "zebra", "names"] as const).map(k => (
                  <button key={k} onClick={() => setCond(c => ({ ...c, [k]: !c[k] }))} className={railBtn(cond[k])}>{{ colors: "Colores", ticks: "Pulsos", zebra: "Zebra", names: "Nombres" }[k]}</button>
                ))}
              </div>
              <label className="block mt-2"><span className="flex justify-between text-[9px] font-bold uppercase text-zinc-500"><span>Escala</span><span className="font-mono text-violet-400">{Math.round(cond.scale * 100)}%</span></span>
                <input type="range" min={0.8} max={1.6} step={0.05} value={cond.scale} onChange={e => setCond(c => ({ ...c, scale: Number(e.target.value) }))} className="w-full accent-violet-400" /></label>
              <button onClick={() => { setCond({ ...DEFAULT_VIEW, syllables: countStyle !== "off" }); }} className="mt-1.5 w-full h-8 rounded-lg text-[11px] font-bold bg-zinc-800 border border-zinc-700 text-zinc-400 hover:border-violet-400 transition touch-manipulation">↺ Vista</button>
            </div>
            <div className="flex gap-1.5 pt-1 border-t border-zinc-800">
              <button onClick={() => evDownload("nexus-evaluacion.csv", evCSV(hist))} disabled={!hist.length} className="flex-1 h-8 rounded-lg text-[11px] font-bold bg-zinc-800 border border-zinc-700 text-zinc-300 hover:border-emerald-400 transition touch-manipulation disabled:opacity-40">CSV</button>
              <button onClick={() => evDownload("nexus-evaluacion.json", new Blob([JSON.stringify({ hist, mastery }, null, 2)], { type: "application/json" }))} disabled={!hist.length} className="flex-1 h-8 rounded-lg text-[11px] font-bold bg-zinc-800 border border-zinc-700 text-zinc-300 hover:border-cyan-400 transition touch-manipulation disabled:opacity-40">JSON</button>
              <button onClick={() => { setHist([]); evSaveHist([]); }} disabled={!hist.length} className="flex-1 h-8 rounded-lg text-[11px] font-bold bg-zinc-800 border border-zinc-700 text-rose-400 hover:border-rose-400 transition touch-manipulation disabled:opacity-40">Borrar</button>
            </div>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto ev-scroll p-3 sm:p-4 space-y-3">
            {showHist ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between"><h3 className="text-sm font-black text-zinc-100">Historial · {hist.length} sesiones</h3><button onClick={() => setShowHist(false)} className="h-8 px-3 rounded-lg text-[11px] font-bold bg-zinc-800 border border-zinc-700 text-zinc-300 hover:border-violet-400 touch-manipulation">Volver</button></div>
                {hist.length === 0 && <p className="text-sm text-zinc-500 py-8 text-center">Todavía no hay sesiones. Completa una lectura, una ejecución, un dictado o un test.</p>}
                {hist.map(s => (
                  <div key={s.id} className="flex items-center gap-3 p-3 rounded-xl bg-zinc-900/70 border border-zinc-800">
                    <span className={`w-11 h-11 shrink-0 rounded-xl flex items-center justify-center font-mono font-black text-sm ${s.score >= 85 ? "bg-emerald-500/20 text-emerald-300" : s.score >= 70 ? "bg-cyan-500/20 text-cyan-300" : s.score >= 55 ? "bg-amber-500/20 text-amber-300" : "bg-rose-500/20 text-rose-300"}`}>{s.score}</span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[12px] font-bold text-zinc-200">{{ read: "Lectura", exec: "Ejecución", dict: "Dictado", test: "Test" }[s.tool]} · nivel {s.level} · {s.meter} · {s.bpm} bpm</div>
                      <div className="text-[10px] text-zinc-500 truncate">{new Date(s.at).toLocaleString()} · {s.extra}</div>
                      <div className="flex gap-1 mt-1 flex-wrap">{(["colors", "syllables", "ticks", "zebra", "names"] as const).filter(k => s.cond[k]).map(k => <span key={k} className="px-1.5 py-0.5 rounded text-[8px] font-bold bg-violet-500/15 text-violet-300 border border-violet-500/30">{{ colors: "color", syllables: "sílabas", ticks: "pulsos", zebra: "zebra", names: "nombres" }[k]}</span>)}</div>
                    </div>
                    <button onClick={() => setHist(h => { const n = h.filter(x => x.id !== s.id); evSaveHist(n); return n; })} className="shrink-0 p-2 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition touch-manipulation"><TrashIcon size={14} /></button>
                  </div>
                ))}
              </div>
            ) : !ex ? <div className="py-16 text-center text-zinc-500">Preparando ejercicio…</div> : (
              <>
                <div style={{ fontSize: `${cond.scale * 100}%` }}>
                  <EvStaff ex={ex} cond={cond} report={tool === "read" || tool === "exec" ? report : null} api={api} hidden={!showScore} hiddenTitle={tool === "exec" ? "Ejecución de memoria" : undefined} countMode={countStyle} />
                </div>
                {(tool === "read" || tool === "exec") && showScore && (
                  <>
                    <div className="flex items-center gap-3 px-4 py-2.5 rounded-xl bg-zinc-900/70 border border-zinc-800">
                      <div className={`w-14 h-14 shrink-0 flex items-center justify-center rounded-xl border ${liveCount > 0 ? "bg-cyan-500/15 border-cyan-400/50" : live ? "bg-violet-600/20 border-violet-500/50" : "bg-zinc-950 border-zinc-800"}`}>
                        {liveCount > 0 ? <span className="text-2xl font-black text-cyan-300">{liveCount}</span> : live ? (live.type === "note" ? <FigureIcon figure={live.figure} size={34} color={FIGURE_STYLE[live.figure].bright} dotted={live.dotted} /> : <SilenceIcon figure={live.figure} size={34} color="#a1a1aa" dotted={live.dotted} />) : <span className="text-xl">🎼</span>}
                      </div>
                      <div className="min-w-0">
                        <div className="text-base sm:text-lg font-black text-zinc-100 leading-tight truncate">{liveCount > 0 ? "Conteo de entrada…" : live ? (live.type === "note" ? `${FIGURE_NAMES[live.figure]}${live.dotted ? " con puntillo" : ""}` : `Silencio de ${FIGURE_NAMES[live.figure]}`) : "Las figuras se iluminan al sonar"}</div>
                        <div className="text-[11px] text-zinc-500">{live ? <>{countStyle === "syll" ? <>sílaba <strong className="text-amber-300 font-mono">«{live.syll}»</strong></> : countStyle === "num" ? <>pulso <strong className="text-amber-300 font-mono">{live.beat}</strong></> : "llámala como prefieras"} · compás {live.measure}{live.k > 1 ? ` · ${TUPLET_NAMES[live.k]}` : ""}</> : "Llama cada figura en voz alta mientras avanza la lectura"}</div>
                      </div>
                      <span className="ml-auto shrink-0 text-[9px] font-bold uppercase tracking-wider text-zinc-500">{countStyle === "syll" ? "sílabas" : countStyle === "num" ? "pulsos" : "sin conteo"}</span>
                    </div>
                    <div ref={stripRef} className="flex gap-1.5 overflow-x-auto ev-scroll pb-1.5">
                      {chips.map((c, i) => (
                        <div key={c.idx} ref={el => { chipEls.current[i] = el; }}
                          className={`shrink-0 flex flex-col items-center gap-0.5 px-2 py-1.5 rounded-lg border transition-colors ${i === liveChip ? "bg-violet-600 border-violet-400 text-white shadow-[0_0_14px_rgba(139,92,246,.6)]" : c.type === "note" ? "bg-zinc-900 border-zinc-700 text-zinc-300" : "bg-zinc-950 border-dashed border-zinc-800 text-zinc-500"}`}>
                          <span className="text-[8px] font-bold opacity-70 leading-none">{c.measure}</span>
                          {c.type === "note" ? <FigureIcon figure={c.figure} size={20} color={i === liveChip ? "#fff" : FIGURE_STYLE[c.figure].bright} dotted={c.dotted} /> : <SilenceIcon figure={c.figure} size={20} color={i === liveChip ? "#fff" : "#71717a"} dotted={c.dotted} />}
                          {chipLabel(c) && <span className="text-[9px] font-black font-mono leading-none">{chipLabel(c)}</span>}
                          {cond.names && <span className="text-[7.5px] font-bold uppercase leading-none opacity-70">{FIGURE_NAMES[c.figure].slice(0, 6)}</span>}
                        </div>
                      ))}
                    </div>
                  </>
                )}
                {busy && (
                  <div className={`flex items-center gap-3 px-4 py-3 rounded-xl border ${phase === "eval" ? "bg-emerald-500/10 border-emerald-500/40" : phase === "calib" ? "bg-amber-500/10 border-amber-500/40" : "bg-cyan-500/10 border-cyan-500/40"}`}>
                    <span className={`w-3 h-3 rounded-full animate-pulse ${phase === "eval" ? "bg-emerald-400" : phase === "calib" ? "bg-amber-400" : "bg-cyan-400"}`} />
                    <span className="text-sm font-bold text-zinc-100">{phase === "eval" ? (tool === "exec" ? "¡Repite el patrón de memoria!" : "¡Lee y marca cada golpe!") : phase === "calib" ? "Toca junto al clic, un pulso por beat" : "Escuchando el modelo…"}</span>
                    <span className="ml-auto font-mono text-xs text-zinc-400">{taps} taps · {elapsed.toFixed(1)} s</span>
                    <button onClick={cancel} className="h-8 px-3 rounded-lg text-[11px] font-bold bg-rose-500/20 border border-rose-500/50 text-rose-300 hover:bg-rose-500/30 transition touch-manipulation">Cancelar</button>
                  </div>
                )}
                {liveMsg && phase === "eval" && liveFb && <div className="text-center text-xs font-mono font-bold text-cyan-300">{liveMsg}</div>}
                {calMsg && <div className="px-4 py-3 rounded-xl bg-amber-500/10 border border-amber-400/40 text-sm font-bold text-amber-200">{calMsg}</div>}
                {(tool === "read" || tool === "exec") && (
                  <div className="grid grid-cols-1 md:grid-cols-[1fr_260px] gap-3">
                    <button
                      onPointerDown={e => { e.preventDefault(); registerTap(e.timeStamp || now()); }}
                      disabled={!captureActive}
                      key={flash}
                      className={`ev-pop relative h-[150px] rounded-2xl border-2 font-black text-lg transition touch-manipulation select-none overflow-hidden ${captureActive ? "bg-gradient-to-br from-emerald-500/25 via-cyan-500/20 to-violet-600/25 border-emerald-400/70 text-white shadow-[0_0_40px_rgba(16,185,129,.3)] cursor-pointer" : "bg-zinc-900/70 border-zinc-800 text-zinc-600 cursor-not-allowed"}`}>
                      <span className="relative z-10 flex flex-col items-center gap-1">
                        <span className="text-3xl">🥁</span>
                        <span>{captureActive ? (tool === "exec" ? "REPITE · Espacio / clic / touch" : "TOCA · Espacio / clic / touch") : "El pad se activa al comenzar"}</span>
                        <span className="text-[11px] font-bold opacity-70">{input === "mic" ? (micRoute === "phones" ? "o aplaude · audífonos puestos" : "o aplaude · modo anti-eco") : "clic del mouse = máxima precisión"}</span>
                      </span>
                      {flash > 0 && <span key={`r${flash}`} className="ev-ring absolute inset-0 rounded-2xl border-4 border-emerald-300 pointer-events-none" />}
                    </button>
                    <div className="flex flex-col gap-2">
                      {tool === "read" ? (
                        <>
                          <button onClick={startRead} disabled={busy} className="h-12 rounded-xl text-sm font-black text-white bg-gradient-to-r from-emerald-500 via-cyan-500 to-violet-600 hover:brightness-110 transition shadow-[0_0_24px_rgba(16,185,129,.4)] touch-manipulation disabled:opacity-40">▶ {listenModel ? "Escuchar y leer" : "Comenzar lectura"}</button>
                          <button onClick={preview} disabled={busy} className="h-10 rounded-xl text-xs font-bold bg-zinc-800 border border-zinc-700 text-zinc-300 hover:border-cyan-400 transition touch-manipulation disabled:opacity-40">🔊 Solo escuchar modelo</button>
                          <button onClick={() => { setReport(null); setPhase("idle"); }} disabled={busy || !report} className="h-10 rounded-xl text-xs font-bold bg-zinc-800 border border-zinc-700 text-zinc-300 hover:border-violet-400 transition touch-manipulation disabled:opacity-40">↺ Reintentar mismo ejercicio</button>
                          <div className="text-[10px] text-zinc-500 leading-snug p-2 rounded-lg bg-zinc-900/60 border border-zinc-800">Durante la lectura el patrón <strong className="text-zinc-300">no suena</strong>: solo el conteo y el metrónomo. Así se evalúa lectura, no imitación.</div>
                        </>
                      ) : (
                        <>
                          <button onClick={() => startExec(true)} disabled={busy} className="h-12 rounded-xl text-sm font-black text-white bg-gradient-to-r from-cyan-500 via-violet-600 to-fuchsia-600 hover:brightness-110 transition shadow-[0_0_24px_rgba(34,211,238,.4)] touch-manipulation disabled:opacity-40">▶ Escuchar y repetir</button>
                          <button onClick={() => startExec(false)} disabled={busy} className="h-10 rounded-xl text-xs font-bold bg-zinc-800 border border-zinc-700 text-zinc-300 hover:border-emerald-400 transition touch-manipulation disabled:opacity-40">🥁 Repetir directo · ya lo escuché</button>
                          <button onClick={preview} disabled={busy} className="h-10 rounded-xl text-xs font-bold bg-zinc-800 border border-zinc-700 text-zinc-300 hover:border-cyan-400 transition touch-manipulation disabled:opacity-40">🔊 Solo escuchar modelo {listens > 0 && `· ${listens}`}</button>
                          <div className="text-[10px] text-zinc-500 leading-snug p-2 rounded-lg bg-zinc-900/60 border border-zinc-800">El modelo suena completo; después <strong className="text-zinc-300">se silencia</strong> y tú lo repites con el mismo tempo y conteo. El informe mide <strong className="text-zinc-300">qué tan parecido</strong> lo hiciste.</div>
                        </>
                      )}
                    </div>
                  </div>
                )}
                {(tool === "read" || tool === "exec") && report && (
                  <div className="space-y-3">
                    {tool === "exec" && <h3 className="text-sm font-black text-zinc-100">Comparación con el modelo · <span className="text-cyan-300">{simLabel(report.score)}</span></h3>}
                    <div className="flex flex-col sm:flex-row items-center gap-4 p-4 rounded-2xl bg-zinc-900/70 border border-zinc-800">
                      <svg viewBox="0 0 120 120" className="w-[130px] shrink-0">
                        <defs><linearGradient id="evDial" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor="#34d399" /><stop offset="55%" stopColor="#22d3ee" /><stop offset="100%" stopColor="#a78bfa" /></linearGradient></defs>
                        <circle cx="60" cy="60" r="50" fill="none" stroke="#27272a" strokeWidth="11" />
                        <circle cx="60" cy="60" r="50" fill="none" stroke="url(#evDial)" strokeWidth="11" strokeLinecap="round" strokeDasharray={`${Math.PI * 100}`} strokeDashoffset={Math.PI * 100 * (1 - report.score / 100)} transform="rotate(-90 60 60)" style={{ transition: "stroke-dashoffset .7s cubic-bezier(.2,.9,.3,1)" }} />
                        <text x="60" y="58" textAnchor="middle" fontSize="30" fontWeight="900" fill="#fafafa">{report.score}</text>
                        <text x="60" y="76" textAnchor="middle" fontSize="10" fontWeight="800" fill="#a1a1aa">{tool === "exec" ? simLabel(report.score) : `${report.letter} · ${report.grade}`}</text>
                      </svg>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 flex-1 w-full">
                        {[
                          { k: "Precisión", v: `${fmtMs(report.avgAbs)} ms`, c: "text-cyan-300" },
                          { k: "Cobertura", v: `${Math.round(report.coverage * 100)}%`, c: "text-emerald-300" },
                          { k: "Limpieza", v: `${Math.round(report.clean * 100)}%`, c: "text-violet-300" },
                          { k: "Sesgo", v: `${report.bias > 0 ? "+" : ""}${fmtMs(report.bias)} ms`, c: "text-amber-300" },
                          { k: "Estabilidad σ", v: `${fmtMs(report.stability)} ms`, c: "text-fuchsia-300" },
                          { k: "Deriva", v: `${report.drift > 0 ? "+" : ""}${report.drift.toFixed(1)} ms/10s`, c: "text-orange-300" },
                          { k: "Racha", v: `${report.streak}`, c: "text-emerald-300" },
                          { k: tool === "exec" ? "Parecido interno" : "Precisión interna", v: `${report.internal}`, c: "text-cyan-300" },
                        ].map(x => (
                          <div key={x.k} className="p-2 rounded-lg bg-zinc-950/70 border border-zinc-800">
                            <div className="text-[8px] font-bold uppercase tracking-wider text-zinc-500">{x.k}</div>
                            <div className={`font-mono text-sm font-black ${x.c}`}>{x.v}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                    {tool === "exec" && ex.total > 0 && (
                      <div className="p-3 rounded-xl bg-zinc-900/70 border border-zinc-800">
                        <div className="flex items-center justify-between mb-1"><h4 className="text-[11px] font-bold uppercase text-zinc-400">Modelo vs. tu repetición</h4><span className="text-[9px] text-zinc-500">violeta = modelo · colores = tu golpe · ✕ = de más</span></div>
                        <svg viewBox="0 0 600 92" className="w-full h-[92px]">
                          <text x="8" y="28" fontSize="10" fontWeight="800" fill="#a78bfa">Modelo</text>
                          <line x1="70" y1="25" x2="590" y2="25" stroke="#3f3f46" strokeWidth="1" />
                          <text x="8" y="70" fontSize="10" fontWeight="800" fill="#67e8f9">Tú</text>
                          <line x1="70" y1="67" x2="590" y2="67" stroke="#3f3f46" strokeWidth="1" />
                          {report.hits.map((h, i) => {
                            const mx = 70 + (h.t / ex.total) * 520;
                            const ox = h.obs !== null ? 70 + (h.obs / ex.total) * 520 : null;
                            return (<g key={i}>
                              <circle cx={mx} cy={25} r={4} fill="#a78bfa" />
                              {ox !== null ? (<><line x1={mx} y1={29} x2={ox} y2={63} stroke="#52525b" strokeWidth="1" opacity="0.5" /><circle cx={ox} cy={67} r={4} fill={EV_VERDICT[h.v].c} /></>) : <text x={mx} y={71} textAnchor="middle" fontSize="10" fontWeight="800" fill="#f43f5e">✕</text>}
                            </g>);
                          })}
                          {report.extras.map((t, i) => { const x = clamp(70 + (t / ex.total) * 520, 70, 590); return <text key={`e${i}`} x={x} y={84} textAnchor="middle" fontSize="9" fontWeight="800" fill="#fb7185">✕</text>; })}
                        </svg>
                      </div>
                    )}
                    <div className="p-3 rounded-xl bg-zinc-900/70 border border-zinc-800">
                      <div className="flex items-center justify-between mb-1"><h4 className="text-[11px] font-bold uppercase text-zinc-400">Error por golpe · ms</h4><span className="text-[9px] text-zinc-500">banda = tolerancia · línea = pulso exacto</span></div>
                      <svg viewBox="0 0 600 130" className="w-full h-[130px]">
                        <rect x="0" y="45" width="600" height="40" fill="#22d3ee" opacity="0.08" />
                        <line x1="0" y1="65" x2="600" y2="65" stroke="#52525b" strokeWidth="1" strokeDasharray="4 4" />
                        {report.hits.map((h, i) => {
                          const x = report.nExp > 1 ? (i / (report.nExp - 1)) * 580 + 10 : 300;
                          if (h.err === null) return <g key={i}><line x1={x - 4} y1={116} x2={x + 4} y2={124} stroke="#f43f5e" strokeWidth="2" /><line x1={x + 4} y1={116} x2={x - 4} y2={124} stroke="#f43f5e" strokeWidth="2" /></g>;
                          const y = clamp(65 - (h.err / h.tau) * 38, 6, 124);
                          return <circle key={i} cx={x} cy={y} r="4.5" fill={EV_VERDICT[h.v].c} opacity="0.9"><title>{`${h.syll} · ${h.err > 0 ? "+" : ""}${Math.round(h.err * 1000)} ms`}</title></circle>;
                        })}
                        {report.extras.map((t, i) => { const x = clamp((t / Math.max(0.1, ex.total)) * 580 + 10, 4, 596); return <g key={`e${i}`} opacity="0.8"><line x1={x - 3} y1={4} x2={x + 3} y2={10} stroke="#fb7185" strokeWidth="1.6" /><line x1={x + 3} y1={4} x2={x - 3} y2={10} stroke="#fb7185" strokeWidth="1.6" /></g>; })}
                      </svg>
                      <div className="flex flex-wrap gap-1.5 mt-1">
                        {Object.entries(EV_VERDICT).map(([k, v]) => <span key={k} className="flex items-center gap-1 text-[9px] font-bold text-zinc-400"><span className="w-2 h-2 rounded-full" style={{ background: v.c }} />{v.label}</span>)}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {[["Por sílaba de conteo", report.bySyll], ["Por figura", report.byFig]].map(([title, rows]) => (
                        <div key={title as string} className="p-3 rounded-xl bg-zinc-900/70 border border-zinc-800">
                          <h4 className="text-[11px] font-bold uppercase text-zinc-400 mb-2">{title as string}</h4>
                          <div className="space-y-1.5">
                            {(rows as { k: string; n: number; ms: number }[]).slice(0, 6).map(r => (
                              <div key={r.k} className="flex items-center gap-2">
                                <span className="w-14 shrink-0 text-[11px] font-black text-zinc-300 truncate">{r.k}</span>
                                <div className="flex-1 h-2.5 rounded-full bg-zinc-800 overflow-hidden"><div className="h-full rounded-full" style={{ width: `${clamp((r.ms / 160) * 100, 4, 100)}%`, background: r.ms < 40 ? "#34d399" : r.ms < 80 ? "#fbbf24" : "#fb7185" }} /></div>
                                <span className="w-16 shrink-0 text-right font-mono text-[10px] font-bold text-zinc-400">{fmtMs(r.ms)} ms</span>
                              </div>
                            ))}
                            {!(rows as any[]).length && <p className="text-[11px] text-zinc-500">Sin golpes emparejados.</p>}
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="p-3 rounded-xl bg-gradient-to-br from-violet-600/10 to-cyan-500/10 border border-violet-500/30">
                      <h4 className="text-[11px] font-bold uppercase text-violet-300 mb-1.5">Para mejorar</h4>
                      <ul className="space-y-1">{report.tips.map((t, i) => <li key={i} className="flex gap-2 text-[12px] text-zinc-300"><span className="text-cyan-400 font-bold">→</span>{t}</li>)}</ul>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button onClick={() => { setReport(null); setPhase("idle"); }} className="h-10 px-4 rounded-xl text-xs font-bold bg-zinc-800 border border-zinc-700 text-zinc-200 hover:border-violet-400 transition touch-manipulation">↺ {tool === "exec" ? "Repetir otra vez" : "Reintentar"}</button>
                      {tool === "exec" && <button onClick={preview} disabled={busy} className="h-10 px-4 rounded-xl text-xs font-bold bg-zinc-800 border border-zinc-700 text-zinc-200 hover:border-cyan-400 transition touch-manipulation disabled:opacity-40">🔊 Oír el modelo</button>}
                      <button onClick={newSeed} className="h-10 px-4 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:brightness-110 transition touch-manipulation">🎲 Nuevo ejercicio</button>
                      {report.score >= 85 && level < 4 && <button onClick={() => { const l = EV_LEVELS[level]; setLevel(l.id); setBpm(l.bpm); setDensity(l.density); setReport(null); }} className="h-10 px-4 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-emerald-500 to-cyan-500 hover:brightness-110 transition touch-manipulation">⬆ Subir a nivel {level + 1}</button>}
                    </div>
                  </div>
                )}
                {tool === "dict" && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <button onClick={preview} disabled={busy} className="h-11 px-5 rounded-xl text-sm font-black text-white bg-gradient-to-r from-cyan-500 to-violet-600 hover:brightness-110 transition shadow-[0_0_20px_rgba(34,211,238,.35)] touch-manipulation disabled:opacity-40">🔊 Escuchar patrón {listens > 0 && `· ${listens}`}</button>
                      <button onClick={checkDict} disabled={busy} className="h-11 px-5 rounded-xl text-sm font-black text-white bg-gradient-to-r from-emerald-500 to-teal-500 hover:brightness-110 transition touch-manipulation disabled:opacity-40">✓ Comprobar</button>
                      <button onClick={() => { setDictAns(new Array(ex.sm.totalSteps).fill(0)); setDictRep(null); setReveal(false); }} className="h-11 px-4 rounded-xl text-xs font-bold bg-zinc-800 border border-zinc-700 text-zinc-300 hover:border-rose-400 transition touch-manipulation">Limpiar</button>
                      <button onClick={() => setReveal(v => !v)} className="h-11 px-4 rounded-xl text-xs font-bold bg-zinc-800 border border-zinc-700 text-zinc-300 hover:border-amber-400 transition touch-manipulation">{reveal ? "Ocultar respuesta" : "Ver respuesta"}</button>
                    </div>
                    <div className="overflow-x-auto ev-scroll p-3 rounded-xl bg-zinc-900/70 border border-zinc-800">
                      <div className="flex gap-3 min-w-max">
                        {ex.sm.segs.map(seg => (
                          <div key={seg.idx} className="shrink-0">
                            <div className="text-[9px] font-bold uppercase text-zinc-500 mb-1">Compás {seg.idx + 1}</div>
                            <div className="flex">
                              {Array.from({ length: seg.steps }, (_, i) => {
                                const g = seg.start + i; const on = dictAns[g] ? 1 : 0;
                                const st = dictRep?.cells[g];
                                const bg = st === "hit" ? "bg-emerald-500/30 border-emerald-400" : st === "miss" ? "bg-rose-500/25 border-rose-400" : st === "extra" ? "bg-amber-500/25 border-amber-400" : on ? "bg-violet-600 border-violet-500" : "bg-zinc-800 border-zinc-700 hover:border-violet-400";
                                const beatStart = i % seg.meter.beatSteps === 0;
                                return (
                                  <button key={g} onClick={() => setDictAns(a => { const n = [...a]; n[g] = n[g] ? 0 : 1; return n; })}
                                    className={`w-9 h-12 border-2 ${beatStart ? "border-l-4 border-l-zinc-500" : ""} ${bg} transition touch-manipulation flex flex-col items-center justify-center gap-0.5`}
                                    title={`Paso ${g + 1} · ${ex.sylls[g]}`}>
                                    {countStyle === "syll" && <span className="text-[8px] font-bold text-zinc-400">{ex.sylls[g]}</span>}
                                    {on ? <span className="w-3 h-3 rounded-full bg-white" /> : <span className="w-1 h-1 rounded-full bg-zinc-600" />}
                                    {st === "miss" && <span className="text-[8px] font-black text-rose-300">falta</span>}
                                    {st === "extra" && <span className="text-[8px] font-black text-amber-300">sobra</span>}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                    {dictRep && (
                      <div className="flex flex-wrap items-center gap-3 p-4 rounded-xl bg-zinc-900/70 border border-zinc-800">
                        <span className={`w-14 h-14 rounded-2xl flex items-center justify-center font-mono font-black text-lg ${dictRep.score >= 85 ? "bg-emerald-500/20 text-emerald-300" : dictRep.score >= 60 ? "bg-amber-500/20 text-amber-300" : "bg-rose-500/20 text-rose-300"}`}>{dictRep.score}</span>
                        <div className="text-sm text-zinc-300"><strong className="text-emerald-300">{dictRep.correct}</strong> de {dictRep.nT} golpes correctos · <strong className="text-rose-300">{dictRep.missed}</strong> omitidos · <strong className="text-amber-300">{dictRep.extra}</strong> de más · {listens} escuchas</div>
                        <button onClick={newSeed} className="ml-auto h-10 px-4 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:brightness-110 transition touch-manipulation">🎲 Otro dictado</button>
                      </div>
                    )}
                  </div>
                )}
                {tool === "test" && qs.length > 0 && (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2">
                      {qs.map((_, i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${qAns[i] === null ? (i === qi ? "bg-violet-500" : "bg-zinc-800") : qAns[i] === qs[i].answer ? "bg-emerald-500" : "bg-rose-500"}`} />)}
                      <span className="text-[11px] font-mono font-bold text-zinc-400">{qi + 1}/{qs.length}</span>
                    </div>
                    {!qDone ? (
                      <div className="p-4 rounded-2xl bg-zinc-900/70 border border-zinc-800 space-y-3">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider border" style={{ color: EV_CAT_COLOR[qs[qi].cat], borderColor: `${EV_CAT_COLOR[qs[qi].cat]}66`, background: `${EV_CAT_COLOR[qs[qi].cat]}1a` }}>{EV_CAT_LABEL[qs[qi].cat]}</span>
                          <span className="text-[9px] font-bold text-zinc-500">dificultad {"●".repeat(qs[qi].diff)}{"○".repeat(3 - qs[qi].diff)}</span>
                        </div>
                        <h3 className="text-base font-black text-zinc-100">{qs[qi].prompt}</h3>
                        {qs[qi].fig && <div className="flex justify-center py-2">{qs[qi].rest ? <SilenceIcon figure={qs[qi].fig!} size={64} color="#e4e4e7" dotted={qs[qi].dotted} /> : <FigureIcon figure={qs[qi].fig!} size={64} color="#e4e4e7" dotted={qs[qi].dotted} />}</div>}
                        {qs[qi].steps && renderGrid(qs[qi].steps!, ex.sm.segs[0]?.meter.beatSteps ?? 4, "s")}
                        {qs[qi].grids && (
                          <div className="space-y-2">
                            {qs[qi].grids!.map((g, gi) => (
                              <div key={gi} className="p-2 rounded-lg bg-zinc-950/60 border border-zinc-800">
                                <div className="text-[9px] font-bold uppercase text-zinc-500 mb-0.5">{g.label}</div>
                                {renderGrid(g.steps, g.bs, `g${gi}`)}
                              </div>
                            ))}
                          </div>
                        )}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {qs[qi].options.map((o, i) => {
                            const chosen = qAns[qi]; const right = qs[qi].answer;
                            const cls = chosen === null ? "bg-zinc-800 border-zinc-700 text-zinc-200 hover:border-violet-400" : i === right ? "bg-emerald-500/25 border-emerald-400 text-emerald-200" : i === chosen ? "bg-rose-500/25 border-rose-400 text-rose-200" : "bg-zinc-800 border-zinc-700 text-zinc-500";
                            return <button key={i} onClick={() => answerQ(i)} disabled={chosen !== null} className={`min-h-12 px-4 py-2 rounded-xl border-2 text-sm font-bold text-left transition touch-manipulation ${cls}`}>{o}{chosen !== null && i === right && " ✓"}{chosen === i && i !== right && " ✕"}</button>;
                          })}
                        </div>
                        {qAns[qi] !== null && (
                          <div className="flex items-center gap-3">
                            <p className="flex-1 text-[12px] text-zinc-400">{qs[qi].explain}</p>
                            <button onClick={() => setQi(i => Math.min(qs.length - 1, i + 1))} className="h-10 px-5 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:brightness-110 transition touch-manipulation">{qi === qs.length - 1 ? "Ver resultado" : "Siguiente →"}</button>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="p-5 rounded-2xl bg-zinc-900/70 border border-zinc-800 space-y-4">
                        <div className="text-center space-y-1">
                          <div className={`text-5xl font-black ${testScore >= 85 ? "text-emerald-300" : testScore >= 60 ? "text-amber-300" : "text-rose-300"}`}>{testScore}</div>
                          <p className="text-sm text-zinc-300">{qAns.filter((a, k) => a === qs[k].answer).length} de {qs.length} correctas · {testScore >= 85 ? "Lectura teórica sólida." : testScore >= 60 ? "Vas bien: el próximo test reforzará tus categorías débiles." : "El próximo test se concentrará en lo que más te costó."}</p>
                        </div>
                        <div className="space-y-2">
                          <h4 className="text-[11px] font-bold uppercase text-zinc-400">Esta sesión por categoría</h4>
                          {sessionCats.map(c => (
                            <div key={c.cat} className="flex items-center gap-2">
                              <span className="w-40 shrink-0 text-[11px] font-bold truncate" style={{ color: EV_CAT_COLOR[c.cat] }}>{EV_CAT_LABEL[c.cat]}</span>
                              <div className="flex-1 h-2.5 rounded-full bg-zinc-800 overflow-hidden"><div className="h-full rounded-full" style={{ width: `${(c.ok / c.n) * 100}%`, background: EV_CAT_COLOR[c.cat] }} /></div>
                              <span className="w-12 shrink-0 text-right font-mono text-[10px] font-bold text-zinc-400">{c.ok}/{c.n}</span>
                            </div>
                          ))}
                        </div>
                        <div className="space-y-2 pt-2 border-t border-zinc-800">
                          <h4 className="text-[11px] font-bold uppercase text-zinc-400">Dominio acumulado <span className="normal-case font-semibold text-zinc-600">· guía el próximo test</span></h4>
                          {EV_CATS.filter(c => mastery[c]?.n).map(c => (
                            <div key={c} className="flex items-center gap-2">
                              <span className="w-40 shrink-0 text-[11px] font-bold truncate text-zinc-400">{EV_CAT_LABEL[c]}</span>
                              <div className="flex-1 h-2 rounded-full bg-zinc-800 overflow-hidden"><div className="h-full rounded-full opacity-70" style={{ width: `${(mastery[c].ok / mastery[c].n) * 100}%`, background: EV_CAT_COLOR[c] }} /></div>
                              <span className="w-16 shrink-0 text-right font-mono text-[10px] font-bold text-zinc-500">{Math.round((mastery[c].ok / mastery[c].n) * 100)}% · {mastery[c].n}</span>
                            </div>
                          ))}
                        </div>
                        <div className="flex justify-center gap-2 flex-wrap">
                          <button onClick={() => { const items = buildEvTest(ex, evSeed(), level, nQ, masteryRef.current); setQs(items); setQi(0); setQAns(new Array(items.length).fill(null)); }} className="h-10 px-5 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:brightness-110 transition touch-manipulation">Otro test adaptativo</button>
                          <button onClick={() => { setMastery({}); evSaveMastery({}); }} className="h-10 px-4 rounded-xl text-xs font-bold bg-zinc-800 border border-zinc-700 text-zinc-400 hover:border-rose-400 transition touch-manipulation">Reiniciar dominio</button>
                          <button onClick={() => setTool("read")} className="h-10 px-5 rounded-xl text-xs font-bold bg-zinc-800 border border-zinc-700 text-zinc-200 hover:border-emerald-400 transition touch-manipulation">Ir a lectura 🎯</button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// COMPONENTE PRINCIPAL
// ═══════════════════════════════════════════════════════════════════════════
interface Toast { msg: string; action?: { label: string; fn: () => void } }
interface HistoryEntry { tracks: Track[]; baseFigure: Figure; timeSig: { beats: number; division: number }; measures: number; tuplet: number; swing: number; swingLevel: SwingLevel; form: Form; sig: string }
interface PrevSeg { start: number; steps: number; beatSteps: number; groups: number }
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
const [measures, setMeasures] = useState(4);
const [isPlaying, setIsPlaying] = useState(false);
const [showCreate, setShowCreate] = useState(false);
const [showHelp, setShowHelp] = useState(false);
const [showFullScore, setShowFullScore] = useState(false);
const [showPerf, setShowPerf] = useState(false);
const [showEval, setShowEval] = useState(false);
const [quality, setQuality] = useState<Quality>("balanced");
const [lite, setLite] = useState(false);
const [autoTune, setAutoTune] = useState(true);
const [exporting, setExporting] = useState<ExportScope | null>(null);
const [toast, setToast] = useState<Toast | null>(null);
const [countIn, setCountIn] = useState(true);
const [masterMute, setMasterMute] = useState(false);
const [metronomeOn, setMetronomeOn] = useState(false);
const [metroVolume, setMetroVolume] = useState(-6);
const [syncMs, setSyncMs] = useState(0);
const [loopEnabled, setLoopEnabled] = useState(false);
const [loopStart, setLoopStart] = useState(1);
const [loopEnd, setLoopEnd] = useState(4);
const [focusedTrackId, setFocusedTrackId] = useState<string | null>(null);
const [canUndo, setCanUndo] = useState(false);
const [view, setView] = useState<ReadingView>(DEFAULT_VIEW);
const [figureFocus, setFigureFocus] = useState<Figure | null>(null);
const [dyn, setDyn] = useState<Dynamics>(DEFAULT_DYN);
const [brush, setBrush] = useState<StepValue>(1);
const [artBrush, setArtBrush] = useState<Articulation>(0);
const [velLane, setVelLane] = useState(true);
const [form, setForm] = useState<Form>(DEFAULT_FORM);
const [selectedMeasure, setSelectedMeasure] = useState(0);
const [createSettings, setCreateSettings] = useState<RandomSettings>(DEFAULT_SETTINGS);
const [tracks, setTracks] = useState<Track[]>(() => [
seedTrack("1", "kick", -2, 64, [[0, 2], [8, 1], [16, 2], [24, 1], [32, 2], [40, 1], [48, 2], [56, 1]]),
seedTrack("2", "snare", -3, 64, [[4, 1], [12, 2], [20, 1], [28, 1], [14, 3], [30, 3], [36, 1], [44, 2], [52, 1], [60, 1], [46, 3], [62, 3]]),
seedTrack("3", "hihat-closed", -5, 64, Array.from({ length: 32 }, (_, k) => [k * 2, k % 8 === 0 ? 2 : k % 4 === 1 ? 3 : 1] as [number, StepValue]), [[2, 1], [10, 1], [18, 1], [26, 1]], "Hi-Hat"),
]);
const tracksRef = useRef<Track[]>(tracks);
const isPlayingRef = useRef(false);
const metronomeRef = useRef(metronomeOn);
const metroVolRef = useRef(metroVolume);
const qualityRef = useRef(quality); qualityRef.current = quality;
const liteRef = useRef(lite); liteRef.current = lite;
const autoTuneRef = useRef(autoTune); autoTuneRef.current = autoTune;
const dynRef = useRef(dyn); dynRef.current = dyn;
const brushRef = useRef(brush); brushRef.current = brush;
const artBrushRef = useRef(artBrush); artBrushRef.current = artBrush;
const loopAnchorRef = useRef<number | null>(null);
const synthsRef = useRef<Map<string, { type: InstrumentType; synth: any; vol: number }>>(new Map());
const metroSynthRef = useRef<any>(null);
const historyRef = useRef<HistoryEntry[]>([]);
const paintCacheRef = useRef(new Map<string, (i: number, shift: boolean, alt: boolean) => void>());
const cycleCacheRef = useRef(new Map<string, (i: number) => void>());
const editCacheRef = useRef(new Map<string, (el: NotationElement, stepIdx?: number, shift?: boolean) => void>());
const gridStatsRef = useRef({ visibleSteps: 64 });
const evalSnapRef = useRef<any>(null);
const viewRef = useRef(view); viewRef.current = view;
const binEffIdx = Math.max(FIGURE_ORDER.indexOf(baseFigure), Math.round(Math.log2(timeSig.division)));
const meter = useMemo(() => makeMeter(timeSig.beats, timeSig.division, binEffIdx, tuplet), [timeSig.beats, timeSig.division, binEffIdx, tuplet]);
const effIdx = meter.effIdx;
const effFigure = FIGURE_ORDER[effIdx];
const sm = useMemo(() => buildSegMap(form, measures, timeSig.beats, timeSig.division, binEffIdx, tuplet, bpm), [form, measures, timeSig.beats, timeSig.division, binEffIdx, tuplet, bpm]);
const totalSteps = sm.totalSteps;
const totalStepsRef = useRef(totalSteps);
const smRef = useRef(sm); smRef.current = sm;
const measuresRef = useRef(measures); measuresRef.current = measures;
const formRef = useRef(form); formRef.current = form;
const timeMap = useMemo(() => buildTimeMap(sm, form.fermatas, swing, swingLevel), [sm, form.fermatas, swing, swingLevel]);
const timeMapRef = useRef(timeMap); timeMapRef.current = timeMap;
const formActive = useMemo(() => sm.segs.some(s => s.repeatStart || s.repeatEnd || s.ending), [sm]);
const playInfo = useMemo(() => {
if (loopEnabled) {
const a = clamp(loopStart - 1, 0, sm.segs.length - 1);
const b = clamp(loopEnd - 1, a, sm.segs.length - 1);
const occ: number[] = []; const passes: number[] = [];
for (let i = a; i <= b; i++) { occ.push(i); passes.push(1); }
return { play: buildPlayMap(sm, timeMap, occ, passes), loop: true };
}
const { occ, passes } = buildPlayOrder(sm.segs);
return { play: buildPlayMap(sm, timeMap, occ, passes), loop: false };
}, [sm, timeMap, loopEnabled, loopStart, loopEnd]);
const play = playInfo.play;
const playRef = useRef(play); playRef.current = play;
const offsetTicks = useMemo(() => {
if (!countIn) return 0;
const m = sm.segs[0]?.meter ?? meter;
return Math.round(m.beatQuarters * m.groups * timeMap.ppq);
}, [countIn, sm, meter, timeMap.ppq]);
const offsetRef = useRef(offsetTicks); offsetRef.current = offsetTicks;
const deferredTracks = useDeferredValue(tracks);
const notations = useMemo(() => deferredTracks.map(t => engine.get(t, sm, form.fermatas)), [deferredTracks, sm, form.fermatas, engine]);
const notationIdx = useMemo(() => notations.map(n => {
const arr = new Int32Array(Math.max(1, totalSteps)).fill(-1);
n.forEach((el, i) => { for (let s = el.startStep; s < el.endStep && s < totalSteps; s++) arr[s] = i; });
return arr;
}), [notations, totalSteps]);
const hitCounts = useMemo(() => tracks.map(t => t.steps.reduce<number>((a, b) => a + (b ? 1 : 0), 0)), [tracks]);
const avgNotation = useMemo(() => (notations.length ? notations.reduce((a, n) => a + n.length, 0) / notations.length : 0), [notations]);
const figureCounts = useMemo(() => {
const c = { whole: 0, half: 0, quarter: 0, eighth: 0, sixteenth: 0, thirtysecond: 0, sixtyfourth: 0 } as Record<Figure, number>;
notations.forEach(n => n.forEach(e => { if (e.type === "note") c[e.figure]++; }));
return c;
}, [notations]);
const dynCounts = useMemo<DynCounts>(() => {
let accent = 0, ghost = 0, staccato = 0, tenuto = 0;
tracks.forEach(t => { for (let i = 0; i < t.steps.length; i++) { const lv = t.steps[i]; if (lv === 2) accent++; else if (lv === 3) ghost++; if (lv) { const a = t.arts?.[i] ?? 0; if (a === 1) staccato++; else if (a === 2) tenuto++; } } });
return { accent, ghost, staccato, tenuto };
}, [tracks]);
const formCounts = useMemo<FormCounts>(() => {
let meterC = 0, tempo = 0, repeats = 0, voltas = 0;
Object.values(form.mods).forEach(m => {
if (m.beats || m.division) meterC++;
if (m.tempo) tempo++;
if (m.repeatStart || m.repeatEnd) repeats++;
if (m.ending) voltas++;
});
return { meter: meterC, tempo, fermata: Object.keys(form.fermatas).length, repeats, voltas };
}, [form]);
const anySolo = tracks.some(t => t.solo);
const stepsPerSecond = (bpm / 60) / meter.stepQuarters;
const reducedFx = lite || quality === "light";
const patchView = useCallback((p: Partial<ReadingView>) => setView(v => ({ ...v, ...p })), []);
const resetView = useCallback(() => { setView(DEFAULT_VIEW); setFigureFocus(null); }, []);
const patchDyn = useCallback((p: Partial<Dynamics>) => setDyn(d => ({ ...d, ...p })), []);
const resetDyn = useCallback(() => { setDyn(DEFAULT_DYN); setBrush(1); setArtBrush(0); }, []);
const getRawAudioContext = useCallback((): AudioContext | null => {
try { return ((Tone.getContext() as unknown as { rawContext?: AudioContext }).rawContext as AudioContext) ?? null; } catch { return null; }
}, []);
const perf = useNexusPerf({
active: showPerf, playing: isPlaying, trackCount: tracks.length,
visibleSteps: gridStatsRef.current.visibleSteps, notationPerTrack: avgNotation,
scoreOpen: showFullScore || !!focusedTrackId, lite, velLane, getAudioContext: getRawAudioContext,
});
const maxTracks = perf.capacity.maxTracks;
const freeSlots = Math.max(0, maxTracks - tracks.length);
const pushCommitRef = useRef(perf.pushCommit); pushCommitRef.current = perf.pushCommit;
const pushDeltaRef = useRef(perf.pushFrameDelta); pushDeltaRef.current = perf.pushFrameDelta;
const perfActiveRef = useRef(showPerf); perfActiveRef.current = showPerf;
useLayoutEffect(() => { if (perfActiveRef.current) pushCommitRef.current(now() - renderStartRef.current); });
useLayoutEffect(() => {
renderer.cfg = { sm, play, offsetTicks, loop: playInfo.loop, ids: deferredTracks.map(t => t.id), notations, notationIdx, lite, reducedFx };
}, [renderer, sm, play, playInfo.loop, offsetTicks, deferredTracks, notations, notationIdx, lite, reducedFx]);
useEffect(() => {
renderer.perfActive = showPerf;
renderer.onPerfFrame = showPerf ? (dt: number) => pushDeltaRef.current(dt) : null;
}, [renderer, showPerf]);
useEffect(() => { renderer.syncMs = syncMs; }, [renderer, syncMs]);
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
useEffect(() => { try { Tone.Draw.expiration = 0.12; Tone.Draw.anticipation = 0.008; } catch {} }, []);
useEffect(() => {
if (!perf.ready) return;
if (perf.signals?.reducedMotion) setQuality("light");
try { Tone.getContext().lookAhead = perf.tier === "low" ? 0.22 : perf.tier === "mid" ? 0.16 : 0.12; } catch {}
}, [perf.ready, perf.tier, perf.signals?.reducedMotion]);
// ── Ajustes de Crear patrón: se cargan una vez y se guardan solos ──
useEffect(() => {
try {
const raw = window.localStorage.getItem(SETTINGS_KEY);
if (!raw) return;
const parsed = JSON.parse(raw);
if (parsed && typeof parsed === "object") {
setCreateSettings(s => ({
...s, ...parsed,
activeInstruments: Array.isArray(parsed.activeInstruments) && parsed.activeInstruments.length
? parsed.activeInstruments.filter((x: string) => x in INSTRUMENTS)
: s.activeInstruments,
}));
}
} catch {}
}, []);
useEffect(() => {
try { window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(createSettings)); } catch {}
}, [createSettings]);
const resetCreateSettings = useCallback(() => {
setCreateSettings({ ...DEFAULT_SETTINGS, activeInstruments: Array.from(new Set(tracksRef.current.map(t => t.type))) });
setToast({ msg: "Ajustes de Crear patrón restaurados" });
}, []);
const toggleLite = useCallback(() => { setLite(v => !v); }, []);
const setLiteValue = useCallback((v: boolean) => { setLite(v); }, []);
useEffect(() => {
if (!focusedTrackId && !showCreate && !showHelp && !showFullScore && !showPerf && !showEval) return;
const handleKeyDown = (e: KeyboardEvent) => { if (e.key === "Escape") { setShowCreate(false); setShowHelp(false); setShowFullScore(false); setShowPerf(false); setShowEval(false); setFocusedTrackId(null); } };
window.addEventListener("keydown", handleKeyDown);
const prevOverflow = document.body.style.overflow;
document.body.style.overflow = "hidden";
return () => { window.removeEventListener("keydown", handleKeyDown); document.body.style.overflow = prevOverflow; };
}, [focusedTrackId, showCreate, showHelp, showFullScore, showPerf, showEval]);
useEffect(() => {
const h = (e: KeyboardEvent) => {
const tag = (e.target as HTMLElement | null)?.tagName;
if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA" || e.ctrlKey || e.metaKey || e.altKey) return;
if (e.key === "1") setBrush(1);
else if (e.key === "2") setBrush(2);
else if (e.key === "3") setBrush(3);
else if (e.key === "0") setBrush(0);
};
window.addEventListener("keydown", h);
return () => window.removeEventListener("keydown", h);
}, []);
useEffect(() => { setSelectedMeasure(m => clamp(m, 0, Math.max(0, measures - 1))); }, [measures]);
const prevSegsRef = useRef<PrevSeg[]>(sm.segs.map(s => ({ start: s.start, steps: s.steps, beatSteps: s.meter.beatSteps, groups: s.meter.groups })));
const sigRef = useRef(segSignature(sm));
const pushHistory = useCallback(() => {
historyRef.current.push({ tracks, baseFigure, timeSig, measures, tuplet, swing, swingLevel, form, sig: sigRef.current });
if (historyRef.current.length > 30) historyRef.current.shift();
setCanUndo(true);
}, [tracks, baseFigure, timeSig, measures, tuplet, swing, swingLevel, form]);
const undo = useCallback(() => {
const h = historyRef.current.pop();
if (!h) return;
sigRef.current = h.sig;
setTimeSig(h.timeSig); setBaseFigure(h.baseFigure); setMeasures(h.measures); setTracks(h.tracks);
setTuplet(h.tuplet); setSwing(h.swing); setSwingLevel(h.swingLevel); setForm(h.form);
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
paintCacheRef.current.forEach((_, id) => { if (!ids.has(id)) paintCacheRef.current.delete(id); });
cycleCacheRef.current.forEach((_, id) => { if (!ids.has(id)) cycleCacheRef.current.delete(id); });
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
try { Tone.Transport.bpm.cancelScheduledValues(0); } catch {}
};
// eslint-disable-next-line react-hooks/exhaustive-deps
}, []);
useEffect(() => { Tone.Transport.bpm.value = bpm; }, [bpm]);
const setupSequence = useCallback(() => {
Tone.Transport.cancel();
Tone.Transport.loop = false;
try { Tone.Transport.bpm.cancelScheduledValues(0); } catch {}
renderer.queue.length = 0;
const map = timeMapRef.current;
const S = smRef.current;
const P = playRef.current;
const off = offsetRef.current;
Tone.Transport.PPQ = map.ppq;
const metroSynth = getMetroSynth();
const m0 = S.segs[0]?.meter;
Tone.Transport.bpm.value = S.segs[0]?.tempo ?? bpm;
if (off > 0 && m0) {
const beatTicks = Math.round(m0.beatQuarters * map.ppq);
for (let i = 0; i < m0.groups; i++) {
Tone.Transport.schedule((time: number) => {
const accent = i === 0;
metroSynth.triggerAttackRelease(accent ? 1660 : 1100, "64n", time, accent ? 1 : 0.55);
renderer.queue.push({ time, step: -1, tracks: [], countIn: i + 1 });
}, `${i * beatTicks}i`);
}
Tone.Transport.scheduleOnce((time: number) => { renderer.queue.push({ time, step: -1, tracks: [], countIn: 0 }); }, `${off}i`);
}
let prevTempo = S.segs[0]?.tempo ?? bpm;
for (let p = 0; p < P.len; p++) {
const written = P.steps[p];
const seg = S.segs[P.segAt[p]];
const atTick = off + P.ticks[p];
if (seg && written === seg.start && seg.tempo !== prevTempo) {
const tps = seg.tempo;
Tone.Transport.schedule((time: number) => { Tone.Transport.bpm.setValueAtTime(tps, time); }, `${atTick}i`);
prevTempo = seg.tempo;
}
Tone.Transport.schedule((time: number) => {
const currentTracks = tracksRef.current;
const solo = currentTracks.some(t => t.solo);
const fired: string[] = [];
let maxVel = 0.8;
const mp = timeMapRef.current;
const SS = smRef.current;
const d = dynRef.current;
const bpmNow = Tone.Transport.bpm.value;
for (const track of currentTracks) {
const lv = track.steps[written];
if (!lv) continue;
if (!(solo ? track.solo : !track.muted)) continue;
const entry = getSynthForTrack(track.id, track.type);
const inst = INSTRUMENTS[track.type];
if (entry.vol !== track.volume) { entry.synth.volume.value = track.volume; entry.vol = track.volume; }
const velocity = hitVel(track, written, d);
const durSec = Math.max(0.02, hitDurQ(track, written, mp, SS, d) * (60 / Math.max(30, bpmNow)));
if (track.type === "snare" || track.type === "clap" || track.type.includes("hihat")) entry.synth.triggerAttackRelease(durSec, time, velocity);
else entry.synth.triggerAttackRelease(inst.note || "C2", durSec, time, velocity);
fired.push(track.id);
if (velocity > maxVel) maxVel = velocity;
}
renderer.queue.push({ time, step: written, tracks: fired, vel: maxVel });
}, `${atTick}i`);
if (seg && (written - seg.start) % seg.meter.beatSteps === 0) {
Tone.Transport.schedule((time: number) => {
if (!metronomeRef.current) return;
const accent = written === seg.start;
metroSynth.triggerAttackRelease(accent ? 1660 : 1100, "64n", time, accent ? 1 : 0.5);
}, `${atTick}i`);
}
}
if (playInfo.loop) {
Tone.Transport.loop = true;
Tone.Transport.loopStart = `${off}i`;
Tone.Transport.loopEnd = `${off + P.totalTicks}i`;
} else {
Tone.Transport.scheduleOnce((time: number) => { Tone.Draw.schedule(() => finishPlayback(), time); }, `${off + P.totalTicks}i`);
}
}, [getSynthForTrack, getMetroSynth, finishPlayback, playInfo.loop, bpm, renderer]);
useEffect(() => {
const wasPlaying = isPlayingRef.current;
const keepPos = renderer.lastPos;
const pausedPos = renderer.pausedPos;
setupSequence();
const P = playRef.current;
const off = offsetRef.current;
const clampPos = (v: number) => clamp(v, 0, Math.max(0, P.len - 0.0001));
Tone.Transport.stop();
if (wasPlaying) {
const pos = keepPos >= 0 ? clampPos(keepPos) : 0;
Tone.Transport.ticks = off + Math.round(P.ticks[Math.floor(pos)] ?? 0);
Tone.Transport.start();
} else if (pausedPos >= 0) {
const pos = clampPos(pausedPos);
Tone.Transport.ticks = off + Math.round(P.ticks[Math.floor(pos)] ?? 0);
renderer.pausedPos = pos;
renderer.pausedStep = P.steps[Math.floor(pos)] ?? 0;
} else {
Tone.Transport.ticks = 0;
renderer.pausedPos = -1; renderer.pausedStep = -1;
}
}, [setupSequence, play, offsetTicks, renderer]);
const stopPlayback = useCallback(() => {
Tone.Transport.stop(); Tone.Transport.position = 0;
renderer.resetPlayback();
setIsPlaying(false);
if (renderer.scrollEl) renderer.scrollEl.scrollLeft = 0;
}, [renderer]);
const togglePlay = useCallback(async () => {
if (isPlayingRef.current) {
Tone.Transport.pause();
renderer.pausedPos = renderer.lastPos;
setIsPlaying(false);
} else {
await Tone.start();
if (Tone.Transport.state === "stopped" && renderer.pausedPos < 0) {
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
// ── Calderón por paso ──
const toggleFermata = useCallback((step: number) => {
pushHistory();
setForm(f => {
const fermatas = { ...f.fermatas };
if (fermatas[step]) delete fermatas[step]; else fermatas[step] = 2;
return { ...f, fermatas };
});
}, [pushHistory]);
const cycleFermata = useCallback((step: number) => {
pushHistory();
setForm(f => {
const fermatas = { ...f.fermatas };
const nx = ((fermatas[step] ?? 0) + 1) % 4;
if (nx) fermatas[step] = nx; else delete fermatas[step];
return { ...f, fermatas };
});
}, [pushHistory]);
const clearFermatas = useCallback(() => {
pushHistory();
setForm(f => ({ ...f, fermatas: {} }));
setToast({ msg: "Calderones eliminados", action: { label: "Deshacer", fn: undo } });
}, [pushHistory, undo]);
// ── Edición de golpes ──
const applyStep = useCallback((trackId: string, stepIdx: number, value: StepValue, art?: Articulation) => {
setTracks(prev => prev.map(t => {
if (t.id !== trackId) return t;
const total = totalStepsRef.current;
const steps = Array.from({ length: total }, (_, i) => (t.steps[i] ?? 0) as StepValue);
const arts = Array.from({ length: total }, (_, i) => (t.arts?.[i] ?? 0) as Articulation);
const vels = Array.from({ length: total }, (_, i) => t.vels?.[i] ?? defVel(t.type));
const was = steps[stepIdx];
steps[stepIdx] = value;
if (value > 0) { if (!was) arts[stepIdx] = art ?? artBrushRef.current; } else arts[stepIdx] = 0;
let cuts = t.cuts && t.cuts.length === total ? t.cuts : new Array(total).fill(false);
if (value && cuts[stepIdx]) { cuts = Array.from({ length: total }, (_, i) => !!cuts[i]); cuts[stepIdx] = false; }
return { ...t, steps, arts, vels, cuts };
}));
}, []);
const cycleArt = useCallback((trackId: string, stepIdx: number) => {
setTracks(prev => prev.map(t => {
if (t.id !== trackId || !t.steps[stepIdx]) return t;
const total = totalStepsRef.current;
const arts = Array.from({ length: total }, (_, i) => (t.arts?.[i] ?? 0) as Articulation);
arts[stepIdx] = ((arts[stepIdx] + 1) % 3) as Articulation;
return { ...t, arts };
}));
}, []);
const cycleLevel = useCallback((trackId: string, stepIdx: number) => {
setTracks(prev => prev.map(t => {
if (t.id !== trackId || !t.steps[stepIdx]) return t;
const total = totalStepsRef.current;
const steps = Array.from({ length: total }, (_, i) => (t.steps[i] ?? 0) as StepValue);
steps[stepIdx] = ((steps[stepIdx] % 3) + 1) as StepValue;
return { ...t, steps };
}));
}, []);
const paintStep = useCallback((trackId: string, stepIdx: number, shift: boolean, alt: boolean) => {
if (alt) { toggleFermata(stepIdx); return; }
if (shift) { cycleArt(trackId, stepIdx); return; }
const b = brushRef.current;
setTracks(prev => prev.map(t => {
if (t.id !== trackId) return t;
const total = totalStepsRef.current;
const steps = Array.from({ length: total }, (_, i) => (t.steps[i] ?? 0) as StepValue);
const arts = Array.from({ length: total }, (_, i) => (t.arts?.[i] ?? 0) as Articulation);
const vels = Array.from({ length: total }, (_, i) => t.vels?.[i] ?? defVel(t.type));
const cur = steps[stepIdx];
const nv: StepValue = b === 0 ? 0 : cur === b ? 0 : b;
steps[stepIdx] = nv;
if (nv > 0) { if (!cur) arts[stepIdx] = artBrushRef.current; } else arts[stepIdx] = 0;
let cuts = t.cuts && t.cuts.length === total ? t.cuts : new Array(total).fill(false);
if (nv && cuts[stepIdx]) { cuts = Array.from({ length: total }, (_, i) => !!cuts[i]); cuts[stepIdx] = false; }
return { ...t, steps, arts, vels, cuts };
}));
}, [cycleArt, toggleFermata]);
const setVel = useCallback((trackId: string, stepIdx: number, v: number) => {
setTracks(prev => prev.map(t => {
if (t.id !== trackId || !t.steps[stepIdx]) return t;
const total = totalStepsRef.current;
const vels = Array.from({ length: total }, (_, i) => t.vels?.[i] ?? defVel(t.type));
if (Math.abs(vels[stepIdx] - v) < 0.005) return t;
vels[stepIdx] = v;
return { ...t, vels };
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
const S = smRef.current;
const seg = S.segs[S.segOf[onset]] ?? S.segs[0];
const steps = Array.from({ length: total }, (_, i) => (t.steps[i] ?? 0) as StepValue);
const cuts = Array.from({ length: total }, (_, i) => !!(t.cuts?.[i]));
const arts = Array.from({ length: total }, (_, i) => (t.arts?.[i] ?? 0) as Articulation);
let next = total;
for (let i = onset + 1; i < total; i++) { if (steps[i]) { next = i; break; } }
const mEnd = seg.start + seg.steps;
const limit = Math.min(next, mEnd, total);
steps[onset] = 0;
arts[onset] = 0;
for (let i = onset + 1; i < limit; i++) cuts[i] = false;
return { ...t, steps, cuts, arts };
}));
}, []);
const handleNotationEdit = useCallback((id: string, el: NotationElement, clickedStep?: number, shift?: boolean) => {
const track = tracksRef.current.find(t => t.id === id);
if (!track) return;
if (shift && el.type === "note") { cycleArt(id, el.onsetStep); return; }
if (el.type === "note") {
const onset = el.onsetStep;
if (clickedStep !== undefined && clickedStep > onset && !track.steps[clickedStep]) setCut(id, clickedStep, true);
else removeOnsetAndCuts(id, onset);
} else {
if (track.cuts?.[el.startStep] && (clickedStep === undefined || clickedStep === el.startStep)) setCut(id, el.startStep, false);
else applyStep(id, clickedStep ?? el.startStep, brushRef.current > 0 ? brushRef.current : 1, artBrushRef.current);
}
}, [applyStep, setCut, removeOnsetAndCuts, cycleArt]);
const paintFor = useCallback((id: string) => {
let f = paintCacheRef.current.get(id);
if (!f) { f = (i: number, shift: boolean, alt: boolean) => paintStep(id, i, shift, alt); paintCacheRef.current.set(id, f); }
return f;
}, [paintStep]);
const cycleFor = useCallback((id: string) => {
let f = cycleCacheRef.current.get(id);
if (!f) { f = (i: number) => cycleLevel(id, i); cycleCacheRef.current.set(id, f); }
return f;
}, [cycleLevel]);
const notationEditFor = useCallback((id: string) => {
let f = editCacheRef.current.get(id);
if (!f) { f = (el: NotationElement, stepIdx?: number, shift?: boolean) => handleNotationEdit(id, el, stepIdx, shift); editCacheRef.current.set(id, f); }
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
setTracks(prev => [...prev, createTrack("kick", totalStepsRef.current, newTrackId())]);
}, [maxTracks]);
const removeTrack = useCallback((id: string) => {
pushHistory();
setTracks(prev => prev.filter(t => t.id !== id));
setFocusedTrackId(prev => (prev === id ? null : prev));
setToast({ msg: "Pista eliminada", action: { label: "Deshacer", fn: undo } });
}, [pushHistory, undo]);
const clearPatterns = useCallback(() => {
pushHistory();
setTracks(prev => prev.map(t => ({ ...t, steps: new Array(totalStepsRef.current).fill(0), cuts: new Array(totalStepsRef.current).fill(false), arts: new Array(totalStepsRef.current).fill(0), vels: new Array(totalStepsRef.current).fill(defVel(t.type)) })));
setToast({ msg: "Patrones vaciados", action: { label: "Deshacer", fn: undo } });
}, [pushHistory, undo]);
const humanizeHits = useCallback(() => {
pushHistory();
setTracks(prev => prev.map(t => {
const total = totalStepsRef.current;
const vels = Array.from({ length: total }, (_, i) => t.vels?.[i] ?? defVel(t.type));
for (let i = 0; i < total; i++) if (t.steps[i]) vels[i] = clamp(defVel(t.type) * (0.85 + Math.random() * 0.3), 0.1, 1);
return { ...t, vels };
}));
setToast({ msg: "Dinámica humanizada", action: { label: "Deshacer", fn: undo } });
}, [pushHistory, undo]);
const normalizeHits = useCallback(() => {
pushHistory();
setTracks(prev => prev.map(t => {
const total = totalStepsRef.current;
const steps = Array.from({ length: total }, (_, i) => ((t.steps[i] ?? 0) > 0 ? 1 : 0) as StepValue);
return { ...t, steps, arts: new Array(total).fill(0) as Articulation[], vels: new Array(total).fill(defVel(t.type)) };
}));
setToast({ msg: "Golpes normalizados", action: { label: "Deshacer", fn: undo } });
}, [pushHistory, undo]);
const patchForm = useCallback((p: Partial<Form>) => { pushHistory(); setForm(f => ({ ...f, ...p })); }, [pushHistory]);
const patchMod = useCallback((mi: number, mod: FormMod | null) => {
pushHistory();
setForm(f => {
const mods = { ...f.mods };
if (!mod) delete mods[mi];
else {
const clean: FormMod = {};
Object.entries(mod).forEach(([k, v]) => { if (v !== undefined && v !== false && v !== 0) (clean as any)[k] = v; });
if (Object.keys(clean).length) mods[mi] = clean; else delete mods[mi];
}
return { ...f, mods };
});
}, [pushHistory]);
const resetForm = useCallback(() => { pushHistory(); setForm(DEFAULT_FORM); setToast({ msg: "Forma borrada", action: { label: "Deshacer", fn: undo } }); }, [pushHistory, undo]);
const repeatAll = useCallback(() => {
pushHistory();
setForm(f => {
const mods = { ...f.mods };
const last = Math.max(0, measuresRef.current - 1);
mods[0] = { ...(mods[0] ?? {}), repeatStart: true };
mods[last] = { ...(mods[last] ?? {}), repeatEnd: true };
return { ...f, mods };
});
setLoopEnabled(false);
setToast({ msg: "Repetición ‖: :‖ en todo el ejercicio", action: { label: "Deshacer", fn: undo } });
}, [pushHistory, undo]);
const applyRandom = useCallback((settings: RandomSettings) => {
const selected = settings.activeInstruments;
if (selected.length === 0) return;
pushHistory();
const currentTracks = tracksRef.current;
const minIdx = FIGURE_ORDER.indexOf(settings.minFigure);
const targetEffIdx = tuplet > 1 ? effIdx : Math.max(effIdx, minIdx);
const nMeas = measuresRef.current;
const mods: Record<number, FormMod> = {};
const pool = [{ beats: 3, division: 4 }, { beats: 5, division: 8 }, { beats: 7, division: 8 }, { beats: 2, division: 4 }, { beats: 6, division: 8 }];
for (let i = 1; i < nMeas; i++) {
const mod: FormMod = {};
if (Math.random() * 100 < settings.meterChangePct) {
const alt = pool[Math.floor(Math.random() * pool.length)];
if (alt.beats !== timeSig.beats || alt.division !== timeSig.division) { mod.beats = alt.beats; mod.division = alt.division; }
}
if (Math.random() * 100 < settings.tempoChangePct) mod.tempo = clamp(Math.round(bpm + (Math.random() * 2 - 1) * settings.tempoSpread), 30, 260);
if (Object.keys(mod).length) mods[i] = mod;
}
if (settings.repeats && nMeas >= 2) {
const voltas = settings.voltas && nMeas >= 4;
const startAt = voltas ? Math.max(0, nMeas - 4) : 0;
const endAt = voltas ? nMeas - 2 : nMeas - 1;
mods[startAt] = { ...(mods[startAt] ?? {}), repeatStart: true };
mods[endAt] = { ...(mods[endAt] ?? {}), repeatEnd: true };
if (voltas) {
mods[endAt] = { ...(mods[endAt] ?? {}), ending: 1 };
mods[endAt + 1] = { ...(mods[endAt + 1] ?? {}), ending: 2 };
}
}
const newForm: Form = { pickup: clamp(settings.pickup, 0, 64), shortFinal: settings.shortFinal, mods, fermatas: {} };
const targetSm = buildSegMap(newForm, nMeas, timeSig.beats, timeSig.division, targetEffIdx, tuplet, bpm);
const targetTotal = targetSm.totalSteps;
const mult = tuplet > 1 ? 1 : Math.pow(2, targetEffIdx - minIdx);
const density = settings.density;
const freshSteps = (): StepValue[] => {
const out = new Array(targetTotal).fill(0) as StepValue[];
for (const seg of targetSm.segs) {
for (let i = 0; i < seg.steps; i++) {
if (!(i % mult === 0 && Math.random() * 100 < density)) continue;
const r = Math.random() * 100;
out[seg.start + i] = r < settings.accentPct ? 2 : r < settings.accentPct + settings.ghostPct ? 3 : 1;
}
}
return out;
};
const freshArts = (steps: StepValue[]): Articulation[] => steps.map(s => (s && Math.random() * 100 < settings.staccatoPct ? 1 : 0) as Articulation);
const freshVels = (type: InstrumentType): number[] => Array.from({ length: targetTotal }, () => clamp(defVel(type) * (0.88 + Math.random() * 0.24), 0.1, 1));
// calderones sobre notas o silencios, al azar
if (settings.fermataPct > 0) {
const nFerm = Math.max(0, Math.round((settings.fermataPct / 100) * nMeas));
for (let i = 0; i < nFerm; i++) {
const step = Math.floor(Math.random() * targetTotal);
newForm.fermatas[step] = 1 + Math.floor(Math.random() * 3);
}
}
let skipped = 0;
const next: Track[] = [];
selected.forEach(type => {
if (next.length >= maxTracks) { skipped++; return; }
const existing = currentTracks.find(t => t.type === type);
const steps = freshSteps();
const arts = freshArts(steps);
const vels = freshVels(type);
next.push(existing
? { ...existing, steps, cuts: new Array(targetTotal).fill(false), arts, vels }
: { ...createTrack(type, targetTotal, newTrackId()), steps, arts, vels });
});
const keptIds = new Set(next.map(t => t.id));
const removed = currentTracks.filter(t => !keptIds.has(t.id)).length;
sigRef.current = segSignature(targetSm);
prevSegsRef.current = targetSm.segs.map(s => ({ start: s.start, steps: s.steps, beatSteps: s.meter.beatSteps, groups: s.meter.groups }));
setTracks(next);
setForm(newForm);
if (tuplet === 1 && targetEffIdx !== effIdx) setBaseFigure(FIGURE_ORDER[targetEffIdx]);
setFocusedTrackId(prev => (prev && !keptIds.has(prev) ? null : prev));
loopAnchorRef.current = 1;
setLoopStart(1); setLoopEnd(nMeas); setLoopEnabled(false);
setShowCreate(false);
const formBits: string[] = [];
if (newForm.pickup > 0) formBits.push("anacrusa");
if (Object.values(mods).some(m => m.beats)) formBits.push("compases mixtos");
if (Object.values(mods).some(m => m.tempo)) formBits.push("tempos");
if (Object.keys(newForm.fermatas).length) formBits.push("calderones");
if (settings.repeats) formBits.push(settings.voltas ? "repetición con casillas" : "repetición");
setToast({
msg: `Idea creada · ${next.length} pistas${formBits.length ? ` · ${formBits.join(" · ")}` : ""}${skipped > 0 ? ` · ${skipped} omitidos` : removed > 0 ? ` · ${removed} fuera de la selección` : ""}`,
action: { label: "Deshacer", fn: undo },
});
}, [pushHistory, tuplet, effIdx, timeSig.beats, timeSig.division, bpm, maxTracks, undo]);
const openCreate = useCallback(() => { setShowCreate(true); }, []);
const handleScoreLoopTap = useCallback((m: number) => {
setLoopEnabled(prev => {
if (!prev) { loopAnchorRef.current = m; setLoopStart(m); setLoopEnd(m); return true; }
const a = loopAnchorRef.current ?? 1;
setLoopStart(Math.min(a, m)); setLoopEnd(Math.max(a, m));
return prev;
});
}, []);
// ── Re-cuantización: pasos, niveles, articulaciones, velocidades y calderones ──
useEffect(() => {
const newSig = segSignature(sm);
if (newSig === sigRef.current) return;
const prevSegs = prevSegsRef.current;
const newTotal = sm.totalSteps;
const mapStep = (s: number): number => {
const oi = prevSegs.findIndex(p => s >= p.start && s < p.start + p.steps);
if (oi < 0 || oi >= sm.segs.length) return -1;
const a = prevSegs[oi], b = sm.segs[oi];
const k = s - a.start;
const nk = a.steps === b.steps ? k : Math.min(b.steps - 1, Math.round((k * b.steps) / a.steps));
return b.start + nk;
};
setTracks(ts => ts.map(t => {
const same = t.steps.length === newTotal && prevSegs.length === sm.segs.length && prevSegs.every((p, i) => p.steps === sm.segs[i].steps && p.start === sm.segs[i].start);
if (same) return t;
const dv = defVel(t.type);
const out = new Array(newTotal).fill(0) as StepValue[];
const outCuts = new Array(newTotal).fill(false);
const outArts = new Array(newTotal).fill(0) as Articulation[];
const outVels = new Array(newTotal).fill(dv);
const n = Math.min(prevSegs.length, sm.segs.length);
for (let i = 0; i < n; i++) {
const a = prevSegs[i], b = sm.segs[i];
for (let k = 0; k < a.steps; k++) {
const src = a.start + k;
const dst = mapStep(src);
if (dst < 0 || dst >= newTotal) continue;
if (t.steps[src]) { out[dst] = t.steps[src]; outArts[dst] = (t.arts?.[src] ?? 0) as Articulation; outVels[dst] = t.vels?.[src] ?? dv; }
else if (t.cuts?.[src]) outCuts[dst] = true;
}
}
for (let i = 0; i < newTotal; i++) if (out[i]) outCuts[i] = false;
return { ...t, steps: out, cuts: outCuts, arts: outArts, vels: outVels };
}));
setForm(f => {
const keys = Object.keys(f.fermatas);
if (!keys.length) return f;
const nf: Record<number, number> = {};
keys.forEach(kStr => {
const dst = mapStep(Number(kStr));
if (dst >= 0 && dst < newTotal) nf[dst] = Math.max(nf[dst] ?? 0, f.fermatas[Number(kStr)]);
});
return { ...f, fermatas: nf };
});
sigRef.current = newSig;
prevSegsRef.current = sm.segs.map(s => ({ start: s.start, steps: s.steps, beatSteps: s.meter.beatSteps, groups: s.meter.groups }));
}, [sm]);
useEffect(() => { setLoopEnd(prev => clamp(prev, 1, measures)); setLoopStart(prev => clamp(prev, 1, measures)); }, [measures]);
// ═══════════════════════════════════════════════════════════════════════════
// EXPORTACIÓN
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
const m0 = sm.segs[0]?.meter ?? meter;
const feelSuffix = `${tuplet > 1 ? `-${TUPLET_NAMES[tuplet]}` : ""}${timeMap.swing > 50 ? `-swing${timeMap.swing}` : ""}${form.pickup > 0 ? "-anacrusa" : ""}${formActive ? "-forma" : ""}${formCounts.fermata ? "-calderon" : ""}`;
if (scope === "midi-part" || scope === "midi-score") {
const t = scope === "midi-part" ? (tracks.find(x => x.id === (trackId ?? focusedTrackId)) ?? tracks[0]) : null;
blob = generateMidi(tracks, sm, timeMap, play, bpm, scope === "midi-part" ? "part" : "score", t?.id, {}, dyn);
filename = scope === "midi-part" ? `nexus-midi-${slugify(t?.label || "parte")}${feelSuffix}.mid` : `nexus-midi-score-${m0.beats}-${m0.division}${feelSuffix}.mid`;
title = scope === "midi-part" ? `${t?.label} · MIDI` : `Score completo · MIDI`;
} else if (scope === "xml-part" || scope === "xml-score") {
const t = scope === "xml-part" ? (tracks.find(x => x.id === (trackId ?? focusedTrackId)) ?? tracks[0]) : null;
blob = generateMusicXML(tracks, sm, form.fermatas, bpm, scope === "xml-part" ? "part" : "score", t?.id, timeMap.swing, swingLevel, dyn);
filename = scope === "xml-part" ? `nexus-musicxml-${slugify(t?.label || "parte")}${feelSuffix}.xml` : `nexus-musicxml-score-${m0.beats}-${m0.division}${feelSuffix}.xml`;
title = scope === "xml-part" ? `${t?.label} · MusicXML` : `Score completo · MusicXML`;
} else if (scope === "audio-part" || scope === "audio-score") {
const { total } = playSeconds(sm, play);
const durSec = Math.min(600, total + 1.5);
const estMB = (durSec * 48000 * 2 * 4) / 1048576;
if (estMB > perf.capacity.wavBudgetMB) {
setToast({ msg: `WAV demasiado grande (~${Math.round(estMB)} MB). Reduce compases o exporta por partes.`, action: { label: "Ver", fn: () => setShowPerf(true) } });
return;
}
const t = scope === "audio-part" ? (tracks.find(x => x.id === (trackId ?? focusedTrackId)) ?? tracks[0]) : null;
blob = await generateAudio(tracks, sm, timeMap, play, scope === "audio-part" ? "part" : "score", t?.id, dyn);
filename = scope === "audio-part" ? `nexus-audio-${slugify(t?.label || "parte")}${feelSuffix}.wav` : `nexus-audio-score-${m0.beats}-${m0.division}${feelSuffix}.wav`;
title = scope === "audio-part" ? `${t?.label} · Audio WAV` : `Score completo · Audio WAV`;
} else {
const PW = 595.28, PH = 841.89, M = 46, scale = 0.8;
const feelTxt = `${tuplet > 1 ? `  ·  ${TUPLET_NAMES[tuplet]} ${tuplet}:${m0.normal}` : ""}${timeMap.swing > 50 ? `  ·  Swing ${timeMap.swing}%` : ""}`;
const formTxt = `${form.pickup > 0 ? "  ·  Anacrusa" : ""}${formActive ? "  ·  Repeticiones" : ""}${formCounts.fermata ? "  ·  Calderones" : ""}${formCounts.meter ? "  ·  Compases mixtos" : ""}${formCounts.tempo ? "  ·  Cambios de tempo" : ""}`;
const metaRight = `1 paso = ${FIGURE_NAMES[effFigure]}${feelTxt}${formTxt}${loopEnabled ? `  ·  Loop ${loopStart}-${loopEnd}` : ""}`;
const newDoc = () => new PdfDoc(PW, PH, M);
const buildPart = (t: Track, ti: number, total: number): PdfPage[] => {
const doc = newDoc();
doc.contLabel = `${t.label} · parte ${ti + 1}`;
const notation = notations[ti] ?? [];
doc.text(t.label, 0, M + 22, 22, "F4", PDF_INK, "center");
doc.text(`PARTE ${ti + 1} DE ${total} · ${m0.beats}/${m0.division} · ${sm.segs.length} ${compasesWord(sm.segs.length).toUpperCase()}`, 0, M + 38, 8.5, "F2", PDF_MUTED, "center");
doc.text(`${AUTHOR} · ${AUTHOR_LINE}`, 0, M + 53, 9.5, "F3", PDF_FAINT, "center");
doc.tempoMark(M, M + 74, sm.segs[0]?.tempo ?? bpm);
doc.text(metaRight, 0, M + 74, 8, "F1", PDF_MUTED, "right");
doc.rule(M + 84, 0.8, PDF_RULE);
doc.y = M + 98;
const layout = buildScoreLayout(notation, sm, doc.contentW / scale);
const posMap = new Map<number, { si: number; headX: number }>();
layout.systems.forEach((sys, si) => sys.measures.forEach(me => me.slots.forEach(sl => posMap.set(sl.idx, { si, headX: sl.headX }))));
layout.systems.forEach((sys, si) => {
const h = SC.SYS_H * scale;
doc.ensure(h + 6);
const pen = new PdfPen(M, PH - doc.y, scale);
drawPdfStaff(pen, { measures: sys.measures, notation, posMap, si, sysLeft: sys.left, sysWidth: sys.width, sysStart: sys.start, sysCount: sys.count, xStyle: X_HEADS.has(t.type), showFirstMeter: si === 0, showMeasureNumbers: true, showBarlines: true, isLastSystem: si === layout.systems.length - 1, loopEnabled, loopStart, loopEnd, showLoopShade: true });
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
doc.text(`${APP_NAME.toUpperCase()} · ${m0.beats}/${m0.division} · ${sm.segs.length} ${compasesWord(sm.segs.length).toUpperCase()} · ${n} PISTA${n > 1 ? "S" : ""}`, 0, M + 44, 8.5, "F2", PDF_MUTED, "center");
doc.text(`${AUTHOR} · ${AUTHOR_LINE}`, 0, M + 60, 10, "F3", PDF_FAINT, "center");
doc.tempoMark(M, M + 82, sm.segs[0]?.tempo ?? bpm);
doc.text(metaRight, 0, M + 82, 8, "F1", PDF_MUTED, "right");
doc.text(`Pistas: ${tracks.map(t => t.label).join(" · ")}`, M, M + 98, 8.5, "F1", PDF_FAINT);
doc.rule(M + 108, 0.8, PDF_RULE);
doc.y = M + 122;
const layout = buildFullScoreLayout(notations, sm, musicW);
const posMaps = tracks.map((_, ti) => { const map = new Map<number, { si: number; headX: number }>(); layout.systems.forEach((sys, si) => sys.staves[ti]?.measures.forEach(me => me.slots.forEach(sl => map.set(sl.idx, { si, headX: sl.headX })))); return map; });
const sysH = fullSystemHeight(n);
layout.systems.forEach((sys, si) => {
const h = sysH * scale;
doc.ensure(h + 10);
const base = new PdfPen(M, PH - doc.y, scale);
const topLine = FS.TOP + SC.STAFF_Y; const botLine = FS.TOP + (n - 1) * FS.GAP + SC.STAFF_Y;
const gTop = topLine - 13, gBot = botLine + 13;
const endX = FS.LABEL_W + sys.width - SC.PAD_R; const isLast = si === layout.systems.length - 1;
const lf = Math.max(loopStart - 1, sys.start); const lt = Math.min(loopEnd, sys.start + sys.count);
if (loopEnabled && lt > lf) { const x1 = FS.LABEL_W + sys.measures[lf - sys.start].x; const lastM = sys.measures[lt - 1 - sys.start]; const x2 = FS.LABEL_W + lastM.x + lastM.w; base.rect(x1, FS.TOP + SC.PLAY_TOP - 6, x2 - x1, botLine + 40 - (FS.TOP + SC.PLAY_TOP - 6), PDF_LOOPFILL); base.line(x1, FS.TOP + SC.PLAY_TOP - 6, x2, FS.TOP + SC.PLAY_TOP - 6, 1.6, PDF_VIOLET); base.text("REPETIR", x1 + 3, 12, 8, "F2", PDF_VIOLET); }
base.line(FS.LABEL_W - 3, topLine - 14, FS.LABEL_W - 3, botLine + 14, 2.6, PDF_INK);
base.line(FS.LABEL_W - 9, topLine - 14, FS.LABEL_W - 3, topLine - 14, 2, PDF_INK);
base.line(FS.LABEL_W - 9, botLine + 14, FS.LABEL_W - 3, botLine + 14, 2, PDF_INK);
const dotYs: number[] = [];
for (let ti = 0; ti < n; ti++) { dotYs.push(FS.TOP + ti * FS.GAP + SC.STAFF_Y - 4.5, FS.TOP + ti * FS.GAP + SC.STAFF_Y + 4.5); }
sys.measures.forEach((me, k) => {
const seg = sm.segs[sys.start + k];
const x = FS.LABEL_W + me.x;
if (!seg.repeatStart) base.line(x, gTop, x, gBot, 1.2, PDF_INK);
else base.repeatAt(x, true, gTop, gBot, dotYs);
if (seg.repeatEnd) base.repeatAt(x + me.w, false, gTop, gBot, dotYs);
if (seg.ending) { base.line(x + 2, FS.TOP + SC.VOLTA_Y, x + me.w - 2, FS.TOP + SC.VOLTA_Y, 1.4, PDF_VIOLET); base.line(x + 2, FS.TOP + SC.VOLTA_Y, x + 2, FS.TOP + SC.VOLTA_Y + 8, 1.4, PDF_VIOLET); base.text(`${seg.ending}.`, x + 6, FS.TOP + SC.VOLTA_Y + 10, 10, "F2", PDF_VIOLET); }
});
const lastSeg = sm.segs[sys.start + sys.count - 1];
if (isLast && !lastSeg?.repeatEnd) { base.line(endX - 7, gTop, endX - 7, gBot, 1.2, PDF_INK); base.rect(endX - 3.5, gTop, 3.5, gBot - gTop, PDF_INK); }
else if (!lastSeg?.repeatEnd) base.line(endX, gTop, endX, gBot, 1.2, PDF_INK);
doc.add(base);
tracks.forEach((t, ti) => {
const labelPen = new PdfPen(M, PH - doc.y - (FS.TOP + ti * FS.GAP) * scale, scale);
labelPen.text(t.label, FS.LABEL_W - 14, SC.STAFF_Y + 3.5, 10, "F2", t.solo ? PDF_VIOLET : PDF_INK, "right");
doc.add(labelPen);
const pen = new PdfPen(M + FS.LABEL_W * scale, PH - doc.y - (FS.TOP + ti * FS.GAP) * scale, scale);
drawPdfStaff(pen, { measures: sys.staves[ti]?.measures ?? [], notation: notations[ti] ?? [], posMap: posMaps[ti], si, sysLeft: sys.left, sysWidth: sys.width, sysStart: sys.start, sysCount: sys.count, xStyle: X_HEADS.has(t.type), showFirstMeter: si === 0, showMeasureNumbers: ti === 0, showBarlines: false, isLastSystem: false, loopEnabled, loopStart, loopEnd, showLoopShade: false });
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
cover.text(`${APP_NAME.toUpperCase()} · ${m0.beats}/${m0.division} · ${sm.segs.length} ${compasesWord(sm.segs.length).toUpperCase()} · ${tracks.length} PARTE${tracks.length > 1 ? "S" : ""}`, 0, M + 44, 8.5, "F2", PDF_MUTED, "center");
cover.text(`${AUTHOR} · ${AUTHOR_LINE}`, 0, M + 60, 10, "F3", PDF_FAINT, "center");
cover.tempoMark(M, M + 82, sm.segs[0]?.tempo ?? bpm);
cover.text(metaRight, 0, M + 82, 8, "F1", PDF_MUTED, "right");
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
filename = `nexus-partes-${m0.beats}-${m0.division}${feelSuffix}.pdf`;
title = `Partes individuales · ${m0.beats}/${m0.division}`;
} else {
pages = buildScore();
filename = `nexus-score-director-${m0.beats}-${m0.division}${feelSuffix}.pdf`;
title = `Score del director · ${m0.beats}/${m0.division}`;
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
}, [exporting, tracks, notations, sm, play, meter, bpm, effFigure, loopEnabled, loopStart, loopEnd, focusedTrackId, perf.capacity.wavBudgetMB, timeMap, tuplet, swingLevel, dyn, form, formActive, formCounts]);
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
const onSelectMeasure = useCallback((m: number) => { setSelectedMeasure(m); }, []);
// ── PUENTE DE EVALUACIÓN: ancla de reloj exacta + snapshot del secuenciador ──
const audioToPerf = useCallback((t: number) => {
const ctx = getRawAudioContext();
if (!ctx) return now() + t * 1000;
try {
const ts = (ctx as any).getOutputTimestamp?.();
if (ts && ts.contextTime > 0) return ts.performanceTime + (t - ts.contextTime) * 1000;
} catch {}
return now() + (t - ctx.currentTime) * 1000;
}, [getRawAudioContext]);
const evalApi = useMemo<EvalApi>(() => {
const applyPayload = (e: EvExercise) => {
const bEff = Math.max(FIGURE_ORDER.indexOf(e.baseFigure), Math.round(Math.log2(e.timeSig.division)));
const targetSm = buildSegMap(e.form, e.measures, e.timeSig.beats, e.timeSig.division, bEff, 1, e.bpm);
sigRef.current = segSignature(targetSm);
prevSegsRef.current = targetSm.segs.map(s => ({ start: s.start, steps: s.steps, beatSteps: s.meter.beatSteps, groups: s.meter.groups }));
setTracks([{ ...e.track, muted: false, solo: false }]);
setForm(e.form); setMeasures(e.measures); setTimeSig(e.timeSig); setBaseFigure(e.baseFigure);
setTuplet(1); setSwing(50); setSwingLevel("8n"); setBpm(e.bpm);
setLoopEnabled(false); setLoopStart(1); setLoopEnd(e.measures);
setCountIn(true); setView(e.condition); setFigureFocus(null); setFocusedTrackId(null);
};
return {
enter: () => {
evalSnapRef.current = { tracks: tracksRef.current, form: formRef.current, timeSig, baseFigure, measures: measuresRef.current, tuplet, swing, swingLevel, bpm, loopEnabled, loopStart, loopEnd, countIn, metronomeOn, masterMute, view: viewRef.current, sig: sigRef.current, prevSegs: prevSegsRef.current };
pushHistory(); stopPlayback();
},
exit: () => {
const s = evalSnapRef.current; if (!s) return; evalSnapRef.current = null;
stopPlayback();
sigRef.current = s.sig; prevSegsRef.current = s.prevSegs;
setTracks(s.tracks); setForm(s.form); setTimeSig(s.timeSig); setBaseFigure(s.baseFigure); setMeasures(s.measures);
setTuplet(s.tuplet); setSwing(s.swing); setSwingLevel(s.swingLevel); setBpm(s.bpm);
setLoopEnabled(s.loopEnabled); setLoopStart(s.loopStart); setLoopEnd(s.loopEnd);
setCountIn(s.countIn); setMetronomeOn(s.metronomeOn); setMasterMute(s.masterMute); setView(s.view);
},
load: applyPayload,
play: async (mode, metroOn) => {
setMetronomeOn(metroOn); setMasterMute(false); setCountIn(true); setLoopEnabled(false);
setTracks(ts => ts.map(t => ({ ...t, muted: mode === "eval", solo: false })));
await Tone.start();
await new Promise(r => setTimeout(r, 110));
Tone.Transport.stop(); Tone.Transport.position = 0;
renderer.resetPlayback();
const tStart = Tone.now() + 0.18;
Tone.Transport.start(tStart);
setIsPlaying(true);
const S = smRef.current, P = playRef.current, off = offsetRef.current, ppq = timeMapRef.current.ppq;
const countInSec = (off / ppq) * (60 / (S.segs[0]?.tempo ?? 90));
const { total } = playSeconds(S, P);
return { t0: audioToPerf(tStart + countInSec), total, countIn: countInSec };
},
stop: () => stopPlayback(),
setView: v => setView(v),
setMetronome: v => setMetronomeOn(v),
toggleMute: () => setMasterMute(v => !v),
isMuted: () => masterMute,
onFrame: clock.onFrame,
rawCtx: getRawAudioContext,
toast: m => setToast({ msg: m }),
current: () => {
const ts = tracksRef.current; if (!ts.length) return null;
const t = ts.find(x => x.id === focusedTrackId) ?? ts[0];
return describeEval(t, formRef.current, smRef.current, playRef.current, timeMapRef.current, viewRef.current, { measures: measuresRef.current, bpm, timeSig, baseFigure, level: 0, seed: 0, source: "current" });
},
};
}, [timeSig, baseFigure, tuplet, swing, swingLevel, bpm, loopEnabled, loopStart, loopEnd, countIn, metronomeOn, masterMute, focusedTrackId, pushHistory, stopPlayback, renderer, clock, getRawAudioContext, audioToPerf]);
const onCloseEval = useCallback(() => setShowEval(false), []);
const tp = useMemo<TransportProps>(() => ({
clock, isPlaying, onTogglePlay: togglePlay, onStop: stopPlayback,
countIn, onCountIn, metronomeOn, onMetronome, metroVolume, onMetroVolume: setMetroVolume,
masterMute, onMasterMute, loopEnabled, loopStart, loopEnd, onToggleLoop: toggleLoop,
lite, onToggleLite: toggleLite, canUndo, onUndo: undo, bpm, onBpm,
syncMs, onSyncMs: setSyncMs, formActive,
}), [clock, isPlaying, togglePlay, stopPlayback, countIn, onCountIn, metronomeOn, onMetronome, metroVolume, masterMute, onMasterMute, loopEnabled, loopStart, loopEnd, toggleLoop, lite, toggleLite, canUndo, undo, bpm, onBpm, syncMs, formActive]);
const brushChip: Record<StepValue, string> = {
0: "bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/30",
1: "bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30",
2: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40",
3: "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30",
};
const m0 = sm.segs[0]?.meter ?? meter;
return (
<div className="relative min-h-screen bg-zinc-100 dark:bg-[#07050d] p-2 sm:p-4 lg:p-6 text-zinc-900 dark:text-zinc-100 font-sans">
<style>{`
@keyframes nx-blink { 0%,100% { opacity: 1 } 50% { opacity: .35 } }
@keyframes nx-drift-a { 0%,100% { transform: translate3d(0,0,0) } 50% { transform: translate3d(7%,5%,0) } }
@keyframes nx-drift-b { 0%,100% { transform: translate3d(0,0,0) } 50% { transform: translate3d(-8%,-6%,0) } }
@keyframes nx-toast { from { opacity: 0; transform: translate(-50%, 14px) } to { opacity: 1; transform: translate(-50%, 0) } }
.nx-blink { animation: nx-blink 1s ease-in-out infinite }
.nx-drift-a { animation: nx-drift-a 44s ease-in-out infinite }
.nx-drift-b { animation: nx-drift-b 58s ease-in-out infinite }
.nx-toast { animation: nx-toast .28s cubic-bezier(.2,.9,.3,1.2) both }
@media (prefers-reduced-motion: reduce) { .nx-blink,.nx-drift-a,.nx-drift-b,.nx-toast { animation: none } }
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
<span className="inline-flex items-center gap-1.5 pl-2 pr-2.5 py-1 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white shadow-[0_0_14px_rgba(139,92,246,.45)]"><span className="text-[8px] font-bold uppercase tracking-widest opacity-75">Compás</span><span className="font-mono text-sm font-black leading-none">{m0.beats}/{m0.division}</span></span>
<span className="px-2 py-1 rounded-lg text-[10px] font-bold capitalize bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30">{FIGURE_NAMES[effFigure]}</span>
{tuplet > 1 && <button onClick={openCreate} className="px-2 py-1 rounded-lg text-[10px] font-bold capitalize bg-orange-500/15 text-orange-700 dark:text-orange-300 border border-orange-500/30 hover:brightness-110 transition touch-manipulation">{TUPLET_NAMES[tuplet]} {tuplet}:{m0.normal}</button>}
{timeMap.swing > 50 && <button onClick={openCreate} className="px-2 py-1 rounded-lg text-[10px] font-bold bg-teal-500/15 text-teal-700 dark:text-teal-300 border border-teal-500/30 hover:brightness-110 transition touch-manipulation">Swing {timeMap.swing}%</button>}
<span className="px-2 py-1 rounded-lg text-[10px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">{sm.segs.length} {compasesWord(sm.segs.length)}</span>
{form.pickup > 0 && <span className="px-2 py-1 rounded-lg text-[10px] font-bold bg-amber-400/20 text-amber-700 dark:text-amber-300 border border-amber-400/40">Anacrusa {form.pickup}</span>}
{formCounts.meter > 0 && <span className="px-2 py-1 rounded-lg text-[10px] font-bold bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30">Compases mixtos ×{formCounts.meter}</span>}
{formCounts.tempo > 0 && <span className="px-2 py-1 rounded-lg text-[10px] font-bold bg-teal-500/15 text-teal-700 dark:text-teal-300 border border-teal-500/30">Tempos ×{formCounts.tempo}</span>}
{formCounts.fermata > 0 && <span className="px-2 py-1 rounded-lg text-[10px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 flex items-center gap-1"><FermataGlyph size={11} /> ×{formCounts.fermata}</span>}
{formActive && <span className="px-2 py-1 rounded-lg text-[10px] font-bold bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-500/30">‖: forma :‖</span>}
{loopEnabled && <span className="px-2 py-1 rounded-lg text-[10px] font-bold bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300 border border-fuchsia-500/30">⟲ {loopStart}–{loopEnd}</span>}
<span className={`px-2 py-1 rounded-lg text-[10px] font-bold border ${brushChip[brush]}`} title="Pincel activo (teclas 1·2·3·0)">Pincel: {LEVEL_NAMES[brush]}</span>
{!dyn.on && <span className="px-2 py-1 rounded-lg text-[10px] font-bold bg-zinc-500/15 text-zinc-600 dark:text-zinc-300 border border-zinc-500/30">Dinámica plana</span>}
{anySolo && <span className="px-2 py-1 rounded-lg text-[10px] font-bold bg-amber-400/20 text-amber-700 dark:text-amber-300 border border-amber-400/40">Solo activo</span>}
{figureFocus && <span className="px-2 py-1 rounded-lg text-[10px] font-bold text-white capitalize" style={{ background: FIGURE_STYLE[figureFocus].solid }}>Resaltando: {FIGURE_NAMES[figureFocus]}</span>}
{lite && <span className="px-2 py-1 rounded-lg text-[10px] font-bold bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30">⚡ Ligero</span>}
<CapacityBadge perf={perf} trackCount={tracks.length} onOpen={onShowPerf} />
</div>
</div>
<div className="flex items-center gap-2 shrink-0">
<button onClick={onShowPerf} title="Rendimiento medido y límite de pistas" className="h-10 w-10 flex items-center justify-center rounded-full bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 text-zinc-500 dark:text-zinc-300 hover:text-cyan-600 hover:border-cyan-400 transition touch-manipulation"><GaugeIcon /></button>
<button onClick={() => setShowHelp(true)} title="Guía" className="h-10 w-10 flex items-center justify-center rounded-full bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 text-zinc-500 dark:text-zinc-300 hover:text-violet-600 hover:border-violet-400 transition touch-manipulation"><HelpIcon /></button>
<button onClick={onOpenScore} title="Abrir el score del director" className="h-10 px-4 rounded-full text-sm font-bold border border-cyan-400/60 text-cyan-700 dark:text-cyan-200 bg-cyan-500/10 hover:bg-cyan-500/20 transition flex items-center gap-2 touch-manipulation"><ScoreIcon size={16} /><span className="hidden sm:inline">Score</span></button>
<button onClick={() => setShowEval(true)} title="Evaluar lectura rítmica · tapping, micrófono, dictado y test" className="h-10 px-4 rounded-full text-sm font-bold text-white bg-gradient-to-r from-emerald-500 via-cyan-500 to-violet-600 hover:brightness-110 transition shadow-[0_0_22px_rgba(16,185,129,.4)] flex items-center gap-2 touch-manipulation"><TargetIcon size={16} /> <span className="hidden sm:inline">Evaluar</span></button>
<button onClick={openCreate} className="h-10 px-4 rounded-full text-sm font-bold text-white bg-gradient-to-r from-violet-600 via-fuchsia-600 to-violet-600 hover:brightness-110 transition shadow-[0_0_22px_rgba(139,92,246,.45)] flex items-center gap-2 touch-manipulation">🎲 <span className="hidden sm:inline">Crear patrón</span></button>
</div>
</div>
<div className="mt-3 flex flex-wrap items-center gap-2 sm:gap-3 bg-zinc-100/90 dark:bg-zinc-950/80 p-2 rounded-xl border border-zinc-200 dark:border-zinc-800">
<TransportBar {...tp} />
</div>
</div>
<ReadingLegend effIdx={effIdx} meter={meter} view={view} onView={patchView} focus={figureFocus} onFocus={setFigureFocus} counts={figureCounts} onReset={resetView} />
<DynamicsPanel dyn={dyn} onDyn={patchDyn} brush={brush} onBrush={setBrush} artBrush={artBrush} onArtBrush={setArtBrush} velLane={velLane} onVelLane={setVelLane} counts={dynCounts} onReset={resetDyn} onHumanize={humanizeHits} onNormalize={normalizeHits} />
<FormPanel form={form} sm={sm} selected={selectedMeasure} onSelect={onSelectMeasure} onForm={patchForm} onMod={patchMod} onReset={resetForm} onRepeatAll={repeatAll} onClearFermatas={clearFermatas} counts={formCounts} baseBeats={timeSig.beats} baseDivision={timeSig.division} baseBpm={bpm} />
<GridPanel
renderer={renderer}
tracks={deferredTracks} notations={notations} hitCounts={hitCounts} anySolo={anySolo}
sm={sm} effFigure={effFigure} fermatas={form.fermatas}
view={view} figureFocus={figureFocus} lite={lite} velLane={velLane}
loopEnabled={loopEnabled} loopStart={loopStart} loopEnd={loopEnd}
selectedMeasure={selectedMeasure} onSelectMeasure={onSelectMeasure}
onLoopChange={onLoopChange}
onFermataToggle={toggleFermata} onFermataCycle={cycleFermata}
paintFor={paintFor} cycleFor={cycleFor} onVel={setVel} notationEditFor={notationEditFor}
toggleFlag={toggleFlag} updateTrack={updateTrack} removeTrack={removeTrack}
onOpenPart={onOpenPart}
onAddTrack={addTrack} onClearPatterns={clearPatterns} onShowPerf={onShowPerf} onToggleLite={toggleLite}
maxTracks={maxTracks} perfReady={perf.ready}
gridStatsRef={gridStatsRef}
/>
{showCreate && (
<CreateModal
tracks={tracks} meter={meter} effIdx={effIdx} effFigure={effFigure} tuplet={tuplet} form={form}
settings={createSettings} onSettings={setCreateSettings} onResetSettings={resetCreateSettings}
timeSig={timeSig} setTimeSig={setTimeSig}
baseFigure={baseFigure} setBaseFigure={setBaseFigure}
measures={measures} setMeasures={setMeasures}
setTuplet={setTuplet}
swing={swing} setSwing={setSwing} swingLevel={swingLevel} setSwingLevel={setSwingLevel}
totalSteps={totalSteps} stepsPerSecond={stepsPerSecond} bpm={bpm}
maxTracks={maxTracks} freeSlots={freeSlots} perfReady={perf.ready} capacitySource={perf.capacity.source}
onApply={applyRandom} onClose={onCloseCreate}
/>
)}
{showHelp && <HelpModal effIdx={effIdx} effFigure={effFigure} tuplet={tuplet} onClose={onCloseHelp} />}
{showFullScore && (
<ScoreModal
clock={clock} renderer={renderer} tp={tp}
tracks={tracks} notations={notations} sm={sm} effIdx={effIdx} bpm={bpm} tuplet={tuplet} swingPct={timeMap.swing}
loopEnabled={loopEnabled} loopStart={loopStart} loopEnd={loopEnd} onLoopTap={handleScoreLoopTap}
notationEditFor={notationEditFor} onSelectMeasure={onSelectMeasure} toggleFlag={toggleFlag} anySolo={anySolo}
onExport={exportFile} exporting={exporting} onClose={onCloseScore}
/>
)}
{focusedTrack && (
<PartModal
clock={clock} renderer={renderer} tp={tp}
track={focusedTrack} partIdx={focusedIdx} partTotal={tracks.length}
audible={anySolo ? focusedTrack.solo : !focusedTrack.muted}
notation={notations[focusedIdx] ?? []}
sm={sm} effIdx={effIdx} bpm={bpm} tuplet={tuplet}
loopEnabled={loopEnabled} loopStart={loopStart} loopEnd={loopEnd} onLoopTap={handleScoreLoopTap}
onEdit={notationEditFor(focusedTrack.id)} onSelectMeasure={onSelectMeasure} toggleFlag={toggleFlag}
onExport={(scope) => exportFile(scope, focusedTrack.id)} exporting={exporting}
onGoto={gotoPart} onOpenScore={onOpenScoreFromPart} onClose={onClosePart}
/>
)}
{showPerf && (
<CapacityPanel perf={perf} trackCount={tracks.length} lite={lite} onLite={setLiteValue} quality={quality} onQuality={setQuality} autoTune={autoTune} onAutoTune={setAutoTune} onClose={onClosePerf} visibleSteps={Math.min(gridStatsRef.current.visibleSteps, totalSteps)} totalSteps={totalSteps} stepsPerSecond={stepsPerSecond} effFigureName={FIGURE_NAMES[effFigure]} measures={sm.segs.length} />
)}
{showEval && <EvalSuite api={evalApi} onClose={onCloseEval} />}
{toast && (
<div className="fixed bottom-4 left-1/2 z-[80] nx-toast" style={{ transform: "translateX(-50%)" }}>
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
