/** A renovação do seguro e do licenciamento: uma data só para o seguro, e o documento de antes para de avisar */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { hojeDiaCivil } from "@/lib/fuso";
import { documentoSubstituido, vencimentoDoSeguro } from "@/lib/veiculos/despesas";

const URL_PG = process.env.PG_TESTE_URL, SCHEMA = `teste_doc_renovado_${process.pid}`, RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });
const doc = (tipo: string, dataVencimento: string | null) => ({ tipo, dataVencimento });

describe("documento renovado (regra)", () => {
  it("a apólice do ano seguinte tira a de antes do aviso; a do mesmo período não", () => {
    const velha = doc("SEGURO", "2026-12-20");
    expect(documentoSubstituido(velha, [velha, doc("SEGURO", "2027-12-20")], null)).toBe(true);
    expect(documentoSubstituido(velha, [velha, doc("SEGURO", "2027-02-20")], null)).toBe(false);
    expect(documentoSubstituido(velha, [velha, doc("CRLV", "2027-12-20")], null)).toBe(false);
    // Renovou só no campo do veículo
    expect(documentoSubstituido(velha, [velha], "2027-12-20")).toBe(true);
  });
  it("a parcela do IPVA e a CNH de outro motorista continuam avisando", () => {
    for (const tipo of ["IPVA", "CNH_MOTORISTA", "OUTRO"]) expect(documentoSubstituido(doc(tipo, "2026-12-20"), [doc(tipo, "2027-12-20")], "2027-12-20")).toBe(false);
  });
  it("o vencimento do seguro é o da apólice que vence por último", () => {
    expect(vencimentoDoSeguro("2026-12-28", [doc("SEGURO", "2027-12-28"), doc("CRLV", "2030-01-01")])).toBe("2027-12-28");
    expect(vencimentoDoSeguro("2027-12-28T00:00:00.000Z", [doc("SEGURO", "2026-12-28")])).toBe("2027-12-28");
    expect(vencimentoDoSeguro("", [])).toBeNull();
  });
});

describe.skipIf(!URL_PG)("documento renovado (PostgreSQL real)", () => {
  let prisma: any;
  const daqui = (dias: number) => hojeDiaCivil(new Date(), dias).toISOString().slice(0, 10);
  const salvar = async (corpo: Record<string, unknown>) => {
    const mod = await import("@/app/api/veiculos/[id]/route");
    const res = await mod.PUT(new NextRequest("http://localhost/api/veiculos/v1", { method: "PUT", body: JSON.stringify({ placa: "ABC1D23", modelo: "Strada", ...corpo }) }), { params: Promise.resolve({ id: "v1" }) });
    expect(res.status).toBe(200);
  };
  const avisando = async () => (await (await import("@/lib/veiculo-server")).contarAlertasVeiculos("e1")).documentosVencendo;
  const proximos = async () => (await (await import("@/lib/dashboard/visao-geral-server")).dadosVencimentos("e1", new Set(["veiculos"]))).itens.map((i) => i.titulo);
  beforeAll(async () => {
    const url = `${URL_PG}?schema=${SCHEMA}&connection_limit=12`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url; (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" } });
    await prisma.veiculo.create({ data: { id: "v1", empresaId: "e1", placa: "ABC1D23", modelo: "Strada", fotos: [] } });
    sessao.atual = { user: { id: "u1", empresaId: "e1", name: "Ana", role: "ADMIN", permissoes: permissoesTotais() } };
  }, 180_000);
  afterAll(async () => { await prisma?.$disconnect(); execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("renovar pelo documento acerta o campo do seguro, e o aviso some sem apagar a apólice de antes", async () => {
    const velha = { tipo: "SEGURO", nome: "Apólice 2026", dataVencimento: daqui(4) };
    await salvar({ seguroVencimento: daqui(4), documentos: [velha] });
    expect(await avisando()).toBe(1);
    expect(await proximos()).toEqual(["Apólice 2026 · ABC1D23"]);
    await salvar({ seguroVencimento: daqui(4), documentos: [velha, { tipo: "SEGURO", nome: "Apólice 2027", dataVencimento: daqui(369) }] });
    expect((await prisma.veiculo.findUnique({ where: { id: "v1" } })).seguroVencimento.toISOString().slice(0, 10)).toBe(daqui(369));
    expect(await prisma.veiculoDocumento.count({ where: { veiculoId: "v1" } })).toBe(2);
    expect(await avisando()).toBe(0);
  });
});
