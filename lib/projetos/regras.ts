/**
 * PROJETOS / OBRAS (O-1) — as regras PURAS (sem banco, sem React): situações e transições, forma de recebimento,
 * documentos, etapas, avanço físico, prazo, filtros da lista, a trilha e o modelo de etapas que nasce com a empresa.
 * Importável no servidor, na tela e nos testes. O banco está em lib/projetos/servidor.ts.
 *
 * A obra é um guarda-chuva que REUSA o que existe: as OS das etapas são OS de verdade (calendário, app, relatório).
 * Avanço físico: cada etapa tem o seu (ajuste manual > quantidade executada > OS concluídas) e a obra é a média
 * ponderada pelo peso das etapas (ou o ajuste manual da obra).
 */
import { z } from "zod";
import { chaveDiaCivil } from "@/lib/fuso";

/* ───────── datas (dias civis "AAAA-MM-DD"; hoje é o dia de Brasília) ───────── */

export function hojeISO(agora: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(agora);
}
export function dataISO(d: Date | string | null | undefined): string | null {
  if (!d) return null;
  if (typeof d === "string") return d.slice(0, 10);
  return d.toISOString().slice(0, 10);
}
/** "dd/mm/aaaa": o dia civil como está; o instante (assinatura, envio, documento), no dia de Brasília */
export function dataBR(d: Date | string | null | undefined): string {
  const iso = d && !(typeof d === "string" && d.length <= 10) ? chaveDiaCivil(d) : dataISO(d);
  if (!iso) return "—";
  const [a, m, dia] = iso.split("-");
  return `${dia}/${m}/${a}`;
}
/** O dia civil gravado no banco (coluna DATE): meia-noite UTC do dia */
export const paraData = (iso: string | null | undefined): Date | null => (iso ? new Date(`${iso}T00:00:00Z`) : null);
const DIA_MS = 86_400_000;
/** Dias de `de` até `ate` (ate − de; o mesmo dia = 0) */
export const diasEntre = (de: string, ate: string) => Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / DIA_MS);
export const somarDias = (iso: string, dias: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + dias * DIA_MS).toISOString().slice(0, 10);
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const dataValida = (s: string) => ISO.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

/* ───────── situação ───────── */

export const SITUACOES = ["EM_ORCAMENTO", "APROVADO", "EM_EXECUCAO", "PAUSADO", "ENTREGUE", "ENCERRADO", "CANCELADO"] as const;
export type Situacao = (typeof SITUACOES)[number];
/** A obra em curso: tem avanço esperado e o quadro "Hoje na obra" */
export const SITUACOES_COM_ANDAMENTO: readonly Situacao[] = ["APROVADO", "EM_EXECUCAO", "PAUSADO"];

export const LABEL_SITUACAO: Record<Situacao, string> = {
  EM_ORCAMENTO: "Em orçamento", APROVADO: "Aprovada", EM_EXECUCAO: "Em execução", PAUSADO: "Pausada",
  ENTREGUE: "Entregue", ENCERRADO: "Encerrada", CANCELADO: "Cancelada",
};
/** O tom do selo (components/ui/status-pill › TomStatus) */
export const TOM_SITUACAO: Record<Situacao, "previsto" | "acento" | "atencao" | "ok" | "ok-solido" | "atrasado"> = {
  EM_ORCAMENTO: "previsto", APROVADO: "acento", EM_EXECUCAO: "acento", PAUSADO: "atencao",
  ENTREGUE: "ok", ENCERRADO: "ok-solido", CANCELADO: "previsto",
};
export const ehSituacao = (s: unknown): s is Situacao => typeof s === "string" && (SITUACOES as readonly string[]).includes(s);
export const labelSituacao = (s: string) => (ehSituacao(s) ? LABEL_SITUACAO[s] : s);

/** A obra está andando (conta prazo e atraso): aprovada, em execução ou pausada */
export const SITUACOES_EM_ANDAMENTO: readonly Situacao[] = ["APROVADO", "EM_EXECUCAO", "PAUSADO"];
/** Situações em que a obra terminou (não atrasa mais) */
/** Cancelar ou inativar a obra não mexe nas contas dela: quem confirma sabe antes */
export const avisoContasDaObra = (n: number) => n === 1
  ? "1 conta a receber em aberto continua no Financeiro. Cancele a conta lá se não vai cobrar."
  : `${n} contas a receber em aberto continuam no Financeiro. Cancele as contas lá se não vai cobrar.`;
export const SITUACOES_FINAIS: readonly Situacao[] = ["ENTREGUE", "ENCERRADO", "CANCELADO"];
/** Mudar para estas pede o motivo (fica na obra e na trilha) */
export const SITUACOES_COM_MOTIVO: readonly Situacao[] = ["PAUSADO", "CANCELADO"];

