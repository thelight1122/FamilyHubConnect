export type Recipe = Readonly<Record<string, string | null>>;
export type Avatar = { recipe: Recipe; revision: string; portraitAssetId: string };
export type Request = { operationId: string; expectedRevision: string | null; recipe: Recipe };
export type Outcome =
  | { kind: 'saved'; avatar: Avatar }
  | { kind: 'conflict'; latest: Avatar | null }
  | { kind: 'rejected'; message: string }
  | { kind: 'pending' };
export type Field = { id: string; label: string; options: readonly { id: string | null; label: string }[] };
export type Catalog = {
  version: string; rendererVersion: string; fields: readonly Field[];
  validate(recipe: Recipe): string | null;
};
export type Pending = { subjectKey: string; catalogVersion: string; rendererVersion: string; request: Request };
export interface Services {
  preview(recipe: Recipe, signal: AbortSignal): Promise<Blob>;
  save(request: Request): Promise<Outcome>;
  status(operationId: string): Promise<Outcome>;
  // Trusted adapters bind subject from authenticated context, not from recipe.
}
