import { doFiltroSalvo } from "@/lib/periodo";
import { z } from "zod";

/**
 * Preferência pessoal de tela (PR B — tabelas profissionais). Pura: valida o que o navegador manda
 * e normaliza o que volta do banco/localStorage, para a tela nunca confiar num JSON torto.
 *
 * Chave: "tabela:<tela>" (ex.: "tabela:orcamentos"). Valor: { larguras: { coluna: px }, ocultas: [coluna], ordem: [coluna] }.
 */
export const CHAVE_PREFERENCIA = /^tabela:[a-z0-9-]{1,60}$/;
export const chaveTabela = (tela: string) => `tabela:${tela}`;

/**
 * Os FILTROS FAVORITOS de uma lista (a estrela da gaveta Filtros, como no Field). Chave "filtros:<tela>";
 * valor { favoritos: [id do filtro] }, na ordem em que foram marcados.
 */
export const CHAVE_FILTROS = /^filtros:[a-z0-9-]{1,60}$/;
export const chaveFiltros = (tela: string) => `filtros:${tela}`;
/** Um filtro salvo (a aba Salvos, como no Field): o nome e os parâmetros do endereço que ele liga */
export const filtroSalvoSchema = z.object({
  nome: z.string().trim().min(1).max(60),
  params: z.record(z.string().min(1).max(60), z.string().min(1).max(2000)).refine((o) => Object.keys(o).length <= 40, "Filtros demais"),
}).strict();
export type FiltroSalvo = z.infer<typeof filtroSalvoSchema>;
export const MAX_FILTROS_SALVOS = 30;
export const filtrosFavoritosSchema = z.object({ favoritos: z.array(z.string().min(1).max(60)).max(60), salvos: z.array(filtroSalvoSchema).max(MAX_FILTROS_SALVOS).optional(),
  /** O nome do filtro salvo com que a lista abre para esta pessoa, no começo do dia */
  abrirCom: z.string().min(1).max(60).optional() }).strict();
export type FiltrosFavoritos = z.infer<typeof filtrosFavoritosSchema>;
/** O que vem do banco ou do navegador, sem confiar: ids de texto, sem repetir */
export function lerFiltrosFavoritos(v: unknown): FiltrosFavoritos {
  const r = filtrosFavoritosSchema.safeParse(v);
  const salvos = r.success ? r.data.salvos ?? [] : [];
  // "Abrir com" só vale enquanto o filtro salvo existe
  const abrirCom = r.success && salvos.some((s) => s.nome === r.data.abrirCom) ? r.data.abrirCom : undefined;
  return { favoritos: r.success ? [...new Set(r.data.favoritos)] : [], ...(salvos.length ? { salvos } : {}), ...(abrirCom ? { abrirCom } : {}) };
}
/** Onde o navegador guarda a cópia dos filtros da pessoa (a gaveta escreve; a lista lê ao abrir) */
export const chaveLocalFiltros = (tela: string, usuarioId?: string | null) => (usuarioId ? `frivo:${chaveFiltros(tela)}:${usuarioId}` : `frivo:${chaveFiltros(tela)}`);
/** A query do filtro com que a lista abre, ou null (nenhum escolhido, ou guardado ilegível) */
export function queryDoAbrirCom(guardado: string | null | undefined): string | null {
  if (!guardado) return null;
  try {
    const f = lerFiltrosFavoritos(JSON.parse(guardado));
    const s = f.salvos?.find((x) => x.nome === f.abrirCom);
    return s ? new URLSearchParams(doFiltroSalvo(s.params)).toString() || null : null;
  } catch { return null; }
}

/** Largura mínima e máxima de uma coluna, em px (a mínima é a do componente; a máxima evita JSON absurdo) */
export const LARGURA_MIN = 48;
export const LARGURA_MAX = 1600;
const MAX_COLUNAS = 80;

export const preferenciaTabelaSchema = z.object({
  larguras: z.record(z.string().min(1).max(60), z.number().int().min(LARGURA_MIN).max(LARGURA_MAX)).refine((o) => Object.keys(o).length <= MAX_COLUNAS, "Colunas demais"),
  /** Ausente = as colunas escondidas por padrão da tela; [] = todas visíveis */
  ocultas: z.array(z.string().min(1).max(60)).max(MAX_COLUNAS).optional(),
  /** A ordem das colunas que o usuário arrastou (ausente = a ordem da tela) */
  ordem: z.array(z.string().min(1).max(60)).max(MAX_COLUNAS).optional(),
  /** As colunas acrescentadas depois (`nova`) que já existiam na última escolha: as outras seguem o padrão da tela */
  vistas: z.array(z.string().min(1).max(60)).max(MAX_COLUNAS).optional(),
}).strict();

export type PreferenciaTabela = z.infer<typeof preferenciaTabelaSchema>;

export const PREFERENCIA_VAZIA: PreferenciaTabela = { larguras: {} };

/** Interpreta um valor vindo do banco ou do localStorage; qualquer coisa torta vira "sem preferência". */
export function lerPreferenciaTabela(valor: unknown): PreferenciaTabela {
  const r = preferenciaTabelaSchema.safeParse(valor);
  return r.success ? r.data : PREFERENCIA_VAZIA;
}

