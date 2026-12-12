import type { ReactNode } from 'react';

export interface SheetProps {
  title?: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  /** 底部留白更多（例如键盘弹起时的安全距离）。 */
  tall?: boolean;
}

/** 移动端底部弹层（QQ 风格的半屏面板）。 */
export function Sheet({ title, subtitle, onClose, children, tall }: SheetProps) {
  return (
    <div className="sheet-root" role="dialog" aria-modal="true">
      <div className="sheet-scrim" onClick={onClose} />
      <div className={`sheet-panel${tall ? ' sheet-tall' : ''}`}>
        <div className="sheet-grabber" />
        {(title ?? subtitle) ? (
          <div className="sheet-head">
            <div>
              {title ? <div className="sheet-title">{title}</div> : null}
              {subtitle ? <div className="sheet-sub">{subtitle}</div> : null}
            </div>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
        ) : null}
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}
