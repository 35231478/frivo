/**
 * PROJETOS / OBRAS (O-5, PR A) — o RELATÓRIO GERAL DA OBRA para o cliente. Regras PURAS (sem banco). O relatório nunca
 * leva custo nem margem: identificação, resumo (avanço e prazo), etapas com a situação, as medições e o recebido (só
 * quando a obra liga a opção) e todas as OS da obra, cada número com o link para a versão do cliente do relatório da OS
 * (a OS aberta sai sem link). Opcionalmente, um período.
 */
import { z } from "zod";
import { LABELS_STATUS_OS } from "@/lib/utils";
import { opcoesDiarioEnvio } from "@/lib/projetos/diario";

import { saudacao } from "@/lib/mensagens/saudacao";
export const TOKEN_RELATORIO_OBRA = /^[A-Za-z0-9_-]{20,80}$/;
/** O link do cliente: o período e, quando o diário vai junto, as opções assinadas (`o`, de lib/projetos/opcoes-link) */
export const caminhoPublicoRelatorio = (token: string, periodo?: { de: string | null; ate: string | null }, o?: string | null) => {
  const q = new URLSearchParams();
  if (periodo?.de) q.set("de", periodo.de);
  if (periodo?.ate) q.set("ate", periodo.ate);
  if (o) q.set("o", o);
  return `/obra/relatorio/${token}${q.size ? `?${q}` : ""}`;
};

const ISO = /^\d{4}-\d{2}-\d{2}$/;
export const MSG_PERIODO_RELATORIO = "O fim do período precisa ser depois do início.";
/** O período do relatório (opcional): só o que estiver no formato conta; fim antes do início é recusado no campo */
export function periodoDoRelatorio(de: unknown, ate: unknown): { de: string | null; ate: string | null } {
  const d = typeof de === "string" && ISO.test(de) && !Number.isNaN(Date.parse(de)) ? de : null;
  const a = typeof ate === "string" && ISO.test(ate) && !Number.isNaN(Date.parse(ate)) ? ate : null;
  return d && a && a < d ? { de: a, ate: d } : { de: d, ate: a };
}
export const dentroDoPeriodo = (dia: string | null, p: { de: string | null; ate: string | null }) =>
  (!p.de && !p.ate) || (!!dia && (!p.de || dia >= p.de) && (!p.ate || dia <= p.ate));
export const textoPeriodoRelatorio = (p: { de: string | null; ate: string | null }) => {
  const br = (d: string) => d.split("-").reverse().join("/");
  if (p.de && p.ate) return `${br(p.de)} a ${br(p.ate)}`;
  if (p.de) return `A partir de ${br(p.de)}`;
  if (p.ate) return `Até ${br(p.ate)}`;
  return "Desde o início da obra";
};

/** A situação de uma etapa no relatório (pelo avanço e pelas datas previstas) */
export type SituacaoEtapa = "CONCLUIDA" | "EM_ANDAMENTO" | "ATRASADA" | "A_INICIAR";
export const LABEL_SITUACAO_ETAPA: Record<SituacaoEtapa, string> = { CONCLUIDA: "Concluída", EM_ANDAMENTO: "Em andamento", ATRASADA: "Atrasada", A_INICIAR: "A iniciar" };
export function situacaoEtapa(e: { avanco: number; dataInicio: string | null; dataFim: string | null }, hoje: string): SituacaoEtapa {
  if (e.avanco >= 100) return "CONCLUIDA";
  if (e.dataFim && e.dataFim < hoje) return "ATRASADA";
  if (e.avanco > 0 || (e.dataInicio && e.dataInicio <= hoje)) return "EM_ANDAMENTO";
  return "A_INICIAR";
}

/** A situação da OS em texto (sem Title Case) */
export const textoStatusOs = (s: string) => { const t = LABELS_STATUS_OS[s] ?? s; return t.charAt(0) + t.slice(1).toLowerCase(); };

/* ───────── envio ───────── */

export const CANAIS_ENVIO_RELATORIO = ["WHATSAPP", "EMAIL", "LINK"] as const;
export type CanalEnvioRelatorio = (typeof CANAIS_ENVIO_RELATORIO)[number];
export const LABEL_CANAL_RELATORIO: Record<CanalEnvioRelatorio, string> = { WHATSAPP: "por WhatsApp", EMAIL: "por e-mail", LINK: "pelo link copiado" };

const dataOpcional = z.union([z.string(), z.null(), z.undefined()]).transform((v) => (v ?? "").trim() || null)
  .refine((v) => v === null || (ISO.test(v) && !Number.isNaN(Date.parse(v))), "Data inválida. Confira o dia, o mês e o ano.");
export const envioRelatorioSchema = z.object({
  canal: z.enum(CANAIS_ENVIO_RELATORIO, { errorMap: () => ({ message: "Canal de envio inválido. Atualize a página e tente de novo." }) }),
  de: dataOpcional, ate: dataOpcional,
  ...opcoesDiarioEnvio,
}).superRefine((d, ctx) => { if (d.de && d.ate && d.ate < d.de) ctx.addIssue({ code: "custom", path: ["ate"], message: MSG_PERIODO_RELATORIO }); });
export const configRelatorioSchema = z.object({ financeiro: z.boolean({ invalid_type_error: "Valor inválido. Confira o campo." }).optional(), novoLink: z.literal(true).optional() });

export function mensagemRelatorio(d: { obra: string; periodo: string; url: string; empresa: string }): string {
  return `${saudacao()}\n\nSegue o relatório da obra ${d.obra} (${d.periodo.charAt(0).toLowerCase()}${d.periodo.slice(1)}), com o avanço, as etapas e as ordens de serviço:\n${d.url}\n\nAtenciosamente,\n${d.empresa}`;
}
