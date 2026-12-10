/**
 * DESPESA RECORRENTE (contas a pagar) — regras PURAS (sem banco), usadas pela tela, pela geração e
 * pela edição com escopo. O motor de datas é o MESMO do contrato recorrente
 * (lib/financeiro/contrato-previsao.ts): mesma soma de meses, mesmo "dia do mês" que respeita o fim
 * do mês e mesmo ajuste de fim de semana.
 *
 * Regras do módulo:
 *  - o valor é o de CADA ocorrência e NÃO multiplica (trimestral de R$ 900 = R$ 900 a cada 3 meses);
 *  - uma ocorrência por competência (mês/ano) — é o que o índice único do banco cobra;
 *  - término por competência final, por número de ocorrências, ou indefinido (horizonte rolante);
 *  - regra pausada ou encerrada não gera; a conta já gerada é independente e continua como está.
 */
import {
  PASSO_MAX, atalhoDaRegra as atalhoDaRegraComum, competenciaAntes, competenciasDaRegra, diaValido,
  rotuloCompetencia, somarMeses, textoFrequencia, validarRegra as validarRegraComum,
  type Competencia, type RegraRecorrencia,
} from "./recorrencia";

/*
 * As regras de data e de regra saíram para o módulo comum (lib/financeiro/recorrencia.ts, PR 4 do contas a receber)
 * sem mudar o comportamento: este arquivo as reexporta, e o que é só do contas a pagar continua aqui (situação,
 * término indefinido, o formulário da tela, os atalhos, o escopo da edição e as mensagens).
 */
export {
  FREQUENCIAS, PASSO_MAX, passoValido, passoDaFrequencia, frequenciaDoPasso, textoFrequencia, MIN_DIA, MAX_DIA, diaValido,
  competenciaAntes, mesmaCompetencia, rotuloCompetencia, descricaoDaOcorrencia, horizonteRolante, competenciasDaRegra,
  vencimentoDaOcorrencia, previaDaRegra, textoRepeticao, PERSONALIZAR, MSG_DIA_INVALIDO, MSG_PASSO_INVALIDO, MSG_VALOR_INVALIDO,
  MSG_TERMINO_INVALIDO, MSG_FIM_ANTES_DO_INICIO,
} from "./recorrencia";
export type { FrequenciaId, Competencia, RegraRecorrencia, PreviaOcorrencia } from "./recorrencia";

/* ───────── a regra ───────── */

export const SITUACOES = ["ATIVA", "PAUSADA", "ENCERRADA"] as const;
export type SituacaoRecorrencia = (typeof SITUACOES)[number];
export const ROTULO_SITUACAO: Record<SituacaoRecorrencia, string> = {
  ATIVA: "Ativa", PAUSADA: "Pausada", ENCERRADA: "Encerrada",
};

/**
 * Onde a regra começa: no mês corrente, se o dia de vencimento ainda não passou; no mês seguinte,
 * se já passou. (É a sugestão da tela; a pessoa pode escolher outro início.)
 */
export function inicioSugerido(hoje: { ano: number; mes: number; dia: number }, diaVencimento: number): Competencia {
  const atual = { ano: hoje.ano, mes: hoje.mes };
  return diaVencimento >= hoje.dia ? atual : somarMeses(atual.ano, atual.mes, 1);
}

/** Quantas ocorrências a regra ainda tem depois de `depois` (null = indefinido) */
export function ocorrenciasRestantes(regra: RegraRecorrencia, depois: Competencia): number | null {
  if (!regra.ocorrencias && !(regra.fimAno && regra.fimMes)) return null;
  const longe = somarMeses(depois.ano, depois.mes, PASSO_MAX * 12);
  return competenciasDaRegra(regra, longe).filter((c) => competenciaAntes(depois, c)).length;
}

/** "Todo mês, dia 10 · R$ 2.500,00 · até dez/2027" — o resumo que a tela mostra */
export function resumoDaRegra(regra: RegraRecorrencia & { valor?: number | null; valorEstimado?: boolean }, formatarMoeda: (v: number) => string): string {
  const partes = [`${textoFrequencia(regra.passoMeses)}, dia ${regra.diaVencimento}`];
  if (regra.valor != null) partes.push(`${formatarMoeda(Number(regra.valor))}${regra.valorEstimado ? " (estimado)" : ""}`);
  if (regra.fimAno && regra.fimMes) partes.push(`até ${rotuloCompetencia(regra.fimAno, regra.fimMes)}`);
  else if (regra.ocorrencias) partes.push(regra.ocorrencias === 1 ? "1 ocorrência" : `${regra.ocorrencias} ocorrências`);
  else partes.push("sem data para terminar");
  return partes.join(" · ");
}

/* ───────── o formulário da tela ───────── */

