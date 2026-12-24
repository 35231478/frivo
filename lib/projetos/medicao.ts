/**
 * PROJETOS / OBRAS (O-4, PR B) — as regras PURAS da medição da obra (sem banco, sem React):
 *  - as situações (Rascunho, Enviada ao cliente, Aprovada, Faturada, Recebida, Cancelada) e o que cada uma permite;
 *  - a linha da medição: contratado, acumulado anterior, período, acumulado atual e saldo — nunca passa de 100% do item;
 *  - a PROPOSTA do período: o executado acumulado até o fim do período (pela regra do avanço da etapa) menos o já medido;
 *  - os valores: o valor do período por linha sai do acumulado (assim o item medido até 100% fecha exatamente o
 *    contratado), o desconto proporcional da entrada no plano Misto (acumulado, fecha exatamente a entrada) e a retenção;
 *  - o período sugerido pela periodicidade da obra e o que a tela manda (erro no campo).
 * O servidor está em lib/projetos/medicao-server.ts.
 */
import { z } from "zod";
import { lerNumero, reais, textoNumero } from "@/lib/projetos/planilha";
import { somarMeses } from "@/lib/projetos/recebimento";
import { opcoesDiarioEnvio } from "@/lib/projetos/diario";
import { assinaturaPngAceita } from "@/lib/assinatura-png";
import { round2 as r2 } from "@/lib/orcamentos/calculo";
import { saudacao } from "@/lib/mensagens/saudacao";

const r4 = (n: number) => Math.round((n + Number.EPSILON) * 10000) / 10000;
/** Folga de comparação das quantidades (4 casas) */
const EPS = 0.00005;

/* ───────── situações ───────── */

export const SITUACOES_MEDICAO = ["RASCUNHO", "ENVIADA", "APROVADA", "FATURADA", "RECEBIDA", "CANCELADA"] as const;
export type SituacaoMedicao = (typeof SITUACOES_MEDICAO)[number];
export const LABEL_SITUACAO_MEDICAO: Record<SituacaoMedicao, string> = {
  RASCUNHO: "Rascunho", ENVIADA: "Enviada ao cliente", APROVADA: "Aprovada", FATURADA: "Faturada", RECEBIDA: "Recebida", CANCELADA: "Cancelada",
};
export const TOM_SITUACAO_MEDICAO: Record<SituacaoMedicao, "previsto" | "acento" | "atencao" | "ok" | "ok-solido" | "atrasado"> = {
  RASCUNHO: "previsto", ENVIADA: "atencao", APROVADA: "acento", FATURADA: "ok", RECEBIDA: "ok-solido", CANCELADA: "atrasado",
};
export const ehSituacaoMedicao = (s: unknown): s is SituacaoMedicao => typeof s === "string" && (SITUACOES_MEDICAO as readonly string[]).includes(s);
/** Só o rascunho muda (período, quantidades, observação) e só ele é excluído */
export const podeEditarMedicao = (s: string) => s === "RASCUNHO";
export const podeExcluirMedicao = (s: string) => s === "RASCUNHO";
/** Cancelar: qualquer uma que ainda não foi recebida nem cancelada (a conta não recebida é desfeita) */
export const podeCancelarMedicao = (s: string) => s !== "RECEBIDA" && s !== "CANCELADA";
/** CE-23: por que a medição não muda nem se cancela (null = dá para mexer) */
export const motivoMedicaoFechada = (s: string): string | null =>
  s === "RECEBIDA" ? "Medição recebida: para cancelar, estorne antes o recebimento em Contas a receber."
  : s === "FATURADA" ? "Medição faturada: para corrigir, cancele e gere outra."
  : s === "ENVIADA" || s === "APROVADA" ? `Medição ${s === "ENVIADA" ? "enviada" : "aprovada"}: para corrigir, ${s === "ENVIADA" ? "registre a recusa" : "cancele e gere outra"}.` : null;
/** A medição que conta no acumulado (todas menos a cancelada) */
export const contaNoAcumulado = (s: string) => s !== "CANCELADA";

/** As bases da medição: os itens da planilha do contrato, ou o valor de cada etapa (obra sem planilha) */
export const BASES_MEDICAO = ["PLANILHA", "ETAPAS"] as const;
export type BaseMedicao = (typeof BASES_MEDICAO)[number];

/* ───────── periodicidade ───────── */

