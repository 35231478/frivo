/**
 * Termos aditivos do contrato público, com as rotas e o PostgreSQL reais: registrar com arquivo e equipamentos, corrigir,
 * excluir; o contrato e as cobranças não mudam; nada para o particular nem para outra empresa. Massa fictícia.
 *
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/contrato-aditivos-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_aditivo_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

async function chamar(rota: string, metodo: string, params: Record<string, string>, corpo?: FormData) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const res: Response = await mod[metodo](new NextRequest("http://localhost/api/x", { method: metodo, body: corpo } as never), { params: Promise.resolve(params) });
  const tipo = res.headers.get("content-type") ?? "";
  return { status: res.status, tipo, json: tipo.includes("json") ? await res.json().catch(() => null) : null };
}
const form = (x: Record<string, string> = {}, arquivo?: File) => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ numero: "1º Termo Aditivo", tipo: "PRAZO_E_VALOR", assinadoEm: "2027-12-20", valeDesde: "2028-01-11", dataFimAnterior: "2028-01-10", dataFimNova: "2029-01-10", valorAnterior: "1000", valorNovo: "1200", equipamentos: "[]", motivo: "Bloco C", ...x })) f.set(k, v);
  if (arquivo) f.set("arquivo", arquivo);
  return f;
};
const eq = (...l: [string, string][]) => JSON.stringify(l.map(([equipamentoId, movimento]) => ({ equipamentoId, movimento })));
vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("termos aditivos do contrato público (PostgreSQL real)", () => {
  let prisma: any, server: typeof import("@/lib/contratos/aditivos-server"), id = "";
  const contratoAgora = () => prisma.contrato.findUnique({ where: { id: "pub1" }, include: { contasReceber: true, historicoStatus: true } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    server = await import("@/lib/contratos/aditivos-server");
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictícia", cnpj: "12.345.678/0001-90", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" } });
    await prisma.cliente.createMany({ data: [
      { id: "pub", empresaId: "e1", nome: "Prefeitura Fictícia", cpfCnpj: "11.111.111/0001-11", orgaoPublico: true },
      { id: "part", empresaId: "e1", nome: "Padaria Fictícia", cpfCnpj: "22.222.222/0001-22" },
    ] });
    for (const [c, u] of [["pub", "Escola"], ["part", "Loja"]]) {
      await prisma.unidade.create({ data: { id: `u-${c}`, empresaId: "e1", clienteId: c, nome: u } });
      for (const n of ["1", "2"]) await prisma.equipamento.create({ data: { id: `${c}-eq${n}`, empresaId: "e1", unidadeId: `u-${c}`, nome: `Split ${n}`, tipo: "AR_CONDICIONADO_SPLIT", marca: "Fictícia", modelo: "FS-12" } });
      await prisma.contrato.create({ data: { id: `${c}1`, empresaId: "e1", clienteId: c, numero: `CT-${c}`, tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", valorMensal: 1000, dataInicio: new Date("2027-01-11"), dataFim: new Date("2028-01-10") } });
    }
    sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 240_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("registra com o arquivo e os equipamentos; o contrato não muda", async () => {
    const antes = await contratoAgora();
    const r = await chamar("contratos/[id]/aditivos", "POST", { id: "pub1" }, form({ equipamentos: eq(["pub-eq1", "ENTROU"], ["pub-eq2", "SAIU"]) }, new File(["%PDF-1.4\n%%EOF"], "termo.pdf", { type: "application/pdf" })));
    expect(r.status, JSON.stringify(r.json)).toBe(201); id = r.json.id;
    expect(await server.listarAditivos("e1", "pub1")).toEqual([{
      id, numero: "1º Termo Aditivo", tipo: "PRAZO_E_VALOR", assinadoEm: "2027-12-20", valeDesde: "2028-01-11", dataFimAnterior: "2028-01-10", dataFimNova: "2029-01-10", valorAnterior: 1000, valorNovo: 1200, motivo: "Bloco C", arquivoNome: "termo.pdf",
      equipamentos: [{ equipamentoId: "pub-eq1", nome: "Split 1 · Escola", movimento: "ENTROU" }, { equipamentoId: "pub-eq2", nome: "Split 2 · Escola", movimento: "SAIU" }],
    }]);
    expect((await chamar("contratos/[id]/aditivos/[aditivoId]/arquivo", "GET", { id: "pub1", aditivoId: id })).tipo).toContain("pdf");
    expect(await contratoAgora()).toEqual(antes);
  });

  it("equipamento de outro cliente: recusa; o que já estava no termo fica, mesmo excluído depois", async () => {
    const r = await chamar("contratos/[id]/aditivos/[aditivoId]", "PUT", { id: "pub1", aditivoId: id }, form({ equipamentos: eq(["part-eq1", "ENTROU"]) }));
    expect(r.status).toBe(400); expect(r.json.campos.equipamentos).toBeTruthy();
    await prisma.equipamento.delete({ where: { id: "pub-eq2" } });
    expect((await chamar("contratos/[id]/aditivos/[aditivoId]", "PUT", { id: "pub1", aditivoId: id }, form({ tipo: "PRAZO", equipamentos: eq(["pub-eq2", "SAIU"]) }))).status).toBe(200);
    expect((await server.listarAditivos("e1", "pub1"))[0]).toMatchObject({ valorNovo: null, dataFimNova: "2029-01-10", arquivoNome: "termo.pdf", equipamentos: [{ nome: "Split 2 · Escola", movimento: "SAIU" }] });
  });

  it("contrato particular e outra empresa: nada", async () => {
    expect((await chamar("contratos/[id]/aditivos", "POST", { id: "part1" }, form())).status).toBe(409);
    expect(await server.aditivosParaVer("e1", { id: "part1", cliente: { orgaoPublico: false } })).toBeNull();
    sessao.atual = { user: { ...sessao.atual.user, empresaId: "e2" } };
    expect((await chamar("contratos/[id]/aditivos/[aditivoId]", "DELETE", { id: "pub1", aditivoId: id })).status).toBe(404);
    expect((await chamar("contratos/[id]/aditivos/[aditivoId]/arquivo", "GET", { id: "pub1", aditivoId: id })).status).toBe(404);
    sessao.atual = { user: { ...sessao.atual.user, empresaId: "e1" } };
  });

  it("excluir tira só o termo", async () => {
    expect((await chamar("contratos/[id]/aditivos/[aditivoId]", "DELETE", { id: "pub1", aditivoId: id })).status).toBe(200);
    expect(await server.listarAditivos("e1", "pub1")).toEqual([]); expect((await contratoAgora()).status).toBe("ATIVO");
  });
});
