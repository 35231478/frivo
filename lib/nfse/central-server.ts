/**
 * Tela central "Notas fiscais de serviço": carrega a lista (filtrada e paginada no banco), os
 * cards do período e o detalhe da nota. Empresa SEMPRE a da sessão (quem chama passa); nenhum
 * endereço do PlugNotas sai daqui (PDF/XML são baixados pelo nosso servidor: só "tem ou não tem").
 */
import { periodoTela } from "@/lib/periodo";
import { ignorarAcento } from "@/lib/busca-sem-acento";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { EVENTO_VENDA, MSG_CANCELAR } from "@/lib/nfse/cancelamento";
import { janela, paginaValida, type ParamsUrl } from "@/lib/listagem";
import { LABEL_STATUS_NOTA, statusVivo, whereFalhaResolvida, type StatusNota } from "@/lib/nfse/nota";
import { FEDERAIS } from "@/lib/financeiro/impostos-notas";
import { federaisDaNotaEmitida } from "@/lib/financeiro/impostos-notas-server";
import { servicoUnico } from "@/lib/nfse/motivo";
import { marcarAvisosVistos } from "@/lib/nfse/webhook-server";
import { BOM, dinheiro, documentoCsv, linhaCsv } from "@/lib/exportacao/arquivos";
import { formatarData } from "@/lib/utils";
import {
  dataDaNota, NEGOCIACOES, negociacaoDaNota, notaComFalha, GRUPOS_SITUACAO, lerFiltros, STATUS_EM_ABERTO, whereAbertas, whereFaturaEmAberto,
  ORIGEM_IMPORTADA, whereNotas, wherePeriodo, type FiltrosCentral, type GrupoSituacao,
} from "@/lib/nfse/central";
import { temNotaNoLote } from "@/lib/nfse/lote-server";
import { rotuloMedicao } from "@/lib/faturamento/fatura";
import { nomeExibido } from "@/lib/clientes/nome-exibido";

const SELECT_LINHA = {
  id: true, status: true, numero: true, autorizadaEm: true, criadoEm: true, tomadorNome: true, tomadorCpfCnpj: true,
  origem: true, medicaoId: true, ordemServicoId: true, valorServicos: true, ambiente: true, motivo: true,
  plugnotasId: true, pdfUrl: true, xmlUrl: true, rpsNumero: true, rpsSerie: true, cancelamentoStatus: true,
  medicao: { select: { numero: true, avulsa: true, contratoId: true } },
  ordemServico: { select: { numero: true } },
  eventos: { where: { tipo: EVENTO_VENDA }, orderBy: [{ criadoEm: "desc" }, { id: "desc" }], take: 1, select: { tipo: true, status: true, mensagem: true } },
} satisfies Prisma.NotaFiscalSelect;

type Linha = Awaited<ReturnType<typeof buscarLinhas>>[number];
const buscarLinhas = (ids: string[]) => prisma.notaFiscal.findMany({ where: { id: { in: ids } }, select: SELECT_LINHA });

/** O id de tela da fatura em aberto (a nota ainda não existe): não se confunde com o id de uma nota */
const PREFIXO_ABERTA = "fatura:";

/**
 * Ordem da lista: pela DATA DA NOTA (a da tela: autorização, senão envio), mais recente primeiro, ou pela coluna
 * escolhida no cabeçalho (Data ou Valor); no empate de valor, a mais recente vem antes. As faturas em aberto entram
 * junto, pela data de criação delas.
 * O Prisma não ordena por "autorização ou envio" nem junta as duas tabelas: busca só id, datas e valor do filtro, ordena
 * aqui e traz os dados completos só da página.
 */
async function idsOrdenados(empresaId: string, f: FiltrosCentral) {
  const [abertas, notasDoFiltro] = await Promise.all([
    ignorarAcento("Medicao", empresaId, whereAbertas(empresaId, f)), ignorarAcento("NotaFiscal", empresaId, whereNotas(empresaId, f)),
  ]);
  const [notas, faturas] = await Promise.all([
    f.situacao === "aberto" ? [] : prisma.notaFiscal.findMany({ where: notasDoFiltro, select: { id: true, autorizadaEm: true, criadoEm: true, valorServicos: true } }),
    abertas ? prisma.medicao.findMany({ where: abertas, select: { id: true, criadoEm: true, valorLiquido: true } }) : [],
  ]);
  const sentido = f.dir === "asc" ? 1 : -1;
  return [
    ...notas.map((n) => ({ id: n.id, t: (n.autorizadaEm ?? n.criadoEm).getTime(), v: Number(n.valorServicos) })),
    ...faturas.map((m) => ({ id: PREFIXO_ABERTA + m.id, t: m.criadoEm.getTime(), v: Number(m.valorLiquido) })),
  ]
    .sort((a, b) => (f.ordem === "valor" ? (a.v - b.v) * sentido : (a.t - b.t) * sentido) || b.t - a.t || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0))
    .map((n) => n.id);
}

