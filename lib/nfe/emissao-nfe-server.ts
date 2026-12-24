/**
 * NF-e de produto (PR3): a emissão pelo PlugNotas (só o sandbox), uma nota por vez, a partir da RECEITA (conta a
 * receber) ou do ORÇAMENTO aprovado. Empresa SEMPRE a da sessão (quem chama passa).
 *
 *  - propostaNfe: o que a tela mostra antes de emitir (destinatário, naturezas, série, itens com a tributação da regra
 *    fiscal, totais e o que falta corrigir, cada pendência com o atalho para corrigir);
 *  - emitirNfeProduto: refaz tudo no servidor (nada da tributação vem da tela), reserva o número da série na mesma
 *    transação que grava a nota e envia; a resposta do PlugNotas vira PROCESSANDO, REJEITADO (com o motivo) ou fica
 *    ENVIANDO quando não dá para saber se chegou (a consulta pelo nosso id decide);
 *  - consultarNfeProduto: pergunta a situação ao PlugNotas e grava (número, chave, protocolo, motivo);
 *  - reenviarNfeProduto: a nota com falha vai de novo, com o mesmo número, depois de corrigido o que faltava.
 */
import { juntarAjuda } from "@/lib/nfe/arquivos-nfe";
import { codigoDoProduto } from "@/lib/produtos/codigo";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ErroNfe } from "@/lib/nfe/erro-nfe";
import { atualizarEventosPendentes } from "@/lib/nfe/eventos-nfe-server";
import { concluirFaturaDaNfe } from "@/lib/nfe/fatura-da-nfe-server";
import { hrefAbaNfeProduto, hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import { digitos } from "@/lib/documento";
import { formatarMoeda } from "@/lib/utils";
import type { Pendencia } from "@/lib/nfse/nota";
import { buscarMunicipio, normalizarNome } from "@/lib/nfse/municipio";
import { ErroPlugNotas, mensagemLimpa } from "@/lib/nfse/plugnotas";
import { finalidadeDaNatureza, formatarNcm, naturezaDeVenda, tributacaoDoItem, type NaturezaDaRegra } from "@/lib/nfe/fiscal-produto";
import { garantirNaturezas, regrasDaEmpresa } from "@/lib/nfe/fiscal-produto-server";
import { MAX_PESO_NFE } from "@/lib/nfe/entrada-nfe";
import { unitarioDaNota } from "@/lib/nfe/linha-da-venda";
import { valorDesconto } from "@/lib/orcamentos/calculo";
import { naturezaSugerida } from "@/lib/nfe/natureza-sugerida";
import { AMBIENTE_NFE_LIBERADO, serieDaEmissao } from "@/lib/nfe/serie-nfe";
import { garantirSerieNfe, reservarNumeroNfe } from "@/lib/nfe/numeracao-nfe-server";
import { consultarNfe, emitirNfe, ligarNfeNoEmitente, sandboxDisponivel } from "@/lib/nfe/plugnotas-nfe";
import {
  aguardandoNfe, corpoNfePlugNotas, juntarInformacoes, instanteDaAutorizacao, errosTransporte, indicadorIe, LINK_NFE_PRODUTO, nfeViva, pendenciasDestinatario,
  pendenciasEmitenteNfe, statusDoResumo, valoresDaNota, type DestinatarioNfe, type ItemNfe, type StatusNfe, type TransporteNfe,
} from "@/lib/nfe/nota-nfe";
import { totalDaConta } from "@/lib/arredondar";

export { ErroNfe };

export type OrigemNfe = { tipo: "RECEITA" | "ORCAMENTO"; id: string };
/** Linha informada na tela (só a receita sem orçamento: os produtos e quantidades vêm de quem emite) */
export interface LinhaInformada { produtoId: string; quantidade: number; valorUnitario: number }

export const SELECT_CLIENTE = {
  id: true, nome: true, cpfCnpj: true, inscricaoEstadual: true, indicadorInscricaoEstadual: true, orgaoPublico: true,
  email: true, emailsFaturamento: true, endereco: true, numero: true, complemento: true, bairro: true, cidade: true,
  estado: true, cep: true, codigoIbge: true,
} as const;
const SELECT_PRODUTO = {
  id: true, codigo: true, sku: true, nome: true, unidade: true, ncm: true, cest: true, gtin: true, origemMercadoria: true, unidadeTributavel: true,
} as const;
const SELECT_LINHA_ORCAMENTO = { id: true, produtoId: true, descricao: true, quantidade: true, valorUnitario: true, valorTotal: true, ordem: true } as const;

export type ClienteCarga = { id: string; nome: string; cpfCnpj: string | null; inscricaoEstadual: string | null; indicadorInscricaoEstadual: string | null;
  orgaoPublico: boolean; email: string | null; emailsFaturamento: string[]; endereco: string | null; numero: string | null;
  complemento: string | null; bairro: string | null; cidade: string | null; estado: string | null; cep: string | null; codigoIbge: string | null };
type LinhaOrcamento = { id: string; produtoId: string | null; descricao: string; quantidade: unknown; valorUnitario: unknown; valorTotal: unknown; ordem: number };

/* ───────── Carregar a origem ───────── */

/** O desconto dos produtos em R$: na venda ele fica gravado como foi digitado, em R$ ou em % */
const SELECT_DESCONTO = { descontoProdutos: true, tipoDescontoProdutos: true } as const;
const descontoDe = (o: { descontoProdutos: unknown; tipoDescontoProdutos: "VALOR" | "PERCENTUAL"; produtos: { valorTotal: unknown }[] }) =>
  valorDesconto(o.produtos.reduce((soma, p) => soma + Number(p.valorTotal), 0), o.descontoProdutos, o.tipoDescontoProdutos);
/** O frete digitado na venda: a nota já vem com ele. O desconto dos produtos também (a nota soma o que a venda cobra) */
const freteDe = (despesas: { valorTotal: unknown }[]) => despesas.reduce((s, d) => s + Number(d.valorTotal), 0);

async function carregarOrigem(empresaId: string, origem: OrigemNfe) {
  if (origem.tipo === "ORCAMENTO") {
    const o = await prisma.orcamento.findFirst({
      where: { id: origem.id, empresaId },
      select: { id: true, codigo: true, status: true, observacaoNota: true, naturezaId: true, ...SELECT_DESCONTO, despesas: { where: { frete: true }, select: { valorTotal: true } }, cliente: { select: SELECT_CLIENTE }, produtos: { select: SELECT_LINHA_ORCAMENTO, orderBy: [{ ordem: "asc" }, { id: "asc" }] } },
    });
    if (!o) throw new ErroNfe("Orçamento não encontrado. Atualize a página.", 404);
    if (o.status !== "APROVADO" && o.status !== "CONVERTIDA") throw new ErroNfe("A NF-e sai do orçamento aprovado. Aprove o orçamento antes.", 422);
    return {
      rotulo: `Orçamento ${o.codigo}`, cliente: o.cliente as ClienteCarga, linhas: o.produtos as LinhaOrcamento[], linhasDaOrigem: true,
      formaPagamento: null as string | null, valorReceita: null as number | null, contaReceberId: null as string | null, orcamentoId: o.id, frete: freteDe(o.despesas), desconto: descontoDe(o), observacaoNota: o.observacaoNota, naturezaId: o.naturezaId,
      link: `/orcamentos/${o.id}`,
    };
  }
  const c = await prisma.contaReceber.findFirst({
    where: { id: origem.id, empresaId, excluidaEm: null },
    select: {
      id: true, numero: true, descricao: true, status: true, valor: true, valorBruto: true, formaPagamento: true, lancamentoId: true,
      cliente: { select: SELECT_CLIENTE },
      orcamento: { select: { id: true, codigo: true, observacaoNota: true, naturezaId: true, ...SELECT_DESCONTO, despesas: { where: { frete: true }, select: { valorTotal: true } }, produtos: { select: SELECT_LINHA_ORCAMENTO, orderBy: [{ ordem: "asc" }, { id: "asc" }] } } },
    },
  });
  if (!c) throw new ErroNfe("Receita não encontrada. Atualize a página.", 404);
  if (c.status === "CANCELADO") throw new ErroNfe("A receita está cancelada.", 422);
  if (c.lancamentoId) throw new ErroNfe("Esta é uma parcela: emita a NF-e pelo lançamento (a receita original).", 422);
  const doOrcamento = (c.orcamento?.produtos.length ?? 0) > 0;
  return {
    rotulo: `Receita ${c.numero}`, cliente: c.cliente as ClienteCarga, linhas: (doOrcamento ? c.orcamento!.produtos : []) as LinhaOrcamento[],
    linhasDaOrigem: doOrcamento, formaPagamento: c.formaPagamento as string | null, valorReceita: Number(c.valorBruto ?? c.valor),
    contaReceberId: c.id, orcamentoId: c.orcamento?.id ?? null, frete: doOrcamento ? freteDe(c.orcamento!.despesas) : 0, desconto: doOrcamento ? descontoDe(c.orcamento!) : 0, observacaoNota: c.orcamento?.observacaoNota ?? null, naturezaId: c.orcamento?.naturezaId ?? null, link: `/financeiro/contas-receber?conta=${c.id}`,
  };
}

/**
 * As notas da origem. Caçada NF-e N-1: os produtos de um orçamento saem numa nota só. A receita que nasceu do orçamento
 * leva os produtos dele, então a nota emitida pela receita também ocupa o orçamento, e a nota do orçamento ocupa a
 * receita que leva os produtos dele. Antes cada lado só olhava a própria origem e saía uma segunda nota igual.
 */
async function filtroDaOrigem(empresaId: string, origem: OrigemNfe): Promise<Prisma.NotaFiscalProdutoWhereInput> {
  if (origem.tipo === "ORCAMENTO") return { orcamentoId: origem.id };
  const c = await prisma.contaReceber.findFirst({
    where: { id: origem.id, empresaId },
    select: { orcamento: { select: { id: true, _count: { select: { produtos: true } } } } },
  });
  const orcamentoComProdutos = c?.orcamento && c.orcamento._count.produtos > 0 ? c.orcamento.id : null;
  return orcamentoComProdutos
    ? { OR: [{ contaReceberId: origem.id }, { orcamentoId: orcamentoComProdutos, origem: "ORCAMENTO" }] }
    : { contaReceberId: origem.id };
}

/** A nota que já ocupa a origem (em transmissão ou emitida): não sai outra */
async function notasDaOrigemResumo(empresaId: string, origem: OrigemNfe) {
  const where = await filtroDaOrigem(empresaId, origem);
  return prisma.notaFiscalProduto.findMany({
    where: { AND: [{ empresaId }, where] }, select: SELECT_NOTA, orderBy: { criadoEm: "desc" },
  });
}
async function notaViva(empresaId: string, origem: OrigemNfe) {
  return (await notasDaOrigemResumo(empresaId, origem)).find((n) => nfeViva(n.status)) ?? null;
}
/**
 * A nota que ocupa a origem: em transmissão, emitida ou COM FALHA (esta vai de novo com o mesmo número; emitir outra
 * deixaria o número dela pulado na série)
 */
async function notaOcupante(empresaId: string, origem: OrigemNfe) {
  const notas = await notasDaOrigemResumo(empresaId, origem);
  return notas.find((n) => nfeViva(n.status)) ?? notas.find((n) => n.status === "REJEITADO") ?? null;
}

/* ───────── Emitente e destinatário ───────── */

export async function carregarEmitente(empresaId: string) {
  const e = await prisma.empresa.findUniqueOrThrow({
    where: { id: empresaId },
    select: { cnpj: true, inscricaoEstadual: true, estado: true, fiscal: { select: {
      status: true, emitenteCnpj: true, regimeTributario: true, municipioUf: true, codigoMunicipio: true, municipioNome: true,
      certificadoValidoAte: true, ibscbsRegimeRegular: true, ibscbsClassTribPadrao: true,
    } } },
  });
  const f = e.fiscal;
  const uf = (f?.municipioUf ?? e.estado ?? "").trim().toUpperCase() || null;
  return {
    cnpj: f?.emitenteCnpj ?? digitos(e.cnpj ?? "") ?? null,
    inscricaoEstadual: e.inscricaoEstadual,
    uf,
    regime: f?.regimeTributario ?? null,
    // fora do Simples (e do MEI) ou optante do regime regular do IBS/CBS
    ibscbsRegimeRegular: !!f?.regimeTributario && (!["SIMPLES_NACIONAL", "MEI"].includes(f.regimeTributario) || f.ibscbsRegimeRegular === true),
    ibscbsClassTribPadrao: f?.ibscbsClassTribPadrao ?? null,
    municipio: f ? { codigo: f.codigoMunicipio, nome: f.municipioNome, uf: f.municipioUf } : null,
    pendencias: pendenciasEmitenteNfe({
      status: f?.status ?? "NAO_CONFIGURADO", cnpj: f?.emitenteCnpj ?? null, regime: f?.regimeTributario ?? null,
      inscricaoEstadual: e.inscricaoEstadual, uf, certificadoValidoAte: f?.certificadoValidoAte ?? null, tokenDisponivel: sandboxDisponivel(),
    }),
  };
}
type EmitenteCarga = Awaited<ReturnType<typeof carregarEmitente>>;

async function codigoCidade(c: ClienteCarga, emitente: EmitenteCarga): Promise<string | null> {
  if (/^\d{7}$/.test(c.codigoIbge ?? "")) return c.codigoIbge;
  const cidade = c.cidade?.trim() ?? "";
  const uf = c.estado?.trim().toUpperCase() ?? "";
  if (!cidade || !/^[A-Z]{2}$/.test(uf)) return null;
  const m = emitente.municipio;
  if (m?.codigo && m.uf?.toUpperCase() === uf && normalizarNome(m.nome ?? "") === normalizarNome(cidade)) return m.codigo;
  const achado = await buscarMunicipio({ cep: c.cep, cidade, uf }).catch(() => null);
  return achado && achado.uf === uf ? achado.codigo : null;
}

export async function destinatarioDe(c: ClienteCarga, emitente: EmitenteCarga): Promise<DestinatarioNfe> {
  return {
    id: c.id, nome: c.nome, cpfCnpj: c.cpfCnpj, inscricaoEstadual: c.inscricaoEstadual, indicadorInscricaoEstadual: c.indicadorInscricaoEstadual,
    orgaoPublico: c.orgaoPublico, email: c.emailsFaturamento.find((e) => e.trim()) ?? c.email,
    endereco: c.endereco, numero: c.numero, complemento: c.complemento, bairro: c.bairro, cidade: c.cidade, estado: c.estado, cep: c.cep,
    codigoCidade: await codigoCidade(c, emitente),
  };
}

/* ───────── Itens com a tributação ───────── */

type ProdutoCarga = { id: string; codigo: number | null; sku: string | null; nome: string; unidade: string; ncm: string | null; cest: string | null; gtin: string | null;
  origemMercadoria: string | null; unidadeTributavel: string | null };

export interface ItemProposta {
  produtoId: string | null; descricao: string; quantidade: number; valorUnitario: number; valorTotal: number;
  ncm: string | null; cfop: string | null; csosn: string | null; regra: string | null;
  /** O motivo de não dar (sem produto do cadastro, sem NCM, sem regra) e onde corrigir */
  pendencia: Pendencia | null;
}

async function itensDaNota(empresaId: string, linhas: { produtoId: string | null; descricao: string; quantidade: number; valorUnitario: number }[],
  natureza: NaturezaDaRegra, dentroDoEstado: boolean, classTribPadrao: string | null) {
  const ids = [...new Set(linhas.map((l) => l.produtoId).filter((v): v is string => !!v))];
  const [produtos, regras] = await Promise.all([
    prisma.produto.findMany({ where: { empresaId, id: { in: ids } }, select: SELECT_PRODUTO }) as Promise<ProdutoCarga[]>,
    regrasDaEmpresa(empresaId),
  ]);
  const porId = new Map(produtos.map((p) => [p.id, p]));
  const itens: ItemNfe[] = [];
  const proposta: ItemProposta[] = [];
  const observacoes: string[] = [];
  for (const l of linhas) {
    const valorTotal = totalDaConta(l.quantidade, l.valorUnitario);
    const base = { produtoId: l.produtoId, descricao: l.descricao, quantidade: l.quantidade, valorUnitario: l.valorUnitario, valorTotal };
    const p = l.produtoId ? porId.get(l.produtoId) : undefined;
    if (!p) {
      proposta.push({ ...base, ncm: null, cfop: null, csosn: null, regra: null,
        pendencia: { area: "item", texto: `“${l.descricao}” não é um produto do cadastro: a NF-e precisa do NCM dele.`, chave: "sem-produto" } });
      continue;
    }
    const t = tributacaoDoItem(regras, { id: p.id, nome: p.nome, ncm: p.ncm }, natureza, dentroDoEstado);
    if (!t.ok) {
      // O produto abre na lista de Configurações › Produtos, já buscado pelo nome
      const link = t.corrigir === "produto" ? `${hrefSecaoConfig("produtos")}&q=${encodeURIComponent(p.nome)}` : hrefAbaNfeProduto("regras");
      proposta.push({ ...base, ncm: p.ncm, cfop: null, csosn: null, regra: null,
        pendencia: { area: "item", texto: t.motivo, link, rotuloLink: t.corrigir === "produto" ? "Abrir o produto" : "Abrir as regras fiscais", chave: t.corrigir } });
      continue;
    }
    const unidade = (p.unidade || "UN").trim().toUpperCase().slice(0, 6);
    itens.push({
      produtoId: p.id, codigo: String(codigoDoProduto(p) ?? p.id.slice(-8)), descricao: l.descricao || p.nome, ncm: p.ncm!, cest: p.cest,
      gtin: p.gtin, origem: p.origemMercadoria ?? "0", unidade, unidadeTributavel: p.unidadeTributavel ?? unidade,
      quantidade: l.quantidade, valorUnitario: l.valorUnitario, cfop: t.tributacao.cfop, csosn: t.tributacao.csosn,
      aliquotaCreditoSn: t.tributacao.aliquotaCreditoSn, cstPis: t.tributacao.cstPis, cstCofins: t.tributacao.cstCofins, regraId: t.tributacao.regra.id,
      ibscbsClassTrib: t.tributacao.ibscbsClassTrib ?? classTribPadrao,
    });
    if (t.tributacao.observacao) observacoes.push(t.tributacao.observacao);
    proposta.push({ ...base, ncm: formatarNcm(p.ncm), cfop: t.tributacao.cfop, csosn: t.tributacao.csosn, regra: t.tributacao.regra.nome, pendencia: null });
  }
  return { itens, proposta, observacoes };
}

/** O peso do cadastro vezes a quantidade. Falta o de algum produto: em branco (a soma parcial sairia errada na nota) */
async function pesosDosProdutos(empresaId: string, linhas: { produtoId: string | null; quantidade: number }[]) {
  const ids = [...new Set(linhas.flatMap((l) => l.produtoId ?? []))];
  const produtos = ids.length ? await prisma.produto.findMany({ where: { id: { in: ids }, empresaId }, select: { id: true, pesoLiquidoKg: true, pesoBrutoKg: true } }) : [];
  const porId = new Map(produtos.map((p) => [p.id, p]));
  const peso = (campo: "pesoLiquidoKg" | "pesoBrutoKg") => {
    const v = linhas.map((l) => { const p = l.produtoId ? porId.get(l.produtoId) : undefined; return p?.[campo] == null ? null : Number(p[campo]) * l.quantidade; });
    const total = v.reduce<number>((t, x) => t + (x ?? 0), 0);
    return v.length && v.every((x) => x != null) && total <= MAX_PESO_NFE ? Math.round(total * 1000) / 1000 : null;
  };
  return { pesoLiquido: peso("pesoLiquidoKg"), pesoBruto: peso("pesoBrutoKg") };
}

/* ───────── Proposta (a tela antes de emitir) ───────── */

export interface EntradaNfe {
  origem: OrigemNfe;
  naturezaId?: string | null;
  serieId?: string | null;
  linhas?: LinhaInformada[];
  valorFrete?: number;
  valorDesconto?: number;
  transporte?: TransporteNfe;
  informacoesComplementares?: string | null;
}

export async function montar(empresaId: string, e: EntradaNfe) {
  const carga = await carregarOrigem(empresaId, e.origem);
  const [emitente, naturezasAtivas, series] = await Promise.all([
    carregarEmitente(empresaId),
    garantirNaturezas(empresaId).then(() => prisma.naturezaOperacao.findMany({ where: { empresaId, ativo: true }, orderBy: [{ ordem: "asc" }, { nome: "asc" }] })),
    garantirSerieNfe(empresaId).then(() => prisma.nfeSerie.findMany({ where: { empresaId, ambiente: AMBIENTE_NFE_LIBERADO }, orderBy: [{ padrao: "desc" }, { serie: "asc" }] })),
  ]);
  const destinatario = await destinatarioDe(carga.cliente, emitente);
  // A escolhida na tela da nota; senão, a da venda; senão, a que o cadastro do cliente sugere
  const escolhida = e.naturezaId || carga.naturezaId;
  const naturezasTodas = naturezasAtivas.filter(naturezaDeVenda);
  const escolheuDevolucao = naturezasAtivas.some((n) => n.id === escolhida && !naturezaDeVenda(n));
  const natureza = (escolhida ? naturezasTodas.find((n) => n.id === escolhida) : null) ?? naturezaSugerida(naturezasTodas, destinatario);
  const escolhaSerie = serieDaEmissao(series, e.serieId ?? undefined);
  const dentroDoEstado = !!emitente.uf && emitente.uf === (destinatario.estado ?? "").trim().toUpperCase();

  // Linhas: do orçamento (fixas) ou as informadas na receita sem orçamento
  const linhas = carga.linhasDaOrigem
    ? carga.linhas.map((l) => ({ produtoId: l.produtoId, descricao: l.descricao, quantidade: Number(l.quantidade), valorUnitario: unitarioDaNota(Number(l.quantidade), Number(l.valorUnitario), Number(l.valorTotal)) }))
    : await linhasInformadas(empresaId, e.linhas ?? []);
  const { itens, proposta, observacoes } = natureza
    ? await itensDaNota(empresaId, linhas, natureza, dentroDoEstado, emitente.ibscbsClassTribPadrao)
    : { itens: [] as ItemNfe[], proposta: [] as ItemProposta[], observacoes: [] as string[] };
  // Sem texto da tela (null), vale o da natureza e a observação da venda. O texto editado vale como está, vazio inclusive;
  // a observação da regra fiscal entra sempre
  const editado = e.informacoesComplementares ?? null;
  const informacoes = juntarInformacoes(editado ?? natureza?.informacoesComplementares, [...observacoes, ...(editado === null && carga.observacaoNota?.trim() ? [carga.observacaoNota.trim()] : [])]);
  const valores = valoresDaNota(proposta.map((p) => ({ quantidade: p.quantidade, valorUnitario: p.valorUnitario })), e.valorFrete ?? carga.frete, e.valorDesconto ?? (e.linhas ? 0 : carga.desconto));
  const pesos = await pesosDosProdutos(empresaId, linhas);
  const transporte: TransporteNfe = e.transporte ?? { modalidadeFrete: valores.valorFrete > 0 ? 0 : 9, ...pesos };

  const pendencias: Pendencia[] = [
    ...emitente.pendencias,
    ...pendenciasDestinatario(destinatario),
    ...(!natureza ? [{ area: "nota" as const, texto: "Nenhuma natureza de operação ativa. Crie uma em NF-e de produto.", link: LINK_NFE_PRODUTO, rotuloLink: "Abrir NF-e de produto" }] : []),
    ...(escolheuDevolucao ? [{ area: "nota" as const, texto: "A natureza do tipo Devolução não vale na nota da venda. Escolha outra natureza." }] : []),
    ...(!escolhaSerie.ok ? [{ area: "nota" as const, texto: escolhaSerie.motivo, link: hrefAbaNfeProduto("series"), rotuloLink: "Abrir Série e numeração" }] : []),
    ...(!linhas.length ? [{ area: "item" as const, texto: carga.linhasDaOrigem ? "Sem produtos para a nota." : "Informe os produtos da nota.", chave: "sem-itens" }] : []),
    ...proposta.flatMap((p) => (p.pendencia ? [p.pendencia] : [])),
    ...errosTransporte(transporte, valores.valorFrete).map((texto) => ({ area: "nota" as const, texto })),
    ...((e.informacoesComplementares ?? "").length > 2000 ? [{ area: "nota" as const, texto: "Informações complementares: até 2.000 caracteres." }] : []),
  ];
  const avisos: string[] = [];
  if (carga.valorReceita != null && linhas.length && Math.abs(valores.valorTotal - carga.valorReceita) >= 0.01) {
    avisos.push(`O total da nota (${formatarMoeda(valores.valorTotal)}) é diferente do valor da receita (${formatarMoeda(carga.valorReceita)}).`);
  }
  return { carga, emitente, destinatario, natureza, naturezasTodas, series, escolhaSerie, itens, proposta, valores, transporte, pesos, pendencias, avisos, informacoes };
}

/** Os produtos informados na tela (só os da empresa; quantidade e preço positivos) */
async function linhasInformadas(empresaId: string, linhas: LinhaInformada[]) {
  const ids = [...new Set(linhas.map((l) => l.produtoId))];
  const nomes = new Map((await prisma.produto.findMany({ where: { empresaId, id: { in: ids } }, select: { id: true, nome: true } })).map((p) => [p.id, p.nome]));
  return linhas.map((l) => ({
    produtoId: nomes.has(l.produtoId) ? l.produtoId : null,
    descricao: nomes.get(l.produtoId) ?? "Produto não encontrado. Atualize a página.",
    quantidade: l.quantidade, valorUnitario: l.valorUnitario,
  }));
}

export async function propostaNfe(empresaId: string, e: EntradaNfe) {
  const m = await montar(empresaId, e);
  const ocupante = await notaOcupante(empresaId, e.origem);
  return {
    origem: { ...e.origem, rotulo: m.carga.rotulo, link: m.carga.link, linhasDaOrigem: m.carga.linhasDaOrigem, valorReceita: m.carga.valorReceita },
    notaExistente: ocupante,
    destinatario: {
      id: m.destinatario.id, nome: m.destinatario.nome, cpfCnpj: m.destinatario.cpfCnpj ?? "", uf: (m.destinatario.estado ?? "").toUpperCase(),
      email: m.destinatario.email ?? null, indicadorIe: indicadorIe(m.destinatario), orgaoPublico: !!m.destinatario.orgaoPublico,
    },
    naturezas: m.naturezasTodas.map((n) => ({ id: n.id, nome: n.nome, tipo: n.tipo })),
    naturezaId: m.natureza?.id ?? null,
    series: m.series.filter((s) => s.ativo).map((s) => ({ id: s.id, serie: s.serie, proximoNumero: s.proximoNumero, padrao: s.padrao })),
    serieId: m.escolhaSerie.ok ? m.escolhaSerie.serie.id : null,
    itens: m.proposta,
    valores: { valorProdutos: m.valores.valorProdutos, valorFrete: m.valores.valorFrete, valorDesconto: m.valores.valorDesconto, valorTotal: m.valores.valorTotal },
    pendencias: m.pendencias,
    avisos: m.avisos,
    informacoesComplementares: m.informacoes,
    pesos: m.pesos,
    ambiente: AMBIENTE_NFE_LIBERADO,
  };
}

/* ───────── Emitir ───────── */

/** O idIntegracao do envio: o `id` na primeira vez; "id-N" na N-ésima de novo (o PlugNotas guarda a rejeitada) */
export const idIntegracaoNfe = (n: { id: string; tentativa: number }) => (n.tentativa > 0 ? `${n.id}-${n.tentativa}` : n.id);

const SELECT_NOTA = {
  id: true, tentativa: true, status: true, serie: true, numero: true, chave: true, protocolo: true, motivo: true, autorizadaEm: true,
  plugnotasId: true, valorTotal: true, destNome: true, origem: true, contaReceberId: true, orcamentoId: true, consultas: true, criadoEm: true,
  // PR4: o cancelamento e as cartas de correção (a última primeiro)
  cancelamentoStatus: true, cancelamentoJustificativa: true, cancelamentoMotivo: true, cancelamentoPedidoEm: true, canceladaEm: true,
  // A venda cancelada junto com a nota (ou o porquê de não ter sido)
  cancelamentoEfeitos: true, cancelamentoEfeitosEm: true,
  eventos: { where: { tipo: "VENDA" }, select: { status: true, mensagem: true }, orderBy: { criadoEm: "desc" }, take: 1 },
  correcoes: { select: { id: true, sequencia: true, correcao: true, status: true, motivo: true, criadoEm: true }, orderBy: { sequencia: "desc" } },
} as const;
export { SELECT_NOTA };

/** No histórico do envio: o texto complementar não foi editado. Sem a marca, o "Enviar de novo" mantém o que está na nota */
const TEXTO_PADRAO = "Texto complementar da natureza";
const comMarca = (mensagem: string, padrao: boolean) => (padrao ? `${mensagem}. ${TEXTO_PADRAO}` : mensagem);

export async function emitirNfeProduto(empresaId: string, usuarioId: string | null, e: EntradaNfe) {
  const ocupante = await notaOcupante(empresaId, e.origem);
  if (ocupante) {
    throw new ErroNfe(ocupante.status === "CONCLUIDO" ? "Esta origem já tem NF-e emitida."
      : ocupante.status === "REJEITADO" ? "Esta origem tem uma NF-e com falha: envie de novo, com o mesmo número."
      : "Esta origem já tem uma NF-e em transmissão.", 409);
  }
  const m = await montar(empresaId, e);
  if (m.pendencias.length) throw new ErroNfe("Corrija o que falta antes de emitir.", 422, m.pendencias);
  const natureza = m.natureza!;
  const serie = m.escolhaSerie.ok ? m.escolhaSerie.serie : null;
  if (!serie) throw new ErroNfe("Escolha a série da nota.", 422);
  const d = m.destinatario;
  const t = m.transporte;
  const levaIbsCbs = m.emitente.ibscbsRegimeRegular ? (m.itens.find((i) => i.ibscbsClassTrib)?.ibscbsClassTrib ?? null) : null;

  // O número sai da série na MESMA transação que grava a nota: se a gravação falhar, o número volta
  const nota = await prisma.$transaction(async (tx) => {
    // Caçada NF-e N-2: duas emissões juntas da mesma origem (duas abas, o lote e a avulsa) passavam pela conferência de
    // cima e gastavam dois números. A origem fica travada até a nota ser gravada, e a conferência é refeita aqui dentro
    // (o orçamento antes da receita, sempre na mesma ordem)
    if (m.carga.orcamentoId) await tx.$queryRaw`SELECT 1 FROM "orcamentos" WHERE "id" = ${m.carga.orcamentoId} FOR UPDATE`;
    if (m.carga.contaReceberId) await tx.$queryRaw`SELECT 1 FROM "contas_receber" WHERE "id" = ${m.carga.contaReceberId} FOR UPDATE`;
    const jaTem = await tx.notaFiscalProduto.findMany({ where: { AND: [{ empresaId }, await filtroDaOrigem(empresaId, e.origem)] }, select: { status: true } });
    if (jaTem.some((x) => nfeViva(x.status) || x.status === "REJEITADO")) throw new ErroNfe("Esta origem já tem uma NF-e em transmissão.", 409);
    const r = await reservarNumeroNfe(empresaId, serie.id, tx);
    if (!r.ok) throw new ErroNfe(r.erro, r.status);
    return tx.notaFiscalProduto.create({
      data: {
        empresaId, clienteId: d.id, contaReceberId: m.carga.contaReceberId, orcamentoId: m.carga.orcamentoId, origem: e.origem.tipo,
        ambiente: r.ambiente, status: "ENVIANDO", naturezaId: natureza.id, naturezaNome: natureza.nome,
        finalidade: finalidadeDaNatureza(natureza.tipo), consumidorFinal: natureza.consumidorFinal || indicadorIe(d) === 9,
        serieId: serie.id, serie: r.serie, numero: r.numero,
        destCpfCnpj: digitos(d.cpfCnpj ?? ""), destNome: d.nome.trim(), destInscricaoEstadual: d.inscricaoEstadual?.trim() || null,
        destIndicadorIe: indicadorIe(d), destEmail: d.email?.trim() || null, destUf: (d.estado ?? "").trim().toUpperCase(),
        valorProdutos: m.valores.valorProdutos, valorFrete: m.valores.valorFrete, valorDesconto: m.valores.valorDesconto, valorTotal: m.valores.valorTotal,
        modalidadeFrete: t.modalidadeFrete, transpNome: t.transpNome?.trim() || null, transpCpfCnpj: digitos(t.transpCpfCnpj ?? "") || null,
        transpInscricaoEstadual: t.transpInscricaoEstadual?.trim() || null, transpEndereco: t.transpEndereco?.trim() || null,
        transpCidade: t.transpCidade?.trim() || null, transpUf: t.transpUf?.trim().toUpperCase() || null,
        volumesQuantidade: t.volumesQuantidade ?? null, volumesEspecie: t.volumesEspecie?.trim() || null,
        pesoLiquido: t.pesoLiquido ?? null, pesoBruto: t.pesoBruto ?? null,
        informacoesComplementares: m.informacoes,
        ibscbsClassTrib: levaIbsCbs, emitidaPorId: usuarioId,
        itens: { create: m.itens.map((i, k) => ({
          produtoId: i.produtoId, ordem: k, codigo: i.codigo, descricao: i.descricao, ncm: i.ncm, cest: i.cest, gtin: i.gtin, origem: i.origem,
          cfop: i.cfop, csosn: i.csosn, aliquotaCreditoSn: i.aliquotaCreditoSn, cstPis: i.cstPis, cstCofins: i.cstCofins, regraId: i.regraId, unidade: i.unidade,
          unidadeTributavel: i.unidadeTributavel, quantidade: i.quantidade, valorUnitario: i.valorUnitario,
          valorTotal: m.valores.itens[k].valorTotal, valorFrete: m.valores.itens[k].valorFrete, valorDesconto: m.valores.itens[k].valorDesconto,
        })) },
        eventos: { create: { usuarioId, tipo: "ENVIO", status: "ENVIANDO", mensagem: comMarca(`Série ${r.serie}, nº ${r.numero}`, e.informacoesComplementares == null) } },
      },
      select: { id: true },
    });
  });
  return enviar(empresaId, nota.id, usuarioId);
}

/** Monta o corpo a partir do que foi GRAVADO e manda ao PlugNotas; grava o resultado */
export async function enviar(empresaId: string, notaId: string, usuarioId: string | null) {
  const n = await prisma.notaFiscalProduto.findFirstOrThrow({
    where: { id: notaId, empresaId },
    include: { itens: { orderBy: { ordem: "asc" } }, cliente: { select: SELECT_CLIENTE }, contaReceber: { select: { formaPagamento: true } } },
  });
  const emitente = await carregarEmitente(empresaId);
  const natureza = n.naturezaId ? await prisma.naturezaOperacao.findFirst({ where: { id: n.naturezaId, empresaId }, select: { tipo: true } }) : null;
  const destinatario: DestinatarioNfe = {
    ...(await destinatarioDe(n.cliente as ClienteCarga, emitente)),
    cpfCnpj: n.destCpfCnpj, nome: n.destNome, inscricaoEstadual: n.destInscricaoEstadual, email: n.destEmail,
    indicadorInscricaoEstadual: n.destIndicadorIe === 1 ? "CONTRIBUINTE" : n.destIndicadorIe === 2 ? "ISENTO" : "NAO_CONTRIBUINTE",
  };
  const itens: ItemNfe[] = n.itens.map((i) => ({
    produtoId: i.produtoId, codigo: i.codigo, descricao: i.descricao, ncm: i.ncm, cest: i.cest, gtin: i.gtin, origem: i.origem,
    unidade: i.unidade, unidadeTributavel: i.unidadeTributavel, quantidade: Number(i.quantidade), valorUnitario: Number(i.valorUnitario),
    cfop: i.cfop, csosn: i.csosn, aliquotaCreditoSn: i.aliquotaCreditoSn != null ? Number(i.aliquotaCreditoSn) : null,
    cstPis: i.cstPis, cstCofins: i.cstCofins, regraId: i.regraId, ibscbsClassTrib: n.ibscbsClassTrib,
  }));
  const corpo = corpoNfePlugNotas({
    id: idIntegracaoNfe(n),
    emitenteCnpj: emitente.cnpj ?? "", naturezaNome: n.naturezaNome, tipoNatureza: natureza?.tipo ?? (n.finalidade === 4 ? "DEVOLUCAO" : "VENDA"),
    finalidade: n.finalidade, consumidorFinal: n.consumidorFinal, serie: n.serie, numero: n.numero, destinatario, itens,
    valores: {
      itens: n.itens.map((i) => ({ valorTotal: Number(i.valorTotal), valorFrete: Number(i.valorFrete), valorDesconto: Number(i.valorDesconto) })),
      valorProdutos: Number(n.valorProdutos), valorFrete: Number(n.valorFrete), valorDesconto: Number(n.valorDesconto), valorTotal: Number(n.valorTotal),
    },
    transporte: {
      modalidadeFrete: n.modalidadeFrete, transpNome: n.transpNome, transpCpfCnpj: n.transpCpfCnpj, transpInscricaoEstadual: n.transpInscricaoEstadual,
      transpEndereco: n.transpEndereco, transpCidade: n.transpCidade, transpUf: n.transpUf, volumesQuantidade: n.volumesQuantidade,
      volumesEspecie: n.volumesEspecie, pesoLiquido: n.pesoLiquido != null ? Number(n.pesoLiquido) : null, pesoBruto: n.pesoBruto != null ? Number(n.pesoBruto) : null,
    },
    formaPagamento: n.contaReceber?.formaPagamento ?? null,
    informacoesComplementares: n.informacoesComplementares,
    ibscbsRegimeRegular: !!n.ibscbsClassTrib,
    entrada: n.entrada, chaveReferenciada: n.chaveReferenciada,
  });
  try {
    await ligarNfeNoEmitente(digitos(emitente.cnpj ?? ""), digitos(emitente.inscricaoEstadual ?? ""));
    const r = await emitirNfe(corpo);
    await prisma.notaFiscalProduto.update({
      where: { id: n.id },
      data: { status: "PROCESSANDO", plugnotasId: r.id, protocolo: r.protocolo, motivo: null,
        eventos: { create: { usuarioId, tipo: "ENVIO", status: "PROCESSANDO", mensagem: "Recebida pelo PlugNotas" } } },
    });
  } catch (err) {
    if (!(err instanceof ErroPlugNotas)) throw err;
    const motivo = mensagemLimpa(err.message);
    // Sem resposta (rede, tempo, 5xx): pode ter chegado. Fica em transmissão; a consulta pelo nosso id decide
    const status: StatusNfe = err.incerto ? "ENVIANDO" : "REJEITADO";
    await prisma.notaFiscalProduto.update({
      where: { id: n.id },
      data: { status, motivo, eventos: { create: { usuarioId, tipo: "ERRO", status, mensagem: motivo } } },
    });
  }
  return prisma.notaFiscalProduto.findUniqueOrThrow({ where: { id: n.id }, select: SELECT_NOTA });
}

/* ───────── Consultar e reenviar ───────── */

export async function consultarNfeProduto(empresaId: string, notaId: string, usuarioId: string | null) {
  const n = await prisma.notaFiscalProduto.findFirst({ where: { id: notaId, empresaId }, select: { ...SELECT_NOTA, empresa: { select: { fiscal: { select: { emitenteCnpj: true } } } } } });
  if (!n) throw new ErroNfe("Nota não encontrada. Atualize a página.", 404);
  const { empresa, ...nota } = n;
  if (!aguardandoNfe(nota.status)) {
    // emitida: o que pode estar pendente é o cancelamento ou a carta de correção (PR4)
    if (await atualizarEventosPendentes(nota, usuarioId)) return prisma.notaFiscalProduto.findUniqueOrThrow({ where: { id: nota.id }, select: SELECT_NOTA });
    return nota;
  }
  const cnpj = empresa.fiscal?.emitenteCnpj ?? "";
  let resumo: Record<string, unknown> | null;
  try {
    resumo = await consultarNfe({ id: nota.plugnotasId, idIntegracao: idIntegracaoNfe(nota), cnpj });
  } catch (err) {
    if (!(err instanceof ErroPlugNotas)) throw err;
    await prisma.notaFiscalProduto.update({ where: { id: nota.id }, data: { consultas: { increment: 1 }, ultimaConsultaEm: new Date() } });
    throw new ErroNfe(mensagemLimpa(err.message), err.status >= 500 ? 502 : 422);
  }
  const status = statusDoResumo(resumo);
  const txt = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");
  // A rejeição da SEFAZ vem em linguagem de sistema; o PlugNotas manda junto, quando tem, como se resolve
  const mensagem = juntarAjuda(mensagemLimpa(txt(resumo?.mensagem)), mensagemLimpa(txt(resumo?.mensagemAjuda)));
  // Não achada pelo nosso id depois de um envio sem resposta: não chegou. Volta como falha, para enviar de novo
  const naoChegou = !resumo && nota.status === "ENVIANDO" && !nota.plugnotasId;
  const novo: StatusNfe = naoChegou ? "REJEITADO" : status ?? (nota.status as StatusNfe);
  const mudou = novo !== nota.status;
  await prisma.notaFiscalProduto.update({
    where: { id: nota.id },
    data: {
      status: novo, consultas: { increment: 1 }, ultimaConsultaEm: new Date(),
      ...(resumo && txt(resumo.id) && !nota.plugnotasId ? { plugnotasId: txt(resumo.id) } : {}),
      ...(txt(resumo?.chave) ? { chave: txt(resumo!.chave).slice(0, 44) } : {}),
      ...(txt(resumo?.protocolo) ? { protocolo: txt(resumo!.protocolo) } : {}),
      ...(novo === "CONCLUIDO" ? { autorizadaEm: instanteDaAutorizacao(resumo?.dataAutorizacao), motivo: null } : {}),
      ...(novo === "REJEITADO" || novo === "DENEGADO" ? { motivo: naoChegou ? "O PlugNotas não recebeu a nota. Envie de novo." : mensagem || "A SEFAZ recusou a nota, sem dizer o motivo." } : {}),
      ...(mudou ? { eventos: { create: { usuarioId, tipo: "STATUS", status: novo, mensagem: mensagem || null } } } : {}),
    },
  });
  // A venda só de produtos: a fatura fica com a nota emitida. Falha aqui não derruba a consulta
  if (mudou && novo === "CONCLUIDO") await concluirFaturaDaNfe(nota.id).catch((e) => console.error("[nfe] concluir a fatura da nota", nota.id, e));
  return prisma.notaFiscalProduto.findUniqueOrThrow({ where: { id: nota.id }, select: SELECT_NOTA });
}

/**
 * A nota com falha vai de novo, com o MESMO número (a rejeição não gasta o número na SEFAZ), depois de corrigido o que
 * faltava: os itens e a tributação são refeitos a partir da origem e das regras de agora.
 */
export async function reenviarNfeProduto(empresaId: string, notaId: string, usuarioId: string | null, e: Omit<EntradaNfe, "origem" | "serieId">) {
  const n = await prisma.notaFiscalProduto.findFirst({
    where: { id: notaId, empresaId },
    select: {
      id: true, status: true, origem: true, contaReceberId: true, orcamentoId: true, serieId: true, naturezaId: true,
      valorFrete: true, valorDesconto: true, modalidadeFrete: true, transpNome: true, transpCpfCnpj: true, transpInscricaoEstadual: true,
      transpEndereco: true, transpCidade: true, transpUf: true, volumesQuantidade: true, volumesEspecie: true, pesoLiquido: true, pesoBruto: true,
      informacoesComplementares: true,
      itens: { select: { produtoId: true, quantidade: true, valorUnitario: true }, orderBy: { ordem: "asc" } },
      eventos: { where: { tipo: "ENVIO", status: "ENVIANDO" }, select: { mensagem: true }, orderBy: { criadoEm: "desc" }, take: 1 },
    },
  });
  if (!n) throw new ErroNfe("Nota não encontrada. Atualize a página.", 404);
  if (n.status !== "REJEITADO") throw new ErroNfe("Só a nota com falha vai de novo.", 409);
  // A devolução parte da nota devolvida, não de uma venda: quem a refaz é lib/nfe/devolucao-nfe-server
  if (n.origem === "DEVOLUCAO") throw new ErroNfe("A devolução vai de novo pela lista de notas.", 409);
  const origem: OrigemNfe = n.origem === "ORCAMENTO" ? { tipo: "ORCAMENTO", id: n.orcamentoId ?? "" } : { tipo: "RECEITA", id: n.contaReceberId ?? "" };
  if (!origem.id) throw new ErroNfe("A origem desta nota não existe mais.", 422);
  const outra = await notaViva(empresaId, origem);
  if (outra) throw new ErroNfe("Esta origem já tem outra NF-e em transmissão ou emitida.", 409);
  // O que a tela não mandou fica como estava na nota (o "Enviar de novo" só refaz a partir dos cadastros corrigidos)
  const num = (v: unknown) => (v == null ? null : Number(v));
  // O texto editado na emissão vale como foi, vazio inclusive; o que não foi editado acompanha a natureza de agora
  const textoPadrao = e.informacoesComplementares == null && !!n.eventos[0]?.mensagem?.endsWith(TEXTO_PADRAO);
  const m = await montar(empresaId, {
    origem, serieId: n.serieId,
    naturezaId: e.naturezaId ?? n.naturezaId,
    linhas: e.linhas ?? n.itens.flatMap((i) => (i.produtoId ? [{ produtoId: i.produtoId, quantidade: Number(i.quantidade), valorUnitario: Number(i.valorUnitario) }] : [])),
    valorFrete: e.valorFrete ?? Number(n.valorFrete),
    valorDesconto: e.valorDesconto ?? Number(n.valorDesconto),
    transporte: e.transporte ?? {
      modalidadeFrete: n.modalidadeFrete, transpNome: n.transpNome, transpCpfCnpj: n.transpCpfCnpj, transpInscricaoEstadual: n.transpInscricaoEstadual,
      transpEndereco: n.transpEndereco, transpCidade: n.transpCidade, transpUf: n.transpUf, volumesQuantidade: n.volumesQuantidade,
      volumesEspecie: n.volumesEspecie, pesoLiquido: num(n.pesoLiquido), pesoBruto: num(n.pesoBruto),
    },
    informacoesComplementares: e.informacoesComplementares ?? (textoPadrao ? null : n.informacoesComplementares ?? ""),
  });
  // a série já está escolhida (o número é desta nota): a falta de série padrão não impede
  const pendencias = m.pendencias.filter((p) => !(p.area === "nota" && p.link === hrefAbaNfeProduto("series")));
  if (pendencias.length) throw new ErroNfe("Corrija o que falta antes de enviar de novo.", 422, pendencias);
  const natureza = m.natureza!;
  const d = m.destinatario;
  const t = m.transporte;
  await prisma.$transaction(async (tx) => {
    // Caçada NF-e N-2: dois "Enviar de novo" juntos mandavam a mesma nota duas vezes. Só um pega a nota com falha
    const pegou = await tx.notaFiscalProduto.updateMany({ where: { id: n.id, empresaId, status: "REJEITADO" }, data: { status: "ENVIANDO" } });
    if (!pegou.count) throw new ErroNfe("Esta nota já foi enviada de novo.", 409);
    await tx.notaFiscalProdutoItem.deleteMany({ where: { notaId: n.id } });
    await tx.notaFiscalProduto.update({
      where: { id: n.id },
      data: {
        status: "ENVIANDO", motivo: null, plugnotasId: null, protocolo: null, chave: null, tentativa: { increment: 1 }, naturezaId: natureza.id, naturezaNome: natureza.nome,
        finalidade: finalidadeDaNatureza(natureza.tipo), consumidorFinal: natureza.consumidorFinal || indicadorIe(d) === 9,
        destCpfCnpj: digitos(d.cpfCnpj ?? ""), destNome: d.nome.trim(), destInscricaoEstadual: d.inscricaoEstadual?.trim() || null,
        destIndicadorIe: indicadorIe(d), destEmail: d.email?.trim() || null, destUf: (d.estado ?? "").trim().toUpperCase(),
        valorProdutos: m.valores.valorProdutos, valorFrete: m.valores.valorFrete, valorDesconto: m.valores.valorDesconto, valorTotal: m.valores.valorTotal,
        modalidadeFrete: t.modalidadeFrete, transpNome: t.transpNome?.trim() || null, transpCpfCnpj: digitos(t.transpCpfCnpj ?? "") || null,
        transpInscricaoEstadual: t.transpInscricaoEstadual?.trim() || null, transpEndereco: t.transpEndereco?.trim() || null,
        transpCidade: t.transpCidade?.trim() || null, transpUf: t.transpUf?.trim().toUpperCase() || null,
        volumesQuantidade: t.volumesQuantidade ?? null, volumesEspecie: t.volumesEspecie?.trim() || null,
        pesoLiquido: t.pesoLiquido ?? null, pesoBruto: t.pesoBruto ?? null,
        informacoesComplementares: m.informacoes,
        itens: { create: m.itens.map((i, k) => ({
          produtoId: i.produtoId, ordem: k, codigo: i.codigo, descricao: i.descricao, ncm: i.ncm, cest: i.cest, gtin: i.gtin, origem: i.origem,
          cfop: i.cfop, csosn: i.csosn, aliquotaCreditoSn: i.aliquotaCreditoSn, cstPis: i.cstPis, cstCofins: i.cstCofins, regraId: i.regraId, unidade: i.unidade,
          unidadeTributavel: i.unidadeTributavel, quantidade: i.quantidade, valorUnitario: i.valorUnitario,
          valorTotal: m.valores.itens[k].valorTotal, valorFrete: m.valores.itens[k].valorFrete, valorDesconto: m.valores.itens[k].valorDesconto,
        })) },
        eventos: { create: { usuarioId, tipo: "ENVIO", status: "ENVIANDO", mensagem: comMarca("Enviada de novo", textoPadrao) } },
      },
    });
  });
  return enviar(empresaId, n.id, usuarioId);
}

/** Uma nota, como a tela mostra (depois de cancelar ou corrigir) */
export async function notaNfe(empresaId: string, notaId: string) {
  const n = await prisma.notaFiscalProduto.findFirst({ where: { id: notaId, empresaId }, select: SELECT_NOTA });
  if (!n) throw new ErroNfe("Nota não encontrada. Atualize a página.", 404);
  return n;
}

/** As NF-e de uma origem (a tela mostra a última e o histórico) */
export async function notasDaOrigem(empresaId: string, origem: OrigemNfe) {
  const where = await filtroDaOrigem(empresaId, origem);
  return prisma.notaFiscalProduto.findMany({ where: { AND: [{ empresaId }, where] }, select: SELECT_NOTA, orderBy: { criadoEm: "desc" }, take: 10 });
}
