/**
 * VO-04 (cobertura do operacional): a lista de Clientes mostra o nome fantasia na coluna "Nome", mas ordenava pela
 * razão social. "Edifício Atrium Office" (razão social "Atrium Office Empreendimentos") ficava antes de "Casa & Estilo".
 * Agora a ordem por nome (e a ordem padrão) é pelo nome exibido, com a paginação certa.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { permissoesTotais } from "@/lib/permissoes";
import { nomeExibido, ordenarPorNomeExibido } from "@/lib/clientes/nome-exibido";
import type { Banco } from "./helpers/banco-memoria";

const db = vi.hoisted(() => ({ t: {}, escritas: [], seq: 0 }) as unknown as Banco);
vi.mock("@/lib/prisma", async () => {
  const { criarPrisma } = await import("./helpers/banco-memoria");
  return {
    prisma: criarPrisma(db, {
      cliente: () => ({ _count: { unidades: 0, ordensServico: 0, contratos: 0 }, responsavelTecnico: null, contatosCliente: [], marcadores: [] }),
    }),
  };
});
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/status-financeiro", async (orig) => ({ ...(await orig<object>()), calcularStatusFinanceiroEmLote: async () => ({}) }));
const url = vi.hoisted(() => ({ atual: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: () => {}, push: () => {}, refresh: () => {} }),
  usePathname: () => "/clientes", useSearchParams: () => new URLSearchParams(url.atual),
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
}));

const cli = (id: string, nome: string, nomeFantasia: string | null, empresaId = "e1") => ({ id, empresaId, nome, nomeFantasia, cpfCnpj: "", segmento: null, satisfacao: null, ativo: true });
beforeEach(() => {
  db.escritas = [];
  db.t = {
    cliente: [
      cli("c1", "Academia Movimento Fitness Ltda", "Academia Movimento"),
      cli("c2", "Atrium Office Empreendimentos S.A.", "Edifício Atrium Office"),
      cli("c3", "Casa & Estilo Móveis Ltda", "Casa & Estilo Móveis"),
      cli("c4", "Bruno Almeida", null),
      cli("c5", "Zeta Comércio", "ábaco Ferramentas"),
      cli("cB", "Aaa da outra empresa", null, "e2"),
    ],
    unidade: [], ordemServico: [], atividade: [], contrato: [], etiquetaCliente: [],
  };
  sessao.atual = { user: { id: "u1", name: "Zé", email: "ze@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais() } };
  url.atual = "";
});

const nomesDaLista = async (qs: string) => {
  url.atual = qs;
  const { default: P } = await import("@/app/(dashboard)/clientes/page");
  const h = renderToStaticMarkup(await P({ searchParams: Promise.resolve(Object.fromEntries(new URLSearchParams(qs))) }));
  return [...h.matchAll(/data-cartao="([^"]+)"/g)].map((m) => m[1]);
};

describe("VO-04: ordem da lista de Clientes pelo nome exibido", () => {
  it("o nome exibido é o fantasia; sem fantasia, a razão social", () => {
    expect(nomeExibido({ nome: "Atrium Office Empreendimentos S.A.", nomeFantasia: "Edifício Atrium Office" })).toBe("Edifício Atrium Office");
    expect(nomeExibido({ nome: "Bruno Almeida", nomeFantasia: null })).toBe("Bruno Almeida");
  });

  it("ordena sem diferença de acento e maiúscula, número como número, empate pelo id", () => {
    const l = [
      { id: "b", nome: "Loja 10" }, { id: "a", nome: "loja 2" }, { id: "c", nome: "Ábaco" }, { id: "e", nome: "Mesmo" }, { id: "d", nome: "Mesmo" },
    ];
    expect(ordenarPorNomeExibido(l, "asc").map((x) => x.id)).toEqual(["c", "a", "b", "d", "e"]);
    // no empate, o id em ordem crescente nas duas direções (como o desempate do banco)
    expect(ordenarPorNomeExibido(l, "desc").map((x) => x.id)).toEqual(["d", "e", "b", "a", "c"]);
  });

  it("a lista abre em ordem alfabética do nome que mostra, só da empresa da sessão", async () => {
    // ábaco (c5), Academia (c1), Bruno (c4), Casa (c3), Edifício (c2)
    expect(await nomesDaLista("")).toEqual(["c5", "c1", "c4", "c3", "c2"]);
  });

  it("clicar em Nome inverte; a paginação corta depois de ordenar", async () => {
    expect(await nomesDaLista("ordem=nome&dir=desc")).toEqual(["c2", "c3", "c4", "c1", "c5"]);
    expect(await nomesDaLista("ordem=nome&por=25")).toEqual(["c5", "c1", "c4", "c3", "c2"]);
  });

  it("as outras colunas continuam ordenando no banco (CPF/CNPJ)", async () => {
    db.t.cliente.forEach((c, i) => { c.cpfCnpj = `0${5 - i}`; });
    expect(await nomesDaLista("ordem=documento")).toEqual(["c5", "c4", "c3", "c2", "c1"]);
  });
});
