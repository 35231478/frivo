/**
 * REPETIÇÃO — o módulo COMUM de contas a pagar e a receber (docs/contas-receber/proposta.md, 1.4;
 * docs/contas-pagar/componente-comum.md, item 7). Regras PURAS (sem banco), usadas pela tela, pela geração e pela
 * edição dos dois lados. O servidor de cada lado continua seu.
 *
 * O motor de datas é o MESMO do contrato recorrente (lib/financeiro/contrato-previsao.ts): mesma soma de meses, mesmo
 * "dia do mês" que respeita o fim do mês e mesmo ajuste de fim de semana. Nada de caminho paralelo para as datas.
 *
 * Duas formas de regra moram aqui:
 *  - a do contas a pagar de hoje (passo em meses, término por competência final, por número de ocorrências ou
 *    indefinido): as funções saíram de lib/financeiro/conta-pagar-recorrencia.ts sem mudar o comportamento, e aquele
 *    arquivo as reexporta;
 *  - a regra COM FIM (resposta 1 do Edione, docs/contas-receber/perguntas.md): a cada N dias, semanas, meses ou anos,
 *    sempre com um número de ocorrências (de 2 a 120). É a única forma nova: a repetição sem fim não entra mais. O
 *    contas a receber usa esta; o contas a pagar, quando ligar a Nova despesa no formulário comum.
 *
 * O valor é o de CADA ocorrência e NÃO multiplica (trimestral de R$ 900 = R$ 900 a cada 3 meses).
 */
import { ajustarFimDeSemana, diaDoMes, somarMeses } from "./contrato-previsao";

export { ajustarFimDeSemana, diaDoMes, somarMeses };

/* ───────── frequência em meses (a do contas a pagar) ───────── */

export const FREQUENCIAS = [
  { id: "MENSAL", passo: 1, rotulo: "Mensal" },
  { id: "BIMESTRAL", passo: 2, rotulo: "Bimestral (a cada 2 meses)" },
  { id: "TRIMESTRAL", passo: 3, rotulo: "Trimestral (a cada 3 meses)" },
  { id: "QUADRIMESTRAL", passo: 4, rotulo: "Quadrimestral (a cada 4 meses)" },
  { id: "SEMESTRAL", passo: 6, rotulo: "Semestral (a cada 6 meses)" },
  { id: "ANUAL", passo: 12, rotulo: "Anual" },
] as const;
export type FrequenciaId = (typeof FREQUENCIAS)[number]["id"] | "CUSTOM";

/** Quantos meses no máximo entre uma ocorrência e a seguinte (5 anos) */
export const PASSO_MAX = 60;
export const passoValido = (n: unknown) => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= PASSO_MAX;

export const passoDaFrequencia = (id: string, custom?: number | null) =>
  FREQUENCIAS.find((f) => f.id === id)?.passo ?? Math.max(1, Math.min(PASSO_MAX, Math.floor(Number(custom ?? 1)) || 1));

/** A frequência que o passo representa — "CUSTOM" quando não é nenhuma das nomeadas */
export const frequenciaDoPasso = (passo: number): FrequenciaId => FREQUENCIAS.find((f) => f.passo === passo)?.id ?? "CUSTOM";

/** "Todo mês" · "A cada 3 meses" · "Todo ano" */
export function textoFrequencia(passo: number): string {
  if (passo <= 1) return "Todo mês";
  if (passo === 12) return "Todo ano";
  return `A cada ${passo} meses`;
}

/* ───────── frequência com unidade (a regra com fim) ───────── */

