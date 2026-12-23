/**
 * Tela central "Notas fiscais de serviço": carrega a lista (filtrada e paginada no banco), os
 * cards do período e o detalhe da nota. Empresa SEMPRE a da sessão (quem chama passa); nenhum
 * endereço do PlugNotas sai daqui (PDF/XML são baixados pelo nosso servidor: só "tem ou não tem").
 */
import { prisma } from "@/lib/prisma";
import { janela, paginaValida, type ParamsUrl } from "@/lib/listagem";
import { listarEmAberto, whereEmAberto, type EmAbertoNfse } from "@/lib/nfse/em-aberto-server";
import { LABEL_STATUS_NOTA, type StatusNota } from "@/lib/nfse/nota";
import { marcarAvisosVistos } from "@/lib/nfse/webhook-server";
import { BOM, dinheiro, documentoCsv, linhaCsv } from "@/lib/exportacao/arquivos";
import { formatarData } from "@/lib/utils";
import { dataDaNota, notaComFalha, GRUPOS_SITUACAO, lerFiltros, whereNotas, wherePeriodo, type FiltrosCentral, type GrupoSituacao } from "@/lib/nfse/central";
import { temNotaNoLote } from "@/lib/nfse/lote-server";
import { rotuloMedicao } from "@/lib/faturamento/fatura";

const SELECT_LINHA = {
  id: true, status: true, numero: true, autorizadaEm: true, criadoEm: true, tomadorNome: true, tomadorCpfCnpj: true,
  origem: true, medicaoId: true, ordemServicoId: true, valorServicos: true, ambiente: true, motivo: true,
  plugnotasId: true, pdfUrl: true, xmlUrl: true, cancelamentoStatus: true,
  medicao: { select: { numero: true, avulsa: true, contratoId: true } },
  ordemServico: { select: { numero: true } },
} as const;

type Linha = Awaited<ReturnType<typeof buscarLinhas>>[number];
const buscarLinhas = (ids: string[]) => prisma.notaFiscal.findMany({ where: { id: { in: ids } }, select: SELECT_LINHA });

/**
 * Ordem da lista: pela DATA DA NOTA (a da tela: autorização, senão envio), mais recente primeiro, ou pela coluna
 * escolhida no cabeçalho (Data ou Valor); no empate de valor, a mais recente vem antes.
 * O Prisma não ordena por "autorização ou envio": busca só id + datas do filtro, ordena aqui e
 * traz os dados completos só da página.
 */
async function idsOrdenados(where: object, f: Pick<FiltrosCentral, "ordem" | "dir">) {
  const chaves = await prisma.notaFiscal.findMany({ where, select: { id: true, autorizadaEm: true, criadoEm: true, valorServicos: true } });
  const sentido = f.dir === "asc" ? 1 : -1;
  return chaves
    .map((n) => ({ id: n.id, t: (n.autorizadaEm ?? n.criadoEm).getTime(), v: Number(n.valorServicos) }))
    .sort((a, b) => (f.ordem === "valor" ? (a.v - b.v) * sentido : (a.t - b.t) * sentido) || b.t - a.t || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0))
    .map((n) => n.id);
}

/** A linha como a tela recebe (sem os endereços do PlugNotas) */
function paraTela(n: Linha) {
  return {
    id: n.id, status: n.status as StatusNota, statusLabel: LABEL_STATUS_NOTA[n.status as StatusNota] ?? n.status,
    numero: n.numero, autorizadaEm: n.autorizadaEm?.toISOString() ?? null, criadoEm: n.criadoEm.toISOString(),
    tomadorNome: n.tomadorNome, tomadorCpfCnpj: n.tomadorCpfCnpj, origem: n.origem,
    medicaoId: n.medicaoId, medicaoNumero: n.medicao?.numero ?? null,
    /** "Fatura 2026-0012" (avulsa) ou "Medição MED-…" */
    medicaoRotulo: n.medicao ? rotuloMedicao(n.medicao) : null,
    contratoId: n.medicao?.contratoId ?? null,
    ordemServicoId: n.ordemServicoId, osNumero: n.ordemServico?.numero ?? null,
    valorServicos: Number(n.valorServicos), ambiente: n.ambiente, motivo: n.motivo,
    temPdf: !!n.plugnotasId && !!n.pdfUrl, temXml: !!n.plugnotasId && !!n.xmlUrl,
    /** O pedido de cancelamento (lib/nfse/cancelamento): "Cancelamento em análise" etc. abaixo da situação */
    cancelamentoStatus: n.cancelamentoStatus,
  };
}
export type NotaLinha = ReturnType<typeof paraTela>;

export interface CardResumo { q: number; v: number }
export type ResumoCentral = Record<GrupoSituacao | "aberto" | "total", CardResumo>;

