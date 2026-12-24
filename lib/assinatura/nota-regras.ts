/**
 * Nota fiscal da mensalidade do Frivo, automática pelo Asaas: as regras puras (sem banco e sem rede).
 *
 * Decisão do Edione (23/12): a nota sai sozinha, pelo Asaas, depois do pagamento. Serviço, código e alíquotas vêm da
 * configuração do dono (Admin › Assinaturas › Nota fiscal). Nenhum valor fiscal nasce aqui: campo em branco é "falta
 * preencher", nunca zero, e com algo em branco a emissão não liga.
 *
 * Pela documentação do Asaas: a configuração da assinatura (invoiceSettings) com effectiveDatePeriod
 * ON_PAYMENT_CONFIRMATION emite só depois do pagamento confirmado; o bloco `taxes` substitui o anterior inteiro (campo
 * ausente é zerado), por isso vai sempre completo.
 */

/* ───────────────────────── A configuração ───────────────────────── */

export type RegimeNota = "SIMPLES" | "NORMAL";
export const ROTULO_REGIME: Record<RegimeNota, string> = { SIMPLES: "Simples Nacional", NORMAL: "Regime normal" };

export interface ConfigNota {
  servicoNome: string | null;
  /** O serviço escolhido na lista da prefeitura (no Asaas); com ele, o código digitado não vai. */
  servicoId: string | null;
  servicoCodigo: string | null;
  /** Código de Tributação Nacional (Portal Nacional), só os 6 dígitos. */
  codigoNacional: string | null;
  regime: RegimeNota | null;
  aliquotaIss: number | null;
  issRetido: boolean | null;
  retencaoPis: number | null;
  retencaoCofins: number | null;
  retencaoCsll: number | null;
  retencaoInss: number | null;
  retencaoIr: number | null;
  pisCofinsSituacao: string | null;
  operacaoPis: number | null;
  operacaoCofins: number | null;
  codigoNbs: string | null;
  ibsCbsSituacao: string | null;
  ibsCbsClassificacao: string | null;
  indicadorOperacao: string | null;
  observacoes: string | null;
}
export type CampoNota = keyof ConfigNota;

export const CONFIG_NOTA_VAZIA: ConfigNota = {
  servicoNome: null, servicoId: null, servicoCodigo: null, codigoNacional: null, regime: null, aliquotaIss: null, issRetido: null,
  retencaoPis: null, retencaoCofins: null, retencaoCsll: null, retencaoInss: null, retencaoIr: null,
  pisCofinsSituacao: null, operacaoPis: null, operacaoCofins: null, codigoNbs: null, ibsCbsSituacao: null, ibsCbsClassificacao: null,
  indicadorOperacao: null, observacoes: null,
};

/** A situação tributária do PIS/COFINS (CST) no regime normal, e o que o Asaas exige das alíquotas da operação. */
export const SITUACOES_PIS_COFINS: { valor: string; rotulo: string; operacao: "vazia" | "zero" | "positiva" | "livre" }[] = [
  { valor: "NONE", rotulo: "00 · Nenhuma", operacao: "vazia" },
  { valor: "STANDARD_TAXABLE_OPERATION", rotulo: "01 · Tributável, alíquota básica", operacao: "positiva" },
  { valor: "DIFFERENTIATED_RATE_TAXABLE_OPERATION", rotulo: "02 · Tributável, alíquota diferenciada", operacao: "positiva" },
  { valor: "TAXABLE_PER_MEASURE_UNIT_OPERATION", rotulo: "03 · Tributável por unidade de medida", operacao: "livre" },
  { valor: "MONOPHASIC_RESALE_ZERO_RATE_OPERATION", rotulo: "04 · Monofásica, revenda a alíquota zero", operacao: "livre" },
  { valor: "TAX_SUBSTITUTION_OPERATION", rotulo: "05 · Substituição tributária", operacao: "livre" },
  { valor: "ZERO_RATE_TAXABLE_OPERATION", rotulo: "06 · Tributável a alíquota zero", operacao: "zero" },
  { valor: "EXEMPT_CONTRIBUTION_OPERATION", rotulo: "07 · Isenta", operacao: "vazia" },
  { valor: "NON_TAXABLE_OPERATION", rotulo: "08 · Sem incidência", operacao: "vazia" },
  { valor: "TAX_SUSPENSION_OPERATION", rotulo: "09 · Com suspensão", operacao: "vazia" },
  { valor: "OTHER_OPERATION", rotulo: "99 · Outras operações", operacao: "livre" },
];
const operacaoDe = (situacao: string | null) => SITUACOES_PIS_COFINS.find((s) => s.valor === situacao)?.operacao ?? null;

