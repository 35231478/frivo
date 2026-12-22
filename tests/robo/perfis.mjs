// ROBÔ DE VARREDURA — os perfis (todos do seed de QA: scripts/vendas/seed-demo.ts + tests/robo/seed-robo.ts).
// Nenhuma senha real: todos entram com a senha de demonstração (SENHA_DEMO de scripts/vendas/demo-dados.ts).
import { ROBO_FINANCEIRO, ROBO_GESTOR, ROBO_PORTAL_ADMIN, ROBO_PORTAL_LOCAL } from "./seguranca.mjs";

export const SENHA_DEMO = "demo-prints-polar"; // = scripts/vendas/demo-dados.ts (o seed de demonstração)

/**
 * areas: quais rotas o perfil percorre (rotas.mjs, areaDaRota). explorar: em quais rotas ele clica em tudo (as outras
 * só passam pelas checagens de tela). telasDeClique: em quais larguras clica no completo (as checagens rodam sempre nas
 * duas); telasDeCliqueRapido: no rápido (PR). Os quatro perfis do escritório clicam no computador (1440) e no celular
 * (390) de madrugada; no PR, cada largura fica com um perfil, para caber no prazo.
 * principais: o subconjunto rápido (PR).
 */
export const PERFIS = [
  {
    id: "admin", nome: "Administrador", login: "/login", email: "marina@polarclima.exemplo",
    areas: ["interno"], explorar: () => true, telasDeClique: ["1440", "390"], telasDeCliqueRapido: ["1440"], cadastros: true,
    principais: ["/dashboard", "/ordens", "/clientes", "/orcamentos", "/equipamentos", "/contratos", "/configuracoes"],
  },
  {
    id: "financeiro", nome: "Financeiro", login: "/login", email: ROBO_FINANCEIRO.email,
    // clica em tudo o que o perfil alcança (o que é de outro perfil cai em /sem-permissao e conta como previsto)
    areas: ["interno"], explorar: () => true, telasDeClique: ["1440", "390"], telasDeCliqueRapido: ["390"],
    principais: ["/financeiro", "/financeiro/contas-receber", "/financeiro/contas-pagar", "/financeiro/fluxo-caixa"],
  },
  {
    // o operacional sem o financeiro (preset Supervisor; o mesmo usuário do app do gestor)
    id: "supervisor", nome: "Supervisor", login: "/login", email: ROBO_GESTOR.email,
    areas: ["interno"], explorar: () => true, telasDeClique: ["1440", "390"], telasDeCliqueRapido: ["1440"],
    principais: ["/dashboard", "/ordens", "/calendario", "/clientes"],
  },
  {
    id: "tecnico", nome: "Técnico (app)", login: "/login", email: "rafael@polarclima.exemplo",
    areas: ["tecnico"], explorar: () => true, telasDeClique: ["390", "1440"], limiteCliques: 90, telasDeCliqueRapido: ["390"],
    principais: ["/tecnico"],
  },
  {
    id: "portal-admin", nome: "Portal: contato administrador", login: "/portal/login", email: ROBO_PORTAL_ADMIN.email,
    areas: ["portal"], explorar: () => true, telasDeClique: ["1440", "390"], telasDeCliqueRapido: ["1440"],
    principais: ["/portal/dashboard", "/portal/chamados", "/portal/equipamentos", "/portal/financeiro"],
  },
  {
    id: "portal-local", nome: "Portal: contato de um local", login: "/portal/login", email: ROBO_PORTAL_LOCAL.email,
    areas: ["portal"], explorar: () => true, telasDeClique: ["1440", "390"], telasDeCliqueRapido: ["1440"],
    principais: ["/portal/dashboard", "/portal/chamados"],
  },
  {
    id: "publico", nome: "Visitante (sem login)", login: null,
    areas: ["publico", "portal-entrada"], explorar: () => true, telasDeClique: ["1440"], tokensInexistentes: true,
    principais: ["/login", "/portal/login"],
  },
];
