/**
 * PROJETOS / OBRAS (O-5, PR A) — o DIÁRIO DE OBRA. Regras PURAS (sem banco). O diário se monta sozinho do que o
 * técnico registra em campo nas OS da obra; ninguém redigita nada:
 *  - quem trabalhou: o responsável e a equipe de cada atividade, em cada dia que ela atravessou (do início à conclusão;
 *    a em andamento, até hoje);
 *  - o que foi feito: o resumo da atividade, no dia da conclusão;
 *  - a quantidade executada: a da OS na obra, no dia em que a última atividade dela foi concluída;
 *  - as fotos, as observações do campo (o que o técnico escreveu na OS) e as pausas e impedimentos com o motivo, cada
 *    um no dia em que aconteceu.
 * O escritório acrescenta a ANOTAÇÃO DO DIA (clima, visita do cliente, observação), com trilha.
 */
import { z } from "zod";
import { MOTIVO_REABERTA } from "@/lib/pausas/regras";

/** Os dias civis em Brasília (UTC−3): "AAAA-MM-DD" */
export const diaBR = (d: Date) => new Date(d.getTime() - 3 * 3_600_000).toISOString().slice(0, 10);
const somarDias = (dia: string, n: number) => new Date(Date.parse(`${dia}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const dataBR = (dia: string) => dia.split("-").reverse().join("/");

/** O período padrão do diário: os últimos 30 dias até hoje */
export const DIAS_PADRAO_DIARIO = 30;
/** O período mais longo que o diário mostra de uma vez */
export const DIAS_MAXIMO_DIARIO = 93;
export const MSG_PERIODO_INVALIDO = "Período inválido. Confira a data.";
export const MSG_PERIODO_LONGO = `Escolha um período de até ${DIAS_MAXIMO_DIARIO} dias.`;

const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** O período pedido (de, até), com o padrão e o limite. `erro` diz o campo e a mensagem */
export function periodoDoDiario(de: string | null | undefined, ate: string | null | undefined, hoje: string):
  { de: string; ate: string; erro: null } | { de: null; ate: null; erro: { campo: "de" | "ate"; mensagem: string } } {
  const fim = ate || hoje;
  const inicio = de || somarDias(fim, -(DIAS_PADRAO_DIARIO - 1));
  if (!ISO.test(inicio) || Number.isNaN(Date.parse(inicio))) return { de: null, ate: null, erro: { campo: "de", mensagem: MSG_PERIODO_INVALIDO } };
  if (!ISO.test(fim) || Number.isNaN(Date.parse(fim)) || fim < inicio) return { de: null, ate: null, erro: { campo: "ate", mensagem: MSG_PERIODO_INVALIDO } };
  if ((Date.parse(fim) - Date.parse(inicio)) / 86_400_000 + 1 > DIAS_MAXIMO_DIARIO) return { de: null, ate: null, erro: { campo: "de", mensagem: MSG_PERIODO_LONGO } };
  return { de: inicio, ate: fim, erro: null };
}

/* ───────── a anotação do dia ───────── */

export const CLIMAS = ["ENSOLARADO", "NUBLADO", "CHUVOSO", "CHUVA_FORTE"] as const;
export type Clima = (typeof CLIMAS)[number];
export const LABEL_CLIMA: Record<Clima, string> = { ENSOLARADO: "Ensolarado", NUBLADO: "Nublado", CHUVOSO: "Chuvoso", CHUVA_FORTE: "Chuva forte" };

const textoOpcional = (max: number) => z.union([z.string(), z.null(), z.undefined()])
  .transform((v) => (v ?? "").trim() || null)
  .refine((v) => v === null || v.length <= max, `Até ${max.toLocaleString("pt-BR")} caracteres.`);
export const notaDiarioSchema = z.object({
  dia: z.string({ required_error: "Informe o dia." }).regex(ISO, "Data inválida. Confira o dia, o mês e o ano."),
  clima: z.union([z.string(), z.null(), z.undefined()]).transform((v) => v || null)
    .refine((v): v is Clima | null => v === null || (CLIMAS as readonly string[]).includes(v), "Clima inválido. Escolha outro."),
  visitaCliente: textoOpcional(1000),
  observacao: textoOpcional(4000),
  /**
   * VO-46: a versão da anotação que a tela abriu (o `atualizadoEm` dela; null = o dia estava sem anotação). Ausente =
   * sem conferência. Diferente da gravada = outra pessoa salvou no meio, e o servidor recusa em vez de apagar o texto dela.
   */
  base: z.union([z.string().max(40), z.null()]).optional(),
});
export type NotaDiarioInput = z.infer<typeof notaDiarioSchema>;
export const MSG_DIA_FUTURO = "Não é possível anotar um dia que ainda não chegou.";
export const MSG_NOTA_MUDOU = "Outra pessoa alterou a anotação deste dia. Feche e abra de novo para ver a versão atual.";
/** VO-46: a anotação gravada não é mais a que a tela abriu? (sem `base`, não confere) */
export const notaMudouNoMeio = (base: string | null | undefined, gravada: Date | null | undefined): boolean =>
  base !== undefined && (gravada ? gravada.toISOString() : null) !== base;

/** O que mudou na anotação, para a trilha ("Clima: Nublado → Chuvoso") */
export function diferencasDaNota(antes: NotaDiarioInput | null, depois: NotaDiarioInput): string[] {
  const clima = (c: string | null | undefined) => (c ? LABEL_CLIMA[c as Clima] ?? c : "—");
  const out: string[] = [];
  if ((antes?.clima ?? null) !== depois.clima) out.push(`Clima: ${clima(antes?.clima)} → ${clima(depois.clima)}`);
  if ((antes?.visitaCliente ?? null) !== depois.visitaCliente) out.push(depois.visitaCliente ? `Visita do cliente: ${depois.visitaCliente}` : "Visita do cliente removida");
  if ((antes?.observacao ?? null) !== depois.observacao) out.push(depois.observacao ? `Observação: ${depois.observacao}` : "Observação removida");
  return out;
}
export const notaVazia = (n: Pick<NotaDiarioInput, "clima" | "visitaCliente" | "observacao">) => !n.clima && !n.visitaCliente && !n.observacao;

/* ───────── montar o diário ───────── */

export interface PausaDiario { inicio: Date; fim: Date | null; motivo: string; impedimento: boolean; observacao: string | null; naoConcluida: boolean }
export interface FotoDiario { id: string; em: Date; src: string }
export interface ComentarioDiario { em: Date; autor: string; texto: string }
/** Uma atividade das OS da obra, com o que foi registrado nela */
export interface AtividadeDiario {
  id: string; osId: string; osNumero: string; etapa: string | null; titulo: string; status: string;
  iniciadaEm: Date | null; concluidaEm: Date | null; resumo: string | null; pessoas: string[];
  pausas: readonly PausaDiario[]; fotos: readonly FotoDiario[]; comentarios: readonly ComentarioDiario[];
  /** A quantidade executada da OS (na obra) e a unidade da etapa, quando esta é a última atividade concluída da OS */
  quantidade: number | null; unidade: string | null;
}
export interface NotaDia { clima: Clima | null; visitaCliente: string | null; observacao: string | null; atualizadoPorNome: string; atualizadoEm: string }

export interface ItemDiario {
  atividadeId: string; osId: string; osNumero: string; etapa: string | null; titulo: string; pessoas: string[];
  /** "Em andamento" no dia, "Concluída" no dia da conclusão */
  concluidaNoDia: boolean; emAndamento: boolean;
  feito: string | null; quantidade: number | null; unidade: string | null;
  pausas: { inicio: string; fim: string | null; motivo: string; impedimento: boolean; observacao: string | null; naoConcluida: boolean }[];
  fotos: { id: string; src: string }[];
  comentarios: { em: string; autor: string; texto: string }[];
}
export interface DiaDiario { dia: string; nota: NotaDia | null; itens: ItemDiario[]; pessoas: string[] }

/**
 * O diário de [de, ate], do dia mais recente para o mais antigo. Um dia entra quando alguém trabalhou nele, quando há
 * pausa, foto ou observação do campo nele, ou quando o escritório anotou algo nele. A atividade cancelada só aparece pelo
 * que foi registrado nela (pausa, foto, observação), sem contar como trabalho.
 */
export function montarDiario(atividades: readonly AtividadeDiario[], notas: ReadonlyMap<string, NotaDia>, de: string, ate: string, hoje: string): DiaDiario[] {
  const dias = new Map<string, Map<string, ItemDiario>>();
  const dentro = (d: string) => d >= de && d <= ate;
  const item = (a: AtividadeDiario, dia: string): ItemDiario => {
    let porAtividade = dias.get(dia);
    if (!porAtividade) { porAtividade = new Map(); dias.set(dia, porAtividade); }
    let i = porAtividade.get(a.id);
    if (!i) {
      i = { atividadeId: a.id, osId: a.osId, osNumero: a.osNumero, etapa: a.etapa, titulo: a.titulo, pessoas: [...a.pessoas], concluidaNoDia: false, emAndamento: false, feito: null, quantidade: null, unidade: null, pausas: [], fotos: [], comentarios: [] };
      porAtividade.set(a.id, i);
    }
    return i;
  };
  for (const a of atividades) {
    // Os dias trabalhados: do início à conclusão (a em andamento, até hoje), menos os dias inteiros à espera da OS reaberta
    const parado = (d: string) => a.pausas.some((p) => p.motivo === MOTIVO_REABERTA && d > diaBR(p.inicio) && (!p.fim || d < diaBR(p.fim)));
    if (a.iniciadaEm && a.status !== "CANCELADA") {
      const ini = diaBR(a.iniciadaEm);
      const fim = a.concluidaEm ? diaBR(a.concluidaEm) : a.status === "EM_ANDAMENTO" ? hoje : ini;
      for (let d = ini < de ? de : ini; d <= fim && d <= ate; d = somarDias(d, 1)) {
        if (parado(d)) continue;
        const i = item(a, d);
        if (a.concluidaEm && d === fim) {
          i.concluidaNoDia = true;
          i.feito = a.resumo?.trim() || null;
          if (a.quantidade !== null) { i.quantidade = a.quantidade; i.unidade = a.unidade; }
        } else i.emAndamento = true;
      }
    }
    for (const p of a.pausas) {
      const d = diaBR(p.inicio);
      if (dentro(d)) item(a, d).pausas.push({ inicio: p.inicio.toISOString(), fim: p.fim?.toISOString() ?? null, motivo: p.motivo, impedimento: p.impedimento, observacao: p.observacao, naoConcluida: p.naoConcluida });
    }
    for (const f of a.fotos) { const d = diaBR(f.em); if (dentro(d)) item(a, d).fotos.push({ id: f.id, src: f.src }); }
    for (const c of a.comentarios) { const d = diaBR(c.em); if (dentro(d)) item(a, d).comentarios.push({ em: c.em.toISOString(), autor: c.autor, texto: c.texto }); }
  }
  for (const d of notas.keys()) if (dentro(d) && !dias.has(d)) dias.set(d, new Map());
  return [...dias.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([dia, porAtividade]) => {
      const itens = [...porAtividade.values()].sort((x, y) => x.osNumero.localeCompare(y.osNumero, "pt-BR", { numeric: true }) || x.titulo.localeCompare(y.titulo, "pt-BR"));
      for (const i of itens) { i.pausas.sort((x, y) => x.inicio.localeCompare(y.inicio)); i.comentarios.sort((x, y) => x.em.localeCompare(y.em)); }
      // Quem trabalhou no dia: as pessoas das atividades em que houve trabalho (não só uma foto ou uma observação)
      const pessoas = [...new Set(itens.filter((i) => i.emAndamento || i.concluidaNoDia).flatMap((i) => i.pessoas))].sort((a, b) => a.localeCompare(b, "pt-BR"));
      return { dia, nota: notas.get(dia) ?? null, itens, pessoas };
    });
}

/* ───────── a versão do cliente (O-5, o diário no envio) ───────── */

const DIAS_SEMANA = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
/** "Terça, 05/01/2027" */
export const tituloDiaDiario = (dia: string) => `${DIAS_SEMANA[new Date(`${dia}T12:00:00Z`).getUTCDay()]}, ${dataBR(dia)}`;

/** As fotos de cada atividade, por dia, na versão do cliente */
export const MAX_FOTOS_CLIENTE = 4;
export type TipoPausaCliente = "PAUSA" | "IMPEDIMENTO" | "NAO_CONCLUIDA";
export const LABEL_PAUSA_CLIENTE: Record<TipoPausaCliente, string> = { PAUSA: "Pausa", IMPEDIMENTO: "Impedimento", NAO_CONCLUIDA: "Não concluída" };
export const tipoPausaCliente = (p: { impedimento: boolean; naoConcluida: boolean }): TipoPausaCliente =>
  (p.naoConcluida ? "NAO_CONCLUIDA" : p.impedimento ? "IMPEDIMENTO" : "PAUSA");

export interface ItemCliente {
  osNumero: string; etapa: string | null; titulo: string; situacao: "Concluída" | "Em andamento" | null;
  feito: string | null; quantidade: number | null; unidade: string | null;
  pausas: { tipo: TipoPausaCliente; rotulo: string; motivo: string }[];
  fotos: { id: string; src: string }[];
}
export interface NotaCliente { clima: string | null; visitaCliente: string | null; observacao: string | null }
export interface DiaCliente { dia: string; titulo: string; pessoas: string[]; itens: ItemCliente[]; nota: NotaCliente | null }

/**
 * O diário na versão do cliente. Sai, por dia: quem trabalhou (a equipe das atividades), o que foi feito, com a OS e a
 * etapa, a quantidade executada, até 4 fotos por atividade e as pausas e impedimentos só com o motivo. NUNCA as
 * observações do campo, a observação da pausa nem nomes de quem anotou; a anotação do escritório (clima, visita do
 * cliente, observação) só com `anotacoes`. O dia que fica sem nada é omitido. Cada campo é copiado um a um: o que
 * entrar no diário do escritório depois não vaza para o cliente.
 */
export function diarioParaCliente(dias: readonly DiaDiario[], op: { anotacoes: boolean }, srcFoto: (foto: { id: string; src: string }) => string): DiaCliente[] {
  const out: DiaCliente[] = [];
  for (const d of dias) {
    const itens: ItemCliente[] = [];
    for (const i of d.itens) {
      const pausas = i.pausas.map((p) => { const tipo = tipoPausaCliente(p); return { tipo, rotulo: LABEL_PAUSA_CLIENTE[tipo], motivo: p.motivo }; });
      const fotos = i.fotos.slice(0, MAX_FOTOS_CLIENTE).map((f) => ({ id: f.id, src: srcFoto(f) }));
      const trabalho = i.concluidaNoDia || i.emAndamento;
      // A atividade que só tinha observação do campo no dia não aparece
      if (!trabalho && !i.feito && i.quantidade === null && !pausas.length && !fotos.length) continue;
      itens.push({
        osNumero: i.osNumero, etapa: i.etapa, titulo: i.titulo, situacao: i.concluidaNoDia ? "Concluída" : i.emAndamento ? "Em andamento" : null,
        feito: i.feito, quantidade: i.quantidade, unidade: i.quantidade === null ? null : i.unidade, pausas, fotos,
      });
    }
    const n = op.anotacoes && d.nota ? { clima: d.nota.clima ? LABEL_CLIMA[d.nota.clima] ?? null : null, visitaCliente: d.nota.visitaCliente || null, observacao: d.nota.observacao || null } : null;
    const nota = n && (n.clima || n.visitaCliente || n.observacao) ? n : null;
    if (!itens.length && !nota) continue;
    out.push({ dia: d.dia, titulo: tituloDiaDiario(d.dia), pessoas: [...d.pessoas], itens, nota });
  }
  return out;
}

/**
 * A miniatura de uma foto do diário (a tela mostra 64 a 80 px): a rota da foto do diário (do escritório ou do link do
 * cliente) recebe `tam=mini` e devolve a foto reduzida, sem mandar a inteira. Outro endereço (a imagem anexada à OS,
 * que não tem miniatura): o mesmo, guardado pelo navegador.
 */
export function miniaturaFotoDiario(src: string): string {
  if (!/\/diario\/foto\//.test(src)) return src;
  return `${src}${src.includes("?") ? "&" : "?"}tam=mini`;
}

/** A foto do diário pelo link do cliente: o token do relatório (r) ou da medição (m) e as opções assinadas (o) */
export function caminhoFotoClienteDiario(fotoId: string, ref: { relatorio: string } | { medicao: string }, o: string) {
  const q = new URLSearchParams("relatorio" in ref ? { r: ref.relatorio } : { m: ref.medicao });
  q.set("o", o);
  return `/obra/diario/foto/${encodeURIComponent(fotoId)}?${q}`;
}

/** O que o envio levou do diário, para a trilha: "com o diário de obra" (e as anotações). Sem o diário: null */
export const textoEnvioDiario = (o: { diario?: boolean; anotacoes?: boolean } | null | undefined) =>
  (o?.diario ? `com o diário de obra${o.anotacoes ? " e as anotações" : ""}` : null);

/** As opções do diário pedidas no envio (as anotações só contam com o diário ligado) */
export const opcoesDiarioEnvio = {
  diario: z.boolean({ invalid_type_error: "Valor inválido. Confira o campo." }).optional(),
  anotacoes: z.boolean({ invalid_type_error: "Valor inválido. Confira o campo." }).optional(),
};
export const normalizarOpcoesDiario = (o: { diario?: boolean; anotacoes?: boolean }) => ({ diario: !!o.diario, anotacoes: !!o.diario && !!o.anotacoes });
