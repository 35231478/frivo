/**
 * PROJETOS / OBRAS (O-4, PR A) — as regras puras do plano de recebimento e da forma de faturamento da obra:
 *  - o plano (Por medição, Entrada + parcelas, Tudo na entrega, Misto = entrada + medições) e as linhas que cada um aceita;
 *  - a forma de faturamento: tudo como serviço, ou materiais e equipamentos separados da mão de obra (dois documentos por
 *    cobrança, com a divisão em % ou em valor da obra) — a soma dos dois é SEMPRE o valor da linha (o centavo que sobra
 *    do arredondamento fica no serviço);
 *  - gerar a entrada e as parcelas (o centavo que sobra fica na última parcela);
 *  - o que o servidor recebe (erro no campo) e o total do plano contra o valor fechado.
 * As contas a receber da obra são as do sistema (lib/projetos/recebimento-server.ts).
 */
import { z } from "zod";
import { lerNumero, reais } from "@/lib/projetos/planilha";

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/* ───────── o plano ───────── */

export const PLANOS = ["MEDICAO", "ENTRADA_PARCELAS", "ENTREGA", "MISTO"] as const;
export type Plano = (typeof PLANOS)[number];
export const LABEL_PLANO: Record<Plano, string> = {
  MEDICAO: "Por medição", ENTRADA_PARCELAS: "Entrada + parcelas", ENTREGA: "Tudo na entrega", MISTO: "Misto (entrada + medições)",
};
export const TIPOS_LINHA = ["ENTRADA", "PARCELA", "ENTREGA"] as const;
export type TipoLinha = (typeof TIPOS_LINHA)[number];
export const LABEL_TIPO_LINHA: Record<TipoLinha, string> = { ENTRADA: "Entrada", PARCELA: "Parcela", ENTREGA: "Na entrega" };

/** As linhas que cada plano aceita (Por medição: nenhuma — tudo vem das medições) */
export const TIPOS_DO_PLANO: Record<Plano, readonly TipoLinha[]> = {
  MEDICAO: [], ENTRADA_PARCELAS: ["ENTRADA", "PARCELA"], ENTREGA: ["ENTREGA"], MISTO: ["ENTRADA"],
};
/** O plano mede (a obra tem medições): Por medição e Misto. Os outros nunca veem medição. */
export const planoMede = (p: string | null | undefined) => p === "MEDICAO" || p === "MISTO";

/* ───────── a forma de faturamento ───────── */

export const FATURAMENTOS = ["SERVICO", "SEPARADO"] as const;
export type Faturamento = (typeof FATURAMENTOS)[number];
export const LABEL_FATURAMENTO: Record<Faturamento, string> = { SERVICO: "Tudo como serviço", SEPARADO: "Materiais e equipamentos separados da mão de obra" };
export const DIVISOES = ["PERCENTUAL", "VALOR"] as const;
export type Divisao = (typeof DIVISOES)[number];
export const DOCUMENTOS = ["SERVICO", "MATERIAIS"] as const;
export type Documento = (typeof DOCUMENTOS)[number];
export const LABEL_DOCUMENTO: Record<Documento, string> = { SERVICO: "Serviços", MATERIAIS: "Materiais e equipamentos" };

export interface FormaFaturamento { faturamento: Faturamento; divisaoTipo: Divisao | null; divisaoMateriais: number | null }

/** A fração da cobrança que é de materiais: o % digitado, ou o valor de materiais ÷ o valor fechado da obra */
export function fracaoMateriais(f: FormaFaturamento, valorFechado: number | null): number {
  if (f.faturamento !== "SEPARADO" || f.divisaoMateriais === null) return 0;
  if (f.divisaoTipo === "PERCENTUAL") return f.divisaoMateriais / 100;
  return valorFechado && valorFechado > 0 ? f.divisaoMateriais / valorFechado : 0;
}