/** Para onde a obra pode ir a partir de cada situação (um jeito só; voltar atrás é explícito) */
export const TRANSICOES: Record<Situacao, readonly Situacao[]> = {
  EM_ORCAMENTO: ["APROVADO", "CANCELADO"],
  APROVADO: ["EM_EXECUCAO", "EM_ORCAMENTO", "CANCELADO"],
  EM_EXECUCAO: ["PAUSADO", "ENTREGUE", "CANCELADO"],
  PAUSADO: ["EM_EXECUCAO", "CANCELADO"],
  ENTREGUE: ["ENCERRADO", "EM_EXECUCAO"],
  ENCERRADO: ["ENTREGUE"],
  CANCELADO: ["EM_ORCAMENTO"],
};
/** O rótulo do botão de cada transição (o verbo, não a situação) */
export const ACAO_TRANSICAO: Record<Situacao, string> = {
  EM_ORCAMENTO: "Voltar para orçamento", APROVADO: "Aprovar", EM_EXECUCAO: "Iniciar execução", PAUSADO: "Pausar",
  ENTREGUE: "Marcar como entregue", ENCERRADO: "Encerrar", CANCELADO: "Cancelar obra",
};
/** O rótulo de quem volta (retomar a pausa, reabrir a entregue, reabrir a cancelada) */
export function rotuloTransicao(de: Situacao, para: Situacao): string {
  if (para === "EM_EXECUCAO" && de === "PAUSADO") return "Retomar execução";
  if (para === "EM_EXECUCAO" && de === "ENTREGUE") return "Reabrir execução";
  if (para === "ENTREGUE" && de === "ENCERRADO") return "Reabrir encerramento";
  if (para === "EM_ORCAMENTO" && de === "CANCELADO") return "Reabrir obra";
  return ACAO_TRANSICAO[para];
}
export const podeIrPara = (de: string, para: string) => ehSituacao(de) && ehSituacao(para) && TRANSICOES[de].includes(para);

export const MSG_TRANSICAO_INVALIDA = (de: string, para: string) => `A obra não pode ir de ${labelSituacao(de)} para ${labelSituacao(para)}.`;
export const MSG_MOTIVO_OBRIGATORIO = "Informe o motivo.";

/**
 * O que a mudança de situação grava além da situação: ao iniciar a execução, o início real (se ainda não tem);
 * ao marcar como entregue, a data de entrega (se ainda não tem). Reabrir a entregue limpa a entrega.
 */
export function efeitosDaSituacao(para: Situacao, atual: { dataInicioReal: string | null; dataEntrega: string | null }, hoje: string, de?: Situacao) {
  const e: { dataInicioReal?: string | null; dataEntrega?: string | null } = {};
  if (para === "EM_EXECUCAO" && !atual.dataInicioReal) e.dataInicioReal = hoje;
  if (para === "ENTREGUE" && !atual.dataEntrega) e.dataEntrega = hoje;
  if (para === "EM_EXECUCAO" && de === "ENTREGUE") e.dataEntrega = null;
  return e;
}

export const situacaoSchema = z.object({
  situacao: z.enum(SITUACOES, { errorMap: () => ({ message: "Escolha a situação." }) }),
  motivo: z.string().trim().max(1000, "Até 1000 caracteres.").optional().nullable(),
}).superRefine((d, ctx) => {
  if (SITUACOES_COM_MOTIVO.includes(d.situacao) && !d.motivo?.trim()) ctx.addIssue({ code: "custom", path: ["motivo"], message: MSG_MOTIVO_OBRIGATORIO });
});

/* ───────── forma de recebimento (a O-1 só guarda; a O-4 usa) ───────── */

export const FORMAS_RECEBIMENTO = ["MEDICAO", "PARCELAS", "ENTRADA_ENTREGA", "A_VISTA", "OUTRA"] as const;
export type FormaRecebimento = (typeof FORMAS_RECEBIMENTO)[number];
export const LABEL_FORMA_RECEBIMENTO: Record<FormaRecebimento, string> = {
  MEDICAO: "Por medição", PARCELAS: "Parcelas fixas", ENTRADA_ENTREGA: "Entrada e saldo na entrega", A_VISTA: "À vista", OUTRA: "Outra",
};
export const labelFormaRecebimento = (f: string | null | undefined) =>
  (f && (FORMAS_RECEBIMENTO as readonly string[]).includes(f) ? LABEL_FORMA_RECEBIMENTO[f as FormaRecebimento] : "—");

/* ───────── documentos ───────── */

export const TIPOS_DOCUMENTO = ["CONTRATO", "PROJETO", "ART", "ADITIVO", "TERMO_ENTREGA", "OUTRO"] as const;
export type TipoDocumento = (typeof TIPOS_DOCUMENTO)[number];
export const LABEL_TIPO_DOCUMENTO: Record<TipoDocumento, string> = {
  CONTRATO: "Contrato", PROJETO: "Projeto", ART: "ART", ADITIVO: "Aditivo", TERMO_ENTREGA: "Termo de entrega", OUTRO: "Outro",
};
export const labelTipoDocumento = (t: string) => ((TIPOS_DOCUMENTO as readonly string[]).includes(t) ? LABEL_TIPO_DOCUMENTO[t as TipoDocumento] : t);
/** O limite do corpo da função na Vercel é ~4,5 MB: o documento vai até 4 MB (o mesmo do laudo do PMOC) */
export const TAMANHO_MAX_DOCUMENTO = 4 * 1024 * 1024;
export const MSG_ARQUIVO_OBRIGATORIO = "Escolha o arquivo.";
export const MSG_TIPO_DOCUMENTO_ARQUIVO = "Envie PDF, DOC, XLS ou imagem (JPG, PNG, WEBP).";
export const documentoSchema = z.object({
  tipo: z.enum(TIPOS_DOCUMENTO, { errorMap: () => ({ message: "Escolha o tipo." }) }),
  descricao: z.string().trim().max(200, "Até 200 caracteres.").optional().nullable(),
});

