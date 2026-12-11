/** 生成中的角色提示：`{名字} 正在思考…` + 三点动画。 */
export function TypingIndicator({ name }: { name: string }) {
  return (
    <div className="typing-indicator" aria-live="polite">
      <span className="typing-pulse" aria-hidden="true" />
      <span className="typing-text">{name} 正在思考</span>
      <span className="dots" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
    </div>
  );
}
