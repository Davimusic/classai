"use client";

import { useState, useRef, useEffect } from "react";
import { AttachmentPreview } from "./components/AttachmentPreview";

type Segment = { start: number; end: number; text: string };
type Marker = { id: number; start: number; end: number; title: string; summary: string };
type Mode = "answer" | "markers" | "topics" | "quiz";
type Notice = { level: "error" | "warn" | "info"; text: string };
type ChunkResult = { text: string; segments: Segment[] };
type DictState = "idle" | "live" | "rec" | "busy";
type QuizQ = { question: string; options: string[]; correct: number; explanation: string; ref: string; at: number | null };

type Attachment = {
  id: string;
  name: string;
  type: "pdf" | "audio" | "video" | "midi";
  size: number;
  localUrl?: string;
  b2Key?: string;
  url?: string;
  text?: string;
  pages?: number;
};

type SessionHistoryItem = {
  id: string;
  timestamp: string;
  type: "qa" | "task" | "note";
  title: string;
  content: string;
};

type SavedSession = { 
  id: string; 
  title: string; 
  createdAt: string; 
  duration: number; 
  hasTranscript: boolean;
  tags?: string[];
  attachmentCount?: number;
  historyCount?: number;
};

type SaveStatus = "idle" | "saving" | "saved" | "error";

const MAX_SECONDS = 7200;
const MAX_UPLOAD_SECONDS = 7500;
const WARN_REMAINING = 20 * 60;
const CHUNK_SECONDS = 120;
const PEAK_STEP = 0.2;
const LETTERS = ["A", "B", "C", "D"];

const fmt = (s: number) => {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  const mm = m.toString().padStart(2, "0");
  const ss = sec.toString().padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const generateDefaultTitle = () => "Sesión del " + new Date().toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" });

async function decodeToMono(blob: Blob): Promise<{ samples: Int16Array; rate: number }> {
  const buf = await blob.arrayBuffer();
  const Ctx = window.AudioContext || (window as any).webkitAudioContext;
  const ctx = new Ctx({ sampleRate: 16000 });
  try {
    const audio = await ctx.decodeAudioData(buf);
    const n = audio.length;
    const chans = audio.numberOfChannels;
    const data: Float32Array[] = [];
    for (let c = 0; c < chans; c++) data.push(audio.getChannelData(c));
    const out = new Int16Array(n);
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let c = 0; c < chans; c++) s += data[c][i];
      s /= chans;
      s = Math.max(-1, Math.min(1, s));
      out[i] = s < 0 ? s * 32768 : s * 32767;
    }
    return { samples: out, rate: audio.sampleRate };
  } finally {
    ctx.close();
  }
}

function computePeaks(samples: Int16Array, rate: number): number[] {
  const w = Math.max(1, Math.floor(rate * PEAK_STEP));
  const n = Math.ceil(samples.length / w);
  const peaks = new Array<number>(n);
  for (let k = 0; k < n; k++) {
    let m = 0;
    const end = Math.min(samples.length, (k + 1) * w);
    for (let j = k * w; j < end; j++) {
      const a = Math.abs(samples[j]);
      if (a > m) m = a;
    }
    peaks[k] = Math.min(1, (m / 32768) * 3);
  }
  return peaks;
}

function planChunks(peaks: number[], duration: number): [number, number][] {
  const plan: [number, number][] = [];
  let start = 0;
  while (duration - start > CHUNK_SECONDS) {
    const target = start + CHUNK_SECONDS;
    const fromIdx = Math.floor((target - 10) / PEAK_STEP);
    const toIdx = Math.floor(target / PEAK_STEP);
    let bestIdx = toIdx;
    let bestVal = Infinity;
    for (let i = fromIdx; i <= toIdx; i++) {
      const v = peaks[i] ?? 0;
      if (v < bestVal) {
        bestVal = v;
        bestIdx = i;
      }
    }
    const cut = Math.min(target, bestIdx * PEAK_STEP);
    plan.push([start, cut]);
    start = cut;
  }
  plan.push([start, duration]);
  return plan;
}

function wavBlob(samples: Int16Array, rate: number, from: number, to: number): Blob {
  const slice = samples.subarray(from, to);
  const len = slice.length * 2;
  const buf = new ArrayBuffer(44 + len);
  const v = new DataView(buf);
  const str = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  str(0, "RIFF");
  v.setUint32(4, 36 + len, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, len, true);
  new Int16Array(buf, 44).set(slice);
  return new Blob([buf], { type: "audio/wav" });
}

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

const FileIcon = ({ type }: { type: string }) => {
  if (type === "pdf") return <span className="text-red-500 font-bold text-xs">PDF</span>;
  if (type === "video") return <span className="text-blue-500 font-bold text-xs">VID</span>;
  if (type === "midi") return <span className="text-purple-500 font-bold text-xs">MIDI</span>;
  return <span className="text-amber-500 font-bold text-xs">AUD</span>;
};

function Waveform({
  peaks, version, duration, currentTime, markers, activeId, onSeek, dark, live = false, height = 56,
}: {
  peaks: number[]; version: number; duration: number; currentTime: number; markers: Marker[]; activeId: number | null;
  onSeek?: (t: number) => void; dark: boolean; live?: boolean; height?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const total = duration > 0 ? duration : peaks.length * PEAK_STEP || 1;

  useEffect(() => {
    const c = ref.current;
    if (!c || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setWidth(c.clientWidth));
    ro.observe(c);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth;
    const h = height;
    c.width = w * dpr; c.height = h * dpr;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);
    const idle = dark ? "#52525b" : "#d4d4d8";

    if (live) {
      const n = Math.floor(w / 4);
      const slice = peaks.slice(-n);
      ctx.fillStyle = "#ef4444";
      slice.forEach((p, i) => {
        const bh = Math.max(3, p * h * 0.95);
        const x = w - (slice.length - i) * 4;
        ctx.beginPath(); ctx.roundRect(x, (h - bh) / 2, 2.5, bh, 1.25); ctx.fill();
      });
      return;
    }

    markers.forEach((m) => {
      ctx.fillStyle = m.id === activeId ? "rgba(124,58,237,0.28)" : "rgba(124,58,237,0.12)";
      ctx.beginPath(); ctx.roundRect((m.start / total) * w, 0, Math.max(((m.end - m.start) / total) * w, 3), h, 4); ctx.fill();
    });

    const bars = Math.max(1, Math.floor(w / 4));
    const playedX = (currentTime / total) * w;
    for (let i = 0; i < bars; i++) {
      const a = Math.floor((i / bars) * peaks.length);
      const b = Math.max(a + 1, Math.floor(((i + 1) / bars) * peaks.length));
      let max = 0;
      for (let j = a; j < b && j < peaks.length; j++) if (peaks[j] > max) max = peaks[j];
      const bh = Math.max(3, max * h * 0.92);
      const x = i * 4;
      ctx.fillStyle = x < playedX ? "#7c3aed" : idle;
      ctx.beginPath(); ctx.roundRect(x, (h - bh) / 2, 2.5, bh, 1.25); ctx.fill();
    }
    if (currentTime > 0) { ctx.fillStyle = "#7c3aed"; ctx.fillRect(playedX, 0, 2, h); }
  }, [peaks, version, total, currentTime, markers, activeId, height, live, width, dark]);

  return (
    <canvas ref={ref} style={{ width: "100%", height }} className={`block touch-manipulation ${onSeek ? "cursor-pointer" : ""}`} onClick={(e) => { if (!onSeek) return; const rect = e.currentTarget.getBoundingClientRect(); onSeek(((e.clientX - rect.left) / rect.width) * total); }} />
  );
}

const focusRing = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-black";
const primaryBtn = `inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-violet-600 px-5 text-sm font-semibold text-white transition hover:bg-violet-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40 ${focusRing}`;
const linkBtn = `rounded-md py-1 text-xs text-zinc-500 transition hover:text-zinc-900 dark:hover:text-zinc-100 ${focusRing}`;

