import { createRoot } from 'react-dom/client';
import { App } from './App';
import { GameProvider } from './lib/game';
import { ToastProvider } from './components/Toast';
import { initLocalEngine } from './lib/engine/localServer';
import './styles.css';

const container = document.getElementById('root');
if (!container) throw new Error('缺少 #root 容器');

const root = createRoot(container);

/** 启动画面：初始化本机数据库（sql.js + IndexedDB）时显示。 */
function BootSplash({ text, error }: { text: string; error?: string }) {
  return (
    <div className="boot-splash">
      <img className="boot-logo" src="./brand-icon.png" alt="" aria-hidden="true" />
      <div className="boot-title">STORY No.37</div>
      {error ? (
        <p className="boot-error">本机数据库初始化失败：{error}</p>
      ) : (
        <p className="boot-text">{text}</p>
      )}
    </div>
  );
}

async function main() {
  root.render(<BootSplash text="正在准备本机数据…" />);
  try {
    await initLocalEngine();
  } catch (error) {
    root.render(<BootSplash text="" error={error instanceof Error ? error.message : String(error)} />);
    return;
  }
  root.render(
    <ToastProvider>
      <GameProvider>
        <App />
      </GameProvider>
    </ToastProvider>,
  );
}

void main();
