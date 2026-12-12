import type { LlmMessage } from '../../shared/types';
import type { ProviderKind } from '../../shared/types';

export interface ChatRequest {
  provider: {
    id: string;
    kind: ProviderKind;
    baseUrl: string;
    apiKey: string;
  };
  model: string;
  temperature: number;
  maxTokens: number;
  messages: LlmMessage[];
  signal?: AbortSignal;
  timeoutMs: number;
}

export class LlmError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly body?: string,
  ) {
    super(message);
    this.name = 'LlmError';
  }
}

/** 兼容各种 OpenAI 风格 baseURL 的补全端点。 */
export function resolveChatEndpoint(baseUrl: string): string {
  const base = baseUrl.trim().replace(/\/+$/, '');
  if (!base) throw new LlmError('未配置 API 地址');
  if (/\/chat\/completions$/.test(base)) return base;
  if (/\/v\d+$/.test(base)) return `${base}/chat/completions`;
  return `${base}/v1/chat/completions`;
}

type CompletionResponse = {
  choices?: Array<{
    message?: {
      content?: string | Array<{ type?: string; text?: string }> | null;
      reasoning_content?: string | null;
    };
  }>;
  error?: { message?: string; type?: string };
};

/** AbortSignal.timeout 的降级实现（旧 WebView 没有该 API）。 */
function timeoutSignal(ms: number): AbortSignal {
  if (typeof AbortSignal.timeout === 'function') return AbortSignal.timeout(ms);
  const controller = new AbortController();
  setTimeout(() => {
    try {
      controller.abort(new DOMException('timeout', 'TimeoutError'));
    } catch {
      controller.abort();
    }
  }, ms);
  return controller.signal;
}

/** AbortSignal.any 的降级实现（Chrome 116+ 才有）。 */
function anySignal(signals: AbortSignal[]): AbortSignal {
  if (typeof AbortSignal.any === 'function') return AbortSignal.any(signals);
  const controller = new AbortController();
  for (const signal of signals) {
    if (signal.aborted) {
      controller.abort(signal.reason);
      break;
    }
    signal.addEventListener('abort', () => controller.abort(signal.reason), { once: true });
  }
  return controller.signal;
}

/** 调用一个 OpenAI 兼容的 chat.completions 接口，返回纯文本。 */
export async function chatComplete(req: ChatRequest): Promise<string> {
  if (req.provider.kind === 'mock') {
    throw new LlmError('mock provider 不应走到真实请求路径');
  }
  const endpoint = resolveChatEndpoint(req.provider.baseUrl);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (req.provider.apiKey) headers.Authorization = `Bearer ${req.provider.apiKey}`;

  const timeout = timeoutSignal(req.timeoutMs);
  const signal = req.signal ? anySignal([req.signal, timeout]) : timeout;

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: req.model,
        messages: req.messages,
        temperature: req.temperature,
        max_tokens: req.maxTokens,
        stream: false,
      }),
      signal,
    });
  } catch (error) {
    if (error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError')) {
      throw new LlmError('模型响应超时或被中止');
    }
    throw new LlmError(`网络请求失败：${error instanceof Error ? error.message : String(error)}`);
  }

  const text = await response.text();
  if (!response.ok) {
    let detail = text.slice(0, 500);
    try {
      const parsed = JSON.parse(text) as CompletionResponse;
      if (parsed.error?.message) detail = parsed.error.message;
    } catch {
      /* 保留原始文本 */
    }
    throw new LlmError(`模型接口返回 ${response.status}：${detail}`, response.status, text.slice(0, 2000));
  }

  let data: CompletionResponse;
  try {
    data = JSON.parse(text) as CompletionResponse;
  } catch {
    throw new LlmError('模型接口返回了无法解析的响应');
  }

  const content = data.choices?.[0]?.message?.content;
  if (typeof content === 'string' && content.trim()) return content;
  if (Array.isArray(content)) {
    const joined = content
      .map((part) => (typeof part?.text === 'string' ? part.text : ''))
      .join('')
      .trim();
    if (joined) return joined;
  }
  throw new LlmError('模型返回了空内容');
}

/** 连通性测试：用一个极短的补全请求验证地址 / key / 模型名是否可用。 */
export async function testProvider(req: Omit<ChatRequest, 'messages' | 'signal'>): Promise<{ ok: true; sample: string }> {
  const reply = await chatComplete({
    ...req,
    messages: [{ role: 'user', content: '回复 ok' }],
    timeoutMs: Math.min(req.timeoutMs, 20_000),
  });
  return { ok: true, sample: reply.slice(0, 80) };
}
