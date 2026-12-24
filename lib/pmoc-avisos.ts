/**
 * PMOC — Etapa 3: regras puras dos AVISOS DE VENCIMENTO, da configuração da empresa e do ENVIO do
 * documento ao cliente (tela e servidor; sem banco).
 *
 * Aviso: nasce da data, não de uma rotina — o plano publicado e ativo está "vencendo" quando faltam
 * até N dias para a expiração (N é da empresa), e "expirado" a partir do dia seguinte a ela. O que o
 * banco guarda é só o que JÁ foi avisado (para o histórico registrar uma vez) e quem deu ciência.
 */
import { z } from "zod";
import { DIAS_AVISO_VENCIMENTO, dataBR, situacaoPmoc, type ContratoDoPmoc } from "@/lib/pmoc";
import { rotuloCompetencia } from "@/lib/pmoc-relatorio-mensal";

import { saudacao } from "@/lib/mensagens/saudacao";
export type TipoAviso = "VENCENDO" | "EXPIRADO";
export const TIPOS_AVISO: readonly TipoAviso[] = ["VENCENDO", "EXPIRADO"];
export const DIAS_AVISO_MIN = 1;
export const DIAS_AVISO_MAX = 365;

export interface AvisoDoPlano {
  tipo: TipoAviso;
  /** VENCENDO: dias que faltam (0 = expira hoje). EXPIRADO: dias desde a expiração (1 = expirou ontem) */
  dias: number;
}

/**
 * O aviso de vencimento do plano hoje (null = nenhum). Rascunho e plano inativo não avisam: rascunho
 * não está valendo, e inativar é o jeito de dizer que o plano saiu de uso.
 */
export function avisoDoPlano(p: { status: string; ativo: boolean; dataInicio: Date | string; dataExpiracao: Date | string; contrato?: ContratoDoPmoc }, diasAviso: number = DIAS_AVISO_VENCIMENTO, agora = new Date()): AvisoDoPlano | null {
  if (!p.ativo) return null;
  const s = situacaoPmoc(p, agora, diasAviso);
  if (s.status === "EXPIRADO") return { tipo: "EXPIRADO", dias: -(s.diasParaExpirar ?? 0) };
  if (s.status === "VIGENTE" && s.vencendo) return { tipo: "VENCENDO", dias: s.diasParaExpirar ?? 0 };
  return null;
}

/** "Expira em 12 dias (25/11/2026)", "Expira hoje (…)", "Expirou há 3 dias (…)" */
export function textoAviso(a: AvisoDoPlano, dataExpiracao: Date | string): string {
  const quando = `(${dataBR(dataExpiracao)})`;
  if (a.tipo === "EXPIRADO") return a.dias === 1 ? `Expirou ontem ${quando}` : `Expirou há ${a.dias} dias ${quando}`;
  if (a.dias === 0) return `Expira hoje ${quando}`;
  return a.dias === 1 ? `Expira amanhã ${quando}` : `Expira em ${a.dias} dias ${quando}`;
}

/** O que vai para o histórico do plano quando o aviso é registrado (uma vez por tipo e data) */
export const ACAO_AVISO: Record<TipoAviso, string> = { VENCENDO: "Aviso: plano perto de expirar", EXPIRADO: "Aviso: plano expirado" };
export function detalheAviso(tipo: TipoAviso, dataExpiracao: Date | string, dias: number): string {
  return tipo === "EXPIRADO" ? `O plano expirou em ${dataBR(dataExpiracao)}.` : dias === 0 ? `O plano expira hoje, ${dataBR(dataExpiracao)}.` : `O plano expira em ${dataBR(dataExpiracao)} (faltam ${dias} ${dias === 1 ? "dia" : "dias"}).`;
}

/* ───────── configuração da empresa ───────── */

export const configPmocSchema = z.object({
  diasAviso: z.number({ invalid_type_error: "Informe com quantos dias de antecedência avisar." }).int("Use um número inteiro de dias.")
    .min(DIAS_AVISO_MIN, `A antecedência vai de ${DIAS_AVISO_MIN} a ${DIAS_AVISO_MAX} dias.`).max(DIAS_AVISO_MAX, `A antecedência vai de ${DIAS_AVISO_MIN} a ${DIAS_AVISO_MAX} dias.`),
  /** PMOC PR C (C3): a antecedência do aviso de vencimento do laudo da qualidade do ar (sem o campo, fica como está) */
  diasAvisoLaudo: z.number({ invalid_type_error: "Informe com quantos dias de antecedência avisar do laudo." }).int("Use um número inteiro de dias.")
    .min(DIAS_AVISO_MIN, `A antecedência vai de ${DIAS_AVISO_MIN} a ${DIAS_AVISO_MAX} dias.`).max(DIAS_AVISO_MAX, `A antecedência vai de ${DIAS_AVISO_MIN} a ${DIAS_AVISO_MAX} dias.`).optional(),
  /** Vazio = volta ao texto padrão do sistema */
  textoPadrao: z.string().max(20_000, "O texto padrão vai até 20.000 caracteres.").optional().nullable().transform((v) => (v && v.trim() ? v.trim() : null)),
});
export type ConfigPmocInput = z.infer<typeof configPmocSchema>;
export interface ConfigPmoc { diasAviso: number; textoPadrao: string | null }
export const CONFIG_PMOC_PADRAO: ConfigPmoc = { diasAviso: DIAS_AVISO_VENCIMENTO, textoPadrao: null };

