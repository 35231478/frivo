/**
 * D-71 com PostgreSQL real, pelas rotas de verdade: contas iguais na mesma planilha.
 *  - as duas entram, e a prévia diz qual linha é igual a qual;
 *  - a mesma planilha de novo não lança nada, e com uma a mais lança só ela;
 *  - clique duplo e dois usuários ao mesmo tempo não dobram; desfazer o reenvio tira só a que ele lançou;
 *  - vale na planilha única e nas de receitas e de despesas.
 *   PG_TESTE_URL=postgresql://... npx vitest run tests/unit/contas-iguais-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { gerarXlsx } from "@/lib/folha/planilha";

const URL_PG = process.env.PG_TESTE_URL;
const EMPRESA = `iguais-${process.pid}`;
const SCHEMA = `teste_contas_iguais_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

type Tabela = (string | number)[][];
async function enviar(entidade: string, linhas: Tabela, etapa: "previa" | "confirmar" = "previa") {
  const fd = new FormData();
  fd.append("arquivo", new File([new Uint8Array(gerarXlsx([{ nome: "Planilha", linhas }]))], "extrato.xlsx")); fd.append("etapa", etapa);
  const pedido = new NextRequest(`http://localhost/api/importacao/${entidade}`, { method: "POST", body: fd });
  const r: Response = entidade === "lancamentos" ? await (await import("@/app/api/importacao/lancamentos/route")).POST(pedido)
    : await (await import("@/app/api/importacao/[entidade]/route")).POST(pedido, { params: Promise.resolve({ entidade }) });
  const json = await r.json() as any;
  return { status: r.status, json, linhas: ((json.linhas ?? json.analise?.linhas ?? []) as any[]).map((l) => [l.linha, l.status, (l.avisos ?? []).join(" ")]) };
}

const IGUAL = (n: number) => `Igual à linha ${n}: entra também. Se é repetição, apague esta linha.`;
const A_MAIS = (n: number, numero: string) => `Igual à linha ${n}, já lançada na ${numero}: entra como outra conta. Se é repetição, apague esta linha.`;

describe.skipIf(!URL_PG)("contas iguais na mesma planilha (PostgreSQL real)", () => {
  let prisma: any;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: EMPRESA, nome: "Gélida (fictícia)", cnpj: "73915428000138", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: EMPRESA, nome: "Bia", email: "bia@x.com", senha: "x" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: EMPRESA, nome: "Clínica Aurora", cpfCnpj: "11.222.333/0001-81" } });
    await prisma.contaBancaria.create({ data: { empresaId: EMPRESA, nome: "Banco Fictício", padrao: true } });
    for (const [nome, tipo] of [["Serviços", "RECEITA"], ["Tarifas", "DESPESA"]]) await prisma.categoriaFinanceira.create({ data: { empresaId: EMPRESA, nome, tipo } });
    sessao.atual = { user: { id: "u1", name: "Bia", email: "bia@x.com", empresaId: EMPRESA, role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 240_000);
  afterAll(async () => { await prisma?.$disconnect(); execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });
  beforeEach(async () => { await prisma.importacaoLoteItem.deleteMany(); await prisma.importacaoLote.deleteMany(); await prisma.contaReceber.deleteMany(); await prisma.pagamentoContaPagar.deleteMany(); await prisma.contaPagar.deleteMany(); });

  const vivas = async () => [await prisma.contaReceber.count({ where: { excluidaEm: null } }), await prisma.contaPagar.count({ where: { status: { not: "CANCELADO" } } })];
  const numeros = async (o: object = {}) => (await prisma.contaPagar.findMany({ where: { status: { not: "CANCELADO" }, ...o }, orderBy: { numero: "asc" } })).map((c: any) => c.numero) as string[];

  // A planilha única: duas tarifas iguais já pagas (saída, sem fornecedor) e duas visitas iguais em aberto (entrada)
  const CAB = ["cliente_ou_fornecedor", "cnpj_cpf", "descricao", "valor", "vencimento", "categoria", "data_da_baixa", "codigo_de_referencia"];
  const tarifa = (o: { baixa?: string; codigo?: string; valor?: string } = {}) => ["", "", "Tarifa de transferência", o.valor ?? "-10,90", "05/12/2025", "Tarifas", o.baixa ?? "05/12/2025", o.codigo ?? ""];
  const visita = ["Clínica Aurora", "11.222.333/0001-81", "Visita técnica", "300,00", "20/12/2025", "Serviços", "", ""];
  const duas = [CAB, tarifa(), tarifa(), visita, visita];

  it("duas iguais: a prévia diz quais são e as duas entram, pagas e em aberto", async () => {
    const p = await enviar("lancamentos", duas);
    expect(p.linhas).toEqual([[2, "criar", ""], [3, "criar", IGUAL(2)], [4, "criar", ""], [5, "criar", IGUAL(4)]]);
    expect(p.json.resumo).toMatchObject({ total: 4, criar: 4, erros: 0, avisos: 2 });
    expect(await vivas()).toEqual([0, 0]);
    const r = await enviar("lancamentos", duas, "confirmar");
    expect([r.status, r.json.erro, r.json.receitas, r.json.despesas]).toEqual([200, undefined, 2, 2]);
    expect(await vivas()).toEqual([2, 2]);
    expect(await prisma.contaPagar.count({ where: { status: "PAGO_TOTAL", valorTotal: 10.9 } })).toBe(2);
    expect(await prisma.pagamentoContaPagar.count({ where: { valor: 10.9, estornadoEm: null } })).toBe(2);
    expect(new Set(await numeros()).size).toBe(2);
  });

  it("a mesma planilha de novo: nada entra, na prévia e na gravação", async () => {
    await enviar("lancamentos", duas, "confirmar");
    const p = await enviar("lancamentos", duas);
    expect(p.linhas.map((l) => l.slice(1))).toEqual(Array(4).fill(["fora", ""]));
    // Cada linha aponta para a sua conta, e não as duas para a mesma
    expect(new Set(p.json.linhas.map((l: any) => /Já lançada: (\S+)/.exec(l.erros[0])![1])).size).toBe(4);
    expect((await enviar("lancamentos", duas, "confirmar")).status).toBe(400);
    expect(await vivas()).toEqual([2, 2]);
  });

  it("com uma a mais, entra só ela, em qualquer posição; e de novo, nada", async () => {
    await enviar("lancamentos", duas, "confirmar");
    const [primeira] = await numeros(), tres = [CAB, visita, tarifa(), visita, tarifa(), tarifa()];
    const p = await enviar("lancamentos", tres);
    expect(p.linhas).toEqual([[2, "fora", ""], [3, "fora", ""], [4, "fora", ""], [5, "fora", ""], [6, "criar", A_MAIS(3, primeira)]]);
    const r = await enviar("lancamentos", tres, "confirmar");
    expect([r.status, r.json.erro, r.json.receitas, r.json.despesas]).toEqual([200, undefined, 0, 1]);
    expect(await vivas()).toEqual([2, 3]);
    expect((await enviar("lancamentos", tres)).json.resumo).toMatchObject({ criar: 0, erros: 0, fora: 5 });
    expect((await enviar("lancamentos", tres, "confirmar")).status).toBe(400);
    // Um relatório com menos linhas também não lança nada
    expect((await enviar("lancamentos", duas)).json.resumo).toMatchObject({ criar: 0, erros: 0, fora: 4 });
    expect(await vivas()).toEqual([2, 3]);
    // Desfazer o reenvio tira só a que ele lançou
    const mod = await import("@/app/api/importacao/lotes/[id]/desfazer/route");
    const d = await (await mod.POST(new Request("http://x"), { params: Promise.resolve({ id: r.json.loteId }) })).json() as any;
    expect([d.erro, d.ficam]).toEqual([undefined, []]);
    expect(await vivas()).toEqual([2, 2]);
    expect((await enviar("lancamentos", tres)).json.resumo).toMatchObject({ criar: 1, fora: 4 });
  });

  it("clique duplo e dois usuários ao mesmo tempo: entra uma vez só", async () => {
    const primeiro = await Promise.all([1, 2, 3].map(() => enviar("lancamentos", duas, "confirmar")));
    expect(primeiro.filter((r) => r.status === 200)).toHaveLength(1);
    expect(await vivas()).toEqual([2, 2]);
    const tres = [...duas, tarifa()];
    const depois = await Promise.all([1, 2, 3].map(() => enviar("lancamentos", tres, "confirmar")));
    expect(depois.filter((r) => r.status === 200)).toHaveLength(1);
    expect(await vivas()).toEqual([2, 3]);
  });

  it("uma paga e outra em aberto: o aviso de baixa vai para a conta certa, uma vez", async () => {
    await enviar("lancamentos", [CAB, tarifa({ baixa: " " }), tarifa()], "confirmar");
    const [aberta] = await numeros({ status: { not: "PAGO_TOTAL" } });
    // Em ordem trocada, nenhuma muda; paga a que faltava, só ela avisa
    expect((await enviar("lancamentos", [CAB, tarifa(), tarifa({ baixa: " " })])).linhas.map((l) => l.slice(1))).toEqual([["fora", ""], ["fora", ""]]);
    const avisos = (await enviar("lancamentos", [CAB, tarifa(), tarifa()])).linhas.map((l) => l[2]).filter(Boolean);
    expect(avisos).toEqual([expect.stringMatching(new RegExp(`^Baixada na planilha em 05/12/2025 e em aberto no Frivo .*Registre o pagamento na ${aberta}\\.$`))]);
  });

  it("uma das iguais cancelada no Frivo: a linha dela avisa antes de lançar de novo", async () => {
    await enviar("lancamentos", [CAB, tarifa({ baixa: " " }), tarifa({ baixa: " " })], "confirmar");
    const [um, dois] = await numeros();
    await prisma.contaPagar.updateMany({ where: { numero: dois }, data: { status: "CANCELADO", motivoCancelamento: "Lançada por engano" } });
    const p = await enviar("lancamentos", [CAB, tarifa({ baixa: " " }), tarifa({ baixa: " " })]);
    expect(p.linhas).toEqual([[2, "fora", ""], [3, "criar", `${A_MAIS(2, um)} A ${dois}, igual, foi cancelada no Frivo: importar lança de novo.`]]);
  });

  it("o mesmo código de referência: tudo igual entra; valor diferente é erro, com o que fazer", async () => {
    const iguais = [CAB, tarifa({ codigo: "NF 10" }), tarifa({ codigo: "NF 10" })];
    expect((await enviar("lancamentos", iguais)).linhas).toEqual([[2, "criar", ""], [3, "criar", IGUAL(2)]]);
    expect((await enviar("lancamentos", iguais, "confirmar")).status).toBe(200);
    expect((await enviar("lancamentos", iguais)).json.resumo).toMatchObject({ criar: 0, fora: 2 });
    await prisma.pagamentoContaPagar.deleteMany(); await prisma.contaPagar.deleteMany();
    const r = await enviar("lancamentos", [CAB, tarifa({ codigo: "NF 10" }), tarifa({ codigo: "NF 10", valor: "-20,00" })]);
    expect(r.json.linhas[1]).toMatchObject({ status: "erro", erros: ["codigo_de_referencia: é o mesmo da linha 2, com descrição ou valor diferente. Escreva um código diferente em cada uma."] });
  });

  it("nas planilhas de receitas e de despesas vale o mesmo", async () => {
    const cr = ["cnpj_cpf", "descricao", "valor", "vencimento", "categoria"], r = ["11.222.333/0001-81", "Visita técnica", "300,00", "20/12/2025", "Serviços"];
    const cp = ["fornecedor", "descricao", "valor", "vencimento", "categoria"], d = ["", "Tarifa", "10,90", "05/12/2025", "Tarifas"];
    for (const [entidade, cab, l] of [["receitas", cr, r], ["despesas", cp, d]] as const) {
      expect((await enviar(entidade, [[...cab], [...l], [...l]])).linhas).toEqual([[2, "criar", ""], [3, "criar", IGUAL(2)]]);
      expect((await enviar(entidade, [[...cab], [...l], [...l]], "confirmar")).json).toMatchObject({ ok: true, criados: 2 });
      expect((await enviar(entidade, [[...cab], [...l], [...l]])).json.analise.resumo).toMatchObject({ criar: 0, erros: 0, fora: 2 });
      const mais = await enviar(entidade, [[...cab], [...l], [...l], [...l]]);
      expect(mais.linhas.map((x) => x[1])).toEqual(["fora", "fora", "criar"]);
      expect(mais.json.analise).not.toHaveProperty("contasVistas");
      expect((await enviar(entidade, [[...cab], [...l], [...l], [...l]], "confirmar")).json).toMatchObject({ ok: true, criados: 1 });
    }
    expect(await vivas()).toEqual([3, 3]);
  });
});
