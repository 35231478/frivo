/**
 * Projetos / obras (O-4, PR A) — o plano de recebimento com rotas reais, Prisma real e PostgreSQL real. As contas da
 * obra são as contas a receber do sistema. Contas feitas à mão nos comentários. Dados fictícios.
 *  - entrada + parcelas viram contas PREVISTAS ligadas à obra e à linha (número CR-N, descrição, evento CRIADA);
 *  - editar a linha muda a conta (evento EDITADA); a linha que sai cancela a conta; trocar o plano tira as linhas;
 *  - a conta recebida (ou com recebimento parcial) trava a linha: não muda, não sai, e a forma de faturamento não muda;
 *  - faturamento separado: duas contas por linha (materiais e serviços) que somam a linha; mudar a divisão refaz;
 *  - a origem "Obra" no contas a receber; a trilha da obra; Projetos › Medições; obra inativa; multiempresa.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/projetos-recebimento-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Acao, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_projetos_receb_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Gabriela (fictícia)", email: "g@x.exemplo", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const so = (m: Record<string, Acao[]>) => como(montarPermissoes(m));
const sp = (s: string) => s.replace(/ /g, " ");

const ROTAS = { projetos: "projetos", plano: "projetos/[id]/plano-recebimento", situacao: "projetos/[id]/situacao" } as const;
async function chamar(rota: keyof typeof ROTAS, metodo: string, op: { id?: string; corpo?: unknown } = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${ROTAS[rota]}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id: op.id ?? "" }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const linha = (tipo: string, vencimento: string, valor: number | string, id?: string) => ({ id, tipo, vencimento, valor });

describe.skipIf(!URL_PG)("Projetos O-4, PR A — o plano de recebimento (PostgreSQL real)", () => {
  let prisma: any;
  let obra: string;
  const salvar = (corpo: Record<string, unknown>) => chamar("plano", "PUT", { id: obra, corpo: { faturamento: "SERVICO", linhas: [], ...corpo } });
  const contas = () => prisma.contaReceber.findMany({ where: { projetoId: obra }, orderBy: [{ dataVencimento: "asc" }, { projetoDocumento: "asc" }], select: { id: true, numero: true, status: true, valor: true, dataVencimento: true, descricao: true, projetoDocumento: true, projetoParcelaId: true, clienteId: true, motivoCancelamento: true } });
  const resumo = async () => (await contas()).map((c: any) => [c.status, Number(c.valor), c.dataVencimento.toISOString().slice(0, 10), c.projetoDocumento]);
  const receber = async (contaId: string, valor?: number) => {
    const { registrarRecebimento } = await import("@/lib/financeiro/parcelas-server");
    await prisma.$transaction((tx: any) => registrarRecebimento(tx, { empresaId: "e1", contaId, valor, data: new Date("2026-12-05T12:00:00Z"), origem: "MANUAL", usuarioId: "uA" }));
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(Object.values(ROTAS).map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "04.252.011/0001-10", email: "e@x.exemplo" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.exemplo" },
    ] });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Gabriela (fictícia)", email: "g@x.exemplo", senha: "x" }, { id: "uB", empresaId: "e2", nome: "Beto (fictício)", email: "b@x.exemplo", senha: "x" }] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Condomínio Aurora (fictício)", cpfCnpj: "11222333000181" } });
  }, 180_000);
  afterAll(async () => { await prisma?.$disconnect(); execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });
  beforeEach(async () => {
    await prisma.contaReceber.deleteMany({});
    await prisma.projeto.deleteMany({});
    await prisma.numeracao.deleteMany({});
    como();
    obra = (await chamar("projetos", "POST", { corpo: { titulo: "Sede (fictícia)", clienteId: "c1", dataInicio: "2026-12-01", dataFim: "2027-03-30", valorFechado: 486500 } })).json.id;
  });

  it("entrada + parcelas viram contas PREVISTAS da obra (CR-N, descrição, evento); a origem é Obra", async () => {
    const r = await salvar({ plano: "ENTRADA_PARCELAS", linhas: [linha("ENTRADA", "2026-12-05", "145.950,00"), linha("PARCELA", "2027-01-10", 170275), linha("PARCELA", "2027-02-10", 170275)] });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json).toMatchObject({ plano: "ENTRADA_PARCELAS", total: 486500, aviso: null });
    const cs = await contas();
    expect(cs.map((c: any) => [c.numero, c.status, Number(c.valor), c.descricao, c.clienteId])).toEqual([
      ["CR-1", "PREVISTO", 145950, "Entrada — OBR-1 Sede (fictícia)", "c1"],
      ["CR-2", "PREVISTO", 170275, "Parcela 1/2 — OBR-1 Sede (fictícia)", "c1"],
      ["CR-3", "PREVISTO", 170275, "Parcela 2/2 — OBR-1 Sede (fictícia)", "c1"],
    ]);
    expect(r.json.linhas.map((l: any) => l.contas.map((c: any) => c.numero))).toEqual([["CR-1"], ["CR-2"], ["CR-3"]]);
    expect(await prisma.contaReceberEvento.count({ where: { tipo: "CRIADA", detalhe: "Plano de recebimento da obra OBR-1" } })).toBe(3);
    const { origemDaConta, origemComLink } = await import("@/lib/financeiro/conta-receber-gestao");
    expect(origemDaConta({ projetoId: obra })).toBe("OBRA");
    expect(origemComLink({ projetoId: obra, projetoNumero: "OBR-1" })).toEqual({ rotulo: "Obra OBR-1", href: `/projetos/${obra}?aba=financeiro` });
    expect(sp((await prisma.projetoHistorico.findFirst({ where: { projetoId: obra, acao: "RECEBIMENTO" } })).detalhes)).toBe(
      "Plano: — → Entrada + parcelas; Nova: entrada de R$ 145.950,00 (05/12/2026); Nova: parcela de R$ 170.275,00 (10/01/2027); Nova: parcela de R$ 170.275,00 (10/02/2027)");
  });

  it("a obra de um orçamento com entrada: o plano já traz a entrada e o saldo combinados; sem entrada, nada", async () => {
    expect((await chamar("plano", "GET", { id: obra })).json.doOrcamento).toEqual([]);
    const orc = await prisma.orcamento.create({ data: {
      empresaId: "e1", clienteId: "c1", criadoPorId: "uA", codigo: "ORC-77", tokenPublico: "t77", nome: "Sede (fictícia)", status: "APROVADO", totalGeral: 486500,
      parcelasPlano: [{ vencimento: "2026-12-05", valor: 145950, entrada: { tipo: "PERCENTUAL", valor: 30 } }, { vencimento: "2027-01-05", valor: 340550 }],
    } });
    await prisma.projeto.update({ where: { id: obra }, data: { orcamentoId: orc.id } });
    expect((await chamar("plano", "GET", { id: obra })).json.doOrcamento).toEqual([{ vencimento: "2026-12-05", valor: 145950 }, { vencimento: "2027-01-05", valor: 340550 }]);
  });

  it("editar a linha muda a conta; a linha que sai cancela a conta; trocar o plano para Por medição tira as linhas", async () => {
    const r1 = (await salvar({ plano: "ENTRADA_PARCELAS", linhas: [linha("ENTRADA", "2026-12-05", 145950), linha("PARCELA", "2027-01-10", 340550)] })).json;
    const [e, p] = r1.linhas;
    const r2 = await salvar({ plano: "ENTRADA_PARCELAS", linhas: [linha("ENTRADA", "2026-12-08", 150000, e.id)] });
    expect(r2.status).toBe(200);
    expect(await resumo()).toEqual([["PREVISTO", 150000, "2026-12-08", null], ["CANCELADO", 340550, "2027-01-10", null]]);
    expect((await contas()).find((c: any) => c.status === "CANCELADO").motivoCancelamento).toBe("Saiu do plano de recebimento da obra OBR-1");
    expect(await prisma.contaReceberEvento.count({ where: { tipo: "EDITADA" } })).toBe(1);
    expect(await prisma.projetoParcela.count({ where: { id: p.id } })).toBe(0);
    expect(r2.json.aviso.replace(/ /g, " ")).toBe("O plano soma R$ 150.000,00: R$ 336.500,00 abaixo do valor fechado.");
    const r3 = await salvar({ plano: "MEDICAO", linhas: [] });
    expect(r3.json).toMatchObject({ plano: "MEDICAO", linhas: [], pelasMedicoes: 486500 });
    expect((await resumo()).map((x: any) => x[0])).toEqual(["CANCELADO", "CANCELADO"]);
  });

  it("a conta recebida trava a linha: não muda, não sai, e a forma de faturamento não muda; as outras seguem livres", async () => {
    const r1 = (await salvar({ plano: "ENTRADA_PARCELAS", linhas: [linha("ENTRADA", "2026-12-05", 145950), linha("PARCELA", "2027-01-10", 340550)] })).json;
    const [e, p] = r1.linhas;
    await prisma.contaReceber.update({ where: { id: e.contas[0].id }, data: { status: "A_RECEBER" } });
    await receber(e.contas[0].id, 50000); // recebimento parcial já trava
    const lida = (await chamar("plano", "GET", { id: obra })).json;
    expect(lida.linhas[0].travada).toBe("Já tem recebimento parcial: estorne antes de cancelar.");
    const mudar = await salvar({ plano: "ENTRADA_PARCELAS", linhas: [linha("ENTRADA", "2026-12-05", 100000, e.id), linha("PARCELA", "2027-01-10", 340550, p.id)] });
    expect([mudar.status, mudar.json.campos]).toEqual([409, { "linhas.0.valor": "Esta linha não pode mudar: Já tem recebimento parcial: estorne antes de cancelar." }]);
    const tirar = await salvar({ plano: "ENTRADA_PARCELAS", linhas: [linha("PARCELA", "2027-01-10", 340550, p.id)] });
    expect([tirar.status, sp(tirar.json.erro)]).toEqual([409, "A entrada de R$ 145.950,00 não pode sair do plano: Já tem recebimento parcial: estorne antes de cancelar."]);
    const forma = await salvar({ plano: "ENTRADA_PARCELAS", faturamento: "SEPARADO", divisaoTipo: "PERCENTUAL", divisaoMateriais: 60, linhas: [linha("ENTRADA", "2026-12-05", 145950, e.id), linha("PARCELA", "2027-01-10", 340550, p.id)] });
    expect([forma.status, forma.json.campos]).toEqual([409, { faturamento: "Há linhas do plano já recebidas ou com boleto: a forma de faturamento não pode mudar." }]);
    // A parcela livre muda
    const ok = await salvar({ plano: "ENTRADA_PARCELAS", linhas: [linha("ENTRADA", "2026-12-05", 145950, e.id), linha("PARCELA", "2027-01-20", 340550, p.id)] });
    expect(ok.status).toBe(200);
    expect((await resumo())[1]).toEqual(["PREVISTO", 340550, "2027-01-20", null]);
  });

  it("faturamento separado: duas contas por linha que somam a linha; mudar a divisão refaz; voltar a serviço deixa uma", async () => {
    // 62% de 145.950,00 = 90.489,00 (materiais); serviço 55.461,00. Parcela 340.550,00: 211.141,00 + 129.409,00
    const r = await salvar({ plano: "MISTO", faturamento: "SEPARADO", divisaoTipo: "PERCENTUAL", divisaoMateriais: "62", linhas: [linha("ENTRADA", "2026-12-05", 145950)] });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json).toMatchObject({ faturamento: "SEPARADO", divisaoTipo: "PERCENTUAL", divisaoMateriais: 62, pelasMedicoes: 340550 });
    expect(await resumo()).toEqual([["PREVISTO", 90489, "2026-12-05", "MATERIAIS"], ["PREVISTO", 55461, "2026-12-05", "SERVICO"]]);
    expect((await contas()).map((c: any) => c.descricao)).toEqual(["Entrada (materiais e equipamentos) — OBR-1 Sede (fictícia)", "Entrada (serviços) — OBR-1 Sede (fictícia)"]);
    const id = r.json.linhas[0].id;
    const v = await salvar({ plano: "MISTO", faturamento: "SEPARADO", divisaoTipo: "VALOR", divisaoMateriais: "97.300,00", linhas: [linha("ENTRADA", "2026-12-05", 145950, id)] });
    // 97.300 ÷ 486.500 = 20%: materiais 29.190,00 e serviço 116.760,00
    expect((await resumo()).filter((x: any) => x[0] === "PREVISTO")).toEqual([["PREVISTO", 29190, "2026-12-05", "MATERIAIS"], ["PREVISTO", 116760, "2026-12-05", "SERVICO"]]);
    expect(v.json.linhas[0].contas.map((c: any) => c.documento)).toEqual(["MATERIAIS", "SERVICO"]);
    await salvar({ plano: "MISTO", faturamento: "SERVICO", linhas: [linha("ENTRADA", "2026-12-05", 145950, id)] });
    const vivas = (await resumo()).filter((x: any) => x[0] === "PREVISTO");
    expect(vivas).toEqual([["PREVISTO", 145950, "2026-12-05", null]]);
    expect((await contas()).filter((c: any) => c.status === "CANCELADO").map((c: any) => c.motivoCancelamento)).toEqual(["Forma de faturamento da obra OBR-1 alterada", "Forma de faturamento da obra OBR-1 alterada"]);
    // Valor de materiais acima do valor fechado: erro no campo
    const alto = await salvar({ plano: "MISTO", faturamento: "SEPARADO", divisaoTipo: "VALOR", divisaoMateriais: 486500, linhas: [] });
    expect([alto.status, sp(alto.json.campos.divisaoMateriais)]).toEqual([400, "O valor de materiais precisa ficar abaixo do valor fechado (R$ 486.500,00)."]);
  });

  it("tudo na entrega: uma linha; erros no campo; permissão Projetos › Medições; obra inativa; multiempresa", async () => {
    const dois = await salvar({ plano: "ENTREGA", linhas: [linha("ENTREGA", "2027-03-30", 486500), linha("ENTREGA", "2027-03-31", 1)] });
    expect([dois.status, dois.json.campos]).toEqual([400, { linhas: "Tudo na entrega tem uma linha só." }]);
    const ok = await salvar({ plano: "ENTREGA", linhas: [linha("ENTREGA", "2027-03-30", 486500)] });
    expect((await contas()).map((c: any) => c.descricao)).toEqual(["Na entrega — OBR-1 Sede (fictícia)"]);
    expect(ok.json.linhas[0].contas[0].status).toBe("PREVISTO");
    so({ projetos: ["visualizar", "editar"] });
    expect((await chamar("plano", "GET", { id: obra })).status).toBe(200);
    expect((await salvar({ plano: "MEDICAO" })).status).toBe(403);
    so({ projetos: ["visualizar", "medicoes"] });
    expect((await salvar({ plano: "ENTREGA", linhas: [linha("ENTREGA", "2027-03-30", 486500, ok.json.linhas[0].id)] })).status).toBe(200);
    como(permissoesTotais(), "e2");
    expect((await chamar("plano", "GET", { id: obra })).status).toBe(404);
    expect((await salvar({ plano: "MEDICAO" })).status).toBe(404);
    como();
    await prisma.projeto.update({ where: { id: obra }, data: { ativo: false } });
    expect((await salvar({ plano: "MEDICAO" })).status).toBe(409);
  });
});
