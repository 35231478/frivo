/**
 * Os locais com plano fora do contrato (servidor): a leitura da ficha, de Pendências e do aviso ao publicar, e o
 * "Incluir os locais". A regra está em lib/contratos/locais. Nada é incluído sozinho: só pelo botão, com registro no
 * Histórico. Sempre preso à empresa de quem pede.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { hojeISO } from "@/lib/pmoc";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { contratoCobre, locaisForaPorContrato, textoDosLocais, type ContratoComLocaisFora } from "@/lib/contratos/locais";

type Db = typeof prisma | Prisma.TransactionClient;
const COBRE = { status: { notIn: ["ENCERRADO", "CANCELADO"] } } satisfies Prisma.ContratoWhereInput;

/** Os planos ativos e em dia: rascunho ou publicado, com a validade de hoje em diante */
export const planoEmDia = (agora = new Date()) => ({ ativo: true, dataExpiracao: { gte: new Date(`${hojeISO(agora)}T00:00:00.000Z`) } }) satisfies Prisma.PmocWhereInput;

/** Por contrato, os locais com plano fora dele. `clienteId`: só os contratos de um cliente */
export async function locaisFora(empresaId: string, o: { clienteId?: string; comPausado?: boolean; agora?: Date; db?: Db } = {}): Promise<ContratoComLocaisFora[]> {
  const db = o.db ?? prisma, doCliente = o.clienteId ? { clienteId: o.clienteId } : {};
  const planos = await db.pmoc.findMany({
    where: { empresaId, ...doCliente, ...planoEmDia(o.agora), cliente: { contratos: { some: COBRE } } },
    orderBy: [{ nome: "asc" }, { id: "asc" }], select: { id: true, nome: true, clienteId: true, unidadeId: true, contratoId: true },
  });
  if (!planos.length) return [];
  const contratos = await db.contrato.findMany({
    where: { empresaId, clienteId: { in: [...new Set(planos.map((p) => p.clienteId))] }, ...COBRE },
    select: { id: true, numero: true, clienteId: true, status: true, tipo: true, unidades: { select: { unidadeId: true } }, cliente: { select: { nome: true, nomeFantasia: true } } },
  });
  const fora = locaisForaPorContrato(contratos.map((c) => ({ ...c, locais: c.unidades.map((u) => u.unidadeId) })), planos, o);
  if (!fora.size) return [];
  const unidades = await db.unidade.findMany({ where: { empresaId, ativo: true, id: { in: [...fora.values()].flatMap((l) => l.map((x) => x.unidadeId)) } }, select: { id: true, nome: true, clienteId: true } });
  return contratos.flatMap((c) => {
    const ids = new Set(fora.get(c.id)?.map((x) => x.unidadeId));
    const locais = unidades.filter((x) => ids.has(x.id) && x.clienteId === c.clienteId).map(({ id, nome }) => ({ id, nome })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { numeric: true }));
    return locais.length ? [{ contratoId: c.id, numero: c.numero, cliente: nomeExibido(c.cliente), locais }] : [];
  }).sort((a, b) => a.cliente.localeCompare(b.cliente, "pt-BR") || a.numero.localeCompare(b.numero, "pt-BR", { numeric: true }));
}

/** Pendências: o que entra em `foraDoNumero` (um contrato só: ele) */
export type ContagemLocaisFora = { locaisForaDoContrato?: number; localForaContratoId?: string | null };
export async function contarLocaisFora(empresaId: string, agora = new Date()): Promise<ContagemLocaisFora> {
  const cs = await locaisFora(empresaId, { agora });
  return cs.length ? { locaisForaDoContrato: cs.reduce((s, c) => s + c.locais.length, 0), localForaContratoId: cs.length === 1 ? cs[0].contratoId : null } : {};
}

/** O aviso ao publicar: o local deste plano está fora do contrato? O plano já foi publicado: a falha daqui não derruba a resposta */
export async function localForaDoPlano(empresaId: string, p: { clienteId: string; unidadeId: string; contratoId: string | null }): Promise<ContratoComLocaisFora[]> {
  const cs = await locaisFora(empresaId, { clienteId: p.clienteId, comPausado: true }).catch((e) => { console.error("[pmoc] local fora do contrato", e); return [] as ContratoComLocaisFora[]; });
  return cs.filter((c) => !p.contratoId || c.contratoId === p.contratoId)
    .flatMap((c) => { const locais = c.locais.filter((l) => l.id === p.unidadeId); return locais.length ? [{ ...c, locais }] : []; });
}

export class ErroLocais extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

/** O Histórico guarda até 500 letras: vão os nomes que couberem, e "e mais N" */
function motivoDaInclusao(nomes: string[]): string {
  let n = nomes.length;
  while (n > 1 && textoDosLocais([], nomes, n).length > 500) n--;
  return textoDosLocais([], nomes, n).slice(0, 500);
}

/**
 * Inclui no contrato os locais pedidos que têm plano fora dele, e registra no Histórico. O que já está no contrato, ou
 * não tem plano ativo, fica de fora: repetir o clique não muda nada. Os locais, os itens e o valor de antes ficam.
 */
export async function incluirLocais(empresaId: string, usuarioId: string, contratoId: string, unidadeIds: string[], agora = new Date()): Promise<string[]> {
  return prisma.$transaction(async (tx) => {
    // Os locais antes do contrato, na mesma ordem de Juntar locais em dobro: os dois ao mesmo tempo esperam, sem se travar
    await tx.$queryRaw`SELECT id FROM unidades WHERE id IN (${Prisma.join(unidadeIds)}) AND empresa_id = ${empresaId} ORDER BY id FOR SHARE`;
    await tx.$queryRaw`SELECT id FROM contratos WHERE id = ${contratoId} AND empresa_id = ${empresaId} FOR UPDATE`;
    const c = await tx.contrato.findFirst({ where: { id: contratoId, empresaId }, select: { clienteId: true, status: true } });
    if (!c) throw new ErroLocais("Contrato não encontrado. Atualize a página.", 404);
    if (!contratoCobre(c.status)) throw new ErroLocais("O contrato está encerrado. Atualize a página.", 409);
    const fora = (await locaisFora(empresaId, { clienteId: c.clienteId, comPausado: true, agora, db: tx })).find((x) => x.contratoId === contratoId);
    const entram = fora?.locais.filter((l) => unidadeIds.includes(l.id)) ?? [];
    if (!entram.length) return [];
    await tx.contratoUnidade.createMany({ data: entram.map((l) => ({ contratoId, unidadeId: l.id })), skipDuplicates: true });
    await tx.contratoHistoricoStatus.create({
      data: { empresaId, contratoId, statusAnterior: c.status, statusNovo: c.status, motivo: motivoDaInclusao(entram.map((l) => l.nome)), usuarioId },
    });
    return entram.map((l) => l.nome);
  });
}
