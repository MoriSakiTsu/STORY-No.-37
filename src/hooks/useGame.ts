import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ChatMessage,
  Provider,
  ServerEvent,
  SessionDetail,
  SessionSummary,
  TurnStatus,
} from '../../shared/types';
import * as api from '../api';
import { errorMessage } from '../api';
import { messageRoomKey, roomKey, type Room } from '../types';
import {
  mergeMessages,
  parseSeenMap,
  sortMessages,
  upsertCharacter,
} from '../utils';
import { useToast } from '../components/Toast';
import { useSessionStream, type StreamStatus } from './useSessionStream';

const SESSION_KEY = 'story37.sessionId';
const seenKey = (sessionId: string): string => `story37.seen.${sessionId}`;

export interface GameApi {
  providers: Provider[];
  sessions: SessionSummary[];
  sessionId: string | null;
  detail: SessionDetail | null;
  messages: ChatMessage[];
  turnStatus: TurnStatus | null;
  room: Room;
  unread: Record<string, number>;
  streamStatus: StreamStatus;
  booting: boolean;
  sessionLoading: boolean;
  sending: boolean;
  running: boolean;
  typingCharacterId: string | null;
  observerRefresh: number;
  selectSession: (id: string) => void;
  openSession: (id: string) => Promise<void>;
  setActiveRoom: (room: Room) => void;
  send: (content: string) => Promise<boolean>;
  nextTurn: () => Promise<void>;
  autoTurns: () => Promise<void>;
  stop: () => Promise<void>;
  startCurrent: () => Promise<void>;
  refreshProviders: () => Promise<void>;
  refreshSessions: () => Promise<void>;
  refreshCurrent: () => Promise<void>;
  handleSessionDeleted: (id: string) => Promise<void>;
}

