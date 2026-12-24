/**
 * NF-e de produto (PR5): a aba "NF-e" da central de notas (Financeiro › Notas fiscais). Lista filtrada e paginada no
 * banco, os cartões e, por nota, o motivo da falha com
 * o atalho para corrigir. Empresa SEMPRE a da sessão (quem chama passa). Nenhum endereço do PlugNotas sai daqui: o
 * PDF e o XML são baixados pelo nosso servidor.
 *
 * PR7 (conferida com a referência de mercado): cartões Canceladas, Pendentes (em transmissão e com falha), Emitidas e
 * Total do período (todas as notas do período, canceladas inclusive); os orçamentos aprovados sem NF-e saem do cartão
 * e viram a lista "Em aberto" (Nova › Venda); os 3 passos da configuração; a planilha da lista filtrada.
 */
import { ignorarAcento } from "@/lib/busca-sem-acento";
import { prisma } from "@/lib/prisma";
import { ehAvulsa } from "@/lib/nfe/avulsa-nfe";
import { avulsaDaEmpresa } from "@/lib/nfe/avulsa-liberada-server";
import { janela, lerPaginacao, paginaValida, um, type ParamsUrl } from "@/lib/listagem";
import { lerPeriodo, periodoTela } from "@/lib/periodo";
import { wherePeriodo } from "@/lib/nfse/central";
import { LABEL_STATUS_NFE, rotuloSerieNf, type StatusNfe, LINK_NFE_PRODUTO } from "@/lib/nfe/nota-nfe";
import { atalhoDoMotivo } from "@/lib/nfe/arquivos-nfe";
import { passosConfigNfe } from "@/lib/nfe/passos-config-nfe";
import { AMBIENTE_NFE_LIBERADO } from "@/lib/nfe/serie-nfe";

