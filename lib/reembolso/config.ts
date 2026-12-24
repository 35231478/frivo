/**
 * REEMBOLSO PRONTO PARA PAGAR — a POLÍTICA das despesas de campo e QUANDO reembolsar (regras PURAS; app, servidor e
 * testes usam as mesmas). Gravada em `configuracoes.reembolso_config` (JSONB); nula ou com lixo = o PADRÃO:
 *  - sem limites, sem exigir OS, foto do cupom obrigatória (como sempre foi) — nada muda para quem não configurar;
 *  - reembolso JUNTO COM O SALÁRIO, no 5º dia útil (a mesma regra de vencimento das comissões, COM-1.1).
 *
 * Quando reembolsar:
 *  - SALARIO       — no próximo dia de pagamento do salário: o da Folha no financeiro, quando a empresa a configurou
 *    (a mesma data da conta do salário); sem ela, o informado aqui (dia útil N ou dia fixo do mês);
 *  - DIA_SEMANA    — no próximo dia da semana escolhido (ex.: toda sexta);
 *  - A_CADA_N_DIAS — de N em N dias, contando de uma data-base;
 *  - NA_APROVACAO  — no dia da aprovação, uma conta por despesa.
 * Nos três primeiros, os reembolsos aprovados do colaborador que vencem no mesmo dia viram UMA conta a pagar (o grupo).
 * A "antecedência" é o corte: o que é aprovado a menos de N dias da data vai para a data seguinte (o pagamento já foi
 * preparado).
 */
import { z } from "zod";
import { chaveDiaBR } from "@/lib/fuso";
import { CATEGORIAS_DESPESA, type CategoriaDespesa } from "@/lib/tecnico/despesas";
import { rotuloVencimento, vencimentoDoItem, type Vencimento } from "@/lib/folha/financeiro";
import { dataDoVencimento, descricaoDoVencimento, lerVencimento, MAX_DIA_FIXO, MAX_DIA_UTIL, VENCIMENTO_TIPOS, type VencimentoFechamento } from "@/lib/comissoes/regras";

export const QUANDO_TIPOS = ["SALARIO", "DIA_SEMANA", "A_CADA_N_DIAS", "NA_APROVACAO"] as const;
export type QuandoTipo = (typeof QUANDO_TIPOS)[number];
export const ROTULO_QUANDO: Record<QuandoTipo, string> = {
  SALARIO: "Junto com o pagamento do salário",
  DIA_SEMANA: "Dia fixo da semana",
  A_CADA_N_DIAS: "A cada N dias",
  NA_APROVACAO: "Na aprovação",
};
/** 0 = domingo … 6 = sábado (Date.getUTCDay) */
export const NOME_DIA_SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"] as const;

export const FORMAS_REEMBOLSO = ["PIX", "TRANSFERENCIA"] as const;
export type FormaReembolso = (typeof FORMAS_REEMBOLSO)[number];

export interface LimiteCategoria { porDespesa: number | null; porDia: number | null }
export interface ReembolsoConfig {
  quando: QuandoTipo;
  /** SALARIO: o dia do pagamento do salário (dia útil N ou dia fixo) */
  salario: VencimentoFechamento;
  /** DIA_SEMANA: 0 (dom) … 6 (sáb) */
  diaSemana: number;
  /** A_CADA_N_DIAS: N e a data-base ("AAAA-MM-DD") */
  nDias: number;
  base: string;
  /** O corte: aprovado a menos de N dias da data vai para a seguinte (não vale "na aprovação") */
  antecedenciaDias: number;
  /** A política */
  limites: Partial<Record<CategoriaDespesa, LimiteCategoria>>;
  exigeOs: boolean;
  exigeFoto: boolean;
  /** Sinal "lançada muitos dias depois": a partir de quantos dias */
  diasAtrasoSinal: number;
  /** Como a conta a pagar do reembolso nasce */
  formaPagamento: FormaReembolso;
  /** Centro de custo das contas de reembolso (opcional) */
  centroCustoId: string | null;
}

