import type { PostgrestError } from '@supabase/supabase-js';
import { supabase } from './supabase';

// Family photos and voice memos live in the private "family-media" bucket
// under "<family_id>/...". The database only lets family members read and
// upload there, so links are short-lived signed URLs, never public ones.
const BUCKET = 'family-media';
const LINK_SECONDS = 60 * 60;

export type UploadResult = { ok: true; path: string } | { ok: false; message: string };

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mp4': 'm4a',
  'audio/mpeg': 'mp3',
};

export function isSupportedFamilyPhoto(file: Blob): boolean {
  return file.type.startsWith('image/') && Object.hasOwn(EXTENSIONS, file.type);
}

export async function uploadFamilyMedia(familyId: string, file: Blob): Promise<UploadResult> {
  if (!supabase) return { ok: false, message: 'Media needs Supabase sign-in.' };
  const type = file.type.split(';')[0];
  const extension = EXTENSIONS[type];
  if (!extension) return { ok: false, message: 'That file type is not supported.' };

  const path = `${familyId}/${crypto.randomUUID()}.${extension}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: type, upsert: false });
  return error ? { ok: false, message: 'Could not upload the media. Check your connection and file size, then try again.' } : { ok: true, path };
}

async function removeUploadedMedia(path: string): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { data, error } = await supabase.storage.from(BUCKET).remove([path]);
    return !error && data.some((object) => object.name === path);
  } catch {
    return false;
  }
}

export async function saveFamilyMedia(
  familyId: string,
  file: Blob,
  insert: (path: string) => PromiseLike<{ error: PostgrestError | null }>,
  isAttached: (path: string) => Promise<boolean>,
): Promise<{ error: { message: string } | null }> {
  const upload = await uploadFamilyMedia(familyId, file);
  if (!upload.ok) return { error: { message: upload.message } };

  // A connection failure can happen after the database committed the insert.
  const result = await Promise.resolve().then(() => insert(upload.path)).catch(() => null);
  if (result && !result.error) return { error: null };

  const rejection = result?.error;
  if (rejection && /^(?:2[23][0-9A-Z]{3}|42501|40001|40P01|P0001)$/.test(rejection.code)) {
    const removed = await removeUploadedMedia(upload.path);
    const message = removed
      ? 'Could not save the media entry. The upload was removed. Check your draft and try again.'
      : 'Could not save the media entry. Upload cleanup could not be confirmed.';
    return { error: { message } };
  }

  if (await Promise.resolve().then(() => isAttached(upload.path)).catch(() => false)) return { error: null };
  return { error: { message: 'Could not confirm whether the media was saved. Check the library before trying again.' } };
}

// Resolves storage paths to signed URLs, skipping any that fail.
export async function signedMediaUrls(paths: (string | null | undefined)[]): Promise<Record<string, string>> {
  const unique = [...new Set(paths.filter((p): p is string => Boolean(p)))];
  if (!supabase || unique.length === 0) return {};
  const { data } = await supabase.storage.from(BUCKET).createSignedUrls(unique, LINK_SECONDS);
  return Object.fromEntries((data ?? []).filter((d) => d.signedUrl && d.path).map((d) => [d.path as string, d.signedUrl as string]));
}
