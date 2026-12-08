/**
 * QA-27: o mesmo contato (mesmo nome e mesmo e-mail, ou mesmo nome e mesmo telefone) não entra duas vezes no mesmo
 * cliente: nem ao cadastrar (POST), nem ao editar (PUT da edição completa e PATCH da edição no contexto).
 *  - regra pura: lib/clientes/contato-repetido.ts;
 *  - rotas com PostgreSQL real: PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/qa27-contato-repetido-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { contatoRepetido, mensagemContatoRepetido, repeteContato } from "@/lib/clientes/contato-repetido";

describe("regra: o que é o mesmo contato", () => {
  const julia = { nome: "Júlia Prado", email: "julia.vitta@ficticio.test", telefone: "(19) 99876-5432" };
  it("mesmo nome (sem diferença de acento, caixa e espaços) e mesmo e-mail ou telefone", () => {
    expect(repeteContato({ nome: "julia  prado", email: "JULIA.VITTA@ficticio.test" }, julia)).toBe("e-mail");
    expect(repeteContato({ nome: "Júlia Prado", whatsapp: "+55 19 99876-5432" }, julia)).toBe("telefone");
    expect(repeteContato({ nome: "Júlia Prado", telefone: "19 9876-5432" }, julia)).toBe("telefone"); // sem o 9 da frente
  });
  it("não é o mesmo: nome diferente (caixa compartilhada), ou só o nome igual", () => {
    expect(repeteContato({ nome: "Carla Souza", email: julia.email }, julia)).toBeNull();
    expect(repeteContato({ nome: "Júlia Prado" }, julia)).toBeNull();
    expect(repeteContato({ nome: "Júlia Prado", email: "outra@ficticio.test" }, julia)).toBeNull();
  });
  it("o ativo antes do inativo; na edição, ignora o próprio; a frase diz o que fazer", () => {
    const lista = [{ id: "i", ...julia, ativo: false }, { id: "a", ...julia, ativo: true }];
    expect(contatoRepetido(julia, lista)?.contato.id).toBe("a");
    expect(contatoRepetido(julia, [lista[1]], "a")).toBeNull();
    expect(mensagemContatoRepetido({ contato: lista[1], campo: "e-mail" })).toBe("Este cliente já tem o contato Júlia Prado com este e-mail. Edite o contato que já existe.");
    expect(mensagemContatoRepetido({ contato: lista[0], campo: "telefone" }))
      .toBe("Este cliente já tem o contato Júlia Prado com este telefone. Ele está inativo: reative em \"Inativos\", no fim da lista de contatos, em vez de cadastrar de novo.");
  });
});

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_qa27_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

async function rota(caminho: string, metodo: string, corpo: unknown, params: Record<string, string>) {
  const mod = await import(/* @vite-ignore */ `@/app/${caminho}/route`);
  const req = new NextRequest("https://app.exemplo.com/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const CRIAR = "api/clientes/[id]/contatos";
const EDITAR = "api/clientes/[id]/contatos/[contatoId]";

describe.skipIf(!URL_PG)("QA-27: as rotas de contato recusam o repetido (PostgreSQL real)", () => {
  let prisma: any;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "c@x.com" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Clínica Vitta Ltda", cpfCnpj: "44.555.666/0001-77" },
      { id: "c2", empresaId: "e1", nome: "Hotel Mirante", cpfCnpj: "22.333.444/0001-55" },
    ] });
    await prisma.contatoCliente.createMany({ data: [
      { id: "kInativo", empresaId: "e1", clienteId: "c1", nome: "Rui Lima", email: "rui@ficticio.test", ativo: false },
      { id: "kCarla", empresaId: "e1", clienteId: "c1", nome: "Carla Souza", email: "carla@ficticio.test" },
    ] });
    sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", empresaNome: "Clima Total", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`]);
  });

  const julia = { nome: "Júlia", email: "julia.vitta@ficticio.test", tipo: "OUTRO", principal: false };

  it("cadastrar a mesma Júlia duas vezes: a 2ª é recusada (409) com a frase no campo e-mail; nada é gravado", async () => {
    const r1 = await rota(CRIAR, "POST", julia, { id: "c1" });
    expect(r1.status).toBe(201);
    const r2 = await rota(CRIAR, "POST", julia, { id: "c1" });
    expect(r2.status).toBe(409);
    expect(r2.json.erro).toBe("Este cliente já tem o contato Júlia com este e-mail. Edite o contato que já existe.");
    expect(r2.json.campos).toEqual({ email: r2.json.erro });
    expect(await prisma.contatoCliente.count({ where: { clienteId: "c1", email: julia.email } })).toBe(1);
  });

  it("o mesmo contato em OUTRO cliente e a caixa compartilhada (nome diferente) continuam permitidos", async () => {
    expect((await rota(CRIAR, "POST", julia, { id: "c2" })).status).toBe(201);
    expect((await rota(CRIAR, "POST", { ...julia, nome: "Marcos Dias" }, { id: "c1" })).status).toBe(201);
  });

  it("repetir um contato inativo: a frase manda reativar", async () => {
    const r = await rota(CRIAR, "POST", { nome: "Rui Lima", email: "RUI@ficticio.test", tipo: "OUTRO", principal: false }, { id: "c1" });
    expect(r.status).toBe(409);
    expect(r.json.erro).toContain("Ele está inativo: reative em \"Inativos\"");
  });

  it("editar a Carla para ficar igual à Júlia: recusado na edição completa e na edição no contexto; salvar a própria Carla passa", async () => {
    const put = await rota(EDITAR, "PUT", { ...julia }, { id: "c1", contatoId: "kCarla" });
    expect(put.status).toBe(409);
    const patch = await rota(EDITAR, "PATCH", { nome: "Júlia", email: julia.email }, { id: "c1", contatoId: "kCarla" });
    expect(patch.status).toBe(409);
    expect((await prisma.contatoCliente.findUnique({ where: { id: "kCarla" } })).nome).toBe("Carla Souza");
    const mesma = await rota(EDITAR, "PUT", { nome: "Carla Souza", email: "carla@ficticio.test", tipo: "OUTRO", principal: false, cargo: "Compras" }, { id: "c1", contatoId: "kCarla" });
    expect(mesma.status).toBe(200);
  });
});
