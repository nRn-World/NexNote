import { getBytes, getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { storage } from '../firebase';
import { Note } from '../types';
import { parseNoteCode } from './utils';

/** Keep Firestore documents comfortably below the 1 MiB (1,048,576 byte) limit. */
export const CODE_FIRESTORE_BYTE_LIMIT = 700_000;
const STORAGE_MAX_CODE_BYTES = 5 * 1024 * 1024;
const textEncoder = new TextEncoder();

export function utf8ByteLength(value: string): number {
  return textEncoder.encode(value).length;
}

export interface StoredCodeLocation {
  path: string;
  url: string;
}

/** Uploads oversized note code JSON to Firebase Storage so Firestore never hits the 1 MiB cap. */
export async function uploadNoteCodeToStorage(
  uid: string,
  noteId: string,
  code: NonNullable<Note['code']>,
): Promise<StoredCodeLocation> {
  const serialized = JSON.stringify(code);
  const bytes = utf8ByteLength(serialized);
  if (bytes >= STORAGE_MAX_CODE_BYTES) {
    throw Object.assign(
      new Error('Code exceeds the 5 MB cloud storage limit.'),
      { code: 'nexnote/code-too-large' },
    );
  }
  const path = `users/${uid}/notes/${noteId}/code.json`;
  const storageRef = ref(storage, path);
  const blob = new Blob([serialized], { type: 'application/json' });
  await uploadBytes(storageRef, blob, { contentType: 'application/json' });
  const url = await getDownloadURL(storageRef);
  return { path, url };
}

/** Downloads offloaded note code JSON from Firebase Storage. */
export async function downloadNoteCodeFromStorage(
  path?: string,
  url?: string,
): Promise<Note['code'] | undefined> {
  if (!path && !url) return undefined;
  let text = '';
  if (path) {
    try {
      const buffer = await getBytes(ref(storage, path), STORAGE_MAX_CODE_BYTES);
      text = new TextDecoder().decode(buffer);
    } catch (err) {
      if (!url) throw err;
    }
  }
  if (!text && url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Storage fetch failed (${res.status})`);
    text = await res.text();
  }
  return parseNoteCode(text);
}

/** Produces an actionable toast message when saving a note fails. */
export function getSaveNoteErrorMessage(error: unknown): string {
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const msg = error instanceof Error ? error.message : String(error || '');
  if (code === 'nexnote/code-too-large') {
    return 'Koden är större än 5 MB och kan inte sparas i molnet.';
  }
  if (/exceeds the maximum allowed size|longer than 1048|invalid-argument/i.test(msg) || code === 'invalid-argument') {
    return 'Anteckningen är för stor för databasen (max 1 MB per dokument).';
  }
  if (code === 'permission-denied' || code === 'storage/unauthorized') {
    return 'Behörighet nekades. Logga ut och in igen och försök spara.';
  }
  if (code === 'unavailable' || /offline|network/i.test(msg)) {
    return 'Nätverksfel. Kontrollera internetanslutningen och försök igen.';
  }
  return 'Could not save the note.';
}
