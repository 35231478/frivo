/**
 * Pavimento e ambiente com o Prisma e as rotas de verdade, num PostgreSQL descartável: criar grava o grupo e a posição,
 * o formulário e a cópia trazem de volta, a versão guardada leva o grupo, e o Gerar OS leva para a OS. Dados fictícios.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/orcamento-pavimentos-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_orc_pavimentos_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "u1", name: "Ana", email: "a@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } })) }));
vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Pavimentos do orçamento (PostgreSQL real)", () => {
  let prisma: any, id: string;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictício", cnpj: "12345678000190", email: "e1@x.com" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" } });
    await prisma.cliente.create({ data: { id: "cA", empresaId: "e1", nome: "Cliente A (fictício)", cpfCnpj: "11111111000111" } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Téo Fictício", cpf: "11122233344", telefone: "11999990000" } });
    const { POST } = await import("@/app/api/orcamentos/route");
    const l = (descricao: string, valorUnitario: number, ordem: number, pavimento: string, ambiente: string | null = null) => ({ descricao, quantidade: 1, valorUnitario, ordem, pavimento, ambiente });
    const res = await POST(new NextRequest("http://localhost/api/orcamentos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
      clienteId: "cA", nome: "Climatização do prédio",
      servicos: [l("Instalação cobertura", 400, 2, "Cobertura"), l("Instalação térreo", 600, 1, "Térreo", "Loja 1")],
      produtos: [l("Split térreo", 1200, 0, "Térreo", "Loja 1")],
    }) }));
    expect(res.status).toBe(201);
    id = (await res.json()).id;
  }, 180_000);
  afterAll(async () => { await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await prisma?.$disconnect(); });

  it("grava grupo e posição, e o formulário e a cópia trazem de volta", async () => {
    const { orcamentoParaOFormulario } = await import("@/lib/orcamentos/inicial-server");
    const { copiaDoOrcamento } = await import("@/lib/orcamentos/copia");
    const { inicial } = (await orcamentoParaOFormulario("e1", id, { verCusto: true }))!;
    const ver = (o: any) => [...o.servicos, ...o.produtos].map((x: any) => [x.descricao, x.pavimento, x.ambiente, x.ordem]);
    const esperado = [["Instalação térreo", "Térreo", "Loja 1", 1], ["Instalação cobertura", "Cobertura", null, 2], ["Split térreo", "Térreo", "Loja 1", 0]];
    expect(ver(inicial)).toEqual(esperado);
    expect(ver(copiaDoOrcamento(inicial as any, { responsaveisTecnicos: [] }))).toEqual(esperado);
  });

  it("a versão guardada leva o grupo; o orçamento sem pavimento guarda o retrato de sempre", async () => {
    const { retratoDe } = await import("@/lib/ia/orcamento/ajuste-server");
    const lido = await prisma.orcamento.findUnique({ where: { id }, include: { servicos: { orderBy: { ordem: "asc" }, include: { materiais: true } }, produtos: true, despesas: true } });
    expect(retratoDe(lido).produtos[0]).toMatchObject({ pavimento: "Térreo", ambiente: "Loja 1", ordem: 0 });
    const sem = { ...lido, servicos: lido.servicos.map((s: any) => ({ ...s, pavimento: null })), produtos: lido.produtos.map((p: any) => ({ ...p, pavimento: null })) };
    expect(Object.keys(retratoDe(sem).produtos[0])).not.toContain("pavimento");
  });

  it("o desconto por pavimento é gravado com a soma certa, volta para o formulário e a versão, e acompanha a troca de uma linha", async () => {
    const [{ POST }, { orcamentoParaOFormulario }, { editarLinhaDoOrcamento }, { retratoDe }] = await Promise.all([
      import("@/app/api/orcamentos/route"), import("@/lib/orcamentos/inicial-server"), import("@/lib/orcamentos/editar-linha-server"), import("@/lib/ia/orcamento/ajuste-server")]);
    const descontosPavimento = { pavimentos: [{ pavimento: "Térreo", valor: 10, tipo: "PERCENTUAL" }], geral: { valor: 0, tipo: "VALOR" } };
    const l = (descricao: string, valorUnitario: number, ordem: number, pavimento: string) => ({ descricao, quantidade: 1, valorUnitario, ordem, pavimento });
    const res = await POST(new NextRequest("http://localhost/api/orcamentos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
      clienteId: "cA", nome: "Com desconto", descontosPavimento, servicos: [l("Instalação térreo", 600, 1, "Térreo"), l("Instalação cobertura", 400, 2, "Cobertura")], produtos: [l("Split térreo", 1200, 0, "Térreo")],
    }) }));
    expect(res.status).toBe(201);
    const novo = (await res.json()).id;
    const ler = () => prisma.orcamento.findUnique({ where: { id: novo }, include: { servicos: { orderBy: { ordem: "asc" }, include: { materiais: true } }, produtos: true, despesas: true } });
    let o = await ler();
    expect([o.totalGeral, o.desconto, o.descontoServicos, o.descontoProdutos].map(Number)).toEqual([2020, 180, 60, 120]);
    expect((await orcamentoParaOFormulario("e1", novo, { verCusto: true }))!.inicial.descontosPavimento).toEqual(descontosPavimento);
    expect(retratoDe(o).descontosPavimento).toEqual(descontosPavimento);
    // 600 vira 1.000: o desconto de 10% do Térreo passa de 180 para 220
    const r: any = await editarLinhaDoOrcamento("e1", novo, o.servicos[0].id, { valorUnitario: 1000 }, { id: "u1", role: "ADMIN", permissoes: permissoesTotais() });
    expect(r).toMatchObject({ ok: true, totalGeral: 2380 });
    o = await ler();
    expect([o.desconto, o.descontoServicos, o.descontoProdutos].map(Number)).toEqual([220, 100, 120]);
    expect(o.descontosPavimento).toEqual(descontosPavimento);
  });

  it("Gerar OS leva os itens no pavimento deles, na mesma ordem", async () => {
    await prisma.orcamento.update({ where: { id }, data: { status: "APROVADO" } });
    const [{ gerarOsDoOrcamento }, { prepararExecucao }] = await Promise.all([import("@/lib/orcamentos/gerar-os-server"), import("@/lib/os/abertura")]);
    const prep = await prepararExecucao("e1", { tecnicoIds: ["t1"], responsavelId: "t1" });
    if ("erro" in prep) throw new Error(prep.erro);
    const r: any = await gerarOsDoOrcamento({ empresaId: "e1", usuarioId: "u1", orcamentoId: id, execucao: prep.execucao });
    expect(r.tipo).toBe("criada");
    const itens = await prisma.osItemOrcamento.findMany({ where: { ordemServicoId: r.os.id }, orderBy: { ordem: "asc" } });
    expect(itens.map((i: any) => [i.descricao, i.pavimento, i.ambiente])).toEqual([["Split térreo", "Térreo", "Loja 1"], ["Instalação térreo", "Térreo", "Loja 1"], ["Instalação cobertura", "Cobertura", null]]);
  });
});
