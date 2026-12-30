/**
 * PMOC — RENOVAÇÃO anual: regras puras (tela e servidor; sem banco).
 *
 * Renovar cria um plano NOVO, em rascunho, para a próxima vigência, já com o que dá trabalho remontar:
 * cliente, unidade, responsável técnico, texto técnico, quem executa (o do plano e o de cada item), os ambientes
 * climatizados, os equipamentos ATIVOS e o CRONOGRAMA inteiro, com o início de cada item deslocado para a nova vigência.
 *
 * Não vai: a ART (número e arquivo — cada ano tem a sua), o link público, o histórico, os avisos e as
 * OS já geradas. Item que apontava para um equipamento inativado também fica de fora, assim como o técnico ou a equipe
 * que foi inativada (a OS nasceria sem técnico).
 *
 * O deslocamento dos itens: o item que começava junto com o plano (ou antes) começa junto com o plano
 * novo; os demais andam o mesmo número de meses que o início do plano andou — numa renovação de um
 * ano, o mesmo dia e mês no ano seguinte. Nenhum item começa antes do plano novo.
 *
 * Quando os meses andados não cabem certo no intervalo do item (plano prorrogado ou renovado adiantado: semestral e 14
 * meses), o item continua de onde parou: um intervalo depois da última execução prevista no plano antigo.
 */
import { z } from "zod";
import { dataBR } from "@/lib/pmoc";
import { ocorrenciasDoItem, type FimSemana } from "@/lib/pmoc-cronograma";

/* ───────── datas ("AAAA-MM-DD", sem hora) ───────── */

const partes = (iso: string) => iso.split("-").map(Number) as [number, number, number];
const montar = (d: Date) => d.toISOString().slice(0, 10);

export function somarDias(iso: string, dias: number): string {
  const [a, m, d] = partes(iso);
  return montar(new Date(Date.UTC(a, m - 1, d + dias)));
}

/** Soma meses de calendário; dia que não existe no mês de chegada (31, 30, 29) vira o último dia dele */
export function somarMeses(iso: string, meses: number): string {
  const [a, m, d] = partes(iso);
  const total = a * 12 + (m - 1) + meses;
  const ano = Math.floor(total / 12), mes = total - ano * 12;
  const ultimoDia = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();
  return montar(new Date(Date.UTC(ano, mes, Math.min(d, ultimoDia))));
}

/** O último dia de uma vigência de um ano que começa em `iso` (12/11/2026 → 11/11/2027) */
export function umAnoDepois(iso: string): string {
  const [a, m, d] = partes(iso);
  return montar(new Date(Date.UTC(a + 1, m - 1, d - 1)));
}

export interface Vigencia { dataInicio: string; dataExpiracao: string }

/** A vigência proposta para a renovação: começa no dia seguinte à expiração atual e vale um ano */
export function vigenciaProposta(dataExpiracaoAtual: string): Vigencia {
  const dataInicio = somarDias(dataExpiracaoAtual, 1);
  return { dataInicio, dataExpiracao: umAnoDepois(dataInicio) };
}

/** Quantos meses o início do plano andou (só ano e mês contam) */
export function mesesDeDeslocamento(inicioAntigo: string, inicioNovo: string): number {
  const [aa, ma] = partes(inicioAntigo), [an, mn] = partes(inicioNovo);
  return an * 12 + mn - (aa * 12 + ma);
}

/** O início do item no plano novo (ver a regra no cabeçalho do arquivo) */
export function deslocarInicioDoItem(inicioDoItem: string, inicioAntigo: string, inicioNovo: string): string {
  if (inicioDoItem <= inicioAntigo) return inicioNovo;
  const deslocado = somarMeses(inicioDoItem, mesesDeDeslocamento(inicioAntigo, inicioNovo));
  return deslocado < inicioNovo ? inicioNovo : deslocado;
}

/**
 * O início do item sem quebrar a periodicidade: junho e dezembro continuam junho e dezembro quando o plano novo começa em março.
 * Conta as execuções previstas até o fim do plano antigo (ou até a véspera do novo) e segue da próxima.
 * Se a próxima já passou (ficou um tempo sem plano), o item começa com o plano novo.
 */