/** As linhas da página, na ordem dos ids: as notas e as faturas em aberto */
async function linhasNaOrdem(empresaId: string, ids: string[]): Promise<NotaLinha[]> {
  const deNota = ids.filter((id) => !id.startsWith(PREFIXO_ABERTA));
  const deFatura = ids.filter((id) => id.startsWith(PREFIXO_ABERTA)).map((id) => id.slice(PREFIXO_ABERTA.length));
  const [notas, faturas] = await Promise.all([deNota.length ? buscarLinhas(deNota) : [], deFatura.length ? buscarAbertas(empresaId, deFatura) : []]);
  const porId = new Map<string, NotaLinha>([...notas.map(paraTela), ...faturas.map(abertaParaTela)].map((n) => [n.id, n]));
  return ids.map((id) => porId.get(id)).filter((n): n is NotaLinha => !!n);
}

function vendaMantida(n: { status: string; eventos: { tipo: string; status: string | null; mensagem: string | null }[] }): string | null {
  const ultimo = n.status === "CANCELADO" ? n.eventos.find((e) => e.tipo === EVENTO_VENDA) : undefined;
  return ultimo?.status === "MANTIDA" ? ultimo.mensagem ?? MSG_CANCELAR.vendaMantida : null;
}

/** A linha como a tela recebe (sem os endereços do PlugNotas) */
function paraTela(n: Linha) {
  return {
    id: n.id, status: n.status as StatusNota | typeof STATUS_EM_ABERTO, statusLabel: LABEL_STATUS_NOTA[n.status as StatusNota] ?? n.status,
    numero: n.numero, rpsNumero: n.rpsNumero, rpsSerie: n.rpsSerie, autorizadaEm: n.autorizadaEm?.toISOString() ?? null, criadoEm: n.criadoEm.toISOString(),
    tomadorNome: n.tomadorNome, tomadorCpfCnpj: n.tomadorCpfCnpj, origem: n.origem,
    medicaoId: n.medicaoId, medicaoNumero: n.medicao?.numero ?? null,
    /** "Fatura 2026-0012" (avulsa) ou "Medição MED-…" */
    medicaoRotulo: n.medicao ? rotuloMedicao(n.medicao) : null,
    contratoId: n.medicao?.contratoId ?? null,
    ordemServicoId: n.ordemServicoId, osNumero: n.ordemServico?.numero ?? null,
    valorServicos: Number(n.valorServicos), ambiente: n.ambiente, motivo: n.motivo,
    temPdf: !!n.plugnotasId && !!n.pdfUrl, temXml: (!!n.plugnotasId || n.origem === ORIGEM_IMPORTADA) && !!n.xmlUrl,
    /** Só na linha em aberto: a descrição da nota já foi guardada como rascunho */
    temRascunho: false,
    /** O pedido de cancelamento (lib/nfse/cancelamento): "Cancelamento em análise" etc. abaixo da situação */
    cancelamentoStatus: n.cancelamentoStatus,
    /** A nota foi cancelada com a venda, mas a venda não pôde sair: o motivo, abaixo da situação */
    vendaMantida: vendaMantida(n),
  };
}
export type NotaLinha = ReturnType<typeof paraTela>;

const buscarAbertas = (empresaId: string, ids: string[]) => prisma.medicao.findMany({
  where: { empresaId, id: { in: ids } },
  select: {
    id: true, numero: true, avulsa: true, contratoId: true, criadoEm: true, valorLiquido: true,
    cliente: { select: { nome: true, nomeFantasia: true, cpfCnpj: true } }, nfseRascunho: { select: { id: true } },
  },
});
/** A fatura em aberto no formato da lista: sem número, sem ambiente e sem arquivo */
function abertaParaTela(m: Awaited<ReturnType<typeof buscarAbertas>>[number]): NotaLinha {
  return {
    id: PREFIXO_ABERTA + m.id, status: STATUS_EM_ABERTO, statusLabel: m.nfseRascunho ? "Rascunho" : "Em aberto",
    numero: null, rpsNumero: null, rpsSerie: null, autorizadaEm: null, criadoEm: m.criadoEm.toISOString(),
    tomadorNome: nomeExibido(m.cliente), tomadorCpfCnpj: m.cliente.cpfCnpj ?? "", origem: "MEDICAO",
    medicaoId: m.id, medicaoNumero: m.numero, medicaoRotulo: rotuloMedicao(m), contratoId: m.contratoId,
    ordemServicoId: null, osNumero: null, valorServicos: Number(m.valorLiquido), ambiente: "", motivo: null,
    temPdf: false, temXml: false, temRascunho: !!m.nfseRascunho, cancelamentoStatus: null, vendaMantida: null,
  };
}

