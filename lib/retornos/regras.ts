/**
 * RETORNO PROGRAMADO (próxima manutenção), aprovado pelo Edione em 09/12 (rascunho das três telas).
 *
 * Para o cliente SEM contrato (residência, loja): ao terminar o serviço, a empresa combina a próxima manutenção (em
 * geral daqui a um ano). Não é OS recorrente nem OS aberta para o ano que vem: é um AVISO.
 *
 * - Fica ligado ao cliente, ao local, aos equipamentos atendidos e ao serviço feito (o tipo de OS).
 * - Nenhum efeito na agenda nem na lista de OS; não entra em faturamento nem em indicador de OS.
 * - N dias antes (Configurações, padrão de fábrica 30) entra em Pendências como "Confirmar manutenção".
 * - Situações: Previsto, Confirmado (virou OS ou orçamento), Adiado (nova data), Desistiu (com motivo) e Encerrado
 *   (o cliente ganhou contrato ativo: o PMOC ou a rotina do contrato cuidam dele, sem duplicar).
 *
 * Regra pura: telas, rotas e testes (o servidor está em lib/retornos/servidor).
 */
import { z } from "zod";
import { somarMeses } from "@/lib/pmoc-renovacao";
import { chaveValida } from "@/lib/contratos/renovacao";

export const SITUACOES_RETORNO = ["PREVISTO", "ADIADO", "CONFIRMADO", "DESISTIU", "ENCERRADO"] as const;
export type SituacaoRetorno = (typeof SITUACOES_RETORNO)[number];

export const LABEL_SITUACAO_RETORNO: Record<SituacaoRetorno, string> = {
  PREVISTO: "Previsto", ADIADO: "Adiado", CONFIRMADO: "Confirmado", DESISTIU: "Desistiu", ENCERRADO: "Encerrado",
};
/** O tom do selo (components/ui/status-pill) */
export const TOM_SITUACAO_RETORNO: Record<SituacaoRetorno, "previsto" | "acento" | "ok" | "atencao"> = {
  PREVISTO: "previsto", ADIADO: "atencao", CONFIRMADO: "ok", DESISTIU: "previsto", ENCERRADO: "previsto",
};
export const ehSituacaoRetorno = (s: unknown): s is SituacaoRetorno => typeof s === "string" && (SITUACOES_RETORNO as readonly string[]).includes(s);

/** Ainda espera a data: é o que avisa em Pendências e o que a ficha do cliente mostra como próxima manutenção */
export const SITUACOES_EM_ABERTO: readonly SituacaoRetorno[] = ["PREVISTO", "ADIADO"];
export const retornoEmAberto = (s: string) => (SITUACOES_EM_ABERTO as readonly string[]).includes(s);

/* ───────── a data ───────── */

/** As escolhas rápidas do Concluir e da ficha: em 6 ou 12 meses, ou a data escolhida */
export const PRAZOS_RETORNO = [6, 12] as const;
export type PrazoRetorno = (typeof PRAZOS_RETORNO)[number];

/** A data prevista N meses depois do dia do serviço (31/08 + 6 meses = 28 ou 29/02, sem pular de mês) */
export const dataDoRetorno = (diaDoServico: string, meses: PrazoRetorno) => somarMeses(diaDoServico, meses);

/* ───────── os dias de aviso e a mensagem (Configurações) ───────── */

/** Padrão de fábrica dos dias de aviso antes da data prevista */
export const RETORNO_AVISO_DIAS_PADRAO = 30;
export const RETORNO_AVISO_DIAS_MAX = 365;
export const RETORNO_MENSAGEM_MAX = 1000;

/** Os campos que a mensagem aceita (a tela de Configurações lista estes) */
export const CAMPOS_MENSAGEM_RETORNO = ["{contato}", "{cliente}", "{local}", "{servico}", "{data}", "{empresa}"] as const;

/** O texto de fábrica: sem linha gravada, é este */
export const MENSAGEM_RETORNO_PADRAO =
  "Olá, {contato}. A {servico} dos aparelhos de {local} está prevista para {data}. Podemos agendar a visita? Responda com o melhor dia e horário.";

