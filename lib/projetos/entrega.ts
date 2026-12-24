/**
 * PROJETOS / OBRAS (O-5, PR C) — a ENTREGA DA OBRA. Regras PURAS (sem banco, sem React): a garantia da obra (a conta dos
 * meses), as pendências da obra (punch list) e a trava da entrega, a situação do start-up de cada equipamento (tirada das
 * atividades das OS da obra, com o checklist que a configuração de checklists já dá), as linhas da planilha do contrato
 * que viram equipamentos sugeridos, a validação do cadastro em lote e o termo de entrega (o token, o link, a mensagem).
 * O banco está em lib/projetos/entrega-server.ts.
 */
import { z } from "zod";
import { dataBR, hojeISO } from "@/lib/projetos/regras";
import { assinaturaPngAceita } from "@/lib/assinatura-png";

import { saudacao } from "@/lib/mensagens/saudacao";
/* ───────── a garantia da obra ───────── */

export const GARANTIA_MAX_MESES = 240;
export const MSG_GARANTIA = `A garantia vai de 1 a ${GARANTIA_MAX_MESES} meses.`;

/**
 * Soma meses a um dia civil "AAAA-MM-DD". O dia que não existe no mês de chegada fica no último dia dele
 * (31/01 + 1 mês = 28/02 ou 29/02; 29/02 + 12 meses = 28/02).
 */
export function somarMeses(iso: string, meses: number): string {
  const [a, m, d] = iso.slice(0, 10).split("-").map(Number);
  const total = (m - 1) + meses;
  const ano = a + Math.floor(total / 12);
  const mes = ((total % 12) + 12) % 12;
  const ultimo = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();
  return new Date(Date.UTC(ano, mes, Math.min(d, ultimo))).toISOString().slice(0, 10);
}

/** A garantia da obra: do dia da entrega até a entrega + os meses. Sem entrega ou sem meses: nenhuma. */
export function garantiaDaObra(dataEntrega: string | null | undefined, meses: number | null | undefined): { inicio: string; ate: string } | null {
  if (!dataEntrega || !meses || meses < 1) return null;
  return { inicio: dataEntrega.slice(0, 10), ate: somarMeses(dataEntrega, meses) };
}

/**
 * O equipamento recebe a garantia da obra só quando não tem garantia nenhuma cadastrada (nem início, nem fim): a
 * garantia do fabricante já preenchida nunca é sobrescrita.
 */
export const recebeGarantiaDaObra = (e: { garantiaInicio: unknown; garantiaAte: unknown }) => !e.garantiaInicio && !e.garantiaAte;

export const textoGarantiaMeses = (m: number | null | undefined) => (m ? `${m} ${m === 1 ? "mês" : "meses"}` : "Sem garantia da obra");

const mesesOpcional = z.union([z.literal(""), z.null(), z.undefined(), z.coerce.number({ invalid_type_error: MSG_GARANTIA }).int(MSG_GARANTIA).min(1, MSG_GARANTIA).max(GARANTIA_MAX_MESES, MSG_GARANTIA)])
  .transform((v) => (v === "" || v === undefined || v === null ? null : v));
export const garantiaSchema = z.object({ garantiaMeses: mesesOpcional });

/* ───────── as pendências da obra (punch list) ───────── */

export const SITUACOES_PENDENCIA = ["ABERTA", "RESOLVIDA", "JUSTIFICADA"] as const;
export type SituacaoPendencia = (typeof SITUACOES_PENDENCIA)[number];
export const LABEL_SITUACAO_PENDENCIA: Record<SituacaoPendencia, string> = { ABERTA: "Aberta", RESOLVIDA: "Resolvida", JUSTIFICADA: "Justificada" };
export const labelSituacaoPendencia = (s: string) => LABEL_SITUACAO_PENDENCIA[s as SituacaoPendencia] ?? s;

export const MSG_DESCRICAO_PENDENCIA = "Descreva a pendência.";
export const MSG_JUSTIFICATIVA = "Informe a justificativa.";
export const MSG_PRAZO_PENDENCIA = "Data inválida. Confira o dia, o mês e o ano.";

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const diaValido = (s: string) => ISO.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

