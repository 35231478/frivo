/**
 * NF-e de produto (PR5): a aba "NF-e" da central de notas (Financeiro › Notas fiscais). Lista filtrada e paginada no
 * banco, os cartões (pendentes, em transmissão, emitidas, com falha, canceladas) e, por nota, o motivo da falha com
 * o atalho para corrigir. Empresa SEMPRE a da sessão (quem chama passa). Nenhum endereço do PlugNotas sai daqui: o
 * PDF e o XML são baixados pelo nosso servidor.
 */
import { prisma } from "@/lib/prisma";
import { janela, lerPaginacao, paginaValida, um, type ParamsUrl } from "@/lib/listagem";
import { lerPeriodo } from "@/lib/periodo";
import { wherePeriodo } from "@/lib/nfse/central";
import { LABEL_STATUS_NFE, type StatusNfe } from "@/lib/nfe/nota-nfe";
import { atalhoDoMotivo } from "@/lib/nfe/arquivos-nfe";

export const GRUPOS_NFE = {
  transmissao: { rotulo: "Em transmissão", status: ["ENVIANDO", "PROCESSANDO"] },
  emitidas: { rotulo: "Emitidas", status: ["CONCLUIDO"] },
  falha: { rotulo: "Com falha", status: ["REJEITADO", "DENEGADO"] },
  canceladas: { rotulo: "Canceladas", status: ["CANCELADO"] },
} as const satisfies Record<string, { rotulo: string; status: readonly StatusNfe[] }>;
export type GrupoNfe = keyof typeof GRUPOS_NFE;
const ehGrupo = (v: string): v is GrupoNfe => Object.prototype.hasOwnProperty.call(GRUPOS_NFE, v);

export function lerFiltrosNfe(sp: ParamsUrl, agora = new Date()) {
  const situacao = um(sp.situacao);
  return {
    periodo: lerPeriodo(sp, agora, { permitirTodos: true }),
    q: um(sp.q).trim().slice(0, 100),
    situacao: situacao === "pendentes" ? ("pendentes" as const) : ehGrupo(situacao) ? situacao : null,
    ...lerPaginacao(sp),
  };
}
type Filtros = ReturnType<typeof lerFiltrosNfe>;

/** Busca: número, destinatário (nome ou CPF/CNPJ), código do orçamento ou nº da receita */
function whereBusca(q: string) {
  if (!q) return {};
  const digitos = q.replace(/\D/g, "");
  const ou: object[] = [
    { destNome: { contains: q, mode: "insensitive" } },
    { orcamento: { codigo: { contains: q, mode: "insensitive" } } },
    { contaReceber: { numero: { contains: q, mode: "insensitive" } } },
  ];
  if (digitos.length >= 3) ou.push({ destCpfCnpj: { contains: digitos } });
  if (/^\d{1,9}$/.test(q)) ou.push({ numero: Number(q) });
  return { OR: ou };
}

/** Orçamentos aprovados com produtos e sem NF-e viva (a que ocupa a origem): o cartão "Pendentes" */
const wherePendentes = (empresaId: string, q: string) => ({
  empresaId, status: "APROVADO" as const, produtos: { some: {} },
  notasProduto: { none: { status: { in: ["ENVIANDO", "PROCESSANDO", "CONCLUIDO"] } } },
  ...(q ? { OR: [{ codigo: { contains: q, mode: "insensitive" as const } }, { nome: { contains: q, mode: "insensitive" as const } }, { cliente: { nome: { contains: q, mode: "insensitive" as const } } }] } : {}),
});

