/**
 * Frivo IA no app: o "Antes de começar" da OS, montado por regras a partir dos registros do banco (nada inventado).
 * No máximo 3 linhas, uma por assunto, nesta ordem:
 *  1. cliente: reclamação aberta (Ocorrências) ou chamado aberto do cliente em outra OS do local;
 *  2. pendente: ocorrência aberta (parado, impedimento, atenção), equipamento que ficou parado ou em atenção na última
 *     visita, visita desta atividade encerrada como "Não concluída", recado da última visita;
 *  3. medição: item fora da faixa ou marcado em atenção na última visita de um equipamento da OS;
 *  4. visita: havendo o "Atendimento anterior", é ele (a data e o título, sem repetir o resumo; o toque abre o cartão);
 *     sem ele, a última visita concluída no local (data e o que foi feito).
 * Sem nenhum fato, sem bloco. O texto livre perde telefone, e-mail e valor em reais (perfil técnico).
 * Servidor: lib/tecnico/antes-de-comecar-server.ts. Tela: components/tecnico/antes-de-comecar.tsx.
 */
import { dataCurta } from "@/lib/tecnico/continuidade";

export type AssuntoAntes = "cliente" | "pendente" | "medicao" | "visita";

export interface LinhaAntes {
  assunto: AssuntoAntes;
  /** O texto da linha: "Reclamação aberta em 10/12: ar não gela" (o que vem antes do primeiro ": " é o rótulo) */
  texto: string;
  /** Só na linha da última visita: a atividade (a tela abre o "Atendimento anterior" quando é a mesma) */
  atividadeId?: string;
}

/** O que o retrato do app leva (ausente = retrato antigo ou módulo desligado; sem linhas o servidor manda null) */
export interface AntesDeComecarRetrato { linhas: LinhaAntes[] }

export const MAX_LINHAS_ANTES = 3;
/** Até onde o texto livre vai numa linha (o resto vira "…", no fim de uma palavra) */
export const MAX_TEXTO_LIVRE = 90;

export type TipoOcorrenciaPendente = "PARADO" | "IMPEDIMENTO" | "ATENCAO";

/** Os fatos que o servidor achou (todas as datas em ISO) */
export interface FatosAntes {
  reclamacoes: { descricao: string; data: string }[];
  chamados: { numero: string; descricao: string; abertoEm: string }[];
  ocorrencias: { tipo: TipoOcorrenciaPendente; descricao: string; data: string; equipamento: string | null }[];
  /** Os equipamentos da última visita no local que ficaram parados, em atenção ou com uma necessidade anotada */
  situacoes: { equipamento: string; situacao: "PARADO" | "COM_RESTRICAO" | null; necessidade: string | null; data: string }[];
  naoConcluida: { motivo: string; observacao: string | null; data: string } | null;
  /** O recado da última visita no local (só quando não é a do "Atendimento anterior", que já mostra o recado) */
  recado: { texto: string; data: string } | null;
  medicoes: { equipamento: string; item: string; valor: number | null; unidade: string | null; foraDaFaixa: boolean; data: string }[];
  ultimaVisita: { atividadeId: string; data: string; titulo: string; resumo: string | null } | null;
}

export const SEM_FATOS: FatosAntes = { reclamacoes: [], chamados: [], ocorrencias: [], situacoes: [], naoConcluida: null, recado: null, medicoes: [], ultimaVisita: null };

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
// Telefone com separador ("(11) 97777-6666", "11 3333 4444", "+55 11 97777-6666") ou só os 10 ou 11 dígitos
const TELEFONE = /(?:\+?55[\s-]?)?(?:\(\d{2}\)|\b\d{2})[\s-]?9?\d{4}[\s-]\d{4}\b|\b\d{10,11}\b/g;
const REAIS = /R\$\s?\d[\d.]*(?:,\d{1,2})?/gi;

/** O texto livre sem telefone, e-mail e valor em reais, numa linha só e sem sobras de pontuação */
export function limparTexto(t: string | null | undefined): string {
  return (t ?? "")
    .replace(EMAIL, " ").replace(TELEFONE, " ").replace(REAIS, " ")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:)])/g, "$1")
    .replace(/([(:])\s*[,.;:]+/g, "$1")
    .replace(/\(\s*\)/g, "")
    .replace(/(?:[,;:]\s*){2,}/g, ", ")
    .replace(/^[\s,.;:–-]+|[\s,;:–-]+$/g, "")
    .trim();
}

/** Corta no fim de uma palavra, com "…" (o texto curto fica como está) */
export function curto(t: string, max = MAX_TEXTO_LIVRE): string {
  if (t.length <= max) return t;
  const corte = t.slice(0, max);
  const espaco = corte.lastIndexOf(" ");
  return `${(espaco > max * 0.6 ? corte.slice(0, espaco) : corte).replace(/[\s,.;:–-]+$/, "")}…`;
}

/** O texto livre pronto para a linha (vazio = nada a dizer) */
const livre = (t: string | null | undefined) => curto(limparTexto(t));
/** "Rótulo: texto", ou só o rótulo quando o texto ficou vazio */
const comTexto = (rotulo: string, t: string | null | undefined) => (livre(t) ? `${rotulo}: ${livre(t)}` : rotulo);
/** " (mais 2)" quando há mais do mesmo assunto */
const mais = (n: number) => (n > 0 ? ` (mais ${n})` : "");

const numero = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