/* ───────── envio ao cliente ───────── */

export const CANAIS_ENVIO = ["WHATSAPP", "EMAIL", "LINK"] as const;
export type CanalEnvio = (typeof CANAIS_ENVIO)[number];
export const envioSchema = z.object({
  canal: z.enum(CANAIS_ENVIO, { errorMap: () => ({ message: "Canal de envio inválido." }) }),
  /** PMOC C4: com o mês ("AAAA-MM"), vai o RELATÓRIO MENSAL; sem, o documento do plano */
  mes: z.string().nullish(),
  /** Plano de vários locais: o documento (ou o relatório) só deste local, ao responsável por ele */
  local: z.string().trim().min(1).max(60).nullish(),
});

/** Por que o documento não pode ir ao cliente agora (null = pode) */
export function bloqueioEnvio(p: { status: string; ativo: boolean }): string | null {
  if (!p.ativo) return "PMOC inativo: reative antes de enviar ao cliente.";
  if (p.status !== "PUBLICADO") return "Publique o plano antes de enviar ao cliente.";
  return null;
}

/** Caminho público do documento (o prefixo /relatorio/ já é público no sistema) */
export const caminhoPublicoDocumento = (token: string) => `/relatorio/pmoc/${token}`;
/** PMOC C4: caminho público do relatório mensal ("AAAA-MM"), ao lado do documento */
export const caminhoPublicoRelatorio = (token: string, mes: string) => `/relatorio/pmoc/${token}/${mes}`;

/** O mesmo link, só com um dos locais do plano (lib/pmoc-local) */
export const comLocal = (caminho: string, local?: string | null) => (local ? `${caminho}?local=${encodeURIComponent(local)}` : caminho);
const planoComLocal = (nome: string, local?: string | null) => `${/pmoc/i.test(nome) ? nome : `PMOC ${nome}`}${local ? `, ${local}` : ""}`;

/** Texto da mensagem do WhatsApp (e do e-mail pelo programa do usuário) */
export function mensagemEnvio(d: { contato?: string | null; nomePmoc: string; empresa: string; url: string; vigencia: string; encerradaEm?: string | null; local?: string | null }): string {
  // PMOC B-1: o plano expirado segue podendo ir ao cliente, mas a mensagem diz, sem rodeio, que a vigência acabou
  const encerrada = d.encerradaEm ? `\n\nVIGÊNCIA ENCERRADA em ${d.encerradaEm}: este plano não está mais em vigor.` : "";
  return `${saudacao(d.contato)}\n\nSegue o documento do ${planoComLocal(d.nomePmoc, d.local)} (vigência: ${d.vigencia}):\n${d.url}${encerrada}\n\nAtenciosamente,\n${d.empresa}`;
}

/** PMOC C4: a mensagem do relatório mensal ("o relatório de novembro de 2026 do PMOC X") */
export function mensagemRelatorioMensal(d: { contato?: string | null; nomePmoc: string; empresa: string; url: string; mes: string; encerradaEm?: string | null; local?: string | null }): string {
  const encerrada = d.encerradaEm ? `\n\nVIGÊNCIA ENCERRADA em ${d.encerradaEm}: este plano não está mais em vigor.` : "";
  const plano = planoComLocal(d.nomePmoc, d.local);
  return `${saudacao(d.contato)}\n\nSegue o relatório de ${rotuloCompetencia(d.mes)} do ${plano}: as manutenções do mês, as ocorrências e as pendências.\n${d.url}${encerrada}\n\nAtenciosamente,\n${d.empresa}`;
}

/** O que vai para o histórico do plano a cada envio (o documento ou o relatório do mês) */
export function acaoEnvio(canal: CanalEnvio, mes?: string | null): string {
  if (!mes) return ACAO_ENVIO[canal];
  const r = `Relatório de ${rotuloCompetencia(mes)}`;
  return canal === "LINK" ? `Link do relatório de ${rotuloCompetencia(mes)} copiado` : `${r} enviado por ${canal === "WHATSAPP" ? "WhatsApp" : "e-mail"}`;
}

/** PMOC B-1: a data em que a vigência acabou, quando o plano publicado já expirou (null = ainda vale) */
export function vigenciaEncerradaEm(p: { status: string; dataInicio: Date | string; dataExpiracao: Date | string }, agora: Date = new Date()): string | null {
  return p.status === "PUBLICADO" && situacaoPmoc(p, agora).status === "EXPIRADO" ? dataBR(p.dataExpiracao) : null;
}

export const ACAO_ENVIO: Record<CanalEnvio, string> = { WHATSAPP: "Documento enviado por WhatsApp", EMAIL: "Documento enviado por e-mail", LINK: "Link do documento copiado" };
