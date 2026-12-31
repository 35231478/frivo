/**
 * PMOC B-1 — quem executa as OS do cronograma, lado do servidor.
 *  - `validarExecutor`: ao salvar o plano ou o item: técnico ATIVO da empresa (e com competência no tipo de OS do item),
 *    equipe ATIVA da empresa (com ao menos um membro apto no tipo do item). O erro mora no campo.
 *  - `composicaoParaGerar`: na hora de gerar a OS, quem entra de fato. Se o técnico deixou de ser apto (inativado, perdeu a
 *    competência) ou a equipe ficou sem ninguém apto, a OS nasce sem técnico, como antes, e o motivo vai para o histórico.
 * A mesma regra da OS aberta à mão (lib/atividade-tecnicos): competência no tipo de OS, equipe com o líder respondendo.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ErroPmoc } from "@/lib/pmoc-server";
import { composicaoDaEquipe, executorValido, type Executor, type ExecutorComReserva } from "@/lib/pmoc-executor";
import { veiculoSugerido } from "@/lib/veiculos/sugerido-server";

type Db = Prisma.TransactionClient | typeof prisma;

export const MSG_EXECUTOR_DOIS = "Escolha um técnico OU uma equipe, não os dois.";

async function lerEquipe(db: Db, empresaId: string, equipeId: string, tipoOsId: string | null) {
  return db.equipe.findFirst({
    where: { id: equipeId, empresaId },
    select: {
      id: true, nome: true, status: true, liderId: true,
      membros: { select: { id: true, nome: true, ativo: true, ...(tipoOsId ? { competencias: { where: { id: tipoOsId }, select: { id: true } } } : {}) } },
    },
  });
}
const membrosDe = (e: NonNullable<Awaited<ReturnType<typeof lerEquipe>>>, tipoOsId: string | null) =>
  e.membros.map((m) => ({ id: m.id, nome: m.nome, ativo: m.ativo, competente: !tipoOsId || !!(m as { competencias?: unknown[] }).competencias?.length }));

/**
 * Confere o executor escolhido no plano (`tipoOsId` null: o plano não tem um tipo só) ou no item (com o tipo dele).
 * `campos`: o nome dos campos na tela, para o erro cair no lugar certo.
 */
export async function validarExecutor(
  empresaId: string, e: Partial<Executor>, tipoOsId: string | null, campos: { tecnico: string; equipe: string },
): Promise<void> {
  if (!executorValido(e)) throw new ErroPmoc(MSG_EXECUTOR_DOIS, 400, campos.equipe);
  if (e.tecnicoId) {
    const t = await prisma.tecnico.findFirst({
      where: { id: e.tecnicoId, empresaId },
      select: { nome: true, ativo: true, ...(tipoOsId ? { competencias: { where: { id: tipoOsId }, select: { id: true } } } : {}) },
    });
    if (!t || !t.ativo) throw new ErroPmoc("Técnico inválido ou inativo. Escolha outro.", 400, campos.tecnico);
    if (tipoOsId && !(t as { competencias?: unknown[] }).competencias?.length) throw new ErroPmoc(`Sem competência neste tipo de OS: ${t.nome}.`, 400, campos.tecnico);
  }
  if (e.equipeId) {
    const eq = await lerEquipe(prisma, empresaId, e.equipeId, tipoOsId);
    if (!eq || eq.status !== "ATIVA") throw new ErroPmoc("Equipe inválida ou inativa. Escolha outra.", 400, campos.equipe);
    if (!composicaoDaEquipe({ liderId: eq.liderId, membros: membrosDe(eq, tipoOsId) }))
      throw new ErroPmoc(tipoOsId
        ? "A equipe não tem colaboradores ativos com competência neste tipo de OS. Adicione colaboradores à equipe."
        : "A equipe não tem colaboradores ativos.", 400, campos.equipe);
  }
}

/**
 * O executor que o plano ou o item JÁ usa e que foi inativado depois: salvar sem trocar é aceito (a tela o mostra como
 * inativo e a OS gerada nasce para atribuir). Escolher um inativo continua recusado por `validarExecutor`.
 */
export async function executorMantidoInativo(empresaId: string, novo: Executor, gravado: Executor): Promise<boolean> {
  if (novo.tecnicoId !== gravado.tecnicoId || novo.equipeId !== gravado.equipeId) return false;
  if (novo.tecnicoId) return !!(await prisma.tecnico.findFirst({ where: { id: novo.tecnicoId, empresaId, ativo: false }, select: { id: true } }));
  if (!novo.equipeId) return false;
  const eq = await lerEquipe(prisma, empresaId, novo.equipeId, null);
  return !!eq && (eq.status !== "ATIVA" || !eq.membros.some((m) => m.ativo));
}

/** `veiculoId`: o da equipe ou o padrão do técnico (lib/veiculos/sugerido-server); null = sem vínculo */
export type Composicao = {
  responsavel: string; outros: string[]; equipeId: string | null; veiculoId: string | null;
  /** Entrou a reserva do contrato: por que a equipe da preventiva não pôde */
  reservaPorque?: string;
};