export const PERIODICIDADES = ["MENSAL", "QUINZENAL", "ETAPA"] as const;
export type Periodicidade = (typeof PERIODICIDADES)[number];
export const LABEL_PERIODICIDADE: Record<Periodicidade, string> = { MENSAL: "Mensal", QUINZENAL: "Quinzenal", ETAPA: "Por etapa concluída" };

const somarDias = (iso: string, dias: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10);
const fimDoMes = (iso: string) => somarDias(`${somarMeses(`${iso.slice(0, 7)}-01`, 1)}`, -1);

/**
 * O período sugerido para a medição nova: começa no dia seguinte ao fim da última medição (ou no início da obra, ou no
 * primeiro dia do mês de hoje) e termina pela periodicidade — mensal no fim do mês, quinzenal 15 dias depois, por etapa
 * hoje. O fim nunca passa de hoje nem fica antes do início.
 */
export function periodoSugerido(p: { ultimoFim: string | null; inicioObra: string | null; periodicidade: string | null; hoje: string }): { inicio: string; fim: string } {
  const inicio = p.ultimoFim ? somarDias(p.ultimoFim, 1) : p.inicioObra ?? `${p.hoje.slice(0, 7)}-01`;
  const alvo = p.periodicidade === "QUINZENAL" ? somarDias(inicio, 14) : p.periodicidade === "ETAPA" ? p.hoje : fimDoMes(inicio);
  const fim = alvo > p.hoje ? p.hoje : alvo;
  return { inicio, fim: fim < inicio ? inicio : fim };
}

/* ───────── a linha da medição ───────── */

export interface LinhaMedicao {
  /** Contratado, acumulado anterior (das medições anteriores que contam) e o do período */
  quantidadeContratada: number; valorUnitario: number; quantidadeAnterior: number; quantidadePeriodo: number;
}
export const acumuladoAtual = (l: Pick<LinhaMedicao, "quantidadeAnterior" | "quantidadePeriodo">) => r4(l.quantidadeAnterior + l.quantidadePeriodo);
export const saldoLinha = (l: Pick<LinhaMedicao, "quantidadeContratada" | "quantidadeAnterior" | "quantidadePeriodo">) => r4(l.quantidadeContratada - l.quantidadeAnterior - l.quantidadePeriodo);
/** O valor do período sai do ACUMULADO: R$ (unitário × acumulado atual) − R$ (unitário × anterior). Medido até 100%, fecha o contratado. */
export const valorPeriodoLinha = (l: LinhaMedicao) => r2(r2(l.valorUnitario * acumuladoAtual(l)) - r2(l.valorUnitario * l.quantidadeAnterior));
export const valorContratadoLinha = (l: Pick<LinhaMedicao, "quantidadeContratada" | "valorUnitario">) => r2(l.quantidadeContratada * l.valorUnitario);
/** % de uma quantidade sobre o contratado (0 a 100, 2 casas) */
export const percentualDe = (q: number, contratada: number) => (contratada > 0 ? Math.round((q / contratada) * 10000) / 100 : 0);
/** A quantidade de um % do contratado (4 casas) */
export const quantidadeDoPercentual = (pct: number, contratada: number) => r4((pct / 100) * contratada);

export const MSG_QUANTIDADE_MEDICAO = "Quantidade inválida. Confira o campo.";
export const msgPassaDe100 = (l: Pick<LinhaMedicao, "quantidadeContratada" | "quantidadeAnterior">, unidade?: string | null) =>
  `Passa de 100% do item: o saldo é ${textoNumero(Math.max(0, r4(l.quantidadeContratada - l.quantidadeAnterior)))}${unidade ? ` ${unidade}` : ""}.`;

/** O erro da linha (null = ok): quantidade negativa, ou o acumulado passa de 100% do contratado (bloqueia; aditivo vem depois) */
export function erroDaLinha(l: LinhaMedicao & { unidade?: string | null }): string | null {
  if (!Number.isFinite(l.quantidadePeriodo) || l.quantidadePeriodo < 0) return MSG_QUANTIDADE_MEDICAO;
  if (acumuladoAtual(l) > l.quantidadeContratada + EPS) return msgPassaDe100(l, l.unidade);
  return null;
}

/* ───────── a proposta do período ───────── */