/* ───────── etapas ───────── */

export const FREQUENCIAS = ["DIARIA", "SEMANAL", "UNICA"] as const;
export type Frequencia = (typeof FREQUENCIAS)[number];
export const LABEL_FREQUENCIA: Record<Frequencia, string> = {
  DIARIA: "Uma OS por dia", SEMANAL: "Uma OS por semana", UNICA: "Uma OS para o período",
};

const textoOpcional = (max: number) => z.string().trim().max(max, `Até ${max} caracteres.`).optional().nullable().transform((v) => v || null);
const idOpcional = z.string().trim().optional().nullable().transform((v) => v || null);
const diaOpcional = z.string().trim().optional().nullable().transform((v) => v || null)
  .refine((v) => v === null || dataValida(v), "Data inválida. Confira o dia, o mês e o ano.");
const percentual = (msg: string) => z.coerce.number({ invalid_type_error: msg }).min(0, msg).max(100, msg);
const percentualOpcional = (msg: string) => z.union([z.literal(""), z.null(), z.undefined(), z.coerce.number({ invalid_type_error: msg }).min(0, msg).max(100, msg)])
  .transform((v) => (v === "" || v === undefined || v === null ? null : Math.round(v * 100) / 100));

export const MSG_PESO = "O peso vai de 0 a 100.";
export const MSG_AVANCO = "O avanço vai de 0 a 100.";
export const MSG_FIM_ANTES = "O fim não pode ser antes do início. Confira as datas.";
export const MSG_TECNICO_E_EQUIPE = "Escolha um técnico ou uma equipe, não os dois.";
export const MSG_MOTIVO_AVANCO = "Informe o motivo do ajuste.";

export const etapaSchema = z.object({
  nome: z.string().trim().min(1, "Informe o nome da etapa.").max(120, "Até 120 caracteres."),
  descricao: textoOpcional(1000),
  peso: percentual(MSG_PESO).transform((v) => Math.round(v * 100) / 100),
  dataInicio: diaOpcional,
  dataFim: diaOpcional,
  tecnicoId: idOpcional,
  equipeId: idOpcional,
  tipoOsId: idOpcional,
  quantidadePrevista: z.union([z.literal(""), z.null(), z.undefined(), z.coerce.number({ invalid_type_error: "Quantidade inválida. Confira o campo." }).positive("A quantidade é maior que zero.").max(9_999_999, "Quantidade inválida. Confira o campo.")])
    .transform((v) => (v === "" || v === undefined || v === null ? null : Math.round(v * 100) / 100)),
  unidadeQuantidade: textoOpcional(30),
  frequenciaOs: z.enum(FREQUENCIAS).default("UNICA"),
  /** O-2: o valor da etapa no contrato (a obra simples usa as etapas com valor no lugar da planilha) */
  valor: z.union([z.literal(""), z.null(), z.undefined(), z.coerce.number({ invalid_type_error: "Valor inválido. Confira o campo." }).min(0, "Valor inválido. Confira o campo.").max(999_999_999_999, "Valor inválido. Confira o campo.")])
    .transform((v) => (v === "" || v === undefined || v === null ? null : Math.round(v * 100) / 100)),
  avancoManual: percentualOpcional(MSG_AVANCO),
  avancoManualMotivo: textoOpcional(500),
}).superRefine((d, ctx) => {
  if (d.dataInicio && d.dataFim && d.dataFim < d.dataInicio) ctx.addIssue({ code: "custom", path: ["dataFim"], message: MSG_FIM_ANTES });
  if (d.tecnicoId && d.equipeId) ctx.addIssue({ code: "custom", path: ["equipeId"], message: MSG_TECNICO_E_EQUIPE });
});
export type EtapaInput = z.infer<typeof etapaSchema>;

export const reordenarSchema = z.object({ ordem: z.array(z.string().min(1)).min(1).max(200) });

/* ───────── o projeto ───────── */

export const MSG_TITULO = "Informe o título.";
export const MSG_CLIENTE = "Escolha o cliente.";
export const MSG_VALOR = "Valor inválido. Confira o campo.";
/** PRJ-09: a obra que nasce do orçamento aprovado (Gerar obra) */
export const MSG_ORCAMENTO_NAO_ENCONTRADO = "Orçamento não encontrado. Atualize a página.";
export const MSG_ORCAMENTO_NAO_APROVADO = "Só orçamento aprovado gera obra.";
export const MSG_ORCAMENTO_OUTRO_CLIENTE = "O orçamento é de outro cliente.";
export const msgOrcamentoJaTemObra = (numero: string) => `Este orçamento já gerou a obra ${numero}.`;

