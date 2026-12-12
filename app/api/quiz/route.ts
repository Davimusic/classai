import { NextRequest, NextResponse } from "next/server";

// En Vercel Hobby el límite real es 60 s aunque declares más.
// Define FUNCTION_LIMIT_SECONDS en tu entorno según tu plan (60 Hobby, 300 Pro).
export const maxDuration = 300;

// ═══════════════════════════════════════════════════════════════════════════
// CONFIG
// ═══════════════════════════════════════════════════════════════════════════
const RETRYABLE = [429, 500, 502, 503, 504];
const MODELS = [
  process.env.GEMINI_MODEL || "gemini-1.5-flash",
  process.env.GEMINI_FALLBACK_MODEL || "gemini-1.5-flash-8b",
];
const MAX_CHUNKS_PER_CALL = 120;
const CHUNK_SIZE = 450; // fragmentos más cortos = más material citable
const MAX_PER_CHUNK = 2; // hasta 2 preguntas por fragmento (sobre datos distintos)
const MAX_QUESTIONS = 20; // ✅ CAMBIO: Ahora siempre se generan 20 preguntas
const VERSION = "quiz-v11";

const MAX_BACKOFF_MS = 20_000;
const MIN_CALL_GAP_MS = Number(process.env.GEMINI_MIN_GAP_MS || 3_000);
const MAX_CALL_ATTEMPTS = 3;
const HARD_LIMIT_MS = Number(process.env.FUNCTION_LIMIT_SECONDS || 60) * 1000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Cola serializada: una llamada a la vez, con separación mínima.
let callChain: Promise<unknown> = Promise.resolve();
let lastCallAt = 0;
function throttle(): Promise<void> {
  const p = callChain.then(async () => {
    const wait = Math.max(0, lastCallAt + MIN_CALL_GAP_MS - Date.now());
    if (wait > 0) await sleep(wait);
    lastCallAt = Date.now();
  });
  callChain = p.catch(() => {});
  return p;
}

// ═══════════════════════════════════════════════════════════════════════════
// TIPOS
// ═══════════════════════════════════════════════════════════════════════════
type Seg = { start: number; end: number; text: string };
type Opt = { text: string; ok: boolean };
type Kind = "pdf" | "audio" | "video" | "att_audio" | "class";

// ✅ AÑADIDO: firstSegIdx y lastSegIdx para reproducir el fragmento completo
type Chunk = {
  id: string;
  srcId: string;
  sourceType: Kind;
  fileName: string;
  at: number | null;
  page: number | null;
  firstSegIdx: number | null;
  lastSegIdx: number | null;
  text: string;
};

export type QuizQuestion = {
  question: string;
  options: string[];
  correct: number;
  explanation: string;
  at: number | null;
  source: {
    kind: Kind;
    fileName: string;
    at: number | null;
    page: number | null;
    quote: string;
    chunkId: string;
    firstSegIdx?: number | null; // ✅ AÑADIDO: para saber dónde empezar
    lastSegIdx?: number | null;  // ✅ AÑADIDO: para saber dónde detenerse
    block?: number;
    blockLabel?: string;
  };
};

type Src = {
  id: string;
  label: string;
  type: "pdf" | "audio" | "video" | "class";
  doc?: { name: string; text: string };
  sup?: { name: string; type: "audio" | "video"; transcription?: string; segments?: Seg[] };
};

type SrcScope = {
  id: string;
  pageFrom: number | null;
  pageTo: number | null;
  minFrom: number | null;
  minTo: number | null;
  priority: number;
};

type Block = { sourceIds: string[]; count: number | null; topic: string | null };

type Scope = {
  restricted: boolean;
  sources: SrcScope[];
  plan: Block[];
  style: string | null;
  sectionQuery: string | null;
  topic: string;
};

