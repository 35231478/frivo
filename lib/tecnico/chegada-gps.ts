/**
 * CHEGADA PELO GPS (segunda rodada do app, item 5) — regras PURAS (aparelho, servidor e testes).
 *
 * Com a "Localização do técnico" em "Só na chegada" ou "Acompanhar no mapa" (P-01, lib/tecnico/localizacao-modo), o app compara a posição do
 * aparelho com o local de cada OS de HOJE que ainda espera o "Cheguei". Dentro do raio da empresa (padrão de fábrica
 * 150 m; 0 = sem a pergunta), pergunta "Chegou a <unidade>?" com "Registrar chegada" e "Agora não". "Registrar
 * chegada" é o MESMO "Cheguei" do card (lib/tecnico/aviso-cliente, op avisoCliente): um jeito só de registrar.
 *
 * O local sem posição no cadastro (a unidade da OS sem latitude/longitude) não tem como ser comparado: aí, no "Cheguei"
 * confirmado, a posição do aparelho vai junto do toque e o servidor grava no cadastro da unidade — só se ela AINDA
 * estiver sem posição (a fila que subiu tarde não sobrescreve o que o escritório pôs no meio tempo) e só com o GPS
 * bom o bastante (PRECISAO_MAX_GRAVAR_M).
 *
 * LGPD: a posição é usada na hora, no aparelho, para a OS do dia. Nada de trilha: a comparação não guarda nem envia
 * posição nenhuma; só a primeira chegada a um local sem posição manda uma leitura, que vira a posição DO LOCAL (do
 * cliente), com quem, quando e a precisão — não a do técnico.
 */
import { z } from "zod";
import { haversine } from "@/lib/geo";
import { coordDaRota } from "@/lib/tecnico/chegada-longe";
import { unidadeGenerica } from "@/lib/tecnico/inicio-dia";

/* ───────── o raio (Equipes › App do colaborador; coluna configuracoes.app_raio_chegada_m) ───────── */

/** O padrão de fábrica (empresa nova e as que já existem) */
export const RAIO_CHEGADA_PADRAO = 150;
/** 0 = a empresa não quer a pergunta (o resto do GPS, se ligado, segue) */
export const RAIO_CHEGADA_DESLIGADO = 0;
export const RAIO_CHEGADA_MIN = 30;
export const RAIO_CHEGADA_MAX = 1000;

/** O raio configurado, sempre dentro da faixa: valor estranho no banco = o padrão; abaixo do mínimo sobe ao mínimo. */
export function limiteRaioChegada(v: unknown): number {
  if (typeof v !== "number" || !Number.isFinite(v)) return RAIO_CHEGADA_PADRAO;
  const n = Math.round(v);
  if (n <= 0) return RAIO_CHEGADA_DESLIGADO;
  return Math.min(Math.max(n, RAIO_CHEGADA_MIN), RAIO_CHEGADA_MAX);
}
export const raioChegadaSchema = z.number().int("Use metros inteiros.").min(0, "O raio vai de 0 (sem a pergunta) a 1000 m.")
  .max(RAIO_CHEGADA_MAX, `No máximo ${RAIO_CHEGADA_MAX} m.`)
  .refine((v) => v === 0 || v >= RAIO_CHEGADA_MIN, `O raio vai de ${RAIO_CHEGADA_MIN} a ${RAIO_CHEGADA_MAX} m (0 = sem a pergunta).`);

/* ───────── a posição do local ───────── */

/** O local tem posição? A mesma regra da rota (lib/tecnico/cartao › linkRota): 0,0 é "sem posição". */
export function temPosicao(lat: number | null | undefined, lng: number | null | undefined): boolean {
  return typeof lat === "number" && typeof lng === "number" && Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0);
}

/** Só a leitura com GPS desta precisão (ou melhor) vira a posição do local: rede/Wi-Fi a 2 km não vale. */
export const PRECISAO_MAX_GRAVAR_M = 100;

