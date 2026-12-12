import { useState } from 'react';
import { DEFAULT_COUNT, DICE_KINDS, MAX_COUNT, formatRoll, rollDice, type DiceKind, type DiceRoll } from '../../../shared/dice';
import { Icon } from './Icon';
import { useToast } from './Toast';

interface DiceSheetProps {
  onClose: () => void;
}

/** 骰子判定：结果显示在弹层里，不写进对话、不发给 AI。 */
export function DiceSheet({ onClose }: DiceSheetProps) {
  const toast = useToast();
  const [kind, setKind] = useState<DiceKind>(6);
  const [count, setCount] = useState(DEFAULT_COUNT);
  const [current, setCurrent] = useState<DiceRoll | null>(null);
  const [history, setHistory] = useState<DiceRoll[]>([]);

  const roll = () => {
    const result = rollDice(kind, count);
    setCurrent(result);
    setHistory((prev) => [result, ...prev].slice(0, 5));
  };

  const copy = async () => {
    if (!current) return;
    try {
      await navigator.clipboard.writeText(formatRoll(current));
      toast('结果已复制', 'success');
    } catch {
      toast('剪贴板不可用', 'error');
    }
  };

  const changeCount = (delta: number) => {
    setCount((value) => Math.min(MAX_COUNT, Math.max(1, value + delta)));
  };

  return (
    <div className="dice-sheet">
      <div className="dice-type-grid">
        {DICE_KINDS.map((item) => (
          <button
            key={item}
            type="button"
            className={`dice-type${kind === item ? ' active' : ''}`}
            onClick={() => setKind(item)}
          >
            d{item}
          </button>
        ))}
      </div>

      <div className="dice-count-row">
        <span className="dice-count-label">个数</span>
        <div className="dice-stepper">
          <button type="button" onClick={() => changeCount(-1)} disabled={count <= 1} aria-label="减少">
            −
          </button>
          <span className="dice-stepper-value">{count}</span>
          <button
            type="button"
            onClick={() => changeCount(1)}
            disabled={count >= MAX_COUNT}
            aria-label="增加"
          >
            +
          </button>
        </div>
        <span className="dice-count-label dice-count-current">
          {count}d{kind}
        </span>
        <button type="button" className="btn btn-primary btn-sm dice-roll-btn" onClick={roll}>
          掷骰
        </button>
      </div>

      <div className="dice-result">
        {current ? (
          <>
            <div className="dice-result-line">
              <span className="dice-result-notch">
                {current.count}d{current.kind}
              </span>
              <span className="dice-result-total">合计 {current.total}</span>
            </div>
            <div className="dice-result-values">
              {current.values.map((value, index) => (
                <span key={index} className="dice-value">
                  {value}
                </span>
              ))}
            </div>
            <button type="button" className="btn btn-sm dice-copy-btn" onClick={() => void copy()}>
              <Icon name="copy" size={12} />
              复制结果
            </button>
          </>
        ) : (
          <div className="dice-result-line">
            <span className="dice-result-notch">等待掷骰</span>
          </div>
        )}
      </div>

      {history.length > 0 ? (
        <div className="dice-history">
          <div className="dice-history-label">最近</div>
          {history.map((item, index) => (
            <div className="dice-history-item" key={`${item.at}-${index}`}>
              <span>
                {item.count}d{item.kind}
              </span>
              <span>{item.values.join(' / ')}</span>
              <span className="dice-history-total">{item.total}</span>
            </div>
          ))}
        </div>
      ) : null}

      <p className="dice-note">结果仅本地显示，不会发送给 AI；需要时复制后自行编辑成叙事。</p>
      <button type="button" className="btn btn-ghost btn-block" onClick={onClose}>
        关闭
      </button>
    </div>
  );
}