export const GRUPOS_NFE = {
  pendentes: { rotulo: "Pendentes", status: ["ENVIANDO", "PROCESSANDO", "REJEITADO", "DENEGADO"] },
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
    situacao: situacao === "aberto" ? ("aberto" as const) : ehGrupo(situacao) ? situacao : null,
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

/** Orçamentos aprovados com produtos e sem NF-e viva (a que ocupa a origem): a lista "Em aberto" (Nova › Venda) */
const whereEmAberto = (empresaId: string, q: string) => ({
  empresaId, status: "APROVADO" as const, produtos: { some: {} },
  notasProduto: { none: { status: { in: ["ENVIANDO", "PROCESSANDO", "CONCLUIDO"] } } },
  ...(q ? { OR: [{ codigo: { contains: q, mode: "insensitive" as const } }, { nome: { contains: q, mode: "insensitive" as const } }, { cliente: { nome: { contains: q, mode: "insensitive" as const } } }] } : {}),
});

const SELECT_LINHA = {
  id: true, status: true, serie: true, numero: true, chave: true, autorizadaEm: true, criadoEm: true, destNome: true, destCpfCnpj: true,
  valorTotal: true, motivo: true, origem: true, clienteId: true, fornecedorId: true, orcamentoId: true, contaReceberId: true, plugnotasId: true, ambiente: true,
  cancelamentoStatus: true, cancelamentoMotivo: true, canceladaEm: true, cancelamentoJustificativa: true,
  naturezaNome: true, protocolo: true, tentativa: true, entrada: true, finalidade: true,
  // A devolução cita a nota devolvida; a nota mostra as devoluções dela que valem
  notaReferenciada: { select: { serie: true, numero: true } },
  devolucoes: { where: { status: { in: ["ENVIANDO", "PROCESSANDO", "CONCLUIDO"] as string[] } }, select: { serie: true, numero: true }, orderBy: { criadoEm: "asc" as const } },
  // O que aconteceu com a venda no "cancelar a nota e a venda"
  cancelamentoEfeitos: true, cancelamentoEfeitosEm: true,
  eventos: { where: { tipo: "VENDA" }, select: { status: true, mensagem: true }, orderBy: { criadoEm: "desc" as const }, take: 1 },
  orcamento: { select: { codigo: true } }, contaReceber: { select: { numero: true } },
  // Todas (no máximo 20 por nota): a carta nova começa com o texto da última registrada
  correcoes: { select: { id: true, sequencia: true, correcao: true, status: true, motivo: true, criadoEm: true }, orderBy: { sequencia: "desc" as const } },
} as const;

type LinhaBanco = Awaited<ReturnType<typeof buscarLinhas>>[number];
const buscarLinhas = (ids: string[]) => prisma.notaFiscalProduto.findMany({ where: { id: { in: ids } }, select: SELECT_LINHA });

/** De onde a nota saiu e o link para lá (onde dá para corrigir e enviar de novo) */
function origemDaNota(n: Pick<LinhaBanco, "orcamentoId" | "contaReceberId" | "orcamento" | "contaReceber">) {
  if (n.orcamentoId) return { rotulo: n.orcamento?.codigo ?? "Orçamento", link: `/orcamentos/${n.orcamentoId}?aba=cobranca` };
  if (n.contaReceberId) return { rotulo: n.contaReceber?.numero ?? "Receita", link: `/financeiro/contas-receber?conta=${n.contaReceberId}` };
  return null;
}

/** A avulsa não usa as regras fiscais: o CFOP e os tributos se corrigem nela mesma ("Corrigir e enviar de novo") */
function atalhoDaLinha(n: LinhaBanco, origem: ReturnType<typeof origemDaNota>) {
  const a = atalhoDoMotivo(n.motivo, origem, n.clienteId, n.fornecedorId);
  return ehAvulsa(n.origem) && a?.link === LINK_NFE_PRODUTO ? null : a;
}

function paraTela(n: LinhaBanco) {
  const origem = origemDaNota(n);
  const falhou = n.status === "REJEITADO" || n.status === "DENEGADO";
  return {
    id: n.id, status: n.status as StatusNfe, statusLabel: LABEL_STATUS_NFE[n.status as StatusNfe] ?? n.status,
    serie: n.serie, numero: n.numero, chave: n.chave, autorizadaEm: n.autorizadaEm?.toISOString() ?? null, criadoEm: n.criadoEm.toISOString(),
    destNome: n.destNome, destCpfCnpj: n.destCpfCnpj, valorTotal: Number(n.valorTotal), ambiente: n.ambiente,
    motivo: n.motivo, origem, origemTipo: n.origem,
    /** A devolução de venda e a compra avulsa são de entrada; o resto do que o Frivo emite é de saída */
    tipo: n.entrada ? "Entrada" as const : "Saída" as const, entrada: n.entrada, finalidade: n.finalidade,
    /** "001 - 12": a nota que esta devolve, e as devoluções desta */
    devolve: n.notaReferenciada ? rotuloSerieNf(n.notaReferenciada.serie, n.notaReferenciada.numero) : null,
    devolucoes: n.devolucoes.map((d) => rotuloSerieNf(d.serie, d.numero)),
    /** Nota cancelada e venda não: o porquê; `vendaPendente` = ainda falta aplicar (a próxima consulta aplica) */
    vendaMantida: n.eventos[0]?.status === "MANTIDA" ? n.eventos[0].mensagem : null,
    vendaPendente: n.status === "CANCELADO" && n.cancelamentoEfeitos.length > 0 && !n.cancelamentoEfeitosEm,
    naturezaNome: n.naturezaNome, protocolo: n.protocolo, tentativa: n.tentativa,
    /** A falha com o atalho para corrigir: o cadastro que o motivo aponta; senão, a origem (onde envia de novo) */
    atalho: falhou ? atalhoDaLinha(n, origem) : null,
    cancelamentoStatus: n.cancelamentoStatus, cancelamentoMotivo: n.cancelamentoMotivo, canceladaEm: n.canceladaEm?.toISOString() ?? null,
    cancelamentoJustificativa: n.cancelamentoJustificativa,
    ultimaCorrecao: n.correcoes.length ? { sequencia: n.correcoes[0].sequencia, status: n.correcoes[0].status } : null,
    correcoes: n.correcoes.map((c) => ({ id: c.id, sequencia: c.sequencia, correcao: c.correcao, status: c.status, motivo: c.motivo, criadoEm: c.criadoEm.toISOString() })),
    temArquivos: !!n.plugnotasId && (n.status === "CONCLUIDO" || n.status === "CANCELADO"),
  };
}
export type NfeLinha = ReturnType<typeof paraTela>;

const whereNotas = (empresaId: string, f: Pick<Filtros, "periodo" | "q" | "situacao">) => ({
  empresaId,
  AND: [wherePeriodo(f.periodo), whereBusca(f.q), f.situacao && f.situacao !== "aberto" ? { status: { in: [...GRUPOS_NFE[f.situacao].status] } } : {}],
});

export interface CartaoNfe { q: number; v: number }
async function cartoes(empresaId: string, f: Filtros): Promise<Record<GrupoNfe | "aberto" | "total", CartaoNfe>> {
  const grupos = await prisma.notaFiscalProduto.groupBy({
    by: ["status"], where: { empresaId, AND: [wherePeriodo(f.periodo)] }, _count: { _all: true }, _sum: { valorTotal: true },
  });
  const de = (status: readonly string[]): CartaoNfe => grupos
    .filter((g) => status.includes(g.status))
    .reduce((a, g) => ({ q: a.q + g._count._all, v: a.v + Number(g._sum.valorTotal ?? 0) }), { q: 0, v: 0 });
  const pend = await prisma.orcamento.aggregate({ where: whereEmAberto(empresaId, ""), _count: { _all: true }, _sum: { totalProdutos: true } });
  const total = grupos.reduce((a, g) => ({ q: a.q + g._count._all, v: a.v + Number(g._sum.valorTotal ?? 0) }), { q: 0, v: 0 });
  const r2 = (c: CartaoNfe) => ({ q: c.q, v: Math.round(c.v * 100) / 100 });
  return {
    aberto: r2({ q: pend._count._all, v: Number(pend._sum.totalProdutos ?? 0) }),
    pendentes: r2(de(GRUPOS_NFE.pendentes.status)),
    transmissao: r2(de(GRUPOS_NFE.transmissao.status)), emitidas: r2(de(GRUPOS_NFE.emitidas.status)),
    falha: r2(de(GRUPOS_NFE.falha.status)), canceladas: r2(de(GRUPOS_NFE.canceladas.status)),
    total: r2(total),
  };
}

/**
 * NF-e de produto (PR6): produtos dos orçamentos pendentes que ainda estão sem NCM (sem ele o item não sai na nota).
 * Só os da fila de emissão: material de consumo que nunca é vendido não entra no aviso.
 */
export const produtosSemNcmPendentes = (empresaId: string) => prisma.produto.count({
  where: { empresaId, ncm: null, orcamentoItens: { some: { orcamento: whereEmAberto(empresaId, "") } } },
});

/** PR7: os 3 passos da configuração (dados da empresa; IE e numeração; certificado), da empresa da sessão */
export async function configuracaoNfe(empresaId: string, agora = new Date()) {
  const [e, serie] = await Promise.all([
    prisma.empresa.findUniqueOrThrow({
      where: { id: empresaId },
      select: { cnpj: true, inscricaoEstadual: true, estado: true, fiscal: { select: { status: true, emitenteCnpj: true, regimeTributario: true, municipioUf: true, certificadoValidoAte: true } } },
    }),
    prisma.nfeSerie.findFirst({
      where: { empresaId, ativo: true, ambiente: AMBIENTE_NFE_LIBERADO }, orderBy: [{ padrao: "desc" }, { serie: "asc" }], select: { serie: true, proximoNumero: true },
    }),
  ]);
  const f = e.fiscal;
  return passosConfigNfe({
    status: f?.status ?? "NAO_CONFIGURADO", cnpj: f?.emitenteCnpj ?? null, regime: f?.regimeTributario ?? null,
    uf: f?.municipioUf ?? e.estado ?? null, inscricaoEstadual: e.inscricaoEstadual, serie, certificadoValidoAte: f?.certificadoValidoAte ?? null,
  }, agora);
}

/** A ordem da lista: pela data da nota (autorização, senão envio), mais recente primeiro */
async function idsEmOrdem(where: ReturnType<typeof whereNotas>) {
  const chaves = await prisma.notaFiscalProduto.findMany({ where, select: { id: true, autorizadaEm: true, criadoEm: true } });
  return chaves
    .map((n) => ({ id: n.id, t: (n.autorizadaEm ?? n.criadoEm).getTime() }))
    .sort((a, b) => b.t - a.t || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0))
    .map((n) => n.id);
}