export const pendenciaSchema = z.object({
  descricao: z.string({ required_error: MSG_DESCRICAO_PENDENCIA }).trim().min(1, MSG_DESCRICAO_PENDENCIA).max(1000, "Até 1000 caracteres."),
  responsavelId: z.string().trim().optional().nullable().transform((v) => v || null),
  prazo: z.string().trim().optional().nullable().transform((v) => v || null).refine((v) => v === null || diaValido(v), MSG_PRAZO_PENDENCIA),
});
export type PendenciaInput = z.infer<typeof pendenciaSchema>;

export const ACOES_PENDENCIA = ["RESOLVER", "JUSTIFICAR", "REABRIR"] as const;
export type AcaoPendencia = (typeof ACOES_PENDENCIA)[number];
export const acaoPendenciaSchema = z.object({
  acao: z.enum(ACOES_PENDENCIA, { errorMap: () => ({ message: "Ação inválida. Atualize a página e tente de novo." }) }),
  justificativa: z.string().trim().max(1000, "Até 1000 caracteres.").optional().nullable().transform((v) => v || null),
}).superRefine((d, ctx) => {
  if (d.acao === "JUSTIFICAR" && !d.justificativa) ctx.addIssue({ code: "custom", path: ["justificativa"], message: MSG_JUSTIFICATIVA });
});

/** A situação para onde cada ação leva (e de onde ela sai) */
export const DESTINO_ACAO: Record<AcaoPendencia, { de: readonly SituacaoPendencia[]; para: SituacaoPendencia }> = {
  RESOLVER: { de: ["ABERTA"], para: "RESOLVIDA" },
  JUSTIFICAR: { de: ["ABERTA"], para: "JUSTIFICADA" },
  REABRIR: { de: ["RESOLVIDA", "JUSTIFICADA"], para: "ABERTA" },
};

/** Vencida: o prazo passou e ela ainda está aberta */
export const pendenciaVencida = (p: { situacao: string; prazo: string | null }, hoje: string = hojeISO()) =>
  p.situacao === "ABERTA" && !!p.prazo && p.prazo < hoje;

export const contarAbertas = (l: readonly { situacao: string }[]) => l.filter((p) => p.situacao === "ABERTA").length;

/** A recusa da entrega com pendências abertas (o botão do cabeçalho, o termo e o anexo mostram a mesma frase) */
export const MSG_PENDENCIAS_ABERTAS = (n: number) => (n === 1 ? "Resolva ou justifique a pendência aberta." : `Resolva ou justifique as ${n} pendências abertas.`);

/** A trava da entrega: nenhuma pendência aberta (resolvidas e justificadas não travam). Devolve a recusa ou null. */
export function travaDaEntrega(pendencias: readonly { situacao: string }[]): string | null {
  const n = contarAbertas(pendencias);
  return n > 0 ? MSG_PENDENCIAS_ABERTAS(n) : null;
}

/** O texto da trilha de cada mudança da pendência */
export function textoTrilhaPendencia(acao: "CRIOU" | "EDITOU" | AcaoPendencia, descricao: string, extra?: string | null): string {
  const curta = descricao.length > 120 ? `${descricao.slice(0, 117)}...` : descricao;
  switch (acao) {
    case "CRIOU": return `Pendência aberta: ${curta}${extra ? ` (${extra})` : ""}`;
    case "EDITOU": return `Pendência editada: ${curta}${extra ? ` (${extra})` : ""}`;
    case "RESOLVER": return `Pendência resolvida: ${curta}`;
    case "JUSTIFICAR": return `Pendência justificada: ${curta} — Justificativa: ${extra ?? ""}`;
    case "REABRIR": return `Pendência reaberta: ${curta}`;
  }
}

/* ───────── o start-up de cada equipamento ───────── */

