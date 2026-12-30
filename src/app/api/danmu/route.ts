import { NextResponse } from 'next/server';
import { guardRequest, jsonError } from '@/lib/api-guard';
import { danmuMatchFileName, danmuUpstreamBase, parseDanmuPayload, type DanmuComment } from '@/lib/danmu';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * 弹幕同步：按片名 + 集数去 danmu_api（聚合爱奇艺/腾讯/优酷/B站/芒果等平台弹幕，
 * 与 PandaTv 同一套 danmu_api 方式）自动匹配同集弹幕，归一化后给播放器滚动显示。
 *
 * 上游通过环境变量配置（免绑卡部署 danmu_api 到 Netlify/Vercel/Cloudflare 后填入）：
 *   DANMU_API_URL=https://your-danmu-site.example.com
 *   DANMU_API_TOKEN=1233
 * 未配置时返回 configured:false，播放器静默不显示弹幕，不影响播放。
 */

interface CacheEntry {
  at: number;
  body: { configured: boolean; source: string | null; count: number; comments: DanmuComment[] };
}
const cache = new Map<string, CacheEntry>();
const CACHE_MS = 30 * 60 * 1000;
const MAX_COMMENTS = 6000;

async function fetchJson(url: string, init?: RequestInit): Promise<unknown> {
  const res = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
    signal: AbortSignal.timeout(25_000),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`danmu upstream ${res.status}`);
  return res.json();
}

export async function GET(req: Request) {
  const guard = guardRequest(req);
  if (guard) return guard;

  const url = new URL(req.url);
  const title = (url.searchParams.get('title') || '').trim().slice(0, 80);
  const episode = Math.max(1, parseInt(url.searchParams.get('episode') || '1', 10) || 1);
  if (!title) return jsonError('缺少片名', 400);

  const base = danmuUpstreamBase(process.env);
  if (!base) {
    return NextResponse.json({ configured: false, source: null, count: 0, comments: [] });
  }

  const cacheKey = `${title}#${episode}`;
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < CACHE_MS) return NextResponse.json(hit.body);

  try {
    // 1) 自动匹配同名同集（danmu_api / 弹弹play match 规范）
    const match = (await fetchJson(`${base}/api/v2/match`, {
      method: 'POST',
      body: JSON.stringify({
        fileName: danmuMatchFileName(title, episode),
        fileHash: '',
        fileSize: 0,
        videoDuration: 0,
        matchMode: 'fileNameOnly',
      }),
    })) as {
      isMatched?: boolean;
      matches?: Array<{ episodeId?: number | string; animeTitle?: string; episodeTitle?: string }>;
    };
    const first = match?.matches?.find((m) => m?.episodeId !== undefined && m?.episodeId !== null);
    if (!first) {
      const body = { configured: true, source: null, count: 0, comments: [] as DanmuComment[] };
      cache.set(cacheKey, { at: Date.now(), body });
      return NextResponse.json(body);
    }

    // 2) 拉取该集弹幕
    const payload = await fetchJson(
      `${base}/api/v2/comment/${encodeURIComponent(String(first.episodeId))}?format=json`
    );
    const comments = parseDanmuPayload(payload).slice(0, MAX_COMMENTS);
    const body = {
      configured: true,
      source: first.animeTitle || title,
      count: comments.length,
      comments,
    };
    cache.set(cacheKey, { at: Date.now(), body });
    return NextResponse.json(body);
  } catch {
    // 弹幕是增强功能：上游慢/挂时返回空，不打断播放
    return NextResponse.json({ configured: true, source: null, count: 0, comments: [] });
  }
}
