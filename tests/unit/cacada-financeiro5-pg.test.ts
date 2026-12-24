/**
 * Caçada do financeiro, 5ª volta (docs/varredura/cacada-financeiro5.md): PostgreSQL real, rotas de verdade.
 *  - F5-1: "Esta e as próximas em aberto" na despesa que se repete não recua o vencimento das próximas.
 *  - F5-2: devolver ao fornecedor abate a parcela e leva o rateio dela junto.
 *  - F5-3: renegociar leva o rateio (ou as categorias diferentes) das originais para a conta nova.
 *  - F5-4: o Editar avisa que o mês está fechado antes de a pessoa preencher.
 *  - F5-5: a conta da despesa de campo abre com o valor travado (o servidor já recusava).
 *  - F5-6: a conta cancelada pela alteração da compra não reabre em dobro.
 *  - F5-7: pular, pausar, retomar e encerrar a repetição ficam no histórico de cada conta.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/cacada-financeiro5-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cacada_fin5_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
/** "Hoje": 20/01/2027, meio-dia em Brasília */
const AGORA = new Date("2027-01-20T15:00:00Z");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

/** O "R$" sai com o espaço que não quebra */
const liso = (t: string) => t.replace(/\u00a0/g, " ");

async function chamar(rota: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("Caçada do financeiro 5 (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
    await prisma.empresa.create({ data: { id: "e1", nome: "Polar Clima", cnpj: "12.345.678/0001-90", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x" } });
    await prisma.contaBancaria.create({ data: { id: "inter", empresaId: "e1", nome: "Inter PJ", padrao: true } });
  }, 240_000);

  afterAll(async () => {
    vi.useRealTimers();
    if (!URL_PG) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  beforeEach(() => {
    vi.setSystemTime(AGORA);
    sessao.atual = { user: { id: "uA", name: "Ana Souza", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
  });

  describe("F5-1: esta e as próximas, na despesa que vence no mês seguinte ao da competência", () => {
    /** Energia: competência em janeiro, vencimento no dia 10 do mês seguinte */
    const energia = async (x: Record<string, unknown> = {}, repeticao: Record<string, unknown> = {}) => {
      const r = await chamar("contas-pagar", "POST", {
        descricao: "Energia", valorTotal: 800, dataVencimento: "2027-02-10", dataCompetencia: "2027-01-31", ...x,
        repeticao: { unidade: "MES", passo: 1, ocorrencias: 4, primeiroVencimento: "2027-02-10", ...repeticao },
      });
      expect(r.status, JSON.stringify(r.json)).toBe(201);
      return r.json.recorrenciaId as string;
    };
    const contas = async (recorrenciaId: string) => (await prisma.contaPagar.findMany({ where: { recorrenciaId }, orderBy: { recorrenciaNumero: "asc" } }))
      .map((c: any) => `${c.recorrenciaNumero}|${c.status}|${Number(c.valorTotal)}|${c.dataVencimento.toISOString().slice(0, 10)}`);
    const id = async (recorrenciaId: string, n: number) => (await prisma.contaPagar.findFirst({ where: { recorrenciaId, recorrenciaNumero: n } })).id;
    const proximas = (conta: string, corpo: Record<string, unknown>) => chamar("contas-pagar/[id]", "PUT", { ...corpo, escopo: "ESTA_E_PROXIMAS" }, { id: conta });

    it("só o valor mudou (a tela manda o vencimento igual): as datas das próximas ficam como estão", async () => {
      const regra = await energia();
      const r = await proximas(await id(regra, 2), { valorTotal: 950, dataVencimento: "2027-03-10" });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      expect(await contas(regra)).toEqual(["1|PENDENTE|800|2027-02-10", "2|PENDENTE|950|2027-03-10", "3|PENDENTE|950|2027-04-10", "4|PENDENTE|950|2027-05-10"]);
    });

    it("o dia mudou: as próximas ganham o dia novo no mês em que cada uma vence", async () => {
      const regra = await energia();
      expect((await proximas(await id(regra, 2), { valorTotal: 800, dataVencimento: "2027-03-15" })).status).toBe(200);
      expect(await contas(regra)).toEqual(["1|PENDENTE|800|2027-02-10", "2|PENDENTE|800|2027-03-15", "3|PENDENTE|800|2027-04-15", "4|PENDENTE|800|2027-05-15"]);
    });

    it("o vencimento empurrado pelo fim de semana não vira o dia das próximas", async () => {
      // 10/04/2027 é sábado: a 3ª vence na segunda, dia 12
      const regra = await energia({}, { ajusteDiaNaoUtil: "POSTERGAR" });
      expect((await contas(regra))[2]).toBe("3|PENDENTE|800|2027-04-12");
      expect((await proximas(await id(regra, 3), { valorTotal: 900, dataVencimento: "2027-04-12" })).status).toBe(200);
      expect((await contas(regra)).slice(2)).toEqual(["3|PENDENTE|900|2027-04-12", "4|PENDENTE|900|2027-05-10"]);
    });

    it("a próxima que estava vencida e ganhou uma data futura volta a ficar em aberto", async () => {
      const regra = await energia({ dataVencimento: "2027-01-05" }, { primeiroVencimento: "2027-01-05" });
      vi.setSystemTime(new Date("2027-02-08T15:00:00Z"));
      await prisma.contaPagar.updateMany({ where: { recorrenciaId: regra, dataVencimento: { lt: new Date("2027-02-08") } }, data: { status: "VENCIDO" } });
      expect((await proximas(await id(regra, 1), { valorTotal: 800, dataVencimento: "2027-01-20" })).status).toBe(200);
      expect((await contas(regra)).slice(0, 2)).toEqual(["1|VENCIDO|800|2027-01-20", "2|PENDENTE|800|2027-02-20"]);
    });

    it("o histórico de cada próxima mostra o que mudou e quem mudou", async () => {
      const regra = await energia();
      const origem = await prisma.contaPagar.findFirst({ where: { recorrenciaId: regra, recorrenciaNumero: 2 } });
      await proximas(origem.id, { valorTotal: 950, dataVencimento: "2027-03-15" });
      const eventos = await prisma.contaPagarEvento.findMany({ where: { contaPagarId: await id(regra, 3) } });
      expect(eventos.map((e: any) => [e.tipo, e.usuarioId, liso(e.detalhe)])).toEqual([
        ["EDITADA", "uA", `Alterada junto com a ${origem.numero} (esta e as próximas em aberto): Valor: R$ 800,00 → R$ 950,00; Vencimento: 10/04/2027 → 15/04/2027`],
      ]);
      // e o da própria conta também diz o valor e o vencimento (antes ficavam de fora)
      const daConta = await prisma.contaPagarEvento.findMany({ where: { contaPagarId: origem.id } });
      expect(daConta.map((e: any) => liso(e.detalhe))).toEqual(["Valor: R$ 800,00 → R$ 950,00; Vencimento: 10/03/2027 → 15/03/2027"]);
      expect(await prisma.contaPagarEvento.count({ where: { contaPagarId: await id(regra, 1) } })).toBe(0);
    });
  });

  it("F5-2: a devolução ao fornecedor leva o rateio da parcela para o valor novo", async () => {
    await prisma.produto.create({ data: { id: "p1", empresaId: "e1", codigo: 1, nome: "Capacitor", unidade: "un" } });
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "Peças do Vale" } });
    for (const [id, nome] of [["catA", "Peças"], ["catB", "Ferramentas"]]) await prisma.categoriaFinanceira.create({ data: { id, empresaId: "e1", nome, tipo: "DESPESA" } });
    const pedido = await prisma.pedidoCompraInterno.create({
      data: { empresaId: "e1", numero: "PCI-1", solicitanteId: "uA", fornecedorId: "f1", status: "COTANDO", itens: { create: [{ produtoId: "p1", descricao: "Capacitor", quantidade: 10 }] } }, include: { itens: true },
    });
    const { receberPedido, devolverAoFornecedor } = await import("@/lib/compras/recebimento-server");
    const { gravarRateioPagar, lerRateioPagar } = await import("@/lib/financeiro/rateio-pagar-server");
    const rec = await receberPedido({ empresaId: "e1", usuarioId: "uA", pedidoId: pedido.id, corpo: { itens: [{ pedidoItemId: pedido.itens[0].id, quantidade: 10, valorUnitario: 100 }], parcelas: 1, primeiroVencimento: "2027-02-10", intervalo: "mensal" } as any });
    const conta = await prisma.contaPagar.findFirstOrThrow({ where: { recebimentoCompraId: rec.recebimentoId } });
    await gravarRateioPagar(prisma, { empresaId: "e1", contaId: conta.id, linhas: [
      { categoriaId: "catA", valor: 700, percentual: 70, centros: [] }, { categoriaId: "catB", valor: 300, percentual: 30, centros: [] },
    ] });
    const item = await prisma.pedidoCompraRecebimentoItem.findFirstOrThrow({ where: { recebimentoId: rec.recebimentoId } });
    await devolverAoFornecedor({ empresaId: "e1", usuarioId: "uA", pedidoId: pedido.id, recebimentoId: rec.recebimentoId, corpo: { itens: [{ itemId: item.id, quantidade: 2 }], motivo: "Veio com defeito" } });
    const depois = await prisma.contaPagar.findUniqueOrThrow({ where: { id: conta.id } });
    expect([Number(depois.valorTotal), Number(depois.saldoRestante)]).toEqual([800, 800]);
    expect((await lerRateioPagar(prisma, conta.id)).map((l) => [l.categoriaId, l.valor])).toEqual([["catA", 560], ["catB", 240]]);
    // 28ª volta: com a conta cancelada não há o que abater, e a mercadoria volta do mesmo jeito (era recusado para sempre)
    await prisma.contaPagar.update({ where: { id: conta.id }, data: { status: "CANCELADO", motivoCancelamento: "Lançada por engano" } });
    const semConta = await devolverAoFornecedor({ empresaId: "e1", usuarioId: "uA", pedidoId: pedido.id, recebimentoId: rec.recebimentoId, corpo: { itens: [{ itemId: item.id, quantidade: 3 }], motivo: "Veio com defeito" } });
    expect(semConta).toMatchObject({ valorDevolvido: 300, abatimentos: [] });
    expect(Number((await prisma.pedidoCompraRecebimentoItem.findUniqueOrThrow({ where: { id: item.id } })).quantidadeDevolvida)).toBe(5);
  });

  describe("F5-3: a conta da renegociação leva a divisão por categoria e centro das originais", () => {
    const conta = (id: string, valor: number, categoriaId: string | null, centroCustoId: string | null = null, valorRecebido = 0) => prisma.contaReceber.create({
      data: { id, empresaId: "e1", clienteId: "cli", numero: id, descricao: "Obra", valor, valorRecebido, status: "A_RECEBER", dataVencimento: new Date("2027-01-15"), dataCompetencia: new Date("2027-01-05"), categoriaId, centroCustoId },
    });
    const rateioDe = async (id: string) => {
      const { lerRateio } = await import("@/lib/financeiro/rateio-receber-server");
      return (await lerRateio(prisma, id)).map((l) => [l.categoriaId, l.valor, l.centros.map((c) => `${c.centroCustoId}:${c.valor}`).join(" ")]);
    };
    beforeAll(async () => {
      await prisma.cliente.create({ data: { id: "cli", empresaId: "e1", nome: "Hospital Central", cpfCnpj: "11222333000181" } });
      for (const id of ["Instalação", "Peças vendidas"]) await prisma.categoriaFinanceira.create({ data: { id, empresaId: "e1", nome: id, tipo: "RECEITA" } });
      for (const id of ["Norte", "Sul"]) await prisma.centroCusto.create({ data: { id, empresaId: "e1", nome: id } });
    });

    it("conta com rateio, recebida em parte, com juros, em 2 parcelas: cada parcela dividida, e a soma fecha", async () => {
      await conta("R1", 1200, "Instalação", null, 200);
      const { gravarRateio } = await import("@/lib/financeiro/rateio-receber-server");
      await gravarRateio(prisma, { empresaId: "e1", contaId: "R1", linhas: [
        { categoriaId: "Instalação", valor: 840, percentual: 70, centros: [{ centroCustoId: "Norte", valor: 840, percentual: 100 }] }, { categoriaId: "Peças vendidas", valor: 360, percentual: 30, centros: [] },
      ] });
      const r = await chamar("contas-receber/renegociar", "POST", { contaIds: ["R1"], juros: 100, parcelas: [{ vencimento: "2027-02-10", valor: 550 }, { vencimento: "2027-03-10", valor: 550 }] });
      expect(r.status, JSON.stringify(r.json)).toBe(201);
      expect(await rateioDe(r.json.id)).toEqual([["Instalação", 770, "Norte:770"], ["Peças vendidas", 330, ""]]);
      for (const p of r.json.parcelas) expect(await rateioDe(p.id)).toEqual([["Instalação", 385, "Norte:385"], ["Peças vendidas", 165, ""]]);
    });

    it("duas contas de categorias diferentes: o dinheiro de cada uma continua na categoria dela", async () => {
      await conta("D1", 300, "Instalação", "Norte"); await conta("D2", 100, "Peças vendidas", "Sul");
      const r = await chamar("contas-receber/renegociar", "POST", { contaIds: ["D1", "D2"], parcelas: [{ vencimento: "2027-02-10", valor: 400 }] });
      expect(r.status, JSON.stringify(r.json)).toBe(201);
      expect(await rateioDe(r.json.id)).toEqual([["Instalação", 300, "Norte:300"], ["Peças vendidas", 100, "Sul:100"]]);
      expect((await prisma.contaReceber.findUnique({ where: { id: r.json.id } })).categoriaId).toBe("Instalação");
    });

    it("uma delas sem categoria, ou todas iguais: sem rateio, como antes", async () => {
      await conta("S1", 300, "Instalação"); await conta("S2", 100, null);
      const sem = await chamar("contas-receber/renegociar", "POST", { contaIds: ["S1", "S2"], parcelas: [{ vencimento: "2027-02-10", valor: 400 }] });
      expect(await rateioDe(sem.json.id)).toEqual([]);
      await conta("I1", 300, "Instalação"); await conta("I2", 100, "Instalação");
      const igual = await chamar("contas-receber/renegociar", "POST", { contaIds: ["I1", "I2"], parcelas: [{ vencimento: "2027-02-10", valor: 400 }] });
      expect(await rateioDe(igual.json.id)).toEqual([]);
      expect((await prisma.contaReceber.findUnique({ where: { id: igual.json.id } })).categoriaId).toBe("Instalação");
    });
  });

  it("F5-4: os dados do Editar da despesa dizem o mês fechado; reaberto, não", async () => {
    await prisma.contaPagar.create({ data: { id: "nov", empresaId: "e1", numero: "CP-NOV", fornecedor: "Posto", descricao: "Combustível", valorTotal: 80, saldoRestante: 80, status: "VENCIDO", dataVencimento: new Date("2026-11-20") } });
    const { mudarFechamento } = await import("@/lib/financeiro/mes-fechado-server");
    const { dadosDoEditarPagar } = await import("@/lib/financeiro/conta-pagar-editar-server");
    const mes = async () => { const r = await dadosDoEditarPagar("e1", "nov", { permissoes: permissoesTotais() }); return "conta" in r ? r.conta.mesFechado : r.erro; };
    expect(await mes()).toBeNull();
    await mudarFechamento({ empresaId: "e1", mes: "2026-11", acao: "FECHAR", usuarioId: "uA", usuarioNome: "Ana" });
    expect(await mes()).toBe("2026-11");
    vi.setSystemTime(new Date(AGORA.getTime() + 60_000));
    await mudarFechamento({ empresaId: "e1", mes: "2026-11", acao: "REABRIR", motivo: "Ajuste", usuarioId: "uA", usuarioNome: "Ana" });
    expect(await mes()).toBeNull();
  });

  it("F5-5: a conta da despesa de campo abre com o valor travado; a comum, não", async () => {
    const { dadosDoEditarPagar } = await import("@/lib/financeiro/conta-pagar-editar-server");
    const trava = async (id: string) => { const r = await dadosDoEditarPagar("e1", id, { permissoes: permissoesTotais() }); return "conta" in r ? r.conta.valorTravado : r.erro; };
    const conta = (id: string) => prisma.contaPagar.create({ data: { id, empresaId: "e1", numero: id, fornecedor: "Posto", descricao: "Combustível", valorTotal: 80, saldoRestante: 80, status: "PENDENTE", dataVencimento: new Date("2027-02-20") } });
    await conta("CAMPO"); await conta("COMUM");
    await prisma.tecnico.create({ data: { id: "tec", empresaId: "e1", nome: "Rafael Lima", cpf: "00000000191", telefone: "83999990000" } });
    await prisma.despesaCampo.create({ data: { empresaId: "e1", tecnicoId: "tec", usuarioId: "uA", clientId: "c1", categoria: "COMBUSTIVEL", pagamento: "EMPRESA", descricao: "Combustível", valor: 80, data: new Date("2027-01-20"), status: "APROVADA", contaPagarId: "CAMPO" } as any });
    expect(await trava("CAMPO")).toContain("O valor vem da despesa de campo");
    expect(await trava("COMUM")).toBeNull();
  });

  it("F5-6: a conta que a compra alterada cancelou não reabre (seria a mesma compra duas vezes); a cancelada à mão, sim", async () => {
    const { receberPedido, desfazerRecebimentos } = await import("@/lib/compras/recebimento-server");
    await prisma.produto.create({ data: { id: "p6", empresaId: "e1", codigo: 6, nome: "Contatora", unidade: "un" } });
    await prisma.fornecedor.create({ data: { id: "f6", empresaId: "e1", nome: "Elétrica do Vale" } });
    const pedido = await prisma.pedidoCompraInterno.create({
      data: { empresaId: "e1", numero: "PCI-2", solicitanteId: "uA", fornecedorId: "f6", status: "COTANDO", itens: { create: [{ produtoId: "p6", descricao: "Contatora", quantidade: 10 }] } }, include: { itens: true },
    });
    const receber = (valorUnitario: number) => receberPedido({ empresaId: "e1", usuarioId: "uA", pedidoId: pedido.id, confirmarRepetida: true, corpo: { itens: [{ pedidoItemId: pedido.itens[0].id, quantidade: 10, valorUnitario }], parcelas: 1, primeiroVencimento: "2027-02-10", intervalo: "mensal" } as any });
    const primeira = await receber(100);
    await prisma.$transaction((tx: any) => desfazerRecebimentos(tx, { empresaId: "e1", usuarioId: "uA", pedidoId: pedido.id, motivo: "Compra PCI-2 alterada", refaz: true }));
    await prisma.pedidoCompraInterno.update({ where: { id: pedido.id }, data: { status: "COTANDO" } });
    const segunda = await receber(120);
    const contaDe = (recebimentoCompraId: string) => prisma.contaPagar.findFirstOrThrow({ where: { recebimentoCompraId } });
    const reabrir = async (id: string) => { const r = await chamar("contas-pagar/[id]/reabrir", "POST", {}, { id }); return [r.status, r.json?.erro]; };
    expect(await reabrir((await contaDe(primeira.recebimentoId)).id)).toEqual([409, "A compra mudou depois desta conta. Lance pela compra."]);
    const atual = await contaDe(segunda.recebimentoId);
    await prisma.contaPagar.update({ where: { id: atual.id }, data: { status: "CANCELADO", motivoCancelamento: "Engano" } });
    expect((await reabrir(atual.id))[0]).toBe(200);
    // Excluída, a compra some e só o motivo fica na conta
    await prisma.contaPagar.update({ where: { id: atual.id }, data: { status: "CANCELADO", motivoCancelamento: "Compra PCI-2 excluída", recebimentoCompraId: null } });
    expect(await reabrir(atual.id)).toEqual([409, "A compra foi excluída. Lance a compra de novo."]);
  });

  it("F5-7: pular, pausar, retomar e encerrar a despesa que se repete ficam no histórico de cada conta, com quem fez", async () => {
    const criada = await chamar("contas-pagar", "POST", {
      descricao: "Internet", valorTotal: 200, dataVencimento: "2027-02-10", dataCompetencia: "2027-02-01", repeticao: { unidade: "MES", passo: 1, ocorrencias: 3, primeiroVencimento: "2027-02-10" },
    });
    expect(criada.status, JSON.stringify(criada.json)).toBe(201);
    const id = criada.json.recorrenciaId as string;
    const contas = await prisma.contaPagar.findMany({ where: { recorrenciaId: id }, orderBy: { recorrenciaNumero: "asc" }, select: { id: true } });
    const eventos = async (n: number) => (await prisma.contaPagarEvento.findMany({ where: { contaPagarId: contas[n].id }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }] })).map((e: any) => `${e.tipo}|${e.detalhe}|${e.usuarioId}`);
    const acao = async (a: string) => expect((await chamar("contas-pagar/recorrencias/[id]/acao", "POST", { acao: a, motivo: "Trocou de operadora" }, { id })).status).toBe(200);
    expect((await chamar("contas-pagar/[id]/pular", "POST", { motivo: "Mês sem uso" }, { id: contas[0].id })).status).toBe(200);
    await acao("PAUSAR"); await acao("RETOMAR"); await acao("ENCERRAR");
    expect(await eventos(0)).toEqual(["CANCELADA|Mês sem uso|uA"]);
    expect(await eventos(2)).toEqual([
      "CANCELADA|Despesa recorrente pausada: esta ocorrência não será cobrada.|uA", "DESCANCELADA|Despesa recorrente retomada.|uA",
      "CANCELADA|Despesa recorrente encerrada: esta ocorrência não será cobrada.|uA",
    ]);
  });
});
