import { useEffect, useState } from 'react';
import { signedMediaUrls } from '../lib/media';

// Signed links for a page's media paths, refreshed when the paths change.
export default function useSignedUrls(paths: (string | null | undefined)[]): Record<string, string> {
  return useMediaLinks(paths).urls;
}

export function useMediaLinks(paths: (string | null | undefined)[], scope = '') {
  const [resolved, setResolved] = useState<{ key: string; scope: string; urls: Record<string, string> }>();
  const key = paths.filter(Boolean).sort().join('|');

  useEffect(() => {
    let active = true;
    const finish = (urls: Record<string, string>) => {
      if (active) setResolved({ key, scope, urls });
    };
    signedMediaUrls(key ? key.split('|') : []).then(finish, () => finish({}));
    return () => {
      active = false;
    };
  }, [key, scope]);

  const current = resolved?.key === key && resolved.scope === scope;
  return { urls: current ? resolved.urls : {}, loading: Boolean(key) && !current };
}