const PERCENTUAIS: { campo: CampoNota; rotulo: string }[] = [
  { campo: "aliquotaIss", rotulo: "alíquota do ISS" },
  { campo: "retencaoPis", rotulo: "retenção de PIS" },
  { campo: "retencaoCofins", rotulo: "retenção de COFINS" },
  { campo: "retencaoCsll", rotulo: "retenção de CSLL" },
  { campo: "retencaoInss", rotulo: "retenção de INSS" },
  { campo: "retencaoIr", rotulo: "retenção de IR" },
];

/** O que falta para ligar a emissão, na ordem da tela. Vazio = completa. */
export function faltasDaNota(c: ConfigNota): { campo: CampoNota; rotulo: string }[] {
  const f: { campo: CampoNota; rotulo: string }[] = [];
  if (!c.servicoNome) f.push({ campo: "servicoNome", rotulo: "nome do serviço" });
  if (!c.servicoId && !c.servicoCodigo && !c.codigoNacional) f.push({ campo: "servicoCodigo", rotulo: "código do serviço" });
  if (!c.regime) f.push({ campo: "regime", rotulo: "regime tributário" });
  for (const p of PERCENTUAIS) {
    if (c[p.campo] === null) f.push(p);
    if (p.campo === "aliquotaIss" && c.issRetido === null) f.push({ campo: "issRetido", rotulo: "ISS retido (sim ou não)" });
  }
  if (c.regime === "NORMAL") {
    if (!c.pisCofinsSituacao) f.push({ campo: "pisCofinsSituacao", rotulo: "situação do PIS/COFINS" });
    const op = operacaoDe(c.pisCofinsSituacao);
    if (op === "positiva" || op === "zero") {
      if (c.operacaoPis === null) f.push({ campo: "operacaoPis", rotulo: "PIS da operação" });
      if (c.operacaoCofins === null) f.push({ campo: "operacaoCofins", rotulo: "COFINS da operação" });
    }
  }
  return f;
}

const MAX_TEXTO: Partial<Record<CampoNota, number>> = {
  servicoNome: 250, servicoId: 40, servicoCodigo: 40, codigoNbs: 20, ibsCbsSituacao: 10, ibsCbsClassificacao: 10, indicadorOperacao: 10, observacoes: 500,
};
const CAMPOS_PERCENTUAIS: CampoNota[] = [...PERCENTUAIS.map((p) => p.campo), "operacaoPis", "operacaoCofins"];

/** Lê a configuração digitada. Em branco fica em branco (null), nunca zero. */
export function lerConfigNota(corpo: unknown): { ok: true; dados: ConfigNota } | { ok: false; erros: Partial<Record<CampoNota, string>> } {
  const c = (corpo && typeof corpo === "object" ? corpo : {}) as Record<string, unknown>;
  const erros: Partial<Record<CampoNota, string>> = {};
  const d: Record<string, unknown> = { ...CONFIG_NOTA_VAZIA };
  const texto = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).trim().replace(/[ \t]+/g, " ") : "");
  for (const [campo, max] of Object.entries(MAX_TEXTO) as [CampoNota, number][]) {
    const t = texto(c[campo]);
    if (t.length > max) erros[campo] = `Até ${max} caracteres.`;
    d[campo] = t || null;
  }
  for (const campo of CAMPOS_PERCENTUAIS) {
    const t = texto(c[campo]).replace("%", "").trim();
    if (!t) continue;
    const n = /^\d{1,3}([.,]\d{1,4})?$/.test(t) ? Number(t.replace(",", ".")) : NaN;
    if (!(n >= 0 && n <= 100)) erros[campo] = "Informe de 0 a 100, com até 4 casas.";
    else d[campo] = n;
  }
  const nacional = texto(c.codigoNacional).replace(/\D/g, "");
  if (texto(c.codigoNacional) && nacional.length !== 6) erros.codigoNacional = "O código nacional tem 6 dígitos.";
  d.codigoNacional = nacional || null;
  if (c.regime === "SIMPLES" || c.regime === "NORMAL") d.regime = c.regime;
  else if (texto(c.regime)) erros.regime = "Escolha o regime.";
  d.issRetido = c.issRetido === true || c.issRetido === "sim" ? true : c.issRetido === false || c.issRetido === "nao" ? false : null;
  const situacao = texto(c.pisCofinsSituacao);
  if (situacao && operacaoDe(situacao) === null) erros.pisCofinsSituacao = "Situação inválida. Atualize a página e tente de novo.";
  d.pisCofinsSituacao = situacao || null;
  // Fora do regime normal, PIS/COFINS da operação não vão para o Asaas: não ficam gravados sem uso
  if (d.regime !== "NORMAL") { d.pisCofinsSituacao = null; d.operacaoPis = null; d.operacaoCofins = null; }
  const op = operacaoDe(d.pisCofinsSituacao as string | null);
  for (const campo of ["operacaoPis", "operacaoCofins"] as const) {
    const v = d[campo] as number | null;
    if (erros[campo] || v === null || !op) continue;
    if (op === "vazia") erros[campo] = "Esta situação não tem alíquota: deixe em branco.";
    else if (op === "zero" && v !== 0) erros[campo] = "Nesta situação a alíquota é 0.";
    else if (op === "positiva" && v <= 0) erros[campo] = "Nesta situação a alíquota é maior que 0.";
  }
  return Object.keys(erros).length ? { ok: false, erros } : { ok: true, dados: d as unknown as ConfigNota };
}

