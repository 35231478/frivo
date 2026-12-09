/**
 * AS SEÇÕES DA FICHA DA OS e o destino dos links — regra pura (sem React).
 *
 * Ficha da OS, parte 3: as 5 abas (Resumo, Comercial, Materiais & Compras, Financeiro, Relatórios & Anexos)
 * saíram. A tela tem o atendimento na frente, a ficha e os valores ao lado e, embaixo do atendimento,
 * seções recolhidas para o que é de escritório. Cada seção guarda o id da aba de onde veio, para os
 * links antigos (?aba=financeiro, ?aba=comercial…), as pendências da central e o "Também falta"
 * continuarem abrindo o lugar certo.
 *
 * O que apontava para o painel de Atividades (?aba=atividades, ?aba=formularios, "Acompanhar") leva ao
 * atendimento: a tela rola até ele e o destaca, como antes.
 *
 * Parte 4: a conversa e o histórico saíram das seções para a GAVETA "Conversa e histórico" (o botão do cabeçalho),
 * com três abas: Com o técnico, Entre as equipes e Histórico. Os links antigos (?aba=historico, ?aba=conversa) e o
 * do aviso no celular (#conversa-os) abrem a gaveta na aba certa.
 */

export const SECOES_OS = ["comercial", "materiais", "financeiro", "relatorios", "prazos"] as const;
export type SecaoOs = (typeof SECOES_OS)[number];

export const TITULO_SECAO: Record<SecaoOs, string> = {
  comercial: "Itens e valores",
  materiais: "Materiais e compras",
  financeiro: "Cobrança",
  relatorios: "Relatório, fotos e anexos",
  prazos: "Prazos e etapas",
};

/** As abas da gaveta "Conversa e histórico" (a de equipes só com a conversa entre as equipes ligada na empresa) */
export const ABAS_GAVETA = ["tecnico", "equipes", "historico"] as const;
export type AbaGaveta = (typeof ABAS_GAVETA)[number];
export const TITULO_GAVETA = "Conversa e histórico";
export const TITULO_ABA_GAVETA: Record<AbaGaveta, string> = { tecnico: "Com o técnico", equipes: "Entre as equipes", historico: "Histórico" };

/** O id que, em vez de abrir uma seção, leva ao atendimento (o antigo painel de Atividades) */
export const PAINEL_ATIVIDADES = "atividades";

export interface DestinoDoLink {
  /** A seção a abrir (null = nenhuma: o topo da OS ou o atendimento) */
  secao: SecaoOs | null;
  /** Rolar até o atendimento e destacá-lo */
  painel: boolean;
  /** Abrir a gaveta "Conversa e histórico" nesta aba (null = não abrir) */
  gaveta: AbaGaveta | null;
}

const TOPO: DestinoDoLink = { secao: null, painel: false, gaveta: null };
const PAINEL: DestinoDoLink = { secao: null, painel: true, gaveta: null };
const secao = (s: SecaoOs): DestinoDoLink => ({ secao: s, painel: false, gaveta: null });
const gaveta = (g: AbaGaveta): DestinoDoLink => ({ secao: null, painel: false, gaveta: g });

/** Abas de hoje, abas antigas e ids que mudaram de casa: para onde cada um vai */
const DESTINO: Record<string, DestinoDoLink> = {
  // o Resumo virou a própria tela (a ficha ao lado, o "O que falta" no cabeçalho)
  resumo: TOPO, geral: TOPO,
  // os prazos e as etapas com prazo (a antiga aba Prazos), que viviam no Resumo
  prazos: secao("prazos"),
  // a conversa e o histórico (no Resumo, depois na seção "Conversa e histórico"): a gaveta, na aba certa
  historico: gaveta("historico"), conversa: gaveta("tecnico"), tecnico: gaveta("tecnico"), equipes: gaveta("equipes"),
  // atividades e formulários respondidos: o atendimento
  atividades: PAINEL, formularios: PAINEL,
  comercial: secao("comercial"), orcamentos: secao("comercial"), orcamento: secao("comercial"), itens: secao("comercial"),
  materiais: secao("materiais"), compras: secao("materiais"),
  financeiro: secao("financeiro"), cobranca: secao("financeiro"),
  relatorios: secao("relatorios"), anexos: secao("relatorios"),
};

/** Para onde um ?aba= do link, uma pendência ou um clique na tela leva. O que não se conhece abre o topo. */
export function destinoDoLink(id: string | null | undefined): DestinoDoLink {
  if (!id) return TOPO;
  return DESTINO[id] ?? TOPO;
}

/** O link que a tela grava ao abrir uma seção (dá para mandar "?aba=financeiro" para alguém) */
export const linkDaSecao = (s: SecaoOs | null): string => (s ? `?aba=${s}` : "");

/** O link da gaveta aberta numa aba (?aba=conversa abre a conversa com o técnico, como antes) */
export const linkDaGaveta = (g: AbaGaveta | null): string => (g === "tecnico" ? "?aba=conversa" : g ? `?aba=${g}` : "");

/**
 * As âncoras dos links antigos (o aviso de mensagem no celular manda "#conversa-os"; a conversa tinha "#comentarios"):
 * a gaveta na aba da conversa.
 */
export function gavetaDaAncora(hash: string | null | undefined): AbaGaveta | null {
  const h = (hash ?? "").replace(/^#/, "");
  return h === "conversa-os" ? "equipes" : h === "comentarios" ? "tecnico" : null;
}

/**
 * Pendências da central que apontavam para o Resumo: cada uma tem agora um lugar próprio na tela.
 * O prazo vencido e a etapa atrasada abrem "Prazos e etapas"; o adicional e o aceite são blocos do atendimento.
 */
export type DestinoDaPendencia =
  | { tipo: "painel" }
  | { tipo: "secao"; secao: SecaoOs }
  | { tipo: "bloco"; bloco: "adicionais" | "aceite" }
  | { tipo: "topo" };

const PENDENCIA_DO_RESUMO: Record<string, DestinoDaPendencia> = {
  "os-atrasada": { tipo: "secao", secao: "prazos" },
  "sla-atrasado": { tipo: "secao", secao: "prazos" },
  adicional: { tipo: "bloco", bloco: "adicionais" },
  aceite: { tipo: "bloco", bloco: "aceite" },
};

export function destinoDaPendencia(p: { chave: string; aba: string }): DestinoDaPendencia {
  if (p.aba === "resumo" && PENDENCIA_DO_RESUMO[p.chave]) return PENDENCIA_DO_RESUMO[p.chave];
  const d = destinoDoLink(p.aba);
  if (d.painel) return { tipo: "painel" };
  return d.secao ? { tipo: "secao", secao: d.secao } : { tipo: "topo" };
}
