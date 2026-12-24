/**
 * REEMBOLSO — aprovar/recusar EM MASSA: só as despesas sem sinal de atenção. Os sinais são recalculados aqui (a tela
 * pode estar velha); a que tem sinal, já foi decidida ou não é da empresa fica de fora, com o porquê.
 */
import { prisma } from "@/lib/prisma";
import { configDaEmpresa } from "@/lib/reembolso/servidor";
import { contextoDasDespesas } from "@/lib/reembolso/contexto-server";
import { semSinalDeAtencao } from "@/lib/reembolso/sinais";

export const MSG_COM_SINAL = "Tem sinal de atenção: decida esta sozinha, olhando.";

export async function decidirEmMassa(
  empresaId: string, ids: string[], decidir: (id: string) => Promise<{ ok: boolean; erro?: string }>,
): Promise<{ feitas: string[]; puladas: { id: string; motivo: string }[] }> {
  const unicos = [...new Set(ids)];
  const pendentes = new Set((await prisma.despesaCampo.findMany({ where: { empresaId, id: { in: unicos }, status: "PENDENTE" }, select: { id: true } })).map((d) => d.id));
  const ctx = await contextoDasDespesas(empresaId, [...pendentes], await configDaEmpresa(empresaId));
  const feitas: string[] = [];
  const puladas: { id: string; motivo: string }[] = [];
  for (const id of unicos) {
    if (!pendentes.has(id)) { puladas.push({ id, motivo: "Já decidida (ou não encontrada)." }); continue; }
    if (!semSinalDeAtencao(ctx.get(id)?.sinais ?? [])) { puladas.push({ id, motivo: MSG_COM_SINAL }); continue; }
    // uma de cada vez: a aprovação trava o colaborador (o grupo dele nunca nasce duas vezes)
    const r = await decidir(id);
    if (r.ok) feitas.push(id); else puladas.push({ id, motivo: (r as { erro?: string }).erro ?? "Não foi possível concluir. Tente de novo." });
  }
  return { feitas, puladas };
}
