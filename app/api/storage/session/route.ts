/*import { NextRequest, NextResponse, connection } from "next/server";
import { DeleteObjectCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { b2Ready, bucket, getS3, prefixFor, validId } from "../../../../lib/b2";

const notReady = () =>
  NextResponse.json({ error: "El almacenamiento en la nube no está configurado." }, { status: 503 });

export async function POST(req: NextRequest) {
  if (!b2Ready()) return notReady();
  try {
    const b = await req.json();
    if (!validId(b.id)) return NextResponse.json({ error: "Id no válido." }, { status: 400 });

    const prefix = prefixFor(b.id);
    if (typeof b.audioKey !== "string" || !b.audioKey.startsWith(prefix)) {
      return NextResponse.json({ error: "Audio no válido." }, { status: 400 });
    }

    const transcription = String(b.transcription || "");
    const title = String(b.title || "Sesión sin nombre").slice(0, 120);
    const createdAt = String(b.createdAt || new Date().toISOString());
    const duration = Number(b.duration) || 0;
    
    const tags = Array.isArray(b.tags) ? b.tags.map((t: string) => String(t).trim()).filter((t: string) => t.length > 0) : [];
    
        const attachments = (Array.isArray(b.attachments) ? b.attachments : [])
      .slice(0, 30)
      .map((a: any) => ({
        id: String(a.id || "").slice(0, 40),
        name: String(a.name || "").slice(0, 200),
        type: ["pdf", "audio", "video", "midi"].includes(a.type) ? a.type : "audio",
        size: Number(a.size) || 0,
        b2Key: typeof a.b2Key === "string" && a.b2Key.startsWith(prefix) ? a.b2Key : undefined,
        text: typeof a.text === "string" ? a.text.slice(0, 500000) : undefined,
        pages: Number(a.pages) || undefined,
        // ← NUEVOS CAMPOS PARA SOPORTAR TRANSCRIPCIÓN DE VIDEOS/AUDIOS
        transcription: typeof a.transcription === "string" ? a.transcription.slice(0, 500000) : undefined,
        segments: (Array.isArray(a.segments) ? a.segments : []).map((s: any) => ({
          start: Number(s.start) || 0,
          end: Number(s.end) || 0,
          text: String(s.text || "").slice(0, 2000),
        })),
        audioDuration: Number(a.audioDuration) || undefined,
      }));

    const markers = (Array.isArray(b.markers) ? b.markers : [])
      .slice(0, 100)
      .map((m: any) => ({
        id: Number(m.id) || 0,
        start: Number(m.start) || 0,
        end: Number(m.end) || 0,
        title: String(m.title || "").slice(0, 200),
        summary: String(m.summary || "").slice(0, 1000),
      }));

    // CORRECCIÓN: Se agregó "markers" a la lista blanca
    const history = (Array.isArray(b.history) ? b.history : [])
      .slice(-200)
      .map((h: any) => ({
        id: String(h.id || "").slice(0, 40),
        timestamp: String(h.timestamp || new Date().toISOString()),
        type: ["qa", "task", "note", "system_update", "quiz", "markers", "marks"].includes(h.type) ? h.type : "note",
        title: String(h.title || "").slice(0, 200),
        content: String(h.content || "").slice(0, 10000),
      }));

    const segments = (Array.isArray(b.segments) ? b.segments : []).map((s: any) => ({
      start: Number(s.start) || 0,
      end: Number(s.end) || 0,
      text: String(s.text || "").slice(0, 2000),
    }));
    
    const peaks = (Array.isArray(b.peaks) ? b.peaks : []).map((p: any) =>
      Math.max(0, Math.min(100, Math.round(Number(p) || 0)))
    );

    const data = {
      id: b.id,
      title,
      createdAt,
      audioKey: b.audioKey,
      audioType: String(b.audioType || "").slice(0, 100),
      duration,
      peaks,
      transcription,
      segments,
      tags,
      attachments,
      history,
      markers,
    };

    const info = { 
      id: b.id, 
      title, 
      createdAt, 
      duration, 
      hasTranscript: transcription.length > 0,
      hasMarkers: markers.length > 0,
      tags,
      attachmentCount: attachments.length,
      historyCount: history.length,
    };

    const s3 = getS3();
    await Promise.all([
      s3.send(new PutObjectCommand({ Bucket: bucket(), Key: `${prefix}data.json`, Body: JSON.stringify(data), ContentType: "application/json" })),
      s3.send(new PutObjectCommand({ Bucket: bucket(), Key: `${prefix}info.json`, Body: JSON.stringify(info), ContentType: "application/json" })),
    ]);

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "No se pudo guardar la sesión." }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  await connection();
  if (!b2Ready()) return notReady();
  const id = req.nextUrl.searchParams.get("id");
  if (!validId(id)) return NextResponse.json({ error: "Id no válido." }, { status: 400 });

  try {
    const s3 = getS3();
    const prefix = prefixFor(id);
    const obj = await s3.send(new GetObjectCommand({ Bucket: bucket(), Key: `${prefix}data.json` }));
    const data = JSON.parse(await (obj.Body as any).transformToString());

    const audioUrl = await getSignedUrl(
      s3,
      new GetObjectCommand({ Bucket: bucket(), Key: data.audioKey }),
      { expiresIn: 3600 }
    );

    const attachmentsWithUrls = await Promise.all(
      (data.attachments || []).map(async (att: any) => {
        if (att.b2Key) {
          try {
            const url = await getSignedUrl(
              s3,
              new GetObjectCommand({ Bucket: bucket(), Key: att.b2Key }),
              { expiresIn: 3600 }
            );
            return { ...att, url };
          } catch (e) {
            return { ...att, url: null };
          }
        }
        return att;
      })
    );

    return NextResponse.json({ 
      ...data, 
      audioUrl, 
      attachments: attachmentsWithUrls 
    });
  } catch (err: any) {
    if (err?.name === "NoSuchKey") {
      return NextResponse.json({ error: "Esta sesión ya no existe." }, { status: 404 });
    }
    console.error(err);
    return NextResponse.json({ error: "No pude abrir esta sesión." }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  if (!b2Ready()) return notReady();
  const id = req.nextUrl.searchParams.get("id");
  if (!validId(id)) return NextResponse.json({ error: "Id no válido." }, { status: 400 });

  try {
    const s3 = getS3();
    const list = await s3.send(new ListObjectsV2Command({ Bucket: bucket(), Prefix: prefixFor(id) }));
    await Promise.all(
      (list.Contents ?? [])
        .filter((o) => o.Key)
        .map((o) => s3.send(new DeleteObjectCommand({ Bucket: bucket(), Key: o.Key as string })))
    );
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "No se pudo borrar la sesión." }, { status: 500 });
  }
}*/

