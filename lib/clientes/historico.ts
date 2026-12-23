/**
 * Leva H — o HISTÓRICO AUTOMÁTICO do cliente: a linha do tempo do que aconteceu com ele, montada a partir do que
 * o sistema já registra (OS, orçamentos, faturas e pagamentos, pedidos do cliente, o que o cliente fez pelo
 * link/portal, e-mails e lembretes enviados, contratos). As notas manuais antigas ("interações") continuam
 * visíveis, como o tipo "Notas". Regra pura: sem banco (quem busca é ./historico-server).
 */
import { chaveDiaCivil } from "@/lib/fuso";

export const TIPOS_HISTORICO = ["os", "orcamento", "financeiro", "pedido", "portal", "comunicacao", "contrato", "nota"] as const;
export type TipoHistorico = (typeof TIPOS_HISTORICO)[number];

export const ROTULO_TIPO_HISTORICO: Record<TipoHistorico, string> = {
  os: "Ordens de serviço",
  orcamento: "Orçamentos",
  financeiro: "Faturas e pagamentos",
  pedido: "Pedidos do cliente",
  portal: "Ações do cliente",
  comunicacao: "E-mails e lembretes",
  contrato: "Contratos",
  nota: "Notas",
};

export interface EventoCliente {
  /** Único na linha do tempo (fonte + id + o que aconteceu) */
  id: string;
  tipo: TipoHistorico;
  titulo: string;
  detalhe?: string | null;
  quando: Date;
  href?: string | null;
  /** Quem fez (nome da pessoa do escritório); vazio quando foi o cliente ou o sistema */
  autor?: string | null;
}

/** Mais recente primeiro; empate pelo id (estável). Sem data válida, fica de fora. */
export function ordenarEventos<T extends EventoCliente>(eventos: readonly T[]): T[] {
  return eventos
    .filter((e) => e.quando instanceof Date && !Number.isNaN(e.quando.getTime()))
    .sort((a, b) => b.quando.getTime() - a.quando.getTime() || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
}

/** O mesmo evento vindo de duas fontes (o id é a chave): fica o primeiro. */
export function semRepetidos<T extends EventoCliente>(eventos: readonly T[]): T[] {
  const vistos = new Set<string>();
  return eventos.filter((e) => (vistos.has(e.id) ? false : (vistos.add(e.id), true)));
}

/** "todos" ou um tipo */
export function filtrarEventos<T extends EventoCliente>(eventos: readonly T[], tipo: TipoHistorico | "todos"): T[] {
  return tipo === "todos" ? [...eventos] : eventos.filter((e) => e.tipo === tipo);
}

/** Quantos eventos de cada tipo (os chips do filtro só aparecem para tipos com algo) */
export function contarPorTipo(eventos: readonly EventoCliente[]): Partial<Record<TipoHistorico, number>> {
  const c: Partial<Record<TipoHistorico, number>> = {};
  for (const e of eventos) c[e.tipo] = (c[e.tipo] ?? 0) + 1;
  return c;
}

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

/** Agrupado por mês (no fuso de Brasília), na ordem recebida: [{ chave: "2026-11", rotulo: "Novembro de 2026", eventos }] */
export function agruparPorMes<T extends EventoCliente>(eventos: readonly T[]): { chave: string; rotulo: string; eventos: T[] }[] {
  const grupos: { chave: string; rotulo: string; eventos: T[] }[] = [];
  for (const e of eventos) {
    // Dia civil (pagamento gravado à meia-noite UTC do dia 1º) fica no próprio mês; instante, no mês de Brasília
    const chave = chaveDiaCivil(e.quando).slice(0, 7);
    const ano = Number(chave.slice(0, 4)), mes = Number(chave.slice(5, 7)) - 1;
    let g = grupos[grupos.length - 1];
    if (!g || g.chave !== chave) { g = { chave, rotulo: `${MESES[mes]} de ${ano}`, eventos: [] }; grupos.push(g); }
    g.eventos.push(e);
  }
  return grupos;
}

/** A linha do tempo pronta: sem repetidos, ordenada e cortada no limite (as mais recentes ficam). */
export function montarHistorico<T extends EventoCliente>(eventos: readonly T[], limite = 300): T[] {
  return paginaDoHistorico(eventos, [], limite).eventos;
}

/** Quantos eventos cada página do histórico traz */
export const LIMITE_HISTORICO = 300;

/**
 * PJ4.2 (decisão 13) — uma PÁGINA do histórico, sem pular nada. Cada fonte (OS, orçamentos, faturas…) traz no máximo
 * N registros; a fonte que veio CHEIA pode ter mais antigos que não vieram (`cortes`: a data do mais antigo de cada
 * fonte cheia). A página só vai até o mais recente desses cortes — o que é mais antigo que ele fica para a próxima
 * página (senão, os registros da fonte cheia entre o corte dela e o fim da página nunca apareceriam). `maisAntigos`:
 * há o que carregar; `proximo`: a próxima página traz o que é ANTES desta data. O instante da última linha vem inteiro
 * (o limite não o parte; o grupo do corte é buscado inteiro): nada é pulado, e quem junta ainda tira os repetidos.
 */
export function paginaDoHistorico<T extends EventoCliente>(eventos: readonly T[], cortes: readonly Date[], limite = LIMITE_HISTORICO):
  { eventos: T[]; maisAntigos: boolean; proximo: Date | null } {
  const ordenados = ordenarEventos(semRepetidos(eventos));
  const validos = cortes.filter((d) => d instanceof Date && !Number.isNaN(d.getTime()));
  const limiar = validos.length ? Math.max(...validos.map((d) => d.getTime())) : null;
  const seguros = limiar === null ? ordenados : ordenados.filter((e) => e.quando.getTime() >= limiar);
  // O limite não parte um instante ao meio (a próxima página começa ANTES do último instante desta)
  let fim = Math.min(limite, seguros.length);
  while (fim > 0 && fim < seguros.length && seguros[fim].quando.getTime() === seguros[fim - 1].quando.getTime()) fim++;
  const pagina = seguros.slice(0, fim);
  const maisAntigos = validos.length > 0 || ordenados.length > pagina.length;
  return { eventos: pagina, maisAntigos, proximo: maisAntigos && pagina.length ? pagina[pagina.length - 1].quando : null };
}

/** Junta a página nova à que já está na tela: sem repetidos (por garantia: as páginas não se repetem) e em ordem */
export function juntarPaginas<T extends EventoCliente>(atual: readonly T[], nova: readonly T[]): { eventos: T[]; novos: number } {
  const ids = new Set(atual.map((e) => e.id));
  const novos = nova.filter((e) => !ids.has(e.id));
  return { eventos: ordenarEventos([...atual, ...novos]), novos: novos.length };
}

/** Rótulos das notas antigas (InteracaoCliente.tipo) */
export const ROTULO_NOTA: Record<string, string> = { LIGACAO: "Ligação", VISITA: "Visita", EMAIL: "E-mail", WHATSAPP: "WhatsApp", REUNIAO: "Reunião" };
