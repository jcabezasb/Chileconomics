// TEMPORAL: mide la velocidad de los modelos gratuitos desde la vista previa. No va a main.
import { createHash } from 'node:crypto';

export default async function handler(req, res) {
    const token = createHash('sha256').update(String(req.headers['x-medir'] || '')).digest('hex');
    if (process.env.VERCEL_ENV !== 'preview' || token !== '9d087ed29c776fffdb326cc760ff0642f71fa9609155c43e27e78c756d368705' || Date.now() > Date.parse('2026-12-30')) return res.status(404).end();
    const cuerpo = req.body;
    if (!/:free$/.test(cuerpo.model || '') || cuerpo.models) return res.status(400).end();
    const t0 = Date.now();
    try {
        const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
            method: 'POST', signal: AbortSignal.timeout(60000),
            headers: { Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...cuerpo, stream: true })
        });
        if (!r.ok) return res.status(200).json({ estado: r.status, ms: Date.now() - t0, error: (await r.text()).slice(0, 500) });
        let primero = null; let crudo = '';
        const lector = r.body.pipeThrough(new TextDecoderStream());
        for await (const trozo of lector) {
            crudo += trozo;
            if (primero === null && /"content":"[^"]/.test(crudo)) primero = Date.now() - t0;
        }
        const eventos = crudo.split('\n').filter((l) => l.startsWith('data: {')).map((l) => JSON.parse(l.slice(6)));
        return res.status(200).json({
            estado: 200, primero, ms: Date.now() - t0, modelo: eventos[0]?.model, error: eventos.find((e) => e.error)?.error,
            texto: eventos.map((e) => e.choices?.[0]?.delta?.content || '').join(''),
            herramientas: eventos.flatMap((e) => e.choices?.[0]?.delta?.tool_calls || []).map((t) => [t.function?.name, t.function?.arguments]),
            fin: eventos.map((e) => e.choices?.[0]?.finish_reason).filter(Boolean).pop(), uso: eventos.pop()?.usage
        });
    } catch (err) { return res.status(200).json({ ms: Date.now() - t0, error: err.name }); }
}