/**
 * A quantidade proposta para o período: o contratado × a fração executada ATÉ O FIM do período, menos o já medido,
 * entre 0 e o saldo. A fração da etapa é a do avanço (ajuste manual, quantidade executada sobre a prevista, ou OS
 * concluídas sobre as OS da etapa), contando só o que foi concluído até o fim do período. Linha sem etapa: 0.
 */
/**
 * A fração executada da etapa (0 a 1) para a PROPOSTA: a mesma ordem do avanço da etapa (ajuste manual, quantidade
 * executada sobre a prevista, OS concluídas sobre as OS da etapa), mas SEM o arredondamento de tela do avanço (uma casa
 * no %): 150 de 180 m é 0,8333…, e a proposta é 150 m, não 149,94.
 */
export function fracaoDaEtapa(e: { avancoManual: number | null; quantidadePrevista: number | null }, x: { osTotal: number; osConcluidas: number; quantidadeExecutada: number } | undefined): number {
  const f = (n: number) => Math.max(0, Math.min(1, n));
  if (e.avancoManual !== null && e.avancoManual !== undefined) return f(e.avancoManual / 100);
  if (!x) return 0;
  if (e.quantidadePrevista && e.quantidadePrevista > 0) return f(x.quantidadeExecutada / e.quantidadePrevista);
  if (x.osTotal > 0) return f(x.osConcluidas / x.osTotal);
  return 0;
}

export function quantidadeProposta(l: Pick<LinhaMedicao, "quantidadeContratada" | "quantidadeAnterior">, fracaoExecutada: number | null): number {
  if (fracaoExecutada === null) return 0;
  const f = Math.max(0, Math.min(1, fracaoExecutada));
  const alvo = r4(l.quantidadeContratada * f);
  const saldo = Math.max(0, r4(l.quantidadeContratada - l.quantidadeAnterior));
  return Math.max(0, Math.min(saldo, r4(alvo - l.quantidadeAnterior)));
}

/* ───────── os valores da medição ───────── */

export interface ValoresMedicao { valorBruto: number; descontoEntrada: number; retencaoPercentual: number | null; retencaoValor: number; valorLiquido: number }

/**
 * Os valores da medição:
 *  - bruto: a soma do valor do período das linhas;
 *  - desconto da entrada (só no plano Misto): a entrada é abatida na proporção do que já foi medido sobre o valor fechado
 *    — o alvo acumulado é entrada × (bruto anterior + bruto) ÷ valor fechado (nunca mais que a entrada), e o desconto
 *    desta medição é o alvo menos o já descontado (entre 0 e o bruto). Medida a obra inteira, desconta a entrada exata;
 *  - retenção (opcional por obra): % sobre o bruto menos o desconto da entrada;
 *  - líquido: bruto − desconto − retenção.
 */
export function valoresDaMedicao(p: {
  brutoLinhas: readonly number[];
  plano: string | null;
  entrada: number;
  valorFechado: number | null;
  brutoAnterior: number;
  descontoAnterior: number;
  retencaoPercentual: number | null;
}): ValoresMedicao {
  const valorBruto = r2(p.brutoLinhas.reduce((s, v) => s + v, 0));
  let descontoEntrada = 0;
  if (p.plano === "MISTO" && p.entrada > 0 && p.valorFechado && p.valorFechado > 0) {
    const alvo = Math.min(r2(p.entrada), r2((p.entrada * (p.brutoAnterior + valorBruto)) / p.valorFechado));
    descontoEntrada = Math.max(0, Math.min(valorBruto, r2(alvo - p.descontoAnterior)));
  }
  const pct = p.retencaoPercentual !== null && p.retencaoPercentual > 0 ? p.retencaoPercentual : null;
  const retencaoValor = pct === null ? 0 : r2(((valorBruto - descontoEntrada) * pct) / 100);
  return { valorBruto, descontoEntrada, retencaoPercentual: pct, retencaoValor, valorLiquido: r2(valorBruto - descontoEntrada - retencaoValor) };
}

/* ───────── o que a tela manda ───────── */

const DATA = /^\d{4}-\d{2}-\d{2}$/;
/**
 * D-24 (22/12): medição de período que ainda não começou avisa e segue (há contrato que fatura antecipado). Vale para criar,
 * aprovar e faturar. null = o período já começou.
 */
