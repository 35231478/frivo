/**
 * NF-e de produto (PR3): o que é PURO na emissão — status, destinatário (indicador da IE), pendências, valores
 * (frete e desconto rateados em centavos exatos), pagamento e o corpo do POST /nfe do PlugNotas. Sem Prisma: usado
 * pelo servidor (lib/nfe/emissao-nfe-server), pela tela e pelos testes.
 *
 * Nesta fase a nota sai só em homologação (sandbox) e só para o Simples Nacional (CSOSN, CRT 1): a regra fiscal do
 * PR1 dá o CFOP, o CSOSN e os CST de PIS e COFINS de cada item.
 *
 * Reforma tributária (IBS/CBS), no padrão da NFS-e: a classificação (cClassTrib, o CST são os 3 primeiros dígitos) vai
 * no item só quando a empresa apura pelo regime regular; o Simples Nacional, nesta fase, vai sem o grupo.
 */
import { round2 as arredondar } from "@/lib/arredondar";
import { cnpjValido, cpfValido, digitos } from "@/lib/documento";
import { ratearDesconto, type Pendencia } from "@/lib/nfse/nota";
import { separarLogradouro } from "@/lib/nfse/regras";
import { formatarNumeroNfe, formatarSerieNfe } from "@/lib/nfe/serie-nfe";
import { chaveDiaBR, inicioDiaBR, instanteBR } from "@/lib/fuso";

/* ───────── Status ───────── */

export const STATUS_NFE = ["ENVIANDO", "PROCESSANDO", "CONCLUIDO", "REJEITADO", "DENEGADO", "CANCELADO"] as const;
export type StatusNfe = (typeof STATUS_NFE)[number];
export const LABEL_STATUS_NFE: Record<StatusNfe, string> = {
  ENVIANDO: "Em transmissão", PROCESSANDO: "Em transmissão", CONCLUIDO: "Emitida",
  REJEITADO: "Falha na emissão", DENEGADO: "Denegada", CANCELADO: "Cancelada",
};
/** Ainda esperando a SEFAZ: a tela consulta de novo */
export const aguardandoNfe = (s: string) => s === "ENVIANDO" || s === "PROCESSANDO";
/** A nota ocupa a origem (não deixa emitir outra para a mesma receita ou orçamento) */
export const nfeViva = (s: string) => s === "ENVIANDO" || s === "PROCESSANDO" || s === "CONCLUIDO";

/** O status do resumo do PlugNotas (CONCLUIDO, REJEITADO, DENEGADO, CANCELADO; o resto = ainda processando) */
export function statusDoResumo(r: Record<string, unknown> | null): StatusNfe | null {
  const s = typeof r?.status === "string" ? r.status.trim().toUpperCase() : "";
  if (s === "CONCLUIDO" || s === "AUTORIZADO" || s === "AUTORIZADA") return "CONCLUIDO";
  if (s === "REJEITADO" || s === "REJEITADA" || s === "ERRO") return "REJEITADO";
  if (s === "DENEGADO" || s === "DENEGADA") return "DENEGADO";
  if (s === "CANCELADO" || s === "CANCELADA") return "CANCELADO";
  if (s) return "PROCESSANDO";
  return null;
}

/** Data do resumo ("29/10/2020" ou ISO) → Date; inválida = null */
export function dataDoResumo(v: unknown): Date | null {
  const s = typeof v === "string" ? v.trim() : "";
  const br = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(s);
  const d = br ? new Date(Date.UTC(+br[3], +br[2] - 1, +br[1], 15)) : /^\d{4}-\d{2}-\d{2}/.test(s) ? new Date(s) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
}

/**
 * Caçada NF-e N-4: o instante da autorização, de onde conta o prazo de cancelamento. O resumo do PlugNotas pode vir só
 * com a data ("22/12/2026"), e o meio-dia de `dataDoResumo` esticava o prazo até 11 h além do real (a SEFAZ recusava).
 * Com a hora, vale a hora (de Brasília). Só com a data, vale o instante da consulta quando é do mesmo dia (ela vem logo
 * depois da autorização); senão, o início do dia, que nunca passa do prazo.
 */
