/**
 * C4, Inadimplentes como tela de trabalho, PostgreSQL real: a cobrança registrada (o histórico) e a promessa separam
 * Atrasadas de Em andamento; a aba Resolvidas lê o recebido com atraso, a perda e a renegociação; o histórico de
 * cobranças e o Enviar lembrete só mexem na empresa e no cliente de quem chama, com a permissão do Contas a receber.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/inadimplentes-trabalho-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_inad_trab_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`redirect ${u}`); }, notFound: () => { throw new Error("404"); }, useRouter: () => ({}), usePathname: () => "/" }));

/** "Agora": 11/12/2026, meio-dia em Brasília */
const AGORA = new Date("2026-12-11T15:00:00.000Z");
const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const logar = (permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.test", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const req = (url: string, corpo?: unknown) => new NextRequest(`http://localhost${url}`, corpo === undefined ? undefined : {
  method: "POST", body: JSON.stringify(corpo), headers: { "Content-Type": "application/json" },
});

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Inadimplentes, tela de trabalho (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const cr = (dados: Record<string, unknown> = {}) => prisma.contaReceber.create({ data: {
    id: `cr${++n}`, empresaId: "e1", clienteId: "c1", numero: `CR-${n}`, descricao: "Serviço", valor: 1000, status: "A_RECEBER", dataVencimento: d("2026-12-01"), ...dados,
  } });
  const evento = (contaReceberId: string, tipo: string, criadoEm: Date, empresaId = "e1") =>
    prisma.contaReceberEvento.create({ data: { empresaId, contaReceberId, tipo, criadoEm, detalhe: "WhatsApp", usuarioId: empresaId === "e1" ? "uA" : null } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictício Ltda", nomeFantasia: "Clima Fictício", cnpj: "12345678000190", email: "e@x.test", pixChave: "12345678000190" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98765432000110", email: "o@x.test" },
    ] });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana Cobrança", email: "ana@x.test", senha: "x" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Fictício S.A.", nomeFantasia: "Hospital Fictício", cpfCnpj: "11222333000181", celular: "11988887777", emailsFaturamento: ["fin@hosp.test"] },
      { id: "c2", empresaId: "e1", nome: "Shopping Fictício", cpfCnpj: "11222333000262" },
      { id: "cX", empresaId: "e2", nome: "Da outra", cpfCnpj: "11222333000343" },
    ] });
    await cr();                                                                        // cr1: atrasada, cobrada ANTES do vencimento
    await cr({ dataVencimento: d("2026-11-20") });                                     // cr2: cobrada depois → em andamento
    await cr({ clienteId: "c2", previsaoRecebimento: d("2026-12-18") });              // cr3: promessa → em andamento
    await cr({ clienteId: "c2", previsaoRecebimento: d("2026-12-05") });              // cr4: promessa vencida → atrasada
    await cr({ status: "RECEBIDO", valorRecebido: 1000, dataVencimento: d("2026-11-01"), dataRecebimento: d("2026-11-15") }); // cr5: resolvida
    await cr({ status: "RECEBIDO", valorRecebido: 1000, dataVencimento: d("2026-11-01"), dataRecebimento: d("2026-11-01") }); // cr6: em dia
    await cr({ status: "PERDA", valorPerda: 1000, perdaEm: new Date("2026-12-02T14:00:00Z"), dataVencimento: d("2026-09-01") }); // cr7
    const nova = await cr({ status: "A_RECEBER", dataVencimento: d("2027-01-10"), criadoEm: new Date("2026-12-09T14:00:00Z") }); // cr8: a renegociação
    await cr({ clienteId: "c2", status: "RENEGOCIADO", dataVencimento: d("2026-10-01"), renegociadaEmId: nova.id }); // cr9
    await cr({ empresaId: "e2", clienteId: "cX", dataVencimento: d("2026-11-01") });   // cr10: da outra empresa
    await evento("cr1", "COBRANCA_ENVIADA", new Date("2026-11-28T13:00:00Z"));
    await evento("cr2", "COBRANCA_ENVIADA", new Date("2026-11-25T13:00:00Z"));
    await evento("cr2", "BOLETO_EMITIDO", new Date("2026-11-10T13:00:00Z"));
    await evento("cr2", "EDITADA", new Date("2026-11-11T13:00:00Z"));
    await evento("cr10", "COBRANCA_ENVIADA", new Date("2026-11-25T13:00:00Z"), "e2");
    // caçada K-7: o lembrete automático da régua (sem usuário) no dia do vencimento não põe a cr4 em andamento
    const venc4 = (await prisma.contaReceber.findUnique({ where: { id: "cr4" } })).dataVencimento as Date;
    await prisma.contaReceberEvento.create({ data: { empresaId: "e1", contaReceberId: "cr4", tipo: "COBRANCA_ENVIADA", criadoEm: new Date(venc4.getTime() + 13 * 3_600_000), detalhe: "Lembrete automático D0", usuarioId: null } });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("Atrasadas x Em andamento pelo histórico e pela promessa; o contato de cobrança do cliente", async () => {
    const { inadimplentesDaEmpresa } = await import("@/lib/financeiro/inadimplentes-server");
    const { contarAbas, filtrarInadimplentes } = await import("@/lib/financeiro/inadimplentes");
    const a = await inadimplentesDaEmpresa("e1", AGORA);
    expect(a.total).toBe(4000);
    expect(contarAbas(a)).toEqual({ atrasadas: 2, andamento: 2 });
    const andamento = filtrarInadimplentes(a, { aba: "andamento" }).flatMap((c) => c.parcelas.map((p) => [p.numero, p.andamento?.texto]));
    expect(andamento).toEqual(expect.arrayContaining([["CR-2", "Cobrada em 25/11/2026"], ["CR-3", "Prometeu pagar em 18/12/2026"]]));
    expect(filtrarInadimplentes(a, { aba: "atrasadas" }).flatMap((c) => c.parcelas.map((p) => p.numero)).sort()).toEqual(["CR-1", "CR-4"]);
    const hosp = a.clientes.find((c) => c.clienteId === "c1")!;
    expect([hosp.whatsapp, hosp.email]).toEqual(["11988887777", "fin@hosp.test"]);
  });

  it("Resolvidas: recebida com atraso, perda e renegociada (a data da conta nova); a em dia e a da outra empresa não", async () => {
    const { resolvidasDaEmpresa } = await import("@/lib/financeiro/inadimplentes-server");
    const r = await resolvidasDaEmpresa("e1", AGORA);
    expect(r.map((c) => [c.numero, c.como, c.resolvidaEm, c.dias])).toEqual([
      ["CR-9", "RENEGOCIADA", "2026-12-09", 69],
      ["CR-7", "PERDA", "2026-12-02", 92],
      ["CR-5", "RECEBIDA", "2026-11-15", 14],
    ]);
  });

  it("Histórico de cobranças: só os eventos de cobrança das contas do cliente, da empresa, o mais novo primeiro; sem permissão, 403", async () => {
    const { GET } = await import("@/app/api/financeiro/inadimplentes/historico/route");
    logar();
    const r = await GET(req("/api/financeiro/inadimplentes/historico?clienteId=c1"));
    expect(r.status).toBe(200);
    const lista = await r.json();
    expect(lista.map((e: any) => [e.numero, e.tipo, e.rotulo, e.quem])).toEqual([
      ["CR-1", "COBRANCA_ENVIADA", "Cobrança enviada", "Ana Cobrança"],
      ["CR-2", "COBRANCA_ENVIADA", "Cobrança enviada", "Ana Cobrança"],
      ["CR-2", "BOLETO_EMITIDO", "Boleto emitido", "Ana Cobrança"],
    ]);
    expect((await (await GET(req("/api/financeiro/inadimplentes/historico?clienteId=cX"))).json())).toEqual([]);
    expect((await GET(req("/api/financeiro/inadimplentes/historico"))).status).toBe(400);
    logar(montarPermissoes({ financeiro: ["visualizar", "fluxoCaixa"] }));
    expect((await GET(req("/api/financeiro/inadimplentes/historico?clienteId=c1"))).status).toBe(403);
  });

  it("Histórico: o lembrete que não saiu aparece com o motivo, no do cliente e no da conta; o que saiu não repete", async () => {
    const { GET } = await import("@/app/api/financeiro/inadimplentes/historico/route");
    const { detalhesDaConta } = await import("@/lib/financeiro/conta-receber-server");
    const l = (contaReceberId: string, empresaId: string, canal: string, etapa: number, status: string, erro: string | null) => ({ empresaId, contaReceberId, canal, etapa, chave: `t:${contaReceberId}:${canal}:${etapa}`, status, erro });
    await prisma.cobrancaLembrete.createMany({ data: [
      l("cr1", "e1", "EMAIL", 3, "SEM_DESTINATARIO", "O cliente não tem e-mail de cobrança."), l("cr1", "e1", "WHATSAPP", 0, "ENVIADO", null),
      l("cr10", "e2", "EMAIL", 3, "ERRO", "Da outra empresa."),
    ] });
    logar();
    const lista = await (await GET(req("/api/financeiro/inadimplentes/historico?clienteId=c1"))).json();
    const nao = lista.filter((e: any) => e.tipo === "LEMBRETE_NAO_ENVIADO");
    expect(nao.map((e: any) => [e.numero, e.rotulo, e.detalhe, e.quem])).toEqual([
      ["CR-1", "Lembrete não enviado", "Lembrete automático D+3 (3 dias depois do vencimento) por e-mail. O cliente não tem e-mail de cobrança.", "Frivo"],
    ]);
    expect(lista[0].tipo).toBe("LEMBRETE_NAO_ENVIADO");
    const conta: any = await detalhesDaConta("e1", "cr1");
    expect(conta.eventos.filter((e: any) => e.tipo === "LEMBRETE_NAO_ENVIADO").map((e: any) => e.detalhe)).toEqual([nao[0].detalhe]);
    await prisma.cobrancaLembrete.deleteMany({ where: { chave: { startsWith: "t:" } } });
  });

  it("Enviar lembrete pelo Frivo: o e-mail que não sai volta com o motivo e nada fica no histórico", async () => {
    const { POST } = await import("@/app/api/financeiro/inadimplentes/lembrete/route");
    logar();
    const antes = await prisma.contaReceberEvento.count({ where: { contaReceberId: "cr1" } });
    const r = await POST(req("/api/financeiro/inadimplentes/lembrete", { clienteId: "c1", contas: ["cr1"], canal: "email", enviar: true }));
    expect(r.status).toBe(422);
    expect((await r.json()).erro).toBeTruthy();
    expect(await prisma.contaReceberEvento.count({ where: { contaReceberId: "cr1" } })).toBe(antes);
  });

  it("Enviar lembrete: registra a cobrança só nas contas em aberto do cliente e da empresa; a conta passa para Em andamento", async () => {
    const { POST } = await import("@/app/api/financeiro/inadimplentes/lembrete/route");
    logar();
    // cr3 é de outro cliente, cr5 já foi recebida, cr10 é da outra empresa: só a cr1 conta
    const r = await POST(req("/api/financeiro/inadimplentes/lembrete", { clienteId: "c1", contas: ["cr1", "cr3", "cr5", "cr10"], canal: "email" }));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ registradas: 1 });
    const eventos = await prisma.contaReceberEvento.findMany({ where: { tipo: "COBRANCA_ENVIADA", contaReceberId: { in: ["cr1", "cr3", "cr5", "cr10"] } }, orderBy: { criadoEm: "asc" } });
    expect(eventos.map((e: any) => [e.contaReceberId, e.detalhe, e.usuarioId])).toEqual([
      ["cr10", "WhatsApp", null],
      ["cr1", "WhatsApp", "uA"],
      ["cr1", "E-mail (lembrete pelos Inadimplentes)", "uA"],
    ]);
    expect((await prisma.contaReceber.findUnique({ where: { id: "cr1" } })).notificacaoEnviadaEm).not.toBeNull();
    const { inadimplentesDaEmpresa } = await import("@/lib/financeiro/inadimplentes-server");
    const a = await inadimplentesDaEmpresa("e1");
    expect(a.clientes.flatMap((c) => c.parcelas).find((p) => p.id === "cr1")?.andamento?.tipo).toBe("COBRADA");

    expect((await POST(req("/api/financeiro/inadimplentes/lembrete", { clienteId: "c1", contas: ["cr10"], canal: "email" }))).status).toBe(404);
    expect((await POST(req("/api/financeiro/inadimplentes/lembrete", { clienteId: "c1", contas: [], canal: "email" }))).status).toBe(400);
    expect((await POST(req("/api/financeiro/inadimplentes/lembrete", { clienteId: "c1", contas: ["cr1"], canal: "sms" }))).status).toBe(400);
    logar(permissoesTotais(), "e2");
    expect((await POST(req("/api/financeiro/inadimplentes/lembrete", { clienteId: "c1", contas: ["cr1"], canal: "whatsapp" }))).status).toBe(404);
    logar(montarPermissoes({ financeiro: ["visualizar", "fluxoCaixa"] }));
    expect((await POST(req("/api/financeiro/inadimplentes/lembrete", { clienteId: "c1", contas: ["cr1"], canal: "whatsapp" }))).status).toBe(403);
  });

  it("a página entrega as Resolvidas, a aba do endereço e quem cobra", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
    try {
      const { default: Pagina } = await import("@/app/(dashboard)/financeiro/relatorios/inadimplentes/page");
      logar();
      const el: any = await Pagina({ searchParams: Promise.resolve({ aba: "resolvidas" }) });
      expect(el.props.abaInicial).toBe("resolvidas");
      expect(el.props.resolvidas.map((c: any) => c.numero)).toEqual(["CR-9", "CR-7", "CR-5"]);
      expect(el.props.remetente).toEqual({ empresa: "Clima Fictício", pix: "12345678000190", emailAtivo: false });
      expect((await Pagina({ searchParams: Promise.resolve({ aba: "x" }) }) as any).props.abaInicial).toBe("atrasadas");
    } finally {
      vi.useRealTimers();
    }
  });

  it("Filtrar período por e as pílulas: o vencimento, a competência e a baixa; a conta com rateio entra com a parte; tela e arquivo iguais", async () => {
    logar();
    const { relatorioInadimplentes, inadimplentesDaEmpresa } = await import("@/lib/financeiro/inadimplentes-server");
    await prisma.cliente.create({ data: { id: "c5", empresaId: "e1", nome: "Cliente do rateio", cpfCnpj: "11222333000424" } });
    await prisma.categoriaFinanceira.createMany({ data: [{ id: "kA", empresaId: "e1", nome: "Instalação", tipo: "RECEITA" }, { id: "kB", empresaId: "e1", nome: "Manutenção", tipo: "RECEITA" }] });
    const rateada = await cr({ clienteId: "c5", valor: 100.01, dataVencimento: d("2026-08-10"), dataCompetencia: d("2026-07-15"), categoriaId: "kA", valorRecebido: 0 });
    const { normalizarRateio } = await import("@/lib/financeiro/rateio");
    const { gravarRateio } = await import("@/lib/financeiro/rateio-receber-server");
    await gravarRateio(prisma, { empresaId: "e1", contaId: rateada.id, linhas: normalizarRateio([
      { categoriaId: "kA", valor: 66.68, percentual: 0, centros: [] }, { categoriaId: "kB", valor: 33.33, percentual: 0, centros: [] },
    ], 100.01) });
    const parcial = await cr({ clienteId: "c5", valor: 500, valorRecebido: 200, dataVencimento: d("2026-08-20"), dataCompetencia: d("2026-08-01"), categoriaId: "kB" });
    await prisma.contaReceberRecebimento.create({ data: { empresaId: "e1", contaReceberId: parcial.id, origem: "MANUAL", valor: 200, data: d("2026-09-03") } });
    await prisma.contaReceberRecebimento.create({ data: { empresaId: "e1", contaReceberId: rateada.id, origem: "MANUAL", valor: 50, data: d("2026-09-04"), estornadoEm: new Date("2026-09-05T12:00:00Z") } });

    const rel = (sp: Record<string, string>) => relatorioInadimplentes("e1", sp, AGORA);
    const numeros = (r: any) => r.analise.clientes.flatMap((c: any) => c.parcelas.map((p: any) => [p.numero, p.saldo])).sort();
    // Sem período, os mesmos números de sempre
    const todos = await rel({});
    expect([todos.periodo.tipo, todos.base, todos.analise.total]).toEqual(["todos", "vencimento", (await inadimplentesDaEmpresa("e1", AGORA)).total]);
    expect(numeros(await rel({ mes: "2026-08" }))).toEqual([[parcial.numero, 300], [rateada.numero, 100.01]].sort());
    expect(numeros(await rel({ mes: "2026-08", base: "competencia" }))).toEqual([[parcial.numero, 300]]);
    // A baixa: só a conta que recebeu uma parte no mês; o recebimento estornado não conta
    expect(numeros(await rel({ mes: "2026-09", base: "baixa" }))).toEqual([[parcial.numero, 300]]);
    expect((await rel({ mes: "2026-11", base: "baixa" })).resolvidas.map((r) => r.numero)).toEqual(["CR-5"]);

    // A parte de cada categoria; as duas somam a conta; a cobrança continua pelo valor inteiro
    const a = await rel({ mes: "2026-08", f_categoria: "kA" }), b = await rel({ mes: "2026-08", f_categoria: "kB" });
    expect(a.analise.total).toBe(66.68);
    expect(b.analise.total).toBe(333.33);
    expect(a.analise.clientes[0].parcelas[0]).toMatchObject({ saldo: 66.68, saldoConta: 100.01, valor: 100.01 });
    expect(a.filtros.find((f) => f.id === "categoria")!.opcoes.map((o) => o.rotulo)).toEqual(["Instalação", "Manutenção"]);
    expect((await rel({ f_pessoa: "c5" })).analise.total).toBe(400.01);

    const { GET } = await import("@/app/api/financeiro/relatorios/inadimplentes/route");
    const csv = await (await GET(req("/api/financeiro/relatorios/inadimplentes?formato=csv&mes=2026-08&f_categoria=kB"))).text();
    expect(csv).toMatch(/Total;;2 parcelas;;;;333,33/);
    expect(csv).toContain("Período: Agosto de 2026 (vencimento)");
    expect(csv).toContain("Categoria: Manutenção");
  });
});