export const TERMINOS = ["INDEFINIDO", "DATA", "OCORRENCIAS"] as const;
export type TerminoId = (typeof TERMINOS)[number];
export const ROTULO_TERMINO: Record<TerminoId, string> = {
  INDEFINIDO: "Sem data para terminar",
  DATA: "Até um mês",
  OCORRENCIAS: "Depois de N ocorrências",
};
export const AJUDA_TERMINO = "Sem data para terminar, o sistema mantém sempre uns 12 meses de contas geradas à frente e vai empurrando esse horizonte sozinho.";

/** O formulário guarda texto (é o que o <input> devolve); `corpoDaRecorrencia` converte. */
export interface FormRecorrencia {
  /** meses entre uma ocorrência e a próxima (1 = todo mês) — é ele que manda */
  passoMeses: string;
  diaVencimento: string;
  ajusteDiaNaoUtil: string;
  inicioAno: string;
  inicioMes: string;
  termino: TerminoId;
  fimAno: string;
  fimMes: string;
  ocorrencias: string;
  valorEstimado: boolean;
}

/** O formulário como a tela abre: mensal, dia do vencimento escolhido (ou hoje) e início sugerido. */
export function formRecorrenciaInicial(hoje: { ano: number; mes: number; dia: number }, diaVencimento?: number | null): FormRecorrencia {
  const dia = diaValido(diaVencimento) ? (diaVencimento as number) : hoje.dia;
  const inicio = inicioSugerido(hoje, dia);
  return {
    passoMeses: "1", diaVencimento: String(dia), ajusteDiaNaoUtil: "MANTER",
    inicioAno: String(inicio.ano), inicioMes: String(inicio.mes),
    termino: "INDEFINIDO", fimAno: "", fimMes: "", ocorrencias: "", valorEstimado: false,
  };
}

/**
 * QA-51: ligar "Repetir esta conta" com o vencimento já digitado. O 1º vencimento é o digitado (a competência dele) e o
 * dia do mês sai dele: 15/12/2026 repete todo dia 15, a partir de dezembro/2026. Sem data válida, o padrão de sempre (hoje).
 */
export function formRecorrenciaDoVencimento(hoje: { ano: number; mes: number; dia: number }, vencimento: string | null | undefined): FormRecorrencia {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(vencimento ?? "");
  const [ano, mes, dia] = m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [0, 0, 0];
  if (!m || mes < 1 || mes > 12 || !diaValido(dia)) return formRecorrenciaInicial(hoje);
  return { ...formRecorrenciaInicial(hoje, dia), inicioAno: String(ano), inicioMes: String(mes) };
}

/** O formulário preenchido com uma regra que já existe (para editar). */
export function formDaRegra(r: RegraRecorrencia & { valorEstimado?: boolean | null }): FormRecorrencia {
  const passo = Math.max(1, Math.floor(r.passoMeses || 1));
  return {
    passoMeses: String(passo),
    diaVencimento: String(r.diaVencimento), ajusteDiaNaoUtil: r.ajusteDiaNaoUtil || "MANTER",
    inicioAno: String(r.inicioAno), inicioMes: String(r.inicioMes),
    termino: r.fimAno && r.fimMes ? "DATA" : r.ocorrencias ? "OCORRENCIAS" : "INDEFINIDO",
    fimAno: r.fimAno ? String(r.fimAno) : "", fimMes: r.fimMes ? String(r.fimMes) : "",
    ocorrencias: r.ocorrencias ? String(r.ocorrencias) : "", valorEstimado: !!r.valorEstimado,
  };
}

const inteiro = (v: string) => { const n = Number(v); return Number.isFinite(n) ? Math.floor(n) : NaN; };

/**
 * O que a tela manda para a API. O término escolhido manda nos campos: "até um mês" leva só a
 * competência final, "N ocorrências" leva só o número, "sem data" não leva nenhum dos dois (é o que
 * o servidor cobra em `validarRegra`: os dois juntos são recusados).
 */
export function corpoDaRecorrencia(f: FormRecorrencia) {
  return {
    passoMeses: inteiro(f.passoMeses),
    diaVencimento: inteiro(f.diaVencimento),
    ajusteDiaNaoUtil: f.ajusteDiaNaoUtil || "MANTER",
    inicioAno: inteiro(f.inicioAno),
    inicioMes: inteiro(f.inicioMes),
    fimAno: f.termino === "DATA" && f.fimAno ? inteiro(f.fimAno) : null,
    fimMes: f.termino === "DATA" && f.fimMes ? inteiro(f.fimMes) : null,
    ocorrencias: f.termino === "OCORRENCIAS" && f.ocorrencias ? inteiro(f.ocorrencias) : null,
    valorEstimado: !!f.valorEstimado,
  };
}

/** Os anos que o seletor de competência oferece: do ano corrente até 5 à frente. */
export const anosDoSeletor = (ano: number) => Array.from({ length: 6 }, (_, i) => ano + i);

/* ───────── atalhos de repetição e prévia ───────── */

/**
 * Os atalhos do seletor "Configurações de repetição" — o que quase todo mundo escolhe, sem abrir
 * o "Personalizar…". Cada um é a regra inteira (passo + término), como o rótulo diz.
 */