export function instanteDaAutorizacao(v: unknown, agora: Date = new Date()): Date {
  const s = typeof v === "string" ? v.trim() : "";
  const br = /^(\d{2})\/(\d{2})\/(\d{4})(?:[ T](\d{2}):(\d{2}))?/.exec(s);
  if (!br) return dataDoResumo(v) ?? agora;
  const [ano, mes, dia] = [+br[3], +br[2] - 1, +br[1]];
  if (br[4]) return instanteBR(ano, mes, dia, +br[4], +br[5]);
  const inicio = inicioDiaBR(ano, mes, dia);
  if (Number.isNaN(inicio.getTime())) return agora;
  return chaveDiaBR(agora) === chaveDiaBR(inicio) && agora >= inicio ? agora : inicio;
}

/** "Série 001, nº 000.000.123" */
export const rotuloNumeroNfe = (serie: number, numero: number) => `Série ${formatarSerieNfe(serie)}, nº ${formatarNumeroNfe(numero)}`;
/** PR7: a coluna "Série - NF" da central (001 - 250) */
export const rotuloSerieNf = (serie: number, numero: number) => `${formatarSerieNfe(serie)} - ${Math.trunc(numero)}`;

/* ───────── Destinatário ───────── */

export interface DestinatarioNfe {
  id: string; nome: string; cpfCnpj: string | null;
  inscricaoEstadual?: string | null;
  /** CONTRIBUINTE | ISENTO | NAO_CONTRIBUINTE (cadastro do cliente); vazio = decide pela IE */
  indicadorInscricaoEstadual?: string | null;
  orgaoPublico?: boolean | null;
  email?: string | null;
  endereco?: string | null; numero?: string | null; complemento?: string | null; bairro?: string | null;
  cidade?: string | null; estado?: string | null; cep?: string | null;
  /** Código IBGE da cidade; null = não achado */
  codigoCidade: string | null;
}

/** indIEDest: 1 contribuinte (com IE), 2 isento, 9 não contribuinte. Sem indicador no cadastro, decide pela IE. */
export function indicadorIe(d: Pick<DestinatarioNfe, "inscricaoEstadual" | "indicadorInscricaoEstadual">): 1 | 2 | 9 {
  const ie = (d.inscricaoEstadual ?? "").trim().toUpperCase();
  if (d.indicadorInscricaoEstadual === "ISENTO" || ie === "ISENTO") return 2;
  if (d.indicadorInscricaoEstadual === "NAO_CONTRIBUINTE") return 9;
  if (d.indicadorInscricaoEstadual === "CONTRIBUINTE") return 1;
  return digitos(ie) ? 1 : 9;
}

const LINK_CLIENTE = (id: string) => `/clientes/${id}/editar`;
/** A ficha do fornecedor que não é cliente (a do que é cliente é a do cliente) */
export const LINK_FORNECEDOR = (id: string) => `/clientes/fornecedor/${id}`;

/** `fornecedor`: na nota avulsa, o cadastro é o de um fornecedor que não é cliente */
export function pendenciasDestinatario(d: DestinatarioNfe, quem: "cliente" | "fornecedor" = "cliente"): Pendencia[] {
  const p: Pendencia[] = [];
  const add = (texto: string) => p.push({
    area: "tomador", texto: quem === "cliente" ? texto : texto.replace(/cliente/g, "fornecedor"),
    link: quem === "cliente" ? LINK_CLIENTE(d.id) : LINK_FORNECEDOR(d.id), rotuloLink: quem === "cliente" ? "Editar o cliente" : "Abrir o fornecedor",
  });
  const doc = digitos(d.cpfCnpj ?? "");
  if (!doc) add("CPF ou CNPJ do cliente.");
  else if (!(doc.length === 11 ? cpfValido(doc) : doc.length === 14 ? cnpjValido(doc) : false)) add("CPF/CNPJ do cliente inválido.");
  if (!d.nome?.trim()) add("Nome / razão social do cliente.");
  const falta = ([[d.endereco, "logradouro"], [d.numero, "número"], [d.bairro, "bairro"], [d.cidade, "cidade"]] as const)
    .filter(([v]) => !v?.toString().trim()).map(([, n]) => n as string);
  if (!/^[A-Za-z]{2}$/.test((d.estado ?? "").trim())) falta.push("UF");
  if (digitos(d.cep ?? "").length !== 8) falta.push("CEP");
  if (falta.length) add(`Endereço do cliente: ${falta.join(", ")}.`);
  else if (!/^\d{7}$/.test(d.codigoCidade ?? "")) add(`Não achamos o código IBGE da cidade do cliente (${d.cidade?.trim()}/${d.estado?.trim().toUpperCase()}): confira o CEP e a cidade.`);
  if (indicadorIe(d) === 1 && !digitos(d.inscricaoEstadual ?? "")) add("O cliente é contribuinte do ICMS, mas está sem inscrição estadual.");
  return p;
}

