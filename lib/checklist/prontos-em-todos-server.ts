/** Aplicar as listas prontas em todos os tipos de equipamento, no servidor (regras em lib/checklist/prontos-em-todos). */
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { espelharChecklistDoTipo } from "@/lib/formularios/checklist-novo";
import { listaPronta } from "@/lib/checklist/prontos";
import { listaSugerida, planejarProntos, totalDeModelos, type EscolhasProntas } from "@/lib/checklist/prontos-em-todos";
import { paraBanco } from "@/lib/checklist/tipo";

type Db = typeof prisma | Prisma.TransactionClient;

const tiposComModelos = (db: Db, empresaId: string, ids?: readonly string[]) => db.tipoEquipamentoCustom.findMany({
  where: { empresaId, ativo: true, ...(ids && { id: { in: [...ids] } }) }, orderBy: { nome: "asc" },
  select: { id: true, nome: true, chaveEnum: true, checklistModelos: { orderBy: { criadoEm: "asc" }, select: { nome: true, tiposOsIds: true, ativo: true } } },
});
const paraPlano = (tipos: Awaited<ReturnType<typeof tiposComModelos>>) => tipos.map((t) => ({ id: t.id, nome: t.nome, modelos: t.checklistModelos }));

/** O que a prévia precisa: os tipos de OS (com a lista sugerida) e os tipos de equipamento com os modelos de hoje */
export async function dadosDaPrevia(empresaId: string) {
  const [tiposOs, tipos] = await Promise.all([
    prisma.tipoOs.findMany({ where: { empresaId, ativo: true }, orderBy: { nome: "asc" }, select: { id: true, nome: true, modeloRelatorio: true } }),
    tiposComModelos(prisma, empresaId),
  ]);
  return { tiposOs: tiposOs.map((t) => ({ id: t.id, nome: t.nome, sugestao: listaSugerida(t) })), tiposEquipamento: paraPlano(tipos) };
}

/**
 * Cria os modelos da prévia. O plano é refeito aqui, com a empresa travada: o que alguém montou depois de a prévia abrir
 * também fica como está, e dois cliques não criam em dobro. A OS que já começou segue com o checklist dela.
 */
export async function aplicarProntos(p: { empresaId: string; usuarioId: string; escolhas: EscolhasProntas; tiposEquipamentoIds: readonly string[] }) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`checklists-prontos:${p.empresaId}`}))`;
    const pedidos = Object.keys(p.escolhas);
    if (await tx.tipoOs.count({ where: { empresaId: p.empresaId, ativo: true, id: { in: pedidos } } }) !== pedidos.length) return { erro: "Um tipo de OS mudou. Atualize a página." };
    const tipos = await tiposComModelos(tx, p.empresaId, p.tiposEquipamentoIds);
    if (tipos.length !== new Set(p.tiposEquipamentoIds).size) return { erro: "Um tipo de equipamento mudou. Atualize a página." };
    const plano = planejarProntos(paraPlano(tipos), p.escolhas);
    const chave = new Map(tipos.map((t) => [t.id, t.chaveEnum]));
    const novos = plano.flatMap((t) => t.novos.map((n) => ({ ...n, id: randomUUID(), tipoEquipamentoId: t.tipoEquipamentoId })));
    if (!novos.length) return { criados: 0, tipos: 0 };
    await tx.checklistModelo.createMany({ data: novos.map((n) => ({ id: n.id, empresaId: p.empresaId, tipoEquipamentoId: n.tipoEquipamentoId, nome: n.nome, tiposOsIds: n.tiposOsIds })) });
    await tx.checklistTipoItem.createMany({
      data: novos.flatMap((n) => listaPronta(n.servico, chave.get(n.tipoEquipamentoId)).map((i, ordem) => ({
        ...i, ...paraBanco(i.tipoResposta), ordem: ordem + 1, empresaId: p.empresaId, tipoEquipamentoId: n.tipoEquipamentoId, modeloId: n.id,
      }))),
    });
    const mudaram = plano.filter((t) => t.novos.length);
    for (const t of mudaram) await espelharChecklistDoTipo(tx, p.empresaId, t.tipoEquipamentoId);
    await registrarTrilha({
      empresaId: p.empresaId, usuarioId: p.usuarioId, grupo: "CADASTRO", acao: "Aplicou as listas prontas de checklist",
      mudancas: mudaram.map((t) => `${t.nome}: ${t.novos.map((n) => n.nome).join(", ")}`),
    }, tx);
    return { criados: totalDeModelos(plano), tipos: mudaram.length };
  }, { timeout: 60_000, maxWait: 15_000 });
}
