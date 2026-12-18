// ROBÔ DE PERMISSÕES — nomes e e-mails combinados entre o seed (seed-permissoes.ts) e o robô (permissoes.mjs).
// Nenhuma senha aqui: todos entram com a senha de demonstração do seed.

/** "so" = perfil com só a permissão; "menos" = perfil com todas, menos ela. */
export function emailPermissao(tipo, modulo, acao) {
  const limpo = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return `perm.${tipo}.${limpo(modulo)}.${limpo(acao)}@robo.exemplo`;
}

export const EMAIL_SEM_NADA = "perm.sem-nada@robo.exemplo";

/** A segunda empresa: os usuários da demonstração (empresa A) não podem alcançar nada dela. */
export const EMPRESA_B = { nome: "Robô Empresa B", cnpj: "11222333000181", email: "contato@empresa-b.robo.exemplo", admin: "admin@empresa-b.robo.exemplo" };

/** Contato do portal que o robô bloqueia no meio da sessão (tem que cair na hora). */
export const ROBO_PORTAL_BLOQUEADO = { nome: "Beto Bloqueado (robô)", email: "portal.bloqueado.robo@cliente-demo.exemplo" };
