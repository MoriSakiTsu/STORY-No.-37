import { useState } from 'react';
import type { Character, ChatMessage } from '../types';
import { Avatar } from './Avatar';
import { formatTime } from '../utils';

interface MessageItemProps {
  message: ChatMessage;
  character: Character | null;
  /** 私聊用气泡、群聊用扁平行（与桌面一致）。 */
  flat?: boolean;
}

/**
 * 单条消息（移动端）：
 * - 系统消息居中胶囊；`meta.gmOnly` 审计消息改为虚线卡片 + 「仅 GM 可见」标签。
 * - GM 右侧主色气泡；角色左侧气泡，名字用角色色。
 * - 带 thought / actionDetail 的 AI 消息可展开「查看内心」。
 */
export function MessageItem({ message, character, flat = false }: MessageItemProps) {
  const [expanded, setExpanded] = useState(false);
  const meta = message.meta;
  const gmOnly = meta?.gmOnly === true;

  if (gmOnly) {
    return (
      <div className={`msg-audit${meta?.error ? ' msg-audit-error' : ''}`}>
        <span className="audit-tag">仅 GM 可见</span>
        <div className="audit-head">
          <span className="audit-title">场外审计</span>
          {meta?.error ? <span className="error-chip">行动失败</span> : null}
          <span className="msg-time">{formatTime(message.createdAt)}</span>
        </div>
        <p className="audit-content">{message.content}</p>
      </div>
    );
  }

  if (message.senderType === 'system') {
    return (
      <div className="msg-system">
        <span className="msg-system-pill">{message.content}</span>
      </div>
    );
  }

  const self = message.senderType === 'gm';
  const hasInner = Boolean(meta?.thought || meta?.actionDetail);

  return (
    <div className={`message ${self ? 'row-self' : 'row-other'}${flat ? ' message-flat' : ''}`}>
      {!self ? <Avatar name={message.senderName} color={character?.color ?? '#8a867d'} size="md" /> : null}
      <div className="message-main">
        <div className="message-head">
          <span className="msg-name" style={!self && character ? { color: character.color } : undefined}>
            {message.senderName}
          </span>
          <span className="msg-time">{formatTime(message.createdAt)}</span>
          {hasInner ? (
            <button
              type="button"
              className={`msg-tool${expanded ? ' open' : ''}`}
              onClick={() => setExpanded((value) => !value)}
            >
              {expanded ? '收起内心' : '查看内心'}
            </button>
          ) : null}
        </div>
        <div className="bubble">{message.content}</div>
        {expanded && hasInner ? (
          <div className="msg-inner">
            {meta?.thought ? (
              <div className="inner-row">
                <span className="inner-label">思考</span>
                <p className="inner-text">{meta.thought}</p>
              </div>
            ) : null}
            {meta?.actionDetail ? (
              <div className="inner-row">
                <span className="inner-label">场外行动</span>
                <p className="inner-text">{meta.actionDetail}</p>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
      {self ? <span className="gm-self-tag">GM</span> : null}
    </div>
  );
}
