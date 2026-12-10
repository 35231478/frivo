/**
 * Pergunta 7 (Edione, 10/12): a baixa manual do receber (informar recebimento, recuperar a perda e o lote) sempre
 * tem conta bancária. Os testes que informam a baixa só para montar o cenário (comissões,
 * medição, renegociação…) usam a "Conta de teste" da empresa da sessão, criada na primeira vez. Quem testa a
 * conta em si manda `contaBancariaId` no corpo, e aí nada muda.
 *
 *   async function chamar(rota, metodo, params, corpo) {
 *     corpo = await comContaDaBaixa(rota, metodo, corpo, sessao.atual?.user?.empresaId);
 *     …
 */
const BAIXAS = new Set(["contas-receber/[id]/recebimentos", "contas-receber/[id]/perda/reverter", "contas-receber/lote"]);

export async function contaDeTeste(empresaId: string): Promise<string> {
  const { prisma } = await import("@/lib/prisma");
  const id = `cbTeste_${empresaId}`;
  await prisma.contaBancaria.upsert({ where: { id }, create: { id, empresaId, nome: "Conta de teste" }, update: {} });
  return id;
}

/** Só quando a baixa seria recusada: sem `contaBancariaId` no corpo e sem conta bancária na própria conta */
export async function comContaDaBaixa(rota: string, metodo: string, corpo: unknown, empresaId?: string | null, params: Record<string, string> = {}): Promise<unknown> {
  if (metodo !== "POST" || !BAIXAS.has(rota) || !empresaId || !corpo || typeof corpo !== "object" || "contaBancariaId" in corpo) return corpo;
  const c = corpo as Record<string, unknown>;
  if (rota.endsWith("perda/reverter") && c.modo !== "RECUPERAR") return corpo;
  if (rota.endsWith("lote") && c.acao !== "baixar") return corpo;
  if (params.id) {
    const { prisma } = await import("@/lib/prisma");
    const daConta = await prisma.contaReceber.findFirst({ where: { id: params.id }, select: { contaBancariaId: true } });
    if (!daConta || daConta.contaBancariaId) return corpo;
  }
  return { ...c, contaBancariaId: await contaDeTeste(empresaId) };
}