const SELECT_LINHA = {
  id: true, status: true, serie: true, numero: true, chave: true, autorizadaEm: true, criadoEm: true, destNome: true, destCpfCnpj: true,
  valorTotal: true, motivo: true, origem: true, clienteId: true, orcamentoId: true, contaReceberId: true, plugnotasId: true, ambiente: true,
  cancelamentoStatus: true, cancelamentoMotivo: true, canceladaEm: true, cancelamentoJustificativa: true,
  orcamento: { select: { codigo: true } }, contaReceber: { select: { numero: true } },
  correcoes: { select: { sequencia: true, status: true }, orderBy: { sequencia: "desc" as const }, take: 1 },
} as const;

type LinhaBanco = Awaited<ReturnType<typeof buscarLinhas>>[number];
const buscarLinhas = (ids: string[]) => prisma.notaFiscalProduto.findMany({ where: { id: { in: ids } }, select: SELECT_LINHA });

/** De onde a nota saiu e o link para lá (onde dá para corrigir e enviar de novo) */
function origemDaNota(n: Pick<LinhaBanco, "orcamentoId" | "contaReceberId" | "orcamento" | "contaReceber">) {
  if (n.orcamentoId) return { rotulo: n.orcamento?.codigo ?? "Orçamento", link: `/orcamentos/${n.orcamentoId}?aba=cobranca` };
  if (n.contaReceberId) return { rotulo: n.contaReceber?.numero ?? "Receita", link: `/financeiro/contas-receber?conta=${n.contaReceberId}` };
  return null;
}

function paraTela(n: LinhaBanco) {
  const origem = origemDaNota(n);
  const falhou = n.status === "REJEITADO" || n.status === "DENEGADO";
  return {
    id: n.id, status: n.status as StatusNfe, statusLabel: LABEL_STATUS_NFE[n.status as StatusNfe] ?? n.status,
    serie: n.serie, numero: n.numero, chave: n.chave, autorizadaEm: n.autorizadaEm?.toISOString() ?? null, criadoEm: n.criadoEm.toISOString(),
    destNome: n.destNome, destCpfCnpj: n.destCpfCnpj, valorTotal: Number(n.valorTotal), ambiente: n.ambiente,
    motivo: n.motivo, origem,
    /** A falha com o atalho para corrigir: o cadastro que o motivo aponta; senão, a origem (onde envia de novo) */
    atalho: falhou ? atalhoDoMotivo(n.motivo, origem, n.clienteId) : null,
    cancelamentoStatus: n.cancelamentoStatus, cancelamentoMotivo: n.cancelamentoMotivo, canceladaEm: n.canceladaEm?.toISOString() ?? null,
    cancelamentoJustificativa: n.cancelamentoJustificativa,
    ultimaCorrecao: n.correcoes.length ? n.correcoes[0] : null,
    temArquivos: !!n.plugnotasId && (n.status === "CONCLUIDO" || n.status === "CANCELADO"),
  };
}
export type NfeLinha = ReturnType<typeof paraTela>;

const whereNotas = (empresaId: string, f: Pick<Filtros, "periodo" | "q" | "situacao">) => ({
  empresaId,
  AND: [wherePeriodo(f.periodo), whereBusca(f.q), f.situacao && f.situacao !== "pendentes" ? { status: { in: [...GRUPOS_NFE[f.situacao].status] } } : {}],
});

export interface CartaoNfe { q: number; v: number }
async function cartoes(empresaId: string, f: Filtros): Promise<Record<GrupoNfe | "pendentes", CartaoNfe>> {
  const grupos = await prisma.notaFiscalProduto.groupBy({
    by: ["status"], where: { empresaId, AND: [wherePeriodo(f.periodo)] }, _count: { _all: true }, _sum: { valorTotal: true },
  });
  const de = (status: readonly string[]): CartaoNfe => grupos
    .filter((g) => status.includes(g.status))
    .reduce((a, g) => ({ q: a.q + g._count._all, v: a.v + Number(g._sum.valorTotal ?? 0) }), { q: 0, v: 0 });
  const pend = await prisma.orcamento.aggregate({ where: wherePendentes(empresaId, ""), _count: { _all: true }, _sum: { totalProdutos: true } });
  return {
    pendentes: { q: pend._count._all, v: Number(pend._sum.totalProdutos ?? 0) },
    transmissao: de(GRUPOS_NFE.transmissao.status), emitidas: de(GRUPOS_NFE.emitidas.status),
    falha: de(GRUPOS_NFE.falha.status), canceladas: de(GRUPOS_NFE.canceladas.status),
  };
}

