/**
 * SEG-01 — o colaborador ligado ao login. Regras puras (sem banco), usadas no login (lib/auth) e na conferência da
 * sessão a cada leitura (lib/sessao-ativa).
 *
 * Demitir ou inativar o colaborador muda o cadastro do COLABORADOR, não o do login. Sem estas regras, o login do app
 * (papel TECNICO, ligado pelo e-mail) seguia entrando, e a sessão aberta no celular seguia valendo com o técnico no
 * token. Agora: colaborador inativo, demitido ou apagado → a sessão que o traz cai, e o login do app não entra.
 */

/** O login do app (papel TECNICO) só existe para o colaborador: sem colaborador ativo ligado, não entra. */
export function loginDoAppSemColaborador(role: string | null | undefined, tecnicoAtivo: { id: string } | null | undefined): boolean {
  return role === "TECNICO" && !tecnicoAtivo;
}

/**
 * A sessão traz um colaborador (token.tecnicoId) que não está mais ativo nesta empresa? `ativo` é o que o banco diz
 * agora: null = o token não traz colaborador (nada a conferir); false = inativo, demitido, apagado ou de outra empresa.
 */
export function colaboradorDaSessaoEncerrado(ativo: boolean | null): boolean {
  return ativo === false;
}