export interface CardResumo { q: number; v: number }
export type ResumoCentral = Record<GrupoSituacao | "aberto" | "total", CardResumo>;

/** Cards do período (e do ambiente escolhido): não dependem da busca nem da situação */
async function resumoDoPeriodo(empresaId: string, f: ReturnType<typeof lerFiltros>): Promise<ResumoCentral> {
  const base = { empresaId, AND: [wherePeriodo(f.periodo), f.ambiente ? { ambiente: f.ambiente } : {}], NOT: whereFalhaResolvida() };
  const grupos = await prisma.notaFiscal.groupBy({ by: ["status"], where: base, _count: { _all: true }, _sum: { valorServicos: true } });
  const de = (status: readonly string[]): CardResumo => grupos
    .filter((g) => status.includes(g.status))
    .reduce((a, g) => ({ q: a.q + g._count._all, v: a.v + Number(g._sum.valorServicos ?? 0) }), { q: 0, v: 0 });
  // Em aberto: medições aprovadas no período (pedido de compra recebido) ainda sem NFS-e nem NF registrada; a recusada está em falha
  const criadoEm = { ...(f.periodo.gte ? { gte: f.periodo.gte } : {}), ...(f.periodo.lt ? { lt: f.periodo.lt } : {}) };
  const aberto = await prisma.medicao.aggregate({
    where: { ...whereFaturaEmAberto(empresaId), ...(Object.keys(criadoEm).length ? { criadoEm } : {}) },
    _count: { _all: true }, _sum: { valorLiquido: true },
  });
  const emitidas = de(GRUPOS_SITUACAO.emitidas.status);
  return {
    aberto: { q: aberto._count._all, v: Number(aberto._sum.valorLiquido ?? 0) },
    transmissao: de(GRUPOS_SITUACAO.transmissao.status),
    emitidas,
    falha: de(GRUPOS_SITUACAO.falha.status),
    canceladas: de(GRUPOS_SITUACAO.canceladas.status),
    // O total é o emitido: valor e quantidade na mesma base (antes a quantidade contava também as com falha)
    total: emitidas,
  };
}

