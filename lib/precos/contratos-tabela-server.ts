import { ignorarAcento } from "@/lib/busca-sem-acento";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { LIMITE_BUSCA_CONTRATOS, type ContratoDaTabela } from "@/lib/precos/contratos-tabela";

export type { ContratoDaTabela };

/**
 * Frente F (item 1): os contratos de uma tabela de preços, escolhidos na própria tabela (como os clientes). A tabela do
 * contrato vale nas OS e medições dele no lugar da tabela do cliente (lib/precos/tabela-vigente-server). Um contrato
 * numa tabela só (`Contrato.tabelaPrecoId`). Tudo filtrado pela empresa da sessão.
 */

const SELECT = {
  id: true, numero: true, status: true,
  cliente: { select: { nome: true, nomeFantasia: true } },
  tabelaPreco: { select: { id: true, nome: true } },
} as const;

type Linha = { id: string; numero: string; status: string; cliente: { nome: string; nomeFantasia: string | null }; tabelaPreco: { id: string; nome: string } | null };
const paraSaida = (c: Linha): ContratoDaTabela => ({
  id: c.id, numero: c.numero, ativo: c.status === "ATIVO", cliente: c.cliente.nomeFantasia || c.cliente.nome, tabelaAtual: c.tabelaPreco,
});

export async function contratosDaTabela(empresaId: string, tabelaId: string): Promise<ContratoDaTabela[] | null> {
  const tabela = await prisma.tabelaPreco.findFirst({ where: { id: tabelaId, empresaId }, select: { id: true } });
  if (!tabela) return null;
  const linhas = await prisma.contrato.findMany({ where: { empresaId, tabelaPrecoId: tabelaId }, select: SELECT, orderBy: { numero: "asc" } });
  return linhas.map(paraSaida);
}

/** Contratos ativos da empresa para adicionar, pelo número ou pelo nome do cliente */
export async function buscarContratosParaTabela(empresaId: string, q: string): Promise<ContratoDaTabela[]> {
  const termo = q.trim();
  const linhas = await prisma.contrato.findMany({
    where: await ignorarAcento<Prisma.ContratoWhereInput>("Contrato", empresaId, {
      empresaId, status: "ATIVO",
      ...(termo && {
        OR: [
          { numero: { contains: termo, mode: "insensitive" as const } },
          { cliente: { nome: { contains: termo, mode: "insensitive" as const } } },
          { cliente: { nomeFantasia: { contains: termo, mode: "insensitive" as const } } },
        ],
      }),
    }),
    select: SELECT, orderBy: { numero: "asc" }, take: LIMITE_BUSCA_CONTRATOS,
  });
  return linhas.map(paraSaida);
}

export type ResultadoVinculoContratos =
  | { ok: true; adicionados: number; removidos: number }
  | { ok: false; status: number; erro: string };

/**
 * Grava a lista completa de contratos da tabela: quem está na lista passa a usar esta tabela (saindo da que tinha),
 * quem estava e saiu volta à tabela do cliente. Tabela inativa não recebe contrato novo, mas pode perder os que tem.
 */
export async function gravarContratosDaTabela(empresaId: string, tabelaId: string, contratoIds: unknown, contratoIdsAntes?: unknown): Promise<ResultadoVinculoContratos> {
  if (!Array.isArray(contratoIds) || contratoIds.some((x) => typeof x !== "string")) return { ok: false, status: 400, erro: "Dados inválidos. Confira os campos e tente de novo." };
  const ids = [...new Set(contratoIds as string[])];
  // Como a lista estava ao abrir: quem outra pessoa ligou ou tirou enquanto isso fica como ela deixou
  const abertos = Array.isArray(contratoIdsAntes) ? new Set(contratoIdsAntes) : null;
  const tabela = await prisma.tabelaPreco.findFirst({ where: { id: tabelaId, empresaId }, select: { id: true, ativo: true } });
  if (!tabela) return { ok: false, status: 404, erro: "Tabela não encontrada. Atualize a página." };

  return prisma.$transaction(async (tx) => {
    const atuais = await tx.contrato.findMany({ where: { empresaId, tabelaPrecoId: tabelaId }, select: { id: true } });
    const jaLigados = new Set(atuais.map((c) => c.id));
    const novos = ids.filter((id) => !jaLigados.has(id) && !abertos?.has(id));
    const sair = atuais.map((c) => c.id).filter((id) => !ids.includes(id) && (!abertos || abertos.has(id)));

    if (novos.length) {
      if (!tabela.ativo) return { ok: false as const, status: 400, erro: "Tabela inativa: reative a tabela antes de ligar contratos novos." };
      const daEmpresa = await tx.contrato.count({ where: { empresaId, id: { in: novos } } });
      if (daEmpresa !== novos.length) return { ok: false as const, status: 400, erro: "Contrato não encontrado. Atualize a página." };
      await tx.contrato.updateMany({ where: { empresaId, id: { in: novos } }, data: { tabelaPrecoId: tabelaId } });
    }
    if (sair.length) await tx.contrato.updateMany({ where: { empresaId, tabelaPrecoId: tabelaId, id: { in: sair } }, data: { tabelaPrecoId: null } });
    return { ok: true as const, adicionados: novos.length, removidos: sair.length };
  });
}
