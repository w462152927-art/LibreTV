import { describe, expect, it } from 'vitest';
import { danmuMatchFileName, danmuUpstreamBase, parseDanmuPayload } from './danmu';

describe('parseDanmuPayload', () => {
  it('解析弹弹play/danmu_api 格式并按时间排序', () => {
    const out = parseDanmuPayload({
      count: 2,
      comments: [
        { cid: 2, p: '12.5,1,16711680,u2', m: '后一条' },
        { cid: 1, p: '3,5,16777215,u1', m: '顶部' },
      ],
    });
    expect(out).toEqual([
      { time: 3, text: '顶部', color: '#ffffff', mode: 1 },
      { time: 12.5, text: '后一条', color: '#ff0000', mode: 0 },
    ]);
  });

  it('兼容 ArtPlayer 格式，丢弃坏数据', () => {
    const out = parseDanmuPayload([
      { time: 1, text: 'hi', color: '#00ff00', mode: 0 },
      { time: 'x', text: 'bad' },
      { time: 2, text: '  ' },
    ]);
    expect(out).toEqual([{ time: 1, text: 'hi', color: '#00ff00', mode: 0 }]);
  });
});

describe('danmuUpstreamBase', () => {
  it('拼接 token', () => {
    expect(danmuUpstreamBase({ DANMU_API_URL: 'https://danmu.example.com/', DANMU_API_TOKEN: '1233' }))
      .toBe('https://danmu.example.com/1233');
    expect(danmuUpstreamBase({ DANMU_API_URL: 'https://danmu.example.com/1233' }))
      .toBe('https://danmu.example.com/1233');
    expect(danmuUpstreamBase({})).toBeNull();
  });
});

describe('danmuMatchFileName', () => {
  it('片名加集数', () => {
    expect(danmuMatchFileName('繁花', 3)).toBe('繁花 S01E03');
  });
});