/**
 * Os documentos de uma cobrança: um só (documento null) ou, separado, materiais e serviços. A soma é exatamente o
 * valor (o centavo do arredondamento fica no serviço); a parte zerada não vira documento.
 */
export function documentosDaCobranca(valor: number, f: FormaFaturamento, valorFechado: number | null): { documento: Documento | null; valor: number }[] {
  const total = r2(valor);
  if (f.faturamento !== "SEPARADO") return [{ documento: null, valor: total }];
  const materiais = Math.min(total, Math.max(0, r2(total * fracaoMateriais(f, valorFechado))));
  const servico = r2(total - materiais);
  return [
    ...(materiais > 0 ? [{ documento: "MATERIAIS" as const, valor: materiais }] : []),
    ...(servico > 0 ? [{ documento: "SERVICO" as const, valor: servico }] : []),
  ];
}

/* ───────── gerar a entrada e as parcelas ───────── */

/** Soma meses a uma data AAAA-MM-DD; o dia que não existe no mês vira o último (31/01 + 1 mês = 28 ou 29/02) */
export function somarMeses(dia: string, meses: number): string {
  const [a, m, d] = dia.split("-").map(Number);
  const alvo = new Date(Date.UTC(a, m - 1 + meses, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  alvo.setUTCDate(Math.min(d, ultimo));
  return alvo.toISOString().slice(0, 10);
}

export interface PedidoParcelas {
  total: number;
  /** A entrada: em % do total ou em valor (null = sem entrada) */
  entradaTipo: "PERCENTUAL" | "VALOR" | null;
  entrada: number | null;
  dataEntrada: string;
  parcelas: number;
  primeiroVencimento: string;
}

/** A entrada e as parcelas iguais (mensais); o centavo que sobra fica na última parcela. A soma é o total. */
export function gerarParcelas(p: PedidoParcelas): { tipo: TipoLinha; vencimento: string; valor: number }[] {
  const total = r2(p.total);
  const entrada = p.entradaTipo === null || p.entrada === null ? 0 : r2(p.entradaTipo === "PERCENTUAL" ? total * p.entrada / 100 : p.entrada);
  const linhas: { tipo: TipoLinha; vencimento: string; valor: number }[] = entrada > 0 ? [{ tipo: "ENTRADA", vencimento: p.dataEntrada, valor: entrada }] : [];
  const resto = r2(total - entrada);
  const n = Math.max(0, Math.floor(p.parcelas));
  if (n === 0 || resto <= 0) return linhas;
  const cada = Math.floor((resto / n) * 100) / 100;
  for (let k = 0; k < n; k++) {
    linhas.push({ tipo: "PARCELA", vencimento: somarMeses(p.primeiroVencimento, k), valor: k === n - 1 ? r2(resto - cada * (n - 1)) : cada });
  }
  return linhas;
}
export const gerarParcelasSchema = z.object({
  entradaTipo: z.union([z.literal("PERCENTUAL"), z.literal("VALOR"), z.null()]),
  entrada: z.union([z.number(), z.string(), z.null()]).transform((v) => (v === null || v === "" ? null : lerNumero(v))),
  dataEntrada: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data."),
  parcelas: z.coerce.number({ invalid_type_error: "Informe quantas parcelas." }).int("Informe quantas parcelas.").min(0, "Informe quantas parcelas.").max(120, "Até 120 parcelas."),
  primeiroVencimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data."),
});

/* ───────── o que a tela manda ───────── */

export const MSG_VALOR_LINHA = "Informe um valor maior que zero.";
export const MSG_VENCIMENTO = "Informe o vencimento.";
const dinheiro = (msg: string) => z.union([z.number(), z.string()]).transform((v, ctx) => {
  const n = lerNumero(v);
  if (n === null || n <= 0 || n > 1e12) { ctx.addIssue({ code: "custom", message: msg }); return z.NEVER; }
  return r2(n);
});

export const linhaPlanoSchema = z.object({
  /** O id da linha gravada; vazio = linha nova */
  id: z.string().optional().nullable(),
  tipo: z.enum(TIPOS_LINHA, { errorMap: () => ({ message: "Escolha o tipo." }) }),
  vencimento: z.string({ required_error: MSG_VENCIMENTO }).regex(/^\d{4}-\d{2}-\d{2}$/, MSG_VENCIMENTO),
  valor: dinheiro(MSG_VALOR_LINHA),
});

export const planoSchema = z.object({
  plano: z.enum(PLANOS, { errorMap: () => ({ message: "Escolha o plano de recebimento." }) }),
  faturamento: z.enum(FATURAMENTOS).default("SERVICO"),
  divisaoTipo: z.union([z.enum(DIVISOES), z.null(), z.undefined()]).transform((v) => v ?? null),
  divisaoMateriais: z.union([z.number(), z.string(), z.null(), z.undefined()]).transform((v) => (v === null || v === undefined || v === "" ? null : lerNumero(v) ?? Number.NaN)),
  recebimentoObs: z.union([z.string(), z.null(), z.undefined()]).transform((v) => (v ?? "").trim().slice(0, 1000) || null),
  linhas: z.array(linhaPlanoSchema).max(120, "Até 120 linhas."),
}).superRefine((d, ctx) => {
  const aceitos = TIPOS_DO_PLANO[d.plano];
  d.linhas.forEach((l, i) => {
    if (!aceitos.includes(l.tipo)) ctx.addIssue({ code: "custom", path: ["linhas", i, "tipo"], message: `${LABEL_PLANO[d.plano]} não tem ${LABEL_TIPO_LINHA[l.tipo].toLowerCase()}.` });
  });
  if (d.plano === "ENTREGA" && d.linhas.length > 1) ctx.addIssue({ code: "custom", path: ["linhas"], message: "Tudo na entrega tem uma linha só." });
  if ((d.plano === "ENTRADA_PARCELAS" || d.plano === "ENTREGA") && !d.linhas.length) ctx.addIssue({ code: "custom", path: ["linhas"], message: "Inclua ao menos uma linha." });
  if (d.faturamento === "SEPARADO") {
    if (!d.divisaoTipo) ctx.addIssue({ code: "custom", path: ["divisaoTipo"], message: "Escolha como dividir." });
    const v = d.divisaoMateriais;
    if (v === null || Number.isNaN(v) || v <= 0) ctx.addIssue({ code: "custom", path: ["divisaoMateriais"], message: "Informe a parte de materiais e equipamentos." });
    else if (d.divisaoTipo === "PERCENTUAL" && v >= 100) ctx.addIssue({ code: "custom", path: ["divisaoMateriais"], message: "O percentual precisa ficar abaixo de 100%." });
  }
});
export type PlanoEntrada = z.infer<typeof planoSchema>;

/** O total das linhas contra o valor fechado: o aviso (só avisa; aditivo e arredondamento existem) */
/** O-6: com aditivo aprovado, o plano é conferido contra o valor vigente (o valor fechado + os aditivos) */
export function avisoDoPlano(plano: Plano, total: number, valorFechado: number | null, rotulo = "valor fechado"): string | null {
  if (valorFechado === null) return null;
  const t = r2(total);
  if (plano === "MISTO") return t > valorFechado ? `A entrada (${reais(t)}) passa do ${rotulo} (${reais(valorFechado)}).` : null;
  if (plano === "MEDICAO") return null;
  const d = r2(t - valorFechado);
  if (Math.abs(d) < 0.01) return null;
  return `O plano soma ${reais(t)}: ${reais(Math.abs(d))} ${d > 0 ? "acima" : "abaixo"} do ${rotulo}.`;
}
/** Misto: o que fica para as medições (o valor fechado menos a entrada) */
export const aReceberPelasMedicoes = (valorFechado: number | null, entrada: number) => (valorFechado === null ? null : Math.max(0, r2(valorFechado - entrada)));