/* ───────── Emitente ───────── */

export const LINK_DADOS_FISCAIS = "/configuracoes/dados-fiscais";
export const LINK_NFE_PRODUTO = "/configuracoes/nfe-produto";

export interface EmitenteNfe {
  /** status do emitente (Dados fiscais da NFS-e): ATIVO = cadastrado no PlugNotas */
  status: string;
  cnpj: string | null;
  regime: string | null;
  inscricaoEstadual: string | null;
  uf: string | null;
  certificadoValidoAte: Date | null;
  /** o servidor tem o token do sandbox */
  tokenDisponivel: boolean;
}

export function pendenciasEmitenteNfe(e: EmitenteNfe, agora: Date = new Date()): Pendencia[] {
  const p: Pendencia[] = [];
  const add = (texto: string) => p.push({ area: "emitente", texto, link: LINK_DADOS_FISCAIS, rotuloLink: "Abrir Dados fiscais" });
  if (e.status !== "ATIVO" || !e.cnpj) add("A empresa ainda não está ativa como emitente no PlugNotas.");
  if (e.regime && e.regime !== "SIMPLES_NACIONAL" && e.regime !== "MEI") add("A NF-e de produto sai só para o Simples Nacional.");
  if (!digitos(e.inscricaoEstadual ?? "")) p.push({ area: "emitente", texto: "A empresa está sem inscrição estadual: a NF-e de produto exige.", link: "/configuracoes", rotuloLink: "Abrir Dados da empresa" });
  if (!/^[A-Za-z]{2}$/.test((e.uf ?? "").trim())) add("Falta a UF do emitente nos Dados fiscais.");
  if (e.certificadoValidoAte && e.certificadoValidoAte.getTime() < agora.getTime()) add("O certificado digital venceu: envie o novo em Dados fiscais.");
  if (!e.tokenDisponivel) p.push({ area: "emitente", texto: "A integração com o PlugNotas não está configurada neste servidor. Avise o suporte." });
  return p;
}

/* ───────── Itens e valores ───────── */

export interface ItemNfe {
  produtoId: string | null;
  codigo: string;
  descricao: string;
  ncm: string;
  cest: string | null;
  gtin: string | null;
  origem: string;
  unidade: string;
  unidadeTributavel: string;
  quantidade: number;
  valorUnitario: number;
  cfop: string;
  csosn: string;
  /** CSOSN 101: alíquota do crédito do ICMS (%) */
  aliquotaCreditoSn: number | null;
  cstPis: string;
  cstCofins: string;
  regraId: string | null;
  ibscbsClassTrib: string | null;
}

const centavos = (v: number) => Math.round(v * 100);
export const arred2 = arredondar;
export const totalDoItem = (i: Pick<ItemNfe, "quantidade" | "valorUnitario">) => arred2(i.quantidade * i.valorUnitario);

export interface ValoresNfe {
  itens: { valorTotal: number; valorFrete: number; valorDesconto: number }[];
  valorProdutos: number; valorFrete: number; valorDesconto: number; valorTotal: number;
}