class UserError extends Error {
  status: number;
  extra: Record<string, unknown>;
  constructor(message: string, status = 422, extra: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// UTILIDADES
// ═══════════════════════════════════════════════════════════════════════════
const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9ñ ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function sampleEvenly<T>(arr: T[], max: number): T[] {
  if (arr.length <= max) return arr;
  const out: T[] = [];
  for (let i = 0; i < max; i++) out.push(arr[Math.floor((i * arr.length) / max)]);
  return out;
}

function cleanText(text: string): string {
  return text
    .replace(/\[\[?C\d+\]?\]/g, "")
    .replace(/\[(PDF|AUDIO|VIDEO|ATT_AUDIO|MIDI):[^\]]*\]/gi, "")
    .replace(/\bFuente\s*:?\s*["“”]*\s*["“”]*/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function tokens(s: string): Set<string> {
  return new Set(norm(s).split(" ").filter((w) => w.length > 3));
}
function similar(a: string, b: string, threshold = 0.75): boolean {
  const A = tokens(a);
  const B = tokens(b);
  if (!A.size || !B.size) return false;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / (A.size + B.size - inter) > threshold;
}

// La cita del modelo ya no tiene que ser literal: basta que ≥85 % de sus palabras estén en el fragmento.
function quoteMatches(quote: string, chunkText: string): boolean {
  const q = norm(quote).split(" ").filter(Boolean);
  if (q.length < 5) return false;
  const c = new Set(norm(chunkText).split(" "));
  return q.filter((w) => c.has(w)).length / q.length >= 0.85;
}

const SOURCE_WORDS =
  /\b(audio|audios|video|videos|pdf|pdfs|clase|clases|archivo|archivos|fuente|fuentes|libro|libros|documento|documentos|grabacion|transcripcion|apoyo|principal|primeras?|primeros?|siguientes?|preguntas?|enfocadas?|enfocados?|solo|solamente|usa|usar|el|la|los|las|de|del|y|e|en|con|que|se|a)\b/gi;
function cleanTopic(t: string | null | undefined): string {
  const raw = (t || "").trim();
  if (!raw) return "";
  const rest = norm(raw).replace(SOURCE_WORDS, " ").replace(/\s+/g, " ").trim();
  return rest.length < 4 ? "" : raw;
}

function hardSplit(s: string, max: number): string[] {
  if (s.length <= max) return [s];
  const out: string[] = [];
  let cur = "";
  for (const w of s.split(/\s+/)) {
    if (cur && (cur + " " + w).length > max) {
      out.push(cur);
      cur = w;
    } else {
      cur = cur ? cur + " " + w : w;
    }
  }
  if (cur) out.push(cur);
  return out;
}

function splitFragments(text: string, maxSize = CHUNK_SIZE): string[] {
  const pieces = text
    .split(/\n+/)
    .flatMap((line) => line.trim().split(/(?<=[.!?;:])\s+(?=[A-ZÁÉÍÓÚÑ¿¡"“(\d])/))
    .map((s) => s.trim())
    .filter(Boolean)
    .flatMap((s) => hardSplit(s, maxSize));

  const out: string[] = [];
  let cur = "";
  for (const p of pieces) {
    if (cur && (cur + " " + p).length > maxSize) {
      out.push(cur);
      cur = p;
    } else {
      cur = cur ? cur + " " + p : p;
    }
  }
  if (cur.trim().length > 50) out.push(cur.trim());
  return out;
}

// ✅ ACTUALIZADO: Ahora rastrea tanto el primer como el último segmento del bloque fusionado
function mergeSegments(segs: Seg[], max = CHUNK_SIZE): { at: number; text: string; firstSegIdx: number; lastSegIdx: number }[] {
  const out: { at: number; text: string; firstSegIdx: number; lastSegIdx: number }[] = [];
  let cur = { at: 0, text: "", firstSegIdx: 0, lastSegIdx: 0 };
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const t = String(s.text ?? "").trim();
    if (!t) continue;
    if (!cur.text) {
      cur.at = Math.floor(Number(s.start) || 0);
      cur.firstSegIdx = i;
    }
    cur.lastSegIdx = i; // Siempre actualizamos al índice actual
    if (cur.text && (cur.text + " " + t).length > max) {
      out.push(cur);
      cur = { at: Math.floor(Number(s.start) || 0), text: t, firstSegIdx: i, lastSegIdx: i };
    } else {
      cur.text = (cur.text + " " + t).trim();
    }
  }
  if (cur.text) out.push(cur);
  return out;
}

function parsePages(text: string): { hasMarkers: boolean; pages: { page: number; text: string }[] } {
  const parts = text.split(/\[Página\s+(\d+)\]/g);
  if (parts.length <= 1) return { hasMarkers: false, pages: [{ page: 0, text: text.trim() }] };
  const pages: { page: number; text: string }[] = [];
  for (let i = 1; i < parts.length; i += 2) {
    const page = parseInt(parts[i], 10);
    const t = (parts[i + 1] || "").trim();
    if (t) pages.push({ page, text: t });
  }
  return { hasMarkers: true, pages };
}

// ═══════════════════════════════════════════════════════════════════════════
// LLAMADA A GEMINI (cola, respeta retryDelay, reintenta en ambos modelos)
// ═══════════════════════════════════════════════════════════════════════════
async function callGemini(
  apiKey: string,
  body: Record<string, unknown>,
  attempts = MAX_CALL_ATTEMPTS
): Promise<{ data?: any; model?: string; error?: string }> {
  let lastError = "El servicio de IA no respondió.";
  for (const model of MODELS) {
    for (let a = 0; a < attempts; a++) {
      const payload = model.includes("2.5")
        ? { ...body, generationConfig: { ...(body.generationConfig as object), thinkingConfig: { thinkingBudget: 0 } } }
        : body;

      await throttle();
      let res: Response;
      try {
        res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          body: JSON.stringify(payload),
        });
      } catch {
        lastError = "Error de red con el servicio de IA.";
        await sleep(Math.pow(2, a) * 1500);
        continue;
      }

      if (res.ok) {
        const json = await res.json();
        const block = json?.promptFeedback?.blockReason;
        if (block) {
          lastError = `Contenido bloqueado por seguridad (${block}).`;
          break;
        }
        const cand = json?.candidates?.[0];
        const finish = cand?.finishReason;
        const raw = (cand?.content?.parts ?? [])
          .map((p: any) => p.text || "")
          .join("")
          .replace(/```json|```/g, "")
          .trim();
        try {
          return { data: JSON.parse(raw), model };
        } catch {
          lastError =
            finish === "MAX_TOKENS"
              ? `Respuesta cortada por límite de tokens (${model}).`
              : `La IA devolvió un JSON inválido (${finish || "sin finishReason"}).`;
          continue;
        }
      }

      let retryMs: number | null = null;
      try {
        const errJson: any = await res.json().catch(() => ({}));
        lastError = `${model}: ${errJson?.error?.message || res.status}`;
        const details = errJson?.error?.details ?? [];
        const ri = details.find((d: any) => String(d?.["@type"] || "").includes("RetryInfo"));
        const m = String(ri?.retryDelay || "").match(/(\d+(?:\.\d+)?)s/);
        if (m) retryMs = Math.min(Math.round(parseFloat(m[1]) * 1000 * 1.15), MAX_BACKOFF_MS);
      } catch {
        lastError = `${model}: HTTP ${res.status}`;
      }
      console.error("Gemini error:", lastError);
      if (!RETRYABLE.includes(res.status)) break;
      await sleep((retryMs ?? Math.pow(2, a) * 1500) + Math.floor(Math.random() * 800));
    }
  }
  return { error: lastError };
}

// ═══════════════════════════════════════════════════════════════════════════
// 1. INTÉRPRETE DE ALCANCE
// ═══════════════════════════════════════════════════════════════════════════
function allocateCounts(blocks: Block[], target: number): number[] {
  const counts = blocks.map((b) => (b.count && b.count > 0 ? b.count : 0));
  const sumExplicit = counts.reduce((a, b) => a + b, 0);
  const free = counts.map((c, i) => (c === 0 ? i : -1)).filter((i) => i >= 0);
  if (free.length > 0) {
    const remaining = Math.max(free.length, target - sumExplicit);
    const base = Math.floor(remaining / free.length);
    let extra = remaining - base * free.length;
    for (const i of free) counts[i] = base + (extra-- > 0 ? 1 : 0);
  }
  let total = counts.reduce((a, b) => a + b, 0);
  for (let i = counts.length - 1; i >= 0 && total > MAX_QUESTIONS; i--) {
    const cut = Math.min(counts[i], total - MAX_QUESTIONS);
    counts[i] -= cut;
    total -= cut;
  }
  return counts;
}

function looksRestrictive(focus: string, sources: Src[]): boolean {
  const n = norm(focus);
  if (
    /\b(solo|solamente|unicamente|exclusivamente|sin|excepto|menos|pdf|pdfs|libro|libros|documento|documentos|archivo|archivos|audio|audios|video|videos|clase|grabacion|transcripcion|pagina|paginas|pag|pags|capitulo|capitulos|seccion|secciones|parte|minuto|minutos|min|prioriza|prioridad|primero|luego|despues|apoyo|usa|usar|utiliza|entre|desde|hasta|primeras|primeros|siguientes|ultimas|ultimos|alterna|intercala|enfoca|enfocadas|enfocado)\b/.test(n)
  )
    return true;
  return sources.some((s) =>
    norm(s.label.replace(/\.[^/.]+$/, ""))
      .split(" ")
      .some((w) => w.length > 3 && n.includes(w))
  );
}

async function resolveScope(focus: string, sources: Src[], apiKey: string): Promise<Scope> {
  const all: Scope = {
    restricted: false,
    sources: sources.map((s) => ({ id: s.id, pageFrom: null, pageTo: null, minFrom: null, minTo: null, priority: 1 })),
    plan: [],
    style: null,
    sectionQuery: null,
    topic: cleanTopic(focus),
  };
  if (!focus) return { ...all, topic: "" };

  const typeLabel = (s: Src) =>
    s.type === "class" ? "AUDIO PRINCIPAL de la sesión" : s.type === "pdf" ? "pdf" : s.type === "video" ? "video" : "audio adjunto";
  const list = sources.map((s) => `${s.id} | ${typeLabel(s)} | ${s.label}`).join("\n");
  const prompt = `Instrucción del usuario: "${focus}"

Fuentes disponibles (id | tipo | nombre):
${list}

Interpreta la instrucción. Reglas:
- "restricted" = true si el usuario limita fuentes, páginas, minutos o una sección ("solo", "únicamente", "usa los dos PDFs", "sin el audio", "entre la página 20 y 40", etc.).
- "sources": SOLO si restricted=true, lista las fuentes permitidas usando los IDs EXACTOS de la lista. "el único video" o "el único audio" se resuelve por el tipo. La clase principal es la fuente con id "class".
  Si dio páginas: pageFrom/pageTo (de PDF). Si dio minutos: minuteFrom/minuteTo (de audio o video).
- "priority" (por fuente): 1 es la más importante, 2 la siguiente, etc. Solo si el usuario ordenó o priorizó. Si no ordenó, pon 1 a todas.
- "plan": si el usuario pidió un ORDEN o REPARTO de las preguntas por fuente ("las primeras 5 del audio, las siguientes 5 del video, las siguientes 5 del audio"), devuelve UN TRAMO por cada parte, EN EL ORDEN pedido. Cada tramo: sourceIds (IDs exactos), count (cuántas preguntas; null si no lo dijo) y topic (tema solo de ese tramo; null si no hay). El mismo ID puede repetirse en tramos distintos. Si no pidió orden ni reparto, plan = [].
- "style": cualquier petición sobre CÓMO deben ser las preguntas (dificultad, nivel, más conceptuales…) que no sea fuente, página ni orden. Si no hay, null.
- Cuando el usuario dice "el audio" sin más, se refiere al AUDIO PRINCIPAL de la sesión (id "class"). "el video" es el video disponible. Un audio adjunto solo si lo nombra.
- "sectionQuery": si pide una parte por CONTENIDO (un capítulo, un autor, un argumento) y no por número de página, descríbela en una frase. Si no, null.
- "topic": SOLO un tema de contenido (p. ej. "cadencias"). NUNCA pongas nombres de fuentes ("audio", "video", "pdf", "clase") ni instrucciones de orden. Si no hay tema de contenido, deja "".
- Si la instrucción de fuentes es tan ambigua que no puedes elegir con seguridad, needsClarification=true y escribe en "clarification" una pregunta corta.`;

  const r = await callGemini(apiKey, {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0,
      maxOutputTokens: 2048,
      responseMimeType: "application/json",
      responseSchema: {
        type: "object",
        properties: {
          restricted: { type: "boolean" },
          needsClarification: { type: "boolean" },
          clarification: { type: "string", nullable: true },
          sources: {
            type: "array",
            items: {
              type: "object",
              properties: {
                id: { type: "string" },
                pageFrom: { type: "integer", nullable: true },
                pageTo: { type: "integer", nullable: true },
                minuteFrom: { type: "number", nullable: true },
                minuteTo: { type: "number", nullable: true },
                priority: { type: "integer", nullable: true },
              },
              required: ["id"],
            },
          },
          plan: {
            type: "array",
            items: {
              type: "object",
              properties: {
                sourceIds: { type: "array", items: { type: "string" } },
                count: { type: "integer", nullable: true },
                topic: { type: "string", nullable: true },
              },
              required: ["sourceIds"],
            },
          },
          style: { type: "string", nullable: true },
          sectionQuery: { type: "string", nullable: true },
          topic: { type: "string" },
        },
        required: ["restricted", "needsClarification", "sources", "topic"],
      },
    },
  });

  if (!r.data) {
    if (!looksRestrictive(focus, sources)) return { ...all, topic: cleanTopic(focus) };
    throw new UserError(
      `No pude interpretar tu instrucción de fuentes. Inténtalo de nuevo. (Detalle: ${r.error})`,
      503,
      { detail: r.error }
    );
  }

  const d = r.data;
  const available = sources.map((s) => `${s.label} (${s.type})`).join(", ");

  if (d.needsClarification) {
    throw new UserError(d.clarification || `No tengo claro qué fuente quieres. Disponibles: ${available}`, 422, {
      needsClarification: true,
      availableSources: sources.map((s) => ({ label: s.label, type: s.type })),
    });
  }

  const sectionQuery = d.sectionQuery ? String(d.sectionQuery).trim() || null : null;
  const topic = cleanTopic(String(d.topic || ""));

  const valid = new Set(sources.map((s) => s.id));
  const style = d.style ? String(d.style).trim() || null : null;
  const rawPlan: any[] = Array.isArray(d.plan) ? d.plan : [];
  const plan: Block[] = rawPlan
    .map((b: any) => ({
      sourceIds: (Array.isArray(b.sourceIds) ? b.sourceIds : []).map(String).filter((id: string) => valid.has(id)),
      count: Number.isInteger(b.count) && b.count > 0 ? (b.count as number) : null,
      topic: cleanTopic(b.topic ? String(b.topic) : "") || null,
    }))
    .filter((b) => b.sourceIds.length > 0);

  if (rawPlan.length > 0 && plan.length === 0) {
    throw new UserError(`No tengo claro de qué fuentes quieres cada grupo de preguntas. Disponibles: ${available}`, 422, {
      needsClarification: true,
      availableSources: sources.map((s) => ({ label: s.label, type: s.type })),
    });
  }

  if (!d.restricted && plan.length === 0) return { ...all, sectionQuery, topic, style };

  const chosen: SrcScope[] = (d.sources ?? [])
    .filter((s: any) => valid.has(String(s.id)))
    .map((s: any) => ({
      id: String(s.id),
      pageFrom: Number.isInteger(s.pageFrom) ? s.pageFrom : null,
      pageTo: Number.isInteger(s.pageTo) ? s.pageTo : null,
      minFrom: Number.isFinite(s.minuteFrom) ? s.minuteFrom : null,
      minTo: Number.isFinite(s.minuteTo) ? s.minuteTo : null,
      priority: Number.isInteger(s.priority) && s.priority >= 1 ? s.priority : 1,
    }));

  if (plan.length > 0) {
    const inPlan = new Set(plan.flatMap((b) => b.sourceIds));
    for (let i = chosen.length - 1; i >= 0; i--) if (!inPlan.has(chosen[i].id)) chosen.splice(i, 1);
    for (const id of inPlan) {
      if (!chosen.some((c) => c.id === id)) chosen.push({ id, pageFrom: null, pageTo: null, minFrom: null, minTo: null, priority: 1 });
    }
  }

  if (chosen.length === 0) {
    throw new UserError(`No tengo claro qué fuente quieres usar. Disponibles: ${available}`, 422, {
      needsClarification: true,
      availableSources: sources.map((s) => ({ label: s.label, type: s.type })),
    });
  }

  return { restricted: true, sources: chosen, plan, style, sectionQuery, topic };
}

// ═══════════════════════════════════════════════════════════════════════════
// 2. LOCALIZADOR DE SECCIÓN
// ═══════════════════════════════════════════════════════════════════════════
async function locateSection(
  sectionQuery: string,
  pages: { page: number; text: string }[],
  apiKey: string
): Promise<{ from: number; to: number } | null> {
  if (pages.length === 0) return null;
  const snippet = pages.length > 500 ? 140 : 260;
  const outline = pages.map((p) => `p${p.page}: ${p.text.slice(0, snippet).replace(/\s+/g, " ")}`).join("\n");

  const r = await callGemini(apiKey, {
    contents: [
      {
        parts: [
          {
            text: `Debes ubicar en qué rango de páginas está esta sección: "${sectionQuery}".
Abajo hay un índice con el inicio de cada página. Devuelve pageFrom y pageTo (números de página del índice).
"evidence" debe ser una frase COPIADA TEXTUALMENTE (mínimo 8 palabras) de una página dentro de ese rango, que confirme la sección.
Si no puedes ubicarla con seguridad, found=false.

ÍNDICE:
${outline}`,
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0,
      maxOutputTokens: 1024,
      responseMimeType: "application/json",
      responseSchema: {
        type: "object",
        properties: {
          found: { type: "boolean" },
          pageFrom: { type: "integer", nullable: true },
          pageTo: { type: "integer", nullable: true },
          evidence: { type: "string", nullable: true },
        },
        required: ["found"],
        propertyOrdering: ["found", "pageFrom", "pageTo", "evidence"],
      },
    },
  });

  const d = r.data;
  if (!d?.found || !Number.isInteger(d.pageFrom) || !Number.isInteger(d.pageTo)) return null;
  const from = Math.min(d.pageFrom, d.pageTo);
  const to = Math.max(d.pageFrom, d.pageTo);
  const inRange = pages.filter((p) => p.page >= from && p.page <= to);
  if (inRange.length === 0) return null;

  const ev = norm(String(d.evidence || ""));
  if (ev.length < 25) return null;
  if (!inRange.some((p) => norm(p.text).includes(ev))) return null;
  return { from, to };
}

// ═══════════════════════════════════════════════════════════════════════════
// 3. GENERACIÓN + VERIFICACIÓN
// ═══════════════════════════════════════════════════════════════════════════
type Discards = Record<string, number>;

async function verifyBatch(
  apiKey: string,
  items: { i: number; fragment: string; question: string; correct: string; others: string[] }[],
  topic: string
): Promise<Map<number, boolean> | null> {
  if (items.length === 0) return new Map();
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await callGemini(apiKey, {
      systemInstruction: {
        parts: [
          {
            text: `Eres un verificador. Para cada ítem decides SOLO con el texto del fragmento, sin conocimiento externo.
- supported: la respuesta correcta se deduce del fragmento.
- distractorsWrong: ninguna de las otras opciones es también correcta según el fragmento.
- onTopic: ${topic ? `la pregunta trata del tema "${topic}"` : "siempre true"}.
Ante la duda razonable sobre supported o distractorsWrong, false.`,
          },
        ],
      },
      contents: [{ parts: [{ text: JSON.stringify(items) }] }],
      generationConfig: {
        temperature: 0,
        maxOutputTokens: 4096,
        responseMimeType: "application/json",
        responseSchema: {
          type: "object",
          properties: {
            results: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  i: { type: "integer" },
                  supported: { type: "boolean" },
                  distractorsWrong: { type: "boolean" },
                  onTopic: { type: "boolean" },
                },
                required: ["i", "supported", "distractorsWrong", "onTopic"],
              },
            },
          },
          required: ["results"],
        },
      },
    });
    if (r.data) {
      const out = new Map<number, boolean>();
      for (const x of r.data.results ?? []) {
        out.set(Number(x.i), !!x.supported && !!x.distractorsWrong && !!x.onTopic);
      }
      return out;
    }
  }
  return null;
}

async function generateFrom(opts: {
  apiKey: string;
  chunks: Chunk[];
  need: number;
  topic: string;
  sectionQuery: string | null;
  temperature: number;
  used: Map<string, number>;
  existing: QuizQuestion[];
  discards: Discards;
  errors: string[];
  style?: string | null;
  dupThreshold?: number;
  blockIndex?: number;
  blockLabel?: string;
}): Promise<QuizQuestion[]> {
  const { apiKey, chunks, need, topic, sectionQuery, temperature, used, existing, discards, errors, style } = opts;
  const dupThreshold = opts.dupThreshold ?? 0.75;
  const bump = (k: string) => (discards[k] = (discards[k] || 0) + 1);

  const available = chunks.filter((c) => (used.get(c.id) ?? 0) < MAX_PER_CHUNK);
  if (available.length === 0 || need <= 0) return [];

  const visible = sampleEvenly(available, MAX_CHUNKS_PER_CALL);
  const byId = new Map(visible.map((c) => [c.id, c]));
  const material = visible.map((c) => `[[${c.id}]] ${c.text}`).join("\n\n");
  const requestCount = Math.min(28, Math.ceil(need * 1.8) + 4);

  const r = await callGemini(apiKey, {
    systemInstruction: {
      parts: [
        {
          text: `Eres un examinador académico riguroso. Generas preguntas de opción múltiple usando EXCLUSIVAMENTE el material entregado. Prohibido usar conocimiento externo.
REGLAS:
1. Cada pregunta se apoya en UN solo fragmento [[Cn]]. Devuelve su id en chunkId.
2. "quote" es una copia fiel (mínimo 8 palabras) tomada de ese fragmento. Se escribe ANTES de la pregunta.
3. La respuesta correcta debe deducirse del fragmento. Los distractores deben ser plausibles pero incorrectos según el fragmento.
4. 4 opciones, frases completas. Prohibido "A/B/C/D", "todas las anteriores", "ninguna de las anteriores".
5. "explanation": una o dos frases naturales. Nunca incluyas códigos [[C..]], "Fuente:" ni referencias.
6. Máximo ${MAX_PER_CHUNK} preguntas por fragmento, y si usas el mismo fragmento dos veces, sobre datos distintos.
7. ${topic ? `Solo preguntas sobre: "${topic}". Si un fragmento no trata de eso, ignóralo.` : "Cubre los conceptos más importantes."}
${sectionQuery ? `8. Enfócate en la sección: "${sectionQuery}".` : ""}
${style ? `9. Estilo pedido por el usuario para las preguntas (sin salirte del material): "${style}".` : ""}
10. Intenta devolver ${requestCount} preguntas. Si el material de verdad no alcanza, devuelve menos, sin inventar.`,
        },
      ],
    },
    contents: [{ parts: [{ text: `MATERIAL:\n${material}\n\n---\nGenera hasta ${requestCount} preguntas.` }] }],
    generationConfig: {
      temperature,
      maxOutputTokens: 20000, // ✅ Aumentado para soportar 20+ preguntas
      responseMimeType: "application/json",
      responseSchema: {
        type: "object",
        properties: {
          questions: {
            type: "array",
            items: {
              type: "object",
              properties: {
                chunkId: { type: "string" },
                quote: { type: "string" },
                question: { type: "string" },
                options: { type: "array", items: { type: "string" } },
                correct: { type: "integer" },
                explanation: { type: "string" },
              },
              required: ["chunkId", "quote", "question", "options", "correct", "explanation"],
              propertyOrdering: ["chunkId", "quote", "question", "options", "correct", "explanation"],
            },
          },
        },
        required: ["questions"],
      },
    },
  });

  if (!r.data) {
    bump("llamadaFallida");
    if (r.error && !errors.includes(r.error)) errors.push(r.error);
    return [];
  }

  type Cand = { chunk: Chunk; question: string; options: string[]; correct: number; explanation: string };
  const cands: Cand[] = [];
  const batchCount = new Map<string, number>();

  for (const q of r.data.questions ?? []) {
    const chunk = byId.get(String(q.chunkId));
    if (!chunk) { bump("chunkInexistente"); continue; }
    if ((used.get(chunk.id) ?? 0) + (batchCount.get(chunk.id) ?? 0) >= MAX_PER_CHUNK) { bump("chunkRepetido"); continue; }

    if (!quoteMatches(String(q.quote || ""), chunk.text)) { bump("citaNoTextual"); continue; }

    const options: string[] = Array.isArray(q.options) ? q.options.map((o: any) => String(o).trim()) : [];
    const correct = Number(q.correct);
    if (options.length !== 4 || !Number.isInteger(correct) || correct < 0 || correct > 3) { bump("estructura"); continue; }
    if (new Set(options.map(norm)).size !== 4) { bump("opcionesDuplicadas"); continue; }
    const junk = options.some((o) => {
      const l = o.toLowerCase();
      return (
        o.length < 8 ||
        /^[a-d]\.?$/i.test(o) ||
        l.includes("todas las anteriores") ||
        l.includes("ninguna de las anteriores") ||
        l.includes("todas son correctas") ||
        l.includes("ninguna es correcta")
      );
    });
    if (junk) { bump("opcionesBasura"); continue; }

    const question = cleanText(String(q.question || ""));
    const explanation = cleanText(String(q.explanation || ""));
    if (question.length < 20 || explanation.length < 10) { bump("textoCorto"); continue; }

    if ([...existing.map((e) => e.question), ...cands.map((c) => c.question)].some((x) => similar(x, question, dupThreshold))) {
      bump("preguntaDuplicada");
      continue;
    }

    batchCount.set(chunk.id, (batchCount.get(chunk.id) ?? 0) + 1);
    cands.push({ chunk, question, options, correct, explanation });
  }

  if (cands.length === 0) return [];

  const verdicts = await verifyBatch(
    apiKey,
    cands.map((c, i) => ({
      i,
      fragment: c.chunk.text,
      question: c.question,
      correct: c.options[c.correct],
      others: c.options.filter((_, k) => k !== c.correct),
    })),
    topic
  );
  if (!verdicts) {
    bump("verificacionOmitida");
    const msg = "La verificación semántica no respondió; se aceptaron las preguntas que pasaron la validación automática.";
    if (!errors.includes(msg)) errors.push(msg);
  }

  const result: QuizQuestion[] = [];
  cands.forEach((c, i) => {
    if (verdicts && !verdicts.get(i)) { bump("noRespaldada"); return; }
    if (result.length >= need) return;

    const mixed: Opt[] = shuffle(c.options.map((text, k) => ({ text, ok: k === c.correct })));
    used.set(c.chunk.id, (used.get(c.chunk.id) ?? 0) + 1);
    result.push({
      question: c.question,
      options: mixed.map((o) => o.text),
      correct: mixed.findIndex((o) => o.ok),
      explanation: c.explanation,
      at: c.chunk.at,
      source: {
        kind: c.chunk.sourceType,
        fileName: c.chunk.fileName,
        at: c.chunk.at,
        page: c.chunk.page,
        quote: c.chunk.text,
        chunkId: c.chunk.id,
        firstSegIdx: c.chunk.firstSegIdx, // ✅ AÑADIDO: para saber dónde empezar
        lastSegIdx: c.chunk.lastSegIdx,   // ✅ AÑADIDO: para saber dónde detenerse
        ...(opts.blockIndex !== undefined ? { block: opts.blockIndex } : {}),
        ...(opts.blockLabel ? { blockLabel: opts.blockLabel } : {}),
      },
    });
  });
  return result;
}

// ═══════════════════════════════════════════════════════════════════════════
// HANDLER
// ═══════════════════════════════════════════════════════════════════════════
export async function POST(req: NextRequest) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "Falta GEMINI_API_KEY en el servidor." }, { status: 500 });

  const deadline = Date.now() + HARD_LIMIT_MS - 8_000;
  const timeLeft = () => deadline - Date.now();

  try {
    // ✅ CAMBIO: Ya no leemos 'count' del body. Siempre generamos 20 preguntas.
    const { topic, transcription, segments, documents, supportingFiles } = (await req.json()) as {
      topic?: string;
      transcription?: string;
      segments?: Seg[];
      documents?: { name: string; text: string }[];
      supportingFiles?: { name: string; type: "audio" | "video"; transcription?: string; segments?: Seg[] }[];
    };

    const target = MAX_QUESTIONS; // ✅ FIJO: 20 preguntas
    const focus = (topic || "").trim();
    const segList = Array.isArray(segments) ? segments : [];
    const classText = (transcription || "").trim();
    const hasClass = segList.length > 0 || classText.length > 0;

    const sources: Src[] = [];
    if (hasClass) sources.push({ id: "class", label: "Clase principal", type: "class" });
    (documents ?? []).forEach((d, i) => sources.push({ id: `d${i}`, label: d.name, type: "pdf", doc: d }));
    (supportingFiles ?? []).forEach((f, i) => sources.push({ id: `s${i}`, label: f.name, type: f.type, sup: f }));

    if (sources.length === 0) {
      return NextResponse.json({ error: "No hay material para crear preguntas." }, { status: 400 });
    }

    // ── 1. Alcance ───────────────────────────────────────────────────────
    const scope = await resolveScope(focus, sources, apiKey);
    const scopeById = new Map(scope.sources.map((s) => [s.id, s]));
    const selected = sources.filter((s) => scopeById.has(s.id));

    // ── 2. Chunks ────────────────────────────────────────────────────────
    const chunks = new Map<string, Chunk>();
    const byFile = new Map<string, Chunk[]>();
    const notes: string[] = [];
    let counter = 0;

    // ✅ ACTUALIZADO: add acepta firstSegIdx y lastSegIdx
    const add = (
      src: Src,
      kind: Kind,
      fileName: string,
      at: number | null,
      page: number | null,
      text: string,
      firstSegIdx: number | null,
      lastSegIdx: number | null
    ) => {
      const t = text.trim();
      if (t.length < 40) return;
      const id = `C${++counter}`;
      const c: Chunk = { id, srcId: src.id, sourceType: kind, fileName, at, page, firstSegIdx, lastSegIdx, text: t };
      chunks.set(id, c);
      if (!byFile.has(src.id)) byFile.set(src.id, []);
      byFile.get(src.id)!.push(c);
    };

    // ✅ ACTUALIZADO: addTimed pasa ambos índices
    const addTimed = (src: Src, kind: Kind, fileName: string, segs: Seg[], fallbackText: string, sc: SrcScope) => {
      const hasRange = sc.minFrom !== null || sc.minTo !== null;
      if (segs.length > 0) {
        for (const m of mergeSegments(segs)) {
          if (sc.minFrom !== null && m.at < sc.minFrom * 60) continue;
          if (sc.minTo !== null && m.at > sc.minTo * 60) continue;
          add(src, kind, fileName, m.at, null, m.text, m.firstSegIdx, m.lastSegIdx);
        }
      } else if (fallbackText) {
        if (hasRange) {
          notes.push(`"${fileName}" no tiene marcas de tiempo; no pude filtrar por minutos y se omitió.`);
          return;
        }
        for (const frag of splitFragments(fallbackText)) add(src, kind, fileName, null, null, frag, null, null);
      }
    };

    for (const src of selected) {
      const sc = scopeById.get(src.id)!;

      if (src.type === "class") {
        addTimed(src, "class", "Clase principal", segList, classText, sc);
      } else if (src.type === "audio" || src.type === "video") {
        const f = src.sup!;
        addTimed(src, src.type === "video" ? "video" : "att_audio", f.name, f.segments ?? [], (f.transcription || "").trim(), sc);
      } else if (src.type === "pdf") {
        const d = src.doc!;
        const parsed = parsePages(d.text || "");
        let pages = parsed.pages;
        const wantsPages = sc.pageFrom !== null || sc.pageTo !== null;

        if (!parsed.hasMarkers && (wantsPages || scope.sectionQuery)) {
          notes.push(`"${d.name}" no tiene numeración de páginas en su texto; no pude filtrar por página o sección y se omitió.`);
          continue;
        }

        if (wantsPages) {
          pages = pages.filter((p) => (sc.pageFrom === null || p.page >= sc.pageFrom) && (sc.pageTo === null || p.page <= sc.pageTo));
        }

        if (scope.sectionQuery) {
          const loc = await locateSection(scope.sectionQuery, pages, apiKey);
          if (!loc) {
            notes.push(`No pude ubicar con seguridad "${scope.sectionQuery}" en "${d.name}".`);
            continue;
          }
          pages = pages.filter((p) => p.page >= loc.from && p.page <= loc.to);
          notes.push(`Sección "${scope.sectionQuery}" ubicada en "${d.name}": páginas ${loc.from} a ${loc.to}.`);
        } else if (wantsPages && pages.length > 0) {
          notes.push(`"${d.name}": páginas ${pages[0].page} a ${pages[pages.length - 1].page}.`);
        }

        for (const p of pages) {
          for (const frag of splitFragments(p.text)) {
            add(src, "pdf", d.name, null, parsed.hasMarkers ? p.page : null, frag, null, null);
          }
        }
      }
    }

    if (chunks.size === 0) {
      throw new UserError(
        "No encontré texto utilizable en las fuentes y el alcance pedidos. " +
          (notes.length ? notes.join(" ") : "Revisa que los archivos tengan texto extraíble (PDF escaneados necesitan OCR)."),
        422,
        { notes }
      );
    }

    // ── 3. Generación ────────────────────────────────────────────────────
    const questions: QuizQuestion[] = [];
    const used = new Map<string, number>();
    const discards: Discards = {};
    const errors: string[] = [];
    const perFile = new Map<string, number>();
    const labelOf = (id: string) => sources.find((s) => s.id === id)?.label ?? id;
    let rounds = 0;
    let requested = target;
    const planResults: { label: string; requested: number; generated: number }[] = [];
    let timeLimitNote: string | null = null;

    if (scope.plan.length > 0) {
      const counts = allocateCounts(scope.plan, target);
      requested = counts.reduce((a, b) => a + b, 0);
      if (requested !== target) notes.push(`Seguí tu plan (${requested} preguntas) en lugar de las ${target} estándar.`);

      for (let bi = 0; bi < scope.plan.length; bi++) {
        if (timeLeft() < 15_000) {
          timeLimitNote = "Alcancé el límite de tiempo; devolví los tramos completados hasta este momento.";
          break;
        }
        const block = scope.plan[bi];
        const want = counts[bi];
        if (want <= 0) continue;
        const label = block.sourceIds.map(labelOf).join(" + ");
        const blockLabel = `Tramo ${bi + 1} · ${label}`;
        const ids = block.sourceIds.filter((id) => byFile.has(id));
        const got: QuizQuestion[] = [];
        if (ids.length === 0) notes.push(`Tramo ${bi + 1} (${label}): no hay material utilizable.`);

        for (let pass = 0; pass < 3 && ids.length > 0 && got.length < want && timeLeft() > 12_000; pass++) {
          let progress = 0;
          for (let k = 0; k < ids.length && got.length < want; k++) {
            const share = Math.ceil((want - got.length) / (ids.length - k));
            const part = await generateFrom({
              apiKey,
              chunks: byFile.get(ids[k])!,
              need: share,
              topic: block.topic ?? scope.topic,
              sectionQuery: scope.sectionQuery,
              style: scope.style,
              temperature: pass === 0 ? 0.1 : 0.4,
              used,
              existing: [...questions, ...got],
              discards,
              errors,
              dupThreshold: 0.88,
              blockIndex: bi,
              blockLabel,
            });
            perFile.set(ids[k], (perFile.get(ids[k]) ?? 0) + part.length);
            got.push(...part);
            progress += part.length;
          }
          rounds = Math.max(rounds, pass + 1);
          if (pass > 0 && progress === 0) break;
        }
        questions.push(...got);
        planResults.push({ label: `Tramo ${bi + 1}: ${label}`, requested: want, generated: got.length });
      }
    } else {
      const prio = (id: string) => scopeById.get(id)?.priority ?? 1;
      const totalW = [...byFile.keys()].reduce((a, id) => a + 1 / prio(id), 0);
      const quotaOf = (id: string) => Math.max(1, Math.round((target * (1 / prio(id))) / totalW));
      const free = (list: Chunk[]) => list.filter((c) => (used.get(c.id) ?? 0) < MAX_PER_CHUNK).length;

      for (let round = 1; round <= 4 && questions.length < target && timeLeft() > 12_000; round++) {
        rounds = round;
        const order = [...byFile.entries()].sort((a, b) => prio(a[0]) - prio(b[0]) || free(b[1]) - free(a[1]));
        let progress = 0;

        for (const [srcId, list] of order) {
          if (questions.length >= target) break;
          const have = perFile.get(srcId) ?? 0;
          const need = round === 1 ? Math.min(quotaOf(srcId) - have, target - questions.length) : target - questions.length;
          if (need <= 0) continue;

          const got = await generateFrom({
            apiKey,
            chunks: list,
            need,
            topic: scope.topic,
            sectionQuery: scope.sectionQuery,
            style: scope.style,
            temperature: round === 1 ? 0.1 : 0.4,
            used,
            existing: questions,
            discards,
            errors,
          });
          perFile.set(srcId, have + got.length);
          questions.push(...got);
          progress += got.length;
        }
        if (round > 1 && progress === 0) break;
      }
    }

    if (timeLimitNote) notes.push(timeLimitNote);

    // ── 4. Guardia final ─────────────────────────────────────────────────
    const allowedNames = new Set(selected.map((s) => (s.type === "class" ? "Clase principal" : s.label)));
    const safe = questions.slice(0, requested).filter((q) => allowedNames.has(q.source.fileName));

    if (safe.length === 0) {
      throw new UserError(
        "No pude generar preguntas verificadas con ese material y alcance. " +
          "Prueba con un rango más amplio o menos restricciones." +
          (errors.length ? ` (Detalle del servicio de IA: ${errors.join(" | ")})` : ""),
        errors.length ? 503 : 422,
        { discards, notes, errors }
      );
    }

    const shortfall =
      safe.length < requested
        ? planResults.length
          ? `Generé ${safe.length} de ${requested}. ` +
            planResults.filter((p) => p.generated < p.requested).map((p) => `${p.label}: ${p.generated} de ${p.requested}`).join("; ") +
            "."
          : `Generé ${safe.length} de ${requested}.`
        : null;

    const scopeApplied = [
      scope.restricted ? "Fuentes usadas:" : "Todas las fuentes:",
      ...selected.map((s) => {
        const sc = scopeById.get(s.id)!;
        const bits: string[] = [];
        if (sc.pageFrom !== null || sc.pageTo !== null) bits.push(`págs ${sc.pageFrom ?? "…"}-${sc.pageTo ?? "…"}`);
        if (sc.minFrom !== null || sc.minTo !== null) bits.push(`min ${sc.minFrom ?? "…"}-${sc.minTo ?? "…"}`);
        if (sc.priority > 1) bits.push(`prioridad ${sc.priority}`);
        return `${s.type === "class" ? "Clase principal" : s.label}${bits.length ? ` (${bits.join(", ")})` : ""}`;
      }),
      ...(scope.plan.length
        ? [`Orden: ${scope.plan.map((b, i) => `${i + 1}) ${b.sourceIds.map(labelOf).join(" + ")}${b.count ? ` ×${b.count}` : ""}`).join(" → ")}`]
        : []),
      ...(scope.style ? [`Estilo: ${scope.style}`] : []),
    ];

    return NextResponse.json({
      questions: safe,
      generated: safe.length,
      requested,
      shortfall,
      plan: planResults,
      scopeApplied,
      topicApplied: scope.topic || null,
      notes,
      errors,
      perFile: Object.fromEntries([...perFile.entries()].map(([k, v]) => [labelOf(k), v])),
      chunksAvailable: chunks.size,
      rounds,
      discards,
      version: VERSION,
    });
  } catch (err) {
    if (err instanceof UserError) {
      return NextResponse.json({ error: err.message, ...err.extra, version: VERSION }, { status: err.status });
    }
    console.error("Fallo interno en /api/quiz:", err);
    return NextResponse.json({ error: "Fallo interno al generar el quiz.", version: VERSION }, { status: 500 });
  }
}