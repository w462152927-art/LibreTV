/** 弹幕（danmu_api / 弹弹play 兼容格式）解析与归一化。 */

export interface DanmuComment {
  /** 出现时间（秒） */
  time: number;
  text: string;
  /** CSS 颜色 */
  color: string;
  /** 0=滚动 1=顶部 2=底部 */
  mode: 0 | 1 | 2;
}

function colorOf(value: unknown): string {
  if (typeof value === 'string' && value.trim()) {
    const v = value.trim();
    if (/^#[0-9a-f]{6}$/i.test(v)) return v;
    const n = Number(v);
    if (Number.isFinite(n)) return `#${(n >>> 0).toString(16).padStart(6, '0').slice(-6)}`;
    return '#ffffff';
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return `#${(value >>> 0).toString(16).padStart(6, '0').slice(-6)}`;
  }
  return '#ffffff';
}

function modeOf(value: unknown): 0 | 1 | 2 {
  const n = Number(value);
  // 弹弹play: 1=滚动 4=底部 5=顶部；ArtPlayer: 0=滚动 1=顶部 2=底部
  if (n === 5 || n === 1) {
    // 无法区分来源时按弹弹play 优先（滚动最常见）；顶部弹幕在 p 串里是 5
    return n === 5 ? 1 : 0;
  }
  if (n === 4 || n === 2) return 2;
  return 0;
}

/**
 * 解析 danmu_api `/api/v2/comment/:id?format=json` 返回：
 * `{ count, comments: [{ cid, p: "time,mode,color,uid", m: "text" }] }`
 * 同时兼容 ArtPlayer 格式 `[{ time, text, color, mode }]` 与 `{ data: [...] }`。
 */
export function parseDanmuPayload(payload: unknown): DanmuComment[] {
  const list: unknown[] = Array.isArray(payload)
    ? payload
    : Array.isArray((payload as { comments?: unknown })?.comments)
      ? ((payload as { comments: unknown[] }).comments)
      : Array.isArray((payload as { data?: unknown })?.data)
        ? ((payload as { data: unknown[] }).data)
        : [];

  const out: DanmuComment[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const text = String(rec.m ?? rec.text ?? rec.content ?? '').trim();
    if (!text) continue;

    let time = Number(rec.time ?? rec.t ?? NaN);
    let mode: 0 | 1 | 2 = 0;
    let color = colorOf(rec.color);
    if (typeof rec.p === 'string') {
      const parts = rec.p.split(',');
      time = Number(parts[0]);
      mode = modeOf(parts[1]);
      color = colorOf(parts[2]);
    } else if (rec.mode !== undefined) {
      const n = Number(rec.mode);
      mode = n === 1 ? 1 : n === 2 ? 2 : 0;
    }
    if (!Number.isFinite(time) || time < 0) continue;
    out.push({ time, text: text.slice(0, 120), color, mode });
  }
  out.sort((a, b) => a.time - b.time);
  return out;
}

/** danmu_api 上游基地址：支持 `https://host`、`https://host/token`，或单独给 token。 */
export function danmuUpstreamBase(env: {
  DANMU_API_URL?: string;
  DANMU_API_TOKEN?: string;  [key: string]: string | undefined;
}): string | null {
  const raw = (env.DANMU_API_URL || '').trim().replace(/\/+$/, '');
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const token = (env.DANMU_API_TOKEN || '').trim();
  const path = url.pathname.replace(/\/+$/, '');
  if (token && (!path || path === '/')) {
    url.pathname = `/${encodeURIComponent(token)}`;
  } else {
    url.pathname = path || '/';
  }
  return url.toString().replace(/\/+$/, '');
}

/** 给 danmu_api match 接口用的文件名式查询（片名 + 集数）。 */
export function danmuMatchFileName(title: string, episode: number): string {
  const clean = title.replace(/\s+/g, ' ').trim();
  const ep = Math.max(1, Math.floor(episode) || 1);
  return `${clean} S01E${String(ep).padStart(2, '0')}`;
}
