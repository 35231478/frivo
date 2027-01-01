/**
 * A34 — OCORRÊNCIAS: as regras PURAS (servidor, telas, portal e testes).
 *
 * Uma ocorrência é um problema que alguém precisa tratar: equipamento parado, equipamento em atenção, reclamação do
 * cliente ou impedimento em campo. Mora na mesma tabela das não conformidades do PMOC (pmoc_ocorrencias), com `tipo`;
 * sem `tipo`, é a não conformidade de sempre (só no plano, fora daqui).
 *
 * O ciclo (a ETAPA, derivada do que está ligado à ocorrência):
 *   a orçar > orçamento enviado > aprovado ou recusado > corretiva agendada > resolvida; ou dispensada com motivo.
 * Resolve sozinha quando a corretiva conclui com o equipamento em Normal; uma visita depois, com o equipamento em
 * Normal, leva a "Resolvida? Confirmar". Voltou em até N dias (configurável) depois de resolvida = reincidente.
 *
 * O que varia por empresa (Configurações › Ocorrências, com padrão de fábrica): ligar/desligar, quem trata cada tipo,
 * o escalonamento, os avisos, os lembretes de cada etapa, a reincidência e a comissão por indicação do técnico.
 */
import { z } from "zod";
import { pode, type Acao, type Permissoes } from "@/lib/permissoes";

/* ───────── tipos ───────── */

export const TIPOS_OCORRENCIA = ["PARADO", "ATENCAO", "RECLAMACAO", "IMPEDIMENTO"] as const;
export type TipoOcorrencia = (typeof TIPOS_OCORRENCIA)[number];
export const ehTipoOcorrencia = (v: unknown): v is TipoOcorrencia => typeof v === "string" && (TIPOS_OCORRENCIA as readonly string[]).includes(v);

export const ROTULO_TIPO: Record<TipoOcorrencia, string> = {
  PARADO: "Equipamento parado",
  ATENCAO: "Equipamento em atenção",
  RECLAMACAO: "Reclamação do cliente",
  IMPEDIMENTO: "Impedimento em campo",
};

/**
 * O título da pendência na lista e na gaveta: o equipamento. Sem equipamento, o começo da descrição,
 * porque o tipo já vem no selo ao lado e repetir "Reclamação do cliente" duas vezes não diz nada.
 */
export function tituloDaOcorrencia(o: { tipo: TipoOcorrencia; descricao?: string | null; equipamento?: { nome: string } | null }, max = 70): string {
  if (o.equipamento?.nome) return o.equipamento.nome;
  const d = (o.descricao ?? "").trim().replace(/\s+/g, " ");
  if (!d) return ROTULO_TIPO[o.tipo];
  return d.length > max ? `${d.slice(0, max - 1).trimEnd()}…` : d;
}

/** Os tipos que vêm da situação do equipamento (a aba "Equipamentos parados e em atenção") */
export const TIPOS_DO_EQUIPAMENTO: readonly TipoOcorrencia[] = ["PARADO", "ATENCAO"];

/** As abas do painel: cada uma com os tipos que mostra */
export const ABAS_OCORRENCIAS = [
  { id: "equipamentos", rotulo: "Equipamentos parados e em atenção", tipos: ["PARADO", "ATENCAO"] },
  { id: "reclamacoes", rotulo: "Reclamações", tipos: ["RECLAMACAO"] },
  { id: "impedimentos", rotulo: "Impedimentos", tipos: ["IMPEDIMENTO"] },
] as const satisfies readonly { id: string; rotulo: string; tipos: readonly TipoOcorrencia[] }[];
export type AbaOcorrencias = (typeof ABAS_OCORRENCIAS)[number]["id"];

/** A aba do painel que mostra um tipo (registrar leva para ela, para a pendência nova aparecer) */
export function abaDoTipo(tipo: TipoOcorrencia): (typeof ABAS_OCORRENCIAS)[number] | null {
  return ABAS_OCORRENCIAS.find((a) => (a.tipos as readonly TipoOcorrencia[]).includes(tipo)) ?? null;
}