/** O que a tela conhece de cada coluna, para a preferência não esconder o que não pode nem referir coluna que não existe */
export interface ColunaConhecida {
  id: string; minimo?: number; obrigatoria?: boolean;
  /**
   * Acrescentada a uma tela que já existia: quem escolheu as colunas antes dela não a vê aparecer sozinha (vale o
   * `oculta` da tela até a próxima escolha)
   */
  nova?: boolean;
}

/**
 * Casa a preferência com as colunas da tela: descarta colunas que não existem mais, respeita a largura
 * mínima de cada uma e nunca deixa uma coluna obrigatória escondida. Devolve o mesmo objeto se nada mudou.
 */
export function ajustarPreferencia(p: PreferenciaTabela, colunas: ColunaConhecida[]): PreferenciaTabela {
  const porId = new Map(colunas.map((c) => [c.id, c]));
  const larguras: Record<string, number> = {};
  for (const [id, px] of Object.entries(p.larguras)) {
    const c = porId.get(id);
    if (!c) continue;
    larguras[id] = Math.max(c.minimo ?? LARGURA_MIN, Math.min(LARGURA_MAX, Math.round(px)));
  }
  const ocultas = p.ocultas ? [...new Set(p.ocultas)].filter((id) => porId.has(id) && !porId.get(id)!.obrigatoria) : undefined;
  const ordem = p.ordem ? [...new Set(p.ordem)].filter((id) => porId.has(id)) : undefined;
  const vistas = p.vistas ? [...new Set(p.vistas)].filter((id) => porId.has(id)) : undefined;
  const mesmaLista = (a: string[] | undefined, b: string[] | undefined) =>
    a === undefined ? b === undefined : b !== undefined && a.length === b.length && a.every((id, i) => id === b[i]);
  const igual = mesmaLista(ocultas, p.ocultas) && mesmaLista(ordem, p.ordem) && mesmaLista(vistas, p.vistas)
    && Object.keys(larguras).length === Object.keys(p.larguras).length && Object.entries(larguras).every(([id, px]) => p.larguras[id] === px);
  return igual ? p : { larguras, ...(ocultas && { ocultas }), ...(ordem && { ordem }), ...(vistas && { vistas }) };
}

export const preferenciaVazia = (p: PreferenciaTabela) => Object.keys(p.larguras).length === 0 && p.ocultas === undefined && p.ordem === undefined;

/**
 * As colunas na ordem do usuário. As colunas FIXAS (checkbox, ações) não se movem: ficam na posição em que
 * a tela as declarou, e as outras ocupam as demais posições na ordem guardada. Coluna que a preferência
 * não conhece (nova na tela) entra no lugar em que a tela a declarou, entre as vizinhas. Sem ordem, a da tela.
 */
export function ordenarColunas<T extends { id: string; fixa?: boolean }>(colunas: T[], ordem: string[] | undefined): T[] {
  if (!ordem?.length) return colunas;
  const moveis = colunas.filter((c) => !c.fixa);
  const posicao = new Map(ordem.map((id, i) => [id, i]));
  // Coluna desconhecida herda a posição da vizinha conhecida anterior (fica logo depois dela)
  let ultima = -1;
  const chave = moveis.map((c, i) => {
    const p = posicao.get(c.id);
    if (p !== undefined) ultima = p;
    return { c, k: p ?? ultima + 0.5, i };
  });
  const ordenadas = chave.sort((a, b) => a.k - b.k || a.i - b.i).map((x) => x.c);
  let j = 0;
  return colunas.map((c) => (c.fixa ? c : ordenadas[j++]));
}

/** Move a coluna `id` uma posição (−1 = para cima/esquerda, +1 = para baixo/direita) ou para o índice `para` */
export function moverColuna(ids: string[], id: string, para: number): string[] {
  const de = ids.indexOf(id);
  if (de < 0) return ids;
  const alvo = Math.max(0, Math.min(ids.length - 1, para));
  if (alvo === de) return ids;
  const novo = ids.filter((x) => x !== id);
  novo.splice(alvo, 0, id);
  return novo;
}

/** As colunas escondidas que valem: a lista guardada pelo usuário ou, sem ela, as escondidas por padrão da tela */
export function ocultasEfetivas(p: PreferenciaTabela, colunas: (ColunaConhecida & { oculta?: boolean })[]): Set<string> {
  const doPadrao = colunas.filter((c) => c.oculta);
  if (!p.ocultas) return new Set(doPadrao.map((c) => c.id));
  // A coluna nova que nasce desligada continua desligada para quem já tinha escolhido as colunas
  return new Set([...p.ocultas, ...doPadrao.filter((c) => c.nova && !p.vistas?.includes(c.id)).map((c) => c.id)]);
}
/** O que gravar junto da escolha das colunas: as novas que a pessoa já viu no menu */
export function colunasVistas(colunas: ColunaConhecida[]): Pick<PreferenciaTabela, "vistas"> {
  const novas = colunas.filter((c) => c.nova).map((c) => c.id);
  return novas.length ? { vistas: novas } : {};
}
