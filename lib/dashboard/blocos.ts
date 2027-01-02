/**
 * Catálogo das seções dos DOIS painéis — arquivo puro (servidor e client).
 *
 * Correção do Edione (18/12, depois do #1027): o Frivo tem dois painéis, e cada um segue um modelo.
 *  - PAINEL FINANCEIRO (/financeiro) = a Visão geral do Conta Azul: A receber e A pagar (números grandes, verde e
 *    vermelho) e os três painéis do mesmo tamanho, Contas financeiras, Fluxo de caixa diário e Gráfico de vendas (os
 *    nomes do Conta Azul; os ids continuam saldo e faturamento, que o painel guarda na escolha de cada pessoa).
 *  - PAINEL OPERACIONAL (/dashboard) = o Início do Field, sem nenhum R$: "Precisa da sua atenção" (atividades
 *    atrasadas e solicitações aguardando triagem), "Operação do dia", e embaixo Equipe hoje e Vence nos próximos dias.
 * Os dois no mesmo padrão visual (o do #1027). Cada seção declara a permissão necessária: quem não a tem nem vê a
 * seção (e o servidor nem roda as consultas dela).
 */
import { MODULOS, pode, type Permissoes } from "@/lib/permissoes";
import { empresaTemModulo, type ModulosDesligados } from "@/lib/modulos/catalogo";

export type PainelId = "operacional" | "financeiro";

export type BlocoId =
  | "atencao" | "operacao" | "equipe" | "vencimentos"
  | "receber-pagar" | "saldo" | "fluxo" | "faturamento" | "inadimplentes";

export interface BlocoDef {
  id: BlocoId;
  painel: PainelId;
  titulo: string;
  descricao: string;
  /**
   * A linha da seção no computador (no celular, todas empilham): sem grupo, a linha toda; "paineis": a linha dos três
   * painéis do mesmo tamanho; "baixo": Equipe hoje (peso 2) ao lado de Vence nos próximos dias (peso 1).
   */
  grupo?: "paineis" | "baixo";
  peso?: number;
  /** Quem pode ver (recebe as permissões e o role do usuário). */
  visivel: (p: Permissoes | undefined, role?: string) => boolean;
  /** Módulo da empresa a que a seção pertence: desligado, a seção some do painel. */
  modulo?: string;
  /** Seção de mais de um módulo: some só quando TODOS estão desligados (Vence nos próximos dias) */
  algumModulo?: string[];
  /** Começa desligada, também para quem já personalizou o painel antes de ela existir: a pessoa liga em Personalizar */
  desligada?: boolean;
}

const fin = (p: Permissoes | undefined, r: string | undefined, acao: string) => pode(p, "financeiro", "visualizar", r) && pode(p, "financeiro", acao as never, r);

/** Os módulos que alimentam "Vence nos próximos dias", com a permissão de ver cada um */
export const FONTES_VENCIMENTOS = ["pmoc", "documentosEmpresa", "equipamentos", "veiculos", "contratos", "retornos"] as const;
export type FonteVencimento = (typeof FONTES_VENCIMENTOS)[number];
/** Quem vê cada fonte. A próxima manutenção abre em Confirmar manutenção, que pede a permissão de gerenciar */
export const veFonte = (m: FonteVencimento, podeVer: (modulo: string, acao?: string) => boolean) => podeVer(m, m === "retornos" ? "gerenciar" : "visualizar");

