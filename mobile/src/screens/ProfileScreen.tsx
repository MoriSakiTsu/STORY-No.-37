import { useState } from 'react';
import * as api from '../lib/api';
import { errorMessage } from '../lib/api';
import { useGame } from '../lib/game';
import { useToast } from '../components/Toast';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Sheet';

interface ProfileScreenProps {
  onNewSession: () => void;
  onReconnect: () => void;
}

interface ProviderDraft {
  id?: string;
  name: string;
  baseUrl: string;
  apiKey: string;
  defaultModel: string;
}

const EMPTY_DRAFT: ProviderDraft = {
  name: '',
  baseUrl: 'https://api.deepseek.com',
  apiKey: '',
  defaultModel: 'deepseek-chat',
};

/** 我的：连接信息、当前会话、模型渠道、关于。 */
export function ProfileScreen({ onNewSession, onReconnect }: ProfileScreenProps) {
  const game = useGame();
  const toast = useToast();
  const { sessions, sessionId, providers, online, streamStatus, serverUrl, mode } = game;
  const current = sessions.find((item) => item.session.id === sessionId) ?? null;

  const [draft, setDraft] = useState<ProviderDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);

  const saveProvider = async () => {
    if (!draft || busy) return;
    const name = draft.name.trim();
    const baseUrl = draft.baseUrl.trim();
    if (!name || !baseUrl) {
      toast('名称和 Base URL 不能为空', 'error');
      return;
    }
    setBusy(true);
    try {
      if (draft.id) {
        await api.updateProvider(draft.id, {
          name,
          baseUrl,
          defaultModel: draft.defaultModel.trim(),
          ...(draft.apiKey.trim() ? { apiKey: draft.apiKey.trim() } : {}),
        });
        toast('渠道已更新', 'success');
      } else {
        await api.createProvider({
          name,
          baseUrl,
          defaultModel: draft.defaultModel.trim(),
          apiKey: draft.apiKey.trim(),
        });
        toast('渠道已添加', 'success');
      }
      setDraft(null);
      await game.refreshProviders();
    } catch (error) {
      toast(errorMessage(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const removeProvider = async (id: string) => {
    try {
      await api.deleteProvider(id);
      toast('渠道已删除', 'success');
      setConfirmDeleteId(null);
      await game.refreshProviders();
    } catch (error) {
      toast(errorMessage(error), 'error');
    }
  };

  const testProvider = async (id: string) => {
    setTestingId(id);
    try {
      const result = await api.testProvider(id);
      if (result.ok) toast(`连接正常${result.sample ? ` · ${result.sample.slice(0, 24)}` : ''}`, 'success');
      else toast(result.error ?? '连接失败', 'error');
    } catch (error) {
      toast(errorMessage(error), 'error');
    } finally {
      setTestingId(null);
    }
  };

  return (
    <div className="screen profile-screen">
      <header className="app-header">
        <div className="app-header-main">
          <span className="header-title">我的</span>
          <div className="header-sub">连接、渠道与会话管理</div>
        </div>
      </header>

      <div className="profile-body">
        {/* 运行模式 */}
        <section className="card">
          <div className="card-head">
            <span className="card-title">运行模式</span>
            <span className={`conn-pill conn-${mode === 'local' ? 'on' : online ? 'slow' : 'off'}`}>
              {mode === 'local' ? '本机模式' : streamStatus === 'open' ? '连接电脑' : '离线'}
            </span>
          </div>
          <p className="about-note">
            {mode === 'local'
              ? '数据保存在这台手机上，不需要电脑；电脑关机也不影响使用。'
              : `会话与数据来自电脑端服务（${serverUrl ?? '未设置'}），电脑关机后无法使用。`}
          </p>
          {mode === 'local' ? (
            <div className="card-actions">
              <button type="button" className="btn btn-sm" onClick={() => game.switchToServer()}>
                <Icon name="link" size={13} />
                连接电脑端（可选）
              </button>
            </div>
          ) : (
            <>
              <div className="kv-row">
                <span className="kv-key">服务器</span>
                <span className="kv-val kv-mono">{serverUrl ?? '未设置'}</span>
              </div>
              <div className="card-actions">
                <button type="button" className="btn btn-sm" onClick={onReconnect}>
                  <Icon name="link" size={13} />
                  更换服务器
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void game.refreshCurrent()}
                >
                  <Icon name="refresh" size={13} />
                  重新同步
                </button>
                <button type="button" className="btn btn-sm" onClick={() => game.switchToLocal()}>
                  改回本机模式
                </button>
              </div>
            </>
          )}
        </section>

        {/* 当前会话 */}
        <section className="card">
          <div className="card-head">
            <span className="card-title">当前会话</span>
            <button type="button" className="icon-btn icon-btn-xs" onClick={onNewSession} aria-label="新建">
              <Icon name="plus" size={15} />
            </button>
          </div>
          {current ? (
            <>
              <div className="kv-row">
                <span className="kv-key">标题</span>
                <span className="kv-val">{current.session.title}</span>
              </div>
              <div className="kv-row">
                <span className="kv-key">类型</span>
                <span className="kv-val">
                  {current.session.kind === 'story37' ? 'STORY NO.37' : '常规会话'}
                </span>
              </div>
              <div className="kv-row">
                <span className="kv-key">状态</span>
                <span className="kv-val">
                  <span className={`status-chip status-${current.session.status}`}>
                    {statusLabel(current.session.status)}
                  </span>
                </span>
              </div>
              <div className="kv-row">
                <span className="kv-key">角色</span>
                <span className="kv-val">{current.characters.length} 名</span>
              </div>
            </>
          ) : (
            <p className="sheet-empty">还没有打开的会话</p>
          )}
        </section>

        {/* 渠道 */}
        <section className="card">
          <div className="card-head">
            <span className="card-title">模型渠道</span>
            <button
              type="button"
              className="icon-btn icon-btn-xs"
              onClick={() => setDraft({ ...EMPTY_DRAFT })}
              aria-label="添加渠道"
            >
              <Icon name="plus" size={15} />
            </button>
          </div>
          {providers.length === 0 ? (
            <p className="sheet-empty">还没有渠道，先添加一个 OpenAI 兼容接口。</p>
          ) : (
            providers.map((provider) => (
              <div key={provider.id} className="provider-row">
                <div className="provider-main">
                  <span className="provider-name">{provider.name}</span>
                  <span className="provider-meta">
                    {provider.defaultModel || '未设默认模型'} · {provider.apiKeyMasked || '无 Key'}
                  </span>
                </div>
                <div className="provider-actions">
                  <button
                    type="button"
                    className="btn btn-xs"
                    onClick={() => void testProvider(provider.id)}
                    disabled={testingId === provider.id}
                  >
                    {testingId === provider.id ? '…' : '测试'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-xs"
                    onClick={() =>
                      setDraft({
                        id: provider.id,
                        name: provider.name,
                        baseUrl: provider.baseUrl,
                        apiKey: '',
                        defaultModel: provider.defaultModel,
                      })
                    }
                  >
                    编辑
                  </button>
                  {confirmDeleteId === provider.id ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-xs btn-danger"
                        onClick={() => void removeProvider(provider.id)}
                      >
                        确认删除
                      </button>
                      <button
                        type="button"
                        className="btn btn-xs"
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        取消
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-xs btn-ghost"
                      onClick={() => setConfirmDeleteId(provider.id)}
                    >
                      <Icon name="trash" size={12} />
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </section>

        {/* 关于 */}
        <section className="card">
          <div className="card-head">
            <span className="card-title">关于</span>
          </div>
          <div className="kv-row">
            <span className="kv-key">版本</span>
            <span className="kv-val kv-mono">v0.5.0 · Android</span>
          </div>
          <p className="about-note">
            默认「本机模式」：数据保存在这台手机上，不需要电脑，直接调用各家模型接口。
            可选的「连接电脑」模式会把会话放在电脑端，适合在电脑上开一局、用手机远程继续。
          </p>
        </section>
      </div>

      {draft ? (
        <Sheet
          title={draft.id ? '编辑渠道' : '添加渠道'}
          subtitle="任意 OpenAI 兼容接口"
          onClose={() => setDraft(null)}
        >
          <div className="form">
            <label className="field">
              <span className="field-label">名称</span>
              <input
                className="input"
                value={draft.name}
                placeholder="例如 DeepSeek"
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              />
            </label>
            <label className="field">
              <span className="field-label">Base URL</span>
              <input
                className="input input-mono"
                value={draft.baseUrl}
                placeholder="https://api.deepseek.com/v1"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                onChange={(event) => setDraft({ ...draft, baseUrl: event.target.value })}
              />
            </label>
            <label className="field">
              <span className="field-label">
                API Key {draft.id ? '（留空则不修改）' : ''}
              </span>
              <input
                className="input input-mono"
                type="password"
                value={draft.apiKey}
                placeholder="sk-…"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                onChange={(event) => setDraft({ ...draft, apiKey: event.target.value })}
              />
            </label>
            <label className="field">
              <span className="field-label">默认模型</span>
              <input
                className="input input-mono"
                value={draft.defaultModel}
                placeholder="deepseek-chat"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                onChange={(event) => setDraft({ ...draft, defaultModel: event.target.value })}
              />
            </label>
            <button
              type="button"
              className="btn btn-primary btn-block btn-lg"
              onClick={() => void saveProvider()}
              disabled={busy}
            >
              {busy ? '保存中…' : '保存'}
            </button>
          </div>
        </Sheet>
      ) : null}
    </div>
  );
}

function statusLabel(status: string): string {
  switch (status) {
    case 'setup':
      return '待开始';
    case 'running':
      return '进行中';
    case 'paused':
      return '已暂停';
    case 'ended':
      return '已结束';
    default:
      return status;
  }
}
