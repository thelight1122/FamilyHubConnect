// Pure, dependency-free validation for the Assistant text-only contract.
//
// Kept separate from useAssistant.ts (which imports React + the API client, and
// therefore cannot be loaded by the node:test unit harness) so the validation
// logic can be unit-tested directly.
//
// Locked server contract — POST /api/family/assistant/text:
//   success { ok:true, mode:"text-only", draft, contextUsed[], contextWithheld[], orbId, model? }
//   error   { ok:false, error, message } with HTTP
//           400 invalid_request | 403 ai_context_denied
//           429 ai_busy | ai_rate_limited
//           502 ai_provider_unavailable
//           503 ai_not_activated | ai_not_configured

export interface AssistantReply {
  mode: 'text-only';
  draft: string;
  contextUsed: string[];
  contextWithheld: string[];
  orbId: string;
  model: string;
}

export type AssistantResult =
  | { ok: true; reply: AssistantReply }
  | { ok: false; message: string };

export interface AssistantResponse {
  ok?: boolean;
  message?: string;
  error?: string;
  mode?: unknown;
  draft?: unknown;
  contextUsed?: unknown;
  contextWithheld?: unknown;
  orbId?: unknown;
  model?: unknown;
}

export const ERROR_BY_STATUS: Record<number, string> = {
  400: 'That request could not be sent. Please rephrase and try again.',
  403: 'This Orb does not allow the assistant to use model context.',
  429: 'The assistant is busy right now. Please try again in a moment.',
  502: 'The assistant is unavailable right now. Please try again in a moment.',
  503: "The assistant isn't connected yet.",
};

const MALFORMED = 'The assistant sent a response that could not be shown.';
const GENERIC_ERROR = 'The assistant could not respond.';

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

// Map one transport result to an AssistantResult. `ok`/`status`/`data` come from
// apiRequest; `requestedOrbId` is the exact Orb the client asked for.
//
// A success is accepted ONLY when every field matches the contract exactly:
// mode is "text-only", orbId equals the requested Orb, draft is a string, and
// both context lists are arrays of strings. `model` is optional but, if present,
// must be a string. Anything else is rejected as malformed rather than shown
// with silently-emptied metadata.
export function parseAssistantResponse(
  ok: boolean,
  status: number,
  data: AssistantResponse,
  requestedOrbId: string
): AssistantResult {
  if (!ok) {
    return { ok: false, message: data.message ?? ERROR_BY_STATUS[status] ?? GENERIC_ERROR };
  }
  if (
    data.mode !== 'text-only' ||
    data.orbId !== requestedOrbId ||
    typeof data.draft !== 'string' ||
    !isStringArray(data.contextUsed) ||
    !isStringArray(data.contextWithheld) ||
    (data.model !== undefined && typeof data.model !== 'string')
  ) {
    return { ok: false, message: MALFORMED };
  }
  return {
    ok: true,
    reply: {
      mode: 'text-only',
      draft: data.draft,
      contextUsed: data.contextUsed,
      contextWithheld: data.contextWithheld,
      orbId: data.orbId,
      model: typeof data.model === 'string' ? data.model : '',
    },
  };
}