/** A situação do equipamento ao fim da visita (lib/relatorio-os/situacao) → o tipo da ocorrência; Normal = nenhum */
export function tipoDaSituacao(situacao: string | null | undefined): "PARADO" | "ATENCAO" | null {
  return situacao === "PARADO" ? "PARADO" : situacao === "COM_RESTRICAO" ? "ATENCAO" : null;
}

/** A gravidade com que nasce (o escritório muda depois) */
export const GRAVIDADE_DO_TIPO: Record<TipoOcorrencia, "ALTA" | "MEDIA"> = { PARADO: "ALTA", ATENCAO: "MEDIA", RECLAMACAO: "MEDIA", IMPEDIMENTO: "MEDIA" };

/* ───────── de onde veio ───────── */

export const ORIGENS_OCORRENCIA_A34 = ["SITUACAO", "IMPEDIMENTO", "PORTAL", "WHATSAPP", "ESCRITORIO", "TECNICO"] as const;
export type OrigemOcorrencia = (typeof ORIGENS_OCORRENCIA_A34)[number];
export const ROTULO_ORIGEM: Record<OrigemOcorrencia, string> = {
  SITUACAO: "Visita do técnico",
  IMPEDIMENTO: "Visita não concluída",
  PORTAL: "Portal do cliente",
  WHATSAPP: "Atendimento WhatsApp",
  ESCRITORIO: "Escritório",
  TECNICO: "Técnico",
};
export const rotuloOrigem = (o: string | null | undefined) => ROTULO_ORIGEM[o as OrigemOcorrencia] ?? "Escritório";

/* ───────── permissão por tipo (RBAC: Ocorrências › Tratar …) ───────── */

export const ACAO_DO_TIPO: Record<TipoOcorrencia, Acao> = {
  PARADO: "tratarParado", ATENCAO: "tratarAtencao", RECLAMACAO: "tratarReclamacao", IMPEDIMENTO: "tratarImpedimento",
};
export const MODULO_OCORRENCIAS = "ocorrencias";

/** Os tipos que esta pessoa trata (o administrador, todos) */
export const tiposQuePodeTratar = (permissoes: Permissoes | null | undefined, role?: string | null): TipoOcorrencia[] =>
  TIPOS_OCORRENCIA.filter((t) => pode(permissoes, MODULO_OCORRENCIAS, ACAO_DO_TIPO[t], role ?? undefined));

/* ───────── a etapa ───────── */

export const ETAPAS = ["A_ORCAR", "ORCAMENTO_ENVIADO", "APROVADO", "RECUSADO", "CORRETIVA", "CONFIRMAR", "RESOLVIDA", "DISPENSADA"] as const;
export type EtapaOcorrencia = (typeof ETAPAS)[number];
export const ehEtapa = (v: unknown): v is EtapaOcorrencia => typeof v === "string" && (ETAPAS as readonly string[]).includes(v);

export const ROTULO_ETAPA: Record<EtapaOcorrencia, string> = {
  A_ORCAR: "A orçar",
  ORCAMENTO_ENVIADO: "Orçamento enviado",
  APROVADO: "Aprovado",
  RECUSADO: "Recusado",
  CORRETIVA: "Corretiva agendada",
  CONFIRMAR: "Resolvida? Confirmar",
  RESOLVIDA: "Resolvida",
  DISPENSADA: "Dispensada",
};

/** O que o cliente lê no portal (sem o jargão interno) */
export const ROTULO_ETAPA_CLIENTE: Record<EtapaOcorrencia, string> = {
  A_ORCAR: "Em análise",
  ORCAMENTO_ENVIADO: "Orçamento enviado",
  APROVADO: "Aprovado, aguardando agendamento",
  RECUSADO: "Orçamento recusado",
  CORRETIVA: "Corretiva agendada",
  CONFIRMAR: "Em verificação",
  RESOLVIDA: "Resolvida",
  DISPENSADA: "Encerrada",
};

