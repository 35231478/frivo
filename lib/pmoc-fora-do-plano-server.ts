/**
 * Item 4 (PMOC 12/2026) — OCORRÊNCIA SEM BRECHA, a outra metade: a OS num equipamento do cliente que NÃO está no plano
 * vigente do local dele. A ocorrência automática só nasce para equipamento coberto; o equipamento esquecido fora do
 * plano deixaria o problema fora do livro do PMOC. A OS mostra o aviso "Este equipamento não está no plano de
 * manutenção — incluir?" com a ação de incluir (a rota de sempre, com a regra de um plano vigente por equipamento).
 *
 * Fica de fora: a OS cancelada, o equipamento inativo ou de outro cliente, o local sem plano vigente e o equipamento que
 * já está num plano vigente (de qualquer local).
 */
import { prisma } from "@/lib/prisma";
import { hojeISO } from "@/lib/pmoc";
import { rotuloDoEquipamento } from "@/lib/pmoc-ocorrencias";
import { planosVigentesDosEquipamentos, planoVigenteDoLocal } from "@/lib/pmoc-ocorrencias-auto-server";

export interface EquipamentoForaDoPlano {
  equipamentoId: string;
  equipamento: string;
  /** O plano vigente do local do equipamento: é nele que a ação inclui */
  plano: { id: string; nome: string };
}

/** Os equipamentos da OS que estão fora do plano vigente do local deles (vazio = nada a avisar) */
export async function equipamentosForaDoPlano(empresaId: string, osId: string, agora = new Date()): Promise<EquipamentoForaDoPlano[]> {
  const os = await prisma.ordemServico.findFirst({
    where: { id: osId, empresaId },
    select: { status: true, clienteId: true, equipamentoId: true, atividades: { select: { equipamentos: { select: { equipamentoId: true } } } } },
  });
  if (!os || os.status === "CANCELADA") return [];
  const ids = [...new Set([os.equipamentoId, ...os.atividades.flatMap((a) => a.equipamentos.map((e) => e.equipamentoId))].filter((x): x is string => !!x))];
  if (!ids.length) return [];
  const equipamentos = await prisma.equipamento.findMany({
    where: { id: { in: ids }, empresaId, ativo: true, unidade: { clienteId: os.clienteId } },
    select: { id: true, unidadeId: true, nome: true, marca: true, modelo: true, patrimonio: true },
    orderBy: { criadoEm: "asc" },
  });
  const hoje = hojeISO(agora);
  const fora: EquipamentoForaDoPlano[] = [];
  const cobertos = await planosVigentesDosEquipamentos(prisma, empresaId, equipamentos.map((e) => e.id), hoje);
  const planosDoLocal = new Map<string, { id: string } | null>();
  for (const e of equipamentos) {
    if (!planosDoLocal.has(e.unidadeId)) planosDoLocal.set(e.unidadeId, await planoVigenteDoLocal(prisma, empresaId, e.unidadeId, os.clienteId, hoje));
    const doLocal = planosDoLocal.get(e.unidadeId);
    if (!doLocal) continue;
    if (cobertos.has(e.id)) continue;
    fora.push({ equipamentoId: e.id, equipamento: rotuloDoEquipamento(e), plano: { id: doLocal.id, nome: "" } });
  }
  if (!fora.length) return [];
  const nomes = new Map((await prisma.pmoc.findMany({ where: { id: { in: [...new Set(fora.map((f) => f.plano.id))] } }, select: { id: true, nome: true } })).map((p) => [p.id, p.nome]));
  return fora.map((f) => ({ ...f, plano: { id: f.plano.id, nome: nomes.get(f.plano.id) ?? "" } }));
}
