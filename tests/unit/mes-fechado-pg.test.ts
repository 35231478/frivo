/**
 * MÊS FECHADO — PostgreSQL real e rotas reais. "Agora" é 15/03/2026; fevereiro é fechado à mão.
 *  - fechar e reabrir: permissão própria, só mês terminado, motivo ao reabrir, quem fez, dois cliques;
 *  - fechado: lançar sem o aviso visto, mudar valor/categoria/competência, cancelar, excluir, perda e lote são recusados (409, com
 *    o motivo) e NADA fica gravado; o lote segue com as contas de outros meses;
 *  - lançar com o aviso visto está em mes-fechado-lancar-pg;
 *  - continua valendo: receber e pagar o principal, mudar a descrição, mudar o vencimento (a competência fica);
 *  - juros com data dentro do mês fechado são recusados; com data de março, entram;
 *  - reaberto, tudo volta; outra empresa não é afetada; o pacote enviado ao contador também fecha.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_mes_fechado_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({ enviarConfirmacaoPagamento: vi.fn(async () => {}) }));

const logar = (id: "uA" | "uB" | "uC" = "uA") => {
  const permissoes = permissoesTotais();
  if (id === "uC") permissoes.financeiro.fecharMes = false;
  sessao.atual = { user: { id, name: { uA: "Ana", uB: "Beto", uC: "Caio" }[id], email: `${id}@x.com`, empresaId: id === "uB" ? "e2" : "e1", role: "OPERADOR", permissoes, tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, corpo?: unknown, id?: string, url = "http://localhost/api/x") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const res: Response = await mod[metodo](
    new NextRequest(url, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) }),
    { params: Promise.resolve({ id }) },
  );
  return { status: res.status, json: await res.json().catch(() => null) };
}
const fechar = (acao: "FECHAR" | "REABRIR", mes = "2026-02", motivo?: string) => chamar("contador/fechamento", "POST", { mes, acao, motivo });
const FEV = "Fevereiro de 2026 está fechado: nada muda nessa competência. Para alterar, reabra em Fechamento do mês.";
const FEV_BAIXA = "Fevereiro de 2026 está fechado: pagamento e recebimento não entram com data desse mês. Para usar a data, reabra em Fechamento do mês.";
const chave = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;
vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("mês fechado (PostgreSQL real)", () => {
  let prisma: any;
  const receita = (extra: Record<string, unknown> = {}) => chamar("contas-receber", "POST", { clienteId: sessao.atual.user.empresaId === "e2" ? "c2" : "c1", descricao: "Manutenção", valor: 1000, dataVencimento: "2026-02-20", ...extra });
  const despesa = (extra: Record<string, unknown> = {}) => chamar("contas-pagar", "POST", { fornecedorId: "f1", descricao: "Peças", valorTotal: 500, dataVencimento: "2026-02-10", categoriaId: "catD", ...extra });
  const retrato = async () => JSON.stringify([
    await prisma.contaReceber.findMany({ orderBy: { id: "asc" } }), await prisma.contaPagar.findMany({ orderBy: { id: "asc" } }),
    await prisma.contaReceberRecebimento.findMany({ orderBy: { id: "asc" } }), await prisma.pagamentoContaPagar.findMany({ orderBy: { id: "asc" } }),
    await prisma.contaReceberEvento.count(), await prisma.contaPagarEvento.count(),
  ]);
  /** Recusada com o motivo, e nada gravado */
  const recusa = async (fn: () => Promise<{ status: number; json: any }>, erro = FEV) => {
    const antes = await retrato();
    const r = await fn();
    expect([r.status, r.json]).toEqual([409, expect.objectContaining({ erro })]);
    expect(await retrato()).toBe(antes);
  };
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" }] });
    await prisma.usuario.createMany({ data: [["uA", "e1", "Ana"], ["uC", "e1", "Caio"], ["uB", "e2", "Beto"]].map(([id, empresaId, nome]) => ({ id, empresaId, nome, email: `${id}@x.com`, senha: "x" })) });
    await prisma.cliente.createMany({ data: [["c1", "e1"], ["c2", "e2"]].map(([id, empresaId]) => ({ id, empresaId, nome: "Hospital", cpfCnpj: "11222333000181", cep: "74000000", endereco: "Rua 1", cidade: "Goiânia", estado: "GO" })) });
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "Friopeças" } });
    await prisma.contaBancaria.create({ data: { id: "cb1", empresaId: "e1", nome: "Banco" } });
    await prisma.categoriaFinanceira.createMany({ data: [{ id: "catD", empresaId: "e1", nome: "Peças", tipo: "DESPESA" }, { id: "catD2", empresaId: "e1", nome: "Ferramentas", tipo: "DESPESA" }] });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-03-15T15:00:00.000Z"));
    logar();
    for (const [nome, fn] of [
      ["r1", () => receita()], ["r2", () => receita({ descricao: "Peças" })], ["r3", () => receita({ dataVencimento: "2026-03-20" })],
      ["d1", () => despesa()], ["d2", () => despesa({ dataVencimento: "2026-03-10", dataCompetencia: "2026-02-28" })], ["d3", () => despesa({ dataVencimento: "2026-03-12" })],
    ] as const) {
      const r = await fn();
      expect([nome, r.status, r.json?.erro]).toEqual([nome, 201, undefined]);
      ids[nome] = r.json.id;
    }
  }, 240_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("fechar pede a permissão própria e um mês terminado; dois cliques registram uma vez; fica quem fez", async () => {
    logar("uC");
    expect((await fechar("FECHAR")).status).toBe(403);
    logar();
    expect((await fechar("FECHAR", "2026-03")).json.erro).toBe("O mês ainda não terminou. Feche a partir do dia 1º do mês seguinte.");
    expect((await fechar("REABRIR")).status).toBe(400);
    const dois = await Promise.all([fechar("FECHAR"), fechar("FECHAR")]);
    expect(dois.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await prisma.financeiroFechamento.findMany({ select: { competencia: true, acao: true, usuarioId: true, usuarioNome: true } })).toEqual([{ competencia: "2026-02", acao: "FECHAR", usuarioId: "uA", usuarioNome: "Ana" }]);
    const g = await chamar("contador/fechamento", "GET", undefined, undefined, "http://localhost/api/x?mes=2026-02");
    expect(g.json.situacao).toMatchObject({ fechado: true, historico: [{ acao: "FECHAR", quem: "Ana" }] });
  });

  it("lançar na competência fechada sem o aviso visto é recusado: pelo vencimento, pela competência, parcelada e repetida", async () => {
    await recusa(() => receita());
    await recusa(() => receita({ dataVencimento: "2026-04-10", dataCompetencia: "2026-02-28" }));
    await recusa(() => receita({ parcelas: [{ vencimento: "2026-02-20", valor: 500 }, { vencimento: "2026-03-20", valor: 500 }] }));
    await recusa(() => despesa());
    await recusa(() => despesa({ parcelas: [{ vencimento: "2026-02-10", valor: 250 }, { vencimento: "2026-03-10", valor: 250 }] }));
    await recusa(() => despesa({ dataVencimento: "2026-04-10", dataCompetencia: "2026-02-10" }));
  });

  it("mudar o que conta é recusado: valor, categoria e trazer a competência para dentro ou para fora", async () => {
    await recusa(() => chamar("contas-receber/[id]", "PUT", { valor: 1100 }, ids.r1));
    await recusa(() => chamar("contas-receber/[id]", "PUT", { dataCompetencia: "2026-03-01" }, ids.r1));
    await recusa(() => chamar("contas-receber/[id]", "PUT", { dataCompetencia: "2026-02-15" }, ids.r3));
    await recusa(() => chamar("contas-pagar/[id]", "PUT", { valorTotal: 510 }, ids.d1));
    await recusa(() => chamar("contas-pagar/[id]", "PUT", { categoriaId: "catD2" }, ids.d2));
  });

  it("cancelar e excluir são recusados", async () => {
    await recusa(() => chamar("contas-receber/[id]", "PUT", { status: "CANCELADO", motivoCancelamento: "Desistiu" }, ids.r1));
    await recusa(() => chamar("contas-receber/[id]", "DELETE", { motivo: "Engano" }, ids.r1));
    await recusa(() => chamar("contas-pagar/[id]", "DELETE", { motivo: "Engano" }, ids.d1));
  });

  it("a descrição e o vencimento mudam; a competência de fevereiro fica gravada, com a linha no histórico", async () => {
    expect((await chamar("contas-receber/[id]", "PUT", { descricao: "Manutenção do chiller", dataVencimento: "2026-03-25" }, ids.r1)).status).toBe(200);
    const c = await prisma.contaReceber.findUnique({ where: { id: ids.r1 } });
    expect([c.descricao, chave(c.dataVencimento), chave(c.dataCompetencia)]).toEqual(["Manutenção do chiller", "2026-03-25", "2026-02-20"]);
    expect(await prisma.contaReceberEvento.count({ where: { contaReceberId: ids.r1, detalhe: "Competência mantida em 20/02/2026: o mês está fechado." } })).toBe(1);
    expect((await chamar("contas-pagar/[id]", "PUT", { dataVencimento: "2026-03-30" }, ids.d1)).status).toBe(200);
    const d = await prisma.contaPagar.findUnique({ where: { id: ids.d1 } });
    expect([chave(d.dataVencimento), chave(d.dataCompetencia)]).toEqual(["2026-03-30", "2026-02-10"]);
  });

  it("mês fechado e edição ao mesmo tempo valem juntos: o aviso vem primeiro, e confirmar não passa por cima do mês fechado", async () => {
    for (const [rota, id, valor, tabela] of [["contas-receber/[id]", ids.r2, "valor", "contaReceber"], ["contas-pagar/[id]", ids.d2, "valorTotal", "contaPagar"]] as const) {
      const c = await prisma[tabela].findUnique({ where: { id } });
      const antes = { descricao: c.descricao, [valor]: Number(c[valor]) };
      expect((await chamar(rota, "PUT", { descricao: "Do colega", antes }, id)).status, rota).toBe(200);
      const r = await chamar(rota, "PUT", { descricao: "Minha", antes }, id);
      expect([r.status, r.json.mudou], rota).toEqual([409, true]);
      expect(r.json.erro).toMatch(/^Alterado por Ana .*Do colega/);
      // Salvar mesmo assim, com o valor junto: o mês fechado recusa e nada entra
      await recusa(() => chamar(rota, "PUT", { descricao: "Minha", [valor]: Number(c[valor]) + 1, antes, gravarPorCima: true }, id));
      expect((await prisma[tabela].findUnique({ where: { id } })).descricao).toBe("Do colega");
      // Várias gravações no mesmo instante: vale uma, as outras avisam
      const aberto = { descricao: "Do colega" };
      const rs = await Promise.all([1, 2, 3, 4].map((i) => chamar(rota, "PUT", { descricao: `Junto ${i}`, antes: aberto }, id)));
      expect(rs.map((x) => x.status).sort(), rota).toEqual([200, 409, 409, 409]);
      expect(rs.filter((x) => x.status === 409).every((x) => x.json.mudou)).toBe(true);
    }
  });

  it("receber e pagar: com data de fevereiro (fechado) é recusado, com ou sem juros; com data de março entra", async () => {
    const receber = (c: object, id = ids.r2) => () => chamar("contas-receber/[id]/recebimentos", "POST", { contaBancariaId: "cb1", ...c }, id);
    const pagar = (c: object, id = ids.d2) => () => chamar("contas-pagar/[id]/pagamentos", "POST", { contaBancariaId: "cb1", ...c }, id);
    // A conta é de fevereiro ou de março: o que vale é a data em que o dinheiro entrou ou saiu
    for (const fn of [
      receber({ valor: 1000, data: "2026-02-25", juros: 12.34 }), receber({ valor: 400, data: "2026-02-28" }), receber({ valor: 100, data: "2026-02-28" }, ids.r3),
      pagar({ valor: 100, dataPagamento: "2026-02-28" }), pagar({ valor: 100, dataPagamento: "2026-02-28" }, ids.d3),
    ]) await recusa(fn, FEV_BAIXA);
    await recusa(() => despesa({ dataVencimento: "2026-03-10", dataCompetencia: "2026-03-10", baixaEm: "2026-02-27", contaBancariaId: "cb1" }), FEV_BAIXA);
    expect((await receber({ valor: 400, data: "2026-03-01" })()).status).toBe(201);
    expect((await receber({ valor: 600, data: "2026-03-10", juros: 12.34 })()).status).toBe(201);
    const outra = (await despesa({ dataVencimento: "2026-03-10", dataCompetencia: "2026-03-10" })).json.id;
    expect((await pagar({ valor: 500, dataPagamento: "2026-03-01" }, outra)()).status).toBe(201);
    const c = await prisma.contaReceber.findUnique({ where: { id: ids.r2 } });
    expect([c.status, Number(c.valorRecebido)]).toEqual(["RECEBIDO", 1000]);
  });

  it("baixa em lote com data do mês fechado: as contas ficam de fora com o motivo, e nada é gravado", async () => {
    const antes = await retrato();
    for (const [rota, id] of [["contas-pagar/lote", ids.d3], ["contas-receber/lote", ids.r3]] as const) {
      const r = await chamar(rota, "POST", { ids: [id], acao: "baixar", data: "2026-02-28", contaBancariaId: "cb1" });
      expect([r.status, r.json.feitas, r.json.ignoradas?.map((x: any) => x.motivo)], rota).toEqual([200, [], [FEV_BAIXA]]);
    }
    expect(await retrato()).toBe(antes);
  });

  it("recuperar uma perda com data do mês fechado é recusado; com data de mês aberto entra", async () => {
    const c = (await receita({ descricao: "Perdida", dataVencimento: "2026-03-05" })).json.id;
    await prisma.contaReceber.update({ where: { id: c }, data: { status: "PERDA", valorPerda: 1000, perdaEm: new Date("2026-03-06T12:00:00Z"), motivoPerda: "Cliente fechou" } });
    const recuperar = (data: string, valor: number) => () => chamar("contas-receber/[id]/perda/reverter", "POST", { modo: "RECUPERAR", valor, data, contaBancariaId: "cb1" }, c);
    await recusa(recuperar("2026-02-28", 1000), FEV_BAIXA);
    await recusa(recuperar("2026-02-28", 300), FEV_BAIXA);
    expect((await recuperar("2026-03-10", 1000)()).status).toBe(200);
  });

  it("o que o banco comprova entra: o boleto pago e a linha do extrato com data do mês fechado", async () => {
    const { registrarRecebimento } = await import("@/lib/financeiro/parcelas-server");
    const { registrarPagamentoPagar } = await import("@/lib/financeiro/pagamento-pagar-server");
    const desfazer = new Error("desfaz");
    const data = new Date("2026-02-28T00:00:00Z");
    await expect(prisma.$transaction(async (tx: any) => {
      expect((await registrarRecebimento(tx, { empresaId: "e1", contaId: ids.r3, valor: 10, data, origem: "BOLETO" })).valor).toBe(10);
      expect((await registrarRecebimento(tx, { empresaId: "e1", contaId: ids.r3, valor: 20, data, origem: "MANUAL", peloExtrato: true })).valor).toBe(20);
      expect(Number((await registrarPagamentoPagar(tx, { empresaId: "e1", contaId: ids.d3, pagamento: { valor: 30, dataPagamento: data, peloExtrato: true } })).pagamento.valor)).toBe(30);
      throw desfazer;
    })).rejects.toBe(desfazer);
  });

  it("no lote, a conta do mês fechado fica de fora com o motivo e as outras seguem", async () => {
    const r = await chamar("contas-pagar/lote", "POST", { ids: [ids.d2, ids.d3], acao: "cancelar", motivo: "Pedido desfeito" });
    expect(r.status).toBe(200);
    expect(r.json.ignoradas).toEqual([expect.objectContaining({ id: ids.d2, motivo: FEV })]);
    const [d2, d3] = await Promise.all([ids.d2, ids.d3].map((id) => prisma.contaPagar.findUnique({ where: { id } })));
    expect([d2.status === "CANCELADO", d3.status]).toEqual([false, "CANCELADO"]);
    expect(await prisma.contaPagarEvento.count({ where: { contaPagarId: ids.d2, tipo: "CANCELADA" } })).toBe(0);
  });

  it("o detalhe da conta diz o mês fechado; a de outro mês, não", async () => {
    expect((await chamar("contas-receber/[id]", "GET", undefined, ids.r1)).json.mesFechado).toBe("2026-02");
    expect((await chamar("contas-receber/[id]", "GET", undefined, ids.r3)).json.mesFechado).toBe(null);
    expect((await chamar("contas-pagar/[id]/detalhe", "GET", undefined, ids.d1)).json.mesFechado).toBe("2026-02");
  });

  it("outra empresa não é afetada", async () => {
    logar("uB");
    expect((await receita()).status).toBe(201);
    logar();
  });

  it("reabrir pede o motivo e devolve tudo; o pacote enviado depois fecha de novo", async () => {
    expect((await fechar("REABRIR")).json.erro).toBe("Informe o motivo para reabrir.");
    vi.setSystemTime(new Date("2026-03-16T15:00:00.000Z"));
    expect((await fechar("REABRIR", "2026-02", "Nota esquecida")).json.situacao.fechado).toBe(false);
    expect((await receita()).status).toBe(201);
    expect((await chamar("contas-receber/[id]", "PUT", { valor: 1100 }, ids.r1)).status).toBe(200);
    expect((await chamar("contas-pagar/[id]", "DELETE", { motivo: "Lançada em dobro" }, ids.d1)).status).toBe(200);
    await prisma.pacoteContadorEnvio.create({ data: { empresaId: "e1", competencia: "2026-02", situacao: "ENVIADO", destinatarios: [], criadoEm: new Date("2026-03-17T12:00:00Z") } as any });
    await recusa(() => receita());
    // Reabrir a conta cancelada poria o valor de volta em fevereiro
    await recusa(() => chamar("contas-pagar/[id]/reabrir", "POST", undefined, ids.d1));
  });
});