export const ETAPAS_ENCERRADAS: readonly EtapaOcorrencia[] = ["RESOLVIDA", "DISPENSADA"];
export const etapaAberta = (e: EtapaOcorrencia | string | null | undefined) => !ETAPAS_ENCERRADAS.includes(e as EtapaOcorrencia);

/** Orçamento que não conta (cancelado) ou ainda em rascunho: a ocorrência segue "A orçar" */
const ORCAMENTO_APROVADO = ["APROVADO", "CONVERTIDA"];
const OS_ENCERRADA = ["CONCLUIDA", "CANCELADA"];

export interface EntradaEtapa {
  situacao: string;
  dispensadaEm: Date | string | null;
  confirmarEm: Date | string | null;
  orcamento: { status: string } | null;
  /** A corretiva: a gerada da ocorrência ou a OS que nasceu do orçamento dela */
  corretiva: { status: string } | null;
}

/**
 * A etapa de agora, sempre do que está ligado (um jeito só: o painel, o portal, o contador e os lembretes):
 * dispensada > resolvida > "Resolvida? Confirmar" > corretiva em aberto > orçamento (recusado, aprovado, enviado) >
 * a orçar. A corretiva concluída sem resolver (o equipamento continua com problema) volta para "A orçar".
 */
export function etapaDa(o: EntradaEtapa): EtapaOcorrencia {
  if (o.dispensadaEm) return "DISPENSADA";
  if (o.situacao === "RESOLVIDA") return "RESOLVIDA";
  if (o.confirmarEm) return "CONFIRMAR";
  if (o.corretiva && !OS_ENCERRADA.includes(o.corretiva.status)) return "CORRETIVA";
  const corretivaConcluida = o.corretiva?.status === "CONCLUIDA";
  const s = o.orcamento?.status;
  if (!corretivaConcluida) {
    if (s === "REPROVADO") return "RECUSADO";
    if (s && ORCAMENTO_APROVADO.includes(s)) return "APROVADO";
    if (s === "ENVIADO") return "ORCAMENTO_ENVIADO";
  }
  return "A_ORCAR";
}

/** Pode gerar orçamento: sem orçamento que valha (nenhum, cancelado ou recusado) e ainda aberta */
export const podeGerarOrcamento = (etapa: EtapaOcorrencia, orcamento: { status: string } | null) =>
  etapaAberta(etapa) && etapa !== "CORRETIVA" && (!orcamento || ["CANCELADO", "REPROVADO"].includes(orcamento.status));

/** Pode agendar a corretiva: aberta e sem corretiva em andamento */
export const podeAgendarCorretiva = (etapa: EtapaOcorrencia) => etapaAberta(etapa) && etapa !== "CORRETIVA";

/* ───────── tempo ───────── */

const DIA_MS = 86_400_000;
const data = (d: Date | string) => (d instanceof Date ? d : new Date(d));

/** Dias inteiros entre duas datas (0 no mesmo dia) */
export const diasEntre = (de: Date | string, ate: Date | string) => Math.max(0, Math.floor((data(ate).getTime() - data(de).getTime()) / DIA_MS));

/** Reincidente: a anterior do mesmo equipamento foi resolvida há até `dias` dias */
export function ehReincidencia(resolvidaEm: Date | string | null | undefined, agora: Date, dias: number): boolean {
  if (!resolvidaEm || dias <= 0) return false;
  return agora.getTime() - data(resolvidaEm).getTime() <= dias * DIA_MS;
}

/* ───────── configuração da empresa ───────── */

export const ETAPAS_COM_LEMBRETE = ["A_ORCAR", "ORCAMENTO_ENVIADO", "APROVADO", "RECUSADO"] as const;
export type EtapaComLembrete = (typeof ETAPAS_COM_LEMBRETE)[number];
export const ROTULO_LEMBRETE: Record<EtapaComLembrete, string> = {
  A_ORCAR: "A orçar",
  ORCAMENTO_ENVIADO: "Orçamento enviado sem resposta",
  APROVADO: "Aprovado sem corretiva agendada",
  RECUSADO: "Recusado (voltar a oferecer)",
};

