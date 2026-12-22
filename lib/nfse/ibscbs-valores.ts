/**
 * Reforma tributária — os VALORES do IBS e da CBS que o painel "Totais da nota fiscal" mostra (parte 4).
 *
 * Quem calcula o valor oficial é a calculadora da Sefin Nacional, na autorização (NT 009 da NFS-e Nacional): a DPS
 * só leva a classificação. O Frivo mostra os valores (só destaque) para a empresa conferir antes de emitir, com as
 * FÓRMULAS do leiaute da NFS-e (RTC, grupo IBSCBS) e as ALÍQUOTAS que a empresa informou nos Dados fiscais. Nenhuma
 * alíquota fica no código (LC 214/2025: art. 344 fixa o IBS de 2027 e 2028; art. 347 liga a CBS à alíquota de
 * referência, que não é um número da lei).
 *
 * Fórmulas do leiaute (NFSe/infNFSe/IBSCBS), a partir de 2027:
 *  - vBC = vServ − vDescIncond − vISSQN (o Frivo não usa os ajustes de base: reembolso, repasse, locação de imóveis);
 *  - pAliqEfet = p × (1 − pRedAliq), com a redução do cClassTrib (PercRedIbs/PercRedCbs da tabela oficial);
 *  - vIBSUF = vBC × pAliqEfetUF; vIBSMun = vBC × pAliqEfetMun; vIBSTot = vIBSUF + vIBSMun; vCBS = vBC × pAliqEfetCBS;
 *  - O leiaute diz vTotNF = vLiq + vCBS + vIBSTot a partir de 2027 (IBS e CBS "por fora"; Anexo VI, regra E1555), mas o
 *    Frivo NÃO soma esses valores a nenhum total, fatura, contas a receber ou boleto: são só destaque, até o Edione e o
 *    contador decidirem (tests/unit/ibscbs-sem-cobranca.test.ts).
 *
 * Só destaca valor quem apura pelo regime regular: Lucro Presumido, Lucro Real e o optante do Simples que escolheu o
 * regime regular (LC 214/2025, art. 41). O Simples sem essa opção e o MEI: a nota vai só com a classificação.
 */
import type { Regime } from "@/lib/nfse/regras";
import { classTribNfse, cstComTributacao } from "@/lib/nfse/classificacao-ibscbs";

/** As alíquotas em % (0,05 = 0,05%); null = ainda não informada */
export interface AliquotasIbsCbs { ibsUf: number | null; ibsMun: number | null; cbs: number | null }

/**
 * Os CSTs em que o valor sai só da alíquota e da redução da tabela: 000 (tributação integral) e 200 (alíquota reduzida).
 * Os outros com tributação (010 e 011 alíquotas uniformes, 221 alíquota fixa, 515 diferimento, 550 suspensão) têm
 * regra própria de cálculo: o painel diz que o valor vem da Sefin, sem estimar.
 */
export const CSTS_VALOR_PELA_ALIQUOTA = ["000", "200"] as const;

/** A empresa destaca o IBS e a CBS na nota? Só pelo regime regular (Simples sem a opção e MEI: não) */
export function destacaIbsCbs(regime: Regime | string | null | undefined, regimeRegular: boolean | null | undefined): boolean {
  if (regime === "LUCRO_PRESUMIDO" || regime === "LUCRO_REAL") return true;
  if (regime === "SIMPLES_NACIONAL") return regimeRegular === true;
  return false;
}

export const aliquotasCompletas = (a: AliquotasIbsCbs | null | undefined): a is { ibsUf: number; ibsMun: number; cbs: number } =>
  !!a && a.ibsUf != null && a.ibsMun != null && a.cbs != null;

