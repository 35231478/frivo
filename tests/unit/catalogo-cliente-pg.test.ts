/**
 * ANOTAÇÕES 03/12 (Orçamento e tabelas de preço) — "Disponível para" com o Prisma real num PostgreSQL real (schema
 * descartável via `prisma db push`) e as rotas de verdade. Prova:
 *  - cadastro: "Disponível para" grava a tabela da empresa; tabela de OUTRA empresa → 400 (multiempresa); vazio =
 *    todos os clientes; a lista filtra por ele (?disponivel=); a visualização traz o nome da tabela; sem permissão → 403;
 *  - orçamento NOVO: item exclusivo da tabela de outro cliente → 400; o da tabela do próprio cliente e o geral passam;
 *    cliente SEM tabela não usa item exclusivo;
 *  - orçamento EDITADO: o item que já estava gravado continua aceito (orçamento antigo não trava); item NOVO de outra
 *    tabela → 400;
 *  - OS: o catálogo da OS e a linha nova recusam o item de outra tabela; material avulso do orçamento também;
 *  - nada da empresa 2 vaza para a 1. Dados fictícios.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/catalogo-cliente-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { MSG_ITEM_DE_OUTRA_TABELA } from "@/lib/precos/catalogo-cliente";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_catalogo_cliente_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1", role = "ADMIN") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "u1" : "u2", name: "Ana", email: "a@x.com", empresaId, role, permissoes, tecnicoId: null } };
};
vi.setConfig({ testTimeout: 60_000 });

async function chamar(carregar: () => Promise<any>, metodo: string, params: Record<string, string>, corpo?: unknown, url = "http://localhost/api/x") {
  const mod = await carregar();
  const req = new NextRequest(url, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const cadastro = (entidade: string) => (metodo: string, corpo?: unknown, id?: string, qs = "") => id
  ? chamar(() => import("@/app/api/cadastros/[entidade]/[id]/route"), metodo, { entidade, id }, corpo)
  : chamar(() => import("@/app/api/cadastros/[entidade]/route"), metodo, { entidade }, corpo, `http://localhost/api/cadastros/${entidade}${qs}`);
const servicos = cadastro("servicos");
const produtos = cadastro("produtos");
const novoOrcamento = (corpo: unknown) => chamar(() => import("@/app/api/orcamentos/route"), "POST", {}, corpo, "http://localhost/api/orcamentos");
const editarOrcamento = (id: string, corpo: unknown) => chamar(() => import("@/app/api/orcamentos/[id]/route"), "PUT", { id }, corpo);
const catalogoOs = (osId: string, qs: string) => chamar(() => import("@/app/api/ordens/[id]/orcamento/catalogo/route"), "GET", { id: osId }, undefined, `http://localhost/api/ordens/${osId}/orcamento/catalogo?${qs}`);
const linhaOs = (osId: string, corpo: unknown) => chamar(() => import("@/app/api/ordens/[id]/orcamento/route"), "POST", { id: osId }, corpo);
const avulso = (qs: string) => chamar(() => import("@/app/api/orcamentos/materiais-padrao/route"), "GET", {}, undefined, `http://localhost/api/orcamentos/materiais-padrao?${qs}`);

const item = (catalogoId: string, descricao: string) => ({ catalogoId, descricao, quantidade: 1, valorUnitario: 100 });

describe.skipIf(!URL_PG)("Disponível para: item exclusivo da tabela de preço (PostgreSQL real)", () => {
  let prisma: any;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all([
      import("@/app/api/cadastros/[entidade]/route"), import("@/app/api/cadastros/[entidade]/[id]/route"),
      import("@/app/api/orcamentos/route"), import("@/app/api/orcamentos/[id]/route"), import("@/app/api/orcamentos/materiais-padrao/route"),
      import("@/app/api/ordens/[id]/orcamento/catalogo/route"), import("@/app/api/ordens/[id]/orcamento/route"),
    ]);
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictício", cnpj: "12345678000190", email: "e1@x.com" },
      { id: "e2", nome: "Frio Fictício", cnpj: "98765432000110", email: "e2@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" },
      { id: "u2", empresaId: "e2", nome: "Bia", email: "b@x.com", senha: "x" },
    ] });
    await prisma.tabelaPreco.createMany({ data: [
      { id: "tA", empresaId: "e1", nome: "Preços Cliente A", tipo: "CONTRATO" },
      { id: "tB", empresaId: "e1", nome: "Preços Cliente B", tipo: "CONTRATO" },
      { id: "tE2", empresaId: "e2", nome: "Tabela da outra empresa", tipo: "CONTRATO" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "cA", empresaId: "e1", nome: "Cliente A (fictício)", cpfCnpj: "11111111000111", tabelaPrecoId: "tA" },
      { id: "cB", empresaId: "e1", nome: "Cliente B (fictício)", cpfCnpj: "22222222000122", tabelaPrecoId: "tB" },
      { id: "cN", empresaId: "e1", nome: "Cliente sem tabela (fictício)", cpfCnpj: "33333333000133" },
    ] });
    await prisma.servico.createMany({ data: [
      { id: "sGeral", empresaId: "e1", codigo: "LIMP01", nome: "Limpeza", valorPadrao: 150 },
      { id: "sA", empresaId: "e1", codigo: "PREV-A", nome: "Preventiva contrato A", valorPadrao: 90, tabelaExclusivaId: "tA" },
      { id: "sB", empresaId: "e1", codigo: "PREV-B", nome: "Preventiva contrato B", valorPadrao: 80, tabelaExclusivaId: "tB" },
    ] });
    await prisma.produto.createMany({ data: [
      { id: "pGeral", empresaId: "e1", codigo: 1, nome: "Fita isolante", valorPadrao: 5 },
      { id: "pA", empresaId: "e1", codigo: 2, nome: "Capacitor contrato A", valorPadrao: 30, tabelaExclusivaId: "tA" },
    ] });
    await prisma.tabelaPrecoItem.create({ data: { tabelaId: "tA", servicoId: "sGeral", valorFinal: 120 } });
    logar();
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("cadastro: grava, filtra e mostra o 'Disponível para'; tabela de outra empresa → 400; vazio = todos; sem permissão → 403", async () => {
    const r = await servicos("POST", { nome: "Corretiva contrato A", tabelaExclusivaId: "tA" });
    expect(r.status).toBe(201);
    expect(r.json.tabelaExclusivaId).toBe("tA");
    const outra = await servicos("POST", { nome: "Invasor", tabelaExclusivaId: "tE2" });
    expect(outra.status).toBe(400);
    expect(outra.json.campos?.tabelaExclusivaId).toMatch(/Tabela de preço/);
    expect(await prisma.servico.count({ where: { nome: "Invasor" } })).toBe(0);
    const p = await produtos("POST", { nome: "Filtro contrato A", tabelaExclusivaId: "tA" });
    expect(p.status).toBe(201);
    expect((await produtos("PATCH", { tabelaExclusivaId: "tE2" }, p.json.id)).status).toBe(400);
    expect((await produtos("PATCH", { tabelaExclusivaId: "" }, p.json.id)).status).toBe(200);
    expect((await prisma.produto.findUnique({ where: { id: p.json.id } })).tabelaExclusivaId).toBeNull();
    // Lista filtrada (?disponivel=) e "Todos os clientes" (?disponivel=sem); a relação vem com o nome da tabela
    const soA = await servicos("GET", undefined, undefined, "?pagina=1&por=50&disponivel=tA");
    expect(soA.json.itens.map((s: any) => s.nome).sort()).toEqual(["Corretiva contrato A", "Preventiva contrato A"]);
    expect(soA.json.itens[0].tabelaExclusiva.nome).toBe("Preços Cliente A");
    const todos = await servicos("GET", undefined, undefined, "?pagina=1&por=50&disponivel=sem");
    expect(todos.json.itens.map((s: any) => s.nome)).toEqual(["Limpeza"]);
    // RBAC: sem Configurações, não cria
    logar({} as Permissoes, "e1", "OPERADOR");
    expect((await servicos("POST", { nome: "Sem permissão", tabelaExclusivaId: "tA" })).status).toBe(403);
    // Multiempresa: a outra empresa não usa a tabela da e1
    logar(permissoesTotais(), "e2");
    expect((await servicos("POST", { nome: "Da e2", tabelaExclusivaId: "tA" })).status).toBe(400);
    logar();
  });

  it("orçamento novo: exclusivo de outra tabela → 400; o da tabela do cliente e o geral passam; cliente sem tabela só o geral", async () => {
    const semTabela = await novoOrcamento({ clienteId: "cN", servicos: [item("sA", "Preventiva contrato A")] });
    expect(semTabela.status).toBe(400);
    expect(semTabela.json.erro).toBe(MSG_ITEM_DE_OUTRA_TABELA);
    const produtoDeOutra = await novoOrcamento({ clienteId: "cN", servicos: [item("sGeral", "Limpeza")], produtos: [item("pA", "Capacitor contrato A")] });
    expect(produtoDeOutra.status).toBe(400);
    expect((await novoOrcamento({ clienteId: "cB", servicos: [item("sA", "Preventiva contrato A")] })).status).toBe(400);
    expect(await prisma.orcamento.count()).toBe(0);
    const doCliente = await novoOrcamento({ clienteId: "cA", servicos: [item("sA", "Preventiva contrato A"), item("sGeral", "Limpeza")], produtos: [item("pA", "Capacitor contrato A")], motivoPrecoTabela: "teste com motivo" });
    expect(doCliente.status).toBe(201);
    expect((await novoOrcamento({ clienteId: "cN", servicos: [item("sGeral", "Limpeza")], produtos: [item("pGeral", "Fita isolante")] })).status).toBe(201);
  });

  it("orçamento editado: o item que já estava continua aceito; item NOVO de outra tabela → 400", async () => {
    // Orçamento antigo (de antes da marcação): cliente sem tabela com o serviço que hoje é exclusivo da tabela A
    const antigo = await prisma.orcamento.create({ data: { id: "oAntigo", empresaId: "e1", clienteId: "cN", codigo: "ORC-ANTIGO", nome: "Orçamento antigo", criadoPorId: "u1", status: "RASCUNHO", tokenPublico: "tok-antigo" } });
    await prisma.orcamentoServico.create({ data: { orcamentoId: antigo.id, servicoId: "sA", descricao: "Preventiva contrato A", quantidade: 1, valorUnitario: 90, valorTotal: 90, ordem: 0 } });
    const mesmo = await editarOrcamento(antigo.id, { clienteId: "cN", servicos: [item("sA", "Preventiva contrato A")] });
    expect(mesmo.status).toBe(200);
    const novo = await editarOrcamento(antigo.id, { clienteId: "cN", servicos: [item("sA", "Preventiva contrato A"), item("sB", "Preventiva contrato B")] });
    expect(novo.status).toBe(400);
    expect(novo.json.erro).toBe(MSG_ITEM_DE_OUTRA_TABELA);
    expect(await prisma.orcamentoServico.count({ where: { orcamentoId: antigo.id } })).toBe(1);
  });

  it("OS e material avulso: o catálogo da OS, a linha nova e o avulso recusam o item de outra tabela", async () => {
    await prisma.ordemServico.create({ data: { id: "osN", empresaId: "e1", numero: "OS-1", clienteId: "cN", criadoPorId: "u1", descricao: "Visita" } });
    const recusa = await catalogoOs("osN", "servicoId=sA");
    expect(recusa.status).toBe(400);
    expect(recusa.json.erro).toBe(MSG_ITEM_DE_OUTRA_TABELA);
    expect((await catalogoOs("osN", "servicoId=sGeral")).status).toBe(200);
    expect((await catalogoOs("osN", "produtoId=pA")).status).toBe(400);
    const linha = await linhaOs("osN", { tipo: "SERVICO", servicoId: "sA", descricao: "Preventiva contrato A", quantidade: 1, valorUnitario: 90 });
    expect(linha.status).toBe(400);
    expect(await prisma.osItemOrcamento.count({ where: { ordemServicoId: "osN" } })).toBe(0);
    expect((await avulso("produtoId=pA&clienteId=cN")).status).toBe(400);
    expect((await avulso("produtoId=pA&clienteId=cA")).status).toBe(200);
    expect((await avulso("produtoId=pGeral&clienteId=cN")).status).toBe(200);
  });
});