export interface ConfigOcorrencias {
  ligadas: boolean;
  reincidenciaDias: number;
  lembretes: Record<EtapaComLembrete, number>;
  comissaoIndicacao: boolean;
  /** O portal do cliente mostra "Equipamentos que precisam de atenção" */
  portalAtencao: boolean;
  /** O portal do cliente aceita "Registrar reclamação" */
  portalReclamacao: boolean;
}

export const CONFIG_OCORRENCIAS_PADRAO: ConfigOcorrencias = {
  ligadas: true,
  reincidenciaDias: 90,
  lembretes: { A_ORCAR: 2, ORCAMENTO_ENVIADO: 7, APROVADO: 3, RECUSADO: 30 },
  comissaoIndicacao: false,
  portalAtencao: true,
  portalReclamacao: true,
};

/** O lembrete desta etapa está devido? Um por etapa: depois de `dias` parada nela, se ainda não saiu (0 = sem lembrete) */
export function lembreteDevido(o: { etapa: string | null; etapaEm: Date | string | null; lembreteEm: Date | string | null }, c: ConfigOcorrencias, agora: Date): number | null {
  if (!o.etapaEm || !(ETAPAS_COM_LEMBRETE as readonly string[]).includes(o.etapa ?? "")) return null;
  const dias = c.lembretes[o.etapa as EtapaComLembrete];
  if (!dias || dias <= 0) return null;
  if (o.lembreteEm && data(o.lembreteEm).getTime() >= data(o.etapaEm).getTime()) return null;
  const parada = diasEntre(o.etapaEm, agora);
  return parada >= dias ? parada : null;
}

/* ───────── quem trata ───────── */

export const RESPONSAVEIS = ["PAPEL", "PESSOA", "RESPONSAVEL_CLIENTE"] as const;
export type TipoResponsavel = (typeof RESPONSAVEIS)[number];
export const PAPEIS = ["ENCARREGADO", "GESTOR", "ADMINISTRADOR"] as const;
export type Papel = (typeof PAPEIS)[number];

export const ROTULO_PAPEL: Record<Papel, string> = { ENCARREGADO: "Líder da equipe", GESTOR: "Gestor", ADMINISTRADOR: "Administrador" };
export const DICA_PAPEL: Record<Papel, string> = {
  ENCARREGADO: "O da equipe do técnico que atendeu",
  GESTOR: "Quem tem a permissão de tratar este tipo no escritório",
  ADMINISTRADOR: "Os administradores da empresa",
};
export const ROTULO_RESPONSAVEL: Record<TipoResponsavel, string> = { PAPEL: "Papel", PESSOA: "Pessoa", RESPONSAVEL_CLIENTE: "Responsável do cliente" };
export const DICA_RESPONSAVEL_CLIENTE = "O responsável técnico do cadastro do cliente";

export interface RegraQuemTrata {
  tipo: TipoOcorrencia;
  responsavel: TipoResponsavel;
  papel: Papel | null;
  usuarioId: string | null;
  escalonaPapel: Papel | null;
  escalonaDias: number | null;
  avisoSino: boolean;
  avisoPush: boolean;
  avisoResumo: boolean;
  /** A etapa "A orçar" com outro responsável (vazio = o mesmo) */
  orcamentoResponsavel: "PAPEL" | "PESSOA" | null;
  orcamentoPapel: Papel | null;
  orcamentoUsuarioId: string | null;
}

const regra = (tipo: TipoOcorrencia, papel: Papel, escalona: { papel: Papel; dias: number } | null): RegraQuemTrata => ({
  tipo, responsavel: "PAPEL", papel, usuarioId: null, escalonaPapel: escalona?.papel ?? null, escalonaDias: escalona?.dias ?? null,
  avisoSino: true, avisoPush: true, avisoResumo: false, orcamentoResponsavel: null, orcamentoPapel: null, orcamentoUsuarioId: null,
});