/**
 * NF-e de produto (PR6): produtos dos orçamentos pendentes que ainda estão sem NCM (sem ele o item não sai na nota).
 * Só os da fila de emissão: material de consumo que nunca é vendido não entra no aviso.
 */
export const produtosSemNcmPendentes = (empresaId: string) => prisma.produto.count({
  where: { empresaId, ncm: null, orcamentoItens: { some: { orcamento: wherePendentes(empresaId, "") } } },
});

/** A aba NF-e inteira: cartões, lista da página (notas ou, no cartão Pendentes, os orçamentos sem nota) e os filtros */
export async function carregarCentralNfe(empresaId: string, sp: ParamsUrl, agora = new Date()) {
  const f = lerFiltrosNfe(sp, agora);
  const [resumo, semNcm] = await Promise.all([cartoes(empresaId, f), produtosSemNcmPendentes(empresaId)]);
  const filtros = { q: f.q, situacao: f.situacao ?? "", periodo: { tipo: f.periodo.tipo, mes: f.periodo.mes, de: f.periodo.de, ate: f.periodo.ate, rotulo: f.periodo.rotulo } };

  if (f.situacao === "pendentes") {
    const where = wherePendentes(empresaId, f.q);
    const total = await prisma.orcamento.count({ where });
    const pagina = paginaValida(f.pagina, f.porPagina, total);
    const { skip, take } = janela(pagina, f.porPagina);
    const orcs = await prisma.orcamento.findMany({
      where, orderBy: [{ atualizadoEm: "desc" }, { id: "desc" }], skip, take,
      select: { id: true, codigo: true, nome: true, totalProdutos: true, atualizadoEm: true, cliente: { select: { nome: true } } },
    });
    const pendentes = orcs.map((o) => ({
      id: o.id, codigo: o.codigo, nome: o.nome, cliente: o.cliente.nome, valorProdutos: Number(o.totalProdutos),
      atualizadoEm: o.atualizadoEm.toISOString(), link: `/orcamentos/${o.id}?aba=cobranca`,
    }));
    return { notas: [] as NfeLinha[], pendentes, total, pagina, porPagina: f.porPagina, resumo, filtros, semNcm };
  }

  const where = whereNotas(empresaId, f);
  // Ordem pela data da nota (autorização, senão envio), mais recente primeiro: só ids e datas, depois a página
  const chaves = await prisma.notaFiscalProduto.findMany({ where, select: { id: true, autorizadaEm: true, criadoEm: true } });
  const ordem = chaves
    .map((n) => ({ id: n.id, t: (n.autorizadaEm ?? n.criadoEm).getTime() }))
    .sort((a, b) => b.t - a.t || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0))
    .map((n) => n.id);
  const total = ordem.length;
  const pagina = paginaValida(f.pagina, f.porPagina, total);
  const { skip, take } = janela(pagina, f.porPagina);
  const daPagina = ordem.slice(skip, skip + take);
  const porId = new Map((daPagina.length ? await buscarLinhas(daPagina) : []).map((n) => [n.id, n]));
  const notas = daPagina.map((id) => porId.get(id)).filter((n): n is LinhaBanco => !!n).map(paraTela);
  return { notas, pendentes: [] as { id: string; codigo: string; nome: string; cliente: string; valorProdutos: number; atualizadoEm: string; link: string }[], total, pagina, porPagina: f.porPagina, resumo, filtros, semNcm };
}
export type DadosCentralNfe = Awaited<ReturnType<typeof carregarCentralNfe>>;
