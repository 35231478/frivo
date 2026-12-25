/**
 * D-23 (22/12) — trocar o técnico ou a equipe da etapa pergunta, com a caixa marcada, "Aplicar às N OS futuras não
 * iniciadas". Só as OS da etapa que ainda não começaram e que estão com o executor anterior ou sem ninguém (quem foi
 * escolhido à mão na OS fica). Sob a mesma trava por obra das OS (`projeto-os:<id>`).
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { futurasNaoIniciadas } from "@/lib/projetos/geracao";
import { hojeISO } from "@/lib/projetos/regras";
import { carregarObra } from "@/lib/projetos/os-server";
import { registrar, type QuemFez } from "@/lib/projetos/servidor";
import { avisarTrocas, entraNaTroca, trocarExecutorDaAtividade, type TrocaFeita } from "@/lib/executor-futuras-server";
import type { Executor } from "@/lib/pmoc-executor";

type Db = Prisma.TransactionClient | typeof prisma;

const executor = (e: { tecnicoId: string | null; equipeId: string | null }): Executor | null =>
  e.tecnicoId || e.equipeId ? { tecnicoId: e.tecnicoId, equipeId: e.tecnicoId ? null : e.equipeId } : null;

async function alcancadas(db: Db, empresaId: string, projetoId: string, etapaId: string, de: Executor | null, para: Executor | null, agora: Date) {
  const o = await carregarObra(db, empresaId, projetoId);
  if (!o) return null;
  const etapa = o.etapasGerar.find((e) => e.id === etapaId);
  if (!etapa) return null;
  const lista = futurasNaoIniciadas(o.existentes, hojeISO(agora), etapaId);
  const atividades = lista.length ? await db.atividadeOs.findMany({
    where: { ordemServicoId: { in: lista.map((x) => x.osId) }, status: "AGENDADA" }, orderBy: { criadoEm: "asc" },
    select: { id: true, ordemServicoId: true, tecnicoId: true, equipeId: true, tipoOsId: true },
  }) : [];
  const primeira = new Map<string, (typeof atividades)[number]>();
  for (const a of atividades) if (!primeira.has(a.ordemServicoId)) primeira.set(a.ordemServicoId, a);
  const alvo = lista.map((x) => ({ ...x, atividade: primeira.get(x.osId) }))
    .filter((x): x is typeof x & { atividade: NonNullable<typeof x.atividade> } => !!x.atividade && entraNaTroca(x.atividade, de, para));
  return { obra: o, etapa, alvo };
}

/** Quantas OS futuras não iniciadas da etapa receberiam o executor escolhido na tela (null = obra ou etapa não existe) */
export async function contarParaOExecutorDaEtapa(empresaId: string, projetoId: string, etapaId: string, para: Executor, agora = new Date()): Promise<number | null> {
  const e = await prisma.projetoEtapa.findFirst({ where: { id: etapaId, projetoId, empresaId }, select: { tecnicoId: true, equipeId: true } });
  if (!e) return null;
  const r = await alcancadas(prisma, empresaId, projetoId, etapaId, executor(e), executor(para), agora);
  return r ? r.alvo.length : null;
}

export interface ResultadoEtapa { aplicadas: string[]; ficaram: { numero: string; motivo: string }[] }

/** Aplica o executor às OS futuras não iniciadas da etapa. Chamada DEPOIS de gravar a etapa, com o `de` lido antes. */
export async function aplicarExecutorDaEtapa(
  empresaId: string, projetoId: string, etapaId: string, de: { tecnicoId: string | null; equipeId: string | null }, quem: QuemFez, agora = new Date(),
): Promise<ResultadoEtapa> {
  const avisos: TrocaFeita[] = [];
  const feito = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`projeto-os:${projetoId}`}))`;
    const atual = await tx.projetoEtapa.findFirst({ where: { id: etapaId, projetoId, empresaId }, select: { tecnicoId: true, equipeId: true, tipoOsId: true } });
    const para = atual ? executor(atual) : null;
    const r: ResultadoEtapa = { aplicadas: [], ficaram: [] };
    if (!atual || !para) return r;
    const a = await alcancadas(tx, empresaId, projetoId, etapaId, executor(de), para, agora);
    if (!a) return r;
    for (const x of a.alvo) {
      const tipoOsId = x.atividade.tipoOsId ?? atual.tipoOsId;
      if (!tipoOsId) { r.ficaram.push({ numero: x.numero, motivo: "a OS não tem tipo de OS" }); continue; }
      const comp = await trocarExecutorDaAtividade(tx, empresaId, x.atividade, para, tipoOsId, avisos);
      if (!("responsavel" in comp)) { r.ficaram.push({ numero: x.numero, motivo: comp.motivo }); continue; }
      await tx.osHistorico.create({ data: { ordemServicoId: x.osId, usuarioId: quem.usuarioId, acao: "Executor trocado pela obra", detalhes: `${a.obra.numero}, etapa ${a.etapa.nome}: ${comp.equipeId ? "a equipe" : "o técnico"} da etapa mudou.${comp.veiculo}` } });
      r.aplicadas.push(x.numero);
    }
    if (r.aplicadas.length || r.ficaram.length) {
      await registrar(tx, empresaId, projetoId, quem, "ETAPA_EDITADA",
        `${a.etapa.nome}: novo executor em ${r.aplicadas.length} OS futura${r.aplicadas.length === 1 ? "" : "s"}${r.ficaram.length ? `. Ficaram: ${r.ficaram.map((f) => f.numero).join(", ")} (${r.ficaram[0].motivo})` : ""}`);
    }
    return r;
  }, { timeout: 120_000, maxWait: 20_000 });
  await avisarTrocas(empresaId, avisos);
  return feito;
}

export function textoEtapa(r: ResultadoEtapa | null): string {
  if (!r || (!r.aplicadas.length && !r.ficaram.length)) return "";
  const n = r.aplicadas.length;
  return ` Novo executor em ${n} OS ${n === 1 ? "futura" : "futuras"}.${r.ficaram.length ? ` ${r.ficaram.length} OS ${r.ficaram.length === 1 ? "ficou" : "ficaram"} com o anterior: ${r.ficaram[0].motivo}.` : ""}`;
}
