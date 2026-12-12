import { useEffect, useMemo, useState } from 'react';
import { messageRoomKey, roomKey } from './types';
import { useGame } from './hooks/useGame';
import { ChatHeader } from './components/ChatHeader';
import { Icon } from './components/Icon';
import { Composer } from './components/Composer';
import { DirectorModal } from './components/DirectorModal';
import { MessageList } from './components/MessageList';
import { NewSessionChooser } from './components/NewSessionChooser';
import { ObserverPanel } from './components/ObserverPanel';
import { SettingsModal } from './components/SettingsModal';
import { SetupModal } from './components/SetupModal';
import { Sidebar } from './components/Sidebar';
import { Story37SetupModal } from './components/Story37SetupModal';
import { ChatSkeleton, PanelSkeleton, SidebarSkeleton } from './components/Skeleton';

type ModalKind = 'chooser' | 'setup' | 'setup37' | 'settings' | 'director';

export default function App() {
  const game = useGame();
  const [modal, setModal] = useState<ModalKind | null>(null);
  // 窄屏（<1100px）观察台是抽屉，默认收起；宽屏默认展开。
  const [observerOpen, setObserverOpen] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(min-width: 1100px)').matches,
  );
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const detail = game.detail;
  const session = detail?.session ?? null;
  const characters = detail?.characters ?? [];
  const room = game.room;

  const privateCharacter =
    room.kind === 'private' ? characters.find((item) => item.id === room.characterId) ?? null : null;

  const roomMessages = useMemo(
    () => game.messages.filter((message) => messageRoomKey(message) === roomKey(room)),
    [game.messages, room],
  );

  const typingCharacter = useMemo(
    () =>
      game.typingCharacterId
        ? characters.find((item) => item.id === game.typingCharacterId) ?? null
        : null,
    [game.typingCharacterId, characters],
  );

  const listTyping =
    room.kind === 'group'
      ? typingCharacter
      : privateCharacter && typingCharacter?.id === privateCharacter.id
        ? typingCharacter
        : null;

  const privateRoomId = room.kind === 'private' ? room.characterId : null;

  // 角色被删除后，若当前正停留在它的私聊，退回大厅。
  useEffect(() => {
    if (!privateRoomId || !detail) return;
    if (detail.characters.some((item) => item.id === privateRoomId)) return;
    game.setActiveRoom({ kind: 'group' });
  }, [detail, privateRoomId, game.setActiveRoom]);

  const handleCreated = async (id: string) => {
    setModal(null);
    await game.refreshSessions();
    await game.openSession(id);
  };

  const handleStory37Started = async (id: string) => {
    setModal(null);
    await game.refreshSessions();
    await game.openSession(id);
  };

  const handleSessionDeleted = async (id: string) => {
    setModal(null);
    await game.handleSessionDeleted(id);
  };

  if (game.booting) {
    return (
      <div className="app-shell app-boot">
        <aside className="sidebar">
          <SidebarSkeleton />
        </aside>
        <main className="chat">
          <ChatSkeleton />
        </main>
        <aside className="observer">
          <PanelSkeleton rows={4} />
        </aside>
      </div>
    );
  }

  return (
    <div className={`app-shell${observerOpen ? '' : ' observer-collapsed'}`}>
      <Sidebar
        sessions={game.sessions}
        currentSessionId={game.sessionId}
        detail={detail}
        room={room}
        unread={game.unread}
        typingCharacterId={game.typingCharacterId}
        open={sidebarOpen}
        onSelectSession={game.selectSession}
        onSelectRoom={game.setActiveRoom}
        onNewSession={() => setModal('chooser')}
        onOpenSettings={() => setModal('settings')}
        onClose={() => setSidebarOpen(false)}
      />

      {sidebarOpen ? (
        <div className="scrim sidebar-scrim" onMouseDown={() => setSidebarOpen(false)} />
      ) : null}

      <main className="chat">
        {session && detail ? (
          <ChatHeader
            room={room}
            session={session}
            characters={characters}
            privateCharacter={privateCharacter}
            running={game.running}
            observerOpen={observerOpen}
            onNext={() => void game.nextTurn()}
            onAuto={() => void game.autoTurns()}
            onStop={() => void game.stop()}
            onStart={() => void game.startCurrent()}
            onOpenDirector={() => setModal('director')}
            onToggleObserver={() => setObserverOpen((value) => !value)}
            onToggleSidebar={() => setSidebarOpen((value) => !value)}
          />
        ) : (
          <header className="chat-header chat-header-empty">
            <div className="chat-title">
              <h1>STORY No.37</h1>
              <p className="chat-subtitle">多人 AI 对话</p>
            </div>
          </header>
        )}

        {game.streamStatus === 'reconnecting' ? (
          <div className="stream-banner">连接中断，正在重试…</div>
        ) : null}

        {game.sessionLoading ? (
          <ChatSkeleton />
        ) : !detail || !session ? (
          <div className="empty-state">
            <span className="empty-mark">
              <Icon name="message" size={20} />
            </span>
            <h2>开始一场实验</h2>
            <p>
              和多个 AI 角色在同一个群里对话。创建会话、设定情境与角色，然后观察它们如何交流、试探与结盟。
            </p>
            <div className="empty-actions">
              <button type="button" className="btn btn-primary" onClick={() => setModal('chooser')}>
                <Icon name="plus" size={13} />
                新建会话
              </button>
              <button type="button" className="btn" onClick={() => setModal('settings')}>
                配置模型渠道
              </button>
            </div>
          </div>
        ) : (
          <MessageList
            messages={roomMessages}
            characters={characters}
            room={room}
            typingCharacter={listTyping}
          />
        )}

        {detail && session && !game.sessionLoading ? (
          <Composer
            placeholder={
              room.kind === 'group'
                ? '以 GM 身份发言（所有在场角色可见）…'
                : `私聊 ${privateCharacter?.name ?? '角色'}（其他角色不可见）…`
            }
            hint={
              room.kind === 'group'
                ? '群聊里离场角色看不到你的发言；私聊只有该角色可见。'
                : '私聊只有该角色可见；其他角色看不到这段对话。'
            }
            disabled={session.status === 'ended'}
            sending={game.sending}
            onSend={game.send}
          />
        ) : null}

        {session?.status === 'ended' ? <div className="ended-banner">本局已结束</div> : null}
      </main>

      <ObserverPanel
        sessionId={game.sessionId}
        detail={detail}
        refreshToken={game.observerRefresh}
        open={observerOpen}
        onToggle={() => setObserverOpen((value) => !value)}
      />

      {observerOpen ? (
        <div className="scrim observer-scrim" onMouseDown={() => setObserverOpen(false)} />
      ) : null}

      {modal === 'chooser' ? (
        <NewSessionChooser
          onChoose={(kind) => setModal(kind === 'regular' ? 'setup' : 'setup37')}
          onClose={() => setModal(null)}
        />
      ) : null}

      {modal === 'setup' ? (
        <SetupModal
          providers={game.providers}
          defaultTitle={`第 ${game.sessions.length + 1} 局`}
          onClose={() => setModal(null)}
          onCreated={(id) => void handleCreated(id)}
        />
      ) : null}

      {modal === 'setup37' ? (
        <Story37SetupModal
          providers={game.providers}
          onClose={() => setModal(null)}
          onStarted={(id) => void handleStory37Started(id)}
        />
      ) : null}

      {modal === 'settings' ? (
        <SettingsModal
          providers={game.providers}
          onProvidersChanged={() => {
            void game.refreshProviders();
            void game.refreshCurrent();
          }}
          onClose={() => setModal(null)}
        />
      ) : null}

      {modal === 'director' && detail ? (
        <DirectorModal
          detail={detail}
          providers={game.providers}
          onChanged={() => void game.refreshCurrent()}
          onDeleted={() => void handleSessionDeleted(detail.session.id)}
          onClose={() => setModal(null)}
        />
      ) : null}
    </div>
  );
}