export const BLOCOS: BlocoDef[] = [
  /* ───────── Painel operacional (o Início do Field) ───────── */
  {
    id: "atencao", painel: "operacional", titulo: "Precisa da sua atenção",
    descricao: "Atividades atrasadas, não iniciadas e paradas, OS com prazo hoje, solicitações a triar e orçamentos sem resposta",
    visivel: (p, r) => pode(p, "ordens", "visualizar", r),
  },
  {
    id: "operacao", painel: "operacional", titulo: "Operação do dia",
    descricao: "As atividades do dia, por horário e por situação",
    visivel: (p, r) => pode(p, "ordens", "visualizar", r),
  },
  {
    id: "equipe", painel: "operacional", titulo: "Equipe hoje", grupo: "baixo", peso: 2,
    descricao: "As atividades de hoje de cada técnico",
    visivel: (p, r) => pode(p, "ordens", "visualizar", r),
  },
  {
    id: "vencimentos", painel: "operacional", titulo: "Vence nos próximos dias", grupo: "baixo", peso: 1, algumModulo: [...FONTES_VENCIMENTOS],
    descricao: "PMOC, documentos, garantias, frota, contratos e manutenções",
    visivel: (p, r) => FONTES_VENCIMENTOS.some((m) => veFonte(m, (modulo, acao) => pode(p, modulo, acao as never, r))),
  },
  /* ───────── Painel financeiro (a Visão geral do Conta Azul) ───────── */
  {
    id: "receber-pagar", painel: "financeiro", titulo: "A receber e a pagar", modulo: "financeiro",
    descricao: "Vencidos, vencem hoje e o restante do mês",
    visivel: (p, r) => pode(p, "financeiro", "visualizar", r),
  },
  {
    id: "saldo", painel: "financeiro", titulo: "Contas financeiras", grupo: "paineis", modulo: "financeiro",
    descricao: "O saldo de hoje de cada conta",
    visivel: (p, r) => pode(p, "financeiro", "visualizar", r),
  },
  {
    id: "fluxo", painel: "financeiro", titulo: "Fluxo de caixa diário", grupo: "paineis", modulo: "financeiro",
    descricao: "Recebimentos, pagamentos e saldo dos últimos e dos próximos dias",
    visivel: (p, r) => fin(p, r, "fluxoCaixa"),
  },
  {
    id: "faturamento", painel: "financeiro", titulo: "Gráfico de vendas", grupo: "paineis", modulo: "financeiro",
    descricao: "As vendas de cada mês do ano e o mês contra o anterior",
    visivel: (p, r) => fin(p, r, "contasReceber"),
  },
  // Pedido do Edione (24/12): o Conta Azul não tem este quadro; quem quiser liga
  {
    id: "inadimplentes", painel: "financeiro", titulo: "Maiores inadimplentes", grupo: "paineis", modulo: "financeiro", desligada: true,
    descricao: "Os clientes com o maior saldo vencido",
    visivel: (p, r) => fin(p, r, "contasReceber"),
  },
];

const IDS = new Set<string>(BLOCOS.map((b) => b.id));

/** As seções de um painel, na ordem padrão */
export const blocosDoPainel = (painel: PainelId) => BLOCOS.filter((b) => b.painel === painel);

/**
 * Seções que o perfil pode ver num painel, na ordem padrão. `desligados`: os módulos que a EMPRESA desligou
 * (omitido = tudo ligado) — a seção de um módulo desligado some do painel, como some do menu.
 */
export function blocosPermitidos(painel: PainelId, p: Permissoes | undefined, role?: string, desligados?: ModulosDesligados): BlocoDef[] {
  return blocosDoPainel(painel).filter((b) => b.visivel(p, role)
    && (!b.modulo || !desligados || empresaTemModulo(desligados, b.modulo))
    && (!b.algumModulo || !desligados || b.algumModulo.some((m) => empresaTemModulo(desligados, m))));
}

/**
 * Quem só tem o financeiro abre direto no Painel financeiro: o operacional não tem nada para ele (nenhuma seção) e o
 * financeiro tem. Quem só tem o operacional já fica no operacional (o /financeiro pede o Financeiro).
 */
export function soFinanceiro(p: Permissoes | undefined, role?: string, desligados?: ModulosDesligados): boolean {
  return blocosPermitidos("operacional", p, role, desligados).length === 0 && blocosPermitidos("financeiro", p, role, desligados).length > 0;
}

/** O mesmo para quem cuida do estoque, sem a operação, sem o financeiro e sem vender: abre direto na Situação de estoque */
export function soEstoque(p: Permissoes | undefined, role?: string, desligados?: ModulosDesligados): boolean {
  return pode(p, "estoque", "visualizar", role) && (!desligados || empresaTemModulo(desligados, "estoque")) && !pode(p, "orcamentos", "criar", role)
    && (["operacional", "financeiro"] as const).every((painel) => blocosPermitidos(painel, p, role, desligados).length === 0);
}

/** O perfil abre alguma tela além do Início? Sem nenhuma seção no Início, separa "nada liberado" de "está no menu" */
export const algumaTelaLiberada = (p: Permissoes | undefined, role?: string, desligados?: ModulosDesligados) =>
  MODULOS.some((m) => m.id !== "dashboard" && (!desligados || empresaTemModulo(desligados, m.id)) && m.acoes.some((a) => pode(p, m.id, a, role)));

/** Quem trata as solicitações: a mesma regra da caixa de solicitações (edita ou exclui a OS) */
export const trataSolicitacoes = (p: Permissoes | undefined, role?: string) => pode(p, "ordens", "editar", role) || pode(p, "ordens", "excluir", role);

/**
 * Quem atende o cliente e não tem o financeiro (24/12) vê primeiro as solicitações pendentes e as visitas do dia: "Sua
 * semana" vem depois das seções e, no celular, a lista do dia vem antes da equipe. Quem gerencia a equipe continua com a
 * ordem de sempre (no celular, primeiro quem está em campo).
 */
