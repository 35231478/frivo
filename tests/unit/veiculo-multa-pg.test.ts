/** A multa do veículo: a data e a hora da infração e o condutor, gravados no documento "Multa ou outro" */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { multaDoDocumento } from "@/lib/veiculos/despesas";
import { resumoDosDocumentos } from "@/lib/veiculos/edicao-simultanea";

const URL_PG = process.env.PG_TESTE_URL, SCHEMA = `teste_multa_${process.pid}`, RAIZ = path.resolve(__dirname, "../..");
const SQL = path.join(RAIZ, "prisma/sql/2027-07-16_multa_condutor.sql");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

describe("a multa do documento (regra)", () => {
  it("só no tipo Multa ou outro, na hora de Brasília; sem hora vale o meio-dia; sem data não há condutor", () => {
    expect(multaDoDocumento("OUTRO", { infracaoEm: "2026-12-17T15:20", condutorId: "gil" })).toEqual({ infracaoEm: new Date("2026-12-17T18:20:00Z"), condutorId: "gil" });
    expect(multaDoDocumento("OUTRO", { infracaoEm: "2026-12-17", condutorId: "gil" }).infracaoEm).toEqual(new Date("2026-12-17T15:00:00Z"));
    for (const [tipo, em] of [["IPVA", "2026-12-17T15:20"], ["OUTRO", ""], ["OUTRO", "amanhã"]]) expect(multaDoDocumento(tipo, { infracaoEm: em, condutorId: "gil" })).toEqual({ infracaoEm: null, condutorId: null });
  });
  it("duas pessoas na mesma ficha: a tela e o banco se comparam igual, e o documento sem multa continua como antes", () => {
    const base = { tipo: "OUTRO", nome: "Multa" };
    expect(resumoDosDocumentos([{ ...base, infracaoEm: "2026-12-17T15:20", condutorId: "gil" }])).toEqual(resumoDosDocumentos([{ ...base, infracaoEm: new Date("2026-12-17T18:20:00Z"), condutorId: "gil" }]));
    expect(resumoDosDocumentos([{ ...base, infracaoEm: "2026-12-17" }])).toEqual(resumoDosDocumentos([{ ...base, infracaoEm: new Date("2026-12-17T15:00:00Z"), condutorId: null }]));
    expect(resumoDosDocumentos([base])[0]).toHaveLength(6);
  });
});

describe.skipIf(!URL_PG)("a multa do documento (PostgreSQL real)", () => {
  let prisma: any;
  const salvar = async (documentos: object[]) => {
    const mod = await import("@/app/api/veiculos/[id]/route");
    const r = await mod.PUT(new NextRequest("http://localhost/api/veiculos/v1", { method: "PUT", body: JSON.stringify({ placa: "ABC1D23", modelo: "Master", documentos }) }), { params: Promise.resolve({ id: "v1" }) });
    return { status: r.status, json: await r.json() };
  };
  const multa = { tipo: "OUTRO", nome: "Multa por velocidade", dataVencimento: "2027-01-20", valor: "195,23", infracaoEm: "2026-12-17T15:20", condutorId: "gil" };
  beforeAll(async () => {
    const url = `${URL_PG}?schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url; (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    for (const [e, cnpj] of [["e1", "12345678000190"], ["e2", "12345678000270"]]) await prisma.empresa.create({ data: { id: e, nome: e, cnpj, email: `${e}@x.com` } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" } });
    await prisma.tecnico.createMany({ data: [["gil", "e1"], ["alheio", "e2"]].map(([id, empresaId]) => ({ id, empresaId, nome: id, cpf: "1", telefone: "1" })) });
    await prisma.veiculo.create({ data: { id: "v1", empresaId: "e1", placa: "ABC1D23", modelo: "Master", fotos: [] } });
    sessao.atual = { user: { id: "u1", empresaId: "e1", name: "Ana", role: "ADMIN", permissoes: permissoesTotais() } };
  }, 180_000);
  afterAll(async () => { await prisma?.$disconnect(); execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("grava a infração e o condutor, com uma conta a pagar só, e salvar de novo mantém os dois", async () => {
    expect((await salvar([multa])).status).toBe(200);
    const [d] = await prisma.veiculoDocumento.findMany({ where: { veiculoId: "v1" } });
    expect(d).toMatchObject({ infracaoEm: new Date("2026-12-17T18:20:00Z"), condutorId: "gil" });
    expect((await salvar([{ ...multa, contaPagarId: d.contaPagarId }])).status).toBe(200);
    expect(await prisma.veiculoDocumento.findMany({ where: { veiculoId: "v1" } })).toMatchObject([{ condutorId: "gil", contaPagarId: d.contaPagarId }]);
    const contas = await prisma.contaPagar.findMany({ where: { empresaId: "e1" } });
    expect(contas).toHaveLength(1);
    expect([Number(contas[0].valorTotal), contas[0].descricao]).toEqual([195.23, "Multa por velocidade · veículo ABC1D23 Master"]);
  });
  it("condutor de outra empresa é recusado e nada muda", async () => {
    const r = await salvar([{ ...multa, condutorId: "alheio" }]);
    expect(r.status).toBe(400);
    expect(await prisma.veiculoDocumento.findMany({ where: { veiculoId: "v1" } })).toMatchObject([{ condutorId: "gil" }]);
  });
  it("o SQL roda duas vezes sem mudar os documentos já gravados", async () => {
    const antes = await prisma.veiculoDocumento.findMany();
    const psql = (...a: string[]) => execFileSync("psql", [URL_PG!, "-q", "-v", "ON_ERROR_STOP=1", ...a], { env: { ...process.env, PGOPTIONS: `-c search_path=${SCHEMA}` }, stdio: "pipe" });
    psql("-c", 'ALTER TABLE veiculo_documentos RENAME COLUMN infracao_em TO guarda_em; ALTER TABLE veiculo_documentos RENAME COLUMN condutor_id TO guarda_id');
    psql("-f", SQL); psql("-f", SQL);
    psql("-c", "UPDATE veiculo_documentos SET infracao_em = guarda_em, condutor_id = guarda_id; ALTER TABLE veiculo_documentos DROP COLUMN guarda_em, DROP COLUMN guarda_id");
    expect(await prisma.veiculoDocumento.findMany()).toEqual(antes);
  });
});
