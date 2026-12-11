import { useCallback, useEffect, useState } from 'react';
import type { Character, ContextPreview } from '../../shared/types';
import { errorMessage, getContextPreview } from '../api';
import { useToast } from './Toast';
import { PanelSkeleton } from './Skeleton';

interface ObserverContextProps {
  sessionId: string;
  characters: Character[];
  refreshKey: number;
}

/** 观察台 · 上下文预览：查看每个 AI 这一回合真正收到的 system + user 提示词原文。 */
export function ObserverContext({ sessionId, characters, refreshKey }: ObserverContextProps) {
  const toast = useToast();
  const [selectedId, setSelectedId] = useState<string>(characters[0]?.id ?? '');
  const [preview, setPreview] = useState<ContextPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (characters.length === 0) {
      setSelectedId('');
      return;
    }
    if (!characters.some((character) => character.id === selectedId)) {
      setSelectedId(characters[0]!.id);
    }
  }, [characters, selectedId]);

  const load = useCallback(async () => {
    if (!selectedId) {
      setPreview(null);
      return;
    }
    setLoading(true);
    setError(null);
    setPreview((prev) => (prev && prev.character.id === selectedId ? prev : null));
    try {
      setPreview(await getContextPreview(sessionId, selectedId));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [sessionId, selectedId]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const copy = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(`已复制${label}`, 'success');
    } catch {
      toast('复制失败，请手动选择文本复制', 'error');
    }
  };

  if (characters.length === 0) {
    return <div className="panel-empty">本局还没有角色，无法预览上下文。</div>;
  }

  const systemText =
    preview?.messages
      .filter((message) => message.role === 'system')
      .map((message) => message.content)
      .join('\n\n') ?? '';
  const userText =
    preview?.messages
      .filter((message) => message.role !== 'system')
      .map((message) => message.content)
      .join('\n\n') ?? '';

  return (
    <div className="context-tab">
      <div className="context-select-row">
        <span className="context-select-label">查看角色</span>
        <select
          className="select"
          value={selectedId}
          onChange={(event) => setSelectedId(event.target.value)}
        >
          {characters.map((character) => (
            <option key={character.id} value={character.id}>
              {character.name}
            </option>
          ))}
        </select>
      </div>

      {preview ? (
        <p className="context-hint">
          这是「{preview.character.name}」本回合实际会收到的完整提示词（共 {preview.messages.length}{' '}
          条消息）。
        </p>
      ) : null}

      {preview ? (
        <>
          <div className="seq-row">
            <span className="seq-label">可见群聊序号</span>
            <span className="seq-list">
              {preview.visibleGroupSeq.length > 0
                ? preview.visibleGroupSeq.map((seq) => `#${seq}`).join(' ')
                : '（无）'}
            </span>
          </div>
          <div className="seq-row">
            <span className="seq-label">可见私聊序号</span>
            <span className="seq-list">
              {preview.visiblePrivateSeq.length > 0
                ? preview.visiblePrivateSeq.map((seq) => `#${seq}`).join(' ')
                : '（无）'}
            </span>
          </div>

          <section className="prompt-block">
            <div className="prompt-head">
              <span>系统提示词</span>
              <button
                type="button"
                className="btn btn-xs"
                onClick={() => void copy('系统提示词', systemText)}
              >
                复制
              </button>
            </div>
            <pre className="prompt-pre">{systemText || '（空）'}</pre>
          </section>

          <section className="prompt-block">
            <div className="prompt-head">
              <span>用户消息</span>
              <button
                type="button"
                className="btn btn-xs"
                onClick={() => void copy('用户消息', userText)}
              >
                复制
              </button>
            </div>
            <pre className="prompt-pre">{userText || '（空）'}</pre>
          </section>
        </>
      ) : loading ? (
        <PanelSkeleton rows={2} />
      ) : error ? (
        <div className="panel-error">
          <p>{error}</p>
          <button type="button" className="btn btn-sm" onClick={() => void load()}>
            重试
          </button>
        </div>
      ) : null}
    </div>
  );
}
