/**
 * App pronto pra janeiro 2 — regras PURAS de dois avisos do Meu dia:
 *
 * D9 — "SAIU DO SEU DIA": a OS que estava no dia do técnico e o escritório cancelou, reagendou ou passou a outro
 * técnico não some calada. O aparelho manda os ids que tinha hoje (cabeçalho); o servidor diz quais saíram e por quê; a faixa
 * fica até o técnico dispensar. O que o próprio técnico fez (ex.: "não concluída") não vira aviso.
 *
 * D11 — GRAVAÇÕES NO OUTRO APARELHO: cada aparelho conta ao servidor quantas gravações ainda tem na fila (a cada Meu
 * dia e a cada envio); o aparelho novo avisa quando o outro deu notícia de gravação sem enviar. É a última notícia
 * que o outro deu: o que ele gravou sem sinal e nunca chegou a contar, o servidor não tem como saber.
 */

import { diaDaAgendaGuardada } from "@/lib/tecnico/dia-sem-sinal";
import type { ListaBaixada, MotorSync } from "@/lib/tecnico/offline/motor";

/* ───────── D9 ───────── */

export type MotivoSaida = "cancelada" | "reagendada" | "outro-tecnico" | "retirada";
export interface SaidaDoDia { atividadeId: string; osNumero: string; motivo: MotivoSaida; novaData: string | null }
/** Até quantos ids o aparelho manda (o dia de um técnico cabe folgado) */
export const MAX_IDS_SAIDA = 60;
const ID = /^[A-Za-z0-9_-]{1,40}$/;

/** Os ids do cabeçalho "antes" (só o formato de id; repetidos saem; no máximo MAX_IDS_SAIDA) */
export function idsDoAntes(texto: string | null | undefined): string[] {
  if (!texto) return [];
  return [...new Set(texto.split(",").map((x) => x.trim()).filter((x) => ID.test(x)))].slice(0, MAX_IDS_SAIDA);
}

/** Os ids que o aparelho tinha no dia de HOJE (concluídas e canceladas não contam: não "somem") */
export function idsParaConferir(guardado: { dia?: string | null; atividades?: { atividadeId: string; status: string }[] } | null | undefined, hoje: string): string[] {
  if (!guardado || guardado.dia !== hoje) return [];
  return (guardado.atividades ?? []).filter((c) => c.status !== "CONCLUIDA" && c.status !== "CANCELADA").map((c) => c.atividadeId).slice(0, MAX_IDS_SAIDA);
}

/** Por que saiu (null = não saiu, ou foi o próprio técnico) */
export function motivoDaSaida(a: {
  status: string; osStatus: string; noMeuDia: boolean; doTecnico: boolean; diaAgendado: string | null; hoje: string; mudouPorMim: boolean;
}): MotivoSaida | null {
  if (a.noMeuDia || a.mudouPorMim) return null;
  // Concluída (pelo colega, ou ontem) não saiu do dia: dizia "reagendada para 04/01" de uma OS feita em 04/01
  if (a.status === "CONCLUIDA") return null;
  if (a.status === "CANCELADA" || a.osStatus === "CANCELADA") return "cancelada";
  if (!a.doTecnico) return "outro-tecnico";
  // Virou o dia (o celular ainda com a lista de ontem): a data dela já passou, ninguém reagendou
  if (a.diaAgendado && a.diaAgendado < a.hoje) return null;
  if (a.diaAgendado !== a.hoje) return "reagendada";
  return "retirada";
}

const diaCurto = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
/** Varredura g1-57: "OS-2603 reagendada para 12/01", "OS-2603 cancelada" (sem o parêntese e sem repetir "pelo escritório") */
export function textoSaida(s: SaidaDoDia): string {
  const porque = s.motivo === "cancelada" ? "cancelada"
    : s.motivo === "reagendada" ? (s.novaData ? `reagendada para ${diaCurto(s.novaData)}` : "reagendada, sem data")
      : s.motivo === "outro-tecnico" ? "passou para outro técnico" : "retirada do seu dia";
  return `${s.osNumero} ${porque}`;
}