/** Totais da nota: frete e desconto rateados pelos itens, proporcional ao valor, em centavos exatos */
export function valoresDaNota(itens: readonly Pick<ItemNfe, "quantidade" | "valorUnitario">[], frete: number, desconto: number): ValoresNfe {
  const totais = itens.map(totalDoItem);
  const valorProdutos = arred2(totais.reduce((s, v) => s + v, 0));
  // o frete não tem teto (o rateio do desconto limita ao total dos produtos)
  const f = Math.max(arred2(frete), 0);
  const partesFrete = ratearPor(totais, f);
  const d = Math.min(Math.max(arred2(desconto), 0), valorProdutos);
  const partesDesconto = ratearDesconto(totais, d);
  return {
    itens: totais.map((valorTotal, i) => ({ valorTotal, valorFrete: partesFrete[i], valorDesconto: partesDesconto[i] })),
    valorProdutos, valorFrete: f, valorDesconto: d,
    valorTotal: arred2(valorProdutos + f - d),
  };
}

/** Rateia `valor` pelos pesos, em centavos exatos (a sobra vai para as maiores frações) */
export function ratearPor(pesos: readonly number[], valor: number): number[] {
  const total = pesos.reduce((s, v) => s + centavos(v), 0);
  const alvo = centavos(valor);
  if (!pesos.length || alvo <= 0) return pesos.map(() => 0);
  if (!total) { const r = pesos.map(() => 0); r[0] = alvo / 100; return r; }
  const brutas = pesos.map((v) => (centavos(v) * alvo) / total);
  const partes = brutas.map(Math.floor);
  let sobra = alvo - partes.reduce((s, x) => s + x, 0);
  const ordem = brutas.map((b, i) => ({ i, f: b - Math.floor(b) })).sort((a, b) => b.f - a.f || a.i - b.i);
  for (const { i } of ordem) { if (sobra <= 0) break; partes[i]++; sobra--; }
  return partes.map((c) => c / 100);
}

/* ───────── Frete e transportadora ───────── */

export const MODALIDADES_FRETE = [
  { codigo: 9, label: "Sem frete" },
  { codigo: 0, label: "Por conta do emitente (CIF)" },
  { codigo: 1, label: "Por conta do destinatário (FOB)" },
  { codigo: 2, label: "Por conta de terceiros" },
  { codigo: 3, label: "Transporte próprio do emitente" },
  { codigo: 4, label: "Transporte próprio do destinatário" },
] as const;
export const ehModalidadeFrete = (v: unknown): v is number => MODALIDADES_FRETE.some((m) => m.codigo === v);

export interface TransporteNfe {
  modalidadeFrete: number;
  transpNome?: string | null; transpCpfCnpj?: string | null; transpInscricaoEstadual?: string | null;
  transpEndereco?: string | null; transpCidade?: string | null; transpUf?: string | null;
  volumesQuantidade?: number | null; volumesEspecie?: string | null;
  pesoLiquido?: number | null; pesoBruto?: number | null;
}

/** O que falta ou está errado no frete e na transportadora (texto para a tela) */
export function errosTransporte(t: TransporteNfe, valorFrete: number): string[] {
  const e: string[] = [];
  if (!ehModalidadeFrete(t.modalidadeFrete)) e.push("Escolha a modalidade do frete.");
  if (t.modalidadeFrete === 9 && valorFrete > 0) e.push("Com valor de frete, escolha quem paga o frete.");
  const doc = digitos(t.transpCpfCnpj ?? "");
  if (doc && !(doc.length === 11 ? cpfValido(doc) : doc.length === 14 ? cnpjValido(doc) : false)) e.push("CPF/CNPJ da transportadora inválido.");
  if ((doc || t.transpInscricaoEstadual?.trim()) && !t.transpNome?.trim()) e.push("Informe o nome da transportadora.");
  if (t.transpUf?.trim() && !/^[A-Za-z]{2}$/.test(t.transpUf.trim())) e.push("UF da transportadora: duas letras.");
  if (t.transpInscricaoEstadual?.trim() && !t.transpUf?.trim()) e.push("Com a inscrição estadual da transportadora, informe a UF dela.");
  for (const [v, nome] of [[t.pesoLiquido, "Peso líquido"], [t.pesoBruto, "Peso bruto"]] as const) {
    if (v != null && !(Number.isFinite(v) && v >= 0)) e.push(`${nome}: um número a partir de zero.`);
  }
  if (t.volumesQuantidade != null && !(Number.isInteger(t.volumesQuantidade) && t.volumesQuantidade >= 0)) e.push("Quantidade de volumes: um número inteiro.");
  return e;
}

