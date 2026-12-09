/**
 * Multa e juros do boleto por empresa, PostgreSQL real e rotas reais (o Inter é simulado):
 *  - sem configuração: 2% e 1% ao mês, como sempre;
 *  - a empresa grava os dela (Configurações › gerenciar) e todo boleto leva esses valores, a rotina inclusive;
 *  - na emissão, outro valor só com Financeiro › "Mudar multa e juros do boleto"; sem ela, 403 e nada no banco;
 *  - a configuração de uma empresa não vale para a outra.
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/boleto-multa-juros-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_boleto_encargos_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
const inter = vi.hoisted(() => ({ n: 0, emitidos: [] as any[] }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({ enviarBoleto: vi.fn(async () => ({ ok: true })), enviarConfirmacaoPagamento: vi.fn(async () => {}) }));
vi.mock("@/lib/inter-api", () => ({
  carregarConfigInter: vi.fn(async () => ({ ativo: true, config: {} })),
  emitirBoletoInter: vi.fn(async (empresaId: string, d: any) => {
    inter.emitidos.push({ empresaId, multa: d.multaPercentual, juros: d.jurosPercentualMes });
    return { codigoSolicitacao: `cs-${++inter.n}`, nossoNumero: `nn-${inter.n}`, codigoBarras: "0779", linhaDigitavel: "07790 LINHA" };
  }),
  cancelarBoletoInter: vi.fn(async () => {}),
  consultarBoletoInter: vi.fn(async () => ({ cobranca: { situacao: "A_RECEBER" } })),
}));

/** Ana tem tudo; Bia emite boleto mas não muda multa e juros nem as Configurações */
const logar = (quem: "ana" | "bia" = "ana", empresaId = "e1") => {
  const permissoes = permissoesTotais();
  if (quem === "bia") { permissoes.financeiro.encargosBoleto = false; permissoes.configuracoes.gerenciar = false; }
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("Boleto — multa e juros por empresa (PostgreSQL real)", () => {
  let prisma: any;
  const novaConta = async (empresaId = "e1") => {
    const r = await chamar("contas-receber", "POST", {}, { clienteId: empresaId === "e1" ? "c1" : "c2", descricao: "Manutenção", valor: 500, dataVencimento: "2026-12-20" });
    expect(r.status).toBe(201);
    return r.json.id as string;
  };
  const emitir = (id: string, corpo: Record<string, unknown> = {}) => chamar("contas-receber/[id]/boleto", "POST", { id }, { vencimento: "2026-12-20", ...corpo });
  const configurar = (corpo: Record<string, unknown>) => chamar("configuracoes/boleto", "PUT", {}, corpo);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    for (const sql of ["2026-11-14_faturamento_travas_retencoes.sql", "2026-11-16_faturar_avulso.sql", "2026-11-18_contas_receber_parcelas.sql", "2027-05-09_recebimento_juros_desconto.sql", "2027-05-10_boleto_multa_juros_empresa.sql"]) {
      execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "--single-transaction", "-f", path.join(RAIZ, "prisma/sql", sql)], {
        env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, stdio: "pipe",
      });
    }
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["contas-receber", "contas-receber/[id]/boleto", "configuracoes/boleto"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x" },
    ] });
    const end = { cep: "74000000", endereco: "Rua 1", cidade: "Goiânia", estado: "GO" };
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "11222333000181", ...end },
      { id: "c2", empresaId: "e2", nome: "Padaria", cpfCnpj: "11222333000181", ...end },
    ] });
    await prisma.integracaoInter.createMany({ data: [{ empresaId: "e1", ativo: true }, { empresaId: "e2", ativo: true }] });
  }, 240_000);

  beforeEach(() => { inter.emitidos = []; logar(); });

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("sem configuração: 2% de multa e 1% de juros ao mês", async () => {
    expect((await chamar("configuracoes/boleto", "GET")).json).toEqual({ multaPercentual: 2, jurosPercentualMes: 1 });
    expect((await emitir(await novaConta())).status).toBe(201);
    expect(inter.emitidos).toEqual([{ empresaId: "e1", multa: 2, juros: 1 }]);
  });

  it("a empresa grava os dela e todo boleto leva esses valores, também o da rotina", async () => {
    const r = await configurar({ multaPercentual: 3, jurosPercentualMes: 0.5 });
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ multaPercentual: 3, jurosPercentualMes: 0.5 });
    logar("bia");
    expect((await emitir(await novaConta())).status).toBe(201);
    const { emitirBoletoDaConta } = await import("@/lib/financeiro/boleto-server");
    await emitirBoletoDaConta("e1", await novaConta(), { usuarioId: null });
    expect(inter.emitidos).toEqual([{ empresaId: "e1", multa: 3, juros: 0.5 }, { empresaId: "e1", multa: 3, juros: 0.5 }]);
  });

  it("na emissão, outro valor só com a permissão; sem ela, 403 e nenhum boleto", async () => {
    await configurar({ multaPercentual: 2, jurosPercentualMes: 1 });
    logar("bia");
    const id = await novaConta();
    const r = await emitir(id, { multaPercentual: 0, jurosPercentualMes: 0 });
    expect(r.status).toBe(403);
    expect(r.json.erro).toMatch(/^Sem permissão para mudar a multa e os juros/);
    expect(inter.emitidos).toEqual([]);
    expect((await prisma.contaReceber.findUnique({ where: { id } })).boletoId).toBeNull();
    // os mesmos valores do padrão passam
    expect((await emitir(id, { multaPercentual: 2, jurosPercentualMes: 1 })).status).toBe(201);
    logar("ana");
    expect((await emitir(await novaConta(), { multaPercentual: 0, jurosPercentualMes: 0.25 })).status).toBe(201);
    expect(inter.emitidos).toEqual([{ empresaId: "e1", multa: 2, juros: 1 }, { empresaId: "e1", multa: 0, juros: 0.25 }]);
  });

  it("configurar: só com Configurações › gerenciar, e de 0 a 10%", async () => {
    logar("bia");
    expect((await configurar({ multaPercentual: 5, jurosPercentualMes: 1 })).status).toBe(403);
    logar("ana");
    expect((await configurar({ multaPercentual: 11, jurosPercentualMes: 1 })).status).toBe(400);
    expect((await configurar({ multaPercentual: -1, jurosPercentualMes: 1 })).status).toBe(400);
    expect((await chamar("configuracoes/boleto", "GET")).json).toEqual({ multaPercentual: 2, jurosPercentualMes: 1 });
  });

  it("a configuração de uma empresa não vale para a outra", async () => {
    await configurar({ multaPercentual: 4, jurosPercentualMes: 2 });
    logar("ana", "e2");
    expect((await chamar("configuracoes/boleto", "GET")).json).toEqual({ multaPercentual: 2, jurosPercentualMes: 1 });
    expect((await emitir(await novaConta("e2"))).status).toBe(201);
    expect(inter.emitidos).toEqual([{ empresaId: "e2", multa: 2, juros: 1 }]);
  });
});
