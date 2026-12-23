/**
 * Frivo IA, Fase 9: o RESUMO DA MANHÃ, a parte pura (sem banco). O servidor (lib/ia/resumo-manha-server) consulta e
 * monta daqui; a tela, o cron e os testes usam as mesmas regras.
 *
 * Para o dono com pressa: ontem, hoje, dinheiro, risco e 3 ações, em até 8 linhas. Só consulta e regra, sem o modelo:
 * cada número é o da tela que o Frivo já tem, e nada é inventado. Sem a permissão do financeiro, a linha do dinheiro e
 * o valor recebido não entram (a mesma regra do chat: quem não vê valor na tela não vê no resumo). O mesmo vale para
 * OS, contratos, PMOC, orçamentos e contas a receber: sem a permissão ou com o módulo desligado, o número vem null e some.
 *
 * Desligado por padrão. Cada pessoa escolhe o canal (e-mail ou WhatsApp) e a hora (5h a 9h, de Brasília).
 */
import { z } from "zod";

/** No máximo 8 linhas: o título, ontem, hoje, dinheiro, risco e as 3 ações */
export const MAX_LINHAS = 8;
export const MAX_ACOES = 3;

export const CANAIS = ["email", "whatsapp"] as const;
export type Canal = (typeof CANAIS)[number];
export const ROTULO_CANAL: Record<Canal, string> = { email: "E-mail", whatsapp: "WhatsApp" };

/** As horas que o gestor pode escolher (de Brasília). Cada uma tem a sua rotina diária no vercel.json */
export const HORAS = [5, 6, 7, 8, 9] as const;
export const HORA_PADRAO = 7;

/** O modelo do WhatsApp que a empresa cadastra na Meta: o resumo vai nele, uma linha em cada variável */
export const MODELO_WHATSAPP = { nome: "resumo_da_manha", idioma: "pt_BR", categoria: "UTILITY" } as const;
export const CORPO_MODELO_WHATSAPP = [
  "Resumo da manhã de {{1}}.",
  "Ontem: {{2}}",
  "Hoje: {{3}}",
  "Dinheiro: {{4}}",
  "Risco: {{5}}",
  "Ações: {{6}}; {{7}}; {{8}}.",
  "Detalhes no Frivo.",
].join("\n");

/* ───────────────────────── Os dados ───────────────────────── */

/** Uma ação candidata: o texto curto e o peso (maior = mais urgente). O servidor monta; a regra escolhe as 3. */
export interface AcaoCandidata {
  tipo: "cobrar" | "atrasada" | "pagar" | "contrato" | "pmoc" | "orcamento" | "agenda";
  texto: string;
  peso: number;
}

export interface DadosResumo {
  empresa: string;
  /** O dia do resumo (hoje, em Brasília), AAAA-MM-DD */
  dia: string;
  /** null = a pessoa não vê o assunto (não é zero: o número não aparece) */
  ontem: { concluidas: number | null; abertas: number | null; recebido: number | null };
  /** null = a pessoa não vê as OS (a linha não entra) */
  hoje: { visitas: number; tecnicos: number; semVisita: number } | null;
  /** null = a pessoa não vê o financeiro (a linha não entra) */
  dinheiro: { receberHoje: number | null; vencido: number | null; pagarHoje: number } | null;
  risco: { osAtrasadas: number | null; contratosVencendo: number | null; pmocVencendo: number | null; orcamentosVencendo: number | null };
  acoes: AcaoCandidata[];
}

/* ───────────────────────── O texto ───────────────────────── */

/** Real com espaço comum (o toLocaleString põe um espaço inquebrável, que o WhatsApp e o e-mail mostram torto) */
export const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/\s/g, " ");
export const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

const DIAS_SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
/** "2026-12-22" → "ter, 22/12" */
export function rotuloDia(dia: string): string {
  const [a, m, d] = dia.split("-").map(Number);
  const semana = DIAS_SEMANA[new Date(Date.UTC(a, m - 1, d)).getUTCDay()];
  return `${semana}, ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`;
}

/** Junta as partes que têm número; nenhuma = o texto de nada */
function partes(itens: (string | null)[], nada: string): string {
  const com = itens.filter((x): x is string => !!x);
  return com.length ? com.join(", ") : nada;
}

export function textoOntem(o: DadosResumo["ontem"]): string {
  return partes([
    o.concluidas ? plural(o.concluidas, "OS concluída", "OS concluídas") : null,
    o.abertas ? plural(o.abertas, "OS aberta", "OS abertas") : null,
    o.recebido ? `${brl(o.recebido)} recebidos` : null,
  ], o.concluidas === null ? "nada recebido" : "sem OS concluída nem aberta");
}

export function textoHoje(h: NonNullable<DadosResumo["hoje"]>): string {
  if (!h.visitas) return h.semVisita ? `nenhuma visita; ${plural(h.semVisita, "técnico livre", "técnicos livres")}` : "nenhuma visita agendada";
  const base = `${plural(h.visitas, "visita", "visitas")} com ${plural(h.tecnicos, "técnico", "técnicos")}`;
  return h.semVisita ? `${base}; ${plural(h.semVisita, "técnico sem visita", "técnicos sem visita")}` : base;
}

export function textoDinheiro(d: NonNullable<DadosResumo["dinheiro"]>): string {
  return partes([
    d.receberHoje ? `${brl(d.receberHoje)} a receber hoje` : null,
    d.vencido ? `${brl(d.vencido)} vencidos` : null,
    d.pagarHoje ? `${brl(d.pagarHoje)} a pagar hoje` : null,
  ], d.receberHoje === null ? "nada a pagar hoje" : "nada a receber nem a pagar hoje");
}

