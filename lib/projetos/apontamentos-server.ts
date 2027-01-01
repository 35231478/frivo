/**
 * PROJETOS / OBRAS (O-3) — o custo por hora da mão de obra CONGELADO. Na conclusão de uma atividade de OS de obra, o
 * custo por hora de cada pessoa da atividade (o responsável e a equipe) é gravado no apontamento: mudar o salário depois
 * não muda o custo real das horas já feitas. Reconcluir (reabriu e concluiu de novo) sobrescreve.
 * A atividade concluída antes disto não tem apontamento: conta pelo custo de hoje até alguém Recalcular (com trilha).
 * Tudo filtrado pela empresa.
 */
import { round2 as r2 } from "@/lib/arredondar";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { tempoDeExecucaoMs } from "@/lib/pausas/regras";
import { custoDasHoras, horasDaAtividade } from "@/lib/projetos/custo-real";
import { custosPorHora } from "@/lib/projetos/custo-real-server";
import { horasSemDobra } from "@/lib/projetos/horas-simultaneas-server";
import { atividadeDoTrecho, trechosNaoConcluidos } from "@/lib/projetos/horas-nao-concluidas-server";
import { quemConta, SELECT_QUEM_CONTA } from "@/lib/equipes/presentes";
import { ErroProjeto, MSG_PROJETO_NAO_ENCONTRADO, registrar, type QuemFez } from "@/lib/projetos/servidor";
import { reais, textoNumero } from "@/lib/projetos/planilha";

type Db = Prisma.TransactionClient | typeof prisma;
export type OrigemApontamento = "CONCLUSAO" | "RECALCULO";

const r4 = (n: number) => Math.round(n * 10000) / 10000;

const SELECT_ATIVIDADE = {
  id: true, ordemServicoId: true, status: true, iniciadaEm: true, concluidaEm: true,
  ...SELECT_QUEM_CONTA, pausas: { select: { inicio: true, fim: true } },
} satisfies Prisma.AtividadeOsSelect;
type AtividadeLida = Prisma.AtividadeOsGetPayload<{ select: typeof SELECT_ATIVIDADE }>;

/** A9: as horas são de quem estava (os presentes informados pelo app; sem a informação, todos os escolhidos) */
const pessoasDa = (a: Pick<AtividadeLida, keyof typeof SELECT_QUEM_CONTA>) => quemConta(a);

/** Grava (ou sobrescreve) os apontamentos das atividades concluídas, com o custo por hora de agora. Devolve horas e valor */
async function gravar(db: Db, empresaId: string, projetoId: string, atividades: readonly AtividadeLida[], origem: OrigemApontamento, usuarioId: string | null) {
  const custos = await custosPorHora(db, empresaId, [...new Set(atividades.flatMap(pessoasDa))]);
  // OS simultâneas (leva campo, item 18): as horas de cada pessoa sem contar em dobro com as outras OS dela na mesma hora
  const partilhadas = await horasSemDobra(db, empresaId, atividades);
  let horasTotal = 0, valor = 0;
  for (const a of atividades) {
    const todas = horasDaAtividade(a.iniciadaEm, a.concluidaEm, a.pausas, (i, f, p) => tempoDeExecucaoMs(i, f, p));
    const pessoas = pessoasDa(a);
    // Quem saiu da atividade antes de reconcluir não fica com apontamento (menos quem trabalhou antes de uma "Não concluída")
    const antes = (await trechosNaoConcluidos(db, empresaId, { atividadeId: a.id })).flatMap(quemConta);
    await db.projetoApontamento.deleteMany({ where: { empresaId, atividadeId: a.id, tecnicoId: { notIn: [...pessoas, ...antes] } } });
    for (const tecnicoId of pessoas) {
      const horas = partilhadas.get(`${a.id}|${tecnicoId}`) ?? todas;
      const custoHora = r4(custos.get(tecnicoId)?.custoHora ?? 0);
      const dados = { projetoId, horas: r4(horas), custoHora, origem, usuarioId };
      await db.projetoApontamento.upsert({
        where: { atividadeId_tecnicoId: { atividadeId: a.id, tecnicoId } },
        create: { empresaId, atividadeId: a.id, tecnicoId, ...dados },
        update: dados,
      });
      horasTotal += horas;
      valor += custoDasHoras(horas, custoHora);
    }
  }
  return { horas: r2(horasTotal), valor: r2(valor) };
}

/**
 * Na conclusão da atividade: se a OS está numa obra, congela o custo por hora de cada pessoa. Fora de obra, nada.
 * A atividade que não está concluída (reaberta) não muda nada: a próxima conclusão sobrescreve.
 */
export async function congelarAoConcluir(empresaId: string, atividadeId: string, usuarioId: string | null, db: Db = prisma): Promise<boolean> {
  const a = await db.atividadeOs.findFirst({ where: { id: atividadeId, empresaId }, select: SELECT_ATIVIDADE });
  if (!a || a.status !== "CONCLUIDA" || !a.concluidaEm) return false;
  const vinculo = await db.projetoOs.findFirst({ where: { empresaId, ordemServicoId: a.ordemServicoId }, select: { projetoId: true } });
  if (!vinculo) return false;
  await gravar(db, empresaId, vinculo.projetoId, [a], "CONCLUSAO", usuarioId);
  return true;
}