export type ValoresIbsCbs =
  | {
      tipo: "valores";
      /** vBC: serviços − desconto − ISS */
      base: number;
      /** Alíquotas efetivas em % (já com a redução do cClassTrib) */
      aliquotaIbsUf: number; aliquotaIbsMun: number; aliquotaCbs: number;
      /** Redução da alíquota pelo cClassTrib, em % (0 = sem redução) */
      reducaoIbs: number; reducaoCbs: number;
      ibsUf: number; ibsMun: number; ibs: number; cbs: number;
    }
  /** CST com regra própria: o valor é o que a Sefin calcular */
  | { tipo: "sefin"; cst: string }
  /** A empresa destaca, mas falta informar alguma alíquota nos Dados fiscais */
  | { tipo: "sem-aliquotas" };

const centavos = (v: number) => Math.round(v * 100);
const valorDe = (base: number, aliquota: number) => Math.round(centavos(base) * aliquota / 100) / 100;
/** p × (1 − pRed), sem arredondar a alíquota (o valor é que vai a centavos) */
const efetiva = (p: number, reducao: number) => Number((p * (1 - reducao / 100)).toFixed(8));

/**
 * Os valores do IBS e da CBS de uma nota. null = a nota não mostra nada de IBS/CBS (sem classificação, CST sem
 * tributação ou empresa que não destaca).
 */
export function valoresIbsCbs(n: {
  classTrib: string | null | undefined; destaca: boolean; aliquotas: AliquotasIbsCbs | null | undefined;
  valorServicos: number; valorDesconto: number; iss: number;
}): ValoresIbsCbs | null {
  if (!n.destaca || !n.classTrib) return null;
  const c = classTribNfse(n.classTrib);
  // CST sem tributação a declarar (IndExigeTrib falso: 400, 410, 800, 811, 820) não tem valor
  if (!c || !cstComTributacao(c.cst)) return null;
  // os de regra própria, a Sefin calcula
  if (!(CSTS_VALOR_PELA_ALIQUOTA as readonly string[]).includes(c.cst)) return { tipo: "sefin", cst: c.cst };
  if (!aliquotasCompletas(n.aliquotas)) return { tipo: "sem-aliquotas" };
  const base = (centavos(n.valorServicos) - centavos(n.valorDesconto) - centavos(n.iss)) / 100;
  const aliquotaIbsUf = efetiva(n.aliquotas.ibsUf, c.pRedIbs);
  const aliquotaIbsMun = efetiva(n.aliquotas.ibsMun, c.pRedIbs);
  const aliquotaCbs = efetiva(n.aliquotas.cbs, c.pRedCbs);
  const ibsUf = valorDe(base, aliquotaIbsUf);
  const ibsMun = valorDe(base, aliquotaIbsMun);
  return {
    tipo: "valores", base, aliquotaIbsUf, aliquotaIbsMun, aliquotaCbs, reducaoIbs: c.pRedIbs, reducaoCbs: c.pRedCbs,
    ibsUf, ibsMun, ibs: (centavos(ibsUf) + centavos(ibsMun)) / 100, cbs: valorDe(base, aliquotaCbs),
  };
}

/** Alíquota em % para a tela: "0,05%", "0,9%", "0,63%" */
export const percentualIbsCbs = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 4 })}%`;

type Num = { toString(): string } | number | null | undefined;
const num = (v: Num) => (v == null ? null : Number(v));

/** As alíquotas gravadas (Decimal do Prisma) em número; serve para a empresa e para a nota */
export const aliquotasGravadas = (f: { ibsAliquotaUf?: Num; ibsAliquotaMun?: Num; cbsAliquota?: Num } | null | undefined): AliquotasIbsCbs => ({
  ibsUf: num(f?.ibsAliquotaUf), ibsMun: num(f?.ibsAliquotaMun), cbs: num(f?.cbsAliquota),
});

/** A situação da empresa para o painel: destaca o IBS/CBS? com que alíquotas? */
export const ibscbsDaEmpresa = (f: { regimeTributario?: string | null; ibscbsRegimeRegular?: boolean | null; ibsAliquotaUf?: Num; ibsAliquotaMun?: Num; cbsAliquota?: Num } | null | undefined) => ({
  destaca: destacaIbsCbs(f?.regimeTributario, f?.ibscbsRegimeRegular), aliquotas: aliquotasGravadas(f),
});
