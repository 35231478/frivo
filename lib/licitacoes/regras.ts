/**
 * Licitações (fase 1) — as regras puras do quadro: etapas, modalidades, motivos, a validação do cartão, de mover e de
 * encerrar, e a situação da sessão. Arquivo puro (tela, servidor e testes). Sem vocabulário de ramo: o módulo anda
 * sozinho e pode ser vendido a qualquer empresa.
 */
import { z } from "zod";
import { deLocalBR, diasAteDiaCivil, chaveDiaBR } from "@/lib/fuso";

export const ETAPAS_ABERTAS = ["TRIAGEM", "ANALISE", "MONTANDO", "PRONTA", "DISPUTA", "HABILITACAO", "RECURSO"] as const;
export const ETAPAS_ENCERRADAS = ["GANHA", "PERDIDA", "DESISTIDA"] as const;
export type EtapaAberta = (typeof ETAPAS_ABERTAS)[number];
export type EtapaEncerrada = (typeof ETAPAS_ENCERRADAS)[number];
export type Etapa = EtapaAberta | EtapaEncerrada;
export const ROTULO_ETAPA: Record<Etapa, string> = {
  TRIAGEM: "Triagem", ANALISE: "Em análise", MONTANDO: "Montando", PRONTA: "Pronta", DISPUTA: "Disputa",
  HABILITACAO: "Habilitação", RECURSO: "Recurso", GANHA: "Ganha", PERDIDA: "Perdida", DESISTIDA: "Desistida",
};
export const ehAberta = (e: string): e is EtapaAberta => (ETAPAS_ABERTAS as readonly string[]).includes(e);
export const ehEncerrada = (e: string): e is EtapaEncerrada => (ETAPAS_ENCERRADAS as readonly string[]).includes(e);
/** A etapa seguinte no quadro (a última aberta não tem: dali se encerra) */
export function proximaEtapa(e: string): EtapaAberta | null {
  const i = (ETAPAS_ABERTAS as readonly string[]).indexOf(e);
  return i >= 0 && i < ETAPAS_ABERTAS.length - 1 ? ETAPAS_ABERTAS[i + 1] : null;
}

export const MODALIDADES = ["PREGAO_ELETRONICO", "PREGAO_PRESENCIAL", "CONCORRENCIA", "DISPENSA", "INEXIGIBILIDADE", "COTACAO", "CREDENCIAMENTO", "OUTRA"] as const;
export const ROTULO_MODALIDADE: Record<(typeof MODALIDADES)[number], string> = {
  PREGAO_ELETRONICO: "Pregão eletrônico", PREGAO_PRESENCIAL: "Pregão presencial", CONCORRENCIA: "Concorrência",
  DISPENSA: "Dispensa", INEXIGIBILIDADE: "Inexigibilidade", COTACAO: "Cotação", CREDENCIAMENTO: "Credenciamento", OUTRA: "Outra",
};
export const REGULAMENTOS = ["LEI_14133", "SISTEMA_S", "OUTRO"] as const;
export const ROTULO_REGULAMENTO: Record<(typeof REGULAMENTOS)[number], string> = { LEI_14133: "Lei 14.133", SISTEMA_S: "Sistema S", OUTRO: "Outro" };
export const MOTIVOS = ["PRECO", "DOCUMENTO", "ATESTADO", "PRAZO", "DESCLASSIFICADA", "OUTRO"] as const;
export const ROTULO_MOTIVO: Record<(typeof MOTIVOS)[number], string> = {
  PRECO: "Preço", DOCUMENTO: "Documento", ATESTADO: "Atestado", PRAZO: "Prazo", DESCLASSIFICADA: "Proposta desclassificada", OUTRO: "Outro",
};

