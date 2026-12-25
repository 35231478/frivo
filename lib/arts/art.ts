/**
 * ARTs (anotações de 01/12, parte D) — as regras puras (tela, servidor e testes).
 *
 *  - O cadastro é ÚNICO: número, RT, registro, tipo (individual/múltipla), início, término, valor, arquivo e os itens
 *    (locais/contratos cobertos). Contrato (pelo item), PMOC e orçamento apontam para ele.
 *  - A individual é de um cliente. A múltipla cobre vários: cada item diz o cliente dele (vazio = o da ART).
 *  - Vence o quê: a ART individual vence no término dela; na múltipla, cada item vence no término próprio (vazio = o
 *    da ART). É sobre cada um desses "alvos" que saem a pendência, o e-mail ao RT e o link de renovação.
 *  - O texto da renovação (e-mail e WhatsApp) sai de UMA lista de linhas (`linhasRenovacao`).
 */
import { numeroArt } from "@/lib/arts/rotulo";
import { z } from "zod";
import { diasAteDiaCivil } from "@/lib/fuso";
import { MSG_VALOR_ALTO, VALOR_MAX } from "@/lib/valor-minimo";
import { neutro, status } from "@/lib/ui/tokens";

export const TIPOS_ART = ["INDIVIDUAL", "MULTIPLA"] as const;
export type TipoArt = (typeof TIPOS_ART)[number];
export const ROTULO_TIPO_ART: Record<TipoArt, string> = { INDIVIDUAL: "Individual", MULTIPLA: "Múltipla" };

/** O arquivo da ART: PDF, JPG ou PNG, até 4 MB: o corpo de um envio na hospedagem para em ~4,5 MB, e o maior nem chegava à rota */
export const TIPOS_ARQUIVO_ART = ["application/pdf", "image/jpeg", "image/png"] as const;
export const TAMANHO_MAX_ARQUIVO_ART = 4 * 1024 * 1024;
export const MSG_ARQUIVO_ART_GRANDE = "Arquivo muito grande. Tamanho máximo: 4 MB.";
export const MSG_TIPO_ARQUIVO_ART = "A ART deve ser PDF, JPG ou PNG.";

export const DIAS_AVISO_PADRAO = 30;
export const DIAS_LEMBRETE_PADRAO = 7;
/** Venceu há mais que isto: não sai mais e-mail automático (a pendência continua, como vencida) */
export const DIAS_DEPOIS_DO_TERMINO = 30;
/** O link de renovação vale por isto (e nunca menos que 15 dias depois do término) */
export const VALIDADE_LINK_DIAS = 45;

export type SituacaoArt = "VIGENTE" | "VENCENDO" | "VENCIDA" | "ENCERRADA" | "SEM_TERMINO";
export const ROTULO_SITUACAO_ART: Record<SituacaoArt, string> = {
  VIGENTE: "Vigente", VENCENDO: "Vencendo", VENCIDA: "Vencida", ENCERRADA: "Encerrada", SEM_TERMINO: "Sem término",
};

/** A situação de um término (dias: de hoje até o término, em Brasília; negativo = venceu) */
export function situacaoDoTermino(termino: Date | string | null | undefined, encerrada: boolean, diasAviso: number, agora = new Date()): { situacao: SituacaoArt; dias: number | null } {
  if (encerrada) return { situacao: "ENCERRADA", dias: null };
  const dias = diasAteDiaCivil(termino ?? null, agora);
  if (dias == null) return { situacao: "SEM_TERMINO", dias: null };
  if (dias < 0) return { situacao: "VENCIDA", dias };
  return { situacao: dias <= diasAviso ? "VENCENDO" : "VIGENTE", dias };
}

/** "vence hoje", "vence em 12 dias", "venceu há 3 dias" */
export function textoDias(dias: number | null): string {
  if (dias == null) return "sem término";
  if (dias === 0) return "vence hoje";
  if (dias > 0) return `vence em ${dias} ${dias === 1 ? "dia" : "dias"}`;
  return `venceu há ${-dias} ${dias === -1 ? "dia" : "dias"}`;
}

