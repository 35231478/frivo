/**
 * 17/12, item 3: regra automática de QUANDO reter IR, PIS, COFINS e CSLL, pelo regime do cliente (o modelo do Conta Azul,
 * docs/fiscal/iss-retencoes-conta-azul.md). Configurada por empresa em Dados fiscais; desligada, nada muda.
 *
 * Regime do cliente (cadastro): Órgão público (campo novo) › Simples (o "optante pelo Simples" que já existia) › Regime normal.
 *  - Simples: não sofre PIS/COFINS/CSLL (o cadastro do cliente já dizia isso); o IRRF segue a regra.
 *  - Regime normal: PIS/COFINS/CSLL e IRRF pela regra.
 *  - Órgão público: como o regime normal, com o IRRF na alíquota de órgão público (4,80%).
 * Modos (os do Conta Azul): "sempre", "acima do limite" ou "nunca".
 *  - PIS/COFINS/CSLL andam juntos: acima do limite = quando o valor da nota passa de R$ 215,05.
 *  - IRRF: acima do limite = quando o imposto passa de R$ 10,00.
 * A caixinha "reter" do serviço (e da cidade) continua valendo como exceção manual: o que ela marca é retido com a
 * alíquota do serviço, mesmo que a regra diga que não. ISS e INSS não entram aqui (seguem o serviço e a cidade).
 *
 * Pessoa física e estrangeiro (mês de quem emite nota, 24/12): quem retém na fonte é a empresa ou o órgão que paga. Para
 * eles a fatura nasce sem retenção nenhuma, mesmo com o serviço marcado (a marca vale para os clientes empresa) e a nota
 * segue a fatura. Uma exceção se marca à mão na própria fatura.
 */
import { numeroDigitado } from "@/lib/forms/erros";
import type { Retencoes } from "@/lib/financeiro/retencoes";

export type ModoRetencao = "SEMPRE" | "ACIMA_LIMITE" | "NUNCA";
export type RegimeCliente = "SIMPLES" | "NORMAL" | "ORGAO_PUBLICO" | "NAO_RETEM";

export interface RegraRetencao {
  ativa: boolean;
  /** PIS, COFINS e CSLL juntos; limite = valor da nota (R$) */
  csrf: { modo: ModoRetencao; limite: number };
  /** IRRF; limite = valor do imposto (R$) */
  irrf: { modo: ModoRetencao; limite: number };
  /** Alíquotas (%) usadas pela regra (a do serviço, quando ele tem, vale por cima) */
  aliquotas: { pis: number; cofins: number; csll: number; ir: number; irOrgaoPublico: number };
}

/** Os valores do Conta Azul. Desligada: quem já usa não vê nada mudar até ligar em Dados fiscais */
export const REGRA_PADRAO: RegraRetencao = {
  ativa: false,
  csrf: { modo: "ACIMA_LIMITE", limite: 215.05 },
  irrf: { modo: "ACIMA_LIMITE", limite: 10 },
  aliquotas: { pis: 0.65, cofins: 3, csll: 1, ir: 1.5, irOrgaoPublico: 4.8 },
};

export const MODOS: { id: ModoRetencao; rotulo: string }[] = [
  { id: "SEMPRE", rotulo: "Sempre" },
  { id: "ACIMA_LIMITE", rotulo: "Acima do limite" },
  { id: "NUNCA", rotulo: "Nunca" },
];

export const REGIMES: { id: RegimeCliente; rotulo: string }[] = [
  { id: "SIMPLES", rotulo: "Simples Nacional" },
  { id: "NORMAL", rotulo: "Regime normal" },
  { id: "ORGAO_PUBLICO", rotulo: "Órgão público" },
];

/** Pessoa física e estrangeiro não retêm imposto na fonte */
export const clienteRetem = (c: { tipoPessoa?: string | null } | null | undefined) => c?.tipoPessoa !== "FISICA" && c?.tipoPessoa !== "ESTRANGEIRA";

export function regimeDoCliente(c: { tipoPessoa?: string | null; optanteSimples?: boolean | null; orgaoPublico?: boolean | null } | null | undefined): RegimeCliente {
  if (!clienteRetem(c)) return "NAO_RETEM";
  if (c?.orgaoPublico) return "ORGAO_PUBLICO";
  return c?.optanteSimples ? "SIMPLES" : "NORMAL";
}

