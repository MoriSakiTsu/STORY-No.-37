import type { CSSProperties } from 'react';
import type { Character, GameSession } from '../../shared/types';
import type { Room } from '../types';
import { STATUS_LABELS } from '../labels';
import { Icon } from './Icon';

interface ChatHeaderProps {
  room: Room;
  session: GameSession;
  characters: Character[];
  privateCharacter: Character | null;
  running: boolean;
  observerOpen: boolean;
  onNext: () => void;
  onAuto: () => void;
  onStop: () => void;
  onStart: () => void;
  onOpenDirector: () => void;
  onToggleObserver: () => void;
  onToggleSidebar: () => void;
}

/** 聊天主区标题栏：房间信息 + 推进控制 + 观察台/侧栏开关。 */
export function ChatHeader({
  room,
  session,
  characters,
  privateCharacter,
  running,
  observerOpen,
  onNext,
  onAuto,
  onStop,
  onStart,
  onOpenDirector,
  onToggleObserver,
  onToggleSidebar,
}: ChatHeaderProps) {
  const ended = session.status === 'ended';
  const setup = session.status === 'setup';
  const turnDisabled = running || ended || setup;
  const presentCharacters = characters.filter((character) => character.present);

  return (
    <header className="chat-header">
      <button
        type="button"
        className="icon-btn sidebar-toggle"
        onClick={onToggleSidebar}
        aria-label="显示会话列表"
        title="会话列表"
      >
        <Icon name="menu" size={16} />
      </button>

      <div className="chat-title">
        <div className="chat-title-line">
          <h1>{room.kind === 'group' ? '群聊' : `与 ${privateCharacter?.name ?? '角色'} 的私聊`}</h1>
          {session.kind === 'story37' ? <span className="mode-chip">STORY NO.37</span> : null}
          <span className={`status-chip status-${session.status}`}>{STATUS_LABELS[session.status]}</span>
        </div>
        <p className="chat-subtitle">
          {room.kind === 'group'
            ? `阶段「${session.phase}」 · 第 ${session.round} 轮`
            : privateCharacter
              ? `${privateCharacter.present ? '在场' : '离场'} · 私聊内容只有你和 ${privateCharacter.name} 可见`
              : '私聊内容只有你和该角色可见'}
        </p>
      </div>

      {room.kind === 'group' ? (
        <div className="chat-roster" aria-label="在场角色">
          {presentCharacters.map((character) => (
            <span
              key={character.id}
              className="roster-chip"
              style={{ '--chip-color': character.color } as CSSProperties}
              title={`${character.name}（在场）`}
            >
              {character.name}
            </span>
          ))}
          {characters.length === 0 ? <span className="roster-empty">还没有角色</span> : null}
          {characters.length > 0 && presentCharacters.length === 0 ? (
            <span className="roster-empty">无人在场</span>
          ) : null}
        </div>
      ) : null}

      <div className="chat-actions">
        <button
          type="button"
          className="btn btn-sm"
          onClick={onNext}
          disabled={turnDisabled}
          title="让下一位角色行动"
        >
          {running ? '生成中…' : '下一回合'}
        </button>
        <button
          type="button"
          className="btn btn-sm"
          onClick={onAuto}
          disabled={turnDisabled}
          title="按顺序自动推进一轮"
        >
          自动推进
        </button>
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          onClick={onStop}
          disabled={!running}
          title="停止当前生成"
        >
          停止
        </button>
        {setup ? (
          <button type="button" className="btn btn-sm btn-primary" onClick={onStart} disabled={running}>
            开始游戏
          </button>
        ) : null}
        <button type="button" className="btn btn-sm" onClick={onOpenDirector}>
          会话设置
        </button>
        <button
          type="button"
          className={`icon-btn${observerOpen ? ' active' : ''}`}
          onClick={onToggleObserver}
          title={observerOpen ? '收起观察台' : '展开观察台'}
          aria-label="切换观察台"
        >
          <Icon name="panel" size={16} />
        </button>
      </div>
    </header>
  );
}
