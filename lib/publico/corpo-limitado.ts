/**
 * SEG-14: corpo JSON de rota pública com teto de tamanho. Confere o Content-Length declarado e, como ele pode
 * faltar ou mentir, lê o corpo aos pedaços e para assim que passa do teto (sem carregar o resto na memória).
 */
export type CorpoLido = { ok: true; json: unknown } | { ok: false; grande: true } | { ok: false; grande: false };

export async function lerJsonLimitado(req: Request, maxBytes: number): Promise<CorpoLido> {
  const declarado = Number(req.headers.get("content-length") ?? 0);
  if (Number.isFinite(declarado) && declarado > maxBytes) return { ok: false, grande: true };
  if (!req.body) return { ok: false, grande: false };

  const leitor = req.body.getReader();
  const pedacos: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await leitor.cancel().catch(() => {});
      return { ok: false, grande: true };
    }
    pedacos.push(value);
  }
  try {
    return { ok: true, json: JSON.parse(Buffer.concat(pedacos).toString("utf8")) };
  } catch {
    return { ok: false, grande: false };
  }
}