const num = (v: unknown, padrao: number) => {
  const n = typeof v === "string" ? numeroDigitado(v) ?? NaN : Number(v);
  return v == null || v === "" || !Number.isFinite(n) ? padrao : n;
};
const modo = (v: unknown, padrao: ModoRetencao): ModoRetencao => (MODOS.some((m) => m.id === v) ? (v as ModoRetencao) : padrao);

/** O que está gravado (JSON, talvez de uma versão antiga ou vazio) → regra completa */
export function lerRegra(json: unknown): RegraRetencao {
  const j = (json && typeof json === "object" ? json : {}) as Record<string, any>;
  const P = REGRA_PADRAO;
  return {
    ativa: j.ativa === true,
    csrf: { modo: modo(j.csrf?.modo, P.csrf.modo), limite: num(j.csrf?.limite, P.csrf.limite) },
    irrf: { modo: modo(j.irrf?.modo, P.irrf.modo), limite: num(j.irrf?.limite, P.irrf.limite) },
    aliquotas: {
      pis: num(j.aliquotas?.pis, P.aliquotas.pis), cofins: num(j.aliquotas?.cofins, P.aliquotas.cofins), csll: num(j.aliquotas?.csll, P.aliquotas.csll),
      ir: num(j.aliquotas?.ir, P.aliquotas.ir), irOrgaoPublico: num(j.aliquotas?.irOrgaoPublico, P.aliquotas.irOrgaoPublico),
    },
  };
}

/** O que chega da tela → o que grava (ou o motivo da recusa) */
export function validarRegra(e: unknown): { ok: true; regra: RegraRetencao } | { ok: false; erro: string } {
  const j = (e && typeof e === "object" ? e : {}) as Record<string, any>;
  for (const [k, rot] of [["csrf", "PIS/COFINS/CSLL"], ["irrf", "IRRF"]] as const) {
    if (j[k]?.modo != null && !MODOS.some((m) => m.id === j[k].modo)) return { ok: false, erro: `Escolha quando reter ${rot}.` };
    const l = num(j[k]?.limite, NaN);
    if (j[k]?.limite != null && j[k]?.limite !== "" && !(l >= 0)) return { ok: false, erro: `Limite de ${rot} inválido.` };
  }
  const rotulos = { pis: "PIS", cofins: "COFINS", csll: "CSLL", ir: "IRRF", irOrgaoPublico: "IRRF de órgão público" } as const;
  for (const [k, rot] of Object.entries(rotulos)) {
    const v = j.aliquotas?.[k];
    if (v == null || v === "") continue;
    const a = num(v, NaN);
    if (!(a > 0 && a <= 100)) return { ok: false, erro: `Alíquota de ${rot} deve ser maior que 0 e até 100%.` };
  }
  const r = lerRegra(j);
  const c = (v: number) => Math.round(v * 100) / 100;
  return {
    ok: true,
    regra: {
      ...r,
      csrf: { ...r.csrf, limite: c(r.csrf.limite) }, irrf: { ...r.irrf, limite: c(r.irrf.limite) },
      aliquotas: Object.fromEntries(Object.entries(r.aliquotas).map(([k, v]) => [k, c(v)])) as RegraRetencao["aliquotas"],
    },
  };
}

const centavos = (v: number) => Math.round(v * 100);
const valorDe = (base: number, aliquota: number) => Math.round((centavos(base) * aliquota) / 100) / 100;

export const MOTIVO_NAO_RETEM = "Pessoa física e estrangeiro não retêm imposto na fonte.";

export interface Automatica {
  retencoes: Retencoes;
  /** Uma frase por imposto que a regra decidiu (para a tela explicar) */
  motivos: string[];
}

/**
 * O que a regra retém sozinha nesta nota. `aliquotasServico`: a alíquota do serviço, quando ele tem, vale no lugar da
 * da regra (o IRRF de órgão público usa sempre a de órgão público). Desligada = nada.
 */