export function diaPrimeiro(p: Permissoes | undefined, role?: string): boolean {
  return pode(p, "ordens", "visualizar", role) && trataSolicitacoes(p, role)
    && !pode(p, "financeiro", "visualizar", role) && !pode(p, "equipes", "gerenciar", role);
}

/** Preferência do usuário (por navegador, em cookie, um por painel): ordem e seções ocultas. */
export interface PreferenciaDashboard { ordem: BlocoId[]; ocultos: BlocoId[] }

/**
 * O cookie de cada painel. O do operacional tem nome novo: o antigo ("frivo_dashboard") guardava a ordem do painel
 * de antes, e nela as seções novas iriam para o fim
 */
export const COOKIE_PAINEL: Record<PainelId, string> = { operacional: "frivo_painel_operacional", financeiro: "frivo_painel_financeiro" };

const padraoDe = (blocos: BlocoDef[]): PreferenciaDashboard => ({ ordem: blocos.map((b) => b.id), ocultos: blocos.filter((b) => b.desligada).map((b) => b.id) });
export const prefPadrao = (painel: PainelId): PreferenciaDashboard => padraoDe(blocosDoPainel(painel));
export const PREF_PADRAO: PreferenciaDashboard = padraoDe(BLOCOS);

/**
 * A ordem a guardar: a da pessoa e, no fim, as seções do painel que o perfil dela não vê. A desligada por padrão fica de
 * fora dessas: fora da ordem, continua desligada se um dia o perfil passar a vê-la.
 */
export const ordemParaGuardar = (painel: PainelId, meus: readonly BlocoId[]): BlocoId[] =>
  [...meus, ...blocosDoPainel(painel).filter((b) => !b.desligada && !meus.includes(b.id)).map((b) => b.id)];

/** Lê o cookie com tolerância: valor inválido/antigo vira o padrão; ids desconhecidos (os do painel antigo) somem. */
export function lerPreferencia(valor: string | undefined | null): PreferenciaDashboard {
  if (!valor) return PREF_PADRAO;
  try {
    const bruto = JSON.parse(decodeURIComponent(valor));
    const limpa = (xs: unknown): BlocoId[] =>
      Array.isArray(xs) ? [...new Set(xs.filter((x): x is BlocoId => typeof x === "string" && IDS.has(x)))] : [];
    return { ordem: limpa(bruto?.ordem), ocultos: limpa(bruto?.ocultos) };
  } catch {
    return PREF_PADRAO;
  }
}

/**
 * A largura de cada seção na grade de 6 colunas do computador: as seções de um mesmo grupo dividem a linha pelo peso
 * (os três painéis: 2 + 2 + 2; Equipe e Vence: 4 + 2), contando só as que aparecem; sozinha, a seção ocupa a linha.
 */
export function larguraNaGrade(visiveis: readonly Pick<BlocoDef, "id" | "grupo" | "peso">[]): Map<BlocoId, 2 | 3 | 4 | 6> {
  const r = new Map<BlocoId, 2 | 3 | 4 | 6>();
  for (const b of visiveis) {
    if (!b.grupo) { r.set(b.id, 6); continue; }
    const doGrupo = visiveis.filter((x) => x.grupo === b.grupo);
    const soma = doGrupo.reduce((s, x) => s + (x.peso ?? 1), 0);
    const w = Math.round((6 * (b.peso ?? 1)) / soma);
    r.set(b.id, w >= 6 ? 6 : w >= 4 ? 4 : w === 3 ? 3 : 2);
  }
  return r;
}

export function serializarPreferencia(p: PreferenciaDashboard): string {
  return encodeURIComponent(JSON.stringify({ ordem: p.ordem, ocultos: p.ocultos }));
}

/**
 * Lista final de seções a mostrar: só as permitidas, na ordem do usuário
 * (seções novas que ele ainda não ordenou entram no fim), sem as ocultas. A desligada por padrão que não está na ordem
 * guardada (a pessoa personalizou antes de ela existir) também fica oculta.
 */
export function aplicarPreferencia(permitidos: BlocoDef[], pref: PreferenciaDashboard) {
  const pos = new Map(pref.ordem.map((id, i) => [id, i]));
  const ordenados = [...permitidos].sort((a, b) => {
    const pa = pos.get(a.id) ?? Infinity;
    const pb = pos.get(b.id) ?? Infinity;
    if (pa !== pb) return pa - pb;
    return BLOCOS.indexOf(a) - BLOCOS.indexOf(b);
  });
  const oculta = (b: BlocoDef) => pref.ocultos.includes(b.id) || (!!b.desligada && !pos.has(b.id));
  return { todos: ordenados, visiveis: ordenados.filter((b) => !oculta(b)), ocultos: ordenados.filter(oculta).map((b) => b.id) };
}