/** Acima disto a planilha corta (o período "Todos" de uma empresa grande): a linha final avisa */
export const EXPORTAR_MAX = 5000;

/** PR7: a planilha da lista com os filtros da tela (período, busca, situação), sem paginar */
export async function notasParaExportar(empresaId: string, sp: ParamsUrl, agora = new Date()) {
  const f = lerFiltrosNfe(sp, agora);
  const ordem = await idsEmOrdem(await ignorarAcento("NotaFiscalProduto", empresaId, whereNotas(empresaId, { ...f, situacao: f.situacao === "aberto" ? null : f.situacao })));
  const ids = ordem.slice(0, EXPORTAR_MAX);
  const porId = new Map<string, LinhaBanco>();
  for (let i = 0; i < ids.length; i += 500) for (const n of await buscarLinhas(ids.slice(i, i + 500))) porId.set(n.id, n);
  const notas = ids.map((id) => porId.get(id)).filter((n): n is LinhaBanco => !!n).map(paraTela);
  return { notas, cortadas: ordem.length - ids.length, periodo: f.periodo.rotulo };
}

/** A aba NF-e inteira: cartões, lista da página (notas ou, em "Em aberto", os orçamentos sem nota), filtros e passos */
export async function carregarCentralNfe(empresaId: string, sp: ParamsUrl, agora = new Date()) {
  const f = lerFiltrosNfe(sp, agora);
  const [resumo, semNcm, passos, avulsa] = await Promise.all([cartoes(empresaId, f), produtosSemNcmPendentes(empresaId), configuracaoNfe(empresaId, agora), avulsaDaEmpresa(empresaId)]);
  const filtros = { q: f.q, situacao: f.situacao ?? "", periodo: periodoTela(f.periodo) };

  if (f.situacao === "aberto") {
    const where = await ignorarAcento("Orcamento", empresaId, whereEmAberto(empresaId, f.q));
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
    return { notas: [] as NfeLinha[], pendentes, total, pagina, porPagina: f.porPagina, resumo, filtros, semNcm, passos, avulsa };
  }

  // Só ids e datas para ordenar; depois, a página
  const ordem = await idsEmOrdem(await ignorarAcento("NotaFiscalProduto", empresaId, whereNotas(empresaId, f)));
  const total = ordem.length;
  const pagina = paginaValida(f.pagina, f.porPagina, total);
  const { skip, take } = janela(pagina, f.porPagina);
  const daPagina = ordem.slice(skip, skip + take);
  const porId = new Map((daPagina.length ? await buscarLinhas(daPagina) : []).map((n) => [n.id, n]));
  const notas = daPagina.map((id) => porId.get(id)).filter((n): n is LinhaBanco => !!n).map(paraTela);
  return { notas, pendentes: [] as { id: string; codigo: string; nome: string; cliente: string; valorProdutos: number; atualizadoEm: string; link: string }[], total, pagina, porPagina: f.porPagina, resumo, filtros, semNcm, passos, avulsa };
}
export type DadosCentralNfe = Awaited<ReturnType<typeof carregarCentralNfe>>;
