/**
 * Catálogo dos blocos do dashboard — arquivo puro (servidor e client).
 * Cada bloco declara a permissão necessária: quem não a tem nem vê o bloco
 * (e o servidor nem roda as consultas dele).
 */
import { pode, type Permissoes } from "@/lib/permissoes";
import { empresaTemModulo, type ModulosDesligados } from "@/lib/modulos/catalogo";

export type BlocoId =
  | "operacional" | "os-do-dia" | "solicitacoes" | "agenda"
  | "comercial" | "financeiro" | "equipamentos" | "pmoc" | "frota" | "prazos" | "obras";

export interface BlocoDef {
  id: BlocoId;
  titulo: string;
  descricao: string;
  /** Ocupa a largura toda no desktop (senão, meia coluna). */
  largo?: boolean;
  /** Quem pode ver (recebe as permissões e o role do usuário). */
  visivel: (p: Permissoes | undefined, role?: string) => boolean;
  /** Módulo da empresa a que o bloco pertence: desligado, o bloco some do dashboard (que é núcleo). */
  modulo?: string;
  /** Bloco de mais de um módulo: some só quando TODOS estão desligados (o Comercial: Orçamentos e Contratos) */
  algumModulo?: string[];
}

export const BLOCOS: BlocoDef[] = [
  {
    id: "operacional", titulo: "Operacional", largo: true,
    descricao: "OS abertas, com atividade hoje, atrasadas e concluídas no mês",
    visivel: (p, r) => pode(p, "ordens", "visualizar", r),
  },
  {
    id: "os-do-dia", titulo: "Atividades de hoje por técnico",
    descricao: "Atividades de hoje de cada técnico/equipe",
    visivel: (p, r) => pode(p, "ordens", "visualizar", r),
  },
  {
    id: "solicitacoes", titulo: "Solicitações pendentes",
    descricao: "Solicitações do portal, do QR Code e do WhatsApp aguardando atendimento",
    visivel: (p, r) => pode(p, "ordens", "visualizar", r),
  },
  {
    id: "agenda", titulo: "Agenda", largo: true,
    descricao: "Próximos 14 dias e próximas OS agendadas",
    visivel: (p, r) => pode(p, "calendario", "visualizar", r) || pode(p, "ordens", "visualizar", r),
  },
  {
    id: "comercial", titulo: "Comercial",
    descricao: "Contratos ativos, vencendo e vencidos, orçamentos em aberto", algumModulo: ["orcamentos", "contratos"],
    visivel: (p, r) => pode(p, "contratos", "visualizar", r) || pode(p, "orcamentos", "visualizar", r),
  },
  {
    id: "financeiro", titulo: "Financeiro", modulo: "financeiro",
    descricao: "Faturado e recebido no mês, a receber, vencidos e próximos 7 dias",
    visivel: (p, r) => pode(p, "financeiro", "visualizar", r) && pode(p, "financeiro", "contasReceber", r),
  },
  {
    id: "equipamentos", titulo: "Equipamentos", modulo: "equipamentos",
    descricao: "Total cadastrado e garantias vencendo",
    visivel: (p, r) => pode(p, "equipamentos", "visualizar", r),
  },
  {
    id: "pmoc", titulo: "PMOC", modulo: "pmoc",
    descricao: "Planos vigentes, perto de expirar e expirados",
    visivel: (p, r) => pode(p, "pmoc", "visualizar", r),
  },
  {
    id: "frota", titulo: "Frota", modulo: "veiculos",
    descricao: "Veículos em manutenção, checklists pendentes, documentos e revisões",
    visivel: (p, r) => pode(p, "veiculos", "visualizar", r),
  },
  {
    id: "prazos", titulo: "Etapas com prazo",
    descricao: "Etapas vencidas, vencendo hoje e compras pendentes",
    visivel: (p, r) => pode(p, "ordens", "visualizar", r),
  },
  {
    // O-6 (PR C): só aparece quando a empresa tem obra (o dashboard confere antes de montar)
    id: "obras", titulo: "Obras em andamento", modulo: "projetos",
    descricao: "Obras em andamento, atrasadas e com alerta",
    visivel: (p, r) => pode(p, "projetos", "visualizar", r),
  },
];

const IDS = new Set<string>(BLOCOS.map((b) => b.id));

/**
 * Blocos que o perfil pode ver, na ordem padrão. `desligados`: os módulos que a EMPRESA desligou
 * (omitido = tudo ligado) — o bloco de um módulo desligado some do dashboard, como some do menu.
 */
export function blocosPermitidos(p: Permissoes | undefined, role?: string, desligados?: ModulosDesligados): BlocoDef[] {
  return BLOCOS.filter((b) => b.visivel(p, role)
    && (!b.modulo || !desligados || empresaTemModulo(desligados, b.modulo))
    && (!b.algumModulo || !desligados || b.algumModulo.some((m) => empresaTemModulo(desligados, m))));
}

/** Preferência do usuário (por dispositivo, em cookie): ordem e blocos ocultos. */
export interface PreferenciaDashboard { ordem: BlocoId[]; ocultos: BlocoId[] }

export const COOKIE_DASHBOARD = "frivo_dashboard";
export const PREF_PADRAO: PreferenciaDashboard = { ordem: BLOCOS.map((b) => b.id), ocultos: [] };

/** Lê o cookie com tolerância: valor inválido/antigo vira o padrão; ids desconhecidos somem. */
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

export function serializarPreferencia(p: PreferenciaDashboard): string {
  return encodeURIComponent(JSON.stringify({ ordem: p.ordem, ocultos: p.ocultos }));
}

/**
 * Lista final de blocos a mostrar: só os permitidos, na ordem do usuário
 * (blocos novos que ele ainda não ordenou entram no fim), sem os ocultos.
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