export function inicioDoItemRenovado(i: Pick<ItemDeOrigem, "dataInicio" | "intervaloMeses" | "diaExecucao">, antiga: Vigencia, nova: Vigencia): string {
  if (mesesDeDeslocamento(antiga.dataInicio, nova.dataInicio) % i.intervaloMeses === 0) return deslocarInicioDoItem(i.dataInicio, antiga.dataInicio, nova.dataInicio);
  const vespera = somarDias(nova.dataInicio, -1), ate = antiga.dataExpiracao < vespera ? antiga.dataExpiracao : vespera;
  const proximo = somarMeses(i.dataInicio, ocorrenciasDoItem(i, ate).length * i.intervaloMeses);
  return proximo < nova.dataInicio ? nova.dataInicio : proximo;
}

/* ───────── nome do plano novo ───────── */

const ano = (iso: string) => iso.slice(0, 4);
export const NOME_MAX = 150;

/**
 * O nome proposto: os anos da vigência antiga que aparecem no nome viram os da nova ("PMOC 2027 —
 * Hospital" → "PMOC 2028 — Hospital"). Nome sem ano ganha o ano da nova vigência no fim.
 */
export function nomeDaRenovacao(nome: string, antiga: Vigencia, nova: Vigencia): string {
  const troca = new Map([[ano(antiga.dataInicio), ano(nova.dataInicio)], [ano(antiga.dataExpiracao), ano(nova.dataExpiracao)]]);
  const trocado = nome.replace(/(?<!\d)\d{4}(?!\d)/g, (a) => troca.get(a) ?? a);
  if (trocado !== nome) return trocado.slice(0, NOME_MAX);
  const anos = ano(nova.dataInicio) === ano(nova.dataExpiracao) ? ano(nova.dataInicio) : `${ano(nova.dataInicio)}/${ano(nova.dataExpiracao)}`;
  const sufixo = ` — ${anos}`;
  return `${nome.trim().slice(0, NOME_MAX - sufixo.length)}${sufixo}`;
}

/* ───────── o que vai e o que não vai ───────── */

export interface ItemDeOrigem {
  id: string; ativo: boolean;
  tipoEquipamentoId: string | null; equipamentoId: string | null; tipoOsId: string;
  /** "AAAA-MM-DD" */
  dataInicio: string;
  intervaloMeses: number; diaExecucao: number; fimSemana: FimSemana;
  /** ISO: a ordem em que os itens foram criados é o desempate da substituição */
  criadoEm: string;
}
export interface OrigemRenovacao {
  pmoc: Vigencia;
  /** Os equipamentos cobertos pelo plano de origem */
  equipamentos: { id: string; ativo: boolean }[];
  itens: ItemDeOrigem[];
}

export type MotivoFora = "EQUIPAMENTO_INATIVO" | "DEPOIS_DA_EXPIRACAO";
export const TEXTO_MOTIVO_FORA: Record<MotivoFora, string> = {
  EQUIPAMENTO_INATIVO: "o equipamento está inativo",
  DEPOIS_DA_EXPIRACAO: "começaria depois da nova expiração",
};

export interface ItemRenovado {
  origemId: string;
  tipoEquipamentoId: string | null; equipamentoId: string | null; tipoOsId: string;
  dataInicio: string; intervaloMeses: number; diaExecucao: number; fimSemana: FimSemana;
}
export interface PlanoRenovacao {
  /** Equipamentos que vão: os ativos */
  equipamentoIds: string[];
  /** Equipamentos que ficam: os inativos */
  equipamentosFora: string[];
  /** Itens que vão, na ordem em que foram criados (a mesma ordem vale no plano novo) */
  itens: ItemRenovado[];
  itensFora: { id: string; motivo: MotivoFora }[];
}