export function useGame(): GameApi {
  const toast = useToast();

  const [providers, setProviders] = useState<Provider[]>([]);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [turnStatus, setTurnStatus] = useState<TurnStatus | null>(null);
  const [room, setRoomState] = useState<Room>({ kind: 'group' });
  const [unread, setUnread] = useState<Record<string, number>>({});
  const [seen, setSeen] = useState<Record<string, number>>({});
  const [booting, setBooting] = useState(true);
  const [sessionLoading, setSessionLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [localBusy, setLocalBusy] = useState(false);
  const [observerRefresh, setObserverRefresh] = useState(0);

  const sessionIdRef = useRef<string | null>(null);
  const activeRoomRef = useRef<Room>({ kind: 'group' });
  const messagesRef = useRef<ChatMessage[]>([]);
  const busyRef = useRef(false);

  useEffect(() => {
    sessionIdRef.current = sessionId;
  }, [sessionId]);
  useEffect(() => {
    activeRoomRef.current = room;
  }, [room]);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  /* ---- 已读 / 未读 ------------------------------------------------ */

  const markRoomSeen = useCallback((key: string, seq: number) => {
    setSeen((prev) => {
      const current = prev[key] ?? 0;
      if (seq <= current) return prev;
      return { ...prev, [key]: seq };
    });
    setUnread((prev) => (prev[key] ? { ...prev, [key]: 0 } : prev));
  }, []);

  /* ---- 加载 ------------------------------------------------------- */

  const loadSession = useCallback(
    async (id: string): Promise<void> => {
      setSessionLoading(true);
      sessionIdRef.current = id;
      setSessionId(id);
      localStorage.setItem(SESSION_KEY, id);
      setDetail(null);
      setMessages([]);
      setTurnStatus(null);
      setRoomState({ kind: 'group' });
      activeRoomRef.current = { kind: 'group' };
      setSeen({});
      setUnread({});

      try {
        const [detailData, messageData, status] = await Promise.all([
          api.getSession(id),
          api.listMessages(id),
          api.getTurnStatus(id),
        ]);
        if (sessionIdRef.current !== id) return;

        const sorted = sortMessages(messageData.messages);
        let stored: Record<string, number> = {};
        try {
          stored = parseSeenMap(localStorage.getItem(seenKey(id)));
        } catch {
          stored = {};
        }
        const counts: Record<string, number> = {};
        let groupMax = 0;
        for (const message of sorted) {
          const key = messageRoomKey(message);
          if (message.seq > (stored[key] ?? 0)) counts[key] = (counts[key] ?? 0) + 1;
          if (key === 'group') groupMax = Math.max(groupMax, message.seq);
        }
        counts.group = 0;

        setDetail(detailData);
        // 用合并而不是覆盖：加载期间 SSE 可能已经先到，丢掉会永久缺一条消息。
        setMessages((prev) => mergeMessages(sorted, prev));
        setTurnStatus(status);
        setSeen({ ...stored, group: Math.max(stored.group ?? 0, groupMax) });
        setUnread(counts);
      } catch (error) {
        toast(errorMessage(error), 'error');
        if (sessionIdRef.current === id) {
          sessionIdRef.current = null;
          setSessionId(null);
          setDetail(null);
          localStorage.removeItem(SESSION_KEY);
          try {
            setSessions(await api.listSessions());
          } catch {
            /* ignore */
          }
        }
      } finally {
        setSessionLoading(false);
      }
    },
    [toast],
  );

  /* ---- 刷新 ------------------------------------------------------- */

  const refreshMessages = useCallback(async (id?: string) => {
    const sid = id ?? sessionIdRef.current;
    if (!sid) return;
    try {
      const data = await api.listMessages(sid);
      if (sessionIdRef.current === sid) {
        setMessages((prev) => mergeMessages(prev, data.messages));
      }
    } catch {
      /* 后台刷新失败不打扰用户，下一条 SSE 会补上 */
    }
  }, []);

  const refreshSession = useCallback(async (id?: string) => {
    const sid = id ?? sessionIdRef.current;
    if (!sid) return;
    try {
      const [detailData, status] = await Promise.all([
        api.getSession(sid),
        api.getTurnStatus(sid),
      ]);
      if (sessionIdRef.current !== sid) return;
      setDetail(detailData);
      setTurnStatus(status);
      setSessions((prev) =>
        prev.map((item) =>
          item.session.id === sid
            ? { ...item, session: detailData.session, characters: detailData.characters }
            : item,
        ),
      );
    } catch {
      /* ignore */
    }
  }, []);

  const refreshSessions = useCallback(async () => {
    try {
      setSessions(await api.listSessions());
    } catch {
      /* ignore */
    }
  }, []);

  const refreshProviders = useCallback(async () => {
    try {
      setProviders(await api.getProviders());
    } catch {
      /* ignore */
    }
  }, []);

  /* ---- 启动 ------------------------------------------------------- */

  useEffect(() => {
    let cancelled = false;
    const bootstrap = async () => {
      try {
        const [providerList, sessionList] = await Promise.all([
          api.getProviders(),
          api.listSessions(),
        ]);
        if (cancelled) return;
        setProviders(providerList);
        setSessions(sessionList);
        const stored = localStorage.getItem(SESSION_KEY);
        const candidate =
          sessionList.find((item) => item.session.id === stored) ?? sessionList[0] ?? null;
        if (candidate) {
          await loadSession(candidate.session.id);
        } else {
          setSessionId(null);
          sessionIdRef.current = null;
        }
      } catch (error) {
        if (!cancelled) toast(errorMessage(error), 'error');
      } finally {
        if (!cancelled) setBooting(false);
      }
    };
    void bootstrap();
    return () => {
      cancelled = true;
    };
    // 只在挂载时执行一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---- SSE -------------------------------------------------------- */

  function handleEvent(event: ServerEvent): void {
    switch (event.type) {
      case 'message': {
        const message = event.message;
        // 切局瞬间旧连接可能还会吐事件，按 sessionId 过滤。
        if (message.sessionId !== sessionIdRef.current) break;
        setMessages((prev) => mergeMessages(prev, [message]));
        const key = messageRoomKey(message);
        if (key === roomKey(activeRoomRef.current)) {
          markRoomSeen(key, message.seq);
        } else {
          setUnread((prev) => ({ ...prev, [key]: (prev[key] ?? 0) + 1 }));
        }
        break;
      }
      case 'character': {
        const character = event.character;
        if (character.sessionId !== sessionIdRef.current) break;
        setDetail((prev) =>
          prev ? { ...prev, characters: upsertCharacter(prev.characters, character) } : prev,
        );
        setSessions((prev) =>
          prev.map((item) =>
            item.session.id === character.sessionId
              ? { ...item, characters: upsertCharacter(item.characters, character) }
              : item,
          ),
        );
        break;
      }
      case 'session': {
        const session = event.session;
        if (session.id !== sessionIdRef.current) break;
        setDetail((prev) => (prev ? { ...prev, session } : prev));
        setSessions((prev) =>
          prev.map((item) =>
            item.session.id === session.id ? { ...item, session } : item,
          ),
        );
        break;
      }
      case 'turn-start': {
        setTurnStatus({
          sessionId: sessionIdRef.current ?? '',
          running: true,
          currentCharacterId: event.characterId,
          round: event.round,
        });
        break;
      }
      case 'turn-end': {
        setTurnStatus((prev) => (prev ? { ...prev, currentCharacterId: null } : prev));
        setObserverRefresh((value) => value + 1);
        break;
      }
      case 'turn-status': {
        if (event.status.sessionId !== sessionIdRef.current) break;
        setTurnStatus(event.status);
        break;
      }
      case 'error': {
        toast(event.message, 'error');
        break;
      }
    }
  }

  function handleReconnect(): void {
    const sid = sessionIdRef.current;
    if (!sid) return;
    void refreshMessages(sid);
    void refreshSession(sid);
  }

  const streamStatus = useSessionStream({
    sessionId,
    onEvent: handleEvent,
    onReconnect: handleReconnect,
  });

  /* ---- 操作 ------------------------------------------------------- */

  const selectSession = useCallback(
    (id: string) => {
      if (sessionIdRef.current === id) return;
      void loadSession(id);
    },
    [loadSession],
  );

  const setActiveRoom = useCallback(
    (next: Room) => {
      const key = roomKey(next);
      if (key === roomKey(activeRoomRef.current)) return;
      activeRoomRef.current = next;
      setRoomState(next);
      setUnread((prev) => (prev[key] ? { ...prev, [key]: 0 } : prev));
      const maxSeq = messagesRef.current.reduce(
        (max, message) => (messageRoomKey(message) === key ? Math.max(max, message.seq) : max),
        0,
      );
      markRoomSeen(key, maxSeq);
    },
    [markRoomSeen],
  );

  const send = useCallback(
    async (content: string): Promise<boolean> => {
      const sid = sessionIdRef.current;
      const text = content.trim();
      if (!sid || !text) return false;
      const active = activeRoomRef.current;
      setSending(true);
      try {
        await api.sendMessage(
          sid,
          active.kind === 'group'
            ? { channel: 'group', content: text }
            : { channel: 'private', privateWith: active.characterId, content: text },
        );
        return true;
      } catch (error) {
        toast(errorMessage(error), 'error');
        return false;
      } finally {
        setSending(false);
      }
    },
    [toast],
  );

  const runTurn = useCallback(
    async (mode: 'single' | 'auto') => {
      const sid = sessionIdRef.current;
      if (!sid || busyRef.current) return;
      busyRef.current = true;
      setLocalBusy(true);
      try {
        if (mode === 'single') {
          const result = await api.runNextTurn(sid);
          if (sessionIdRef.current === sid) setTurnStatus(result.status);
        } else {
          const result = await api.runAutoTurns(sid, { rounds: 1 });
          if (result.aborted) toast('自动推进已停止', 'info');
          else toast(`自动推进完成，共 ${result.turnsRun} 次行动`, 'success');
        }
      } catch (error) {
        toast(errorMessage(error), 'error');
      } finally {
        busyRef.current = false;
        setLocalBusy(false);
        if (sessionIdRef.current === sid) {
          await Promise.all([refreshMessages(sid), refreshSession(sid), refreshSessions()]);
          setObserverRefresh((value) => value + 1);
        }
      }
    },
    [refreshMessages, refreshSession, refreshSessions, toast],
  );

  const nextTurn = useCallback(() => runTurn('single'), [runTurn]);
  const autoTurns = useCallback(() => runTurn('auto'), [runTurn]);

  const stop = useCallback(async () => {
    const sid = sessionIdRef.current;
    if (!sid) return;
    try {
      const result = await api.cancelTurns(sid);
      toast(result.cancelled ? '已请求停止生成' : '当前没有正在进行的生成', 'info');
    } catch (error) {
      toast(errorMessage(error), 'error');
    }
  }, [toast]);

  const startCurrent = useCallback(async () => {
    const sid = sessionIdRef.current;
    if (!sid) return;
    try {
      await api.startSession(sid);
      toast('本局已开始', 'success');
      await Promise.all([refreshMessages(sid), refreshSession(sid), refreshSessions()]);
    } catch (error) {
      toast(errorMessage(error), 'error');
    }
  }, [refreshMessages, refreshSession, refreshSessions, toast]);

  const refreshCurrent = useCallback(async () => {
    await refreshSession();
    await refreshSessions();
  }, [refreshSession, refreshSessions]);

  const handleSessionDeleted = useCallback(
    async (id: string) => {
      let list: SessionSummary[] = [];
      try {
        list = await api.listSessions();
        setSessions(list);
      } catch (error) {
        toast(errorMessage(error), 'error');
      }
      if (sessionIdRef.current !== id) return;
      const next = list.find((item) => item.session.id !== id);
      if (next) {
        await loadSession(next.session.id);
      } else {
        sessionIdRef.current = null;
        setSessionId(null);
        setDetail(null);
        setMessages([]);
        setTurnStatus(null);
        localStorage.removeItem(SESSION_KEY);
      }
    },
    [loadSession, toast],
  );

  /* ---- 派生状态 --------------------------------------------------- */

  const running = localBusy || (turnStatus?.running ?? false);

  const typingCharacterId = useMemo(() => {
    if (!running) return null;
    if (turnStatus?.currentCharacterId) return turnStatus.currentCharacterId;
    const session = detail?.session;
    if (!session || session.turnOrder.length === 0) return null;
    const index = session.turnIndex % session.turnOrder.length;
    return session.turnOrder[index] ?? null;
  }, [running, turnStatus, detail]);

  /* ---- 已读持久化 ------------------------------------------------- */

  useEffect(() => {
    if (!sessionId) return;
    try {
      localStorage.setItem(seenKey(sessionId), JSON.stringify(seen));
    } catch {
      /* ignore */
    }
  }, [sessionId, seen]);

  return {
    providers,
    sessions,
    sessionId,
    detail,
    messages,
    turnStatus,
    room,
    unread,
    streamStatus,
    booting,
    sessionLoading,
    sending,
    running,
    typingCharacterId,
    observerRefresh,
    selectSession,
    openSession: loadSession,
    setActiveRoom,
    send,
    nextTurn,
    autoTurns,
    stop,
    startCurrent,
    refreshProviders,
    refreshSessions,
    refreshCurrent,
    handleSessionDeleted,
  };
}
