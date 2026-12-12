import { useState } from 'react';
import { useGame } from '../lib/game';
import { Icon } from '../components/Icon';

interface ConnectScreenProps {
  /** 换服务器时预填当前地址。 */
  initialValue?: string;
  /** 提供时显示返回按钮。 */
  onCancel?: () => void;
  /** 连接成功后回调（用于关闭切换弹层）。 */
  onConnected?: () => void;
}

/**
 * 可选的「连接电脑端」页面。
 * 安卓版本默认是本机离线模式（数据在手机里），连接电脑只是进阶用法：
 * 在电脑上开一局，用手机远程继续主持/观察。
 */
export function ConnectScreen({ initialValue = '', onCancel, onConnected }: ConnectScreenProps) {
  const game = useGame();
  const [value, setValue] = useState(initialValue);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await game.connect(value);
      onConnected?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="connect-screen">
      {onCancel ? (
        <button type="button" className="connect-back" onClick={onCancel} aria-label="返回">
          <Icon name="arrow-left" size={20} />
        </button>
      ) : null}
      <div className="connect-brand">
        <img className="connect-logo" src="./brand-icon.png" alt="" aria-hidden="true" />
        <h1 className="connect-title">连接电脑端</h1>
        <p className="connect-sub">可选功能 · 本机模式不需要电脑</p>
      </div>

      <div className="connect-card">
        <label className="field-label" htmlFor="server-input">
          桌面端服务器地址
        </label>
        <input
          id="server-input"
          className="input input-lg"
          inputMode="url"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          placeholder="192.168.1.100:8787"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void submit();
          }}
        />
        {error ? (
          <p className="connect-error">
            <Icon name="alert" size={13} />
            {error}
          </p>
        ) : null}
        <button
          type="button"
          className="btn btn-primary btn-block btn-lg"
          onClick={() => void submit()}
          disabled={busy}
        >
          {busy ? '正在连接…' : '连接'}
        </button>
        {onCancel ? (
          <button type="button" className="btn btn-ghost btn-block" onClick={onCancel}>
            继续使用本机模式
          </button>
        ) : null}
      </div>

      <div className="connect-help">
        <p className="connect-help-title">关于本机模式</p>
        <p className="connect-help-note">
          STORY No.37 的安卓版本机即可独立运行：模型渠道、会话与全部数据都保存在手机上，不需要电脑。
          「连接电脑端」只是额外用法——例如电脑上已经有一局，想在手机上继续主持或观察。
        </p>
        <p className="connect-help-title">连接步骤</p>
        <ol className="connect-help-list">
          <li>在电脑上启动 STORY No.37 桌面版（或运行 npm start）。</li>
          <li>确认手机与电脑连接同一个 Wi-Fi。</li>
          <li>把桌面端显示的局域网地址（http://电脑IP:8787）填到上面。</li>
        </ol>
      </div>
    </div>
  );
}