function linhaCliente(f: FatosAntes): string | null {
  const total = f.reclamacoes.length + f.chamados.length;
  const r = f.reclamacoes[0];
  if (r) return comTexto(`Reclamação aberta em ${dataCurta(r.data)}`, r.descricao) + mais(total - 1);
  const c = f.chamados[0];
  if (c) return comTexto(`Chamado ${c.numero} aberto em ${dataCurta(c.abertoEm)}`, c.descricao) + mais(total - 1);
  return null;
}

const ORDEM_OCORRENCIA: Record<TipoOcorrenciaPendente, number> = { PARADO: 0, IMPEDIMENTO: 1, ATENCAO: 2 };

function textoOcorrencia(o: FatosAntes["ocorrencias"][number]): string {
  const d = dataCurta(o.data);
  if (o.tipo === "IMPEDIMENTO") return comTexto(`Impedimento em ${d}`, o.descricao);
  const estado = o.tipo === "PARADO" ? "parado" : "em atenção";
  return comTexto(o.equipamento ? `${o.equipamento} ${estado} desde ${d}` : `${o.tipo === "PARADO" ? "Equipamento parado" : "Atenção"} desde ${d}`, o.descricao);
}

function textoSituacao(s: FatosAntes["situacoes"][number]): string {
  const d = dataCurta(s.data);
  const rotulo = s.situacao === "PARADO" ? `${s.equipamento} ficou parado em ${d}`
    : s.situacao === "COM_RESTRICAO" ? `${s.equipamento} ficou em atenção em ${d}` : `${s.equipamento}, ${d}`;
  return comTexto(rotulo, s.necessidade);
}

function linhaPendente(f: FatosAntes): string | null {
  const ocorrencias = [...f.ocorrencias].sort((a, b) => ORDEM_OCORRENCIA[a.tipo] - ORDEM_OCORRENCIA[b.tipo]);
  // A situação sem estado e sem necessidade não diz nada
  const situacoes = f.situacoes.filter((s) => s.situacao || livre(s.necessidade))
    .sort((a, b) => (a.situacao === "PARADO" ? 0 : a.situacao ? 1 : 2) - (b.situacao === "PARADO" ? 0 : b.situacao ? 1 : 2));
  const textos = [
    ...ocorrencias.map(textoOcorrencia),
    ...situacoes.map(textoSituacao),
    ...(f.naoConcluida ? [comTexto(`Visita de ${dataCurta(f.naoConcluida.data)} não concluída`, [f.naoConcluida.motivo, f.naoConcluida.observacao].filter(Boolean).join(", "))] : []),
    ...(f.recado && livre(f.recado.texto) ? [comTexto(`Recado de ${dataCurta(f.recado.data)}`, f.recado.texto)] : []),
  ];
  return textos.length ? textos[0] + mais(textos.length - 1) : null;
}

function linhaMedicao(f: FatosAntes): string | null {
  // Fora da faixa (com o número) antes do marcado em atenção
  const ms = [...f.medicoes].sort((a, b) => Number(b.foraDaFaixa) - Number(a.foraDaFaixa));
  const m = ms[0];
  if (!m) return null;
  const leitura = m.foraDaFaixa
    ? `${m.item}${m.valor != null ? ` ${numero(m.valor)}${m.unidade ? ` ${m.unidade}` : ""}` : ""} fora da faixa`
    : `${m.item} em atenção`;
  return `${m.equipamento}, ${dataCurta(m.data)}: ${leitura}${mais(ms.length - 1)}`;
}

function linhaVisita(f: FatosAntes, anteriorId: string | null): LinhaAntes | null {
  const v = f.ultimaVisita;
  if (!v) return null;
  const rotulo = `Última visita em ${dataCurta(v.data)}`;
  // A mesma do "Atendimento anterior": só o que foi (o resumo está no cartão, que o toque abre)
  if (v.atividadeId === anteriorId) return { assunto: "visita", texto: comTexto(rotulo, v.titulo), atividadeId: v.atividadeId };
  return { assunto: "visita", texto: comTexto(rotulo, v.resumo || v.titulo), atividadeId: v.atividadeId };
}

/** As linhas do bloco, na ordem dos assuntos, no máximo 3. `anteriorId`: a atividade do "Atendimento anterior" */
export function montarLinhas(f: FatosAntes, anteriorId: string | null): LinhaAntes[] {
  const linhas: LinhaAntes[] = [];
  const cliente = linhaCliente(f);
  if (cliente) linhas.push({ assunto: "cliente", texto: cliente });
  const pendente = linhaPendente(f);
  if (pendente) linhas.push({ assunto: "pendente", texto: pendente });
  const medicao = linhaMedicao(f);
  if (medicao) linhas.push({ assunto: "medicao", texto: medicao });
  const visita = linhaVisita(f, anteriorId);
  if (visita) linhas.push(visita);
  return linhas.slice(0, MAX_LINHAS_ANTES);
}

/** O rótulo (antes do primeiro ": ") e o resto, para a tela pôr o rótulo em negrito */
export function partesDaLinha(texto: string): { rotulo: string; resto: string | null } {
  const i = texto.indexOf(": ");
  return i < 0 ? { rotulo: texto, resto: null } : { rotulo: texto.slice(0, i), resto: texto.slice(i + 2) };
}

/** O bloco aparece antes de iniciar e com a OS em andamento (concluída ou cancelada, não) */
export const antesNaTela = (status: string) => status === "AGENDADA" || status === "EM_ANDAMENTO";

/** O evento que a linha da última visita dispara para abrir o "Atendimento anterior" (components/tecnico/continuidade) */
export const EVENTO_ABRIR_ANTERIOR = "frivo:abrir-atendimento-anterior";
