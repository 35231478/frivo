/**
 * AS ABAS DA OS e o destino dos links — regra pura (sem React).
 *
 * OS aberta no jeito do Field (docs/os-field/proposta.md, parte 1): a tela ganha a barra de abas do Field, na ordem
 * dele, e cada aba mostra o que estava na seção correspondente, sem mudar o conteúdo. As seções recolhidas e a
 * gaveta "Conversa e histórico" saíram: viraram abas.
 *
 *  - Geral: a ficha à esquerda (com "Prazos e etapas") e o atendimento à direita;
 *  - Produtos e serviços: os itens da OS e o previsto × executado (a parte 5 separa Produtos de Serviços);
 *  - Despesas: as despesas de campo (quem vê o financeiro ou aprova as despesas);
 *  - Movimentações: a conferência, a separação, o material de campo e as compras;
 *  - Anexos: os relatórios, as fotos e os documentos;
 *  - Orçamentos: os orçamentos ligados;
 *  - Comentários: a conversa com o técnico e a conversa entre as equipes;
 *  - Histórico;
 *  - Cobrança: medições, faturas, NFS-e e contas a receber (só quem vê o financeiro). Não tem no Field: fica no fim.
 *
 *  - Formulários (OS igual ao Field, parte 3): o checklist de cada equipamento atendido e os formulários respondidos;
 *
 * Vínculos (parte 4): o contrato, o PMOC, a obra, os orçamentos e as OS ligadas à mão;
 *  - Produtos e Serviços (parte 4): os itens da OS separados como no Field. A conferência (previsto × executado) fica
 *    recolhida em Serviços; o material de campo a conferir, em Produtos.
 *
 * Os links antigos continuam valendo: as abas da central (?aba=comercial, ?aba=financeiro…), as seções da ficha e a
 * gaveta (?aba=conversa, ?aba=historico, #conversa-os). Quem não pode ver a aba pedida cai na Geral.
 */

export const ABAS_OS = ["geral", "formularios", "vinculos", "produtos", "servicos", "despesas", "movimentacoes", "anexos", "orcamentos", "comentarios", "historico", "cobranca"] as const;
export type AbaOs = (typeof ABAS_OS)[number];

export const TITULO_ABA: Record<AbaOs, string> = {
  geral: "Geral",
  formularios: "Formulários",
  vinculos: "Vínculos",
  produtos: "Produtos",
  servicos: "Serviços",
  despesas: "Despesas",
  movimentacoes: "Movimentações",
  anexos: "Anexos",
  orcamentos: "Orçamentos",
  comentarios: "Comentários",
  historico: "Histórico",
  cobranca: "Cobrança",
};

/** As duas conversas da aba Comentários (a de equipes só com a conversa entre as equipes ligada na empresa) */
export const CONVERSAS_OS = ["tecnico", "equipes"] as const;
export type ConversaOs = (typeof CONVERSAS_OS)[number];
export const TITULO_CONVERSA: Record<ConversaOs, string> = { tecnico: "Com o técnico", equipes: "Entre as equipes" };

/** O que a Geral destaca quando o link aponta para dentro dela */
export type FocoGeral = "atividades" | "prazos";

export interface DestinoDoLink {
  aba: AbaOs;
  /** Na Geral: rolar até o atendimento (atividades) ou abrir "Prazos e etapas" */
  foco: FocoGeral | null;
  /** Na aba Comentários: qual conversa abre */
  conversa: ConversaOs | null;
}

const aba = (a: AbaOs, foco: FocoGeral | null = null, conversa: ConversaOs | null = null): DestinoDoLink => ({ aba: a, foco, conversa });
const GERAL = aba("geral");

/** Os ids de hoje, os das seções e da gaveta e os das abas antigas: para onde cada um vai */
const DESTINO: Record<string, DestinoDoLink> = {
  geral: GERAL, resumo: GERAL,
  // as atividades: o atendimento, na Geral; os formulários respondidos: a aba deles (parte 3)
  atividades: aba("geral", "atividades"), formularios: aba("formularios"), checklists: aba("formularios"),
  // os prazos e as etapas com prazo: o cartão "Prazos e etapas", na Geral
  prazos: aba("geral", "prazos"),
  // o contrato, o PMOC, a obra e as OS ligadas: a aba Vínculos (parte 4)
  vinculos: aba("vinculos"), contrato: aba("vinculos"), pmoc: aba("vinculos"), obra: aba("vinculos"),
  // os itens da OS: Produtos e Serviços (parte 4); os links antigos da aba única abrem Serviços, onde está a conferência
  produtos: aba("produtos"), servicos: aba("servicos"), comercial: aba("servicos"), itens: aba("servicos"),
  orcamentos: aba("orcamentos"), orcamento: aba("orcamentos"),
  despesas: aba("despesas"),
  movimentacoes: aba("movimentacoes"), materiais: aba("movimentacoes"), compras: aba("movimentacoes"),
  anexos: aba("anexos"), relatorios: aba("anexos"),
  comentarios: aba("comentarios", null, "tecnico"), conversa: aba("comentarios", null, "tecnico"), tecnico: aba("comentarios", null, "tecnico"),
  equipes: aba("comentarios", null, "equipes"),
  historico: aba("historico"),
  cobranca: aba("cobranca"), financeiro: aba("cobranca"),
};

/** Para onde um ?aba= do link, uma pendência ou um clique na tela leva. O que não se conhece abre a Geral. */
export function destinoDoLink(id: string | null | undefined): DestinoDoLink {
  if (!id) return GERAL;
  return DESTINO[id] ?? GERAL;
}