export const REEMBOLSO_PADRAO: ReembolsoConfig = {
  quando: "SALARIO", salario: { tipo: "DIA_UTIL", dia: 5 }, diaSemana: 5, nDias: 15, base: "2027-01-01", antecedenciaDias: 3,
  limites: {}, exigeOs: false, exigeFoto: true, diasAtrasoSinal: 7, formaPagamento: "PIX", centroCustoId: null,
};
export const ANTECEDENCIA_MAX = 30;
export const N_DIAS_MAX = 60;
export const DIAS_ATRASO_MAX = 60;
/** "A partir de": até quantos dias à frente (mais que isso é ano digitado errado, e todo reembolso venceria lá) */
export const BASE_MAX_DIAS = 365;
const DIA = /^\d{4}-\d{2}-\d{2}$/;
/** O dia existe no calendário ("2027-02-31" e "2027-99-99" não) */
export const diaExiste = (dia: string) => DIA.test(dia) && !Number.isNaN(Date.parse(`${dia}T00:00:00Z`)) && new Date(`${dia}T00:00:00Z`).toISOString().slice(0, 10) === dia;
const IDS = CATEGORIAS_DESPESA.map((c) => c.id) as [CategoriaDespesa, ...CategoriaDespesa[]];

const inteiro = (v: unknown, min: number, max: number, padrao: number) => (Number.isInteger(v) && (v as number) >= min && (v as number) <= max ? (v as number) : padrao);
const valorOuNull = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 && v <= 100_000 ? Math.round(v * 100) / 100 : null);

/** Lê o JSON gravado: o que não vale cai no padrão (nunca quebra a tela nem a aprovação). */
export function lerReembolsoConfig(json: unknown): ReembolsoConfig {
  if (!json || typeof json !== "object" || Array.isArray(json)) return { ...REEMBOLSO_PADRAO, limites: {} };
  const j = json as Record<string, unknown>;
  const p = REEMBOLSO_PADRAO;
  const sal = (j.salario && typeof j.salario === "object" ? j.salario : {}) as Record<string, unknown>;
  const limites: ReembolsoConfig["limites"] = {};
  if (j.limites && typeof j.limites === "object" && !Array.isArray(j.limites)) {
    for (const c of IDS) {
      const l = (j.limites as Record<string, unknown>)[c] as Record<string, unknown> | undefined;
      if (!l || typeof l !== "object") continue;
      const porDespesa = valorOuNull(l.porDespesa), porDia = valorOuNull(l.porDia);
      if (porDespesa !== null || porDia !== null) limites[c] = { porDespesa, porDia };
    }
  }
  return {
    quando: (QUANDO_TIPOS as readonly unknown[]).includes(j.quando) ? (j.quando as QuandoTipo) : p.quando,
    salario: lerVencimento(sal.tipo, sal.dia),
    diaSemana: inteiro(j.diaSemana, 0, 6, p.diaSemana),
    nDias: inteiro(j.nDias, 1, N_DIAS_MAX, p.nDias),
    base: typeof j.base === "string" && diaExiste(j.base) ? j.base : p.base,
    antecedenciaDias: inteiro(j.antecedenciaDias, 0, ANTECEDENCIA_MAX, p.antecedenciaDias),
    limites,
    exigeOs: typeof j.exigeOs === "boolean" ? j.exigeOs : p.exigeOs,
    exigeFoto: typeof j.exigeFoto === "boolean" ? j.exigeFoto : p.exigeFoto,
    diasAtrasoSinal: inteiro(j.diasAtrasoSinal, 1, DIAS_ATRASO_MAX, p.diasAtrasoSinal),
    formaPagamento: (FORMAS_REEMBOLSO as readonly unknown[]).includes(j.formaPagamento) ? (j.formaPagamento as FormaReembolso) : p.formaPagamento,
    centroCustoId: typeof j.centroCustoId === "string" && j.centroCustoId ? j.centroCustoId : null,
  };
}

