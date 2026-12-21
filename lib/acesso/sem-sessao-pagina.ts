/**
 * Página do escritório sem sessão: para onde ir (lib/acesso/exigir-sessao › exigirSessao).
 *
 * Puro e sem dependência do Node: o middleware (Edge) usa o mesmo nome de cabeçalho.
 *
 * Por que /sessao-encerrada e não /login direto: quando o servidor recusa a sessão (usuário inativado, "Sair" em
 * outro lugar, senha trocada), o cookie ainda parece válido para o middleware, que só lê o JWT. Indo direto para
 * /login, o middleware devolveria a pessoa para /inicio (quem "está logado" não vê o login) e ela nunca chegaria
 * ao formulário. /sessao-encerrada apaga o cookie e abre o login com o endereço pedido (`callbackUrl`).
 */

/** Cabeçalho que o middleware grava na requisição com o endereço pedido (caminho + busca). */
export const CABECALHO_CAMINHO = "x-frivo-caminho";

const TAMANHO_MAXIMO = 2000;

/**
 * Só caminho LOCAL: começa com "/" e não com "//" nem "/\" (o navegador lê os dois como outro site), sem espaço
 * nem caractere de controle. Qualquer outra coisa vira null (o login segue para a tela inicial).
 */
export function caminhoLocal(valor: string | null | undefined): string | null {
  const v = valor ?? "";
  if (!v.startsWith("/") || v.startsWith("//") || v.startsWith("/\\")) return null;
  if (v.length > TAMANHO_MAXIMO || /[\s\u0000-\u001f\u007f]/.test(v)) return null;
  return v;
}

/** O endereço de /sessao-encerrada que volta para `caminho` depois do login (sem caminho válido: só o login). */
export function destinoSemSessao(caminho: string | null | undefined): string {
  const local = caminhoLocal(caminho);
  return local ? `/sessao-encerrada?callbackUrl=${encodeURIComponent(local)}` : "/sessao-encerrada";
}