/** Para o Histórico da OS: " Reserva do contrato: a equipe Norte está inativa." ("" = quem entrou foi a titular) */
export const fraseDaReserva = (c: { reservaPorque?: string }) => (c.reservaPorque ? ` Reserva do contrato: ${c.reservaPorque}.` : "");

/** Quem entra na OS que o cronograma vai gerar; `{ motivo }` quando ninguém pode (a OS nasce sem técnico) */
export async function composicaoParaGerar(db: Db, empresaId: string, e: ExecutorComReserva, tipoOsId: string): Promise<Composicao | { motivo: string }> {
  const titular = await composicaoDe(db, empresaId, e, tipoOsId);
  if ("responsavel" in titular || !e.reserva) return titular;
  const reserva = await composicaoDe(db, empresaId, e.reserva, tipoOsId);
  return "responsavel" in reserva ? { ...reserva, reservaPorque: titular.motivo } : { motivo: `${titular.motivo}; na reserva, ${reserva.motivo}` };
}

async function composicaoDe(db: Db, empresaId: string, e: Executor, tipoOsId: string): Promise<Composicao | { motivo: string }> {
  if (e.tecnicoId) {
    const t = await db.tecnico.findFirst({
      where: { id: e.tecnicoId, empresaId },
      select: { nome: true, ativo: true, competencias: { where: { id: tipoOsId }, select: { id: true } } },
    });
    if (!t || !t.ativo) return { motivo: `o técnico padrão ${t?.nome ?? ""} está inativo`.replace("  ", " ") };
    if (!t.competencias.length) return { motivo: `${t.nome} não tem competência neste tipo de OS` };
    return { responsavel: e.tecnicoId, outros: [], equipeId: null, veiculoId: await veiculoSugerido(db, empresaId, { responsavel: e.tecnicoId, equipeId: null }) };
  }
  if (e.equipeId) {
    const eq = await lerEquipe(db, empresaId, e.equipeId, tipoOsId);
    if (!eq || eq.status !== "ATIVA") return { motivo: `a equipe ${eq?.nome ?? ""} está inativa`.replace("  ", " ") };
    const c = composicaoDaEquipe({ liderId: eq.liderId, membros: membrosDe(eq, tipoOsId) });
    if (!c) return { motivo: `a equipe ${eq.nome} não tem colaboradores aptos neste tipo de OS` };
    return { ...c, equipeId: eq.id, veiculoId: await veiculoSugerido(db, empresaId, { responsavel: c.responsavel, equipeId: eq.id }) };
  }
  return { motivo: "sem executor" };
}

/** O que a OS recebe na criação da atividade (Prisma) */
export function dadosDaComposicao(c: Composicao) {
  return {
    tecnicoId: c.responsavel, equipeId: c.equipeId, veiculoId: c.veiculoId,
    ...(c.outros.length ? { tecnicosEquipe: { create: c.outros.map((tecnicoId) => ({ tecnicoId })) } } : {}),
  };
}

/**
 * O técnico ou a equipe PADRÃO do plano: ativo, da empresa e apto em cada tipo de OS dos itens que usam o padrão
 * (`pmocId` null: plano novo, ainda sem itens). Ausente no pedido = nada a conferir (fica o que estava).
 */
export async function validarExecutorDoPlano(
  empresaId: string, pmocId: string | null, d: { tecnicoPadraoId?: string | null; equipePadraoId?: string | null },
): Promise<void> {
  if (d.tecnicoPadraoId === undefined && d.equipePadraoId === undefined) return;
  const e = { tecnicoId: d.tecnicoPadraoId ?? null, equipeId: d.equipePadraoId ?? null };
  // Um campo só na tela ("Quem executa"): o erro do técnico e o da equipe caem nele
  const campos = { tecnico: "executorPadrao", equipe: "executorPadrao" };
  const gravado = pmocId && (e.tecnicoId || e.equipeId)
    ? await prisma.pmoc.findFirst({ where: { id: pmocId, empresaId }, select: { tecnicoPadraoId: true, equipePadraoId: true } }) : null;
  if (gravado && await executorMantidoInativo(empresaId, e, { tecnicoId: gravado.tecnicoPadraoId, equipeId: gravado.equipePadraoId })) return;
  await validarExecutor(empresaId, e, null, campos);
  if (!pmocId || (!e.tecnicoId && !e.equipeId)) return;
  const itens = await prisma.pmocCronograma.findMany({
    where: { pmocId, ativo: true, tecnicoId: null, equipeId: null }, select: { tipoOsId: true, tipoOs: { select: { nome: true } } },
  });
  const tipos = new Map(itens.map((i) => [i.tipoOsId, i.tipoOs.nome]));
  for (const [tipoOsId, nome] of tipos) {
    try { await validarExecutor(empresaId, e, tipoOsId, campos); } catch (erro) {
      if (erro instanceof ErroPmoc) throw new ErroPmoc(`${erro.message.replace(/\.$/, "")} (item “${nome}” do cronograma).`, erro.status, erro.campo);
      throw erro;
    }
  }
}