/** "Repetir a cada N" dias, semanas, meses ou anos (o seletor do Personalizar…) */
export const UNIDADES = ["DIA", "SEMANA", "MES", "ANO"] as const;
export type Unidade = (typeof UNIDADES)[number];
export const ROTULO_UNIDADE: Record<Unidade, { um: string; varios: string }> = {
  DIA: { um: "dia", varios: "dias" },
  SEMANA: { um: "semana", varios: "semanas" },
  MES: { um: "mês", varios: "meses" },
  ANO: { um: "ano", varios: "anos" },
};
/** O maior "a cada N" de cada unidade (um ano de dias, um ano de semanas, cinco anos de meses ou anos) */
export const PASSO_MAX_UNIDADE: Record<Unidade, number> = { DIA: 365, SEMANA: 52, MES: PASSO_MAX, ANO: 5 };
export const unidadeValida = (u: unknown): u is Unidade => UNIDADES.includes(u as Unidade);
export const passoValidoNaUnidade = (u: Unidade, n: unknown) => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= PASSO_MAX_UNIDADE[u];
/** Unidade de mês ou ano: o vencimento segue o "Cobrar sempre no" (dia do mês) */
export const porMes = (u: Unidade) => u === "MES" || u === "ANO";
/** Meses entre uma ocorrência e a próxima (só para mês e ano) */
export const passoEmMeses = (u: Unidade, passo: number) => (u === "ANO" ? passo * 12 : passo);
/** Dias entre uma ocorrência e a próxima (só para dia e semana) */
export const passoEmDias = (u: Unidade, passo: number) => (u === "SEMANA" ? passo * 7 : passo);

/** "Todo mês" · "A cada 2 semanas" · "Todo ano" · "Todo dia" */
export function textoDaFrequencia(u: Unidade, passo: number): string {
  if (u === "MES") return textoFrequencia(passo);
  if (u === "ANO") return passo <= 1 ? "Todo ano" : `A cada ${passo} anos`;
  if (u === "SEMANA") return passo <= 1 ? "Toda semana" : `A cada ${passo} semanas`;
  return passo <= 1 ? "Todo dia" : `A cada ${passo} dias`;
}

/* ───────── competência (mês/ano) ───────── */

export interface Competencia { ano: number; mes: number }

export const MIN_DIA = 1;
export const MAX_DIA = 31;
export const diaValido = (n: unknown) => Number.isInteger(n) && (n as number) >= MIN_DIA && (n as number) <= MAX_DIA;

const chave = (c: Competencia) => c.ano * 12 + (c.mes - 1);
export const competenciaAntes = (a: Competencia, b: Competencia) => chave(a) < chave(b);
export const mesmaCompetencia = (a: Competencia, b: Competencia) => chave(a) === chave(b);

/** "jan/2026" */
export const MESES_CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const rotuloCompetencia = (ano: number, mes: number) => `${MESES_CURTOS[mes - 1]}/${ano}`;

/** "Aluguel do galpão" + jan/2026 → "Aluguel do galpão — jan/2026" (o sufixo que a conta gerada no pagar leva) */
export const descricaoDaOcorrencia = (descricao: string, ano: number, mes: number) =>
  `${descricao.trim()} — ${rotuloCompetencia(ano, mes)}`;

/* ───────── a regra do contas a pagar (passo em meses, término opcional) ───────── */

export interface RegraRecorrencia {
  passoMeses: number;
  diaVencimento: number;
  /** ADIANTAR | POSTERGAR | MANTER — o mesmo vocabulário do contrato */
  ajusteDiaNaoUtil?: string | null;
  inicioAno: number;
  inicioMes: number;
  /** Término por competência final (inclusive) */
  fimAno?: number | null;
  fimMes?: number | null;
  /** Término por número de ocorrências (conta a partir do início) */
  ocorrencias?: number | null;
  situacao?: string | null;
}

/** O fim do horizonte rolante para uma regra sem término: hoje + `meses` (12 por padrão) */
export const horizonteRolante = (hoje: Competencia, meses = 12): Competencia => somarMeses(hoje.ano, hoje.mes, meses);

/**
 * As competências que a regra gera até `ate` (inclusive). Respeita o término por competência final
 * e por número de ocorrências — o que vier primeiro. Regra encerrada ou pausada não gera nada.
 */
export function competenciasDaRegra(regra: RegraRecorrencia, ate: Competencia): Competencia[] {
  if (regra.situacao === "ENCERRADA" || regra.situacao === "PAUSADA") return [];
  const passo = Math.max(1, Math.floor(regra.passoMeses || 1));
  const inicio: Competencia = { ano: regra.inicioAno, mes: regra.inicioMes };
  const limite = regra.fimAno && regra.fimMes ? { ano: regra.fimAno, mes: regra.fimMes } : null;
  const maximo = regra.ocorrencias && regra.ocorrencias > 0 ? Math.floor(regra.ocorrencias) : null;

  const lista: Competencia[] = [];
  let atual = inicio;
  // o teto de segurança (nunca passa do máximo de ocorrências) protege de passo inválido
  for (let i = 0; i <= MAX_OCORRENCIAS; i++) {
    if (maximo != null && lista.length >= maximo) break;
    if (limite && competenciaAntes(limite, atual)) break;
    if (competenciaAntes(ate, atual)) break;
    lista.push(atual);
    atual = somarMeses(atual.ano, atual.mes, passo);
  }
  return lista;
}

