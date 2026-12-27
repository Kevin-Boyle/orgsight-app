import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useCallback, useState } from 'react';
import type { SavedView } from '@orgsight/shared';
import { ApiError, send, type Method } from '../lib.ts';
import { useNotice } from './ui.tsx';

export const wordsFor = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong. Nothing was changed.');

/** Sends one change, refreshes what is on screen, says what happened and offers Undo. */
export function useSave() {
  const client = useQueryClient(), tell = useNotice(), go = useNavigate();
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(() => client.invalidateQueries(), [client]);
  const undo = useCallback(async (editId: string) => {
    try { tell((await send('POST', `/edits/${editId}/undo`)).message); await refresh(); } catch (e) { tell(wordsFor(e)); }
  }, [tell, refresh]);
  /** Throws when refused, so a form can show the reason next to its fields. */
  const save = useCallback(async (method: Method, path: string, body?: unknown, leaveTo?: string): Promise<SavedView> => {
    setBusy(true);
    try {
      const r = await send(method, path, body);
      if (leaveTo) await go({ to: leaveTo });
      if (r.switched) client.clear();
      tell(r.switched ? `${r.message}. You are now in your own workspace.` : r.message, r.editId ? () => { void undo(r.editId!); } : undefined);
      await refresh();
      return r;
    } finally { setBusy(false); }
  }, [client, go, tell, undo, refresh]);
  /** For single buttons, where a refusal goes in the notice. */
  const act = useCallback(async (...a: Parameters<typeof save>) => { try { return await save(...a); } catch (e) { tell(wordsFor(e)); return null; } }, [save, tell]);
  return { save, act, undo, busy };
}
