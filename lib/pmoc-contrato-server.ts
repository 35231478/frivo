import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { STATUS_FINAIS_OS } from "@/lib/os/prazo-execucao";

/**
 * O plano de manutenção ligado a um contrato (anotação do dono, 30/11 — decisão C.2): as OS do plano levam o contrato.
 * As OS NOVAS já nascem com ele (lib/pmoc-cronograma-server › executarCronograma). Esta função cuida das que já existiam
 * quando o vínculo é feito, trocado ou desfeito depois: as OS do plano AINDA ABERTAS (não concluídas nem canceladas)
 * passam para o contrato de agora — e só as que ainda apontavam o vínculo de antes (uma OS que alguém ligou à mão a outro
 * contrato não muda). Concluída e cancelada ficam como foram. Cada OS movida ganha a linha no histórico.
 *
 * Com o contrato na OS, o relatório de manutenções, o material de campo e a saída de Ativo do contrato (que cancela as
 * OS futuras e intocadas) enxergam as OS do plano.
 */
type Db = PrismaClient | Prisma.TransactionClient;

export async function levarContratoParaAsOsDoPlano(
  p: { empresaId: string; pmocId: string; nomePlano: string; de: string | null; para: string | null; usuarioId: string },
  db: Db = prisma,
): Promise<number> {
  if (p.de === p.para) return 0;
  const execucoes = await db.pmocExecucao.findMany({ where: { pmocId: p.pmocId, ordemServicoId: { not: null } }, select: { ordemServicoId: true } });
  const ids = [...new Set(execucoes.map((x) => x.ordemServicoId!))];
  if (!ids.length) return 0;
  const abertas = await db.ordemServico.findMany({
    where: { id: { in: ids }, empresaId: p.empresaId, status: { notIn: [...STATUS_FINAIS_OS] }, contratoId: p.de },
    select: { id: true },
  });
  if (!abertas.length) return 0;
  const alvo = abertas.map((o) => o.id);
  // A mesma condição de novo na gravação: a OS que fechou ou mudou de contrato no meio do caminho não é tocada
  await db.ordemServico.updateMany({ where: { id: { in: alvo }, status: { notIn: [...STATUS_FINAIS_OS] }, contratoId: p.de }, data: { contratoId: p.para } });
  const para = p.para ? (await db.contrato.findFirst({ where: { id: p.para, empresaId: p.empresaId }, select: { numero: true } }))?.numero ?? null : null;
  await db.osHistorico.createMany({
    data: alvo.map((ordemServicoId) => ({
      ordemServicoId, usuarioId: p.usuarioId,
      acao: para ? "Contrato ligado pelo plano de manutenção" : "Contrato desligado pelo plano de manutenção",
      detalhes: para ? `Plano ${p.nomePlano}: a OS passou para o contrato ${para}.` : `Plano ${p.nomePlano}: o plano deixou de estar ligado a um contrato.`,
    })),
  });
  return alvo.length;
}
