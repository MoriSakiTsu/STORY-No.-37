import { useEffect, useRef, useState } from 'react';
import { openEventStream } from '../api';
import type { ServerEvent } from '../../shared/types';

export type StreamStatus = 'idle' | 'connecting' | 'open' | 'reconnecting';

interface Options {
  sessionId: string | null;
  onEvent: (event: ServerEvent) => void;
  /** 浏览器 EventSource 自动重连成功后触发，用来补齐断线期间漏掉的消息。 */
  onReconnect?: () => void;
}

/**
 * 订阅某局会话的 SSE 事件流。
 * 服务端所有业务事件都以 `event: message` 下发，data 是 ServerEvent JSON。
 */
export function useSessionStream({ sessionId, onEvent, onReconnect }: Options): StreamStatus {
  const [status, setStatus] = useState<StreamStatus>('idle');
  const onEventRef = useRef(onEvent);
  const onReconnectRef = useRef(onReconnect);
  const reconnectPendingRef = useRef(false);

  useEffect(() => {
    onEventRef.current = onEvent;
    onReconnectRef.current = onReconnect;
  });

  useEffect(() => {
    reconnectPendingRef.current = false;
    if (!sessionId) {
      setStatus('idle');
      return;
    }

    setStatus('connecting');
    const source = openEventStream(sessionId);

    const handleMessage = (event: MessageEvent) => {
      let payload: unknown;
      try {
        payload = JSON.parse(event.data) as unknown;
      } catch {
        return;
      }
      if (
        typeof payload === 'object' &&
        payload !== null &&
        typeof (payload as { type?: unknown }).type === 'string'
      ) {
        onEventRef.current(payload as ServerEvent);
      }
    };

    source.addEventListener('message', handleMessage);

    source.onopen = () => {
      setStatus('open');
      // 断线重连成功：补拉一次消息，防止漏事件。
      if (reconnectPendingRef.current) {
        reconnectPendingRef.current = false;
        onReconnectRef.current?.();
      }
    };
    source.onerror = () => {
      // EventSource 会自己重连；这里只反映「连接中断，重试中」。
      reconnectPendingRef.current = true;
      setStatus('reconnecting');
    };

    return () => {
      source.removeEventListener('message', handleMessage);
      source.close();
    };
  }, [sessionId]);

  return status;
}
