/**
 * D-19 (22/12) — trocar o técnico ou a equipe do PMOC pergunta, com a caixa marcada, se o novo executor vai para as OS
 * futuras não iniciadas. Vale para o executor padrão do plano (só os itens que usam o padrão) e para o de um item.
 * Só muda a OS que está com o executor anterior ou sem ninguém (lib/executor-futuras-server › entraNaTroca).
 * Sob a mesma trava por plano do cronograma: não corre junto com um "Reagendar".
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { hojeISO } from "@/lib/pmoc";
import { carregarCronograma } from "@/lib/pmoc-cronograma-server";
import { osFuturasNaoIniciadas } from "@/lib/pmoc-futuras";
import { registrarHistorico } from "@/lib/pmoc-documento-server";
import { executorDoItem, type Executor } from "@/lib/pmoc-executor";
import { avisarTrocas, entraNaTroca, trocarExecutorDaAtividade, type TrocaFeita } from "@/lib/executor-futuras-server";
import { plural } from "@/lib/texto/plural";

type Db = Prisma.TransactionClient | typeof prisma;

/** De quem para quem: `itemId` null = o padrão do plano (só os itens sem executor próprio) */
export interface TrocaExecutor { itemId: string | null; de: Executor | null; para: Executor | null }

type Plano = NonNullable<Awaited<ReturnType<typeof carregarCronograma>>>;

/** As atividades das OS futuras não iniciadas que a troca alcança */
async function alcancadas(db: Db, c: Plano, t: TrocaExecutor, agora: Date) {
  const linhaPorId = new Map(c.linhas.map((l) => [l.id, l]));
  const itemDaOs = new Map<string, string>();
  for (const x of c.estado.execucoes) if (x.os) itemDaOs.set(x.os.id, x.cronogramaId);
  const futuras = osFuturasNaoIniciadas(c.estado.execucoes, hojeISO(agora)).filter((o) => {
    const linha = linhaPorId.get(itemDaOs.get(o.id) ?? "");
    if (!linha) return false;
    return t.itemId ? linha.id === t.itemId : !linha.tecnicoId && !linha.equipeId;
  });
  if (!futuras.length) return [];
  const atividades = await db.atividadeOs.findMany({
    where: { ordemServicoId: { in: futuras.map((o) => o.id) }, status: "AGENDADA" },
    orderBy: { criadoEm: "asc" },
    select: { id: true, ordemServicoId: true, tecnicoId: true, equipeId: true },
  });
  const primeira = new Map<string, (typeof atividades)[number]>();
  for (const a of atividades) if (!primeira.has(a.ordemServicoId)) primeira.set(a.ordemServicoId, a);
  return futuras
    .map((o) => ({ os: o, atividade: primeira.get(o.id), tipoOsId: linhaPorId.get(itemDaOs.get(o.id)!)!.tipoOsId }))
    .filter((x): x is typeof x & { atividade: NonNullable<typeof x.atividade> } => !!x.atividade && entraNaTroca(x.atividade, t.de, t.para));
}

/** O executor atual (de) e o pedido (para), na régua do plano ou do item */
export function trocaDoPedido(c: Plano, itemId: string | null, para: Executor): TrocaExecutor | null {
  if (!itemId) {
    const de = c.executorPlano.tecnicoPadraoId || c.executorPlano.equipePadraoId
      ? { tecnicoId: c.executorPlano.tecnicoPadraoId, equipeId: c.executorPlano.tecnicoPadraoId ? null : c.executorPlano.equipePadraoId } : null;
    return { itemId: null, de, para };
  }
  const linha = c.linhas.find((l) => l.id === itemId);
  if (!linha) return null;
  const de = executorDoItem(linha, c.executorPlano);
  const novo = executorDoItem(para, c.executorPlano);
  return { itemId, de: de ? { tecnicoId: de.tecnicoId, equipeId: de.equipeId } : null, para: novo ? { tecnicoId: novo.tecnicoId, equipeId: novo.equipeId } : null };
}

/** Quantas OS futuras não iniciadas receberiam o executor pedido (null = plano ou item não existe nesta empresa) */
export async function contarParaOExecutor(pmocId: string, empresaId: string, itemId: string | null, para: Executor, agora = new Date()): Promise<number | null> {
  const c = await carregarCronograma(prisma, pmocId, empresaId);
  if (!c) return null;
  const t = trocaDoPedido(c, itemId, para);
  if (!t) return null;
  return (await alcancadas(prisma, c, t, agora)).length;
}

export interface ResultadoTroca { levadas: string[]; ficaram: { numero: string; motivo: string }[] }

/**
 * Leva o executor às OS futuras não iniciadas. Chamada DEPOIS de gravar o plano ou o item, com o `de` lido antes.
 * Quem não pode executar o tipo de OS de um item (sem competência, inativo) não entra: a OS fica e o motivo volta.
 */
export async function levarExecutorAsFuturas(pmocId: string, ator: { empresaId: string; usuarioId: string }, t: TrocaExecutor, agora = new Date()): Promise<ResultadoTroca | null> {
  if (!t.para || (!t.para.tecnicoId && !t.para.equipeId)) return { levadas: [], ficaram: [] };
  const avisos: TrocaFeita[] = [];
  const feito = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`pmoc-cronograma:${pmocId}`}))`;
    const c = await carregarCronograma(tx, pmocId, ator.empresaId);
    if (!c) return null;
    const r: ResultadoTroca = { levadas: [], ficaram: [] };
    for (const x of await alcancadas(tx, c, t, agora)) {
      const comp = await trocarExecutorDaAtividade(tx, ator.empresaId, x.atividade, t.para!, x.tipoOsId, avisos);
      if (!("responsavel" in comp)) { r.ficaram.push({ numero: x.os.numero, motivo: comp.motivo }); continue; }
      await tx.osHistorico.create({ data: { ordemServicoId: x.os.id, usuarioId: ator.usuarioId, acao: "Executor trocado pelo PMOC", detalhes: `${c.nome}: ${comp.equipeId ? "a equipe" : "o técnico"} ${t.itemId ? "do item" : "do plano"} mudou.${comp.veiculo}` } });
      r.levadas.push(x.os.numero);
    }
    if (r.levadas.length || r.ficaram.length) {
      await registrarHistorico(tx, {
        pmocId, usuarioId: ator.usuarioId, acao: `Novo executor ${t.itemId ? "do item" : "do plano"} nas OS futuras`,
        detalhes: `${plural(r.levadas.length, "OS recebeu", "OS receberam")} o novo executor.${r.ficaram.length ? ` Ficaram: ${r.ficaram.map((f) => f.numero).join(", ")} (${r.ficaram[0].motivo}).` : ""}`,
      });
    }
    return r;
  }, { timeout: 120_000, maxWait: 20_000 });
  await avisarTrocas(ator.empresaId, avisos);
  return feito;
}

/** O aviso para quem salvou */
export function textoTroca(r: ResultadoTroca | null): string {
  if (!r || (!r.levadas.length && !r.ficaram.length)) return "";
  return ` Novo executor em ${plural(r.levadas.length, "OS futura", "OS futuras")}.${r.ficaram.length ? ` ${plural(r.ficaram.length, "OS ficou", "OS ficaram")} com o anterior: ${r.ficaram[0].motivo}.` : ""}`;
}
