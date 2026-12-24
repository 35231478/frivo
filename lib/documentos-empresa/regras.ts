/**
 * Documentos da empresa (Licitações, fase 1) — as regras puras: a situação da validade, a sugestão do "Válido até", a
 * validação do documento e da configuração.
 *
 *  - Situação: VALIDO, VENCENDO (faltam até `avisoDias`), VENCIDO, SEM_VALIDADE (sem "Válido até") e ANTERIOR (já
 *    renovado: o documento novo do mesmo tipo tomou o lugar; fica no histórico e não avisa).
 *  - As datas são dia civil (Brasília), como as da ART.
 */
import { z } from "zod";
import { diasAteDiaCivil } from "@/lib/fuso";
import { IDS_TIPO_DOCUMENTO, TIPOS_COM_SITE, siteValido, tipoDocumento } from "@/lib/documentos-empresa/tipos";

export const AVISO_DIAS_PADRAO = 15;
export const AVISO_DIAS_MAX = 180;

/** O arquivo: PDF, JPG ou PNG, até 10 MB (a certidão é um PDF pequeno; folga para o balanço escaneado) */
export const TIPOS_ARQUIVO_DOCUMENTO = ["application/pdf", "image/jpeg", "image/png"] as const;
export const TAMANHO_MAX_ARQUIVO_DOCUMENTO = 10 * 1024 * 1024;
export const MSG_TIPO_ARQUIVO_DOCUMENTO = "O arquivo deve ser PDF, JPG ou PNG.";

export type SituacaoDocumento = "VALIDO" | "VENCENDO" | "VENCIDO" | "SEM_VALIDADE" | "ANTERIOR";
export const ROTULO_SITUACAO: Record<SituacaoDocumento, string> = {
  VALIDO: "Válido", VENCENDO: "Vencendo", VENCIDO: "Vencido", SEM_VALIDADE: "Sem validade", ANTERIOR: "Anterior",
};

/** A situação (dias: de hoje até o "Válido até", em Brasília; negativo = venceu) */
export function situacaoDocumento(validoAte: Date | string | null | undefined, substituido: boolean, avisoDias: number, agora = new Date()): { situacao: SituacaoDocumento; dias: number | null } {
  if (substituido) return { situacao: "ANTERIOR", dias: null };
  const dias = diasAteDiaCivil(validoAte ?? null, agora);
  if (dias == null) return { situacao: "SEM_VALIDADE", dias: null };
  if (dias < 0) return { situacao: "VENCIDO", dias };
  return { situacao: dias <= avisoDias ? "VENCENDO" : "VALIDO", dias };
}

/** "vence hoje", "vence em 12 dias", "venceu há 3 dias"; sem validade: "" */
export function textoValidade(dias: number | null): string {
  if (dias == null) return "";
  if (dias === 0) return "vence hoje";
  if (dias > 0) return `vence em ${dias} ${dias === 1 ? "dia" : "dias"}`;
  return `venceu há ${-dias} ${dias === -1 ? "dia" : "dias"}`;
}

/** O "Válido até" sugerido ("aaaa-mm-dd"): emissão + a validade usual do tipo; null quando o tipo não tem */
export function validadeSugerida(tipo: string, emitidoEm: string | null | undefined): string | null {
  const dias = tipoDocumento(tipo)?.validadeDias;
  if (!dias || !emitidoEm || !/^\d{4}-\d{2}-\d{2}$/.test(emitidoEm)) return null;
  const [a, m, d] = emitidoEm.split("-").map(Number);
  const t = new Date(Date.UTC(a, m - 1, d + dias));
  return Number.isNaN(t.getTime()) ? null : t.toISOString().slice(0, 10);
}

/** O nome do documento: o do tipo; em "Outro", o que a pessoa digitou */
export const nomeDoDocumento = (tipo: string, nome: string | null | undefined) =>
  tipo === "OUTRO" ? (nome ?? "").trim() : tipoDocumento(tipo)?.nome ?? (nome ?? "").trim();

// ---------------------------------------------------------------------------------------------------------------
// Validação

const dataOpcional = z.string().trim().optional().nullable().transform((v) => v || null)
  .refine((v) => v == null || /^\d{4}-\d{2}-\d{2}$/.test(v), "Data inválida. Confira o dia, o mês e o ano.");
const textoOpcional = (max: number) => z.string().trim().max(max, `Até ${max} caracteres.`).optional().nullable().transform((v) => v || null);

export const documentoSchema = z.object({
  tipo: z.string({ required_error: "Escolha o tipo." }).trim().refine((v) => IDS_TIPO_DOCUMENTO.includes(v), "Escolha o tipo."),
  nome: textoOpcional(120),
  numero: textoOpcional(60),
  emitidoEm: dataOpcional,
  validoAte: dataOpcional,
  responsavelId: z.string().trim().optional().nullable().transform((v) => v || null),
  observacao: textoOpcional(500),
  /** Ao renovar: o documento que este substitui */
  renovaId: z.string().trim().optional().nullable().transform((v) => v || null),
}).refine((d) => d.tipo !== "OUTRO" || !!d.nome, { path: ["nome"], message: "Informe o nome do documento." })
  .refine((d) => !d.emitidoEm || !d.validoAte || d.validoAte >= d.emitidoEm, { path: ["validoAte"], message: "A validade é antes da emissão." });
export type DocumentoInput = z.infer<typeof documentoSchema>;

export const configSchema = z.object({
  avisoDias: z.coerce.number({ invalid_type_error: "Informe os dias." }).int("Use um número inteiro.").min(1, "De 1 a 180 dias.").max(AVISO_DIAS_MAX, "De 1 a 180 dias."),
  sites: z.record(z.string(), z.string().trim().optional().nullable()).default({}),
}).superRefine((d, ctx) => {
  for (const [tipo, url] of Object.entries(d.sites)) {
    if (!url) continue;
    if (!TIPOS_COM_SITE.includes(tipo)) ctx.addIssue({ code: "custom", path: ["sites", tipo], message: "Tipo sem site." });
    else if (!siteValido(url)) ctx.addIssue({ code: "custom", path: ["sites", tipo], message: "Endereço inválido. Use https://…" });
  }
}).transform((d) => ({
  avisoDias: d.avisoDias,
  // Só os preenchidos: vazio = volta ao padrão do catálogo
  sites: Object.fromEntries(Object.entries(d.sites).filter(([t, u]) => !!u && TIPOS_COM_SITE.includes(t)).map(([t, u]) => [t, u!.trim()])) as Record<string, string>,
}));
export type ConfigDocumentosInput = z.infer<typeof configSchema>;

/** Os erros do zod no formato da casa: { erro, campos } (o caminho "sites.CND_ESTADUAL" vira a chave) */
export function errosDoZod(issues: readonly z.ZodIssue[]): { erro: string; campos: Record<string, string> } {
  const campos: Record<string, string> = {};
  for (const i of issues) { const k = i.path.length ? i.path.join(".") : "geral"; if (!campos[k]) campos[k] = i.message; }
  return { erro: Object.values(campos)[0] ?? "Dados inválidos. Confira os campos e tente de novo.", campos };
}

/** Os sites gravados (JSON do banco) como mapa limpo: só texto, só tipos com site */
export function sitesDoBanco(v: unknown): Record<string, string> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const r: Record<string, string> = {};
  for (const [k, u] of Object.entries(v as Record<string, unknown>)) if (typeof u === "string" && u.trim() && TIPOS_COM_SITE.includes(k) && siteValido(u.trim())) r[k] = u.trim();
  return r;
}