/** As faixas guardadas no aparelho: as novas entram (sem repetir a mesma OS); as de outro dia saem */
export interface FaixasSaida { dia: string; itens: SaidaDoDia[] }
export function juntarSaidas(g: FaixasSaida | null | undefined, hoje: string, novas: readonly SaidaDoDia[]): FaixasSaida {
  const atuais = g?.dia === hoje ? g.itens : [];
  const ja = new Set(atuais.map((s) => s.atividadeId));
  return { dia: hoje, itens: [...atuais, ...novas.filter((s) => !ja.has(s.atividadeId))] };
}
export const dispensarSaida = (g: FaixasSaida, atividadeId: string): FaixasSaida => ({ ...g, itens: g.itens.filter((s) => s.atividadeId !== atividadeId) });
export const CHAVE_SAIDAS = "saiuDoDia";

/* ───────── a gravação que ainda não subiu ───────── */

interface CartaoGuardado { atividadeId: string; dia?: string | null; status: string }
interface DiaGuardado { dia?: string | null; atividades?: CartaoGuardado[]; anteriores?: CartaoGuardado[] }

/**
 * A lista nova do servidor com o que o aparelho ainda não contou a ele: o técnico tocou "Cheguei" às 23:58 sem sinal e
 * às 00:02 a lista do novo dia chega antes de o toque subir. Para o servidor a visita está só agendada, para ontem, e
 * ela sumiria da tela. Enquanto houver gravação na fila, a OS de antes continua, em "Começadas antes".
 */
export function comGravacaoNaFila<T>(nova: T, guardada: unknown, fila: readonly { atividadeId: string; estado: string }[]): T {
  const n = nova as DiaGuardado | null, g = guardada as DiaGuardado | null;
  if (!n?.dia || !Array.isArray(n.atividades) || !Array.isArray(n.anteriores) || !g) return nova;
  const naFila = new Set(fila.filter((o) => o.estado !== "enviada").map((o) => o.atividadeId));
  const ja = new Set([...n.atividades, ...n.anteriores].map((c) => c.atividadeId));
  const ficam = [...(g.anteriores ?? []), ...(g.atividades ?? [])]
    .filter((c) => naFila.has(c.atividadeId) && !ja.has(c.atividadeId) && !!c.dia && c.dia < n.dia!);
  return ficam.length ? { ...nova, anteriores: [...n.anteriores, ...ficam] } : nova;
}

/* ───────── D11 ───────── */

export const CHAVE_FILA_APARELHOS = "app:filaPorAparelho";
export const CABECALHO_APARELHO = "x-frivo-aparelho";
/** D9 — os ids que o aparelho tinha hoje (no cabeçalho: a URL do Meu dia fica a mesma) */
export const CABECALHO_ANTES = "x-frivo-antes";
export const CABECALHO_FILA = "x-frivo-fila";

/** O endereço da lista do dia no app */
export const URL_MEU_DIA = "/api/tecnico/meu-dia";

/**
 * D9: o cabeçalho "antes" a partir da lista que o aparelho guardou (undefined = nada a conferir). `hoje` no fuso de
 * Brasília ("2026-12-22").
 */
export function cabecalhoDoAntes(guardada: Parameters<typeof idsParaConferir>[0], hoje: string): Record<string, string> | undefined {
  const antes = idsParaConferir(guardada, hoje);
  return antes.length ? { [CABECALHO_ANTES]: antes.join(",") } : undefined;
}

/**
 * A ÚNICA forma de baixar a lista do dia (varredura do app, 22/12): o motor junta os pedidos iguais feitos ao mesmo
 * tempo (g1-06). Quando o porteiro ou o guia pediam a lista sem o cabeçalho "antes" e o Meu dia pegava carona nesse
 * pedido, o servidor nunca sabia o que tinha saído do dia: a OS reagendada ou cancelada sumia sem aviso.
 */
