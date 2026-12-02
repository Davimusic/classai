/*import { NextRequest, NextResponse } from "next/server";

const RETRYABLE = [429, 500, 502, 503, 504];
const MAX_DOC_CHARS = 400_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function POST(req: NextRequest) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "Falta GEMINI_API_KEY en el servidor." }, { status: 500 });
  }

  try {
    const { prompt, transcription, documents, segments, supportingFiles } = (await req.json()) as {
      prompt?: string;
      transcription?: string;
      documents?: { name: string; text: string }[];
      segments?: { start: number; end: number; text: string }[];
      supportingFiles?: { name: string; type: "audio" | "video" | "midi" }[];
    };

    const instruction = (prompt || "").trim();
    if (!instruction) {
      return NextResponse.json({ error: "Falta la instrucción." }, { status: 400 });
    }

    // 1. Contexto de transcripción con IDs
    let transcriptionContext = "Ninguna";
    if (transcription && Array.isArray(segments) && segments.length > 0) {
      transcriptionContext = segments.map((s, i) => {
        const m = Math.floor(s.start / 60);
        const sec = Math.floor(s.start % 60).toString().padStart(2, "0");
        return `[S${i}] ${m}:${sec} - ${s.text}`;
      }).join("\n");
    } else if (transcription) {
      transcriptionContext = `[S0] 00:00 - ${transcription}`;
    }

    // 2. NUEVO: Contexto de PDFs fragmentados por página
    let remaining = MAX_DOC_CHARS;
    const docsContext = (documents ?? [])
      .map((d, i) => {
        const fullText = d.text || "";
        // Dividir por marcadores de página [Página X]
        const pageRegex = /\[Página (\d+)\]\n?/g;
        const parts = fullText.split(pageRegex);
        
        let result = `--- Documento: ${d.name} (índice P${i + 1}) ---\n`;
        let pageNum = 1;
        
        // parts[0] es texto antes del primer marcador, parts[1] es "1", parts[2] es texto de página 1, etc.
        for (let j = 0; j < parts.length; j++) {
          if (j % 2 === 1) {
            // Es un número de página
            pageNum = parseInt(parts[j], 10);
          } else {
            // Es texto de página
            const pageText = parts[j].trim();
            if (!pageText) continue;
            
            // Dividir en fragmentos por párrafos (máx 500 chars por fragmento)
            const paragraphs = pageText.split(/\n\n+/).filter(p => p.trim().length > 0);
            let fragNum = 1;
            
            for (const para of paragraphs) {
              if (remaining <= 0) break;
              const trimmed = para.trim().slice(0, Math.max(remaining, 0));
              remaining -= trimmed.length;
              result += `[P${i + 1}:frg${fragNum}:pag${pageNum}] ${trimmed}\n\n`;
              fragNum++;
            }
          }
        }
        
        return result;
      })
      .join("\n") || "Ninguno";

    // 3. Lista de materiales de apoyo disponibles
    const supportingContext = (supportingFiles && supportingFiles.length > 0)
      ? supportingFiles.map(f => {
          if (f.type === "midi") return `[MIDI:${f.name}]`;
          if (f.type === "video") return `[VIDEO:${f.name}]`;
          if (f.type === "audio") return `[ATT_AUDIO:${f.name}]`;
          return null;
        }).filter(Boolean).join(", ")
      : "Ninguno";

    // 4. Prompt integrado con instrucción de citas
    const fullPrompt = `Eres un asistente experto en análisis de conocimiento. Responde de forma clara y en español.

INSTRUCCIÓN DEL USUARIO: ${instruction}

TRANSCRIPCIÓN DE LA SESIÓN:
${transcriptionContext}

DOCUMENTOS PDF DE REFERENCIA (fragmentados por página):
${docsContext}

MATERIALES DE APOYO DISPONIBLES:
${supportingContext}

REGLA OBLIGATORIA DE CITAS:
Debes citar tus afirmaciones usando exactamente estos formatos cuando aplique:
- Para la transcripción principal: [AUDIO:SX] (ej: [AUDIO:S0], [AUDIO:S12]).
- Para fragmentos específicos de PDFs: [PDF:PX:frgY] donde X es el índice del documento y Y es el número del fragmento (ej: [PDF:P1:frg3]). USA ESTE FORMATO SIEMPRE QUE CITES UN PDF.
- Para archivos MIDI: [MIDI:nombre_archivo.mid]
- Para videos: [VIDEO:nombre_archivo.mp4]
- Para audios de apoyo: [ATT_AUDIO:nombre_archivo.mp3]

Ejemplo correcto: "El concepto se define así [AUDIO:S4] y aparece en el texto [PDF:P1:frg3]."

Si la información no está en el material, responde: "No encuentro esa información en el material proporcionado." No inventes IDs.`;

    const models = [
      process.env.GEMINI_MODEL || "gemini-1.5-flash",
      process.env.GEMINI_FALLBACK_MODEL || "gemini-1.5-flash-8b",
    ];

    const buildBody = (model: string) => ({
      contents: [{ parts: [{ text: fullPrompt }] }],
      generationConfig: { temperature: 0.2, maxOutputTokens: 4096 },
    });

    let upstream: Response | null = null;
    let lastError = "El servicio de IA no respondió.";

    outer: for (const model of models) {
      for (let attempt = 0; attempt < 3; attempt++) {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
            body: JSON.stringify(buildBody(model)),
          }
        );

        if (res.ok && res.body) {
          upstream = res;
          break outer;
        }

        const err = await res.json().catch(() => ({}));
        lastError = err?.error?.message || `Error de Gemini (${res.status})`;

        if (!RETRYABLE.includes(res.status)) break;
        await sleep(Math.pow(2, attempt) * 1000);
      }
    }

    if (!upstream || !upstream.body) {
      return NextResponse.json(
        { error: `No se pudo completar el análisis. (${lastError})` },
        { status: 503 }
      );
    }

    const encoder = new TextEncoder();
    const decoder = new TextDecoder();
    const reader = upstream.body.getReader();

    const stream = new ReadableStream({
      async start(controller) {
        let buffer = "";
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() ?? "";

            for (const line of lines) {
              if (!line.startsWith("data:")) continue;
              const json = line.slice(5).trim();
              if (!json || json === "[DONE]") continue;
              try {
                const chunk = JSON.parse(json);
                if (chunk.promptFeedback?.blockReason) {
                  controller.enqueue(encoder.encode(`[BLOQUEADO: ${chunk.promptFeedback.blockReason}]`));
                  break;
                }
                const text = (chunk.candidates?.[0]?.content?.parts ?? [])
                  .map((p: any) => p.text || "")
                  .join("");
                if (text) controller.enqueue(encoder.encode(text));
              } catch (e) {}
            }
          }
        } catch (e) {
          console.error("Stream error:", e);
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("Error en /api/analyze:", err);
    return NextResponse.json({ error: "Fallo interno al analizar." }, { status: 500 });
  }
}*/