/** O PDF do edital: até 10 MB (edital maior: o link basta) */
export const TIPOS_ARQUIVO_EDITAL = ["application/pdf"] as const;
export const TAMANHO_MAX_ARQUIVO_EDITAL = 10 * 1024 * 1024;
export const MSG_TIPO_ARQUIVO_EDITAL = "O edital deve ser PDF. Arquivo maior que 10 MB: use o link.";

// ---------------------------------------------------------------------------------------------------------------
// A sessão

export type TomSessao = "atrasado" | "atencao" | "previsto";
/**
 * A sessão no cartão: "Hoje 14:00", "Amanhã 09:30", "18/12", e o tom (hoje/passou: atrasado; até 3 dias: atenção).
 * Passou e o cartão continua aberto (não andou para Disputa): "Passou 18/12".
 */
export function sessaoNoCartao(sessaoEm: Date | string | null | undefined, agora = new Date()): { texto: string; tom: TomSessao; dias: number } | null {
  if (!sessaoEm) return null;
  const quando = new Date(sessaoEm);
  // O dia de Brasília: a sessão das 21h é meia-noite UTC e passaria por dia civil, no dia seguinte
  const dias = diasAteDiaCivil(chaveDiaBR(quando), agora) ?? 0;
  const hora = quando.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
  const data = chaveDiaBR(quando).slice(5).split("-").reverse().join("/");
  if (dias < 0) return { texto: `Passou ${data}`, tom: "atrasado", dias };
  if (dias === 0) return { texto: `Hoje ${hora}`, tom: "atrasado", dias };
  if (dias === 1) return { texto: `Amanhã ${hora}`, tom: "atencao", dias };
  return { texto: data, tom: dias <= 3 ? "atencao" : "previsto", dias };
}

// ---------------------------------------------------------------------------------------------------------------
// Validação

const textoOpcional = (max: number) => z.string().trim().max(max, `Até ${max} caracteres.`).optional().nullable().transform((v) => v || null);
const textoObrigatorio = (max: number, msg: string) => z.string({ required_error: msg }).trim().min(1, msg).max(max, `Até ${max} caracteres.`);
const opcaoDe = <T extends readonly string[]>(lista: T, msg: string) =>
  z.string().trim().optional().nullable().transform((v) => v || null).refine((v) => v == null || lista.includes(v), msg) as unknown as z.ZodType<T[number] | null>;

/** "1.234,56", "91.000" (milhar), "1234.56" ou número → número com 2 casas; vazio → null */
export function valorDe(v: unknown): number | null | "invalido" {
  if (v == null || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : "invalido";
  const s = String(v).trim().replace(/^R\$\s*/, "");
  if (!s) return null;
  // Com vírgula, ou só com grupos de milhar ("91.000", "1.234.567"): o ponto separa o milhar
  const milhar = s.includes(",") || /^\d{1,3}(\.\d{3})+$/.test(s);
  const n = Number(milhar ? s.replace(/\./g, "").replace(",", ".") : s);
  return Number.isFinite(n) && n >= 0 && n < 1e12 ? Math.round(n * 100) / 100 : "invalido";
}
const valor = z.unknown().transform((v, ctx) => {
  const n = valorDe(v);
  if (n === "invalido") { ctx.addIssue({ code: "custom", message: "Valor inválido. Confira o campo." }); return z.NEVER; }
  return n;
});

/** O link do edital: http(s), até 500 caracteres */
export function linkValido(url: string): boolean {
  if (url.length > 500 || /\s/.test(url)) return false;
  try { const u = new URL(url); return u.protocol === "https:" || u.protocol === "http:"; } catch { return false; }
}

export const licitacaoSchema = z.object({
  numero: textoObrigatorio(60, "Informe o número."),
  orgao: textoObrigatorio(200, "Informe o órgão."),
  objeto: textoObrigatorio(2000, "Informe o objeto."),
  modalidade: opcaoDe(MODALIDADES, "Modalidade inválida. Escolha outra."),
  regulamento: opcaoDe(REGULAMENTOS, "Regulamento inválido. Escolha outro."),
  portal: textoOpcional(120),
  linkEdital: textoOpcional(500).refine((v) => v == null || linkValido(v), "Link inválido. Use https://…"),
  valorEstimado: valor,
  valorProposta: valor,
  /** "aaaa-mm-ddThh:mm" na hora de Brasília */
  sessaoEm: z.string().trim().optional().nullable().transform((v, ctx) => {
    if (!v) return null;
    const d = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v) ? deLocalBR(v) : null;
    if (!d) { ctx.addIssue({ code: "custom", message: "Data e hora inválidas. Confira a data e a hora." }); return z.NEVER; }
    return d;
  }),
  /** Só ao cadastrar (depois, a etapa muda por "Mover") */
  etapa: z.string().trim().optional().nullable().transform((v) => v || "TRIAGEM").refine((v) => ehAberta(v), "Etapa inválida. Escolha outra."),
  responsavelId: z.string().trim().optional().nullable().transform((v) => v || null),
  observacao: textoOpcional(1000),
});
export type LicitacaoInput = z.infer<typeof licitacaoSchema>;

