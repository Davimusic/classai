"use client";

import { useState, useRef, useEffect } from "react";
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
type QuizQ = { question: string; options: string[]; correct: number; explanation: string; ref: string; at: number | null };

type Attachment = {
  id: string; name: string; type: "pdf" | "audio" | "video" | "midi";
  size: number; localUrl?: string; b2Key?: string; url?: string; text?: string; pages?: number;
};

type SessionHistoryItem = {
  id: string; timestamp: string;
  type: "qa" | "task" | "note" | "system_update" | "quiz" | "markers";
  title: string; content: string;
};

type SavedSession = { 
  id: string; title: string; createdAt: string; duration: number; hasTranscript: boolean;
  hasMarkers?: boolean; tags?: string[]; attachmentCount?: number; historyCount?: number;
};

type SaveStatus = "idle" | "saving" | "saved" | "error";
type HistoryFilter = "all" | "qa" | "task" | "note" | "quiz" | "markers" | "system";

type ParsedChunk = 
  | { type: 'text'; content: string }
  | { type: 'citation'; kind: 'audio' | 'pdf' | 'midi' | 'video' | 'att_audio'; id: string; label: string; value: any; fragment?: { text: string; page: number; docName: string } };

type Toast = { message: string; type: 'success' | 'error' | 'info' } | null;

// ═══════════════════════════════════════════════════════════════════════════
// CONSTANTES Y HELPERS
// ═══════════════════════════════════════════════════════════════════════════
const MAX_SECONDS = 7200; const MAX_UPLOAD_SECONDS = 7500; const WARN_REMAINING = 20 * 60;
const CHUNK_SECONDS = 120; const PEAK_STEP = 0.2; const LETTERS = ["A", "B", "C", "D"];

const fmt = (s: number) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = Math.floor(s % 60);
  return h > 0 ? `${h}:${m.toString().padStart(2, "0")}:${sec.toString().padStart(2, "0")}` : `${m.toString().padStart(2, "0")}:${sec.toString().padStart(2, "0")}`;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const generateDefaultTitle = () => "Sesión del " + new Date().toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" });
