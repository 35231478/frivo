/**
 * Frente F, item 2 — ESTOQUE POR VEÍCULO e a TRANSFERÊNCIA manual entre o almoxarifado e o veículo (PostgreSQL real).
 *
 * - Sem contagem aprovada o saldo do veículo não é conhecido (null), mas o produto aparece com o que entrou e saiu.
 * - Com contagem: base + transferido − usado em campo − devolvido. A volta acima do saldo conhecido é recusada (409).
 * - O saldo da empresa nunca muda. A transferência grava origem MANUAL; a volta, quantidade negativa.
 * - Estoque › Gerenciar para transferir, Estoque › Visualizar para ver; veículo de outra empresa: 400/404;
 *   configuração desligada: 409; produto inativo ou que não controla estoque: 400.
 *   PG_TESTE_URL=... npx vitest run tests/unit/estoque-veiculo-transferencia-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_est_veic_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const como = (permissoes: any, empresaId = "e1", role = "ADMIN") => { sessao.atual = { user: { id: "uA", name: "Ana", email: "uA@ficticio.test", empresaId, role, permissoes } }; };
const gestor = () => como(permissoesTotais());

async function transferir(veiculoId: string, corpo: Record<string, unknown>) {
  const { POST } = await import("@/app/api/estoque/veiculos/[veiculoId]/transferencias/route");
  const res: Response = await POST(new NextRequest("http://localhost/x", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }), { params: Promise.resolve({ veiculoId }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
async function verVeiculo(veiculoId: string) {
  const { GET } = await import("@/app/api/estoque/veiculos/[veiculoId]/route");
  const res: Response = await GET(new NextRequest("http://localhost/x"), { params: Promise.resolve({ veiculoId }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("Estoque por veículo e transferência manual (PostgreSQL real)", () => {
  let prisma: any;
  const item = (j: any, produtoId: string) => j.itens.find((i: any) => i.produtoId === produtoId);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Refrigeração Teste (fictícia)", cnpj: "45.723.174/0001-10", email: "e1@ficticio.test" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "11.222.333/0001-81", email: "e2@ficticio.test" },
    ] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1", controlarEstoqueVeiculo: true }, { empresaId: "e2", controlarEstoqueVeiculo: false }] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "uA@ficticio.test", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Bia", email: "uB@ficticio.test", senha: "x" },
    ] });
    await prisma.equipe.create({ data: { id: "eqA", empresaId: "e1", nome: "Equipe Norte" } });
    await prisma.veiculo.createMany({ data: [
      { id: "v1", empresaId: "e1", placa: "TST1A01", modelo: "Fiorino", equipeId: "eqA" },
      { id: "v2", empresaId: "e1", placa: "TST1A02", modelo: "Strada" },
      { id: "vInativo", empresaId: "e1", placa: "TST1A03", modelo: "Antigo", status: "INATIVO" },
      { id: "vE2", empresaId: "e2", placa: "TST9Z87", modelo: "Da outra" },
    ] });
    await prisma.produto.createMany({ data: [
      { id: "pGas", empresaId: "e1", codigo: 1, nome: "Gás R410A (fictício)", unidade: "kg", saldo: 20, controlaEstoque: true },
      { id: "pCap", empresaId: "e1", codigo: 2, nome: "Capacitor (fictício)", unidade: "un", saldo: 10, controlaEstoque: true },
      { id: "pInativo", empresaId: "e1", codigo: 3, nome: "Inativo (fictício)", unidade: "un", saldo: 1, controlaEstoque: true, ativo: false },
      { id: "pSemEstoque", empresaId: "e1", codigo: 4, nome: "Mão de obra (fictício)", unidade: "un", saldo: 0, controlaEstoque: false },
      { id: "pE2", empresaId: "e2", codigo: 1, nome: "Da outra (fictício)", unidade: "un", saldo: 5, controlaEstoque: true },
    ] });
    // Contagem aprovada do gás no v1 (base 5 kg, há uma hora)
    const umaHora = new Date(Date.now() - 3_600_000);
    await prisma.contagemEstoque.create({ data: {
      id: "ct1", empresaId: "e1", numero: 1, localTipo: "VEICULO", veiculoId: "v1", responsavelId: "uA", situacao: "APROVADA", aprovadaEm: umaHora,
      itens: { create: [{ id: "ci1", empresaId: "e1", produtoId: "pGas", situacao: "APROVADO", quantidade: 5, contadoEm: umaHora }] },
    } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Teste", cpfCnpj: "1" } });
    await prisma.ordemServico.create({ data: { id: "o1", empresaId: "e1", numero: "OS-1", clienteId: "c1", criadoPorId: "uA", descricao: "x" } });
    await prisma.atividadeOs.create({ data: { id: "a1", empresaId: "e1", ordemServicoId: "o1", titulo: "Visita" } });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  it("com contagem: +3 para o veículo, −2 usados em campo, a volta acima do saldo é recusada e a volta certa zera", async () => {
    gestor();
    const ida = await transferir("v1", { produtoId: "pGas", quantidade: "3", sentido: "PARA_VEICULO", observacao: "Para a semana" });
    expect(ida.status).toBe(201);
    expect(ida.json.saldoVeiculo).toBe(8);
    await prisma.atividadeMaterial.create({ data: { empresaId: "e1", ordemServicoId: "o1", atividadeId: "a1", produtoId: "pGas", descricao: "Gás", unidade: "kg", quantidade: 2, clientId: "x1", veiculoId: "v1" } });

    const v = await verVeiculo("v1");
    expect(v.status).toBe(200);
    expect(item(v.json, "pGas")).toMatchObject({ saldo: 6, entrou: 3, saiu: 2, saldoEmpresa: 20 });

    const demais = await transferir("v1", { produtoId: "pGas", quantidade: 7, sentido: "PARA_ALMOXARIFADO" });
    expect(demais.status).toBe(409);
    expect(demais.json.erro).toBe("O veículo tem 6 kg deste produto.");
    expect(await prisma.estoqueTransferencia.count({ where: { veiculoId: "v1" } })).toBe(1);

    const volta = await transferir("v1", { produtoId: "pGas", quantidade: 6, sentido: "PARA_ALMOXARIFADO" });
    expect(volta.status).toBe(201);
    expect(volta.json.saldoVeiculo).toBe(0);
    const gravadas = await prisma.estoqueTransferencia.findMany({ where: { veiculoId: "v1" }, orderBy: { criadoEm: "asc" } });
    expect(gravadas.map((t: any) => [Number(t.quantidade), t.origem, t.observacao, t.criadoPorId])).toEqual([[3, "MANUAL", "Para a semana", "uA"], [-6, "MANUAL", null, "uA"]]);
    // O saldo da empresa não mudou e nenhum movimento do razão foi gravado
    expect(Number((await prisma.produto.findUnique({ where: { id: "pGas" } })).saldo)).toBe(20);
    expect(await prisma.movimentacaoEstoque.count()).toBe(0);

    const depois = (await verVeiculo("v1")).json;
    expect(item(depois, "pGas")).toMatchObject({ saldo: 0, entrou: 3, saiu: 8 });
    expect(depois.transferencias.map((t: any) => [t.sentido, t.quantidade, t.origem])).toEqual([["PARA_ALMOXARIFADO", 6, "MANUAL"], ["PARA_VEICULO", 3, "MANUAL"]]);
  });

  it("sem contagem: o saldo fica desconhecido, a volta é aceita e o Carregado do app aparece como APP", async () => {
    gestor();
    expect((await transferir("v2", { produtoId: "pCap", quantidade: 4, sentido: "PARA_VEICULO" })).json.saldoVeiculo).toBeNull();
    expect((await transferir("v2", { produtoId: "pCap", quantidade: 1, sentido: "PARA_ALMOXARIFADO" })).status).toBe(201);
    await prisma.estoqueTransferencia.create({ data: { empresaId: "e1", veiculoId: "v2", produtoId: "pCap", quantidade: 2, ordemServicoId: "o1", criadoPorId: "uA" } });
    const v = (await verVeiculo("v2")).json;
    expect(v.veiculo).toMatchObject({ rotulo: "TST1A02 · Strada", equipe: null });
    expect(item(v, "pCap")).toMatchObject({ saldo: null, registrado: 5, contadoEm: null, entrou: 6, saiu: 1, saldoEmpresa: 10 });
    // O registrado aparece em todas as telas: a soma dos locais fecha com o disponível e a lista filtrada pelo veículo acha o produto
    const { saldosPorLocal } = await import("@/lib/estoque/locais-server");
    const { quantidadeRegistrada } = await import("@/lib/estoque/locais");
    const locais = (await saldosPorLocal("e1", ["pCap"])).get("pCap")!;
    expect(locais.find((l) => l.localId === "v2")).toEqual({ localId: "v2", quantidade: null, registrado: 5 });
    expect(locais.reduce((t, l) => t + quantidadeRegistrada(l), 0)).toBe(10);
    const { listarEstoque } = await import("@/lib/estoque/servidor");
    const lista = await listarEstoque("e1", { local: "v2" });
    expect(lista.itens.map((i) => [i.id, i.saldo])).toEqual([["pCap", 5]]);
    expect(lista.totais.disponivel).toBe(5);
    expect(v.transferencias[0]).toMatchObject({ origem: "APP", sentido: "PARA_VEICULO", quantidade: 2 });
  });

  it("recusas: produto inativo ou sem estoque, quantidade zero, veículo de outra empresa e veículo inativo", async () => {
    gestor();
    expect((await transferir("v1", { produtoId: "pInativo", quantidade: 1, sentido: "PARA_VEICULO" }))).toMatchObject({ status: 400, json: { erro: "Este produto está inativo." } });
    expect((await transferir("v1", { produtoId: "pSemEstoque", quantidade: 1, sentido: "PARA_VEICULO" }))).toMatchObject({ status: 400, json: { erro: "Este produto não controla estoque." } });
    expect((await transferir("v1", { produtoId: "pGas", quantidade: 0, sentido: "PARA_VEICULO" })).status).toBe(400);
    expect((await transferir("v1", { produtoId: "pE2", quantidade: 1, sentido: "PARA_VEICULO" }))).toMatchObject({ status: 400, json: { erro: "Produto inválido. Escolha outro." } });
    expect((await transferir("vE2", { produtoId: "pGas", quantidade: 1, sentido: "PARA_VEICULO" }))).toMatchObject({ status: 400, json: { erro: "Veículo inválido. Escolha outro." } });
    expect((await transferir("vInativo", { produtoId: "pGas", quantidade: 1, sentido: "PARA_VEICULO" }))).toMatchObject({ status: 400, json: { erro: "Este veículo está inativo." } });
    expect((await transferir("v1", { produtoId: "pGas", quantidade: 1, sentido: "OUTRO" })).status).toBe(400);
    expect((await verVeiculo("vE2")).status).toBe(404);
    expect(await prisma.estoqueTransferencia.count({ where: { produtoId: { in: ["pInativo", "pSemEstoque", "pE2"] } } })).toBe(0);
  });

  it("permissões e configuração: quem só vê não transfere; outra empresa com a configuração desligada leva 409", async () => {
    como(PRESETS.TECNICO, "e1", "TECNICO");
    expect((await transferir("v1", { produtoId: "pGas", quantidade: 1, sentido: "PARA_VEICULO" })).status).toBe(403);
    como(PRESETS.FINANCEIRO, "e1", "FINANCEIRO");
    const podeVer = (await import("@/lib/permissoes")).pode(PRESETS.FINANCEIRO, "estoque", "visualizar", "FINANCEIRO");
    expect((await verVeiculo("v1")).status).toBe(podeVer ? 200 : 403);
    expect((await transferir("v1", { produtoId: "pGas", quantidade: 1, sentido: "PARA_VEICULO" })).status).toBe(403);
    sessao.atual = { user: { id: "uB", name: "Bia", email: "uB@ficticio.test", empresaId: "e2", role: "ADMIN", permissoes: permissoesTotais() } };
    expect((await transferir("vE2", { produtoId: "pE2", quantidade: 1, sentido: "PARA_VEICULO" }))).toMatchObject({ status: 409 });
    expect(await prisma.estoqueTransferencia.count({ where: { empresaId: "e2" } })).toBe(0);
  });

  it("a lista dos veículos: produtos, sem contagem, equipe; o inativo sem movimento fica de fora", async () => {
    const { veiculosComEstoque } = await import("@/lib/estoque/veiculos-server");
    const lista = await veiculosComEstoque("e1");
    expect(lista.map((v) => v.id)).toEqual(["v1", "v2"]);
    expect(lista[0]).toMatchObject({ rotulo: "TST1A01 · Fiorino", equipe: "Equipe Norte", produtos: 1, semContagem: 0 });
    expect(lista[0].ultimaContagem).not.toBeNull();
    expect(lista[1]).toMatchObject({ produtos: 1, semContagem: 1, ultimaContagem: null });
    expect(lista[1].ultimoMovimento).not.toBeNull();
    expect((await veiculosComEstoque("e2")).map((v) => v.id)).toEqual(["vE2"]);
  });

  it("o saldo do app (lib/estoque/veiculo) já conta a volta manual", async () => {
    const { saldosDoVeiculo } = await import("@/lib/estoque/veiculo");
    expect((await saldosDoVeiculo("e1", "v1", ["pGas"])).get("pGas")).toBe(0);
  });
});
