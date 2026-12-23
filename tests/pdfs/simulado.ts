/** O banco e a sessão simulados: as páginas de impressão de verdade rodam com os dados fictícios de cada caso */
type Linhas = Record<string, unknown>;
let tabelas: Linhas = {};
export const comTabelas = (t: Linhas) => { tabelas = t; };
export const tabela = (nome: string) => tabelas[nome];
const modelo = (nome: string) => new Proxy({}, {
  get: (_t, op: string) => async () => {
    const v = tabelas[nome];
    if (op === "findMany" || op === "groupBy") return Array.isArray(v) ? v : [];
    if (op === "count") return Array.isArray(v) ? v.length : 0;
    if (op === "aggregate") return { _sum: {}, _count: 0, _max: {}, _min: {} };
    if (op.startsWith("find")) return (Array.isArray(v) ? v[0] : v) ?? null;
    return {};
  },
});
export const prisma: any = new Proxy({}, {
  get: (_t, k: string) => k === "then" ? undefined : k.startsWith("$") ? async () => [] : modelo(k),
});
export const sessao = { user: { id: "u1", name: "Pessoa Teste", empresaId: "e1", role: "ADMIN", permissoes: null, modulos: null } };
