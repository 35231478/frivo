/**
 * Decisão do Edione sobre os perfis prontos, item 6: quem vê o financeiro sem Financeiro › Custo de pessoal (a permissão
 * Folha) não vê salário. Lista, extrato, relatórios, exportação e Frivo IA trazem uma linha "Folha de pagamento", sem nome
 * nem valor por pessoa, e os totais são os mesmos de quem tem a permissão. O administrador e o Financeiro não mudam.
 *
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_qa" npx vitest run tests/unit/sigilo-folha-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";
import { idsCategoriasFolha, MSG_FOLHA } from "@/lib/financeiro/sigilo-folha";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

const banco = bancoDeTeste("teste_sigilo_folha");
const AGORA = new Date("2026-12-22T15:00:00Z");
const MES = { mes: "2026-12" };
const D = (s: string) => new Date(`${s}T00:00:00Z`);

/** Quem abre todas as telas do financeiro, sem o Custo de pessoal */
const SEM_FOLHA = { dashboard: { visualizar: true }, financeiro: { visualizar: true, fluxoCaixa: true, contasReceber: true, conciliar: true } };
const como = (permissoes: unknown, role = "FINANCEIRO") => {
  sessao.atual = { user: { id: "u1", name: "Teste", email: "t@clima.ficticio", empresaId: "e1", role, permissoes } };
  return sessao.atual.user;
};
const url = (p: string) => new NextRequest(`http://teste.local${p}`);
const comId = (id: string, mais: object = {}) => ({ params: Promise.resolve({ id, ...mais }) });
const corpo = (p: string, dados: unknown, method = "POST") => new NextRequest(`http://teste.local${p}`, { method, body: JSON.stringify(dados), headers: { "content-type": "application/json" } });

/** Nada disto pode aparecer: os nomes, as descrições e os valores de cada pessoa (em qualquer formato) */
const SEGREDOS = ["Bruno Teste", "Carla Teste", "Diego Teste", "Salário de", "CP-101", "CP-102", "CP-103", "CP-104", /3[.]?111[,.]11/, /4[.]?222[,.]22/, /5[.]?333[,.]33/, /1[.]?444[,.]44/];
const semSegredo = (v: unknown) => {
  const t = typeof v === "string" ? v : JSON.stringify(v);
  for (const s of SEGREDOS) expect(typeof s === "string" ? t.includes(s) : s.test(t), String(s)).toBe(false);
  return t;
};

describe("quais categorias são de folha", () => {
  const c = (id: string, nome: string, mais: object = {}) => ({ id, nome, tipo: "DESPESA", grupo: false, grupoId: null, codigo: null, ...mais });
  it("o grupo 4.03, os nomes de folha e a comissão do grupo de colaboradores; nunca receita nem benefício", () => {
    expect(idsCategoriasFolha([
      c("g3", "Despesas com Salários e Encargos", { grupo: true, codigo: "4.03" }), c("a", "INSS sobre Salários", { grupoId: "g3" }), c("fgts", "FGTS", { grupoId: "g3" }),
      c("g4", "Despesas com Colaboradores", { grupo: true, codigo: "4.04" }), c("com", "Comissões de Serviços", { grupoId: "g4" }), c("uni", "Uniformes", { grupoId: "g4" }),
      c("saude", "Plano de Saúde", { grupoId: "g4" }), c("pro", "Pró-labore"), c("fer", "Férias"), c("dec", "13º Salário"), c("venda", "Comissão de vendedor externo"),
      c("rec", "Reembolso de salário", { tipo: "RECEITA" }), c("alu", "Aluguel"),
    ]).sort()).toEqual(["a", "com", "dec", "fer", "fgts", "g3", "pro"].sort());
  });
});