/** O vencimento da ocorrência: o dia da regra no mês, já ajustado quando cai em fim de semana. */
export function vencimentoDaOcorrencia(regra: Pick<RegraRecorrencia, "diaVencimento" | "ajusteDiaNaoUtil">, ano: number, mes: number): Date {
  const dia = diaDoMes(ano, mes - 1, Math.max(MIN_DIA, Math.min(MAX_DIA, regra.diaVencimento)));
  return ajustarFimDeSemana(dia, regra.ajusteDiaNaoUtil ?? "MANTER");
}

/** Uma linha da prévia "Recorrências previstas" (o que a pessoa vê ANTES de salvar). */
export interface PreviaOcorrencia { ano: number; mes: number; vencimento: Date; descricao: string; valor: number }

/**
 * A prévia das contas que a regra vai abrir. Com término (data ou número) mostra TODAS; sem
 * término, os meses do horizonte rolante — que é exatamente o que o sistema gera de uma vez.
 */
export function previaDaRegra(
  regra: RegraRecorrencia & { descricao?: string; valor?: number | null },
  hoje: Competencia,
  meses = 12,
): PreviaOcorrencia[] {
  // o teto da prévia é o término da PRÓPRIA regra quando ela tem um (data ou número de
  // ocorrências); sem término, o horizonte rolante — que é o que o sistema abre de uma vez.
  const passo = Math.max(1, Math.floor(regra.passoMeses || 1));
  const porData = regra.fimAno && regra.fimMes ? { ano: regra.fimAno, mes: regra.fimMes } : null;
  const porContagem = regra.ocorrencias && regra.ocorrencias > 0
    ? somarMeses(regra.inicioAno, regra.inicioMes, passo * Math.floor(regra.ocorrencias))
    : null;
  const limite = porData ?? porContagem ?? horizonteRolante(hoje, meses);
  return competenciasDaRegra({ ...regra, situacao: "ATIVA" }, limite)
    .filter((c) => !competenciaAntes(c, hoje))
    .map((c) => ({
      ano: c.ano, mes: c.mes,
      vencimento: vencimentoDaOcorrencia(regra, c.ano, c.mes),
      descricao: descricaoDaOcorrencia(regra.descricao ?? "", c.ano, c.mes),
      valor: Number(regra.valor ?? 0),
    }));
}

/* ───────── atalhos de repetição (o seletor "Configurações de repetição") ───────── */

/**
 * Um atalho do seletor: a regra inteira (frequência + término), como o rótulo diz. O contas a pagar descreve o passo
 * em meses (`passoMeses`); a regra com fim, em unidade + passo. Cada lado passa a lista dele.
 */
export interface AtalhoRepeticao {
  id: string;
  rotulo: string;
  passoMeses?: number;
  unidade?: Unidade;
  passo?: number;
  ocorrencias: number | null;
}
export const PERSONALIZAR = "CUSTOM";

/** A frequência de uma regra (ou atalho) num número só: meses para mês e ano, dias (negativos) para dia e semana */
type FormaDaRegra = { passoMeses?: number; unidade?: Unidade | null; passo?: number; ocorrencias?: number | null; fimAno?: number | null; fimMes?: number | null };
const chaveDaFrequencia = (r: FormaDaRegra) => {
  if (!r.unidade) return r.passoMeses ?? 1;
  const passo = r.passo ?? 1;
  return porMes(r.unidade) ? passoEmMeses(r.unidade, passo) : -passoEmDias(r.unidade, passo);
};

/** O atalho que uma regra representa, ou PERSONALIZAR quando ela não é nenhum deles. */
export function atalhoDaRegra(r: FormaDaRegra, atalhos: readonly AtalhoRepeticao[]): string {
  if (r.fimAno && r.fimMes) return PERSONALIZAR;
  const a = atalhos.find((x) => chaveDaFrequencia(x) === chaveDaFrequencia(r) && (x.ocorrencias ?? null) === (r.ocorrencias ?? null));
  return a?.id ?? PERSONALIZAR;
}