export function avisoPeriodoFuturo(periodoInicio: string | null | undefined, hoje: string): string | null {
  if (!periodoInicio || !/^\d{4}-\d{2}-\d{2}$/.test(periodoInicio) || periodoInicio <= hoje) return null;
  return `O período começa em ${periodoInicio.split("-").reverse().join("/")}, depois de hoje. Confira se o contrato prevê faturar antes.`;
}

export const MSG_INICIO = "Informe o início do período.";
export const MSG_FIM = "Informe o fim do período.";
export const MSG_FIM_ANTES_INICIO = "O fim não pode ser antes do início. Confira as datas.";
const periodo = {
  periodoInicio: z.string({ required_error: MSG_INICIO }).regex(DATA, MSG_INICIO),
  periodoFim: z.string({ required_error: MSG_FIM }).regex(DATA, MSG_FIM),
};
const fimDepoisDoInicio = (d: { periodoInicio: string; periodoFim: string }, ctx: z.RefinementCtx) => {
  if (d.periodoFim < d.periodoInicio) ctx.addIssue({ code: "custom", path: ["periodoFim"], message: MSG_FIM_ANTES_INICIO });
};

export const novaMedicaoSchema = z.object(periodo).superRefine(fimDepoisDoInicio);
export type NovaMedicao = z.infer<typeof novaMedicaoSchema>;

const quantidade = z.union([z.number(), z.string(), z.null(), z.undefined()]).transform((v, ctx) => {
  if (v === null || v === undefined || v === "") return 0;
  const n = lerNumero(v);
  if (n === null || n < 0 || n > 1e11) { ctx.addIssue({ code: "custom", message: MSG_QUANTIDADE_MEDICAO }); return z.NEVER; }
  return r4(n);
});
export const salvarMedicaoSchema = z.object({
  ...periodo,
  observacao: z.union([z.string(), z.null(), z.undefined()]).transform((v) => (v ?? "").trim().slice(0, 2000) || null),
  /** As linhas da medição: o id da linha e a quantidade do período */
  linhas: z.array(z.object({ id: z.string().min(1), quantidadePeriodo: quantidade })).max(3000),
}).superRefine(fimDepoisDoInicio);
export type SalvarMedicao = z.infer<typeof salvarMedicaoSchema>;

export const MSG_MOTIVO_CANCELAMENTO = "Informe o motivo do cancelamento.";
export const cancelarMedicaoSchema = z.object({
  motivo: z.string({ required_error: MSG_MOTIVO_CANCELAMENTO }).trim().min(3, MSG_MOTIVO_CANCELAMENTO).max(500, "Até 500 caracteres."),
});

/** As configurações de medição da obra (aba Financeiro) */
export const MSG_RETENCAO = "A retenção vai de 0,01% a 99,99%.";
export const MSG_DIAS_VENCIMENTO = "Informe de 0 a 365 dias.";
export const MSG_DIAS_ALERTA = "Informe de 1 a 365 dias.";
export const configMedicaoSchema = z.object({
  periodicidade: z.enum(PERIODICIDADES, { errorMap: () => ({ message: "Escolha a periodicidade." }) }),
  diasVencimento: z.union([z.number(), z.string(), z.null(), z.undefined()]).transform((v, ctx) => {
    if (v === null || v === undefined || v === "") return null;
    const n = lerNumero(v);
    if (n === null || !Number.isInteger(n) || n < 0 || n > 365) { ctx.addIssue({ code: "custom", message: MSG_DIAS_VENCIMENTO }); return z.NEVER; }
    return n;
  }),
  retencao: z.boolean().default(false),
  retencaoPercentual: z.union([z.number(), z.string(), z.null(), z.undefined()]).transform((v) => (v === null || v === undefined || v === "" ? null : lerNumero(v) ?? Number.NaN)),
  assinatura: z.boolean().default(false),
  /** PR C: Pendências avisa a enviada sem aprovação há mais que estes dias (vazio = mantém) */
  diasAlerta: z.union([z.number(), z.string(), z.null(), z.undefined()]).transform((v, ctx) => {
    if (v === null || v === undefined || v === "") return null;
    const n = lerNumero(v);
    if (n === null || !Number.isInteger(n) || n < 1 || n > 365) { ctx.addIssue({ code: "custom", message: MSG_DIAS_ALERTA }); return z.NEVER; }
    return n;
  }),
}).superRefine((d, ctx) => {
  if (!d.retencao) return;
  const v = d.retencaoPercentual;
  if (v === null || Number.isNaN(v) || v <= 0 || v >= 100) ctx.addIssue({ code: "custom", path: ["retencaoPercentual"], message: MSG_RETENCAO });
});
export type ConfigMedicao = z.infer<typeof configMedicaoSchema>;

