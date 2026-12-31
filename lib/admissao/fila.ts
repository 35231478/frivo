/**
 * OS DOCUMENTOS QUE VÃO JUNTO COM O CONTRATO DA ADMISSÃO: as regras puras. A empresa escolhe os modelos, por cargo,
 * obrigatórios ou voluntários; a pessoa assina um a um no mesmo link, depois do contrato. Usadas pela tela, pelo servidor e
 * pelos testes.
 */
import { CAMPOS_AUTOMATICOS, camposUsados, ehSensivel, tipoDe } from "@/lib/documentos/modelos";

/** Uma linha da configuração. `cargoIds` null = todos os cargos */
export interface DocumentoDaFila { modeloId: string; cargoIds: string[] | null; obrigatorio: boolean }

export const FILA_MAX = 20;

const textos = (v: unknown) => [...new Set((Array.isArray(v) ? v : []).filter((x): x is string => typeof x === "string" && !!x.trim()))];

/** O que está gravado ou o que a tela mandou, campo a campo. Lista de cargos vazia continua vazia: nunca vira "todos". */
export function lerFila(v: unknown): DocumentoDaFila[] {
  const vistos = new Set<string>();
  return (Array.isArray(v) ? v : []).flatMap((x): DocumentoDaFila[] => {
    const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    if (typeof o.modeloId !== "string" || !o.modeloId || vistos.has(o.modeloId)) return [];
    vistos.add(o.modeloId);
    return [{ modeloId: o.modeloId, cargoIds: o.cargoIds === null || o.cargoIds === undefined ? null : textos(o.cargoIds), obrigatorio: o.obrigatorio === true }];
  });
}

/** Os documentos do cargo, na ordem da configuração. Sem cargo na ficha, só os de todos os cargos. */
export const filaDoCargo = (fila: readonly DocumentoDaFila[], cargoId: string | null | undefined) =>
  fila.filter((d) => d.cargoIds === null || (!!cargoId && d.cargoIds.includes(cargoId)));

/* ───────── que modelo pode ir ───────── */

/** O dia da entrega é o da assinatura, como a tela de gerar já sugere; os outros campos do tipo só o RH sabe preencher */
export const CAMPO_DO_DIA = "entregaEm";
const AUTOMATICOS = new Set([...CAMPOS_AUTOMATICOS.map((c) => c.id)]);

export interface ModeloParaFila { nome: string; tipo: string; texto: string; temItens: boolean; exigeAssinatura: boolean; ativo: boolean }

/** O que impede um modelo de ir para várias pessoas ou junto com o contrato, sem olhar os campos. null = pode. */
export function motivoDoModelo(m: Omit<ModeloParaFila, "nome" | "texto">): string | null {
  if (!m.ativo) return "Modelo inativo";
  if (ehSensivel(m.tipo)) return "Documento disciplinar";
  if (!m.exigeAssinatura) return "Não pede assinatura";
  return m.temItens ? "Pede lista de itens" : null;
}

/** Por que o modelo não pode ir junto com o contrato. null = pode. */
export function motivoForaDaFila(m: ModeloParaFila): string | null {
  const motivo = motivoDoModelo(m);
  if (motivo) return motivo;
  const def = tipoDe(m.tipo), falta = camposUsados(m.texto).filter((c) => !AUTOMATICOS.has(c) && c !== (def.id === "TERMO" ? CAMPO_DO_DIA : ""));
  return falta.length ? `Pede ${falta.map((c) => def.campos.find((x) => x.id === c)?.rotulo ?? `{{${c}}}`).map((r) => `“${r}”`).join(", ")}` : null;
}

/* ───────── a configuração ───────── */

export const MSG_FILA_CARGOS = "Escolha ao menos um cargo ou “Todos os cargos”.";
export const MSG_FILA_MODELO = "Modelo indisponível. Remova o documento da lista.";
export const MSG_FILA_MAX = `A lista não pode passar de ${FILA_MAX} documentos.`;
export const MSG_MODELO_NA_FILA = "Este modelo vai junto com o contrato da admissão. Remova o documento em Configurações › Admissão digital.";