/** As opções dos filtros Cliente e Serviço: só quem já tem fatura ou nota, e os serviços da empresa */
async function opcoesDosFiltros(empresaId: string) {
  const [clientes, servicos] = await Promise.all([
    prisma.cliente.findMany({
      where: { empresaId, OR: [{ notasFiscais: { some: {} } }, { medicoes: { some: {} } }] },
      select: { id: true, nome: true, nomeFantasia: true }, orderBy: { nome: "asc" },
    }),
    prisma.servico.findMany({ where: { empresaId }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
  ]);
  return {
    clientes: clientes.map((c) => ({ value: c.id, label: nomeExibido(c) })),
    servicos: servicos.map((v) => ({ value: v.id, label: v.nome })),
  };
}

/**
 * Tudo o que a tela precisa. Quem tem Fiscal está vendo o resultado das notas da página: elas saem
 * do sino (a mesma regra do card de notas da medição).
 */
export async function carregarCentral(empresaId: string, sp: ParamsUrl, agora = new Date(), o: { marcarVistos?: boolean } = {}) {
  const f = lerFiltros(sp, agora);
  const [ordem, resumo, opcoes, temNoLote] = await Promise.all([idsOrdenados(empresaId, f), resumoDoPeriodo(empresaId, f), opcoesDosFiltros(empresaId), temNotaNoLote(empresaId, f.periodo)]);
  const total = ordem.length;
  const pagina = paginaValida(f.pagina, f.porPagina, total);
  const { skip, take } = janela(pagina, f.porPagina);
  const linhas = await linhasNaOrdem(empresaId, ordem.slice(skip, skip + take));
  // Somente leitura (o Contador) só olha: não tira do sino o aviso de quem cuida do fiscal (caçada fiscal F-2)
  const soNotas = linhas.filter((n) => n.status !== STATUS_EM_ABERTO).map((n) => n.id);
  if (o.marcarVistos !== false) await marcarAvisosVistos(empresaId, soNotas, agora);
  return {
    notas: linhas, opcoes, total, pagina, porPagina: f.porPagina, resumo, temNoLote,
    filtros: {
      q: f.q, situacao: f.situacao ?? "", ambiente: f.ambiente ?? "", clienteId: f.clienteId, servicoId: f.servicoId,
      venda: f.venda, numero: f.numero, rps: f.rps, negociacao: f.negociacao ?? "", ordem: f.ordem, dir: f.dir,
      periodo: periodoTela(f.periodo),
    },
  };
}
export type DadosCentral = Awaited<ReturnType<typeof carregarCentral>>;

/** Teto do CSV: bem acima do dia a dia, sem deixar uma URL derrubar o servidor */
const MAX_LINHAS_CSV = 20_000;
export const COLUNAS_CSV_NOTAS = ["Data", "Número", "RPS", "Venda", "Negociação", "Cliente", "CPF/CNPJ", "Valor", "Situação", "Ambiente", "Motivo"] as const;

/** "Exportar" da central: as notas do FILTRO da tela (período, busca, situação, ambiente), na ordem dela, em CSV */
export async function csvDasNotas(empresaId: string, sp: ParamsUrl, agora = new Date()): Promise<string> {
  const f = lerFiltros(sp, agora);
  const ids = (await idsOrdenados(empresaId, f)).slice(0, MAX_LINHAS_CSV);
  let csv = BOM + linhaCsv(COLUNAS_CSV_NOTAS);
  for (let i = 0; i < ids.length; i += 1000) {
    for (const n of await linhasNaOrdem(empresaId, ids.slice(i, i + 1000))) {
      const venda = [n.origem === "OS" && n.osNumero ? `OS ${n.osNumero}` : null, n.medicaoRotulo].filter(Boolean).join(" · ");
      csv += linhaCsv([
        formatarData(dataDaNota(n)), n.numero ?? "", n.rpsNumero ?? "", venda, NEGOCIACOES[negociacaoDaNota(n)], n.tomadorNome,
        n.tomadorCpfCnpj ? documentoCsv(n.tomadorCpfCnpj) : "", dinheiro(n.valorServicos), n.statusLabel,
        n.ambiente === "PRODUCAO" ? "Produção" : n.ambiente ? "Homologação" : "", notaComFalha(n.status) ? n.motivo ?? "" : "",
      ]);
    }
  }
  return csv;
}

/** O detalhe da nota (tela própria): dados fiscais, itens, discriminação e o histórico completo */
export async function detalheNota(empresaId: string, id: string, agora = new Date(), o: { marcarVistos?: boolean } = {}) {
  const n = await prisma.notaFiscal.findFirst({
    where: { id, empresaId },
    include: {
      itens: { select: { medicaoItemId: true, servicoId: true, descricao: true, quantidade: true, valorTotal: true, valorDesconto: true } },
      eventos: { orderBy: [{ criadoEm: "desc" }, { id: "desc" }], select: { tipo: true, status: true, mensagem: true, criadoEm: true, usuario: { select: { nome: true } } } },
      emitidaPor: { select: { nome: true } },
      medicao: { select: { id: true, numero: true, avulsa: true, contratoId: true } },
      ordemServico: { select: { id: true, numero: true } },
      contaReceber: { select: { id: true, numero: true } },
      // "Informações do Cliente" da visualização: o endereço do cadastro (nome e CPF/CNPJ são os da nota)
      cliente: { select: { email: true, cep: true, endereco: true, numero: true, complemento: true, bairro: true, cidade: true, estado: true } },
    },
  });
  if (!n) return null;
  if (o.marcarVistos !== false) await marcarAvisosVistos(empresaId, [n.id], agora);
  // Nota viva: a fatura não muda mais depois dela, então a conta de agora é a que foi para a prefeitura
  const federais = statusVivo(n.status) ? await federaisDaNotaEmitida(empresaId, n) : null;
  return {
    ...paraTela({ ...n, medicao: n.medicao, ordemServico: n.ordemServico }),
    /** IR, PIS, COFINS, CSLL e INSS retidos na nota; null = nota sem fatura ou que não vale mais */
    retencoes: federais && FEDERAIS.filter((f) => federais[f.chave] > 0).map((f) => ({ ...f, valor: federais[f.chave] })),
    codigoVerificacao: n.codigoVerificacao, protocolo: n.protocolo,
    codigoLc116: n.codigoLc116, codigoTributacao: n.codigoTributacao,
    aliquotaIss: n.aliquotaIss != null ? Number(n.aliquotaIss) : null, issRetido: n.issRetido,
    valorDesconto: Number(n.valorDesconto), discriminacao: n.discriminacao,
    emitidaPor: n.emitidaPor?.nome ?? null,
    contaReceber: n.contaReceber,
    tomador: n.cliente,
    /** Frente F, item 3a: o atalho "Corrigir o cadastro do cliente" do motivo da falha */
    clienteId: n.clienteId,
    servicoId: servicoUnico(n.itens),
    itens: n.itens.map((i) => ({ descricao: i.descricao, quantidade: Number(i.quantidade), valorTotal: Number(i.valorTotal), valorDesconto: Number(i.valorDesconto) })),
    eventos: n.eventos.map((e) => ({ tipo: e.tipo, status: e.status, mensagem: e.mensagem, criadoEm: e.criadoEm.toISOString(), usuario: e.usuario?.nome ?? null })),
  };
}
export type DetalheNota = NonNullable<Awaited<ReturnType<typeof detalheNota>>>;