const limiteValor = z.number().positive("O limite precisa ser maior que zero.").max(100_000).nullable();
/** O que a tela de Configurações manda (validado; o servidor confere o centro de custo da empresa). */
export const reembolsoConfigSchema = z.object({
  quando: z.enum(QUANDO_TIPOS),
  salario: z.object({ tipo: z.enum(VENCIMENTO_TIPOS), dia: z.number().int().min(1).max(MAX_DIA_FIXO) })
    .refine((v) => v.tipo !== "DIA_UTIL" || v.dia <= MAX_DIA_UTIL, { message: `Dia útil: de 1 a ${MAX_DIA_UTIL}.`, path: ["dia"] }),
  diaSemana: z.number().int().min(0).max(6),
  nDias: z.number().int().min(1, "Pelo menos 1 dia.").max(N_DIAS_MAX, `No máximo ${N_DIAS_MAX} dias.`),
  base: z.string().refine(diaExiste, "Data-base inválida. Confira o dia, o mês e o ano."),
  antecedenciaDias: z.number().int().min(0).max(ANTECEDENCIA_MAX),
  limites: z.record(z.enum(IDS), z.object({ porDespesa: limiteValor, porDia: limiteValor })),
  exigeOs: z.boolean(),
  exigeFoto: z.boolean(),
  diasAtrasoSinal: z.number().int().min(1).max(DIAS_ATRASO_MAX),
  formaPagamento: z.enum(FORMAS_REEMBOLSO),
  centroCustoId: z.string().min(1).max(64).nullable(),
}).strict().superRefine((c, ctx) => {
  // Só quando a data vale: com outro "Quando reembolsar", o campo nem aparece na tela
  if (c.quando === "A_CADA_N_DIAS" && diaExiste(c.base) && c.base > somarDias(chaveDiaBR(new Date()), BASE_MAX_DIAS))
    ctx.addIssue({ code: "custom", message: "A data vai até 1 ano à frente.", path: ["base"] });
});

/* ───────── as datas (dias civis "AAAA-MM-DD", contas em UTC à meia-noite) ───────── */

const paraData = (dia: string) => new Date(`${dia}T00:00:00Z`);
const paraDia = (d: Date) => d.toISOString().slice(0, 10);
export const somarDias = (dia: string, n: number) => paraDia(new Date(paraData(dia).getTime() + n * 86_400_000));
const competenciaDe = (dia: string, deslocMeses: number) => {
  const [a, m] = dia.split("-").map(Number);
  const t = a * 12 + (m - 1) + deslocMeses;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
};

/**
 * O dia do reembolso de uma despesa aprovada hoje (dia civil em Brasília). "Na aprovação" = hoje. Nos outros, a
 * primeira data da regra que fica a pelo menos `antecedenciaDias` de hoje. `folha`: o vencimento do salário na Folha no
 * financeiro (null = a empresa não a configurou, vale o dia informado no reembolso).
 */
export function diaDoReembolso(cfg: ReembolsoConfig, hoje: string, folha: Vencimento | null = null): string {
  if (cfg.quando === "NA_APROVACAO") return hoje;
  const minimo = somarDias(hoje, cfg.antecedenciaDias);
  if (cfg.quando === "SALARIO") {
    // o salário do mês M é pago no mês M+1: a competência anterior a hoje paga neste mês; a deste mês, no seguinte
    const pago = (k: number) => (folha ? vencimentoDoItem(competenciaDe(hoje, k), folha) : paraDia(dataDoVencimento(competenciaDe(hoje, k), cfg.salario)));
    for (let k = -1; k <= 1; k++) if (pago(k) >= minimo) return pago(k);
    return pago(2);
  }
  if (cfg.quando === "DIA_SEMANA") {
    const sem = paraData(minimo).getUTCDay();
    return somarDias(minimo, (cfg.diaSemana - sem + 7) % 7);
  }
  // A_CADA_N_DIAS: base + k·N, o primeiro ≥ mínimo
  const dif = Math.round((paraData(minimo).getTime() - paraData(cfg.base).getTime()) / 86_400_000);
  const k = dif <= 0 ? 0 : Math.ceil(dif / cfg.nDias);
  return somarDias(cfg.base, k * cfg.nDias);
}