/** Como o seletor resume a regra quando ela não é um atalho: "A cada 2 meses, 18 vezes". */
export function textoRepeticao(r: FormaDaRegra): string {
  const base = r.unidade ? textoDaFrequencia(r.unidade, r.passo ?? 1) : textoFrequencia(r.passoMeses ?? 1);
  if (r.fimAno && r.fimMes) return `${base}, até ${rotuloCompetencia(r.fimAno, r.fimMes)}`;
  if (r.ocorrencias) return `${base}, ${r.ocorrencias} ${r.ocorrencias === 1 ? "vez" : "vezes"}`;
  return `${base}, sem data para terminar`;
}

/* ───────── validação ───────── */

export const MSG_DIA_INVALIDO = "Dia de vencimento: de 1 a 31.";
export const MSG_PASSO_INVALIDO = `Repetir a cada: de 1 a ${PASSO_MAX} meses.`;
export const MSG_VALOR_INVALIDO = "Informe o valor de cada ocorrência.";
export const MSG_TERMINO_INVALIDO = "Término: escolha uma data final, um número de ocorrências, ou deixe indefinido.";
export const MSG_FIM_ANTES_DO_INICIO = "O término não pode ser antes do início. Confira as datas.";

/** A regra com fim: de 2 a 120 ocorrências (resposta 1 do Edione; o limite numa constante só) */
export const MIN_OCORRENCIAS = 2;
export const MAX_OCORRENCIAS = 120;
export const MSG_OCORRENCIAS = `Término: de ${MIN_OCORRENCIAS} a ${MAX_OCORRENCIAS} ocorrências.`;
export const msgPassoNaUnidade = (u: Unidade) => `Repetir a cada: de 1 a ${PASSO_MAX_UNIDADE[u]} ${ROTULO_UNIDADE[u].varios}.`;

export interface OpcoesValidacao {
  /** A mensagem da descrição vazia (cada lado tem a dele) */
  msgSemDescricao: string;
  /** A regra com fim: ocorrências obrigatórias (de MIN_OCORRENCIAS a MAX_OCORRENCIAS) e sem competência final */
  comFim?: boolean;
}

/** Valida a regra inteira; devolve a primeira mensagem de erro, ou null quando está boa. */
export function validarRegra(
  r: Partial<RegraRecorrencia> & { valor?: unknown; descricao?: string; unidade?: unknown; passo?: unknown },
  o: OpcoesValidacao,
): string | null {
  if (!r.descricao?.trim()) return o.msgSemDescricao;
  if (!diaValido(r.diaVencimento)) return MSG_DIA_INVALIDO;
  if (r.unidade !== undefined) {
    if (!unidadeValida(r.unidade)) return "Frequência inválida. Escolha outra.";
    if (!passoValidoNaUnidade(r.unidade, r.passo)) return msgPassoNaUnidade(r.unidade);
  } else if (!passoValido(r.passoMeses)) return MSG_PASSO_INVALIDO;
  const valor = Number(r.valor);
  if (!Number.isFinite(valor) || valor <= 0) return MSG_VALOR_INVALIDO;
  if (!Number.isInteger(r.inicioAno) || !Number.isInteger(r.inicioMes) || (r.inicioMes as number) < 1 || (r.inicioMes as number) > 12) return "Início inválido. Confira a data.";
  if (o.comFim) {
    if (r.fimAno != null || r.fimMes != null) return MSG_OCORRENCIAS;
    if (!Number.isInteger(r.ocorrencias) || (r.ocorrencias as number) < MIN_OCORRENCIAS || (r.ocorrencias as number) > MAX_OCORRENCIAS) return MSG_OCORRENCIAS;
    return null;
  }
  if (r.ocorrencias != null && (!Number.isInteger(r.ocorrencias) || r.ocorrencias < 1)) return MSG_TERMINO_INVALIDO;
  if ((r.fimAno == null) !== (r.fimMes == null)) return MSG_TERMINO_INVALIDO;
  if (r.fimAno != null && r.ocorrencias != null) return MSG_TERMINO_INVALIDO;
  if (r.fimAno != null && r.fimMes != null && competenciaAntes({ ano: r.fimAno, mes: r.fimMes }, { ano: r.inicioAno as number, mes: r.inicioMes as number })) return MSG_FIM_ANTES_DO_INICIO;
  return null;
}

