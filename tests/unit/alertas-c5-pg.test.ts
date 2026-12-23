/**
 * Cobrança C5 — alertas no sino e no painel: despesa possivelmente duplicada e receita de serviço sem NFS-e.
 *  - a regra pura dos grupos (mesmo fornecedor, valor e vencimento; lançamentos diferentes; uma em aberto);
 *  - PostgreSQL real: a contagem do sino (fora do número vermelho), da empresa de quem pede e com a permissão;
 *  - "Não são duplicadas": a rota marca (Fluxo de caixa), o grupo some, a linha do tempo da despesa registra;
 *  - a receita sem NFS-e: a mesma regra do card "Em aberto" da central (pedido recebido e sem nota).
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/alertas-c5-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, permissoesVazias, type Permissoes } from "@/lib/permissoes";
import { escopoDoSino } from "@/lib/alertas/sino";
import { itemPendencia, painelDePendencias } from "@/lib/alertas/pendencias";
import { totalDoSino } from "@/lib/alertas/lidos";
import { chaveDuplicidade, montarGrupos, URL_DESPESAS_DUPLICADAS, type ContaDuplicidade } from "@/lib/financeiro/despesas-duplicadas";
import { hrefReceitasSemNfse, URL_RECEITAS_SEM_NFSE } from "@/lib/financeiro/receitas-sem-nfse";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_alertas_c5_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const conta = (o: Partial<ContaDuplicidade>): ContaDuplicidade => ({
  id: "x", numero: "1", descricao: "Aluguel", fornecedorId: "f1", fornecedor: "Imobiliária", valor: 1500, vencimento: "2027-02-10",
  status: "PENDENTE", lancamentoId: null, conferida: false, ...o,
});

describe("Despesas possivelmente duplicadas — a regra", () => {
  it("a chave: cadastro ou nome (sem acento, maiúscula nem espaço), valor em centavos e dia", () => {
    expect(chaveDuplicidade(conta({}))).toBe("id:f1|150000|2027-02-10");
    expect(chaveDuplicidade(conta({ fornecedorId: null, fornecedor: "  Imobiliária   Sul " }))).toBe("nome:imobiliaria sul|150000|2027-02-10");
    expect(chaveDuplicidade(conta({ fornecedorId: null, fornecedor: " " }))).toBeNull();
    expect(chaveDuplicidade(conta({ valor: 0 }))).toBeNull();
  });

  it("grupo: 2+ lançamentos, alguma em aberto, alguma não conferida; cancelada e parcelas do mesmo lançamento não contam", () => {
    const g = montarGrupos([
      conta({ id: "a", numero: "10" }), conta({ id: "b", numero: "9", status: "PAGO_TOTAL" }),
      // parcelas do mesmo lançamento (L) com o mesmo vencimento: não é duplicidade
      conta({ id: "L", numero: "20", fornecedorId: "f2", vencimento: "2027-03-01" }), conta({ id: "L2", numero: "21", fornecedorId: "f2", vencimento: "2027-03-01", lancamentoId: "L" }),
      // as duas pagas: já não há o que pagar de novo
      conta({ id: "p1", numero: "30", fornecedorId: "f3", status: "PAGO_TOTAL" }), conta({ id: "p2", numero: "31", fornecedorId: "f3", status: "PAGO_TOTAL" }),
      // cancelada não conta
      conta({ id: "c1", numero: "40", fornecedorId: "f4" }), conta({ id: "c2", numero: "41", fornecedorId: "f4", status: "CANCELADO" }),
      // conferidas as duas: some
      conta({ id: "k1", numero: "50", fornecedorId: "f5", conferida: true }), conta({ id: "k2", numero: "51", fornecedorId: "f5", conferida: true }),
      // uma nova igual às conferidas: volta
      conta({ id: "m1", numero: "60", fornecedorId: "f6", conferida: true }), conta({ id: "m2", numero: "61", fornecedorId: "f6", conferida: true }), conta({ id: "m3", numero: "62", fornecedorId: "f6", vencimento: "2027-02-10" }),
    ]);
    expect(g.map((x) => [x.chave, x.contas.map((c) => c.id)])).toEqual([
      ["id:f1|150000|2027-02-10", ["b", "a"]],
      ["id:f6|150000|2027-02-10", ["m1", "m2", "m3"]],
    ]);
  });

  it("o toque da receita sem NFS-e: uma abre a fatura; várias, a lista com o filtro da central", () => {
    expect(hrefReceitasSemNfse(1, "m1")).toBe("/financeiro/faturas/m1");
    expect(hrefReceitasSemNfse(2, "m1")).toBe(URL_RECEITAS_SEM_NFSE);
    expect(URL_RECEITAS_SEM_NFSE).toBe("/financeiro/medicoes?status=PC_RECEBIDO&nota=sem&periodo=todos");
  });
});

const logar = (empresaId = "e1", permissoes: Permissoes = permissoesTotais()) => {
  sessao.atual = { user: { id: empresaId === "e1" ? "u1" : "u2", name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({}) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

vi.setConfig({ testTimeout: 120_000 });

describe.skipIf(!URL_PG)("Cobrança C5: alertas no sino (PostgreSQL real)", () => {
  let prisma: any;
  let sino: typeof import("@/lib/alertas/sino-server");
  const AGORA = new Date("2027-02-05T15:00:00.000Z");
  const contar = (empresaId = "e1", permissoes: Permissoes = permissoesTotais(), painel = false) =>
    sino.contarSino({ empresaId, usuarioId: empresaId === "e1" ? "u1" : "u2", escopo: escopoDoSino({ permissoes, role: "OPERADOR", restrito: false }), filtroTecnico: {}, agora: AGORA, painel });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    sino = await import("@/lib/alertas/sino-server");
    for (const [id, nome] of [["e1", "Clima Total"], ["e2", "Outra"]]) {
      await prisma.empresa.create({ data: { id, nome, cnpj: id === "e1" ? "12345678000190" : "98765432000110", email: `${id}@x.com` } });
      await prisma.usuario.create({ data: { id: id === "e1" ? "u1" : "u2", empresaId: id, nome: "Ana", email: `ana-${id}@x.com`, senha: "x" } });
      await prisma.fornecedor.create({ data: { id: `f-${id}`, empresaId: id, nome: "Imobiliária Sul" } });
      await prisma.cliente.create({ data: { id: `c-${id}`, empresaId: id, nome: "Hospital", cpfCnpj: id === "e1" ? "11222333000181" : "11444777000161" } });
    }
    const venc = new Date("2027-02-10T00:00:00.000Z");
    const cp = (id: string, numero: string, o: Record<string, unknown> = {}) => prisma.contaPagar.create({ data: {
      id, empresaId: "e1", numero, fornecedorId: "f-e1", fornecedor: "Imobiliária Sul", descricao: "Aluguel de fevereiro",
      valorTotal: 1500, saldoRestante: 1500, dataVencimento: venc, ...o,
    } });
    await cp("d1", "101");
    await cp("d2", "102", { status: "PAGO_TOTAL", valorPago: 1500, saldoRestante: 0 });
    // Outro valor e outro dia: não entram
    await cp("d3", "103", { valorTotal: 1499.99, saldoRestante: 1499.99 });
    await cp("d4", "104", { dataVencimento: new Date("2027-02-11T00:00:00.000Z") });
    // A outra empresa tem o mesmo par: não aparece para a e1 (e conta para ela)
    for (const [id, numero] of [["o1", "1"], ["o2", "2"]]) {
      await prisma.contaPagar.create({ data: { id, empresaId: "e2", numero, fornecedorId: "f-e2", fornecedor: "Imobiliária Sul", descricao: "Aluguel", valorTotal: 1500, saldoRestante: 1500, dataVencimento: venc } });
    }
    // Faturas: uma com pedido recebido e sem nota; uma com a NF registrada à mão; uma ainda esperando o pedido
    const med = (id: string, status: string, o: Record<string, unknown> = {}) => prisma.medicao.create({ data: {
      id, empresaId: "e1", clienteId: "c-e1", numero: id, status, tokenPublico: `tk-${id}`, valorTotal: 1000, valorLiquido: 1000, ...o,
    } });
    await med("m1", "PC_RECEBIDO");
    await med("m2", "PC_RECEBIDO", { nfNumero: "555" });
    await med("m3", "AGUARDANDO_PC");
  }, 240_000);

  beforeEach(() => logar());

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("o sino: um grupo de duplicadas e uma receita sem NFS-e, fora do número vermelho; o painel mostra os dois", async () => {
    const c = await contar();
    expect(c.despesasDuplicadas).toBe(1);
    expect(c.receitasSemNfse).toBe(1);
    expect(c.receitasSemNfseTotal).toBe(1000);
    expect(c.receitaSemNfseMedicaoId).toBe("m1");
    // fora do número vermelho
    expect(totalDoSino({ ...c, despesasDuplicadas: 0, receitasSemNfse: 0 })).toBe(c.total);
    expect(itemPendencia("despesasDuplicadas", c)).toMatchObject({ valor: 1, href: URL_DESPESAS_DUPLICADAS, rotulo: "Despesas possivelmente duplicadas" });
    expect(itemPendencia("receitasSemNfse", c)).toMatchObject({ valor: 1, href: "/financeiro/faturas/m1", detalhe: "R$ 1.000,00" });
    const escopo = escopoDoSino({ permissoes: permissoesTotais(), role: "OPERADOR", restrito: false });
    const fin = painelDePendencias(await contar("e1", permissoesTotais(), true), escopo).find((a) => a.area === "financeiro")!;
    expect(fin.itens.map((i) => i.id)).toEqual(expect.arrayContaining(["despesasDuplicadas", "receitasSemNfse"]));
  });

  it("permissão: sem Financeiro não conta; Contas a pagar sem Fiscal vê só as duplicadas", async () => {
    const nada = await contar("e1", permissoesVazias());
    expect([nada.despesasDuplicadas, nada.receitasSemNfse]).toEqual([0, 0]);
    const p = permissoesVazias(); p.financeiro.visualizar = true;
    const so = await contar("e1", p);
    expect([so.despesasDuplicadas, so.receitasSemNfse]).toEqual([1, 0]);
    expect(escopoDoSino({ permissoes: p, role: "OPERADOR", restrito: true }).despesasDuplicadas).toBe(false);
    // Caçada da cobrança K-4: Fiscal sem Medições (o perfil Contador) não vê o alerta que abre a fatura
    p.financeiro.fiscal = true;
    expect((await contar("e1", p)).receitasSemNfse).toBe(0);
    p.financeiro.medicoes = true;
    expect((await contar("e1", p)).receitasSemNfse).toBe(1);
  });

  it("a tela e a rota: os grupos da empresa; 'Não são duplicadas' pede Fluxo de caixa, marca e o grupo some", async () => {
    const lido = await chamar("financeiro/despesas-duplicadas", "GET");
    expect(lido.status).toBe(200);
    expect(lido.json.grupos.map((g: any) => g.contas.map((c: any) => [c.id, c.href]))).toEqual([[["d1", "/financeiro/contas-pagar/d1"], ["d2", "/financeiro/contas-pagar/d2"]]]);
    logar("e1", permissoesVazias());
    expect((await chamar("financeiro/despesas-duplicadas", "GET")).status).toBe(403);
    const p = permissoesVazias(); p.financeiro.visualizar = true;
    logar("e1", p);
    expect((await chamar("financeiro/despesas-duplicadas", "POST", { contas: ["d1", "d2"] })).status).toBe(403);
    logar();
    expect((await chamar("financeiro/despesas-duplicadas", "POST", { contas: ["d1"] })).status).toBe(400);
    // Contas da outra empresa: nada é marcado
    expect((await chamar("financeiro/despesas-duplicadas", "POST", { contas: ["o1", "o2"] })).status).toBe(404);
    expect(await prisma.contaPagarEvento.count({ where: { contaPagarId: { in: ["o1", "o2"] } } })).toBe(0);
    const ok = await chamar("financeiro/despesas-duplicadas", "POST", { contas: ["d1", "d2"] });
    expect(ok).toEqual({ status: 200, json: { marcadas: 2 } });
    const ev = await prisma.contaPagarEvento.findMany({ where: { contaPagarId: "d1" } });
    expect(ev.map((e: any) => [e.tipo, e.detalhe, e.usuarioId])).toEqual([["DUPLICIDADE_CONFERIDA", "Conferida: não é duplicada (comparada com nº 102)", "u1"]]);
    expect((await contar()).despesasDuplicadas).toBe(0);
    // De novo: nada novo a marcar
    expect((await chamar("financeiro/despesas-duplicadas", "POST", { contas: ["d1", "d2"] })).json).toEqual({ marcadas: 0 });
    // A outra empresa continua com o dela
    expect((await contar("e2")).despesasDuplicadas).toBe(1);
  });

  it("uma conta nova igual traz o grupo de volta; cancelar a sobra tira", async () => {
    await prisma.contaPagar.create({ data: {
      id: "d5", empresaId: "e1", numero: "105", fornecedorId: "f-e1", fornecedor: "Imobiliária Sul", descricao: "Aluguel (de novo)",
      valorTotal: 1500, saldoRestante: 1500, dataVencimento: new Date("2027-02-10T00:00:00.000Z"),
    } });
    expect((await contar()).despesasDuplicadas).toBe(1);
    await prisma.contaPagar.updateMany({ where: { id: { in: ["d1", "d5"] } }, data: { status: "CANCELADO" } });
    expect((await contar()).despesasDuplicadas).toBe(0);
  });

  it("a receita sem NFS-e sai quando a nota é registrada e volta quando ela é tirada", async () => {
    await prisma.medicao.update({ where: { id: "m1" }, data: { nfNumero: "777" } });
    expect((await contar()).receitasSemNfse).toBe(0);
    await prisma.medicao.update({ where: { id: "m1" }, data: { nfNumero: null } });
    expect((await contar()).receitasSemNfse).toBe(1);
  });

  it("caçada da cobrança K-2: 'Boletos pagos hoje' conta as mesmas contas que o link abre", async () => {
    const { hrefBoletosPagosHoje } = await import("@/lib/financeiro/boleto-problema");
    const { filtroListaReceber } = await import("@/lib/financeiro/lista-receber-server");
    const hoje = new Date("2027-02-05T15:00:00.000Z"), ontem = new Date("2027-02-04T15:00:00.000Z"), amanha = new Date("2027-02-06T15:00:00.000Z");
    const cr = (id: string, o: Record<string, unknown>) => prisma.contaReceber.create({ data: {
      id, empresaId: "e1", clienteId: "c-e1", numero: id, descricao: "Mensalidade", valor: 500, valorRecebido: 500, status: "RECEBIDO",
      dataVencimento: ontem, boletoStatus: "PAGO", dataRecebimento: hoje, ...o,
    } });
    await cr("bp1", {});                                   // pago hoje pelo boleto: entra
    await cr("bp2", { dataRecebimento: ontem });           // pago ontem
    await cr("bp3", { excluidaEm: hoje });                 // excluída depois
    await cr("bp4", { boletoStatus: null });               // recebida hoje, sem boleto
    await cr("bp5", { dataRecebimento: amanha });          // recebimento com data de amanhã
    await cr("bp6", { status: "A_RECEBER", valorRecebido: 0 }); // pago no banco sem a baixa (é "Boleto com problema")
    await prisma.contaReceber.create({ data: { id: "bpX", empresaId: "e2", clienteId: "c-e2", numero: "X", descricao: "x", valor: 9, status: "RECEBIDO", boletoStatus: "PAGO", dataRecebimento: hoje } });
    const href = hrefBoletosPagosHoje(AGORA);
    expect(href).toBe("/financeiro/contas-receber?card=RECEBIDO&periodo=todos&boleto=pago&recDe=2027-02-05&recAte=2027-02-05");
    const sp = Object.fromEntries(new URL(href, "http://x").searchParams);
    const naLista = await prisma.contaReceber.findMany({ where: (await filtroListaReceber("e1", sp, AGORA)).where, select: { id: true } });
    expect(naLista.map((c: { id: string }) => c.id).filter((id: string) => id.startsWith("bp"))).toEqual(["bp1"]);
    expect((await contar()).boletosPagos).toBe(1);
    await prisma.contaReceber.deleteMany({ where: { id: { startsWith: "bp" } } });
  });
});
