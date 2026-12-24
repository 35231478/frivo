/**
 * NOTIFICAÇÕES do sino e da Central (padrão Field): um aviso por acontecimento, com título, texto e hora, agrupados pelo
 * dia. Regras puras: a tela, o servidor e os testes usam as mesmas. O registro é o dos avisos (push_envios).
 */
import { chaveDiaBR, chaveHojeBR, partesBR } from "@/lib/fuso";

export const ABAS_NOTIFICACOES = ["todas", "nao-lidas", "favoritas"] as const;
export type AbaNotificacoes = (typeof ABAS_NOTIFICACOES)[number];
export const ehAbaNotificacoes = (v: unknown): v is AbaNotificacoes => ABAS_NOTIFICACOES.includes(v as AbaNotificacoes);

/** Quantas vêm por vez: no sino e a cada "Carregar mais" da Central */
export const POR_VEZ = 20;

export interface Notificacao {
  id: string;
  titulo: string;
  texto: string;
  /** Caminho interno para onde o toque leva */
  url: string | null;
  em: string;
  lida: boolean;
  favorita: boolean;
}

export interface PaginaNotificacoes {
  itens: Notificacao[];
  total: number;
  naoLidas: number;
  favoritas: number;
  temMais: boolean;
}

const VAZIA: PaginaNotificacoes = { itens: [], total: 0, naoLidas: 0, favoritas: 0, temMais: false };
export const paginaVazia = (): PaginaNotificacoes => ({ ...VAZIA, itens: [] });

/** O aviso de antes da lista (sem texto) entra como lido: a primeira abertura do sino não mostra meses de atraso */
export const estaLida = (l: { corpo: string | null; lidoEm: Date | string | null }) => l.corpo === null || l.lidoEm !== null;

/** Só caminho do próprio sistema vira link ("//outro.site" e endereço completo não) */
export const caminhoInterno = (url: string | null | undefined) => (url && /^\/(?!\/)/.test(url) ? url : null);

/** As telas em que o registro vem no endereço depois do "?" (a pendência técnica, a conversa, a conta) */
const REGISTRO_NA_BUSCA: Record<string, string> = { "/ocorrencias": "id", "/atendimento": "c", "/financeiro/contas-receber": "conta" };

/**
 * O registro que está aberto na tela, no formato do endereço dos avisos: "/ordens/abc", "/ocorrencias?id=abc". Lista e
 * página sem registro = null (abrir a lista de OS não dá baixa em nada).
 */
export function registroAberto(caminho: string, busca = ""): string | null {
  const naBusca = REGISTRO_NA_BUSCA[caminho];
  if (naBusca) {
    const id = new URLSearchParams(busca).get(naBusca);
    return id && /^[\w-]{1,60}$/.test(id) ? `${caminho}?${naBusca}=${id}` : null;
  }
  const m = /^\/(ordens|orcamentos|financeiro\/faturas)\/([\w-]{1,60})$/.exec(caminho);
  return m && !["nova", "novo", "etapas"].includes(m[2]) ? caminho : null;
}

const SEMANA = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** "quarta-feira, 23 de dezembro" (com o ano quando não é o de agora) */
export function dataPorExtenso(chave: string, agora: Date = new Date()): string {
  const [a, m, d] = chave.split("-").map(Number);
  const semana = SEMANA[new Date(Date.UTC(a, m - 1, d)).getUTCDay()];
  return `${semana}, ${d} de ${MESES[m - 1]}${a === partesBR(agora).ano ? "" : ` de ${a}`}`;
}

const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** O título do grupo: "Hoje", "Ontem" ou a data por extenso, no dia de Brasília */
export function rotuloDoGrupo(chave: string, agora: Date = new Date()): string {
  if (chave === chaveHojeBR(0, agora)) return "Hoje";
  if (chave === chaveHojeBR(-1, agora)) return "Ontem";
  return maiuscula(dataPorExtenso(chave, agora));
}

/** As notificações por dia, na ordem em que vieram (a mais nova em cima) */
export function agruparPorDia<T extends { em: string }>(itens: readonly T[], agora: Date = new Date()): { chave: string; rotulo: string; itens: T[] }[] {
  const grupos: { chave: string; rotulo: string; itens: T[] }[] = [];
  for (const i of itens) {
    const chave = chaveDiaBR(i.em);
    const ultimo = grupos.at(-1);
    if (ultimo?.chave === chave) ultimo.itens.push(i);
    else grupos.push({ chave, rotulo: rotuloDoGrupo(chave, agora), itens: [i] });
  }
  return grupos;
}