/** Uma passagem do equipamento por uma atividade das OS da obra */
export interface RegistroStartup {
  osNumero: string;
  osStatus: string;
  atividadeStatus: string;
  /** O técnico marcou o equipamento como atendido (com o checklist do tipo respondido) */
  feito: boolean;
  /** Quando a atividade foi concluída (instante ISO) */
  concluidaEm: string | null;
  /** A ordem no tempo (a conclusão, o dia agendado ou a criação da atividade), instante ISO */
  referencia: string;
}
export type EstadoStartup = "SEM" | "ANDAMENTO" | "CONCLUIDO";
export interface Startup { estado: EstadoStartup; texto: string; osNumero: string | null; data: string | null }

const cancelada = (r: RegistroStartup) => r.osStatus === "CANCELADA" || r.atividadeStatus === "CANCELADA";
const concluida = (r: RegistroStartup) => r.atividadeStatus === "CONCLUIDA" || r.osStatus === "CONCLUIDA";

/**
 * O último resultado do start-up do equipamento nas OS da obra:
 *  - a atividade (ou a OS) cancelada não conta; a concluída sem o equipamento atendido também não (ele só estava na lista);
 *  - vale a passagem mais recente: concluída com o equipamento atendido = "Concluído em dd/mm/aaaa (OS-N)"; aberta = "Em
 *    andamento"; nenhuma = "Sem start-up".
 * O checklist é o que a configuração de checklists dá ao tipo do equipamento e ao tipo de OS (nada fixo aqui).
 */
export function statusStartup(registros: readonly RegistroStartup[], diaDe: (iso: string) => string = (iso) => iso.slice(0, 10)): Startup {
  const validos = registros.filter((r) => !cancelada(r) && !(concluida(r) && !r.feito));
  if (!validos.length) return { estado: "SEM", texto: "Sem start-up", osNumero: null, data: null };
  const ultimo = [...validos].sort((a, b) => (a.referencia < b.referencia ? 1 : a.referencia > b.referencia ? -1 : 0))[0];
  if (concluida(ultimo) && ultimo.feito) {
    const data = diaDe(ultimo.concluidaEm ?? ultimo.referencia);
    return { estado: "CONCLUIDO", texto: `Concluído em ${dataBR(data)} (${ultimo.osNumero})`, osNumero: ultimo.osNumero, data };
  }
  return { estado: "ANDAMENTO", texto: "Em andamento", osNumero: ultimo.osNumero, data: null };
}

export const MSG_TIPO_OS_STARTUP = "Escolha o tipo de OS.";
export const MSG_EQUIPAMENTOS_STARTUP = "Escolha os equipamentos.";
export const startupSchema = z.object({
  tipoOsId: z.string({ required_error: MSG_TIPO_OS_STARTUP }).trim().min(1, MSG_TIPO_OS_STARTUP),
  tecnicoId: z.string().trim().optional().nullable().transform((v) => v || null),
  dataAgendada: z.string().trim().optional().nullable().transform((v) => v || null).refine((v) => v === null || diaValido(v), "Data inválida. Confira o dia, o mês e o ano."),
  equipamentoIds: z.array(z.string().min(1)).max(200, "Até 200 equipamentos por OS.").default([]),
  /** D-63: o formulário de cada tipo de equipamento ("f:<id>" da empresa ou "b:<modelo>" da biblioteca) */
  formularios: z.record(z.string().min(1).max(60), z.string().min(3).max(120)).default({}),
});

/* ───────── as linhas do contrato viram equipamentos sugeridos ───────── */

export const MAX_LINHAS_LOTE = 200;

export interface LinhaContrato { id: string; descricao: string; unidade: string | null; quantidade: number }
export interface LinhaEquipamento {
  /** A linha do contrato de onde veio (só para a tela mostrar a descrição) */
  itemId: string | null;
  descricaoItem: string | null;
  tipoEquipamentoId: string;
  marca: string; modelo: string; capacidade: string; numeroSerie: string; patrimonio: string; setor: string; localizacao: string;
}
export const linhaVazia = (extra: Partial<LinhaEquipamento> = {}): LinhaEquipamento => ({
  itemId: null, descricaoItem: null, tipoEquipamentoId: "", marca: "", modelo: "", capacidade: "", numeroSerie: "", patrimonio: "", setor: "", localizacao: "", ...extra,
});

