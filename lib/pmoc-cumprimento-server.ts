/**
 * PMOC B-2 (B5) — os números do planejado × executado para a LISTA de PMOC e para o PAINEL DE PENDÊNCIAS.
 * A regra é a do documento (lib/pmoc-cumprimento): aqui só se lê o banco.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { dataISO, hojeISO } from "@/lib/pmoc";
import { carregarOs } from "@/lib/pmoc-cronograma-server";
import type { ExecucaoExistente } from "@/lib/pmoc-cronograma";
import { cumprimentoDoPlano, type ContagemCumprimento } from "@/lib/pmoc-cumprimento";

type Db = Prisma.TransactionClient | typeof prisma;

export interface NumerosDoPlano {
  /** % cumprido (null = nada venceu ainda) */
  percentual: number | null;
  /** OS do plano com manutenção atrasada */
  osAtrasadas: number;
  /** Manutenções devidas (o "de quantas" do percentual) */
  devidas: number;
  /** As manutenções do mês corrente (null = o plano não tem nenhuma neste mês) */
  mes: ContagemCumprimento | null;
}

/** As execuções (com a OS) de cada plano */
export async function execucoesDosPlanos(db: Db, pmocIds: string[], where: Prisma.PmocExecucaoWhereInput = {}, agora: Date = new Date()): Promise<Map<string, ExecucaoExistente[]>> {
  const linhas = await db.pmocExecucao.findMany({
    where: { pmocId: { in: pmocIds }, ...where },
    select: { id: true, pmocId: true, cronogramaId: true, equipamentoId: true, periodo: true, dataPrevista: true, ordemServicoId: true },
  });
  const ordens = await carregarOs(db, [...new Set(linhas.map((x) => x.ordemServicoId).filter((id): id is string => !!id))], agora);
  const porPlano = new Map<string, ExecucaoExistente[]>(pmocIds.map((id) => [id, []]));
  for (const x of linhas) {
    porPlano.get(x.pmocId)!.push({
      id: x.id, cronogramaId: x.cronogramaId, equipamentoId: x.equipamentoId, periodo: x.periodo, dataPrevista: x.dataPrevista.toISOString(),
      os: x.ordemServicoId ? ordens.get(x.ordemServicoId) ?? null : null,
    });
  }
  return porPlano;
}

/** Os números de cada plano da página da lista (uma leitura para todos) */
export async function numerosDosPlanos(
  pmocs: { id: string; dataInicio: Date; dataExpiracao: Date }[], agora: Date = new Date(), db: Db = prisma,
): Promise<Map<string, NumerosDoPlano>> {
  if (!pmocs.length) return new Map();
  const porPlano = await execucoesDosPlanos(db, pmocs.map((p) => p.id), {}, agora);
  const hoje = hojeISO(agora);
  return new Map(pmocs.map((p) => {
    const c = cumprimentoDoPlano(porPlano.get(p.id) ?? [], { dataInicio: dataISO(p.dataInicio)!, dataExpiracao: dataISO(p.dataExpiracao)! }, hoje);
    return [p.id, { percentual: c.total.percentual, osAtrasadas: c.osAtrasadas.length, devidas: c.total.devidas, mes: c.porMes.get(hoje.slice(0, 7)) ?? null }];
  }));
}

/** Onde o plano conta para o Painel de Pendências: ativo e publicado (o rascunho e o inativo não cobram ninguém) */
export const wherePlanosQueCobram = (empresaId: string): Prisma.PmocWhereInput => ({ empresaId, ativo: true, status: "PUBLICADO" });

/**
 * Painel de Pendências: quantas OS de PMOC estão atrasadas e em quantos planos. Só olha OS ainda abertas (a concluída e
 * a cancelada não atrasam) — o resto da regra é a mesma do documento e da lista.
 */
export async function contarOsPmocAtrasadas(empresaId: string, agora: Date = new Date(), db: Db = prisma): Promise<{ os: number; planos: string[] }> {
  const planos = await db.pmoc.findMany({ where: wherePlanosQueCobram(empresaId), select: { id: true, dataInicio: true, dataExpiracao: true } });
  if (!planos.length) return { os: 0, planos: [] };
  // Só as OS abertas com a data (a prevista ou a da agenda, que pode ter mudado à mão) antes de agora: o resto nem pode estar
  // atrasado hoje. Quem decide de fato é a regra pura, a mesma do documento e da lista.
  const porPlano = await execucoesDosPlanos(db, planos.map((p) => p.id), {
    ordemServico: { status: { notIn: ["CONCLUIDA", "CANCELADA"] } },
    OR: [{ dataPrevista: { lt: agora } }, { ordemServico: { atividades: { some: { dataAgendada: { lt: agora } } } } }],
  }, agora);
  const hoje = hojeISO(agora);
  let os = 0;
  const comAtraso: string[] = [];
  for (const p of planos) {
    const n = cumprimentoDoPlano(porPlano.get(p.id) ?? [], { dataInicio: dataISO(p.dataInicio)!, dataExpiracao: dataISO(p.dataExpiracao)! }, hoje).osAtrasadas.length;
    if (n) { os += n; comAtraso.push(p.id); }
  }
  return { os, planos: comAtraso };
}