const sysEvent = (title: string, content: string): SessionHistoryItem => ({ id: Math.random().toString(36).slice(2, 9), timestamp: new Date().toISOString(), type: "system_update", title, content });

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

  const [isSpeaking, setIsSpeaking] = useState(false);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [readingFiles, setReadingFiles] = useState(false);
  
  // CORRECCIÓN: Modal para archivos de apoyo (reemplaza la expansión inline)
  const [attachmentModalData, setAttachmentModalData] = useState<Attachment | null>(null);
  // CORRECCIÓN: Modal para citas de PDF con índice
  const [pdfCitationModalData, setPdfCitationModalData] = useState<{ fragment: { text: string; page: number; docName: string }; allCitations: ParsedChunk[] } | null>(null);
  
  const supportingFilesRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const promptRef = useRef<HTMLTextAreaElement>(null);

  const [peaksVersion, setPeaksVersion] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [markers, setMarkers] = useState<Marker[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [markersLoading, setMarkersLoading] = useState(false);
  const [markersError, setMarkersError] = useState("");
  const markersReqRef = useRef(0);

  const [quiz, setQuiz] = useState<QuizQ[]>([]);
  const [answers, setAnswers] = useState<(number | null)[]>([]);
  const [qIndex, setQIndex] = useState(0);
  const [quizCount, setQuizCount] = useState(5);
  const [quizLoading, setQuizLoading] = useState(false);
  const [quizError, setQuizError] = useState("");
  const quizReqRef = useRef(0);
  const [isQuizFromHistory, setIsQuizFromHistory] = useState(false); // CORRECCIÓN: Flag para quizzes cargados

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

  const [sessionHistory, setSessionHistory] = useState<SessionHistoryItem[]>([]);
  const [parsedCitations, setParsedCitations] = useState<ParsedChunk[]>([]);
  const [toast, setToast] = useState<Toast>(null);
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>("all");
  const targetEndTimeRef = useRef<number | null>(null);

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

  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 3500); return () => clearTimeout(t); }, [toast]);
  useEffect(() => { return () => { if (typeof window !== "undefined" && window.speechSynthesis) window.speechSynthesis.cancel(); }; }, []);

  const checkHealth = async () => { try { const r = await fetch("/api/health", { cache: "no-store" }); setHealth(await r.json()); } catch { setHealth(null); } };

  useEffect(() => {
    setCanDictate(typeof MediaRecorder !== "undefined"); setOnline(navigator.onLine);
    const on = () => { setOnline(true); checkHealth(); }, off = () => setOnline(false);
    window.addEventListener("online", on); window.addEventListener("offline", off); checkHealth();
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);

  useEffect(() => {
    // CORRECCIÓN: Proteger también durante uploads (saveStatus === "saving")
    const need = isRecording || isProcessing || preparing || saveStatus === "saving" || (!!audioBlob && !transcription && saveStatus !== "saved");
    if (!need) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h); return () => window.removeEventListener("beforeunload", h);
  }, [isRecording, isProcessing, preparing, audioBlob, transcription, saveStatus]);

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

  const handleSupportingFilesChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (supportingFilesRef.current) supportingFilesRef.current.value = "";
    if (files.length === 0) return;
    setReadingFiles(true);
    const newAttachments: Attachment[] = []; const pairs: { file: File; att: Attachment }[] = [];
    for (const file of files) {
      const id = Math.random().toString(36).slice(2, 9); let att: Attachment;
      if (file.type === "application/pdf") {
        try {
          const { text, pages } = await extractPdfText(file);
          if (text.replace(/\[Página \d+\]/g, "").trim().length < 50) { await modal.alert({ title: "PDF no legible", message: `"${file.name}" parece escaneado.`, variant: "warning" }); continue; }
          att = { id, name: file.name, type: "pdf", size: file.size, text, pages, localUrl: URL.createObjectURL(file) };
        } catch { await modal.alert({ title: "Error", message: `No se pudo leer "${file.name}".`, variant: "danger" }); continue; }
      } else if (file.type.startsWith("audio/") || file.type.startsWith("video/") || file.name.endsWith(".mid") || file.name.endsWith(".midi")) {
        att = { id, name: file.name, type: file.name.endsWith(".mid") || file.name.endsWith(".midi") ? "midi" : (file.type.startsWith("audio/") ? "audio" : "video"), size: file.size, localUrl: URL.createObjectURL(file) };
      } else { await modal.alert({ title: "Tipo no soportado", message: file.name, variant: "warning" }); continue; }
      newAttachments.push(att); pairs.push({ file, att });
    }
    const baseIndex = attachments.length; const merged0 = [...attachments, ...newAttachments];
    setAttachments(merged0); setReadingFiles(false);

    if (saveStatus === "saved" && sessionIdRef.current && pairs.length > 0) {
      setSaveStatus("saving"); setSaveWarning(""); setSaveProgress("Actualizando sesión...");
      try {
        const keys = new Map<string, string>(); const failed: string[] = [];
        for (let i = 0; i < pairs.length; i++) {
          try { const b2Key = await uploadSupportingFile(pairs[i].att, sessionIdRef.current, baseIndex + i, pairs[i].file); keys.set(pairs[i].att.id, b2Key); }
          catch { failed.push(pairs[i].att.name); }
        }
        const merged = merged0.map(a => keys.has(a.id) ? { ...a, b2Key: keys.get(a.id), localUrl: a.localUrl } : a);
        const okNames = pairs.filter(p => keys.has(p.att.id) || p.att.type === "pdf").map(p => p.att.name);
        let hist = sessionHistory;
        if (okNames.length > 0) hist = [...sessionHistory, sysEvent("Archivos agregados", `Se añadieron: ${okNames.join(", ")}`)];
        const tags = draftTags.split(",").map(t => t.trim()).filter(Boolean);
        await saveSession(tags, merged.filter(a => a.b2Key || a.type === "pdf"), hist, markers);
        setAttachments(merged); setSessionHistory(hist);
        if (failed.length) setSaveWarning(`No se pudo subir: ${failed.join(", ")}`);
        else setToast({ message: `✅ ${okNames.length} archivo(s) guardado(s)`, type: 'success' });
        setSaveStatus("saved"); refreshSessions();
      } catch { setSaveStatus("error"); setSaveError("No se pudieron guardar los archivos."); }
      finally { setSaveProgress(""); }
    } else if (pairs.length > 0) { setToast({ message: `📎 ${pairs.length} archivo(s) añadido(s) localmente`, type: 'info' }); }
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
      } catch { setSaveWarning("No se pudo actualizar la sesión."); }
    }
  };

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

  const saveSession = async (tags: string[] = [], savedAttachments: Attachment[] = [], history: SessionHistoryItem[] = [], savedMarkers: Marker[] = []): Promise<void> => {
    if (!sessionIdRef.current || !audioKeyRef.current) throw new Error("Sesión no inicializada");
    const safeAttachments = savedAttachments.filter(a => a.b2Key || a.type === "pdf");
    const res = await fetch("/api/storage/session", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: sessionIdRef.current, title: titleRef.current, createdAt: createdAtRef.current, audioKey: audioKeyRef.current, audioType: audioTypeRef.current, duration: durationRef.current, peaks: peaksRef.current.map((p) => Math.round(p * 100)), transcription: transcriptRef.current.text, segments: transcriptRef.current.segments, tags, attachments: safeAttachments, history, markers: savedMarkers }),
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
        setSaveProgress("Subiendo audio...");
        const type = audioBlob.type || "application/octet-stream", ext = type.includes("webm") ? "webm" : type.includes("wav") ? "wav" : "bin";
        const r = await fetch("/api/storage/upload-url", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sessionId: id, filename: `audio.${ext}`, contentType: type, ext }) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || "No se pudo preparar el audio.");
        const put = await fetch(d.url, { method: "PUT", headers: { "Content-Type": d.contentType || type }, body: audioBlob });
        if (!put.ok) throw new Error("La nube rechazó el audio.");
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
      setSaveProgress("Guardando metadatos...");
      await saveSession(draftTags.split(",").map(t => t.trim()).filter(Boolean), savedAttachments, sessionHistory, markers);
      setAttachments(attachments.map(a => { const s = savedAttachments.find(x => x.id === a.id); return s ? { ...s, localUrl: a.localUrl } : a; }));
      if (failedUploads.length) setSaveWarning(`No se pudo subir: ${failedUploads.join(", ")}`);
      setSaveStatus("saved"); setShowSaveModal(false); setSaveProgress("");
      setToast({ message: "✅ Sesión guardada", type: 'success' }); refreshSessions();
    } catch (err) {
      console.error(err); setSaveStatus("error"); setSaveError(err instanceof Error ? err.message : "No se pudo guardar."); setSaveProgress("");
    }
  };

  const openSession = async (id: string) => {
    if (openingId) return; resetRecording(); setOpeningId(id);
    try {
      const r = await fetch(`/api/storage/session?id=${encodeURIComponent(id)}`, { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "No pude abrir esta sesión.");
      sessionIdRef.current = id; audioKeyRef.current = d.audioKey; audioTypeRef.current = d.audioType || "";
      titleRef.current = d.title || ""; createdAtRef.current = d.createdAt || ""; durationRef.current = d.duration || 0;
      transcriptRef.current = { text: d.transcription || "", segments: d.segments || [] };
      setAttachments(d.attachments || []); setSessionHistory(d.history || []);
      setMarkers(d.markers || []);
      setDraftName(d.title || ""); setDraftTags((d.tags || []).join(", "));
      peaksRef.current = (d.peaks || []).map((p: number) => p / 100);
      setAudioDuration(d.duration || 0); setPeaksVersion((v) => v + 1);
      setAudioUrl(d.audioUrl); setSaveStatus("saved");
      if (d.transcription) { setTranscription(d.transcription); setSegments(d.segments || []); }
      else { const blob = await (await fetch(d.audioUrl)).blob(); setAudioBlob(blob); await prepareAudio(blob, false); }
    } catch (err) { resetRecording(); await modal.alert({ title: "Error", message: err instanceof Error ? err.message : "No pude abrir esta sesión.", variant: "danger" }); }
    finally { setOpeningId(""); }
  };

  const deleteSession = async (id: string) => {
    const ok = await modal.confirm({ title: "¿Borrar esta sesión?", message: "Se eliminarán todos los archivos. No se puede deshacer.", confirmText: "Sí, borrar", variant: "danger" });
    if (!ok) return;
    try { const r = await fetch(`/api/storage/session?id=${encodeURIComponent(id)}`, { method: "DELETE" }); if (!r.ok) throw new Error(); setSessions((prev) => prev.filter((s) => s.id !== id)); setToast({ message: "✅ Sesión eliminada", type: 'success' }); }
    catch { await modal.alert({ title: "Error", message: "No se pudo borrar.", variant: "danger" }); }
  };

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

  const handleAudioUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (audioInputRef.current) audioInputRef.current.value = ""; if (!file) return;
    resetRecording(); setAudioBlob(file); setAudioUrl(URL.createObjectURL(file));
    const defaultTitle = file.name.replace(/\.[^/.]+$/, "");
    if (!titleRef.current) titleRef.current = defaultTitle; if (!draftName) setDraftName(defaultTitle);
    await prepareAudio(file, true);
  };

  const startRecording = async () => {
    if (health && !health.groq) {
      const ok = await modal.confirm({ title: "Transcripción no disponible", message: "El servicio no responde ahora. Puedes grabar y transcribir más tarde.", confirmText: "Grabar de todos modos", variant: "warning" });
      if (!ok) return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream, { audioBitsPerSecond: 24000 });
      mediaRecorderRef.current = mediaRecorder; chunksRef.current = []; peaksRef.current = []; setPeaksVersion(0);
      setMarkers([]); setActiveId(null); setCurrentTime(0); setAudioDuration(0); setSegments([]); setTranscribeError(""); setPrepareError(""); setMicLost(false);
      stream.getAudioTracks()[0]?.addEventListener("ended", () => { setMicLost(true); stopRecording(); });
      const ctx = new AudioContext(); audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream); const analyser = ctx.createAnalyser(); analyser.fftSize = 1024; source.connect(analyser);
      const buf = new Uint8Array(analyser.fftSize);
      peakTimerRef.current = setInterval(() => { analyser.getByteTimeDomainData(buf); let dev = 0; for (let i = 0; i < buf.length; i++) dev = Math.max(dev, Math.abs(buf[i] - 128) / 128); peaksRef.current.push(Math.min(1, dev * 3)); setPeaksVersion((v) => v + 1); }, 200);
      mediaRecorder.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      mediaRecorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mediaRecorder.mimeType || "audio/webm" });
        setAudioBlob(blob); setAudioUrl(URL.createObjectURL(blob)); setTranscription("");
        stream.getTracks().forEach((t) => t.stop()); if (peakTimerRef.current) clearInterval(peakTimerRef.current); audioCtxRef.current?.close();
        const defaultTitle = generateDefaultTitle(); if (!titleRef.current) titleRef.current = defaultTitle; if (!draftName) setDraftName(defaultTitle);
        prepareAudio(blob, false);
      };
      mediaRecorder.start(10000); setIsRecording(true); setRecordingTime(0); startTimeRef.current = Date.now();
      timerRef.current = setInterval(() => { const elapsed = Math.floor((Date.now() - startTimeRef.current) / 1000); setRecordingTime(elapsed); if (elapsed >= MAX_SECONDS) stopRecording(); }, 1000);
      try { wakeRef.current = await (navigator as any).wakeLock?.request("screen"); } catch {}
    } catch { await modal.alert({ title: "Micrófono no disponible", message: "Concede los permisos necesarios.", variant: "danger" }); }
  };

  const stopRecording = () => {
    const mr = mediaRecorderRef.current; if (mr && mr.state !== "inactive") mr.stop();
    setIsRecording(false); if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
    wakeRef.current?.release?.().catch?.(() => {}); wakeRef.current = null;
  };

  const handleNewSession = async () => {
    // CORRECCIÓN: Advertir si hay uploads en progreso
    if (saveStatus === "saving") {
      const ok = await modal.confirm({ title: "Guardando archivos", message: "Hay archivos subiendo a la nube. Si sales ahora, se perderán. ¿Continuar?", confirmText: "Sí, salir", variant: "warning" });
      if (!ok) return;
    } else if (saveStatus !== "saved" && audioBlob) {
      const ok = await modal.confirm({ title: "¿Descartar sesión actual?", message: "Tienes una sesión activa sin guardar. Se perderán los cambios.", confirmText: "Sí, descartar", variant: "warning" });
      if (!ok) return;
    }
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
  };

  const onLoadedMetadata = () => { const a = audioRef.current; if (a && a.duration === Infinity) { a.currentTime = 1e101; const fix = () => { a.removeEventListener("timeupdate", fix); a.currentTime = 0; }; a.addEventListener("timeupdate", fix); } };
  const togglePlay = () => { const a = audioRef.current; if (!a) return; if (a.paused) a.play().catch(() => {}); else a.pause(); };
  const seekTo = (t: number) => { const a = audioRef.current; if (!a) return; queueRef.current = []; activeRef.current = null; setActiveId(null); a.currentTime = Math.max(0, t); setCurrentTime(a.currentTime); };
  const startMarker = (m: Marker) => { const a = audioRef.current; if (!a) return; activeRef.current = m; setActiveId(m.id); a.currentTime = m.start; a.play().catch(() => {}); };
  const playMarker = (m: Marker) => { queueRef.current = []; startMarker(m); };
  const playAllMarkers = () => { if (markers.length === 0) return; queueRef.current = markers.slice(1); startMarker(markers[0]); };
  const stopPlayback = () => { queueRef.current = []; activeRef.current = null; setActiveId(null); targetEndTimeRef.current = null; audioRef.current?.pause(); };
  
  const onTimeUpdate = () => {
    const a = audioRef.current; if (!a) return; setCurrentTime(a.currentTime);
    if (targetEndTimeRef.current !== null && a.currentTime >= targetEndTimeRef.current) { a.pause(); targetEndTimeRef.current = null; setIsPlaying(false); return; }
    const m = activeRef.current;
    if (m && a.currentTime >= m.end) { const next = queueRef.current.shift(); if (next) startMarker(next); else { activeRef.current = null; setActiveId(null); a.pause(); } }
  };

  const playSegment = (segment: Segment) => { const a = audioRef.current; if (!a) return; targetEndTimeRef.current = segment.end; a.currentTime = segment.start; setCurrentTime(segment.start); a.play().catch(() => {}); };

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

  const transcribeAudio = async () => {
    if (!samplesRef.current) return;
    const plan = planRef.current; if (resultsRef.current.length !== plan.length) resultsRef.current = new Array(plan.length).fill(null);
    const results = resultsRef.current; setIsProcessing(true); setTranscribeError(""); setTranscription(""); setSegments([]);
    const pending = plan.map((_, i) => i).filter((i) => !results[i]); let done = plan.length - pending.length; let next = 0; let failure = "";
    setProgress({ done, total: plan.length }); setProcessStatus(`Transcribiendo parte ${done + 1} de ${plan.length}`);
    const worker = async () => { while (!failure) { const idx = pending[next++]; if (idx === undefined) return; try { results[idx] = await transcribeChunk(idx); done++; setProgress({ done, total: plan.length }); setProcessStatus(`Transcribiendo parte ${Math.min(done + 1, plan.length)} de ${plan.length}`); } catch (err) { failure = err instanceof Error ? err.message : "Fallo al transcribir"; } } };
    await Promise.all([worker(), worker()]);
    if (failure || results.some((r) => !r)) { setTranscribeError(`${failure || "Faltaron partes."} Llevas ${done} de ${plan.length}. Pulsa "Continuar".`); }
    else {
      const all = results as ChunkResult[]; const fullText = all.map((r) => r.text.trim()).filter(Boolean).join(" ") || "No se detectó voz.";
      const allSegs = all.flatMap((r) => r.segments); setTranscription(fullText); setSegments(allSegs); transcriptRef.current = { text: fullText, segments: allSegs };
      if (saveStatus === "saved") {
        const hist = [...sessionHistory, sysEvent("Transcripción completada", "El audio ha sido transcrito.")]; setSessionHistory(hist);
        try { await saveSession(draftTags.split(",").map(t => t.trim()).filter(Boolean), attachments, hist, markers); setSaveStatus("saved"); refreshSessions(); setToast({ message: "✅ Transcripción guardada", type: 'success' }); }
        catch (e) { setSaveStatus("error"); setSaveError(e instanceof Error ? e.message : "No se pudo actualizar."); }
      } else { setToast({ message: "✅ Transcripción completada", type: 'success' }); }
    }
    setProcessStatus(""); setIsProcessing(false);
  };

  // CORRECCIÓN: Lógica de Temas sin regeneración automática
  const findMarkers = async (auto: boolean) => {
    if (segments.length === 0) return; if (!auto && !customPrompt.trim()) return;
    const req = ++markersReqRef.current; stopPlayback(); setMarkersLoading(true); setMarkersError(""); setMarkers([]);
    const questionUsed = auto ? "Detección automática de temas" : customPrompt.trim();
    try {
      const response = await fetch("/api/markers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: auto ? "" : customPrompt.trim(), segments, duration: audioDuration }) });
      const data = await response.json(); if (req !== markersReqRef.current) return;
      if (!response.ok) throw new Error(data.error || "Error al generar marcas");
      const newMarkers = data.markers || []; setMarkers(newMarkers);
      if (newMarkers.length === 0) { setMarkersError("No encontré momentos que respondan a eso."); }
      else {
        const markersData = { question: questionUsed, markers: newMarkers };
        const histItem: SessionHistoryItem = { id: Math.random().toString(36).slice(2, 9), timestamp: new Date().toISOString(), type: "markers", title: questionUsed, content: JSON.stringify(markersData) };
        const hist = [...sessionHistory, histItem]; setSessionHistory(hist);
        if (saveStatus === "saved" && sessionIdRef.current && audioKeyRef.current) {
          try {
            await saveSession(draftTags.split(",").map(t => t.trim()).filter(Boolean), attachments, hist, newMarkers);
            setSaveStatus("saved"); refreshSessions(); setToast({ message: `✅ ${newMarkers.length} tema(s) guardado(s) automáticamente`, type: 'success' });
          } catch (e) { setSaveWarning("No se pudieron guardar los temas en la nube."); console.error(e); }
        } else {
          setToast({ message: `⚠️ ${newMarkers.length} tema(s) generados. Debes hacer clic en "Guardar y Nombrar Sesión" para persistirlos.`, type: 'warning' });
        }
      }
    } catch (err) { if (req !== markersReqRef.current) return; setMarkersError(err instanceof Error ? err.message : "Fallo de conexión."); }
    finally { if (req === markersReqRef.current) setMarkersLoading(false); }
  };

  const restoreMarkersFromHistory = (content: string) => {
    try {
      const data = JSON.parse(content);
      if (data.markers && Array.isArray(data.markers)) {
        setMarkers(data.markers); setToast({ message: `🔄 ${data.markers.length} tema(s) restaurado(s)`, type: 'success' });
        if (saveStatus === "saved" && sessionIdRef.current && audioKeyRef.current) {
          saveSession(draftTags.split(",").map(t => t.trim()).filter(Boolean), attachments, sessionHistory, data.markers).then(() => refreshSessions()).catch(console.error);
        }
      }
    } catch (e) { console.error("No se pudieron restaurar los marcadores:", e); }
  };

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
      } else if (kind === 'MIDI') { const att = currentAttachments.find(a => a.type === 'midi' && a.name === id); if (att) { isValid = true; label = `🎹 Reproducir (${att.name})`; value = att; } }
      else if (kind === 'VIDEO') { const att = currentAttachments.find(a => a.type === 'video' && a.name === id); if (att) { isValid = true; label = `🎬 Ver video (${att.name})`; value = att; } }
      else if (kind === 'ATT_AUDIO') { const att = currentAttachments.find(a => a.type === 'audio' && a.name === id); if (att) { isValid = true; label = `🔊 Escuchar (${att.name})`; value = att; } }
      if (isValid && value !== null) chunks.push({ type: 'citation', kind: kind.toLowerCase() as any, id, label, value, fragment });
      else chunks.push({ type: 'text', content: match[0] });
      lastIndex = regex.lastIndex;
    }
    if (lastIndex < text.length) chunks.push({ type: 'text', content: text.slice(lastIndex) });
    return chunks;
  };

  // CORRECCIÓN: Manejador unificado para abrir modales de citas
  const handleCitationClick = (chunk: ParsedChunk) => {
    if (chunk.type !== 'citation') return;
    if (chunk.kind === 'pdf' && chunk.fragment) {
      // Recopilar todas las citas de PDF de la respuesta actual para el índice
      const allPdfCitations = parsedCitations.filter(c => c.type === 'citation' && c.kind === 'pdf' && c.fragment) as ParsedChunk[];
      setPdfCitationModalData({ fragment: chunk.fragment, allCitations: allPdfCitations });
    } else {
      setAttachmentModalData(chunk.value as Attachment);
    }
  };

  const analyzeWithAI = async () => {
    if (!transcription && attachments.filter(a => a.type === "pdf").length === 0) return; if (!customPrompt.trim()) return;
    setIsProcessing(true); setProcessStatus("Pensando..."); setParsedCitations([]);
    try {
      const pdfTexts = attachments.filter(a => a.type === "pdf").map(a => ({ name: a.name, text: a.text || "" }));
      const supportingFiles = attachments.filter(a => a.type === "audio" || a.type === "video" || a.type === "midi").map(a => ({ name: a.name, type: a.type as "audio" | "video" | "midi" }));
      const response = await fetch("/api/analyze", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt: customPrompt.trim(), transcription, segments, documents: pdfTexts, supportingFiles }) });
      if (!response.ok || !response.body) { const data = await response.json().catch(() => ({})); throw new Error(data.error || "Error al analizar"); }
      const reader = response.body.getReader(); const decoder = new TextDecoder(); let fullResponse = ""; let first = true;
      while (true) {
        const { done, value } = await reader.read(); if (done) break;
        if (first) { setIsProcessing(false); setProcessStatus(""); first = false; }
        fullResponse += decoder.decode(value, { stream: true });
        setParsedCitations(parseAndValidateCitations(fullResponse, segments, attachments));
      }
    } catch (err) { console.error(err); setParsedCitations([{ type: "text", content: `❌ ${err instanceof Error ? err.message : "Fallo de conexión."}` }]); }
    finally { setProcessStatus(""); setIsProcessing(false); }
  };

  const generateQuiz = async () => {
    if (quizLoading || (!transcription && attachments.filter(a => a.type === "pdf").length === 0)) return;
    const req = ++quizReqRef.current; setQuizLoading(true); setQuizError(""); setQuiz([]); setAnswers([]); setQIndex(0); stopPlayback();
    setIsQuizFromHistory(false); // Resetear flag al generar nuevo
    const hasSeg = segments.length > 0;
    try {
      const pdfTexts = attachments.filter(a => a.type === "pdf").map(a => ({ name: a.name, text: a.text || "" }));
      const res = await fetch("/api/quiz", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ topic: customPrompt.trim(), count: quizCount, transcription: hasSeg ? "" : transcription, segments: hasSeg ? segments : [], documents: pdfTexts }) });
      const data = await res.json().catch(() => ({})); if (req !== quizReqRef.current) return;
      if (!res.ok) throw new Error(data.error || "Error al generar el quiz");
      const qs: QuizQ[] = data.questions || []; setQuiz(qs); setAnswers(new Array(qs.length).fill(null)); setQIndex(0);
    } catch (err) { if (req !== quizReqRef.current) return; setQuizError(err instanceof Error ? err.message : "Fallo de conexión."); }
    finally { if (req === quizReqRef.current) setQuizLoading(false); }
  };

  const pickAnswer = (i: number) => { if (answers[qIndex] !== null && answers[qIndex] !== undefined) return; setAnswers((prev) => { const c = [...prev]; c[qIndex] = i; return c; }); };
  const nextQuestion = () => { stopPlayback(); setQIndex((i) => i + 1); };
  const exitQuiz = () => { quizReqRef.current++; stopPlayback(); setQuiz([]); setAnswers([]); setQIndex(0); setQuizError(""); setQuizLoading(false); setIsQuizFromHistory(false); };
  const retryQuiz = () => { stopPlayback(); setAnswers(new Array(quiz.length).fill(null)); setQIndex(0); setIsQuizFromHistory(false); };
  const playSource = (at: number) => { startMarker({ id: -1, start: Math.max(0, at - 3), end: at + 30, title: "", summary: "" }); };

  const saveQuizToHistory = async () => {
    const title = await modal.prompt({ title: "Guardar Quiz", label: "Título del quiz", defaultValue: "Quiz de la sesión", placeholder: "Ej: Quiz de cadencias" });
    if (!title) return;
    const quizData = { questions: quiz, userAnswers: answers, completedAt: new Date().toISOString() };
    const newItem: SessionHistoryItem = { id: Math.random().toString(36).slice(2, 9), timestamp: new Date().toISOString(), type: "quiz", title, content: JSON.stringify(quizData) };
    const updatedHistory = [...sessionHistory, newItem]; setSessionHistory(updatedHistory);
    if (saveStatus === "saved" && sessionIdRef.current && audioKeyRef.current) {
      try { await saveSession(draftTags.split(",").map(t => t.trim()).filter(Boolean), attachments, updatedHistory, markers); refreshSessions(); setToast({ message: "✅ Quiz guardado", type: 'success' }); }
      catch { setSaveWarning("No se pudo guardar el quiz."); }
    } else { setToast({ message: "📝 Quiz guardado localmente", type: 'info' }); }
  };

  const loadQuizFromHistory = async (content: string) => {
    if (quiz.length > 0) { const ok = await modal.confirm({ title: "¿Reemplazar quiz actual?", message: "Ya tienes un quiz en curso.", confirmText: "Sí, reemplazar" }); if (!ok) return; }
    try {
      const quizData = JSON.parse(content);
      if (quizData.questions && Array.isArray(quizData.questions)) { 
        setQuiz(quizData.questions); setAnswers(new Array(quizData.questions.length).fill(null)); setQIndex(0); setMode("quiz"); 
        setIsQuizFromHistory(true); // CORRECCIÓN: Marcar como cargado del historial
        setToast({ message: "🔄 Quiz cargado", type: 'info' }); 
      }
    } catch { await modal.alert({ title: "Error", message: "No se pudo cargar el quiz.", variant: "danger" }); }
  };

  const toggleSpeech = (text: string) => {
    if (typeof window === "undefined" || !window.speechSynthesis) { modal.alert({ title: "No disponible", message: "Tu navegador no soporta la lectura en voz alta." }); return; }
    if (isSpeaking) { window.speechSynthesis.cancel(); setIsSpeaking(false); }
    else { const utterance = new SpeechSynthesisUtterance(text); utterance.lang = "es-CO"; utterance.rate = 1.0; utterance.onend = () => setIsSpeaking(false); utterance.onerror = () => setIsSpeaking(false); window.speechSynthesis.speak(utterance); setIsSpeaking(true); }
  };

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
        } catch (err) { await modal.alert({ title: "Error", message: err instanceof Error ? err.message : "No se pudo transcribir.", variant: "danger" }); }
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

  const hasSegments = segments.length > 0;
  const hasMaterial = !!transcription || attachments.filter(a => a.type === "pdf").length > 0;
  
  // CORRECCIÓN: No regenerar temas automáticamente si ya existen
  const selectMode = (m: Mode) => {
    if (m === mode) return; 
    markersReqRef.current++; stopPlayback(); setMarkers([]); setMarkersError(""); setMarkersLoading(false);
    setCustomPrompt(""); setParsedCitations([]); if (typeof window !== "undefined" && window.speechSynthesis) window.speechSynthesis.cancel();
    setIsSpeaking(false); setMode(m); 
    if (m === "topics" && markers.length === 0) findMarkers(true); // Solo analizar si no hay marcadores previos
  };

  const canSubmit = !isProcessing && !markersLoading && (mode === "topics" ? false : mode === "quiz" ? hasMaterial && !quizLoading : mode === "markers" ? hasSegments && customPrompt.trim().length > 0 : customPrompt.trim().length > 0);
  const submit = () => {
    if (!canSubmit) return; if (dictState === "live") { liveStoppedByUserRef.current = true; recognitionRef.current?.stop(); }
    if (mode === "answer") analyzeWithAI(); else if (mode === "markers") findMarkers(false); else if (mode === "quiz") generateQuiz();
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
  if (isRecording && MAX_SECONDS - recordingTime <= WARN_REMAINING) notices.push({ level: "warn", text: `Quedan ${Math.max(1, Math.ceil((MAX_SECONDS - recordingTime) / 60))} min.` });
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
  const showQuizConfig = mode === "quiz" && quiz.length === 0 && !quizLoading;
  const showInput = mode === "answer" || mode === "markers" || showQuizConfig;

  const optionClass = (i: number) => {
    if (!currentQ) return "";
    if (picked === null) return "border-zinc-200 bg-white hover:border-violet-300 hover:bg-violet-50/60 dark:border-zinc-800 dark:bg-zinc-950 dark:hover:border-violet-800 dark:hover:bg-violet-950/30";
    if (i === currentQ.correct) return "border-emerald-400 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-100";
    if (i === picked) return "border-red-400 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-100";
    return "border-zinc-200 opacity-50 dark:border-zinc-800";
  };

  // CORRECCIÓN: Guardado rápido de 1 clic para Notas y Tareas
  const saveQuickItem = async (type: "note" | "task") => {
    const title = customPrompt.trim() || "Respuesta guardada";
    const content = parsedCitations.map(c => c.type === 'text' ? c.content : `[${c.kind.toUpperCase()}:${c.id}]`).join('');
    const newItem: SessionHistoryItem = { id: Math.random().toString(36).slice(2, 9), timestamp: new Date().toISOString(), type, title, content };
    const updatedHistory = [...sessionHistory, newItem]; setSessionHistory(updatedHistory);
    
    if (saveStatus === "saved" && sessionIdRef.current && audioKeyRef.current) {
      try { 
        await saveSession(draftTags.split(",").map(t => t.trim()).filter(Boolean), attachments, updatedHistory, markers); 
        refreshSessions(); 
        setToast({ message: `✅ Guardado como ${type === "task" ? "Tarea" : "Nota"}`, type: 'success' }); 
      } catch { setSaveWarning("No se pudo guardar."); }
    } else { 
      setToast({ message: `📝 Guardado localmente como ${type === "task" ? "Tarea" : "Nota"}`, type: 'info' }); 
    }
  };

  const hasActiveSession = (audioUrl || saveStatus === "saved") && !isRecording;
  const filteredHistory = sessionHistory.filter(item => {
    if (historyFilter === "all") return true;
    if (historyFilter === "qa") return item.type === "qa";
    if (historyFilter === "task") return item.type === "task";
    if (historyFilter === "note") return item.type === "note";
    if (historyFilter === "quiz") return item.type === "quiz";
    if (historyFilter === "markers") return item.type === "markers";
    if (historyFilter === "system") return item.type === "system_update";
    return true;
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // RENDER
  // ═══════════════════════════════════════════════════════════════════════════
  return (
    <div className="min-h-dvh bg-white font-sans text-zinc-900 antialiased transition-colors duration-300 dark:bg-black dark:text-zinc-100">
      {toast && (
        <div className={`fixed bottom-6 right-6 z-[100] rounded-xl px-5 py-3 shadow-2xl transition-all duration-300 ${toast.type === 'success' ? 'bg-emerald-600 text-white' : toast.type === 'error' ? 'bg-red-600 text-white' : 'bg-violet-600 text-white'}`}>
          <p className="text-sm font-medium">{toast.message}</p>
        </div>
      )}

      {/* MODAL DE CITAS DE PDF CON ÍNDICE */}
      {pdfCitationModalData && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={() => setPdfCitationModalData(null)}>
          <div className="w-full max-w-3xl rounded-2xl bg-white p-6 shadow-2xl dark:bg-zinc-900 flex flex-col md:flex-row gap-6" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="flex-1 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">Fragmento citado</h3>
                <button onClick={() => setPdfCitationModalData(null)} className="p-1 rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"><CloseIcon /></button>
              </div>
              <div className="rounded-xl border-l-4 border-violet-500 bg-violet-50 p-5 dark:bg-violet-950/30 dark:border-violet-600">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-sm font-bold text-violet-700 dark:text-violet-300">📄 {pdfCitationModalData.fragment.docName} · Página {pdfCitationModalData.fragment.page}</span>
                </div>
                <p className="text-base leading-relaxed text-zinc-800 dark:text-zinc-200 italic">"{pdfCitationModalData.fragment.text}"</p>
              </div>
              <a 
                href={`${attachments.find(a => a.name === pdfCitationModalData.fragment.docName)?.url || attachments.find(a => a.name === pdfCitationModalData.fragment.docName)?.localUrl}#page=${pdfCitationModalData.fragment.page}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 text-sm text-violet-600 hover:underline dark:text-violet-400 font-medium"
              >
                → Abrir PDF completo en la página {pdfCitationModalData.fragment.page}
              </a>
            </div>
            
            {/* Índice lateral de citas */}
            {pdfCitationModalData.allCitations.map((cite, idx) => {
              if (cite.type !== 'citation' || !cite.fragment) return null;

              const fragment = cite.fragment; // TypeScript ahora sabe que no es undefined

              return (
                <li key={idx}>
                  <button 
                    onClick={() => {
                      setPdfCitationModalData(prev => {
                        if (!prev) return null;
                        return { ...prev, fragment: fragment };
                      });
                    }}
                    className={`w-full text-left text-xs p-2 rounded-lg transition ${
                      fragment.page === pdfCitationModalData.fragment.page 
                        ? 'bg-violet-100 text-violet-700 dark:bg-violet-900 dark:text-violet-300' 
                        : 'hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    <span className="font-semibold">Pág. {fragment.page}</span>
                    <span className="block truncate mt-1 opacity-80">{fragment.text.slice(0, 40)}...</span>
                  </button>
                </li>
              );
            })}
          </div>
        </div>
      )}

      {/* MODAL DE ARCHIVOS DE APOYO */}
      {attachmentModalData && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={() => setAttachmentModalData(null)}>
          <div className="w-full max-w-2xl rounded-2xl bg-white p-6 shadow-2xl dark:bg-zinc-900" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">{attachmentModalData.name}</h3>
              <button onClick={() => setAttachmentModalData(null)} className="p-1 rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"><CloseIcon /></button>
            </div>
            <AttachmentPreview attachment={attachmentModalData} autoPlay={true} />
          </div>
        </div>
      )}

      <main className="mx-auto w-full max-w-7xl px-4 pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))] sm:px-6 sm:pt-8 lg:px-8">
        <header className="mb-6 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Nexus: Motor de Síntesis</h1>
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
                  <div className="relative">
                    <span className="absolute inset-0 animate-ping rounded-full bg-red-500/20 motion-reduce:hidden" style={{ animationDuration: "2.8s" }} />
                    <button onClick={startRecording} className={`relative flex h-24 w-24 items-center justify-center rounded-full bg-red-600 text-white shadow-xl shadow-red-600/25 transition hover:scale-105 hover:bg-red-700 active:scale-95 ${focusRing}`} aria-label="Grabar"><MicIcon size={34} /></button>
                  </div>
                  <div className="space-y-1 text-center">
                    <p className="text-base font-medium">Grabar nueva sesión</p>
                    <p className="text-sm text-zinc-500">Hasta 2 horas de audio</p>
                  </div>
                  <button onClick={() => audioInputRef.current?.click()} className={`inline-flex h-11 items-center gap-2 rounded-full border border-zinc-200 px-5 text-sm font-medium text-zinc-700 transition hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-900 ${focusRing}`}><UploadIcon /> Subir audio principal</button>
                  <input ref={audioInputRef} type="file" accept="audio/*" hidden onChange={handleAudioUpload} />
                </div>
              )}
              {!isRecording && audioUrl && (
                <div className="space-y-5">
                  <div className="mb-2 flex items-center justify-between">
                    <h2 className="text-lg font-semibold text-zinc-800 dark:text-zinc-200 truncate pr-4">{titleRef.current || draftName || "Sesión sin nombre"}</h2>
                  </div>
                  <div className="rounded-3xl bg-zinc-50 p-4 dark:bg-zinc-900/60 sm:p-5">
                    <div className="flex items-center gap-3 sm:gap-4">
                      <button onClick={togglePlay} className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-violet-600 text-white transition hover:bg-violet-700 active:scale-95 ${focusRing}`} aria-label={isPlaying ? "Pausar" : "Reproducir"}>{isPlaying ? <PauseIcon /> : <PlayIcon />}</button>
                      <div className="min-w-0 flex-1"><Waveform peaks={peaksRef.current} version={peaksVersion} duration={audioDuration} currentTime={currentTime} markers={markers} activeId={activeId} onSeek={seekTo} dark={isDarkMode} /></div>
                    </div>
                    <div className="mt-3 flex items-center justify-between">
                      <span className="flex items-center gap-3">
                        <span className="font-mono text-xs tabular-nums text-zinc-500">{fmt(currentTime)} / {fmt(audioDuration)}</span>
                        {saveStatus === "saving" && <span className="text-xs text-zinc-500">{saveProgress || "Guardando…"}</span>}
                        {saveStatus === "saved" && <span className="text-xs text-emerald-600 dark:text-emerald-400">Guardada ✓</span>}
                        {saveStatus === "error" && (<button onClick={() => { setSaveStatus("idle"); handleInitiateSave(); }} className={`${linkBtn} !text-amber-700 dark:!text-amber-300`}>Reintentar</button>)}
                      </span>
                      {saveStatus !== "saved" && (<button onClick={resetRecording} className={linkBtn}>Empezar de nuevo</button>)}
                    </div>
                  </div>
                  <audio ref={audioRef} src={audioUrl} hidden onLoadedMetadata={onLoadedMetadata} onTimeUpdate={onTimeUpdate} onPlay={() => setIsPlaying(true)} onPause={() => setIsPlaying(false)} onEnded={() => setIsPlaying(false)} />
                  {preparing && (<div className="flex items-center justify-center gap-2 text-sm text-zinc-600 dark:text-zinc-400"><Spinner /><span>Preparando audio...</span></div>)}
                  {prepareError && <p className="text-center text-sm leading-snug text-red-600 dark:text-red-400">{prepareError}</p>}
                  {audioReady && saveStatus === "idle" && (<button onClick={handleInitiateSave} className={primaryBtn}>💾 Guardar y Nombrar Sesión</button>)}
                  {audioReady && !transcription && !isProcessing && (<button onClick={transcribeAudio} className={primaryBtn}>{progress.done > 0 ? "Continuar transcripción" : "Transcribir sesión"}</button>)}
                  {transcribeError && <p className="text-center text-sm leading-snug text-red-600 dark:text-red-400">{transcribeError}</p>}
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

            {transcription && (
              <section className="rounded-3xl border border-zinc-200 bg-zinc-50 p-5 dark:border-zinc-800 dark:bg-zinc-900/60 sm:p-6">
                <details className="group">
                  <summary className="flex min-h-[3rem] cursor-pointer list-none items-center justify-between text-sm font-medium text-zinc-600 transition hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 [&::-webkit-details-marker]:hidden">
                    <span>Ver transcripción completa</span><ChevronIcon />
                  </summary>
                  <div className="space-y-3 pb-1 pt-3">
                    <p className="max-h-72 overflow-y-auto whitespace-pre-wrap break-words text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">{transcription}</p>
                    <button onClick={() => copyToClipboard(transcription, "tr")} className={linkBtn}>{copied === "tr" ? "Copiado ✓" : "Copiar transcripción"}</button>
                  </div>
                </details>
              </section>
            )}
          </div>

          <div className="mt-8 space-y-6 lg:col-span-7 lg:mt-0">
            {isProcessing && (
              <div className="space-y-3 rounded-3xl bg-violet-50 p-5 dark:bg-violet-950/20" role="status" aria-live="polite">
                <div className="flex items-center justify-center gap-2 text-sm font-medium text-violet-700 dark:text-violet-300"><Spinner className="border-violet-600 dark:border-violet-400" /><span>{processStatus}</span></div>
                {progress.total > 1 && (<div className="h-1.5 overflow-hidden rounded-full bg-violet-200 dark:bg-violet-900"><div className="h-full rounded-full bg-violet-600 transition-all duration-500" style={{ width: `${(progress.done / progress.total) * 100}%` }} /></div>)}
              </div>
            )}

            {showAsk && (
              <section className="space-y-4" aria-label="Herramientas">
                <div className="grid grid-cols-4 rounded-full bg-zinc-100 p-1 dark:bg-zinc-900" role="tablist">
                  {modes.map((m) => {
                    const disabled = m.needsSegments && !hasSegments; const active = mode === m.id;
                    return (<button key={m.id} role="tab" aria-selected={active} onClick={() => !disabled && selectMode(m.id)} disabled={disabled} className={`h-10 rounded-full text-[13px] font-medium transition sm:text-sm ${focusRing} ${active ? "bg-white text-violet-700 shadow-sm dark:bg-zinc-800 dark:text-violet-300" : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"} ${disabled ? "cursor-not-allowed opacity-40" : ""}`}>{m.label}</button>);
                  })}
                </div>
                {showQuizConfig && (
                  <div className="flex items-center justify-between gap-3 px-1">
                    <span className="text-sm text-zinc-500">Número de preguntas</span>
                    <div className="flex gap-2">{[5, 10, 15].map((n) => (<button key={n} onClick={() => setQuizCount(n)} aria-pressed={quizCount === n} className={`h-9 w-11 rounded-full border text-sm font-medium transition ${focusRing} ${quizCount === n ? "border-violet-500 bg-violet-50 text-violet-700 dark:border-violet-600 dark:bg-violet-950/40 dark:text-violet-300" : "border-zinc-200 text-zinc-600 hover:border-violet-300 dark:border-zinc-800 dark:text-zinc-400"}`}>{n}</button>))}</div>
                  </div>
                )}
                {showInput && (
                  <>
                    <div className={`flex items-end gap-1.5 rounded-3xl border bg-white p-2 transition dark:bg-zinc-950 ${dictActive ? "border-red-400 ring-4 ring-red-400/10" : "border-zinc-200 focus-within:border-violet-500 focus-within:ring-4 focus-within:ring-violet-500/10 dark:border-zinc-800"}`}>
                      <textarea ref={promptRef} value={customPrompt} onChange={(e) => setCustomPrompt(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } }} placeholder={placeholder} rows={1} className="max-h-40 min-h-[2.75rem] flex-1 resize-none bg-transparent px-3 py-3 text-base leading-snug outline-none placeholder:text-zinc-400 sm:text-[15px]" />
                      {canDictate && (<button onClick={toggleDictation} disabled={dictState === "busy"} className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition ${focusRing} ${dictActive ? "animate-pulse bg-red-600 text-white" : "text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"} ${dictState === "busy" ? "opacity-60" : ""}`} aria-label="Dictar">{dictState === "busy" ? <Spinner /> : <MicIcon />}</button>)}
                      {mode !== "quiz" && (<button onClick={submit} disabled={!canSubmit} className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-violet-600 text-white transition hover:bg-violet-700 active:scale-95 disabled:cursor-not-allowed disabled:opacity-30 ${focusRing}`} aria-label="Enviar"><SendIcon /></button>)}
                    </div>
                    {mode === "quiz" && (<button onClick={submit} disabled={!canSubmit} className={primaryBtn}>Generar {quizCount} preguntas</button>)}
                    {mode !== "quiz" && !customPrompt.trim() && !parsedCitations.length && !resultsVisible && (mode === "answer" || hasSegments) && (
                      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden">
                        {suggestions.map((s) => (<button key={s} onClick={() => { setCustomPrompt(s); promptRef.current?.focus(); }} className={`h-9 shrink-0 rounded-full border border-zinc-200 px-4 text-[13px] text-zinc-600 transition hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700 dark:border-zinc-800 dark:text-zinc-400 dark:hover:border-violet-800 dark:hover:bg-violet-950/40 dark:hover:text-violet-300 ${focusRing}`}>{s}</button>))}
                      </div>
                    )}
                  </>
                )}
              </section>
            )}

            {showAsk && mode === "answer" && parsedCitations.length > 0 && (
              <section className="space-y-4 rounded-3xl bg-zinc-50 p-5 dark:bg-zinc-900/60 sm:p-6">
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
                <div className="flex flex-wrap gap-4 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                  <button onClick={() => { const text = parsedCitations.map(c => c.type === 'text' ? c.content : c.label).join(''); copyToClipboard(text, "answer"); }} className={linkBtn}>{copied === "answer" ? "Copiado ✓" : "Copiar"}</button>
                  <button onClick={() => toggleSpeech(parsedCitations.map(c => c.type === 'text' ? c.content : '').join(''))} className={`${linkBtn} flex items-center gap-1.5`}>{isSpeaking ? <PauseIcon size={14} /> : <SpeakerIcon size={14} />} {isSpeaking ? "Detener" : "Escuchar"}</button>
                  
                  {/* CORRECCIÓN: Botones de 1 clic para Nota y Tarea */}
                  <button onClick={() => saveQuickItem("note")} className={`${linkBtn} font-medium !text-violet-700 dark:!text-violet-300 flex items-center gap-1`}>📝 Guardar como Nota</button>
                  <button onClick={() => saveQuickItem("task")} className={`${linkBtn} font-medium !text-amber-700 dark:!text-amber-300 flex items-center gap-1`}>📌 Guardar como Tarea</button>
                  
                  <button onClick={() => { setParsedCitations([]); if (typeof window !== "undefined" && window.speechSynthesis) window.speechSynthesis.cancel(); setIsSpeaking(false); }} className={linkBtn}>Limpiar</button>
                </div>
              </section>
            )}

            {resultsVisible && (
              <section className="space-y-3" aria-live="polite">
                {markersLoading && (<div className="flex items-center justify-center gap-2 py-2 text-sm text-zinc-600 dark:text-zinc-400"><Spinner /><span>{mode === "topics" ? "Detectando temas..." : "Buscando momentos..."}</span></div>)}
                {markersError && (<div className="space-y-2 text-center"><p className="text-sm text-red-600 dark:text-red-400">{markersError}</p>{mode === "topics" && (<button onClick={() => findMarkers(true)} className={`${linkBtn} !text-violet-700 dark:!text-violet-300`}>🔄 Analizar y generar nuevos temas</button>)}</div>)}
                
                {/* CORRECCIÓN: Botón explícito para regenerar temas si ya existen */}
                {mode === "topics" && markers.length > 0 && !markersLoading && (
                  <div className="flex justify-end">
                    <button onClick={() => findMarkers(true)} className={`${linkBtn} !text-violet-700 dark:!text-violet-300 flex items-center gap-1`}>
                      <RefreshIcon size={14} /> Analizar y generar nuevos temas
                    </button>
                  </div>
                )}

                {markers.length > 0 && (
                  <>
                    <div className="flex items-center justify-between px-1">
                      <span className="text-sm text-zinc-500">{markers.length} {mode === "topics" ? (markers.length === 1 ? "tema" : "temas") : markers.length === 1 ? "momento" : "momentos"}</span>
                      <div className="flex gap-4">
                        <button onClick={playAllMarkers} className={`${linkBtn} font-medium !text-violet-700 dark:!text-violet-300`}>Reproducir todos</button>
                        <button onClick={stopPlayback} className={linkBtn}>Parar</button>
                      </div>
                    </div>
                    <div className="max-h-96 overflow-y-auto overscroll-contain pr-1">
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
                    </div>
                  </>
                )}
              </section>
            )}

            {showAsk && mode === "quiz" && quizLoading && (<div className="flex items-center justify-center gap-2 py-4 text-sm text-zinc-600 dark:text-zinc-400"><Spinner /><span>Preparando preguntas...</span></div>)}
            {showAsk && mode === "quiz" && quizError && !quizLoading && (<p className="text-center text-sm text-red-600 dark:text-red-400">{quizError}</p>)}
            {showAsk && mode === "quiz" && currentQ && !quizFinished && (
              <section className="space-y-5 rounded-3xl bg-zinc-50 p-5 dark:bg-zinc-900/60 sm:p-6">
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-zinc-500">
                    <span>Pregunta {qIndex + 1} de {quiz.length}</span>
                    <div className="flex gap-2">
                      {/* CORRECCIÓN: Ocultar botón guardar si el quiz viene del historial */}
                      {!isQuizFromHistory && (
                        <button onClick={saveQuizToHistory} className={linkBtn}>💾 Guardar</button>
                      )}
                      <button onClick={exitQuiz} className={linkBtn}>Salir</button>
                    </div>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800"><div className="h-full rounded-full bg-violet-600 transition-all duration-300" style={{ width: `${(qIndex / quiz.length) * 100}%` }} /></div>
                </div>
                <p className="text-base font-medium leading-snug">{currentQ.question}</p>
                <div className="space-y-2">
                  {currentQ.options.map((opt, i) => (
                    <button key={i} onClick={() => pickAnswer(i)} disabled={picked !== null} className={`flex w-full items-start gap-3 rounded-2xl border p-3.5 text-left text-sm leading-snug transition ${focusRing} ${optionClass(i)}`}>
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-xs font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">{picked !== null && i === currentQ.correct ? <CheckIcon /> : picked === i ? <CrossIcon /> : LETTERS[i]}</span>
                      <span className="min-w-0 flex-1 pt-0.5">{opt}</span>
                    </button>
                  ))}
                </div>
                {picked !== null && (
                  <div className="space-y-3 rounded-2xl bg-white p-4 shadow-sm dark:bg-zinc-950">
                    <p className={`text-sm font-semibold ${picked === currentQ.correct ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}>{picked === currentQ.correct ? "¡Correcto!" : `Incorrecto. Era ${LETTERS[currentQ.correct]}.`}</p>
                    {currentQ.explanation && <p className="text-[13px] leading-relaxed text-zinc-600 dark:text-zinc-400">{currentQ.explanation}</p>}
                    <button onClick={nextQuestion} className={primaryBtn}>{qIndex + 1 === quiz.length ? "Ver resultado" : "Siguiente"}</button>
                  </div>
                )}
              </section>
            )}
            {showAsk && mode === "quiz" && quizFinished && (
              <section className="space-y-5 rounded-3xl bg-zinc-50 p-5 dark:bg-zinc-900/60 sm:p-6">
                <div className="space-y-1 text-center">
                  <p className="text-4xl font-light tabular-nums">{score}<span className="text-xl text-zinc-400"> / {quiz.length}</span></p>
                  <p className="text-sm text-zinc-500">{score === quiz.length ? "¡Perfecto!" : score >= quiz.length * 0.7 ? "Muy bien." : "Vale la pena repasar."}</p>
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  {!isQuizFromHistory && (
                    <button onClick={saveQuizToHistory} className={`${primaryBtn} !bg-white !text-violet-700 ring-1 ring-violet-300 hover:!bg-violet-50 dark:!bg-zinc-950 dark:!text-violet-300 dark:ring-violet-800`}>💾 Guardar</button>
                  )}
                  <button onClick={retryQuiz} className={primaryBtn}>Repetir</button>
                  <button onClick={exitQuiz} className={primaryBtn}>Nuevo quiz</button>
                </div>
              </section>
            )}

            {/* HISTORIAL CON FILTROS SEPARADOS Y RENDERIZADO CORRECTO DE MARKERS */}
            {hasActiveSession && (
              <section className="rounded-3xl border border-zinc-200 bg-zinc-50 p-5 dark:border-zinc-800 dark:bg-zinc-900/60 sm:p-6">
                <details className="group" open={sessionHistory.length > 0}>
                  <summary className="flex min-h-[3rem] cursor-pointer list-none items-center justify-between text-sm font-medium text-zinc-600 transition hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 [&::-webkit-details-marker]:hidden">
                    <span>Historial de la Sesión{sessionHistory.length > 0 && (<span className="ml-2 rounded-full bg-violet-100 px-2 py-0.5 text-xs font-medium text-violet-700 dark:bg-violet-950 dark:text-violet-300">{sessionHistory.length}</span>)}</span>
                    <ChevronIcon />
                  </summary>
                  <div className="space-y-3 pb-1 pt-3">
                    {sessionHistory.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pb-2">
                        {([
                          { id: "all", label: "Todos" }, { id: "qa", label: "💬 Preguntas" }, { id: "task", label: "📌 Tareas" },
                          { id: "note", label: "📝 Notas" }, { id: "quiz", label: "🎯 Quizzes" }, { id: "markers", label: "🏷️ Temas" }, { id: "system", label: "🔄 Sistema" },
                        ] as { id: HistoryFilter; label: string }[]).map(f => (
                          <button key={f.id} onClick={() => setHistoryFilter(f.id)} className={`rounded-full px-3 py-1 text-xs font-medium transition ${historyFilter === f.id ? "bg-violet-600 text-white" : "bg-white text-zinc-600 hover:bg-zinc-100 dark:bg-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-700"}`}>{f.label}</button>
                        ))}
                      </div>
                    )}
                    {filteredHistory.length === 0 ? (
                      <p className="text-sm text-zinc-500">{sessionHistory.length === 0 ? "Aún no hay elementos en el historial." : "No hay elementos con este filtro."}</p>
                    ) : (
                      <ul className="space-y-3">
                        {filteredHistory.map((item) => {
                          const isQuiz = item.type === 'quiz';
                          const isMarkers = item.type === 'markers';
                          const contentChunks = (!isQuiz && !isMarkers) ? parseAndValidateCitations(item.content, segments, attachments) : [];
                          return (
                            <li key={item.id} className={`rounded-xl p-3 shadow-sm ${item.type === 'system_update' ? 'bg-zinc-100 dark:bg-zinc-800/50' : item.type === 'quiz' ? 'bg-amber-50 dark:bg-amber-950/30' : item.type === 'markers' ? 'bg-blue-50 dark:bg-blue-950/30' : 'bg-white dark:bg-zinc-900'}`}>
                              <div className="flex items-center justify-between">
                                <span className={`text-xs font-bold uppercase tracking-wider ${item.type === "task" ? "text-amber-600 dark:text-amber-400" : item.type === "quiz" ? "text-amber-600 dark:text-amber-400" : item.type === "markers" ? "text-blue-600 dark:text-blue-400" : item.type === "system_update" ? "text-zinc-500 dark:text-zinc-400" : "text-violet-600 dark:text-violet-400"}`}>
                                  {item.type === "task" ? "📌 Tarea" : item.type === "quiz" ? "🎯 Quiz" : item.type === "markers" ? "🏷️ Temas" : item.type === "system_update" ? "🔄 Sistema" : item.type === "note" ? "📝 Nota" : "💬 Pregunta/Respuesta"}
                                </span>
                                <span className="text-xs text-zinc-400">{new Date(item.timestamp).toLocaleString("es-CO")}</span>
                              </div>
                              <h4 className={`mt-1 font-medium ${item.type === 'system_update' ? 'text-zinc-600 dark:text-zinc-300' : 'text-zinc-800 dark:text-zinc-200'}`}>{item.title}</h4>
                              {isQuiz ? (
                                <div className="mt-2"><button onClick={() => loadQuizFromHistory(item.content)} className="inline-flex items-center gap-1 rounded-lg bg-amber-100 px-3 py-1.5 text-xs font-medium text-amber-700 hover:bg-amber-200 dark:bg-amber-900 dark:text-amber-300 transition">🔄 Repetir este quiz</button></div>
                              ) : isMarkers ? (
                                <div className="mt-2 space-y-2">
                                  {(() => {
                                    try {
                                      const data = JSON.parse(item.content);
                                      return (
                                        <>
                                          <p className="text-xs text-zinc-500 italic">Pregunta: {data.question}</p>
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
                                          <button onClick={() => restoreMarkersFromHistory(item.content)} className="inline-flex items-center gap-1 rounded-lg bg-blue-100 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-200 dark:bg-blue-900 dark:text-blue-300 transition">🔄 Restaurar estos temas</button>
                                        </>
                                      );
                                    } catch { return <p className="text-xs text-zinc-500">Datos no disponibles</p>; }
                                  })()}
                                </div>
                              ) : (
                                <div className={`mt-1 text-sm whitespace-pre-wrap ${item.type === 'system_update' ? 'text-zinc-500 dark:text-zinc-400' : 'text-zinc-600 dark:text-zinc-400'}`}>
                                  {contentChunks.map((chunk, i) => chunk.type === 'text' ? (<span key={i}>{chunk.content}</span>) : (
                                    <button key={i} onClick={() => handleCitationClick(chunk)} className="inline-flex items-center gap-1 px-1.5 py-0.5 mx-0.5 rounded bg-violet-100 text-violet-700 text-[11px] font-medium hover:bg-violet-200 dark:bg-violet-900 dark:text-violet-300 transition cursor-pointer align-middle">{chunk.label}</button>
                                  ))}
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                </details>
              </section>
            )}

            {/* ARCHIVOS DE APOYO: AHORA SOLO LISTA, SIN EXPANSIÓN INLINE */}
            {hasActiveSession && (
              <section className="rounded-3xl border border-zinc-200 bg-zinc-50 p-5 dark:border-zinc-800 dark:bg-zinc-900/60 sm:p-6">
                <details className="group" open>
                  <summary className="flex min-h-[3rem] cursor-pointer list-none items-center justify-between text-sm font-medium text-zinc-600 transition hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 [&::-webkit-details-marker]:hidden">
                    <span>Archivos de apoyo {attachments.length > 0 && (<span className="ml-2 rounded-full bg-violet-100 px-2 py-0.5 text-xs font-medium text-violet-700 dark:bg-violet-950 dark:text-violet-300">{attachments.length}</span>)}</span>
                    <ChevronIcon />
                  </summary>
                  <div className="space-y-3 pb-1 pt-3">
                    <input type="file" accept=".pdf, audio/*, video/*, .mid, .midi" multiple ref={supportingFilesRef} onChange={handleSupportingFilesChange} disabled={readingFiles} hidden />
                    <button onClick={() => supportingFilesRef.current?.click()} disabled={readingFiles} className={`flex w-full flex-col items-center gap-1 rounded-2xl border border-dashed border-zinc-300 px-4 py-5 text-sm text-zinc-600 transition hover:border-violet-400 hover:bg-violet-50/50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-400 dark:hover:border-violet-700 dark:hover:bg-violet-950/20 ${focusRing}`}>
                      <span className="inline-flex items-center gap-2 font-medium"><UploadIcon /> Añadir archivos</span>
                      <span className="text-xs text-zinc-400">PDF, Audio, Video, MIDI</span>
                    </button>
                    {readingFiles && (<div className="flex items-center gap-2 text-sm text-zinc-500"><Spinner /><span>Procesando...</span></div>)}
                    {attachments.length > 0 && (
                      <ul className="space-y-2">
                        {attachments.map((att) => (
                          <li key={att.id} className="rounded-xl bg-white shadow-sm dark:bg-zinc-900">
                            {/* CORRECCIÓN: Al hacer clic, abrir modal en lugar de expandir inline */}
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
                                  <span className="text-xs text-zinc-400">{(att.size / 1024 / 1024).toFixed(1)} MB{att.type === "pdf" && att.pages && ` · ${att.pages} pág.`}</span>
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
                    )}
                  </div>
                </details>
              </section>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}