/* ───────── textos ───────── */

export const tituloMedicao = (numero: number) => `Medição ${numero}`;
/** "Bruto R$ X · desconto da entrada R$ Y · retenção 5% R$ Z · líquido R$ W" (para a trilha) */
export function resumoValores(v: ValoresMedicao): string {
  const partes = [`bruto ${reais(v.valorBruto)}`];
  if (v.descontoEntrada > 0) partes.push(`desconto da entrada ${reais(v.descontoEntrada)}`);
  if (v.retencaoPercentual !== null) partes.push(`retenção ${textoNumero(v.retencaoPercentual, 2)}% ${reais(v.retencaoValor)}`);
  partes.push(`líquido ${reais(v.valorLiquido)}`);
  return partes.join(" · ");
}

/* ───────── envio e aprovação ───────── */

export const CANAIS_ENVIO_MEDICAO = ["WHATSAPP", "EMAIL", "LINK"] as const;
export type CanalEnvioMedicao = (typeof CANAIS_ENVIO_MEDICAO)[number];
export const enviarMedicaoSchema = z.object({ canal: z.enum(CANAIS_ENVIO_MEDICAO, { errorMap: () => ({ message: "Canal de envio inválido. Atualize a página e tente de novo." }) }), ...opcoesDiarioEnvio });
/** Pode ir ao cliente: o rascunho (vira Enviada) e a enviada (reenvio) */
export const podeEnviarMedicao = (s: string) => s === "RASCUNHO" || s === "ENVIADA";
/** O escritório marca como aprovada: a enviada (ou o rascunho, quando o cliente aprovou por fora) */
export const podeAprovarMedicao = (s: string) => s === "RASCUNHO" || s === "ENVIADA";
/** Recusar (volta a rascunho): só a enviada */
export const podeRecusarMedicao = (s: string) => s === "ENVIADA";
/** O link do boletim; com o diário, as opções assinadas (`o`, de lib/projetos/opcoes-link) */
export const caminhoPublicoMedicao = (token: string, o?: string | null) => `/obra/medicao/${token}${o ? `?${new URLSearchParams({ o })}` : ""}`;

export const MSG_NOME_APROVACAO = "Informe o nome de quem aprova.";
export const MSG_ASSINATURA = "Assine no quadro.";
export const MSG_MOTIVO_RECUSA = "Informe o motivo da recusa.";
/** A aprovação pelo link (o cliente): nome, documento opcional e a assinatura (obrigatória quando a obra pede) */
export const aprovacaoLinkSchema = z.object({
  nome: z.string({ required_error: MSG_NOME_APROVACAO }).trim().min(3, MSG_NOME_APROVACAO).max(120, "Até 120 caracteres."),
  documento: z.union([z.string(), z.null(), z.undefined()]).transform((v) => (v ?? "").trim().slice(0, 30) || null),
  // SEG-24: o PNG do quadro conferido pelos bytes, até 300 KB (antes: qualquer "data:image/", cortado no meio)
  assinaturaUrl: z.union([z.string(), z.null(), z.undefined()]).transform((v) => (assinaturaPngAceita(v) ? v : null)),
});
/** O escritório marca como aprovada: o nome de quem aprovou do lado do cliente (o documento vem no arquivo) */
export const aprovacaoEscritorioSchema = z.object({ nome: aprovacaoLinkSchema.shape.nome });
export const recusaSchema = z.object({
  nome: z.union([z.string(), z.null(), z.undefined()]).transform((v) => (v ?? "").trim().slice(0, 120) || null),
  motivo: z.string({ required_error: MSG_MOTIVO_RECUSA }).trim().min(3, MSG_MOTIVO_RECUSA).max(1000, "Até 1.000 caracteres."),
});

/** A mensagem do WhatsApp (e do e-mail pelo programa de quem envia) */
export function mensagemMedicao(d: { obra: string; numero: number; periodo: string; valor: number; url: string; empresa: string }): string {
  return `${saudacao()}\n\nSegue a ${tituloMedicao(d.numero).toLowerCase()} da obra ${d.obra} (período ${d.periodo}), no valor de ${reais(d.valor)}, para conferência e aprovação:\n${d.url}\n\nAtenciosamente,\n${d.empresa}`;
}
export const textoPeriodo = (inicio: string, fim: string) => `${inicio.split("-").reverse().join("/")} a ${fim.split("-").reverse().join("/")}`;