function transportePlugNotas(t: TransporteNfe) {
  const doc = digitos(t.transpCpfCnpj ?? "");
  const nome = t.transpNome?.trim();
  const temTransportador = !!(nome || doc);
  const temVolume = t.volumesQuantidade != null || !!t.volumesEspecie?.trim() || t.pesoLiquido != null || t.pesoBruto != null;
  const endereco = {
    ...(t.transpEndereco?.trim() ? { logradouro: t.transpEndereco.trim() } : {}),
    ...(t.transpCidade?.trim() ? { descricaoCidade: t.transpCidade.trim() } : {}),
    ...(t.transpUf?.trim() ? { uf: t.transpUf.trim().toUpperCase() } : {}),
  };
  return {
    modalidadeFrete: String(t.modalidadeFrete),
    ...(temTransportador ? {
      transportador: {
        ...(doc.length === 14 ? { cnpj: doc } : doc.length === 11 ? { cpf: doc } : {}),
        ...(nome ? { nome } : {}),
        ...(t.transpInscricaoEstadual?.trim() ? { inscricaoEstadual: t.transpInscricaoEstadual.trim() } : {}),
        ...(Object.keys(endereco).length ? { endereco } : {}),
      },
    } : {}),
    ...(temVolume ? {
      volumes: [{
        ...(t.volumesQuantidade != null ? { quantidade: t.volumesQuantidade } : {}),
        ...(t.volumesEspecie?.trim() ? { especie: t.volumesEspecie.trim() } : {}),
        ...(t.pesoLiquido != null ? { pesoLiquido: t.pesoLiquido } : {}),
        ...(t.pesoBruto != null ? { pesoBruto: t.pesoBruto } : {}),
      }],
    } : {}),
  };
}

/* ───────── Pagamento ───────── */

/** Meio de pagamento da NF-e (tPag) pela forma da receita; remessa e devolução vão "sem pagamento" (90) */
export function meioPagamento(forma: string | null | undefined, tipoNatureza: string): { meio: string; descricaoMeio?: string } {
  if (tipoNatureza !== "VENDA") return { meio: "90" };
  switch (forma) {
    case "DINHEIRO": return { meio: "01" };
    case "CHEQUE": return { meio: "02" };
    case "CARTAO": return { meio: "03" };
    case "BOLETO": return { meio: "15" };
    case "PIX": return { meio: "17" };
    case "TRANSFERENCIA": return { meio: "18" };
    default: return { meio: "99", descricaoMeio: "A combinar" };
  }
}

/* ───────── O corpo da nota ───────── */

export interface DadosNfe {
  id: string;
  emitenteCnpj: string;
  naturezaNome: string;
  tipoNatureza: string;
  finalidade: number;
  consumidorFinal: boolean;
  serie: number;
  numero: number;
  destinatario: DestinatarioNfe;
  itens: ItemNfe[];
  valores: ValoresNfe;
  transporte: TransporteNfe;
  formaPagamento: string | null;
  informacoesComplementares: string | null;
  /** a empresa apura IBS/CBS pelo regime regular (fora do Simples, ou optante do regime regular) */
  ibscbsRegimeRegular: boolean;
  /** Nota de entrada (a devolução de venda); sem isto, é de saída */
  entrada?: boolean;
  /** Na devolução: a chave da nota que está sendo devolvida */
  chaveReferenciada?: string | null;
}

/** A classificação do IBS/CBS vai no item? Só no regime regular e com classificação de 6 dígitos */
export const levaIbsCbsNfe = (regimeRegular: boolean, classTrib: string | null | undefined) => regimeRegular && /^\d{6}$/.test(classTrib ?? "");

/** O grupo do ICMS do Simples Nacional: 101 leva o crédito (alíquota × valor da operação); 900 vai com alíquota 0 */
export function icmsSimples(i: Pick<ItemNfe, "origem" | "csosn" | "aliquotaCreditoSn">, valorOperacao: number) {
  const base = { origem: i.origem, cst: i.csosn };
  if (i.csosn === "101") {
    const percentual = i.aliquotaCreditoSn ?? 0;
    return { ...base, creditoSimplesNacional: { percentual, valor: arred2((valorOperacao * percentual) / 100) } };
  }
  if (i.csosn === "900") return { ...base, aliquota: 0 };
  return base;
}