/** Quantos equipamentos a linha do contrato vira: a quantidade inteira (2,5 → 2; menos de 1 → nenhum) */
export const equipamentosDaLinha = (quantidade: number) => (Number.isFinite(quantidade) && quantidade >= 1 ? Math.floor(quantidade) : 0);

/**
 * A linha do contrato escolhida vira tantas linhas de equipamento quanto a quantidade (inteira), cada uma com a descrição
 * da linha à vista: a pessoa preenche marca e modelo uma vez e repete para as de baixo. Respeita o limite do lote.
 */
export function expandirLinhaContrato(item: LinhaContrato, jaNaGrade = 0): LinhaEquipamento[] {
  const n = Math.min(equipamentosDaLinha(item.quantidade), Math.max(0, MAX_LINHAS_LOTE - jaNaGrade));
  return Array.from({ length: n }, () => linhaVazia({ itemId: item.id, descricaoItem: item.descricao }));
}

/**
 * "Repetir para as linhas abaixo": o tipo, a marca, o modelo e a capacidade da linha vão para as de baixo (série e TAG
 * não). Só para as do mesmo item do contrato: a evaporadora não repete na condensadora.
 */
export function repetirAbaixo(linhas: readonly LinhaEquipamento[], i: number): LinhaEquipamento[] {
  const o = linhas[i];
  if (!o) return [...linhas];
  return linhas.map((l, j) => (j > i && l.descricaoItem === o.descricaoItem ? { ...l, tipoEquipamentoId: o.tipoEquipamentoId, marca: o.marca, modelo: o.modelo, capacidade: o.capacidade } : l));
}

/* ───────── o cadastro em lote ───────── */

export const MSG_TIPO_EQUIPAMENTO = "Escolha o tipo.";
// As mesmas regras do cadastro de equipamento (lib/validations › equipamentoSchema): marca e modelo obrigatórios
export const MSG_MARCA = "Marca é obrigatória";
export const MSG_MODELO = "Modelo é obrigatório";
export const MSG_SEM_LOCAL = "Defina o local da obra.";
export const MSG_LOTE_VAZIO = "Nada para cadastrar.";

const texto = (max: number) => z.union([z.string(), z.null(), z.undefined()]).transform((v) => (v ?? "").trim().slice(0, max));
export const linhaLoteSchema = z.object({
  itemId: z.union([z.string(), z.null(), z.undefined()]).transform((v) => v || null),
  tipoEquipamentoId: z.union([z.string(), z.null(), z.undefined()]).transform((v) => (v ?? "").trim()).refine((v) => !!v, MSG_TIPO_EQUIPAMENTO),
  marca: texto(120).refine((v) => !!v, MSG_MARCA),
  modelo: texto(120).refine((v) => !!v, MSG_MODELO),
  capacidade: texto(60), numeroSerie: texto(80), patrimonio: texto(80), setor: texto(120), localizacao: texto(120),
});
export type LinhaLote = z.infer<typeof linhaLoteSchema>;

export const loteSchema = z.object({
  /** Os equipamentos já cadastrados em campo (nas OS da obra) que passam a ser da obra */
  vincular: z.array(z.string().min(1)).max(MAX_LINHAS_LOTE).default([]),
  linhas: z.array(z.unknown()).max(MAX_LINHAS_LOTE, `Até ${MAX_LINHAS_LOTE} equipamentos de uma vez.`).default([]),
});

/** Valida cada linha com as regras do cadastro; o erro vai para o campo da linha (`linha:<i>.marca`) */
export function validarLinhas(linhas: readonly unknown[]): { ok: LinhaLote[]; campos: Record<string, string> } {
  const ok: LinhaLote[] = [];
  const campos: Record<string, string> = {};
  linhas.forEach((l, i) => {
    const r = linhaLoteSchema.safeParse(l ?? {});
    if (r.success) ok.push(r.data);
    else for (const is of r.error.issues) { const k = `linha:${i}.${is.path.join(".")}`; if (!campos[k]) campos[k] = is.message; }
  });
  return { ok, campos };
}
export const MSG_LINHAS_COM_ERRO = (n: number) => (n === 1 ? "Corrija a linha marcada." : `Corrija as ${n} linhas marcadas.`);

/* ───────── o termo de entrega ───────── */