describe.skipIf(!URL_PG)("sigilo da folha no financeiro (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    vi.useFakeTimers({ now: AGORA, toFake: ["Date"] });
    prisma = await banco.subir();
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictícia", cnpj: "1", email: "e@clima.ficticio" }, { id: "e2", nome: "Outra Fictícia", cnpj: "2", email: "o@clima.ficticio" },
    ] });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Teste", email: "t@clima.ficticio", senha: "x", role: "GERENTE" } });
    await prisma.contaBancaria.create({ data: { id: "b1", empresaId: "e1", nome: "Banco Fictício", saldoInicial: 50000, saldoInicialEm: D("2026-12-01") } });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "g3", empresaId: "e1", nome: "Salários e Encargos", tipo: "DESPESA", grupo: true, codigo: "4.03" },
      { id: "sal", empresaId: "e1", nome: "Salários", tipo: "DESPESA", grupoId: "g3" }, { id: "alu", empresaId: "e1", nome: "Aluguel", tipo: "DESPESA" },
    ] });
    await prisma.tecnico.createMany({ data: ["Bruno", "Carla"].map((n, i) => ({ id: `t${i}`, empresaId: "e1", nome: `${n} Teste`, cpf: `0000000000${i}`, telefone: "1", email: `${n}@clima.ficticio` })) });
    const conta = (id: string, numero: string, fornecedor: string, valor: number, mais: object) => ({
      id, empresaId: "e1", numero, fornecedor, descricao: `Despesa ${numero}`, valorTotal: valor, valorPago: 0, saldoRestante: valor, status: "PENDENTE",
      dataVencimento: D("2026-12-28"), dataCompetencia: D("2026-12-05"), contaBancariaId: "b1", ...mais,
    });
    const paga = { status: "PAGO_TOTAL", valorPago: 0, saldoRestante: 0, dataVencimento: D("2026-12-05"), dataPagamento: D("2026-12-05") };
    await prisma.contaPagar.createMany({ data: [
      // Folha paga no dia 5: dois colaboradores
      conta("f1", "CP-101", "Bruno Teste", 3111.11, { ...paga, valorPago: 3111.11, tecnicoId: "t0", categoriaId: "sal", descricao: "Salário de Bruno Teste" }),
      conta("f2", "CP-102", "Carla Teste", 4222.22, { ...paga, valorPago: 4222.22, tecnicoId: "t1", categoriaId: "sal", descricao: "Salário de Carla Teste" }),
      // Folha em aberto: sem colaborador (só a categoria) e com colaborador sem categoria
      conta("f3", "CP-103", "Diego Teste", 5333.33, { categoriaId: "sal", descricao: "Salário de Diego Teste" }),
      conta("f4", "CP-104", "Bruno Teste", 1444.44, { tecnicoId: "t0", descricao: "Salário de Bruno Teste (adiantamento)" }),
      conta("f5", "CP-105", "Carla Teste", 999.99, { tecnicoId: "t1", descricao: "Salário de Carla Teste (adiantamento)" }),
      conta("f6", "CP-106", "Diego Teste", 1000.01, { categoriaId: "sal", descricao: "Salário de Diego Teste (complemento)" }),
      // Fora da folha: o aluguel pago, a conta sem categoria e o reembolso do colaborador
      conta("n1", "CP-201", "Imobiliária Fictícia", 2000, { ...paga, valorPago: 2000, categoriaId: "alu" }),
      conta("n2", "CP-202", "Loja Fictícia", 150.5, {}),
      conta("n3", "CP-203", "Reembolso Fictício", 80, { tecnicoId: "t1", reembolsoTipo: "COLABORADOR" }),
    ] });
    await prisma.pagamentoContaPagar.createMany({ data: [["f1", 3111.11], ["f2", 4222.22], ["n1", 2000]].map(([c, valor]) => ({
      id: `pg-${c}`, contaPagarId: c, valor, dataPagamento: D("2026-12-05"), formaPagamento: "PIX", contaBancariaId: "b1",
    })) });
    await prisma.contaPagarEvento.create({ data: { empresaId: "e1", contaPagarId: "f1", tipo: "EDITADA", detalhe: "Valor: R$ 3.000,00 para R$ 3.111,11" } });
    await prisma.contaPagarRecorrencia.create({ data: { id: "r1", empresaId: "e1", descricao: "Salário de Bruno Teste", tecnicoId: "t0", favorecidoNome: "Bruno Teste", valor: 3111.11, diaVencimento: 5, inicioAno: 2026, inicioMes: 12, ocorrencias: 2 } });
    await prisma.extratoImportacao.create({ data: { id: "imp", empresaId: "e1", contaBancariaId: "b1", arquivoNome: "extrato.ofx" } });
    await prisma.extratoItem.createMany({ data: [["x1", -3111.11, "PIX ENVIADO"], ["x2", -7, "TARIFA"]].map(([id, valor, descricao]) => ({
      id, empresaId: "e1", contaBancariaId: "b1", importacaoId: "imp", idBanco: id, data: D("2026-12-05"), valor, descricao,
    })) });
  }, 240_000);
  afterAll(async () => { vi.useRealTimers(); await banco.descer(); });

  it("os perfis prontos: o Financeiro tem a permissão; Administrativo e Contador não; o administrador sempre vê", async () => {
    const { semFolhaPara } = await import("@/lib/financeiro/sigilo-folha-server");
    const de = (p: unknown, role: string) => semFolhaPara({ permissoes: p, role });
    expect([de(PRESETS.FINANCEIRO, "FINANCEIRO"), de(PRESETS.ADMINISTRATIVO, "ADMINISTRATIVO"), de(PRESETS.CONTADOR, "CONTADOR"), de({}, "ADMIN")]).toEqual([false, true, true, false]);
  });

  it("extrato: uma linha por dia, sem nome; saldo final e cards iguais; a busca pelo nome não acha", async () => {
    const { extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server");
    const [com, sem] = await Promise.all([extratoDaEmpresa("e1", MES, AGORA), extratoDaEmpresa("e1", MES, AGORA, undefined, { semFolha: true })]);
    expect(com.linhas.some((l) => l.nome === "Bruno Teste")).toBe(true);
    semSegredo(sem);
    expect(sem.linhas.filter((l) => l.descricao === "Folha de pagamento").map((l) => [l.dia, l.valor, l.nome, l.href]).sort((a, b) => Number(b[1]) - Number(a[1]))).toEqual([
      ["2026-12-05", 7333.33, "", ""], ["2026-12-28", 6333.34, "", ""], ["2026-12-28", 2444.43, "", ""],
    ]);
    expect([sem.saldoAnterior, sem.saldoFinal, sem.totais]).toEqual([com.saldoAnterior, com.saldoFinal, com.totais]);
    expect((await extratoDaEmpresa("e1", { ...MES, q: "Bruno" }, AGORA, undefined, { semFolha: true })).visiveis).toEqual([]);
    expect(sem.pessoas).not.toContain("Bruno Teste");
  });

  it("competência: uma linha por categoria e os mesmos totais", async () => {
    const { competenciaDaEmpresa } = await import("@/lib/financeiro/competencia-server");
    const [com, sem] = await Promise.all([competenciaDaEmpresa("e1", MES, AGORA), competenciaDaEmpresa("e1", MES, AGORA, undefined, { semFolha: true })]);
    semSegredo(sem);
    expect(sem.totais).toEqual(com.totais);
    expect(sem.todas.filter((l) => l.descricao === "Folha de pagamento")).toHaveLength(2);
  });

  it("relação de contas (vencimento, competência e baixa), posição e análise de pagamentos: totais iguais, sem nome", async () => {
    const { parcelasDaRelacao } = await import("@/lib/financeiro/relacao-contas-server");
    const { posicaoDaEmpresa } = await import("@/lib/financeiro/posicao-contas-server");
    const { baixasDaEmpresa } = await import("@/lib/financeiro/baixas-server");
    const { chipsDaUrl, niveisDaUrl } = await import("@/lib/financeiro/relacao-contas");
    const soma = (ps: { aberto: number; baixado: number }[]) => [ps.reduce((s, p) => s + p.aberto, 0), ps.reduce((s, p) => s + p.baixado, 0)];
    for (const filtro of ["vencimento", "competencia", "baixa"] as const) {
      const params = { mes: "2026-12", filtro, lados: ["pagar" as const], ...chipsDaUrl({}), ...niveisDaUrl({}) };
      const com = await parcelasDaRelacao("e1", params, AGORA), sem = await parcelasDaRelacao("e1", params, AGORA, true);
      semSegredo(sem);
      expect(soma(sem), filtro).toEqual(soma(com));
      expect(sem.length, filtro).toBeLessThan(com.length);
    }
    const pos = await posicaoDaEmpresa("e1", MES, ["pagar"], AGORA, true);
    semSegredo(pos);
    expect(JSON.stringify(pos)).toContain("Folha de pagamento");
    const com = await baixasDaEmpresa("e1", MES, ["pagar"], AGORA), sem = await baixasDaEmpresa("e1", MES, ["pagar"], AGORA, undefined, true);
    semSegredo(sem);
    expect([sem.total, sem.porConta]).toEqual([com.total, com.porConta]);
  });

  it("histórico: o que foi feito na folha aparece sem o nome, o valor e o link", async () => {
    const { historicoDaEmpresa } = await import("@/lib/financeiro/historico-server");
    const sem = await historicoDaEmpresa("e1", {}, true);
    semSegredo(sem);
    expect(sem.filter((l) => l.acao.includes("Folha de pagamento")).every((l) => l.valor === null && l.href === null && l.detalhe === null)).toBe(true);
    expect(sem).toHaveLength((await historicoDaEmpresa("e1", {})).length);
  });

  it("contas a pagar: a lista, a API e o Exportar sem a folha; a soma da planilha é a mesma", async () => {
    const lista = await import("@/lib/financeiro/lista-pagar-server");
    const com = await lista.filtroListaPagar("e1", MES, AGORA), sem = await lista.filtroListaPagar("e1", MES, AGORA, true);
    expect(com.folha).toBeNull();
    const ids = (await prisma.contaPagar.findMany({ where: sem.where, select: { id: true } })).map((c: { id: string }) => c.id).sort();
    expect(ids).toEqual(["n1", "n2", "n3"]);
    const total = async (where: object) => Number((await prisma.contaPagar.aggregate({ where, _sum: { valorTotal: true } }))._sum.valorTotal);
    const folha = (await lista.resumoDaFolha(sem))!;
    expect(folha.quantidade).toBe(6);
    expect(await total(sem.where) + folha.total).toBeCloseTo(await total(com.where), 2);
    // O filtro que aponta a pessoa ou o valor não traz nem a soma
    for (const sp of [{ fornecedor: "Bruno" }, { valorMin: "3000", valorMax: "3200" }]) {
      expect(await lista.resumoDaFolha(await lista.filtroListaPagar("e1", { ...MES, ...sp }, AGORA, true))).toBeNull();
    }
    const { GET: exportar } = await import("@/app/api/contas-pagar/exportar/route");
    const { GET: api } = await import("@/app/api/contas-pagar/route");
    const somaCsv = (csv: string) => csv.split("\n").slice(1).reduce((s, l) => s + Number((l.split(";")[7] ?? "0").replace(/"/g, "").replace(",", ".")), 0);
    const pedir = async () => (await exportar(url("/api/contas-pagar/exportar?mes=2026-12"))).text();
    como(permissoesTotais(), "ADMIN");
    const cheia = await pedir();
    expect(cheia).toContain("Bruno Teste");
    como(SEM_FOLHA);
    const planilha = semSegredo(await pedir());
    expect(planilha).toContain("Folha de pagamento");
    expect(somaCsv(planilha)).toBeCloseTo(somaCsv(cheia), 2);
    semSegredo(await (await api()).json());
  });

  it("lançamentos por categoria e centro de custo (tela e Exportar): folha somada, sem nome, e os mesmos totais", async () => {
    const { lancamentosCentrosDaEmpresa } = await import("@/lib/financeiro/centros-analise-server");
    const todas = { exportar: true };
    const [com, sem] = await Promise.all([lancamentosCentrosDaEmpresa("e1", MES, todas, AGORA), lancamentosCentrosDaEmpresa("e1", MES, { ...todas, semFolha: true }, AGORA)]);
    expect(com.linhas.some((l) => l.nome === "Bruno Teste")).toBe(true);
    semSegredo(sem);
    expect([sem.total.despesas, sem.total.receitas, sem.total.saldo]).toEqual([com.total.despesas, com.total.receitas, com.total.saldo]);
    expect(sem.linhas.filter((l) => l.descricao === "Folha de pagamento").map((l) => [l.categoria, l.valor, l.nome, l.href]).sort()).toEqual([
      ["Salários", 13666.67, "", null], ["Sem categoria", 2444.43, "", null],
    ]);
    como(SEM_FOLHA);
    const { GET } = await import("@/app/api/financeiro/relatorios/analise-centros/route");
    expect(semSegredo(await (await GET(url("/api/financeiro/relatorios/analise-centros?visao=lancamentos&formato=csv&mes=2026-12"))).text())).toContain("Folha de pagamento");
  });

  it("as planilhas do extrato, da competência e dos relatórios saem sem a folha de cada pessoa", async () => {
    como(SEM_FOLHA);
    const rotas = [["financeiro/extrato/exportar", "mes=2026-12"], ["financeiro/competencia/exportar", "mes=2026-12"]] as const;
    for (const [r, q] of rotas) {
      const { GET } = r === rotas[0][0] ? await import("@/app/api/financeiro/extrato/exportar/route") : await import("@/app/api/financeiro/competencia/exportar/route");
      const texto = semSegredo(await (await GET(url(`/api/${r}?${q}`))).text());
      expect(texto, r).toContain("Folha de pagamento");
    }
  });

  it("Frivo IA: o mesmo total, com a folha numa linha só", async () => {
    const { FERRAMENTAS_FASE1 } = await import("@/lib/ia/ferramentas-fase1");
    const f = FERRAMENTAS_FASE1.find((x) => x.nome === "contas_pagar")!;
    const usar = (permissoes: any, role: string) => f.executar({ situacao: "a_vencer", periodo: "mes" }, { empresaId: "e1", usuarioId: "u1", permissoes, role, agora: AGORA }) as Promise<any>;
    const com = await usar(permissoesTotais(), "ADMIN"), sem = await usar(SEM_FOLHA, "FINANCEIRO");
    expect(JSON.stringify(com)).toContain("Bruno Teste");
    const texto = semSegredo(sem);
    expect(texto).toContain("Folha de pagamento");
    expect([sem.total, sem.valorTotal]).toEqual([com.total, com.valorTotal]);
  });

  it("abrir, editar, pagar, anexar, repetir e lote de uma conta de folha: 403; a conta comum segue", async () => {
    const conta = await import("@/app/api/contas-pagar/[id]/route");
    const detalhe = await import("@/app/api/contas-pagar/[id]/detalhe/route");
    const editar = await import("@/app/api/contas-pagar/[id]/editar/route");
    const pagar = await import("@/app/api/contas-pagar/[id]/pagamentos/route");
    const estornar = await import("@/app/api/contas-pagar/[id]/pagamentos/estornar/route");
    const pular = await import("@/app/api/contas-pagar/[id]/pular/route");
    const reabrir = await import("@/app/api/contas-pagar/[id]/reabrir/route");
    const repetir = await import("@/app/api/contas-pagar/[id]/tornar-recorrente/route");
    const anexos = await import("@/app/api/contas-pagar/[id]/anexos/route");
    const lote = await import("@/app/api/contas-pagar/lote/route");
    const loteExtrato = await import("@/app/api/financeiro/extrato/lote/route");
    const comprovante = await import("@/app/api/financeiro/extrato/comprovante/route");
    const regra = await import("@/app/api/contas-pagar/recorrencias/[id]/route");
    const regras = await import("@/app/api/contas-pagar/recorrencias/route");
    const c = "/api/contas-pagar/x";
    const pedidos = (id: string): Record<string, () => Promise<Response>> => ({
      ver: () => conta.GET(url(c), comId(id)), detalhe: () => detalhe.GET(url(c), comId(id)), editar: () => editar.GET(url(c), comId(id)),
      gravar: () => conta.PUT(corpo(c, { descricao: "x" }, "PUT"), comId(id)), cancelar: () => conta.DELETE(corpo(c, { motivo: "teste" }, "DELETE"), comId(id)),
      pagamentos: () => pagar.GET(url(c), comId(id)), pagar: () => pagar.POST(corpo(c, {}), comId(id)), estornar: () => estornar.POST(corpo(c, {}), comId(id)),
      pular: () => pular.POST(corpo(c, {}), comId(id)), reabrir: () => reabrir.POST(corpo(c, {}), comId(id)), repetir: () => repetir.POST(corpo(c, {}), comId(id)), anexos: () => anexos.GET(url(c), comId(id)),
      lote: () => lote.POST(corpo(c, { acao: "agendar", ids: [id] })), loteExtrato: () => loteExtrato.POST(corpo(c, { acao: "agendar", linhas: [`ap-${id}`] })),
    });
    como(SEM_FOLHA);
    for (const [nome, pedir] of Object.entries(pedidos("f3"))) {
      const r = await pedir();
      expect([nome, r.status, (await r.json()).erro]).toEqual([nome, 403, MSG_FOLHA]);
    }
    expect((await comprovante.GET(url("/x?pagamento=pg-f1"))).status).toBe(403);
    expect((await regra.GET(url(c), comId("r1"))).status).toBe(403);
    expect(await (await regras.GET(url("/api/contas-pagar/recorrencias"))).json()).toEqual([]);
    expect((await detalhe.GET(url(c), comId("n2"))).status).toBe(200);
    // Nada mudou na conta de folha
    expect(await prisma.contaPagar.findUnique({ where: { id: "f3" }, select: { status: true, agendadoEm: true, descricao: true } })).toEqual({ status: "PENDENTE", agendadoEm: null, descricao: "Salário de Diego Teste" });
    // Quem tem a permissão e o administrador abrem
    como({ ...SEM_FOLHA, financeiro: { ...SEM_FOLHA.financeiro, folha: true } });
    expect((await detalhe.GET(url(c), comId("f3"))).status).toBe(200);
    expect(await (await regras.GET(url("/api/contas-pagar/recorrencias"))).json()).toHaveLength(1);
    como({}, "ADMIN");
    expect((await detalhe.GET(url(c), comId("f3"))).status).toBe(200);
  });

  it("criar ou transformar em folha pede a permissão; a despesa comum continua", async () => {
    const { POST } = await import("@/app/api/contas-pagar/route");
    const { PUT } = await import("@/app/api/contas-pagar/[id]/route");
    como(SEM_FOLHA);
    const nova = { descricao: "Despesa nova", valorTotal: 10, dataVencimento: "2026-12-30" };
    expect((await POST(corpo("/api/contas-pagar", { ...nova, categoriaId: "sal" }))).status).toBe(403);
    expect((await POST(corpo("/api/contas-pagar", { ...nova, tecnicoId: "t0" }))).status).toBe(403);
    expect((await PUT(corpo("/x", { categoriaId: "sal" }, "PUT"), comId("n2"))).status).toBe(403);
    // Tornar recorrente também: a conta comum não vira repetição de folha
    const recorrente = await import("@/app/api/contas-pagar/[id]/tornar-recorrente/route");
    expect((await recorrente.POST(corpo("/x", { categoriaId: "sal" }), comId("n2"))).status).toBe(403);
    expect((await recorrente.POST(corpo("/x", { tecnicoId: "t0" }), comId("n2"))).status).toBe(403);
    const r = await POST(corpo("/api/contas-pagar", { ...nova, categoriaId: "alu" }));
    expect(r.status).toBe(201);
    await prisma.contaPagar.delete({ where: { id: (await r.json()).id } });
  });

  it("tornar recorrente não transforma a conta comum em folha", async () => {
    const { POST } = await import("@/app/api/contas-pagar/[id]/tornar-recorrente/route");
    como(SEM_FOLHA);
    for (const d of [{ tecnicoId: "t0" }, { categoriaId: "sal" }]) {
      const r = await POST(corpo("/x", { ...d, ocorrencias: 3 }), comId("n2"));
      expect([r.status, (await r.json()).erro]).toEqual([403, MSG_FOLHA]);
    }
    expect(await prisma.contaPagarRecorrencia.count({ where: { empresaId: "e1" } })).toBe(1);
  });

  it("fechamento do mês (o ZIP do contador): relação e extratos com a folha somada, sem os comprovantes dela", async () => {
    const { arquivosDoFechamento, PENDENCIA_FOLHA } = await import("@/lib/contador/fechamento-server");
    const { lerXlsxAbas } = await import("@/lib/folha/planilha");
    const comprovante = `data:application/pdf;base64,${Buffer.from("%PDF-1.4 ficticio").toString("base64")}`;
    await prisma.pagamentoContaPagar.updateMany({ where: { id: { in: ["pg-f1", "pg-n1"] } }, data: { comprovante } });
    await prisma.contaPagarAnexo.create({ data: { empresaId: "e1", contaPagarId: "f2", nome: "holerite-carla.pdf", tipo: "application/pdf", tamanho: 17, conteudo: Buffer.from("%PDF-1.4 ficticio").toString("base64") } });
    const ctx = { empresa: { nome: "Clima Fictícia", cnpj: "" }, geradoEm: "22/12/2026" };
    const ler = (r: { arquivos: { nome: string; bytes: Uint8Array }[] }) => JSON.stringify(
      r.arquivos.map((a) => [a.nome, a.nome.endsWith(".xlsx") ? lerXlsxAbas(Buffer.from(a.bytes)) : null]));
    const sem = await arquivosDoFechamento("e1", "2026-12", AGORA, ctx);
    const texto = semSegredo(ler(sem));
    expect(texto).toContain("Folha de pagamento");
    expect(texto).not.toMatch(/bruno|carla|holerite/i);
    expect([sem.comprovantes, sem.pendencias]).toEqual([1, [PENDENCIA_FOLHA]]);
    const com = await arquivosDoFechamento("e1", "2026-12", AGORA, ctx, false);
    expect(ler(com)).toContain("Bruno Teste");
    expect([com.comprovantes, com.pendencias]).toEqual([3, []]);
    // Quem baixa o fechamento leva a marca da própria permissão
    const { guardaDoFechamento } = await import("@/lib/contador/pacote-rotas");
    como(PRESETS.CONTADOR, "CONTADOR");
    expect((await guardaDoFechamento()).ator?.semFolha).toBe(true);
    como({}, "ADMIN");
    expect((await guardaDoFechamento()).ator?.semFolha).toBe(false);
  });

  it("conciliação: o par da folha aparece sem nome, no valor que o banco já mostra, e se concilia; desfazer pede a permissão", async () => {
    const { conciliacaoDaConta, buscarLancamentos } = await import("@/lib/financeiro/conciliacao-server");
    const dias = { de: "2026-12-01", ate: "2026-12-31" };
    const tela = await conciliacaoDaConta("e1", "b1", dias, undefined, true);
    const par = tela.pares.find((p) => p.linha.id === "x1")!.par!;
    expect([par.descricao, par.nome, par.numero, par.href, par.valor]).toEqual(["Folha de pagamento", "", "", "", 3111.11]);
    // Buscar noutra linha não lista os valores de cada pessoa
    semSegredo(await buscarLancamentos("e1", "x2", dias, undefined, true));
    como(SEM_FOLHA);
    const { POST: conciliar } = await import("@/app/api/financeiro/conciliacao/[itemId]/conciliar/route");
    const { GET: previa } = await import("@/app/api/financeiro/conciliacao/[itemId]/desfazer/route");
    const doItem = { params: Promise.resolve({ itemId: "x1" }) };
    expect((await conciliar(corpo("/x", { chave: "p:pg-f1" }), doItem)).status).toBe(200);
    expect((await previa(url("/x"), doItem)).status).toBe(403);
    como({}, "ADMIN");
    expect((await previa(url("/x"), doItem)).status).toBe(200);
  });
});