/* ───────── a conta a receber, a retenção e as pendências (PR C) ───────── */

/** Os dias do vencimento quando a obra não definiu (Configurar › Vencimento após a aprovação) */
export const DIAS_VENCIMENTO_PADRAO = 30;
/** O vencimento da conta da medição: N dias depois do dia da aprovação */
export const vencimentoDaMedicao = (diaAprovacao: string, dias: number | null | undefined) => somarDias(diaAprovacao, dias ?? DIAS_VENCIMENTO_PADRAO);
/** A aprovada antes das contas (PR B) ainda não tem conta: "Faturar" gera */
export const podeFaturarMedicao = (s: string) => s === "APROVADA";
const rotuloDoc = (doc: string | null) => (doc === "MATERIAIS" ? " (materiais e equipamentos)" : doc === "SERVICO" ? " (serviços)" : "");
/** A descrição da conta da medição no contas a receber */
export const descricaoContaMedicao = (numero: number, doc: string | null, obra: { numero: string; titulo: string }) =>
  `${tituloMedicao(numero)}${rotuloDoc(doc)} — ${obra.numero} ${obra.titulo}`.slice(0, 300);
/** A descrição da conta da liberação da retenção */
export const descricaoContaRetencao = (doc: string | null, obra: { numero: string; titulo: string }) =>
  `Liberação da retenção${rotuloDoc(doc)} — ${obra.numero} ${obra.titulo}`.slice(0, 300);
/** A retenção só é retida de fato depois da aprovação (a aprovada, a faturada e a recebida): é o que pode ser liberado */
export const SITUACOES_QUE_RETEM = ["APROVADA", "FATURADA", "RECEBIDA"] as const;
export const retem = (s: string) => (SITUACOES_QUE_RETEM as readonly string[]).includes(s);
/** O retido que ainda não virou conta a receber */
export const retencaoALiberar = (retido: number, liberado: number) => Math.max(0, r2(retido - liberado));

/** Dias inteiros de um dia ("AAAA-MM-DD") a outro */
export const diasEntre = (de: string, ate: string) => Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000);

/**
 * A obra tem MEDIÇÃO A EMITIR? Pela periodicidade, contando do dia seguinte ao fim da última medição (ou do início da
 * obra): mensal, quando o mês desse começo já fechou; quinzenal, quando passaram 15 dias; por etapa, quando uma etapa
 * terminou depois da última medição. Nunca com uma medição em rascunho (já está sendo emitida) nem sem saldo a medir.
 */
export function temMedicaoAEmitir(p: {
  periodicidade: string | null; ultimoFim: string | null; inicioObra: string | null; hoje: string;
  temRascunho: boolean; saldo: number; etapaConcluidaSemMedir: boolean;
}): boolean {
  if (p.temRascunho || p.saldo < 0.01) return false;
  if (p.periodicidade === "ETAPA") return p.etapaConcluidaSemMedir;
  const inicio = p.ultimoFim ? somarDias(p.ultimoFim, 1) : p.inicioObra;
  if (!inicio || inicio > p.hoje) return false;
  if (p.periodicidade === "QUINZENAL") return somarDias(inicio, 14) < p.hoje;
  return fimDoMes(inicio) < p.hoje;
}

/** A medição enviada está há mais que N dias sem aprovação? (os dias desde o envio, ou null) */
export function diasAguardandoAprovacao(p: { situacao: string; enviadaDia: string | null; hoje: string; diasAlerta: number }): number | null {
  if (p.situacao !== "ENVIADA" || !p.enviadaDia) return null;
  const d = diasEntre(p.enviadaDia, p.hoje);
  return d > p.diasAlerta ? d : null;
}

export const MSG_VENCIMENTO_RETENCAO = "Informe o vencimento.";
/** A liberação da retenção: o vencimento da conta */
export const liberarRetencaoSchema = z.object({ vencimento: z.string({ required_error: MSG_VENCIMENTO_RETENCAO }).regex(DATA, MSG_VENCIMENTO_RETENCAO) });
