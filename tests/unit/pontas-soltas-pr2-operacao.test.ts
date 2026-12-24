/**
 * Pontas soltas do escritório (05/12), PR 2, Operação e comercial — as regras do servidor (dados fictícios; as telas
 * estão em pontas-soltas-pr2-operacao-ui):
 *  - O1: /ordens/etapas com o mesmo escopo "Ver só os próprios" da lista de OS (filtroOrdens);
 *  - O3: o "Editar" do detalhe do orçamento só com "Orçamentos › Editar";
 *  - O4: /orcamentos/[id]/editar sem "Orçamentos › Editar" volta para o detalhe (como /orcamentos/novo);
 *  - O6: GET /api/ordens com o mesmo corpo (as 100 mais recentes) e o cabeçalho que avisa o corte.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import { filtroOrdens } from "@/lib/escopo/proprios";

const sessao = vi.hoisted(() => ({ user: null as any }));
const db = vi.hoisted(() => ({
  osPrazo: { count: (() => 0) as any, findMany: (() => []) as any },
  prazoTemplate: { findMany: (() => []) as any },
  orcamento: { findFirst: (() => null) as any },
  ordemServico: { findMany: (() => []) as any },
}));
const nav = vi.hoisted(() => ({ redirect: (() => {}) as any, notFound: (() => {}) as any }));

vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/auth", () => ({ auth: async () => sessao }));
vi.mock("@/lib/prazo-server", () => ({ marcarPrazosVencidos: async () => {}, OS_DE_PE: { status: { not: "CANCELADA" } } }));
vi.mock("@/lib/modulos/pagina", () => ({ exigirModuloNaPagina: async () => sessao }));
vi.mock("@/lib/escopo/proprios-server", () => ({ noEscopo: async () => true }));
vi.mock("@/components/forms/orcamento-form", () => ({ OrcamentoForm: () => null }));
vi.mock("@/lib/permissoes-server", () => ({ exigirPermissao: async () => ({ erro: false, session: sessao }) }));
vi.mock("@/lib/tecnico/painel", () => ({ bloqueioPainelTecnico: () => null }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => nav.redirect(url),
  notFound: () => nav.notFound(),
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

const raiz = join(__dirname, "..", "..");
const ler = (p: string) => readFileSync(join(raiz, p), "utf8");

const restrito = { id: "u-vend", role: "OPERADOR", empresaId: "emp-1", permissoes: montarPermissoes({ ordens: ["visualizar", "verSoProprios"], orcamentos: ["visualizar"] }) };
const livre = { id: "u-livre", role: "OPERADOR", empresaId: "emp-1", permissoes: montarPermissoes({ ordens: ["visualizar"], orcamentos: ["visualizar", "editar"] }) };

beforeEach(() => {
  db.osPrazo.count = vi.fn(async () => 0);
  db.osPrazo.findMany = vi.fn(async () => []);
  db.prazoTemplate.findMany = vi.fn(async () => []);
  db.orcamento.findFirst = vi.fn(async () => null);
  db.ordemServico.findMany = vi.fn(async () => []);
  nav.redirect = vi.fn((url: string) => { throw new Error(`REDIRECT ${url}`); });
  nav.notFound = vi.fn(() => { throw new Error("NOT_FOUND"); });
});

describe("O1: Etapas com prazo com o escopo 'Ver só os próprios'", () => {
  it("quem só vê os próprios: a leitura da ordem (que dá o total) e a da página levam o filtro das OS (o mesmo da lista de OS)", async () => {
    sessao.user = restrito;
    const { default: Pagina } = await import("@/app/(dashboard)/ordens/etapas/page");
    await Pagina({ searchParams: Promise.resolve({}) });
    const where = (db.osPrazo.findMany as any).mock.calls[0][0].where;
    expect(where.ordemServico).toEqual({ AND: [{ empresaId: "emp-1", status: { not: "CANCELADA" } }, filtroOrdens(restrito)] });
    expect(JSON.stringify(where.ordemServico)).toContain("u-vend");
    expect((db.osPrazo.findMany as any).mock.calls[1][0].where.AND[0]).toEqual(where);
  });

  it("sem a marca: só a empresa, como antes", async () => {
    sessao.user = livre;
    const { default: Pagina } = await import("@/app/(dashboard)/ordens/etapas/page");
    await Pagina({ searchParams: Promise.resolve({ status: "ATRASADO" }) });
    const where = (db.osPrazo.findMany as any).mock.calls[0][0].where;
    expect(where).toEqual({ ordemServico: { empresaId: "emp-1", status: { not: "CANCELADA" } }, status: "ATRASADO" });
  });
});

describe("O3: as ações de edição do detalhe do orçamento só com 'Orçamentos › Editar'", () => {
  it("podeEditar exige o rascunho E a permissão (o mesmo valor vai às ações e aos anexos)", () => {
    const src = ler("app/(dashboard)/orcamentos/[id]/page.tsx");
    expect(src).toMatch(/const podeEditar = orcamento\.status === "RASCUNHO" && pode\([^)]*"orcamentos", "editar"/);
    expect(src).toContain("podeEditar={podeEditar}");
    expect(src).toContain("editavel={podeEditar}");
  });
});

describe("O4: editar orçamento sem a permissão volta ao detalhe", () => {
  it("sem 'Orçamentos › Editar': redireciona para /orcamentos/[id] antes de ler o orçamento", async () => {
    sessao.user = { ...restrito, permissoes: montarPermissoes({ orcamentos: ["visualizar", "criar"] }) };
    const { default: Pagina } = await import("@/app/(dashboard)/orcamentos/[id]/editar/page");
    await expect(Pagina({ params: Promise.resolve({ id: "orc-9" }) })).rejects.toThrow("REDIRECT /orcamentos/orc-9");
    expect(db.orcamento.findFirst).not.toHaveBeenCalled();
  });

  it("com a permissão: segue para o formulário (aqui, o orçamento inexistente dá 404 como antes)", async () => {
    sessao.user = livre;
    const { default: Pagina } = await import("@/app/(dashboard)/orcamentos/[id]/editar/page");
    await expect(Pagina({ params: Promise.resolve({ id: "orc-9" }) })).rejects.toThrow("NOT_FOUND");
    expect(nav.redirect).not.toHaveBeenCalled();
    expect(db.orcamento.findFirst).toHaveBeenCalled();
  });

  it("o mesmo padrão de /orcamentos/novo (pode + redirect)", () => {
    expect(ler("app/(dashboard)/orcamentos/novo/page.tsx")).toMatch(/if \(!pode\([^)]*"orcamentos", "criar"[^)]*\)\) redirect\(/);
    expect(ler("app/(dashboard)/orcamentos/[id]/editar/page.tsx")).toMatch(/if \(!pode\([^)]*"orcamentos", "editar"[^)]*\)\) redirect\(`\/orcamentos\/\$\{id\}`\)/);
  });
});

describe("O6: GET /api/ordens avisa o corte sem mudar o corpo", () => {
  const os = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `os-${i}`, numero: `OS-${i}` }));
  const pedir = async (qs = "?clienteId=cli-1") => {
    sessao.user = { ...livre, permissoes: permissoesTotais() };
    const { GET } = await import("@/app/api/ordens/route");
    return GET(new Request(`http://x/api/ordens${qs}`) as any);
  };

  it("mais de 100: devolve as 100 mais recentes e o cabeçalho X-Lista-Cortada", async () => {
    db.ordemServico.findMany = vi.fn(async () => os(101));
    const r = await pedir();
    const corpo = await r.json();
    expect(corpo).toHaveLength(100);
    expect(corpo[0].id).toBe("os-0");
    expect(r.headers.get("X-Lista-Cortada")).toBe("100");
    expect((db.ordemServico.findMany as any).mock.calls[0][0].take).toBe(101);
  });

  it("até 100: o corpo inteiro e sem o cabeçalho", async () => {
    db.ordemServico.findMany = vi.fn(async () => os(100));
    const r = await pedir();
    expect(await r.json()).toHaveLength(100);
    expect(r.headers.get("X-Lista-Cortada")).toBeNull();
  });

  it("a aba Atendimento lê o mesmo nome de cabeçalho que a rota manda", () => {
    const nome = /CABECALHO_LISTA_CORTADA = "([^"]+)"/;
    expect(ler("components/forms/atendimento-cliente.tsx").match(nome)?.[1]).toBe(ler("app/api/ordens/route.ts").match(nome)?.[1]);
  });
});