/** O padrão de fábrica: Parado, Atenção e Impedimento para o Encarregado, escalonando para o Gestor em 7 dias; Reclamação para o Gestor */
export const REGRA_PADRAO: Record<TipoOcorrencia, RegraQuemTrata> = {
  PARADO: regra("PARADO", "ENCARREGADO", { papel: "GESTOR", dias: 7 }),
  ATENCAO: regra("ATENCAO", "ENCARREGADO", { papel: "GESTOR", dias: 7 }),
  IMPEDIMENTO: regra("IMPEDIMENTO", "ENCARREGADO", { papel: "GESTOR", dias: 7 }),
  RECLAMACAO: regra("RECLAMACAO", "GESTOR", null),
};

const ehPapel = (v: unknown): v is Papel => typeof v === "string" && (PAPEIS as readonly string[]).includes(v);

/** A regra que vale para o tipo: a gravada (lida sem confiar) ou o padrão de fábrica */
export function regraDoTipo(linhas: readonly Partial<Record<keyof RegraQuemTrata, unknown>>[], tipo: TipoOcorrencia): RegraQuemTrata {
  const l = linhas.find((x) => x.tipo === tipo);
  if (!l) return REGRA_PADRAO[tipo];
  const responsavel = (RESPONSAVEIS as readonly string[]).includes(String(l.responsavel)) ? (l.responsavel as TipoResponsavel) : "PAPEL";
  const orc = l.orcamentoResponsavel === "PAPEL" || l.orcamentoResponsavel === "PESSOA" ? l.orcamentoResponsavel : null;
  const dias = Number(l.escalonaDias);
  return {
    tipo, responsavel,
    papel: ehPapel(l.papel) ? l.papel : responsavel === "PAPEL" ? REGRA_PADRAO[tipo].papel : null,
    usuarioId: typeof l.usuarioId === "string" && l.usuarioId ? l.usuarioId : null,
    escalonaPapel: ehPapel(l.escalonaPapel) ? l.escalonaPapel : null,
    escalonaDias: ehPapel(l.escalonaPapel) && Number.isInteger(dias) && dias > 0 ? dias : null,
    avisoSino: l.avisoSino !== false, avisoPush: l.avisoPush !== false, avisoResumo: l.avisoResumo === true,
    orcamentoResponsavel: orc,
    orcamentoPapel: orc === "PAPEL" && ehPapel(l.orcamentoPapel) ? l.orcamentoPapel : null,
    orcamentoUsuarioId: orc === "PESSOA" && typeof l.orcamentoUsuarioId === "string" && l.orcamentoUsuarioId ? l.orcamentoUsuarioId : null,
  };
}

/** Escalonar agora: a regra escalona, passaram os dias desde a abertura e ainda não escalonou */
export function escalonamentoDevido(o: { criadoEm: Date | string; escalonadaEm: Date | string | null }, r: RegraQuemTrata, agora: Date): boolean {
  if (o.escalonadaEm || !r.escalonaPapel || !r.escalonaDias) return false;
  return diasEntre(o.criadoEm, agora) >= r.escalonaDias;
}

/** Na etapa "A orçar", a regra pede outro responsável? */
export const orcamentoComOutroResponsavel = (r: RegraQuemTrata, etapa: EtapaOcorrencia | string | null) =>
  etapa === "A_ORCAR" && !!r.orcamentoResponsavel && (r.orcamentoResponsavel === "PAPEL" ? !!r.orcamentoPapel : !!r.orcamentoUsuarioId);

/* ───────── validação (Configurações › Ocorrências) ───────── */

const papelSchema = z.enum(PAPEIS, { message: "Papel inválido. Escolha outro." });
const dias = (max: number, msg: string) => z.coerce.number({ message: msg }).int(msg).min(0, msg).max(max, msg);

