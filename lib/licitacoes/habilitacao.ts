/**
 * Licitações de ponta a ponta — a HABILITAÇÃO: cada exigência do edital diante dos documentos da empresa. Regra pura
 * (tela, servidor e testes).
 *
 *  - A exigência atende com: o documento escolhido; ou o documento atual (não substituído) do tipo ligado; ou o
 *    "conferida" à mão (atestado, declaração, visita: o que não é documento do cofre).
 *  - O documento vale se a validade chega ao dia da sessão (vencer no próprio dia ainda vale). Sem sessão marcada, vale
 *    se não venceu hoje. Documento sem validade (contrato social, CNPJ) vale.
 *  - Sem o módulo Documentos da empresa, só o "conferida" conta.
 *  - O tipo de documento é sugerido pelas palavras da exigência (a pessoa troca).
 */
import { z } from "zod";
import { chaveDiaBR, chaveDiaCivil } from "@/lib/fuso";
import { GRUPOS_DOCUMENTO, IDS_TIPO_DOCUMENTO, tipoDocumento, type GrupoDocumento } from "@/lib/documentos-empresa/tipos";

export type SituacaoExigencia = "ATENDIDA" | "CONFERIDA" | "VENCE_ANTES" | "VENCIDA" | "FALTA";
export const ROTULO_SITUACAO_EXIGENCIA: Record<SituacaoExigencia, string> = {
  ATENDIDA: "Atendida", CONFERIDA: "Conferida", VENCE_ANTES: "Vence antes da sessão", VENCIDA: "Vencida", FALTA: "Falta",
};

export interface DocumentoParaExigencia { id: string; tipo: string; nome: string; validoAte: Date | string | null; substituido: boolean }
export interface ExigenciaParaSituacao { tipoDocumento: string | null; documentoId: string | null; conferidaEm: Date | string | null }

/** O documento que atende: o escolhido (se ainda existe) ou o atual do tipo com a validade mais longa */
export function documentoDaExigencia(e: ExigenciaParaSituacao, docs: DocumentoParaExigencia[]): DocumentoParaExigencia | null {
  if (e.documentoId) {
    const d = docs.find((x) => x.id === e.documentoId);
    if (d) return d;
  }
  if (!e.tipoDocumento) return null;
  const atuais = docs.filter((d) => d.tipo === e.tipoDocumento && !d.substituido);
  if (!atuais.length) return null;
  // sem validade vale para sempre; senão a que vence por último
  return atuais.reduce((a, b) => {
    if (!a.validoAte) return a;
    if (!b.validoAte) return b;
    return chaveDiaCivil(b.validoAte) > chaveDiaCivil(a.validoAte) ? b : a;
  });
}

export function situacaoExigencia(e: ExigenciaParaSituacao, docs: DocumentoParaExigencia[], sessaoEm: Date | string | null, agora = new Date()): { situacao: SituacaoExigencia; documento: DocumentoParaExigencia | null } {
  const documento = documentoDaExigencia(e, docs);
  if (documento) {
    if (!documento.validoAte) return { situacao: "ATENDIDA", documento };
    const ate = chaveDiaCivil(documento.validoAte);
    if (ate < chaveDiaBR(agora)) return { situacao: e.conferidaEm ? "CONFERIDA" : "VENCIDA", documento };
    if (sessaoEm && ate < chaveDiaBR(sessaoEm)) return { situacao: e.conferidaEm ? "CONFERIDA" : "VENCE_ANTES", documento };
    return { situacao: "ATENDIDA", documento };
  }
  return { situacao: e.conferidaEm ? "CONFERIDA" : "FALTA", documento: null };
}

/** As que ainda pedem ação (falta, vencida, vence antes da sessão) */
export const pedeAcao = (s: SituacaoExigencia) => s === "FALTA" || s === "VENCIDA" || s === "VENCE_ANTES";

const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** As palavras de cada tipo, na ordem: a primeira que casar vence */
const PALAVRAS_TIPO: [string, RegExp][] = [
  ["CRF_FGTS", /\bfgts\b|\bcrf\b/],
  ["CNDT", /trabalhist|\bcndt\b/],
  ["CND_FEDERAL", /federa|uniao|receita|pgfn|divida ativa/],
  ["CND_ESTADUAL", /estadua|fazenda estadual|\bicms\b/],
  ["CND_MUNICIPAL", /municipa|\biss\b|fazenda municipal/],
  ["FALENCIA", /falencia|recuperacao judicial|concordata/],
  ["BALANCO", /balanco|demonstra(cao|coes) contab|liquidez/],
  ["REGISTRO_CONSELHO", /\bcrea\b|\bcau\b|\bcft\b|conselho (regional|profissional)|registro profissional/],
  ["CONTRATO_SOCIAL", /contrato social|ato constitutivo|estatuto|requerimento de empresario/],
  ["CNPJ", /\bcnpj\b|cadastro nacional da pessoa juridica/],
  ["ALVARA", /alvara|licenca de funcionamento/],
];

/** O tipo de documento que a exigência parece pedir (null: não é documento do cofre, ex.: atestado, declaração) */
export function sugerirTipoDocumento(descricao: string): string | null {
  const t = semAcento(descricao);
  if (/atestado|declarac|visita|proposta|amostra/.test(t) && !/certid|registro|balanco/.test(t)) return null;
  return PALAVRAS_TIPO.find(([, r]) => r.test(t))?.[0] ?? null;
}

/** O grupo da exigência: o do tipo, senão o informado, senão "Outros" */
export function grupoDaExigencia(tipo: string | null, grupo: string | null): GrupoDocumento {
  const doTipo = tipoDocumento(tipo)?.grupo;
  if (doTipo) return doTipo;
  return (GRUPOS_DOCUMENTO as readonly string[]).includes(grupo ?? "") ? (grupo as GrupoDocumento) : "OUTROS";
}

export const exigenciaSchema = z.object({
  descricao: z.string({ required_error: "Descreva a exigência." }).trim().min(2, "Descreva a exigência.").max(1000, "Até 1000 caracteres."),
  tipoDocumento: z.string().trim().optional().nullable().transform((v) => v || null)
    .refine((v) => v == null || IDS_TIPO_DOCUMENTO.includes(v), "Tipo inválido. Escolha outro."),
  grupo: z.string().trim().optional().nullable().transform((v) => v || null)
    .refine((v) => v == null || (GRUPOS_DOCUMENTO as readonly string[]).includes(v), "Grupo inválido. Escolha outro."),
  documentoId: z.string().trim().optional().nullable().transform((v) => v || null),
});
export type ExigenciaInput = z.infer<typeof exigenciaSchema>;

/** O módulo desligado: o caminho para ligar (Configurações › Empresa › Módulos) */
export const LINK_LIGAR_DOCUMENTOS = "/configuracoes?aba=empresa&secao=modulos";

/**
 * A ação que resolve a exigência em Documentos da empresa: a certidão vencida (ou que vence antes da sessão) se
 * renova; a que falta se cadastra, já no tipo. Sem tipo de documento (atestado, declaração) ou em dia: nenhuma.
 */
export function acaoDoDocumento(e: { situacao: SituacaoExigencia; tipoDocumento: string | null; documento: { id: string } | null }): { rotulo: string; href: string } | null {
  if (!pedeAcao(e.situacao) || !e.tipoDocumento) return null;
  if (e.documento && e.situacao !== "FALTA") return { rotulo: "Renovar", href: `/documentos-empresa?renovar=${encodeURIComponent(e.documento.id)}` };
  return { rotulo: "Cadastrar", href: `/documentos-empresa?novo=${encodeURIComponent(e.tipoDocumento)}` };
}
