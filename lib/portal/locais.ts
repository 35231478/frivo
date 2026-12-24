/**
 * PORTAL › LOCAIS (o gestor de rede: a escola com 40 unidades): uma linha por local com o que pede atenção nele. Regra
 * pura (servidor, tela e testes); quem busca no banco é lib/portal/locais-server.
 *
 * Só entra o que a pessoa já vê nas outras telas: sem a permissão (ou com o módulo desligado), o dado vem null e a tela
 * não mostra nem conta. Fatura, boleto e nota não têm local: ficam em Faturas.
 */

/** Com 3 locais ou mais o resumo ajuda; com 1 ou 2, o Início já mostra tudo */
export const MINIMO_DE_LOCAIS = 3;

export type SituacaoLaudoDoLocal = "VENCIDO" | "VENCENDO" | "SEM_LAUDO" | "EM_DIA";

export interface LocalDoPortal {
  id: string;
  nome: string;
  /** null: sem "Ver equipamentos" (ou o módulo desligado) */
  equipamentos: number | null;
  parados: number | null;
  atencao: number | null;
  /** Preventivas fora do mês, sem data nova ("A agendar") */
  aAgendar: number | null;
  /** O laudo da qualidade do ar do local; null: sem "Ver documentos", ou o local não tem plano nem laudo */
  laudo: { situacao: SituacaoLaudoDoLocal; validade: string | null } | null;
  /** Chamados em aberto; null: sem "Ver OS" nem "Abrir chamados" */
  chamados: number | null;
  /** A próxima visita marcada, de hoje em diante ("AAAA-MM-DD") */
  visita: string | null;
  /** Orçamentos para aprovar; null: não é a pessoa que aprova */
  orcamentos: number | null;
}

export const FILTROS_DE_LOCAL = ["parado", "laudo", "preventiva", "orcamento", "chamado"] as const;
export type FiltroDeLocal = (typeof FILTROS_DE_LOCAL)[number];

export const ROTULO_FILTRO: Record<FiltroDeLocal, string> = {
  parado: "Equipamento parado", laudo: "Laudo vencido ou faltando", preventiva: "Preventiva a agendar",
  orcamento: "Orçamento para aprovar", chamado: "Chamado em aberto",
};

const REGRA: Record<FiltroDeLocal, (l: LocalDoPortal) => boolean> = {
  parado: (l) => !!l.parados,
  laudo: (l) => l.laudo?.situacao === "VENCIDO" || l.laudo?.situacao === "SEM_LAUDO",
  preventiva: (l) => !!l.aAgendar,
  orcamento: (l) => !!l.orcamentos,
  chamado: (l) => !!l.chamados,
};

export const ehFiltroDeLocal = (v: unknown): v is FiltroDeLocal => typeof v === "string" && (FILTROS_DE_LOCAL as readonly string[]).includes(v);

/** Quantos LOCAIS caem em cada filtro (não quantos equipamentos: o número do botão é o de linhas que ele mostra) */
export function contarFiltros(locais: readonly LocalDoPortal[]): { filtro: FiltroDeLocal; locais: number }[] {
  return FILTROS_DE_LOCAL.map((filtro) => ({ filtro, locais: locais.filter(REGRA[filtro]).length })).filter((x) => x.locais > 0);
}

const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

export function filtrarLocais(locais: readonly LocalDoPortal[], f: { busca?: string; filtro?: string }): LocalDoPortal[] {
  const termo = semAcento(f.busca ?? "");
  return locais.filter((l) => (!ehFiltroDeLocal(f.filtro) || REGRA[f.filtro](l)) && semAcento(l.nome).includes(termo));
}

/** O que está pior primeiro: parado, laudo vencido, em atenção, preventiva a agendar, sem laudo; o resto pelo nome */
export function ordenarLocais(locais: readonly LocalDoPortal[]): LocalDoPortal[] {
  const peso = (l: LocalDoPortal) =>
    l.parados ? 0 : l.laudo?.situacao === "VENCIDO" ? 1 : l.atencao ? 2 : l.aAgendar ? 3 : l.laudo?.situacao === "SEM_LAUDO" ? 4 : 5;
  return [...locais].sort((a, b) => peso(a) - peso(b) || a.nome.localeCompare(b.nome, "pt-BR", { numeric: true, sensitivity: "base" }));
}

export interface PendenciaDoLocal { chave: string; tom: "atrasada" | "andamento" | "a-fazer"; texto: string; href: string }

const dia = (chave: string) => chave.slice(0, 10).split("-").reverse().join("/");
const n = (q: number, um: string, varios: string) => `${q} ${q === 1 ? um : varios}`;

/** O que o local tem de pendente, cada um com o endereço da lista já filtrada por ele */
export function pendenciasDoLocal(l: LocalDoPortal): PendenciaDoLocal[] {
  const em = (tela: string) => `/portal/${tela}?local=${l.id}`;
  const p: PendenciaDoLocal[] = [];
  if (l.parados) p.push({ chave: "parado", tom: "atrasada", texto: n(l.parados, "equipamento parado", "equipamentos parados"), href: em("equipamentos") });
  if (l.laudo?.situacao === "VENCIDO") p.push({ chave: "laudo", tom: "atrasada", texto: l.laudo.validade ? `Laudo do ar vencido em ${dia(l.laudo.validade)}` : "Laudo do ar vencido", href: em("documentos") });
  if (l.atencao) p.push({ chave: "atencao", tom: "andamento", texto: n(l.atencao, "equipamento em atenção", "equipamentos em atenção"), href: em("equipamentos") });
  if (l.aAgendar) p.push({ chave: "preventiva", tom: "andamento", texto: n(l.aAgendar, "preventiva a agendar", "preventivas a agendar"), href: em("equipamentos") });
  if (l.laudo?.situacao === "SEM_LAUDO") p.push({ chave: "laudo", tom: "andamento", texto: "Sem laudo do ar", href: em("documentos") });
  if (l.laudo?.situacao === "VENCENDO" && l.laudo.validade) p.push({ chave: "laudo", tom: "a-fazer", texto: `Laudo do ar vence em ${dia(l.laudo.validade)}`, href: em("documentos") });
  if (l.orcamentos) p.push({ chave: "orcamento", tom: "a-fazer", texto: n(l.orcamentos, "orçamento para aprovar", "orçamentos para aprovar"), href: em("orcamentos") });
  if (l.chamados) p.push({ chave: "chamado", tom: "a-fazer", texto: n(l.chamados, "chamado em aberto", "chamados em aberto"), href: em("chamados") });
  return p;
}
