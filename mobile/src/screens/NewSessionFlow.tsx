import { useState } from 'react';
import { STORY37_CARDS } from '../../../shared/story37';
import type { Provider } from '../types';
import { CHARACTER_COLORS, PHASE_PRESETS } from '../types';
import * as api from '../lib/api';
import { errorMessage } from '../lib/api';
import { useGame } from '../lib/game';
import { useToast } from '../components/Toast';
import { Icon } from '../components/Icon';

interface NewSessionFlowProps {
  onClose: () => void;
  onDone: (sessionId: string) => void;
  /** 没有模型渠道时，引导去「我的」添加。 */
  onGoProviders?: () => void;
}

type Step = 'chooser' | 'regular' | 'players37' | 'cards37';

interface PlayerDraft {
  name: string;
  providerId: string;
  model: string;
  temperature: string;
}

function defaultPlayer(providers: Provider[]): PlayerDraft {
  return {
    name: '',
    providerId: providers[0]?.id ?? '',
    model: '',
    temperature: '0.8',
  };
}

/** 新建会话：类型选择 → 常规表单 / STORY NO.37 两步向导。 */
export function NewSessionFlow({ onClose, onDone, onGoProviders }: NewSessionFlowProps) {
  const game = useGame();
  const toast = useToast();
  const providers = game.providers;

  const [step, setStep] = useState<Step>('chooser');
  const [busy, setBusy] = useState(false);

  // 常规会话
  const [title, setTitle] = useState(`第 ${game.sessions.length + 1} 局`);
  const [setting, setSetting] = useState('');
  const [phase, setPhase] = useState<string>('开场');
  const [players, setPlayers] = useState<PlayerDraft[]>(() => [
    defaultPlayer(providers),
    defaultPlayer(providers),
  ]);

  // STORY NO.37
  const [storyPlayers, setStoryPlayers] = useState<PlayerDraft[]>(() =>
    Array.from({ length: 7 }, () => defaultPlayer(providers)),
  );
  const [cardAssign, setCardAssign] = useState<Record<string, number>>({});

  const back = () => {
    if (step === 'chooser') onClose();
    else if (step === 'cards37') setStep('players37');
    else setStep('chooser');
  };

  const updatePlayer = (index: number, patch: Partial<PlayerDraft>) => {
    setPlayers((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  };

  const updateStoryPlayer = (index: number, patch: Partial<PlayerDraft>) => {
    setStoryPlayers((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  };

  const validPlayers = (list: PlayerDraft[]) => list.every((item) => item.providerId);

  const createRegular = async () => {
    if (busy) return;
    if (!validPlayers(players)) {
      toast('请为每个角色选择模型渠道', 'error');
      return;
    }
    setBusy(true);
    try {
      const detail = await api.createSession({
        title: title.trim() || '新会话',
        setting: setting.trim(),
        phase,
        kind: 'regular',
        characters: players.map((item, index) => ({
          name: item.name.trim() || undefined,
          providerId: item.providerId,
          model: item.model.trim() || undefined,
          temperature: Number(item.temperature) || 0.8,
          color: CHARACTER_COLORS[index % CHARACTER_COLORS.length],
        })),
      });
      await game.refreshSessions();
      toast('会话已创建', 'success');
      onDone(detail.session.id);
    } catch (error) {
      toast(errorMessage(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const goCards = () => {
    if (!validPlayers(storyPlayers)) {
      toast('请为 7 名玩家都选择模型渠道', 'error');
      return;
    }
    const initial: Record<string, number> = {};
    STORY37_CARDS.forEach((card, index) => {
      initial[card.key] = index;
    });
    setCardAssign(initial);
    setStep('cards37');
  };

  const createStory37 = async () => {
    if (busy) return;
    const assigned = STORY37_CARDS.map((card) => cardAssign[card.key]);
    if (assigned.some((value) => typeof value !== 'number')) {
      toast('每张角色卡都需要分配一名玩家', 'error');
      return;
    }
    if (new Set(assigned).size !== STORY37_CARDS.length) {
      toast('同一玩家只能拿一张角色卡，请检查分配', 'error');
      return;
    }
    setBusy(true);
    try {
      const detail = await api.createSession({
        title: 'STORY NO.37',
        setting: '',
        kind: 'story37',
        characters: storyPlayers.map((item, index) => ({
          name: item.name.trim() || undefined,
          providerId: item.providerId,
          model: item.model.trim() || undefined,
          temperature: Number(item.temperature) || 0.8,
          color: CHARACTER_COLORS[index % CHARACTER_COLORS.length],
          cardKey: STORY37_CARDS.find((card) => cardAssign[card.key] === index)?.key,
        })),
      });
      await api.startStory37Session(detail.session.id);
      await game.refreshSessions();
      toast('STORY NO.37 已开局', 'success');
      onDone(detail.session.id);
    } catch (error) {
      toast(errorMessage(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const headerTitle =
    step === 'chooser'
      ? '新建会话'
      : step === 'regular'
        ? '常规会话'
        : step === 'players37'
          ? 'STORY NO.37 · 配置玩家'
          : 'STORY NO.37 · 分配角色卡';

  return (
    <div className="screen flow-screen">
      <header className="app-header">
        <button type="button" className="icon-btn" onClick={back} aria-label="返回">
          <Icon name="arrow-left" size={20} />
        </button>
        <div className="app-header-main">
          <span className="header-title">{headerTitle}</span>
          {step === 'cards37' ? (
            <div className="header-sub">身份名仅 GM 可见 · 不会发给 AI</div>
          ) : null}
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭">
          <Icon name="close" size={18} />
        </button>
      </header>

      <div className="flow-body">
        {providers.length === 0 ? (
          <div className="notice-card">
            <Icon name="alert" size={15} />
            <div className="notice-body">
              <span>还没有模型渠道，请先到「我的」里添加一个 OpenAI 兼容接口。</span>
              {onGoProviders ? (
                <button type="button" className="btn btn-xs" onClick={onGoProviders}>
                  去添加
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        {step === 'chooser' ? (
          <div className="chooser-list">
            <button
              type="button"
              className="chooser-item"
              onClick={() => setStep('regular')}
            >
              <span className="chooser-icon">
                <Icon name="message" size={20} />
              </span>
              <span className="chooser-text">
                <span className="chooser-title">常规会话</span>
                <span className="chooser-desc">自由设定情境与角色，AI 数量与配置完全自定义。</span>
              </span>
              <Icon name="chevron-right" size={16} />
            </button>
            <button
              type="button"
              className="chooser-item"
              onClick={() => setStep('players37')}
            >
              <span className="chooser-icon chooser-icon-brand">
                <img src="./brand-icon.png" alt="" />
              </span>
              <span className="chooser-text">
                <span className="chooser-title">STORY NO.37</span>
                <span className="chooser-desc">固定剧本：7 名玩家，由 GM 分配七张角色卡后自动开局。</span>
              </span>
              <Icon name="chevron-right" size={16} />
            </button>
          </div>
        ) : null}

        {step === 'regular' ? (
          <div className="form">
            <label className="field">
              <span className="field-label">标题</span>
              <input className="input" value={title} onChange={(event) => setTitle(event.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">公共设定</span>
              <textarea
                className="input input-area"
                rows={4}
                placeholder="给所有角色的世界设定与情境背景…"
                value={setting}
                onChange={(event) => setSetting(event.target.value)}
              />
            </label>
            <div className="field">
              <span className="field-label">阶段</span>
              <div className="chip-row">
                {PHASE_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className={`chip${phase === preset ? ' chip-active' : ''}`}
                    onClick={() => setPhase(preset)}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="form-section-head">
              <span className="field-label">角色（{players.length}/8）</span>
              <button
                type="button"
                className="btn btn-xs"
                onClick={() => setPlayers((prev) => [...prev, defaultPlayer(providers)])}
                disabled={players.length >= 8}
              >
                <Icon name="plus" size={12} />
                添加
              </button>
            </div>
            {players.map((player, index) => (
              <div className="player-card" key={index}>
                <div className="player-card-head">
                  <span className="player-index">角色 {index + 1}</span>
                  {players.length > 2 ? (
                    <button
                      type="button"
                      className="icon-btn icon-btn-xs"
                      onClick={() => setPlayers((prev) => prev.filter((_, i) => i !== index))}
                      aria-label="移除"
                    >
                      <Icon name="trash" size={13} />
                    </button>
                  ) : null}
                </div>
                <PlayerFields
                  player={player}
                  providers={providers}
                  onChange={(patch) => updatePlayer(index, patch)}
                />
              </div>
            ))}

            <button
              type="button"
              className="btn btn-primary btn-block btn-lg"
              onClick={() => void createRegular()}
              disabled={busy || providers.length === 0}
            >
              {busy ? '创建中…' : '创建会话'}
            </button>
          </div>
        ) : null}

        {step === 'players37' ? (
          <div className="form">
            <p className="flow-note">
              七名玩家固定为 7 个角色。名字留空时会使用模型名；全部选好渠道后进入角色卡分配。
            </p>
            {storyPlayers.map((player, index) => (
              <div className="player-card" key={index}>
                <div className="player-card-head">
                  <span className="player-index">玩家 {index + 1}</span>
                </div>
                <PlayerFields
                  player={player}
                  providers={providers}
                  onChange={(patch) => updateStoryPlayer(index, patch)}
                />
              </div>
            ))}
            <button
              type="button"
              className="btn btn-primary btn-block btn-lg"
              onClick={goCards}
              disabled={providers.length === 0}
            >
              下一步：分配角色卡
            </button>
          </div>
        ) : null}

        {step === 'cards37' ? (
          <div className="form">
            {STORY37_CARDS.map((card) => {
              const value = cardAssign[card.key];
              return (
                <div className="story37-card" key={card.key}>
                  <div className="story37-card-head">
                    <span className="card-identity">{card.identity}</span>
                    <span className="card-only-gm">仅 GM 可见</span>
                    <select
                      className="select card-assign"
                      value={value ?? ''}
                      onChange={(event) =>
                        setCardAssign((prev) => ({ ...prev, [card.key]: Number(event.target.value) }))
                      }
                    >
                      <option value="">选择玩家</option>
                      {storyPlayers.map((player, index) => (
                        <option key={index} value={index}>
                          {player.name.trim() || `玩家 ${index + 1}`}
                        </option>
                      ))}
                    </select>
                  </div>
                  <p className="card-quote">“{card.quote}”</p>
                  <details className="card-effect">
                    <summary>角色卡效果</summary>
                    <p>{card.effect}</p>
                  </details>
                </div>
              );
            })}
            <p className="flow-note">
              确认后立即开局：会依次发送群聊开场、每人角色卡私聊、群聊公告与提问机会，之后由你手动推进回合。
            </p>
            <button
              type="button"
              className="btn btn-primary btn-block btn-lg"
              onClick={() => void createStory37()}
              disabled={busy}
            >
              {busy ? '开局中…' : '确认并开始'}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function PlayerFields({
  player,
  providers,
  onChange,
}: {
  player: PlayerDraft;
  providers: Provider[];
  onChange: (patch: Partial<PlayerDraft>) => void;
}) {
  return (
    <div className="player-fields">
      <div className="player-fields-row">
        <input
          className="input"
          placeholder="名字（留空用模型名）"
          value={player.name}
          onChange={(event) => onChange({ name: event.target.value })}
        />
        <input
          className="input input-temp"
          inputMode="decimal"
          value={player.temperature}
          onChange={(event) => onChange({ temperature: event.target.value })}
          aria-label="温度"
        />
      </div>
      <div className="player-fields-row">
        <select
          className="select"
          value={player.providerId}
          onChange={(event) => onChange({ providerId: event.target.value })}
        >
          {providers.map((provider) => (
            <option key={provider.id} value={provider.id}>
              {provider.name}
            </option>
          ))}
        </select>
        <input
          className="input"
          placeholder="模型名（留空用渠道默认）"
          value={player.model}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          onChange={(event) => onChange({ model: event.target.value })}
        />
      </div>
    </div>
  );
}
