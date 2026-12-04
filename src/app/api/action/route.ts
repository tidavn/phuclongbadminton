import { runAction } from '@/lib/actions';

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as Record<string, unknown>;
    if (!body || typeof body.action !== 'string' || !body.action) {
      return Response.json({ ok: false, error: 'Thiếu tên thao tác.' }, { status: 400 });
    }
    const state = await runAction(body);
    return Response.json({ ok: true, data: state });
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Thao tác thất bại, thử lại sau.';
    const status = (e as unknown as { status?: number })?.status === 403 ? 403 : 400;
    return Response.json({ ok: false, error: msg }, { status });
  }
}
