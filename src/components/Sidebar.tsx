import { useEffect, useRef, useState } from 'react';
import type { Character, SessionDetail, SessionSummary } from '../../shared/types';
import type { Room } from '../types';
import { STATUS_LABELS } from '../labels';
import { Avatar } from './Avatar';

interface SidebarProps {
  sessions: SessionSummary[];
  currentSessionId: string | null;
  detail: SessionDetail | null;
  room: Room;
  unread: Record<string, number>;
  typingCharacterId: string | null;
  open: boolean;
  onSelectSession: (id: string) => void;
  onSelectRoom: (room: Room) => void;
  onNewSession: () => void;
  onOpenSettings: () => void;
  onClose: () => void;
}

/** 左侧栏：品牌、局选择器、房间列表（大厅 + 每个 AI 的私聊）、底部操作。 */
export function Sidebar({
  sessions,
  currentSessionId,
  detail,
  room,
  unread,
  typingCharacterId,
  open,
  onSelectSession,
  onSelectRoom,
  onNewSession,
  onOpenSettings,
  onClose,
}: SidebarProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!pickerOpen) return;
    const handleDown = (event: MouseEvent) => {
      if (!pickerRef.current) return;
      if (event.target instanceof Node && pickerRef.current.contains(event.target)) return;
      setPickerOpen(false);
    };
    window.addEventListener('mousedown', handleDown);
    return () => window.removeEventListener('mousedown', handleDown);
  }, [pickerOpen]);

  const characters: Character[] = detail?.characters ?? [];
  const session = detail?.session ?? null;
  const groupUnread = unread.group ?? 0;
  const groupTyping = typingCharacterId !== null;

  const selectRoom = (next: Room) => {
    onSelectRoom(next);
    onClose();
  };

  return (
    <aside className={`sidebar${open ? ' sidebar-open' : ''}`}>
      <div className="brand">
        <div className="brand-mark">37</div>
        <div className="brand-text">
          <h1 className="brand-title">STORY No.37</h1>
          <p className="brand-sub">AI 剧本杀实验场</p>
        </div>
        <button type="button" className="icon-btn sidebar-close" onClick={onClose} aria-label="关闭会话列表">
          ×
        </button>
      </div>

      {detail && session ? (
        <div className="session-picker" ref={pickerRef}>
          <button
            type="button"
            className="session-current"
            onClick={() => setPickerOpen((value) => !value)}
            aria-expanded={pickerOpen}
          >
            <span className="session-current-title">{session.title}</span>
            <span className="phase-chip">{session.phase}</span>
            <span className="caret" aria-hidden="true">
              ▾
            </span>
          </button>
          {pickerOpen ? (
            <div className="session-dropdown">
              <div className="dropdown-label">全部实验局</div>
              {sessions.length === 0 ? <div className="dropdown-empty">还没有实验局</div> : null}
              {sessions.map((item) => (
                <button
                  key={item.session.id}
                  type="button"
                  className={`dropdown-item${item.session.id === currentSessionId ? ' active' : ''}`}
                  onClick={() => {
                    setPickerOpen(false);
                    onSelectSession(item.session.id);
                    onClose();
                  }}
                >
                  <span className="dropdown-item-main">
                    <span className="dropdown-item-title">{item.session.title}</span>
                    <span className="dropdown-item-meta">
                      {STATUS_LABELS[item.session.status]} · {item.characters.length} 名角色 ·{' '}
                      {item.messageCount} 条消息
                    </span>
                  </span>
                  {item.session.id === currentSessionId ? (
                    <span className="dropdown-check" aria-hidden="true">
                      ✓
                    </span>
                  ) : null}
                </button>
              ))}
              <button
                type="button"
                className="dropdown-new"
                onClick={() => {
                  setPickerOpen(false);
                  onNewSession();
                  onClose();
                }}
              >
                ＋ 新建一局
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="rooms">
        <div className="rooms-label">房间</div>

        <button
          type="button"
          className={`room-item${room.kind === 'group' ? ' active' : ''}`}
          onClick={() => selectRoom({ kind: 'group' })}
          disabled={!detail}
        >
          <span className="room-avatar-group">
            {characters.slice(0, 3).map((character) => (
              <Avatar key={character.id} name={character.name} color={character.color} size="sm" />
            ))}
            {characters.length === 0 ? (
              <span className="avatar avatar-sm avatar-hall" aria-hidden="true">
                厅
              </span>
            ) : null}
          </span>
          <span className="room-info">
            <span className="room-title">审判大厅</span>
            <span className="room-sub">群聊 · 所有在场角色可见</span>
          </span>
          {groupTyping ? (
            <span className="mini-spinner" title="正在生成" aria-label="正在生成" />
          ) : groupUnread > 0 ? (
            <span className="badge">{groupUnread > 99 ? '99+' : groupUnread}</span>
          ) : null}
        </button>

        <div className="rooms-divider">
          <span>私聊</span>
        </div>

        {characters.length === 0 ? (
          <p className="rooms-empty">
            {detail ? '还没有 AI 角色，去「主持台」添加。' : '创建一局后，这里会列出每个 AI 的私聊。'}
          </p>
        ) : null}

        {characters.map((character) => {
          const key = `private:${character.id}`;
          const count = unread[key] ?? 0;
          const typing = typingCharacterId === character.id;
          const active = room.kind === 'private' && room.characterId === character.id;
          return (
            <button
              key={character.id}
              type="button"
              className={`room-item${active ? ' active' : ''}`}
              onClick={() => selectRoom({ kind: 'private', characterId: character.id })}
            >
              <Avatar name={character.name} color={character.color} size="md" />
              <span className="room-info">
                <span className="room-title" style={{ color: character.color }}>
                  {character.name}
                </span>
                <span className="room-sub">
                  {character.present ? '在场' : '离场'} · 私聊
                </span>
              </span>
              <span
                className={`presence ${character.present ? 'on' : 'off'}`}
                title={character.present ? '在场' : '离场'}
              />
              {typing ? (
                <span className="mini-spinner" title="正在生成" aria-label="正在生成" />
              ) : count > 0 ? (
                <span className="badge">{count > 99 ? '99+' : count}</span>
              ) : null}
            </button>
          );
        })}
      </div>

      <footer className="sidebar-footer">
        <button type="button" className="btn btn-primary new-session-btn" onClick={onNewSession}>
          ＋ 新建一局
        </button>
        <button type="button" className="btn" onClick={onOpenSettings}>
          设置
        </button>
      </footer>
    </aside>
  );
}
