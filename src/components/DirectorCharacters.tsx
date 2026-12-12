import { useEffect, useState } from 'react';
import type { Character, Provider } from '../../shared/types';
import { STORY37_CARD_MAP } from '../../shared/story37';
import {
  addCharacter,
  errorMessage,
  removeCharacter,
  setPresence,
  updateCharacter,
} from '../api';
import { Avatar } from './Avatar';
import { Field } from './Field';
import { Icon } from './Icon';
import { useToast } from './Toast';

/* ------------------------------------------------------------------ */
/* 已有角色：改名字 / 渠道 / 模型 / 温度、在场切换、移除               */
/* ------------------------------------------------------------------ */

interface CharacterRowProps {
  sessionId: string;
  character: Character;
  providers: Provider[];
  onChanged: () => void;
}

export function CharacterRow({ sessionId, character, providers, onChanged }: CharacterRowProps) {
  const toast = useToast();
  const [name, setName] = useState(character.name);
  const [providerId, setProviderId] = useState(character.providerId);
  const [model, setModel] = useState(character.model);
  const [temperature, setTemperature] = useState(String(character.temperature));
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  useEffect(() => {
    setName(character.name);
    setProviderId(character.providerId);
    setModel(character.model);
    setTemperature(String(character.temperature));
    // 只在切换到不同角色时重置草稿；SSE 的角色更新不应打断正在编辑的输入。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [character.id]);

  const save = async () => {
    if (!name.trim()) {
      toast('角色名不能为空', 'error');
      return;
    }
    if (!providerId) {
      toast('请选择模型渠道', 'error');
      return;
    }
    const temp = Number(temperature);
    if (!Number.isFinite(temp) || temp < 0 || temp > 2) {
      toast('温度需要在 0 ~ 2 之间', 'error');
      return;
    }
    setBusy(true);
    try {
      await updateCharacter(sessionId, character.id, {
        name: name.trim(),
        providerId,
        model: model.trim(),
        temperature: temp,
      });
      toast('角色已更新', 'success');
      onChanged();
    } catch (error) {
      toast(errorMessage(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const togglePresence = async () => {
    setBusy(true);
    try {
      await setPresence(sessionId, character.id, !character.present, true);
      toast(character.present ? `${character.name} 已离场` : `${character.name} 已回到现场`, 'success');
      onChanged();
    } catch (error) {
      toast(errorMessage(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await removeCharacter(sessionId, character.id);
      toast('角色已移除', 'success');
      onChanged();
    } catch (error) {
      toast(errorMessage(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`char-row${character.present ? '' : ' char-absent'}`}>
      <div className="char-fields">
        <div className="char-avatar-cell">
          <Avatar name={character.name} color={character.color} size="md" />
        </div>
        <Field label="名字">
          <input className="input" value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <Field label="模型渠道">
          <select
            className="select"
            value={providerId}
            onChange={(event) => setProviderId(event.target.value)}
          >
            {providerId && !providers.some((provider) => provider.id === providerId) ? (
              <option value={providerId}>（已删除的渠道）</option>
            ) : null}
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
            value={model}
            onChange={(event) => setModel(event.target.value)}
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
            value={temperature}
            onChange={(event) => setTemperature(event.target.value)}
          />
        </Field>
        <button type="button" className="btn btn-xs" onClick={() => void save()} disabled={busy}>
          {busy ? '…' : '保存'}
        </button>
      </div>
      <div className="char-row-extra">
        {character.cardKey && STORY37_CARD_MAP[character.cardKey] ? (
          <span className="card-chip" title="角色卡身份仅 GM 可见">
            角色卡 · {STORY37_CARD_MAP[character.cardKey]!.identity}
          </span>
        ) : null}
        <button
          type="button"
          className={`btn btn-xs${character.present ? ' btn-ghost' : ' btn-primary'}`}
          onClick={() => void togglePresence()}
          disabled={busy}
        >
          {character.present ? '设为离场' : '设为在场'}
        </button>
        {confirmRemove ? (
          <>
            <button
              type="button"
              className="btn btn-xs btn-danger"
              onClick={() => void remove()}
              disabled={busy}
            >
              确认移除
            </button>
            <button type="button" className="btn btn-xs" onClick={() => setConfirmRemove(false)}>
              取消
            </button>
          </>
        ) : (
          <button
            type="button"
            className="btn btn-xs btn-danger-ghost"
            onClick={() => setConfirmRemove(true)}
          >
            移除角色
          </button>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 添加角色                                                            */
/* ------------------------------------------------------------------ */

interface AddCharacterFormProps {
  sessionId: string;
  providers: Provider[];
  onChanged: () => void;
}

export function AddCharacterForm({ sessionId, providers, onChanged }: AddCharacterFormProps) {
  const toast = useToast();
  const defaultProviderId = providers[0]?.id ?? '';
  const [name, setName] = useState('');
  const [providerId, setProviderId] = useState(defaultProviderId);
  const [model, setModel] = useState('');
  const [temperature, setTemperature] = useState('0.8');
  const [busy, setBusy] = useState(false);

  const add = async () => {
    if (!providerId) {
      toast('请选择模型渠道', 'error');
      return;
    }
    const temp = Number(temperature);
    if (!Number.isFinite(temp) || temp < 0 || temp > 2) {
      toast('温度需要在 0 ~ 2 之间', 'error');
      return;
    }
    setBusy(true);
    try {
      await addCharacter(sessionId, {
        name: name.trim() || undefined,
        providerId,
        model: model.trim() || undefined,
        temperature: temp,
      });
      setName('');
      setModel('');
      toast('角色已添加', 'success');
      onChanged();
    } catch (error) {
      toast(errorMessage(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="char-row char-row-new">
      <div className="char-fields">
        <Field label="名字">
          <input
            className="input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="留空使用模型名"
          />
        </Field>
        <Field label="模型渠道">
          <select
            className="select"
            value={providerId}
            onChange={(event) => setProviderId(event.target.value)}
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
            value={model}
            onChange={(event) => setModel(event.target.value)}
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
            value={temperature}
            onChange={(event) => setTemperature(event.target.value)}
          />
        </Field>
        <button
          type="button"
          className="btn btn-primary btn-xs add-char-btn"
          onClick={() => void add()}
          disabled={busy}
        >
          {busy ? '添加中…' : (
            <>
              <Icon name="plus" size={13} />
              添加角色
            </>
          )}
        </button>
      </div>
    </div>
  );
}
