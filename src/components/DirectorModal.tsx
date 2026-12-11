import { useState } from 'react';
import {
  PHASE_PRESETS,
  type Provider,
  type SessionDetail,
  type SessionStatus,
} from '../../shared/types';
import { deleteSession, errorMessage, updateSession } from '../api';
import { STATUS_LABELS } from '../labels';
import { AddCharacterForm, CharacterRow } from './DirectorCharacters';
import { Field } from './Field';
import { Modal } from './Modal';
import { useToast } from './Toast';

interface DirectorModalProps {
  detail: SessionDetail;
  providers: Provider[];
  onChanged: () => void;
  onDeleted: () => void;
  onClose: () => void;
}

/** 主持台：基本信息、局状态、角色管理、删除本局。 */
export function DirectorModal({
  detail,
  providers,
  onChanged,
  onDeleted,
  onClose,
}: DirectorModalProps) {
  const toast = useToast();
  const session = detail.session;

  const presetMatch = PHASE_PRESETS.find((preset) => preset === session.phase);
  const [title, setTitle] = useState(session.title);
  const [setting, setSetting] = useState(session.setting);
  const [phasePreset, setPhasePreset] = useState<string>(presetMatch ?? '');
  const [customPhase, setCustomPhase] = useState(presetMatch ? '' : session.phase);
  const [savingInfo, setSavingInfo] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const effectivePhase = customPhase.trim() || phasePreset || session.phase;

  const saveInfo = async () => {
    if (!title.trim()) {
      toast('局标题不能为空', 'error');
      return;
    }
    setSavingInfo(true);
    try {
      await updateSession(session.id, {
        title: title.trim(),
        setting,
        phase: effectivePhase,
      });
      toast('本局设定已保存', 'success');
      onChanged();
    } catch (error) {
      toast(errorMessage(error), 'error');
    } finally {
      setSavingInfo(false);
    }
  };

  const changeStatus = async (status: SessionStatus) => {
    setStatusBusy(true);
    try {
      await updateSession(session.id, { status });
      toast(`局状态已更新为「${STATUS_LABELS[status]}」`, 'success');
      onChanged();
    } catch (error) {
      toast(errorMessage(error), 'error');
    } finally {
      setStatusBusy(false);
    }
  };

  const removeSession = async () => {
    setDeleting(true);
    try {
      await deleteSession(session.id);
      toast('本局已删除', 'success');
      onDeleted();
    } catch (error) {
      toast(errorMessage(error), 'error');
      setDeleting(false);
    }
  };

  return (
    <Modal
      title="主持台"
      subtitle="调整设定、阶段与角色配置；这些改动会即时同步给所有已连接的观察端。"
      onClose={onClose}
      wide
      footer={
        <button type="button" className="btn" onClick={onClose}>
          关闭
        </button>
      }
    >
      <section className="modal-section">
        <h3 className="section-title">基本信息</h3>
        <div className="form-grid">
          <Field label="标题">
            <input
              className="input"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </Field>
          <Field label="公共设定" hint="所有 AI 都会看到这段文字。">
            <textarea
              className="textarea"
              rows={4}
              value={setting}
              onChange={(event) => setSetting(event.target.value)}
              placeholder="写下本局的世界观、人物关系、案发背景。所有 AI 都会看到这段文字。"
            />
          </Field>
          <div className="form-grid grid-2">
            <Field label="阶段">
              <select
                className="select"
                value={phasePreset}
                onChange={(event) => setPhasePreset(event.target.value)}
              >
                <option value="">（不修改预设）</option>
                {PHASE_PRESETS.map((preset) => (
                  <option key={preset} value={preset}>
                    {preset}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="自定义阶段" hint="填写后将覆盖左边的预设选择。">
              <input
                className="input"
                value={customPhase}
                onChange={(event) => setCustomPhase(event.target.value)}
                placeholder="例如：第二轮搜证"
              />
            </Field>
          </div>
          <p className="field-hint">
            当前将保存的阶段：「{effectivePhase}」
            {effectivePhase !== session.phase ? '（未保存）' : ''}
          </p>
          <div className="row-actions">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => void saveInfo()}
              disabled={savingInfo}
            >
              {savingInfo ? '保存中…' : '保存设定'}
            </button>
          </div>
        </div>
      </section>

      <section className="modal-section">
        <div className="section-head">
          <h3 className="section-title">局状态</h3>
          <span className={`status-chip status-${session.status}`}>
            {STATUS_LABELS[session.status]}
          </span>
        </div>
        <div className="row-actions">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void changeStatus('running')}
            disabled={statusBusy || session.status === 'running'}
          >
            开始
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void changeStatus('paused')}
            disabled={statusBusy || session.status === 'paused'}
          >
            暂停
          </button>
          <button
            type="button"
            className="btn btn-sm btn-danger-ghost"
            onClick={() => void changeStatus('ended')}
            disabled={statusBusy || session.status === 'ended'}
          >
            结束
          </button>
        </div>
      </section>

      <section className="modal-section">
        <div className="section-head">
          <h3 className="section-title">角色管理</h3>
          <span className="section-note">{detail.characters.length} 名角色</span>
        </div>
        {detail.characters.length === 0 ? (
          <p className="section-empty">还没有角色，请在下方添加。</p>
        ) : null}
        {detail.characters.map((character) => (
          <CharacterRow
            key={character.id}
            sessionId={session.id}
            character={character}
            providers={providers}
            onChanged={onChanged}
          />
        ))}
        <AddCharacterForm sessionId={session.id} providers={providers} onChanged={onChanged} />
      </section>

      <section className="modal-section danger-zone">
        <h3 className="section-title">危险区</h3>
        <p className="section-empty">
          删除本局会移除所有消息、回合日志与角色配置，且无法恢复。
        </p>
        {confirmDelete ? (
          <div className="row-actions">
            <button
              type="button"
              className="btn btn-sm btn-danger"
              onClick={() => void removeSession()}
              disabled={deleting}
            >
              {deleting ? '删除中…' : '确认删除本局'}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setConfirmDelete(false)}
              disabled={deleting}
            >
              取消
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="btn btn-sm btn-danger-ghost"
            onClick={() => setConfirmDelete(true)}
          >
            删除本局
          </button>
        )}
      </section>
    </Modal>
  );
}
