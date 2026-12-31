/**
 * DESPESA RECORRENTE (contas a pagar) — regras PURAS (sem banco), usadas pela tela, pela geração e
 * pela edição com escopo. O motor de datas é o MESMO do contrato recorrente
 * (lib/financeiro/contrato-previsao.ts): mesma soma de meses, mesmo "dia do mês" que respeita o fim
 * do mês e mesmo ajuste de fim de semana.
 *
 * Regras do módulo:
 *  - o valor é o de CADA ocorrência e NÃO multiplica (trimestral de R$ 900 = R$ 900 a cada 3 meses);
 *  - uma ocorrência por competência (mês/ano) — é o que o índice único do banco cobra;
 *  - SEMPRE COM FIM (P4, igual ao Conta Azul): a regra nova termina após N ocorrências (de 2 a 120) e as contas
 *    nascem todas de uma vez. As regras antigas, por competência final ou sem fim, continuam valendo como estão (o cron
 *    segue abrindo as sem fim);
 *  - regra pausada ou encerrada não gera; a conta já gerada é independente e continua como está.
 */
import {
  MAX_OCORRENCIAS, MIN_OCORRENCIAS, MSG_OCORRENCIAS, PASSO_MAX, atalhoDaRegra as atalhoDaRegraComum, competenciaAntes,
  competenciasDaRegra, diaValido, horizonteRolante, rotuloCompetencia, somarMeses, textoFrequencia,
  validarRegra as validarRegraComum, MSG_TERMINO_INVALIDO as MSG_TERMINO_COMUM, type Competencia, type RegraRecorrencia,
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
  MSG_FIM_ANTES_DO_INICIO, MIN_OCORRENCIAS, MAX_OCORRENCIAS, MSG_OCORRENCIAS,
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

/** Sempre com fim: a regra nova termina após N ocorrências, de MIN_OCORRENCIAS a MAX_OCORRENCIAS */
export const ocorrenciasValidas = (n: unknown) =>
  Number.isInteger(n) && (n as number) >= MIN_OCORRENCIAS && (n as number) <= MAX_OCORRENCIAS;
export const MSG_TERMINO_INVALIDO = MSG_OCORRENCIAS;

/**
 * A última competência de uma regra que termina por número de ocorrências (null quando não termina assim). É até
 * onde a geração vai de uma vez: as contas da regra com fim nascem todas juntas.
 */
export function fimPorOcorrencias(regra: Pick<RegraRecorrencia, "passoMeses" | "inicioAno" | "inicioMes" | "ocorrencias">): Competencia | null {
  if (!regra.ocorrencias || regra.ocorrencias < 1) return null;
  const passo = Math.max(1, Math.floor(regra.passoMeses || 1));
  return somarMeses(regra.inicioAno, regra.inicioMes, passo * (Math.floor(regra.ocorrencias) - 1));
}

/** Até onde gerar: o término da regra (data ou número) ou, só nas regras antigas sem fim, o horizonte rolante */
export function limiteDaGeracao(regra: RegraRecorrencia, hoje: Competencia, meses = 12): Competencia {
  if (regra.fimAno && regra.fimMes) return { ano: regra.fimAno, mes: regra.fimMes };
  return fimPorOcorrencias(regra) ?? horizonteRolante(hoje, meses);
}

/** Regra sem término (só as de antes do P4): o cron segue abrindo as contas dela */
export const regraSemFim = (r: Pick<RegraRecorrencia, "fimAno" | "fimMes" | "ocorrencias">) => !(r.fimAno && r.fimMes) && !r.ocorrencias;

/**
 * O "5/12" de cada conta da regra, para a lista: o número gravado ou a posição pela competência (as contas de antes do
 * P4). O total é o tamanho do conjunto, só quando a regra tem fim (sem fim, o número sozinho).
 */
export function numerosDasOcorrencias(
  contas: readonly { id: string; refAno: number | null; refMes: number | null; recorrenciaNumero?: number | null }[],
  comFim: boolean,
  totalDaRegra?: number | null,
): Map<string, { numero: number; total: number | null }> {
  const ordem = [...contas].sort((a, b) =>
    (a.recorrenciaNumero != null && b.recorrenciaNumero != null)
      ? a.recorrenciaNumero - b.recorrenciaNumero
      : (a.refAno ?? 0) * 12 + (a.refMes ?? 0) - ((b.refAno ?? 0) * 12 + (b.refMes ?? 0)));
  const numeros = ordem.map((c, i) => c.recorrenciaNumero ?? i + 1);
  const total = comFim ? Math.max(totalDaRegra ?? 0, ordem.length, ...numeros, 0) : null;
  return new Map(ordem.map((c, i) => [c.id, { numero: numeros[i], total }]));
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

/** INDEFINIDO e DATA ficam só para ler as regras antigas: a tela oferece "termina após N ocorrências" */
export const TERMINOS = ["INDEFINIDO", "DATA", "OCORRENCIAS"] as const;
export type TerminoId = (typeof TERMINOS)[number];
export const ROTULO_TERMINO: Record<TerminoId, string> = {
  INDEFINIDO: "Sem data para terminar",
  DATA: "Até um mês",
  OCORRENCIAS: "Termina após",
};
export const AJUDA_TERMINO = `As contas são criadas todas de uma vez, até ${MAX_OCORRENCIAS} ocorrências.`;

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

/** O formulário como a tela abre: mensal, 12 vezes, dia do vencimento escolhido (ou hoje) e início sugerido. */
export function formRecorrenciaInicial(hoje: { ano: number; mes: number; dia: number }, diaVencimento?: number | null): FormRecorrencia {
  const dia = diaValido(diaVencimento) ? (diaVencimento as number) : hoje.dia;
  const inicio = inicioSugerido(hoje, dia);
  return {
    passoMeses: "1", diaVencimento: String(dia), ajusteDiaNaoUtil: "MANTER",
    inicioAno: String(inicio.ano), inicioMes: String(inicio.mes),
    termino: "OCORRENCIAS", fimAno: "", fimMes: "", ocorrencias: "12", valorEstimado: false,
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

/**
 * O formulário preenchido com uma regra que já existe (para editar). Sempre com fim: a regra antiga "até um mês"
 * aparece como o número de ocorrências que dá o mesmo fim; a sem fim aparece com o número vazio, e a tela pede o
 * término para salvar.
 */
export function formDaRegra(r: RegraRecorrencia & { valorEstimado?: boolean | null }): FormRecorrencia {
  const passo = Math.max(1, Math.floor(r.passoMeses || 1));
  const porData = r.fimAno && r.fimMes
    ? competenciasDaRegra({ ...r, ocorrencias: null, situacao: "ATIVA" }, { ano: r.fimAno, mes: r.fimMes }).length
    : 0;
  const ocorrencias = r.ocorrencias ?? (porData || null);
  return {
    passoMeses: String(passo),
    diaVencimento: String(r.diaVencimento), ajusteDiaNaoUtil: r.ajusteDiaNaoUtil || "MANTER",
    inicioAno: String(r.inicioAno), inicioMes: String(r.inicioMes),
    termino: "OCORRENCIAS",
    fimAno: "", fimMes: "",
    ocorrencias: ocorrencias ? String(ocorrencias) : "", valorEstimado: !!r.valorEstimado,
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
 * o "Personalizar…". Cada um é a regra inteira (passo + número de ocorrências), como o rótulo diz: sempre com fim.
 */
export const ATALHOS_REPETICAO = [
  { id: "MENSAL_12", passoMeses: 1, ocorrencias: 12, rotulo: "Mensal: todo mês, 12 vezes" },
  { id: "MENSAL_24", passoMeses: 1, ocorrencias: 24, rotulo: "Mensal: todo mês, 24 vezes" },
  { id: "MENSAL_36", passoMeses: 1, ocorrencias: 36, rotulo: "Mensal: todo mês, 36 vezes" },
  { id: "TRIMESTRAL_4", passoMeses: 3, ocorrencias: 4, rotulo: "Trimestral: a cada 3 meses, 4 vezes" },
  { id: "SEMESTRAL_2", passoMeses: 6, ocorrencias: 2, rotulo: "Semestral: a cada 6 meses, 2 vezes" },
  { id: "ANUAL_5", passoMeses: 12, ocorrencias: 5, rotulo: "Anual: todo ano, 5 vezes" },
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
  /** O "5" do "5/12" (regras do P4): manda na ordem quando as duas contas têm */
  recorrenciaNumero?: number | null;
}

/** Conta paga (total ou parcial) nunca muda por edição de regra — nem conta cancelada. */
export const ocorrenciaEditavel = (c: OcorrenciaGerada) =>
  c.status !== "PAGO_TOTAL" && c.status !== "PAGO_PARCIAL" && c.status !== "CANCELADO" && !(Number(c.valorPago ?? 0) > 0);

/** A ocorrência vem depois do alvo na repetição: pelo número das duas ou, nas regras antigas, pela competência */
export function vemDepois(c: OcorrenciaGerada, alvo: OcorrenciaGerada): boolean {
  if (alvo.recorrenciaNumero != null && c.recorrenciaNumero != null) return c.recorrenciaNumero > alvo.recorrenciaNumero;
  if (!alvo.refAno || !alvo.refMes || !c.refAno || !c.refMes) return false;
  return competenciaAntes({ ano: alvo.refAno, mes: alvo.refMes }, { ano: c.refAno, mes: c.refMes });
}

/**
 * Quais ocorrências a edição alcança. "ESTA": só a que a pessoa abriu. "ESTA_E_PROXIMAS": ela e as
 * de competência posterior — sempre apenas as que ainda dá para mexer (nunca as pagas).
 */
export function ocorrenciasDoEscopo(contas: OcorrenciaGerada[], alvo: OcorrenciaGerada, escopo: EscopoEdicao): OcorrenciaGerada[] {
  if (escopo === "ESTA") return ocorrenciaEditavel(alvo) ? [alvo] : [];
  return contas.filter((c) => ocorrenciaEditavel(c) && (c.id === alvo.id || vemDepois(c, alvo)));
}

/**
 * O que muda na REGRA quando o escopo é "esta e as próximas": a regra passa a valer do alvo em diante. Na regra que
 * termina por número de ocorrências, o número desconta as que ficaram antes do alvo: o fim não anda.
 */
export function regraDoEscopo(regra: RegraRecorrencia, alvo: Competencia, mudancas: Partial<RegraRecorrencia> & { valor?: number }): Partial<RegraRecorrencia> & { valor?: number } {
  // o início da regra só anda para a frente: competência anterior à atual não é reescrita
  const anda = competenciaAntes({ ano: regra.inicioAno, mes: regra.inicioMes }, alvo);
  const inicio = anda ? alvo : { ano: regra.inicioAno, mes: regra.inicioMes };
  const base = mudancas.ocorrencias ?? regra.ocorrencias;
  const ocorrencias = anda && base
    ? Math.max(1, base - competenciasDaRegra({ ...regra, ocorrencias: base, fimAno: null, fimMes: null, situacao: "ATIVA" }, alvo)
      .filter((c) => competenciaAntes(c, alvo)).length)
    : undefined;
  return { ...mudancas, inicioAno: inicio.ano, inicioMes: inicio.mes, ...(ocorrencias !== undefined && { ocorrencias }) };
}

/* ───────── mensagens ───────── */

export const MSG_SEM_PERMISSAO = "Sem permissão para esta ação. Fale com o administrador.";
export const MSG_ENCERRADA = "Esta despesa recorrente já foi encerrada. Atualize a página.";
export const MSG_JA_RECORRENTE = "Esta conta já faz parte de uma despesa recorrente.";
export const MSG_CONTA_PAGA = "Conta já paga não muda: lance um estorno ou um ajuste.";

/**
 * Valida a regra inteira; devolve a primeira mensagem de erro, ou null quando está boa. `comFim`: a regra nova (e a
 * antiga que está sendo editada no término) precisa terminar após N ocorrências, de 2 a 120.
 */
export function validarRegra(r: Partial<RegraRecorrencia> & { valor?: unknown; descricao?: string }, o: { comFim?: boolean } = {}): string | null {
  const m = validarRegraComum(r, { msgSemDescricao: "Descreva a despesa (ex.: Aluguel do galpão).", comFim: o.comFim });
  // o término errado tem uma só mensagem na despesa, a da regra com fim
  if (m === MSG_TERMINO_COMUM) return MSG_TERMINO_INVALIDO;
  // nem a regra antiga passa do máximo
  if (!m && typeof r.ocorrencias === "number" && r.ocorrencias > MAX_OCORRENCIAS) return MSG_TERMINO_INVALIDO;
  return m;
}
