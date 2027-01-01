/**
 * Empresa que vem de outro sistema, planilha sem coluna de competência: a mensalidade (linha com número de contrato)
 * segue o vencimento, e as demais linhas, a emissão (coordenação, 01/01/2027). Rotas reais, Prisma real, PostgreSQL real
 * e relógio simulado: a mensalidade de janeiro emitida em 28/12 não é cobrada de novo, nem pela rotina diária nem pelo
 * Faturar o mês. O contrato vizinho, sem linha na planilha, prova que a rotina cobrou.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/mensalidade-pelo-vencimento-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { gerarCsv } from "@/lib/folha/planilha";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_mensalidade_venc_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "u1", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } })) }));
vi.mock("@/lib/email", () => ({ enviarBoleto: vi.fn(async () => {}), enviarConfirmacaoPagamento: vi.fn(async () => {}), enviarMedicao: vi.fn(async () => ({ ok: true })), getEmailsCobranca: vi.fn(async () => []) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 90_000 });
const em = (iso: string) => vi.setSystemTime(new Date(iso));
const dia = (d: Date) => d.toISOString().slice(0, 10);
const CNPJ = ["11222333000181", "45723174000110", "11444777000161", "12345678000195"];

async function json(rota: string, corpo: unknown, params: Record<string, string> = {}, metodo = "POST") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const form = corpo instanceof FormData;
  const res: Response = await mod[metodo](new NextRequest("http://localhost/api/x", { method: metodo, body: form ? corpo : JSON.stringify(corpo), ...(!form && { headers: { "Content-Type": "application/json" } }) }), { params: Promise.resolve(params) });
  return { status: res.status, json: (await res.json()) as any };
}

describe.skipIf(!URL_PG)("mensalidade importada pelo vencimento (PostgreSQL real)", () => {
  let prisma: any;
  const contrato = async (numero: string, clienteId: string) => {
    const corpo = { numero, clienteId, tipo: "MANUTENCAO_PREVENTIVA", status: "SUSPENSO", valorMensal: 1000, dataInicio: "2026-06-01", dataFim: "2027-12-31", diaFaturamento: 10, faturamentoAutomatico: true };
    const r = await json("contratos", corpo);
    expect(r.status).toBe(201);
    return { id: r.json.id as string, ativar: async () => expect((await json("contratos/[id]/status", { status: "ATIVO" }, { id: r.json.id }, "PATCH")).status).toBe(200) };
  };
  const planilha = (caminho: "lancamentos" | "receitas", numero: string, doc: string, etapa: string) => {
    const lado = caminho === "lancamentos";
    const t = [
      ["Emissão", "Vencimento", "Valor", "Categoria", "Descrição", lado ? "cliente_ou_fornecedor" : "Cliente", "cnpj_cpf", "Contrato"],
      ["28/12/2026", "10/01/2027", "1.000,00", "Receitas de Serviços", "Mensalidade de janeiro", "", doc, numero],
      ["28/12/2026", "12/01/2027", "350,00", "Receitas de Serviços", "Conserto", "", doc, ""],
    ].map((l) => (lado ? l : l.filter((_, i) => i !== 5)));
    const fd = new FormData();
    fd.append("arquivo", new File([gerarCsv(t)], "contas.csv", { type: "text/csv" })); fd.append("etapa", etapa);
    return lado ? json("importacao/lancamentos", fd) : json("importacao/[entidade]", fd, { entidade: "receitas" });
  };
  const meses = async (contratoId: string) => (await prisma.medicao.findMany({ where: { contratoId, status: { not: "CANCELADA" } }, orderBy: [{ ano: "asc" }, { mes: "asc" }] })).map((m: any) => `${m.mes}/${m.ano}`);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" } });
    await prisma.cliente.createMany({ data: CNPJ.map((cpfCnpj, i) => ({ id: `c${i}`, empresaId: "e1", nome: `Cliente ${i}`, cpfCnpj, tipoPessoa: "JURIDICA", diaFaturamento: 10 })) });
    await prisma.categoriaFinanceira.create({ data: { id: "catR", empresaId: "e1", nome: "Receitas de Serviços", tipo: "RECEITA" } });
    await prisma.contaBancaria.create({ data: { id: "b1", empresaId: "e1", nome: "Banco", padrao: true } });
    vi.useFakeTimers({ toFake: ["Date"] });
  }, 180_000);
  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it.each([["lancamentos", 0], ["receitas", 2]] as const)("planilha de %s: emitida em 28/12 e vencendo em 10/01, janeiro não sai de novo; fevereiro sai", async (caminho, i) => {
    em("2027-01-02T12:00:00.000Z");
    const numero = `CT-70${i}`;
    const ligado = await contrato(numero, `c${i}`), vizinho = await contrato(`CT-70${i + 1}`, `c${i + 1}`);

    const p = await planilha(caminho, numero, CNPJ[i], "previa");
    const linhas = (p.json.analise ?? p.json).linhas;
    expect(linhas.map((l: any) => l.erros)).toEqual([[], []]);
    expect(linhas[0].rotulo).toMatch(new RegExp(`vence 10/01/2027 · ${numero}, mensalidade de 01/2027$`));
    expect(linhas[1].rotulo).toMatch(/vence 12\/01\/2027$/);
    expect((await planilha(caminho, numero, CNPJ[i], "confirmar")).json.ok).toBe(true);
    const contas = await prisma.contaReceber.findMany({ where: { empresaId: "e1", clienteId: `c${i}`, descricao: { in: ["Mensalidade de janeiro", "Conserto"] } }, orderBy: { valor: "desc" } });
    expect(contas.map((c: any) => [dia(c.dataCompetencia), c.contratoId, c.refAno, c.refMes])).toEqual([["2027-01-10", ligado.id, 2027, 1], ["2026-12-28", null, null, null]]);

    await ligado.ativar(); await vizinho.ativar();
    const { rodarFaturamentoContratos } = await import("@/lib/faturamento/rotina-contratos-server");
    const { aFaturarDoMes } = await import("@/lib/faturamento/faturar-mes-server");
    em("2027-01-10T11:23:00.000Z");
    await rodarFaturamentoContratos({ semMensagem: true });
    expect([await meses(ligado.id), await meses(vizinho.id)]).toEqual([[], ["1/2027"]]);
    const janeiro = (await aFaturarDoMes("e1", { ano: 2027, mes: 1 })).clientes.flatMap((c) => c.linhas).map((l) => l.id);
    expect(janeiro).not.toContain(ligado.id);
    // Uma conta só no mês, a do sistema anterior
    expect(await prisma.contaReceber.count({ where: { contratoId: ligado.id, refAno: 2027, refMes: 1, status: { notIn: ["CANCELADO", "PREVISTO"] } } })).toBe(1);

    em("2027-02-10T11:23:00.000Z");
    await rodarFaturamentoContratos({ semMensagem: true });
    expect([await meses(ligado.id), await meses(vizinho.id)]).toEqual([["2/2027"], ["1/2027", "2/2027"]]);
  });
});