/** Função pura: o que a renovação leva para a vigência `nova`. Item excluído (inativo) não conta. */
export function planejarRenovacao(origem: OrigemRenovacao, nova: Vigencia): PlanoRenovacao {
  const ativos = new Set(origem.equipamentos.filter((e) => e.ativo).map((e) => e.id));
  const plano: PlanoRenovacao = { equipamentoIds: [...ativos], equipamentosFora: origem.equipamentos.filter((e) => !e.ativo).map((e) => e.id), itens: [], itensFora: [] };
  const emOrdem = origem.itens.filter((i) => i.ativo).sort((a, b) => (a.criadoEm < b.criadoEm ? -1 : a.criadoEm > b.criadoEm ? 1 : a.id < b.id ? -1 : 1));
  for (const i of emOrdem) {
    if (i.equipamentoId && !ativos.has(i.equipamentoId)) { plano.itensFora.push({ id: i.id, motivo: "EQUIPAMENTO_INATIVO" }); continue; }
    const dataInicio = inicioDoItemRenovado(i, origem.pmoc, nova);
    if (dataInicio > nova.dataExpiracao) { plano.itensFora.push({ id: i.id, motivo: "DEPOIS_DA_EXPIRACAO" }); continue; }
    plano.itens.push({
      origemId: i.id, tipoEquipamentoId: i.tipoEquipamentoId, equipamentoId: i.equipamentoId, tipoOsId: i.tipoOsId,
      dataInicio, intervaloMeses: i.intervaloMeses, diaExecucao: i.diaExecucao, fimSemana: i.fimSemana,
    });
  }
  return plano;
}

/** Observações sobre a vigência escolhida (não impedem renovar) */
export function avisosDaVigencia(antiga: Vigencia, nova: Vigencia, hoje: string): string[] {
  const avisos: string[] = [];
  if (nova.dataInicio <= antiga.dataExpiracao) avisos.push(`A nova vigência começa antes do fim da atual (${dataBR(antiga.dataExpiracao)}).`);
  if (nova.dataInicio < hoje) avisos.push("O início já passou: só as manutenções de hoje em diante geram OS.");
  return avisos;
}

/* ───────── pedido ───────── */

/** "AAAA-MM-DD" de um dia que existe (31/02 não passa) */
export const dataValida = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && somarDias(v, 0) === v;
const data = (msg: string) => z.string({ required_error: msg, invalid_type_error: msg }).refine(dataValida, msg);
const MSG_NOME = "Informe o nome do novo plano (mín. 3 caracteres).";
export const renovacaoSchema = z.object({
  nome: z.string({ required_error: MSG_NOME, invalid_type_error: MSG_NOME }).trim().min(3, MSG_NOME).max(NOME_MAX, `O nome vai até ${NOME_MAX} caracteres.`),
  dataInicio: data("Informe a data de início."),
  dataExpiracao: data("Informe a data de expiração."),
  /** Os equipamentos do local que entraram depois e a pessoa marcou para o plano novo */
  equipamentosNovos: z.array(z.string().min(1).max(64)).max(500, "No máximo 500 equipamentos por vez.").optional(),
}).refine((d) => d.dataExpiracao > d.dataInicio, { message: "A data de expiração deve ser depois da data de início.", path: ["dataExpiracao"] });
export type RenovacaoInput = z.infer<typeof renovacaoSchema>;

/* ───────── prorrogação: o MESMO plano, com a expiração mais à frente ───────── */

export const prorrogacaoSchema = z.object({ dataExpiracao: data("Informe a nova data de expiração.") });
/** Por que o plano não se prorroga até `nova` (null = pode) */
export function erroDaProrrogacao(p: { ativo: boolean; status: string } & Pick<Vigencia, "dataExpiracao">, nova: string): string | null {
  if (!p.ativo) return "PMOC inativo: reative antes de prorrogar.";
  if (p.status !== "PUBLICADO") return "O plano está em rascunho: mude a expiração na Identificação.";
  return nova > p.dataExpiracao ? null : `A nova expiração deve ser depois de ${dataBR(p.dataExpiracao)}.`;
}

/* ───────── renovar ou publicar vários de uma vez (a lista de PMOC) ───────── */

