/*import { NextRequest, NextResponse } from "next/server";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { b2Ready, bucket, getS3, prefixFor, validId } from "../../../../lib/b2";

const EXTS = ["webm", "m4a", "mp3", "wav", "ogg", "bin"];

export async function POST(req: NextRequest) {
  if (!b2Ready()) {
    return NextResponse.json({ error: "El almacenamiento en la nube no está configurado." }, { status: 503 });
  }
  try {
    const { id, contentType, ext } = await req.json();
    if (!validId(id)) return NextResponse.json({ error: "Id no válido." }, { status: 400 });

    const safeExt = EXTS.includes(ext) ? ext : "bin";
    const key = `${prefixFor(id)}audio.${safeExt}`;
    const type = String(contentType || "application/octet-stream").slice(0, 100);

    const url = await getSignedUrl(
      getS3(),
      new PutObjectCommand({ Bucket: bucket(), Key: key, ContentType: type }),
      { expiresIn: 3600 }
    );
    return NextResponse.json({ url, key });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "No se pudo preparar el guardado." }, { status: 500 });
  }
}*/

import { NextRequest, NextResponse } from "next/server";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { b2Ready, bucket, getS3, prefixFor, validId } from "../../../../lib/b2";

const EXTS = ["webm", "m4a", "mp3", "wav", "ogg", "bin", "pdf", "mp4", "mid", "midi"];

export async function POST(req: NextRequest) {
  if (!b2Ready()) {
    return NextResponse.json({ error: "El almacenamiento en la nube no está configurado." }, { status: 503 });
  }
  
  try {
    // CORRECCIÓN: Desestructurar 'sessionId' en lugar de 'id' para coincidir con el frontend
    const { sessionId, contentType, ext, filename } = await req.json();
    
    if (!validId(sessionId)) {
      return NextResponse.json({ error: "Id de sesión no válido." }, { status: 400 });
    }

    const safeExt = EXTS.includes(ext) ? ext : "bin";
    
    // Sanitizar nombre para evitar caracteres raros o traversals, pero mantenerlo dentro del prefijo de la sesión
    const safeFilename = filename 
      ? String(filename).replace(/[^a-zA-Z0-9._-]/g, "_") 
      : `audio.${safeExt}`;
      
    // Todos los archivos de una sesión caen bajo el mismo prefijo: sessions/{sessionId}/
    const key = `${prefixFor(sessionId)}${safeFilename}`;
    const type = String(contentType || "application/octet-stream").slice(0, 100);

    const url = await getSignedUrl(
      getS3(),
      new PutObjectCommand({ Bucket: bucket(), Key: key, ContentType: type }),
      { expiresIn: 3600 }
    );
    
    // Devolvemos también el contentType firmado para que el frontend lo use en el PUT
    return NextResponse.json({ url, key, contentType: type });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "No se pudo preparar el guardado." }, { status: 500 });
  }
}