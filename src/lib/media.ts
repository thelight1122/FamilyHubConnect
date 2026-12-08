import { runtimeConfig } from '../config/runtime';

// Family photos and voice memos are stored by the PHP API outside the web root,
// under paths "<family_id>/<media_id>". The API serves each file only to a
// signed-in member of that family (the session cookie travels with the
// request), so a link is just the API address of the file.
const MEDIA_ID = /^[a-f0-9]{32}$/;

export function mediaUrl(path: string | null | undefined): string | null {
  const id = path?.split('/')[1];
  return id && MEDIA_ID.test(id) ? `${runtimeConfig.apiBaseUrl}/api/family/media/${id}` : null;
}

export async function signedMediaUrls(paths: (string | null | undefined)[]): Promise<Record<string, string>> {
  const urls: Record<string, string> = {};
  for (const path of paths) {
    const url = mediaUrl(path);
    if (path && url) urls[path] = url;
  }
  return urls;
}

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

export function isSupportedFamilyPhoto(file: Blob): boolean {
  return PHOTO_TYPES.includes(file.type);
}
