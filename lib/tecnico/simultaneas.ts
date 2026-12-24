/**
 * OS SIMULTÂNEAS (leva campo 05/12, item 18) — regras PURAS: aparelho (sem sinal), servidor (ao sincronizar) e testes.
 *
 * A empresa escolhe em Equipes › App do colaborador quantas OS o técnico pode ter em andamento ao mesmo tempo:
 *  - UMA ............ uma OS por vez;
 *  - MESMO_LOCAL .... mais de uma só no MESMO LOCAL (padrão): a regra é pelo local de atendimento da OS (o endereço
 *                     da unidade; sem ele, o do cliente), não só pelo cliente;
 *  - LIVRE .......... sem restrição.
 *
 * "Em andamento" (ocupa o técnico) = atividade EM_ANDAMENTO sem pausa aberta. O que dispara a regra: "A caminho",
 * "Cheguei" e "Retomar" numa OS. Em conflito o app pergunta "Pausar e iniciar esta?": a pausa é a de sempre (pede o
 * motivo) e só depois dela o toque vale. O servidor confere de novo ao sincronizar e recusa com a mensagem do conflito.
 *
 * Também aqui: as HORAS de OS simultâneas não contam em dobro (`partilharHoras`): os intervalos do mesmo técnico que
 * se sobrepõem são unidos, e o pedaço sobreposto é dividido entre as OS daquele momento.
 */
import { z } from "zod";
import { unidadeGenerica } from "@/lib/tecnico/inicio-dia";

export const MODOS_SIMULTANEAS = ["UMA", "MESMO_LOCAL", "LIVRE"] as const;
export type ModoSimultaneas = (typeof MODOS_SIMULTANEAS)[number];
export const SIMULTANEAS_PADRAO: ModoSimultaneas = "MESMO_LOCAL";
export const modoSimultaneasSchema = z.enum(MODOS_SIMULTANEAS, { errorMap: () => ({ message: "Opção de OS simultâneas inválida. Escolha outra." }) });

export const ROTULO_SIMULTANEAS: Record<ModoSimultaneas, string> = {
  UMA: "Uma OS por vez",
  MESMO_LOCAL: "Mais de uma no mesmo local",
  LIVRE: "Sem restrição",
};

/** A explicação da opção em Equipes › App do colaborador */
export const DICA_SIMULTANEAS =
  "Quantas OS o colaborador pode ter em andamento ao mesmo tempo. “A caminho” já conta. O local é o Local da OS. Em conflito, o app pede para pausar a outra OS.";

/** Valor do banco (texto) → modo; estranho ou vazio = o padrão. */
export function modoSimultaneas(v: unknown): ModoSimultaneas {
  return typeof v === "string" && (MODOS_SIMULTANEAS as readonly string[]).includes(v) ? (v as ModoSimultaneas) : SIMULTANEAS_PADRAO;
}

/* ───────── o local de atendimento ───────── */

/** O local da OS no cartão do app: a chave (opaca, sem o endereço) e o nome para a pergunta (null sem os dados do cliente) */
export interface LocalOs { chave: string; nome: string | null }

const normal = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR").replace(/[^a-z0-9]+/g, " ").trim();
/** FNV-1a de 32 bits: a chave não carrega o endereço para o aparelho (vale com "Exibir dados do cliente" desligado) */
function fnv(t: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}

/**
 * A chave do local de atendimento: o endereço escrito (normalizado: caixa, acento e pontuação não contam); sem
 * endereço, a unidade; sem unidade, o cliente. Duas OS no mesmo endereço = mesmo local, mesmo de clientes diferentes.
 */
export function chaveDoLocal(p: { endereco?: string | null; unidadeId?: string | null; clienteId?: string | null }): string {
  const e = normal(p.endereco ?? "");
  if (e) return `e:${fnv(e)}`;
  if (p.unidadeId) return `u:${p.unidadeId}`;
  return `c:${p.clienteId ?? ""}`;
}

/** O nome do local na pergunta: a unidade (o cliente, se ela se chama "Principal", "Matriz"…), o endereço ou o cliente */
export function nomeDoLocal(p: { unidade?: string | null; endereco?: string | null; cliente?: string | null }): string | null {
  return [unidadeGenerica(p.unidade) ? (p.unidade && p.cliente) : p.unidade, p.endereco, p.cliente].map((x) => (x ?? "").trim()).find(Boolean) ?? null;
}