import { NextRequest, NextResponse, connection } from "next/server";
import { DeleteObjectCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { b2Ready, bucket, getS3, prefixFor, validId } from "../../../../lib/b2";

const notReady = () =>
  NextResponse.json({ error: "El almacenamiento en la nube no está configurado." }, { status: 503 });

// Sanitizador compartido: se usa para archivos de apoyo Y para evidencias de tareas
const sanitizeAttachment = (a: any, prefix: string) => ({
  id: String(a?.id || "").slice(0, 40),
  name: String(a?.name || "").slice(0, 200),
  type: ["pdf", "audio", "video", "midi"].includes(a?.type) ? a.type : "audio",
  size: Number(a?.size) || 0,
  b2Key: typeof a?.b2Key === "string" && a.b2Key.startsWith(prefix) ? a.b2Key : undefined,
  text: typeof a?.text === "string" ? a.text.slice(0, 500000) : undefined,
  pages: Number(a?.pages) || undefined,
  transcription: typeof a?.transcription === "string" ? a.transcription.slice(0, 500000) : undefined,
  segments: (Array.isArray(a?.segments) ? a.segments : []).map((s: any) => ({
    start: Number(s?.start) || 0,
    end: Number(s?.end) || 0,
    text: String(s?.text || "").slice(0, 2000),
  })),
  audioDuration: Number(a?.audioDuration) || undefined,
});

export async function POST(req: NextRequest) {
  if (!b2Ready()) return notReady();
  try {
    const b = await req.json();
    if (!validId(b.id)) return NextResponse.json({ error: "Id no válido." }, { status: 400 });

    const prefix = prefixFor(b.id);
    if (typeof b.audioKey !== "string" || !b.audioKey.startsWith(prefix)) {
      return NextResponse.json({ error: "Audio no válido." }, { status: 400 });
    }

    const transcription = String(b.transcription || "");
    const title = String(b.title || "Sesión sin nombre").slice(0, 120);
    const createdAt = String(b.createdAt || new Date().toISOString());
    const duration = Number(b.duration) || 0;

    const tags = Array.isArray(b.tags)
      ? b.tags.map((t: string) => String(t).trim()).filter((t: string) => t.length > 0)
      : [];

    const attachments = (Array.isArray(b.attachments) ? b.attachments : [])
      .slice(0, 30)
      .map((a: any) => sanitizeAttachment(a, prefix));

    const markers = (Array.isArray(b.markers) ? b.markers : [])
      .slice(0, 100)
      .map((m: any) => ({
        id: Number(m.id) || 0,
        start: Number(m.start) || 0,
        end: Number(m.end) || 0,
        title: String(m.title || "").slice(0, 200),
        summary: String(m.summary || "").slice(0, 1000),
      }));

    const history = (Array.isArray(b.history) ? b.history : [])
      .slice(-200)
      .map((h: any) => ({
        id: String(h.id || "").slice(0, 40),
        timestamp: String(h.timestamp || new Date().toISOString()),
        type: ["qa", "task", "note", "system_update", "quiz", "markers", "marks"].includes(h.type) ? h.type : "note",
        title: String(h.title || "").slice(0, 200),
        content: String(h.content || "").slice(0, 10000),
        // Evidencias de tareas: antes se descartaban aquí y por eso no sobrevivían al recargar
        evidences: (Array.isArray(h.evidences) ? h.evidences : [])
          .slice(0, 20)
          .map((e: any) => sanitizeAttachment(e, prefix)),
      }));

    const segments = (Array.isArray(b.segments) ? b.segments : []).map((s: any) => ({
      start: Number(s.start) || 0,
      end: Number(s.end) || 0,
      text: String(s.text || "").slice(0, 2000),
    }));

    const peaks = (Array.isArray(b.peaks) ? b.peaks : []).map((p: any) =>
      Math.max(0, Math.min(100, Math.round(Number(p) || 0)))
    );

    const data = {
      id: b.id,
      title,
      createdAt,
      audioKey: b.audioKey,
      audioType: String(b.audioType || "").slice(0, 100),
      duration,
      peaks,
      transcription,
      segments,
      tags,
      attachments,
      history,
      markers,
    };

    const info = {
      id: b.id,
      title,
      createdAt,
      duration,
      hasTranscript: transcription.length > 0,
      hasMarkers: markers.length > 0,
      tags,
      attachmentCount: attachments.length,
      historyCount: history.length,
    };

    const s3 = getS3();
    await Promise.all([
      s3.send(new PutObjectCommand({ Bucket: bucket(), Key: `${prefix}data.json`, Body: JSON.stringify(data), ContentType: "application/json" })),
      s3.send(new PutObjectCommand({ Bucket: bucket(), Key: `${prefix}info.json`, Body: JSON.stringify(info), ContentType: "application/json" })),
    ]);

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "No se pudo guardar la sesión." }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  await connection();
  if (!b2Ready()) return notReady();
  const id = req.nextUrl.searchParams.get("id");
  if (!validId(id)) return NextResponse.json({ error: "Id no válido." }, { status: 400 });

  try {
    const s3 = getS3();
    const prefix = prefixFor(id);
    const obj = await s3.send(new GetObjectCommand({ Bucket: bucket(), Key: `${prefix}data.json` }));
    const data = JSON.parse(await (obj.Body as any).transformToString());

    const audioUrl = await getSignedUrl(
      s3,
      new GetObjectCommand({ Bucket: bucket(), Key: data.audioKey }),
      { expiresIn: 3600 }
    );

    // Firma la URL de cualquier archivo (adjunto o evidencia) que tenga b2Key
    const signAtt = async (att: any) => {
      if (!att?.b2Key) return att;
      try {
        const url = await getSignedUrl(
          s3,
          new GetObjectCommand({ Bucket: bucket(), Key: att.b2Key }),
          { expiresIn: 3600 }
        );
        return { ...att, url };
      } catch {
        return { ...att, url: null };
      }
    };

    const attachmentsWithUrls = await Promise.all((data.attachments || []).map(signAtt));

    const historyWithUrls = await Promise.all(
      (data.history || []).map(async (h: any) =>
        Array.isArray(h.evidences) && h.evidences.length > 0
          ? { ...h, evidences: await Promise.all(h.evidences.map(signAtt)) }
          : h
      )
    );

    return NextResponse.json({
      ...data,
      audioUrl,
      attachments: attachmentsWithUrls,
      history: historyWithUrls,
    });
  } catch (err: any) {
    if (err?.name === "NoSuchKey") {
      return NextResponse.json({ error: "Esta sesión ya no existe." }, { status: 404 });
    }
    console.error(err);
    return NextResponse.json({ error: "No pude abrir esta sesión." }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  if (!b2Ready()) return notReady();
  const id = req.nextUrl.searchParams.get("id");
  if (!validId(id)) return NextResponse.json({ error: "Id no válido." }, { status: 400 });

  try {
    const s3 = getS3();
    const list = await s3.send(new ListObjectsV2Command({ Bucket: bucket(), Prefix: prefixFor(id) }));
    await Promise.all(
      (list.Contents ?? [])
        .filter((o) => o.Key)
        .map((o) => s3.send(new DeleteObjectCommand({ Bucket: bucket(), Key: o.Key as string })))
    );
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "No se pudo borrar la sesión." }, { status: 500 });
  }
}