// ROBÔ DE ISOLAMENTO: nomes combinados entre o seed (seed-isolamento.ts) e o robô (isolamento.mjs). Nada aqui é real.

/** As duas empresas fictícias (CNPJ de teste, dígitos válidos). */
export const CANARIOS = { A: { cnpj: "34028316000103" }, B: { cnpj: "33000167000101" } };

/** O vendedor não é perfil pronto: é o Personalizado mais comum (vende, vê só os próprios, sem custo e sem financeiro). */
export const PERMISSOES_VENDEDOR = {
  dashboard: ["visualizar"], clientes: ["visualizar", "criar", "editar"], equipamentos: ["visualizar"], calendario: ["visualizar"],
  orcamentos: ["visualizar", "criar", "editar", "verSoProprios"], contratos: ["visualizar"],
};

/** Um usuário por perfil. `preset` = o perfil pronto de lib/permissoes.ts; NADA = nenhuma permissão; VENDEDOR = PERMISSOES_VENDEDOR; VENDAS, ATENDIMENTO e ALMOXARIFE = os prontos de lib/empresa/padroes.ts. */
export const PERFIS_CANARIO = [
  { id: "administrador", nome: "Administrador", preset: "TUDO" },
  { id: "gestor", nome: "Gestor", preset: "SUPERVISOR" },
  { id: "financeiro", nome: "Financeiro", preset: "FINANCEIRO" },
  { id: "atendente", nome: "Atendente", preset: "ADMINISTRATIVO" },
  { id: "vendedor", nome: "Vendedor", preset: "VENDEDOR" },
  { id: "vendas", nome: "Vendas", preset: "VENDAS" },
  { id: "atendimento", nome: "Atendimento", preset: "ATENDIMENTO" },
  { id: "almoxarife", nome: "Almoxarife", preset: "ALMOXARIFE" },
  { id: "auxiliar", nome: "Auxiliar", preset: "AUXILIAR" },
  { id: "tecnico", nome: "Técnico", preset: "TECNICO" },
  { id: "contador", nome: "Contador", preset: "CONTADOR" },
  { id: "semnada", nome: "Sem permissão", preset: "NADA" },
];

/** @param {"A" | "B"} k @param {string} perfil */
export const emailCanario = (k, perfil) => `${perfil}.${k.toLowerCase()}@canario.exemplo`;
/** @param {"A" | "B"} k @param {string} modelo */
export const idCanario = (k, modelo) => `can${k.toLowerCase()}0${modelo}`;
/** @param {"A" | "B"} k */
export const marcaCanario = (k) => `CANARIO_${k}`;
