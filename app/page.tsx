"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { AttachmentPreview } from "./components/AttachmentPreview";
import { ModalProvider, useModal } from "./components/Modal";

// ═══════════════════════════════════════════════════════════════════════════
// TIPOS
// ═══════════════════════════════════════════════════════════════════════════
type Segment = { start: number; end: number; text: string };
type Marker = { id: number; start: number; end: number; title: string; summary: string };
type Mode = "answer" | "markers" | "topics" | "quiz";
type Notice = { level: "error" | "warn" | "info"; text: string };
type ChunkResult = { text: string; segments: Segment[] };
type DictState = "idle" | "live" | "rec" | "busy";
type QuizQ = {
  question: string;
  options: string[];
  correct: number;
  explanation: string;
  source?: {
    kind: "pdf" | "audio" | "video" | "att_audio" | "class";
    fileName: string;
    at: number | null;
    page?: number | null;
    quote: string;
    chunkId: string;
    firstSegIdx?: number | null; // ✅ AÑADIDO: Para saber dónde empezar
    lastSegIdx?: number | null;  // ✅ AÑADIDO: Para saber dónde detenerse
  };
  ref?: string;
  at?: number | null;
};


type Attachment = {
  id: string; name: string; type: "pdf" | "audio" | "video" | "midi";
  size: number; localUrl?: string; b2Key?: string; url?: string; text?: string; pages?: number;
  transcription?: string; segments?: Segment[]; audioDuration?: number;
};

type SessionHistoryItem = {
  id: string; timestamp: string;
  type: "qa" | "task" | "note" | "system_update" | "quiz" | "markers" | "marks";
  title: string; content: string;
  evidences?: Attachment[];
};

type SavedSession = { 
  id: string; title: string; createdAt: string; duration: number; hasTranscript: boolean;
  hasMarkers?: boolean; tags?: string[]; attachmentCount?: number; historyCount?: number;
};

type SaveStatus = "idle" | "saving" | "saved" | "error";
type HistoryFilter = "all" | "qa" | "task" | "note" | "quiz" | "markers" | "marks" | "system";

type ParsedChunk = 
  | { type: 'text'; content: string }
  | { type: 'citation'; kind: 'audio' | 'pdf' | 'midi' | 'video' | 'att_audio'; id: string; label: string; value: any; fragment?: { text: string; page: number; docName: string } };

type Toast = { message: string; type: 'success' | 'error' | 'info' | 'warning' } | null;

type SessionDraft = {
  transcription: string; segments: Segment[]; history: SessionHistoryItem[];
  markers: Marker[]; draftName: string; draftTags: string;
};



// ═══════════════════════════════════════════════════════════════════════════
// CONSTANTES Y HELPERS
// ═══════════════════════════════════════════════════════════════════════════
const MAX_UPLOAD_SECONDS = 7500;
const SAFETY_MARGIN = 30 * 60; // 30 min de margen de seguridad
const WARN_THRESHOLDS = [30, 15, 5]; // minutos antes del límite para alertar
const MIN_EFFECTIVE_TIME = 10 * 60; // mínimo 10 min para que tenga sentido grabar

// ═══════════════════════════════════════════════════════════════════════════
// DETECCIÓN DE CAPACIDAD DEL DISPOSITIVO
// Consumo aprox: ~125 MB por hora de audio procesado (Int16Array mono 16kHz)
// ═══════════════════════════════════════════════════════════════════════════
// AÑADIR: función que considera el tipo de media
const getMaxRecordingTime = (type: "audio" | "video" = "audio"): number => {
  if (typeof window === 'undefined') return 3 * 3600;
  const ua = navigator.userAgent.toLowerCase();
  const isMobile = /android|iphone|ipad|ipod/.test(ua);
  const isIOS = /iphone|ipad|ipod/.test(ua);
  const deviceMemory = (navigator as any).deviceMemory;
  const cores = navigator.hardwareConcurrency || 2;

  // El video consume ~5x más RAM, reducimos el límite proporcionalmente
  const videoFactor = type === "video" ? 0.2 : 1;

  if (!isMobile) return Math.floor(3 * 3600 * videoFactor);
  if (isIOS) {
    if (cores >= 6) return Math.floor(2 * 3600 * videoFactor);
    if (cores >= 4) return Math.floor(90 * 60 * videoFactor);
    return Math.floor(75 * 60 * videoFactor);
  }
  if (deviceMemory !== undefined) {
    if (deviceMemory <= 2) return Math.floor(45 * 60 * videoFactor);
    if (deviceMemory <= 4) return Math.floor(75 * 60 * videoFactor);
    if (deviceMemory <= 6) return Math.floor(105 * 60 * videoFactor);
    return Math.floor(2 * 3600 * videoFactor);
  }
  return Math.floor(60 * 60 * videoFactor);
};

const MAX_RECORDING_TIME = getMaxRecordingTime();
const MAX_SECONDS = Math.max(MIN_EFFECTIVE_TIME, MAX_RECORDING_TIME - SAFETY_MARGIN);


// Helper para mostrar el límite en formato legible
const formatDuration = (seconds: number): string => {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0 && m > 0) return `${h}h ${m}min`;
  if (h > 0) return `${h} hora${h > 1 ? 's' : ''}`;
  return `${m} min`;
};

if (typeof window !== 'undefined' && process.env.NODE_ENV === 'development') {
  console.log(`[Nexus] Dispositivo detectado:`);
  console.log(`  - Máximo teórico: ${formatDuration(MAX_RECORDING_TIME)}`);
  console.log(`  - Límite seguro: ${formatDuration(MAX_SECONDS)}`);
  console.log(`  - deviceMemory: ${(navigator as any).deviceMemory || 'no disponible'} GB`);
  console.log(`  - cores: ${navigator.hardwareConcurrency || 'desconocido'}`);
}





const CHUNK_SECONDS = 120; const PEAK_STEP = 0.2; const LETTERS = ["A", "B", "C", "D"];
const DRAFT_KEY = "nexus-draft";

const fmt = (s: number) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = Math.floor(s % 60);
  return h > 0 ? `${h}:${m.toString().padStart(2, "0")}:${sec.toString().padStart(2, "0")}` : `${m.toString().padStart(2, "0")}:${sec.toString().padStart(2, "0")}`;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const generateDefaultTitle = () => "Sesión del " + new Date().toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" });
const sysEvent = (title: string, content: string): SessionHistoryItem => ({ id: Math.random().toString(36).slice(2, 9), timestamp: new Date().toISOString(), type: "system_update", title, content });
// Referencia clave del quiz: hash determinista del contenido (preguntas en orden)
const quizFingerprint = (qs: QuizQ[]) => {
  const s = JSON.stringify(qs.map((q) => [q.question, q.options, q.correct]));
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return "qz-" + (h >>> 0).toString(36) + "-" + s.length.toString(36);
};

async function decodeToMono(blob: Blob): Promise<{ samples: Int16Array; rate: number }> {
  const buf = await blob.arrayBuffer();
  const Ctx = window.AudioContext || (window as any).webkitAudioContext;
  const ctx = new Ctx({ sampleRate: 16000 });
  try {
    const audio = await ctx.decodeAudioData(buf);
    const n = audio.length, chans = audio.numberOfChannels;
    const data: Float32Array[] = [];
    for (let c = 0; c < chans; c++) data.push(audio.getChannelData(c));
    const out = new Int16Array(n);
    for (let i = 0; i < n; i++) {
      let s = 0; for (let c = 0; c < chans; c++) s += data[c][i];
      s /= chans; s = Math.max(-1, Math.min(1, s));
      out[i] = s < 0 ? s * 32768 : s * 32767;
    }
    return { samples: out, rate: audio.sampleRate };
  } finally { ctx.close(); }
}
function computePeaks(samples: Int16Array, rate: number): number[] {
  const w = Math.max(1, Math.floor(rate * PEAK_STEP)), n = Math.ceil(samples.length / w);
  const peaks = new Array<number>(n);
  for (let k = 0; k < n; k++) {
    let m = 0; const end = Math.min(samples.length, (k + 1) * w);
    for (let j = k * w; j < end; j++) { const a = Math.abs(samples[j]); if (a > m) m = a; }
    peaks[k] = Math.min(1, (m / 32768) * 3);
  }
  return peaks;
}
function planChunks(peaks: number[], duration: number): [number, number][] {
  const plan: [number, number][] = []; let start = 0;
  while (duration - start > CHUNK_SECONDS) {
    const target = start + CHUNK_SECONDS, fromIdx = Math.floor((target - 10) / PEAK_STEP), toIdx = Math.floor(target / PEAK_STEP);
    let bestIdx = toIdx, bestVal = Infinity;
    for (let i = fromIdx; i <= toIdx; i++) { const v = peaks[i] ?? 0; if (v < bestVal) { bestVal = v; bestIdx = i; } }
    const cut = Math.min(target, bestIdx * PEAK_STEP); plan.push([start, cut]); start = cut;
  }
  plan.push([start, duration]); return plan;
}
function wavBlob(samples: Int16Array, rate: number, from: number, to: number): Blob {
  const slice = samples.subarray(from, to), len = slice.length * 2;
  const buf = new ArrayBuffer(44 + len), v = new DataView(buf);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, "RIFF"); v.setUint32(4, 36 + len, true); str(8, "WAVE"); str(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, "data"); v.setUint32(40, len, true); new Int16Array(buf, 44).set(slice);
  return new Blob([buf], { type: "audio/wav" });
}

