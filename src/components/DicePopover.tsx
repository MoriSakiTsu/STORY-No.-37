import { useEffect, useRef, useState } from 'react';
import {
  DEFAULT_COUNT,
  DICE_KINDS,
  MAX_COUNT,
  formatRoll,
  rollDice,
  type DiceKind,
  type DiceRoll,
} from '../../shared/dice';
import { Icon } from './Icon';

interface DicePopoverProps {
  onClose: () => void;
}

/**
 * 骰子判定器：结果只在本地面板中显示，不写入对话、不发送给 AI。
 * GM 自己决定怎么把结果写进消息里。
 */
export function DicePopover({ onClose }: DicePopoverProps) {
  const [kind, setKind] = useState<DiceKind>(6);
  const [count, setCount] = useState(DEFAULT_COUNT);
  const [current, setCurrent] = useState<DiceRoll | null>(null);
  const [history, setHistory] = useState<DiceRoll[]>([]);
  const [copied, setCopied] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current) return;
      if (event.target instanceof Node && rootRef.current.contains(event.target)) return;
      onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  useEffect(() => {
    setCopied(false);
  }, [current]);

  const roll = () => {
    const result = rollDice(kind, count);
    setCurrent(result);
    setHistory((prev) => [result, ...prev].slice(0, 5));
  };

  const copy = async () => {
    if (!current) return;
    try {
      await navigator.clipboard.writeText(formatRoll(current));
      setCopied(true);
    } catch {
      /* 剪贴板不可用时忽略 */
    }
  };

  const changeCount = (delta: number) => {
    setCount((value) => Math.min(MAX_COUNT, Math.max(1, value + delta)));
  };

  return (
    <div className="dice-popover" ref={rootRef} role="dialog" aria-label="骰子判定">
      <div className="dice-popover-head">
        <div>
          <div className="dice-popover-title">骰子判定</div>
          <div className="dice-popover-sub">结果仅显示，不会发送给 AI</div>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭骰子">
          <Icon name="close" size={14} />
        </button>
      </div>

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
        <span className="dice-count-label">
          {count}d{kind}
        </span>
        <button type="button" className="btn btn-primary btn-sm dice-roll-btn" onClick={roll}>
          掷骰
        </button>
      </div>

      {current ? (
        <div className="dice-result">
          <div className="dice-result-line">
            <span className="dice-result-notch">
              {current.count}d{current.kind}
            </span>
            <span className="dice-result-total">合计 {current.total}</span>
          </div>
          <div className="dice-result-values">
            {current.values.map((value, index) => (
              <span key={index}>
                {index > 0 ? '、' : ''}
                {value}
              </span>
            ))}
          </div>
          <div className="dice-result-actions">
            <button type="button" className="btn btn-xs" onClick={() => void copy()}>
              <Icon name={copied ? 'check' : 'copy'} size={12} />
              {copied ? '已复制' : '复制结果'}
            </button>
          </div>
        </div>
      ) : (
        <div className="dice-result">
          <div className="dice-result-line">
            <span className="dice-result-notch">等待掷骰</span>
          </div>
        </div>
      )}

      {history.length > 0 ? (
        <div className="dice-history">
          <div className="dice-history-label">最近</div>
          {history.map((item, index) => (
            <div className="dice-history-item" key={`${item.at}-${index}`}>
              <span>
                {item.count}d{item.kind}
              </span>
              <span>{item.values.join(' / ')}</span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
