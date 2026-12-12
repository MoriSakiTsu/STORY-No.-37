import { useEffect, useState } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import type { Room } from './types';
import { useGame } from './lib/game';
import { Icon, type IconName } from './components/Icon';
import { ConnectScreen } from './screens/ConnectScreen';
import { HomeScreen } from './screens/HomeScreen';
import { ChatScreen } from './screens/ChatScreen';
import { ObserveScreen } from './screens/ObserveScreen';
import { ProfileScreen } from './screens/ProfileScreen';
import { NewSessionFlow } from './screens/NewSessionFlow';

type Tab = 'chats' | 'observe' | 'me';

/** 应用外壳：连接门 → 三标签主界面；聊天/新建会话为全屏页面。 */
export function App() {
  const game = useGame();
  const [tab, setTab] = useState<Tab>('chats');
  const [chatRoom, setChatRoom] = useState<Room | null>(null);
  const [flowOpen, setFlowOpen] = useState(false);
  const [reconnectOpen, setReconnectOpen] = useState(false);

  /* 安卓硬件返回键：逐层回退（聊天→列表，流程→关闭，标签→对话），最后才退出应用。 */
  useEffect(() => {
    let disposed = false;
    let handle: { remove: () => Promise<void> } | null = null;
    void CapacitorApp.addListener('backButton', () => {
      if (chatRoom) {
        setChatRoom(null);
        return;
      }
      if (flowOpen) {
        setFlowOpen(false);
        return;
      }
      if (reconnectOpen) {
        setReconnectOpen(false);
        return;
      }
      if (tab !== 'chats') {
        setTab('chats');
        return;
      }
      void CapacitorApp.exitApp();
    }).then((listener) => {
      if (disposed) void listener.remove();
      else handle = listener;
    });
    return () => {
      disposed = true;
      if (handle) void handle.remove();
    };
  }, [chatRoom, flowOpen, reconnectOpen, tab]);

  if (game.mode === 'server' && !game.serverUrl) {
    return <ConnectScreen />;
  }

  if (reconnectOpen) {
    return (
      <ConnectScreen
        initialValue={game.serverUrl ?? ''}
        onCancel={() => setReconnectOpen(false)}
        onConnected={() => setReconnectOpen(false)}
      />
    );
  }

  const finishFlow = async (id: string) => {
    setFlowOpen(false);
    setTab('chats');
    await game.selectSession(id);
  };

  if (flowOpen) {
    return (
      <div className="app-shell">
        <NewSessionFlow
          onClose={() => setFlowOpen(false)}
          onDone={(id) => void finishFlow(id)}
          onGoProviders={() => {
            setFlowOpen(false);
            setTab('me');
          }}
        />
      </div>
    );
  }

  if (chatRoom) {
    return (
      <div className="app-shell">
        <ChatScreen
          room={chatRoom}
          onBack={() => setChatRoom(null)}
          onOpenObserve={() => {
            setChatRoom(null);
            setTab('observe');
          }}
        />
      </div>
    );
  }

  const totalUnread =
    Object.values(game.unread).reduce((sum, value) => sum + value, 0);

  return (
    <div className="app-shell">
      <div className="tab-content">
        {tab === 'chats' ? (
          <HomeScreen
            onOpenChat={(room) => setChatRoom(room)}
            onNewSession={() => setFlowOpen(true)}
            onOpenProfile={() => setTab('me')}
          />
        ) : null}
        {tab === 'observe' ? <ObserveScreen /> : null}
        {tab === 'me' ? (
          <ProfileScreen
            onNewSession={() => setFlowOpen(true)}
            onReconnect={() => setReconnectOpen(true)}
          />
        ) : null}
      </div>

      <nav className="tab-bar">
        <TabButton
          active={tab === 'chats'}
          icon="message"
          label="对话"
          badge={totalUnread}
          onClick={() => setTab('chats')}
        />
        <TabButton
          active={tab === 'observe'}
          icon="eye"
          label="观察"
          onClick={() => setTab('observe')}
        />
        <TabButton
          active={tab === 'me'}
          icon="settings"
          label="我的"
          onClick={() => setTab('me')}
        />
      </nav>
    </div>
  );
}

function TabButton({
  active,
  icon,
  label,
  badge,
  onClick,
}: {
  active: boolean;
  icon: IconName;
  label: string;
  badge?: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`tab-item${active ? ' tab-item-active' : ''}`}
      onClick={onClick}
    >
      <span className="tab-icon">
        <Icon name={icon} size={22} strokeWidth={active ? 2 : 1.7} />
        {badge ? <span className="tab-badge">{badge > 99 ? '99+' : badge}</span> : null}
      </span>
      <span className="tab-label">{label}</span>
    </button>
  );
}