/* ───────── o conflito ───────── */

/** Uma atividade do técnico que está ocupando (em andamento, sem pausa) */
export interface Ocupada { atividadeId: string; osNumero: string; local: LocalOs | null }

/**
 * Iniciar `alvo` agora esbarra em outra OS em andamento? Devolve a que bloqueia (a 1ª) ou null.
 * Sem a chave do local (lista antiga no aparelho), no modo "mesmo local" o aparelho não decide: o servidor confere.
 */
export function conflitoSimultanea(modo: ModoSimultaneas, alvo: { atividadeId: string; local: LocalOs | null | undefined }, ocupadas: readonly Ocupada[]): Ocupada | null {
  if (modo === "LIVRE") return null;
  const outras = ocupadas.filter((o) => o.atividadeId !== alvo.atividadeId);
  if (modo === "UMA") return outras[0] ?? null;
  if (!alvo.local) return null;
  return outras.find((o) => o.local && o.local.chave !== alvo.local!.chave) ?? null;
}

/** A pergunta do app (a frase do dono, sem o "você" — ver o relatório da leva) */
export const textoConflito = (o: Pick<Ocupada, "osNumero" | "local">) =>
  `A ${o.osNumero} está em andamento em ${o.local?.nome || "outro local"}. Pausar e iniciar esta?`;

/** A recusa do servidor (gravação que chegou com outra OS em andamento) */
export const msgConflitoServidor = (o: Pick<Ocupada, "osNumero" | "local">, modo: ModoSimultaneas) =>
  modo === "UMA"
    ? `A ${o.osNumero} está em andamento: a empresa permite uma OS por vez. Pause ou conclua a ${o.osNumero} e tente de novo.`
    : `A ${o.osNumero} está em andamento em ${o.local?.nome || "outro local"}. Pause ou conclua a ${o.osNumero} e tente de novo.`;

/* ───────── horas sem contar em dobro ───────── */

export type Faixa = readonly [number, number];

/** Os intervalos de execução (ms) de uma atividade: do início ao fim, sem as pausas */
export function faixasDeExecucao(inicio: Date | string, fim: Date | string, pausas: readonly { inicio: Date | string; fim: Date | string | null }[]): Faixa[] {
  const ms = (d: Date | string) => new Date(d).getTime();
  const a = ms(inicio), b = ms(fim);
  if (!(b > a)) return [];
  const cortes = pausas
    .map((p) => [Math.max(a, ms(p.inicio)), Math.min(b, p.fim ? ms(p.fim) : b)] as const)
    .filter(([x, y]) => y > x)
    .sort((x, y) => x[0] - y[0]);
  const out: [number, number][] = [];
  let cursor = a;
  for (const [x, y] of cortes) {
    if (x > cursor) out.push([cursor, x]);
    cursor = Math.max(cursor, y);
  }
  if (b > cursor) out.push([cursor, b]);
  return out;
}

/**
 * As horas de UM técnico, atividade a atividade, sem contar em dobro: onde N atividades se sobrepõem, cada uma fica
 * com 1/N daquele pedaço. A soma devolvida é a UNIÃO dos intervalos (o tempo real trabalhado). Em ms.
 */
export function partilharHoras(atividades: readonly { id: string; faixas: readonly Faixa[] }[]): Map<string, number> {
  const eventos: { t: number; id: string; d: 1 | -1 }[] = [];
  for (const a of atividades) for (const [x, y] of a.faixas) if (y > x) eventos.push({ t: x, id: a.id, d: 1 }, { t: y, id: a.id, d: -1 });
  eventos.sort((p, q) => p.t - q.t || p.d - q.d);
  const out = new Map<string, number>(atividades.map((a) => [a.id, 0]));
  const ativas = new Map<string, number>();
  let antes: number | null = null;
  for (const e of eventos) {
    if (antes !== null && e.t > antes && ativas.size) {
      const parte = (e.t - antes) / ativas.size;
      for (const id of ativas.keys()) out.set(id, (out.get(id) ?? 0) + parte);
    }
    const n = (ativas.get(e.id) ?? 0) + e.d;
    if (n > 0) ativas.set(e.id, n); else ativas.delete(e.id);
    antes = e.t;
  }
  return out;
}