/** Os dias de aviso da empresa (vazio ou fora da faixa = o padrão de fábrica) */
export function diasAvisoRetorno(v: number | null | undefined): number {
  return Number.isInteger(v) && (v as number) >= 0 && (v as number) <= RETORNO_AVISO_DIAS_MAX ? (v as number) : RETORNO_AVISO_DIAS_PADRAO;
}

/** O texto da empresa (vazio = o de fábrica) */
export const mensagemRetornoDaEmpresa = (v: string | null | undefined) => (v && v.trim() ? v.trim() : MENSAGEM_RETORNO_PADRAO);

/** O que a rota de Configurações aceita: os dias, o texto, ou os dois (texto vazio = volta ao de fábrica) */
export const configRetornoSchema = z.object({
  avisoDias: z.number({ invalid_type_error: "Informe os dias em número." }).int("Informe os dias em número inteiro.")
    .min(0, "Os dias não podem ser negativos. Informe zero ou mais.").max(RETORNO_AVISO_DIAS_MAX, `No máximo ${RETORNO_AVISO_DIAS_MAX} dias.`).optional(),
  mensagem: z.string().max(RETORNO_MENSAGEM_MAX, `No máximo ${RETORNO_MENSAGEM_MAX} caracteres.`).nullable().optional(),
}).strict().refine((v) => v.avisoDias !== undefined || v.mensagem !== undefined, "Informe os dias ou o texto.");

export interface DadosMensagemRetorno {
  contato?: string | null; cliente: string; local?: string | null; servico?: string | null; data: string; empresa?: string | null;
}

/** A mensagem pronta: troca os campos; o que faltar vira um texto neutro, nunca o campo cru */
export function montarMensagemRetorno(modelo: string, d: DadosMensagemRetorno): string {
  const valores: Record<string, string> = {
    "{contato}": (d.contato || d.cliente).trim(),
    "{cliente}": d.cliente.trim(),
    "{local}": (d.local || "seu endereço").trim(),
    "{servico}": (d.servico || "manutenção").trim().toLowerCase(),
    "{data}": d.data,
    "{empresa}": (d.empresa || "").trim(),
  };
  return modelo.replace(/\{(contato|cliente|local|servico|data|empresa)\}/g, (c) => valores[c]).replace(/\s+([.,])/g, "$1").trim();
}

/* ───────── criar e editar ───────── */

const id = z.string().trim().min(1);

/** O retorno da ficha do cliente (criar e editar): local, equipamentos, serviço, data e a observação */
export const retornoSchema = z.object({
  unidadeId: id.nullable().optional(),
  equipamentoIds: z.array(id).max(200, "No máximo 200 equipamentos.").optional(),
  tipoOsId: id.nullable().optional(),
  dataPrevista: z.string({ required_error: "Informe a data prevista." }).refine(chaveValida, "Informe uma data válida."),
  observacao: z.string().trim().max(500, "No máximo 500 caracteres.").nullable().optional(),
}).strict();
export type RetornoEntrada = z.infer<typeof retornoSchema>;

/* ───────── ao concluir a atividade ───────── */

/**
 * O campo opcional "Próxima manutenção" do Concluir (escritório e app do colaborador): em 6 ou 12 meses do dia da
 * conclusão, ou a data escolhida. Ausente ou nulo = não programar. Local, equipamentos e serviço vêm da OS.
 */
export const proximaManutencaoSchema = z.union([
  z.object({ meses: z.union([z.literal(6), z.literal(12)]) }).strict(),
  z.object({ dataPrevista: z.string().refine(chaveValida, "Informe uma data válida.") }).strict(),
], { errorMap: () => ({ message: "Escolha em 6 meses, em 12 meses ou uma data." }) });
export type ProximaManutencao = z.infer<typeof proximaManutencaoSchema>;

/** A data prevista da escolha, contada do dia da conclusão */
export const dataDaEscolha = (p: ProximaManutencao, diaDaConclusao: string) =>
  "meses" in p ? dataDoRetorno(diaDaConclusao, p.meses) : p.dataPrevista;

