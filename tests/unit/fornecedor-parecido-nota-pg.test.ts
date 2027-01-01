/**
 * O fornecedor da nota com o nome quase igual ao de um cadastro: a nota sugere juntar, e nada se junta sozinho.
 *  - "Ltda", "ME", "S.A." e uma letra trocada contam como parecido; dois CNPJs diferentes, inativo, cliente e outra
 *    empresa, não; importar a nota não junta nem muda o cadastro antigo;
 *  - juntar, pela janela que já existe, leva a nota para um cadastro só, e a sugestão some;
 *  - a tela da nota mostra a sugestão; o botão, só para quem pode juntar.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_forn_parecido_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const XML = readFileSync(path.join(__dirname, "fixtures/nfe/nfe-4800-refrigas.xml"), "utf8"); // REFRIGAS DISTRIBUIDORA DE GASES LTDA
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams(),
  notFound: () => { throw new Error("404"); }, redirect: (u: string) => { throw new Error(u); },
}));

describe.skipIf(!URL_PG)("fornecedor parecido na nota (PostgreSQL real)", () => {
  let prisma: any, daNota = "", notaId = "";
  const logar = (sem: [string, string][] = []) => {
    const p = permissoesTotais() as any;
    for (const [m, a] of sem) p[m] = { ...p[m], [a]: false };
    sessao.atual = { user: { id: "u1", name: "Ana", email: "ana@x.test", empresaId: "e1", role: "OPERADOR", permissoes: p } };
  };
  const sugestao = async (id: string) => (await import("@/lib/compras/fornecedor-parecido-server")).fornecedorParecido("e1", id);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Modelo", cnpj: "12345678000190", email: "a@x.test" }, { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "b@x.test" }] });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@x.test", senha: "x" } });
    await prisma.fornecedor.createMany({ data: [
      { id: "antigo", empresaId: "e1", nome: "Refrigas Distribuidora de Gases" },
      { id: "deOutra", empresaId: "e2", nome: "Refrigas Distribuidora de Gases" },
    ] });
    logar();
  }, 120_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("a nota chega com \"Ltda\": sugere o cadastro antigo e não junta nada", async () => {
    const { importarNota } = await import("@/lib/compras/notas");
    const r = await importarNota({ empresaId: "e1", usuarioId: "u1", xml: XML });
    notaId = r.nota.id; daNota = r.fornecedor.id;
    expect(daNota).not.toBe("antigo");
    expect(await sugestao(daNota)).toMatchObject({ daNota: { chave: `f:${daNota}` }, parecido: { chave: "f:antigo", nome: "Refrigas Distribuidora de Gases", motivos: ["nome"] } });
    expect(await prisma.fornecedor.findUnique({ where: { id: "antigo" } })).toMatchObject({ ativo: true, documento: null });
    expect(await prisma.fornecedor.count({ where: { empresaId: "e1" } })).toBe(2);
  });

  it("uma letra trocada também; outro CNPJ, inativo e quem é só cliente, não", async () => {
    const caso = async (data: object) => {
      await prisma.fornecedor.update({ where: { id: "antigo" }, data });
      return (await sugestao(daNota))?.parecido.motivos ?? null;
    };
    expect(await caso({ nome: "Refrigaz Distribuidora de Gases ME" })).toEqual(["nome-parecido"]);
    expect(await caso({ nome: "Refrigas Distribuidora de Gases S.A.", documento: "45997418000153" })).toBeNull();
    expect(await caso({ documento: null, ativo: false })).toBeNull();
    const c = await prisma.cliente.create({ data: { empresaId: "e1", nome: "Refrigas Distribuidora de Gases" } });
    expect(await sugestao(daNota)).toBeNull();
    await prisma.cliente.delete({ where: { id: c.id } });
    expect(await caso({ ativo: true, nome: "Refrigas Distribuidora de Gases" })).toEqual(["nome"]);
  });

  it("a tela da nota mostra a sugestão; o botão, só para quem pode juntar", async () => {
    const { FornecedorParecido } = await import("@/components/compras/fornecedor-parecido");
    const s = (await sugestao(daNota))!;
    const html = (podeJuntar: boolean) => renderToStaticMarkup(createElement(FornecedorParecido, { sugestao: s, podeJuntar }));
    expect(html(true).replace(/<[^>]+>/g, "")).toContain("Fornecedor parecido no cadastro: Refrigas Distribuidora de Gases Mesmo nomeJuntar cadastros");
    expect(html(false)).not.toContain("Juntar cadastros");
    const pagina = (await import("@/app/(dashboard)/estoque/notas/[id]/page")).default;
    const achar = (no: any): any => {
      if (!no || typeof no !== "object") return null;
      if (Array.isArray(no)) { for (const x of no) { const r = achar(x); if (r) return r; } return null; }
      return no.type === FornecedorParecido ? no.props : achar(no.props?.children);
    };
    const abrir = async () => achar(await pagina({ params: Promise.resolve({ id: notaId }) }));
    expect(await abrir()).toMatchObject({ podeJuntar: true, sugestao: { parecido: { chave: "f:antigo" } } });
    logar([["clientes", "excluir"]]);
    expect(await abrir()).toMatchObject({ podeJuntar: false });
    logar();
  });

  it("juntar pela janela leva a nota para um cadastro só, e a sugestão some", async () => {
    const { juntarCadastros } = await import("@/lib/clientes/juntar-server");
    expect(await juntarCadastros({ empresaId: "e1", usuarioId: "u1", usuarioNome: "Ana" }, `f:${daNota}`, "f:antigo")).toMatchObject({ ok: true });
    expect((await prisma.notaCompra.findUnique({ where: { id: notaId } })).fornecedorId).toBe(daNota);
    expect(await sugestao(daNota)).toBeNull();
  });
});
