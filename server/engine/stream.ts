import type { Response } from 'express';
import type { ServerEvent } from '../../shared/types';

/** 极简 SSE 广播中心：一个会话一个频道。 */
const clients = new Map<string, Set<Response>>();

export function addSseClient(sessionId: string, res: Response): () => void {
  let set = clients.get(sessionId);
  if (!set) {
    set = new Set();
    clients.set(sessionId, set);
  }
  set.add(res);

  const heartbeat = setInterval(() => {
    try {
      res.write('event: ping\ndata: {}\n\n');
    } catch {
      /* 连接已断，清理逻辑在 close 里 */
    }
  }, 20_000);

  return () => {
    clearInterval(heartbeat);
    set?.delete(res);
    if (set && set.size === 0) clients.delete(sessionId);
  };
}

export function broadcast(sessionId: string, event: ServerEvent): void {
  const set = clients.get(sessionId);
  if (!set) return;
  const payload = `event: message\ndata: ${JSON.stringify(event)}\n\n`;
  for (const res of set) {
    try {
      res.write(payload);
    } catch {
      set.delete(res);
    }
  }
}