export const moverSchema = z.object({
  etapa: z.string({ required_error: "Escolha a etapa." }).refine((v) => ehAberta(v), "Escolha a etapa."),
});

export const encerrarSchema = z.object({
  resultado: z.enum(ETAPAS_ENCERRADAS, { errorMap: () => ({ message: "Escolha o resultado." }) }),
  posicao: z.union([z.number(), z.string()]).optional().nullable().transform((v, ctx) => {
    if (v == null || v === "") return null;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1 || n > 999) { ctx.addIssue({ code: "custom", message: "Posição de 1 a 999." }); return z.NEVER; }
    return n;
  }),
  valorProposta: valor,
  valorVencedor: valor,
  vencedor: textoOpcional(200),
  motivo: opcaoDe(MOTIVOS, "Motivo inválido. Escolha outro."),
  resultadoObs: textoOpcional(500),
}).refine((d) => d.resultado !== "PERDIDA" || !!d.motivo, { path: ["motivo"], message: "Informe o motivo da perda." });
export type EncerrarInput = z.infer<typeof encerrarSchema>;

/** Os erros do zod no formato da casa: { erro, campos } */
export function errosDoZod(issues: readonly z.ZodIssue[]): { erro: string; campos: Record<string, string> } {
  const campos: Record<string, string> = {};
  for (const i of issues) { const k = String(i.path[0] ?? "geral"); if (!campos[k]) campos[k] = i.message; }
  return { erro: Object.values(campos)[0] ?? "Dados inválidos. Confira os campos e tente de novo.", campos };
}

// ---------------------------------------------------------------------------------------------------------------
// O resumo das encerradas

export interface ResumoEncerradas { total: number; ganhas: number; valorGanho: number; perdidas: number; desistidas: number; porMotivo: Partial<Record<(typeof MOTIVOS)[number], number>> }
export function resumoEncerradas(l: { etapa: string; valorProposta: number | null; motivo: string | null }[]): ResumoEncerradas {
  const r: ResumoEncerradas = { total: 0, ganhas: 0, valorGanho: 0, perdidas: 0, desistidas: 0, porMotivo: {} };
  for (const x of l) {
    if (!ehEncerrada(x.etapa)) continue;
    r.total++;
    if (x.etapa === "GANHA") { r.ganhas++; r.valorGanho += x.valorProposta ?? 0; }
    if (x.etapa === "PERDIDA") { r.perdidas++; const m = (x.motivo ?? "OUTRO") as (typeof MOTIVOS)[number]; r.porMotivo[m] = (r.porMotivo[m] ?? 0) + 1; }
    if (x.etapa === "DESISTIDA") r.desistidas++;
  }
  r.valorGanho = Math.round(r.valorGanho * 100) / 100;
  return r;
}