// ═══════════════════════════════════════════════════════════════════════════
// ICONOS SVG
// ═══════════════════════════════════════════════════════════════════════════
const PlayIcon = ({ size = 18 }: { size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M8 5v14l11-7z" /></svg>);
const PauseIcon = ({ size = 18 }: { size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M6 5h4v14H6zM14 5h4v14h-4z" /></svg>);
const StopIcon = () => (<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden><rect x="6" y="6" width="12" height="12" rx="2.5" /></svg>);
const MicIcon = ({ size = 18 }: { size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v4" /></svg>);
const SendIcon = () => (<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 19V5M5 12l7-7 7 7" /></svg>);
const UploadIcon = () => (<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 16V4M6 10l6-6 6 6M5 20h14" /></svg>);
const ChevronIcon = () => (<svg className="h-4 w-4 shrink-0 transition-transform group-open:rotate-90" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 6l6 6-6 6" /></svg>);
const Spinner = ({ className = "" }: { className?: string }) => (<div className={`h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-violet-600 border-t-transparent ${className}`} />);
const SunIcon = ({ size = 20 }: { size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="12" cy="12" r="5" /><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" /></svg>);
const MoonIcon = ({ size = 20 }: { size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" /></svg>);
const SpeakerIcon = ({ size = 18 }: { size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" /><path d="M15.54 8.46a5 5 0 0 1 0 7.07" /><path d="M19.07 4.93a10 10 0 0 1 0 14.14" /></svg>);
const CheckIcon = () => (<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12l5 5L20 7" /></svg>);
const CrossIcon = () => (<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>);
const RefreshIcon = ({ size = 16 }: { size?: number }) => (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M23 4v6h-6M1 20v-6h6" /><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" /></svg>);
const CloseIcon = () => (<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6L6 18M6 6l12 12" /></svg>);

const FileIcon = ({ type }: { type: string }) => {
  if (type === "pdf") return <span className="text-red-500 font-bold text-xs">PDF</span>;
  if (type === "video") return <span className="text-blue-500 font-bold text-xs">VID</span>;
  if (type === "midi") return <span className="text-purple-500 font-bold text-xs">MIDI</span>;
  return <span className="text-amber-500 font-bold text-xs">AUD</span>;
};

// ═══════════════════════════════════════════════════════════════════════════
// WAVEFORM
// ═══════════════════════════════════════════════════════════════════════════
function Waveform({ peaks, version, duration, currentTime, markers, activeId, onSeek, dark, live = false, height = 56 }: { peaks: number[]; version: number; duration: number; currentTime: number; markers: Marker[]; activeId: number | null; onSeek?: (t: number) => void; dark: boolean; live?: boolean; height?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const total = duration > 0 ? duration : peaks.length * PEAK_STEP || 1;

  

  useEffect(() => {
    const c = ref.current; if (!c || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setWidth(c.clientWidth)); ro.observe(c); return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const c = ref.current; if (!c) return;
    const dpr = window.devicePixelRatio || 1, w = c.clientWidth, h = height;
    c.width = w * dpr; c.height = h * dpr;
    const ctx = c.getContext("2d"); if (!ctx) return;
    ctx.scale(dpr, dpr); ctx.clearRect(0, 0, w, h);
    const idle = dark ? "#52525b" : "#d4d4d8";

    if (live) {
      const n = Math.floor(w / 4), slice = peaks.slice(-n); ctx.fillStyle = "#ef4444";
      slice.forEach((p, i) => { const bh = Math.max(3, p * h * 0.95), x = w - (slice.length - i) * 4; ctx.beginPath(); ctx.roundRect(x, (h - bh) / 2, 2.5, bh, 1.25); ctx.fill(); });
      return;
    }
    markers.forEach((m) => { ctx.fillStyle = m.id === activeId ? "rgba(124,58,237,0.28)" : "rgba(124,58,237,0.12)"; ctx.beginPath(); ctx.roundRect((m.start / total) * w, 0, Math.max(((m.end - m.start) / total) * w, 3), h, 4); ctx.fill(); });
    const bars = Math.max(1, Math.floor(w / 4)), playedX = (currentTime / total) * w;
    for (let i = 0; i < bars; i++) {
      const a = Math.floor((i / bars) * peaks.length), b = Math.max(a + 1, Math.floor(((i + 1) / bars) * peaks.length));
      let max = 0; for (let j = a; j < b && j < peaks.length; j++) if (peaks[j] > max) max = peaks[j];
      const bh = Math.max(3, max * h * 0.92), x = i * 4;
      ctx.fillStyle = x < playedX ? "#7c3aed" : idle; ctx.beginPath(); ctx.roundRect(x, (h - bh) / 2, 2.5, bh, 1.25); ctx.fill();
    }
    if (currentTime > 0) { ctx.fillStyle = "#7c3aed"; ctx.fillRect(playedX, 0, 2, h); }
  }, [peaks, version, total, currentTime, markers, activeId, height, live, width, dark]);

  return <canvas ref={ref} style={{ width: "100%", height }} className={`block touch-manipulation ${onSeek ? "cursor-pointer" : ""}`} onClick={(e) => { if (!onSeek) return; const rect = e.currentTarget.getBoundingClientRect(); onSeek(((e.clientX - rect.left) / rect.width) * total); }} />;
}

const focusRing = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-black";
const primaryBtn = `inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-violet-600 px-5 text-sm font-semibold text-white transition hover:bg-violet-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40 ${focusRing}`;
const linkBtn = `rounded-md py-1 text-xs text-zinc-500 transition hover:text-zinc-900 dark:hover:text-zinc-100 ${focusRing}`;

// ═══════════════════════════════════════════════════════════════════════════
// COMPONENTE PRINCIPAL
// ═══════════════════════════════════════════════════════════════════════════
export default function Home() {
  return <ModalProvider><HomeInner /></ModalProvider>;
}


// ═══════════════════════════════════════════════════════════════════════════
// SCROLL AREA CON FADE (degradado arriba/abajo que aparece solo si hay scroll)
// ═══════════════════════════════════════════════════════════════════════════
function ScrollArea({
  children,
  className = "",
  maxHeight = "60vh",
  dark = false,
}: {
  children: React.ReactNode;
  className?: string;
  maxHeight?: string;
  dark?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [canUp, setCanUp] = useState(false);
  const [canDown, setCanDown] = useState(false);

  const update = () => {
    const el = ref.current;
    if (!el) return;
    setCanUp(el.scrollTop > 4);
    setCanDown(el.scrollTop + el.clientHeight < el.scrollHeight - 4);
  };

  useEffect(() => {
    update();
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [children]);

  const fromBg = dark ? "from-zinc-900/60" : "from-zinc-50";

  return (
    <div className={`relative ${className}`}>
      {canUp && (
        <div
          className={`pointer-events-none absolute inset-x-0 top-0 z-10 h-6 bg-gradient-to-b ${fromBg} to-transparent transition-opacity`}
          aria-hidden
        />
      )}
      <div
        ref={ref}
        onScroll={update}
        style={{ maxHeight }}
        className="overflow-y-auto overscroll-contain [scrollbar-width:thin]"
      >
        {children}
      </div>
      {canDown && (
        <div
          className={`pointer-events-none absolute inset-x-0 bottom-0 z-10 h-6 bg-gradient-to-t ${fromBg} to-transparent transition-opacity`}
          aria-hidden
        />
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// PANEL ACORDEÓN CON ANIMACIÓN SUAVE (CSS Grid)
// ═══════════════════════════════════════════════════════════════════════════
function Panel({
  open,
  onToggle,
  title,
  badge,
  children,
}: {
  open: boolean;
  onToggle: () => void;
  title: React.ReactNode;
  badge?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-3xl border border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900/60 overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        className={`flex w-full min-h-[3rem] cursor-pointer items-center justify-between px-5 py-4 text-sm font-medium text-zinc-600 transition hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 ${focusRing}`}
        aria-expanded={open}
      >
        <span className="flex items-center gap-2">
          <span>{title}</span>
          {badge !== undefined && badge !== null && badge !== 0 ? (
            <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-medium text-violet-700 dark:bg-violet-950 dark:text-violet-300">
              {badge}
            </span>
          ) : null}
        </span>
        <span
          className="shrink-0 transition-transform duration-300 ease-in-out"
          style={{ transform: open ? "rotate(90deg)" : "rotate(0deg)" }}
        >
          <ChevronIcon />
        </span>
      </button>
      <div
        className="grid transition-[grid-template-rows] duration-300 ease-in-out"
        style={{ gridTemplateRows: open ? "1fr" : "0fr" }}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="space-y-3 px-5 pb-5 pt-1">{children}</div>
        </div>
      </div>
    </section>
  );
}





function HomeInner() {
  const modal = useModal();
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [themeReady, setThemeReady] = useState(false);

  useEffect(() => {
    let dark = false;
    try { const saved = localStorage.getItem("theme"); dark = saved ? saved === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches; } catch {}
    setIsDarkMode(dark); setThemeReady(true);
  }, []);
  useEffect(() => {
    if (!themeReady) return;
    document.documentElement.classList.toggle("dark", isDarkMode);
    try { localStorage.setItem("theme", isDarkMode ? "dark" : "light"); } catch {}
  }, [isDarkMode, themeReady]);

  const [mediaType, setMediaType] = useState<"audio" | "video">("audio");
  const [effectiveMaxSeconds, setEffectiveMaxSeconds] = useState(getMaxRecordingTime("audio") - SAFETY_MARGIN);
  const videoRef = useRef<HTMLVideoElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);

  // ── Grabación y audio ──────────────────────────────────────────────────────
  const [isRecording, setIsRecording] = useState(false);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [recordingTime, setRecordingTime] = useState(0);
  const [preparing, setPreparing] = useState(false);
  const [prepareError, setPrepareError] = useState("");
  const [audioReady, setAudioReady] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processStatus, setProcessStatus] = useState("");
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [transcribeError, setTranscribeError] = useState("");
  const [transcription, setTranscription] = useState("");
  const [segments, setSegments] = useState<Segment[]>([]);
  const [customPrompt, setCustomPrompt] = useState("");
  const [mode, setMode] = useState<Mode>("answer");
  const [copied, setCopied] = useState("");

  // ── Persistencia ───────────────────────────────────────────────────────────
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const [saveError, setSaveError] = useState("");
  const [saveWarning, setSaveWarning] = useState("");
  const [sessions, setSessions] = useState<SavedSession[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionsError, setSessionsError] = useState("");
  const [openingId, setOpeningId] = useState("");
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [draftTags, setDraftTags] = useState("");
  const [saveProgress, setSaveProgress] = useState("");

  const sessionIdRef = useRef(""); const audioKeyRef = useRef(""); const audioTypeRef = useRef("");
  const titleRef = useRef(""); const createdAtRef = useRef(""); const durationRef = useRef(0);
  const transcriptRef = useRef<{ text: string; segments: Segment[] }>({ text: "", segments: [] });

  // ── Reproductor principal / marcadores ─────────────────────────────────────
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [peaksVersion, setPeaksVersion] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [markers, setMarkers] = useState<Marker[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [markersLoading, setMarkersLoading] = useState(false);
  const [markersError, setMarkersError] = useState("");
  const [marksSavedId, setMarksSavedId] = useState<string | null>(null);
  const [savingMarks, setSavingMarks] = useState(false);
  const markersReqRef = useRef(0);
  const lastTopicsRef = useRef<Marker[]>([]);
  const lastMarksQueryRef = useRef("");

  // ── Quiz ───────────────────────────────────────────────────────────────────
  const [quiz, setQuiz] = useState<QuizQ[]>([]);
  const [answers, setAnswers] = useState<(number | null)[]>([]);
  const [qIndex, setQIndex] = useState(0);
  const [quizLoading, setQuizLoading] = useState(false);
  const [quizError, setQuizError] = useState("");
  const quizReqRef = useRef(0);
  const [isQuizFromHistory, setIsQuizFromHistory] = useState(false);
  const isQuizSaved = (qs: QuizQ[]) => {
  if (qs.length === 0) return false;
  const id = quizFingerprint(qs);
  return sessionHistory.some((h) => {
    if (h.type !== "quiz") return false;
        try {
          const d = JSON.parse(h.content);
          if (d.quizId) return d.quizId === id;
          // compatibilidad: quizzes viejos guardados sin quizId
          if (Array.isArray(d.questions)) return quizFingerprint(d.questions) === id;
          return false;
        } catch { return false; }
      });
    };

  // ── Conectividad / dictado ─────────────────────────────────────────────────
  const [online, setOnline] = useState(true);
  const [health, setHealth] = useState<{ groq: boolean; gemini: boolean } | null>(null);
  const [micLost, setMicLost] = useState(false);
  const [batteryLow, setBatteryLow] = useState(false);
  const [dictState, setDictState] = useState<DictState>("idle");
  const [canDictate, setCanDictate] = useState(false);
  const recognitionRef = useRef<any>(null);
  const dictFallbackRef = useRef(false);
  const dictRecRef = useRef<MediaRecorder | null>(null);
  const dictTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const liveStartRef = useRef(0);
  const liveGotResultRef = useRef(false);
  const liveStoppedByUserRef = useRef(false);

  // ── Historial / citas / adjuntos ───────────────────────────────────────────
  const [sessionHistory, setSessionHistory] = useState<SessionHistoryItem[]>([]);
  // Espejo del historial: permite leer el valor más reciente dentro de funciones async largas
  const sessionHistoryRef = useRef<SessionHistoryItem[]>([]);
  useEffect(() => { sessionHistoryRef.current = sessionHistory; }, [sessionHistory]);
  const [parsedCitations, setParsedCitations] = useState<ParsedChunk[]>([]);
  const [toast, setToast] = useState<Toast>(null);
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>("all");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const hasTranscribedAttachments = attachments.some(
    a => (a.type === "audio" || a.type === "video") && !!a.transcription?.trim()
  );
  const [readingFiles, setReadingFiles] = useState(false);
  const [attachmentModalData, setAttachmentModalData] = useState<Attachment | null>(null);
  const [pdfCitationModalData, setPdfCitationModalData] = useState<{ fragment: { text: string; page: number; docName: string }; allCitations: ParsedChunk[] } | null>(null);
  const [pdfView, setPdfView] = useState<"fragment" | "document">("fragment");
  const [quickSaving, setQuickSaving] = useState(false);

  const supportingFilesRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const promptRef = useRef<HTMLTextAreaElement>(null);

  

  const peaksRef = useRef<number[]>([]);
  const audioRef = useRef<HTMLAudioElement>(null);
  const queueRef = useRef<Marker[]>([]);
  const activeRef = useRef<Marker | null>(null);
  const samplesRef = useRef<{ samples: Int16Array; rate: number } | null>(null);
  const planRef = useRef<[number, number][]>([]);
  const resultsRef = useRef<(ChunkResult | null)[]>([]);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const peakTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const startTimeRef = useRef(0);
  const wakeRef = useRef<any>(null);
  const shownWarningsRef = useRef<Set<number>>(new Set());
  const targetEndTimeRef = useRef<number | null>(null);

  // ═════════════════════════════════════════════════════════════════════════
  // HELPERS GLOBALES
  // ═════════════════════════════════════════════════════════════════════════
  const showError = useCallback((title: string, err: unknown) => {
    modal.alert({ title, message: err instanceof Error ? err.message : "Fallo de conexión.", variant: "danger" });
  }, [modal]);

  const hasUnsavedWork =
    !!audioBlob || !!transcription || sessionHistory.length > 0 ||
    markers.length > 0 || attachments.length > 0 ||
    parsedCitations.length > 0 || quiz.length > 0;

    const confirmExitIfNeeded = async (): Promise<boolean> => {
    // Caso urgente: archivos subiendo
    if (readingFiles) {
      const ok = await modal.confirm({
        title: "Archivos subiendo",
        message: "Hay archivos subiendo a la nube. Si sales ahora, se interrumpirá la subida y se perderán. ¿Continuar de todos modos?",
        confirmText: "Sí, interrumpir",
        variant: "danger"
      });
      return ok;
    }
    
    // Caso urgente: análisis en curso
    if (isProcessing) {
      const ok = await modal.confirm({
        title: "Análisis en curso",
        message: "La IA está procesando tu solicitud. Si sales ahora, se perderá la respuesta. ¿Continuar?",
        confirmText: "Sí, cancelar análisis",
        variant: "danger"
      });
      return ok;
    }
    
    // Caso urgente: guardando en la nube
    if (saveStatus === "saving") {
      const ok = await modal.confirm({
        title: "Guardando archivos",
        message: "Hay archivos subiendo a la nube. Si sales ahora, se perderán. ¿Continuar?",
        confirmText: "Sí, salir",
        variant: "warning"
      });
      return ok;
    }
    
    // Caso normal: trabajo sin guardar
    if (hasUnsavedWork && saveStatus !== "saved") {
      const items: string[] = [];
      if (audioBlob) items.push("audio sin guardar");
      if (transcription) items.push("transcripción");
      if (parsedCitations.length > 0) items.push("respuesta de IA sin guardar");
      if (quiz.length > 0) items.push("quiz en progreso");
      if (sessionHistory.length > 0) items.push("historial local");
      if (markers.length > 0) items.push("marcadores");
      if (attachments.length > 0) items.push("archivos de apoyo");
      
      const message = items.length > 0
        ? `Tienes ${items.join(", ")} sin guardar en la nube. Si sales, se perderán definitivamente.`
        : "Tienes cambios sin guardar. Si sales, se perderán.";
      
      const ok = await modal.confirm({
        title: "¿Descartar sesión actual?",
        message,
        confirmText: "Sí, descartar todo",
        variant: "danger"
      });
      return ok;
    }
    
    return true;
  };

  // ═════════════════════════════════════════════════════════════════════════
  // EFECTOS GENERALES
  // ═════════════════════════════════════════════════════════════════════════

  useEffect(() => {
    const maxRec = getMaxRecordingTime(mediaType);
    const safe = Math.max(MIN_EFFECTIVE_TIME, maxRec - SAFETY_MARGIN);
    setEffectiveMaxSeconds(safe);
  }, [mediaType]);

  
useEffect(() => {
  const maxRec = getMaxRecordingTime(mediaType);
  const safe = Math.max(MIN_EFFECTIVE_TIME, maxRec - SAFETY_MARGIN);
  setEffectiveMaxSeconds(safe);
}, [mediaType]); 


  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 3500); return () => clearTimeout(t); }, [toast]);
  useEffect(() => { return () => { if (typeof window !== "undefined" && window.speechSynthesis) window.speechSynthesis.cancel(); }; }, []);

  const checkHealth = async () => { try { const r = await fetch("/api/health", { cache: "no-store" }); setHealth(await r.json()); } catch { setHealth(null); } };

  useEffect(() => {
    setCanDictate(typeof MediaRecorder !== "undefined"); setOnline(navigator.onLine);
    const on = () => { setOnline(true); checkHealth(); }, off = () => setOnline(false);
    window.addEventListener("online", on); window.addEventListener("offline", off); checkHealth();
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);

  // FIX #8: advertir al cerrar la pestaña con trabajo sin guardar (diálogo nativo)
  useEffect(() => {
const need = isRecording || isProcessing || preparing || readingFiles || saveStatus === "saving" || (hasUnsavedWork && saveStatus !== "saved");
if (!need) return;
const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
window.addEventListener("beforeunload", h); return () => window.removeEventListener("beforeunload", h);
}, [isRecording, isProcessing, preparing, readingFiles, saveStatus, hasUnsavedWork]);

  // FIX #8: red de seguridad — ofrecer recuperar el borrador local al entrar
  useEffect(() => {
    let cancelled = false;
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const d = JSON.parse(raw) as SessionDraft;
      if (!d || (!d.transcription && !(d.history || []).length && !(d.markers || []).length)) return;
      (async () => {
        const ok = await modal.confirm({
          title: "Sesión sin guardar",
          message: `Encontré un borrador de "${d.draftName || "sesión sin nombre"}" que nunca se guardó en la nube. ¿Quieres recuperarlo?`,
          confirmText: "Recuperar", cancelText: "Descartar", variant: "warning",
        });
        if (cancelled) return;
        if (!ok) { try { localStorage.removeItem(DRAFT_KEY); } catch {} return; }
        const text = String(d.transcription || ""); const segs = Array.isArray(d.segments) ? d.segments : [];
        setTranscription(text); setSegments(segs); transcriptRef.current = { text, segments: segs };
        setSessionHistory(Array.isArray(d.history) ? d.history : []);
        setMarkers(Array.isArray(d.markers) ? d.markers : []);
        if (d.draftName) { setDraftName(d.draftName); titleRef.current = d.draftName; }
        if (d.draftTags) setDraftTags(d.draftTags);
        setToast({ message: "📝 Borrador recuperado. No olvides guardar la sesión en la nube.", type: "info" });
      })();
    } catch { /* borrador corrupto: ignorar */ }
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // FIX #8: autosave del borrador local mientras hay trabajo sin guardar
  useEffect(() => {
    if (!hasUnsavedWork || saveStatus === "saved") return;
    const t = setTimeout(() => {
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify({
          transcription, segments, history: sessionHistory, markers, draftName, draftTags,
        } satisfies SessionDraft));
      } catch {}
    }, 800);
    return () => clearTimeout(t);
  }, [transcription, segments, sessionHistory, markers, draftName, draftTags, hasUnsavedWork, saveStatus]);

  useEffect(() => {
    if (saveStatus === "saved") { try { localStorage.removeItem(DRAFT_KEY); } catch {} }
  }, [saveStatus]);

  useEffect(() => {
    if (!isRecording) { setBatteryLow(false); return; }
    let battery: any;
    const update = () => setBatteryLow(!!battery && battery.level <= 0.15 && !battery.charging);
    (navigator as any).getBattery?.().then((b: any) => { battery = b; update(); b.addEventListener("levelchange", update); b.addEventListener("chargingchange", update); }).catch(() => {});
    return () => { if (battery) { battery.removeEventListener("levelchange", update); battery.removeEventListener("chargingchange", update); } };
  }, [isRecording]);

  useEffect(() => {
    return () => { if (audioUrl) URL.revokeObjectURL(audioUrl); if (timerRef.current) clearInterval(timerRef.current); if (peakTimerRef.current) clearInterval(peakTimerRef.current); recognitionRef.current?.stop(); };
  }, [audioUrl]);

  useEffect(() => { const el = promptRef.current; if (!el) return; el.style.height = "auto"; el.style.height = Math.min(el.scrollHeight, 160) + "px"; }, [customPrompt, mode]);

  // Alertas progresivas al acercarse al límite seguro de grabación
  useEffect(() => {
    if (!isRecording) return;
    const remaining = MAX_SECONDS - recordingTime;
    if (remaining < 0) return;
    
    for (const threshold of WARN_THRESHOLDS) {
      const thresholdSec = threshold * 60;
      // Disparar cuando estamos en la ventana de 2 segundos del umbral
      if (remaining <= thresholdSec && remaining > thresholdSec - 2 && !shownWarningsRef.current.has(threshold)) {
        shownWarningsRef.current.add(threshold);
        setToast({ 
          message: `⚠️ Quedan ${threshold} min antes del límite seguro de grabación`, 
          type: 'warning' 
        });
      }
    }
  }, [isRecording, recordingTime]);

  // ═════════════════════════════════════════════════════════════════════════
  // PDF: EXTRACCIÓN DE TEXTO
  // ═════════════════════════════════════════════════════════════════════════
  const extractPdfText = async (file: File) => {
      const pdfjs = await import("pdfjs-dist"); pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      const data = new Uint8Array(await file.arrayBuffer()); const pdf = await pdfjs.getDocument({ data }).promise;
      let text = "";
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i); const content = await page.getTextContent();
        const pageText = content.items.map((it: any) => ("str" in it ? it.str : "")).join(" ");
        text += `\n[Página ${i}]\n${pageText}`;
      }
      return { text: text.trim(), pages: pdf.numPages };
    };

  const extractAudioFromVideo = async (videoFile: File): Promise<{ samples: Int16Array; rate: number; duration: number }> => {
  const arrayBuffer = await videoFile.arrayBuffer();
  const Ctx = window.AudioContext || (window as any).webkitAudioContext;
  const ctx = new Ctx({ sampleRate: 16000 });
  try {
    const audio = await ctx.decodeAudioData(arrayBuffer);
    const n = audio.length, chans = audio.numberOfChannels;
    const data: Float32Array[] = [];
    for (let c = 0; c < chans; c++) data.push(audio.getChannelData(c));
    const out = new Int16Array(n);
    for (let i = 0; i < n; i++) {
      let s = 0; for (let c = 0; c < chans; c++) s += data[c][i];
      s /= chans; s = Math.max(-1, Math.min(1, s));
      out[i] = s < 0 ? s * 32768 : s * 32767;
    }
    return { samples: out, rate: audio.sampleRate, duration: audio.duration };
  } finally { ctx.close(); }
  };

  const [openPanel, setOpenPanel] = useState<"tools" | "transcript" | "history" | "files" | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // ═════════════════════════════════════════════════════════════════════════
  // ADJUNTOS
  // ═════════════════════════════════════════════════════════════════════════
  const togglePanel = (p: "tools" | "transcript" | "history" | "files") =>
  setOpenPanel((cur) => (cur === p ? null : p));

  const toggleExpanded = (id: string) =>
  setExpandedId((cur) => (cur === id ? null : id));

  const handleSupportingFilesChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
  const files = Array.from(e.target.files || []);
  if (supportingFilesRef.current) supportingFilesRef.current.value = "";
  if (files.length === 0) return;
  
  setReadingFiles(true);
  const newAttachments: Attachment[] = []; 
  const pairs: { file: File; att: Attachment }[] = [];
  
  for (const file of files) {
    const id = Math.random().toString(36).slice(2, 9); 
    // 1. Creamos la URL local SIEMPRE, antes de intentar cualquier decodificación
    const localUrl = URL.createObjectURL(file); 
    let att: Attachment;

    // 2. PDF
    if (file.type === "application/pdf" || file.name.endsWith(".pdf")) {
      try {
        const { text, pages } = await extractPdfText(file);
        if (text.replace(/\[Página \d+\]/g, "").trim().length < 50) {
          await modal.alert({ title: "PDF no legible", message: `"${file.name}" parece escaneado.`, variant: "warning" });
          continue; // Los PDFs ilegibles sí se descartan
        }
        att = { id, name: file.name, type: "pdf", size: file.size, text, pages, localUrl };
      } catch {
        await modal.alert({ title: "Error", message: `No se pudo leer "${file.name}".`, variant: "danger" });
        continue;
      }
    } 
    // 3. MIDI (Verificación estricta por extensión para evitar el EncodingError)
    else if (file.name.endsWith(".mid") || file.name.endsWith(".midi") || file.type === "audio/midi") {
      att = { id, name: file.name, type: "midi", size: file.size, localUrl };
    } 
    // 4. Video
    else if (file.type.startsWith("video/")) {
      try {
        setProcessStatus(`Extrayendo audio de ${file.name}...`);
        const { samples, rate, duration } = await extractAudioFromVideo(file);
        setProcessStatus(`Transcribiendo ${file.name}...`);
        const { text, segments } = await transcribeAttachmentChunks(samples, rate, (done, total, label) => {
          setProcessStatus(`${file.name}: ${label}`);
        });
        att = { id, name: file.name, type: "video", size: file.size, localUrl, transcription: text, segments, audioDuration: duration };
        setToast({ message: `✅ Video transcrito: ${file.name}`, type: 'success' });
      } catch (err) {
        // <-- CAMBIO CLAVE: Ya NO usamos 'continue'. Lo agregamos sin transcripción.
        console.warn(`Fallo al transcribir video ${file.name}:`, err);
        att = { id, name: file.name, type: "video", size: file.size, localUrl };
        setToast({ message: `⚠️ ${file.name} añadido sin transcripción (formato no soportado)`, type: 'warning' });
      }
    } 
    // 5. Audio
    else if (file.type.startsWith("audio/")) {
      try {
        setProcessStatus(`Transcribiendo ${file.name}...`);
        const { samples, rate } = await decodeToMono(file);
        const duration = samples.length / rate;
        const { text, segments } = await transcribeAttachmentChunks(samples, rate, (done, total, label) => {
          setProcessStatus(`${file.name}: ${label}`);
        });
        att = { id, name: file.name, type: "audio", size: file.size, localUrl, transcription: text, segments, audioDuration: duration };
        setToast({ message: `✅ Audio transcrito: ${file.name}`, type: 'success' });
      } catch (err) {
        // <-- CAMBIO CLAVE: Ya NO usamos 'continue'. Lo agregamos sin transcripción.
        console.warn(`Fallo al transcribir audio ${file.name}:`, err);
        att = { id, name: file.name, type: "audio", size: file.size, localUrl };
        setToast({ message: `⚠️ ${file.name} añadido sin transcripción (formato no soportado)`, type: 'warning' });
      }
    } 
    // 6. Otros
    else {
      await modal.alert({ title: "Tipo no soportado", message: file.name, variant: "warning" });
      continue;
    }
    
    // Si llegamos aquí, el objeto 'att' es válido y se agrega a la lista
    newAttachments.push(att);
    pairs.push({ file, att });
  }
  
  const baseIndex = attachments.length;
  const merged0 = [...attachments, ...newAttachments];
  setAttachments(merged0);
  setReadingFiles(false);
  setProcessStatus("");
  
  // Subida a la nube si la sesión ya está guardada
  if (saveStatus === "saved" && sessionIdRef.current && pairs.length > 0) {
    setSaveStatus("saving"); setSaveWarning(""); setSaveProgress("Actualizando sesión...");
    try {
      const keys = new Map<string, string>(); const failed: string[] = [];
      for (let i = 0; i < pairs.length; i++) {
        try {
          const b2Key = await uploadSupportingFile(pairs[i].att, sessionIdRef.current, baseIndex + i, pairs[i].file);
          keys.set(pairs[i].att.id, b2Key);
        } catch { failed.push(pairs[i].att.name); }
      }
      const merged = merged0.map(a => keys.has(a.id) ? { ...a, b2Key: keys.get(a.id), localUrl: a.localUrl } : a);
      const okNames = pairs.filter(p => keys.has(p.att.id) || p.att.type === "pdf" || p.att.type === "midi").map(p => p.att.name);
      
      let hist = sessionHistory;
      if (okNames.length > 0) hist = [...sessionHistory, sysEvent("Archivos agregados", `Se añadieron: ${okNames.join(", ")}`)];
      
      const tags = draftTags.split(",").map(t => t.trim()).filter(Boolean);
      await saveSession(tags, merged.filter(a => a.b2Key || a.type === "pdf" || a.type === "midi"), hist, markers);
      
      setAttachments(merged); setSessionHistory(hist);
      if (failed.length) setSaveWarning(`No se pudo subir: ${failed.join(", ")}`);
      else setToast({ message: `✅ ${okNames.length} archivo(s) guardado(s)`, type: 'success' });
      
      setSaveStatus("saved"); refreshSessions();
    } catch (err) {
      setSaveStatus("error"); showError("No se pudieron guardar los archivos", err);
    } finally { setSaveProgress(""); }
  } else if (pairs.length > 0) {
    setToast({ message: `📎 ${pairs.length} archivo(s) añadido(s) localmente`, type: 'info' });
  }
};

  const removeAttachment = async (id: string) => {
    const attToRemove = attachments.find(a => a.id === id);
    setAttachments((prev) => { const att = prev.find((a) => a.id === id); if (att?.localUrl) URL.revokeObjectURL(att.localUrl); return prev.filter((a) => a.id !== id); });
    if (saveStatus === "saved" && sessionIdRef.current && attToRemove) {
      const updated = attachments.filter(a => a.id !== id);
      const hist = [...sessionHistory, sysEvent("Archivo eliminado", `Se eliminó: ${attToRemove.name}`)];
      setSessionHistory(hist);
      try {
        await saveSession(draftTags.split(",").map(t => t.trim()).filter(Boolean), updated.filter(a => a.b2Key || a.type === "pdf"), hist, markers);
        setToast({ message: "✅ Archivo eliminado", type: 'success' }); refreshSessions();
      } catch (err) { showError("No se pudo actualizar la sesión", err); }
    }
  };

  // ═════════════════════════════════════════════════════════════════════════
// EVIDENCIAS PARA TAREAS (Reutiliza la lógica de Attachment existente)
// ═════════════════════════════════════════════════════════════════════════
/*const handleAddTaskEvidence = async (taskId: string, fileList: FileList | null) => {
  if (!fileList || fileList.length === 0) return;
  const files = Array.from(fileList);
  setReadingFiles(true);

  const newEvidences: Attachment[] = [];
  for (const file of files) {
    const id = Math.random().toString(36).slice(2, 9);
    const localUrl = URL.createObjectURL(file);
    let att: Attachment;

    try {
      // 1. PDF
      if (file.type === "application/pdf" || file.name.endsWith(".pdf")) {
        const { text, pages } = await extractPdfText(file);
        att = { id, name: file.name, type: "pdf", size: file.size, text, pages, localUrl };
      }
      // 2. MIDI (ANTES que audio para evitar EncodingError)
      else if (file.name.endsWith(".mid") || file.name.endsWith(".midi") || file.type === "audio/midi") {
        att = { id, name: file.name, type: "midi", size: file.size, localUrl };
      }
      // 3. Video
      else if (file.type.startsWith("video/")) {
        try {
          setProcessStatus(`Procesando ${file.name}...`);
          const { samples, rate, duration } = await extractAudioFromVideo(file);
          const { text, segments } = await transcribeAttachmentChunks(samples, rate, () => {});
          att = { id, name: file.name, type: "video", size: file.size, localUrl, transcription: text, segments, audioDuration: duration };
        } catch (err) {
          console.warn(`Fallo al transcribir video ${file.name}:`, err);
          att = { id, name: file.name, type: "video", size: file.size, localUrl };
          setToast({ message: `⚠️ ${file.name} añadido sin transcripción`, type: 'warning' });
        }
      }
      // 4. Audio
      else if (file.type.startsWith("audio/")) {
        try {
          setProcessStatus(`Transcribiendo ${file.name}...`);
          const { samples, rate } = await decodeToMono(file);
          const { text, segments } = await transcribeAttachmentChunks(samples, rate, () => {});
          att = { id, name: file.name, type: "audio", size: file.size, localUrl, transcription: text, segments, audioDuration: samples.length / rate };
        } catch (err) {
          console.warn(`Fallo al transcribir audio ${file.name}:`, err);
          att = { id, name: file.name, type: "audio", size: file.size, localUrl };
          setToast({ message: `⚠️ ${file.name} añadido sin transcripción`, type: 'warning' });
        }
      }
      else {
        URL.revokeObjectURL(localUrl);
        continue;
      }
      newEvidences.push(att);
    } catch (err) {
      console.error("Error procesando evidencia:", err);
      URL.revokeObjectURL(localUrl);
    }
  }

  setReadingFiles(false);
  setProcessStatus("");
  if (newEvidences.length === 0) return;

  // ═══════════════════════════════════════════════════════════════
  // PASO 1: Actualizar estado local INMEDIATAMENTE (para todas las evidencias)
  // ═══════════════════════════════════════════════════════════════
  const updatedHistory = sessionHistory.map(item => 
    item.id === taskId 
      ? { ...item, evidences: [...(item.evidences || []), ...newEvidences] }
      : item
  );
  setSessionHistory(updatedHistory);

  // ═══════════════════════════════════════════════════════════════
  // PASO 2: Si la sesión está guardada, subir a la nube
  // ═══════════════════════════════════════════════════════════════
  if (saveStatus === "saved" && sessionIdRef.current) {
    setSaveStatus("saving");
    try {
      // Subir SOLO audio/video a B2 (PDFs y MIDIs solo guardan metadatos)
      const evidencesWithKeys = await Promise.all(
        newEvidences.map(async (att) => {
          if (att.type === "audio" || att.type === "video") {
            try {
              const blob = await (await fetch(att.localUrl!)).blob();
              const b2Key = await uploadSupportingFile(
                att, 
                sessionIdRef.current!, 
                Date.now() + Math.floor(Math.random() * 1000), 
                blob
              );
              return { ...att, b2Key };
            } catch (err) {
              console.warn(`No se pudo subir ${att.name}:`, err);
              return att; // Se guarda sin b2Key
            }
          }
          return att; // PDFs y MIDIs no se suben a B2
        })
      );

      // Construir historial final con las evidencias actualizadas
      const finalHistory = updatedHistory.map(item => 
        item.id === taskId 
          ? { 
              ...item, 
              evidences: [
                ...(item.evidences || []).filter(e => !newEvidences.some(n => n.id === e.id)),
                ...evidencesWithKeys
              ]
            }
          : item
      );

      // Guardar TODO en la nube (una sola llamada)
      await saveSession(
        draftTags.split(",").map(t => t.trim()).filter(Boolean),
        attachments,
        finalHistory,
        markers
      );

      // Actualizar estado local con las claves de B2
      setSessionHistory(finalHistory);
      setSaveStatus("saved");
      setToast({ message: `✅ ${newEvidences.length} evidencia(s) guardada(s)`, type: 'success' });
    } catch (err) {
      setSaveStatus("error");
      showError("No se pudieron subir las evidencias", err);
    }
  } else {
    setToast({ message: `📎 ${newEvidences.length} evidencia(s) añadida(s) localmente`, type: 'info' });
  }
};

const handleRemoveTaskEvidence = async (taskId: string, evidenceId: string) => {
  // 1. Encontrar la evidencia para limpiar la URL local
  const evToRemove = sessionHistory.find(item => item.id === taskId)?.evidences?.find(e => e.id === evidenceId);
  if (evToRemove?.localUrl) URL.revokeObjectURL(evToRemove.localUrl);

  // 2. Eliminar del estado local
  setSessionHistory(prev => prev.map(item => 
    item.id === taskId ? { ...item, evidences: item.evidences?.filter(e => e.id !== evidenceId) } : item
  ));

  // 3. Sincronizar con la nube si está guardado
  if (saveStatus === "saved" && sessionIdRef.current) {
    try {
      // Reutilizamos saveSession con el historial actualizado
      await saveSession(
        draftTags.split(",").map(t => t.trim()).filter(Boolean), 
        attachments, 
        sessionHistory.map(item => item.id === taskId ? { ...item, evidences: item.evidences?.filter(e => e.id !== evidenceId) } : item), 
        markers
      );
      setToast({ message: "🗑️ Evidencia eliminada", type: 'success' });
    } catch (err) {
      showError("No se pudo actualizar la tarea", err);
    }
  }
};*/
 

  // ═════════════════════════════════════════════════════════════════════════
  // SESIONES: LISTAR / GUARDAR / ABRIR / BORRAR
  // ═════════════════════════════════════════════════════════════════════════

  

  const refreshSessions = async () => {
    setSessionsLoading(true); setSessionsError("");
    try {
      const r = await fetch("/api/storage/sessions", { cache: "no-store" }); const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "No pude cargar tus sesiones.");
      setSessions(d.sessions || []);
    } catch (err) { setSessionsError(err instanceof Error ? err.message : "Error al cargar."); }
    finally { setSessionsLoading(false); }
  };
  useEffect(() => { refreshSessions(); }, []);

  // Las URL blob: dejan de funcionar al cerrar la página: nunca se guardan en la nube
  const withoutLocalUrl = (a: Attachment): Attachment => { const copy = { ...a }; delete copy.localUrl; return copy; };
  const saveSession = async (tags: string[] = [], savedAttachments: Attachment[] = [], history: SessionHistoryItem[] = [], savedMarkers: Marker[] = []): Promise<void> => {
    if (!sessionIdRef.current || !audioKeyRef.current) throw new Error("Sesión no inicializada");
    const safeAttachments = savedAttachments.filter(a => a.b2Key || a.type === "pdf").map(withoutLocalUrl);
    const safeHistory = history.map(item => item.evidences ? { ...item, evidences: item.evidences.map(withoutLocalUrl) } : item);
    const res = await fetch("/api/storage/session", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: sessionIdRef.current, title: titleRef.current, createdAt: createdAtRef.current, audioKey: audioKeyRef.current, audioType: audioTypeRef.current, mediaType, duration: durationRef.current, peaks: peaksRef.current.map((p) => Math.round(p * 100)), transcription: transcriptRef.current.text, segments: transcriptRef.current.segments, tags, attachments: safeAttachments, history: safeHistory, markers: savedMarkers }),
    });
    if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || "No se pudo guardar."); }
  };

  const uploadSupportingFile = async (att: Attachment, sessionId: string, index: number, blob?: Blob): Promise<string> => {
    const finalBlob = blob || (att.localUrl ? await (await fetch(att.localUrl)).blob() : null);
    if (!finalBlob) throw new Error(`No se pudo acceder a ${att.name}`);
    const ext = att.name.split(".").pop() || "bin";
    const r = await fetch("/api/storage/upload-url", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sessionId, filename: `att-${index}-${att.name}`, contentType: att.type === "pdf" ? "application/pdf" : att.type === "video" ? "video/mp4" : att.type === "midi" ? "audio/midi" : "audio/mpeg", ext }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || "No se pudo preparar la subida.");
    const put = await fetch(d.url, { method: "PUT", headers: { "Content-Type": d.contentType || "application/octet-stream" }, body: finalBlob });
    if (!put.ok) throw new Error(`La nube rechazó ${att.name}.`);
    return d.key;
  };

  const handleInitiateSave = () => { setShowSaveModal(true); if (!draftName) setDraftName(generateDefaultTitle()); };

  const handleConfirmSave = async () => {
    if (!audioBlob && !audioKeyRef.current) return;
    setSaveStatus("saving"); setSaveError(""); setSaveWarning(""); setSaveProgress("Preparando...");
    const id = sessionIdRef.current || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    sessionIdRef.current = id; titleRef.current = draftName.trim() || generateDefaultTitle();
    if (!createdAtRef.current) createdAtRef.current = new Date().toISOString();
    try {
      if (audioBlob && !audioKeyRef.current) {
  setSaveProgress(mediaType === "video" ? "Subiendo video..." : "Subiendo audio...");
  const type = audioBlob.type || "application/octet-stream";
  // ✅ Detecta si es video o audio para ajustar nombre y extensión
  const isVideo = mediaType === "video" || type.startsWith("video/");
  const ext = isVideo
    ? (type.includes("mp4") ? "mp4" : type.includes("webm") ? "webm" : type.includes("mov") ? "mov" : "mp4")
    : (type.includes("webm") ? "webm" : type.includes("wav") ? "wav" : "bin");
  const filename = isVideo ? `video.${ext}` : `audio.${ext}`;
  const r = await fetch("/api/storage/upload-url", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sessionId: id, filename, contentType: type, ext }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || `No se pudo preparar el ${isVideo ? "video" : "audio"}.`);
  const put = await fetch(d.url, { method: "PUT", headers: { "Content-Type": d.contentType || type }, body: audioBlob });
  if (!put.ok) throw new Error(`La nube rechazó el ${isVideo ? "video" : "audio"}.`);
  audioKeyRef.current = d.key; audioTypeRef.current = type; durationRef.current = audioDuration;
}
      const savedAttachments: Attachment[] = []; const failedUploads: string[] = [];
      for (let i = 0; i < attachments.length; i++) {
        const att = attachments[i];
        if (att.b2Key) { savedAttachments.push(att); continue; }
        setSaveProgress(`Subiendo ${i + 1}/${attachments.length}...`);
        try { const b2Key = await uploadSupportingFile(att, id, i); savedAttachments.push({ ...att, b2Key, localUrl: undefined }); }
        catch { failedUploads.push(att.name); if (att.type === "pdf") savedAttachments.push({ ...att, b2Key: undefined, localUrl: undefined }); }
      }
      setSaveProgress("Subiendo evidencias de tareas...");
      const { history: historyWithEvidences, failed: failedEvidences } = await uploadTaskEvidences(sessionHistory, id);
      failedUploads.push(...failedEvidences);
      setSessionHistory(historyWithEvidences);
      setSaveProgress("Guardando metadatos...");
      await saveSession(draftTags.split(",").map(t => t.trim()).filter(Boolean), savedAttachments, historyWithEvidences, markers);
      setAttachments(attachments.map(a => { const s = savedAttachments.find(x => x.id === a.id); return s ? { ...s, localUrl: a.localUrl } : a; }));
      if (failedUploads.length) setSaveWarning(`No se pudo subir: ${failedUploads.join(", ")}`);
      setSaveStatus("saved"); setShowSaveModal(false); setSaveProgress("");
      setToast({ message: "✅ Sesión guardada", type: 'success' }); refreshSessions();
    } catch (err) {
      console.error(err); setSaveStatus("error"); setSaveError(err instanceof Error ? err.message : "No se pudo guardar."); setSaveProgress("");
      showError("No se pudo guardar la sesión", err);
    }
  };

  

  // Helper: obtener URL firmada desde la clave de B2
const getFileUrl = async (key: string): Promise<string | undefined> => {
  try {
    const r = await fetch(`/api/storage/file-url?key=${encodeURIComponent(key)}`);
    const d = await r.json();
    return r.ok && d.url ? d.url : undefined;
  } catch { return undefined; }
};

const openSession = async (id: string) => {
  if (openingId) return;
  if (!await confirmExitIfNeeded()) return;
  resetRecording(); setOpeningId(id);
  try {
    const r = await fetch(`/api/storage/session?id=${encodeURIComponent(id)}`, { cache: "no-store" });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || "No pude abrir esta sesión.");
    
    sessionIdRef.current = id; 
    audioKeyRef.current = d.audioKey; 
    audioTypeRef.current = d.audioType || "";
    titleRef.current = d.title || ""; 
    createdAtRef.current = d.createdAt || ""; 
    durationRef.current = d.duration || 0;
    transcriptRef.current = { text: d.transcription || "", segments: d.segments || [] };

    // ═══════════════════════════════════════════════════════════════
    // HIDRATACIÓN DE URLs: Generar URLs firmadas para TODOS los archivos
    // Esto es CRÍTICO para que las evidencias de tareas se reproduzcan
    // después de recargar la página.
    // ═══════════════════════════════════════════════════════════════
    const hydrateAttachment = async (att: Attachment): Promise<Attachment> => {
      // La localUrl que viene de la nube es una URL blob: que ya murió al cerrar
      // la página, así que se descarta para que no tape a la URL firmada.
      const base = att.localUrl ? { ...att, localUrl: undefined } : att;
      // Si el archivo está en la nube y no trae URL, generar una URL firmada
      if (base.b2Key && !base.url) {
        const url = await getFileUrl(base.b2Key);
        if (url) return { ...base, url };
      }
      return base;
    };

    // 1. Hidratar attachments principales (archivos de apoyo globales)
    const hydratedAttachments = await Promise.all(
      (d.attachments || []).map(hydrateAttachment)
    );
    setAttachments(hydratedAttachments);

    // 2. Hidratar evidencias de tareas en el historial
    const hydratedHistory = await Promise.all(
      (d.history || []).map(async (item: SessionHistoryItem) => {
        if (item.evidences && item.evidences.length > 0) {
          const hydratedEvidences = await Promise.all(
            item.evidences.map(hydrateAttachment)
          );
          return { ...item, evidences: hydratedEvidences };
        }
        return item;
      })
    );
    setSessionHistory(hydratedHistory);

    // Resto de la configuración de la sesión
    setMarkers(d.markers || []);
    if (Array.isArray(d.markers) && d.markers.length > 0) lastTopicsRef.current = d.markers;
    setDraftName(d.title || ""); 
    setDraftTags((d.tags || []).join(", "));
    peaksRef.current = (d.peaks || []).map((p: number) => p / 100);
    setAudioDuration(d.duration || 0); 
    setPeaksVersion((v) => v + 1);
    setAudioUrl(d.audioUrl); 
    setSaveStatus("saved");
    
    if (d.transcription) { 
      setTranscription(d.transcription); 
      setSegments(d.segments || []); 
    } else { 
      const blob = await (await fetch(d.audioUrl)).blob(); 
      setAudioBlob(blob); 
      await prepareAudio(blob, false); 
    }
  } catch (err) { 
    resetRecording(); 
    showError("No pude abrir esta sesión", err); 
  } finally { 
    setOpeningId(""); 
  }

  setMediaType("audio"); // Reset por defecto
};

  const deleteSession = async (id: string) => {
    const ok = await modal.confirm({ title: "¿Borrar esta sesión?", message: "Se eliminarán todos los archivos. No se puede deshacer.", confirmText: "Sí, borrar", variant: "danger" });
    if (!ok) return;
    try { const r = await fetch(`/api/storage/session?id=${encodeURIComponent(id)}`, { method: "DELETE" }); if (!r.ok) throw new Error(); setSessions((prev) => prev.filter((s) => s.id !== id)); setToast({ message: "✅ Sesión eliminada", type: 'success' }); }
    catch { await modal.alert({ title: "Error", message: "No se pudo borrar.", variant: "danger" }); }
  };

  // ═════════════════════════════════════════════════════════════════════════
  // AUDIO: PREPARACIÓN / GRABACIÓN
  // ═════════════════════════════════════════════════════════════════════════
  const prepareAudio = async (blob: Blob, isUpload: boolean) => {
    setPreparing(true); setPrepareError(""); setAudioReady(false);
    try {
      const { samples, rate } = await decodeToMono(blob); const duration = samples.length / rate;
      if (isUpload && duration > MAX_UPLOAD_SECONDS) throw new Error(`Este audio dura ${fmt(duration)}. El máximo es 2 horas.`);
      const peaks = computePeaks(samples, rate);
      samplesRef.current = { samples, rate }; peaksRef.current = peaks; planRef.current = planChunks(peaks, duration); resultsRef.current = [];
      setAudioDuration(duration); setPeaksVersion((v) => v + 1); setProgress({ done: 0, total: planRef.current.length }); setAudioReady(true);
    } catch (err) { setPrepareError(err instanceof Error && err.message.startsWith("Este audio") ? err.message : "No pude procesar este audio."); }
    finally { setPreparing(false); }
  };

  const handleMediaUpload = async (e: React.ChangeEvent<HTMLInputElement>, type: "audio" | "video") => {
  const file = e.target.files?.[0]; 
  if (!file) return;
  if (type === "audio" && audioInputRef.current) audioInputRef.current.value = "";
  if (type === "video" && videoInputRef.current) videoInputRef.current.value = "";
  
  resetRecording(); 
  setMediaType(type); // ✅ Guardar el tipo
  setAudioBlob(file); 
  setAudioUrl(URL.createObjectURL(file));
  
  const defaultTitle = file.name.replace(/\.[^/.]+$/, "");
  if (!titleRef.current) titleRef.current = defaultTitle; 
  if (!draftName) setDraftName(defaultTitle);
  
  if (type === "video") {
    setPreparing(true);
    try {
      setProcessStatus("Extrayendo audio del video...");
      const { samples, rate, duration } = await extractAudioFromVideo(file);
      if (duration > MAX_UPLOAD_SECONDS) throw new Error(`Este video dura ${fmt(duration)}. El máximo es 2 horas.`);
      const peaks = computePeaks(samples, rate);
      samplesRef.current = { samples, rate }; 
      peaksRef.current = peaks; 
      planRef.current = planChunks(peaks, duration); 
      resultsRef.current = [];
      setAudioDuration(duration); 
      setPeaksVersion((v) => v + 1); 
      setProgress({ done: 0, total: planRef.current.length }); 
      setAudioReady(true);
    } catch (err) {
      setPrepareError(err instanceof Error ? err.message : "No pude procesar este video.");
    } finally {
      setPreparing(false);
      setProcessStatus("");
    }
  } else {
    await prepareAudio(file, true);
  }
};

  const startRecording = async () => {
  if (health && !health.groq) {
    const ok = await modal.confirm({ 
      title: "Transcripción no disponible", 
      message: "El servicio no responde ahora. Puedes grabar y transcribir más tarde.", 
      confirmText: "Grabar de todos modos", 
      variant: "warning" 
    });
    if (!ok) return;
  }
  try {
    // ✅ CAMBIO CLAVE: pedir video si el modo lo requiere
    const constraints: MediaStreamConstraints = mediaType === "video"
      ? { audio: true, video: { width: 1280, height: 720, frameRate: 24 } }
      : { audio: true };
    
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    
    // Para video, usamos un mimeType más compatible
    const mimeType = mediaType === "video" 
      ? (MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus') ? 'video/webm;codecs=vp9,opus' : 'video/webm')
      : (MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm');
    
    const mediaRecorder = new MediaRecorder(stream, { 
      audioBitsPerSecond: mediaType === "video" ? 128000 : 24000,
      mimeType 
    });
    
    mediaRecorderRef.current = mediaRecorder; 
    chunksRef.current = []; 
    peaksRef.current = []; 
    setPeaksVersion(0);
    setMarkers([]); setActiveId(null); setCurrentTime(0); setAudioDuration(0); 
    setSegments([]); setTranscribeError(""); setPrepareError(""); setMicLost(false);
    
    stream.getTracks().forEach(t => {
      if (t.kind === "audio") {
        t.addEventListener("ended", () => { setMicLost(true); stopRecording(); });
      }
    });

    // Para video, NO necesitamos el analyser de audio para los peaks en vivo
    // (los mostraremos después de extraer el audio). Para audio, sí.
    if (mediaType === "audio") {
      const ctx = new AudioContext(); 
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream); 
      const analyser = ctx.createAnalyser(); 
      analyser.fftSize = 1024; 
      source.connect(analyser);
      const buf = new Uint8Array(analyser.fftSize);
      peakTimerRef.current = setInterval(() => { 
        analyser.getByteTimeDomainData(buf); 
        let dev = 0; 
        for (let i = 0; i < buf.length; i++) dev = Math.max(dev, Math.abs(buf[i] - 128) / 128); 
        peaksRef.current.push(Math.min(1, dev * 3)); 
        setPeaksVersion((v) => v + 1); 
      }, 200);
    }

    mediaRecorder.ondataavailable = (e) => { 
      if (e.data.size > 0) chunksRef.current.push(e.data); 
    };
    
    mediaRecorder.onstop = async () => {
      const blob = new Blob(chunksRef.current, { type: mediaRecorder.mimeType || (mediaType === "video" ? "video/webm" : "audio/webm") });
      
      if (mediaType === "video") {
        // Para video: mostrar preview en el <video> Y extraer audio para peaks/transcripción
        const videoUrl = URL.createObjectURL(blob);
        setAudioUrl(videoUrl); // Reutilizamos audioUrl para la URL del blob (funciona igual en <video>)
        setAudioBlob(blob);
        setTranscription("");
        
        // Extraer audio para análisis
        try {
          setProcessStatus("Extrayendo audio del video...");
          const { samples, rate, duration } = await extractAudioFromVideo(blob as any);
          const peaks = computePeaks(samples, rate);
          samplesRef.current = { samples, rate }; 
          peaksRef.current = peaks; 
          planRef.current = planChunks(peaks, duration); 
          resultsRef.current = [];
          setAudioDuration(duration); 
          setPeaksVersion((v) => v + 1); 
          setProgress({ done: 0, total: planRef.current.length }); 
          setAudioReady(true);
        } catch (err) {
          console.error("Error extrayendo audio del video:", err);
          setPrepareError("No se pudo procesar el audio del video.");
        }
      } else {
        // Flujo de audio actual (sin cambios)
        setAudioBlob(blob); 
        setAudioUrl(URL.createObjectURL(blob)); 
        setTranscription("");
        prepareAudio(blob, false);
      }
      
      stream.getTracks().forEach((t) => t.stop()); 
      if (peakTimerRef.current) clearInterval(peakTimerRef.current); 
      audioCtxRef.current?.close();
      
      const defaultTitle = generateDefaultTitle(); 
      if (!titleRef.current) titleRef.current = defaultTitle; 
      if (!draftName) setDraftName(defaultTitle);
    };
    
    mediaRecorder.start(mediaType === "video" ? 5000 : 10000); // Video: chunks más frecuentes
    setIsRecording(true); 
    setRecordingTime(0); 
    startTimeRef.current = Date.now();
    
    timerRef.current = setInterval(() => { 
      const elapsed = Math.floor((Date.now() - startTimeRef.current) / 1000); 
      setRecordingTime(elapsed); 
      if (elapsed >= effectiveMaxSeconds) stopRecording(); 
    }, 1000);
    
    try { wakeRef.current = await (navigator as any).wakeLock?.request("screen"); } catch {}
  } catch (err) {
    console.error(err);
    await modal.alert({ 
      title: mediaType === "video" ? "Cámara no disponible" : "Micrófono no disponible", 
      message: "Concede los permisos necesarios.", 
      variant: "danger" 
    }); 
  }
};

  const stopRecording = () => {
    const mr = mediaRecorderRef.current; if (mr && mr.state !== "inactive") mr.stop();
    setIsRecording(false); if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
    wakeRef.current?.release?.().catch?.(() => {}); wakeRef.current = null;
  };

  // FIX #8: salir consciente de la consecuencia (modal propio en navegación interna)
  const handleNewSession = async () => {
    if (!await confirmExitIfNeeded()) return;
    resetRecording();
  };

  const resetRecording = () => {
    if (audioUrl) URL.revokeObjectURL(audioUrl); attachments.forEach((a) => { if (a.localUrl) URL.revokeObjectURL(a.localUrl); });
    markersReqRef.current++; quizReqRef.current++;
    setAudioBlob(null); setAudioUrl(null); setTranscription(""); setTranscribeError(""); setPrepareError(""); setAudioReady(false);
    setSegments([]); setMarkers([]); setMarkersError(""); setMarkersLoading(false); setQuiz([]); setAnswers([]); setQIndex(0); setQuizError(""); setQuizLoading(false);
    setActiveId(null); activeRef.current = null; queueRef.current = []; peaksRef.current = []; samplesRef.current = null; planRef.current = []; resultsRef.current = [];
    setProgress({ done: 0, total: 0 }); setPeaksVersion((v) => v + 1); setAudioDuration(0); setCurrentTime(0); setIsPlaying(false);
    setCustomPrompt(""); setRecordingTime(0); setMicLost(false); setMode("answer"); targetEndTimeRef.current = null;
    sessionIdRef.current = ""; audioKeyRef.current = ""; audioTypeRef.current = ""; titleRef.current = ""; createdAtRef.current = ""; durationRef.current = 0;
    transcriptRef.current = { text: "", segments: [] };
    setSaveStatus("idle"); setSaveError(""); setSaveWarning(""); setAttachments([]); setDraftName(""); setDraftTags("");
    setSessionHistory([]); setOpeningId(""); setAttachmentModalData(null); setPdfCitationModalData(null); setParsedCitations([]);
    setPdfView("fragment"); setQuickSaving(false); lastTopicsRef.current = []; setMarksSavedId(null); setSavingMarks(false); lastMarksQueryRef.current = "";
    setOpenPanel(null); setExpandedId(null);
    shownWarningsRef.current.clear();
    try { localStorage.removeItem(DRAFT_KEY); } catch {}
  };

  // ═════════════════════════════════════════════════════════════════════════
  // REPRODUCCIÓN PRINCIPAL
  // ═════════════════════════════════════════════════════════════════════════

  
  
  const playMarker = (m: Marker) => { queueRef.current = []; startMarker(m); };
  const playAllMarkers = () => { if (markers.length === 0) return; queueRef.current = markers.slice(1); startMarker(markers[0]); };
  
    // Helper para obtener el elemento activo
const getActiveMediaElement = () => mediaType === "video" ? videoRef.current : audioRef.current;

const onLoadedMetadata = () => { 
  const a = audioRef.current; 
  if (a && a.duration === Infinity) { 
    a.currentTime = 1e101; 
    const fix = () => { a.removeEventListener("timeupdate", fix); a.currentTime = 0; }; 
    a.addEventListener("timeupdate", fix); 
  } 
};

const onTimeUpdate = () => {
  const a = audioRef.current; 
  if (!a) return; 
  setCurrentTime(a.currentTime);
  
  if (targetEndTimeRef.current !== null && a.currentTime >= targetEndTimeRef.current) { 
    a.pause(); 
    targetEndTimeRef.current = null; 
    setIsPlaying(false); 
    return; 
  }
  
  const m = activeRef.current;
  if (m && a.currentTime >= m.end) { 
    const next = queueRef.current.shift(); 
    if (next) startMarker(next); 
    else { activeRef.current = null; setActiveId(null); a.pause(); } 
  }
};



const togglePlay = () => { 
  const el = getActiveMediaElement(); 
  if (!el) return; 
  if (el.paused) el.play().catch(() => {}); 
  else el.pause(); 
};

const seekTo = (t: number) => { 
  const el = getActiveMediaElement(); 
  if (!el) return; 
  queueRef.current = []; 
  activeRef.current = null; 
  setActiveId(null); 
  el.currentTime = Math.max(0, t); 
  setCurrentTime(el.currentTime); 
};

const startMarker = (m: Marker) => { 
  const el = getActiveMediaElement(); 
  if (!el) return; 
  activeRef.current = m; 
  setActiveId(m.id); 
  el.currentTime = m.start; 
  el.play().catch(() => {}); 
};

const stopPlayback = () => { 
  queueRef.current = []; 
  activeRef.current = null; 
  setActiveId(null); 
  targetEndTimeRef.current = null; 
  getActiveMediaElement()?.pause(); 
};

const playSegment = (segment: Segment) => { 
  const el = getActiveMediaElement(); 
  if (!el) return; 
  targetEndTimeRef.current = segment.end; 
  el.currentTime = segment.start; 
  setCurrentTime(segment.start); 
  el.play().catch(() => {}); 
};
  
  
  // ═════════════════════════════════════════════════════════════════════════
  // TRANSCRIPCIÓN
  // ═════════════════════════════════════════════════════════════════════════
  const waitWithStatus = async (seconds: number, label: string) => { for (let s = Math.ceil(seconds); s > 0; s--) { setProcessStatus(`${label} ${s}s...`); await sleep(1000); } };
  const transcribeChunk = async (idx: number): Promise<ChunkResult> => {
    const audio = samplesRef.current!; const [a, b] = planRef.current[idx];
    const from = Math.floor(a * audio.rate), to = Math.min(Math.floor(b * audio.rate), audio.samples.length);
    const blob = wavBlob(audio.samples, audio.rate, from, to); let lastMsg = "El servicio no responde.";
    for (let attempt = 0; attempt < 5; attempt++) {
      if (!navigator.onLine) { setProcessStatus("Sin internet..."); while (!navigator.onLine) await sleep(1500); }
      let res: Response;
      try { const fd = new FormData(); fd.append("file", blob, `parte-${idx + 1}.wav`); res = await fetch("/api/transcribe", { method: "POST", body: fd }); }
      catch { lastMsg = "Se perdió la conexión."; await sleep(2000 * (attempt + 1)); continue; }
      const data = await res.json().catch(() => ({}));
      if (res.ok) return { text: data.text || "", segments: (data.segments || []).map((s: Segment) => ({ start: s.start + a, end: s.end + a, text: s.text })) };
      if (res.status === 429) { lastMsg = "Límite alcanzado."; await waitWithStatus(Math.min(60, (data.retryAfter || 15) + 1), "Reanudando en"); continue; }
      if (res.status >= 500) { lastMsg = data.error || "Problema en el servicio."; await sleep(2000 * (attempt + 1)); continue; }
      if (res.status === 401) throw new Error("Clave no válida.");
      throw new Error(data.error || `Error ${res.status}`);
    }
    throw new Error(lastMsg);
  };

  const transcribeAttachmentChunks = async (
  samples: Int16Array, 
  rate: number, 
  onProgress: (done: number, total: number, label: string) => void
): Promise<{ text: string; segments: Segment[] }> => {
  const peaks = computePeaks(samples, rate);
  const duration = samples.length / rate;
  const plan = planChunks(peaks, duration);
  const results: (ChunkResult | null)[] = new Array(plan.length).fill(null);
  let done = 0;
  onProgress(0, plan.length, "Preparando...");
  
  const transcribeOne = async (idx: number): Promise<ChunkResult> => {
    const [a, b] = plan[idx];
    const from = Math.floor(a * rate), to = Math.min(Math.floor(b * rate), samples.length);
    const blob = wavBlob(samples, rate, from, to);
    let lastMsg = "El servicio no responde.";
    for (let attempt = 0; attempt < 5; attempt++) {
      if (!navigator.onLine) {
        onProgress(done, plan.length, "Sin internet...");
        while (!navigator.onLine) await sleep(1500);
      }
      let res: Response;
      try {
        const fd = new FormData();
        fd.append("file", blob, `parte-${idx + 1}.wav`);
        res = await fetch("/api/transcribe", { method: "POST", body: fd });
      } catch { lastMsg = "Se perdió la conexión."; await sleep(2000 * (attempt + 1)); continue; }
      const data = await res.json().catch(() => ({}));
      if (res.ok) return { text: data.text || "", segments: (data.segments || []).map((s: Segment) => ({ start: s.start + a, end: s.end + a, text: s.text })) };
      if (res.status === 429) { lastMsg = "Límite alcanzado."; await waitWithStatus(Math.min(60, (data.retryAfter || 15) + 1), "Reanudando en"); continue; }
      if (res.status >= 500) { lastMsg = data.error || "Problema en el servicio."; await sleep(2000 * (attempt + 1)); continue; }
      if (res.status === 401) throw new Error("Clave no válida.");
      throw new Error(data.error || `Error ${res.status}`);
    }
    throw new Error(lastMsg);
  };
  
  let next = 0;

const worker = async () => {
  while (true) {
    const idx = next++;
    if (idx >= plan.length) return;

    results[idx] = await transcribeOne(idx);
    done++;
    onProgress(done, plan.length, `Transcribiendo parte ${done} de ${plan.length}`);
  }
};

await Promise.all([worker(), worker()]);
  
  await Promise.all([worker(), worker()]);
  
  const all = results.filter(r => r !== null) as ChunkResult[];
  const fullText = all.map(r => r.text.trim()).filter(Boolean).join(" ");
  const allSegs = all.flatMap(r => r.segments);
  return { text: fullText, segments: allSegs };
  };

  const transcribeAudio = async () => {
    if (!samplesRef.current) return;
    const plan = planRef.current; if (resultsRef.current.length !== plan.length) resultsRef.current = new Array(plan.length).fill(null);
    const results = resultsRef.current; setIsProcessing(true); setTranscribeError(""); setTranscription(""); setSegments([]);
    const pending = plan.map((_, i) => i).filter((i) => !results[i]); let done = plan.length - pending.length; let next = 0; let failure = "";
    setProgress({ done, total: plan.length }); setProcessStatus(`Transcribiendo parte ${done + 1} de ${plan.length}`);
    const worker = async () => { while (!failure) { const idx = pending[next++]; if (idx === undefined) return; try { results[idx] = await transcribeChunk(idx); done++; setProgress({ done, total: plan.length }); setProcessStatus(`Transcribiendo parte ${Math.min(done + 1, plan.length)} de ${plan.length}`); } catch (err) { failure = err instanceof Error ? err.message : "Fallo al transcribir"; } } };
    await Promise.all([worker(), worker()]);
    if (failure || results.some((r) => !r)) {
      setTranscribeError(`${failure || "Faltaron partes."} Llevas ${done} de ${plan.length}. Pulsa "Continuar".`);
      // FIX #6: error total → también en modal
      if (done === 0) showError("No se pudo transcribir", new Error(failure || "El servicio no respondió."));
    }
    else {
      const all = results as ChunkResult[]; const fullText = all.map((r) => r.text.trim()).filter(Boolean).join(" ") || "No se detectó voz.";
      const allSegs = all.flatMap((r) => r.segments); setTranscription(fullText); setSegments(allSegs); transcriptRef.current = { text: fullText, segments: allSegs };
      if (saveStatus === "saved") {
        const hist = [...sessionHistory, sysEvent("Transcripción completada", "El audio ha sido transcrito.")]; setSessionHistory(hist);
        try { await saveSession(draftTags.split(",").map(t => t.trim()).filter(Boolean), attachments, hist, markers); setSaveStatus("saved"); refreshSessions(); setToast({ message: "✅ Transcripción guardada", type: 'success' }); }
        catch (e) { setSaveStatus("error"); setSaveError(e instanceof Error ? e.message : "No se pudo actualizar."); showError("No se pudo guardar la transcripción", e); }
      } else { setToast({ message: "✅ Transcripción completada", type: 'success' }); }
    }
    setProcessStatus(""); setIsProcessing(false);
  };

  // ═════════════════════════════════════════════════════════════════════════
  // TEMAS (automáticos) Y MARCAS (búsqueda) — ahora con tipo separado
  // ═════════════════════════════════════════════════════════════════════════
  const findMarkers = async (query: string, kind: "topics" | "marks") => {
    if (segments.length === 0) return;
    if (kind === "marks" && !query.trim()) return;
    const req = ++markersReqRef.current; stopPlayback(); setMarkersLoading(true); setMarkersError(""); setMarkers([]);
    setMarksSavedId(null);
    const titleUsed = kind === "topics" ? "Detección automática de temas" : query.trim();
    try {
      const response = await fetch("/api/markers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: kind === "topics" ? "" : query.trim(), segments, duration: audioDuration }) });
      const data = await response.json(); if (req !== markersReqRef.current) return;
      if (!response.ok) throw new Error(data.error || "Error al generar marcas");
      const newMarkers: Marker[] = data.markers || []; setMarkers(newMarkers);
      if (kind === "topics") lastTopicsRef.current = newMarkers;
      if (newMarkers.length === 0) {
        setMarkersError(kind === "topics" ? "No detecté temas en esta sesión." : "No encontré momentos que respondan a eso.");
      } else if (kind === "topics") {
        // TEMAS: autoguardado sin preguntar (historial + nube si la sesión está guardada)
        const histItem: SessionHistoryItem = { id: Math.random().toString(36).slice(2, 9), timestamp: new Date().toISOString(), type: "markers", title: titleUsed, content: JSON.stringify({ question: "", markers: newMarkers }) };
        const hist = sessionHistory.some(h => h.type === histItem.type && h.title === histItem.title)
          ? sessionHistory.map(h => (h.type === histItem.type && h.title === histItem.title) ? histItem : h)
          : [...sessionHistory, histItem];
        setSessionHistory(hist); setHistoryFilter("markers"); setOpenPanel("history");
        if (saveStatus === "saved" && sessionIdRef.current && audioKeyRef.current) {
          try {
            await saveSession(draftTags.split(",").map(t => t.trim()).filter(Boolean), attachments, hist, newMarkers);
            setSaveStatus("saved"); refreshSessions();
          } catch (e) { showError("No se pudieron guardar los temas", e); }
        }
        setToast({ message: `✅ ${newMarkers.length} tema(s) guardados en el historial de la sesión`, type: "success" });
      } else {
        // MARCAS: solo resultados en pantalla; guardar es decisión del usuario
        lastMarksQueryRef.current = titleUsed;
        setToast({ message: `🔍 ${newMarkers.length} momento(s) encontrado(s)`, type: "info" });
      }
    } catch (err) {
      if (req !== markersReqRef.current) return;
      const msg = err instanceof Error ? err.message : "Fallo de conexión.";
      setMarkersError(msg);
      setToast({ message: `❌ ${msg}`, type: "error" });
    } finally { if (req === markersReqRef.current) setMarkersLoading(false); }
  };

  const persistMarkers = async () => {
    if (markers.length === 0 || mode !== "markers" || savingMarks) return;
    const query = lastMarksQueryRef.current || "Búsqueda sin título";
    const content = JSON.stringify({ question: query, markers });
    const existing = sessionHistory.find(h => h.type === "marks" && h.title === query);
    const newItem: SessionHistoryItem = existing
      ? { ...existing, timestamp: new Date().toISOString(), content }
      : { id: Math.random().toString(36).slice(2, 9), timestamp: new Date().toISOString(), type: "marks", title: query, content };
    const prev = sessionHistory;
    const hist = existing ? sessionHistory.map(h => h.id === existing.id ? newItem : h) : [...sessionHistory, newItem];
    setSessionHistory(hist); setSavingMarks(true);
    try {
      if (saveStatus === "saved" && sessionIdRef.current && audioKeyRef.current) {
        await saveSession(draftTags.split(",").map(t => t.trim()).filter(Boolean), attachments, hist, markers);
        refreshSessions();
        setToast({ message: existing ? "✅ Marca actualizada" : "✅ Marca guardada en el historial", type: "success" });
      } else {
        setToast({ message: "📝 Marca guardada en el historial de la sesión", type: "info" });
      }
      setMarksSavedId(newItem.id);
    } catch (e) { setSessionHistory(prev); showError("No se pudo guardar la marca", e); }
    finally { setSavingMarks(false); }
  };

  // FIX #7: guardado explícito de temas/marcas (botón visible en la lista)
  

  

  // ═════════════════════════════════════════════════════════════════════════
  // CITAS
  // ═════════════════════════════════════════════════════════════════════════
  const getPdfFragment = (docIndex: number, fragNum: number, currentAttachments: Attachment[]): { text: string; page: number; docName: string } | null => {
    const pdfs = currentAttachments.filter(a => a.type === 'pdf'); const pdf = pdfs[docIndex];
    if (!pdf || !pdf.text) return null;
    const pageRegex = /\[Página (\d+)\]\n?/g; const parts = pdf.text.split(pageRegex);
    let currentPage = 1, fragCounter = 0;
    for (let j = 0; j < parts.length; j++) {
      if (j % 2 === 1) currentPage = parseInt(parts[j], 10);
      else {
        const pageText = parts[j].trim(); if (!pageText) continue;
        const paragraphs = pageText.split(/\n\n+/).filter(p => p.trim().length > 0);
        for (const para of paragraphs) {
          fragCounter++; if (fragCounter === fragNum) return { text: para.trim().slice(0, 500), page: currentPage, docName: pdf.name };
        }
      }
    }
    return null;
  };

  const parseAndValidateCitations = (text: string, currentSegments: Segment[], currentAttachments: Attachment[]): ParsedChunk[] => {
    const regex = /\[(AUDIO|PDF|MIDI|VIDEO|ATT_AUDIO):([^\]]+)\]/g;
    const chunks: ParsedChunk[] = []; let lastIndex = 0; let match;
    while ((match = regex.exec(text)) !== null) {
      if (match.index > lastIndex) chunks.push({ type: 'text', content: text.slice(lastIndex, match.index) });
      const [, kind, id] = match; let isValid = false; let label = ""; let value: any = null; let fragment: { text: string; page: number; docName: string } | undefined;
      
      if (kind === 'AUDIO') {
        const idx = parseInt(id.replace('S', ''), 10);
        if (currentSegments[idx]) { isValid = true; const seg = currentSegments[idx]; label = `🎧 Escuchar (${fmt(seg.start)})`; value = seg; }
      } else if (kind === 'PDF') {
        const pdfMatch = id.match(/^P(\d+):frg(\d+)$/);
        if (pdfMatch) {
          const docIdx = parseInt(pdfMatch[1], 10) - 1, fragNum = parseInt(pdfMatch[2], 10);
          const frag = getPdfFragment(docIdx, fragNum, currentAttachments);
          if (frag) { isValid = true; label = `📄 ${frag.docName} · pág. ${frag.page}`; value = { docIndex: docIdx, fragNum }; fragment = frag; }
        } else {
          const idx = parseInt(id.replace('P', ''), 10) - 1; const pdfs = currentAttachments.filter(a => a.type === 'pdf');
          if (pdfs[idx]) { isValid = true; label = `📄 Ver PDF (${pdfs[idx].name})`; value = pdfs[idx]; }
        }
      } else if (kind === 'MIDI') { 
        const att = currentAttachments.find(a => a.type === 'midi' && a.name === id); 
        if (att) { isValid = true; label = `🎹 Reproducir (${att.name})`; value = att; } 
      } else if (kind === 'VIDEO') { 
        const [fileName, segId] = id.split(':S'); 
        const att = currentAttachments.find(a => a.type === 'video' && a.name === fileName); 
        if (att) { isValid = true; label = `🎬 Ver video (${att.name})`; value = { att, segmentIndex: segId ? parseInt(segId, 10) : null }; } 
      } else if (kind === 'ATT_AUDIO') { 
        const [fileName, segId] = id.split(':S');
        const att = currentAttachments.find(a => a.type === 'audio' && a.name === fileName); 
        if (att) { isValid = true; label = `🔊 Escuchar (${att.name})`; value = { att, segmentIndex: segId ? parseInt(segId, 10) : null }; } 
      }
      
      if (isValid && value !== null) chunks.push({ type: 'citation', kind: kind.toLowerCase() as any, id, label, value, fragment });
      else chunks.push({ type: 'text', content: match[0] });
      lastIndex = regex.lastIndex;
    }
    if (lastIndex < text.length) chunks.push({ type: 'text', content: text.slice(lastIndex) });
    return chunks;
  };

  // Manejador unificado de citas
  const handleCitationClick = (chunk: ParsedChunk) => {
    if (chunk.type !== 'citation') return;
    
    // FIX #3: citas AUDIO = segmentos de la grabación principal → reproducir aquí
    if (chunk.kind === 'audio') {
  const seg = chunk.value as Segment;
  const el = mediaType === "video" ? videoRef.current : audioRef.current;
  if (!el) return;
  targetEndTimeRef.current = seg.end;
  el.currentTime = seg.start;
  setCurrentTime(seg.start);
  el.play().catch(() => {});
  return;
}
    
    if (chunk.kind === 'pdf' && chunk.fragment) {
      const allPdfCitations = parsedCitations.filter(c => c.type === 'citation' && c.kind === 'pdf' && c.fragment) as ParsedChunk[];
      setPdfView("fragment");
      setPdfCitationModalData({ fragment: chunk.fragment, allCitations: allPdfCitations });
    } else if (chunk.kind === 'video' || chunk.kind === 'att_audio') {
      const data = chunk.value as { att: Attachment; segmentIndex: number | null };
        if (data && data.att) {
          let seekTime = 0;
          let endTime = 0;
          if (data.segmentIndex !== null && data.att.segments && data.att.segments[data.segmentIndex]) {
            const seg = data.att.segments[data.segmentIndex];
            seekTime = seg.start;
            endTime = seg.end;
          }
          setAttachmentModalData({ ...data.att, _seekTime: seekTime, _endTime: endTime } as any);
        }
    } else {
      setAttachmentModalData(chunk.value as Attachment);
    }
  };

  // ═════════════════════════════════════════════════════════════════════════
  // IA / QUIZ / TTS / GUARDADOS RÁPIDOS
  // ═════════════════════════════════════════════════════════════════════════
  const analyzeWithAI = async () => {
    const hasTranscribedAttachments = attachments.some(a => (a.type === "audio" || a.type === "video") && a.transcription);
    if (!transcription && attachments.filter(a => a.type === "pdf").length === 0 && !hasTranscribedAttachments) return;
    if (!customPrompt.trim()) return;
    setIsProcessing(true); setProcessStatus("Pensando..."); setParsedCitations([]);
    try {
      const pdfTexts = attachments.filter(a => a.type === "pdf").map(a => ({ name: a.name, text: a.text || "" }));
      const supportingFiles = attachments
      .filter(a => (a.type === "audio" || a.type === "video") && a.transcription)
      .map(a => ({
        name: a.name,
        type: a.type as "audio" | "video",
        transcription: a.transcription,
        segments: a.segments
      }));
      const response = await fetch("/api/analyze", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt: customPrompt.trim(), transcription, segments, documents: pdfTexts, supportingFiles }) });
      if (!response.ok || !response.body) { const data = await response.json().catch(() => ({})); throw new Error(data.error || "Error al analizar"); }
      const reader = response.body.getReader(); const decoder = new TextDecoder(); let fullResponse = ""; let first = true;
      while (true) {
        const { done, value } = await reader.read(); if (done) break;
        if (first) { setIsProcessing(false); setProcessStatus(""); first = false; }
        fullResponse += decoder.decode(value, { stream: true });
        setParsedCitations(parseAndValidateCitations(fullResponse, segments, attachments));
      }
    } catch (err) {
      console.error(err);
      setParsedCitations([{ type: "text", content: `❌ ${err instanceof Error ? err.message : "Fallo de conexión."}` }]);
      showError("No pude analizar", err); // FIX #6
    } finally { setProcessStatus(""); setIsProcessing(false); }
  };

  

  const generateQuiz = async () => {
    const hasTranscribedAttachments = attachments.some(a => (a.type === "audio" || a.type === "video") && a.transcription);
  if (quizLoading || (!transcription && attachments.filter(a => a.type === "pdf").length === 0 && !hasTranscribedAttachments)) return;
  const req = ++quizReqRef.current; setQuizLoading(true); setQuizError(""); setQuiz([]); setAnswers([]); setQIndex(0); stopPlayback();
    setIsQuizFromHistory(false);
    const hasSeg = segments.length > 0;
    try {
      const pdfTexts = attachments.filter(a => a.type === "pdf").map(a => ({ name: a.name, text: a.text || "" }));
      const supportingFiles = attachments
  .filter(a => (a.type === "audio" || a.type === "video") && a.transcription)
  .map(a => ({
    name: a.name,
    type: a.type as "audio" | "video",
    transcription: a.transcription,
    segments: a.segments
  }));

const res = await fetch("/api/quiz", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    topic: customPrompt.trim(),
    transcription: hasSeg ? "" : transcription,
    segments: hasSeg ? segments : [],
    documents: pdfTexts,
    supportingFiles
  })
});
      //const res = await fetch("/api/quiz", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ topic: customPrompt.trim(), count: quizCount, transcription: hasSeg ? "" : transcription, segments: hasSeg ? segments : [], documents: pdfTexts }) });
      const data = await res.json().catch(() => ({})); if (req !== quizReqRef.current) return;
      if (!res.ok) throw new Error(data.error || "Error al generar el quiz");
      const qs: QuizQ[] = data.questions || []; setQuiz(qs); setAnswers(new Array(qs.length).fill(null)); setQIndex(0);
    } catch (err) {
      if (req !== quizReqRef.current) return;
      setQuizError(err instanceof Error ? err.message : "Fallo de conexión.");
      showError("No pude generar el quiz", err); // FIX #6
    } finally { if (req === quizReqRef.current) setQuizLoading(false); }
  };

  const pickAnswer = (i: number) => { if (answers[qIndex] !== null && answers[qIndex] !== undefined) return; setAnswers((prev) => { const c = [...prev]; c[qIndex] = i; return c; }); };
  const nextQuestion = () => { stopPlayback(); setQIndex((i) => i + 1); };
  const exitQuiz = () => { quizReqRef.current++; stopPlayback(); setQuiz([]); setAnswers([]); setQIndex(0); setQuizError(""); setQuizLoading(false); setIsQuizFromHistory(false); };
  const retryQuiz = () => { stopPlayback(); setAnswers(new Array(quiz.length).fill(null)); setQIndex(0); setIsQuizFromHistory(false); };
  const playSource = (at: number) => { startMarker({ id: -1, start: Math.max(0, at - 3), end: Math.min(audioDuration || at + 30, at + 30), title: "", summary: "" }); };

  const saveQuizToHistory = async () => {
    if (quiz.length === 0) return;
    if (isQuizSaved(quiz)) {
      setToast({ message: "✅ Este quiz ya está guardado en el historial", type: "info" });
      return;
    }
    const title = await modal.prompt({ title: "Guardar Quiz", label: "Título del quiz", defaultValue: "Quiz de la sesión", placeholder: "Ej: Quiz de cadencias" });
    if (!title) return;
    const quizData = { quizId: quizFingerprint(quiz), questions: quiz, userAnswers: answers, completedAt: new Date().toISOString() };
    const newItem: SessionHistoryItem = { id: Math.random().toString(36).slice(2, 9), timestamp: new Date().toISOString(), type: "quiz", title: title.trim(), content: JSON.stringify(quizData) };
    const updatedHistory = [...sessionHistory, newItem]; setSessionHistory(updatedHistory);
    if (saveStatus === "saved" && sessionIdRef.current && audioKeyRef.current) {
      try { await saveSession(draftTags.split(",").map(t => t.trim()).filter(Boolean), attachments, updatedHistory, markers); refreshSessions(); setToast({ message: "✅ Quiz guardado", type: 'success' }); }
      catch (e) { showError("No se pudo guardar el quiz", e); }
    } else { setToast({ message: "📝 Quiz guardado localmente", type: 'info' }); }
  };
  
  const deleteHistoryItem = async (id: string) => {
    const ok = await modal.confirm({ title: "¿Borrar del historial?", message: "Se eliminará este elemento del historial de la sesión. No se puede deshacer.", confirmText: "Sí, borrar", variant: "danger" });
    if (!ok) return;
    const prev = sessionHistory;
    const hist = prev.filter((h) => h.id !== id);
    setSessionHistory(hist);
    const removed = prev.find((h) => h.id === id);
    if (removed?.type === "quiz" && isQuizFromHistory) {
      try { const d = JSON.parse(removed.content); if (Array.isArray(d.questions) && quizFingerprint(d.questions) === quizFingerprint(quiz)) setIsQuizFromHistory(false); } catch {}
    }
    if (removed?.type === "marks" && marksSavedId === id) setMarksSavedId(null);
    if (saveStatus === "saved" && sessionIdRef.current && audioKeyRef.current) {
      try {
        await saveSession(draftTags.split(",").map(t => t.trim()).filter(Boolean), attachments, hist, markers);
        refreshSessions();
        setToast({ message: "🗑️ Elemento eliminado", type: "success" });
      } catch (e) { setSessionHistory(prev); showError("No se pudo actualizar la sesión", e); }
    } else {
      setToast({ message: "🗑️ Elemento eliminado del historial", type: "info" });
    }
  };

  const loadQuizFromHistory = async (content: string) => {
    if (quiz.length > 0) {
      const ok = await modal.confirm({
        title: "¿Reemplazar quiz actual?",
        message: "Ya tienes un quiz en curso.",
        confirmText: "Sí, reemplazar"
      });
      if (!ok) return;
    }
    try {
      const quizData = JSON.parse(content);
      if (quizData.questions && Array.isArray(quizData.questions)) {
        setQuiz(quizData.questions);
        setAnswers(new Array(quizData.questions.length).fill(null));
        setQIndex(0);
        setMode("quiz");
        setIsQuizFromHistory(true);
        setOpenPanel("tools"); // ← NUEVO: abre el panel donde vive el quiz
        setToast({ message: "🔄 Quiz cargado", type: 'info' });
      }
    } catch {
      await modal.alert({ title: "Error", message: "No se pudo cargar el quiz.", variant: "danger" });
    }
  };

  const toggleSpeech = (text: string) => {
    if (typeof window === "undefined" || !window.speechSynthesis) { modal.alert({ title: "No disponible", message: "Tu navegador no soporta la lectura en voz alta." }); return; }
    if (isSpeaking) { window.speechSynthesis.cancel(); setIsSpeaking(false); }
    else { const utterance = new SpeechSynthesisUtterance(text); utterance.lang = "es-CO"; utterance.rate = 1.0; utterance.onend = () => setIsSpeaking(false); utterance.onerror = () => setIsSpeaking(false); window.speechSynthesis.speak(utterance); setIsSpeaking(true); }
  };

  // FIX #4: guardado rápido de 1 clic con anti-duplicado y bloqueo mientras guarda
  const saveQuickItem = async (type: "note" | "task") => {
    if (quickSaving) return;
    const title = customPrompt.trim() || "Respuesta guardada";
    const content = parsedCitations.map(c => c.type === 'text' ? c.content : `[${c.kind.toUpperCase()}:${c.id}]`).join('');
    if (sessionHistory.some(h => h.type === type && h.title === title && h.content === content)) {
      setToast({ message: "⚠️ Este elemento ya está guardado en el historial", type: 'info' });
      return;
    }
    setQuickSaving(true);
    const newItem: SessionHistoryItem = { id: Math.random().toString(36).slice(2, 9), timestamp: new Date().toISOString(), type, title, content };
    const updatedHistory = [...sessionHistory, newItem]; setSessionHistory(updatedHistory);
    try {
      if (saveStatus === "saved" && sessionIdRef.current && audioKeyRef.current) {
        await saveSession(draftTags.split(",").map(t => t.trim()).filter(Boolean), attachments, updatedHistory, markers);
        refreshSessions();
        setToast({ message: `✅ Guardado como ${type === "task" ? "Tarea" : "Nota"}`, type: 'success' });
      } else {
        setToast({ message: `📝 Guardado localmente como ${type === "task" ? "Tarea" : "Nota"}`, type: 'info' });
      }
    } catch (e) {
      showError("No se pudo guardar", e);
    } finally { setQuickSaving(false); }
  };

  // Sube a B2 las evidencias de tareas que aún no tienen b2Key (de cualquier tipo) y
  // devuelve el historial con las claves puestas + los nombres de las que fallaron.
  const uploadTaskEvidences = async (history: SessionHistoryItem[], sessionId: string): Promise<{ history: SessionHistoryItem[]; failed: string[] }> => {
    let result = history; const failed: string[] = []; let n = 0;
    for (const item of history) {
      for (const ev of item.evidences || []) {
        if (ev.b2Key) continue;
        if (!ev.localUrl) { failed.push(ev.name); continue; }
        try {
          const blob = await (await fetch(ev.localUrl)).blob();
          const b2Key = await uploadSupportingFile(ev, sessionId, Date.now() + n++, blob);
          result = result.map(it => it.id === item.id ? { ...it, evidences: it.evidences?.map(e => e.id === ev.id ? { ...e, b2Key } : e) } : it);
        } catch (err) { console.warn(`No se pudo subir ${ev.name}:`, err); failed.push(ev.name); }
      }
    }
    return { history: result, failed };
  };

const handleAddTaskEvidence = async (taskId: string, fileList: FileList | null) => {
  if (!fileList || fileList.length === 0) return;
  const files = Array.from(fileList);
  setReadingFiles(true);
  const newEvidences: Attachment[] = [];

  for (const file of files) {
    const id = Math.random().toString(36).slice(2, 9);
    const localUrl = URL.createObjectURL(file);
    try {
      let att: Attachment;
      if (file.type === "application/pdf" || file.name.endsWith(".pdf")) {
        const { text, pages } = await extractPdfText(file);
        att = { id, name: file.name, type: "pdf", size: file.size, text, pages, localUrl };
      } else if (file.name.endsWith(".mid") || file.name.endsWith(".midi") || file.type === "audio/midi") {
        att = { id, name: file.name, type: "midi", size: file.size, localUrl };
      } else if (file.type.startsWith("video/")) {
        const { samples, rate, duration } = await extractAudioFromVideo(file);
        const { text, segments } = await transcribeAttachmentChunks(samples, rate, () => {});
        att = { id, name: file.name, type: "video", size: file.size, localUrl, transcription: text, segments, audioDuration: duration };
      } else if (file.type.startsWith("audio/")) {
        const { samples, rate } = await decodeToMono(file);
        const { text, segments } = await transcribeAttachmentChunks(samples, rate, () => {});
        att = { id, name: file.name, type: "audio", size: file.size, localUrl, transcription: text, segments, audioDuration: samples.length / rate };
      } else { continue; }
      newEvidences.push(att);
    } catch (err) { console.error("Error procesando evidencia:", err); }
  }

  setReadingFiles(false);
  if (newEvidences.length === 0) return;

  // 1. Actualizar estado local inmediatamente. Se parte del historial más reciente
  //    (sessionHistoryRef) y no del de cuando se abrió el selector, porque la
  //    transcripción de un audio o video puede tardar minutos.
  const updatedHistory = sessionHistoryRef.current.map(item =>
    item.id === taskId ? { ...item, evidences: [...(item.evidences || []), ...newEvidences] } : item
  );
  setSessionHistory(updatedHistory);

  // 2. Subir los archivos a la nube si la sesión ya está guardada
  if (saveStatus === "saved" && sessionIdRef.current && audioKeyRef.current) {
    setSaveStatus("saving");
    try {
      const { history: finalHistory, failed } = await uploadTaskEvidences(updatedHistory, sessionIdRef.current);
      setSessionHistory(finalHistory);
      // 3. Guardar los metadatos de la sesión. Sin este paso la nube conserva el
      //    historial antiguo y las evidencias desaparecen al volver a abrir la sesión.
      await saveSession(draftTags.split(",").map(t => t.trim()).filter(Boolean), attachments, finalHistory, markers);
      refreshSessions();
      setSaveStatus("saved");
      if (failed.length) setSaveWarning(`No se pudo subir: ${failed.join(", ")}`);
      else setToast({ message: `✅ Evidencia(s) guardada(s) en la nube`, type: 'success' });
    } catch (err) {
      setSaveStatus("error");
      showError("No se pudieron guardar las evidencias", err);
    }
  } else if (saveStatus === "saved") {
    setToast({ message: `⚠️ ${newEvidences.length} evidencia(s) añadida(s) solo en este dispositivo: esta sesión no está sincronizada con la nube`, type: 'warning' });
  } else {
    setToast({ message: `📎 ${newEvidences.length} evidencia(s) añadida(s). Guarda la sesión para subirlas a la nube`, type: 'info' });
  }
};

const handleRemoveTaskEvidence = async (taskId: string, evidenceId: string) => {
  const evToRemove = sessionHistory.find(i => i.id === taskId)?.evidences?.find(e => e.id === evidenceId);
  if (evToRemove?.localUrl) URL.revokeObjectURL(evToRemove.localUrl);

  const updatedHistory = sessionHistory.map(item =>
    item.id === taskId ? { ...item, evidences: item.evidences?.filter(e => e.id !== evidenceId) } : item
  );
  setSessionHistory(updatedHistory);

  if (saveStatus === "saved" && sessionIdRef.current) {
    try {
      await saveSession(draftTags.split(",").map(t => t.trim()).filter(Boolean), attachments, updatedHistory, markers);
      setToast({ message: "🗑️ Evidencia eliminada", type: 'success' });
    } catch (err) { showError("No se pudo actualizar", err); }
  }
};



  // ═════════════════════════════════════════════════════════════════════════
// EVIDENCIAS PARA TAREAS (Solo Tareas, no Notas)
// ═════════════════════════════════════════════════════════════════════════
// Helper: obtener URL firmada desde la clave de B2


/*const handleAddTaskEvidence = async (taskId: string, fileList: FileList | null) => {
  if (!fileList || fileList.length === 0) return;
  const files = Array.from(fileList);
  setReadingFiles(true);

  const newEvidences: Attachment[] = [];

  for (const file of files) {
    const id = Math.random().toString(36).slice(2, 9);
    const localUrl = URL.createObjectURL(file); // se conserva SIEMPRE
    let att: Attachment;

    // 1. MIDI primero (evita EncodingError)
    if (/\.(mid|midi)$/i.test(file.name) || file.type === "audio/midi") {
      att = { id, name: file.name, type: "midi", size: file.size, localUrl };
    }
    // 2. PDF
    else if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
      try {
        const { text, pages } = await extractPdfText(file);
        att = { id, name: file.name, type: "pdf", size: file.size, text, pages, localUrl };
      } catch {
        att = { id, name: file.name, type: "pdf", size: file.size, localUrl };
      }
    }
    // 3. Video
    else if (file.type.startsWith("video/")) {
      try {
        setProcessStatus(`Procesando ${file.name}...`);
        const { samples, rate, duration } = await extractAudioFromVideo(file);
        const { text, segments } = await transcribeAttachmentChunks(samples, rate, (_d, _t, label) => setProcessStatus(`${file.name}: ${label}`));
        att = { id, name: file.name, type: "video", size: file.size, localUrl, transcription: text, segments, audioDuration: duration };
      } catch (err) {
        console.warn("Video sin transcripción:", err);
        att = { id, name: file.name, type: "video", size: file.size, localUrl };
      }
    }
    // 4. Audio
    else if (file.type.startsWith("audio/")) {
      try {
        setProcessStatus(`Transcribiendo ${file.name}...`);
        const { samples, rate } = await decodeToMono(file);
        const { text, segments } = await transcribeAttachmentChunks(samples, rate, (_d, _t, label) => setProcessStatus(`${file.name}: ${label}`));
        att = { id, name: file.name, type: "audio", size: file.size, localUrl, transcription: text, segments, audioDuration: samples.length / rate };
      } catch (err) {
        console.warn("Audio sin transcripción:", err);
        att = { id, name: file.name, type: "audio", size: file.size, localUrl };
      }
    }
    else { URL.revokeObjectURL(localUrl); continue; }

    newEvidences.push(att);
  }

  setReadingFiles(false);
  setProcessStatus("");
  if (newEvidences.length === 0) return;

  // Estado local inmediato (con localUrl, reproduce YA)
  let hist = sessionHistory.map(it =>
    it.id === taskId ? { ...it, evidences: [...(it.evidences || []), ...newEvidences] } : it
  );
  setSessionHistory(hist);

  // Subida a la nube: TODOS los tipos, sin borrar localUrl
  if (saveStatus === "saved" && sessionIdRef.current) {
    setSaveStatus("saving");
    try {
      const uploaded: Attachment[] = [];
      for (let i = 0; i < newEvidences.length; i++) {
        const att = newEvidences[i];
        try {
          const blob = await (await fetch(att.localUrl!)).blob();
          const b2Key = await uploadSupportingFile(att, sessionIdRef.current, Date.now() + i, blob);
          const url = await getFileUrl(b2Key);
          uploaded.push({ ...att, b2Key, url }); // conserva localUrl + url
        } catch (err) {
          console.warn("No se pudo subir", att.name, err);
          uploaded.push(att);
        }
      }

      hist = sessionHistory.map(it =>
        it.id === taskId
          ? { ...it, evidences: [...(it.evidences || []).filter(e => !newEvidences.some(n => n.id === e.id)), ...uploaded] }
          : it
      );
      // quita localUrl solo del JSON persistido (no del estado en memoria)
      const persist = hist.map(it => ({
        ...it,
        evidences: it.evidences?.map(({ localUrl, ...rest }) => rest) as Attachment[] | undefined
      }));

      await saveSession(draftTags.split(",").map(t => t.trim()).filter(Boolean), attachments, persist, markers);
      setSessionHistory(hist);
      setSaveStatus("saved");
      setToast({ message: "✅ Evidencias guardadas en la nube", type: "success" });
    } catch (err) {
      setSaveStatus("error");
      showError("No se pudieron subir las evidencias", err);
    }
  }
};

const handleRemoveTaskEvidence = async (taskId: string, evidenceId: string) => {
  // Actualizar estado local
  const updatedHistory = sessionHistory.map(item => 
    item.id === taskId ? { ...item, evidences: item.evidences?.filter(e => e.id !== evidenceId) } : item
  );
  setSessionHistory(updatedHistory);

  // Sincronizar con la nube si está guardado
  if (saveStatus === "saved" && sessionIdRef.current) {
    try {
      await saveSession(draftTags.split(",").map(t => t.trim()).filter(Boolean), attachments, updatedHistory, markers);
      setToast({ message: "🗑️ Evidencia eliminada", type: 'success' });
    } catch (err) {
      showError("No se pudo actualizar la tarea", err);
    }
  }
};*/

  // ═════════════════════════════════════════════════════════════════════════
  // DICTADO
  // ═════════════════════════════════════════════════════════════════════════
  const startRecordDictation = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true }); const rec = new MediaRecorder(stream); const parts: Blob[] = []; dictRecRef.current = rec;
      rec.ondataavailable = (e) => { if (e.data.size > 0) parts.push(e.data); };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop()); if (dictTimeoutRef.current) clearTimeout(dictTimeoutRef.current);
        const blob = new Blob(parts, { type: rec.mimeType || "audio/webm" }); if (blob.size < 1000) { setDictState("idle"); return; }
        setDictState("busy");
        try {
          const fd = new FormData(); fd.append("file", blob, "pregunta.webm"); const res = await fetch("/api/transcribe", { method: "POST", body: fd }); const data = await res.json();
          if (!res.ok) throw new Error(data.error || "Error al transcribir"); const text = String(data.text || "").trim(); if (text) setCustomPrompt((p) => (p.trim() ? p.trim() + " " : "") + text);
        } catch (err) { showError("No se pudo transcribir", err); }
        finally { setDictState("idle"); }
      };
      rec.start(); setDictState("rec"); dictTimeoutRef.current = setTimeout(() => { if (rec.state !== "inactive") rec.stop(); }, 60000);
    } catch { await modal.alert({ title: "Micrófono requerido", message: "Permite el acceso al micrófono.", variant: "warning" }); }
  };

  const startLiveDictation = (SR: any) => {
    const rec = new SR(); rec.lang = "es-CO"; rec.interimResults = true; rec.continuous = true;
    const base = customPrompt.trim() ? customPrompt.trim() + " " : ""; liveStartRef.current = Date.now(); liveGotResultRef.current = false; liveStoppedByUserRef.current = false;
    rec.onresult = (e: any) => { liveGotResultRef.current = true; let finalText = ""; let interim = ""; for (let i = 0; i < e.results.length; i++) { const r = e.results[i]; if (r.isFinal) finalText += r[0].transcript; else interim += r[0].transcript; } setCustomPrompt((base + finalText + interim).trimStart()); };
    const fallback = () => { dictFallbackRef.current = true; setDictState("idle"); startRecordDictation(); };
    rec.onerror = (e: any) => { if (["network", "service-not-allowed", "language-not-supported"].includes(e.error)) fallback(); else if (e.error === "not-allowed") { setDictState("idle"); modal.alert({ title: "Permiso requerido", message: "Permite el acceso al micrófono.", variant: "warning" }); } };
    rec.onend = () => { setDictState((s) => { if (s !== "live") return s; if (!liveStoppedByUserRef.current && !liveGotResultRef.current && Date.now() - liveStartRef.current < 2500) { fallback(); return "idle"; } return "idle"; }); };
    recognitionRef.current = rec; try { rec.start(); setDictState("live"); } catch { fallback(); }
  };

  const toggleDictation = () => {
    if (dictState === "busy") return;
    if (dictState === "live") { liveStoppedByUserRef.current = true; recognitionRef.current?.stop(); return; }
    if (dictState === "rec") { if (dictRecRef.current && dictRecRef.current.state !== "inactive") dictRecRef.current.stop(); return; }
    audioRef.current?.pause(); const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SR && !dictFallbackRef.current) startLiveDictation(SR); else startRecordDictation();
  };

  // ═════════════════════════════════════════════════════════════════════════
  // MODO / SUBMIT / FILTROS
  // ═════════════════════════════════════════════════════════════════════════
  const hasSegments = segments.length > 0;
  //const hasTranscribedAttachments = attachments.some(a => (a.type === "audio" || a.type === "video") && a.transcription);
  const hasMaterial =  !!transcription || attachments.some(a => a.type === "pdf") || hasTranscribedAttachments;

  useEffect(() => {
    if (sessionHistory.length > 0 && openPanel === null) setOpenPanel("history");
    else if (hasMaterial && openPanel === null) setOpenPanel("tools");
  }, [sessionHistory.length, hasMaterial]);

  // FIX #2: cambiar de pestaña NO destruye los temas; al volver a "Temas" se restauran
  const selectMode = (m: Mode) => {
    if (m === mode) return;
    markersReqRef.current++; stopPlayback(); setMarkersError(""); setMarkersLoading(false);
    setCustomPrompt(""); setParsedCitations([]);
    if (typeof window !== "undefined" && window.speechSynthesis) window.speechSynthesis.cancel();
    setIsSpeaking(false); setMode(m); setMarksSavedId(null);
    // MARCAR: parte inferior vacía — solo resultados de una búsqueda explícita
    if (m === "markers") setMarkers([]);
    // TEMAS: restaura los temas ya detectados (no los resultados de una búsqueda)
    if (m === "topics") {
      if (lastTopicsRef.current.length > 0) setMarkers(lastTopicsRef.current);
      else findMarkers("", "topics");
    }
  };

  const canSubmit = !isProcessing && !markersLoading && (mode === "topics" ? false : mode === "quiz" ? hasMaterial && !quizLoading : mode === "markers" ? hasSegments && customPrompt.trim().length > 0 : customPrompt.trim().length > 0);
  const submit = () => {
    if (!canSubmit) return; if (dictState === "live") { liveStoppedByUserRef.current = true; recognitionRef.current?.stop(); }
    if (mode === "answer") analyzeWithAI(); else if (mode === "markers") findMarkers(customPrompt, "marks"); else if (mode === "quiz") generateQuiz();
  };
  const copyToClipboard = (text: string, key: string) => { navigator.clipboard.writeText(text); setCopied(key); setTimeout(() => setCopied(""), 1500); };

  const placeholder = dictState === "live" ? "Escuchando..." : dictState === "rec" ? "Grabando..." : dictState === "busy" ? "Transcribiendo..." : mode === "answer" ? "Pregunta lo que quieras" : mode === "quiz" ? "Tema opcional" : "¿Qué momento buscas?";
  const suggestions = mode === "answer" ? ["Resume el material", "¿Cuáles son las ideas clave?", "¿Hay tareas o acciones?"] : ["Cuando explicó un ejemplo", "Cuando dejaron tarea", "Cuando hicieron preguntas"];
  const showAsk = hasMaterial && !isRecording;
  const modes: { id: Mode; label: string; needsSegments: boolean }[] = [
    { id: "answer", label: "Preguntar", needsSegments: false }, { id: "markers", label: "Marcar", needsSegments: true },
    { id: "topics", label: "Temas", needsSegments: true }, { id: "quiz", label: "Quiz", needsSegments: false },
  ];

  const notices: Notice[] = [];
  if (!online) notices.push({ level: "error", text: "Sin conexión." });
  if (micLost) notices.push({ level: "error", text: "El micrófono se desconectó." });
  if (isRecording) notices.push({ level: "info", text: "No cierres esta pestaña mientras grabas." });
  if (isRecording) {
    const remaining = MAX_SECONDS - recordingTime;
    if (remaining <= 5 * 60 && remaining > 0) {
      notices.push({ level: "error", text: `⚠️ CRÍTICO: ${Math.max(1, Math.ceil(remaining / 60))} min restantes. La grabación se detendrá automáticamente.` });
    } else if (remaining <= 15 * 60 && remaining > 0) {
      notices.push({ level: "warn", text: `Quedan ${Math.ceil(remaining / 60)} min antes del límite seguro.` });
    }
  }
  if (isRecording && batteryLow) notices.push({ level: "warn", text: "Batería baja." });
  if (online && health && !health.groq) notices.push({ level: "warn", text: "La transcripción no responde." });
  if (online && health && !health.gemini) notices.push({ level: "warn", text: "La IA no responde." });
  if (saveStatus === "error") notices.push({ level: "warn", text: saveError || "Error al guardar." });
  if (saveWarning) notices.push({ level: "warn", text: saveWarning });

  const noticeStyle: Record<Notice["level"], { box: string; dot: string }> = {
    error: { box: "bg-red-50 text-red-900 dark:bg-red-950/40 dark:text-red-200", dot: "bg-red-500" },
    warn: { box: "bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200", dot: "bg-amber-500" },
    info: { box: "bg-zinc-100 text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400", dot: "bg-zinc-400" },
  };

  const dictActive = dictState === "live" || dictState === "rec";
  const resultsVisible = showAsk && (mode === "markers" || mode === "topics") && (markersLoading || markers.length > 0 || !!markersError);
  const quizFinished = quiz.length > 0 && qIndex >= quiz.length;
  const currentQ = quiz[qIndex]; const picked = answers[qIndex] ?? null;
  const score = quiz.reduce((s, q, i) => s + (answers[i] === q.correct ? 1 : 0), 0);
  const quizAlreadySaved = isQuizSaved(quiz);
  const showQuizConfig = mode === "quiz" && quiz.length === 0 && !quizLoading;
  const showInput = mode === "answer" || mode === "markers" || showQuizConfig;

  const optionClass = (i: number) => {
    if (!currentQ) return "";
    if (picked === null) return "border-zinc-200 bg-white hover:border-violet-300 hover:bg-violet-50/60 dark:border-zinc-800 dark:bg-zinc-950 dark:hover:border-violet-800 dark:hover:bg-violet-950/30";
    if (i === currentQ.correct) return "border-emerald-400 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-100";
    if (i === picked) return "border-red-400 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-100";
    return "border-zinc-200 opacity-50 dark:border-zinc-800";
  };

  const hasActiveSession = (audioUrl || saveStatus === "saved") && !isRecording;
  const filteredHistory = sessionHistory.filter(item => {
    if (historyFilter === "all") return true;
    if (historyFilter === "qa") return item.type === "qa";
    if (historyFilter === "task") return item.type === "task";
    if (historyFilter === "note") return item.type === "note";
    if (historyFilter === "quiz") return item.type === "quiz";
    if (historyFilter === "markers") return item.type === "markers";
    if (historyFilter === "marks") return item.type === "marks";
    if (historyFilter === "system") return item.type === "system_update";
    return true;
  });

  const historyTypeLabel = (t: SessionHistoryItem["type"]) =>
    t === "task" ? "📌 Tarea" : t === "quiz" ? "🎯 Quiz" : t === "markers" ? "🏷️ Temas"
    : t === "marks" ? "🔖 Marcas" : t === "system_update" ? "🔄 Sistema"
    : t === "note" ? "📝 Nota" : "💬 Pregunta/Respuesta";

  const historyTypeColor = (t: SessionHistoryItem["type"]) =>
    t === "task" ? "text-amber-600 dark:text-amber-400"
    : t === "quiz" ? "text-amber-600 dark:text-amber-400"
    : t === "markers" ? "text-blue-600 dark:text-blue-400"
    : t === "marks" ? "text-sky-600 dark:text-sky-400"
    : t === "system_update" ? "text-zinc-500 dark:text-zinc-400"
    : "text-violet-600 dark:text-violet-400";

  const historyCardBg = (t: SessionHistoryItem["type"]) =>
    t === 'system_update' ? 'bg-zinc-100 dark:bg-zinc-800/50'
    : t === 'quiz' ? 'bg-amber-50 dark:bg-amber-950/30'
    : t === 'markers' ? 'bg-blue-50 dark:bg-blue-950/30'
    : t === 'marks' ? 'bg-sky-50 dark:bg-sky-950/30'
    : 'bg-white dark:bg-zinc-900';

  // ═════════════════════════════════════════════════════════════════════════
  // RENDER
  // ═════════════════════════════════════════════════════════════════════════
  return (
  <div className="min-h-dvh bg-white font-sans text-zinc-900 antialiased transition-colors duration-300 dark:bg-black dark:text-zinc-100">
    {toast && (
      <div className={`fixed bottom-6 right-6 z-[100] rounded-xl px-5 py-3 shadow-2xl transition-all duration-300 ${toast.type === 'success' ? 'bg-emerald-600 text-white' : toast.type === 'error' ? 'bg-red-600 text-white' : toast.type === 'warning' ? 'bg-amber-600 text-white' : 'bg-violet-600 text-white'}`}>
        <p className="text-sm font-medium">{toast.message}</p>
      </div>
    )}
    {/* MODAL DE CITAS DE PDF CON ÍNDICE + VISOR INLINE (FIX #5) */}
    {pdfCitationModalData && (
      <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={() => setPdfCitationModalData(null)}>
        <div className="w-full max-w-4xl rounded-2xl bg-white p-6 shadow-2xl dark:bg-zinc-900 flex flex-col md:flex-row gap-6 max-h-[90vh]" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
          <div className="flex-1 space-y-4 min-w-0 flex flex-col">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">Referencia del documento</h3>
              <button onClick={() => setPdfCitationModalData(null)} className="p-1 rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"><CloseIcon /></button>
            </div>
            <div className="flex gap-2">
              <button onClick={() => setPdfView("fragment")} className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${pdfView === "fragment" ? "bg-violet-600 text-white" : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"}`}>📝 Cita</button>
              <button onClick={() => setPdfView("document")} className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${pdfView === "document" ? "bg-violet-600 text-white" : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"}`}>📖 Documento completo</button>
            </div>
            {pdfView === "fragment" ? (
              <div className="rounded-xl border-l-4 border-violet-500 bg-violet-50 p-5 dark:bg-violet-950/30 dark:border-violet-600">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-sm font-bold text-violet-700 dark:text-violet-300">📄 {pdfCitationModalData.fragment.docName} · Página {pdfCitationModalData.fragment.page}</span>
                </div>
                <p className="text-base leading-relaxed text-zinc-800 dark:text-zinc-200 italic">"{pdfCitationModalData.fragment.text}"</p>
              </div>
            ) : (() => {
              const att = attachments.find(a => a.type === 'pdf' && a.name === pdfCitationModalData.fragment.docName);
              const src = att?.localUrl || att?.url;
              return src ? (
                <iframe src={`${src}#page=${pdfCitationModalData.fragment.page}`} className="h-[55vh] w-full flex-1 rounded-lg border border-zinc-200 bg-white dark:border-zinc-700" title={att!.name} />
              ) : (
                <div className="max-h-[55vh] flex-1 overflow-y-auto rounded-lg border border-zinc-200 bg-white p-4 text-sm whitespace-pre-wrap dark:border-zinc-700 dark:bg-zinc-950">
                  <p className="whitespace-pre-wrap leading-relaxed text-zinc-700 dark:text-zinc-300">{att?.text || "Texto no disponible"}</p>
                </div>
              );
            })()}
          </div>
          <div className="md:w-64 shrink-0">
            <h4 className="text-sm font-semibold text-zinc-700 dark:text-zinc-300 mb-2">Citas de la respuesta</h4>
            <ul className="space-y-1.5 max-h-[70vh] overflow-y-auto pr-1">
              {pdfCitationModalData.allCitations.map((cite, idx) => {
                if (cite.type !== 'citation' || !cite.fragment) return null;
                const fragment = cite.fragment;
                return (
                  <li key={idx}>
                    <button
                      onClick={() => {
                        setPdfView("fragment");
                        setPdfCitationModalData(prev => prev ? { ...prev, fragment } : null);
                      }}
                      className={`w-full text-left text-xs p-2 rounded-lg transition ${
                        fragment.page === pdfCitationModalData.fragment.page && fragment.docName === pdfCitationModalData.fragment.docName
                          ? 'bg-violet-100 text-violet-700 dark:bg-violet-900 dark:text-violet-300'
                          : 'hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      <span className="font-semibold">{fragment.docName} · Pág. {fragment.page}</span>
                      <span className="block truncate mt-1 opacity-80">{fragment.text.slice(0, 40)}...</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </div>
    )}
    {/* MODAL DE ARCHIVOS DE APOYO */}
    {/* MODAL DE ARCHIVOS DE APOYO */}
    {/* MODAL DE ARCHIVOS DE APOYO */}
    {attachmentModalData && (
      <div
        className="fixed inset-0 z-[200] flex items-center justify-center bg-black/80 backdrop-blur-sm p-2 sm:p-4"
        onClick={() => setAttachmentModalData(null)}
      >
        <div
          className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-zinc-900"
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-modal="true"
        >
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800 sm:px-5">
            <h3 className="min-w-0 flex-1 truncate text-base font-semibold text-zinc-900 dark:text-zinc-100 sm:text-lg">
              {attachmentModalData.name}
            </h3>
            <button
              onClick={() => setAttachmentModalData(null)}
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-zinc-700 transition hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 ${focusRing}`}
              aria-label="Cerrar"
            >
              <CloseIcon />
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">
            <AttachmentPreview
              key={`${attachmentModalData.id}-${(attachmentModalData as any)._seekTime || 0}-${(attachmentModalData as any)._endTime || 0}`}
              attachment={attachmentModalData}
              autoPlay={true}
              startTime={(attachmentModalData as any)._seekTime || 0}
              endTime={(attachmentModalData as any)._endTime || 0}
            />
          </div>
        </div>
      </div>
    )}
    <main className="mx-auto w-full max-w-7xl px-4 pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))] sm:px-6 sm:pt-8 lg:px-8">
      <header className="mb-6 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-3">
            <img src="/icon.svg" alt="Nexus" className="h-8 w-8 text-violet-600 dark:text-violet-400" />
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Nexus: Motor de Síntesis</h1>
          </div>
          {audioUrl && (
            <button onClick={handleNewSession} className={`inline-flex h-9 items-center gap-2 rounded-full border border-zinc-300 bg-white px-3 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 ${focusRing}`} aria-label="Nueva sesión">
              <RefreshIcon size={14} /> Nueva Sesión
            </button>
          )}
        </div>
        <div className="flex items-center gap-3">
          {isRecording && (<span className="flex items-center gap-2 text-sm font-medium text-red-600 dark:text-red-400"><span className="h-2 w-2 animate-pulse rounded-full bg-red-500" /><span className="hidden sm:inline">Grabando</span></span>)}
          <button onClick={() => setIsDarkMode((d) => !d)} className={`flex h-10 w-10 items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-600 transition hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 ${focusRing}`} aria-label="Cambiar tema">
            {isDarkMode ? <SunIcon /> : <MoonIcon />}
          </button>
        </div>
      </header>
      {notices.length > 0 && (
        <div className="mb-6 space-y-2" role="status" aria-live="polite">
          {notices.map((n, i) => (<p key={i} className={`flex items-start gap-2.5 rounded-2xl px-4 py-3 text-[13px] leading-snug ${noticeStyle[n.level].box}`}><span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${noticeStyle[n.level].dot}`} /><span>{n.text}</span></p>))}
        </div>
      )}
      <div className="lg:grid lg:grid-cols-12 lg:items-start lg:gap-8">
        <div className="space-y-6 lg:col-span-5">
          <section aria-label="Audio">
            {isRecording && (
              <div className="space-y-6 rounded-3xl bg-zinc-50 p-5 dark:bg-zinc-900/60 sm:p-6">
                <Waveform peaks={peaksRef.current} version={peaksVersion} duration={0} currentTime={0} markers={[]} activeId={null} live height={72} dark={isDarkMode} />
                <div className="flex flex-col items-center gap-4">
                  <span className="font-mono text-4xl font-light tabular-nums tracking-tight">{fmt(recordingTime)}</span>
                  <button onClick={stopRecording} className={`flex h-16 w-16 items-center justify-center rounded-full bg-zinc-900 text-white transition hover:bg-zinc-700 active:scale-95 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300 ${focusRing}`} aria-label="Detener"><StopIcon /></button>
                </div>
              </div>
            )}
            {!isRecording && !audioUrl && (
  <div className="flex flex-col items-center gap-5 py-10 sm:py-14">
    {/* ✅ NUEVO: Selector de tipo de media */}
    <div className="flex gap-2 rounded-full bg-zinc-100 p-1 dark:bg-zinc-900">
      <button
        onClick={() => setMediaType("audio")}
        className={`flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition ${
          mediaType === "audio" 
            ? "bg-white text-violet-700 shadow-sm dark:bg-zinc-800 dark:text-violet-300" 
            : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
        }`}
      >
        <MicIcon size={16} /> Audio
      </button>
      <button
        onClick={() => setMediaType("video")}
        className={`flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition ${
          mediaType === "video" 
            ? "bg-white text-violet-700 shadow-sm dark:bg-zinc-800 dark:text-violet-300" 
            : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
        }`}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polygon points="23 7 16 12 23 17 23 7" />
          <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
        </svg>
        Video
      </button>
    </div>

    {/* Botón de grabar (icono cambia según el tipo) */}
    <div className="relative">
      <span className="absolute inset-0 animate-ping rounded-full bg-red-500/20 motion-reduce:hidden" style={{ animationDuration: "2.8s" }} />
      <button 
        onClick={startRecording} 
        className={`relative flex h-24 w-24 items-center justify-center rounded-full bg-red-600 text-white shadow-xl shadow-red-600/25 transition hover:scale-105 hover:bg-red-700 active:scale-95 ${focusRing}`} 
        aria-label={`Grabar ${mediaType}`}
      >
        {mediaType === "video" ? (
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polygon points="23 7 16 12 23 17 23 7" />
            <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
          </svg>
        ) : (
          <MicIcon size={34} />
        )}
      </button>
    </div>
    
    <div className="space-y-1 text-center">
      <p className="text-base font-medium">
        Grabar nueva {mediaType === "video" ? "sesión en video" : "sesión de audio"}
      </p>
      <p className="text-sm text-zinc-500">Hasta {formatDuration(effectiveMaxSeconds)} de {mediaType}</p>
    </div>
    
    {/* Botones de subida (uno para cada tipo) */}
    <div className="flex flex-wrap justify-center gap-2">
      <button 
        onClick={() => audioInputRef.current?.click()} 
        className={`inline-flex h-11 items-center gap-2 rounded-full border px-5 text-sm font-medium transition ${
          mediaType === "audio" 
            ? "border-violet-400 bg-violet-50 text-violet-700 dark:border-violet-600 dark:bg-violet-950/40 dark:text-violet-300" 
            : "border-zinc-200 text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-900"
        } ${focusRing}`}
      >
        <UploadIcon /> Subir audio
      </button>
      <button 
        onClick={() => videoInputRef.current?.click()} 
        className={`inline-flex h-11 items-center gap-2 rounded-full border px-5 text-sm font-medium transition ${
          mediaType === "video" 
            ? "border-violet-400 bg-violet-50 text-violet-700 dark:border-violet-600 dark:bg-violet-950/40 dark:text-violet-300" 
            : "border-zinc-200 text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-900"
        } ${focusRing}`}
      >
        <UploadIcon /> Subir video
      </button>
    </div>
    
    <input 
      ref={audioInputRef} 
      type="file" 
      accept="audio/*,.wav,.mp3,.m4a,.webm,.ogg,.flac" 
      hidden 
      onChange={(e) => handleMediaUpload(e, "audio")} 
    />
    <input 
      ref={videoInputRef} 
      type="file" 
      accept="video/*,.mp4,.webm,.mov,.mkv" 
      hidden 
      onChange={(e) => handleMediaUpload(e, "video")} 
    />
  </div>
)}
            {!isRecording && audioUrl && (
  <div className="space-y-5">
    <div className="mb-2 flex items-center justify-between">
      <h2 className="text-lg font-semibold text-zinc-800 dark:text-zinc-200 truncate pr-4">
        {titleRef.current || draftName || "Sesión sin nombre"}
      </h2>
      {mediaType === "video" && (
        <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-medium text-blue-700 dark:bg-blue-950 dark:text-blue-300">
          🎬 Video
        </span>
      )}
    </div>

    <div className="rounded-3xl bg-zinc-50 p-4 dark:bg-zinc-900/60 sm:p-5">
      {/* ✅ VIDEO: visible cuando es video */}
      {mediaType === "video" ? (
        <div className="space-y-4">
          <div className="overflow-hidden rounded-2xl bg-black shadow-lg">
            <video
              ref={videoRef}
              src={audioUrl}
              className="aspect-video w-full"
              controls
              playsInline
              preload="metadata"
              onLoadedMetadata={() => {
                const v = videoRef.current;
                if (v && v.duration === Infinity) {
                  v.currentTime = 1e101;
                  const fix = () => { v.removeEventListener("timeupdate", fix); v.currentTime = 0; };
                  v.addEventListener("timeupdate", fix);
                }
              }}
              onTimeUpdate={() => {
                const v = videoRef.current;
                if (!v) return;
                setCurrentTime(v.currentTime);
                if (targetEndTimeRef.current !== null && v.currentTime >= targetEndTimeRef.current) {
                  v.pause();
                  targetEndTimeRef.current = null;
                  setIsPlaying(false);
                  return;
                }
                const m = activeRef.current;
                if (m && v.currentTime >= m.end) {
                  const next = queueRef.current.shift();
                  if (next) startMarker(next);
                  else { activeRef.current = null; setActiveId(null); v.pause(); }
                }
              }}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onEnded={() => setIsPlaying(false)}
            />
          </div>
          {/* Controles sincronizados para video */}
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-3">
              <span className="font-mono text-xs tabular-nums text-zinc-500">
                {fmt(currentTime)} / {fmt(audioDuration)}
              </span>
              {saveStatus === "saving" && <span className="text-xs text-zinc-500">{saveProgress || "Guardando…"}</span>}
              {saveStatus === "saved" && <span className="text-xs text-emerald-600 dark:text-emerald-400">Guardada ✓</span>}
              {saveStatus === "error" && (
                <button onClick={() => { setSaveStatus("idle"); handleInitiateSave(); }} className={`${linkBtn} !text-amber-700 dark:!text-amber-300`}>
                  Reintentar
                </button>
              )}
            </span>
            {saveStatus !== "saved" && (
              <button onClick={async () => { if (await confirmExitIfNeeded()) resetRecording(); }} className={linkBtn}>
                Empezar de nuevo
              </button>
            )}
          </div>
        </div>
      ) : (
        /* ✅ AUDIO: waveform + botón play (como estaba antes) */
        <div className="space-y-3">
          <div className="flex items-center gap-3 sm:gap-4">
            <button
              onClick={togglePlay}
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-violet-600 text-white transition hover:bg-violet-700 active:scale-95 ${focusRing}`}
              aria-label={isPlaying ? "Pausar" : "Reproducir"}
            >
              {isPlaying ? <PauseIcon /> : <PlayIcon />}
            </button>
            <div className="min-w-0 flex-1">
              <Waveform
                peaks={peaksRef.current}
                version={peaksVersion}
                duration={audioDuration}
                currentTime={currentTime}
                markers={markers}
                activeId={activeId}
                onSeek={seekTo}
                dark={isDarkMode}
              />
            </div>
          </div>
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-3">
              <span className="font-mono text-xs tabular-nums text-zinc-500">
                {fmt(currentTime)} / {fmt(audioDuration)}
              </span>
              {saveStatus === "saving" && <span className="text-xs text-zinc-500">{saveProgress || "Guardando…"}</span>}
              {saveStatus === "saved" && <span className="text-xs text-emerald-600 dark:text-emerald-400">Guardada ✓</span>}
              {saveStatus === "error" && (
                <button onClick={() => { setSaveStatus("idle"); handleInitiateSave(); }} className={`${linkBtn} !text-amber-700 dark:!text-amber-300`}>
                  Reintentar
                </button>
              )}
            </span>
            {saveStatus !== "saved" && (
              <button onClick={async () => { if (await confirmExitIfNeeded()) resetRecording(); }} className={linkBtn}>
                Empezar de nuevo
              </button>
            )}
          </div>
        </div>
      )}
    </div>

    {/* ✅ Elementos de reproducción (solo uno activo según el tipo) */}
    {mediaType === "video" ? (
      <video ref={videoRef} src={audioUrl} hidden />
    ) : (
      <audio
        ref={audioRef}
        src={audioUrl}
        hidden
        onLoadedMetadata={onLoadedMetadata}
        onTimeUpdate={onTimeUpdate}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => setIsPlaying(false)}
      />
    )}

    {/* ✅ Botones UNA SOLA VEZ (para ambos tipos) */}
    {preparing && (
      <div className="flex items-center justify-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
        <Spinner />
        <span>Preparando {mediaType === "video" ? "video" : "audio"}...</span>
      </div>
    )}
    {prepareError && (
      <p className="text-center text-sm leading-snug text-red-600 dark:text-red-400">{prepareError}</p>
    )}
    {audioReady && saveStatus === "idle" && (
      <button onClick={handleInitiateSave} className={primaryBtn}>
        💾 Guardar y Nombrar Sesión
      </button>
    )}
    {audioReady && !transcription && !isProcessing && (
      <button onClick={transcribeAudio} className={primaryBtn}>
        {progress.done > 0 ? "Continuar transcripción" : "Transcribir sesión"}
      </button>
    )}
    {transcribeError && (
      <p className="text-center text-sm leading-snug text-red-600 dark:text-red-400">{transcribeError}</p>
    )}
  </div>
)}
          </section>
          {showSaveModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
              <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl dark:bg-zinc-900">
                <h3 className="mb-4 text-xl font-semibold text-zinc-900 dark:text-zinc-100">Guardar Unidad de Conocimiento</h3>
                <div className="space-y-4">
                  <div>
                    <label className="mb-1 block text-sm font-medium text-zinc-700 dark:text-zinc-300">Nombre de la sesión *</label>
                    <input type="text" value={draftName} onChange={(e) => setDraftName(e.target.value)} placeholder="Ej: Clase de Cálculo" className="w-full rounded-xl border border-zinc-300 bg-white px-4 py-3 text-sm outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" autoFocus />
                  </div>
                  <div>
                    <label className="mb-1 block text-sm font-medium text-zinc-700 dark:text-zinc-300">Etiquetas (separadas por coma)</label>
                    <input type="text" value={draftTags} onChange={(e) => setDraftTags(e.target.value)} placeholder="Ej: Matemáticas, Cálculo" className="w-full rounded-xl border border-zinc-300 bg-white px-4 py-3 text-sm outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
                  </div>
                </div>
                <div className="mt-6 flex gap-3">
                  <button onClick={() => { if (saveStatus !== "saving") setShowSaveModal(false); }} className="flex-1 rounded-full border border-zinc-300 px-4 py-3 text-sm font-medium text-zinc-700 transition hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800" disabled={saveStatus === "saving"}>Cancelar</button>
                  <button onClick={handleConfirmSave} disabled={!draftName.trim() || saveStatus === "saving"} className={`flex-1 rounded-full bg-violet-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-violet-700 disabled:opacity-50 ${focusRing}`}>{saveStatus === "saving" ? saveProgress : "Confirmar y Guardar"}</button>
                </div>
              </div>
            </div>
          )}
          {!isRecording && !audioUrl && (sessions.length > 0 || sessionsLoading || !!sessionsError) && (
            <section className="space-y-3" aria-label="Sesiones guardadas">
              <h2 className="px-1 text-sm font-medium text-zinc-600 dark:text-zinc-400">Sesiones guardadas</h2>
              {sessionsLoading && sessions.length === 0 && (<div className="flex items-center gap-2 px-1 text-sm text-zinc-500"><Spinner /><span>Cargando...</span></div>)}
              {sessionsError && <p className="px-1 text-sm text-zinc-500">{sessionsError}</p>}
              {sessions.length > 0 && (
                <div className="max-h-80 overflow-y-auto overscroll-contain pr-1">
                  <ul className="space-y-2">
                    {sessions.map((s) => (
                      <li key={s.id} className="flex items-center gap-1 rounded-2xl bg-zinc-50 p-1 dark:bg-zinc-900/60">
                        <button onClick={() => openSession(s.id)} disabled={!!openingId} className={`flex min-w-0 flex-1 items-center gap-3 rounded-2xl p-2.5 text-left transition hover:bg-zinc-100 disabled:opacity-60 dark:hover:bg-zinc-900 ${focusRing}`}>
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-violet-700 shadow-sm dark:bg-zinc-800 dark:text-violet-300">{openingId === s.id ? <Spinner /> : <PlayIcon size={16} />}</span>
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium">{s.title}</span>
                            <span className="block text-xs text-zinc-500">{fmt(s.duration)} · {s.hasTranscript ? "transcrita" : "sin transcribir"}{s.hasMarkers ? " · temas" : ""}{s.attachmentCount ? ` · ${s.attachmentCount} adj.` : ""}</span>
                            {s.tags && s.tags.length > 0 && (<span className="mt-1 flex flex-wrap gap-1">{s.tags.slice(0, 3).map((t, i) => (<span key={i} className="rounded-full bg-violet-100 px-1.5 py-0.5 text-[10px] font-medium text-violet-700 dark:bg-violet-900 dark:text-violet-300">{t}</span>))}</span>)}
                          </span>
                        </button>
                        <button onClick={() => deleteSession(s.id)} className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-zinc-400 transition hover:text-red-500 ${focusRing}`} aria-label={`Borrar ${s.title}`}>✕</button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}
          {/* PANEL DE TRANSCRIPCIÓN */}
          {transcription && (
            <Panel
              open={openPanel === "transcript"}
              onToggle={() => togglePanel("transcript")}
              title="Ver transcripción completa"
            >
              <ScrollArea maxHeight="50vh" dark={isDarkMode} className="pr-1">
                <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">{transcription}</p>
              </ScrollArea>
              <button onClick={() => copyToClipboard(transcription, "tr")} className={linkBtn}>{copied === "tr" ? "Copiado ✓" : "Copiar transcripción"}</button>
            </Panel>
          )}
        </div>
        <div className="mt-8 space-y-6 lg:col-span-7 lg:mt-0">
          {isProcessing && (
            <div className="space-y-3 rounded-3xl bg-violet-50 p-5 dark:bg-violet-950/20" role="status" aria-live="polite">
              <div className="flex items-center justify-center gap-2 text-sm font-medium text-violet-700 dark:text-violet-300"><Spinner className="border-violet-600 dark:border-violet-400" /><span>{processStatus}</span></div>
              {progress.total > 1 && (<div className="h-1.5 overflow-hidden rounded-full bg-violet-200 dark:bg-violet-900"><div className="h-full rounded-full bg-violet-600 transition-all duration-500" style={{ width: `${(progress.done / progress.total) * 100}%` }} /></div>)}
            </div>
          )}
          {/* PANEL DE HERRAMIENTAS (TABS + INPUT + RESPUESTA + RESULTADOS + QUIZ) */}
          {showAsk && (
            <Panel
              open={openPanel === "tools"}
              onToggle={() => togglePanel("tools")}
              title="Herramientas de análisis"
            >
              <div className="grid grid-cols-4 rounded-full bg-zinc-100 p-1 dark:bg-zinc-900" role="tablist">
                {modes.map((m) => {
                  const disabled = m.needsSegments && !hasSegments; const active = mode === m.id;
                  return (<button key={m.id} role="tab" aria-selected={active} onClick={() => !disabled && selectMode(m.id)} disabled={disabled} className={`h-10 rounded-full text-[13px] font-medium transition sm:text-sm ${focusRing} ${active ? "bg-white text-violet-700 shadow-sm dark:bg-zinc-800 dark:text-violet-300" : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"} ${disabled ? "cursor-not-allowed opacity-40" : ""}`}>{m.label}</button>);
                })}
              </div>
              
              {showInput && (
                <>
                  <div className={`flex items-end gap-1.5 rounded-3xl border bg-white p-2 transition dark:bg-zinc-950 ${dictActive ? "border-red-400 ring-4 ring-red-400/10" : "border-zinc-200 focus-within:border-violet-500 focus-within:ring-4 focus-within:ring-violet-500/10 dark:border-zinc-800"}`}>
                    <textarea ref={promptRef} value={customPrompt} onChange={(e) => setCustomPrompt(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } }} placeholder={placeholder} rows={1} className="max-h-40 min-h-[2.75rem] flex-1 resize-none bg-transparent px-3 py-3 text-base leading-snug outline-none placeholder:text-zinc-400 sm:text-[15px]" />
                    {canDictate && (<button onClick={toggleDictation} disabled={dictState === "busy"} className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition ${focusRing} ${dictActive ? "animate-pulse bg-red-600 text-white" : "text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"} ${dictState === "busy" ? "opacity-60" : ""}`} aria-label="Dictar">{dictState === "busy" ? <Spinner /> : <MicIcon />}</button>)}
                    {mode !== "quiz" && (<button onClick={submit} disabled={!canSubmit} className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-violet-600 text-white transition hover:bg-violet-700 active:scale-95 disabled:cursor-not-allowed disabled:opacity-30 ${focusRing}`} aria-label="Enviar"><SendIcon /></button>)}
                  </div>
                  {mode === "quiz" && (<button onClick={submit} disabled={!canSubmit} className={primaryBtn}>Generar preguntas</button>)}
                  {mode !== "quiz" && !customPrompt.trim() && !parsedCitations.length && !resultsVisible && (mode === "answer" || hasSegments) && (
                    <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden">
                      {suggestions.map((s) => (<button key={s} onClick={() => { setCustomPrompt(s); promptRef.current?.focus(); }} className={`h-9 shrink-0 rounded-full border border-zinc-200 px-4 text-[13px] text-zinc-600 transition hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700 dark:border-zinc-800 dark:text-zinc-400 dark:hover:border-violet-800 dark:hover:bg-violet-950/40 dark:hover:text-violet-300 ${focusRing}`}>{s}</button>))}
                    </div>
                  )}
                </>
              )}
              {/* RESPUESTA DE LA IA */}
              {mode === "answer" && parsedCitations.length > 0 && (
                <div className="space-y-4 rounded-2xl bg-white p-4 dark:bg-zinc-950 shadow-sm">
                  <ScrollArea maxHeight="50vh" dark={isDarkMode} className="pr-1">
                    <div className="space-y-3">
                      {parsedCitations.map((chunk, i) => {
                        if (chunk.type === 'text') return chunk.content ? <div key={i} className="whitespace-pre-wrap break-words text-[15px] leading-relaxed text-zinc-800 dark:text-zinc-200">{chunk.content}</div> : null;
                        if (chunk.kind === 'pdf' && chunk.fragment) {
                          return (
                            <div key={i} className="rounded-xl border-l-4 border-violet-500 bg-violet-50 p-4 dark:bg-violet-950/30 dark:border-violet-600">
                              <div className="flex items-center justify-between mb-2">
                                <span className="text-xs font-semibold text-violet-700 dark:text-violet-300">📄 {chunk.fragment.docName} · Página {chunk.fragment.page}</span>
                                <button onClick={() => handleCitationClick(chunk)} className="text-xs text-violet-600 hover:underline dark:text-violet-400">Ver en visor →</button>
                              </div>
                              <p className="text-sm leading-relaxed text-zinc-700 dark:text-zinc-300 italic">"{chunk.fragment.text}"</p>
                            </div>
                          );
                        }
                        return (<button key={i} onClick={() => handleCitationClick(chunk)} className="inline-flex items-center gap-1 px-2 py-0.5 mx-1 rounded bg-violet-100 text-violet-700 text-xs font-medium hover:bg-violet-200 dark:bg-violet-900 dark:text-violet-300 transition cursor-pointer align-middle">{chunk.label}</button>);
                      })}
                    </div>
                  </ScrollArea>
                  <div className="flex flex-wrap gap-4 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                    <button onClick={() => { const text = parsedCitations.map(c => c.type === 'text' ? c.content : c.label).join(''); copyToClipboard(text, "answer"); }} className={linkBtn}>{copied === "answer" ? "Copiado ✓" : "Copiar"}</button>
                    <button onClick={() => toggleSpeech(parsedCitations.map(c => c.type === 'text' ? c.content : '').join(''))} className={`${linkBtn} flex items-center gap-1.5`}>{isSpeaking ? <PauseIcon size={14} /> : <SpeakerIcon size={14} />} {isSpeaking ? "Detener" : "Escuchar"}</button>
                    <button onClick={() => saveQuickItem("note")} disabled={quickSaving} className={`${linkBtn} font-medium !text-violet-700 dark:!text-violet-300 flex items-center gap-1 disabled:opacity-40`}>📝 Guardar como Nota</button>
                    <button onClick={() => saveQuickItem("task")} disabled={quickSaving} className={`${linkBtn} font-medium !text-amber-700 dark:!text-amber-300 flex items-center gap-1 disabled:opacity-40`}>📌 Guardar como Tarea</button>
                    <button onClick={() => { setParsedCitations([]); if (typeof window !== "undefined" && window.speechSynthesis) window.speechSynthesis.cancel(); setIsSpeaking(false); }} className={linkBtn}>Limpiar</button>
                  </div>
                </div>
              )}
              {/* RESULTADOS DE MARCADORES/TEMAS */}
              {resultsVisible && (
                <div className="space-y-3" aria-live="polite">
                  {markersLoading && (
                    <div className="flex items-center justify-center gap-2 py-2 text-sm text-zinc-600 dark:text-zinc-400">
                      <Spinner />
                      <span>{mode === "topics" ? "Detectando temas..." : "Buscando momentos..."}</span>
                    </div>
                  )}
                  {markersError && (
                    <div className="space-y-2 text-center">
                      <p className="text-sm text-red-600 dark:text-red-400">{markersError}</p>
                      {mode === "topics" && (
                        <button onClick={() => findMarkers("", "topics")} className={`${linkBtn} !text-violet-700 dark:!text-violet-300`}>🔄 Analizar y generar nuevos temas</button>
                      )}
                    </div>
                  )}
                  {mode === "topics" && !markersLoading && !markersError && markers.length > 0 && (
                    <p className="text-center text-sm font-medium text-emerald-700 dark:text-emerald-300">
                      ✅ {markers.length} tema(s) guardados en el historial de la sesión
                    </p>
                  )}
                  {mode === "markers" && markers.length > 0 && (
                    <>
                      <div className="flex items-center justify-between px-1">
                        <span className="text-sm text-zinc-500">{markers.length} {markers.length === 1 ? "momento" : "momentos"}</span>
                        <div className="flex items-center gap-4">
                          {marksSavedId ? (
                            <>
                              <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">✓ Guardada</span>
                              <button onClick={() => deleteHistoryItem(marksSavedId)} className={`${linkBtn} font-medium !text-red-600 dark:!text-red-400`}>🗑️ Borrar</button>
                            </>
                          ) : (
                            <button onClick={persistMarkers} disabled={savingMarks} className={`${linkBtn} font-medium !text-emerald-700 dark:!text-emerald-300 disabled:opacity-50`}>{savingMarks ? "Guardando…" : "💾 Guardar marca"}</button>
                          )}
                          <button onClick={playAllMarkers} className={`${linkBtn} font-medium !text-violet-700 dark:!text-violet-300`}>Reproducir todos</button>
                          <button onClick={stopPlayback} className={linkBtn}>Parar</button>
                        </div>
                      </div>
                      <ScrollArea maxHeight="40vh" dark={isDarkMode} className="pr-1">
                        <ul className="space-y-2">
                          {markers.map((m) => {
                            const active = m.id === activeId;
                            return (
                              <li key={m.id}>
                                <button onClick={() => (active ? stopPlayback() : playMarker(m))} aria-pressed={active} className={`flex w-full items-start gap-3 rounded-2xl p-3.5 text-left transition ${focusRing} ${active ? "bg-violet-50 ring-1 ring-violet-300 dark:bg-violet-950/40 dark:ring-violet-800" : "bg-zinc-50 hover:bg-zinc-100 dark:bg-zinc-900/60 dark:hover:bg-zinc-900"}`}>
                                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition ${active ? "bg-violet-600 text-white" : "bg-white text-violet-700 shadow-sm dark:bg-zinc-800 dark:text-violet-300"}`}>{active ? <PauseIcon size={16} /> : <PlayIcon size={16} />}</span>
                                  <span className="min-w-0 flex-1">
                                    <span className="flex items-baseline justify-between gap-3"><span className="text-sm font-medium leading-snug">{m.title}</span><span className="shrink-0 font-mono text-xs tabular-nums text-zinc-500">{fmt(m.start)}</span></span>
                                    {m.summary && <span className="mt-1 block text-[13px] leading-snug text-zinc-600 dark:text-zinc-400">{m.summary}</span>}
                                  </span>
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      </ScrollArea>
                    </>
                  )}
                </div>
              )}
              {/* QUIZ */}
              {mode === "quiz" && quizLoading && (<div className="flex items-center justify-center gap-2 py-4 text-sm text-zinc-600 dark:text-zinc-400"><Spinner /><span>Preparando preguntas...</span></div>)}
              {mode === "quiz" && quizError && !quizLoading && (<p className="text-center text-sm text-red-600 dark:text-red-400">{quizError}</p>)}
              {mode === "quiz" && currentQ && !quizFinished && (
                <div className="space-y-5 rounded-2xl bg-white p-5 dark:bg-zinc-950 shadow-sm">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs text-zinc-500">
                      <span>Pregunta {qIndex + 1} de {quiz.length}</span>
                      <div className="flex gap-2">
                        {!isQuizFromHistory && (
                          <button onClick={saveQuizToHistory} disabled={quizAlreadySaved} className={`${linkBtn} ${quizAlreadySaved ? "opacity-50 cursor-not-allowed" : ""}`}>
                            {quizAlreadySaved ? "✓ Guardado" : "💾 Guardar"}
                          </button>
                        )}
                        <button onClick={exitQuiz} className={linkBtn}>Salir</button>
                      </div>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                      <div className="h-full rounded-full bg-violet-600 transition-all duration-300" style={{ width: `${(qIndex / quiz.length) * 100}%` }} />
                    </div>
                  </div>
                  <p className="text-base font-medium leading-snug">{currentQ.question}</p>
                  <div className="space-y-2">
                    {currentQ.options.map((opt, i) => (
                      <button key={i} onClick={() => pickAnswer(i)} disabled={picked !== null} className={`flex w-full items-start gap-3 rounded-2xl border p-3.5 text-left text-sm leading-snug transition ${focusRing} ${optionClass(i)}`}>
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-xs font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                          {picked !== null && i === currentQ.correct ? <CheckIcon /> : picked === i ? <CrossIcon /> : LETTERS[i]}
                        </span>
                        <span className="min-w-0 flex-1 pt-0.5">{opt}</span>
                      </button>
                    ))}
                  </div>
                  {picked !== null && (
                    <div className="space-y-3 rounded-2xl bg-zinc-50 p-4 dark:bg-zinc-900">
                      <p className={`text-sm font-semibold ${picked === currentQ.correct ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}>
                        {picked === currentQ.correct ? "¡Correcto!" : `Incorrecto. Era ${LETTERS[currentQ.correct]}.`}
                      </p>
                      {currentQ.explanation && (
                        <div className="text-[13px] leading-relaxed text-zinc-600 dark:text-zinc-400">
                          {parseAndValidateCitations(currentQ.explanation, segments, attachments).map((chunk, i) =>
                            chunk.type === "text" ? (
                              <span key={i}>{chunk.content}</span>
                            ) : (
                              <button key={i} onClick={() => handleCitationClick(chunk)} className="inline-flex items-center gap-1 px-1.5 py-0.5 mx-0.5 rounded bg-violet-100 text-violet-700 text-[11px] font-medium hover:bg-violet-200 dark:bg-violet-900 dark:text-violet-300 transition cursor-pointer align-middle">
                                {chunk.label}
                              </button>
                            )
                          )}
                        </div>
                      )}
                      {/* ═══════════════════════════════════════════════════════════════ */}
                      {/* NUEVA SECCIÓN DE FUENTE VERIFICABLE (BLINDADA Y EN EL LUGAR CORRECTO) */}
                      {/* ═══════════════════════════════════════════════════════════════ */}
                      {/* NUEVA SECCIÓN DE FUENTE VERIFICABLE (LEE q.source CORRECTAMENTE) */}
{currentQ?.source && (
  <div className="space-y-3 pt-3 border-t border-zinc-200 dark:border-zinc-800">
    {(() => {
      const s = currentQ.source!;
      const att = attachments.find(a => a.name === s.fileName);
      
      // ✅ Ahora TypeScript conoce firstSegIdx y lastSegIdx, sin necesidad de "as any"
      let seekTime = s.at ?? 0;
      let endTime = (s.at ?? 0) + 30; // Fallback por defecto
      
      const firstIdx = s.firstSegIdx ?? null;
      const lastIdx = s.lastSegIdx ?? firstIdx;

      if (firstIdx !== null && att?.segments && att.segments[firstIdx]) {
        seekTime = att.segments[firstIdx].start;
        endTime = (lastIdx !== null && att.segments[lastIdx]) 
          ? att.segments[lastIdx].end 
          : (att.segments[firstIdx].end || seekTime + 30);
      }

      const displayTime = firstIdx !== null && att?.segments?.[firstIdx] 
        ? att.segments[firstIdx].start 
        : (s.at || 0);

      return (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Fuente verificable
            </span>
            
            {(s.kind === "audio" || s.kind === "video" || s.kind === "att_audio" || s.kind === "class") && (s.at !== null || firstIdx !== null) && (
              <button
                onClick={() => {
                  if (s.kind === "class" || s.fileName === "Clase principal" || s.fileName === "Clase Principal") {
                    playSource(seekTime);
                  } else if (att) {
                    setAttachmentModalData({ ...att, _seekTime: seekTime, _endTime: endTime } as any);
                  }
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-violet-100 px-2.5 py-1 text-xs font-medium text-violet-700 hover:bg-violet-200 dark:bg-violet-900 dark:text-violet-300 transition"
              >
                ▶ Escuchar/Ver desde {fmt(displayTime)}
              </button>
            )}
            
            <button
              onClick={() => {
                if (s.kind === "pdf") {
                  const fakeChunk: ParsedChunk = {
                    type: 'citation',
                    kind: 'pdf',
                    id: s.chunkId,
                    label: `📄 ${s.fileName}`,
                    value: att || s.fileName,
                    fragment: {
                      text: s.quote,
                      page: s.page ?? 1,
                      docName: s.fileName
                    }
                  };
                  handleCitationClick(fakeChunk);
                } else if (att) {
                  setAttachmentModalData({ ...att, _seekTime: seekTime, _endTime: endTime } as any);
                }
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-zinc-100 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 transition"
            >
              📖 Ver en "{s.fileName}"
            </button>
          </div>
          
          <div className="rounded-lg bg-zinc-50 p-3 dark:bg-zinc-900/50 border border-zinc-100 dark:border-zinc-800">
            <p className="text-xs text-zinc-600 dark:text-zinc-400 italic leading-relaxed">
              "{s.quote}"
            </p>
          </div>
        </>
      );
    })()}
  </div>
)}
                      <button onClick={nextQuestion} className={primaryBtn}>{qIndex + 1 === quiz.length ? "Ver resultado" : "Siguiente"}</button>
                    </div>
                  )}
                </div>
              )}
              {mode === "quiz" && quizFinished && (
                <div className="space-y-5 rounded-2xl bg-white p-5 dark:bg-zinc-950 shadow-sm">
                  <div className="space-y-1 text-center">
                    <p className="text-4xl font-light tabular-nums">{score}<span className="text-xl text-zinc-400"> / {quiz.length}</span></p>
                    <p className="text-sm text-zinc-500">{score === quiz.length ? "¡Perfecto!" : score >= quiz.length * 0.7 ? "Muy bien." : "Vale la pena repasar."}</p>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {!isQuizFromHistory && (
                      <button onClick={saveQuizToHistory} disabled={quizAlreadySaved}
                        className={`${primaryBtn} !bg-white !text-violet-700 ring-1 ring-violet-300 hover:!bg-violet-50 dark:!bg-zinc-950 dark:!text-violet-300 dark:ring-violet-800 ${quizAlreadySaved ? "opacity-50 cursor-not-allowed" : ""}`}>
                        {quizAlreadySaved ? "✓ Guardado" : "💾 Guardar"}
                      </button>
                    )}
                    <button onClick={retryQuiz} className={primaryBtn}>Repetir</button>
                    <button onClick={exitQuiz} className={primaryBtn}>Nuevo quiz</button>
                  </div>
                </div>
              )}
            </Panel>
          )}
          {/* PANEL DE HISTORIAL CON ÍTEMS COLAPSABLES */}
          {hasActiveSession && (
            <Panel
              open={openPanel === "history"}
              onToggle={() => togglePanel("history")}
              title="Historial de la Sesión"
              badge={sessionHistory.length || undefined}
            >
              {sessionHistory.length > 0 && (
                <div className="flex gap-1.5 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {([
                    { id: "all", label: "Todos" }, { id: "task", label: "📌 Tareas" },
                    { id: "note", label: "📝 Notas" }, { id: "quiz", label: "🎯 Quizzes" },
                    { id: "markers", label: "🏷️ Temas" }, { id: "marks", label: "🔖 Marcas" }, { id: "system", label: "🔄 Sistema" },
                  ] as { id: HistoryFilter; label: string }[]).map(f => (
                    <button key={f.id} onClick={() => setHistoryFilter(f.id)} className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition ${historyFilter === f.id ? "bg-violet-600 text-white" : "bg-white text-zinc-600 hover:bg-zinc-100 dark:bg-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-700"}`}>{f.label}</button>
                  ))}
                </div>
              )}
              {filteredHistory.length === 0 ? (
                <p className="text-sm text-zinc-500">{sessionHistory.length === 0 ? "Aún no hay elementos en el historial." : "No hay elementos con este filtro."}</p>
              ) : (
                <ScrollArea maxHeight="55vh" dark={isDarkMode} className="pr-1">
                  <ul className="space-y-2">
                    {filteredHistory.map((item) => {
                      const isQuiz = item.type === 'quiz';
                      const isMarkers = item.type === 'markers' || item.type === 'marks';
                      const isLongContent = item.type === 'note' || item.type === 'task' || item.type === 'qa';
                      const isExpanded = expandedId === item.id;
                      const contentChunks = (!isQuiz && !isMarkers) ? parseAndValidateCitations(item.content, segments, attachments) : [];

                      return (
                        <li key={item.id} className={`rounded-xl shadow-sm overflow-hidden ${historyCardBg(item.type)}`}>
                          <button
                            type="button"
                            onClick={() => isLongContent ? toggleExpanded(item.id) : undefined}
                            className={`w-full text-left p-3 ${isLongContent ? "cursor-pointer hover:bg-black/5 dark:hover:bg-white/5" : "cursor-default"}`}
                          >
                            <div className="flex items-center justify-between">
                              <span className={`text-xs font-bold uppercase tracking-wider ${historyTypeColor(item.type)}`}>
                                {historyTypeLabel(item.type)}
                              </span>
                              <div className="flex items-center gap-2">
                                <span className="text-xs text-zinc-400">{new Date(item.timestamp).toLocaleString("es-CO", { dateStyle: "short", timeStyle: "short" })}</span>
                                {isLongContent && (
                                  <span className={`transition-transform duration-200 ${isExpanded ? "rotate-90" : ""}`}>
                                    <ChevronIcon />
                                  </span>
                                )}
                              </div>
                            </div>
                            <h4 className={`mt-1 font-medium ${item.type === 'system_update' ? 'text-zinc-600 dark:text-zinc-300' : 'text-zinc-800 dark:text-zinc-200'}`}>{item.title}</h4>
                            {isLongContent && !isExpanded && item.content && (
                              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400 line-clamp-2">
                                {item.content.replace(/\[(AUDIO|PDF|MIDI|VIDEO|ATT_AUDIO):[^\]]+\]/g, "…").slice(0, 140)}
                              </p>
                            )}
                          </button>

                          {isQuiz ? (
                            <div className="px-3 pb-3 flex flex-wrap gap-2">
                              <button onClick={() => loadQuizFromHistory(item.content)} className="inline-flex items-center gap-1 rounded-lg bg-amber-100 px-3 py-1.5 text-xs font-medium text-amber-700 hover:bg-amber-200 dark:bg-amber-900 dark:text-amber-300 transition">🔄 Repetir este quiz</button>
                              <button onClick={() => deleteHistoryItem(item.id)} className="inline-flex items-center gap-1 rounded-lg bg-red-100 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-200 dark:bg-red-900 dark:text-red-300 transition">🗑️ Borrar</button>
                            </div>
                          ) : isMarkers ? (
                            <div className="px-3 pb-3 space-y-2">
                              {(() => {
                                try {
                                  const data = JSON.parse(item.content);
                                  return (
                                    <>
                                      {data.question ? <p className="text-xs text-zinc-500 italic">Pregunta: {data.question}</p> : null}
                                      <ScrollArea maxHeight="30vh" dark={isDarkMode} className="pr-1">
                                        <ul className="space-y-1">
                                          {data.markers.map((m: Marker, idx: number) => (
                                            <li key={idx}>
                                              <button onClick={() => playSegment({ start: m.start, end: m.end, text: m.summary })} className="flex w-full items-center gap-2 rounded-lg bg-white p-2 text-left text-xs hover:bg-zinc-50 dark:bg-zinc-800 dark:hover:bg-zinc-700 transition">
                                                <span className="font-mono text-violet-600 dark:text-violet-400">{fmt(m.start)}</span>
                                                <span className="flex-1 text-zinc-700 dark:text-zinc-300">{m.title}</span>
                                              </button>
                                            </li>
                                          ))}
                                        </ul>
                                      </ScrollArea>
                                      <div className="flex flex-wrap gap-2">
                                        {!data.question && (
                                          <button onClick={() => findMarkers("", "topics")} disabled={markersLoading} className="inline-flex items-center gap-1 rounded-lg bg-violet-100 px-3 py-1.5 text-xs font-medium text-violet-700 hover:bg-violet-200 dark:bg-violet-900 dark:text-violet-300 transition disabled:opacity-50">
                                            {markersLoading ? "Regenerando..." : "🔄 Nuevos temas"}
                                          </button>
                                        )}
                                        {item.type === "marks" && (
                                          <button onClick={() => deleteHistoryItem(item.id)} className="inline-flex items-center gap-1 rounded-lg bg-red-100 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-200 dark:bg-red-900 dark:text-red-300 transition">🗑️ Borrar</button>
                                        )}
                                      </div>
                                    </>
                                  );
                                } catch { return <p className="text-xs text-zinc-500">Datos no disponibles</p>; }
                              })()}
                            </div>
                          ) : isLongContent && isExpanded ? (
  <div className="px-3 pb-3 space-y-3">
    <ScrollArea maxHeight="40vh" dark={isDarkMode} className="pr-1">
      <div className={`text-sm whitespace-pre-wrap ${item.type === 'system_update' ? 'text-zinc-500 dark:text-zinc-400' : 'text-zinc-600 dark:text-zinc-400'}`}>
        {contentChunks.map((chunk, i) => chunk.type === 'text' ? (<span key={i}>{chunk.content}</span>) : (
          <button key={i} onClick={() => handleCitationClick(chunk)} className="inline-flex items-center gap-1 px-1.5 py-0.5 mx-0.5 rounded bg-violet-100 text-violet-700 text-[11px] font-medium hover:bg-violet-200 dark:bg-violet-900 dark:text-violet-300 transition cursor-pointer align-middle">{chunk.label}</button>
        ))}
      </div>
    </ScrollArea>

    {/* ═══════════════════════════════════════════════════════════════ */}
    {/* SECCIÓN DE EVIDENCIAS (SOLO PARA TAREAS) */}
    {/* ═══════════════════════════════════════════════════════════════ */}
    {item.type === 'task' && (
      <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">Evidencias de la tarea</span>
          <label className="cursor-pointer inline-flex items-center gap-1 rounded-lg bg-violet-100 px-2.5 py-1 text-xs font-medium text-violet-700 hover:bg-violet-200 dark:bg-violet-900 dark:text-violet-300 transition">
            <UploadIcon /> Añadir
            <input 
              type="file" 
              multiple 
              accept=".pdf, audio/*, video/*, .mid, .midi" 
              className="hidden" 
              onChange={(e) => { handleAddTaskEvidence(item.id, e.target.files); e.target.value = ""; }}
              disabled={readingFiles}
            />
          </label>
        </div>
        
        {item.evidences && item.evidences.length > 0 ? (
          <ul className="space-y-2">
            {item.evidences.map((ev) => (
              <li 
                key={ev.id} 
                className="flex items-center justify-between gap-2 rounded-lg bg-zinc-50 p-2 dark:bg-zinc-900/50 border border-zinc-100 dark:border-zinc-800"
              >
                <div 
                  className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer hover:opacity-80 transition"
                  onClick={() => setAttachmentModalData(ev)}
                >
                  <FileIcon type={ev.type} />
                  <span className="text-xs text-zinc-700 dark:text-zinc-300 truncate">{ev.name}</span>
                  {ev.b2Key && <span className="text-[10px] text-emerald-600 dark:text-emerald-400" title="Guardado en la nube">☁️</span>}
                  {!ev.b2Key && saveStatus !== "saving" && <span className="text-[10px] text-amber-500" title="Este archivo no está en la nube: vuelve a añadirlo">⚠️</span>}
                </div>
                <button 
                  onClick={(e) => { e.stopPropagation(); handleRemoveTaskEvidence(item.id, ev.id); }}
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-zinc-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 transition"
                  title="Eliminar evidencia"
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-zinc-400 italic">Sin evidencias adjuntas.</p>
        )}
      </div>
    )}
  </div>
)  : item.type === 'system_update' ? (
                            <div className={`px-3 pb-3 text-sm whitespace-pre-wrap text-zinc-500 dark:text-zinc-400`}>
                              {contentChunks.map((chunk, i) => chunk.type === 'text' ? (<span key={i}>{chunk.content}</span>) : null)}
                            </div>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                </ScrollArea>
              )}
            </Panel>
          )}
          {/* PANEL DE ARCHIVOS DE APOYO */}
          {hasActiveSession && (
            <Panel
              open={openPanel === "files"}
              onToggle={() => togglePanel("files")}
              title="Archivos de apoyo"
              badge={attachments.length || undefined}
            >
              <input type="file" accept=".pdf, audio/*, video/*, .mid, .midi" multiple ref={supportingFilesRef} onChange={handleSupportingFilesChange} disabled={readingFiles} hidden />
              <button onClick={() => supportingFilesRef.current?.click()} disabled={readingFiles} className={`flex w-full flex-col items-center gap-1 rounded-2xl border border-dashed border-zinc-300 px-4 py-5 text-sm text-zinc-600 transition hover:border-violet-400 hover:bg-violet-50/50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-400 dark:hover:border-violet-700 dark:hover:bg-violet-950/20 ${focusRing}`}>
                <span className="inline-flex items-center gap-2 font-medium"><UploadIcon /> Añadir archivos</span>
                <span className="text-xs text-zinc-400">PDF, Audio, Video, MIDI</span>
              </button>
              {readingFiles && (<div className="flex items-center gap-2 text-sm text-zinc-500"><Spinner /><span>Procesando...</span></div>)}
              {attachments.length > 0 && (
                <ScrollArea maxHeight="40vh" dark={isDarkMode} className="pr-1">
                  <ul className="space-y-2">
                    {attachments.map((att) => (
                      <li key={att.id} className="rounded-xl bg-white shadow-sm dark:bg-zinc-900">
                        <div
                          className="flex items-center justify-between gap-2 px-3 py-2.5 cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800 transition rounded-xl"
                          onClick={() => setAttachmentModalData(att)}
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-3">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-100 dark:bg-zinc-800">
                              <FileIcon type={att.type} />
                            </div>
                            <div className="min-w-0 flex-1">
                              <span className="block truncate text-sm text-zinc-700 dark:text-zinc-300">{att.name}</span>
                              <span className="text-xs text-zinc-400">
                                {(att.size / 1024 / 1024).toFixed(1)} MB
                                {att.type === "pdf" && att.pages && ` · ${att.pages} pág.`}
                                {(att.type === "audio" || att.type === "video") && att.transcription && " · ✅ transcrito"}
                                {(att.type === "audio" || att.type === "video") && !att.transcription && " · sin transcribir"}
                              </span>
                            </div>
                          </div>
                          <button
                            onClick={(e) => { e.stopPropagation(); removeAttachment(att.id); }}
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-zinc-400 transition hover:text-red-500 ${focusRing}`}
                          >
                            ✕
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </ScrollArea>
              )}
            </Panel>
          )}
        </div>
      </div>
    </main>
  </div>
  );
}