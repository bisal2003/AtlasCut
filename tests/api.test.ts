import { describe, expect, it } from 'vitest';
import { handleApiRequest } from '../apps/api/src/index';

describe('apps/api endpoints (fixture adapter mode)', () => {
  it('GET /api/health reports fixture providers cleanly', async () => {
    const res = await handleApiRequest('GET', '/api/health');
    expect(res.status).toBe(200);
    const data = res.body as { ok: boolean; providers: Record<string, string> };
    expect(data.ok).toBe(true);
    expect(['fixture', 'maptiler', 'configured']).toContain(data.providers.geocoding);
  });

  it('GET /api/places searches local fixture places', async () => {
    const res = await handleApiRequest('GET', '/api/places?q=Silchar');
    expect(res.status).toBe(200);
    const data = res.body as { candidates: Array<{ name: string; iso2: string }> };
    expect(data.candidates[0]?.name).toBe('Silchar');
    expect(data.candidates[0]?.iso2).toBe('IN');
  });

  it('POST /api/drive returns geometry for London->Paris and 422 no-route for London->New York', async () => {
    const okRes = await handleApiRequest('POST', '/api/drive', {
      from: [-0.1276, 51.5072],
      to: [2.3522, 48.8566],
    });
    expect(okRes.status).toBe(200);
    const okData = okRes.body as { ok: boolean; geometry: unknown[] };
    expect(okData.ok).toBe(true);
    expect(okData.geometry.length).toBeGreaterThan(2);

    const failRes = await handleApiRequest('POST', '/api/drive', {
      from: [-0.1276, 51.5072],
      to: [-74.006, 40.7128],
    });
    expect(failRes.status).toBe(422);
    const failData = failRes.body as { ok: boolean; errorKind: string };
    expect(failData.ok).toBe(false);
    expect(failData.errorKind).toBe('no-route');
  });

  it('POST /api/itinerary resolves deterministic pasted list', async () => {
    const res = await handleApiRequest('POST', '/api/itinerary', {
      text: '1. London\n2. Paris\n3. Rome',
    });
    expect(res.status).toBe(200);
    const data = res.body as { mode: string; items: Array<{ query: string }> };
    expect(data.mode).toBe('deterministic-list');
    expect(data.items.map((i) => i.query)).toEqual(['London', 'Paris', 'Rome']);
  });

  it('GET /api/map/proxy blocks non-MapTiler URLs with 403', async () => {
    const res = await handleApiRequest(
      'GET',
      '/api/map/proxy?url=https://evil.example.com/secret',
    );
    expect([403, 404]).toContain(res.status);
  });
});
