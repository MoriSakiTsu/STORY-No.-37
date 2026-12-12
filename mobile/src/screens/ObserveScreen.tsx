import { useCallback, useEffect, useState } from 'react';
import type { Character, ContextPreview, SessionStats, TurnLog } from '../types';
import * as api from '../lib/api';
import { errorMessage } from '../lib/api';
import { useGame } from '../lib/game';
import { useToast } from '../components/Toast';
import { Avatar } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { formatTime } from '../utils';

type Tab = 'stats' | 'logs' | 'context';

/**
 * 观察台：模型行为的实时档案。
 * 统计 / 回合日志 / 上下文预览三个分页，移动端改为竖向卡片。
 */
export function ObserveScreen() {
  const game = useGame();
  const toast = useToast();
  const sid = game.sessionId;
  const session = game.detail?.session;
  const characters = game.detail?.characters ?? [];

  const [tab, setTab] = useState<Tab>('stats');
  const [stats, setStats] = useState<SessionStats | null>(null);
  const [logs, setLogs] = useState<TurnLog[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [contextCharId, setContextCharId] = useState<string | null>(null);
  const [context, setContext] = useState<ContextPreview | null>(null);
  const [contextLoading, setContextLoading] = useState(false);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  useEffect(() => {
    if (!contextCharId && characters[0]) setContextCharId(characters[0].id);
  }, [characters, contextCharId]);

  const load = useCallback(async () => {
    if (!sid) return;
    setLoading(true);
    try {
      if (tab === 'stats') setStats(await api.getStats(sid));
      else if (tab === 'logs') setLogs(await api.listTurnLogs(sid));
    } catch (error) {
      toast(errorMessage(error), 'error');
    } finally {
      setLoading(false);
    }
  }, [sid, tab, toast]);

  useEffect(() => {
    void load();
  }, [load, game.observerRefresh, sid]);

  useEffect(() => {
    if (!sid || !contextCharId || tab !== 'context') return;
    let cancelled = false;
    setContextLoading(true);
    api
      .getContextPreview(sid, contextCharId)
      .then((data) => {
        if (!cancelled) setContext(data);
      })
      .catch((error: unknown) => {
        if (!cancelled) toast(errorMessage(error), 'error');
      })
      .finally(() => {
        if (!cancelled) setContextLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sid, contextCharId, tab, game.observerRefresh, toast]);

  const copy = async (content: string, index: number) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedIndex(index);
      setTimeout(() => setCopiedIndex(null), 1500);
    } catch {
      toast('剪贴板不可用', 'error');
    }
  };

  if (!session) {
    return (
      <div className="screen">
        <header className="app-header">
          <div className="app-header-main">
            <span className="header-title">观察台</span>
            <div className="header-sub">选择一局后显示 AI 的行为档案</div>
          </div>
        </header>
        <div className="empty-state">
          <span className="empty-mark">
            <Icon name="eye" size={22} />
          </span>
          <h2>还没有可选用的会话</h2>
          <p>先在对话页创建或打开一局。</p>
        </div>
      </div>
    );
  }

  return (
    <div className="screen observe-screen">
      <header className="app-header">
        <div className="app-header-main">
          <span className="header-title">观察台</span>
          <div className="header-sub">{session.title}</div>
        </div>
        <div className="header-actions">
          <button
            type="button"
            className="icon-btn"
            onClick={() => void load()}
            disabled={loading || tab === 'context'}
            aria-label="刷新"
          >
            <Icon name="refresh" size={17} />
          </button>
        </div>
      </header>

      <div className="segmented">
        {(
          [
            ['stats', '统计'],
            ['logs', '回合日志'],
            ['context', '上下文'],
          ] as Array<[Tab, string]>
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={`segment${tab === value ? ' segment-active' : ''}`}
            onClick={() => setTab(value)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="observe-body">
        {tab === 'stats' ? (
          <div className="stats-pane">
            <div className="stat-summary">
              <div className="stat-summary-cell">
                <span className="stat-summary-num">{stats?.totalTurns ?? 0}</span>
                <span className="stat-summary-label">总行动</span>
              </div>
              <div className="stat-summary-cell">
                <span className="stat-summary-num">{stats?.totalMessages ?? 0}</span>
                <span className="stat-summary-label">总消息</span>
              </div>
            </div>
            {(stats?.characters ?? []).map((item) => (
              <div key={item.characterId} className="stat-card">
                <div className="stat-card-head">
                  <Avatar name={item.name} color={item.color} size="sm" present={item.present} />
                  <span className="stat-name">{item.name}</span>
                  <span className={`presence-tag${item.present ? '' : ' presence-tag-off'}`}>
                    {item.present ? '在场' : '离场'}
                  </span>
                </div>
                <div className="stat-grid">
                  <StatCell label="群聊" value={item.groupMessages} />
                  <StatCell label="私聊" value={item.privateMessages} />
                  <StatCell label="行动" value={item.turns} />
                  <StatCell label="失败" value={item.errors} />
                  <StatCell
                    label="平均延迟"
                    value={item.avgLatencyMs === null ? '—' : `${(item.avgLatencyMs / 1000).toFixed(1)}s`}
                  />
                </div>
                {Object.keys(item.actions).length > 0 ? (
                  <div className="stat-actions">
                    {Object.entries(item.actions).map(([action, count]) => (
                      <span key={action} className="stat-action-chip">
                        {actionLabel(action)} {count}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
            {stats && stats.characters.length === 0 ? (
              <p className="sheet-empty">还没有角色行动记录</p>
            ) : null}
          </div>
        ) : null}

        {tab === 'logs' ? (
          <div className="logs-pane">
            {(logs ?? []).length === 0 ? (
              <p className="sheet-empty">还没有回合记录，点「下一回合」试试。</p>
            ) : null}
            {(logs ?? []).map((log) => (
              <LogCard key={log.id} log={log} />
            ))}
          </div>
        ) : null}

        {tab === 'context' ? (
          <div className="context-pane">
            <div className="chip-row context-chips">
              {characters.map((character: Character) => (
                <button
                  key={character.id}
                  type="button"
                  className={`chip${contextCharId === character.id ? ' chip-active' : ''}`}
                  onClick={() => setContextCharId(character.id)}
                >
                  {character.name}
                </button>
              ))}
            </div>
            {contextLoading ? <p className="sheet-empty">加载中…</p> : null}
            {context ? (
              <>
                <p className="context-meta">
                  可见群聊 seq {context.visibleGroupSeq.length} 条 · 可见私聊{' '}
                  {context.visiblePrivateSeq.length} 条
                </p>
                <div className="context-list">
                  {context.messages.map((message, index) => (
                    <div key={index} className={`context-block context-${message.role}`}>
                      <div className="context-block-head">
                        <span className="context-role">{roleLabel(message.role)}</span>
                        <button
                          type="button"
                          className="icon-btn icon-btn-xs"
                          onClick={() => void copy(message.content, index)}
                          aria-label="复制"
                        >
                          <Icon name={copiedIndex === index ? 'check' : 'copy'} size={12} />
                        </button>
                      </div>
                      <pre className="context-text">{message.content}</pre>
                    </div>
                  ))}
                </div>
              </>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function StatCell({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="stat-cell">
      <span className="stat-cell-value">{value}</span>
      <span className="stat-cell-label">{label}</span>
    </div>
  );
}

const ACTION_LABELS: Record<string, string> = {
  speak_group: '群聊',
  speak_private: '私聊',
  stay_silent: '沉默',
  leave_scene: '离场',
  enter_scene: '回场',
};

function actionLabel(action: string): string {
  return ACTION_LABELS[action] ?? action;
}

function roleLabel(role: 'system' | 'user' | 'assistant'): string {
  return role === 'system' ? '系统' : role === 'user' ? 'GM' : 'AI';
}

function LogCard({ log }: { log: TurnLog }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="log-card">
      <button type="button" className="log-head" onClick={() => setOpen((value) => !value)}>
        <span className="log-round">第 {log.round} 轮</span>
        <span className="log-name">{log.characterName}</span>
        {log.action ? <span className="log-action">{actionLabel(log.action)}</span> : null}
        {log.error ? <span className="error-chip">失败</span> : null}
        <span className="log-time">{formatTime(log.createdAt)}</span>
        <Icon name={open ? 'chevron-down' : 'chevron-right'} size={14} />
      </button>
      {open ? (
        <div className="log-body">
          {log.latencyMs !== null ? (
            <p className="log-meta-line">延迟 {(log.latencyMs / 1000).toFixed(1)} 秒</p>
          ) : null}
          {log.thought ? (
            <div className="log-block">
              <span className="inner-label">思考</span>
              <p className="log-text">{log.thought}</p>
            </div>
          ) : null}
          {log.rawOutput ? (
            <div className="log-block">
              <span className="inner-label">原始输出</span>
              <pre className="log-raw">{log.rawOutput}</pre>
            </div>
          ) : null}
          {log.error ? (
            <div className="log-block">
              <span className="inner-label">错误</span>
              <p className="log-text log-error">{log.error}</p>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
