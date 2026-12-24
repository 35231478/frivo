/**
 * Frente F, item 2: NFS-e em lote, com o Prisma real num PostgreSQL real (schema descartável via `prisma db push`), as
 * rota de verdade e o PlugNotas trocado. Prova:
 *  - o zip do período traz o PDF e o XML das notas de PRODUÇÃO autorizadas e canceladas, e o resumo.csv; ficam de fora
 *    a homologação, a rejeitada, a de outro mês e a de OUTRA EMPRESA (multiempresa);
 *  - o arquivo que o PlugNotas não devolve vira uma linha no resumo, sem derrubar o lote;
 *  - período sem nota → 404 com o motivo; a outra empresa baixa só a dela;
 *  - sem Financeiro › Fiscal → 403. Dados fictícios.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/nfse-lote-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { inflateRawSync } from "node:zlib";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { MSG_LOTE_VAZIO } from "@/lib/nfse/lote";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_nfse_lote_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1", role = "ADMIN") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "u1" : "u2", name: "Ana", email: "ana@clima.com", empresaId, role, permissoes, tecnicoId: null } };
};

const plug = vi.hoisted(() => ({ pedidos: [] as string[] }));
vi.mock("@/lib/nfse/plugnotas", async (original) => {
  const real = await original<typeof import("@/lib/nfse/plugnotas")>();
  return {
    ...real,
    baixarNfse: async (_amb: string, tipo: "pdf" | "xml", id: string) => {
      plug.pedidos.push(`${tipo}:${id}`);
      if (id === "pn-sem-xml" && tipo === "xml") throw new real.ErroPlugNotas("Arquivo indisponível no PlugNotas.", 404);
      return { bytes: new TextEncoder().encode(`${tipo} de ${id}`), contentType: tipo === "pdf" ? "application/pdf" : "application/xml" };
    },
  };
});
vi.setConfig({ testTimeout: 60_000 });

/** Os arquivos de um zip (lê o diretório central; DEFLATE ou guardado) */
function lerZip(buf: Buffer): Record<string, string> {
  const fim = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const total = buf.readUInt16LE(fim + 10);
  let p = buf.readUInt32LE(fim + 16);
  const saida: Record<string, string> = {};
  for (let i = 0; i < total; i++) {
    const metodo = buf.readUInt16LE(p + 10), tam = buf.readUInt32LE(p + 20);
    const nLen = buf.readUInt16LE(p + 28), xLen = buf.readUInt16LE(p + 30), cLen = buf.readUInt16LE(p + 32);
    const nome = buf.subarray(p + 46, p + 46 + nLen).toString("utf8");
    const local = buf.readUInt32LE(p + 42);
    const ini = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const dados = buf.subarray(ini, ini + tam);
    saida[nome] = (metodo === 8 ? inflateRawSync(dados) : dados).toString("utf8");
    p += 46 + nLen + xLen + cLen;
  }
  return saida;
}

