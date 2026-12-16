/**
 * Locais do cliente (anotação do Edione, 07/12): CNPJ do local, razão social, fantasia e contato responsável.
 * PostgreSQL real.
 *  - criar e editar um local gravam o CNPJ formatado, a razão social, a fantasia e o contato responsável;
 *  - CNPJ inválido é recusado no campo;
 *  - contato de outro cliente (ou inativo) é recusado no campo;
 *  - inativar o contato não apaga o local: o responsável fica vazio só se o contato for excluído (SET NULL).
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/locais-cnpj-contato-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_locais_cnpj_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(async () => ({ user: { id: "u1", empresaId: "e1", role: "ADMIN", permissoes: null } })),
}));

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Locais: CNPJ e contato responsável (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictício", cnpj: "12.345.678/0001-90", email: "e@x.test" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Rede Fictícia Ltda", cpfCnpj: "11222333000181" } });
    await prisma.cliente.create({ data: { id: "c2", empresaId: "e1", nome: "Outra Fictícia Ltda", cpfCnpj: "11444777000161" } });
    await prisma.contatoCliente.create({ data: { id: "ct1", empresaId: "e1", clienteId: "c1", nome: "Paula Fictícia", ativo: true } });
    await prisma.contatoCliente.create({ data: { id: "ct2", empresaId: "e1", clienteId: "c2", nome: "Rafael Fictício", ativo: true } });
    await prisma.contatoCliente.create({ data: { id: "ct3", empresaId: "e1", clienteId: "c1", nome: "Inativo Fictício", ativo: false } });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  async function criar(corpo: Record<string, unknown>) {
    const { POST } = await import("@/app/api/unidades/route");
    const res = await POST(new NextRequest("http://localhost/api/unidades", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clienteId: "c1", nome: "Filial", ...corpo }),
    }));
    return { status: res.status, corpo: await res.json() };
  }
  async function editar(id: string, corpo: Record<string, unknown>) {
    const { PUT } = await import("@/app/api/unidades/[id]/route");
    const res = await PUT(new NextRequest(`http://localhost/api/unidades/${id}`, {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clienteId: "c1", nome: "Filial", ...corpo }),
    }), { params: Promise.resolve({ id }) });
    return { status: res.status, corpo: await res.json() };
  }

  it("cria o local com CNPJ formatado, razão social, fantasia e contato do cliente", async () => {
    const r = await criar({ cnpj: "11222333000262", razaoSocial: "Rede Fictícia Ltda", nomeFantasia: "Loja Centro", contatoResponsavelId: "ct1" });
    expect(r.status).toBe(201);
    expect(r.corpo).toMatchObject({ cnpj: "11.222.333/0002-62", razaoSocial: "Rede Fictícia Ltda", nomeFantasia: "Loja Centro", contatoResponsavelId: "ct1" });
  });

  it("CNPJ inválido é recusado no campo", async () => {
    const r = await criar({ cnpj: "11222333000100" });
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.corpo)).toContain("CNPJ inválido");
  });

  it("campos vazios gravam nulo (sem CNPJ e sem responsável)", async () => {
    const r = await criar({ cnpj: "", razaoSocial: "", nomeFantasia: "", contatoResponsavelId: "" });
    expect(r.status).toBe(201);
    expect(r.corpo).toMatchObject({ cnpj: null, razaoSocial: null, nomeFantasia: null, contatoResponsavelId: null });
  });

  it("contato de outro cliente ou inativo é recusado, na criação e na edição", async () => {
    const outro = await criar({ contatoResponsavelId: "ct2" });
    expect(outro.status).toBe(400);
    expect(JSON.stringify(outro.corpo)).toContain("Escolha um contato deste cliente.");
    expect((await criar({ contatoResponsavelId: "ct3" })).status).toBe(400);

    const ok = await criar({});
    const e = await editar(ok.corpo.id, { contatoResponsavelId: "ct2" });
    expect(e.status).toBe(400);
    const bom = await editar(ok.corpo.id, { contatoResponsavelId: "ct1", cnpj: "11.222.333/0002-62" });
    expect(bom.status).toBe(200);
    expect(bom.corpo).toMatchObject({ contatoResponsavelId: "ct1", cnpj: "11.222.333/0002-62" });
  });

  it("excluir o contato deixa o local sem responsável (o local fica)", async () => {
    await prisma.contatoCliente.create({ data: { id: "ct9", empresaId: "e1", clienteId: "c1", nome: "Temporário Fictício", ativo: true } });
    const r = await criar({ nome: "Depósito", contatoResponsavelId: "ct9" });
    await prisma.contatoCliente.delete({ where: { id: "ct9" } });
    const u = await prisma.unidade.findUnique({ where: { id: r.corpo.id } });
    expect(u).toMatchObject({ nome: "Depósito", contatoResponsavelId: null });
  });
});