export const regraSchema = z.object({
  tipo: z.enum(TIPOS_OCORRENCIA, { message: "Tipo inválido. Escolha outro." }),
  responsavel: z.enum(RESPONSAVEIS, { message: "Responsável inválido. Escolha outro." }),
  papel: papelSchema.nullable().optional(),
  usuarioId: z.string().trim().min(1).nullable().optional(),
  escalonaPapel: papelSchema.nullable().optional(),
  escalonaDias: z.coerce.number().int("Dias para escalonar inválidos. Confira o campo.").min(1, "Escalone depois de pelo menos 1 dia.").max(365, "Escalone em até 365 dias.").nullable().optional(),
  avisoSino: z.boolean(),
  avisoPush: z.boolean(),
  avisoResumo: z.boolean(),
  orcamentoResponsavel: z.enum(["PAPEL", "PESSOA"]).nullable().optional(),
  orcamentoPapel: papelSchema.nullable().optional(),
  orcamentoUsuarioId: z.string().trim().min(1).nullable().optional(),
}).superRefine((r, ctx) => {
  if (r.responsavel === "PAPEL" && !r.papel) ctx.addIssue({ code: "custom", path: ["papel"], message: `${ROTULO_TIPO[r.tipo]}: escolha o papel.` });
  if (r.responsavel === "PESSOA" && !r.usuarioId) ctx.addIssue({ code: "custom", path: ["usuarioId"], message: `${ROTULO_TIPO[r.tipo]}: escolha a pessoa.` });
  if (r.escalonaPapel && !r.escalonaDias) ctx.addIssue({ code: "custom", path: ["escalonaDias"], message: `${ROTULO_TIPO[r.tipo]}: em quantos dias escalona?` });
  if (r.orcamentoResponsavel === "PAPEL" && !r.orcamentoPapel) ctx.addIssue({ code: "custom", path: ["orcamentoPapel"], message: `${ROTULO_TIPO[r.tipo]}: escolha o papel da etapa de orçamento.` });
  if (r.orcamentoResponsavel === "PESSOA" && !r.orcamentoUsuarioId) ctx.addIssue({ code: "custom", path: ["orcamentoUsuarioId"], message: `${ROTULO_TIPO[r.tipo]}: escolha a pessoa da etapa de orçamento.` });
});

export const configOcorrenciasSchema = z.object({
  ligadas: z.boolean(),
  reincidenciaDias: dias(730, "Reincidência: de 0 a 730 dias."),
  lembretes: z.object({
    A_ORCAR: dias(365, "Lembrete: de 0 a 365 dias."),
    ORCAMENTO_ENVIADO: dias(365, "Lembrete: de 0 a 365 dias."),
    APROVADO: dias(365, "Lembrete: de 0 a 365 dias."),
    RECUSADO: dias(365, "Lembrete: de 0 a 365 dias."),
  }),
  comissaoIndicacao: z.boolean(),
  portalAtencao: z.boolean(),
  portalReclamacao: z.boolean(),
  regras: z.array(regraSchema).max(TIPOS_OCORRENCIA.length),
});
export type EntradaConfigOcorrencias = z.infer<typeof configOcorrenciasSchema>;

/* ───────── histórico ───────── */

export const EVENTOS_OCORRENCIA = [
  "ABERTA", "VISITA", "ORCAMENTO", "CORRETIVA", "CORRETIVA_CONCLUIDA", "CONFIRMAR", "RESOLVIDA", "NAO_RESOLVIDA", "DISPENSADA", "REABERTA", "ESCALONADA", "LEMBRETE", "ETAPA",
  // OP M5 (18/12): a descrição ou o equipamento corrigidos pelo escritório
  "EDITADA",
] as const;
export type EventoOcorrencia = (typeof EVENTOS_OCORRENCIA)[number];
export const ROTULO_EVENTO: Record<EventoOcorrencia, string> = {
  ABERTA: "Aberta",
  VISITA: "Nova visita",
  ORCAMENTO: "Orçamento gerado",
  CORRETIVA: "Corretiva agendada",
  CORRETIVA_CONCLUIDA: "Corretiva concluída",
  CONFIRMAR: "Resolvida? Confirmar",
  RESOLVIDA: "Resolvida",
  NAO_RESOLVIDA: "Ainda não resolvida",
  DISPENSADA: "Dispensada",
  REABERTA: "Reaberta",
  ESCALONADA: "Escalonada",
  LEMBRETE: "Lembrete",
  ETAPA: "Mudou de etapa",
  EDITADA: "Editada",
};