/* ───────────────────────── O que vai para o Asaas ───────────────────────── */

/** O bloco `taxes`, sempre completo (o Asaas zera o campo ausente). Só com a configuração completa. */
function impostos(c: ConfigNota) {
  return {
    retainIss: c.issRetido, iss: c.aliquotaIss, pis: c.retencaoPis, cofins: c.retencaoCofins, csll: c.retencaoCsll, inss: c.retencaoInss, ir: c.retencaoIr,
    ...(c.codigoNbs ? { nbsCode: c.codigoNbs } : {}),
    ...(c.ibsCbsSituacao ? { taxSituationCode: c.ibsCbsSituacao } : {}),
    ...(c.ibsCbsClassificacao ? { taxClassificationCode: c.ibsCbsClassificacao } : {}),
    ...(c.indicadorOperacao ? { operationIndicatorCode: c.indicadorOperacao } : {}),
    ...(c.regime === "NORMAL" ? { pisCofinsTaxStatus: c.pisCofinsSituacao, operationPis: c.operacaoPis, operationCofins: c.operacaoCofins } : {}),
  };
}

/** O serviço: o da lista da prefeitura (id) ou o código digitado, nunca os dois, e o código nacional quando houver. */
const servico = (c: ConfigNota) => ({
  ...(c.servicoId ? { municipalServiceId: c.servicoId } : c.servicoCodigo ? { municipalServiceCode: c.servicoCodigo } : {}),
  municipalServiceName: c.servicoNome,
  ...(c.codigoNacional ? { federalServiceTaxCode: c.codigoNacional } : {}),
});

/** A emissão automática da assinatura: só depois do pagamento confirmado. */
export function corpoDaConfiguracao(c: ConfigNota): Record<string, unknown> {
  return { ...servico(c), effectiveDatePeriod: "ON_PAYMENT_CONFIRMATION", ...(c.observacoes ? { observations: c.observacoes } : {}), taxes: impostos(c) };
}

/** A correção da nota recusada. O serviço e o código não mudam por aqui (o Asaas não deixa): ver `servicoMudou`. */
export function corpoDaCorrecao(c: ConfigNota, hoje: string): Record<string, unknown> {
  return { serviceDescription: c.servicoNome, observations: c.observacoes ?? "", effectiveDate: hoje, taxes: impostos(c) };
}

/** A nota de uma cobrança paga que ficou sem nota. */
export function corpoDaNotaAvulsa(c: ConfigNota, cobranca: { asaasCobrancaId: string; valorCentavos: number }, hoje: string): Record<string, unknown> {
  return {
    payment: cobranca.asaasCobrancaId, serviceDescription: c.servicoNome, observations: c.observacoes ?? "", value: cobranca.valorCentavos / 100,
    deductions: 0, effectiveDate: hoje, ...servico(c), taxes: impostos(c),
  };
}

