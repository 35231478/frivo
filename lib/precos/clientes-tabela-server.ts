import { ignorarAcento } from "@/lib/busca-sem-acento";
import { prisma } from "@/lib/prisma";
import { variantesDocumento } from "@/lib/listagem";
import { LIMITE_BUSCA_CLIENTES, type ClienteDaTabela } from "@/lib/precos/clientes-tabela";

export type { ClienteDaTabela };

/**
 * Os clientes de uma tabela de preços, escolhidos na própria tabela (pedido do Edione, 07/12: o vínculo sai do
 * cadastro do cliente depois). Não muda o modelo: continua sendo `Cliente.tabelaPrecoId`, um cliente numa tabela só.
 * Tudo filtrado pela empresa da sessão.
 */

const SELECT = {
  id: true, nome: true, nomeFantasia: true, cpfCnpj: true, ativo: true,
  tabelaPreco: { select: { id: true, nome: true } },
} as const;

type Linha = { id: string; nome: string; nomeFantasia: string | null; cpfCnpj: string | null; ativo: boolean; tabelaPreco: { id: string; nome: string } | null };
const paraSaida = (c: Linha): ClienteDaTabela => ({
  id: c.id, nome: c.nome, nomeFantasia: c.nomeFantasia, cpfCnpj: c.cpfCnpj, ativo: c.ativo, tabelaAtual: c.tabelaPreco,
});


/** Os clientes ligados à tabela (ativos e inativos: o inativo continua ligado e não pode sumir ao salvar) */
export async function clientesDaTabela(empresaId: string, tabelaId: string): Promise<ClienteDaTabela[] | null> {
  const tabela = await prisma.tabelaPreco.findFirst({ where: { id: tabelaId, empresaId }, select: { id: true } });
  if (!tabela) return null;
  const linhas = await prisma.cliente.findMany({
    where: { empresaId, tabelaPrecoId: tabelaId }, select: SELECT, orderBy: [{ ativo: "desc" }, { nome: "asc" }],
  });
  return linhas.map(paraSaida);
}

/** Clientes ativos da empresa para adicionar, pelo nome, fantasia ou documento (dígitos) */
export async function buscarClientesParaTabela(empresaId: string, q: string): Promise<ClienteDaTabela[]> {
  const termo = q.trim();
  const linhas = await prisma.cliente.findMany({
    where: await ignorarAcento("Cliente", empresaId, {
      empresaId, ativo: true,
      ...(termo && {
        OR: [
          { nome: { contains: termo, mode: "insensitive" as const } },
          { nomeFantasia: { contains: termo, mode: "insensitive" as const } },
          // O documento pode estar gravado com ou sem pontuação
          ...[termo, ...variantesDocumento(termo)].map((d) => ({ cpfCnpj: { contains: d } })),
        ],
      }),
    }),
    select: SELECT, orderBy: { nome: "asc" }, take: LIMITE_BUSCA_CLIENTES,
  });
  return linhas.map(paraSaida);
}

export type ResultadoVinculo =
  | { ok: true; adicionados: number; removidos: number }
  | { ok: false; status: number; erro: string };

/**
 * Grava a lista completa de clientes da tabela: quem está na lista passa a usar esta tabela (saindo da que tinha),
 * quem estava ligado e saiu da lista fica sem tabela (volta ao catálogo padrão). Tabela inativa não recebe cliente
 * novo (a mesma regra do cadastro do cliente), mas pode perder os que tem.
 */
export async function gravarClientesDaTabela(empresaId: string, tabelaId: string, clienteIds: unknown, clienteIdsAntes?: unknown): Promise<ResultadoVinculo> {
  if (!Array.isArray(clienteIds) || clienteIds.some((x) => typeof x !== "string")) return { ok: false, status: 400, erro: "Dados inválidos. Confira os campos e tente de novo." };
  const ids = [...new Set(clienteIds as string[])];
  // Como a lista estava ao abrir: quem outra pessoa ligou ou tirou enquanto isso fica como ela deixou
  const abertos = Array.isArray(clienteIdsAntes) ? new Set(clienteIdsAntes) : null;
  const tabela = await prisma.tabelaPreco.findFirst({ where: { id: tabelaId, empresaId }, select: { id: true, ativo: true } });
  if (!tabela) return { ok: false, status: 404, erro: "Tabela não encontrada. Atualize a página." };

  return prisma.$transaction(async (tx) => {
    const atuais = await tx.cliente.findMany({ where: { empresaId, tabelaPrecoId: tabelaId }, select: { id: true } });
    const jaLigados = new Set(atuais.map((c) => c.id));
    const novos = ids.filter((id) => !jaLigados.has(id) && !abertos?.has(id));
    const sair = atuais.map((c) => c.id).filter((id) => !ids.includes(id) && (!abertos || abertos.has(id)));

    if (novos.length) {
      if (!tabela.ativo) return { ok: false as const, status: 400, erro: "Tabela inativa: reative a tabela antes de ligar clientes novos." };
      const daEmpresa = await tx.cliente.count({ where: { empresaId, id: { in: novos } } });
      if (daEmpresa !== novos.length) return { ok: false as const, status: 400, erro: "Cliente não encontrado. Atualize a página." };
      await tx.cliente.updateMany({ where: { empresaId, id: { in: novos } }, data: { tabelaPrecoId: tabelaId } });
    }
    if (sair.length) await tx.cliente.updateMany({ where: { empresaId, tabelaPrecoId: tabelaId, id: { in: sair } }, data: { tabelaPrecoId: null } });
    return { ok: true as const, adicionados: novos.length, removidos: sair.length };
  });
}
