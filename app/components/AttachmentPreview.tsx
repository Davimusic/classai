

/*"use client";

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

const fmt = (s: number) => {
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, "0")}`;
};

function AudioPlayer({ url, autoPlay = false, startTime = 0, endTime = 0 }: { url: string; autoPlay?: boolean; startTime?: number; endTime?: number }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const autoPlayTriggeredRef = useRef(false);
  const hasSeekedRef = useRef(false);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    
    const onLoaded = () => {
      setDuration(audio.duration || 0);
      // Buscar el tiempo inicial una vez que los metadatos cargan
      if (startTime > 0 && !hasSeekedRef.current) {
        audio.currentTime = startTime;
        hasSeekedRef.current = true;
        setCurrentTime(startTime);
      }
    };
    const onTime = () => {
        const t = audio.currentTime;
        setCurrentTime(t);
        // Detener automáticamente si hay endTime definido y llegamos a él
        if (endTime > 0 && t >= endTime) {
            audio.pause();
            audio.currentTime = endTime;
        }
    };
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    const onEnded = () => setIsPlaying(false);

    audio.addEventListener("loadedmetadata", onLoaded);
    audio.addEventListener("timeupdate", onTime);
    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("ended", onEnded);
    
    return () => {
      audio.removeEventListener("loadedmetadata", onLoaded);
      audio.removeEventListener("timeupdate", onTime);
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("ended", onEnded);
    };
  }, [url, startTime]);

  useEffect(() => {
    if (autoPlay && !autoPlayTriggeredRef.current && audioRef.current && duration > 0) {
      autoPlayTriggeredRef.current = true;
      audioRef.current.play().catch(() => {});
    }
  }, [autoPlay, duration]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) audio.play().catch(() => {});
    else audio.pause();
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    const audio = audioRef.current;
    if (!audio || !duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    audio.currentTime = (x / rect.width) * duration;
  };

  return (
    <div className="space-y-2 rounded-lg bg-zinc-100 p-3 dark:bg-zinc-800">
      <div className="flex items-center gap-2">
        <button onClick={togglePlay} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-violet-600 text-white transition hover:bg-violet-700 active:scale-95" aria-label={isPlaying ? "Pausar" : "Reproducir"}>
          {isPlaying ? "⏸" : "▶"}
        </button>
        <div className="flex-1 h-1.5 cursor-pointer overflow-hidden rounded-full bg-zinc-300 dark:bg-zinc-700" onClick={handleSeek}>
          <div className="h-full rounded-full bg-violet-600 transition-all duration-100" style={{ width: `${duration > 0 ? (currentTime / duration) * 100 : 0}%` }} />
        </div>
        <span className="font-mono text-xs tabular-nums text-zinc-600 dark:text-zinc-400 shrink-0">{fmt(currentTime)} / {fmt(duration)}</span>
      </div>
      <audio ref={audioRef} src={url} preload="metadata" />
    </div>
  );
}

function VideoPlayer({
  url,
  autoPlay = false,
  startTime = 0,
  endTime = 0,
}: {
  url: string;
  autoPlay?: boolean;
  startTime?: number;
  endTime?: number;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hasSeekedRef = useRef(false);
  const hasAutoPlayedRef = useRef(false);
  const startTimeRef = useRef(startTime);
  const endTimeRef = useRef(endTime);
  const autoPlayRef = useRef(autoPlay);

  useEffect(() => {
    startTimeRef.current = startTime;
    endTimeRef.current = endTime;
    autoPlayRef.current = autoPlay;
  }, [startTime, endTime, autoPlay]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    hasSeekedRef.current = false;
    hasAutoPlayedRef.current = false;

    const seekIfNeeded = () => {
      if (startTimeRef.current > 0 && !hasSeekedRef.current) {
        try {
          video.currentTime = startTimeRef.current;
          hasSeekedRef.current = true;
        } catch {}
      }
    };

    const handleCanPlay = () => {
      seekIfNeeded();

      if (autoPlayRef.current && !hasAutoPlayedRef.current) {
        hasAutoPlayedRef.current = true;
        video.play().catch(() => {});
      }
    };

    const handleTimeUpdate = () => {
      if (endTimeRef.current > 0 && video.currentTime >= endTimeRef.current) {
        video.pause();
        try {
          video.currentTime = endTimeRef.current;
        } catch {}
      }
    };

    video.addEventListener("loadedmetadata", seekIfNeeded);
    video.addEventListener("canplay", handleCanPlay);
    video.addEventListener("timeupdate", handleTimeUpdate);

    return () => {
      video.removeEventListener("loadedmetadata", seekIfNeeded);
      video.removeEventListener("canplay", handleCanPlay);
      video.removeEventListener("timeupdate", handleTimeUpdate);
    };
  }, [url]);

  return (
    <div
      className="mx-auto flex w-full items-center justify-center overflow-hidden rounded-xl bg-black"
      style={{ height: "min(62dvh, 560px)" }}
    >
      <video
        ref={videoRef}
        controls
        src={url}
        preload="metadata"
        playsInline
        className="h-full w-full object-contain"
      >
        Tu navegador no soporta reproducción de video.
      </video>
    </div>
  );
}

function MidiPlayer({ url, autoPlay = false }: { url: string; autoPlay?: boolean }) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [isLoaded, setIsLoaded] = useState(false);
  const [error, setError] = useState("");

  const synthRef = useRef<any>(null);
  const midiDataRef = useRef<any>(null);
  const startFromRef = useRef(0);
  const animationRef = useRef<number | null>(null);
  const scheduledIdsRef = useRef<number[]>([]);
  const autoPlayTriggeredRef = useRef(false);
  const clockRef = useRef({ from: 0, t0: 0 });

  const now = () => clockRef.current.from + (Tone.now() - clockRef.current.t0);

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
    return () => { cancelled = true; cleanup(); };
  }, [url]);

  useEffect(() => {
    if (autoPlay && !autoPlayTriggeredRef.current && isLoaded) {
      autoPlayTriggeredRef.current = true;
      handlePlay();
    }
  }, [autoPlay, isLoaded]);

  useEffect(() => {
    if (!isPlaying) return;
    let raf: number;
    const tick = () => {
      if (!midiDataRef.current) return;
      setCurrentTime(Math.min(midiDataRef.current.duration, now()));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying]);

  const cleanup = () => {
    scheduledIdsRef.current.forEach((id) => Tone.Transport.clear(id));
    scheduledIdsRef.current = [];
    Tone.Transport.stop();
    Tone.Transport.cancel();
    if (synthRef.current) {
      synthRef.current.dispose();
      synthRef.current = null;
    }
  };

  const scheduleNotesFrom = (fromTime: number) => {
    if (!midiDataRef.current || !synthRef.current) return;
    scheduledIdsRef.current.forEach((id) => Tone.Transport.clear(id));
    scheduledIdsRef.current = [];

    const midi = midiDataRef.current;
    midi.tracks.forEach((track: any) => {
      track.notes.forEach((note: any) => {
        if (note.time >= fromTime - 0.05) {
          const offsetTime = note.time - fromTime;
          const id = Tone.Transport.schedule((time) => {
            synthRef.current?.triggerAttackRelease(note.name, note.duration, time, note.velocity);
          }, offsetTime);
          scheduledIdsRef.current.push(id);
        }
      });
    });

    const remainingDuration = midi.duration - fromTime;
    if (remainingDuration > 0) {
      const endId = Tone.Transport.schedule(() => {
        setIsPlaying(false);
        startFromRef.current = 0;
        clockRef.current = { from: 0, t0: Tone.now() };
        setCurrentTime(0);
        Tone.Transport.stop();
        Tone.Transport.position = 0;
      }, remainingDuration);
      scheduledIdsRef.current.push(endId);
    }
  };

  const handlePlay = async () => {
    if (!midiDataRef.current) return;
    await Tone.start();
    if (Tone.getContext().state !== "running") await Tone.getContext().resume();
    if (!synthRef.current) {
      synthRef.current = new Tone.PolySynth(Tone.Synth).toDestination();
      synthRef.current.volume.value = -8;
    }
    const fromTime = startFromRef.current;
    Tone.Transport.stop();
    Tone.Transport.cancel();
    Tone.Transport.position = 0;

    scheduleNotesFrom(fromTime);
    clockRef.current = { from: fromTime, t0: Tone.now() };
    Tone.Transport.start();
    setIsPlaying(true);
  };

  const handlePause = () => {
    if (!isPlaying) return;
    Tone.Transport.pause();
    startFromRef.current = now();
    setIsPlaying(false);
  };

  const handleStop = () => {
    cleanup();
    setIsPlaying(false);
    startFromRef.current = 0;
    clockRef.current = { from: 0, t0: Tone.now() };
    setCurrentTime(0);
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const newTime = Math.max(0, Math.min(1, x / rect.width)) * duration;

    if (isPlaying) {
      Tone.Transport.pause();
      startFromRef.current = newTime;
      if (!synthRef.current) {
        synthRef.current = new Tone.PolySynth(Tone.Synth).toDestination();
        synthRef.current.volume.value = -8;
      }
      Tone.Transport.stop();
      Tone.Transport.cancel();
      Tone.Transport.position = 0;
      scheduleNotesFrom(newTime);
      clockRef.current = { from: newTime, t0: Tone.now() };
      Tone.Transport.start();
    } else {
      startFromRef.current = newTime;
    }
    setCurrentTime(newTime);
  };

  if (error) return <p className="text-sm text-red-500">{error}</p>;
  if (!isLoaded) return (<div className="flex items-center gap-2 text-sm text-zinc-500"><div className="h-3 w-3 animate-spin rounded-full border-2 border-violet-600 border-t-transparent" /> Cargando MIDI...</div>);

  return (
    <div className="space-y-2 rounded-lg bg-zinc-100 p-3 dark:bg-zinc-800">
      <div className="flex items-center gap-2">
        <button onClick={isPlaying ? handlePause : handlePlay} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-violet-600 text-white transition hover:bg-violet-700 active:scale-95" aria-label={isPlaying ? "Pausar" : "Reproducir"}>
          {isPlaying ? "⏸" : "▶"}
        </button>
        <button onClick={handleStop} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-zinc-300 text-zinc-700 transition hover:bg-zinc-400 dark:bg-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-600" aria-label="Detener">⏹</button>
        <div className="flex-1 h-1.5 cursor-pointer overflow-hidden rounded-full bg-zinc-300 dark:bg-zinc-700" onClick={handleSeek}>
          <div className="h-full rounded-full bg-violet-600 transition-all duration-100" style={{ width: `${duration > 0 ? (currentTime / duration) * 100 : 0}%` }} />
        </div>
        <span className="font-mono text-xs tabular-nums text-zinc-600 dark:text-zinc-400 shrink-0">{fmt(currentTime)} / {fmt(duration)}</span>
        <span className="text-xs text-zinc-500 shrink-0">🎹</span>
      </div>
    </div>
  );
}

export function AttachmentPreview({ attachment, autoPlay = false, startTime = 0, endTime = 0 }: { attachment: Attachment; autoPlay?: boolean; startTime?: number; endTime?: number }) {
  const url = attachment.localUrl || attachment.url;

  switch (attachment.type) {
    case "pdf":
      if (attachment.localUrl) {
        return <iframe src={attachment.localUrl} className="h-96 w-full rounded-lg border border-zinc-200 dark:border-zinc-700" title={attachment.name} />;
      }
      return (
        <div className="max-h-96 overflow-y-auto rounded-lg border border-zinc-200 bg-white p-4 text-sm dark:border-zinc-700 dark:bg-zinc-900">
          <p className="whitespace-pre-wrap leading-relaxed text-zinc-700 dark:text-zinc-300">{attachment.text || "Texto no disponible"}</p>
        </div>
      );
    case "audio":
        if (!url) return <p className="text-xs text-zinc-500">Audio no disponible</p>;
        return <AudioPlayer url={url} autoPlay={autoPlay} startTime={startTime} endTime={endTime} />;
    case "video":
        if (!url) return <p className="text-xs text-zinc-500">Video no disponible</p>;
        return <VideoPlayer url={url} autoPlay={autoPlay} startTime={startTime} endTime={endTime} />;
    case "midi":
      if (!url) return <p className="text-xs text-zinc-500">MIDI no disponible</p>;
      return <MidiPlayer url={url} autoPlay={autoPlay} />;
    default:
      return <p className="text-xs text-zinc-500">Tipo de archivo no soportado</p>;
  }
}*/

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

