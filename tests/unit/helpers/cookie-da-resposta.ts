/**
 * O cookie da sessão gravado na resposta, como uma linha só. O Auth.js divide o token grande em nome.0, nome.1…: aqui os
 * pedaços voltam a ser um valor, com os atributos do primeiro. Só a limpeza (valor vazio) sai como veio.
 */
export function linhaDaSessao(res: { headers: Headers }, nome: string): string {
  const linhas = res.headers.getSetCookie().map((l) => {
    const [par, ...resto] = l.split(";");
    const i = par.indexOf("=");
    return { l, nome: par.slice(0, i), valor: par.slice(i + 1), resto: resto.join(";") };
  }).filter((c) => c.nome === nome || (c.nome.startsWith(`${nome}.`) && /^\d+$/.test(c.nome.slice(nome.length + 1))));
  const cheias = linhas.filter((c) => c.valor).sort((a, b) => a.nome.localeCompare(b.nome, "en", { numeric: true }));
  if (!cheias.length) return linhas.find((c) => c.nome === nome)?.l ?? "";
  return `${nome}=${cheias.map((c) => c.valor).join("")};${cheias[0].resto}`;
}
