import { useMemo, useState } from 'react';
import type { Character } from '../types';
import { useGame } from '../lib/game';
import { Avatar } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Sheet';
import { messageRoomKey, roomKey, type Room } from '../types';

interface HomeScreenProps {
  onOpenChat: (room: Room) => void;
  onNewSession: () => void;
  /** 没有模型渠道时引导去「我的」添加。 */
  onOpenProfile: () => void;
}

/**
 * 对话列表：QQ 式的会话入口。
 * 群聊固定在最上面，下面是每个 AI 的私聊。
 */
export function HomeScreen({ onOpenChat, onNewSession, onOpenProfile }: HomeScreenProps) {
  const game = useGame();
  const { detail, messages, unread, sessionLoading, sessions, providers } = game;
  const [pickerOpen, setPickerOpen] = useState(false);

  const characters = detail?.characters ?? [];
  const session = detail?.session;

  const lastByRoom = useMemo(() => {
    const map: Record<string, { preview: string; at: number }> = {};
    for (const message of messages) {
      const key = messageRoomKey(message);
      const current = map[key];
      if (!current || message.seq > (current.at ?? 0)) {
        map[key] = {
          preview: `${message.senderName}：${message.content.replace(/\s+/g, ' ').slice(0, 24)}`,
          at: message.seq,
        };
      }
    }
    return map;
  }, [messages]);

  const phase = session?.phase ?? '';
  const statusText =
    session?.status === 'ended'
      ? '已结束'
      : session?.status === 'paused'
        ? '已暂停'
        : session?.status === 'setup'
          ? '待开始'
          : '进行中';

  return (
    <div className="screen home-screen">
      <header className="app-header">
        <div className="app-header-main">
          <button type="button" className="header-title-btn" onClick={() => setPickerOpen(true)}>
            <span className="header-title">{session?.title ?? '还没有会话'}</span>
            <span className="header-caret">
              <Icon name="chevron-down" size={14} />
            </span>
          </button>
          <div className="header-sub">
            {session ? (
              <>
                <span className={`status-chip status-${session.status}`}>{statusText}</span>
                <span className="dot-sep">·</span>
                <span>阶段「{phase}」</span>
                <span className="dot-sep">·</span>
                <span>第 {session.round} 轮</span>
              </>
            ) : (
              <span>选择或新建一局</span>
            )}
          </div>
        </div>
        <div className="header-actions">
          <span
            className={`conn-dot conn-${
              game.mode === 'local'
                ? 'on'
                : game.streamStatus === 'open'
                  ? 'on'
                  : game.online
                    ? 'slow'
                    : 'off'
            }`}
            title={game.mode === 'local' ? '本机模式 · 数据保存在手机' : '连接电脑端'}
          />
          <button type="button" className="icon-btn" onClick={onNewSession} aria-label="新建会话">
            <Icon name="plus" size={19} />
          </button>
        </div>
      </header>

      <div className="home-body">
        {providers.length === 0 && !session ? (
          <div className="onboarding">
            <img className="onboarding-logo" src="./brand-icon.png" alt="" aria-hidden="true" />
            <h2>开始你的第一局</h2>
            <p className="onboarding-lead">
              数据全部保存在这台手机上，不需要电脑。先添加一个模型渠道，然后就能开局。
            </p>
            <ol className="onboarding-steps">
              <li>在「我的」添加模型渠道（DeepSeek / OpenAI / 中转站等任意 OpenAI 兼容接口）。</li>
              <li>回到「对话」新建会话：常规会话，或 STORY NO.37 固定剧本。</li>
              <li>作为 GM 主持推进，观察每个模型的反应。</li>
            </ol>
            <div className="onboarding-actions">
              <button type="button" className="btn btn-primary btn-lg" onClick={onOpenProfile}>
                <Icon name="settings" size={15} />
                添加模型渠道
              </button>
              <button type="button" className="btn btn-lg" onClick={onNewSession}>
                <Icon name="plus" size={15} />
                新建会话
              </button>
            </div>
          </div>
        ) : !session ? (
          <div className="empty-state">
            <span className="empty-mark">
              <Icon name="message" size={22} />
            </span>
            <h2>还没有会话</h2>
            <p>新建一局，开始观察这些模型。</p>
            <button type="button" className="btn btn-primary" onClick={onNewSession}>
              <Icon name="plus" size={14} />
              新建会话
            </button>
          </div>
        ) : sessionLoading ? (
          <div className="home-skeleton">
            {[0, 1, 2, 3].map((index) => (
              <div key={index} className="skeleton-row" />
            ))}
          </div>
        ) : (
          <div className="conv-list">
            <button
              type="button"
              className="conv-item"
              onClick={() => onOpenChat({ kind: 'group' })}
            >
              <span className="conv-icon conv-icon-group">
                <Icon name="users" size={20} />
              </span>
              <div className="conv-main">
                <div className="conv-line">
                  <span className="conv-name">群聊</span>
                  <span className="conv-time">{unread.group ? '' : ''}</span>
                </div>
                <div className="conv-sub">
                  {lastByRoom.group?.preview ?? '所有在场角色可见'}
                </div>
              </div>
              {unread.group ? <span className="unread-badge">{unread.group}</span> : null}
            </button>

            {characters.map((character: Character) => {
              const room: Room = { kind: 'private', characterId: character.id };
              const key = roomKey(room);
              const badge = unread[key] ?? 0;
              const typing = game.typingCharacterId === character.id;
              return (
                <button
                  key={character.id}
                  type="button"
                  className={`conv-item${character.present ? '' : ' conv-absent'}`}
                  onClick={() => onOpenChat(room)}
                >
                  <Avatar
                    name={character.name}
                    color={character.color}
                    size="md"
                    present={character.present}
                  />
                  <div className="conv-main">
                    <div className="conv-line">
                      <span className="conv-name">{character.name}</span>
                      <span className="conv-model">{character.model || character.providerName}</span>
                    </div>
                    <div className="conv-sub">
                      {typing ? (
                        <span className="typing-text">正在输入…</span>
                      ) : (
                        lastByRoom[key]?.preview ?? '私聊 · 仅你们两人可见'
                      )}
                    </div>
                  </div>
                  {badge ? <span className="unread-badge">{badge}</span> : null}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {pickerOpen ? (
        <SessionPickerSheet
          onClose={() => setPickerOpen(false)}
          sessions={sessions.map((item) => item.session)}
          currentId={session?.id ?? null}
          onPick={(id) => {
            setPickerOpen(false);
            void game.selectSession(id);
          }}
          onNew={() => {
            setPickerOpen(false);
            onNewSession();
          }}
          onOpenChat={(room) => {
            setPickerOpen(false);
            onOpenChat(room);
          }}
        />
      ) : null}
    </div>
  );
}

interface SessionPickerSheetProps {
  sessions: Array<{ id: string; title: string; phase: string; status: string; kind: string; createdAt: number }>;
  currentId: string | null;
  onPick: (id: string) => void;
  onNew: () => void;
  onClose: () => void;
  onOpenChat: (room: Room) => void;
}

function SessionPickerSheet({ sessions, currentId, onPick, onNew, onClose }: SessionPickerSheetProps) {
  return (
    <Sheet title="切换会话" subtitle="同一时间观察一局" onClose={onClose}>
      <div className="session-picker">
        {sessions.length === 0 ? (
          <p className="sheet-empty">还没有任何会话</p>
        ) : (
          sessions.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`session-pick-item${item.id === currentId ? ' session-pick-active' : ''}`}
              onClick={() => onPick(item.id)}
            >
              <div className="session-pick-main">
                <span className="session-pick-title">{item.title}</span>
                <span className="session-pick-meta">
                  {item.kind === 'story37' ? 'STORY NO.37' : '常规'} · 阶段「{item.phase}」
                </span>
              </div>
              {item.id === currentId ? <Icon name="check" size={16} /> : null}
            </button>
          ))
        )}
        <button type="button" className="btn btn-ghost btn-block session-new-btn" onClick={onNew}>
          <Icon name="plus" size={14} />
          新建会话
        </button>
      </div>
    </Sheet>
  );
}