export function retencoesAutomaticas(base: number, regime: RegimeCliente, regra: RegraRetencao, aliquotasServico: Retencoes = {}): Automatica {
  const out: Automatica = { retencoes: {}, motivos: [] };
  if (!regra.ativa || !(base > 0)) return out;
  if (regime === "NAO_RETEM") return { ...out, motivos: [MOTIVO_NAO_RETEM] };
  // R$ 5.000,00: com o ponto de milhar, como na tela
  const reais = (v: number) => `R$ ${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const al = (k: "pis" | "cofins" | "csll" | "ir") => (aliquotasServico[k] != null && aliquotasServico[k]! > 0 ? aliquotasServico[k]! : regra.aliquotas[k]);

  // PIS, COFINS e CSLL (juntos)
  if (regime === "SIMPLES") out.motivos.push("Cliente do Simples: sem PIS, COFINS e CSLL.");
  else if (regra.csrf.modo === "NUNCA") out.motivos.push("PIS, COFINS e CSLL: a regra da empresa é nunca reter.");
  else if (regra.csrf.modo === "ACIMA_LIMITE" && !(centavos(base) > centavos(regra.csrf.limite))) {
    out.motivos.push(`PIS, COFINS e CSLL: nota até ${reais(regra.csrf.limite)}, sem retenção.`);
  } else {
    out.retencoes.pis = al("pis"); out.retencoes.cofins = al("cofins"); out.retencoes.csll = al("csll");
    out.motivos.push(regra.csrf.modo === "SEMPRE" ? "PIS, COFINS e CSLL: a regra da empresa é sempre reter." : `PIS, COFINS e CSLL: nota acima de ${reais(regra.csrf.limite)}.`);
  }

  // IRRF
  const aliquotaIr = regime === "ORGAO_PUBLICO" ? regra.aliquotas.irOrgaoPublico : al("ir");
  const ir = valorDe(base, aliquotaIr);
  if (regra.irrf.modo === "NUNCA") out.motivos.push("IRRF: a regra da empresa é nunca reter.");
  else if (regra.irrf.modo === "ACIMA_LIMITE" && !(centavos(ir) > centavos(regra.irrf.limite))) {
    out.motivos.push(`IRRF: imposto de ${reais(ir)}, até ${reais(regra.irrf.limite)}, sem retenção.`);
  } else {
    out.retencoes.ir = aliquotaIr;
    const orgao = regime === "ORGAO_PUBLICO" ? " (órgão público)" : "";
    out.motivos.push(regra.irrf.modo === "SEMPRE" ? `IRRF${orgao}: a regra da empresa é sempre reter.` : `IRRF${orgao}: imposto de ${reais(ir)}, acima de ${reais(regra.irrf.limite)}.`);
  }
  return out;
}

/**
 * O que vale na nota: o "reter" marcado no serviço/cidade (exceção manual) por cima da regra automática. ISS e INSS
 * vêm só do serviço/cidade.
 */
export function combinarRetencoes(manual: Retencoes, automatica: Retencoes): Retencoes {
  const r: Retencoes = { ...manual };
  for (const k of ["ir", "pis", "cofins", "csll"] as const) if (r[k] == null && automatica[k] != null) r[k] = automatica[k];
  return r;
}

/**
 * A sugestão dos serviços (retencoesDosServicos) com a regra automática por baixo: o que o serviço marca fica; o que
 * ele não marca, a regra decide. `motivos` explica o que a regra fez (vazio = desligada).
 */
export function sugestaoComRegra<S extends { retencoes: Retencoes; aliquotas: Retencoes }>(
  sugestao: S, base: number, regime: RegimeCliente, regra: RegraRetencao,
): S & { motivos: string[]; automaticas: Retencoes } {
  const auto = retencoesAutomaticas(base, regime, regra, sugestao.aliquotas);
  const aliquotas = { ...sugestao.aliquotas };
  for (const [k, v] of Object.entries(auto.retencoes) as [keyof Retencoes, number][]) if (aliquotas[k] == null) aliquotas[k] = v;
  if (regime === "NAO_RETEM") return { ...sugestao, retencoes: {}, aliquotas, motivos: [MOTIVO_NAO_RETEM], automaticas: {} };
  return { ...sugestao, retencoes: combinarRetencoes(sugestao.retencoes, auto.retencoes), aliquotas, motivos: auto.motivos, automaticas: auto.retencoes };
}