/** Cards do período (e do ambiente escolhido): não dependem da busca nem da situação */
async function resumoDoPeriodo(empresaId: string, f: ReturnType<typeof lerFiltros>): Promise<ResumoCentral> {
  const base = { empresaId, AND: [wherePeriodo(f.periodo), f.ambiente ? { ambiente: f.ambiente } : {}] };
  const grupos = await prisma.notaFiscal.groupBy({ by: ["status"], where: base, _count: { _all: true }, _sum: { valorServicos: true } });
  const de = (status: readonly string[]): CardResumo => grupos
    .filter((g) => status.includes(g.status))
    .reduce((a, g) => ({ q: a.q + g._count._all, v: a.v + Number(g._sum.valorServicos ?? 0) }), { q: 0, v: 0 });
  // Em aberto: medições aprovadas no período (pedido de compra recebido) ainda sem NFS-e nem NF registrada
  const aberto = await prisma.medicao.aggregate({
    where: whereEmAberto(empresaId, f.periodo),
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

/**
 * Tudo o que a tela precisa. Quem tem Fiscal está vendo o resultado das notas da página: elas saem
 * do sino (a mesma regra do card de notas da medição).
 */
export async function carregarCentral(empresaId: string, sp: ParamsUrl, agora = new Date(), o: { marcarVistos?: boolean } = {}) {
  const f = lerFiltros(sp, agora);
  const where = whereNotas(empresaId, f);
  const [ordem, resumo, temNoLote] = await Promise.all([idsOrdenados(where, f), resumoDoPeriodo(empresaId, f), temNotaNoLote(empresaId, f.periodo)]);
  const total = ordem.length;
  const pagina = paginaValida(f.pagina, f.porPagina, total);
  const { skip, take } = janela(pagina, f.porPagina);
  const daPagina = ordem.slice(skip, skip + take);
  const porId = new Map((daPagina.length ? await buscarLinhas(daPagina) : []).map((n) => [n.id, n]));
  const linhas = daPagina.map((id) => porId.get(id)!).filter(Boolean);
  // Somente leitura (o Contador) só olha: não tira do sino o aviso de quem cuida do fiscal (caçada fiscal F-2)
  if (o.marcarVistos !== false) await marcarAvisosVistos(empresaId, linhas.map((n) => n.id), agora);
  // Card "Em aberto" aberto (situacao=aberto): as faturas sem nota no lugar das notas
  const emAberto: EmAbertoNfse | undefined = sp.situacao === "aberto" ? await listarEmAberto(empresaId, f.periodo, resumo.aberto.q, f.q) : undefined;
  return {
    emAberto,
    notas: linhas.map(paraTela), total, pagina, porPagina: f.porPagina, resumo, temNoLote,
    filtros: {
      q: f.q, situacao: f.situacao ?? "", ambiente: f.ambiente ?? "", ordem: f.ordem, dir: f.dir,
      periodo: { tipo: f.periodo.tipo, mes: f.periodo.mes, de: f.periodo.de, ate: f.periodo.ate, rotulo: f.periodo.rotulo },
    },
  };
}
export type DadosCentral = Awaited<ReturnType<typeof carregarCentral>>;

/** Teto do CSV: bem acima do dia a dia, sem deixar uma URL derrubar o servidor */
const MAX_LINHAS_CSV = 20_000;
export const COLUNAS_CSV_NOTAS = ["Data", "Número", "Venda", "Cliente", "CPF/CNPJ", "Valor", "Situação", "Ambiente", "Motivo"] as const;

/** "Exportar" da central: as notas do FILTRO da tela (período, busca, situação, ambiente), na ordem dela, em CSV */
export async function csvDasNotas(empresaId: string, sp: ParamsUrl, agora = new Date()): Promise<string> {
  const f = lerFiltros(sp, agora);
  const ids = (await idsOrdenados(whereNotas(empresaId, f), f)).slice(0, MAX_LINHAS_CSV);
  let csv = BOM + linhaCsv(COLUNAS_CSV_NOTAS);
  for (let i = 0; i < ids.length; i += 1000) {
    const parte = ids.slice(i, i + 1000);
    const porId = new Map((await buscarLinhas(parte)).map((n) => [n.id, paraTela(n)]));
    for (const id of parte) {
      const n = porId.get(id);
      if (!n) continue;
      const venda = [n.origem === "OS" && n.osNumero ? `OS ${n.osNumero}` : null, n.medicaoRotulo].filter(Boolean).join(" · ");
      csv += linhaCsv([
        formatarData(dataDaNota(n)), n.numero ?? "", venda, n.tomadorNome, documentoCsv(n.tomadorCpfCnpj), dinheiro(n.valorServicos),
        n.statusLabel, n.ambiente === "PRODUCAO" ? "Produção" : "Homologação", notaComFalha(n.status) ? n.motivo ?? "" : "",
      ]);
    }
  }
  return csv;
}

/** O detalhe da nota (gaveta): dados fiscais, itens, discriminação e o histórico completo */
export async function detalheNota(empresaId: string, id: string, agora = new Date(), o: { marcarVistos?: boolean } = {}) {
  const n = await prisma.notaFiscal.findFirst({
    where: { id, empresaId },
    include: {
      itens: { select: { descricao: true, quantidade: true, valorTotal: true, valorDesconto: true } },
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
  return {
    ...paraTela({ ...n, medicao: n.medicao, ordemServico: n.ordemServico }),
    codigoVerificacao: n.codigoVerificacao, protocolo: n.protocolo,
    codigoLc116: n.codigoLc116, codigoTributacao: n.codigoTributacao,
    aliquotaIss: n.aliquotaIss != null ? Number(n.aliquotaIss) : null, issRetido: n.issRetido,
    valorDesconto: Number(n.valorDesconto), discriminacao: n.discriminacao,
    emitidaPor: n.emitidaPor?.nome ?? null,
    contaReceber: n.contaReceber,
    tomador: n.cliente,
    /** Frente F, item 3a: o atalho "Corrigir o cadastro do cliente" do motivo da falha */
    clienteId: n.clienteId,
    itens: n.itens.map((i) => ({ descricao: i.descricao, quantidade: Number(i.quantidade), valorTotal: Number(i.valorTotal), valorDesconto: Number(i.valorDesconto) })),
    eventos: n.eventos.map((e) => ({ tipo: e.tipo, status: e.status, mensagem: e.mensagem, criadoEm: e.criadoEm.toISOString(), usuario: e.usuario?.nome ?? null })),
  };
}
export type DetalheNota = NonNullable<Awaited<ReturnType<typeof detalheNota>>>;