const camposDoProjeto = z.object({
  titulo: z.string().trim().min(1, MSG_TITULO).max(160, "Até 160 caracteres."),
  descricao: textoOpcional(4000),
  clienteId: z.string({ required_error: MSG_CLIENTE }).trim().min(1, MSG_CLIENTE),
  unidadeId: idOpcional,
  responsavelId: idOpcional,
  dataInicio: diaOpcional,
  dataFim: diaOpcional,
  valorFechado: z.union([z.literal(""), z.null(), z.undefined(), z.coerce.number({ invalid_type_error: MSG_VALOR }).min(0, MSG_VALOR).max(999_999_999_999, MSG_VALOR)])
    .transform((v) => (v === "" || v === undefined || v === null ? null : Math.round(v * 100) / 100)),
});
const fimDepoisDoInicio = (d: { dataInicio: string | null; dataFim: string | null }, ctx: z.RefinementCtx) => {
  if (d.dataInicio && d.dataFim && d.dataFim < d.dataInicio) ctx.addIssue({ code: "custom", path: ["dataFim"], message: MSG_FIM_ANTES });
};
export const projetoSchema = camposDoProjeto.superRefine(fimDepoisDoInicio);
/** Ao criar: os mesmos campos e o orçamento aprovado de onde a obra nasce (PRJ-09; a edição não muda a origem) */
/** `trocarFaturaId`: a fatura do orçamento que a pessoa mandou trocar pelo plano da obra */
export const projetoNovoSchema = camposDoProjeto.extend({ orcamentoId: idOpcional, trocarFaturaId: idOpcional }).superRefine(fimDepoisDoInicio);
export type ProjetoNovoInput = z.infer<typeof projetoNovoSchema>;
/**
 * O cadastro da obra é o MÍNIMO (obra criada em dois minutos): título, cliente, local, responsável, período e valor
 * fechado (a descrição só ao editar). A forma de recebimento fica na aba Financeiro, depois de criada; os dias de
 * trabalho (sábado, domingo) são escolhidos ao programar as OS e ficam lembrados na obra.
 */
export type ProjetoInput = z.infer<typeof projetoSchema>;

/** A aba Financeiro: como a obra é recebida (a O-1 só guarda; a O-4 usa) */
export const recebimentoSchema = z.object({
  formaRecebimento: z.union([z.literal(""), z.null(), z.undefined(), z.enum(FORMAS_RECEBIMENTO)]).transform((v) => v || null),
  recebimentoObs: textoOpcional(1000),
});
export type RecebimentoInput = z.infer<typeof recebimentoSchema>;

export const avancoManualSchema = z.object({
  avancoManual: percentualOpcional(MSG_AVANCO),
  motivo: textoOpcional(500),
}).superRefine((d, ctx) => {
  if (d.avancoManual !== null && !d.motivo) ctx.addIssue({ code: "custom", path: ["motivo"], message: MSG_MOTIVO_AVANCO });
});

/* ───────── avanço físico ───────── */

const arred = (n: number) => Math.round(n * 10) / 10;
const limitar = (n: number) => Math.max(0, Math.min(100, n));

export interface ExecucaoEtapa {
  /** OS da etapa que contam (não canceladas) e as concluídas entre elas */
  osTotal: number; osConcluidas: number;
  /** A soma da quantidade executada informada nas OS da etapa */
  quantidadeExecutada: number;
}
export const SEM_EXECUCAO: ExecucaoEtapa = { osTotal: 0, osConcluidas: 0, quantidadeExecutada: 0 };

export type OrigemAvanco = "MANUAL" | "QUANTIDADE" | "OS" | "SEM_DADOS";
/**
 * O avanço da etapa (0 a 100): o ajuste manual vale sobre tudo; com quantidade prevista, a executada sobre a prevista;
 * sem quantidade, as OS concluídas sobre as OS da etapa; sem nada disso, 0.
 */
export function avancoEtapa(e: { avancoManual: number | null; quantidadePrevista: number | null }, x: ExecucaoEtapa = SEM_EXECUCAO): { percentual: number; origem: OrigemAvanco } {
  if (e.avancoManual !== null && e.avancoManual !== undefined) return { percentual: arred(limitar(e.avancoManual)), origem: "MANUAL" };
  if (e.quantidadePrevista && e.quantidadePrevista > 0) return { percentual: arred(limitar((x.quantidadeExecutada / e.quantidadePrevista) * 100)), origem: "QUANTIDADE" };
  if (x.osTotal > 0) return { percentual: arred(limitar((x.osConcluidas / x.osTotal) * 100)), origem: "OS" };
  return { percentual: 0, origem: "SEM_DADOS" };
}

/**
 * O avanço da obra: o ajuste manual da obra, ou a média ponderada pelo peso das etapas (sem peso nenhum, a média
 * simples). Sem etapas, 0.
 */
export function avancoObra(projeto: { avancoManual: number | null }, etapas: readonly { peso: number; percentual: number }[]): { percentual: number; manual: boolean } {
  if (projeto.avancoManual !== null && projeto.avancoManual !== undefined) return { percentual: arred(limitar(projeto.avancoManual)), manual: true };
  if (!etapas.length) return { percentual: 0, manual: false };
  const somaPesos = etapas.reduce((s, e) => s + (e.peso > 0 ? e.peso : 0), 0);
  const v = somaPesos > 0
    ? etapas.reduce((s, e) => s + (e.peso > 0 ? e.peso : 0) * e.percentual, 0) / somaPesos
    : etapas.reduce((s, e) => s + e.percentual, 0) / etapas.length;
  return { percentual: arred(limitar(v)), manual: false };
}

