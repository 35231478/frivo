/**
 * Decisões do Edione (17/12) no cadastro do cliente, contra PostgreSQL real (docs/varredura-16-12/operacional-2.md):
 *  - IN-10: o telefone, o celular e o e-mail do próprio cadastro se editam pela edição completa (PUT /api/clientes/[id]):
 *    grava, entra no Histórico do cadastro, confere o e-mail, só na empresa da sessão e só com "editar";
 *  - IN-20: inativar e reativar pela rota de sempre entram no Histórico com as frases novas (o código gravado fica).
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/clientes-decisoes-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import { fraseDaAlteracao } from "@/lib/clientes/alteracoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cli_decisoes_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

const ADMIN = { id: "u1", name: "Ana", email: "a@x.test", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null };

describe.skipIf(!URL_PG)("cliente: telefone, celular e e-mail do cadastro (PostgreSQL real)", () => {
  let prisma: any;

  async function chamar(metodo: "PUT" | "PATCH" | "DELETE", id: string, corpo?: unknown) {
    const mod = await import("@/app/api/clientes/[id]/route");
    const req = new NextRequest(`http://localhost/api/clientes/${id}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
    const res = await mod[metodo](req, { params: Promise.resolve({ id }) });
    return { status: res.status, json: await res.json().catch(() => null) };
  }

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=4`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await import("@/app/api/clientes/[id]/route");
    await prisma.empresa.create({ data: { id: "e1", nome: "Empresa Fictícia", cnpj: "12345678000190", email: "e1@x.test" } });
    await prisma.empresa.create({ data: { id: "e2", nome: "Outra Empresa Fictícia", cnpj: "98765432000110", email: "e2@x.test" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.test", senha: "x" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Clínica Fictícia Ltda", cpfCnpj: "11222333000181", tipoPessoa: "JURIDICA", telefone: "6233334444" } });
    await prisma.cliente.create({ data: { id: "c2", empresaId: "e2", nome: "Cliente da Outra Ltda", cpfCnpj: "11444777000161", tipoPessoa: "JURIDICA", email: "fica@outra.exemplo" } });
    sessao.atual = { user: ADMIN };
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  // O que a tela de edição manda ao salvar (com os três campos de contato do cadastro)
  const doFormulario = (extra: Record<string, unknown> = {}) => ({
    tipoPessoa: "JURIDICA", nome: "Clínica Fictícia Ltda", cpfCnpj: "11222333000181", statusFinanceiro: "ADIMPLENTE", ativo: true,
    emailsFaturamento: [], telefone: "6233334444", celular: "", email: "", ...extra,
  });

  it("grava o telefone, o celular e o e-mail, e o Histórico do cadastro guarda o de e para", async () => {
    sessao.atual = { user: ADMIN };
    const r = await chamar("PUT", "c1", doFormulario({ telefone: "(62) 3222-1111", celular: "(62) 99999-0000", email: "Recepcao@Clinica.Exemplo" }));
    expect(r.status).toBe(200);
    const c = await prisma.cliente.findUnique({ where: { id: "c1" } });
    expect([c.telefone, c.celular, c.email]).toEqual(["(62) 3222-1111", "(62) 99999-0000", "recepcao@clinica.exemplo"]);
    const h = await prisma.clienteAlteracao.findFirst({ where: { clienteId: "c1", acao: "ATUALIZADO" }, orderBy: { criadoEm: "desc" } });
    expect(h.empresaId).toBe("e1");
    expect((h.alteracoes as any[]).map((a) => [a.campo, a.de, a.para])).toEqual([
      ["email", null, "recepcao@clinica.exemplo"], ["telefone", "6233334444", "(62) 3222-1111"], ["celular", null, "(62) 99999-0000"],
    ]);
  });

  it("e-mail inválido: 400 no campo, nada muda", async () => {
    sessao.atual = { user: ADMIN };
    const r = await chamar("PUT", "c1", doFormulario({ email: "recepcao@" }));
    expect(r.status).toBe(400);
    expect(r.json.campos).toMatchObject({ email: "E-mail inválido: confira o endereço." });
    expect((await prisma.cliente.findUnique({ where: { id: "c1" } })).email).toBe("recepcao@clinica.exemplo");
  });

  it("só na empresa da sessão: o cliente de outra empresa não é encontrado e não muda", async () => {
    sessao.atual = { user: ADMIN };
    const r = await chamar("PUT", "c2", doFormulario({ nome: "Cliente da Outra Ltda", cpfCnpj: "11444777000161", email: "trocado@x.exemplo" }));
    expect(r.status).toBe(404);
    expect((await prisma.cliente.findUnique({ where: { id: "c2" } })).email).toBe("fica@outra.exemplo");
  });

  it("só com Clientes › Editar (a mesma permissão da edição completa)", async () => {
    sessao.atual = { user: { ...ADMIN, role: "OPERADOR", permissoes: montarPermissoes({ clientes: ["visualizar"] }) } };
    const r = await chamar("PUT", "c1", doFormulario({ email: "outro@clinica.exemplo" }));
    expect(r.status).toBe(403);
    expect((await prisma.cliente.findUnique({ where: { id: "c1" } })).email).toBe("recepcao@clinica.exemplo");
  });

  it("IN-20: inativar e reativar entram no Histórico como inativou e reativou (o código gravado fica)", async () => {
    sessao.atual = { user: ADMIN };
    expect((await chamar("DELETE", "c1")).status).toBe(200);
    expect((await chamar("PATCH", "c1", { ativo: true })).status).toBe(200);
    const h = await prisma.clienteAlteracao.findMany({ where: { clienteId: "c1", acao: { in: ["ARQUIVADO", "DESARQUIVADO"] } }, orderBy: { criadoEm: "asc" } });
    expect(h.map((x: any) => x.acao)).toEqual(["ARQUIVADO", "DESARQUIVADO"]);
    expect(h.map((x: any) => fraseDaAlteracao(x.acao, x.usuarioNome))).toEqual(["Ana inativou o cliente", "Ana reativou o cliente"]);
    expect((h[0].alteracoes as any[])[0]).toMatchObject({ campo: "ativo", de: "Ativo", para: "Inativo" });
  });
});