export const MSG_SO_AO_CONCLUIR = "A próxima manutenção só é combinada ao concluir a atividade.";
export const MSG_RETORNO_JA_COMBINADO = "Esta OS já tem a próxima manutenção combinada. Para mudar, use a ficha do cliente.";

/* ───────── a pendência "Confirmar manutenção" (RP3) ───────── */

export const ROTULO_PENDENCIA_RETORNO = "Confirmar manutenção";
/** A tela da pendência (o toque em Pendências leva para cá; com um retorno só, ele já vem aberto) */
export const URL_CONFIRMAR_MANUTENCAO = "/retornos/confirmar";
export const urlConfirmarRetorno = (id?: string | null) => (id ? `${URL_CONFIRMAR_MANUTENCAO}?id=${encodeURIComponent(id)}` : URL_CONFIRMAR_MANUTENCAO);

const DIA_MS = 86_400_000;
const diaUTC = (iso: string) => Date.parse(`${iso}T00:00:00.000Z`);
/** "AAAA-MM-DD" somado de N dias (dia civil, sem fuso) */
export const somarDias = (iso: string, dias: number) => new Date(diaUTC(iso) + dias * DIA_MS).toISOString().slice(0, 10);
/** Dias de hoje até a data (negativo = passou) */
export const diasAte = (hoje: string, data: string) => Math.round((diaUTC(data) - diaUTC(hoje)) / DIA_MS);
/** Entra em Pendências: em aberto e com a data prevista até hoje + os dias de aviso (a data que passou continua) */
export const dataLimiteDoAviso = (hoje: string, avisoDias: number) => somarDias(hoje, diasAvisoRetorno(avisoDias));
/** "hoje", "em 1 dia", "em 31 dias", "há 3 dias" */
export function textoPrazoRetorno(dias: number): string {
  if (dias === 0) return "hoje";
  const n = Math.abs(dias);
  const d = `${n} ${n === 1 ? "dia" : "dias"}`;
  return dias > 0 ? `em ${d}` : `há ${d}`;
}

/** Adiar: a nova data (não antes de hoje) e, se quiser, o que o cliente disse */
export const adiarRetornoSchema = z.object({
  dataPrevista: z.string({ required_error: "Informe a nova data." }).refine(chaveValida, "Informe uma data válida."),
  observacao: z.string().trim().max(500, "No máximo 500 caracteres.").nullable().optional(),
}).strict();

/** Cliente desistiu: o motivo (obrigatório) e se avisa de novo no próximo ciclo (0 = não avisa mais) */
export const desistirRetornoSchema = z.object({
  motivo: z.string({ required_error: "Informe o motivo." }).trim().min(3, "Informe o motivo.").max(300, "No máximo 300 caracteres."),
  avisarDeNovoEmMeses: z.union([z.literal(0), z.literal(6), z.literal(12)]).default(0),
}).strict();

/** "Cliente confirmou": o que abrir, já preenchido para conferir e salvar */
export const DESTINOS_CONFIRMACAO = ["os", "orcamento"] as const;
export type DestinoConfirmacao = (typeof DESTINOS_CONFIRMACAO)[number];
export const urlDaConfirmacao = (destino: DestinoConfirmacao, retornoId: string) =>
  destino === "os" ? `/ordens/nova?retornoId=${encodeURIComponent(retornoId)}` : `/orcamentos/novo?retornoId=${encodeURIComponent(retornoId)}`;

/** O texto da OS ou do orçamento que nasce do retorno (a pessoa confere e muda na tela) */
export const descricaoDoRetorno = (servico: string | null, dataPrevistaBR: string) =>
  `${servico ?? "Manutenção"} programada (retorno previsto para ${dataPrevistaBR}).`;

/* ───────── a lista "Retornos previstos" (RP4) ───────── */