/** O que vence numa ART: ela mesma (individual) ou cada item aberto (múltipla) */
export interface AlvoArt { artId: string; itemId: string | null; termino: Date | string | null }
export function alvosDaArt(a: {
  id: string; tipo: string; termino: Date | string | null; encerradaEm: Date | string | null;
  itens: { id: string; termino: Date | string | null; encerradoEm: Date | string | null }[];
}): AlvoArt[] {
  if (a.encerradaEm) return [];
  if (a.tipo !== "MULTIPLA") return [{ artId: a.id, itemId: null, termino: a.termino }];
  return a.itens.filter((i) => !i.encerradoEm).map((i) => ({ artId: a.id, itemId: i.id, termino: i.termino ?? a.termino }));
}

/**
 * O item da múltipla que vale para um plano (ou contrato): o do contrato; sem ele, o do local; sem ele, o do cliente
 * inteiro, ou o único que o cliente tem. Vários itens do cliente e nenhum do contrato nem do local: null (não se adivinha).
 */
export interface AlvoDoPlano { clienteId: string; contratoId?: string | null; unidadeId?: string | null }
export function itemQueCobre<T extends { clienteId: string | null; contratoId: string | null; unidadeId: string | null }>(art: { clienteId: string; itens: T[] }, p: AlvoDoPlano): T | null {
  const doCliente = art.itens.filter((i) => (i.clienteId ?? art.clienteId) === p.clienteId);
  const doContrato = p.contratoId ? doCliente.find((i) => i.contratoId === p.contratoId) : null;
  if (doContrato) return doContrato;
  // O item de outro contrato não cobre este
  const livres = p.contratoId ? doCliente.filter((i) => !i.contratoId) : doCliente;
  return (p.unidadeId ? livres.find((i) => i.unidadeId === p.unidadeId) : null)
    ?? livres.find((i) => !i.contratoId && !i.unidadeId)
    ?? (livres.length === 1 && !(p.unidadeId && livres[0].unidadeId) ? livres[0] : null);
}

/**
 * De onde sai o arquivo da ART de um plano: o do item que o cobre (aberto antes do encerrado), senão o da própria ART.
 * O arquivo geral da múltipla traz os contratos de todos os clientes: com mais de um cliente nela, ele não vai para o
 * documento nem para o portal de nenhum, e cada item leva o próprio PDF. null: sem arquivo para este plano.
 */
export function arquivoNoPlano<T extends { id: string; clienteId: string | null; contratoId: string | null; unidadeId: string | null; arquivoNome: string | null; encerradoEm: Date | string | null }>(
  art: { tipo: string; clienteId: string; arquivoNome: string | null; itens: T[] }, p: AlvoDoPlano,
): { itemId: string | null } | null {
  if (art.tipo === "MULTIPLA") {
    const item = itemQueCobre({ ...art, itens: art.itens.filter((i) => !i.encerradoEm) }, p) ?? itemQueCobre({ ...art, itens: art.itens.filter((i) => i.encerradoEm) }, p);
    if (item?.arquivoNome) return { itemId: item.id };
    if (art.itens.some((i) => (i.clienteId ?? art.clienteId) !== p.clienteId)) return null;
  }
  return art.arquivoNome ? { itemId: null } : null;
}

/** Os clientes cobertos, sem repetir: os dos itens (na ordem); sem item, o da ART */
export function clientesDaArt<C extends { id: string }>(art: { cliente: C; itens: { cliente: C | null; encerradoEm: Date | string | null }[] }): C[] {
  const abertos = art.itens.filter((i) => !i.encerradoEm).map((i) => i.cliente ?? art.cliente);
  return [...new Map((abertos.length ? abertos : [art.cliente]).map((c) => [c.id, c])).values()];
}

/** "Hotel Brisa", "Hotel Brisa e mais 3" */
export const resumoDosClientes = (nomes: string[]) => (nomes.length > 1 ? `${nomes[0]} e mais ${nomes.length - 1}` : nomes[0] ?? "");