export const somaDosPesos = (etapas: readonly { peso: number }[]) => Math.round(etapas.reduce((s, e) => s + e.peso, 0) * 100) / 100;
export const textoPercentual = (n: number) => `${String(Math.round(n * 10) / 10).replace(".", ",")}%`;

/* ───────── prazo ───────── */

export type EstadoPrazo = "SEM_PRAZO" | "A_INICIAR" | "NO_PRAZO" | "ATRASADA" | "ENTREGUE_NO_PRAZO" | "ENTREGUE_COM_ATRASO" | "CANCELADA";
export interface Prazo {
  estado: EstadoPrazo;
  /** Dias do período previsto (início e fim contados) */
  diasPrevistos: number | null;
  /** Dias decorridos do período (0 antes do início; não passa do previsto) */
  diasDecorridos: number | null;
  /** Dias de atraso (hoje, ou a entrega, depois do fim previsto) */
  diasAtraso: number;
  /** O avanço esperado hoje pelo tempo decorrido (0 a 100) */
  avancoEsperado: number | null;
}

export function prazoDaObra(p: { situacao: string; dataInicio: string | null; dataFim: string | null; dataEntrega: string | null }, hoje: string): Prazo {
  const vazio: Prazo = { estado: "SEM_PRAZO", diasPrevistos: null, diasDecorridos: null, diasAtraso: 0, avancoEsperado: null };
  if (p.situacao === "CANCELADO") return { ...vazio, estado: "CANCELADA" };
  if (!p.dataFim) return vazio;
  const previstos = p.dataInicio ? diasEntre(p.dataInicio, p.dataFim) + 1 : null;
  const decorridos = p.dataInicio && previstos ? Math.max(0, Math.min(previstos, diasEntre(p.dataInicio, hoje) + 1)) : null;
  const esperado = previstos && decorridos !== null ? arred((decorridos / previstos) * 100) : null;
  const base = { diasPrevistos: previstos, diasDecorridos: decorridos, avancoEsperado: esperado };
  if (p.situacao === "ENTREGUE" || p.situacao === "ENCERRADO") {
    const entrega = p.dataEntrega ?? hoje;
    const atraso = Math.max(0, diasEntre(p.dataFim, entrega));
    return { ...base, estado: atraso > 0 ? "ENTREGUE_COM_ATRASO" : "ENTREGUE_NO_PRAZO", diasAtraso: atraso };
  }
  const atraso = Math.max(0, diasEntre(p.dataFim, hoje));
  if (atraso > 0 && SITUACOES_EM_ANDAMENTO.includes(p.situacao as Situacao)) return { ...base, estado: "ATRASADA", diasAtraso: atraso };
  if (p.dataInicio && hoje < p.dataInicio) return { ...base, estado: "A_INICIAR", diasAtraso: 0 };
  return { ...base, estado: "NO_PRAZO", diasAtraso: 0 };
}

/** A obra conta como atrasada (lista, Painel de Pendências): andando e com o fim previsto antes de hoje */
export const obraAtrasada = (p: { situacao: string; dataFim: string | null; ativo?: boolean }, hoje: string) =>
  p.ativo !== false && !!p.dataFim && p.dataFim < hoje && SITUACOES_EM_ANDAMENTO.includes(p.situacao as Situacao);

/** O texto curto do prazo na lista e no Resumo */
export function textoPrazo(pz: Prazo, dataFim: string | null): string {
  switch (pz.estado) {
    case "SEM_PRAZO": return "Sem prazo";
    case "CANCELADA": return "—";
    case "ATRASADA": return `${pz.diasAtraso} ${pz.diasAtraso === 1 ? "dia" : "dias"} de atraso`;
    case "ENTREGUE_COM_ATRASO": return `Entregue com ${pz.diasAtraso} ${pz.diasAtraso === 1 ? "dia" : "dias"} de atraso`;
    case "ENTREGUE_NO_PRAZO": return "Entregue no prazo";
    default: return `Até ${dataBR(dataFim)}`;
  }
}
export const TOM_PRAZO: Record<EstadoPrazo, "previsto" | "ok" | "atrasado" | "atencao"> = {
  SEM_PRAZO: "previsto", A_INICIAR: "previsto", NO_PRAZO: "previsto", ATRASADA: "atrasado",
  ENTREGUE_NO_PRAZO: "ok", ENTREGUE_COM_ATRASO: "atencao", CANCELADA: "previsto",
};

/* ───────── a lista ───────── */

export interface FiltrosProjetos {
  busca: string;
  situacao: string;
  responsavel: string;
  /** Período: a obra cujo período previsto cruza [de, ate] */
  de: string; ate: string;
  inativos: boolean;
  atrasadas: boolean;
}
const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
export function lerFiltrosProjetos(sp: Record<string, string | string[] | undefined>): FiltrosProjetos {
  const de = um(sp.de), ate = um(sp.ate);
  const situacao = um(sp.situacao);
  return {
    busca: um(sp.busca).trim().slice(0, 100),
    situacao: situacao === "ANDAMENTO" || ehSituacao(situacao) ? situacao : "",
    responsavel: um(sp.responsavel).trim(),
    de: dataValida(de) ? de : "", ate: dataValida(ate) ? ate : "",
    inativos: um(sp.inativos) === "1",
    atrasadas: um(sp.atrasadas) === "1",
  };
}

