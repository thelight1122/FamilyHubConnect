// Family photos and voice memos need server-side media storage, which the
// family server (PHP API) does not have yet. Until it does, no media links
// resolve and uploads are refused by the hooks that would make them.
export async function signedMediaUrls(paths: (string | null | undefined)[]): Promise<Record<string, string>> {
  void paths;
  return {};
}
