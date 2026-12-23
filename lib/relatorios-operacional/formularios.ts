/**
 * RELATÓRIOS › FORMULÁRIOS e PONTUAÇÃO: as regras, sem banco.
 *
 * Um "formulário respondido" é o que a aba Formulários da OS mostra num cartão: o formulário de um equipamento, o da
 * atividade ou o checklist do equipamento, com ao menos uma resposta. O dia é o da última resposta, e quem respondeu é
 * quem deu essa resposta (sem registro, o responsável da atividade).
 *
 * Os pontos são os da OS (lib/os/ficha/formularios-field › perguntaDoFormulario e somaDosPontos). O percentual compara
 * os pontos com o máximo das perguntas respondidas: a pergunta escondida por uma condição não derruba a nota.
 */
import { perguntaDoFormulario, pontosDoCampo, somaDosPontos } from "@/lib/os/ficha/formularios-field";
import { respostasPossiveis, valoresMultiplos } from "@/lib/formularios/perguntas";

/* ───────── de que formulário é ───────── */

export type OrigemForm = "formulario" | "modelo" | "geral";
const PREFIXO: Record<OrigemForm, string> = { formulario: "f", modelo: "m", geral: "g" };

/** "f.<formulário>", "m.<modelo de checklist>" ou "g.<tipo de equipamento>" (o checklist geral do tipo) */
export const chaveForm = (origem: OrigemForm, id: string) => `${PREFIXO[origem]}.${id}`;

export function lerChaveForm(chave: string | null | undefined): { origem: OrigemForm; id: string } | null {
  const [p, id, sobra] = (chave ?? "").split(".");
  const origem = (Object.keys(PREFIXO) as OrigemForm[]).find((o) => PREFIXO[o] === p);
  return origem && id && sobra === undefined && /^[A-Za-z0-9_-]+$/.test(id) ? { origem, id } : null;
}

/* ───────── as perguntas ───────── */

export interface CampoRelatorio { id: string; label: string; tipo: string; opcoes: unknown; pontos: unknown; ordem: number; ativo: boolean }

/** Uma resposta lida, sem o arquivo (só se há um) */
export interface RespostaLida { campo: string; resposta: string | null; arquivo: boolean }

/** O que a pergunta mostra: as opções com a contagem, os números resumidos ou as últimas respostas */
export type FormatoPergunta = "opcoes" | "numero" | "texto" | "arquivo";
const ARQUIVOS = new Set(["FOTO", "MULTIPLAS_IMAGENS", "DOCUMENTO", "ASSINATURA"]);
export const formatoDaPergunta = (c: { tipo: string; opcoes?: unknown }): FormatoPergunta =>
  c.tipo === "STATUS" || respostasPossiveis(c).length ? "opcoes" : c.tipo === "NUMERO" || c.tipo === "MOEDA" || c.tipo === "MEDICAO" ? "numero" : ARQUIVOS.has(c.tipo) ? "arquivo" : "texto";

/** As opções marcadas numa resposta (a múltipla seleção pode ter várias) */
export const marcadas = (tipo: string, resposta: string | null): string[] =>
  (tipo === "MULTIPLA_ESCOLHA" ? [...new Set(valoresMultiplos(resposta))] : resposta?.trim() ? [resposta.trim()] : []);

/** As opções na ordem da pergunta; a que foi respondida e saiu da pergunta vai no fim */
export function opcoesContadas(c: { tipo: string; opcoes: unknown }, contagem: ReadonlyMap<string, number>): { valor: string; quantas: number }[] {
  const daPergunta = c.tipo === "STATUS" ? (c.opcoes as string[]) : respostasPossiveis(c);
  const saiu = [...contagem.keys()].filter((v) => !daPergunta.includes(v)).sort((a, b) => a.localeCompare(b, "pt-BR"));
  return [...daPergunta, ...saiu].map((valor) => ({ valor, quantas: contagem.get(valor) ?? 0 }));
}

/** "1.234,56", "R$ 1.234,56", "12.5" → número; o que não é número fica fora da conta */
export function numeroDaResposta(v: string | null): number | null {
  let t = (v ?? "").replace(/[^\d.,-]/g, "");
  if (!t) return null;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/* ───────── pontos ───────── */

/** O máximo que a pergunta dá: a melhor opção; na múltipla seleção, todas as que somam */
export function maximoDaPergunta(c: { tipo: string; opcoes: unknown; pontos: unknown }): number {
  const pontos = pontosDoCampo(c.pontos);
  const lista = respostasPossiveis(c).map((o) => pontos[o] ?? 0);
  return c.tipo === "MULTIPLA_ESCOLHA" ? lista.reduce((s, n) => s + Math.max(0, n), 0) : Math.max(0, ...lista);
}

/** Os pontos e o máximo de um formulário respondido (só as perguntas respondidas que valem pontos) */
export function pontosDoPreenchimento(campos: ReadonlyMap<string, CampoRelatorio>, respostas: readonly RespostaLida[]): { pontos: number; maximo: number } {
  let pontos = 0, maximo = 0;
  for (const r of respostas) {
    const c = campos.get(r.campo);
    if (!c || !marcadas(c.tipo, r.resposta).length) continue;
    const m = maximoDaPergunta(c);
    if (m <= 0) continue;
    maximo += m;
    pontos += somaDosPontos([perguntaDoFormulario(c, { resposta: r.resposta, arquivoUrl: null })]);
  }
  return { pontos, maximo };
}

/** 7 de 8 → 87,5; sem máximo não há percentual */
export const percentualDosPontos = (pontos: number, maximo: number): number | null => (maximo > 0 ? Math.round((pontos / maximo) * 1000) / 10 : null);
export const textoPercentual = (p: number | null) => (p === null ? "—" : `${p.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);

