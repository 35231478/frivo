/**
 * DOCUMENTOS EM LOTE: um modelo enviado para vários colaboradores já contratados. As regras puras, usadas pela tela, pelo
 * servidor e pelos testes.
 */
import { CAMPOS_AUTOMATICOS, camposDesconhecidosDoModelo, camposUsados } from "@/lib/documentos/modelos";
import { motivoDoModelo, type ModeloParaFila } from "@/lib/admissao/fila";

export const LOTE_MAX = 200;
/** Quantos e-mails saem por chamada: a tela repete até o fim e mostra o andamento */
export const EMAILS_POR_VEZ = 5;

export const MSG_LOTE_VAZIO = "Escolha ao menos um colaborador.";
export const MSG_LOTE_MAX = `O envio não pode passar de ${LOTE_MAX} colaboradores.`;
export const MSG_LOTE_INDISPONIVEL = "Há colaborador indisponível na lista. Atualize a página.";
export const MSG_LOTE_NINGUEM = "Nenhum dos colaboradores escolhidos pode receber o documento. Confira os motivos.";
export const MSG_LOTE_NAO_ENCONTRADO = "Envio não encontrado. Atualize a página.";

/** Por que o modelo não vai em lote. Os campos do tipo são preenchidos uma vez e valem para todos. null = pode. */
export function motivoForaDoLote(m: ModeloParaFila): string | null {
  const motivo = motivoDoModelo(m);
  if (motivo) return motivo;
  const estranhos = camposDesconhecidosDoModelo(m.texto, m.tipo);
  return estranhos.length ? `Campo desconhecido: ${estranhos.map((c) => `{{${c}}}`).join(", ")}` : null;
}

/** O que o modelo pede do cadastro e a pessoa não tem, pelo nome do campo */
export function camposSemCadastro(texto: string, automaticos: Record<string, string>): string[] {
  const usados = new Set(camposUsados(texto));
  return CAMPOS_AUTOMATICOS.filter((c) => usados.has(c.id) && !automaticos[c.id]).map((c) => c.rotulo);
}

/* ───────── o andamento ───────── */

export type SituacaoNoLote = "FALTA" | "ASSINADO" | "CANCELADO";
export const SITUACOES_NO_LOTE: SituacaoNoLote[] = ["FALTA", "ASSINADO", "CANCELADO"];
export const ROTULO_NO_LOTE: Record<SituacaoNoLote, string> = { FALTA: "Falta assinar", ASSINADO: "Assinado", CANCELADO: "Cancelado" };
export const situacaoNoLote = (d: { assinaturaEm: Date | null; canceladoEm: Date | null }): SituacaoNoLote =>
  d.canceladoEm ? "CANCELADO" : d.assinaturaEm ? "ASSINADO" : "FALTA";

/** "Faltam 3 de 12". O cancelado sai da conta. */
export function textoDoLote({ total, assinados }: { total: number; assinados: number }): string {
  const falta = total - assinados;
  if (!total) return "Cancelado";
  return falta ? `${falta === 1 ? "Falta" : "Faltam"} ${falta} de ${total}` : total === 1 ? "Assinado" : `Todos assinaram (${total})`;
}

/* ───────── o pedido da tela ───────── */

/** O corpo da requisição, campo a campo. O servidor confere cada um de novo na empresa da sessão. */
export function lerPedidoDeLote(b: Record<string, unknown>): { modeloId: string; valores: Record<string, string> | null; colaboradorIds: string[] } {
  const v = b.valores && typeof b.valores === "object" && !Array.isArray(b.valores) ? Object.entries(b.valores).filter((x): x is [string, string] => typeof x[1] === "string") : null;
  return { modeloId: typeof b.modeloId === "string" ? b.modeloId : "", valores: v && Object.fromEntries(v), colaboradorIds: [...new Set((Array.isArray(b.colaboradorIds) ? b.colaboradorIds : []).filter((x): x is string => typeof x === "string" && !!x))] };
}
