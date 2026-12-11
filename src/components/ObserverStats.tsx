import { useCallback, useEffect, useState } from 'react';
import { errorMessage, getStats } from '../api';
import type { SessionStats } from '../types';
import { actionLabel, formatLatency } from '../format';
import { Avatar } from './Avatar';
import { PanelSkeleton } from './Skeleton';

interface ObserverStatsProps {
  sessionId: string;
  refreshKey: number;
}

/** 观察台 · 统计：每角色一行行为指标。 */
export function ObserverStats({ sessionId, refreshKey }: ObserverStatsProps) {
  const [stats, setStats] = useState<SessionStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setStats(await getStats(sessionId));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  if (loading && !stats) return <PanelSkeleton rows={3} />;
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
  if (!stats || stats.characters.length === 0) {
    return <div className="panel-empty">还没有角色统计数据。</div>;
  }

  return (
    <div className="stats-list">
      {stats.characters.map((character) => {
        const actions = Object.entries(character.actions);
        return (
          <div key={character.characterId} className="stat-row">
            <div className="stat-head">
              <Avatar name={character.name} color={character.color} size="sm" />
              <span className="stat-name" style={{ color: character.color }}>
                {character.name}
              </span>
              <span
                className={`presence ${character.present ? 'on' : 'off'}`}
                title={character.present ? '在场' : '离场'}
              />
              <span className="stat-presence">{character.present ? '在场' : '离场'}</span>
            </div>
            <div className="stat-metrics">
              <span>
                群聊 <b>{character.groupMessages}</b>
              </span>
              <span>
                私聊 <b>{character.privateMessages}</b>
              </span>
              <span>
                行动 <b>{character.turns}</b>
              </span>
              <span className={character.errors > 0 ? 'danger' : undefined}>
                失败 <b>{character.errors}</b>
              </span>
              <span>
                平均延迟 <b>{formatLatency(character.avgLatencyMs)}</b>
              </span>
            </div>
            {actions.length > 0 ? (
              <div className="stat-actions">
                {actions.map(([action, count]) => (
                  <span key={action} className="chip">
                    {actionLabel(action)} × {count}
                  </span>
                ))}
              </div>
            ) : (
              <p className="stat-hint">还没有行动记录</p>
            )}
          </div>
        );
      })}
      <p className="stats-total">
        共 {stats.totalTurns} 次行动 · {stats.totalMessages} 条消息
      </p>
    </div>
  );
}
