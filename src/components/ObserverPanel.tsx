import { useState } from 'react';
import type { Character, SessionDetail } from '../../shared/types';
import { Icon } from './Icon';
import { ObserverContext } from './ObserverContext';
import { ObserverLogs } from './ObserverLogs';
import { ObserverStats } from './ObserverStats';

type TabKey = 'stats' | 'logs' | 'context';

const TABS: Array<{ key: TabKey; label: string }> = [
  { key: 'stats', label: '统计' },
  { key: 'logs', label: '回合日志' },
  { key: 'context', label: '上下文预览' },
];

interface ObserverPanelProps {
  sessionId: string | null;
  detail: SessionDetail | null;
  refreshToken: number;
  open: boolean;
  onToggle: () => void;
}

/** 右侧观察台：统计 / 回合日志 / 上下文预览，可折叠。 */
export function ObserverPanel({ sessionId, detail, refreshToken, open, onToggle }: ObserverPanelProps) {
  const [tab, setTab] = useState<TabKey>('stats');
  const [reload, setReload] = useState(0);
  const characters: Character[] = detail?.characters ?? [];
  const refreshKey = refreshToken + reload;

  return (
    <aside className={`observer${open ? ' observer-open' : ''}`} aria-label="观察台">
      <header className="observer-header">
        <div className="observer-heading">
          <h2>观察台</h2>
          <p>模型行为的实时档案</p>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={() => setReload((value) => value + 1)}
          title="刷新数据"
          aria-label="刷新数据"
        >
          <Icon name="refresh" size={14} />
        </button>
        <button
          type="button"
          className="icon-btn observer-close"
          onClick={onToggle}
          title="收起观察台"
          aria-label="收起观察台"
        >
          <Icon name="close" size={14} />
        </button>
      </header>

      <div className="tabs" role="tablist" aria-label="观察台视图">
        {TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={tab === item.key}
            className={`tab${tab === item.key ? ' active' : ''}`}
            onClick={() => setTab(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="panel-body">
        {!sessionId ? (
          <div className="panel-empty">选择一局后，这里会显示 AI 的行为档案。</div>
        ) : tab === 'stats' ? (
          <ObserverStats sessionId={sessionId} refreshKey={refreshKey} />
        ) : tab === 'logs' ? (
          <ObserverLogs sessionId={sessionId} refreshKey={refreshKey} />
        ) : (
          <ObserverContext sessionId={sessionId} characters={characters} refreshKey={refreshKey} />
        )}
      </div>
    </aside>
  );
}