/** A visita reaberta que saiu como "Não concluída": congela o custo de quem ainda não tinha (o da conclusão anterior fica) */
export async function congelarNaoConcluida(empresaId: string, atividadeId: string, usuarioId: string | null, db: Db = prisma): Promise<void> {
  const trechos = semCusto(await trechosNaoConcluidos(db, empresaId, { atividadeId }));
  if (!trechos.length) return;
  const vinculo = await db.projetoOs.findFirst({ where: { empresaId, ordemServicoId: trechos[0].ordemServicoId }, select: { projetoId: true } });
  if (vinculo) await gravarSoFaltantes(db, empresaId, vinculo.projetoId, trechos, usuarioId, "CONCLUSAO");
}

type ComCongelados = Omit<AtividadeLida, "status"> & { apontamentosObra: { tecnicoId: string }[] };
const semCusto = <A extends ComCongelados>(l: readonly A[]) => l.filter((a) => {
  const congeladas = new Set(a.apontamentosObra.map((x) => x.tecnicoId));
  return pessoasDa(a).some((t) => !congeladas.has(t));
});

/** As atividades concluídas das OS da obra (e os trechos das não concluídas) que ainda não têm o custo congelado (de alguém da atividade) */
async function semApontamento(db: Db, empresaId: string, projetoId: string) {
  const vinculos = await db.projetoOs.findMany({ where: { empresaId, projetoId, ordemServicoId: { not: null } }, select: { ordemServicoId: true } });
  const osIds = vinculos.map((v) => v.ordemServicoId!);
  if (!osIds.length) return [];
  const concluidas = await db.atividadeOs.findMany({
    where: { empresaId, ordemServicoId: { in: osIds }, status: "CONCLUIDA", iniciadaEm: { not: null }, concluidaEm: { not: null } },
    select: { ...SELECT_ATIVIDADE, apontamentosObra: { select: { tecnicoId: true } } },
    orderBy: { concluidaEm: "asc" },
  });
  return semCusto<ComCongelados>([...concluidas, ...(await trechosNaoConcluidos(db, empresaId, { atividade: { ordemServicoId: { in: osIds } } }))]);
}

export const MSG_NADA_A_RECALCULAR = "Todas as horas da obra já estão com o custo congelado.";

/**
 * Recalcular: congela com o custo de hoje só as atividades concluídas da obra que não têm o custo congelado (as
 * anteriores a esta regra). A já congelada não muda. Trilha: "Recalculou o custo da mão de obra: N atividades, X h, R$ Y".
 */
export async function recalcularMaoDeObra(empresaId: string, projetoId: string, quem: QuemFez) {
  const projeto = await prisma.projeto.findFirst({ where: { id: projetoId, empresaId }, select: { id: true } });
  if (!projeto) throw new ErroProjeto(null, MSG_PROJETO_NAO_ENCONTRADO, 404);
  return prisma.$transaction(async (tx) => {
    // Trava a obra: dois cliques ao mesmo tempo não gravam a trilha duas vezes
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`apontamento-obra:${projetoId}`}))`;
    const pendentes = await semApontamento(tx, empresaId, projetoId);
    if (!pendentes.length) throw new ErroProjeto(null, MSG_NADA_A_RECALCULAR, 409);
    // Só quem ainda não tem o custo congelado: a pessoa já congelada fica como está
    const { horas, valor } = await gravarSoFaltantes(tx, empresaId, projetoId, pendentes, quem.usuarioId);
    const n = pendentes.length;
    await registrar(tx, empresaId, projetoId, quem, "MAO_DE_OBRA",
      `${n === 1 ? "1 atividade" : `${n} atividades`}, ${textoNumero(Math.round(horas * 10) / 10, 1)} h, ${reais(valor)}`);
    return { atividades: n, horas, valor };
  });
}

/** Como `gravar`, mas só para as pessoas da atividade sem apontamento (o congelado de antes não muda) */
async function gravarSoFaltantes(db: Db, empresaId: string, projetoId: string, atividades: readonly ComCongelados[], usuarioId: string | null, origem: OrigemApontamento = "RECALCULO") {
  const custos = await custosPorHora(db, empresaId, [...new Set(atividades.flatMap(pessoasDa))]);
  const partilhadas = await horasSemDobra(db, empresaId, atividades);
  let horasTotal = 0, valor = 0;
  for (const a of atividades) {
    const todas = horasDaAtividade(a.iniciadaEm, a.concluidaEm, a.pausas, (i, f, p) => tempoDeExecucaoMs(i, f, p));
    const congeladas = new Set(a.apontamentosObra.map((x) => x.tecnicoId));
    for (const tecnicoId of pessoasDa(a).filter((t) => !congeladas.has(t))) {
      const horas = partilhadas.get(`${a.id}|${tecnicoId}`) ?? todas;
      const custoHora = r4(custos.get(tecnicoId)?.custoHora ?? 0);
      const atividadeId = atividadeDoTrecho(a.id); // a visita e o trecho dela têm um apontamento só por pessoa
      await db.projetoApontamento.upsert({
        where: { atividadeId_tecnicoId: { atividadeId, tecnicoId } }, update: {},
        create: { empresaId, projetoId, atividadeId, tecnicoId, horas: r4(horas), custoHora, origem, usuarioId },
      });
      horasTotal += horas;
      valor += custoDasHoras(horas, custoHora);
    }
  }
  return { horas: r2(horasTotal), valor: r2(valor) };
}
