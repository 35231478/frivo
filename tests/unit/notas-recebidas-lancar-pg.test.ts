/**
 * NOTAS RECEBIDAS PR2 — Gerar e Vincular, com o servidor e as rotas reais num PostgreSQL real (o PlugNotas é
 * substituído só nas funções de rede, como no PR1):
 *  - a nota nova vira conta a pagar sozinha: fornecedor criado, categoria "Nota de compra", conta padrão, valor
 *    líquido, vencimento no dia da emissão, competência da nota → "Importada automaticamente";
 *  - conta parecida (mesmo fornecedor e valor, mesmo paga), nota cancelada ou empresa sem o Financeiro: "A informar";
 *  - Gerar pelo botão usa a categoria do fornecedor; duas chamadas ao mesmo tempo geram UMA conta;
 *  - Vincular: só conta da empresa, não cancelada e sem outra nota; Desfazer volta para "A informar";
 *  - conta excluída depois: a nota volta a "A informar" e pode gerar de novo;
 *  - permissão (fluxo de caixa) e empresa da sessão em todas as rotas.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/postgres" npx vitest run tests/unit/notas-recebidas-lancar-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";
import { xmlNfseNacional } from "./helpers/nfse-nacional";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_recebidas_lancar_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

interface NotaFalsa { id: string; dia: string; xml: string; situacao?: string }
const pn = vi.hoisted(() => ({ notas: {} as Record<string, NotaFalsa[]> }));

vi.mock("@/lib/nfse/plugnotas", async (original) => {
  const mod = await original<typeof import("@/lib/nfse/plugnotas")>();
  return {
    ...mod,
    ambienteDisponivel: () => true,
    listarNfseRecebidas: vi.fn(async (_amb: string, cnpj: string, p: { dataInicial: string; dataFinal: string }) => {
      const todas = (pn.notas[cnpj] ?? []).filter((n) => n.dia >= p.dataInicial && n.dia <= p.dataFinal);
      return { notas: todas.map((n) => ({ id: n.id, situacao: n.situacao ?? "CONCLUIDO" })), proxima: null };
    }),
    // PR3: nenhuma NF-e destinada aqui (o teste delas é notas-recebidas-nfe-pg)
    listarNfeDestinadas: vi.fn(async () => ({ notas: [], proxima: null })),
    baixarNfse: vi.fn(async (_amb: string, _tipo: string, id: string) => {
      const n = Object.values(pn.notas).flat().find((x) => x.id === id);
      if (!n) throw new mod.ErroPlugNotas("Nota não encontrada. Atualize a página.", 404);
      return { bytes: new TextEncoder().encode(n.xml), contentType: "application/xml" };
    }),
  };
});
vi.mock("@/lib/nfse/emitente-server", async (original) => ({ ...(await original<typeof import("@/lib/nfse/emitente-server")>()), ligarBuscaRecebidasNoEmitente: vi.fn(async () => {}) }));

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const LANCA = montarPermissoes({ financeiro: ["visualizar", "fluxoCaixa"] });
const SO_FISCAL = montarPermissoes({ financeiro: ["visualizar", "fiscal"] });
const logar = (permissoes: Permissoes = LANCA, empresaId = "e1") => {
  sessao.atual = { user: { id: `u-${empresaId}`, name: "x", email: "x@x.com", empresaId, empresaNome: "x", role: "OPERADOR", permissoes } };
};

async function chamar(rota: string, metodo: string, o: { params?: Record<string, string>; query?: string; corpo?: unknown } = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${o.query ?? ""}`, {
    method: metodo, ...(o.corpo !== undefined ? { body: JSON.stringify(o.corpo), headers: { "Content-Type": "application/json" } } : {}),
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(o.params ?? {}) });
  const texto = await res.text();
  return { status: res.status, json: (() => { try { return JSON.parse(texto); } catch { return null; } })() };
}

const CNPJ_E1 = "12345678000190";
const CNPJ_E3 = "11222333000181";
const FORN_NOVO = "22111111000101";
const FORN_B = "33222222000102";
const chave = (n: number) => String(n).padStart(50, "7");
const nota = (n: number, o: Partial<NotaFalsa> & Parameters<typeof xmlNfseNacional>[0] = {}): NotaFalsa => ({
  id: o.id ?? `pn-${n}`, dia: o.dia ?? "2026-12-10", situacao: o.situacao,
  xml: xmlNfseNacional({ chave: chave(n), numero: String(n), tomadorCnpj: CNPJ_E1, ...o }),
});

describe.skipIf(!URL_PG)("Notas recebidas PR2: Gerar e Vincular (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/notas-recebidas/servidor");
  let lancar: typeof import("@/lib/notas-recebidas/lancar-server");
  const AGORA = new Date("2026-12-21T15:00:00Z");
  const ids: Record<string, string> = {};
  const idDa = async (numero: string, empresaId = "e1") => (await prisma.notaRecebida.findFirst({ where: { empresaId, numero }, select: { id: true } })).id as string;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    srv = await import("@/lib/notas-recebidas/servidor");
    lancar = await import("@/lib/notas-recebidas/lancar-server");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total Ltda", cnpj: CNPJ_E1, email: "a@x.com" },
      { id: "e2", nome: "Outra Ltda", cnpj: "98765432000110", email: "b@x.com" },
      { id: "e3", nome: "Sem Financeiro Ltda", cnpj: CNPJ_E3, email: "c@x.com" },
    ] });
    const valido = new Date("2027-10-01T00:00:00Z");
    await prisma.empresaFiscal.createMany({ data: [
      // Ligada em 05/12: as notas de novembro (de antes do Frivo) não viram conta sozinhas
      { empresaId: "e1", ambiente: "HOMOLOGACAO", emitenteCnpj: CNPJ_E1, emitenteAmbiente: "HOMOLOGACAO", certificadoId: "c1", certificadoValidoAte: valido, status: "ATIVO", recebidasAtiva: true, recebidasAtivadaEm: new Date("2026-12-05T13:00:00Z") },
      { empresaId: "e3", ambiente: "HOMOLOGACAO", emitenteCnpj: CNPJ_E3, emitenteAmbiente: "HOMOLOGACAO", certificadoId: "c3", certificadoValidoAte: valido, status: "ATIVO", recebidasAtiva: true },
    ] });
    await prisma.empresaModulo.create({ data: { empresaId: "e3", modulo: "financeiro", ativo: false } });
    await prisma.usuario.createMany({ data: ["e1", "e2", "e3"].map((e) => ({ id: `u-${e}`, empresaId: e, nome: "Ana", email: `ana-${e}@x.com`, senha: "x" })) });
    // A categoria padrão "Nota de compra", a do fornecedor B e a conta padrão da e1
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "cat-nota", empresaId: "e1", nome: "Nota de compra", tipo: "DESPESA" },
      { id: "cat-manut", empresaId: "e1", nome: "Manutenção", tipo: "DESPESA" },
    ] });
    await prisma.categoriaPadrao.create({ data: { empresaId: "e1", operacao: "NOTA_COMPRA", categoriaId: "cat-nota" } });
    await prisma.contaBancaria.create({ data: { id: "banco-1", empresaId: "e1", nome: "Banco principal", padrao: true } });
    await prisma.centroCusto.create({ data: { id: "cc-oficina", empresaId: "e1", nome: "Oficina" } });
    await prisma.fornecedor.create({ data: { centroCustoPadraoId: "cc-oficina", id: "forn-b", empresaId: "e1", nome: "Fornecedor B Ltda", documento: FORN_B, categoriaPadraoId: "cat-manut" } });
    // Já lançada à mão (e paga) antes da busca: a nota 102 parece com ela
    await prisma.contaPagar.create({ data: {
      id: "cp-mao", empresaId: "e1", numero: "CP-900", fornecedorId: "forn-b", fornecedor: "Fornecedor B Ltda", fornecedorCnpj: FORN_B,
      descricao: "Manutenção dezembro", valorTotal: 500, valorPago: 500, saldoRestante: 0, status: "PAGO_TOTAL", dataVencimento: new Date("2026-12-15T12:00:00Z"),
    } });
    await prisma.contaPagar.createMany({ data: [
      { id: "cp-cancelada", empresaId: "e1", numero: "CP-901", fornecedor: "Fornecedor B Ltda", fornecedorCnpj: FORN_B, descricao: "Cancelada", valorTotal: 700, saldoRestante: 700, status: "CANCELADO", dataVencimento: new Date("2026-12-12T12:00:00Z") },
      { id: "cp-livre", empresaId: "e1", numero: "CP-902", fornecedorId: "forn-b", fornecedor: "Fornecedor B Ltda", fornecedorCnpj: FORN_B, descricao: "Serviço preventivo", valorTotal: 700, saldoRestante: 700, status: "PENDENTE", dataVencimento: new Date("2026-12-20T12:00:00Z") },
      { id: "cp-e2", empresaId: "e2", numero: "CP-1", fornecedor: "Fornecedor B Ltda", fornecedorCnpj: FORN_B, descricao: "De outra empresa", valorTotal: 700, saldoRestante: 700, status: "PENDENTE" },
    ] });

    pn.notas[CNPJ_E1] = [
      nota(101, { emitenteCnpj: FORN_NOVO, emitenteNome: "Refrigeração Nova Ltda", valor: "1850.00", valorLiquido: "1813.00", competencia: "2026-11-01" }),
      nota(102, { emitenteCnpj: FORN_B, emitenteNome: "Fornecedor B Ltda", valor: "500.00" }),
      nota(103, { emitenteCnpj: FORN_B, emitenteNome: "Fornecedor B Ltda", valor: "320.00", situacao: "CANCELADO" }),
      nota(105, { emitenteCnpj: FORN_B, emitenteNome: "Fornecedor B Ltda", valor: "700.00" }),
      // Emitida em 30/11 às 23h de Brasília (01/12 em UTC): antes do mês da ativação
      nota(106, { emitenteCnpj: FORN_NOVO, emitenteNome: "Refrigeração Nova Ltda", valor: "410.00", dia: "2026-12-01", dhEmi: "2026-11-30T23:00:00-03:00" }),
    ];
    pn.notas[CNPJ_E3] = [nota(301, { emitenteCnpj: FORN_NOVO, valor: "90.00", tomadorCnpj: CNPJ_E3 })];
  }, 120_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("a busca gera a conta sozinha quando pode; parecida, cancelada ou já lançada ficam A informar", async () => {
    const r = await srv.buscarRecebidas("e1", { agora: AGORA });
    // 105 tem a CP-902 (mesmo fornecedor e valor, em aberto): fica A informar; 106 é de novembro
    expect(r).toMatchObject({ ok: true, novas: 5, importadas: 1 });
    for (const n of ["101", "102", "103", "105", "106"]) ids[n] = await idDa(n);

    const n101 = await prisma.notaRecebida.findUnique({ where: { id: ids["101"] }, include: { contaPagar: true, fornecedor: true } });
    expect(n101.situacao).toBe("IMPORTADA");
    expect(n101.fornecedor).toMatchObject({ nome: "Refrigeração Nova Ltda", documento: FORN_NOVO });
    expect(n101.contaPagar).toMatchObject({
      empresaId: "e1", fornecedorId: n101.fornecedorId, fornecedor: "Refrigeração Nova Ltda", fornecedorCnpj: FORN_NOVO,
      descricao: "Serviço NFS-e 900-101", categoriaId: "cat-nota", contaBancariaId: "banco-1", status: "PENDENTE", criadoPorId: null,
    });
    expect(Number(n101.contaPagar.valorTotal)).toBe(1813);
    expect(Number(n101.contaPagar.saldoRestante)).toBe(1813);
    expect(n101.contaPagar.dataVencimento.toISOString().slice(0, 10)).toBe("2026-12-10");
    expect(n101.contaPagar.dataCompetencia.toISOString().slice(0, 10)).toBe("2026-11-01");
    expect(n101.contaPagar.observacao).toContain(chave(101));
    expect(n101.contaPagar.numero).toMatch(/^CP-/);

    for (const n of ["102", "103", "105", "106"]) {
      expect(await prisma.notaRecebida.findUnique({ where: { id: ids[n] }, select: { situacao: true, contaPagarId: true } })).toEqual({ situacao: "A_INFORMAR", contaPagarId: null });
    }
    expect(await prisma.contaPagar.count({ where: { empresaId: "e1" } })).toBe(4); // as 3 de antes + a da 101

    // Outra busca não gera de novo
    await prisma.empresaFiscal.update({ where: { empresaId: "e1" }, data: { recebidasBuscaEm: null } });
    expect(await srv.buscarRecebidas("e1", { agora: AGORA })).toMatchObject({ novas: 0, importadas: 0 });
    expect(await prisma.contaPagar.count({ where: { empresaId: "e1" } })).toBe(4);
  });

  it("parceiro com compra de serviço: a nota de outro valor não gera a segunda conta; sem compra, gera", async () => {
    const AMANHA = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const nova = async (n: number, cnpj: string, valor: string) => {
      pn.notas[CNPJ_E1].push(nota(n, { emitenteCnpj: cnpj, emitenteNome: "Parceiro Exemplo", valor }));
      await prisma.empresaFiscal.update({ where: { empresaId: "e1" }, data: { recebidasBuscaEm: null } });
      await srv.buscarRecebidas("e1", { agora: AGORA });
      return prisma.notaRecebida.findFirst({ where: { empresaId: "e1", numero: String(n) }, select: { situacao: true, contaPagarId: true, contaPagar: { select: { numero: true } } } });
    };
    const pedido = (id: string, fornecedorId: string, extra: object = {}) => prisma.pedidoCompraInterno.create({ data: {
      id, empresaId: "e1", numero: id, solicitanteId: "u-e1", fornecedorId, tipoCompra: "SERVICO", tokenPublico: id, criadoEm: new Date("2026-12-08T12:00:00Z"),
      itens: { create: [{ id: `it-${id}`, descricao: "Instalação", quantidade: 1, unidade: "sv" }] }, ...extra,
    } });
    const { receberPedido } = await import("@/lib/compras/recebimento-server");
    const receber = (id: string, extra: object = {}) => receberPedido({ empresaId: "e1", usuarioId: "u-e1", pedidoId: id, ...extra,
      corpo: { itens: [{ pedidoItemId: `it-${id}`, quantidade: 1, valorUnitario: 900 }], data: "2026-12-10", primeiroVencimento: AMANHA, parcelas: 1, intervalo: 30 } as never });
    await prisma.fornecedor.createMany({ data: [{ id: "parc-a", empresaId: "e1", nome: "Parceiro A", documento: "44555666000181" }, { id: "parc-b", empresaId: "e1", nome: "Parceiro B", documento: "55666777000181" }] });
    // Combinado 900; a nota veio de 950, com o pedido ainda por receber: fica com a pessoa
    await pedido("PCI-A", "parc-a");
    expect(await nova(201, "44555666000181", "950.00")).toMatchObject({ situacao: "A_INFORMAR", contaPagarId: null });
    // Recebido o pedido (conta de 900), a nota seguinte de outro valor também espera
    await receber("PCI-A");
    expect(await nova(202, "44555666000181", "960.00")).toMatchObject({ situacao: "A_INFORMAR", contaPagarId: null });
    // Ligada a nota à conta da compra, a seguinte é outro serviço: gera sozinha
    const { vincularConta } = await import("@/lib/notas-recebidas/lancar-server");
    const c = await prisma.contaPagar.findFirst({ where: { empresaId: "e1", fornecedorId: "parc-a" } });
    const n201 = await prisma.notaRecebida.findFirst({ where: { empresaId: "e1", numero: "201" } });
    await vincularConta("e1", n201.id, c.id);
    expect(await nova(204, "44555666000181", "970.00")).toMatchObject({ situacao: "IMPORTADA" });
    // Sem compra, a nota gera a conta; a compra lançada depois avisa antes de criar a segunda
    const b = await nova(203, "55666777000181", "700.00");
    expect(b).toMatchObject({ situacao: "IMPORTADA" });
    await pedido("PCI-B", "parc-b");
    await expect(receber("PCI-B")).rejects.toMatchObject({ status: 409, repetida: true, message: expect.stringContaining(b.contaPagar.numero) });
    expect((await receber("PCI-B", { confirmarRepetida: true })).contas).toHaveLength(1);
  });

  it("empresa sem o módulo Financeiro: a nota entra, mas fica A informar; o Gerar é recusado", async () => {
    expect(await srv.buscarRecebidas("e3", { agora: AGORA })).toMatchObject({ ok: true, novas: 1, importadas: 0 });
    const id = await idDa("301", "e3");
    expect(await prisma.contaPagar.count({ where: { empresaId: "e3" } })).toBe(0);
    logar(LANCA, "e3");
    expect((await chamar("fiscal/recebidas/[id]/gerar", "POST", { params: { id } })).status).toBe(403);
  });

  it("a tela: a conta ligada, a parecida e o valor líquido", async () => {
    const d = await srv.carregarRecebidas("e1", { periodo: "todos" }, AGORA);
    const por = (n: string) => d.notas.find((x) => x.numero === n)!;
    expect(por("101").conta).toMatchObject({ id: expect.any(String), cancelada: false });
    expect(por("101").valorLiquido).toBe(1813);
    expect(por("101").situacaoLabel).toBe("Importada automaticamente");
    expect(por("102").parecidas.map((c) => c.numero)).toEqual(["CP-900"]);
    expect(por("105").parecidas.map((c) => c.numero)).toEqual(["CP-902"]);
    expect(por("103").parecidas).toEqual([]); // cancelada não procura
    expect(por("102").valorLiquido).toBeNull();
  });

  it("Gerar pelo botão: categoria do fornecedor; de novo, cancelada, sem permissão ou de outra empresa = recusa", async () => {
    logar(SO_FISCAL);
    expect((await chamar("fiscal/recebidas/[id]/gerar", "POST", { params: { id: ids["102"] } })).status).toBe(403);
    logar(LANCA, "e2");
    expect((await chamar("fiscal/recebidas/[id]/gerar", "POST", { params: { id: ids["102"] } })).status).toBe(404);

    logar(LANCA);
    const r = await chamar("fiscal/recebidas/[id]/gerar", "POST", { params: { id: ids["102"] } });
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({ numero: expect.stringMatching(/^CP-/), fornecedorCriado: false });
    const conta = await prisma.contaPagar.findUnique({ where: { id: r.json.contaId } });
    expect(conta).toMatchObject({ fornecedorId: "forn-b", categoriaId: "cat-manut", centroCustoId: "cc-oficina", criadoPorId: "u-e1" });
    expect((await prisma.notaRecebida.findUnique({ where: { id: ids["102"] } })).situacao).toBe("IMPORTADA");

    const de_novo = await chamar("fiscal/recebidas/[id]/gerar", "POST", { params: { id: ids["102"] } });
    expect(de_novo).toMatchObject({ status: 409, json: { erro: "Esta nota já tem conta a pagar." } });
    const cancelada = await chamar("fiscal/recebidas/[id]/gerar", "POST", { params: { id: ids["103"] } });
    expect(cancelada).toMatchObject({ status: 409, json: { erro: "A nota foi cancelada pelo fornecedor." } });
  });

  it("duas chamadas ao mesmo tempo geram uma conta só", async () => {
    const n = await prisma.notaRecebida.create({ data: {
      empresaId: "e1", tipo: "NFSE", chave: chave(104), ambiente: "HOMOLOGACAO", emitenteCnpj: FORN_NOVO, emitenteNome: "Refrigeração Nova Ltda",
      numero: "104", dataEmissao: new Date("2026-12-11T15:00:00Z"), valor: 260,
    } });
    ids["104"] = n.id;
    const antes = await prisma.contaPagar.count({ where: { empresaId: "e1" } });
    const r = await Promise.allSettled([lancar.gerarConta("e1", n.id, "u-e1"), lancar.gerarConta("e1", n.id, "u-e1")]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(await prisma.contaPagar.count({ where: { empresaId: "e1" } })).toBe(antes + 1);
    expect(await prisma.fornecedor.count({ where: { empresaId: "e1", documento: FORN_NOVO } })).toBe(1);
  });

  it("Vincular: as contas sugeridas, as recusas e o Desfazer", async () => {
    logar(LANCA);
    const lista = await chamar("fiscal/recebidas/[id]/contas", "GET", { params: { id: ids["105"] } });
    expect(lista.status).toBe(200);
    expect(lista.json.contas[0]).toMatchObject({ numero: "CP-902", parecida: true });
    const numeros = lista.json.contas.map((c: any) => c.numero);
    expect(numeros).not.toContain("CP-901"); // cancelada
    expect(numeros).not.toContain("CP-1"); // de outra empresa
    expect(numeros).toContain("CP-900"); // do mesmo fornecedor (paga), depois da parecida
    // A conta gerada pela 101 está ligada: não aparece nem pesquisando
    const contaDa101 = (await prisma.contaPagar.findUnique({ where: { id: (await prisma.notaRecebida.findUnique({ where: { id: ids["101"] } })).contaPagarId } })).numero;
    const busca = await chamar("fiscal/recebidas/[id]/contas", "GET", { params: { id: ids["105"] }, query: `?q=${contaDa101}` });
    expect(busca.json.contas).toEqual([]);
    // Pesquisa por texto acha conta de outro fornecedor; "%" é texto
    expect((await chamar("fiscal/recebidas/[id]/contas", "GET", { params: { id: ids["105"] }, query: "?q=preventivo" })).json.contas.map((c: any) => c.numero)).toEqual(["CP-902"]);
    expect((await chamar("fiscal/recebidas/[id]/contas", "GET", { params: { id: ids["105"] }, query: "?q=%25" })).json.contas).toEqual([]);
    logar(SO_FISCAL);
    expect((await chamar("fiscal/recebidas/[id]/contas", "GET", { params: { id: ids["105"] } })).status).toBe(403);
  });

  it("Vincular: recusa conta de outra empresa, cancelada ou já ligada; liga e desfaz", async () => {
    logar(LANCA);
    const vincular = (contaPagarId: string, id = ids["105"]) => chamar("fiscal/recebidas/[id]/vincular", "POST", { params: { id }, corpo: { contaPagarId } });
    expect((await vincular("cp-e2")).status).toBe(404);
    expect((await vincular("cp-cancelada")).json).toEqual({ erro: "Esta conta foi cancelada. Escolha outra." });
    const contaDa101 = (await prisma.notaRecebida.findUnique({ where: { id: ids["101"] } })).contaPagarId;
    expect((await vincular(contaDa101)).json.erro).toMatch(/^Esta conta já está ligada à nota 900-101/);
    expect((await chamar("fiscal/recebidas/[id]/vincular", "POST", { params: { id: ids["105"] }, corpo: {} })).status).toBe(400);

    const ok = await vincular("cp-livre");
    expect(ok).toMatchObject({ status: 200, json: { numero: "CP-902" } });
    expect(await prisma.notaRecebida.findUnique({ where: { id: ids["105"] }, select: { situacao: true, contaPagarId: true, fornecedorId: true } }))
      .toEqual({ situacao: "VINCULADA", contaPagarId: "cp-livre", fornecedorId: "forn-b" });
    // A conta não muda
    expect(await prisma.contaPagar.findUnique({ where: { id: "cp-livre" }, select: { status: true, valorTotal: true } })).toMatchObject({ status: "PENDENTE" });
    // Ligada, some da lista das outras notas
    const outra = await chamar("fiscal/recebidas/[id]/contas", "GET", { params: { id: ids["103"] }, query: "?q=CP-902" });
    expect(outra.json.contas).toEqual([]);

    expect((await chamar("fiscal/recebidas/[id]/vincular", "DELETE", { params: { id: ids["101"] } })).status).toBe(409); // gerada, não vinculada
    logar(LANCA, "e2");
    expect((await chamar("fiscal/recebidas/[id]/vincular", "DELETE", { params: { id: ids["105"] } })).status).toBe(404);
    logar(LANCA);
    expect((await chamar("fiscal/recebidas/[id]/vincular", "DELETE", { params: { id: ids["105"] } })).status).toBe(200);
    expect(await prisma.notaRecebida.findUnique({ where: { id: ids["105"] }, select: { situacao: true, contaPagarId: true } })).toEqual({ situacao: "A_INFORMAR", contaPagarId: null });
    expect(await prisma.contaPagar.count({ where: { id: "cp-livre" } })).toBe(1);
  });

  it("a conta gerada foi excluída: a nota volta a A informar e pode gerar de novo", async () => {
    const n = await prisma.notaRecebida.findUnique({ where: { id: ids["104"] } });
    await prisma.contaPagar.delete({ where: { id: n.contaPagarId } });
    const d = await srv.carregarRecebidas("e1", { periodo: "todos" }, AGORA);
    expect(d.notas.find((x) => x.numero === "104")).toMatchObject({ situacao: "A_INFORMAR", conta: null });
    const r = await lancar.gerarConta("e1", ids["104"], "u-e1");
    expect(r.numero).toMatch(/^CP-/);
  });

  it("caçada FC-2 e FC-3: a conta CANCELADA (o Excluir do app só cancela) solta a nota, que aparece no filtro A informar e gera de novo", async () => {
    const n = await prisma.notaRecebida.findUnique({ where: { id: ids["104"] } });
    expect(n.contaPagarId).toBeTruthy();
    await prisma.contaPagar.update({ where: { id: n.contaPagarId }, data: { status: "CANCELADO" } });
    // a linha diz "A informar", o filtro A informar a traz e o Importada não; os números do topo contam igual
    const aInformar = await srv.carregarRecebidas("e1", { periodo: "todos", situacao: "A_INFORMAR" }, AGORA);
    expect(aInformar.notas.find((x) => x.numero === "104")).toMatchObject({ situacao: "A_INFORMAR", conta: { cancelada: true } });
    const importada = await srv.carregarRecebidas("e1", { periodo: "todos", situacao: "IMPORTADA" }, AGORA);
    expect(importada.notas.find((x) => x.numero === "104")).toBeUndefined();
    expect(aInformar.resumo.A_INFORMAR.q).toBe(aInformar.total);
    // gerar de novo: uma conta nova, a cancelada fica como estava
    const r = await lancar.gerarConta("e1", ids["104"], "u-e1");
    expect(r.contaId).not.toBe(n.contaPagarId);
    expect((await prisma.contaPagar.findUnique({ where: { id: n.contaPagarId } })).status).toBe("CANCELADO");
    expect((await prisma.notaRecebida.findUnique({ where: { id: ids["104"] } })).contaPagarId).toBe(r.contaId);
    // o mesmo vale para o Vincular: cancela a nova e liga a nota a outra conta aberta
    await prisma.contaPagar.update({ where: { id: r.contaId }, data: { status: "CANCELADO" } });
    const aberta = await prisma.contaPagar.findFirst({ where: { empresaId: "e1", status: { not: "CANCELADO" }, notasRecebidas: { none: {} } }, select: { id: true } });
    expect(aberta).toBeTruthy();
    expect((await lancar.vincularConta("e1", ids["104"], aberta!.id)).contaId).toBe(aberta.id);
  });
});