export type EtapaEnvio = "AVISO" | "LEMBRETE";
/** A chave do envio que impede repetir: "art:<id>|AVISO", "item:<id>|LEMBRETE"… */
export const chaveEnvio = (alvo: Pick<AlvoArt, "artId" | "itemId">, etapa: string) =>
  `${alvo.itemId ? `item:${alvo.itemId}` : `art:${alvo.artId}`}|${etapa}`;

/**
 * Qual e-mail é devido hoje (null: nenhum). Antes da janela do lembrete, o aviso; dentro dela, o lembrete — um de
 * cada, nunca repetido (`enviadas`: as etapas que já deram certo para este alvo). Venceu há mais de
 * DIAS_DEPOIS_DO_TERMINO: nada automático.
 */
export function etapaDevida(dias: number | null, cfg: { avisoDias: number; lembreteDias: number }, enviadas: ReadonlySet<string>): EtapaEnvio | null {
  if (dias == null || dias > cfg.avisoDias || dias < -DIAS_DEPOIS_DO_TERMINO) return null;
  if (dias <= cfg.lembreteDias) return enviadas.has("LEMBRETE") ? null : "LEMBRETE";
  return enviadas.has("AVISO") ? null : "AVISO";
}

/** A capacidade em BTU/h ("48000", "48.000 BTU/h", "5 TR", "5,5 tr"); null quando não dá para ler */
export function btuDe(capacidade: string | null | undefined): number | null {
  const m = /^\s*([\d.,]+)\s*(btu\/h|btu|tr)?\s*$/i.exec(capacidade ?? "");
  if (!m) return null;
  const tr = (m[2] ?? "").toLowerCase() === "tr";
  const bruto = tr ? m[1].replace(",", ".") : m[1].replace(/\./g, "").replace(",", ".");
  const n = Number(bruto);
  if (!Number.isFinite(n) || n <= 0) return null;
  return tr ? n * 12_000 : n;
}

/** A soma das capacidades do local em TR (12.000 BTU/h = 1 TR) e quantos equipamentos ficaram fora por não ter capacidade */
export function totalTr(capacidades: (string | null | undefined)[]): { tr: number; semCapacidade: number } {
  let btu = 0, sem = 0;
  for (const c of capacidades) { const b = btuDe(c); if (b == null) sem++; else btu += b; }
  return { tr: Math.round((btu / 12_000) * 100) / 100, semCapacidade: sem };
}
export const formatarTr = (tr: number) => `${tr.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} TR`;

// ---------------------------------------------------------------------------------------------------------------
// Validação

const dataOpcional = z.string().trim().optional().nullable().transform((v) => v || null)
  .refine((v) => v == null || /^\d{4}-\d{2}-\d{2}$/.test(v), "Data inválida. Confira o dia, o mês e o ano.");
const dataObrigatoria = (msg: string) => z.string({ required_error: msg }).trim().min(1, msg).regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida. Confira o dia, o mês e o ano.");
const textoOpcional = (max: number) => z.string().trim().max(max, `Até ${max} caracteres.`).optional().nullable().transform((v) => v || null);