/** Informações complementares: o texto da tela (ou o da natureza) e as observações das regras usadas, sem repetir */
export function juntarInformacoes(principal: string | null | undefined, observacoes: readonly (string | null | undefined)[]) {
  const partes: string[] = [];
  for (const t of [principal, ...observacoes]) {
    const v = t?.trim();
    if (v && !partes.some((p) => p.includes(v))) partes.push(v);
  }
  return partes.length ? partes.join(" ").slice(0, 2000) : null;
}

/** A nota no formato do POST /nfe do PlugNotas (o envio é um array com ela) */
export function corpoNfePlugNotas(n: DadosNfe) {
  const d = n.destinatario;
  const { tipoLogradouro, logradouro } = separarLogradouro(d.endereco ?? "");
  const email = d.email?.trim();
  const ind = indicadorIe(d);
  const ie = digitos(d.inscricaoEstadual ?? "");
  const pagamento = meioPagamento(n.formaPagamento, n.tipoNatureza);
  const info = n.informacoesComplementares?.trim();
  return {
    idIntegracao: n.id,
    natureza: n.naturezaNome.slice(0, 60),
    finalidade: String(n.finalidade),
    serie: n.serie,
    numero: String(n.numero),
    saida: !n.entrada,
    consumidorFinal: n.consumidorFinal,
    presencial: n.finalidade === 4 ? "0" : "9",
    ...(n.chaveReferenciada ? { notaReferenciada: { nfe: [{ chave: n.chaveReferenciada }] } } : {}),
    emitente: { cpfCnpj: digitos(n.emitenteCnpj) },
    destinatario: {
      cpfCnpj: digitos(d.cpfCnpj ?? ""),
      razaoSocial: d.nome.trim(),
      ...(email ? { email } : {}),
      indicadorInscricaoEstadual: ind,
      ...(ind === 1 && ie ? { inscricaoEstadual: ie } : {}),
      endereco: {
        tipoLogradouro,
        logradouro,
        numero: (d.numero ?? "").trim(),
        ...(d.complemento?.trim() ? { complemento: d.complemento.trim() } : {}),
        tipoBairro: "Bairro",
        bairro: (d.bairro ?? "").trim(),
        codigoCidade: d.codigoCidade!,
        descricaoCidade: (d.cidade ?? "").trim(),
        estado: (d.estado ?? "").trim().toUpperCase(),
        cep: digitos(d.cep ?? ""),
        codigoPais: "1058",
        descricaoPais: "Brasil",
      },
    },
    itens: n.itens.map((i, k) => {
      const v = n.valores.itens[k];
      return {
        codigo: i.codigo,
        descricao: i.descricao.trim().slice(0, 120),
        ncm: i.ncm,
        ...(i.cest ? { cest: i.cest } : {}),
        cfop: i.cfop,
        codigoBarras: i.gtin ?? "SEM GTIN",
        codigoBarrasTributavel: i.gtin ?? "SEM GTIN",
        unidade: { comercial: i.unidade, tributavel: i.unidadeTributavel },
        quantidade: { comercial: i.quantidade, tributavel: i.quantidade },
        valorUnitario: { comercial: i.valorUnitario, tributavel: i.valorUnitario },
        valor: v.valorTotal,
        ...(v.valorFrete > 0 ? { valorFrete: v.valorFrete } : {}),
        ...(v.valorDesconto > 0 ? { valorDesconto: v.valorDesconto } : {}),
        tributos: {
          icms: icmsSimples(i, v.valorTotal + v.valorFrete - v.valorDesconto),
          pis: { cst: i.cstPis },
          cofins: { cst: i.cstCofins },
          ...(levaIbsCbsNfe(n.ibscbsRegimeRegular, i.ibscbsClassTrib)
            ? { ibscbs: { cst: i.ibscbsClassTrib!.slice(0, 3), classificacao: i.ibscbsClassTrib! } }
            : {}),
        },
      };
    }),
    transporte: transportePlugNotas(n.transporte),
    pagamentos: [{ ...pagamento, valor: pagamento.meio === "90" ? 0 : n.valores.valorTotal }],
    ...(info ? { informacoesComplementares: info.slice(0, 2000) } : {}),
  };
}