/* ───────── textos ───────── */

const SITUACAO_TEXTO: Record<string, string> = { FUNCIONANDO: "Normal", COM_RESTRICAO: "Atenção", PARADO: "Parado" };
export const rotuloSituacao = (s: string | null | undefined) => (s ? SITUACAO_TEXTO[s] ?? null : null);

/** A descrição com que a ocorrência da visita nasce: o que o técnico escreveu (necessidade ou observação) ou a situação */
export function descricaoDaVisita(e: { situacao: string; necessidade?: string | null; observacao?: string | null; osNumero: string }): string {
  const texto = [e.necessidade, e.observacao].map((x) => x?.trim()).filter(Boolean).join(". ");
  const base = `Equipamento em ${rotuloSituacao(e.situacao) ?? "atenção"} na visita da ${e.osNumero}`;
  return (texto ? `${texto} (${base.charAt(0).toLowerCase()}${base.slice(1)})` : `${base}.`).slice(0, 2000);
}

/** O texto do histórico de uma visita que voltou a achar o problema */
export function textoDaVisita(e: { situacao: string; osNumero: string; necessidade?: string | null; observacao?: string | null }): string {
  const t = [e.necessidade, e.observacao].map((x) => x?.trim()).filter(Boolean).join(". ");
  return `${e.osNumero}: equipamento em ${rotuloSituacao(e.situacao) ?? "atenção"}${t ? `. ${t}` : ""}`.slice(0, 2000);
}

/** O que precisa dizer o motivo da dispensa (curto demais não vale) */
export const dispensaSchema = z.string().trim().min(5, "Diga o motivo da dispensa (pelo menos 5 letras).").max(1000, "Motivo com no máximo 1.000 caracteres.");

/** A reclamação registrada (portal, WhatsApp, escritório, técnico) */
export const reclamacaoSchema = z.object({
  descricao: z.string().trim().min(5, "Conte o problema (pelo menos 5 letras).").max(2000, "No máximo 2.000 caracteres."),
  equipamentoId: z.string().trim().min(1).nullable().optional(),
  unidadeId: z.string().trim().min(1).nullable().optional(),
});

/** A reclamação do portal: também o serviço concluído de que o cliente reclama */
export const reclamacaoDoPortalSchema = reclamacaoSchema.extend({ ordemServicoId: z.string().trim().min(1).nullable().optional() });

/** A ocorrência aberta à mão no escritório: qualquer tipo */
export const novaOcorrenciaSchema = reclamacaoSchema.extend({
  tipo: z.enum(TIPOS_OCORRENCIA, { message: "Tipo inválido. Escolha outro." }),
  clienteId: z.string().trim().min(1, "Escolha o cliente."),
  gravidade: z.enum(["BAIXA", "MEDIA", "ALTA", "CRITICA"]).optional(),
});

/** Juntar as ocorrências do mesmo local (o orçamento em lote): cliente e local; sem local, por cliente */
export function agruparPorLocal<T extends { clienteId: string | null; unidadeId: string | null }>(itens: readonly T[]): T[][] {
  const grupos = new Map<string, T[]>();
  for (const i of itens) {
    const chave = `${i.clienteId ?? ""}:${i.unidadeId ?? ""}`;
    grupos.set(chave, [...(grupos.get(chave) ?? []), i]);
  }
  return [...grupos.values()];
}

/** A linha do resumo diário: "Equipamento parado · Split 12k (Sala 2) · A orçar há 3 dias" */
export function linhaDoResumo(o: { tipo: TipoOcorrencia; titulo: string; etapa: EtapaOcorrencia; diasNaEtapa: number }): string {
  const dias = o.diasNaEtapa === 0 ? "desde hoje" : `há ${o.diasNaEtapa} ${o.diasNaEtapa === 1 ? "dia" : "dias"}`;
  return `${ROTULO_TIPO[o.tipo]} · ${o.titulo} · ${ROTULO_ETAPA[o.etapa]} ${dias}`;
}
