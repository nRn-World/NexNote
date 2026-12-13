import { deleteDoc, doc, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { Note } from '../types';
import { parseNoteCode } from './utils';

/**
 * Firestore enforces 1,048,576 bytes per document (and 1,048,487 bytes per field).
 * Firebase Storage is not provisioned on the Spark plan for this project, so oversized
 * code is gzip-compressed in the browser and, when still >600 KB, split across
 * companion chunk documents in the `notes` collection (`${noteId}__chunk_${i}`).
 */
const INLINE_RAW_LIMIT = 500_000;
const INLINE_GZ_LIMIT = 600_000;
const CHUNK_CHAR_LIMIT = 620_000;
const HISTORY_BYTE_LIMIT = 100_000;
const MAX_CHUNKS = 20;
const textEncoder = new TextEncoder();

export function utf8ByteLength(value: string): number {
  return textEncoder.encode(value).length;
}

function bytesToBase64(bytes: Uint8Array): string {
  const parts: string[] = [];
  const step = 0x2000;
  for (let i = 0; i < bytes.length; i += step) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + step)));
  }
  return btoa(parts.join(''));
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function gzipToBase64(text: string): Promise<string | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
    const buf = await new Response(stream).arrayBuffer();
    return bytesToBase64(new Uint8Array(buf));
  } catch {
    return null;
  }
}

export async function gunzipFromBase64(b64: string): Promise<string> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Browser lacks DecompressionStream support');
  }
  const bytes = base64ToBytes(b64);
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

export function trimHistoryJson(history: Note['history']): string | undefined {
  if (!history || history.length === 0) return undefined;
  let slice = history.slice(0, 10);
  while (slice.length > 0) {
    const json = JSON.stringify(slice);
    if (utf8ByteLength(json) <= HISTORY_BYTE_LIMIT) return json;
    slice = slice.slice(0, slice.length - 1);
  }
  return undefined;
}

export async function writeCodePayloadToFirestore(opts: {
  uid: string;
  note: Note;
  noteData: Record<string, unknown>;
  otherFieldsBytes: number;
  prevChunkCount: number;
}): Promise<number> {
  const { uid, note, noteData, otherFieldsBytes, prevChunkCount } = opts;
  if (!note.code) {
    await deleteExtraCodeChunks(note.id, 0, prevChunkCount);
    return 0;
  }

  const serialized = JSON.stringify(note.code);
  const rawBytes = utf8ByteLength(serialized);

  // Fast path: fits directly inside the main Firestore document uncompressed.
  if (rawBytes <= INLINE_RAW_LIMIT && rawBytes + otherFieldsBytes <= 850_000) {
    noteData.code = serialized;
    await deleteExtraCodeChunks(note.id, 0, prevChunkCount);
    return 0;
  }

  // Second path: gzip-compress into base64 — shrinks 1.5 MB HTML/JS ~4x.
  const compressed = await gzipToBase64(serialized);
  if (compressed && compressed.length <= INLINE_GZ_LIMIT && compressed.length + otherFieldsBytes <= 850_000) {
    noteData.codeGz = compressed;
    await deleteExtraCodeChunks(note.id, 0, prevChunkCount);
    return 0;
  }

  // Third path: split across companion chunk documents in `notes`.
  const payload = compressed ?? serialized;
  const encoding: 'gzip-base64' | 'utf8' = compressed ? 'gzip-base64' : 'utf8';
  const chunks: string[] = [];
  for (let i = 0; i < payload.length; i += CHUNK_CHAR_LIMIT) {
    chunks.push(payload.slice(i, i + CHUNK_CHAR_LIMIT));
  }
  if (chunks.length > MAX_CHUNKS) {
    throw Object.assign(new Error('Code exceeds maximum cloud note size'), { code: 'nexnote/code-too-large' });
  }

  await Promise.all(
    chunks.map((chunkData, idx) =>
      setDoc(doc(db, 'notes', `${note.id}__chunk_${idx}`), {
        uid,
        isCodeChunk: true,
        parentNoteId: note.id,
        chunkIndex: idx,
        data: chunkData,
        isShared: note.isShared || false,
        updatedAt: noteData.updatedAt,
      }),
    ),
  );
  await deleteExtraCodeChunks(note.id, chunks.length, prevChunkCount);

  noteData.codeChunkCount = chunks.length;
  noteData.codeEncoding = encoding;
  return chunks.length;
}

export async function deleteExtraCodeChunks(noteId: string, keepCount: number, prevCount: number): Promise<void> {
  if (prevCount <= keepCount) return;
  const removals: Promise<void>[] = [];
  for (let i = keepCount; i < prevCount; i++) {
    removals.push(deleteDoc(doc(db, 'notes', `${noteId}__chunk_${i}`)).catch(() => undefined));
  }
  await Promise.all(removals);
}

export async function decodeStoredNoteCode(
  payload: string,
  encoding: 'gzip-base64' | 'utf8',
): Promise<Note['code'] | undefined> {
  const json = encoding === 'gzip-base64' ? await gunzipFromBase64(payload) : payload;
  return parseNoteCode(json);
}

export function getSaveNoteErrorMessage(error: unknown): string {
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const msg = error instanceof Error ? error.message : String(error || '');
  if (code === 'nexnote/code-too-large') {
    return 'Koden är för stor för att sparas i molnet (max ~12 MB).';
  }
  if (/exceeds the maximum allowed size|longer than 1048/i.test(msg)) {
    return 'Anteckningen överskrider databasens storleksgräns (1 MB). Kontrollera bilagor eller text.';
  }
  if (code === 'permission-denied') {
    return 'Behörighet nekades i Firestore. Logga ut och in igen.';
  }
  if (code === 'resource-exhausted') {
    return 'Firestore-kvoten är tillfälligt nådd. Försök igen om en stund.';
  }
  if (code === 'unavailable' || /offline|network/i.test(msg)) {
    return 'Nätverksfel. Kontrollera internetanslutningen och försök igen.';
  }
  const detail = code || msg.slice(0, 80);
  return detail ? `Kunde inte spara anteckningen (${detail}).` : 'Kunde inte spara anteckningen.';
}