export default function Home() {
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [themeReady, setThemeReady] = useState(false);

  useEffect(() => {
    let dark = false;
    try {
      const saved = localStorage.getItem("theme");
      dark = saved ? saved === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
    } catch { /* sin almacenamiento */ }
    setIsDarkMode(dark);
    setThemeReady(true);
  }, []);

  useEffect(() => {
    if (!themeReady) return;
    document.documentElement.classList.toggle("dark", isDarkMode);
    try { localStorage.setItem("theme", isDarkMode ? "dark" : "light"); } catch { /* sin almacenamiento */ }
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
  const [topicAnalysis, setTopicAnalysis] = useState("");
  const [mode, setMode] = useState<Mode>("answer");
  const [copied, setCopied] = useState("");

  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const [saveError, setSaveError] = useState("");
  const [sessions, setSessions] = useState<SavedSession[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionsError, setSessionsError] = useState("");
  const [openingId, setOpeningId] = useState("");
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [draftTags, setDraftTags] = useState("");
  const [saveProgress, setSaveProgress] = useState("");

  const sessionIdRef = useRef("");
  const audioKeyRef = useRef("");
  const audioTypeRef = useRef("");
  const titleRef = useRef("");
  const createdAtRef = useRef("");
  const durationRef = useRef(0);
  const transcriptRef = useRef<{ text: string; segments: Segment[] }>({ text: "", segments: [] });

  const [isSpeaking, setIsSpeaking] = useState(false);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [readingFiles, setReadingFiles] = useState(false);
  const [expandedAttachmentId, setExpandedAttachmentId] = useState<string | null>(null);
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

  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && window.speechSynthesis) window.speechSynthesis.cancel();
    };
  }, []);

  const checkHealth = async () => {
    try { const r = await fetch("/api/health", { cache: "no-store" }); setHealth(await r.json()); } catch { setHealth(null); }
  };

  useEffect(() => {
    setCanDictate(typeof MediaRecorder !== "undefined");
    setOnline(navigator.onLine);
    const on = () => { setOnline(true); checkHealth(); };
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    checkHealth();
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);

  useEffect(() => {
    const need = isRecording || isProcessing || preparing || saveStatus === "saving" || (!!audioBlob && !transcription && saveStatus !== "saved");
    if (!need) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [isRecording, isProcessing, preparing, audioBlob, transcription, saveStatus]);

  useEffect(() => {
    if (!isRecording) { setBatteryLow(false); return; }
    let battery: any;
    const update = () => setBatteryLow(!!battery && battery.level <= 0.15 && !battery.charging);
    (navigator as any).getBattery?.().then((b: any) => {
      battery = b; update();
      b.addEventListener("levelchange", update);
      b.addEventListener("chargingchange", update);
    }).catch(() => {});
    return () => { if (battery) { battery.removeEventListener("levelchange", update); battery.removeEventListener("chargingchange", update); } };
  }, [isRecording]);

  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      if (timerRef.current) clearInterval(timerRef.current);
      if (peakTimerRef.current) clearInterval(peakTimerRef.current);
      recognitionRef.current?.stop();
    };
  }, [audioUrl]);

  useEffect(() => {
    const el = promptRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 160) + "px";
  }, [customPrompt, mode]);

  const extractPdfText = async (file: File) => {
    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
    const data = new Uint8Array(await file.arrayBuffer());
    const pdf = await pdfjs.getDocument({ data }).promise;
    let text = "";
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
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
    const newAttachments: Attachment[] = [];

    for (const file of files) {
      const id = Math.random().toString(36).slice(2, 9);
      if (file.type === "application/pdf") {
        try {
          const { text, pages } = await extractPdfText(file);
          if (text.replace(/\[Página \d+\]/g, "").trim().length < 50) {
            alert(`"${file.name}" parece un PDF escaneado. No se puede leer.`);
            continue;
          }
          newAttachments.push({ id, name: file.name, type: "pdf", size: file.size, text, pages });
        } catch (err) {
          console.error(err);
          alert(`No se pudo leer "${file.name}".`);
        }
      } else if (file.type.startsWith("audio/") || file.type.startsWith("video/") || file.name.endsWith(".mid") || file.name.endsWith(".midi")) {
        newAttachments.push({
          id,
          name: file.name,
          type: file.name.endsWith(".mid") || file.name.endsWith(".midi") ? "midi" : (file.type.startsWith("audio/") ? "audio" : "video"),
          size: file.size,
          localUrl: URL.createObjectURL(file),
        });
      } else {
        alert(`Tipo de archivo no soportado: ${file.name}`);
      }
    }

    setAttachments((prev) => [...prev, ...newAttachments]);
    setReadingFiles(false);
  };

  const removeAttachment = (id: string) => {
    setAttachments((prev) => {
      const att = prev.find((a) => a.id === id);
      if (att?.localUrl) URL.revokeObjectURL(att.localUrl);
      return prev.filter((a) => a.id !== id);
    });
  };

  const refreshSessions = async () => {
    setSessionsLoading(true);
    setSessionsError("");
    try {
      const r = await fetch("/api/storage/sessions", { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "No pude cargar tus sesiones guardadas.");
      setSessions(d.sessions || []);
    } catch (err) {
      setSessionsError(err instanceof Error ? err.message : "No pude cargar tus sesiones guardadas.");
    } finally {
      setSessionsLoading(false);
    }
  };

  useEffect(() => { refreshSessions(); }, []);

  const saveSession = async (tags: string[] = [], savedAttachments: Attachment[] = [], history: SessionHistoryItem[] = []): Promise<boolean> => {
    if (!sessionIdRef.current || !audioKeyRef.current) return false;
    const res = await fetch("/api/storage/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: sessionIdRef.current,
        title: titleRef.current,
        createdAt: createdAtRef.current,
        audioKey: audioKeyRef.current,
        audioType: audioTypeRef.current,
        duration: durationRef.current,
        peaks: peaksRef.current.map((p) => Math.round(p * 100)),
        transcription: transcriptRef.current.text,
        segments: transcriptRef.current.segments,
        tags: tags,
        attachments: savedAttachments,
        history: history,
      }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      throw new Error(d.error || "No se pudo guardar la sesión.");
    }
    return true;
  };

  const uploadSupportingFile = async (att: Attachment, sessionId: string, index: number): Promise<string> => {
    if (!att.localUrl) throw new Error(`No se pudo acceder al archivo ${att.name}`);
    const res = await fetch(att.localUrl);
    const blob = await res.blob();
    const ext = att.name.split(".").pop() || "bin";
    
    const r = await fetch("/api/storage/upload-url", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: sessionId,
        filename: `att-${index}-${att.name}`,
        contentType: att.type === "pdf" ? "application/pdf" : att.type === "video" ? "video/mp4" : att.type === "midi" ? "audio/midi" : "audio/mpeg",
        ext,
      }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || "No se pudo preparar la subida del adjunto.");
    
    const put = await fetch(d.url, {
      method: "PUT",
      headers: { "Content-Type": d.contentType || "application/octet-stream" },
      body: blob,
    });
    if (!put.ok) throw new Error(`La nube rechazó el archivo ${att.name}.`);
    return d.key;
  };

  const handleInitiateSave = () => {
    setShowSaveModal(true);
    if (!draftName) {
      setDraftName(generateDefaultTitle());
    }
  };

  const handleConfirmSave = async () => {
    if (!audioBlob) return;
    setSaveStatus("saving");
    setSaveError("");
    setSaveProgress("Preparando subida...");

    const id = sessionIdRef.current || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    sessionIdRef.current = id;
    titleRef.current = draftName.trim() || generateDefaultTitle();
    if (!createdAtRef.current) createdAtRef.current = new Date().toISOString();

    try {
      setSaveProgress("Subiendo audio principal...");
      const type = audioBlob.type || "application/octet-stream";
      const ext = type.includes("webm") ? "webm" : type.includes("wav") ? "wav" : "bin";
      const r = await fetch("/api/storage/upload-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, contentType: type, ext }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "No se pudo preparar el guardado del audio.");
      const put = await fetch(d.url, { method: "PUT", headers: { "Content-Type": type }, body: audioBlob });
      if (!put.ok) throw new Error("La nube rechazó el audio principal.");
      
      audioKeyRef.current = d.key;
      audioTypeRef.current = type;
      durationRef.current = audioDuration;

      const savedAttachments: Attachment[] = [];
      const failedUploads: string[] = [];

      for (let i = 0; i < attachments.length; i++) {
        const att = attachments[i];
        setSaveProgress(`Subiendo archivo ${i + 1} de ${attachments.length}: ${att.name}...`);
        try {
          const b2Key = await uploadSupportingFile(att, id, i);
          savedAttachments.push({ ...att, b2Key, localUrl: undefined });
        } catch (err) {
          console.error(`Error subiendo ${att.name}:`, err);
          failedUploads.push(att.name);
        }
      }

      if (failedUploads.length > 0) {
        setSaveError(`Se guardó la sesión, pero falló la subida de: ${failedUploads.join(", ")}`);
      }

      setSaveProgress("Guardando metadatos...");
      const tagsArray = draftTags.split(",").map((t) => t.trim()).filter((t) => t.length > 0);
      await saveSession(tagsArray, savedAttachments, sessionHistory);

      // Conservar localUrl para previsualización después de guardar
      setAttachments(savedAttachments.map((saved, i) => ({
        ...saved,
        localUrl: attachments[i]?.localUrl,
      })));

      setSaveStatus("saved");
      setShowSaveModal(false);
      setSaveProgress("");
      refreshSessions();
    } catch (err) {
      console.error(err);
      setSaveStatus("error");
      setSaveError(err instanceof Error ? err.message : "No se pudo guardar la sesión.");
      setSaveProgress("");
    }
  };

  const openSession = async (id: string) => {
    if (openingId) return;
    resetRecording();
    setOpeningId(id);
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
      
      setAttachments(d.attachments || []);
      setSessionHistory(d.history || []);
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
      alert(err instanceof Error ? err.message : "No pude abrir esta sesión.");
    } finally {
      setOpeningId("");
    }
  };

  const deleteSession = async (id: string) => {
    if (!confirm("¿Borrar esta sesión y sus archivos? No se puede deshacer.")) return;
    try {
      const r = await fetch(`/api/storage/session?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!r.ok) throw new Error();
      setSessions((prev) => prev.filter((s) => s.id !== id));
    } catch {
      alert("No se pudo borrar la sesión.");
    }
  };

  const prepareAudio = async (blob: Blob, isUpload: boolean) => {
    setPreparing(true);
    setPrepareError("");
    setAudioReady(false);
    try {
      const { samples, rate } = await decodeToMono(blob);
      const duration = samples.length / rate;
      if (isUpload && duration > MAX_UPLOAD_SECONDS) {
        throw new Error(`Este audio dura ${fmt(duration)}. El máximo es 2 horas.`);
      }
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
      console.error(err);
      setPrepareError(err instanceof Error && err.message.startsWith("Este audio") ? err.message : "No pude procesar este audio.");
    } finally {
      setPreparing(false);
    }
  };

  const handleAudioUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (audioInputRef.current) audioInputRef.current.value = "";
    if (!file) return;
    resetRecording();
    setAudioBlob(file);
    setAudioUrl(URL.createObjectURL(file));
    
    const defaultTitle = file.name.replace(/\.[^/.]+$/, "");
    if (!titleRef.current) titleRef.current = defaultTitle;
    if (!draftName) setDraftName(defaultTitle);
    
    await prepareAudio(file, true);
  };

  const startRecording = async () => {
    if (health && !health.groq) {
      const ok = confirm("La transcripción no responde. ¿Grabar de todos modos?");
      if (!ok) return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream, { audioBitsPerSecond: 24000 });
      mediaRecorderRef.current = mediaRecorder;
      chunksRef.current = [];
      peaksRef.current = [];
      setPeaksVersion(0);
      setMarkers([]);
      setActiveId(null);
      setCurrentTime(0);
      setAudioDuration(0);
      setSegments([]);
      setTranscribeError("");
      setPrepareError("");
      setMicLost(false);
      stream.getAudioTracks()[0]?.addEventListener("ended", () => { setMicLost(true); stopRecording(); });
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
      mediaRecorder.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      mediaRecorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mediaRecorder.mimeType || "audio/webm" });
        setAudioBlob(blob);
        setAudioUrl(URL.createObjectURL(blob));
        setTranscription("");
        setTopicAnalysis("");
        stream.getTracks().forEach((t) => t.stop());
        if (peakTimerRef.current) clearInterval(peakTimerRef.current);
        audioCtxRef.current?.close();
        
        const defaultTitle = generateDefaultTitle();
        if (!titleRef.current) titleRef.current = defaultTitle;
        if (!draftName) setDraftName(defaultTitle);
        
        prepareAudio(blob, false);
      };
      mediaRecorder.start(10000);
      setIsRecording(true);
      setRecordingTime(0);
      startTimeRef.current = Date.now();
      timerRef.current = setInterval(() => {
        const elapsed = Math.floor((Date.now() - startTimeRef.current) / 1000);
        setRecordingTime(elapsed);
        if (elapsed >= MAX_SECONDS) stopRecording();
      }, 1000);
      try { wakeRef.current = await (navigator as any).wakeLock?.request("screen"); } catch { /* no disponible */ }
    } catch {
      alert("No se pudo acceder al micrófono.");
    }
  };

  const stopRecording = () => {
    const mr = mediaRecorderRef.current;
    if (mr && mr.state !== "inactive") mr.stop();
    setIsRecording(false);
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
    wakeRef.current?.release?.().catch?.(() => {});
    wakeRef.current = null;
  };

  const handleNewSession = () => {
    if (saveStatus !== "saved" && audioBlob) {
      if (!confirm("Tienes una sesión activa sin guardar. ¿Seguro que quieres descartarla y empezar una nueva?")) return;
    }
    resetRecording();
  };

  const resetRecording = () => {
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    attachments.forEach((a) => { if (a.localUrl) URL.revokeObjectURL(a.localUrl); });
    
    markersReqRef.current++;
    quizReqRef.current++;
    
    setAudioBlob(null);
    setAudioUrl(null);
    setTranscription("");
    setTranscribeError("");
    setPrepareError("");
    setAudioReady(false);
    setSegments([]);
    setMarkers([]);
    setMarkersError("");
    setMarkersLoading(false);
    setQuiz([]);
    setAnswers([]);
    setQIndex(0);
    setQuizError("");
    setQuizLoading(false);
    setActiveId(null);
    activeRef.current = null;
    queueRef.current = [];
    peaksRef.current = [];
    samplesRef.current = null;
    planRef.current = [];
    resultsRef.current = [];
    setProgress({ done: 0, total: 0 });
    setPeaksVersion((v) => v + 1);
    setAudioDuration(0);
    setCurrentTime(0);
    setIsPlaying(false);
    setTopicAnalysis("");
    setCustomPrompt("");
    setRecordingTime(0);
    setMicLost(false);
    setMode("answer");
    
    sessionIdRef.current = "";
    audioKeyRef.current = "";
    audioTypeRef.current = "";
    titleRef.current = "";
    createdAtRef.current = "";
    durationRef.current = 0;
    transcriptRef.current = { text: "", segments: [] };
    
    setSaveStatus("idle");
    setSaveError("");
    setAttachments([]);
    setDraftName("");
    setDraftTags("");
    setSessionHistory([]);
    setOpeningId("");
    setExpandedAttachmentId(null);
  };

  const onLoadedMetadata = () => {
    const a = audioRef.current;
    if (a && a.duration === Infinity) {
      a.currentTime = 1e101;
      const fix = () => { a.removeEventListener("timeupdate", fix); a.currentTime = 0; };
      a.addEventListener("timeupdate", fix);
    }
  };
  const togglePlay = () => { const a = audioRef.current; if (!a) return; if (a.paused) a.play().catch(() => {}); else a.pause(); };
  const seekTo = (t: number) => {
    const a = audioRef.current; if (!a) return;
    queueRef.current = []; activeRef.current = null; setActiveId(null);
    a.currentTime = Math.max(0, t); setCurrentTime(a.currentTime);
  };
  const startMarker = (m: Marker) => {
    const a = audioRef.current; if (!a) return;
    activeRef.current = m; setActiveId(m.id); a.currentTime = m.start; a.play().catch(() => {});
  };
  const playMarker = (m: Marker) => { queueRef.current = []; startMarker(m); };
  const playAllMarkers = () => { if (markers.length === 0) return; queueRef.current = markers.slice(1); startMarker(markers[0]); };
  const stopPlayback = () => { queueRef.current = []; activeRef.current = null; setActiveId(null); audioRef.current?.pause(); };
  const onTimeUpdate = () => {
    const a = audioRef.current; if (!a) return;
    setCurrentTime(a.currentTime);
    const m = activeRef.current;
    if (m && a.currentTime >= m.end) {
      const next = queueRef.current.shift();
      if (next) startMarker(next);
      else { activeRef.current = null; setActiveId(null); a.pause(); }
    }
  };

  const waitWithStatus = async (seconds: number, label: string) => {
    for (let s = Math.ceil(seconds); s > 0; s--) { setProcessStatus(`${label} ${s}s...`); await sleep(1000); }
  };
  const transcribeChunk = async (idx: number): Promise<ChunkResult> => {
    const audio = samplesRef.current!;
    const [a, b] = planRef.current[idx];
    const from = Math.floor(a * audio.rate);
    const to = Math.min(Math.floor(b * audio.rate), audio.samples.length);
    const blob = wavBlob(audio.samples, audio.rate, from, to);
    let lastMsg = "El servicio de transcripción no responde.";
    for (let attempt = 0; attempt < 5; attempt++) {
      if (!navigator.onLine) { setProcessStatus("Sin internet..."); while (!navigator.onLine) await sleep(1500); }
      let res: Response;
      try {
        const fd = new FormData();
        fd.append("file", blob, `parte-${idx + 1}.wav`);
        res = await fetch("/api/transcribe", { method: "POST", body: fd });
      } catch { lastMsg = "Se perdió la conexión."; await sleep(2000 * (attempt + 1)); continue; }
      const data = await res.json().catch(() => ({}));
      if (res.ok) return { text: data.text || "", segments: (data.segments || []).map((s: Segment) => ({ start: s.start + a, end: s.end + a, text: s.text })) };
      if (res.status === 429) { lastMsg = "Límite de uso alcanzado."; await waitWithStatus(Math.min(60, (data.retryAfter || 15) + 1), "Reanudando en"); continue; }
      if (res.status >= 500) { lastMsg = data.error || "Problema en el servicio."; await sleep(2000 * (attempt + 1)); continue; }
      if (res.status === 401) throw new Error("Clave de transcripción no válida.");
      throw new Error(data.error || `Error ${res.status}`);
    }
    throw new Error(lastMsg);
  };
  const transcribeAudio = async () => {
    if (!samplesRef.current) return;
    const plan = planRef.current;
    if (resultsRef.current.length !== plan.length) resultsRef.current = new Array(plan.length).fill(null);
    const results = resultsRef.current;
    setIsProcessing(true); setTranscribeError(""); setTranscription(""); setSegments([]);
    const pending = plan.map((_, i) => i).filter((i) => !results[i]);
    let done = plan.length - pending.length; let next = 0; let failure = "";
    setProgress({ done, total: plan.length });
    setProcessStatus(`Transcribiendo parte ${done + 1} de ${plan.length}`);
    const worker = async () => {
      while (!failure) {
        const idx = pending[next++];
        if (idx === undefined) return;
        try {
          results[idx] = await transcribeChunk(idx);
          done++; setProgress({ done, total: plan.length });
          setProcessStatus(`Transcribiendo parte ${Math.min(done + 1, plan.length)} de ${plan.length}`);
        } catch (err) { failure = err instanceof Error ? err.message : "Fallo al transcribir"; }
      }
    };
    await Promise.all([worker(), worker()]);
    if (failure || results.some((r) => !r)) {
      setTranscribeError(`${failure || "Faltaron partes."} Llevas ${done} de ${plan.length}. Pulsa "Continuar".`);
    } else {
      const all = results as ChunkResult[];
      const fullText = all.map((r) => r.text.trim()).filter(Boolean).join(" ") || "No se detectó voz.";
      const allSegs = all.flatMap((r) => r.segments);
      setTranscription(fullText); setSegments(allSegs);
      transcriptRef.current = { text: fullText, segments: allSegs };
      if (saveStatus === "saved") {
        const tagsArray = draftTags.split(",").map(t => t.trim()).filter(t => t.length > 0);
        saveSession(tagsArray, attachments, sessionHistory)
          .then(() => { setSaveStatus("saved"); refreshSessions(); })
          .catch((e) => { setSaveStatus("error"); setSaveError(e instanceof Error ? e.message : "No se pudo actualizar."); });
      }
    }
    setProcessStatus(""); setIsProcessing(false);
  };

  const findMarkers = async (auto: boolean) => {
    if (segments.length === 0) return;
    if (!auto && !customPrompt.trim()) return;
    const req = ++markersReqRef.current;
    stopPlayback(); setMarkersLoading(true); setMarkersError(""); setMarkers([]);
    try {
      const response = await fetch("/api/markers", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: auto ? "" : customPrompt.trim(), segments, duration: audioDuration }),
      });
      const data = await response.json();
      if (req !== markersReqRef.current) return;
      if (!response.ok) throw new Error(data.error || "Error al generar marcas");
      setMarkers(data.markers || []);
      if ((data.markers || []).length === 0) setMarkersError("No encontré momentos que respondan a eso.");
    } catch (err) {
      if (req !== markersReqRef.current) return;
      setMarkersError(err instanceof Error ? err.message : "Fallo de conexión.");
    } finally { if (req === markersReqRef.current) setMarkersLoading(false); }
  };

  const analyzeWithAI = async () => {
    if (!transcription && attachments.filter(a => a.type === "pdf").length === 0) return;
    if (!customPrompt.trim()) return;
    setIsProcessing(true); setProcessStatus("Pensando..."); setTopicAnalysis("");
    try {
      const pdfTexts = attachments.filter(a => a.type === "pdf").map(a => ({ name: a.name, text: a.text || "" }));
      const response = await fetch("/api/analyze", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: customPrompt.trim(), transcription, documents: pdfTexts }),
      });
      if (!response.ok || !response.body) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "Error al analizar");
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let first = true;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (first) { setIsProcessing(false); setProcessStatus(""); first = false; }
        setTopicAnalysis((prev) => prev + decoder.decode(value, { stream: true }));
      }
      if (first) setTopicAnalysis("La IA devolvió una respuesta vacía.");
    } catch (err) {
      console.error(err);
      setTopicAnalysis(`❌ ${err instanceof Error ? err.message : "Fallo de conexión."}`);
    } finally { setProcessStatus(""); setIsProcessing(false); }
  };

  const generateQuiz = async () => {
    if (quizLoading || (!transcription && attachments.filter(a => a.type === "pdf").length === 0)) return;
    const req = ++quizReqRef.current;
    setQuizLoading(true); setQuizError(""); setQuiz([]); setAnswers([]); setQIndex(0); stopPlayback();
    const hasSeg = segments.length > 0;
    try {
      const pdfTexts = attachments.filter(a => a.type === "pdf").map(a => ({ name: a.name, text: a.text || "" }));
      const res = await fetch("/api/quiz", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic: customPrompt.trim(), count: quizCount, transcription: hasSeg ? "" : transcription, segments: hasSeg ? segments : [], documents: pdfTexts }),
      });
      const data = await res.json().catch(() => ({}));
      if (req !== quizReqRef.current) return;
      if (!res.ok) throw new Error(data.error || "Error al generar el quiz");
      const qs: QuizQ[] = data.questions || [];
      setQuiz(qs); setAnswers(new Array(qs.length).fill(null)); setQIndex(0);
    } catch (err) {
      if (req !== quizReqRef.current) return;
      setQuizError(err instanceof Error ? err.message : "Fallo de conexión.");
    } finally { if (req === quizReqRef.current) setQuizLoading(false); }
  };
  const pickAnswer = (i: number) => { if (answers[qIndex] !== null && answers[qIndex] !== undefined) return; setAnswers((prev) => { const c = [...prev]; c[qIndex] = i; return c; }); };
  const nextQuestion = () => { stopPlayback(); setQIndex((i) => i + 1); };
  const exitQuiz = () => { quizReqRef.current++; stopPlayback(); setQuiz([]); setAnswers([]); setQIndex(0); setQuizError(""); setQuizLoading(false); };
  const retryQuiz = () => { stopPlayback(); setAnswers(new Array(quiz.length).fill(null)); setQIndex(0); };
  const playSource = (at: number) => { startMarker({ id: -1, start: Math.max(0, at - 3), end: at + 30, title: "", summary: "" }); };

  const toggleSpeech = (text: string) => {
    if (typeof window === "undefined" || !window.speechSynthesis) { alert("Tu navegador no soporta la lectura en voz alta."); return; }
    if (isSpeaking) { window.speechSynthesis.cancel(); setIsSpeaking(false); }
    else {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "es-CO"; utterance.rate = 1.0;
      utterance.onend = () => setIsSpeaking(false); utterance.onerror = () => setIsSpeaking(false);
      window.speechSynthesis.speak(utterance); setIsSpeaking(true);
    }
  };

  const startRecordDictation = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const parts: Blob[] = [];
      dictRecRef.current = rec;
      rec.ondataavailable = (e) => { if (e.data.size > 0) parts.push(e.data); };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (dictTimeoutRef.current) clearTimeout(dictTimeoutRef.current);
        const blob = new Blob(parts, { type: rec.mimeType || "audio/webm" });
        if (blob.size < 1000) { setDictState("idle"); return; }
        setDictState("busy");
        try {
          const fd = new FormData(); fd.append("file", blob, "pregunta.webm");
          const res = await fetch("/api/transcribe", { method: "POST", body: fd });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || "Error al transcribir");
          const text = String(data.text || "").trim();
          if (text) setCustomPrompt((p) => (p.trim() ? p.trim() + " " : "") + text);
        } catch (err) { alert(err instanceof Error ? err.message : "No se pudo transcribir tu voz."); }
        finally { setDictState("idle"); }
      };
      rec.start(); setDictState("rec");
      dictTimeoutRef.current = setTimeout(() => { if (rec.state !== "inactive") rec.stop(); }, 60000);
    } catch { setDictState("idle"); alert("Permite el acceso al micrófono para dictar."); }
  };
  const startLiveDictation = (SR: any) => {
    const rec = new SR();
    rec.lang = "es-CO"; rec.interimResults = true; rec.continuous = true;
    const base = customPrompt.trim() ? customPrompt.trim() + " " : "";
    liveStartRef.current = Date.now(); liveGotResultRef.current = false; liveStoppedByUserRef.current = false;
    rec.onresult = (e: any) => {
      liveGotResultRef.current = true;
      let finalText = ""; let interim = "";
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finalText += r[0].transcript; else interim += r[0].transcript;
      }
      setCustomPrompt((base + finalText + interim).trimStart());
    };
    const fallback = () => { dictFallbackRef.current = true; setDictState("idle"); startRecordDictation(); };
    rec.onerror = (e: any) => {
      if (["network", "service-not-allowed", "language-not-supported"].includes(e.error)) fallback();
      else if (e.error === "not-allowed") { setDictState("idle"); alert("Permite el acceso al micrófono."); }
    };
    rec.onend = () => {
      setDictState((s) => {
        if (s !== "live") return s;
        if (!liveStoppedByUserRef.current && !liveGotResultRef.current && Date.now() - liveStartRef.current < 2500) { fallback(); return "idle"; }
        return "idle";
      });
    };
    recognitionRef.current = rec;
    try { rec.start(); setDictState("live"); } catch { fallback(); }
  };
  const toggleDictation = () => {
    if (dictState === "busy") return;
    if (dictState === "live") { liveStoppedByUserRef.current = true; recognitionRef.current?.stop(); return; }
    if (dictState === "rec") { if (dictRecRef.current && dictRecRef.current.state !== "inactive") dictRecRef.current.stop(); return; }
    audioRef.current?.pause();
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SR && !dictFallbackRef.current) startLiveDictation(SR); else startRecordDictation();
  };

  const hasSegments = segments.length > 0;
  const hasMaterial = !!transcription || attachments.filter(a => a.type === "pdf").length > 0;
  const selectMode = (m: Mode) => {
    if (m === mode) return;
    markersReqRef.current++; stopPlayback(); setMarkers([]); setMarkersError(""); setMarkersLoading(false);
    setTopicAnalysis(""); setCustomPrompt("");
    if (typeof window !== "undefined" && window.speechSynthesis) window.speechSynthesis.cancel();
    setIsSpeaking(false); setMode(m);
    if (m === "topics") findMarkers(true);
  };
  const canSubmit = !isProcessing && !markersLoading && (mode === "topics" ? false : mode === "quiz" ? hasMaterial && !quizLoading : mode === "markers" ? hasSegments && customPrompt.trim().length > 0 : customPrompt.trim().length > 0);
  const submit = () => {
    if (!canSubmit) return;
    if (dictState === "live") { liveStoppedByUserRef.current = true; recognitionRef.current?.stop(); }
    if (mode === "answer") analyzeWithAI();
    else if (mode === "markers") findMarkers(false);
    else if (mode === "quiz") generateQuiz();
  };
  const copyToClipboard = (text: string, key: string) => { navigator.clipboard.writeText(text); setCopied(key); setTimeout(() => setCopied(""), 1500); };

  const placeholder = dictState === "live" ? "Escuchando... habla ahora" : dictState === "rec" ? "Grabando tu pregunta..." : dictState === "busy" ? "Transcribiendo tu voz..." : mode === "answer" ? "Pregunta lo que quieras" : mode === "quiz" ? "Tema opcional, ej: cadencias" : "¿Qué momento buscas?";
  const suggestions = mode === "answer" ? ["Resume el material", "¿Cuáles son las ideas clave?", "¿Hay tareas o acciones?"] : ["Cuando explicó un ejemplo", "Cuando dejaron tarea", "Cuando hicieron preguntas"];
  const showAsk = hasMaterial && !isRecording;
  const modes: { id: Mode; label: string; needsSegments: boolean }[] = [
    { id: "answer", label: "Preguntar", needsSegments: false },
    { id: "markers", label: "Marcar", needsSegments: true },
    { id: "topics", label: "Temas", needsSegments: true },
    { id: "quiz", label: "Quiz", needsSegments: false },
  ];

  const notices: Notice[] = [];
  if (!online) notices.push({ level: "error", text: "Sin conexión. Puedes grabar, pero transcribir y preguntar necesitan internet." });
  if (micLost) notices.push({ level: "error", text: "El micrófono se desconectó. Se conservó lo grabado." });
  if (isRecording) notices.push({ level: "info", text: "No cierres ni recargues esta pestaña mientras grabas." });
  if (isRecording && MAX_SECONDS - recordingTime <= WARN_REMAINING) notices.push({ level: "warn", text: `Quedan ${Math.max(1, Math.ceil((MAX_SECONDS - recordingTime) / 60))} min del máximo.` });
  if (isRecording && batteryLow) notices.push({ level: "warn", text: "Batería baja. Conecta el cargador." });
  if (online && health && !health.groq) notices.push({ level: "warn", text: "La transcripción no responde. Puedes transcribir más tarde." });
  if (online && health && !health.gemini) notices.push({ level: "warn", text: "La IA de preguntas no responde ahora." });
  if (saveStatus === "error") notices.push({ level: "warn", text: saveError || "No se pudo guardar la sesión." });

  const noticeStyle: Record<Notice["level"], { box: string; dot: string }> = {
    error: { box: "bg-red-50 text-red-900 dark:bg-red-950/40 dark:text-red-200", dot: "bg-red-500" },
    warn: { box: "bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200", dot: "bg-amber-500" },
    info: { box: "bg-zinc-100 text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400", dot: "bg-zinc-400" },
  };

  const dictActive = dictState === "live" || dictState === "rec";
  const resultsVisible = showAsk && (mode === "markers" || mode === "topics") && (markersLoading || markers.length > 0 || !!markersError);
  const quizFinished = quiz.length > 0 && qIndex >= quiz.length;
  const currentQ = quiz[qIndex];
  const picked = answers[qIndex] ?? null;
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

  const addToHistory = (type: "qa" | "task" | "note", title: string, content: string) => {
    const newItem: SessionHistoryItem = {
      id: Math.random().toString(36).slice(2, 9),
      timestamp: new Date().toISOString(),
      type,
      title,
      content,
    };
    const updatedHistory = [...sessionHistory, newItem];
    setSessionHistory(updatedHistory);
    
    if (saveStatus === "saved" && sessionIdRef.current) {
      const tagsArray = draftTags.split(",").map((t) => t.trim()).filter((t) => t.length > 0);
      saveSession(tagsArray, attachments, updatedHistory)
        .then(() => refreshSessions())
        .catch((e) => console.error("No se pudo actualizar el historial:", e));
    }
  };

  return (
    <div className="min-h-dvh bg-white font-sans text-zinc-900 antialiased transition-colors duration-300 dark:bg-black dark:text-zinc-100">
      <main className="mx-auto w-full max-w-7xl px-4 pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))] sm:px-6 sm:pt-8 lg:px-8">
        
        <header className="mb-6 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Nexus: Motor de Síntesis</h1>
            {audioUrl && (
              <button 
                onClick={handleNewSession}
                className="inline-flex h-9 items-center gap-2 rounded-full border border-zinc-300 bg-white px-3 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <span className="text-base">🔄</span> Nueva Sesión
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
            {notices.map((n, i) => (
              <p key={i} className={`flex items-start gap-2.5 rounded-2xl px-4 py-3 text-[13px] leading-snug ${noticeStyle[n.level].box}`}>
                <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${noticeStyle[n.level].dot}`} /><span>{n.text}</span>
              </p>
            ))}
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
                    <button onClick={stopRecording} className={`flex h-16 w-16 items-center justify-center rounded-full bg-zinc-900 text-white transition hover:bg-zinc-700 active:scale-95 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300 ${focusRing}`} aria-label="Detener">
                      <StopIcon />
                    </button>
                  </div>
                </div>
              )}

              {!isRecording && !audioUrl && (
                <div className="flex flex-col items-center gap-5 py-10 sm:py-14">
                  <div className="relative">
                    <span className="absolute inset-0 animate-ping rounded-full bg-red-500/20 motion-reduce:hidden" style={{ animationDuration: "2.8s" }} />
                    <button onClick={startRecording} className={`relative flex h-24 w-24 items-center justify-center rounded-full bg-red-600 text-white shadow-xl shadow-red-600/25 transition hover:scale-105 hover:bg-red-700 active:scale-95 ${focusRing}`} aria-label="Grabar">
                      <MicIcon size={34} />
                    </button>
                  </div>
                  <div className="space-y-1 text-center">
                    <p className="text-base font-medium">Grabar nueva sesión</p>
                    <p className="text-sm text-zinc-500">Hasta 2 horas de audio</p>
                  </div>
                  <button onClick={() => audioInputRef.current?.click()} className={`inline-flex h-11 items-center gap-2 rounded-full border border-zinc-200 px-5 text-sm font-medium text-zinc-700 transition hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-900 ${focusRing}`}>
                    <UploadIcon /> Subir audio principal
                  </button>
                  <input ref={audioInputRef} type="file" accept="audio/*" hidden onChange={handleAudioUpload} />
                </div>
              )}

              {!isRecording && audioUrl && (
                <div className="space-y-5">
                  <div className="mb-2 flex items-center justify-between">
                    <h2 className="text-lg font-semibold text-zinc-800 dark:text-zinc-200 truncate pr-4">
                      {titleRef.current || draftName || "Sesión sin nombre"}
                    </h2>
                  </div>

                  <div className="rounded-3xl bg-zinc-50 p-4 dark:bg-zinc-900/60 sm:p-5">
                    <div className="flex items-center gap-3 sm:gap-4">
                      <button onClick={togglePlay} className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-violet-600 text-white transition hover:bg-violet-700 active:scale-95 ${focusRing}`} aria-label={isPlaying ? "Pausar" : "Reproducir"}>
                        {isPlaying ? <PauseIcon /> : <PlayIcon />}
                      </button>
                      <div className="min-w-0 flex-1">
                        <Waveform peaks={peaksRef.current} version={peaksVersion} duration={audioDuration} currentTime={currentTime} markers={markers} activeId={activeId} onSeek={seekTo} dark={isDarkMode} />
                      </div>
                    </div>
                    <div className="mt-3 flex items-center justify-between">
                      <span className="flex items-center gap-3">
                        <span className="font-mono text-xs tabular-nums text-zinc-500">{fmt(currentTime)} / {fmt(audioDuration)}</span>
                        {saveStatus === "saving" && <span className="text-xs text-zinc-500">Guardando…</span>}
                        {saveStatus === "saved" && <span className="text-xs text-emerald-600 dark:text-emerald-400">Guardada ✓</span>}
                        {saveStatus === "error" && (<button onClick={() => { setSaveStatus("idle"); handleInitiateSave(); }} className={`${linkBtn} !text-amber-700 dark:!text-amber-300`}>Reintentar</button>)}
                      </span>
                      {saveStatus !== "saved" && (
                        <button onClick={resetRecording} className={linkBtn}>Empezar de nuevo</button>
                      )}
                    </div>
                  </div>
                  <audio ref={audioRef} src={audioUrl} hidden onLoadedMetadata={onLoadedMetadata} onTimeUpdate={onTimeUpdate} onPlay={() => setIsPlaying(true)} onPause={() => setIsPlaying(false)} onEnded={() => setIsPlaying(false)} />

                  {preparing && (<div className="flex items-center justify-center gap-2 text-sm text-zinc-600 dark:text-zinc-400"><Spinner /><span>Preparando audio...</span></div>)}
                  {prepareError && <p className="text-center text-sm leading-snug text-red-600 dark:text-red-400">{prepareError}</p>}

                  {audioReady && saveStatus === "idle" && (
                    <button onClick={handleInitiateSave} className={primaryBtn}>💾 Guardar y Nombrar Sesión</button>
                  )}
                  
                  {audioReady && saveStatus === "saved" && !transcription && !isProcessing && (
                    <button onClick={transcribeAudio} className={primaryBtn}>
                      {progress.done > 0 ? "Continuar transcripción" : "Transcribir sesión"}
                    </button>
                  )}
                  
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
                      <input type="text" value={draftName} onChange={(e) => setDraftName(e.target.value)} placeholder="Ej: Clase de Cálculo - Derivadas" className="w-full rounded-xl border border-zinc-300 bg-white px-4 py-3 text-sm outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" autoFocus />
                    </div>
                    <div>
                      <label className="mb-1 block text-sm font-medium text-zinc-700 dark:text-zinc-300">Temas o Etiquetas (separados por coma)</label>
                      <input type="text" value={draftTags} onChange={(e) => setDraftTags(e.target.value)} placeholder="Ej: Matemáticas, Cálculo, Examen" className="w-full rounded-xl border border-zinc-300 bg-white px-4 py-3 text-sm outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
                      <p className="mt-1 text-xs text-zinc-500">Esto te ayudará a encontrar esta sesión bajo diferentes contextos.</p>
                    </div>
                  </div>
                  <div className="mt-6 flex gap-3">
                    <button onClick={() => { if (saveStatus !== "saving") setShowSaveModal(false); }} className="flex-1 rounded-full border border-zinc-300 px-4 py-3 text-sm font-medium text-zinc-700 transition hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800" disabled={saveStatus === "saving"}>Cancelar</button>
                    <button onClick={handleConfirmSave} disabled={!draftName.trim() || saveStatus === "saving"} className={`flex-1 rounded-full bg-violet-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-violet-700 disabled:opacity-50 ${focusRing}`}>
                      {saveStatus === "saving" ? saveProgress : "Confirmar y Guardar"}
                    </button>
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
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-violet-700 shadow-sm dark:bg-zinc-800 dark:text-violet-300">
                              {openingId === s.id ? <Spinner /> : <PlayIcon size={16} />}
                            </span>
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-medium">{s.title}</span>
                              <span className="block text-xs text-zinc-500">
                                {fmt(s.duration)} · {s.hasTranscript ? "transcrita" : "sin transcribir"}
                                {s.attachmentCount ? ` · ${s.attachmentCount} adj.` : ""}
                              </span>
                              {s.tags && s.tags.length > 0 && (
                                <span className="mt-1 flex flex-wrap gap-1">
                                  {s.tags.slice(0, 3).map((t, i) => (<span key={i} className="rounded-full bg-violet-100 px-1.5 py-0.5 text-[10px] font-medium text-violet-700 dark:bg-violet-900 dark:text-violet-300">{t}</span>))}
                                </span>
                              )}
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
                <div className="flex items-center justify-center gap-2 text-sm font-medium text-violet-700 dark:text-violet-300">
                  <Spinner className="border-violet-600 dark:border-violet-400" /><span>{processStatus}</span>
                </div>
                {progress.total > 1 && (
                  <div className="h-1.5 overflow-hidden rounded-full bg-violet-200 dark:bg-violet-900">
                    <div className="h-full rounded-full bg-violet-600 transition-all duration-500" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
                  </div>
                )}
              </div>
            )}

            {showAsk && (
              <section className="space-y-4" aria-label="Herramientas de la sesión">
                <div className="grid grid-cols-4 rounded-full bg-zinc-100 p-1 dark:bg-zinc-900" role="tablist">
                  {modes.map((m) => {
                    const disabled = m.needsSegments && !hasSegments;
                    const active = mode === m.id;
                    return (
                      <button key={m.id} role="tab" aria-selected={active} onClick={() => !disabled && selectMode(m.id)} disabled={disabled} title={disabled ? "Necesita material procesado" : undefined} className={`h-10 rounded-full text-[13px] font-medium transition sm:text-sm ${focusRing} ${active ? "bg-white text-violet-700 shadow-sm dark:bg-zinc-800 dark:text-violet-300" : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"} ${disabled ? "cursor-not-allowed opacity-40" : ""}`}>
                        {m.label}
                      </button>
                    );
                  })}
                </div>

                {showQuizConfig && (
                  <div className="flex items-center justify-between gap-3 px-1">
                    <span className="text-sm text-zinc-500">Número de preguntas</span>
                    <div className="flex gap-2">
                      {[5, 10, 15].map((n) => (
                        <button key={n} onClick={() => setQuizCount(n)} aria-pressed={quizCount === n} className={`h-9 w-11 rounded-full border text-sm font-medium transition ${focusRing} ${quizCount === n ? "border-violet-500 bg-violet-50 text-violet-700 dark:border-violet-600 dark:bg-violet-950/40 dark:text-violet-300" : "border-zinc-200 text-zinc-600 hover:border-violet-300 dark:border-zinc-800 dark:text-zinc-400"}`}>
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {showInput && (
                  <>
                    <div className={`flex items-end gap-1.5 rounded-3xl border bg-white p-2 transition dark:bg-zinc-950 ${dictActive ? "border-red-400 ring-4 ring-red-400/10" : "border-zinc-200 focus-within:border-violet-500 focus-within:ring-4 focus-within:ring-violet-500/10 dark:border-zinc-800"}`}>
                      <textarea ref={promptRef} value={customPrompt} onChange={(e) => setCustomPrompt(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } }} placeholder={placeholder} rows={1} aria-label="Tu pregunta" className="max-h-40 min-h-[2.75rem] flex-1 resize-none bg-transparent px-3 py-3 text-base leading-snug outline-none placeholder:text-zinc-400 sm:text-[15px]" />
                      {canDictate && (
                        <button onClick={toggleDictation} disabled={dictState === "busy"} className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition ${focusRing} ${dictActive ? "animate-pulse bg-red-600 text-white" : "text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"} ${dictState === "busy" ? "opacity-60" : ""}`} aria-label="Dictar">
                          {dictState === "busy" ? <Spinner /> : <MicIcon />}
                        </button>
                      )}
                      {mode !== "quiz" && (
                        <button onClick={submit} disabled={!canSubmit} className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-violet-600 text-white transition hover:bg-violet-700 active:scale-95 disabled:cursor-not-allowed disabled:opacity-30 ${focusRing}`} aria-label="Enviar">
                          <SendIcon />
                        </button>
                      )}
                    </div>
                    {mode === "quiz" && (<button onClick={submit} disabled={!canSubmit} className={primaryBtn}>Generar {quizCount} preguntas</button>)}
                    {mode !== "quiz" && !customPrompt.trim() && !topicAnalysis && !resultsVisible && (mode === "answer" || hasSegments) && (
                      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden">
                        {suggestions.map((s) => (
                          <button key={s} onClick={() => { setCustomPrompt(s); promptRef.current?.focus(); }} className={`h-9 shrink-0 rounded-full border border-zinc-200 px-4 text-[13px] text-zinc-600 transition hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700 dark:border-zinc-800 dark:text-zinc-400 dark:hover:border-violet-800 dark:hover:bg-violet-950/40 dark:hover:text-violet-300 ${focusRing}`}>
                            {s}
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </section>
            )}

            {showAsk && mode === "answer" && topicAnalysis && (
              <section className="space-y-4 rounded-3xl bg-zinc-50 p-5 dark:bg-zinc-900/60 sm:p-6">
                <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed sm:leading-7">{topicAnalysis}</p>
                <div className="flex flex-wrap gap-4">
                  <button onClick={() => copyToClipboard(topicAnalysis, "answer")} className={linkBtn}>{copied === "answer" ? "Copiado ✓" : "Copiar"}</button>
                  <button onClick={() => toggleSpeech(topicAnalysis)} className={`${linkBtn} flex items-center gap-1.5`}>{isSpeaking ? <PauseIcon size={14} /> : <SpeakerIcon size={14} />} {isSpeaking ? "Detener" : "Escuchar"}</button>
                  <button 
                    onClick={() => {
                      const title = prompt("Título para guardar esta respuesta:", customPrompt || "Respuesta guardada");
                      if (title) addToHistory("qa", title, topicAnalysis);
                    }} 
                    className={`${linkBtn} font-medium !text-violet-700 dark:!text-violet-300 flex items-center gap-1`}
                  >
                    💾 Guardar esta respuesta
                  </button>
                  <button onClick={() => { setTopicAnalysis(""); if (typeof window !== "undefined" && window.speechSynthesis) window.speechSynthesis.cancel(); setIsSpeaking(false); }} className={linkBtn}>Limpiar</button>
                </div>
              </section>
            )}

            {resultsVisible && (
              <section className="space-y-3" aria-live="polite">
                {markersLoading && (<div className="flex items-center justify-center gap-2 py-2 text-sm text-zinc-600 dark:text-zinc-400"><Spinner /><span>{mode === "topics" ? "Detectando temas..." : "Buscando momentos..."}</span></div>)}
                {markersError && (<div className="space-y-2 text-center"><p className="text-sm text-red-600 dark:text-red-400">{markersError}</p>{mode === "topics" && (<button onClick={() => findMarkers(true)} className={`${linkBtn} !text-violet-700 dark:!text-violet-300`}>Reintentar</button>)}</div>)}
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
                                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition ${active ? "bg-violet-600 text-white" : "bg-white text-violet-700 shadow-sm dark:bg-zinc-800 dark:text-violet-300"}`}>
                                  {active ? <PauseIcon size={16} /> : <PlayIcon size={16} />}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="flex items-baseline justify-between gap-3">
                                    <span className="text-sm font-medium leading-snug">{m.title}</span>
                                    <span className="shrink-0 font-mono text-xs tabular-nums text-zinc-500">{fmt(m.start)}</span>
                                  </span>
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

            {showAsk && mode === "quiz" && quizLoading && (<div className="flex items-center justify-center gap-2 py-4 text-sm text-zinc-600 dark:text-zinc-400" role="status"><Spinner /><span>Preparando preguntas...</span></div>)}
            {showAsk && mode === "quiz" && quizError && !quizLoading && (<p className="text-center text-sm text-red-600 dark:text-red-400">{quizError}</p>)}
            {showAsk && mode === "quiz" && currentQ && !quizFinished && (
              <section className="space-y-5 rounded-3xl bg-zinc-50 p-5 dark:bg-zinc-900/60 sm:p-6" aria-live="polite">
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-zinc-500">
                    <span>Pregunta {qIndex + 1} de {quiz.length}</span>
                    <button onClick={exitQuiz} className={linkBtn}>Salir</button>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                    <div className="h-full rounded-full bg-violet-600 transition-all duration-300" style={{ width: `${(qIndex / quiz.length) * 100}%` }} />
                  </div>
                </div>
                <p className="text-base font-medium leading-snug">{currentQ.question}</p>
                <div className="space-y-2" role="radiogroup" aria-label="Opciones">
                  {currentQ.options.map((opt, i) => (
                    <button key={i} onClick={() => pickAnswer(i)} disabled={picked !== null} role="radio" aria-checked={picked === i} className={`flex w-full items-start gap-3 rounded-2xl border p-3.5 text-left text-sm leading-snug transition ${focusRing} ${optionClass(i)}`}>
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-xs font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                        {picked !== null && i === currentQ.correct ? <CheckIcon /> : picked === i ? <CrossIcon /> : LETTERS[i]}
                      </span>
                      <span className="min-w-0 flex-1 pt-0.5">{opt}</span>
                    </button>
                  ))}
                </div>
                {picked !== null && (
                  <div className="space-y-3 rounded-2xl bg-white p-4 shadow-sm dark:bg-zinc-950" aria-live="polite">
                    <p className={`text-sm font-semibold ${picked === currentQ.correct ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}>
                      {picked === currentQ.correct ? "¡Correcto!" : `Incorrecto. La respuesta era ${LETTERS[currentQ.correct]}.`}
                    </p>
                    {currentQ.explanation && <p className="text-[13px] leading-relaxed text-zinc-600 dark:text-zinc-400">{currentQ.explanation}</p>}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      {currentQ.ref && <span className="text-xs text-zinc-500">Fuente: {currentQ.ref}</span>}
                      {currentQ.at !== null && audioUrl && (
                        <button onClick={() => (activeId === -1 ? stopPlayback() : playSource(currentQ.at as number))} className={`${linkBtn} flex items-center gap-1.5 font-medium !text-violet-700 dark:!text-violet-300`}>
                          {activeId === -1 ? <PauseIcon size={14} /> : <PlayIcon size={14} />} {activeId === -1 ? "Detener" : `Escuchar (${fmt(currentQ.at)})`}
                        </button>
                      )}
                    </div>
                    <button onClick={nextQuestion} className={primaryBtn}>{qIndex + 1 === quiz.length ? "Ver resultado" : "Siguiente"}</button>
                  </div>
                )}
              </section>
            )}
            {showAsk && mode === "quiz" && quizFinished && (
              <section className="space-y-5 rounded-3xl bg-zinc-50 p-5 dark:bg-zinc-900/60 sm:p-6" aria-live="polite">
                <div className="space-y-1 text-center">
                  <p className="text-4xl font-light tabular-nums">{score}<span className="text-xl text-zinc-400"> / {quiz.length}</span></p>
                  <p className="text-sm text-zinc-500">{score === quiz.length ? "¡Perfecto!" : score >= quiz.length * 0.7 ? "Muy bien. Repasa los fallos." : "Vale la pena repasar el material."}</p>
                </div>
                {score < quiz.length && (
                  <div className="max-h-72 space-y-2 overflow-y-auto overscroll-contain pr-1">
                    {quiz.map((q, i) => answers[i] !== q.correct ? (
                      <div key={i} className="space-y-1 rounded-2xl bg-white p-3.5 text-sm shadow-sm dark:bg-zinc-950">
                        <p className="font-medium leading-snug">{q.question}</p>
                        <p className="text-[13px] text-emerald-700 dark:text-emerald-300">Correcta: {q.options[q.correct]}</p>
                        {answers[i] !== null && answers[i] !== undefined && (<p className="text-[13px] text-red-700 dark:text-red-300">Tu respuesta: {q.options[answers[i] as number]}</p>)}
                        {q.ref && <p className="text-xs text-zinc-500">Fuente: {q.ref}</p>}
                      </div>
                    ) : null)}
                  </div>
                )}
                <div className="grid gap-2 sm:grid-cols-3">
                  <button 
                    onClick={() => {
                      const title = prompt("Título para este resumen:", "Resumen del Quiz");
                      if (title) {
                        const summary = `Puntuación: ${score}/${quiz.length}.\nFallos:\n` + quiz.filter((q, i) => answers[i] !== q.correct).map(q => `- ${q.question}`).join("\n");
                        addToHistory("qa", title, summary);
                      }
                    }} 
                    className={`${primaryBtn} !bg-white !text-violet-700 ring-1 ring-violet-300 hover:!bg-violet-50 dark:!bg-zinc-950 dark:!text-violet-300 dark:ring-violet-800 dark:hover:!bg-violet-950/30`}
                  >
                    💾 Guardar en Historial
                  </button>
                  <button onClick={retryQuiz} className={primaryBtn}>Repetir</button>
                  <button onClick={exitQuiz} className={primaryBtn}>Nuevo quiz</button>
                </div>
              </section>
            )}

            <section className="rounded-3xl border border-zinc-200 bg-zinc-50 p-5 dark:border-zinc-800 dark:bg-zinc-900/60 sm:p-6">
              <details className="group" open={sessionHistory.length > 0}>
                <summary className="flex min-h-[3rem] cursor-pointer list-none items-center justify-between text-sm font-medium text-zinc-600 transition hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 [&::-webkit-details-marker]:hidden">
                  <span>
                    Historial de la Sesión
                    {sessionHistory.length > 0 && (
                      <span className="ml-2 rounded-full bg-violet-100 px-2 py-0.5 text-xs font-medium text-violet-700 dark:bg-violet-950 dark:text-violet-300">
                        {sessionHistory.length}
                      </span>
                    )}
                  </span>
                  <ChevronIcon />
                </summary>
                <div className="space-y-3 pb-1 pt-3">
                  {sessionHistory.length === 0 ? (
                    <p className="text-sm text-zinc-500">Aún no hay notas o tareas guardadas para esta sesión.</p>
                  ) : (
                    <ul className="space-y-3">
                      {sessionHistory.map((item) => (
                        <li key={item.id} className="rounded-xl bg-white p-3 shadow-sm dark:bg-zinc-900">
                          <div className="flex items-center justify-between">
                            <span className={`text-xs font-bold uppercase tracking-wider ${item.type === "task" ? "text-amber-600 dark:text-amber-400" : "text-violet-600 dark:text-violet-400"}`}>
                              {item.type === "task" ? "Tarea" : "Pregunta/Respuesta"}
                            </span>
                            <span className="text-xs text-zinc-400">{new Date(item.timestamp).toLocaleString("es-CO")}</span>
                          </div>
                          <h4 className="mt-1 font-medium text-zinc-800 dark:text-zinc-200">{item.title}</h4>
                          <p className="mt-1 text-sm whitespace-pre-wrap text-zinc-600 dark:text-zinc-400">{item.content}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </details>
            </section>

            <section className="rounded-3xl border border-zinc-200 bg-zinc-50 p-5 dark:border-zinc-800 dark:bg-zinc-900/60 sm:p-6">
              <details className="group" open>
                <summary className="flex min-h-[3rem] cursor-pointer list-none items-center justify-between text-sm font-medium text-zinc-600 transition hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 [&::-webkit-details-marker]:hidden">
                  <span>Archivos de apoyo (PDF, Audio, Video, MIDI) {attachments.length > 0 && (<span className="ml-2 rounded-full bg-violet-100 px-2 py-0.5 text-xs font-medium text-violet-700 dark:bg-violet-950 dark:text-violet-300">{attachments.length}</span>)}</span>
                  <ChevronIcon />
                </summary>
                <div className="space-y-3 pb-1 pt-3">
                  <input type="file" accept=".pdf, audio/*, video/*, .mid, .midi" multiple ref={supportingFilesRef} onChange={handleSupportingFilesChange} disabled={readingFiles} hidden />
                  <button onClick={() => supportingFilesRef.current?.click()} disabled={readingFiles} className={`flex w-full flex-col items-center gap-1 rounded-2xl border border-dashed border-zinc-300 px-4 py-5 text-sm text-zinc-600 transition hover:border-violet-400 hover:bg-violet-50/50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-400 dark:hover:border-violet-700 dark:hover:bg-violet-950/20 ${focusRing}`}>
                    <span className="inline-flex items-center gap-2 font-medium"><UploadIcon /> Añadir archivos de apoyo</span>
                    <span className="text-xs text-zinc-400">PDFs (se extrae texto), Audios, Videos y MIDI. Haz clic en el ícono para previsualizar.</span>
                  </button>
                  {readingFiles && (<div className="flex items-center gap-2 text-sm text-zinc-500"><Spinner /><span>Procesando archivos...</span></div>)}
                  {attachments.length > 0 && (
                    <ul className="space-y-2">
                      {attachments.map((att) => {
                        const isExpanded = expandedAttachmentId === att.id;
                        return (
                          <li key={att.id} className="rounded-xl bg-white shadow-sm dark:bg-zinc-900">
                            <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                              <div className="flex min-w-0 flex-1 items-center gap-3">
                                <button
                                  onClick={() => setExpandedAttachmentId(isExpanded ? null : att.id)}
                                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-100 transition hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700"
                                  aria-label={isExpanded ? "Ocultar vista previa" : "Ver vista previa"}
                                  title={isExpanded ? "Ocultar vista previa" : "Ver vista previa"}
                                >
                                  <FileIcon type={att.type} />
                                </button>
                                <div className="min-w-0 flex-1">
                                  <span className="block truncate text-sm text-zinc-700 dark:text-zinc-300">
                                    {att.name}
                                  </span>
                                  <span className="text-xs text-zinc-400">
                                    {(att.size / 1024 / 1024).toFixed(1)} MB
                                    {att.type === "pdf" && att.pages && ` · ${att.pages} pág.`}
                                    {att.url && !att.localUrl && (
                                      <a
                                        href={att.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="ml-2 text-violet-600 hover:underline dark:text-violet-400"
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        Descargar
                                      </a>
                                    )}
                                  </span>
                                </div>
                              </div>
                              <button
                                onClick={() => removeAttachment(att.id)}
                                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-zinc-400 transition hover:text-red-500 ${focusRing}`}
                                aria-label={`Quitar ${att.name}`}
                              >
                                ✕
                              </button>
                            </div>
                            {isExpanded && (
                              <div className="border-t border-zinc-200 p-3 dark:border-zinc-800">
                                <AttachmentPreview attachment={att} />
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
          </div>
        </div>
      </main>
    </div>
  );
}