import { NextRequest, NextResponse } from "next/server";

const RETRYABLE = [429, 500, 502, 503, 504];
const MAX_DOC_CHARS = 400_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function POST(req: NextRequest) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "Falta GEMINI_API_KEY en el servidor." }, { status: 500 });
  }

  try {
    // 1. ACTUALIZADO: Ahora extraemos transcription y segments de los supportingFiles
    const { prompt, transcription, documents, segments, supportingFiles } = (await req.json()) as {
      prompt?: string;
      transcription?: string;
      documents?: { name: string; text: string }[];
      segments?: { start: number; end: number; text: string }[];
      supportingFiles?: { 
        name: string; 
        type: "audio" | "video" | "midi"; 
        transcription?: string; 
        segments?: { start: number; end: number; text: string }[] 
      }[];
    };

    const instruction = (prompt || "").trim();
    if (!instruction) {
      return NextResponse.json({ error: "Falta la instrucción." }, { status: 400 });
    }

    // 2. Contexto de transcripción principal con IDs
    let transcriptionContext = "Ninguna";
    if (transcription && Array.isArray(segments) && segments.length > 0) {
      transcriptionContext = segments.map((s, i) => {
        const m = Math.floor(s.start / 60);
        const sec = Math.floor(s.start % 60).toString().padStart(2, "0");
        return `[S${i}] ${m}:${sec} - ${s.text}`;
      }).join("\n");
    } else if (transcription) {
      transcriptionContext = `[S0] 00:00 - ${transcription}`;
    }

    // 3. Contexto de PDFs fragmentados por página
    let remaining = MAX_DOC_CHARS;
    const docsContext = (documents ?? [])
      .map((d, i) => {
        const fullText = d.text || "";
        const pageRegex = /\[Página (\d+)\]\n?/g;
        const parts = fullText.split(pageRegex);
        
        let result = `--- Documento: ${d.name} (índice P${i + 1}) ---\n`;
        let pageNum = 1;
        
        for (let j = 0; j < parts.length; j++) {
          if (j % 2 === 1) {
            pageNum = parseInt(parts[j], 10);
          } else {
            const pageText = parts[j].trim();
            if (!pageText) continue;
            
            const paragraphs = pageText.split(/\n\n+/).filter(p => p.trim().length > 0);
            let fragNum = 1;
            
            for (const para of paragraphs) {
              if (remaining <= 0) break;
              const trimmed = para.trim().slice(0, Math.max(remaining, 0));
              remaining -= trimmed.length;
              result += `[P${i + 1}:frg${fragNum}:pag${pageNum}] ${trimmed}\n\n`;
              fragNum++;
            }
          }
        }
        return result;
      })
      .join("\n") || "Ninguno";

    // 4. NUEVO: Contexto de Archivos de Apoyo (Audio/Video) con sus transcripciones
    let supportingContext = "Ninguno";
    if (supportingFiles && supportingFiles.length > 0) {
      const parts = supportingFiles.map((f) => {
        if (f.type === "midi") return `[MIDI:${f.name}] (Sin transcripción disponible)`;
        
        let fileText = `--- Archivo de apoyo ${f.type.toUpperCase()}: ${f.name} ---\n`;
        if (f.transcription && f.segments && f.segments.length > 0) {
          fileText += f.segments.map((s, i) => {
            const m = Math.floor(s.start / 60);
            const sec = Math.floor(s.start % 60).toString().padStart(2, "0");
            // Formato de cita único para que el frontend sepa de qué archivo y qué segmento es
            const prefix = f.type === "video" ? "VIDEO" : "ATT_AUDIO";
            return `[${prefix}:${f.name}:S${i}] ${m}:${sec} - ${s.text}`;
          }).join("\n");
        } else if (f.transcription) {
          const prefix = f.type === "video" ? "VIDEO" : "ATT_AUDIO";
          fileText += `[${prefix}:${f.name}:S0] 00:00 - ${f.transcription}`;
        } else {
          fileText += "(Sin transcripción disponible)";
        }
        return fileText;
      });
      supportingContext = parts.join("\n\n");
    }

    // 5. Prompt integrado con reglas de citas actualizadas
    const fullPrompt = `Eres un asistente experto en análisis de conocimiento. Responde de forma clara y en español.

INSTRUCCIÓN DEL USUARIO: ${instruction}

TRANSCRIPCIÓN DE LA SESIÓN PRINCIPAL:
${transcriptionContext}

DOCUMENTOS PDF DE REFERENCIA:
${docsContext}

MATERIALES DE APOYO (VIDEOS/AUDIOS) CON SUS TRANSCRIPCIONES:
${supportingContext}

REGLA OBLIGATORIA DE CITAS:
Debes citar tus afirmaciones usando exactamente estos formatos cuando aplique:
- Para la transcripción principal: [AUDIO:SX] (ej: [AUDIO:S0], [AUDIO:S12]).
- Para fragmentos específicos de PDFs: [PDF:PX:frgY] (ej: [PDF:P1:frg3]).
- Para videos de apoyo: [VIDEO:nombre_archivo.mp4:SX] (ej: [VIDEO:clase.mp4:S2]).
- Para audios de apoyo: [ATT_AUDIO:nombre_archivo.mp3:SX] (ej: [ATT_AUDIO:entrevista.mp3:S5]).
- Para archivos MIDI: [MIDI:nombre_archivo.mid]

Ejemplo correcto: "El concepto se define en la clase [VIDEO:clase.mp4:S2] y se complementa con el audio [ATT_AUDIO:entrevista.mp3:S0]."

Si la información no está en el material, responde: "No encuentro esa información en el material proporcionado." No inventes IDs.`;

    const models = [
      process.env.GEMINI_MODEL || "gemini-1.5-flash",
      process.env.GEMINI_FALLBACK_MODEL || "gemini-1.5-flash-8b",
    ];

    const buildBody = (model: string) => ({
      contents: [{ parts: [{ text: fullPrompt }] }],
      generationConfig: { temperature: 0.2, maxOutputTokens: 4096 },
    });

    let upstream: Response | null = null;
    let lastError = "El servicio de IA no respondió.";

    outer: for (const model of models) {
      for (let attempt = 0; attempt < 3; attempt++) {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
            body: JSON.stringify(buildBody(model)),
          }
        );

        if (res.ok && res.body) {
          upstream = res;
          break outer;
        }

        const err = await res.json().catch(() => ({}));
        lastError = err?.error?.message || `Error de Gemini (${res.status})`;

        if (!RETRYABLE.includes(res.status)) break;
        await sleep(Math.pow(2, attempt) * 1000);
      }
    }

    if (!upstream || !upstream.body) {
      return NextResponse.json(
        { error: `No se pudo completar el análisis. (${lastError})` },
        { status: 503 }
      );
    }

    const encoder = new TextEncoder();
    const decoder = new TextDecoder();
    const reader = upstream.body.getReader();

    const stream = new ReadableStream({
      async start(controller) {
        let buffer = "";
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() ?? "";

            for (const line of lines) {
              if (!line.startsWith("data:")) continue;
              const json = line.slice(5).trim();
              if (!json || json === "[DONE]") continue;
              try {
                const chunk = JSON.parse(json);
                if (chunk.promptFeedback?.blockReason) {
                  controller.enqueue(encoder.encode(`[BLOQUEADO: ${chunk.promptFeedback.blockReason}]`));
                  break;
                }
                const text = (chunk.candidates?.[0]?.content?.parts ?? [])
                  .map((p: any) => p.text || "")
                  .join("");
                if (text) controller.enqueue(encoder.encode(text));
              } catch (e) {}
            }
          }
        } catch (e) {
          console.error("Stream error:", e);
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("Error en /api/analyze:", err);
    return NextResponse.json({ error: "Fallo interno al analizar." }, { status: 500 });
  }
}