export const MAX_LOTE_PMOC = 100;
export type SituacaoRenovacao = "RASCUNHO" | "PUBLICADO";
/** Um plano marcado na lista, como a janela do lote mostra */
export interface LinhaDoLote {
  id: string; nome: string; cliente: string; ativo: boolean; status: string; contratoEncerrado: boolean;
  vigencia: Vigencia; proposta: { nome: string } & Vigencia;
  equipamentos: number; inativos: number;
  /** Equipamentos ativos dos locais do plano que não estão em nenhum plano */
  novos: number;
  renovacao: { id: string; nome: string; status: SituacaoRenovacao } | null;
  /** O contrato ligado, quando acaba antes da nova vigência */
  contratoAte: { numero: string; fim: string } | null;
  /** O que falta para publicar (só no rascunho) */
  faltam: string[];
}
/** Por que o plano marcado não se renova no lote (null = renova) */
export function foraDaRenovacao(l: Pick<LinhaDoLote, "ativo" | "status" | "contratoEncerrado" | "renovacao">): string | null {
  if (!l.ativo) return "PMOC inativo.";
  if (l.status !== "PUBLICADO") return "Ainda em rascunho.";
  if (l.contratoEncerrado) return "Contrato encerrado.";
  return l.renovacao ? `Já renovado: ${l.renovacao.nome}.` : null;
}
/** Por que o plano marcado não se publica no lote (null = publica) */
export function foraDaPublicacao(l: Pick<LinhaDoLote, "ativo" | "status" | "faltam">): string | null {
  if (!l.ativo) return "PMOC inativo.";
  if (l.status === "PUBLICADO") return "Já publicado.";
  return l.faltam.length ? `Falta: ${l.faltam.join(", ")}.` : null;
}

/* ───────── histórico: a ligação entre os dois planos ───────── */

export const acaoRenovadoDe = (nomeAntigo: string) => `Renovado a partir de ${nomeAntigo}`;
export const PREFIXO_RENOVACAO_GERADA = "Renovação gerada: ";
export const acaoRenovacaoGerada = (nomeNovo: string) => `${PREFIXO_RENOVACAO_GERADA}${nomeNovo}`;

/**
 * A linha do histórico que aponta para OUTRO plano guarda o id dele na última linha dos detalhes
 * ("[pmoc:<id>]"). O servidor tira a marca antes de devolver e confere que o plano é da empresa.
 */
const MARCA = /(?:^|\n)\[pmoc:([A-Za-z0-9_-]{1,64})\]\s*$/;
export const comReferencia = (texto: string, pmocId: string) => `${texto}\n[pmoc:${pmocId}]`;
export function lerReferencia(detalhes: string | null): { texto: string | null; pmocId: string | null } {
  const m = detalhes ? MARCA.exec(detalhes) : null;
  if (!m) return { texto: detalhes, pmocId: null };
  return { texto: detalhes!.slice(0, m.index).trim() || null, pmocId: m[1] };
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
/** "a", "a e b", "a, b e c" */
const enumerar = (l: string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} e ${l.at(-1)}`);

/** Quem executa, como o diálogo mostra: o técnico ou a equipe do plano, ou a de um item (`servico`) */
export interface ExecutorDaOrigem { rotulo: string; ativo: boolean; servico?: string }
/** Os executores que ficam: os inativos, cada um com onde estava ("Carlos Lima (plano)") */
export const executoresFora = (l: ExecutorDaOrigem[]): string[] => [...new Set(l.filter((e) => !e.ativo).map((e) => `${e.rotulo} (${e.servico ?? "plano"})`))];

/** O resumo do que foi levado, para o histórico do plano novo */
export function resumoDoQueFoi(p: PlanoRenovacao, extra: { ambientes?: number; executores?: ExecutorDaOrigem[] } = {}): string {
  const partesDoResumo = [plural(p.equipamentoIds.length, "equipamento", "equipamentos"), plural(p.itens.length, "item do cronograma", "itens do cronograma")];
  if (extra.ambientes) partesDoResumo.push(plural(extra.ambientes, "ambiente", "ambientes"));
  const semExecutor = executoresFora(extra.executores ?? []);
  const fora = [
    p.equipamentosFora.length ? plural(p.equipamentosFora.length, "equipamento inativo", "equipamentos inativos") : "",
    p.itensFora.length ? plural(p.itensFora.length, "item do cronograma", "itens do cronograma") : "",
    ...semExecutor.map((e) => `${e}, inativo`),
  ].filter(Boolean);
  return `Levou ${enumerar(partesDoResumo)}.${fora.length ? ` Ficaram de fora: ${enumerar(fora)}.` : ""} A ART não é levada.`;
}