/** O que vai junto do "Cheguei" quando o local da OS está sem posição (lib/tecnico/aviso-cliente › avisoClienteSchema) */
export const posicaoLocalSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  precisao: z.number().min(0).max(100_000).nullable(),
}).strict();
export type PosicaoLocal = z.infer<typeof posicaoLocalSchema>;

/** A leitura serve para gravar no cadastro? (precisão conhecida e boa; 0,0 nunca) */
export function leituraServeParaLocal(p: { lat: number; lng: number; precisao: number | null } | null | undefined): p is PosicaoLocal {
  return !!p && temPosicao(p.lat, p.lng) && typeof p.precisao === "number" && p.precisao >= 0 && p.precisao <= PRECISAO_MAX_GRAVAR_M;
}

/** De onde veio a posição da unidade (unidades.posicao_origem). Vazio = o cadastro do escritório (endereço). */
export const ORIGEM_CHEGADA_APP = "CHEGADA_APP";

/** Como o escritório lê no histórico da OS */
export const ACAO_POSICAO_LOCAL = "Posição do local gravada";
export const detalhePosicaoLocal = (local: string, p: PosicaoLocal) =>
  `"${local}" não tinha posição no cadastro: ficou a do aparelho na chegada do técnico`
  + `${p.precisao != null ? ` (precisão do GPS ${Math.round(p.precisao)} m)` : ""}. Posição ${p.lat.toFixed(6)}, ${p.lng.toFixed(6)}.`;

/**
 * O escritório mudou a posição da unidade (Clientes › Endereços): a origem "chegada pelo app" deixa de valer
 * — as colunas voltam a vazio (= posição do cadastro). Sem mudança na posição, nada muda.
 */
export function origemAoEditarPosicao(
  antes: { latitude: number | null; longitude: number | null },
  dados: { latitude?: number | null; longitude?: number | null },
): { posicaoOrigem: null; posicaoRegistradaEm: null; posicaoRegistradaPorId: null; posicaoPrecisaoM: null } | Record<string, never> {
  const mudou = (k: "latitude" | "longitude") => dados[k] !== undefined && (dados[k] ?? null) !== (antes[k] ?? null);
  return mudou("latitude") || mudou("longitude") ? { posicaoOrigem: null, posicaoRegistradaEm: null, posicaoRegistradaPorId: null, posicaoPrecisaoM: null } : {};
}

/* ───────── a pergunta no aparelho ───────── */

export interface Coord { lat: number; lng: number }
export interface Leitura extends Coord { precisao: number | null }

/** Leitura pior que isto não decide nada (nem "chegou", nem "longe") */
export const PRECISAO_MAX_PERGUNTA_M = 1000;

/**
 * O aparelho está dentro do raio do local? A precisão do GPS conta a favor até o tamanho do próprio raio (um GPS de
 * 40 m a 170 m do local, com raio 150, conta como chegou). Leitura ruim demais ou raio 0: não.
 */
export function dentroDoRaio(pos: Leitura | null | undefined, local: Coord | null | undefined, raioM: number): boolean {
  if (!pos || !local || raioM <= 0) return false;
  const precisao = Math.max(pos.precisao ?? 0, 0);
  if (precisao > PRECISAO_MAX_PERGUNTA_M) return false;
  const m = haversine(pos.lat, pos.lng, local.lat, local.lng) * 1000;
  return m - Math.min(precisao, raioM) <= raioM;
}

/**
 * O título da pergunta (notificação e folha no app). Varredura g1-58: "Chegou em <local>?" (sem o artigo que não
 * concorda com todo nome) e a ação com a mesma palavra do botão da linha, "Cheguei".
 */
export const tituloChegada = (local: string) => `Chegou em ${local}?`;
export const ACAO_REGISTRAR_CHEGADA = "Cheguei";
export const ACAO_AGORA_NAO = "Agora não";

