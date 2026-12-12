import { useEffect, useRef, useState } from 'react';
import type { Character, ChatMessage } from '../../shared/types';
import type { Room } from '../types';
import { Icon } from './Icon';
import { MessageItem } from './MessageItem';
import { TypingIndicator } from './TypingIndicator';

interface MessageListProps {
  messages: ChatMessage[];
  characters: Character[];
  room: Room;
  typingCharacter: Character | null;
}

const BOTTOM_THRESHOLD = 80;

/** 消息列表：按 seq 升序、自动贴底、上滚时显示「回到最新」浮标。 */
export function MessageList({ messages, characters, room, typingCharacter }: MessageListProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const atBottomRef = useRef(true);
  const prevCountRef = useRef(0);
  const prevRoomRef = useRef('');
  const prevTypingRef = useRef<string | null>(null);

  const [atBottom, setAtBottom] = useState(true);
  const [pending, setPending] = useState(0);

  const roomKeyValue = room.kind === 'group' ? 'group' : `private:${room.characterId}`;
  const typingId = typingCharacter?.id ?? null;

  const scrollToBottom = (smooth: boolean) => {
    const element = scrollRef.current;
    if (!element) return;
    element.scrollTo({ top: element.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  };

  const handleScroll = () => {
    const element = scrollRef.current;
    if (!element) return;
    const bottom = element.scrollHeight - element.scrollTop - element.clientHeight < BOTTOM_THRESHOLD;
    atBottomRef.current = bottom;
    setAtBottom(bottom);
    if (bottom) setPending(0);
  };

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;

    if (prevRoomRef.current !== roomKeyValue) {
      prevRoomRef.current = roomKeyValue;
      prevCountRef.current = messages.length;
      atBottomRef.current = true;
      setAtBottom(true);
      setPending(0);
      element.scrollTop = element.scrollHeight;
      return;
    }

    const grown = messages.length - prevCountRef.current;
    prevCountRef.current = messages.length;
    if (grown <= 0) return;

    if (atBottomRef.current) {
      element.scrollTo({ top: element.scrollHeight, behavior: 'smooth' });
      setPending(0);
    } else {
      setPending((value) => value + grown);
    }
  }, [messages, roomKeyValue]);

  useEffect(() => {
    const appeared = typingId !== null && prevTypingRef.current !== typingId;
    prevTypingRef.current = typingId;
    if (!appeared) return;
    if (!atBottomRef.current) return;
    scrollToBottom(true);
  }, [typingId]);

  const characterById = new Map(characters.map((character) => [character.id, character]));
  const emptyTitle = room.kind === 'group' ? '群聊还很安静' : '还没有私聊消息';
  const emptyText =
    room.kind === 'group'
      ? characters.length === 0
        ? '本会话还没有角色。打开「会话设置」添加角色，或到「设置」检查模型渠道。'
        : '点击右上角「下一回合」让角色开始行动，也可以直接以 GM 身份发言。'
      : '在下方输入框单独询问该角色，其他角色看不到这段对话。';

  return (
    <div className="message-area">
      <div className="message-list" ref={scrollRef} onScroll={handleScroll}>
        {messages.length === 0 ? (
          <div className="chat-empty">
            <span className="chat-empty-mark">
              <Icon name="message" size={18} />
            </span>
            <h3>{emptyTitle}</h3>
            <p>{emptyText}</p>
          </div>
        ) : (
          messages.map((message) => (
            <MessageItem
              key={message.id}
              message={message}
              character={message.senderId ? characterById.get(message.senderId) ?? null : null}
              flat={room.kind === 'group'}
            />
          ))
        )}
        {typingCharacter ? <TypingIndicator name={typingCharacter.name} /> : null}
      </div>

      {!atBottom ? (
        <button
          type="button"
          className="back-to-latest"
          onClick={() => {
            scrollToBottom(true);
            atBottomRef.current = true;
            setAtBottom(true);
            setPending(0);
          }}
        >
          {pending > 0 ? `回到最新 · ${pending} 条新消息` : '回到最新'}
        </button>
      ) : null}
    </div>
  );
}
