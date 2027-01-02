/**
 * Modelos de orçamento num PostgreSQL real, pelas rotas de verdade. Dados fictícios.
 *   PG_TESTE_URL="postgresql://..." npx vitest run tests/unit/orcamento-modelos-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_orc_modelos_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const SQL = "prisma/sql/2027-08-03_modelos_de_orcamento.sql";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (empresaId = "e1", permissoes: Permissoes = permissoesTotais(), role = "ADMIN") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "u1" : "u2", name: "Ana", email: "a@x.com", empresaId, role, permissoes, tecnicoId: null } };
};
vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("modelos de orçamento (PostgreSQL real)", () => {
  let prisma: any, original: any, modeloId = "";
  const pedir = (url: string, metodo = "GET", corpo?: unknown) => new NextRequest(`http://localhost${url}`, { method: metodo, ...(corpo !== undefined && { body: JSON.stringify(corpo) }) });
  const ler = async (r: Response) => ({ status: r.status, json: await r.json().catch(() => null) as any });
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
  const criarOrcamento = async (corpo: unknown) => { const { POST } = await import("@/app/api/orcamentos/route"); return ler(await POST(pedir("/api/orcamentos", "POST", corpo))); };
  const salvar = async (corpo: unknown) => { const { POST } = await import("@/app/api/orcamentos/modelos/route"); return ler(await POST(pedir("/x", "POST", corpo))); };
  const listar = async () => { const { GET } = await import("@/app/api/orcamentos/modelos/route"); return ler(await GET()); };
  const um = async (metodo: "GET" | "PATCH" | "DELETE", id: string, corpo?: unknown) => { const m = await import("@/app/api/orcamentos/modelos/[id]/route"); return ler(await m[metodo](pedir("/x", metodo, corpo), ctx(id))); };
  const usar = async (id: string, clienteId = "") => { const { GET } = await import("@/app/api/orcamentos/modelos/[id]/usar/route"); return ler(await GET(pedir(`/x?clienteId=${clienteId}`), ctx(id))); };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    // A tabela do PR é a do SQL aditivo, rodado duas vezes, e não a do db push
    await prisma.$executeRawUnsafe(`DROP TABLE "orcamento_modelos"`);
    const comandos = readFileSync(path.join(RAIZ, SQL), "utf8").split("\n").filter((l) => !l.startsWith("--")).join("\n").split(";").map((c) => c.trim()).filter((c) => c && c !== "BEGIN" && c !== "COMMIT");
    for (let vez = 0; vez < 2; vez++) for (const c of comandos) await prisma.$executeRawUnsafe(c);
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictício", cnpj: "12345678000190", email: "e1@x.com" }, { id: "e2", nome: "Frio Fictício", cnpj: "98765432000110", email: "e2@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [{ id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" }, { id: "u2", empresaId: "e2", nome: "Bia", email: "b@x.com", senha: "x" }] });
    await prisma.cliente.createMany({ data: [{ id: "cA", empresaId: "e1", nome: "Cliente A" }, { id: "cB", empresaId: "e1", nome: "Cliente B" }] });
    await prisma.produto.createMany({ data: [
      { id: "tubo", empresaId: "e1", codigo: 1, nome: "Tubo de cobre", valorPadrao: 40 }, { id: "fita", empresaId: "e1", codigo: 2, nome: "Fita", valorPadrao: 5 },
      { id: "split", empresaId: "e1", codigo: 3, nome: "Split 12.000", valorPadrao: 2000 }, { id: "some", empresaId: "e1", codigo: 4, nome: "Suporte", valorPadrao: 90 },
    ] });
    await prisma.servico.create({ data: { id: "inst", empresaId: "e1", codigo: "INST", nome: "Instalação", valorPadrao: 800, materiais: { create: [{ produtoId: "tubo", quantidade: 3, ordem: 0 }] } } });
    logar();
    const material = (x: object) => ({ unidade: "un", comportamento: "INCLUSO_NO_SERVICO", custoUnit: null, ...x });
    const r = await criarOrcamento({
      clienteId: "cA", nome: "Instalação padrão", prazoExecucao: "5 dias úteis", garantiaServico: "90 dias", garantiaPecas: "1 ano", naoIncluso: "Obra civil", normas: ["NBR_16401"],
      descontoServicos: 50, tipoDescontoServicos: "VALOR",
      servicos: [{ catalogoId: "inst", descricao: "Instalação de split", quantidade: 2, valorUnitario: 800, observacao: "Térreo", pavimento: "Térreo", ambiente: "Recepção", materiais: [
        material({ produtoId: "tubo", descricao: "Tubo de cobre", quantidade: 8, quantidadePadrao: 6, quantidadePorUnidade: 3, valorVendaUnit: 40, origem: "SOLTO" }),
        material({ produtoId: "fita", descricao: "Fita", quantidade: 4, quantidadePadrao: 0, valorVendaUnit: 5, origem: "AVULSO" }),
      ] }],
      produtos: [{ catalogoId: "split", descricao: "Split 12.000", quantidade: 2, valorUnitario: 1900 }, { catalogoId: "some", descricao: "Suporte", quantidade: 2, valorUnitario: 90 }, { descricao: "Frete especial", quantidade: 1, valorUnitario: 150 }],
    });
    expect(r, JSON.stringify(r.json)).toMatchObject({ status: 201 });
    original = await prisma.orcamento.findFirstOrThrow({ where: { clienteId: "cA" }, include: { servicos: true, produtos: true } });
  }, 120_000);
  afterAll(async () => { await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await prisma?.$disconnect(); });

  it("salvar como modelo guarda itens e condições, sem preço, desconto, cliente nem custo, e não muda o orçamento", async () => {
    const r = await salvar({ orcamentoId: original.id, nome: "  Instalação de split " });
    expect(r).toMatchObject({ status: 201, json: { nome: "Instalação de split" } });
    modeloId = r.json.id;
    const m = await prisma.orcamentoModelo.findUniqueOrThrow({ where: { id: modeloId } });
    expect(m.conteudo).toMatchObject({ prazoExecucao: "5 dias úteis", garantiaServico: "90 dias", garantiaPecas: "1 ano", naoIncluso: "Obra civil", normas: ["NBR_16401"] });
    expect(m.conteudo.itens.map((i: any) => i.descricao)).toEqual(["Instalação de split", "Split 12.000", "Suporte", "Frete especial"]);
    expect(m.conteudo.itens[0].materiais).toEqual([{ produtoId: "tubo", descricao: "Tubo de cobre", quantidade: 8, avulso: false }, { produtoId: "fita", descricao: "Fita", quantidade: 4, avulso: true }]);
    expect(JSON.stringify(m.conteudo)).not.toMatch(/valor|custo|desconto|preco|"cA"/i);
    expect(await prisma.orcamento.findFirstOrThrow({ where: { id: original.id }, include: { servicos: true, produtos: true } })).toEqual(original);
    expect((await listar()).json).toMatchObject([{ id: modeloId, nome: "Instalação de split", itens: 4 }]);
    expect((await salvar({ orcamentoId: original.id, nome: "Instalação de split" })).status).toBe(409);
    expect((await salvar({ orcamentoId: original.id, nome: " " })).status).toBe(400);
  });

  it("usar traz os preços de hoje; item livre ou inativo volta sem preço", async () => {
    await prisma.servico.update({ where: { id: "inst" }, data: { valorPadrao: 900 } });
    await prisma.produto.update({ where: { id: "split" }, data: { valorPadrao: 2200 } });
    await prisma.produto.update({ where: { id: "tubo" }, data: { valorPadrao: 50 } });
    await prisma.produto.update({ where: { id: "some" }, data: { ativo: false } });
    const { status, json: m } = await usar(modeloId, "cB");
    expect(status).toBe(200);
    expect(m.servicos).toMatchObject([{ catalogoId: "inst", quantidade: 2, valorUnitario: 900, pavimento: "Térreo", ambiente: "Recepção", observacao: "Térreo", materiais: [
      { produtoId: "tubo", quantidade: 8, quantidadePadrao: 6, valorVendaUnit: 50 }, { produtoId: "fita", quantidade: 4, quantidadePadrao: 0, valorVendaUnit: 5 }] }]);
    expect(m.produtos.map((p: any) => [p.catalogoId, p.valorUnitario])).toEqual([["split", 2200], [null, 0], [null, 0]]);
  });

  it("o orçamento feito pelo modelo soma igual ao digitado à mão com os mesmos preços", async () => {
    const { json: m } = await usar(modeloId, "cB");
    const preco = (l: any, i: number) => ({ ...l, valorUnitario: l.valorUnitario || 100 + i });
    const produtos = m.produtos.map(preco);
    const doModelo = await criarOrcamento({ clienteId: "cB", nome: "Do modelo", prazoExecucao: m.prazoExecucao, servicos: m.servicos, produtos });
    const aMao = await criarOrcamento({ clienteId: "cB", nome: "À mão", servicos: [{ catalogoId: "inst", descricao: "Instalação de split", quantidade: 2, valorUnitario: 900, materiais: m.servicos[0].materiais }],
      produtos: [{ catalogoId: "split", descricao: "Split", quantidade: 2, valorUnitario: 2200 }, { descricao: "Suporte", quantidade: 2, valorUnitario: 101 }, { descricao: "Frete", quantidade: 1, valorUnitario: 102 }] });
    expect([doModelo.status, aMao.status]).toEqual([201, 201]);
    const [a, b] = await Promise.all(["Do modelo", "À mão"].map((nome) => prisma.orcamento.findFirstOrThrow({ where: { nome } })));
    for (const k of ["totalServicos", "totalProdutos", "totalGeral", "descontoServicos", "issAliquota"]) expect(Number(a[k]), k).toBe(Number(b[k]));
    // 2 × 900, mais 2 tubos e 4 fitas além do padrão, mais os produtos
    expect(Number(a.totalGeral)).toBe(1800 + 2 * 50 + 4 * 5 + 4400 + 202 + 102);
  });

  it("editar e renomear gravam só o que o modelo guarda; excluir não toca nos orçamentos", async () => {
    const { json: m } = await um("GET", modeloId);
    const itens = [{ ...m.conteudo.itens[0], quantidade: 3, valorUnitario: 999, custoUnit: 1 }];
    expect((await um("PATCH", modeloId, { conteudo: { ...m.conteudo, itens, desconto: 10 } })).status).toBe(200);
    expect((await um("PATCH", modeloId, { nome: "Split parede" })).status).toBe(200);
    const d = await prisma.orcamentoModelo.findUniqueOrThrow({ where: { id: modeloId } });
    expect(d).toMatchObject({ nome: "Split parede", conteudo: { itens: [{ quantidade: 3 }] } });
    expect(JSON.stringify(d.conteudo)).not.toMatch(/valorUnitario|custo|desconto/);
    expect((await um("PATCH", modeloId, { conteudo: { ...m.conteudo, itens: [] } })).status).toBe(400);
    const antes = await prisma.orcamento.count();
    expect((await um("DELETE", modeloId)).status).toBe(200);
    expect((await um("DELETE", modeloId)).status).toBe(404);
    expect(await prisma.orcamento.count()).toBe(antes);
  });

  it("isola por empresa e respeita a permissão", async () => {
    const { json } = await salvar({ orcamentoId: original.id, nome: "Da e1" });
    logar("e2");
    expect((await listar()).json).toEqual([]);
    expect((await salvar({ orcamentoId: original.id, nome: "Roubado" })).status).toBe(404);
    for (const r of [await um("GET", json.id), await um("PATCH", json.id, { nome: "X" }), await um("DELETE", json.id), await usar(json.id)]) expect(r.status).toBe(404);
    expect((await prisma.orcamentoModelo.findUniqueOrThrow({ where: { id: json.id } })).nome).toBe("Da e1");
    logar("e1", montarPermissoes({ orcamentos: ["visualizar"] }), "OPERADOR");
    for (const r of [await listar(), await salvar({ orcamentoId: original.id, nome: "Y" }), await um("DELETE", json.id), await usar(json.id)]) expect(r.status).toBe(403);
  });
});
