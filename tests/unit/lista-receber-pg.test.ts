/**
 * Contas a receber, PR 6 (a lista no desenho da proposta, Parte 2), PostgreSQL real e a PÁGINA real:
 *  - Conta: o seletor do cadastro (`contas`), uma ou várias, "(Em branco)" e "nenhuma"; só da empresa;
 *  - busca: o código de referência e o texto antigo do banco (o filtro "Banco" saiu);
 *  - Mais filtros: origem (a parcela vem pela origem do lançamento), data do lançamento e previsão;
 *  - ordem: pelo banco (total, previsão, vazias no fim) e pela regra (situação, a receber), com a página
 *    fatiada depois de ordenar;
 *  - previsão no PUT: grava, entra no histórico, não muda status nem vencimento; outra empresa = 404.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/lista-receber-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_lista_receber_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({ enviarConfirmacaoPagamento: vi.fn(async () => {}), enviarBoleto: vi.fn(async () => {}) }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`redirect ${u}`); }, notFound: () => { throw new Error("404"); }, useRouter: () => ({}), usePathname: () => "/" }));

/** "Agora": 15/11/2026, meio-dia em Brasília */
const AGORA = new Date("2026-11-15T15:00:00.000Z");
const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Contas a receber, a lista do PR 6 (PostgreSQL real)", () => {
  let prisma: any;
  let seq = 0;
  const conta = (numero: string, dados: Record<string, unknown> = {}) =>
    prisma.contaReceber.create({ data: {
      id: numero, empresaId: "e1", clienteId: "c1", numero, descricao: `Conta ${numero}`,
      valor: 100, status: "A_RECEBER", dataVencimento: d("2026-11-20"), criadoEm: new Date(Date.UTC(2026, 10, 1, 15, 0, ++seq)), ...dados,
    } });

  async function tela(sp: Record<string, string> = {}) {
    const { default: Pagina } = await import("@/app/(dashboard)/financeiro/contas-receber/page");
    const el: any = await Pagina({ searchParams: Promise.resolve({ periodo: "todos", ...sp }) });
    return el.props as { contas: { id: string; numero: string; previsaoRecebimento: string | null }[]; total: number; contasBancarias: { id: string; nome: string; ativo: boolean }[]; contasEscolhidas: string[] | null };
  }
  const numeros = async (sp: Record<string, string> = {}) => (await tela(sp)).contas.map((c) => c.numero);
  const ordenados = async (sp: Record<string, string> = {}) => (await numeros(sp)).sort();

  async function put(id: string, corpo: unknown) {
    const mod = await import("@/app/api/contas-receber/[id]/route");
    const req = new NextRequest(`http://localhost/api/contas-receber/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    const res = await mod.PUT(req, { params: Promise.resolve({ id }) });
    return { status: res.status, json: await res.json() };
  }

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await import("@/app/(dashboard)/financeiro/contas-receber/page");
    await import("@/app/api/contas-receber/[id]/route");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Santa Clara", cpfCnpj: "11111111000111" },
      { id: "cX", empresaId: "e2", nome: "Da outra", cpfCnpj: "22222222000122" },
    ] });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" } });
    await prisma.contaBancaria.createMany({ data: [
      { id: "cbA", empresaId: "e1", nome: "Inter PJ" },
      { id: "cbB", empresaId: "e1", nome: "Caixa", ativo: false },
      { id: "cbX", empresaId: "e2", nome: "Da outra" },
    ] });
    await prisma.projeto.create({ data: { id: "pj1", empresaId: "e1", numero: "PJ-1", titulo: "Obra do bloco B", clienteId: "c1" } });
    await prisma.contrato.create({ data: { id: "ct1", empresaId: "e1", clienteId: "c1", numero: "CT-1", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: d("2026-01-01") } });
    await prisma.contaReceberRecorrencia.create({ data: {
      id: "rec1", empresaId: "e1", clienteId: "c1", descricao: "Mensalidade", valor: 100, diaVencimento: 20,
      primeiroVencimento: d("2026-11-20"), competenciaInicial: d("2026-11-01"), ocorrencias: 3,
    } });

    // Manuais, com conta de recebimento, sem conta e só com o texto antigo do banco
    await conta("M-A", { contaBancariaId: "cbA", valor: 300, codigoReferencia: "PED-7781", dataCompetencia: d("2026-11-01") });
    await conta("M-B", { contaBancariaId: "cbB", valor: 200, status: "RECEBIDO", dataRecebimento: d("2026-11-10"), dataVencimento: d("2026-11-10") });
    await conta("M-BR", { banco: "Bradesco agência 1234", valor: 50, dataVencimento: d("2026-11-01"), status: "ATRASADO" });
    // Origens
    await conta("CT", { contratoId: "ct1", valor: 400, dataVencimento: d("2026-11-15") });
    await conta("OB", { projetoId: "pj1", valor: 500, dataVencimento: d("2026-10-01"), status: "ATRASADO" });
    await conta("REP", { recorrenciaId: "rec1", recorrenciaNumero: 1, valor: 150, dataVencimento: null, status: "PREVISTO" });
    // O lançamento parcelado da obra e a parcela dele (sem documento na parcela)
    await conta("LANC", { projetoId: "pj1", valor: 1000, status: "PARCELADO", dataVencimento: null });
    await conta("PARC", { lancamentoId: "LANC", valor: 1000, dataVencimento: d("2026-12-10") });
    // A renegociação: a original (RENEGOCIADO) e a nova, que é de origem "renegociação"
    await conta("NOVA", { valor: 700, dataVencimento: d("2026-12-20") });
    await conta("ORIG", { valor: 650, status: "RENEGOCIADO", renegociadaEmId: "NOVA", dataVencimento: d("2026-09-10") });
    // Da outra empresa, com tudo que poderia casar
    await prisma.contaReceber.create({ data: { id: "X", empresaId: "e2", clienteId: "cX", numero: "X", descricao: "Alheia PED-7781", valor: 9999, status: "A_RECEBER", dataVencimento: d("2026-11-12"), contaBancariaId: "cbX", banco: "Bradesco" } });

    sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
  }, 240_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("Conta: as do cadastro (ativas primeiro) só da empresa; uma, várias, '(Em branco)' e 'nenhuma'", async () => {
    const t = await tela();
    expect(t.contasBancarias.map((c) => [c.id, c.ativo])).toEqual([["cbA", true], ["cbB", false]]);
    expect(t.contasEscolhidas).toBeNull();
    expect(await ordenados({ contas: "cbA" })).toEqual(["M-A"]);
    expect(await ordenados({ contas: "cbA,cbB" })).toEqual(["M-A", "M-B"]);
    const sem = await ordenados({ contas: "branco" });
    expect(sem).toContain("M-BR");
    expect(sem).not.toContain("M-A");
    expect(await ordenados({ contas: "cbA,branco" })).toEqual([...sem, "M-A"].sort());
    expect(await numeros({ contas: "nenhuma" })).toEqual([]);
    // A conta de outra empresa no parâmetro não traz nada dela
    expect(await numeros({ contas: "cbX" })).toEqual([]);
  });

  it("busca: o código de referência e o texto antigo do banco; o filtro 'banco' da URL antiga não filtra mais", async () => {
    expect(await numeros({ q: "PED-7781" })).toEqual(["M-A"]);
    expect(await numeros({ q: "bradesco" })).toEqual(["M-BR"]);
    expect((await tela({ banco: "Bradesco" })).total).toBe((await tela()).total);
  });

  it("origem: manual, contrato, obra (a parcela vem pelo lançamento), repetição e renegociação", async () => {
    expect(await ordenados({ origem: "CONTRATO" })).toEqual(["CT"]);
    expect(await ordenados({ origem: "OBRA" })).toEqual(["OB", "PARC"]);
    expect(await ordenados({ origem: "REPETICAO" })).toEqual(["REP"]);
    expect(await ordenados({ origem: "RENEGOCIACAO" })).toEqual(["NOVA"]);
    // A original da renegociação nasceu à mão: é manual (a renegociação é a conta nova)
    expect(await ordenados({ origem: "MANUAL" })).toEqual(["M-A", "M-B", "M-BR", "ORIG"]);
    expect(await ordenados({ origem: "MEDICAO" })).toEqual([]);
    // Origem que não existe não filtra
    expect((await tela({ origem: "XYZ" })).total).toBe((await tela()).total);
  });

  it("data de cadastro (o dia em que foi criada, em Brasília), data do lançamento (a competência; sem ela, o vencimento) e previsão (dia civil)", async () => {
    await prisma.contaReceber.update({ where: { id: "CT" }, data: { criadoEm: new Date("2026-11-08T02:30:00.000Z") } }); // 07/11 às 23h30 em Brasília
    expect(await numeros({ cadDe: "2026-11-07", cadAte: "2026-11-07" })).toEqual(["CT"]);
    expect(await numeros({ cadDe: "2026-11-08", cadAte: "2026-11-08" })).toEqual([]);
    // Lançamento: a competência manda (M-A: competência 01/11, vence 20/11); sem ela, o vencimento (CT vence 15/11)
    expect(await numeros({ lancDe: "2026-11-01", lancAte: "2026-11-01" })).toContain("M-A");
    expect(await numeros({ lancDe: "2026-11-20", lancAte: "2026-11-20" })).not.toContain("M-A");
    expect(await numeros({ lancDe: "2026-11-15", lancAte: "2026-11-15" })).toEqual(["CT"]);
    await prisma.contaReceber.update({ where: { id: "CT" }, data: { dataCompetencia: d("2026-10-31") } });
    expect(await numeros({ lancDe: "2026-10-31", lancAte: "2026-10-31" })).toEqual(["CT"]);
    expect(await numeros({ lancDe: "2026-11-15", lancAte: "2026-11-15" })).toEqual([]);
    await prisma.contaReceber.update({ where: { id: "CT" }, data: { dataCompetencia: null } });
    await prisma.contaReceber.update({ where: { id: "M-A" }, data: { previsaoRecebimento: d("2026-11-25") } });
    expect(await numeros({ prevDe: "2026-11-25", prevAte: "2026-11-25" })).toEqual(["M-A"]);
    // Com a previsão, o vencimento dela não conta; sem previsão, vale o vencimento, como no Previsto do Fluxo de caixa
    expect(await numeros({ prevDe: "2026-11-20", prevAte: "2026-11-20" })).not.toContain("M-A");
    expect((await numeros({ prevDe: "2026-11-26" })).sort()).toEqual(["NOVA", "PARC"]);
    expect((await tela({ q: "M-A" })).contas[0].previsaoRecebimento).toMatch(/^2026-11-25/);
    await prisma.contaReceber.update({ where: { id: "M-A" }, data: { previsaoRecebimento: null } });
  });

  it("recebimento (dia civil) e recorrência (Sim / Não)", async () => {
    await prisma.contaReceber.update({ where: { id: "M-A" }, data: { dataRecebimento: d("2026-11-12") } });
    expect(await numeros({ recDe: "2026-11-12", recAte: "2026-11-12" })).toEqual(["M-A"]);
    expect(await numeros({ recDe: "2026-11-13" })).toEqual([]);
    await prisma.contaReceber.update({ where: { id: "M-A" }, data: { dataRecebimento: null } });
    const sim = await numeros({ recorrencia: "SIM" });
    const nao = await numeros({ recorrencia: "NAO" });
    expect(sim).toContain("REP");
    expect(nao).not.toContain("REP");
    expect(sim.length + nao.length).toBe((await numeros()).length);
  });

  it("ordem pelo banco: total desc, previsão com as vazias no fim; a página vem depois de ordenar", async () => {
    const porTotal = await numeros({ ordem: "total", dir: "desc" });
    expect(porTotal.slice(0, 4)).toEqual(["PARC", "NOVA", "ORIG", "OB"]); // o lançamento parcelado (LANC) não aparece
    await prisma.contaReceber.update({ where: { id: "CT" }, data: { previsaoRecebimento: d("2026-12-01") } });
    await prisma.contaReceber.update({ where: { id: "OB" }, data: { previsaoRecebimento: d("2026-11-20") } });
    expect((await numeros({ ordem: "previsao" })).slice(0, 2)).toEqual(["OB", "CT"]);
    expect((await numeros({ ordem: "previsao", dir: "desc" })).slice(0, 2)).toEqual(["CT", "OB"]);
    await prisma.contaReceber.updateMany({ where: { id: { in: ["CT", "OB"] } }, data: { previsaoRecebimento: null } });
  });

  it("ordem pela regra: situação da vencida há mais tempo à recebida; a receber com as sem saldo no fim; página fatiada", async () => {
    const porSituacao = await numeros({ ordem: "situacao" });
    // Vencidas: OB (01/10) antes de M-BR (01/11); depois a que vence hoje (CT, 15/11)
    expect(porSituacao.slice(0, 3)).toEqual(["OB", "M-BR", "CT"]);
    expect(porSituacao.indexOf("M-B")).toBeGreaterThan(porSituacao.indexOf("REP")); // recebida depois da previsão
    const porSaldo = await numeros({ ordem: "aReceber", dir: "desc" });
    expect(porSaldo[0]).toBe("PARC");
    expect(porSaldo.slice(-2)).toEqual(["M-B", "ORIG"]); // recebida: saldo 0; a renegociada ("—") no fim, nos dois sentidos
    expect((await numeros({ ordem: "aReceber" })).at(-1)).toBe("ORIG");
  });

  it("a página vem depois de ordenar, nos dois caminhos (banco e regra)", async () => {
    // 24 a mais (33 na lista): a 2ª página de 25 tem 8
    for (let i = 1; i <= 24; i++) await conta(`F-${String(i).padStart(2, "0")}`, { valor: i * 10, dataVencimento: d("2026-12-25") });
    for (const sp of [{ ordem: "aReceber", dir: "desc" }, { ordem: "situacao" }, { ordem: "total", dir: "desc" }, { ordem: "forma" }] as Record<string, string>[]) {
      const tudo = (await tela({ ...sp, por: "100" })).contas.map((c) => c.numero);
      expect(tudo).toHaveLength(33);
      expect(await numeros({ ...sp, por: "25", pagina: "1" })).toEqual(tudo.slice(0, 25));
      expect(await numeros({ ...sp, por: "25", pagina: "2" })).toEqual(tudo.slice(25));
    }
    expect((await numeros({ ordem: "aReceber", dir: "desc", por: "25", pagina: "1" }))[0]).toBe("PARC");
  });

  it("previsão no PUT: grava, entra no histórico, não muda status nem vencimento; limpar volta a vazio; outra empresa = 404", async () => {
    const antes = await prisma.contaReceber.findUnique({ where: { id: "M-BR" } });
    const r = await put("M-BR", { previsaoRecebimento: "2026-11-30" });
    expect(r.status).toBe(200);
    const depois = await prisma.contaReceber.findUnique({ where: { id: "M-BR" } });
    expect(depois.previsaoRecebimento.toISOString().slice(0, 10)).toBe("2026-11-30");
    expect(depois.status).toBe(antes.status);
    expect(depois.dataVencimento.toISOString()).toBe(antes.dataVencimento.toISOString());
    const ev = await prisma.contaReceberEvento.findMany({ where: { contaReceberId: "M-BR" }, orderBy: { criadoEm: "asc" } });
    expect(ev.map((e: any) => [e.tipo, e.detalhe])).toEqual([["EDITADA", "Previsão de recebimento: — → 30/11/2026"]]);

    expect((await put("M-BR", { previsaoRecebimento: null })).status).toBe(200);
    expect((await prisma.contaReceber.findUnique({ where: { id: "M-BR" } })).previsaoRecebimento).toBeNull();
    expect((await put("M-BR", { previsaoRecebimento: "30/11/2026" })).status).toBe(400);

    expect((await put("X", { previsaoRecebimento: "2026-11-30" })).status).toBe(404);
    expect((await prisma.contaReceber.findUnique({ where: { id: "X" } })).previsaoRecebimento).toBeNull();
  });
  it("busca pelo número da origem (como no CA): contrato, OS, venda, fatura e nota; a parcela pelo lançamento; outra empresa não", async () => {
    // por último: cria as origens só para esta busca
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Sede" } });
    await prisma.ordemServico.create({ data: { id: "os77", empresaId: "e1", numero: "OS-7731", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Limpeza" } });
    await prisma.orcamento.create({ data: { id: "orc1", empresaId: "e1", codigo: "ORC-9124", nome: "Venda", clienteId: "c1", criadoPorId: "uA", status: "APROVADO", tokenPublico: "tok-busca-orc" } });
    await prisma.orcamentoOs.create({ data: { orcamentoId: "orc1", ordemServicoId: "os77" } });
    await conta("VENDA", { orcamentoId: "orc1", valor: 80 });
    await conta("LANC2", { orcamentoId: "orc1", valor: 90, status: "PARCELADO", dataVencimento: null });
    await conta("PARC2", { lancamentoId: "LANC2", valor: 45, parcelaNumero: 1 });
    await prisma.medicao.create({ data: { id: "med1", empresaId: "e1", clienteId: "c1", contratoId: "ct1", numero: "FAT-5520", nfNumero: "8842", tokenPublico: "tok-busca-med" } });
    await conta("FAT", { medicaoId: "med1", valor: 70 });
    const nota = await conta("NF", { valor: 60 });
    await prisma.notaFiscal.create({ data: { empresaId: "e1", clienteId: "c1", contaReceberId: nota.id, ordemServicoId: "os77", numero: "2047", origem: "OS", ambiente: "HOMOLOGACAO", status: "CONCLUIDO", grupo: "g", valorServicos: 60, discriminacao: "x", tomadorCpfCnpj: "11222333000181", tomadorNome: "H" } });

    expect(await ordenados({ q: "CT-1" })).toEqual(["CT", "FAT"]);
    expect(await ordenados({ q: "orc-9124" })).toEqual(["PARC2", "VENDA"]); // a parcela acha pelo lançamento
    expect(await ordenados({ q: "OS-7731" })).toEqual(["NF", "PARC2", "VENDA"]); // pela venda da OS e pela nota da OS
    expect(await ordenados({ q: "2047" })).toEqual(["NF"]);
    expect(await ordenados({ q: "FAT-5520" })).toEqual(["FAT"]);
    expect(await ordenados({ q: "8842" })).toEqual(["FAT"]);
    // outra empresa com o mesmo número de contrato não aparece
    await prisma.contrato.create({ data: { id: "ctX", empresaId: "e2", clienteId: "cX", numero: "CT-1", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: d("2026-01-01") } });
    await prisma.contaReceber.create({ data: { id: "X2", empresaId: "e2", clienteId: "cX", numero: "X2", descricao: "Alheia", valor: 1, status: "A_RECEBER", dataVencimento: d("2026-11-12"), contratoId: "ctX" } });
    expect(await ordenados({ q: "CT-1" })).toEqual(["CT", "FAT"]);
  });
});
