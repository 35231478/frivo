/**
 * SEG-20 (varredura de segurança 18/12) — a planilha da folha trocava o e-mail do colaborador sem as regras do SEG-02.
 *
 * O e-mail do colaborador com acesso ao app é o login dele. Antes, quem só tem "Financeiro › Custo de pessoal"
 * importava a folha e trocava esse e-mail (o login ficava sem o colaborador, ou passava a apontar para outro
 * usuário). Agora, como na ficha e na importação de colaboradores:
 * - trocar o e-mail de quem tem login exige "Configurações › gerenciar" (sem ela, a linha vira erro na prévia e não
 *   é gravada no confirmar);
 * - o e-mail novo não pode ser login de outro usuário;
 * - colaborador sem login e linhas sem troca de e-mail continuam como antes.
 *   PG_TESTE_URL=... npx vitest run tests/unit/seg-folha-email-login-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_seg20_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const como = (role: string, permissoes: Permissoes) => {
  sessao.atual = { user: { id: role === "ADMIN" ? "uA" : "uF", name: "Fulana", email: "f@x.com", empresaId: "e1", role, permissoes, tecnicoId: null } };
};
const SO_FOLHA = () => como("OPERADOR", montarPermissoes({ financeiro: ["visualizar", "folha"], colaboradores: ["visualizar", "editar"] }));
const ADMIN = () => como("ADMIN", permissoesTotais());

async function importar(csv: string, etapa: "previa" | "confirmar") {
  const { POST } = await import("@/app/api/folha/importar/route");
  const form = new FormData();
  form.append("arquivo", new File([csv], "folha.csv", { type: "text/csv" }));
  form.append("etapa", etapa);
  form.append("atualizar", "1");
  const res: Response = await POST(new NextRequest("http://localhost/api/x", { method: "POST", body: form }));
  return { status: res.status, json: await res.json().catch(() => null) };
}
const planilha = (...linhas: string[]) => ["nome;cpf;tipo_contrato;email", ...linhas].join("\n");

describe.skipIf(!URL_PG)("SEG-20 — o e-mail do login na planilha da folha (PostgreSQL real)", () => {
  let prisma: any;
  const emailDe = async (id: string) => (await prisma.tecnico.findUnique({ where: { id }, select: { email: true } })).email;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await import("@/app/api/folha/importar/route");
    await prisma.empresa.create({ data: { id: "e1", nome: "Polar Clima", cnpj: "12.345.678/0001-90", email: "e@x.com" } });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" },
      { id: "uF", empresaId: "e1", nome: "Fulana", email: "f@x.com", senha: "x" },
      // O login do app do Carlos (o e-mail dele) e o de outro técnico
      { id: "uCarlos", empresaId: "e1", nome: "Carlos Dias", email: "carlos@x.com", senha: "x", role: "TECNICO" },
      { id: "uBruno", empresaId: "e1", nome: "Bruno Lima", email: "bruno@x.com", senha: "x", role: "TECNICO" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "tCarlos", empresaId: "e1", nome: "Carlos Dias", cpf: "529.982.247-25", telefone: "11999990000", email: "carlos@x.com" },
      { id: "tSem", empresaId: "e1", nome: "Davi Sem Login", cpf: "168.995.350-09", telefone: "11988880000", email: null },
    ] });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  it("sem Configurações: a troca do e-mail de quem tem login vira erro na prévia e não é gravada", async () => {
    SO_FOLHA();
    const csv = planilha("Carlos Dias;529.982.247-25;CLT;carlos.novo@x.com");
    const previa = await importar(csv, "previa");
    expect(previa.status).toBe(200);
    const linha = previa.json.analise.linhas[0];
    expect(linha.status).toBe("erro");
    expect(linha.erros.join(" ")).toContain("só quem gerencia Configurações pode trocá-lo");
    expect(previa.json.analise.resumo).toMatchObject({ atualizar: 0, erros: 1 });
    const confirmar = await importar(csv, "confirmar");
    expect(confirmar.status).toBe(400);
    expect(await emailDe("tCarlos")).toBe("carlos@x.com");
  });

  it("o e-mail novo que já é login de outro usuário: erro, também para o administrador", async () => {
    ADMIN();
    const csv = planilha("Carlos Dias;529.982.247-25;CLT;bruno@x.com");
    const linha = (await importar(csv, "previa")).json.analise.linhas[0];
    expect(linha.status).toBe("erro");
    expect(linha.erros.join(" ")).toContain("já é login de outro usuário");
    expect((await importar(csv, "confirmar")).status).toBe(400);
    expect(await emailDe("tCarlos")).toBe("carlos@x.com");
  });

  it("continua como antes: colaborador sem login, mesmo e-mail, e o administrador com e-mail livre", async () => {
    SO_FOLHA();
    let r = await importar(planilha("Davi Sem Login;168.995.350-09;CLT;davi@x.com", "Carlos Dias;529.982.247-25;CLT;CARLOS@x.com"), "confirmar");
    expect(r.status).toBe(200);
    expect(await emailDe("tSem")).toBe("davi@x.com");
    ADMIN();
    r = await importar(planilha("Carlos Dias;529.982.247-25;CLT;carlos.novo@x.com"), "confirmar");
    expect(r.status).toBe(200);
    expect(await emailDe("tCarlos")).toBe("carlos.novo@x.com");
  });
});
