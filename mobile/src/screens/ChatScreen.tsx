import { useEffect, useMemo, useRef, useState } from 'react';
import type { Character, Room } from '../types';
import { PHASE_PRESETS } from '../types';
import { useGame } from '../lib/game';
import { messageRoomKey, roomKey } from '../types';
import { Avatar } from '../components/Avatar';
import { DiceSheet } from '../components/DiceSheet';
import { Icon } from '../components/Icon';
import { MessageItem } from '../components/MessageItem';
import { Sheet } from '../components/Sheet';

interface ChatScreenProps {
  room: Room;
  onBack: () => void;
  onOpenObserve: () => void;
}

/**
 * 全屏聊天页：群聊或某个角色的私聊。
 * 顶部主持条给 GM 用：下一回合 / 自动推进 / 停止；更多里是阶段与在场设置。
 */
export function ChatScreen({ room, onBack, onOpenObserve }: ChatScreenProps) {
  const game = useGame();
  const { detail, messages, sending, running, typingCharacterId } = game;
  const session = detail?.session;
  const characters = detail?.characters ?? [];

  const [text, setText] = useState('');
  const [diceOpen, setDiceOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);

  const key = roomKey(room);
  const character =
    room.kind === 'private'
      ? characters.find((item) => item.id === room.characterId) ?? null
      : null;

  const roomMessages = useMemo(
    () => messages.filter((message) => messageRoomKey(message) === key),
    [messages, key],
  );

  /* 进入聊天页时激活房间（清未读 + 记录已读）。 */
  useEffect(() => {
    game.setRoom(room);
    return () => game.setRoom(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  /* 新消息自动滚到底。 */
  const listRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [roomMessages.length, typingCharacterId]);

  const typingInRoom =
    typingCharacterId !== null &&
    (room.kind === 'group' || typingCharacterId === room.characterId);

  const send = async () => {
    const content = text.trim();
    if (!content || sending) return;
    const ok = await game.send(content, room);
    if (ok) setText('');
  };

  const title = room.kind === 'group' ? '群聊' : (character?.name ?? '私聊');
  const subtitle =
    room.kind === 'group'
      ? session
        ? `所有在场角色可见 · 阶段「${session.phase}」· 第 ${session.round} 轮`
        : ''
      : character
        ? `${character.present ? '在场' : '离场'} · 私聊只有你们两人可见`
        : '';

  return (
    <div className="screen chat-screen">
      <header className="app-header chat-header">
        <button type="button" className="icon-btn" onClick={onBack} aria-label="返回">
          <Icon name="arrow-left" size={20} />
        </button>
        <div className="chat-header-main">
          <span className="header-title">{title}</span>
          <span className="chat-header-sub">{subtitle}</span>
        </div>
        <div className="header-actions">
          <button type="button" className="icon-btn" onClick={onOpenObserve} aria-label="观察台">
            <Icon name="eye" size={18} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setSettingsOpen(true)}
            aria-label="会话设置"
          >
            <Icon name="more" size={18} />
          </button>
        </div>
      </header>

      <div className="gm-bar">
        <span className="gm-bar-phase">{session ? `阶段 ${session.phase}` : ''}</span>
        <button
          type="button"
          className="gm-bar-btn"
          onClick={() => void game.nextTurn()}
          disabled={running || session?.status === 'ended'}
        >
          <Icon name="play" size={13} />
          下一回合
        </button>
        <button
          type="button"
          className="gm-bar-btn"
          onClick={() => void game.autoTurns()}
          disabled={running || session?.status === 'ended'}
        >
          <Icon name="refresh" size={13} />
          自动 1 轮
        </button>
        <button
          type="button"
          className="gm-bar-btn gm-bar-stop"
          onClick={() => void game.stopTurns()}
          disabled={!running}
        >
          <Icon name="stop" size={12} />
          停止
        </button>
      </div>

      <div className="chat-list" ref={listRef}>
        {room.kind === 'private' && character ? (
          <div className="private-hint">
            <Avatar name={character.name} color={character.color} size="sm" />
            <span>
              与 <b>{character.name}</b> 的私聊 · {character.providerName}
              {character.model ? ` / ${character.model}` : ''}
            </span>
          </div>
        ) : null}

        {roomMessages.length === 0 ? (
          <div className="chat-empty">
            <Icon name="message" size={22} />
            <p>{room.kind === 'group' ? '发第一条消息，让角色们注意到你。' : '说点什么，或让 TA 先行动。'}</p>
          </div>
        ) : (
          roomMessages.map((message) => (
            <MessageItem
              key={message.id}
              message={message}
              character={
                message.senderId
                  ? characters.find((item: Character) => item.id === message.senderId) ?? null
                  : null
              }
              flat={room.kind === 'group'}
            />
          ))
        )}

        {typingInRoom ? (
          <div className="typing-row">
            <span className="typing-dots">
              <i />
              <i />
              <i />
            </span>
            <span>
              {room.kind === 'group'
                ? `${characters.find((item) => item.id === typingCharacterId)?.name ?? '角色'} 正在输入…`
                : `${character?.name ?? '角色'} 正在输入…`}
            </span>
          </div>
        ) : null}
      </div>

      <div className="composer-bar">
        <button
          type="button"
          className="composer-tool"
          onClick={() => setDiceOpen(true)}
          aria-label="骰子"
        >
          <Icon name="dice" size={20} />
        </button>
        <input
          className="composer-input"
          placeholder={room.kind === 'group' ? '以 GM 身份发言…' : `私聊 ${character?.name ?? '角色'}…`}
          value={text}
          disabled={session?.status === 'ended'}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void send();
          }}
        />
        <button
          type="button"
          className="composer-send"
          onClick={() => void send()}
          disabled={!text.trim() || sending || session?.status === 'ended'}
          aria-label="发送"
        >
          <Icon name="send" size={17} />
        </button>
      </div>

      {diceOpen ? (
        <Sheet title="骰子判定" subtitle="结果仅本地显示，不会发送给 AI" onClose={() => setDiceOpen(false)}>
          <DiceSheet onClose={() => setDiceOpen(false)} />
        </Sheet>
      ) : null}

      {settingsOpen ? (
        <Sheet title="会话设置" subtitle={session?.title} onClose={() => setSettingsOpen(false)}>
          <div className="settings-sheet">
            <div className="settings-block">
              <div className="settings-label">阶段</div>
              <div className="chip-row">
                {PHASE_PRESETS.map((phase) => (
                  <button
                    key={phase}
                    type="button"
                    className={`chip${session?.phase === phase ? ' chip-active' : ''}`}
                    onClick={() => void game.setPhase(phase)}
                  >
                    {phase}
                  </button>
                ))}
              </div>
            </div>

            <div className="settings-block">
              <div className="settings-label">在场角色</div>
              <div className="presence-list">
                {characters.map((item: Character) => (
                  <div key={item.id} className="presence-row">
                    <Avatar name={item.name} color={item.color} size="sm" present={item.present} />
                    <span className="presence-name">{item.name}</span>
                    {item.cardKey ? <span className="card-chip">角色卡</span> : null}
                    <button
                      type="button"
                      className="btn btn-xs"
                      onClick={() => void game.togglePresence(item.id, !item.present)}
                    >
                      {item.present ? '设为离场' : '设为在场'}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="settings-block">
              <div className="settings-label">本局</div>
              <div className="settings-actions">
                {session?.status === 'paused' ? (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void game.setStatus('running')}
                  >
                    继续
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void game.setStatus('paused')}
                    disabled={session?.status === 'ended' || session?.status === 'setup'}
                  >
                    暂停
                  </button>
                )}
                {confirmEnd ? (
                  <>
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      onClick={() => {
                        setConfirmEnd(false);
                        void game.setStatus('ended');
                      }}
                    >
                      确认结束
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => setConfirmEnd(false)}>
                      取消
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() => setConfirmEnd(true)}
                    disabled={session?.status === 'ended'}
                  >
                    结束本局
                  </button>
                )}
              </div>
            </div>
          </div>
        </Sheet>
      ) : null}
    </div>
  );
}