/** O serviço da nota recusada é outro (o dono corrigiu o código): a nota velha não tem conserto, é preciso outra. */
export function servicoMudou(c: ConfigNota, n: NotaLida): boolean {
  if (n.servicoId === null && n.servicoCodigo === null && n.codigoNacional === null) return false; // o Asaas não disse qual era
  const de = c.servicoId ? { id: c.servicoId, codigo: null } : { id: null, codigo: c.servicoCodigo };
  return (n.servicoId ?? null) !== de.id || (!de.id && (n.servicoCodigo ?? null) !== de.codigo) || (n.codigoNacional ?? null) !== c.codigoNacional;
}

/* ───────────────────────── A nota ───────────────────────── */

/** A nota fiscal como o Asaas manda (na API e no aviso), só os campos que o Frivo usa. */
export interface NotaLida {
  id: string;
  cobrancaId: string | null;
  status: string;
  numero: string | null;
  pdfUrl: string | null;
  xmlUrl: string | null;
  motivo: string | null;
  servicoId: string | null;
  servicoCodigo: string | null;
  codigoNacional: string | null;
}

const link = (v: unknown) => (typeof v === "string" && /^https:\/\//i.test(v) ? v : null);
const campo = (v: unknown, max: number) => {
  if (typeof v !== "string" && typeof v !== "number") return null;
  const t = String(v).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  return t ? t.slice(0, max) : null;
};

export function lerNota(corpo: unknown): NotaLida | null {
  if (!corpo || typeof corpo !== "object") return null;
  const n = corpo as Record<string, unknown>;
  const id = campo(n.id, 100);
  if (!id) return null;
  return {
    id, cobrancaId: campo(n.payment, 100), status: campo(n.status, 60)?.toUpperCase() ?? "", numero: campo(n.number, 40),
    pdfUrl: link(n.pdfUrl), xmlUrl: link(n.xmlUrl), motivo: campo(n.statusDescription, 1000),
    servicoId: campo(n.municipalServiceId, 40), servicoCodigo: campo(n.municipalServiceCode, 40), codigoNacional: campo(n.federalServiceTaxCode, 40),
  };
}

export type SituacaoNota = "SEM_NOTA" | "AGENDADA" | "PROCESSANDO" | "EMITIDA" | "CANCELANDO" | "CANCELADA" | "RECUSADA";

/** Como o Frivo grava cada situação do Asaas. A nota só está emitida em AUTHORIZED; status novo fica em processamento. */
export function situacaoDaNota(status: string): SituacaoNota {
  switch (status) {
    case "SCHEDULED": return "AGENDADA";
    case "AUTHORIZED": return "EMITIDA";
    case "CANCELLATION_DENIED": return "EMITIDA"; // a prefeitura negou o cancelamento: a nota continua valendo
    case "PROCESSING_CANCELLATION": return "CANCELANDO";
    case "CANCELED": case "CANCELLED": return "CANCELADA";
    case "ERROR": return "RECUSADA";
    default: return "PROCESSANDO";
  }
}

/** A nota está valendo (a empresa baixa o PDF)? No cancelamento em andamento, ela ainda vale. */
export const notaValendo = (s: string) => s === "EMITIDA" || s === "CANCELANDO";
export const notaEmAndamento = (s: string) => s === "AGENDADA" || s === "PROCESSANDO";

const PESO: Record<SituacaoNota, number> = { SEM_NOTA: 0, CANCELADA: 1, RECUSADA: 2, AGENDADA: 3, PROCESSANDO: 4, CANCELANDO: 5, EMITIDA: 6 };
/** Duas notas da mesma fatura (a recusada e a que a substituiu): fica a que vale mais; a velha não derruba a nova. */
export const notaSubstitui = (atual: { asaasNotaId: string | null; situacao: string } | null, nova: { id: string; situacao: SituacaoNota }) =>
  !atual || atual.asaasNotaId === null || atual.asaasNotaId === nova.id || PESO[nova.situacao] > (PESO[atual.situacao as SituacaoNota] ?? 0);

export const MOTIVO_SEM_DETALHE = "O Asaas não informou o motivo. Confira a nota no painel do Asaas.";
export const MOTIVO_SEM_NOTA = "A fatura foi paga e o Asaas não agendou a nota.";
export const MOTIVO_ESTORNADA = "Fatura estornada com a nota emitida. Cancele a nota no Asaas, se for o caso.";