export const ATALHOS_REPETICAO = [
  { id: "MENSAL_SEM_FIM", passoMeses: 1, ocorrencias: null, rotulo: "Mensal: todo mês, sem data para terminar" },
  { id: "MENSAL_12", passoMeses: 1, ocorrencias: 12, rotulo: "Mensal: todo mês, 12 vezes" },
  { id: "MENSAL_24", passoMeses: 1, ocorrencias: 24, rotulo: "Mensal: todo mês, 24 vezes" },
  { id: "TRIMESTRAL_SEM_FIM", passoMeses: 3, ocorrencias: null, rotulo: "Trimestral: a cada 3 meses, sem data para terminar" },
  { id: "ANUAL_SEM_FIM", passoMeses: 12, ocorrencias: null, rotulo: "Anual: todo ano, sem data para terminar" },
] as const;
export type AtalhoId = (typeof ATALHOS_REPETICAO)[number]["id"] | "CUSTOM";

/** O atalho que uma regra representa, ou "CUSTOM" quando ela não é nenhum deles. */
export function atalhoDaRegra(r: { passoMeses: number; ocorrencias?: number | null; fimAno?: number | null; fimMes?: number | null }): AtalhoId {
  return atalhoDaRegraComum(r, ATALHOS_REPETICAO) as AtalhoId;
}

/* ───────── editar com escopo ───────── */

export const ESCOPOS = ["ESTA", "ESTA_E_PROXIMAS"] as const;
export type EscopoEdicao = (typeof ESCOPOS)[number];
export const ROTULO_ESCOPO: Record<EscopoEdicao, string> = {
  ESTA: "Só esta ocorrência",
  ESTA_E_PROXIMAS: "Esta e as próximas em aberto",
};
export const AJUDA_ESCOPO: Record<EscopoEdicao, string> = {
  ESTA: "O ajuste vale só para este mês. A regra continua como está.",
  ESTA_E_PROXIMAS: "Muda a regra daqui para a frente e as contas futuras que ainda não foram pagas. As já pagas não mudam.",
};

/** Uma ocorrência já gerada, do ponto de vista da edição */
export interface OcorrenciaGerada {
  id: string;
  refAno: number | null;
  refMes: number | null;
  status: string;
  valorPago?: number | null;
}

/** Conta paga (total ou parcial) nunca muda por edição de regra — nem conta cancelada. */
export const ocorrenciaEditavel = (c: OcorrenciaGerada) =>
  c.status !== "PAGO_TOTAL" && c.status !== "PAGO_PARCIAL" && c.status !== "CANCELADO" && !(Number(c.valorPago ?? 0) > 0);

/**
 * Quais ocorrências a edição alcança. "ESTA": só a que a pessoa abriu. "ESTA_E_PROXIMAS": ela e as
 * de competência posterior — sempre apenas as que ainda dá para mexer (nunca as pagas).
 */
export function ocorrenciasDoEscopo(contas: OcorrenciaGerada[], alvo: OcorrenciaGerada, escopo: EscopoEdicao): OcorrenciaGerada[] {
  if (escopo === "ESTA") return ocorrenciaEditavel(alvo) ? [alvo] : [];
  const refAlvo = alvo.refAno && alvo.refMes ? { ano: alvo.refAno, mes: alvo.refMes } : null;
  return contas.filter((c) => {
    if (!ocorrenciaEditavel(c)) return false;
    if (c.id === alvo.id) return true;
    if (!refAlvo || !c.refAno || !c.refMes) return false;
    return competenciaAntes(refAlvo, { ano: c.refAno, mes: c.refMes });
  });
}

/** O que muda na REGRA quando o escopo é "esta e as próximas": a regra passa a valer do alvo em diante. */
export function regraDoEscopo(regra: RegraRecorrencia, alvo: Competencia, mudancas: Partial<RegraRecorrencia> & { valor?: number }): Partial<RegraRecorrencia> & { valor?: number } {
  // o início da regra só anda para a frente: competência anterior à atual não é reescrita
  const inicio = competenciaAntes({ ano: regra.inicioAno, mes: regra.inicioMes }, alvo) ? alvo : { ano: regra.inicioAno, mes: regra.inicioMes };
  return { ...mudancas, inicioAno: inicio.ano, inicioMes: inicio.mes };
}

/* ───────── mensagens ───────── */

export const MSG_SEM_PERMISSAO = "Sem permissão para esta ação";
export const MSG_ENCERRADA = "Esta despesa recorrente já foi encerrada.";
export const MSG_JA_RECORRENTE = "Esta conta já faz parte de uma despesa recorrente.";
export const MSG_CONTA_PAGA = "Conta já paga não muda: lance um estorno ou um ajuste.";

/** Valida a regra inteira; devolve a primeira mensagem de erro, ou null quando está boa. */
export function validarRegra(r: Partial<RegraRecorrencia> & { valor?: unknown; descricao?: string }): string | null {
  return validarRegraComum(r, { msgSemDescricao: "Descreva a despesa (ex.: Aluguel do galpão)." });
}
