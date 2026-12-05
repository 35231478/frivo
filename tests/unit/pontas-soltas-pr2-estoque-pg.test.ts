/**
 * Auditoria 05/12, PR 2 (estoque, compras e equipes), E8 — editar uma manutenção de veículo num PostgreSQL real
 * (schema descartável):
 *  - PUT ?manutencaoId= com o mesmo schema do registro grava a correção e devolve a manutenção;
 *  - o anexo que o formulário não manda fica como estava;
 *  - a próxima revisão do VEÍCULO não muda (corrigir registro antigo não volta a revisão);
 *  - sem "Veículos › gerenciar" é 403 e nada muda; manutenção de outra empresa (ou de outro veículo) é 404;
 *  - corpo inválido é 400.
 *
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/pontas-soltas-pr2-estoque-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_pr2_estoque_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const entrar = (permissoes: Permissoes, empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};

async function put(veiculoId: string, manutencaoId: string, corpo: unknown) {
  const mod = await import("@/app/api/veiculos/[id]/manutencoes/route");
  const req = new NextRequest(`http://localhost/api/veiculos/${veiculoId}/manutencoes?manutencaoId=${manutencaoId}`, {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo),
  });
  const res: Response = await mod.PUT(req, { params: Promise.resolve({ id: veiculoId }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

const CORRECAO = {
  tipo: "CORRETIVA", descricao: "Troca de pastilhas de freio", quilometragem: "48200", custo: "390.5",
  dataRealizacao: "2026-11-20", proximaData: "2027-05-20", proximaKm: "58200",
};

describe.skipIf(!URL_PG)("E8 — editar manutenção de veículo (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    await prisma.veiculoManutencao.deleteMany({});
    await prisma.veiculo.deleteMany({});
    await prisma.veiculo.createMany({ data: [
      { id: "v1", empresaId: "e1", placa: "ABC1D23", modelo: "Fiorino", fotos: [], proximaRevisaoKm: 60000, proximaRevisaoData: new Date("2027-06-01T12:00:00Z") },
      { id: "v2", empresaId: "e1", placa: "XYZ9K88", modelo: "Strada", fotos: [] },
      { id: "vE2", empresaId: "e2", placa: "OUT0A00", modelo: "Saveiro", fotos: [] },
    ] });
    await prisma.veiculoManutencao.createMany({ data: [
      { id: "m1", veiculoId: "v1", tipo: "PREVENTIVA", descricao: "Troca de óleo", quilometragem: 45000, custo: 250, dataRealizacao: new Date("2026-11-18T12:00:00Z"), anexoUrl: "https://arquivos.exemplo/nota-oleo.pdf" },
      { id: "mE2", veiculoId: "vE2", tipo: "PREVENTIVA", descricao: "Revisão da outra", dataRealizacao: new Date("2026-10-01T12:00:00Z") },
    ] });
    entrar(permissoesTotais());
  });

  it("grava a correção com o mesmo schema do registro e devolve a manutenção", async () => {
    const r = await put("v1", "m1", CORRECAO);
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json).toMatchObject({ id: "m1", tipo: "CORRETIVA", descricao: "Troca de pastilhas de freio", quilometragem: 48200, proximaKm: 58200 });
    const m = await prisma.veiculoManutencao.findUnique({ where: { id: "m1" } });
    expect([m.tipo, m.descricao, m.quilometragem, Number(m.custo), m.dataRealizacao.toISOString().slice(0, 10), m.proximaData.toISOString().slice(0, 10), m.proximaKm])
      .toEqual(["CORRETIVA", "Troca de pastilhas de freio", 48200, 390.5, "2026-11-20", "2027-05-20", 58200]);
    // O formulário não manda o anexo: ele fica
    expect(m.anexoUrl).toBe("https://arquivos.exemplo/nota-oleo.pdf");
  });

  it("limpar um campo opcional grava vazio; a próxima revisão do veículo não muda", async () => {
    const r = await put("v1", "m1", { ...CORRECAO, quilometragem: null, custo: null, proximaData: null, proximaKm: null });
    expect(r.status).toBe(200);
    const m = await prisma.veiculoManutencao.findUnique({ where: { id: "m1" } });
    expect([m.quilometragem, m.custo, m.proximaData, m.proximaKm]).toEqual([null, null, null, null]);
    const v = await prisma.veiculo.findUnique({ where: { id: "v1" } });
    expect([v.proximaRevisaoKm, v.proximaRevisaoData.toISOString().slice(0, 10)]).toEqual([60000, "2027-06-01"]);
  });

  it("sem Veículos › gerenciar é 403 e nada muda", async () => {
    entrar(montarPermissoes({ veiculos: ["visualizar"] }));
    const r = await put("v1", "m1", CORRECAO);
    expect(r.status).toBe(403);
    expect((await prisma.veiculoManutencao.findUnique({ where: { id: "m1" } })).descricao).toBe("Troca de óleo");
  });

  it("manutenção de outra empresa, ou de outro veículo, é 404 e nada muda", async () => {
    expect((await put("vE2", "mE2", CORRECAO)).status).toBe(404);
    expect((await prisma.veiculoManutencao.findUnique({ where: { id: "mE2" } })).descricao).toBe("Revisão da outra");
    // A outra empresa tentando a manutenção da e1
    entrar(permissoesTotais(), "e2");
    expect((await put("v1", "m1", CORRECAO)).status).toBe(404);
    entrar(permissoesTotais());
    // Veículo da empresa, mas a manutenção é de outro veículo
    expect((await put("v2", "m1", CORRECAO)).status).toBe(404);
    expect((await prisma.veiculoManutencao.findUnique({ where: { id: "m1" } })).descricao).toBe("Troca de óleo");
  });

  it("sem manutencaoId é 400; corpo inválido é 400", async () => {
    expect((await put("v1", "", CORRECAO)).status).toBe(400);
    expect((await put("v1", "m1", { ...CORRECAO, descricao: "" })).status).toBe(400);
    expect((await prisma.veiculoManutencao.findUnique({ where: { id: "m1" } })).descricao).toBe("Troca de óleo");
  });

  /* ───────── E7: admissões contadas e paginadas no banco ───────── */
  describe("E7 — admissões: contagem e página no servidor, sem o corte de 200", () => {
    const N = 230;
    beforeAll(async () => {
      const base = Date.parse("2026-01-01T12:00:00Z");
      const pessoas = Array.from({ length: N }, (_, i) => ({ id: `tc${i}`, empresaId: "e1", nome: `Pessoa Teste ${String(i).padStart(3, "0")}`, cpf: `000000${String(i).padStart(5, "0")}`, telefone: "1" }));
      pessoas.push({ id: "tcE2", empresaId: "e2", nome: "Pessoa da Outra", cpf: "99999999999", telefone: "1" });
      await prisma.tecnico.createMany({ data: pessoas });
      await prisma.admissao.createMany({ data: [
        // a i-ésima é criada i horas depois da primeira; uma a cada 10 está cancelada
        ...Array.from({ length: N }, (_, i) => ({ id: `ad${String(i).padStart(3, "0")}`, empresaId: "e1", colaboradorId: `tc${i}`, token: `tok${i}`,
          expiraEm: new Date("2027-01-01T12:00:00Z"), criadoEm: new Date(base + i * 3600_000), situacao: i % 10 === 0 ? "CANCELADA" : "CONVIDADO" })),
        { id: "adE2", empresaId: "e2", colaboradorId: "tcE2", token: "tokE2", expiraEm: new Date("2027-01-01T12:00:00Z") },
      ] });
    }, 60_000);

    it("o total conta todas (acima de 200) e só da empresa; as páginas cobrem tudo, sem repetir, da mais nova para a mais antiga", async () => {
      const { admissoesDaEmpresa, contarAdmissoes } = await import("@/lib/admissao/admissao-server");
      expect(await contarAdmissoes("e1")).toBe(N);
      const vistas: string[] = [];
      for (let pagina = 1; pagina <= Math.ceil(N / 25); pagina++) {
        vistas.push(...(await admissoesDaEmpresa("e1", { skip: (pagina - 1) * 25, take: 25 })).map((a) => a.id));
      }
      expect(vistas).toHaveLength(N);
      expect(new Set(vistas).size).toBe(N);
      expect(vistas[0]).toBe("ad229");
      expect(vistas.at(-1)).toBe("ad000"); // a mais antiga não some mais
      // a última página tem o resto (230 = 9 × 25 + 5)
      expect(await admissoesDaEmpresa("e1", { skip: 225, take: 25 })).toHaveLength(5);
    });

    it("contar e listar usam o mesmo filtro (situação e busca por nome ou CPF)", async () => {
      const { admissoesDaEmpresa, contarAdmissoes } = await import("@/lib/admissao/admissao-server");
      expect(await contarAdmissoes("e1", { situacao: "CANCELADA" })).toBe(23);
      expect((await admissoesDaEmpresa("e1", { situacao: "CANCELADA", take: 200 })).every((a) => a.situacao === "CANCELADA")).toBe(true);
      // A busca acha pelo nome OU pelos dígitos no CPF (regra de hoje): o total bate com a lista
      const achadas = await admissoesDaEmpresa("e1", { busca: "pessoa teste 01", take: 200 });
      expect(achadas.length).toBeGreaterThan(0);
      expect(await contarAdmissoes("e1", { busca: "pessoa teste 01" })).toBe(achadas.length);
      expect(await contarAdmissoes("e1", { busca: "00000000123" })).toBe(1);
      expect(await contarAdmissoes("e2")).toBe(1);
    });
  });
});