/** O token do link do termo: 24 bytes aleatórios em base64url (32 caracteres) */
export const TOKEN_TERMO = /^[A-Za-z0-9_-]{32}$/;
export const tokenTermoValido = (t: unknown): t is string => typeof t === "string" && TOKEN_TERMO.test(t);
export const caminhoPublicoTermo = (token: string) => `/obra/termo/${token}`;

export const SITUACOES_TERMO = ["PENDENTE", "ASSINADO"] as const;
export type SituacaoTermo = (typeof SITUACOES_TERMO)[number];

export const MSG_TERMO_INDISPONIVEL = "Este termo não está disponível para assinatura.";
export const MSG_TERMO_EM_REVISAO = "O termo está em revisão pela empresa.";
export const MSG_TERMO_JA_ASSINADO = "O termo de entrega já foi assinado.";
export const MSG_NOME_TERMO = "Informe o seu nome.";
export const MSG_ASSINATURA_TERMO = "Assine no quadro.";
export const MSG_NOME_SIGNATARIO = "Informe quem assinou o termo.";

/** A assinatura do cliente no link: nome, documento opcional e a assinatura no quadro (obrigatória) */
export const assinaturaTermoSchema = z.object({
  nome: z.string({ required_error: MSG_NOME_TERMO }).trim().min(3, MSG_NOME_TERMO).max(120, "Até 120 caracteres."),
  documento: z.union([z.string(), z.null(), z.undefined()]).transform((v) => (v ?? "").trim().slice(0, 30) || null),
  assinaturaUrl: z.union([z.string(), z.null(), z.undefined()])
    // SEG-24: o PNG do quadro conferido pelos bytes, até 300 KB (antes: qualquer "data:image/", cortado no meio)
    .transform((v) => (assinaturaPngAceita(v) ? v : null))
    .refine((v) => v !== null, MSG_ASSINATURA_TERMO),
});

export const CANAIS_TERMO = ["WHATSAPP", "EMAIL", "LINK"] as const;
export type CanalTermo = (typeof CANAIS_TERMO)[number];
export const LABEL_CANAL_TERMO: Record<CanalTermo, string> = { WHATSAPP: "por WhatsApp", EMAIL: "por e-mail", LINK: "pelo link copiado" };
export const envioTermoSchema = z.object({
  canal: z.enum(CANAIS_TERMO, { errorMap: () => ({ message: "Canal de envio inválido. Atualize a página e tente de novo." }) }),
  garantiaMeses: mesesOpcional.optional(),
});
export const entregarSchema = z.object({ garantiaMeses: mesesOpcional.optional() });

/** A garantia da obra no termo (a página do link e o PDF) */
export function textoGarantiaDoTermo(g: { meses: number; ate: string; prevista: boolean } | null): string {
  if (!g) return "Sem garantia da obra. Valem as garantias dos fabricantes.";
  return `${textoGarantiaMeses(g.meses)} contados da entrega, até ${dataBR(g.ate)}${g.prevista ? " (se assinado hoje)" : ""}.`;
}

/** A situação do termo na aba Entrega */
export function textoSituacaoTermo(t: { situacao: string; nome: string | null; assinadoEm: string | null; enviadoEm: string | null; documentoId: string | null } | null): string {
  if (t?.situacao === "ASSINADO") return `Assinado por ${t.nome ?? "—"} em ${dataBR(t.assinadoEm)}${t.documentoId ? " (documento anexado)" : ""}.`;
  if (t?.enviadoEm) return `Enviado em ${dataBR(t.enviadoEm)}, aguardando a assinatura do cliente.`;
  return "Termo ainda não enviado.";
}

/** O aviso do cadastro em lote */
export const textoCadastroLote = (n: number) => `${n} ${n === 1 ? "equipamento" : "equipamentos"} na ficha do cliente.`;

export function mensagemTermo(d: { obra: string; url: string; empresa: string }): string {
  return `${saudacao()}\n\nSegue o termo de entrega da obra ${d.obra}, com os equipamentos instalados e a garantia, para conferência e assinatura:\n${d.url}\n\nAtenciosamente,\n${d.empresa}`;
}