/** O modelo na tela da configuração: o que está indisponível aparece com o motivo */
export interface OpcaoDeModelo { id: string; nome: string; motivo: string | null }

/** O erro de cada linha, pelo modelo */
export function errosDaFila(fila: readonly DocumentoDaFila[], modelos: readonly OpcaoDeModelo[]): Record<string, string> {
  return Object.fromEntries(fila.flatMap((d) => {
    const m = modelos.find((x) => x.id === d.modeloId);
    const erro = !m || m.motivo ? MSG_FILA_MODELO : d.cargoIds?.length === 0 ? MSG_FILA_CARGOS : null;
    return erro ? [[d.modeloId, erro]] : [];
  }));
}

/* ───────── o andamento ───────── */

export type SituacaoDoDocumento = "PENDENTE" | "ASSINADO" | "RECUSADO";
export const ROTULO_DOCUMENTO: Record<SituacaoDoDocumento, string> = { PENDENTE: "Falta assinar", ASSINADO: "Assinado", RECUSADO: "Recusado" };
/** Um documento da admissão. `id` null = ainda não gerado (nasce com a assinatura do contrato) */
export interface ItemDaFila {
  id: string | null; titulo: string; obrigatorio: boolean; situacao: SituacaoDoDocumento;
  em: string | null; motivo: string | null;
}
export const TITULO_CONTRATO = "Contrato de trabalho";

export const situacaoDoDocumento = (d: { assinaturaEm: Date | null; recusadoEm: Date | null }): SituacaoDoDocumento =>
  d.assinaturaEm ? "ASSINADO" : d.recusadoEm ? "RECUSADO" : "PENDENTE";

/** Os obrigatórios sem assinatura: é o que impede admitir */
export const obrigatoriosPendentes = (itens: readonly ItemDaFila[]) => itens.filter((i) => i.obrigatorio && i.situacao !== "ASSINADO");
export const pendentesDaFila = (itens: readonly ItemDaFila[]) => itens.filter((i) => i.situacao === "PENDENTE");

/** "Falta assinar: Termo de uso do celular, Política de frota". Vazio = nada falta */
export function textoDoQueFalta(itens: readonly ItemDaFila[]): string {
  const falta = obrigatoriosPendentes(itens);
  return falta.length ? `Falta assinar: ${falta.map((i) => i.titulo).join(", ")}` : "";
}

/* ───────── a sequência ───────── */

/** Por quanto tempo a foto, o desenho e a localização de uma assinatura valem para as próximas da mesma admissão */
export const SEQUENCIA_MINUTOS = 120;
export const sequenciaVale = (colhidaEm: Date | null | undefined, agora: Date) =>
  !!colhidaEm && agora.getTime() - colhidaEm.getTime() <= SEQUENCIA_MINUTOS * 60_000;
export const MSG_SEQUENCIA_VENCEU = "A foto e a assinatura anteriores passaram de 2 horas. Preencha de novo para assinar.";

export const MSG_OBRIGATORIO = "Este documento é obrigatório e não pode ser recusado.";
export const MSG_RECUSADO = "Este documento foi recusado.";
export const MSG_PRAZO_DA_FILA = "O prazo do link venceu. Peça um novo envio à empresa.";
export const RECUSA_MOTIVO_MAX = 300;
/** Situações em que os documentos da admissão ainda podem ser assinados pelo link */
export const ASSINA_DOCUMENTOS: readonly string[] = ["ASSINADO", "ENVIADO_CONTADOR", "ADMITIDO"];
/** Contrato assinado e documento pendente: ainda há link para enviar ou desativar */
export const temLinkDaFila = (a: { situacao: string; assinaturas: readonly ItemDaFila[] }) =>
  (a.situacao === "ASSINADO" || a.situacao === "ENVIADO_CONTADOR") && pendentesDaFila(a.assinaturas).length > 0;