export function textoRisco(r: DadosResumo["risco"]): string {
  return partes([
    r.osAtrasadas ? plural(r.osAtrasadas, "OS atrasada", "OS atrasadas") : null,
    r.contratosVencendo ? plural(r.contratosVencendo, "contrato vencendo", "contratos vencendo") : null,
    r.pmocVencendo ? plural(r.pmocVencendo, "PMOC vencendo", "PMOCs vencendo") : null,
    r.orcamentosVencendo ? plural(r.orcamentosVencendo, "orçamento vencendo", "orçamentos vencendo") : null,
  ], "nada em atraso");
}

/**
 * As 3 ações: as mais urgentes, no máximo uma de cada tipo antes de repetir tipo (cobrar três clientes não deixa de
 * fora a OS atrasada). Empate: a ordem em que o servidor mandou.
 */
export function escolherAcoes(candidatas: AcaoCandidata[], max = MAX_ACOES): AcaoCandidata[] {
  const ordem = candidatas.map((a, i) => ({ a, i })).sort((x, y) => y.a.peso - x.a.peso || x.i - y.i).map((x) => x.a);
  const escolhidas: AcaoCandidata[] = [];
  const tipos = new Set<string>();
  for (const a of ordem) if (escolhidas.length < max && !tipos.has(a.tipo)) { escolhidas.push(a); tipos.add(a.tipo); }
  for (const a of ordem) if (escolhidas.length < max && !escolhidas.includes(a)) escolhidas.push(a);
  return escolhidas;
}

export interface Resumo {
  /** As linhas, prontas para o e-mail, a prévia e o registro (até 8) */
  linhas: string[];
  /** As 8 variáveis do modelo do WhatsApp, na ordem do corpo (nunca vazias, sem quebra de linha) */
  variaveis: string[];
}

/** Uma variável do WhatsApp: uma linha só, curta, nunca vazia (a Meta recusa vazio e quebra de linha) */
const variavel = (t: string) => (t.replace(/\s+/g, " ").trim() || "—").slice(0, 200);

const SEM_ACESSO = "sem acesso";

export function montarResumo(d: DadosResumo): Resumo {
  // Sem nenhuma permissão do assunto, a linha não entra (dizer "nada em atraso" seria afirmar o que a pessoa não vê)
  const visivel = (o: object) => Object.values(o).some((v) => v !== null);
  const ontem = visivel(d.ontem) ? textoOntem(d.ontem) : null;
  const hoje = d.hoje ? textoHoje(d.hoje) : null;
  const dinheiro = d.dinheiro ? textoDinheiro(d.dinheiro) : null;
  const risco = visivel(d.risco) ? textoRisco(d.risco) : null;
  const acoes = escolherAcoes(d.acoes);
  const titulo = `Resumo da manhã · ${d.empresa} · ${rotuloDia(d.dia)}`;
  const linhas = [
    titulo,
    ...(ontem ? [`Ontem: ${ontem}.`] : []),
    ...(hoje ? [`Hoje: ${hoje}.`] : []),
    ...(dinheiro ? [`Dinheiro: ${dinheiro}.`] : []),
    ...(risco ? [`Risco: ${risco}.`] : []),
    ...(acoes.length ? acoes.map((a, i) => `${i + 1}. ${a.texto}`) : ["Ações: nada urgente hoje."]),
  ].slice(0, MAX_LINHAS);
  const acoesWa = [0, 1, 2].map((i) => acoes[i]?.texto ?? (i === 0 ? "nada urgente hoje" : "—"));
  const variaveis = [d.empresa, ontem ?? SEM_ACESSO, hoje ?? "sem acesso às OS", dinheiro ?? "sem acesso ao financeiro", risco ?? SEM_ACESSO, ...acoesWa].map(variavel);
  return { linhas, variaveis };
}

/* ───────────────────────── A escolha da pessoa ───────────────────────── */

export const MSG_TELEFONE = "Informe o celular com DDD, só números.";
export const MSG_HORA = "Escolha uma hora entre 5h e 9h.";

export const configSchema = z.object({
  ativo: z.boolean(),
  canal: z.enum(CANAIS, { errorMap: () => ({ message: "Escolha e-mail ou WhatsApp." }) }),
  hora: z.coerce.number().int().refine((h) => (HORAS as readonly number[]).includes(h), MSG_HORA),
  telefone: z.string().trim().max(30).optional().nullable(),
}).superRefine((c, ctx) => {
  const digitos = (c.telefone ?? "").replace(/\D/g, "");
  if (c.ativo && c.canal === "whatsapp" && (digitos.length < 10 || digitos.length > 13)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["telefone"], message: MSG_TELEFONE });
  }
});
export type ConfigEntrada = z.infer<typeof configSchema>;

/** A hora de Brasília (0 a 23) de um instante */
export function horaDeBrasilia(agora: Date): number {
  return new Date(agora.getTime() - 3 * 3600_000).getUTCHours();
}

/**
 * Sai agora? A rotina roda uma vez em cada hora escolhível (e, na Vercel, pode chegar até uma hora depois): sai quem
 * escolheu esta hora ou antes e ainda não recebeu hoje. Depois do meio-dia não sai mais (o resumo é da manhã).
 */
export function deveSair(hora: number, agora: Date): boolean {
  const h = horaDeBrasilia(agora);
  return h >= hora && h < 12;
}

/** O e-mail: as mesmas linhas, o título em negrito, o texto escapado (nome de cliente nunca vira HTML) */
export function htmlDoResumo(linhas: string[]): string {
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const [titulo, ...resto] = linhas;
  return `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#1f2937">`
    + `<p style="margin:0 0 8px"><strong>${esc(titulo ?? "")}</strong></p>`
    + resto.map((l) => `<p style="margin:0 0 4px">${esc(l)}</p>`).join("")
    + `</div>`;
}
