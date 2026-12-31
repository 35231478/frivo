/** A Equipe da preventiva do contrato no servidor: a conferência ao salvar, o Histórico e a OS que já vem com ela. */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { rotuloEquipe } from "@/lib/atividade-equipe";
import { ErroPmoc } from "@/lib/pmoc-server";
import { executorMantidoInativo, validarExecutor } from "@/lib/pmoc-executor-server";
import { reservaDoContrato, type EquipeDoContrato, type Executor } from "@/lib/pmoc-executor";
import { ROTULO_EQUIPE_PREVENTIVA, ROTULO_EQUIPE_RESERVA, nomeDaEquipePreventiva, type EquipeDaOs, type EquipesDoContrato } from "@/lib/contratos/equipe-preventiva";

type Db = Prisma.TransactionClient | typeof prisma;

const NINGUEM: Executor = { tecnicoId: null, equipeId: null };
const titular = (c: EquipeDoContrato): Executor => ({ tecnicoId: c.tecnicoPreventivaId ?? null, equipeId: c.equipePreventivaId ?? null });
const reserva = (c: EquipeDoContrato): Executor => reservaDoContrato(c) ?? NINGUEM;
const igual = (a: Executor, b: Executor) => a.tecnicoId === b.tecnicoId && a.equipeId === b.equipeId;
const vazio = (e: Executor) => !e.tecnicoId && !e.equipeId;

/**
 * A equipe (ou o colaborador) da empresa, ativa e com alguém ativo. `gravado`: a que o contrato já tinha e foi inativada
 * depois não barra a edição. A competência não barra aqui, porque o contrato não tem um tipo de OS só: na hora de gerar,
 * a OS sem ninguém apto recebe a reserva ou nasce sem técnico, e o Histórico dela diz o motivo (lib/pmoc-executor-server).
 */
export async function erroEquipePreventiva(empresaId: string, d: EquipeDoContrato, gravado?: EquipeDoContrato): Promise<string | null> {
  if (d.equipePreventivaId === undefined && d.tecnicoPreventivaId === undefined) return null;
  return invalida(empresaId, titular(d), gravado && titular(gravado));
}
async function invalida(empresaId: string, e: Executor, gravado?: Executor): Promise<string | null> {
  if (gravado && await executorMantidoInativo(empresaId, e, gravado)) return null;
  try { await validarExecutor(empresaId, e, null, { tecnico: "equipe", equipe: "equipe" }); return null; }
  catch (erro) { if (erro instanceof ErroPmoc) return erro.message; throw erro; }
}

/** A titular e a reserva do pedido, com o campo do erro. A reserva pede uma titular, e é outra */
export async function erroDasEquipesDoContrato(empresaId: string, d: EquipeDoContrato, gravado?: EquipeDoContrato): Promise<{ campo: string; erro: string } | null> {
  const daTitular = await erroEquipePreventiva(empresaId, d, gravado);
  if (daTitular) return { campo: "equipePreventivaId", erro: daTitular };
  const mexeNaTitular = d.equipePreventivaId !== undefined || d.tecnicoPreventivaId !== undefined;
  const mexeNaReserva = d.equipeReservaId !== undefined || d.tecnicoReservaId !== undefined;
  if (!mexeNaTitular && !mexeNaReserva) return null;
  if (d.tecnicoReservaId && d.equipeReservaId) return { campo: "equipeReservaId", erro: "Escolha uma equipe ou um colaborador na reserva, não os dois." };
  const r = reserva(mexeNaReserva ? d : gravado ?? {});
  if (vazio(r)) return null;
  const t = titular(mexeNaTitular ? d : gravado ?? {});
  if (vazio(t)) return { campo: "equipeReservaId", erro: "Escolha a equipe da preventiva antes da reserva." };
  if (igual(t, r)) return { campo: "equipeReservaId", erro: "A reserva é a mesma equipe da preventiva. Escolha outra." };
  const erro = mexeNaReserva ? await invalida(empresaId, r, gravado && reserva(gravado)) : null;
  return erro ? { campo: "equipeReservaId", erro } : null;
}

/** "Equipe da preventiva: Equipe Norte → Equipe Sul; Equipe reserva: …", para o Histórico do contrato (null = não mudou) */
export async function trocaDaEquipePreventiva(db: Db, empresaId: string, antes: EquipeDoContrato, depois: EquipeDoContrato): Promise<string | null> {
  const mudancas = [[ROTULO_EQUIPE_PREVENTIVA, titular(antes), titular(depois)], [ROTULO_EQUIPE_RESERVA, reserva(antes), reserva(depois)]] as const;
  const mudou = mudancas.filter(([, a, b]) => !igual(a, b));
  if (!mudou.length) return null;
  const todos = mudou.flatMap(([, a, b]) => [a, b]);
  const ids = (l: (string | null)[]) => l.filter((x): x is string => !!x);
  const [equipes, tecnicos] = await Promise.all([
    db.equipe.findMany({ where: { empresaId, id: { in: ids(todos.map((e) => e.equipeId)) } }, select: { id: true, nome: true } }),
    db.tecnico.findMany({ where: { empresaId, id: { in: ids(todos.map((e) => e.tecnicoId)) } }, select: { id: true, nome: true } }),
  ]);
  const nome = (e: Executor) => nomeDaEquipePreventiva({ equipePreventiva: equipes.find((x) => x.id === e.equipeId), tecnicoPreventiva: tecnicos.find((x) => x.id === e.tecnicoId) }) ?? "—";
  return mudou.map(([rotulo, a, b]) => `${rotulo}: ${nome(a)} → ${nome(b)}`).join("; ");
}

/** Os tipos de OS que usam a equipe do contrato: a escolha da empresa; sem ela, os que estão num item ativo de cronograma */
export const TIPO_USA_EQUIPE_DO_CONTRATO = {
  OR: [{ usarEquipeContrato: true }, { usarEquipeContrato: null, pmocCronogramas: { some: { ativo: true } } }],
} satisfies Prisma.TipoOsWhereInput;

const EQUIPE = { select: { id: true, nome: true, status: true } } as const, TECNICO = { select: { id: true, nome: true, ativo: true } } as const;

/**
 * A equipe e a reserva do contrato para quem escala a OS. Nos `tipos`, a OS aberta à mão e a solicitação aceita já vêm com
 * a equipe; nos outros (corretiva) o seletor só mostra as duas. A pessoa pode trocar, e o contrato não muda.
 */
export async function equipesDoContrato(empresaId: string, contratoId: string): Promise<EquipesDoContrato> {
  const [c, tipos] = await Promise.all([
    prisma.contrato.findFirst({ where: { id: contratoId, empresaId }, select: { equipePreventiva: EQUIPE, tecnicoPreventiva: TECNICO, equipeReserva: EQUIPE, tecnicoReserva: TECNICO } }),
    prisma.tipoOs.findMany({ where: { empresaId, ...TIPO_USA_EQUIPE_DO_CONTRATO }, select: { id: true } }),
  ]);
  if (!c) return { equipe: null, reserva: null, tipos: [] };
  const de = (t: typeof c.tecnicoPreventiva, e: typeof c.equipePreventiva): EquipeDaOs | null =>
    (t ? { tipo: "tecnico", id: t.id, nome: t.nome, ativa: t.ativo } : e ? { tipo: "equipe", id: e.id, nome: rotuloEquipe(e.nome), ativa: e.status === "ATIVA" } : null);
  const equipe = de(c.tecnicoPreventiva, c.equipePreventiva);
  return { equipe, reserva: de(c.tecnicoReserva, c.equipeReserva), tipos: equipe ? tipos.map((t) => t.id) : [] };
}
