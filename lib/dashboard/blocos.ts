/**
 * Catálogo das seções do Painel (Visão geral) — arquivo puro (servidor e client).
 * 18/12 (pedido do Edione): o painel segue a hierarquia da Visão Geral do Conta Azul, uma faixa por assunto:
 *  1. A receber / A pagar (números grandes, verde e vermelho);
 *  2. a faixa operacional de hoje (OS de hoje, em execução, atrasadas, solicitações novas);
 *  3. três painéis do mesmo tamanho: Saldo em contas, Fluxo de caixa diário e Faturamento;
 *  4. Equipe hoje e Vence nos próximos dias.
 * Cada seção declara a permissão necessária: quem não a tem nem vê a seção (e o servidor nem roda as consultas dela).
 * Sem o financeiro, as seções de R$ somem e o painel fica operacional.
 */
import { pode, type Permissoes } from "@/lib/permissoes";
import { empresaTemModulo, type ModulosDesligados } from "@/lib/modulos/catalogo";

export type BlocoId = "receber-pagar" | "hoje" | "saldo" | "fluxo" | "faturamento" | "equipe" | "vencimentos";

export interface BlocoDef {
  id: BlocoId;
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
  /** Módulo da empresa a que a seção pertence: desligado, a seção some do painel (que é núcleo). */
  modulo?: string;
  /** Seção de mais de um módulo: some só quando TODOS estão desligados (Vence nos próximos dias) */
  algumModulo?: string[];
}

const fin = (p: Permissoes | undefined, r: string | undefined, acao: string) => pode(p, "financeiro", "visualizar", r) && pode(p, "financeiro", acao as never, r);

/** Os módulos que alimentam "Vence nos próximos dias", com a permissão de ver cada um */
export const FONTES_VENCIMENTOS = ["pmoc", "documentosEmpresa", "equipamentos", "veiculos", "contratos"] as const;
export type FonteVencimento = (typeof FONTES_VENCIMENTOS)[number];

export const BLOCOS: BlocoDef[] = [
  {
    id: "receber-pagar", titulo: "A receber e a pagar", modulo: "financeiro",
    descricao: "Vencidos, vencem hoje e o restante do mês",
    visivel: (p, r) => pode(p, "financeiro", "visualizar", r),
  },
  {
    id: "hoje", titulo: "Hoje",
    descricao: "OS de hoje, em execução, atrasadas e solicitações novas",
    visivel: (p, r) => pode(p, "ordens", "visualizar", r),
  },
  {
    id: "saldo", titulo: "Saldo em contas", grupo: "paineis", modulo: "financeiro",
    descricao: "O saldo de hoje de cada conta",
    visivel: (p, r) => pode(p, "financeiro", "visualizar", r),
  },
  {
    id: "fluxo", titulo: "Fluxo de caixa diário", grupo: "paineis", modulo: "financeiro",
    descricao: "Recebimentos, pagamentos e saldo dos últimos e dos próximos dias",
    visivel: (p, r) => fin(p, r, "fluxoCaixa"),
  },
  {
    id: "faturamento", titulo: "Faturamento", grupo: "paineis", modulo: "financeiro",
    descricao: "O faturado de cada mês do ano",
    visivel: (p, r) => fin(p, r, "contasReceber"),
  },
  {
    id: "equipe", titulo: "Equipe hoje", grupo: "baixo", peso: 2,
    descricao: "As atividades de hoje de cada técnico",
    visivel: (p, r) => pode(p, "ordens", "visualizar", r),
  },
  {
    id: "vencimentos", titulo: "Vence nos próximos dias", grupo: "baixo", peso: 1, algumModulo: [...FONTES_VENCIMENTOS],
    descricao: "PMOC, documentos, garantias, frota e contratos",
    visivel: (p, r) => FONTES_VENCIMENTOS.some((m) => pode(p, m, "visualizar", r)),
  },
];

const IDS = new Set<string>(BLOCOS.map((b) => b.id));

/**
 * Seções que o perfil pode ver, na ordem padrão. `desligados`: os módulos que a EMPRESA desligou
 * (omitido = tudo ligado) — a seção de um módulo desligado some do painel, como some do menu.
 */
export function blocosPermitidos(p: Permissoes | undefined, role?: string, desligados?: ModulosDesligados): BlocoDef[] {
  return BLOCOS.filter((b) => b.visivel(p, role)
    && (!b.modulo || !desligados || empresaTemModulo(desligados, b.modulo))
    && (!b.algumModulo || !desligados || b.algumModulo.some((m) => empresaTemModulo(desligados, m))));
}

/** Preferência do usuário (por navegador, em cookie): ordem e seções ocultas. */
export interface PreferenciaDashboard { ordem: BlocoId[]; ocultos: BlocoId[] }

export const COOKIE_DASHBOARD = "frivo_dashboard";
export const PREF_PADRAO: PreferenciaDashboard = { ordem: BLOCOS.map((b) => b.id), ocultos: [] };

/** Lê o cookie com tolerância: valor inválido/antigo vira o padrão; ids desconhecidos (os blocos do painel antigo) somem. */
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
 * (seções novas que ele ainda não ordenou entram no fim), sem as ocultas.
 */
export function aplicarPreferencia(permitidos: BlocoDef[], pref: PreferenciaDashboard) {
  const pos = new Map(pref.ordem.map((id, i) => [id, i]));
  const ordenados = [...permitidos].sort((a, b) => {
    const pa = pos.get(a.id) ?? Infinity;
    const pb = pos.get(b.id) ?? Infinity;
    if (pa !== pb) return pa - pb;
    return BLOCOS.indexOf(a) - BLOCOS.indexOf(b);
  });
  return { todos: ordenados, visiveis: ordenados.filter((b) => !pref.ocultos.includes(b.id)) };
}
