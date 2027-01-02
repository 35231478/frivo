/**
 * O retorno do orçamento enviado: o dia de falar de novo com o cliente e uma anotação curta. Puro.
 * Preenche sozinho no envio, pelo prazo do lembrete "não respondido" (EmailConfig.diasLembreteOrcamento). Nada é enviado
 * sozinho: o botão abre o WhatsApp com a mensagem pronta, e quem envia é a pessoa. Respondido, o orçamento deixa de ser
 * ENVIADO e sai da lista.
 */
import { chaveDiaCivil, diaCivilDeChave, diasAteDiaCivil, hojeDiaCivil } from "@/lib/fuso";
import { formatarData } from "@/lib/utils";

/** O prazo sem configuração de lembretes na empresa (o padrão de EmailConfig) */
export const DIAS_RETORNO_PADRAO = 3;
export const NOTA_RETORNO_MAX = 200;
/** O valor do filtro na URL da lista de orçamentos (`?retorno=hoje`) */
export const FILTRO_RETORNO = "hoje";
export const ROTULO_RETORNOS = "Retornos de hoje e atrasados";
export const HREF_RETORNOS = `/orcamentos?retorno=${FILTRO_RETORNO}&periodo=todos`;

/** Enviados, ainda sem resposta, com o retorno de hoje ou de antes */
export const whereRetornos = (agora: Date) => ({ status: "ENVIADO" as const, retornoEm: { lte: hojeDiaCivil(agora) } });

/**
 * O que o envio grava. A data que alguém marcou para a frente fica; sem data, ou com a de hoje ou passada (acabou de
 * haver contato), vale hoje mais o prazo.
 */
export function retornoDoEnvio(antes: { retornoEm: Date | null }, dias: number, agora: Date): { retornoEm?: Date } {
  const faltam = diasAteDiaCivil(antes.retornoEm, agora);
  return faltam !== null && faltam > 0 ? {} : { retornoEm: hojeDiaCivil(agora, dias) };
}

export type SituacaoRetorno = "ATRASADO" | "HOJE" | "DEPOIS";
export function situacaoDoRetorno(em: Date | string, agora: Date): SituacaoRetorno {
  const d = diasAteDiaCivil(em, agora) ?? 0;
  return d < 0 ? "ATRASADO" : d === 0 ? "HOJE" : "DEPOIS";
}
/** "Hoje", "02/01/2027" ou "02/01/2027, atrasado" */
export function textoDoRetorno(em: Date | string, agora: Date): string {
  const s = situacaoDoRetorno(em, agora);
  return s === "HOJE" ? "Hoje" : `${formatarData(em)}${s === "ATRASADO" ? ", atrasado" : ""}`;
}

/** O corpo do PATCH: a data (AAAA-MM-DD; vazia tira da lista) e a anotação */
export function lerRetorno(corpo: unknown, agora: Date): { ok: true; dados: { retornoEm: Date | null; retornoNota: string | null } } | { ok: false; campos: Record<string, string> } {
  const c = (corpo && typeof corpo === "object" ? corpo : {}) as Record<string, unknown>;
  const campos: Record<string, string> = {};
  const texto = typeof c.retornoEm === "string" ? c.retornoEm.trim() : "";
  const em = texto ? diaCivilDeChave(texto) : null;
  if ((c.retornoEm != null && typeof c.retornoEm !== "string") || (texto && !em)) campos.retornoEm = "Informe uma data válida.";
  else if (em && (diasAteDiaCivil(em, agora) ?? 0) < 0) campos.retornoEm = "Escolha hoje ou uma data futura.";
  else if (em && (diasAteDiaCivil(em, agora) ?? 0) > 730) campos.retornoEm = "Escolha uma data em até 2 anos.";
  const nota = typeof c.retornoNota === "string" ? c.retornoNota.trim().replace(/\s+/g, " ") : "";
  if (nota.length > NOTA_RETORNO_MAX) campos.retornoNota = `Use até ${NOTA_RETORNO_MAX} caracteres.`;
  return Object.keys(campos).length ? { ok: false, campos } : { ok: true, dados: { retornoEm: em, retornoNota: nota || null } };
}

/** O que a linha do tempo diz da mudança; igual = null */
export function detalheDoRetorno(antes: { retornoEm: Date | null; retornoNota: string | null }, depois: { retornoEm: Date | null; retornoNota: string | null }): string | null {
  const dia = (d: Date | null) => (d ? chaveDiaCivil(d) : null);
  if (dia(antes.retornoEm) === dia(depois.retornoEm) && (antes.retornoNota ?? null) === (depois.retornoNota ?? null)) return null;
  return `${depois.retornoEm ? formatarData(depois.retornoEm) : "sem data"}${depois.retornoNota ? `. ${depois.retornoNota}` : ""}`;
}

/** A mensagem pronta. Vencido, o link não aprova mais: pergunta pelo interesse, sem o link */
export function mensagemDoRetorno(o: { saudacao: string; numero: string; empresa: string; enviadoEm: Date | null; validadeEm: Date | null; url: string }, agora: Date): string {
  const quando = o.enviadoEm ? `, enviado em ${formatarData(o.enviadoEm)}` : "";
  const validade = diasAteDiaCivil(o.validadeEm, agora);
  if (validade !== null && validade < 0)
    return `${o.saudacao}\n\nO orçamento Nº ${o.numero} de ${o.empresa}${quando}, teve a validade encerrada em ${formatarData(o.validadeEm!)}.\n\nHá interesse em receber uma nova proposta?`;
  return `${o.saudacao}\n\nO orçamento Nº ${o.numero} de ${o.empresa}${quando}, aguarda resposta:\n${o.url}` +
    `\n\nPelo link acima é possível aprovar, recusar ou pedir ajuste.${o.validadeEm ? ` A proposta é válida até ${formatarData(o.validadeEm)}.` : ""}`;
}