export type CorpoNfePlugNotas = ReturnType<typeof corpoNfePlugNotas>;

/* ───────── Cancelamento e carta de correção (PR4) ───────── */

/** Prazo do cancelamento comum: 24 h da autorização (depois disso, a saída é a NF-e de devolução) */
export const PRAZO_CANCELAMENTO_HORAS = 24;
/** Prazo da carta de correção: 30 dias (720 h) da autorização */
export const PRAZO_CCE_DIAS = 30;
/** A SEFAZ aceita até 20 cartas de correção por nota */
export const MAXIMO_CCE = 20;
export const JUSTIFICATIVA_MIN = 15;
export const JUSTIFICATIVA_MAX = 255;
export const CORRECAO_MIN = 15;
export const CORRECAO_MAX = 1000;

const HORA_MS = 3_600_000;

export interface NotaParaEvento {
  status: string;
  autorizadaEm: Date | string | null;
  cancelamentoStatus?: string | null;
  correcoes?: { status: string }[];
}

const dataDe = (v: Date | string | null) => (v == null ? null : v instanceof Date ? v : new Date(v));

/** Até quando a nota pode ser cancelada (null = não foi autorizada) */
export function cancelaAte(n: Pick<NotaParaEvento, "autorizadaEm">): Date | null {
  const a = dataDe(n.autorizadaEm);
  return a ? new Date(a.getTime() + PRAZO_CANCELAMENTO_HORAS * HORA_MS) : null;
}
/** Até quando a nota aceita carta de correção */
export function corrigeAte(n: Pick<NotaParaEvento, "autorizadaEm">): Date | null {
  const a = dataDe(n.autorizadaEm);
  return a ? new Date(a.getTime() + PRAZO_CCE_DIAS * 24 * HORA_MS) : null;
}

type Pode = { ok: true } | { ok: false; motivo: string };

/** Se a nota pode ser cancelada agora, ou o porquê não */
export function podeCancelarNfe(n: NotaParaEvento, agora = new Date()): Pode {
  if (n.status === "CANCELADO") return { ok: false, motivo: "A nota já está cancelada." };
  if (n.status !== "CONCLUIDO") return { ok: false, motivo: "Só a nota emitida pode ser cancelada." };
  if (n.cancelamentoStatus === "PENDENTE") return { ok: false, motivo: "O cancelamento já foi pedido. Aguarde a SEFAZ." };
  const ate = cancelaAte(n);
  if (!ate || agora > ate) return { ok: false, motivo: `O prazo de cancelamento (${PRAZO_CANCELAMENTO_HORAS} h da autorização) acabou. Emita uma NF-e de devolução.` };
  return { ok: true };
}

/** Se a nota aceita carta de correção agora, ou o porquê não */
export function podeCorrigirNfe(n: NotaParaEvento, agora = new Date()): Pode {
  if (n.status !== "CONCLUIDO") return { ok: false, motivo: "Só a nota emitida aceita carta de correção." };
  if (n.cancelamentoStatus === "PENDENTE") return { ok: false, motivo: "A nota tem um cancelamento em andamento." };
  const correcoes = n.correcoes ?? [];
  if (correcoes.some((c) => c.status === "PENDENTE")) return { ok: false, motivo: "A carta anterior ainda está com a SEFAZ. Aguarde a resposta." };
  if (correcoes.filter((c) => c.status === "CONCLUIDO").length >= MAXIMO_CCE) return { ok: false, motivo: `A nota já tem ${MAXIMO_CCE} cartas de correção, o máximo.` };
  const ate = corrigeAte(n);
  if (!ate || agora > ate) return { ok: false, motivo: `O prazo da carta de correção (${PRAZO_CCE_DIAS} dias da autorização) acabou.` };
  return { ok: true };
}

/** Texto da justificativa ou da correção: espaços juntos, sem quebra de linha (a SEFAZ não aceita) */
export const textoDoEvento = (t: string) => t.replace(/\s+/g, " ").trim();
