import { useCallback, useState } from 'react';
import useAuth from '../context/useAuth';
import { apiRequest } from '../lib/apiClient';
import {
  parseAssistantResponse,
  type AssistantResponse,
  type AssistantResult,
} from './assistantContract';

export type { AssistantReply, AssistantResult } from './assistantContract';

// Bounded, text-only Assistant transport.
//
// The client sends ONLY { orbId, requestText } to the server. It never sends a
// system prompt, saved history, household/vault/health/finance context, or any
// classification — the server owns the Orb/role allowlist, the context it may
// use, and all enforcement. The reply `draft` is PLAIN TEXT: render it as a
// React text node so React escapes it. Never pass it to dangerouslySetInnerHTML,
// and never entity-escape it (that would double-escape on render).
//
// Response validation (strict) lives in assistantContract.parseAssistantResponse.
export default function useAssistant() {
  const { csrfToken } = useAuth();
  const [busy, setBusy] = useState(false);

  const ask = useCallback(
    async (orbId: string, requestText: string): Promise<AssistantResult> => {
      const text = requestText.trim();
      if (!orbId || !text) return { ok: false, message: 'Type a request first.' };
      setBusy(true);
      try {
        // Body is exactly { orbId, requestText } — no other fields.
        const res = await apiRequest<AssistantResponse>('/api/family/assistant/text', {
          method: 'POST',
          body: { orbId, requestText: text },
          csrfToken,
        });
        return parseAssistantResponse(res.ok, res.status, res.data, orbId);
      } catch {
        return { ok: false, message: 'Could not reach the assistant. Check your connection and try again.' };
      } finally {
        setBusy(false);
      }
    },
    [csrfToken]
  );

  return { ask, busy };
}
