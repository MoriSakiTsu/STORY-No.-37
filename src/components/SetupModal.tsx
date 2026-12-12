import { useRef, useState } from 'react';
import {
  CHARACTER_COLORS,
  PHASE_PRESETS,
  type CreateSessionInput,
  type Provider,
} from '../../shared/types';
import { createSession, errorMessage, startSession } from '../api';
import { Field } from './Field';
import { Icon } from './Icon';
import { Modal } from './Modal';
import { useToast } from './Toast';

interface SetupModalProps {
  providers: Provider[];
  defaultTitle: string;
  onClose: () => void;
  onCreated: (sessionId: string) => void;
}

interface CharacterDraft {
  key: number;
  name: string;
  providerId: string;
  model: string;
  temperature: string;
  color: string;
}

interface Draft extends CharacterDraft {}

function colorAt(index: number): string {
  return CHARACTER_COLORS[index % CHARACTER_COLORS.length] ?? '#7aa2ff';
}

/** 新建一局：标题 / 公共设定 / 初始阶段 / 0~8 个角色。 */
export function SetupModal({ providers, defaultTitle, onClose, onCreated }: SetupModalProps) {
  const toast = useToast();
  const defaultProviderId =
    (providers.find((provider) => provider.kind === 'mock') ?? providers[0])?.id ?? '';

  const nextKeyRef = useRef(3);
  const [title, setTitle] = useState(defaultTitle);
  const [setting, setSetting] = useState('');
  const [phase, setPhase] = useState<string>(PHASE_PRESETS[0] ?? '开场');
  const [rows, setRows] = useState<CharacterDraft[]>(() => [
    {
      key: 1,
      name: '',
      providerId: defaultProviderId,
      model: '',
      temperature: '0.8',
      color: colorAt(0),
    },
    {
      key: 2,
      name: '',
      providerId: defaultProviderId,
      model: '',
      temperature: '0.8',
      color: colorAt(1),
    },
  ]);
  const [submitting, setSubmitting] = useState<'create' | 'start' | null>(null);

  const patchRow = (key: number, patch: Partial<Draft>) => {
    setRows((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  };

  const addRow = () => {
    if (rows.length >= 8) return;
    const index = nextKeyRef.current;
    nextKeyRef.current += 1;
    setRows((prev) => [
      ...prev,
      {
        key: index,
        name: '',
        providerId: defaultProviderId,
        model: '',
        temperature: '0.8',
        color: colorAt(prev.length),
      },
    ]);
  };

  const removeRow = (key: number) => {
    setRows((prev) => prev.filter((row) => row.key !== key));
  };

  const buildPayload = (requireCharacters: boolean): CreateSessionInput | null => {
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      toast('请填写局标题', 'error');
      return null;
    }
    if (providers.length === 0) {
      toast('还没有模型渠道，请先到「设置」添加', 'error');
      return null;
    }
    if (requireCharacters && rows.length === 0) {
      toast('请至少添加一个角色', 'error');
      return null;
    }
    const characters: CreateSessionInput['characters'] = [];
    for (const row of rows) {
      const name = row.name.trim();
      if (!row.providerId) {
        toast('请为每个角色选择模型渠道', 'error');
        return null;
      }
      const temperature = Number(row.temperature);
      if (!Number.isFinite(temperature) || temperature < 0 || temperature > 2) {
        toast(`角色「${name || '未命名'}」的温度需要在 0 ~ 2 之间`, 'error');
        return null;
      }
      characters.push({
        name: name || undefined,
        providerId: row.providerId,
        model: row.model.trim() || undefined,
        temperature,
        color: row.color,
      });
    }
    return { title: trimmedTitle, setting: setting.trim(), characters };
  };

  const submit = async (mode: 'create' | 'start') => {
    if (submitting) return;
    const payload = buildPayload(mode === 'start');
    if (!payload) return;
    setSubmitting(mode);
    try {
      const created = await createSession({ ...payload, phase });
      if (mode === 'start') {
        try {
          await startSession(created.session.id);
          toast('会话已创建并开始', 'success');
        } catch (error) {
          toast(errorMessage(error), 'error');
        }
      } else {
        toast('会话已创建', 'success');
      }
      onCreated(created.session.id);
    } catch (error) {
      toast(errorMessage(error), 'error');
    } finally {
      setSubmitting(null);
    }
  };

  return (
    <Modal
      title="新建一局"
      subtitle="设定情境与角色，AI 会以各自视角参与这场对话。"
      onClose={onClose}
      wide
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={submitting !== null}>
            取消
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => void submit('create')}
            disabled={submitting !== null}
          >
            {submitting === 'create' ? '创建中…' : '仅创建'}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void submit('start')}
            disabled={submitting !== null}
          >
            {submitting === 'start' ? '创建中…' : '创建并开始'}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="局标题">
          <input
            className="input"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="例如：雾锁书房"
          />
        </Field>

        <Field label="公共设定" hint="所有 AI 都会看到这段文字。">
          <textarea
            className="textarea"
            rows={3}
            value={setting}
            onChange={(event) => setSetting(event.target.value)}
            placeholder="写下本局的世界观、人物关系与案发背景。"
          />
        </Field>

        <Field label="初始阶段">
          <select
            className="select"
            value={phase}
            onChange={(event) => setPhase(event.target.value)}
          >
            {PHASE_PRESETS.map((preset) => (
              <option key={preset} value={preset}>
                {preset}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <section className="modal-section">
        <div className="section-head">
          <h3 className="section-title">角色列表</h3>
          <div className="section-actions">
            <span className="section-note">{rows.length} / 8</span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={addRow}
              disabled={rows.length >= 8}
            >
              <Icon name="plus" size={13} />
              添加角色
            </button>
          </div>
        </div>

        {rows.length === 0 ? (
          <p className="section-empty">还没有角色。可以「仅创建」后在会话设置中添加角色。</p>
        ) : null}

        {rows.map((row) => (
          <div key={row.key} className="char-row">
            <div className="char-fields">
              <Field label="名字">
                <input
                  className="input"
                  value={row.name}
                  onChange={(event) => patchRow(row.key, { name: event.target.value })}
                  placeholder="留空使用模型名"
                />
              </Field>
              <Field label="模型渠道">
                <select
                  className="select"
                  value={row.providerId}
                  onChange={(event) => patchRow(row.key, { providerId: event.target.value })}
                >
                  {providers.length === 0 ? <option value="">（请先添加渠道）</option> : null}
                  {providers.map((provider) => (
                    <option key={provider.id} value={provider.id}>
                      {provider.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="模型名">
                <input
                  className="input"
                  value={row.model}
                  onChange={(event) => patchRow(row.key, { model: event.target.value })}
                  placeholder="留空使用渠道默认模型"
                />
              </Field>
              <Field label="温度">
                <input
                  className="input"
                  type="number"
                  min={0}
                  max={2}
                  step={0.1}
                  value={row.temperature}
                  onChange={(event) => patchRow(row.key, { temperature: event.target.value })}
                />
              </Field>
              <button
                type="button"
                className="icon-btn remove-char"
                onClick={() => removeRow(row.key)}
                title="移除角色"
                aria-label="移除角色"
              >
                <Icon name="close" size={12} />
              </button>
            </div>
            <div className="char-color-row">
              <span className="field-label">颜色</span>
              <div className="color-swatches" role="group" aria-label="角色颜色">
                {CHARACTER_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    className={`color-swatch${row.color === color ? ' active' : ''}`}
                    style={{ background: color }}
                    onClick={() => patchRow(row.key, { color })}
                    title={color}
                    aria-label={`使用颜色 ${color}`}
                  />
                ))}
              </div>
            </div>
          </div>
        ))}
      </section>
    </Modal>
  );
}