/** O que a pergunta precisa de cada OS da lista (CartaoTela) */
export interface CartaoChegada {
  atividadeId: string; dia: string | null; rota: string | null; unidade: string | null; cliente: string;
  local?: { nome: string | null } | null; aguardandoPedido?: boolean;
}

/**
 * O nome que a pergunta usa: a unidade; sem ela, o nome do local; sem ele, o cliente. Nome que não diz o lugar
 * ("Principal", "Matriz"…) dá a vez ao cliente (primeira vez no app, 23/12: "Chegou em Principal?").
 */
export function nomeDoLocalChegada(c: CartaoChegada): string {
  const nome = (c.unidade ?? "").trim() || (c.local?.nome ?? "").trim();
  return (unidadeGenerica(nome) && c.cliente.trim()) || nome;
}

/**
 * As OS que podem perguntar agora: de HOJE (nem de outro dia, nem futura), ainda antes do "Cheguei" (`aindaNaoChegou`
 * diz isso com a fila e o retrato do aparelho), com a posição do local na rota (sem "Exibir dados do cliente" a rota
 * não vem: sem pergunta), sem pedido do cliente travando o início e sem "Agora não" para ela hoje.
 */
export function candidatasChegada<T extends CartaoChegada>(
  cartoes: readonly T[], p: { /** "AAAA-MM-DD" de hoje em Brasília */ hoje: string; aindaNaoChegou: (c: T) => boolean; recusadas: ReadonlySet<string> },
): { c: T; local: Coord; nome: string }[] {
  const lista: { c: T; local: Coord; nome: string }[] = [];
  for (const c of cartoes) {
    // Só o dia de hoje: nem a atrasada de outro dia (pergunta antes, no card), nem a futura (sem "Cheguei" — N4)
    if (c.dia !== p.hoje || c.aguardandoPedido || p.recusadas.has(c.atividadeId) || !p.aindaNaoChegou(c)) continue;
    const local = coordDaRota(c.rota);
    const nome = nomeDoLocalChegada(c);
    if (local && nome) lista.push({ c, local, nome });
  }
  return lista;
}

/** Das candidatas, a que está dentro do raio (a mais perto, se houver mais de uma) */
export function chegadaPerto<T extends { local: Coord }>(candidatas: readonly T[], pos: Leitura | null | undefined, raioM: number): T | null {
  if (!pos) return null;
  let melhor: { x: T; m: number } | null = null;
  for (const x of candidatas) {
    if (!dentroDoRaio(pos, x.local, raioM)) continue;
    const m = haversine(pos.lat, pos.lng, x.local.lat, x.local.lng);
    if (!melhor || m < melhor.m) melhor = { x, m };
  }
  return melhor?.x ?? null;
}

/** O Meu dia avisa (evento da janela) que guardou a lista nova no aparelho: a pergunta relê na hora, sem esperar */
export const EVENTO_DIA_GUARDADO = "frivo:dia-guardado";

/* ───────── "Agora não" (no aparelho; vale para a atividade naquele dia) ───────── */

/** Onde o aparelho guarda os "Agora não" (banco do aparelho, dados soltos) */
export const CHAVE_RECUSAS_CHEGADA = "chegada:recusadas";
/** atividadeId → dia ("AAAA-MM-DD") em que o técnico disse "Agora não" */
export type RecusasChegada = Record<string, string>;

/** As recusas que valem hoje (as de outro dia caem: a atividade remarcada pergunta de novo no dia dela) */
export function recusasDeHoje(r: RecusasChegada | null | undefined, hoje: string): Set<string> {
  return new Set(Object.entries(r ?? {}).filter(([, dia]) => dia === hoje).map(([id]) => id));
}
/** Acrescenta o "Agora não" de hoje e já descarta as de outros dias */
export function recusar(r: RecusasChegada | null | undefined, atividadeId: string, hoje: string): RecusasChegada {
  return { ...Object.fromEntries(Object.entries(r ?? {}).filter(([, dia]) => dia === hoje)), [atividadeId]: hoje };
}