/* ───────── a regra COM FIM (dias civis "AAAA-MM-DD") ───────── */

/**
 * A regra com fim, como a tela manda e o banco guarda: a cada `passo` `unidade`, `ocorrencias` vezes, a partir do
 * 1º vencimento. Mês e ano vencem sempre no `diaVencimento` ("Cobrar sempre no"; dia 31 em mês curto cai no último
 * dia); dia e semana contam a partir do 1º vencimento. A competência da ocorrência n é a competência inicial +
 * (n − 1) × passo.
 */
export interface RegraComFim {
  unidade: Unidade;
  passo: number;
  ocorrencias: number;
  diaVencimento: number;
  ajusteDiaNaoUtil?: string | null;
  /** "AAAA-MM-DD" */
  primeiroVencimento: string;
  /** "AAAA-MM-DD" */
  competenciaInicial: string;
}

const DIA_ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
/** "AAAA-MM-DD" que existe no calendário */
export function diaCivilValido(v: unknown): v is string {
  const m = typeof v === "string" ? DIA_ISO.exec(v) : null;
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === v;
}
const partes = (iso: string) => { const [a, m, d] = iso.slice(0, 10).split("-").map(Number); return { ano: a, mes: m, dia: d }; };
const iso = (ano: number, mes: number, dia: number) => `${String(ano).padStart(4, "0")}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
/** O Date do motor do contrato (dia civil, meia-noite UTC) de volta para "AAAA-MM-DD" */
const daData = (d: Date) => iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());

/** "AAAA-MM-DD" + n meses, no mesmo dia (31/01 + 1 mês = o último dia de fevereiro) */
export function somarMesesNoDia(dia: string, meses: number, diaDoMesAlvo?: number): string {
  const p = partes(dia);
  const alvo = somarMeses(p.ano, p.mes, meses);
  return daData(diaDoMes(alvo.ano, alvo.mes - 1, diaDoMesAlvo ?? p.dia));
}
/** "AAAA-MM-DD" + n dias */
export function somarDiasNoDia(dia: string, dias: number): string {
  const p = partes(dia);
  return daData(new Date(Date.UTC(p.ano, p.mes - 1, p.dia + dias)));
}

/** O vencimento da ocorrência `n` (1 = a primeira), já com o ajuste de fim de semana */
export function vencimentoDaOcorrenciaN(r: Pick<RegraComFim, "unidade" | "passo" | "diaVencimento" | "ajusteDiaNaoUtil" | "primeiroVencimento">, n: number): string {
  const k = Math.max(0, Math.floor(n) - 1);
  const p = partes(r.primeiroVencimento);
  const bruto = porMes(r.unidade)
    ? (() => {
        const alvo = somarMeses(p.ano, p.mes, k * passoEmMeses(r.unidade, r.passo));
        return diaDoMes(alvo.ano, alvo.mes - 1, Math.max(MIN_DIA, Math.min(MAX_DIA, r.diaVencimento)));
      })()
    : new Date(Date.UTC(p.ano, p.mes - 1, p.dia + k * passoEmDias(r.unidade, r.passo)));
  return daData(ajustarFimDeSemana(bruto, r.ajusteDiaNaoUtil ?? "MANTER"));
}

/** A competência da ocorrência `n`: a competência inicial + (n − 1) × passo (mês curto: o último dia) */
export function competenciaDaOcorrencia(r: Pick<RegraComFim, "unidade" | "passo" | "competenciaInicial">, n: number): string {
  const k = Math.max(0, Math.floor(n) - 1);
  return porMes(r.unidade)
    ? somarMesesNoDia(r.competenciaInicial, k * passoEmMeses(r.unidade, r.passo))
    : somarDiasNoDia(r.competenciaInicial, k * passoEmDias(r.unidade, r.passo));
}

/** Uma ocorrência da regra com fim: o número, o vencimento e a competência ("AAAA-MM-DD") */
export interface OcorrenciaComFim { numero: number; vencimento: string; competencia: string }

/** Todas as ocorrências da regra (até MAX_OCORRENCIAS, mesmo que peçam mais) */
export function ocorrenciasDaRegra(r: RegraComFim): OcorrenciaComFim[] {
  const n = Math.max(0, Math.min(MAX_OCORRENCIAS, Math.floor(r.ocorrencias || 0)));
  return Array.from({ length: n }, (_, i) => ({
    numero: i + 1, vencimento: vencimentoDaOcorrenciaN(r, i + 1), competencia: competenciaDaOcorrencia(r, i + 1),
  }));
}

/** A regra com fim não vale: o motivo (a mesma conferência da tela e do servidor) ou null */
export function motivoRegraComFim(r: Partial<RegraComFim> & { descricao?: string; valor?: unknown }, msgSemDescricao: string): string | null {
  if (!diaCivilValido(r.primeiroVencimento)) return "Informe o 1º vencimento.";
  if (!diaCivilValido(r.competenciaInicial)) return "Informe a data de competência.";
  const p = partes(r.primeiroVencimento);
  return validarRegra({
    descricao: r.descricao, valor: r.valor, diaVencimento: r.diaVencimento, unidade: r.unidade, passo: r.passo,
    inicioAno: p.ano, inicioMes: p.mes, ocorrencias: r.ocorrencias,
  }, { msgSemDescricao, comFim: true });
}

/** Os atalhos da regra com fim. "Mensal: 12 vezes" é o do Conta Azul; os outros, as frequências de sempre. */
export const ATALHOS_COM_FIM: readonly AtalhoRepeticao[] = [
  { id: "MENSAL_12", unidade: "MES", passo: 1, ocorrencias: 12, rotulo: "Mensal: 12 vezes" },
  { id: "MENSAL_24", unidade: "MES", passo: 1, ocorrencias: 24, rotulo: "Mensal: 24 vezes" },
  { id: "TRIMESTRAL_4", unidade: "MES", passo: 3, ocorrencias: 4, rotulo: "Trimestral: 4 vezes" },
  { id: "SEMESTRAL_2", unidade: "MES", passo: 6, ocorrencias: 2, rotulo: "Semestral: 2 vezes" },
  { id: "ANUAL_3", unidade: "ANO", passo: 1, ocorrencias: 3, rotulo: "Anual: 3 vezes" },
];

/** O rótulo da regra no seletor: o do atalho, ou o resumo ("A cada 2 meses, 6 vezes") */
export function rotuloDaRegraComFim(r: Pick<RegraComFim, "unidade" | "passo" | "ocorrencias">, atalhos: readonly AtalhoRepeticao[] = ATALHOS_COM_FIM): string {
  const id = atalhoDaRegra(r, atalhos);
  return atalhos.find((a) => a.id === id)?.rotulo ?? textoRepeticao(r);
}

/** Uma linha da prévia da regra com fim: "1/12", vencimento, competência, a descrição com o mês e o valor */
export interface PreviaComFim extends OcorrenciaComFim { total: number; descricao: string; valor: number }

/** A prévia "Recorrências previstas (N)": todas as ocorrências, com a descrição e o mês da competência */
export function previaComFim(r: RegraComFim & { descricao?: string; valor?: number | null }): PreviaComFim[] {
  const lista = ocorrenciasDaRegra(r);
  return lista.map((o) => {
    const c = partes(o.competencia);
    const desc = (r.descricao ?? "").trim();
    return { ...o, total: lista.length, descricao: desc ? `${desc}, ${rotuloCompetencia(c.ano, c.mes)}` : rotuloCompetencia(c.ano, c.mes), valor: Number(r.valor ?? 0) };
  });
}

/* ───────── a tela: o seletor "Configurações de repetição" ───────── */

/** O que o seletor escolhe: a frequência e o término (o 1º vencimento e o dia ficam na condição de pagamento) */
export interface ConfigRepeticao { unidade: Unidade; passo: number; ocorrencias: number }
/** Ligar a repetição sem nada usado antes: "Mensal: 12 vezes" */
export const REPETICAO_PADRAO: ConfigRepeticao = { unidade: "MES", passo: 1, ocorrencias: 12 };
/** Quantas "usadas por último" o seletor guarda */
export const MAX_ULTIMAS = 3;
/** A chave do navegador (localStorage), uma por tipo de lançamento */
export const chaveUltimasRepeticoes = (tipo: string) => `frivo:repeticao:${tipo}`;

const configValida = (c: unknown): c is ConfigRepeticao => {
  const x = c as ConfigRepeticao;
  return !!x && unidadeValida(x.unidade) && passoValidoNaUnidade(x.unidade, x.passo)
    && Number.isInteger(x.ocorrencias) && x.ocorrencias >= MIN_OCORRENCIAS && x.ocorrencias <= MAX_OCORRENCIAS;
};
/** A frequência e o término numa chave só ("MES:1:12"): é o valor da opção no seletor */
export const chaveDaConfig = (c: ConfigRepeticao) => `${c.unidade}:${c.passo}:${c.ocorrencias}`;
export const configDaChave = (k: string): ConfigRepeticao | null => {
  const [unidade, passo, ocorrencias] = k.split(":");
  const c = { unidade: unidade as Unidade, passo: Number(passo), ocorrencias: Number(ocorrencias) };
  return configValida(c) ? c : null;
};

/** As usadas por último, como o navegador guardou (o que não vale mais sai) */
export function lerUltimas(texto: string | null | undefined): ConfigRepeticao[] {
  try {
    const lista = JSON.parse(texto ?? "[]");
    return Array.isArray(lista) ? lista.filter(configValida).slice(0, MAX_ULTIMAS).map((c) => ({ unidade: c.unidade, passo: c.passo, ocorrencias: c.ocorrencias })) : [];
  } catch { return []; }
}

/** A usada agora vai para o começo, sem repetir, até MAX_ULTIMAS */
export function guardarUltima(lista: readonly ConfigRepeticao[], c: ConfigRepeticao): ConfigRepeticao[] {
  return [c, ...lista.filter((x) => chaveDaConfig(x) !== chaveDaConfig(c))].slice(0, MAX_ULTIMAS);
}

export interface OpcaoRepeticao { chave: string; rotulo: string; grupo: "ultimas" | "atalhos" }

/**
 * As opções do seletor, como no Conta Azul: primeiro as configurações usadas por último, depois os atalhos (sem repetir
 * as que já estão em cima) e, quando a escolhida não é nenhuma delas (veio do Personalizar…), ela mesma. O
 * "Personalizar…" fica por conta da tela, no fim.
 */
export function opcoesDeRepeticao(ultimas: readonly ConfigRepeticao[], atual: ConfigRepeticao | null, atalhos: readonly AtalhoRepeticao[] = ATALHOS_COM_FIM): OpcaoRepeticao[] {
  const vistas = new Set<string>();
  const opcoes: OpcaoRepeticao[] = [];
  const por = (c: ConfigRepeticao, grupo: OpcaoRepeticao["grupo"]) => {
    const chave = chaveDaConfig(c);
    if (vistas.has(chave)) return;
    vistas.add(chave);
    opcoes.push({ chave, rotulo: rotuloDaRegraComFim(c, atalhos), grupo });
  };
  ultimas.forEach((c) => por(c, "ultimas"));
  atalhos.forEach((a) => a.unidade && a.ocorrencias && por({ unidade: a.unidade, passo: a.passo ?? 1, ocorrencias: a.ocorrencias }, "atalhos"));
  if (atual && configValida(atual)) por(atual, "atalhos");
  return opcoes;
}

/** "12 receitas criadas." (o aviso de salvar a repetição; o plural vem do tipo) */
export const avisoRepeticao = (n: number, plural: string) => `${n} ${plural} criadas.`;

/** "Cobrar sempre no" só vale para mês e ano: dia e semana contam a partir do 1º vencimento */
export const temDiaDeCobranca = (u: Unidade) => u === "MES" || u === "ANO";

/**
 * "Cobrar sempre no" e "1º vencimento" andam juntos (como no contas a pagar): escolher o dia leva o 1º vencimento para
 * esse dia no mesmo mês (dia 31 em mês curto cai no último dia). `iso` é AAAA-MM-DD.
 */
export function vencimentoNoDia(iso: string, dia: number): string {
  const [a, m] = [Number(iso.slice(0, 4)), Number(iso.slice(5, 7))];
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  const d = Math.max(1, Math.min(ultimo, Math.trunc(dia)));
  return `${iso.slice(0, 8)}${String(d).padStart(2, "0")}`;
}
