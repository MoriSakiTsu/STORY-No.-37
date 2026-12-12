/**
 * 端到端冒烟测试：在临时数据目录上启动一个真实服务实例，
 * 用测试专用的模拟模型跑完 新建局 → 开始 → 自动回合 → 群聊/私聊 → 离场可见性 的完整链路。
 *
 * 运行：npm run smoke
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8791;
const BASE = `http://127.0.0.1:${PORT}/api`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'story-no-37-smoke-'));

let child: ChildProcess | null = null;

async function waitForHealth(timeoutMs = 25_000): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(`${BASE}/health`);
      if (res.ok) return;
    } catch {
      /* 还没起来 */
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error('服务没有在限定时间内启动');
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...(init?.headers ?? {}) },
  });
  const text = await res.text();
  const data = text ? (JSON.parse(text) as T) : (undefined as T);
  if (!res.ok) throw new Error(`${init?.method ?? 'GET'} ${path} 失败：${res.status} ${text}`);
  return data;
}

function step(name: string): void {
  console.log(`  ✔ ${name}`);
}

async function main(): Promise<void> {
  child = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), DATA_DIR, STORY37_TEST: '1' },
    stdio: 'ignore',
    windowsHide: true,
  });
  child.on('error', (error) => console.error('[smoke] 子进程错误', error));

  console.log('[smoke] 启动临时服务 …');
  await waitForHealth();
  step('服务启动');

  const { providers } = await api<{ providers: Array<{ id: string; kind: string }> }>('/providers');
  const mock = providers.find((p) => p.kind === 'mock');
  assert.ok(mock, '测试用模拟模型渠道存在（仅在 STORY37_TEST=1 时创建）');
  step('测试用模拟模型可用');

  const created = await api<{
    session: { id: string; status: string };
    characters: Array<{ id: string; name: string }>;
  }>('/sessions', {
    method: 'POST',
    body: JSON.stringify({
      title: '冒烟局',
      setting: '一间上锁的书房，死者倒在书桌旁。',
      characters: [
        { name: '林深', providerId: mock.id },
        { name: '苏遥', providerId: mock.id },
      ],
    }),
  });
  const sid = created.session.id;
  assert.equal(created.characters.length, 2);
  step('创建会话与角色');

  await api(`/sessions/${sid}/start`, { method: 'POST' });
  step('开始游戏');

  const auto = await api<{ turnsRun: number }>(`/sessions/${sid}/turns/auto`, {
    method: 'POST',
    body: JSON.stringify({ rounds: 1 }),
  });
  assert.ok(auto.turnsRun >= 2, '一轮内至少每个角色行动一次');
  step(`自动推进 ${auto.turnsRun} 个回合`);

  const lin = created.characters.find((c) => c.name === '林深')!;
  const su = created.characters.find((c) => c.name === '苏遥')!;

  // 模拟模型会随机离场，这里显式固定状态，保证断言前提成立。
  await api(`/sessions/${sid}/characters/${su.id}/presence`, {
    method: 'PATCH',
    body: JSON.stringify({ present: true }),
  });
  await api(`/sessions/${sid}/messages`, {
    method: 'POST',
    body: JSON.stringify({ channel: 'group', content: '（公开）刚才有人听到走廊的脚步声吗？' }),
  });
  await api(`/sessions/${sid}/characters/${lin.id}/presence`, {
    method: 'PATCH',
    body: JSON.stringify({ present: false }),
  });
  await api(`/sessions/${sid}/messages`, {
    method: 'POST',
    body: JSON.stringify({ channel: 'group', content: '（秘密）书房抽屉里有一把钥匙。' }),
  });
  await api(`/sessions/${sid}/messages`, {
    method: 'POST',
    body: JSON.stringify({ channel: 'private', privateWith: lin.id, content: '（私聊）你离场后看到了什么？' }),
  });
  step('发送群聊 / 私聊消息并让林深离场');

  const linCtx = await api<{ messages: Array<{ content: string }>; visibleGroupSeq: number[] }>(
    `/sessions/${sid}/characters/${lin.id}/context`,
  );
  const linText = linCtx.messages.map((m) => m.content).join('\n');
  const suCtx = await api<{ messages: Array<{ content: string }> }>(
    `/sessions/${sid}/characters/${su.id}/context`,
  );
  const suText = suCtx.messages.map((m) => m.content).join('\n');

  assert.ok(!linText.includes('书房抽屉里有一把钥匙'), '离场者看不到离场后的群聊');
  assert.ok(suText.includes('书房抽屉里有一把钥匙'), '在场者能看到群聊');
  assert.ok(linText.includes('（私聊）你离场后看到了什么？'), '离场者仍能收到 GM 私聊');
  step('可见性隔离与私聊同步正确');

  const before = await api<{ messages: Array<{ senderId: string | null; channel: string; seq: number }> }>(
    `/sessions/${sid}/messages`,
  );
  await api(`/sessions/${sid}/turns/next`, {
    method: 'POST',
    body: JSON.stringify({ characterId: lin.id }),
  });
  const after = await api<{ messages: Array<{ senderId: string | null; channel: string; seq: number }> }>(
    `/sessions/${sid}/messages`,
  );
  const newGroupFromLin = after.messages
    .filter((m) => m.seq > (before.messages.at(-1)?.seq ?? 0))
    .some((m) => m.channel === 'group' && m.senderId === lin.id);
  assert.ok(!newGroupFromLin, '离场角色不会在群聊发言');
  step('离场角色回合不会产生群聊消息');

  const stats = await api<{ characters: Array<{ characterId: string; turns: number }> }>(
    `/sessions/${sid}/stats`,
  );
  assert.equal(stats.characters.length, 2);
  const logs = await api<{ logs: unknown[] }>(`/sessions/${sid}/turns/logs`);
  assert.ok(logs.logs.length > 0);
  step('统计与回合日志可用');

  // 失败容错：渠道地址不可达时，本回合失败但不能拖垮整局，GM 应收到通知
  const badProvider = await api<{ provider: { id: string } }>('/providers', {
    method: 'POST',
    body: JSON.stringify({
      name: '不可达渠道',
      baseUrl: 'http://127.0.0.1:9/v1',
      apiKey: 'sk-test',
      defaultModel: 'test-model',
    }),
  });
  const badCharacter = await api<{ character: { id: string } }>(`/sessions/${sid}/characters`, {
    method: 'POST',
    body: JSON.stringify({ name: '失败者', providerId: badProvider.provider.id }),
  });
  await api(`/sessions/${sid}/turns/next`, {
    method: 'POST',
    body: JSON.stringify({ characterId: badCharacter.character.id }),
  });
  const afterFailure = await api<{ messages: Array<{ content: string; privateWith: string | null }> }>(
    `/sessions/${sid}/messages`,
  );
  const failureNote = afterFailure.messages.find(
    (m) => m.privateWith === badCharacter.character.id && m.content.includes('行动失败'),
  );
  assert.ok(failureNote, '生成失败时 GM 应收到私聊通知');
  step('模型调用失败被安全兜底');

  console.log('[smoke] 全部通过 ✅');
}

main()
  .catch((error) => {
    console.error('[smoke] 失败 ❌', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (child) {
      child.kill();
      await new Promise((r) => setTimeout(r, 500));
    }
    try {
      rmSync(DATA_DIR, { recursive: true, force: true });
    } catch {
      /* 清理失败不影响结果 */
    }
  });