/** "1.234,56", "1234.56" ou número → número com 2 casas; vazio → null */
export function valorDe(v: unknown): number | null | "invalido" {
  if (v == null || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : "invalido";
  const s = String(v).trim().replace(/^R\$\s*/, "");
  if (!s) return null;
  // "1.500" é mil e quinhentos (gravava R$ 1,50)
  const milhar = s.includes(",") || /^[1-9]\d{0,2}(\.\d{3})+$/.test(s);
  const n = Number(milhar ? s.replace(/\./g, "").replace(",", ".") : s);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : "invalido";
}

export const artSchema = z.object({
  clienteId: z.string().trim().min(1, "Escolha o cliente."),
  numero: z.string({ required_error: "Informe o número da ART." }).trim().min(1, "Informe o número da ART.").max(60, "Até 60 caracteres."),
  tipo: z.enum(TIPOS_ART).default("INDIVIDUAL"),
  responsavelTecnicoId: z.string().trim().optional().nullable().transform((v) => v || null),
  registroRt: textoOpcional(60),
  inicio: dataOpcional,
  termino: dataOpcional,
  valor: z.unknown().transform((v, ctx) => {
    const n = valorDe(v);
    if (n === "invalido") { ctx.addIssue({ code: "custom", message: "Valor inválido. Confira o campo." }); return z.NEVER; }
    if (n !== null && n > VALOR_MAX) { ctx.addIssue({ code: "custom", message: MSG_VALOR_ALTO }); return z.NEVER; }
    return n;
  }),
  observacao: textoOpcional(500),
}).refine((d) => !d.inicio || !d.termino || d.termino >= d.inicio, { path: ["termino"], message: "O término é antes do início." });
export type ArtInput = z.infer<typeof artSchema>;

export const itemArtSchema = z.object({
  /** Só na múltipla: o cliente do item (vazio = o da ART) */
  clienteId: z.string().trim().optional().nullable().transform((v) => v || null),
  contratoId: z.string().trim().optional().nullable().transform((v) => v || null),
  unidadeId: z.string().trim().optional().nullable().transform((v) => v || null),
  contratante: textoOpcional(150),
  inicio: dataOpcional,
  termino: dataOpcional,
}).refine((d) => d.clienteId || d.contratoId || d.unidadeId || d.contratante, { path: ["contratoId"], message: "Escolha o contrato ou o local (ou informe o contratante)." })
  .refine((d) => !d.inicio || !d.termino || d.termino >= d.inicio, { path: ["termino"], message: "O término é antes do início." });
export type ItemArtInput = z.infer<typeof itemArtSchema>;

/** O que o RT manda pelo link: a ART nova (o arquivo vai à parte) */
export const renovacaoSchema = z.object({
  numero: z.string({ required_error: "Informe o número da ART nova." }).trim().min(1, "Informe o número da ART nova.").max(60, "Até 60 caracteres."),
  inicio: dataObrigatoria("Informe o início da ART nova."),
  termino: dataObrigatoria("Informe o término da ART nova."),
}).refine((d) => d.termino >= d.inicio, { path: ["termino"], message: "O término é antes do início." });
export type RenovacaoInput = z.infer<typeof renovacaoSchema>;

/** Os erros do zod no formato da casa: { erro, campos } */
export function errosDoZod(issues: readonly z.ZodIssue[]): { erro: string; campos: Record<string, string> } {
  const campos: Record<string, string> = {};
  for (const i of issues) { const k = String(i.path[0] ?? "geral"); if (!campos[k]) campos[k] = i.message; }
  return { erro: Object.values(campos)[0] ?? "Dados inválidos. Confira os campos e tente de novo.", campos };
}

// ---------------------------------------------------------------------------------------------------------------
// O texto da renovação

export interface DadosRenovacao {
  empresaNome: string;
  rtNome: string | null;
  /** "INDIVIDUAL" ou o item de uma múltipla */
  origem: "INDIVIDUAL" | "ITEM_MULTIPLA";
  artNumero: string;
  /** "dd/mm/aaaa" */
  artInicio: string | null;
  artTermino: string | null;
  dias: number | null;
  contratante: { nome: string; documento: string | null; endereco: string | null; cep: string | null };
  local: { nome: string; endereco: string | null; cep: string | null } | null;
  contrato: { numero: string; vigencia: string; valorMensal: string | null; valorPeriodo: string | null } | null;
  /** A vigência do contrato não está confirmada (vencida, sem renovação ou o contrato parado) */
  aguardandoContrato: boolean;
  trTotal: string | null;
  sistemas: string[];
  objeto: string;
  link: string;
  validadeLink: string;
}

/** As linhas da renovação (rótulo/valor), na ordem — a fonte única do e-mail e do WhatsApp */
export function linhasRenovacao(d: DadosRenovacao): { rotulo: string; valor: string }[] {
  const l: { rotulo: string; valor: string }[] = [];
  const add = (rotulo: string, valor: string | null | undefined) => { if (valor && valor.trim()) l.push({ rotulo, valor: valor.trim() }); };
  add("Contratante", d.contratante.nome);
  add("CNPJ/CPF", d.contratante.documento);
  add("Endereço do contratante", [d.contratante.endereco, d.contratante.cep ? `CEP ${d.contratante.cep}` : null].filter(Boolean).join(" · "));
  if (d.local) {
    add("Local", d.local.nome);
    add("Endereço do local", [d.local.endereco, d.local.cep ? `CEP ${d.local.cep}` : null].filter(Boolean).join(" · "));
  }
  if (d.contrato) {
    add("Contrato", `nº ${d.contrato.numero}`);
    add("Vigência do contrato", d.aguardandoContrato ? `${d.contrato.vigencia}, aguardando renovação do contrato` : d.contrato.vigencia);
    add("Valor mensal", d.contrato.valorMensal);
    add("Valor do período", d.contrato.valorPeriodo);
  }
  add("Capacidade total (TR)", d.trTotal);
  add("Tipo de sistema", d.sistemas.join(", "));
  add("Objeto", d.objeto);
  add("ART anterior", `${d.artNumero}${d.artTermino ? ` — término ${d.artTermino}` : ""}`);
  add("Tipo", d.origem === "INDIVIDUAL" ? "ART individual" : "Item de ART múltipla");
  return l;
}

const escapar = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A tabela do e-mail (HTML com os valores escapados) */
export function htmlRenovacao(d: DadosRenovacao): string {
  const linhas = linhasRenovacao(d).map((x) =>
    `<tr><td style="padding:4px 10px 4px 0;color:${neutro.secundario};vertical-align:top;white-space:nowrap">${escapar(x.rotulo)}</td><td style="padding:4px 0">${escapar(x.valor)}</td></tr>`).join("");
  const aviso = d.aguardandoContrato
    ? `<p style="padding:10px 14px;background:${status.atencao.claro};border-left:3px solid ${status.atencao.DEFAULT}"><strong>Aguardando renovação do contrato.</strong> A vigência do contrato ainda não está confirmada; o escritório já foi avisado.</p>`
    : "";
  return `${aviso}<table style="border-collapse:collapse;font-size:14px">${linhas}</table>`;
}

/** A mensagem pronta do WhatsApp (o mesmo conteúdo, em texto) */
export function textoWhatsappRenovacao(d: DadosRenovacao): string {
  const cab = `Olá${d.rtNome ? `, ${d.rtNome}` : ""}. A ART ${numeroArt(d.artNumero)}${d.origem === "ITEM_MULTIPLA" ? " (item de ART múltipla)" : ""} ${textoDias(d.dias)}${d.artTermino ? ` (término ${d.artTermino})` : ""}. É preciso renovar.`;
  const contrato = d.aguardandoContrato ? "\n\n*Aguardando renovação do contrato*: a vigência ainda não está confirmada." : "";
  const corpo = linhasRenovacao(d).map((x) => `*${x.rotulo}:* ${x.valor}`).join("\n");
  return `${cab}${contrato}\n\n${corpo}\n\nEnvie a ART nova (PDF, número, início e término) por este link, válido até ${d.validadeLink}:\n${d.link}\n\n${d.empresaNome}`;
}

/** O objeto da ART quando o contrato não traz a descrição dos serviços */
export function objetoPadrao(a: { sistemas: string[]; trTotal: string | null; local: string | null; contrato: string | null }): string {
  const sist = a.sistemas.length ? ` (${a.sistemas.join(", ")})` : "";
  const cap = a.trTotal ? `, capacidade total de ${a.trTotal}` : "";
  const onde = a.local ? `, no local ${a.local}` : "";
  const contrato = a.contrato ? `, conforme o contrato nº ${a.contrato}` : "";
  return `Manutenção preventiva e corretiva dos sistemas de climatização${sist}${cap}${onde}${contrato}, com Plano de Manutenção, Operação e Controle (PMOC) conforme a Lei 13.589/2018.`;
}