export async function baixarMeuDia<T>(
  motor: Pick<MotorSync, "baixarLista"> & Partial<Pick<MotorSync, "banco">>,
  hoje: () => string,
): Promise<ListaBaixada<T>> {
  const x = await motor.baixarLista<T>("meuDia", URL_MEU_DIA, (guardada) => cabecalhoDoAntes(guardada as Parameters<typeof idsParaConferir>[0], hoje()));
  if (!x.doAparelho || !x.dados || !motor.banco) return x;
  // 24/12: sem sinal e com a lista de outro dia, o dia de hoje sai da Agenda guardada (lib/tecnico/dia-sem-sinal). Fica
  // guardado: a próxima parada, a chegada pelo GPS e "O que levar" leem a mesma lista
  const { banco } = motor;
  const [agenda, fila] = await Promise.all([banco.ler<Parameters<typeof diaDaAgendaGuardada>[1]>("agenda").catch(() => null), banco.fila().catch(() => [])]);
  const deHoje = diaDaAgendaGuardada(x.dados, agenda ?? null, fila, hoje());
  if (!deHoje) return x;
  await banco.gravar("meuDia", deHoje).catch(() => { /* banco fechado: vale só agora */ });
  return { ...x, ...deHoje };
}
/** Notícia de mais de 14 dias não vale mais aviso; guarda no máximo 5 aparelhos por usuário */
export const DIAS_NOTICIA = 14;
const MAX_APARELHOS = 5;
const APARELHO = /^[A-Za-z0-9-]{8,64}$/;

export type FilaPorAparelho = Record<string, { n: number; em: string }>;

/** O que o aparelho contou nos cabeçalhos (inválido = nada) */
export function lerNoticia(aparelho: string | null | undefined, fila: string | null | undefined): { aparelho: string; pendentes: number } | null {
  if (!aparelho || !APARELHO.test(aparelho) || fila == null || !/^\d{1,6}$/.test(fila)) return null;
  return { aparelho, pendentes: Number(fila) };
}

/** A notícia nova no mapa guardado: os mais recentes ficam (no máximo MAX_APARELHOS) */
export function comNoticia(mapa: unknown, aparelho: string, pendentes: number, agora: Date): FilaPorAparelho {
  const atual: FilaPorAparelho = {};
  if (mapa && typeof mapa === "object" && !Array.isArray(mapa)) {
    for (const [k, v] of Object.entries(mapa as Record<string, unknown>)) {
      const x = v as { n?: unknown; em?: unknown };
      if (APARELHO.test(k) && typeof x?.n === "number" && typeof x?.em === "string") atual[k] = { n: x.n, em: x.em };
    }
  }
  atual[aparelho] = { n: Math.max(0, Math.floor(pendentes)), em: agora.toISOString() };
  return Object.fromEntries(Object.entries(atual).sort((a, b) => (a[1].em < b[1].em ? 1 : -1)).slice(0, MAX_APARELHOS));
}

/** Outro aparelho deu notícia de gravação sem enviar (a mais recente), nos últimos DIAS_NOTICIA dias? */
export function pendenciaNoOutro(mapa: FilaPorAparelho | null | undefined, aparelho: string | null, agora: Date): { pendentes: number; em: string } | null {
  if (!mapa || !aparelho) return null;
  const limite = agora.getTime() - DIAS_NOTICIA * 86_400_000;
  const outros = Object.entries(mapa).filter(([k, v]) => k !== aparelho && v.n > 0 && Date.parse(v.em) >= limite).sort((a, b) => (a[1].em < b[1].em ? 1 : -1));
  return outros.length ? { pendentes: outros[0][1].n, em: outros[0][1].em } : null;
}

/**
 * Varredura g1-57: o aviso em duas frases curtas — "1 gravação ficou no outro aparelho. Abra o app nele com sinal." (com
 * um aparelho por conta: "Entre no app nele com sinal."); o resto vai para o (i) (dicaOutroAparelho).
 */
export function textoOutroAparelho(o: { pendentes: number; umAparelho: boolean }): string {
  const qtd = o.pendentes === 1 ? "1 gravação ficou" : `${o.pendentes} gravações ficaram`;
  return `${qtd} no outro celular. ${o.umAparelho ? "Entre no app nele com sinal." : "Abra o app nele com sinal."}`;
}

/** O (i) do aviso: quando o outro aparelho deu notícia, que ele envia sozinho e, com um aparelho por conta, que este sai */
export function dicaOutroAparelho(o: { em: string; umAparelho: boolean }, horaBR: (iso: string) => string): string {
  return `Última notícia dele: ${horaBR(o.em)}. Com sinal, ele envia sozinho.${o.umAparelho ? " Ao entrar lá, este celular sai." : ""}`;
}
