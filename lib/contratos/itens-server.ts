/**
 * Contratos (itens, 15/12) — o lado do banco dos itens do contrato: validar (serviços da empresa, contas) e gravar
 * os itens junto com os valores DERIVADOS (`valorMensal` = itens − desconto; `servicoId` = o serviço do 1º item).
 * A regra está em lib/contratos/itens.ts.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { validarRefsEmpresa } from "@/lib/ref-empresa";
import { descontoGravavel, problemaDosItens, servicoPrincipal, totaisDoContrato, type ItemContrato, type TipoDescontoContrato } from "@/lib/contratos/itens";

type Db = Prisma.TransactionClient | typeof prisma;

export type EntradaItens = {
  itens: ItemContrato[];
  descontoTipo?: TipoDescontoContrato | null;
  desconto?: number | null;
};

export class ErroItensContrato extends Error {
  constructor(public campo: string, msg: string) { super(msg); }
}

/**
 * Confere os itens e o desconto e devolve o que gravar no contrato. Serviço: da empresa; escolha nova tem de estar
 * ativa (o que o contrato já tinha, mesmo inativo, vale).
 */
export async function itensParaGravar(empresaId: string, e: EntradaItens, servicosAtuais: readonly (string | null)[] = []) {
  const desconto = { tipo: e.descontoTipo ?? null, valor: e.desconto ?? null };
  const problema = problemaDosItens(e.itens, desconto);
  if (problema) throw new ErroItensContrato(problema.campo, problema.erro);
  await validarRefsEmpresa("servico", e.itens.map((i) => i.servicoId), empresaId, "Serviço do item", { novoAtivo: true, manter: [...servicosAtuais] });
  const totais = totaisDoContrato(e.itens, desconto);
  return {
    itens: e.itens,
    contrato: {
      ...descontoGravavel(desconto),
      // Derivados (nunca digitados): o valor de cada cobrança e o serviço da nota
      valorMensal: totais.liquido > 0 ? totais.liquido : null,
      servicoId: servicoPrincipal(e.itens),
    },
  };
}

/** Os serviços que os itens do contrato já têm (o "manter" da validação) */
export async function servicosDosItens(db: Db, contratoId: string) {
  const l = await db.contratoItem.findMany({ where: { contratoId }, select: { servicoId: true } });
  return l.map((i) => i.servicoId);
}

/** Troca os itens do contrato pelos da tela (os itens não são referenciados por nada: trocar é seguro) */
export async function gravarItensDoContrato(db: Db, contratoId: string, itens: readonly ItemContrato[]) {
  await db.contratoItem.deleteMany({ where: { contratoId } });
  if (!itens.length) return;
  await db.contratoItem.createMany({
    data: itens.map((it, ordem) => ({
      contratoId, servicoId: it.servicoId, descricao: it.descricao.trim(), quantidade: it.quantidade, valorUnitario: it.valorUnitario, ordem,
    })),
  });
}

/** Os itens do contrato na ordem da tela */
export const itensDoContrato = (db: Db, contratoId: string) =>
  db.contratoItem.findMany({ where: { contratoId }, orderBy: [{ ordem: "asc" }, { criadoEm: "asc" }] });

/** O catálogo de serviços ativos da empresa para a lista de itens do contrato (mesmos campos da medição) */
export async function catalogoServicosDoContrato(empresaId: string) {
  const servicos = await prisma.servico.findMany({
    where: { empresaId, ativo: true },
    select: { id: true, codigo: true, nome: true, descricao: true, unidade: true, valorPadrao: true, tabelaExclusivaId: true },
    orderBy: { nome: "asc" },
  });
  return servicos.map((s) => ({ ...s, valorPadrao: s.valorPadrao != null ? Number(s.valorPadrao) : null }));
}