export const URL_RETORNOS_PREVISTOS = "/retornos";
/** O filtro de situação da lista (rascunho aprovado, tela 3). "A confirmar" = os em aberto (Previsto e Adiado) */
export const FILTROS_RETORNOS = ["aConfirmar", "confirmados", "adiados", "desistiu", "todos"] as const;
export type FiltroRetornos = (typeof FILTROS_RETORNOS)[number];
export const LABEL_FILTRO_RETORNOS: Record<FiltroRetornos, string> = {
  aConfirmar: "A confirmar", confirmados: "Confirmados", adiados: "Adiados", desistiu: "Desistiu", todos: "Todos",
};
export const lerFiltroRetornos = (v: unknown): FiltroRetornos =>
  (FILTROS_RETORNOS as readonly string[]).includes(v as string) ? (v as FiltroRetornos) : "aConfirmar";
/** As situações de cada filtro (null = todas) */
export const SITUACOES_DO_FILTRO: Record<FiltroRetornos, readonly SituacaoRetorno[] | null> = {
  aConfirmar: SITUACOES_EM_ABERTO, confirmados: ["CONFIRMADO"], adiados: ["ADIADO"], desistiu: ["DESISTIU"], todos: null,
};
/** Pela data, o mais perto primeiro (é previsão); só os fechados (Confirmados e Desistiu) vêm os mais novos primeiro */
export const ordemDoFiltro = (f: FiltroRetornos): "asc" | "desc" => (f === "confirmados" || f === "desistiu" ? "desc" : "asc");

/**
 * O selo da linha: em aberto dentro dos dias de aviso (ou atrasado) = "A confirmar" (está em Pendências); adiado fora
 * do aviso = "Adiado de dd/mm"; previsto fora do aviso = "Previsto"; fechado = a situação.
 */
export function seloDoRetorno(
  r: { situacao: SituacaoRetorno; dataPrevista: string; dataOriginal: string | null }, hoje: string, avisoDias: number,
): { texto: string; tom: "previsto" | "acento" | "ok" | "atencao"; aConfirmar: boolean } {
  if (retornoEmAberto(r.situacao) && r.dataPrevista <= dataLimiteDoAviso(hoje, avisoDias)) return { texto: "A confirmar", tom: "atencao", aConfirmar: true };
  if (r.situacao === "ADIADO" && r.dataOriginal) {
    const [, m, d] = r.dataOriginal.split("-");
    return { texto: `Adiado de ${d}/${m}`, tom: "previsto", aConfirmar: false };
  }
  return { texto: LABEL_SITUACAO_RETORNO[r.situacao], tom: TOM_SITUACAO_RETORNO[r.situacao], aConfirmar: false };
}

/** Agrupa as linhas pelo mês da data prevista (na ordem em que vieram), com a quantidade e o valor estimado somado */
export function agruparPorMes<T extends { dataPrevista: string; valorEstimado: number | null }>(linhas: T[]) {
  const grupos: { mes: string; quantidade: number; valor: number; linhas: T[] }[] = [];
  for (const l of linhas) {
    const mes = l.dataPrevista.slice(0, 7);
    let g = grupos[grupos.length - 1];
    if (!g || g.mes !== mes) { g = { mes, quantidade: 0, valor: 0, linhas: [] }; grupos.push(g); }
    g.quantidade += 1;
    g.valor = Math.round((g.valor + (l.valorEstimado ?? 0)) * 100) / 100;
    g.linhas.push(l);
  }
  return grupos;
}

/** A data prevista não pode ficar no passado (a de hoje vale: o aviso aparece já) */
export const MSG_DATA_PASSADA = "A data prevista não pode ser antes de hoje. Informe hoje ou um dia depois.";
export const MSG_RETORNO_NAO_ENCONTRADO = "Retorno não encontrado. Atualize a página.";
export const MSG_RETORNO_FECHADO = "Este retorno já foi confirmado, encerrado ou o cliente desistiu. Crie um novo retorno.";
export const MSG_CLIENTE_COM_CONTRATO = "O cliente tem contrato ativo: a manutenção segue o contrato.";

/** O motivo do encerramento automático, quando o cliente ganha contrato ativo */
export const MOTIVO_ENCERRADO_CONTRATO = "Cliente com contrato ativo";
