import { useEffect, useState } from 'react';
import type { Provider, ProviderInput, ProviderKind } from '../../shared/types';
import {
  createProvider,
  deleteProvider,
  errorMessage,
  testProvider,
  updateProvider,
} from '../api';
import { PROVIDER_KIND_LABELS } from '../labels';
import { Field } from './Field';
import { Icon } from './Icon';
import { Modal } from './Modal';
import { useToast } from './Toast';

interface SettingsModalProps {
  providers: Provider[];
  onProvidersChanged: () => void;
  onClose: () => void;
}

interface ProviderDraft {
  name: string;
  kind: ProviderKind;
  baseUrl: string;
  apiKey: string;
  defaultModel: string;
}

const EMPTY_DRAFT: ProviderDraft = {
  name: '',
  kind: 'openai-compatible',
  baseUrl: '',
  apiKey: '',
  defaultModel: '',
};

const QUICK_FILLS: Array<{ label: string; baseUrl: string; defaultModel: string }> = [
  { label: 'DeepSeek', baseUrl: 'https://api.deepseek.com', defaultModel: 'deepseek-chat' },
  { label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', defaultModel: 'gpt-4o-mini' },
  { label: 'Moonshot', baseUrl: 'https://api.moonshot.cn/v1', defaultModel: 'moonshot-v1-8k' },
  { label: '智谱', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', defaultModel: 'glm-4-flash' },
  { label: 'Ollama', baseUrl: 'http://localhost:11434/v1', defaultModel: 'qwen2.5:7b' },
];

/** 设置：模型渠道 CRUD / 测试 / 快捷填充。 */
export function SettingsModal({ providers, onProvidersChanged, onClose }: SettingsModalProps) {
  const toast = useToast();
  const [list, setList] = useState<Provider[]>(providers);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<ProviderDraft>(EMPTY_DRAFT);
  const [newDraft, setNewDraft] = useState<ProviderDraft>(EMPTY_DRAFT);
  const [savingEdit, setSavingEdit] = useState(false);
  const [creating, setCreating] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    setList(providers);
  }, [providers]);

  const startEdit = (provider: Provider) => {
    setEditingId(provider.id);
    setEditDraft({
      name: provider.name,
      kind: provider.kind,
      baseUrl: provider.baseUrl,
      apiKey: '',
      defaultModel: provider.defaultModel,
    });
  };

  const patchEdit = (patch: Partial<ProviderDraft>) => {
    setEditDraft((prev) => ({ ...prev, ...patch }));
  };

  const saveEdit = async (provider: Provider) => {
    if (!editDraft.name.trim()) {
      toast('渠道名称不能为空', 'error');
      return;
    }
    setSavingEdit(true);
    try {
      const input: ProviderInput = {
        name: editDraft.name.trim(),
        kind: editDraft.kind,
        baseUrl: editDraft.baseUrl.trim(),
        defaultModel: editDraft.defaultModel.trim(),
      };
      if (editDraft.apiKey.trim()) input.apiKey = editDraft.apiKey.trim();
      const updated = await updateProvider(provider.id, input);
      setList((prev) => prev.map((item) => (item.id === provider.id ? updated : item)));
      setEditingId(null);
      toast('渠道已更新', 'success');
      onProvidersChanged();
    } catch (error) {
      toast(errorMessage(error), 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const runTest = async (provider: Provider) => {
    setTestingId(provider.id);
    try {
      const result = await testProvider(provider.id);
      const sample = (result.sample ?? '').trim();
      const preview = sample.length > 140 ? `${sample.slice(0, 140)}…` : sample;
      toast(preview ? `测试成功：${preview}` : '测试成功', 'success');
    } catch (error) {
      toast(`测试失败：${errorMessage(error)}`, 'error');
    } finally {
      setTestingId(null);
    }
  };

  const remove = async (provider: Provider) => {
    setDeletingId(provider.id);
    try {
      await deleteProvider(provider.id);
      setList((prev) => prev.filter((item) => item.id !== provider.id));
      setConfirmDeleteId(null);
      toast('渠道已删除', 'success');
      onProvidersChanged();
    } catch (error) {
      toast(errorMessage(error), 'error');
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  const patchNew = (patch: Partial<ProviderDraft>) => {
    setNewDraft((prev) => ({ ...prev, ...patch }));
  };

  const create = async () => {
    if (creating) return;
    if (!newDraft.name.trim()) {
      toast('请填写渠道名称', 'error');
      return;
    }
    setCreating(true);
    try {
      const provider = await createProvider({
        name: newDraft.name.trim(),
        kind: newDraft.kind,
        baseUrl: newDraft.baseUrl.trim(),
        apiKey: newDraft.apiKey.trim() || undefined,
        defaultModel: newDraft.defaultModel.trim(),
      });
      setList((prev) => [...prev, provider]);
      setNewDraft(EMPTY_DRAFT);
      toast('渠道已添加', 'success');
      onProvidersChanged();
    } catch (error) {
      toast(errorMessage(error), 'error');
    } finally {
      setCreating(false);
    }
  };

  return (
    <Modal
      title="设置 · 模型渠道"
      subtitle="配置 AI 使用的模型服务。API key 只保存在本地服务端，界面上永远只显示掩码。"
      onClose={onClose}
      wide
      footer={
        <button type="button" className="btn" onClick={onClose}>
          关闭
        </button>
      }
    >
      <section className="modal-section">
        <div className="section-head">
          <h3 className="section-title">已有渠道</h3>
          <span className="section-note">{list.length} 个</span>
        </div>

        {list.length === 0 ? <p className="section-empty">还没有渠道，请在下方新增。</p> : null}

        {list.map((provider) => (
          <div key={provider.id} className="provider-row">
            {editingId === provider.id ? (
              <div className="provider-edit">
                <div className="form-grid grid-2">
                  <Field label="名称">
                    <input
                      className="input"
                      value={editDraft.name}
                      onChange={(event) => patchEdit({ name: event.target.value })}
                    />
                  </Field>
                  <Field label="类型">
                    <select
                      className="select"
                      value={editDraft.kind}
                      onChange={(event) =>
                        patchEdit({ kind: event.target.value as ProviderKind })
                      }
                    >
                      <option value="openai-compatible">OpenAI 兼容</option>
                      <option value="mock">模拟模型</option>
                    </select>
                  </Field>
                  <Field label="API 地址">
                    <input
                      className="input"
                      value={editDraft.baseUrl}
                      onChange={(event) => patchEdit({ baseUrl: event.target.value })}
                      placeholder="https://api.example.com/v1"
                    />
                  </Field>
                  <Field label="默认模型">
                    <input
                      className="input"
                      value={editDraft.defaultModel}
                      onChange={(event) => patchEdit({ defaultModel: event.target.value })}
                      placeholder="例如 deepseek-chat"
                    />
                  </Field>
                  <Field
                    label="API Key"
                    hint="留空表示保持不变，不会清空已保存的 key。"
                    className="span-2"
                  >
                    <input
                      className="input"
                      type="password"
                      value={editDraft.apiKey}
                      onChange={(event) => patchEdit({ apiKey: event.target.value })}
                      placeholder={
                        provider.apiKeyMasked
                          ? `留空保持不变（当前 ${provider.apiKeyMasked}）`
                          : '留空保持不变'
                      }
                      autoComplete="new-password"
                    />
                  </Field>
                </div>
                <div className="row-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => void saveEdit(provider)}
                    disabled={savingEdit}
                  >
                    {savingEdit ? '保存中…' : '保存'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setEditingId(null)}
                    disabled={savingEdit}
                  >
                    取消
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="provider-main">
                  <div className="provider-title-line">
                    <span className="provider-name">{provider.name}</span>
                    <span className={`kind-chip kind-${provider.kind}`}>
                      {PROVIDER_KIND_LABELS[provider.kind]}
                    </span>
                  </div>
                  <div className="provider-meta">
                    <span>地址：{provider.baseUrl || '默认地址'}</span>
                    <span>默认模型：{provider.defaultModel || '未设置'}</span>
                    <span>
                      API Key：
                      {provider.kind === 'mock' ? '无需密钥' : provider.apiKeyMasked || '未设置'}
                    </span>
                  </div>
                </div>
                <div className="row-actions">
                  <button type="button" className="btn btn-xs" onClick={() => startEdit(provider)}>
                    编辑
                  </button>
                  <button
                    type="button"
                    className="btn btn-xs"
                    onClick={() => void runTest(provider)}
                    disabled={testingId === provider.id}
                  >
                    {testingId === provider.id ? '测试中…' : '测试'}
                  </button>
                  {confirmDeleteId === provider.id ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-xs btn-danger"
                        onClick={() => void remove(provider)}
                        disabled={deletingId === provider.id}
                      >
                        {deletingId === provider.id ? '删除中…' : '确认删除'}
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
                      className="btn btn-xs btn-danger-ghost"
                      onClick={() => setConfirmDeleteId(provider.id)}
                    >
                      删除
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        ))}
      </section>

      <section className="modal-section">
        <div className="section-head">
          <h3 className="section-title">新增渠道</h3>
          <span className="section-note">快捷填充只会填表，不会自动提交</span>
        </div>

        <div className="quick-fills">
          {QUICK_FILLS.map((fill) => (
            <button
              key={fill.label}
              type="button"
              className="btn btn-xs"
              onClick={() =>
                patchNew({
                  kind: 'openai-compatible',
                  baseUrl: fill.baseUrl,
                  defaultModel: fill.defaultModel,
                })
              }
            >
              {fill.label}
            </button>
          ))}
        </div>

        <div className="form-grid grid-2">
          <Field label="名称">
            <input
              className="input"
              value={newDraft.name}
              onChange={(event) => patchNew({ name: event.target.value })}
              placeholder="例如：DeepSeek 生产"
            />
          </Field>
          <Field label="类型">
            <select
              className="select"
              value={newDraft.kind}
              onChange={(event) => patchNew({ kind: event.target.value as ProviderKind })}
            >
              <option value="openai-compatible">OpenAI 兼容</option>
              <option value="mock">模拟模型</option>
            </select>
          </Field>
          <Field label="API 地址">
            <input
              className="input"
              value={newDraft.baseUrl}
              onChange={(event) => patchNew({ baseUrl: event.target.value })}
              placeholder="https://api.example.com/v1"
            />
          </Field>
          <Field label="默认模型">
            <input
              className="input"
              value={newDraft.defaultModel}
              onChange={(event) => patchNew({ defaultModel: event.target.value })}
              placeholder="例如 deepseek-chat"
            />
          </Field>
          <Field label="API Key" hint="模拟模型可留空。" className="span-2">
            <input
              className="input"
              type="password"
              value={newDraft.apiKey}
              onChange={(event) => patchNew({ apiKey: event.target.value })}
              placeholder="sk-…"
              autoComplete="new-password"
            />
          </Field>
        </div>

        <div className="row-actions">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => void create()}
            disabled={creating}
          >
            {creating ? '添加中…' : (
              <>
                <Icon name="plus" size={13} />
                添加渠道
              </>
            )}
          </button>
        </div>
      </section>
    </Modal>
  );
}
