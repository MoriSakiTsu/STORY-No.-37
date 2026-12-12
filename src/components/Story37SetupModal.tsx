import { useState, type CSSProperties } from 'react';
import { CHARACTER_COLORS, type CreateSessionInput, type Provider } from '../../shared/types';
import { STORY37_CARDS } from '../../shared/story37';
import { createSession, errorMessage, startStory37Session } from '../api';
import { Icon } from './Icon';
import { Modal } from './Modal';
import { useToast } from './Toast';

interface Story37SetupModalProps {
  providers: Provider[];
  onStarted: (sessionId: string) => void;
  onClose: () => void;
}

interface PlayerDraft {
  key: number;
  name: string;
  providerId: string;
  model: string;
  temperature: string;
  color: string;
}

const PLAYER_COUNT = 7;

/** STORY NO.37 开局向导：第一步配置 7 名玩家，第二步分配七张角色卡。 */
export function Story37SetupModal({ providers, onStarted, onClose }: Story37SetupModalProps) {
  const toast = useToast();
  const defaultProviderId = providers[0]?.id ?? '';
  const [step, setStep] = useState<1 | 2>(1);
  const [busy, setBusy] = useState(false);
  const [players, setPlayers] = useState<PlayerDraft[]>(() =>
    Array.from({ length: PLAYER_COUNT }, (_, index) => ({
      key: index,
      name: '',
      providerId: defaultProviderId,
      model: '',
      temperature: '0.8',
      color: CHARACTER_COLORS[index % CHARACTER_COLORS.length] ?? '#7aa2ff',
    })),
  );
  /** 角色卡 key → 玩家槽位下标；-1 表示未分配。 */
  const [assign, setAssign] = useState<Record<string, number>>(() =>
    Object.fromEntries(STORY37_CARDS.map((card) => [card.key, -1])),
  );

  const patchPlayer = (key: number, patch: Partial<PlayerDraft>) => {
    setPlayers((prev) => prev.map((player) => (player.key === key ? { ...player, ...patch } : player)));
  };

  const playerLabel = (index: number): string =>
    players[index]?.name.trim() || `角色 ${index + 1}`;

  const validatePlayers = (): boolean => {
    if (providers.length === 0) {
      toast('还没有模型渠道，请先到「设置」添加', 'error');
      return false;
    }
    for (const [index, player] of players.entries()) {
      if (!player.providerId) {
        toast(`第 ${index + 1} 名玩家未选择模型渠道`, 'error');
        return false;
      }
      const temperature = Number(player.temperature);
      if (!Number.isFinite(temperature) || temperature < 0 || temperature > 2) {
        toast(`第 ${index + 1} 名玩家的温度需要在 0 ~ 2 之间`, 'error');
        return false;
      }
    }
    return true;
  };

  const goAssign = () => {
    if (validatePlayers()) setStep(2);
  };

  const confirmStart = async () => {
    if (busy) return;
    const slots = STORY37_CARDS.map((card) => assign[card.key] ?? -1);
    if (slots.some((slot) => slot < 0)) {
      toast('还有角色卡没有分配', 'error');
      return;
    }
    if (new Set(slots).size !== STORY37_CARDS.length) {
      toast('同一名玩家不能获得两张角色卡', 'error');
      return;
    }
    setBusy(true);
    try {
      const cardBySlot = new Map<number, string>();
      for (const card of STORY37_CARDS) {
        cardBySlot.set(assign[card.key]!, card.key);
      }
      const characters: CreateSessionInput['characters'] = players.map((player, index) => ({
        name: player.name.trim() || undefined,
        providerId: player.providerId,
        model: player.model.trim() || undefined,
        temperature: Number(player.temperature),
        color: player.color,
        cardKey: cardBySlot.get(index),
      }));
      const created = await createSession({
        title: 'STORY NO.37',
        setting: '',
        kind: 'story37',
        characters,
      });
      await startStory37Session(created.session.id);
      toast('STORY NO.37 已开局', 'success');
      onStarted(created.session.id);
    } catch (error) {
      toast(errorMessage(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="STORY NO.37"
      subtitle={
        step === 1
          ? '第一步：配置 7 名玩家（名字留空时使用模型名）'
          : '第二步：把七张角色卡分配给玩家'
      }
      onClose={onClose}
      wide
      footer={
        step === 1 ? (
          <>
            <button type="button" className="btn" onClick={onClose}>
              取消
            </button>
            <button type="button" className="btn btn-primary" onClick={goAssign}>
              下一步：分配角色卡
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn" onClick={() => setStep(1)} disabled={busy}>
              上一步
            </button>
            <button type="button" className="btn btn-primary" onClick={() => void confirmStart()} disabled={busy}>
              {busy ? '开局中…' : '确认并开始'}
            </button>
          </>
        )
      }
    >
      {step === 1 ? (
        <>
          <p className="section-note">每名玩家需要一个可用的模型渠道；角色名可留空，默认使用模型名。</p>
          <div className="story37-players">
            {players.map((player, index) => (
              <div className="story37-player" key={player.key}>
                <span className="player-index">{index + 1}</span>
                <span
                  className="player-color"
                  style={{ background: player.color } as CSSProperties}
                  aria-hidden="true"
                />
                <input
                  className="input"
                  value={player.name}
                  placeholder={`角色 ${index + 1}（留空用模型名）`}
                  onChange={(event) => patchPlayer(player.key, { name: event.target.value })}
                />
                <select
                  className="select"
                  value={player.providerId}
                  onChange={(event) => patchPlayer(player.key, { providerId: event.target.value })}
                >
                  {providers.length === 0 ? <option value="">（请先添加渠道）</option> : null}
                  {providers.map((provider) => (
                    <option key={provider.id} value={provider.id}>
                      {provider.name}
                    </option>
                  ))}
                </select>
                <input
                  className="input"
                  value={player.model}
                  placeholder="模型名（留空用渠道默认）"
                  onChange={(event) => patchPlayer(player.key, { model: event.target.value })}
                />
                <input
                  className="input input-temp"
                  type="number"
                  min={0}
                  max={2}
                  step={0.1}
                  value={player.temperature}
                  onChange={(event) => patchPlayer(player.key, { temperature: event.target.value })}
                />
              </div>
            ))}
          </div>
        </>
      ) : (
        <>
          <p className="section-note">
            身份名只显示在这里（GM 界面）。发给 AI 的角色卡只包含引语与效果，不会出现身份名。
          </p>
          <div className="story37-cards">
            {STORY37_CARDS.map((card) => (
              <div className="story37-card" key={card.key}>
                <div className="story37-card-head">
                  <span className="card-identity">{card.identity}</span>
                  <span className="card-only-gm">仅 GM 可见</span>
                  <select
                    className="select card-assign"
                    value={assign[card.key] ?? -1}
                    onChange={(event) =>
                      setAssign((prev) => ({ ...prev, [card.key]: Number(event.target.value) }))
                    }
                  >
                    <option value={-1}>分配给…</option>
                    {players.map((player, index) => (
                      <option key={player.key} value={index}>
                        {playerLabel(index)}
                      </option>
                    ))}
                  </select>
                </div>
                <p className="card-quote">“{card.quote}”</p>
                <details className="card-effect">
                  <summary>角色卡效果</summary>
                  <p>「{card.effect}」</p>
                </details>
              </div>
            ))}
          </div>
          <p className="story37-hint">
            <Icon name="alert" size={12} />
            全部 7 张卡分配完成后才能开始；开局会按剧本顺序自动发送开场、角色卡、公告与提问机会。
          </p>
        </>
      )}
    </Modal>
  );
}
