/** Os equipamentos que a OS desinstalou e continuam ativos no cadastro (lib/equipamento/desinstalados). Só leitura. */
import { prisma } from "@/lib/prisma";
import { ehDesinstalacao, type EquipamentoDesinstalado } from "@/lib/equipamento/desinstalados";
import { futurasComEquipamento } from "@/lib/pmoc-futuras-server";
import { rotuloDoEquipamento } from "@/lib/pmoc-ocorrencias";
import { plural } from "@/lib/texto/plural";

/**
 * Atendido numa visita de desinstalação já concluída, ainda ativo e no mesmo cliente. Fica fora o que voltou a trabalhar
 * depois dela: atendido em outra visita concluída mais tarde (reinstalado) ou reativado à mão no cadastro.
 */
export async function equipamentosDesinstalados(empresaId: string, osId: string): Promise<EquipamentoDesinstalado[]> {
  const os = await prisma.ordemServico.findFirst({
    where: { id: osId, empresaId, status: { not: "CANCELADA" } },
    select: {
      clienteId: true, tipoOs: { select: { nome: true, modeloRelatorio: true } },
      atividades: {
        where: { status: "CONCLUIDA" },
        select: { concluidaEm: true, tipoOs: { select: { nome: true, modeloRelatorio: true } }, equipamentos: { where: { feito: true }, select: { equipamentoId: true } } },
      },
    },
  });
  const em = new Map<string, Date>();
  for (const a of os?.atividades ?? []) {
    if (!a.concluidaEm || !ehDesinstalacao(a.tipoOs ?? os!.tipoOs)) continue;
    for (const { equipamentoId } of a.equipamentos) if (!em.has(equipamentoId) || em.get(equipamentoId)! < a.concluidaEm) em.set(equipamentoId, a.concluidaEm);
  }
  if (!em.size) return [];
  const ids = [...em.keys()];
  const [equipamentos, depois, reativados] = await Promise.all([
    prisma.equipamento.findMany({
      where: { id: { in: ids }, empresaId, ativo: true, unidade: { clienteId: os!.clienteId } },
      select: { id: true, nome: true, marca: true, modelo: true, patrimonio: true }, orderBy: [{ nome: "asc" }, { id: "asc" }],
    }),
    prisma.atividadeEquipamento.findMany({
      where: { equipamentoId: { in: ids }, feito: true, atividade: { empresaId, status: "CONCLUIDA" } }, select: { equipamentoId: true, atividade: { select: { concluidaEm: true } } },
    }),
    prisma.equipamentoAlteracao.findMany({ where: { equipamentoId: { in: ids }, empresaId, acao: "REATIVADO" }, select: { equipamentoId: true, criadoEm: true } }),
  ]);
  const voltou = new Set([
    ...depois.filter((x) => x.atividade.concluidaEm && x.atividade.concluidaEm > em.get(x.equipamentoId)!).map((x) => x.equipamentoId),
    ...reativados.filter((x) => x.criadoEm > em.get(x.equipamentoId)!).map((x) => x.equipamentoId),
  ]);
  return Promise.all(equipamentos.filter((e) => !voltou.has(e.id)).map(async (e) => {
    const planos = await futurasComEquipamento(e.id, empresaId);
    return {
      equipamentoId: e.id, equipamento: rotuloDoEquipamento(e),
      futuras: planos.length ? planos.map((p) => `${plural(p.n, "OS futura", "OS futuras")} do ${p.nome}`).join("; ") : null,
    };
  }));
}