async function rota(modulo: () => Promise<any>, metodo: "GET" | "POST", url: string, corpo?: unknown) {
  const mod = await modulo();
  const req = new NextRequest(url, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  return (await mod[metodo](req)) as Response;
}
const baixar = (qs: string) => rota(() => import("@/app/api/fiscal/notas/lote/route"), "GET", `http://localhost/api/fiscal/notas/lote?${qs}`);

describe.skipIf(!URL_PG)("NFS-e em lote: o zip do período (PostgreSQL real)", () => {
  let prisma: any;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await import("@/app/api/fiscal/notas/lote/route");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictício LTDA", nomeFantasia: "Clima Fictício", cnpj: "12345678000190", email: "contato@clima.com" },
      { id: "e2", nome: "Frio Fictício", cnpj: "98765432000110", email: "e2@x.com" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Colégio Fictício", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e2", nome: "Cliente da outra empresa", cpfCnpj: "33333333000133" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@clima.com", senha: "x" },
      { id: "u2", empresaId: "e2", nome: "Bia", email: "b@x.com", senha: "x" },
    ] });
    const nota = (id: string, d: Partial<Record<string, unknown>>) => ({
      id, empresaId: "e1", clienteId: "c1", origem: "OS", ambiente: "PRODUCAO", status: "CONCLUIDO", grupo: "SERVICO",
      valorServicos: 100, discriminacao: "Manutenção", tomadorCpfCnpj: "11222333000181", tomadorNome: "Colégio Fictício",
      plugnotasId: `pn-${id}`, numero: `2026${id}`, criadoEm: new Date("2026-11-10T15:00:00Z"), autorizadaEm: new Date("2026-11-10T15:00:00Z"), ...d,
    });
    await prisma.notaFiscal.createMany({ data: [
      nota("001", { valorServicos: 680 }),
      nota("002", { status: "CANCELADO", valorServicos: 420, criadoEm: new Date("2026-11-05T15:00:00Z"), autorizadaEm: new Date("2026-11-05T15:00:00Z") }),
      nota("003", { plugnotasId: "pn-sem-xml", valorServicos: 50, criadoEm: new Date("2026-11-20T15:00:00Z"), autorizadaEm: new Date("2026-11-20T15:00:00Z") }),
      nota("004", { ambiente: "HOMOLOGACAO" }),
      nota("005", { status: "REJEITADO", plugnotasId: null, numero: null, autorizadaEm: null }),
      nota("006", { criadoEm: new Date("2026-12-02T15:00:00Z"), autorizadaEm: new Date("2026-12-02T15:00:00Z") }),
      nota("007", { empresaId: "e2", clienteId: "c2" }),
    ] });
    logar();
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(() => { plug.pedidos.length = 0; logar(); });

  it("o zip de novembro: PDF e XML das autorizadas e da cancelada de produção, e o resumo; o que não veio fica no resumo", async () => {
    const r = await baixar("mes=2026-11");
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Type")).toBe("application/zip");
    expect(r.headers.get("Content-Disposition")).toBe('attachment; filename="notas-fiscais-2026-11.zip"');
    expect(r.headers.get("X-Notas")).toBe("3");
    expect(r.headers.get("X-Arquivos-Faltando")).toBe("1");
    const zip = lerZip(Buffer.from(await r.arrayBuffer()));
    expect(Object.keys(zip).sort()).toEqual([
      "PDF/nfse-2026001.pdf", "PDF/nfse-2026002.pdf", "PDF/nfse-2026003.pdf", "XML/nfse-2026001.xml", "XML/nfse-2026002.xml", "resumo.csv",
    ]);
    expect(zip["XML/nfse-2026001.xml"]).toBe("xml de pn-001");
    const csv = zip["resumo.csv"].replace(/^\uFEFF/, "").trim().split("\r\n");
    expect(csv[0]).toBe("Número;Data;Situação;Tomador;CPF/CNPJ;Valor dos serviços;ISS retido;Código de verificação;Observação");
    // Pela data da nota: a cancelada (05/11) primeiro
    expect(csv.slice(1).map((l) => l.split(";").slice(0, 3).join(" "))).toEqual(["2026002 05/11/2026 Cancelada", "2026001 10/11/2026 Emitida", "2026003 20/11/2026 Emitida"]);
    expect(csv[3]).toContain("XML não baixou: Arquivo indisponível no PlugNotas.");
    // Nem homologação, nem rejeitada, nem dezembro, nem a outra empresa foram pedidas ao PlugNotas
    expect(plug.pedidos.some((p) => /pn-00[4-7]/.test(p))).toBe(false);
  });

  it("a tela sabe antes do clique se o período tem nota para o zip: só homologação não conta", async () => {
    const { carregarCentral } = await import("@/lib/nfse/central-server");
    const { prisma: banco } = await import("@/lib/prisma");
    const base = await banco.notaFiscal.findFirstOrThrow({ where: { ambiente: "HOMOLOGACAO", empresaId: "e1" } });
    await banco.notaFiscal.update({ where: { id: base.id }, data: { criadoEm: new Date("2026-09-10T15:00:00Z"), autorizadaEm: new Date("2026-09-10T15:00:00Z") } });
    try {
      const setembro = await carregarCentral("e1", { mes: "2026-09" });
      expect(setembro.notas).toHaveLength(1);
      expect(setembro.temNoLote).toBe(false);
      // com um filtro que esvazia a lista, o lote continua disponível: ele leva o período inteiro
      expect((await carregarCentral("e1", { mes: "2026-11", q: "nada-com-esse-nome" })).temNoLote).toBe(true);
    } finally {
      await banco.notaFiscal.update({ where: { id: base.id }, data: { criadoEm: base.criadoEm, autorizadaEm: base.autorizadaEm } });
    }
  });

  it("período sem nota: 404 com o motivo; a outra empresa baixa só a nota dela", async () => {
    const vazio = await baixar("mes=2026-10");
    expect(vazio.status).toBe(404);
    expect((await vazio.json()).erro).toBe(MSG_LOTE_VAZIO);
    logar(permissoesTotais(), "e2");
    const r = await baixar("mes=2026-11");
    expect(r.headers.get("X-Notas")).toBe("1");
    expect(Object.keys(lerZip(Buffer.from(await r.arrayBuffer()))).sort()).toEqual(["PDF/nfse-2026007.pdf", "XML/nfse-2026007.xml", "resumo.csv"]);
    expect(plug.pedidos.every((p) => p.endsWith("pn-007"))).toBe(true);
  });

  it("sem Financeiro › Fiscal → 403", async () => {
    logar({} as Permissoes, "e1", "OPERADOR");
    expect((await baixar("mes=2026-11")).status).toBe(403);
  });
});