const fmt = (s: number) => {
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, "0")}`;
};

function AudioPlayer({ url, autoPlay = false, startTime = 0, endTime = 0 }: { url: string; autoPlay?: boolean; startTime?: number; endTime?: number }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const autoPlayTriggeredRef = useRef(false);
  const hasSeekedRef = useRef(false);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    setLoadError(false);

    const onLoaded = () => {
      setDuration(audio.duration || 0);
      // Buscar el tiempo inicial una vez que los metadatos cargan
      if (startTime > 0 && !hasSeekedRef.current) {
        audio.currentTime = startTime;
        hasSeekedRef.current = true;
        setCurrentTime(startTime);
      }
    };
    const onTime = () => {
        const t = audio.currentTime;
        setCurrentTime(t);
        // Detener automáticamente si hay endTime definido y llegamos a él
        if (endTime > 0 && t >= endTime) {
            audio.pause();
            audio.currentTime = endTime;
        }
    };
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    const onEnded = () => setIsPlaying(false);
    // El enlace de la nube no carga: se avisa en vez de dejar el reproductor en 0:00
    const onError = () => setLoadError(true);

    audio.addEventListener("loadedmetadata", onLoaded);
    audio.addEventListener("timeupdate", onTime);
    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("error", onError);

    return () => {
      audio.removeEventListener("loadedmetadata", onLoaded);
      audio.removeEventListener("timeupdate", onTime);
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("error", onError);
    };
  }, [url, startTime]);

  useEffect(() => {
    if (autoPlay && !autoPlayTriggeredRef.current && audioRef.current && duration > 0) {
      autoPlayTriggeredRef.current = true;
      audioRef.current.play().catch(() => {});
    }
  }, [autoPlay, duration]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) audio.play().catch(() => {});
    else audio.pause();
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    const audio = audioRef.current;
    if (!audio || !duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    audio.currentTime = (x / rect.width) * duration;
  };

  if (loadError) return <p className="text-sm text-red-500">No se pudo cargar el audio desde la nube.</p>;

  return (
    <div className="space-y-2 rounded-lg bg-zinc-100 p-3 dark:bg-zinc-800">
      <div className="flex items-center gap-2">
        <button onClick={togglePlay} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-violet-600 text-white transition hover:bg-violet-700 active:scale-95" aria-label={isPlaying ? "Pausar" : "Reproducir"}>
          {isPlaying ? "⏸" : "▶"}
        </button>
        <div className="flex-1 h-1.5 cursor-pointer overflow-hidden rounded-full bg-zinc-300 dark:bg-zinc-700" onClick={handleSeek}>
          <div className="h-full rounded-full bg-violet-600 transition-all duration-100" style={{ width: `${duration > 0 ? (currentTime / duration) * 100 : 0}%` }} />
        </div>
        <span className="font-mono text-xs tabular-nums text-zinc-600 dark:text-zinc-400 shrink-0">{fmt(currentTime)} / {fmt(duration)}</span>
      </div>
      <audio ref={audioRef} src={url} preload="metadata" />
    </div>
  );
}

function VideoPlayer({
  url,
  autoPlay = false,
  startTime = 0,
  endTime = 0,
}: {
  url: string;
  autoPlay?: boolean;
  startTime?: number;
  endTime?: number;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [loadError, setLoadError] = useState(false);
  const hasSeekedRef = useRef(false);
  const hasAutoPlayedRef = useRef(false);
  const startTimeRef = useRef(startTime);
  const endTimeRef = useRef(endTime);
  const autoPlayRef = useRef(autoPlay);

  useEffect(() => {
    startTimeRef.current = startTime;
    endTimeRef.current = endTime;
    autoPlayRef.current = autoPlay;
  }, [startTime, endTime, autoPlay]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    setLoadError(false);
    hasSeekedRef.current = false;
    hasAutoPlayedRef.current = false;

    const seekIfNeeded = () => {
      if (startTimeRef.current > 0 && !hasSeekedRef.current) {
        try {
          video.currentTime = startTimeRef.current;
          hasSeekedRef.current = true;
        } catch {}
      }
    };

    const handleCanPlay = () => {
      seekIfNeeded();

      if (autoPlayRef.current && !hasAutoPlayedRef.current) {
        hasAutoPlayedRef.current = true;
        video.play().catch(() => {});
      }
    };

    const handleTimeUpdate = () => {
      if (endTimeRef.current > 0 && video.currentTime >= endTimeRef.current) {
        video.pause();
        try {
          video.currentTime = endTimeRef.current;
        } catch {}
      }
    };

    // El enlace de la nube no carga: se avisa en vez de dejar la pantalla en negro
    const handleError = () => setLoadError(true);

    video.addEventListener("loadedmetadata", seekIfNeeded);
    video.addEventListener("canplay", handleCanPlay);
    video.addEventListener("timeupdate", handleTimeUpdate);
    video.addEventListener("error", handleError);

    return () => {
      video.removeEventListener("loadedmetadata", seekIfNeeded);
      video.removeEventListener("canplay", handleCanPlay);
      video.removeEventListener("timeupdate", handleTimeUpdate);
      video.removeEventListener("error", handleError);
    };
  }, [url]);

  if (loadError) return <p className="text-sm text-red-500">No se pudo cargar el video desde la nube.</p>;

  return (
    <div
      className="mx-auto flex w-full items-center justify-center overflow-hidden rounded-xl bg-black"
      style={{ height: "min(62dvh, 560px)" }}
    >
      <video
        ref={videoRef}
        controls
        src={url}
        preload="metadata"
        playsInline
        className="h-full w-full object-contain"
      >
        Tu navegador no soporta reproducción de video.
      </video>
    </div>
  );
}

function MidiPlayer({ url, autoPlay = false }: { url: string; autoPlay?: boolean }) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [isLoaded, setIsLoaded] = useState(false);
  const [error, setError] = useState("");

  const synthRef = useRef<any>(null);
  const midiDataRef = useRef<any>(null);
  const startFromRef = useRef(0);
  const animationRef = useRef<number | null>(null);
  const scheduledIdsRef = useRef<number[]>([]);
  const autoPlayTriggeredRef = useRef(false);
  const clockRef = useRef({ from: 0, t0: 0 });

  const now = () => clockRef.current.from + (Tone.now() - clockRef.current.t0);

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
    return () => { cancelled = true; cleanup(); };
  }, [url]);

  useEffect(() => {
    if (autoPlay && !autoPlayTriggeredRef.current && isLoaded) {
      autoPlayTriggeredRef.current = true;
      handlePlay();
    }
  }, [autoPlay, isLoaded]);

  useEffect(() => {
    if (!isPlaying) return;
    let raf: number;
    const tick = () => {
      if (!midiDataRef.current) return;
      setCurrentTime(Math.min(midiDataRef.current.duration, now()));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying]);

  const cleanup = () => {
    scheduledIdsRef.current.forEach((id) => Tone.Transport.clear(id));
    scheduledIdsRef.current = [];
    Tone.Transport.stop();
    Tone.Transport.cancel();
    if (synthRef.current) {
      synthRef.current.dispose();
      synthRef.current = null;
    }
  };

  const scheduleNotesFrom = (fromTime: number) => {
    if (!midiDataRef.current || !synthRef.current) return;
    scheduledIdsRef.current.forEach((id) => Tone.Transport.clear(id));
    scheduledIdsRef.current = [];

    const midi = midiDataRef.current;
    midi.tracks.forEach((track: any) => {
      track.notes.forEach((note: any) => {
        if (note.time >= fromTime - 0.05) {
          const offsetTime = note.time - fromTime;
          const id = Tone.Transport.schedule((time) => {
            synthRef.current?.triggerAttackRelease(note.name, note.duration, time, note.velocity);
          }, offsetTime);
          scheduledIdsRef.current.push(id);
        }
      });
    });

    const remainingDuration = midi.duration - fromTime;
    if (remainingDuration > 0) {
      const endId = Tone.Transport.schedule(() => {
        setIsPlaying(false);
        startFromRef.current = 0;
        clockRef.current = { from: 0, t0: Tone.now() };
        setCurrentTime(0);
        Tone.Transport.stop();
        Tone.Transport.position = 0;
      }, remainingDuration);
      scheduledIdsRef.current.push(endId);
    }
  };

  const handlePlay = async () => {
    if (!midiDataRef.current) return;
    await Tone.start();
    if (Tone.getContext().state !== "running") await Tone.getContext().resume();
    if (!synthRef.current) {
      synthRef.current = new Tone.PolySynth(Tone.Synth).toDestination();
      synthRef.current.volume.value = -8;
    }
    const fromTime = startFromRef.current;
    Tone.Transport.stop();
    Tone.Transport.cancel();
    Tone.Transport.position = 0;

    scheduleNotesFrom(fromTime);
    clockRef.current = { from: fromTime, t0: Tone.now() };
    Tone.Transport.start();
    setIsPlaying(true);
  };

  const handlePause = () => {
    if (!isPlaying) return;
    Tone.Transport.pause();
    startFromRef.current = now();
    setIsPlaying(false);
  };

  const handleStop = () => {
    cleanup();
    setIsPlaying(false);
    startFromRef.current = 0;
    clockRef.current = { from: 0, t0: Tone.now() };
    setCurrentTime(0);
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const newTime = Math.max(0, Math.min(1, x / rect.width)) * duration;

    if (isPlaying) {
      Tone.Transport.pause();
      startFromRef.current = newTime;
      if (!synthRef.current) {
        synthRef.current = new Tone.PolySynth(Tone.Synth).toDestination();
        synthRef.current.volume.value = -8;
      }
      Tone.Transport.stop();
      Tone.Transport.cancel();
      Tone.Transport.position = 0;
      scheduleNotesFrom(newTime);
      clockRef.current = { from: newTime, t0: Tone.now() };
      Tone.Transport.start();
    } else {
      startFromRef.current = newTime;
    }
    setCurrentTime(newTime);
  };

  if (error) return <p className="text-sm text-red-500">{error}</p>;
  if (!isLoaded) return (<div className="flex items-center gap-2 text-sm text-zinc-500"><div className="h-3 w-3 animate-spin rounded-full border-2 border-violet-600 border-t-transparent" /> Cargando MIDI...</div>);

  return (
    <div className="space-y-2 rounded-lg bg-zinc-100 p-3 dark:bg-zinc-800">
      <div className="flex items-center gap-2">
        <button onClick={isPlaying ? handlePause : handlePlay} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-violet-600 text-white transition hover:bg-violet-700 active:scale-95" aria-label={isPlaying ? "Pausar" : "Reproducir"}>
          {isPlaying ? "⏸" : "▶"}
        </button>
        <button onClick={handleStop} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-zinc-300 text-zinc-700 transition hover:bg-zinc-400 dark:bg-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-600" aria-label="Detener">⏹</button>
        <div className="flex-1 h-1.5 cursor-pointer overflow-hidden rounded-full bg-zinc-300 dark:bg-zinc-700" onClick={handleSeek}>
          <div className="h-full rounded-full bg-violet-600 transition-all duration-100" style={{ width: `${duration > 0 ? (currentTime / duration) * 100 : 0}%` }} />
        </div>
        <span className="font-mono text-xs tabular-nums text-zinc-600 dark:text-zinc-400 shrink-0">{fmt(currentTime)} / {fmt(duration)}</span>
        <span className="text-xs text-zinc-500 shrink-0">🎹</span>
      </div>
    </div>
  );
}

export function AttachmentPreview({ attachment, autoPlay = false, startTime = 0, endTime = 0 }: { attachment: Attachment; autoPlay?: boolean; startTime?: number; endTime?: number }) {
  // localUrl (blob:) solo existe mientras la página está abierta; url es el enlace firmado de la nube
  const url = attachment.localUrl || attachment.url;
  // Un archivo sin ningún enlace es uno que nunca llegó a la nube
  const sinArchivo = (que: string) => (
    <p className="text-xs text-zinc-500">{que} no disponible: este archivo no quedó guardado en la nube. Vuelve a añadirlo a la tarea.</p>
  );

  switch (attachment.type) {
    case "pdf":
      if (url) {
        return <iframe src={url} className="h-96 w-full rounded-lg border border-zinc-200 dark:border-zinc-700" title={attachment.name} />;
      }
      return (
        <div className="max-h-96 overflow-y-auto rounded-lg border border-zinc-200 bg-white p-4 text-sm dark:border-zinc-700 dark:bg-zinc-900">
          <p className="whitespace-pre-wrap leading-relaxed text-zinc-700 dark:text-zinc-300">{attachment.text || "Texto no disponible"}</p>
        </div>
      );
    case "audio":
        if (!url) return sinArchivo("Audio");
        return <AudioPlayer url={url} autoPlay={autoPlay} startTime={startTime} endTime={endTime} />;
    case "video":
        if (!url) return sinArchivo("Video");
        return <VideoPlayer url={url} autoPlay={autoPlay} startTime={startTime} endTime={endTime} />;
    case "midi":
        if (!url) return sinArchivo("MIDI");
        return <MidiPlayer url={url} autoPlay={autoPlay} />;
    default:
        return <p className="text-xs text-zinc-500">Tipo de archivo no soportado</p>;
  }
}