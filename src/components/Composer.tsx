import { useEffect, useRef, useState } from 'react';

interface ComposerProps {
  placeholder: string;
  hint: string;
  disabled: boolean;
  sending: boolean;
  onSend: (content: string) => Promise<boolean>;
}

/** GM 输入区：Enter 发送，Shift+Enter 换行，自动增高至 160px。 */
export function Composer({ placeholder, hint, disabled, sending, onSend }: ComposerProps) {
  const [value, setValue] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const element = textareaRef.current;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = `${Math.min(element.scrollHeight, 160)}px`;
  }, [value]);

  const submit = async () => {
    if (disabled || sending) return;
    const text = value.trim();
    if (!text) return;
    const ok = await onSend(text);
    if (ok) setValue('');
  };

  return (
    <div className="composer">
      <div className="composer-box">
        <textarea
          ref={textareaRef}
          className="composer-input"
          rows={1}
          value={value}
          placeholder={placeholder}
          disabled={disabled}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.shiftKey) return;
            if (event.nativeEvent.isComposing) return;
            event.preventDefault();
            void submit();
          }}
        />
        <button
          type="button"
          className="btn btn-primary send-btn"
          disabled={disabled || sending || value.trim().length === 0}
          onClick={() => void submit()}
        >
          {sending ? <span className="spinner" aria-hidden="true" /> : null}
          {sending ? '发送中' : '发送'}
        </button>
      </div>
      <p className="composer-hint">{hint}</p>
    </div>
  );
}
