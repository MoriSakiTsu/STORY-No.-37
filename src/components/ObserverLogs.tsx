import { useCallback, useEffect, useState } from 'react';
import { errorMessage, listTurnLogs } from '../api';
import type { TurnLog } from '../types';
import { actionLabel, formatLatency, formatTime } from '../format';
import { Icon } from './Icon';
import { PanelSkeleton } from './Skeleton';

interface ObserverLogsProps {
  sessionId: string;
  refreshKey: number;
}

/** 观察台 · 回合日志：倒序展示每次模型调用的行动、延迟与原始输出。 */
export function ObserverLogs({ sessionId, refreshKey }: ObserverLogsProps) {
  const [logs, setLogs] = useState<TurnLog[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setLogs(await listTurnLogs(sessionId));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  if (loading && !logs) return <PanelSkeleton rows={4} />;
  if (error) {
    return (
      <div className="panel-error">
        <p>{error}</p>
        <button type="button" className="btn btn-sm" onClick={() => void load()}>
          重试
        </button>
      </div>
    );
  }
  if (!logs || logs.length === 0) {
    return <div className="panel-empty">还没有回合日志。点「下一回合」后这里会记录每次模型输出。</div>;
  }

  return (
    <div className="log-list">
      {logs.map((log) => (
        <LogItem key={log.id} log={log} />
      ))}
    </div>
  );
}

function LogItem({ log }: { log: TurnLog }) {
  const [open, setOpen] = useState(false);
  const hasDetail = Boolean(log.thought || log.rawOutput);

  return (
    <div className={`log-item${log.error ? ' log-item-error' : ''}`}>
      <button
        type="button"
        className="log-head"
        onClick={() => setOpen((value) => !value)}
        disabled={!hasDetail}
      >
        <span className="log-char">{log.characterName}</span>
        <span className="log-action">{actionLabel(log.action)}</span>
        {log.error ? <span className="error-chip">出错</span> : null}
        <span className="log-meta">
          第 {log.round} 轮 · {formatLatency(log.latencyMs)} · {formatTime(log.createdAt)}
        </span>
        {hasDetail ? (
          <span className="log-caret">
            <Icon
              name="chevron-down"
              size={12}
              style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.12s' }}
            />
          </span>
        ) : null}
      </button>

      {log.error ? <p className="log-error-text">{log.error}</p> : null}

      {open && hasDetail ? (
        <div className="log-detail">
          {log.thought ? (
            <div className="inner-row">
              <span className="inner-label">思考</span>
              <p className="thought-quote">{log.thought}</p>
            </div>
          ) : null}
          {log.rawOutput ? (
            <div className="inner-row">
              <span className="inner-label">原始输出</span>
              <pre className="raw-pre">{log.rawOutput}</pre>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