/** O where da lista (Prisma), sempre da empresa. Sem "Mostrar inativos", só as ativas. */
export function whereProjetos(empresaId: string, f: FiltrosProjetos, hoje: string): Record<string, unknown> {
  const and: Record<string, unknown>[] = [];
  if (f.busca) {
    and.push({ OR: [
      { numero: { contains: f.busca, mode: "insensitive" } },
      { titulo: { contains: f.busca, mode: "insensitive" } },
      { cliente: { nome: { contains: f.busca, mode: "insensitive" } } },
      { cliente: { nomeFantasia: { contains: f.busca, mode: "insensitive" } } },
      { unidade: { nome: { contains: f.busca, mode: "insensitive" } } },
    ] });
  }
  if (f.situacao === "ANDAMENTO") and.push({ situacao: { in: [...SITUACOES_EM_ANDAMENTO] } });
  else if (f.situacao) and.push({ situacao: f.situacao });
  if (f.responsavel) and.push({ responsavelId: f.responsavel });
  // O período da obra cruza o filtro: começa até o "até" e termina a partir do "de" (sem data = não exclui)
  if (f.ate) and.push({ OR: [{ dataInicio: null }, { dataInicio: { lte: paraData(f.ate) } }] });
  if (f.de) and.push({ OR: [{ dataFim: null }, { dataFim: { gte: paraData(f.de) } }] });
  if (f.atrasadas) and.push({ situacao: { in: [...SITUACOES_EM_ANDAMENTO] }, dataFim: { lt: paraData(hoje) } });
  return { empresaId, ...(f.inativos ? {} : { ativo: true }), ...(and.length ? { AND: and } : {}) };
}

/** PRJ-03: o teto da aba OS da obra (as mais recentes; a tela avisa quando chega nele) */
export const LIMITE_OS_DA_OBRA = 500;

/** O rótulo da opção que junta aprovada, em execução e pausada (não confunde com "Em execução") */
export const ROTULO_EM_ANDAMENTO = "Em andamento (aprovada, em execução ou pausada)";

/** Algum filtro ligado; `outrosFiltros`: os que a página aplica fora do where (medição, alerta). Inativos não conta. */
export const filtrouProjetos = (f: FiltrosProjetos, outrosFiltros = false) =>
  !!(f.busca || f.situacao || f.responsavel || f.de || f.ate || f.atrasadas || outrosFiltros);

/* ───────── a trilha ───────── */

export const ACOES_HISTORICO = {
  CRIOU: "Criou a obra", EDITOU: "Editou a obra", SITUACAO: "Mudou a situação", INATIVOU: "Inativou", REATIVOU: "Reativou",
  AVANCO: "Ajustou o avanço", RECEBIMENTO: "Alterou o recebimento", ETAPA_CRIADA: "Criou etapa", ETAPA_EDITADA: "Editou etapa", ETAPA_EXCLUIDA: "Excluiu etapa",
  ETAPAS_REORDENADAS: "Reordenou as etapas", MODELO_APLICADO: "Aplicou modelo", MODELO_SALVO: "Salvou como modelo",
  DOCUMENTO_ENVIADO: "Enviou documento", DOCUMENTO_SUBSTITUIDO: "Substituiu documento", DOCUMENTO_EXCLUIDO: "Excluiu documento", DOCUMENTO_VISIBILIDADE: "Visibilidade ao cliente",
  // PR B: as OS da obra
  OS_GERADAS: "Gerou OS", OS_REAGENDADAS: "Reagendou OS", OS_CANCELADAS: "Cancelou OS futuras", OS_VINCULADA: "Ligou OS",
  OS_DESVINCULADA: "Desligou OS", QUANTIDADE: "Informou quantidade executada",
  // O-2: as planilhas
  PLANILHA_CONTRATO: "Alterou a planilha do contrato", PLANILHA_CUSTO: "Alterou a planilha de custo",
  // O-3: os materiais
  COMPRA_SOLICITADA: "Solicitou compra", MATERIAL_RESERVADO: "Reservou material", NOTA_LIGADA: "Ligou nota de compra", NOTA_DESLIGADA: "Desligou nota de compra",
  SOBRA_DEVOLVIDA: "Devolveu sobra ao estoque", CONTA_LIGADA: "Ligou conta a pagar", CONTA_DESLIGADA: "Desligou conta a pagar",
  MAO_DE_OBRA: "Recalculou o custo da mão de obra",
  // O-5: o diário e o relatório da obra
  DIARIO: "Anotou no diário", RELATORIO: "Relatório da obra",
  // O-5 (PR C): a entrega da obra
  ENTREGA: "Entrega da obra", GARANTIA: "Garantia da obra", PENDENCIA: "Pendência da obra", EQUIPAMENTOS: "Equipamentos da obra",
  TESTE_PRESSAO: "Teste de pressão e vácuo",
  STARTUP: "Gerou OS de start-up", TERMO: "Termo de entrega",
  // O-5 (PR D): a sugestão de contrato ou PMOC depois da entrega
  SUGESTAO: "Sugestão de contrato ou PMOC",
  // O-6: os aditivos do contrato
  ADITIVO: "Aditivo do contrato",
} as const;
export type AcaoHistorico = keyof typeof ACOES_HISTORICO;
export const labelAcao = (a: string) => (a in ACOES_HISTORICO ? ACOES_HISTORICO[a as AcaoHistorico] : a);