export interface AcessoAbas {
  /** Quem olha vê o financeiro (financeiro.visualizar) */
  verFinanceiro: boolean;
  /** Vê as despesas de campo (lib/despesas-campo/acesso); sem dizer, segue quem vê o financeiro */
  verDespesas?: boolean;
  /** A empresa usa o módulo Financeiro */
  temFinanceiro: boolean;
}

/** As abas que quem olha vê, na ordem do Field. A Cobrança, só quem vê o financeiro; as Despesas, também quem as aprova. */
export function abasVisiveis(a: AcessoAbas): AbaOs[] {
  return ABAS_OS.filter((x) => (x === "cobranca" ? a.verFinanceiro : x === "despesas" ? (a.verDespesas ?? a.verFinanceiro) && a.temFinanceiro : true));
}

/** O destino do link, com a permissão: a aba que quem olha não vê vira a Geral */
export function destinoPermitido(d: DestinoDoLink, visiveis: readonly AbaOs[]): DestinoDoLink {
  return visiveis.includes(d.aba) ? d : GERAL;
}

/** O link que a tela grava ao trocar de aba (dá para mandar "?aba=cobranca" para alguém); a Geral não grava nada */
export function linkDaAba(a: AbaOs, conversa?: ConversaOs | null): string {
  if (a === "geral") return "";
  if (a === "comentarios") return conversa === "equipes" ? "?aba=equipes" : "?aba=comentarios";
  return `?aba=${a}`;
}

/**
 * As âncoras dos links antigos (o aviso de mensagem no celular manda "#conversa-os"; a conversa tinha "#comentarios"):
 * a aba Comentários, na conversa certa.
 */
export function conversaDaAncora(hash: string | null | undefined): ConversaOs | null {
  const h = (hash ?? "").replace(/^#/, "");
  return h === "conversa-os" ? "equipes" : h === "comentarios" ? "tecnico" : null;
}

/**
 * Pendências da central que apontavam para o Resumo: cada uma tem um lugar próprio. O prazo vencido e a etapa
 * atrasada abrem "Prazos e etapas"; o adicional e o aceite são blocos do atendimento. As outras seguem o ?aba= delas.
 */
export type DestinoDaPendencia = { tipo: "aba"; aba: string } | { tipo: "bloco"; bloco: "adicionais" | "aceite" };

const PENDENCIA_DO_RESUMO: Record<string, DestinoDaPendencia> = {
  "os-atrasada": { tipo: "aba", aba: "prazos" },
  "sla-atrasado": { tipo: "aba", aba: "prazos" },
  adicional: { tipo: "bloco", bloco: "adicionais" },
  aceite: { tipo: "bloco", bloco: "aceite" },
};

export function destinoDaPendencia(p: { chave: string; aba: string }): DestinoDaPendencia {
  if (p.aba === "resumo" && PENDENCIA_DO_RESUMO[p.chave]) return PENDENCIA_DO_RESUMO[p.chave];
  return { tipo: "aba", aba: p.aba };
}

/** As abas (fora a Geral, que já está na frente) para onde uma pendência da central aponta: ganham o ponto */
export function abasComPendencia(falta: { chave: string; aba: string }[]): Set<AbaOs> {
  const abas = new Set<AbaOs>();
  for (const p of falta) {
    const d = destinoDaPendencia(p);
    const a = d.tipo === "bloco" ? "geral" : destinoDoLink(d.aba).aba;
    if (a !== "geral") abas.add(a);
  }
  return abas;
}

/** O que o ponto da aba quer dizer: "Pendente: Conferir o material; …" (o texto de cada pendência que aponta para ela) */
export function faltaNaAba(falta: { chave: string; aba: string; texto: string }[], aba: AbaOs): string {
  const textos = falta.filter((p) => abasComPendencia([p]).has(aba)).map((p) => p.texto);
  return textos.length ? `Pendente: ${textos.join("; ")}` : "";
}

export interface ContagemAbas {
  /** Os formulários da OS (lib/os/formularios-server › contarFormulariosDaOs) */
  formularios: number;
  /** Parte 4: os vínculos (o que a OS já tem mais as OS ligadas), os produtos e os serviços da OS (sem = sem selo) */
  vinculos?: number | null;
  produtos?: number | null;
  servicos?: number | null;
  anexos: number;
  orcamentos: number;
  /** As despesas de campo da OS (null = não veio: quem olha não vê a aba) */
  despesas: number | null;
  /** As mensagens não lidas das conversas da OS */
  naoLidas: number;
}

/**
 * O selo com o número ao lado do nome, como no Field: nas abas que contam itens (Formulários, Vínculos, Produtos, Serviços, Despesas, Anexos, Orçamentos) aparece
 * sempre, inclusive o 0; em Comentários, só com mensagem não lida. As outras não têm número.
 */
export function numeroDaAba(a: AbaOs, c: ContagemAbas): number | null {
  if (a === "formularios") return c.formularios;
  if (a === "vinculos") return c.vinculos ?? null;
  if (a === "produtos") return c.produtos ?? null;
  if (a === "servicos") return c.servicos ?? null;
  if (a === "anexos") return c.anexos;
  if (a === "orcamentos") return c.orcamentos;
  if (a === "despesas") return c.despesas;
  if (a === "comentarios") return c.naoLidas > 0 ? c.naoLidas : null;
  return null;
}