/** Os reembolsos aprovados do colaborador que vencem no mesmo dia viram uma conta só (menos "na aprovação") */
export const agrupaReembolsos = (cfg: Pick<ReembolsoConfig, "quando">) => cfg.quando !== "NA_APROVACAO";

/** "5º dia útil do mês seguinte (junto com o salário)" etc., para a tela de Configurações e o doc */
export function descricaoQuando(cfg: ReembolsoConfig, folha: Vencimento | null = null): string {
  switch (cfg.quando) {
    case "SALARIO": return `Junto com o salário: ${folha ? rotuloVencimento(folha) : descricaoDoVencimento(cfg.salario)}`;
    case "DIA_SEMANA": return `Toda ${NOME_DIA_SEMANA[cfg.diaSemana]}${cfg.diaSemana === 0 || cfg.diaSemana === 6 ? "" : "-feira"}`;
    case "A_CADA_N_DIAS": return `A cada ${cfg.nDias} ${cfg.nDias === 1 ? "dia" : "dias"} (a partir de ${cfg.base.split("-").reverse().join("/")})`;
    default: return "No dia da aprovação, uma conta por despesa";
  }
}

/** O que o app mostra na despesa aprovada: "Reembolso previsto para 05/04 (com o salário)" / antecipado / pago */
export function textoPrevisao(r: { dia: string | null; tipo: "AGRUPADO" | "ANTECIPADO" | "AVULSO" | null; pagoEm: string | null; quando: QuandoTipo }): string | null {
  const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
  if (r.pagoEm) return `Reembolsado em ${dm(r.pagoEm)}`;
  if (!r.dia) return null;
  if (r.tipo === "ANTECIPADO") return `Reembolso antecipado para ${dm(r.dia)}`;
  return `Reembolso previsto para ${dm(r.dia)}${r.quando === "SALARIO" && r.tipo === "AGRUPADO" ? " (com o salário)" : ""}`;
}

/* ───────── a política no lançamento ───────── */

const moeda = (v: number) => `R$ ${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * Passou do limite da categoria? `doDia` = o que o colaborador já lançou na MESMA categoria e no MESMO dia (sem esta).
 * O app avisa e deixa lançar; o escritório vê o sinal.
 */
export function excessoDoLimite(cfg: Pick<ReembolsoConfig, "limites">, d: { categoria: CategoriaDespesa; valor: number; doDia: number }): { porDespesa: number | null; porDia: number | null } {
  const l = cfg.limites[d.categoria];
  const cent = (v: number) => Math.round(v * 100);
  return {
    porDespesa: l?.porDespesa != null && cent(d.valor) > cent(l.porDespesa) ? l.porDespesa : null,
    porDia: l?.porDia != null && cent(d.valor + d.doDia) > cent(l.porDia) ? l.porDia : null,
  };
}

/** O aviso do app (sem bloquear): null = dentro do limite */
export function avisoDoLimite(categoria: CategoriaDespesa, e: { porDespesa: number | null; porDia: number | null }): string | null {
  // g4-25 (varredura do app): curto; o "Lançar" continua liberado (o escritório confere) e o tipo já está escolhido acima
  if (e.porDespesa !== null) return `Acima do limite de ${moeda(e.porDespesa)}.`;
  if (e.porDia !== null) return `Acima do limite do dia, de ${moeda(e.porDia)}.`;
  return null;
}

export const MSG_EXIGE_OS = "A empresa pede a OS em toda despesa: lance de dentro da OS.";
export const MSG_EXIGE_FOTO = "Tire a foto do cupom.";

/**
 * Os centros de custo do seletor da configuração: os ativos e, se o configurado foi inativado, ele também, marcado.
 * Ele continua valendo nos reembolsos; sem estar na lista, o seletor mostrava "Nenhum" (caçada de configurações C-6).
 */
export function comCentroConfigurado<T extends { id: string; nome: string }>(ativos: T[], configurado: T | null): { id: string; nome: string }[] {
  if (!configurado || ativos.some((c) => c.id === configurado.id)) return ativos;
  return [...ativos, { id: configurado.id, nome: `${configurado.nome} (inativo)` }];
}