const reais = (v: number | null) => (v === null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
/** O texto de cada mudança ("Título: A → B"); os nomes de cliente, local e responsável vêm resolvidos de quem chama */
export function diferencasDoProjeto(
  antes: ProjetoInput & { clienteNome?: string; unidadeNome?: string | null; responsavelNome?: string | null },
  depois: ProjetoInput & { clienteNome?: string; unidadeNome?: string | null; responsavelNome?: string | null },
): string[] {
  const d: string[] = [];
  const campo = (rotulo: string, a: string, b: string) => { if (a !== b) d.push(`${rotulo}: ${a} → ${b}`); };
  campo("Título", antes.titulo, depois.titulo);
  if ((antes.descricao ?? "") !== (depois.descricao ?? "")) d.push("Descrição alterada");
  if (antes.clienteId !== depois.clienteId) campo("Cliente", antes.clienteNome ?? "—", depois.clienteNome ?? "—");
  if ((antes.unidadeId ?? null) !== (depois.unidadeId ?? null)) campo("Local", antes.unidadeNome ?? "—", depois.unidadeNome ?? "—");
  if ((antes.responsavelId ?? null) !== (depois.responsavelId ?? null)) campo("Responsável", antes.responsavelNome ?? "—", depois.responsavelNome ?? "—");
  campo("Início previsto", dataBR(antes.dataInicio), dataBR(depois.dataInicio));
  campo("Fim previsto", dataBR(antes.dataFim), dataBR(depois.dataFim));
  campo("Valor fechado", reais(antes.valorFechado), reais(depois.valorFechado));
  return d;
}

/** O que mudou no recebimento (aba Financeiro), para a trilha */
export function diferencasDoRecebimento(antes: RecebimentoInput, depois: RecebimentoInput): string[] {
  const d: string[] = [];
  if (antes.formaRecebimento !== depois.formaRecebimento) d.push(`Forma de recebimento: ${labelFormaRecebimento(antes.formaRecebimento)} → ${labelFormaRecebimento(depois.formaRecebimento)}`);
  if ((antes.recebimentoObs ?? "") !== (depois.recebimentoObs ?? "")) d.push("Observação do recebimento alterada");
  return d;
}

/** O que mudou na etapa, para a trilha */
export function diferencasDaEtapa(antes: EtapaInput, depois: EtapaInput, nomes: { tecnico?: (id: string | null) => string; equipe?: (id: string | null) => string; tipoOs?: (id: string | null) => string } = {}): string[] {
  const d: string[] = [];
  const campo = (rotulo: string, a: string, b: string) => { if (a !== b) d.push(`${rotulo}: ${a} → ${b}`); };
  const nome = (f: ((id: string | null) => string) | undefined, id: string | null) => (f ? f(id) : id ?? "—");
  campo("Nome", antes.nome, depois.nome);
  campo("Peso", textoPercentual(antes.peso), textoPercentual(depois.peso));
  campo("Início", dataBR(antes.dataInicio), dataBR(depois.dataInicio));
  campo("Fim", dataBR(antes.dataFim), dataBR(depois.dataFim));
  if (antes.tecnicoId !== depois.tecnicoId) campo("Técnico", nome(nomes.tecnico, antes.tecnicoId), nome(nomes.tecnico, depois.tecnicoId));
  if (antes.equipeId !== depois.equipeId) campo("Equipe", nome(nomes.equipe, antes.equipeId), nome(nomes.equipe, depois.equipeId));
  if (antes.tipoOsId !== depois.tipoOsId) campo("Tipo de OS", nome(nomes.tipoOs, antes.tipoOsId), nome(nomes.tipoOs, depois.tipoOsId));
  const qtd = (q: number | null, u: string | null) => (q === null ? "—" : `${String(q).replace(".", ",")}${u ? ` ${u}` : ""}`);
  campo("Quantidade prevista", qtd(antes.quantidadePrevista, antes.unidadeQuantidade), qtd(depois.quantidadePrevista, depois.unidadeQuantidade));
  campo("OS", LABEL_FREQUENCIA[antes.frequenciaOs], LABEL_FREQUENCIA[depois.frequenciaOs]);
  campo("Valor", reais(antes.valor ?? null), reais(depois.valor ?? null));
  const av = (v: number | null) => (v === null ? "Calculado" : textoPercentual(v));
  if (antes.avancoManual !== depois.avancoManual) d.push(`Avanço: ${av(antes.avancoManual)} → ${av(depois.avancoManual)}${depois.avancoManual !== null && depois.avancoManualMotivo ? ` — Motivo: ${depois.avancoManualMotivo}` : ""}`);
  if ((antes.descricao ?? "") !== (depois.descricao ?? "")) d.push("Descrição alterada");
  return d;
}

/* ───────── modelos de etapas ───────── */

export const modeloSalvarSchema = z.object({
  nome: z.string().trim().min(1, "Informe o nome do modelo.").max(120, "Até 120 caracteres."),
  descricao: textoOpcional(500),
  substituir: z.boolean().optional(),
});
export const MSG_MODELO_EXISTE = "Já existe um modelo com este nome.";
export const MSG_SEM_ETAPAS = "A obra ainda não tem etapas.";

export interface EtapaDeModelo {
  ordem: number; nome: string; descricao: string | null; peso: number; inicioDia: number | null; duracaoDias: number | null;
  tipoOsId: string | null; quantidadePrevista: number | null; unidadeQuantidade: string | null; frequenciaOs: Frequencia;
}

/** As etapas da obra viram etapas de modelo: o início e a duração em dias, contados do início da obra */
export function etapasParaModelo(inicioObra: string | null, etapas: readonly { nome: string; descricao: string | null; peso: number; dataInicio: string | null; dataFim: string | null;
  tipoOsId: string | null; quantidadePrevista: number | null; unidadeQuantidade: string | null; frequenciaOs: string }[]): EtapaDeModelo[] {
  return etapas.map((e, i) => ({
    ordem: i + 1, nome: e.nome, descricao: e.descricao, peso: e.peso,
    inicioDia: inicioObra && e.dataInicio ? Math.max(0, diasEntre(inicioObra, e.dataInicio)) : null,
    duracaoDias: e.dataInicio && e.dataFim ? diasEntre(e.dataInicio, e.dataFim) + 1 : null,
    tipoOsId: e.tipoOsId, quantidadePrevista: e.quantidadePrevista, unidadeQuantidade: e.unidadeQuantidade,
    frequenciaOs: (FREQUENCIAS as readonly string[]).includes(e.frequenciaOs) ? (e.frequenciaOs as Frequencia) : "UNICA",
  }));
}

/** As etapas de um modelo aplicadas a uma obra: as datas a partir do início dela (sem início, sem datas) */
export function etapasDoModelo(inicioObra: string | null, modelo: readonly EtapaDeModelo[], ordemInicial: number) {
  return [...modelo].sort((a, b) => a.ordem - b.ordem).map((m, i) => {
    const dataInicio = inicioObra && m.inicioDia !== null ? somarDias(inicioObra, m.inicioDia) : null;
    const dataFim = dataInicio && m.duracaoDias ? somarDias(dataInicio, Math.max(1, m.duracaoDias) - 1) : null;
    return {
      ordem: ordemInicial + i, nome: m.nome, descricao: m.descricao, peso: m.peso, dataInicio, dataFim, tipoOsId: m.tipoOsId,
      quantidadePrevista: m.quantidadePrevista, unidadeQuantidade: m.unidadeQuantidade, frequenciaOs: m.frequenciaOs,
    };
  });
}

/**
 * O modelo de exemplo que nasce com a EMPRESA NOVA (lib/empresa/criar-empresa): fornecer e instalar climatização,
 * cerca de 120 dias. As empresas que já existem não ganham nada (criam ou salvam o delas).
 * `tipoOs` é o nome do tipo de OS padrão (lib/empresa/padroes › TIPOS_OS_PADRAO) que a etapa usa.
 */
export const NOME_MODELO_PADRAO = "Climatização: fornecimento e instalação";
export const MODELO_PADRAO: readonly (Omit<EtapaDeModelo, "tipoOsId"> & { tipoOs: string | null })[] = [
  { ordem: 1, nome: "Mobilização e canteiro", descricao: null, peso: 5, inicioDia: 0, duracaoDias: 5, tipoOs: "Visita Técnica", quantidadePrevista: null, unidadeQuantidade: null, frequenciaOs: "UNICA" },
  { ordem: 2, nome: "Infraestrutura: suportes, furações e drenos", descricao: null, peso: 15, inicioDia: 5, duracaoDias: 30, tipoOs: "Instalação", quantidadePrevista: null, unidadeQuantidade: null, frequenciaOs: "DIARIA" },
  { ordem: 3, nome: "Rede frigorígena", descricao: null, peso: 20, inicioDia: 15, duracaoDias: 45, tipoOs: "Instalação", quantidadePrevista: null, unidadeQuantidade: null, frequenciaOs: "DIARIA" },
  { ordem: 4, nome: "Dutos e difusores", descricao: null, peso: 15, inicioDia: 20, duracaoDias: 50, tipoOs: "Instalação", quantidadePrevista: null, unidadeQuantidade: null, frequenciaOs: "DIARIA" },
  { ordem: 5, nome: "Instalação dos aparelhos", descricao: null, peso: 25, inicioDia: 45, duracaoDias: 50, tipoOs: "Instalação", quantidadePrevista: null, unidadeQuantidade: "aparelhos", frequenciaOs: "DIARIA" },
  { ordem: 6, nome: "Elétrica e comandos", descricao: null, peso: 10, inicioDia: 60, duracaoDias: 40, tipoOs: "Instalação", quantidadePrevista: null, unidadeQuantidade: null, frequenciaOs: "DIARIA" },
  { ordem: 7, nome: "Testes, carga e comissionamento", descricao: null, peso: 7, inicioDia: 100, duracaoDias: 15, tipoOs: "Instalação", quantidadePrevista: null, unidadeQuantidade: null, frequenciaOs: "DIARIA" },
  { ordem: 8, nome: "Entrega técnica e documentação", descricao: null, peso: 3, inicioDia: 115, duracaoDias: 5, tipoOs: "Visita Técnica", quantidadePrevista: null, unidadeQuantidade: null, frequenciaOs: "UNICA" },
];
