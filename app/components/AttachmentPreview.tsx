"use client";

import { useState, useRef, useEffect } from "react";
import * as Tone from "tone";
import { Midi } from "@tonejs/midi";

type Attachment = {
  id: string;
  name: string;
  type: "pdf" | "audio" | "video" | "midi";
  size: number;
  localUrl?: string;
  url?: string;
  text?: string;
  pages?: number;
};

// ═══════════════════════════════════════════════════════════════════════════
// REPRODUCTOR MIDI (Tone.js)
// ═══════════════════════════════════════════════════════════════════════════

function MidiPlayer({ url }: { url: string }) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [isLoaded, setIsLoaded] = useState(false);
  const [error, setError] = useState("");

  const synthRef = useRef<any>(null);
  const midiDataRef = useRef<any>(null);
  const pausedTimeRef = useRef(0);
  const animationRef = useRef<number | null>(null);
  const scheduledIdsRef = useRef<number[]>([]);
  const endScheduleIdRef = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;

    const loadMidi = async () => {
      try {
        const response = await fetch(url);
        if (!response.ok) throw new Error("No se pudo descargar el MIDI");
        const arrayBuffer = await response.arrayBuffer();
        const midi = new Midi(arrayBuffer);

        if (cancelled) return;

        midiDataRef.current = midi;
        setDuration(midi.duration);
        setIsLoaded(true);
      } catch (err) {
        if (!cancelled) setError("No se pudo cargar el archivo MIDI");
      }
    };

    loadMidi();

    return () => {
      cancelled = true;
      cleanup();
    };
  }, [url]);

  const cleanup = () => {
    scheduledIdsRef.current.forEach((id) => Tone.Transport.clear(id));
    scheduledIdsRef.current = [];
    if (endScheduleIdRef.current !== null) {
      Tone.Transport.clear(endScheduleIdRef.current);
      endScheduleIdRef.current = null;
    }
    Tone.Transport.stop();
    Tone.Transport.cancel();
    if (synthRef.current) {
      synthRef.current.dispose();
      synthRef.current = null;
    }
    if (animationRef.current) cancelAnimationFrame(animationRef.current);
  };

  const togglePlay = async () => {
    if (!midiDataRef.current) return;

    if (isPlaying) {
      Tone.Transport.pause();
      pausedTimeRef.current = Tone.Transport.seconds;
      setIsPlaying(false);
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
      return;
    }

    await Tone.start();

    if (!synthRef.current) {
      synthRef.current = new Tone.PolySynth(Tone.Synth).toDestination();
      synthRef.current.volume.value = -8;
    }

    const midi = midiDataRef.current;
    const startFrom = pausedTimeRef.current;

    // Limpiar programaciones anteriores
    scheduledIdsRef.current.forEach((id) => Tone.Transport.clear(id));
    scheduledIdsRef.current = [];

    // Programar todas las notas desde el punto de inicio
    midi.tracks.forEach((track: any) => {
      track.notes.forEach((note: any) => {
        if (note.time >= startFrom - 0.1) {
          const id = Tone.Transport.schedule((time) => {
            synthRef.current?.triggerAttackRelease(
              note.name,
              note.duration,
              time,
              note.velocity
            );
          }, note.time);
          scheduledIdsRef.current.push(id);
        }
      });
    });

    // Programar fin de reproducción
    if (endScheduleIdRef.current !== null) {
      Tone.Transport.clear(endScheduleIdRef.current);
    }
    endScheduleIdRef.current = Tone.Transport.schedule(() => {
      setIsPlaying(false);
      pausedTimeRef.current = 0;
      setCurrentTime(0);
      Tone.Transport.stop();
      Tone.Transport.position = 0;
    }, midi.duration);

    Tone.Transport.position = startFrom;
    Tone.Transport.start();
    setIsPlaying(true);

    // Actualizar tiempo actual con animación
    const update = () => {
      setCurrentTime(Tone.Transport.seconds);
      if (Tone.Transport.state === "started") {
        animationRef.current = requestAnimationFrame(update);
      }
    };
    update();
  };

  const stop = () => {
    cleanup();
    setIsPlaying(false);
    pausedTimeRef.current = 0;
    setCurrentTime(0);
  };

  const fmt = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${m}:${sec.toString().padStart(2, "0")}`;
  };

  if (error) return <p className="text-sm text-red-500">{error}</p>;
  if (!isLoaded)
    return (
      <div className="flex items-center gap-2 text-sm text-zinc-500">
        <div className="h-3 w-3 animate-spin rounded-full border-2 border-violet-600 border-t-transparent" />
        Cargando MIDI...
      </div>
    );

  return (
    <div className="space-y-2 rounded-lg bg-zinc-100 p-3 dark:bg-zinc-800">
      <div className="flex items-center gap-2">
        <button
          onClick={togglePlay}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-violet-600 text-white transition hover:bg-violet-700 active:scale-95"
          aria-label={isPlaying ? "Pausar" : "Reproducir"}
        >
          {isPlaying ? "⏸" : "▶"}
        </button>
        <button
          onClick={stop}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-300 text-zinc-700 transition hover:bg-zinc-400 dark:bg-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-600"
          aria-label="Detener"
        >
          ⏹
        </button>
        <span className="font-mono text-xs tabular-nums text-zinc-600 dark:text-zinc-400">
          {fmt(currentTime)} / {fmt(duration)}
        </span>
        <span className="ml-auto text-xs text-zinc-500">🎹 MIDI</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-zinc-300 dark:bg-zinc-700">
        <div
          className="h-full rounded-full bg-violet-600 transition-all duration-100"
          style={{ width: `${duration > 0 ? (currentTime / duration) * 100 : 0}%` }}
        />
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// COMPONENTE PRINCIPAL DE PREVISUALIZACIÓN
// ═══════════════════════════════════════════════════════════════════════════

export function AttachmentPreview({ attachment }: { attachment: Attachment }) {
  // Usar localUrl si está disponible (antes de guardar), sino la URL firmada
  const url = attachment.localUrl || attachment.url;

  switch (attachment.type) {
    case "pdf":
      // Si tenemos el blob local, mostrar el PDF completo en iframe
      if (attachment.localUrl) {
        return (
          <iframe
            src={attachment.localUrl}
            className="h-96 w-full rounded-lg border border-zinc-200 dark:border-zinc-700"
            title={attachment.name}
          />
        );
      }
      // Si ya se guardó (no hay localUrl), mostrar el texto extraído
      return (
        <div className="max-h-96 overflow-y-auto rounded-lg border border-zinc-200 bg-white p-4 text-sm dark:border-zinc-700 dark:bg-zinc-900">
          <p className="whitespace-pre-wrap leading-relaxed text-zinc-700 dark:text-zinc-300">
            {attachment.text || "Texto no disponible"}
          </p>
        </div>
      );

    case "audio":
      if (!url) return <p className="text-xs text-zinc-500">Audio no disponible</p>;
      return (
        <audio controls src={url} className="w-full">
          Tu navegador no soporta reproducción de audio.
        </audio>
      );

    case "video":
      if (!url) return <p className="text-xs text-zinc-500">Video no disponible</p>;
      return (
        <video controls src={url} className="w-full rounded-lg">
          Tu navegador no soporta reproducción de video.
        </video>
      );

    case "midi":
      if (!url) return <p className="text-xs text-zinc-500">MIDI no disponible</p>;
      return <MidiPlayer url={url} />;

    default:
      return <p className="text-xs text-zinc-500">Tipo de archivo no soportado</p>;
  }
}