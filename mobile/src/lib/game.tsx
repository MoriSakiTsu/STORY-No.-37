/**
 * 移动端全局游戏状态：连接服务器、会话、消息、SSE、未读与回合控制。
 * 与桌面端 useGame 语义一致，房间概念改为「进入聊天页时才激活」。
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type {
  ChatMessage,
  Provider,
  ServerEvent,
  SessionDetail,
  SessionStatus,
  SessionSummary,
  TurnStatus,
} from '../types';
import { messageRoomKey, roomKey, type Room } from '../types';
import * as api from './api';
import { errorMessage } from './api';
import {
  loadMode,
  loadServer,
  saveMode,
  saveServer,
  testServer,
  type TransportMode,
} from './server';
import { mergeMessages, parseSeenMap, sortMessages, upsertCharacter } from '../utils';
import { useToast } from '../components/Toast';

const SESSION_KEY = 'story37.mob.sessionId';
const seenKey = (sessionId: string): string => `story37.mob.seen.${sessionId}`;

export type StreamStatus = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed';

export interface GameApi {
  mode: TransportMode;
  serverUrl: string | null;
  online: boolean;
  providers: Provider[];
  sessions: SessionSummary[];
  sessionId: string | null;
  detail: SessionDetail | null;
  messages: ChatMessage[];
  turnStatus: TurnStatus | null;
  room: Room | null;
  unread: Record<string, number>;
  streamStatus: StreamStatus;
  booting: boolean;
  sessionLoading: boolean;
  sending: boolean;
  running: boolean;
  typingCharacterId: string | null;
  observerRefresh: number;

  connect: (input: string) => Promise<void>;
  switchToLocal: () => void;
  switchToServer: () => void;
  selectSession: (id: string) => Promise<void>;
  setRoom: (room: Room | null) => void;
  send: (content: string, room: Room) => Promise<boolean>;
  nextTurn: () => Promise<void>;
  autoTurns: () => Promise<void>;
  stopTurns: () => Promise<void>;
  setPhase: (phase: string) => Promise<void>;
  setStatus: (status: SessionStatus) => Promise<void>;
  togglePresence: (characterId: string, present: boolean) => Promise<void>;
  markRoomSeen: (key: string, seq: number) => void;
  refreshProviders: () => Promise<void>;
  refreshSessions: () => Promise<void>;
  refreshCurrent: () => Promise<void>;
  handleSessionDeleted: (id: string) => Promise<void>;
}

const GameContext = createContext<GameApi | null>(null);

export function GameProvider({ children }: { children: ReactNode }) {
  const toast = useToast();

  const [mode, setMode] = useState<TransportMode>(() => loadMode());
  const [serverUrl, setServerUrl] = useState<string | null>(() => loadServer());
  const [online, setOnline] = useState<boolean>(() => Boolean(loadServer()));
  const [providers, setProviders] = useState<Provider[]>([]);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [turnStatus, setTurnStatus] = useState<TurnStatus | null>(null);
  const [room, setRoomState] = useState<Room | null>(null);
  const [unread, setUnread] = useState<Record<string, number>>({});
  const [seen, setSeen] = useState<Record<string, number>>({});
  const [booting, setBooting] = useState(true);
  const [sessionLoading, setSessionLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [localBusy, setLocalBusy] = useState(false);
  const [observerRefresh, setObserverRefresh] = useState(0);
  const [streamStatus, setStreamStatus] = useState<StreamStatus>('idle');

  const sessionIdRef = useRef<string | null>(null);
  const roomRef = useRef<Room | null>(null);
  const messagesRef = useRef<ChatMessage[]>([]);
  const busyRef = useRef(false);

  useEffect(() => {
    sessionIdRef.current = sessionId;
  }, [sessionId]);
  useEffect(() => {
    roomRef.current = room;
  }, [room]);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  /* ---- 未读 ------------------------------------------------------- */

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
      try {
        localStorage.setItem(SESSION_KEY, id);
      } catch {
        /* ignore */
      }
      setDetail(null);
      setMessages([]);
      setTurnStatus(null);
      setRoomState(null);
      roomRef.current = null;
      setSeen({});
      setUnread({});

      try {
        const [detailData, messageData, status] = await Promise.all([
          api.getSession(id),
          api.listMessages(id),
          api.getTurnStatus(id),
        ]);
        if (sessionIdRef.current !== id) return;

        setOnline(true);
        const sorted = sortMessages(messageData.messages);
        let stored: Record<string, number> = {};
        try {
          stored = parseSeenMap(localStorage.getItem(seenKey(id)));
        } catch {
          stored = {};
        }
        const counts: Record<string, number> = {};
        for (const message of sorted) {
          const key = messageRoomKey(message);
          if (message.seq > (stored[key] ?? 0)) counts[key] = (counts[key] ?? 0) + 1;
        }

        setDetail(detailData);
        setMessages((prev) => mergeMessages(sorted, prev));
        setTurnStatus(status);
        setSeen(stored);
        setUnread(counts);
      } catch (error) {
        setOnline(false);
        toast(errorMessage(error), 'error');
        if (sessionIdRef.current === id) {
          sessionIdRef.current = null;
          setSessionId(null);
          setDetail(null);
          try {
            localStorage.removeItem(SESSION_KEY);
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

  const refreshMessages = useCallback(async (id?: string) => {
    const sid = id ?? sessionIdRef.current;
    if (!sid) return;
    try {
      const data = await api.listMessages(sid);
      setOnline(true);
      if (sessionIdRef.current === sid) {
        setMessages((prev) => mergeMessages(prev, data.messages));
      }
    } catch {
      /* 后台刷新失败不打扰用户 */
    }
  }, []);

  const refreshSession = useCallback(async (id?: string) => {
    const sid = id ?? sessionIdRef.current;
    if (!sid) return;
    try {
      const [detailData, status] = await Promise.all([api.getSession(sid), api.getTurnStatus(sid)]);
      setOnline(true);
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
      setOnline(true);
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

  const bootstrap = useCallback(async () => {
    setBooting(true);
    try {
      const [providerList, sessionList] = await Promise.all([
        api.getProviders(),
        api.listSessions(),
      ]);
      setOnline(true);
      setProviders(providerList);
      setSessions(sessionList);
      let stored: string | null = null;
      try {
        stored = localStorage.getItem(SESSION_KEY);
      } catch {
        stored = null;
      }
      const candidate =
        sessionList.find((item) => item.session.id === stored) ?? sessionList[0] ?? null;
      if (candidate) {
        await loadSession(candidate.session.id);
      } else {
        sessionIdRef.current = null;
        setSessionId(null);
      }
    } catch (error) {
      setOnline(false);
      toast(errorMessage(error), 'error');
    } finally {
      setBooting(false);
    }
  }, [loadSession, toast]);

  useEffect(() => {
    if (mode === 'server' && !serverUrl) {
      setBooting(false);
      return;
    }
    void bootstrap();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, serverUrl]);

  /* ---- SSE -------------------------------------------------------- */

  useEffect(() => {
    if (!sessionId) {
      setStreamStatus('idle');
      return;
    }
    let source: api.ChatEventStream;
    let reconnectPending = false;
    try {
      source = api.openEventStream(sessionId);
    } catch {
      setStreamStatus('closed');
      return;
    }
    setStreamStatus('connecting');

    const handleMessage = (event: { data: string }) => {
      let payload: unknown;
      try {
        payload = JSON.parse(event.data as string) as unknown;
      } catch {
        return;
      }
      if (
        typeof payload === 'object' &&
        payload !== null &&
        typeof (payload as { type?: unknown }).type === 'string'
      ) {
        handleEvent(payload as ServerEvent);
      }
    };

    const handleEvent = (event: ServerEvent): void => {
      switch (event.type) {
        case 'message': {
          const message = event.message;
          if (message.sessionId !== sessionIdRef.current) break;
          setMessages((prev) => mergeMessages(prev, [message]));
          const key = messageRoomKey(message);
          const active = roomRef.current;
          if (active && key === roomKey(active)) {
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
            prev.map((item) => (item.session.id === session.id ? { ...item, session } : item)),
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
    };

    source.addEventListener('message', handleMessage);
    source.onopen = () => {
      setStreamStatus('open');
      if (reconnectPending) {
        reconnectPending = false;
        void refreshMessages();
        void refreshSession();
      }
    };
    source.onerror = () => {
      reconnectPending = true;
      setStreamStatus('reconnecting');
    };

    return () => {
      if (source) {
        source.removeEventListener('message', handleMessage);
        source.close();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, mode, serverUrl]);

  /* ---- 连接 ------------------------------------------------------- */

  const connect = useCallback(
    async (input: string) => {
      const base = input.trim();
      if (!base) throw new Error('请输入服务器地址');
      await testServer(base);
      saveServer(base);
      saveMode('server');
      setMode('server');
      setServerUrl(base);
      setOnline(true);
    },
    [],
  );

  /** 从服务器模式切回本机离线模式。 */
  const switchToLocal = useCallback(() => {
    saveMode('local');
    setMode('local');
    setOnline(true);
    setBooting(true);
    void bootstrap();
  }, [bootstrap]);

  /** 切到服务器模式（地址不存在时由 App 弹连接页）。 */
  const switchToServer = useCallback(() => {
    saveMode('server');
    setMode('server');
  }, []);



  /* ---- 房间 ------------------------------------------------------- */

  const setRoom = useCallback(
    (next: Room | null) => {
      roomRef.current = next;
      setRoomState(next);
      if (!next) return;
      const key = roomKey(next);
      setUnread((prev) => (prev[key] ? { ...prev, [key]: 0 } : prev));
      const maxSeq = messagesRef.current.reduce(
        (max, message) => (messageRoomKey(message) === key ? Math.max(max, message.seq) : max),
        0,
      );
      markRoomSeen(key, maxSeq);
    },
    [markRoomSeen],
  );

  /* ---- 操作 ------------------------------------------------------- */

  const send = useCallback(
    async (content: string, target: Room): Promise<boolean> => {
      const sid = sessionIdRef.current;
      const text = content.trim();
      if (!sid || !text) return false;
      setSending(true);
      try {
        await api.sendMessage(
          sid,
          target.kind === 'group'
            ? { channel: 'group', content: text }
            : { channel: 'private', privateWith: target.characterId, content: text },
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

  const stopTurns = useCallback(async () => {
    const sid = sessionIdRef.current;
    if (!sid) return;
    try {
      const result = await api.cancelTurns(sid);
      toast(result.cancelled ? '已请求停止生成' : '当前没有正在进行的生成', 'info');
    } catch (error) {
      toast(errorMessage(error), 'error');
    }
  }, [toast]);

  const setPhase = useCallback(
    async (phase: string) => {
      const sid = sessionIdRef.current;
      if (!sid) return;
      try {
        await api.updateSession(sid, { phase });
        toast(`阶段已切换到「${phase}」`, 'success');
        await Promise.all([refreshSession(sid), refreshSessions()]);
      } catch (error) {
        toast(errorMessage(error), 'error');
      }
    },
    [refreshSession, refreshSessions, toast],
  );

  const setStatus = useCallback(
    async (status: SessionStatus) => {
      const sid = sessionIdRef.current;
      if (!sid) return;
      try {
        await api.updateSession(sid, { status });
        await Promise.all([refreshSession(sid), refreshSessions()]);
      } catch (error) {
        toast(errorMessage(error), 'error');
      }
    },
    [refreshSession, refreshSessions, toast],
  );

  const togglePresence = useCallback(
    async (characterId: string, present: boolean) => {
      const sid = sessionIdRef.current;
      if (!sid) return;
      try {
        await api.setPresence(sid, characterId, present);
        await refreshSession(sid);
      } catch (error) {
        toast(errorMessage(error), 'error');
      }
    },
    [refreshSession, toast],
  );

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
        setRoomState(null);
        try {
          localStorage.removeItem(SESSION_KEY);
        } catch {
          /* ignore */
        }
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

  const value = useMemo<GameApi>(
    () => ({
      mode,
      serverUrl,
      online,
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
      connect,
      switchToLocal,
      switchToServer,
      selectSession: loadSession,
      setRoom,
      send,
      nextTurn,
      autoTurns,
      stopTurns,
      setPhase,
      setStatus,
      togglePresence,
      markRoomSeen,
      refreshProviders,
      refreshSessions,
      refreshCurrent: async () => {
        await refreshSession();
        await refreshSessions();
      },
      handleSessionDeleted,
    }),
    [
      mode,
      serverUrl,
      online,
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
      connect,
      switchToLocal,
      switchToServer,
      loadSession,
      setRoom,
      send,
      nextTurn,
      autoTurns,
      stopTurns,
      setPhase,
      setStatus,
      togglePresence,
      markRoomSeen,
      refreshProviders,
      refreshSessions,
      refreshSession,
      handleSessionDeleted,
    ],
  );

  return <GameContext.Provider value={value}>{children}</GameContext.Provider>;
}

export function useGame(): GameApi {
  const context = useContext(GameContext);
  if (!context) throw new Error('useGame 必须在 GameProvider 内使用');
  return context;
}
