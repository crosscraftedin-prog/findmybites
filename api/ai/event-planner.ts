import { runJoshEventPlanner } from '../_lib/joshPlanner.js';
import { guardEventPlannerRequest } from '../_lib/aiGuards.js';

interface VercelRequestLike {
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface VercelResponseLike {
  status: (code: number) => VercelResponseLike;
  setHeader?: (name: string, value: string) => void;
  json: (body: unknown) => void;
  end: () => void;
}

export default async function handler(req: VercelRequestLike, res: VercelResponseLike) {
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const guarded = await guardEventPlannerRequest(req.headers, req.body);
    if (!guarded.ok) {
      if (guarded.retryAfterSeconds && res.setHeader) {
        res.setHeader('Retry-After', String(guarded.retryAfterSeconds));
      }
      return res.status(guarded.status).json({ error: guarded.error });
    }
    const result = await runJoshEventPlanner(guarded.data);
    return res.status(200).json(result);
  } catch (err) {
    console.error('[/api/ai/event-planner] Error:', err instanceof Error ? err.message : err);
    const plannerErr = err as { httpStatus?: number; userMessage?: string };
    const status =
      typeof plannerErr?.httpStatus === 'number' &&
      plannerErr.httpStatus >= 400 &&
      plannerErr.httpStatus < 600
        ? plannerErr.httpStatus
        : 503;
    const message =
      typeof plannerErr?.userMessage === 'string' && plannerErr.userMessage.trim()
        ? plannerErr.userMessage
        : 'Event Planner could not generate a plan right now. Please try again.';
    return res.status(status).json({ error: message });
  }
}
