/** A Equipe da preventiva do contrato no servidor: a conferência ao salvar, o Histórico e a OS que já vem com ela. */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ErroPmoc } from "@/lib/pmoc-server";
import { executorMantidoInativo, validarExecutor } from "@/lib/pmoc-executor-server";
import type { EquipeDoContrato } from "@/lib/pmoc-executor";
import { ROTULO_EQUIPE_PREVENTIVA, nomeDaEquipePreventiva, type EquipeDaOs } from "@/lib/contratos/equipe-preventiva";

type Db = Prisma.TransactionClient | typeof prisma;

const quem = (c: EquipeDoContrato) => ({ tecnicoId: c.tecnicoPreventivaId ?? null, equipeId: c.equipePreventivaId ?? null });

/**
 * A equipe (ou o colaborador) da empresa, ativa e com alguém ativo. `gravado`: a que o contrato já tinha e foi inativada
 * depois não barra a edição. A competência não barra aqui, porque o contrato não tem um tipo de OS só: na hora de gerar,
 * a OS sem ninguém apto nasce sem técnico e o Histórico dela diz o motivo (lib/pmoc-executor-server).
 */
export async function erroEquipePreventiva(empresaId: string, d: EquipeDoContrato, gravado?: EquipeDoContrato): Promise<string | null> {
  if (d.equipePreventivaId === undefined && d.tecnicoPreventivaId === undefined) return null;
  const e = quem({ equipePreventivaId: d.equipePreventivaId ?? null, tecnicoPreventivaId: d.tecnicoPreventivaId ?? null });
  if (gravado && await executorMantidoInativo(empresaId, e, quem(gravado))) return null;
  try { await validarExecutor(empresaId, e, null, { tecnico: "equipePreventivaId", equipe: "equipePreventivaId" }); return null; }
  catch (erro) { if (erro instanceof ErroPmoc) return erro.message; throw erro; }
}

/** "Equipe da preventiva: Equipe Norte → Equipe Sul", para o Histórico do contrato (null = não mudou) */
export async function trocaDaEquipePreventiva(db: Db, empresaId: string, antes: EquipeDoContrato, depois: EquipeDoContrato): Promise<string | null> {
  const a = quem(antes), b = quem(depois);
  if (a.equipeId === b.equipeId && a.tecnicoId === b.tecnicoId) return null;
  const ids = (l: (string | null)[]) => l.filter((x): x is string => !!x);
  const [equipes, tecnicos] = await Promise.all([
    db.equipe.findMany({ where: { empresaId, id: { in: ids([a.equipeId, b.equipeId]) } }, select: { id: true, nome: true } }),
    db.tecnico.findMany({ where: { empresaId, id: { in: ids([a.tecnicoId, b.tecnicoId]) } }, select: { id: true, nome: true } }),
  ]);
  const nome = (e: typeof a) => nomeDaEquipePreventiva({ equipePreventiva: equipes.find((x) => x.id === e.equipeId), tecnicoPreventiva: tecnicos.find((x) => x.id === e.tecnicoId) }) ?? "—";
  return `${ROTULO_EQUIPE_PREVENTIVA}: ${nome(a)} → ${nome(b)}`;
}

/** Os tipos de OS que usam a equipe do contrato: a escolha da empresa; sem ela, os que estão num item ativo de cronograma */
export const TIPO_USA_EQUIPE_DO_CONTRATO = {
  OR: [{ usarEquipeContrato: true }, { usarEquipeContrato: null, pmocCronogramas: { some: { ativo: true } } }],
} satisfies Prisma.TipoOsWhereInput;

/**
 * Quem já vem na OS aberta à mão e no aceite da solicitação: a equipe do contrato, se o tipo de OS a usa. A pessoa pode
 * trocar. null = o tipo não usa (a corretiva fica livre), o contrato não tem, ou a equipe foi inativada.
 */
export async function equipeDaOs(empresaId: string, contratoId: string, tipoOsId: string): Promise<EquipeDaOs | null> {
  const [tipo, c] = await Promise.all([
    prisma.tipoOs.findFirst({ where: { id: tipoOsId, empresaId, ...TIPO_USA_EQUIPE_DO_CONTRATO }, select: { id: true } }),
    prisma.contrato.findFirst({
      where: { id: contratoId, empresaId },
      select: { equipePreventiva: { select: { id: true, nome: true, status: true } }, tecnicoPreventiva: { select: { id: true, nome: true, ativo: true } } },
    }),
  ]);
  if (!tipo || !c) return null;
  if (c.tecnicoPreventiva) return c.tecnicoPreventiva.ativo ? { tipo: "tecnico", id: c.tecnicoPreventiva.id, nome: c.tecnicoPreventiva.nome } : null;
  if (c.equipePreventiva?.status !== "ATIVA") return null;
  return { tipo: "equipe", id: c.equipePreventiva.id, nome: nomeDaEquipePreventiva(c)! };
}
