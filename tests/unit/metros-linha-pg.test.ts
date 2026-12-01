/**
 * ESTOQUE-CONTAGEM (parte 3) — metros de linha pelas rotas reais com o Prisma real num PostgreSQL real. Contas à mão:
 *  kit "Linha split": 3 m, R$ 150,00 o metro adicional; tubo de cobre 1/4 em kg com unidade de uso m (1 m = 0,123 kg):
 *  1 m por metro; isolamento em barra de 2 m: 0,5 por metro, arredonda; suporte: 1, não acompanha.
 *  Instalação R$ 800,00 com 5 m: tubo 0,615 kg, isolamento 3, suporte 1; + 2 m × R$ 150 = R$ 1.100,00.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/metros-linha-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_metros_linha_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

async function chamar(rota: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}, url = "http://localhost/api/x") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(url, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) as any };
}

describe.skipIf(!URL_PG)("Metros de linha (PostgreSQL real)", () => {
  let prisma: any;
  let kitId = "";
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    expect((await prisma.$queryRawUnsafe("select current_schema() as s"))[0].s).toBe(SCHEMA);
    await prisma.empresa.create({ data: { id: "e1", nome: "Refrigeração Fictícia", cnpj: "12345678000190", email: "e@ficticio.test" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "a@ficticio.test", senha: "x", role: "ADMIN" } });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Padaria Fictícia", cpfCnpj: "22101333000111" } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Fictício", cpf: "11122233344", telefone: "11999990000" } });
    await prisma.produto.createMany({ data: [
      { id: "tubo", empresaId: "e1", nome: "Tubo de cobre 1/4", unidade: "kg", unidadeUso: "m", fatorUso: 0.123, valorPadrao: 200 },
      { id: "isol", empresaId: "e1", nome: "Isolamento (barra 2 m)", unidade: "un", valorPadrao: 30 },
      { id: "sup", empresaId: "e1", nome: "Suporte", unidade: "un", valorPadrao: 60 },
    ] });
    sessao.atual = { user: { id: "u1", name: "Ana", email: "a@ficticio.test", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("o kit grava o comprimento, o valor do metro e, por item, acompanha/arredonda; recusa o incoerente no campo", async () => {
    const kits = (metodo: string, corpo: unknown, id?: string) => id ? chamar("cadastros/[entidade]/[id]", metodo, corpo, { entidade: "kits-material", id }) : chamar("cadastros/[entidade]", metodo, corpo, { entidade: "kits-material" });
    expect((await kits("POST", { nome: "Sem comprimento", itens: [{ produtoId: "tubo", quantidade: 1, escalaComprimento: true }] })).json.campos).toEqual({ comprimentoPadrao: "Informe o comprimento padrão do kit para os itens que acompanham os metros." });
    const r = await kits("POST", { nome: "Linha split", comprimentoPadrao: "3", valorMetroAdicional: "150,00", itens: [
      { produtoId: "tubo", quantidade: "0.123", escalaComprimento: true },
      { produtoId: "isol", quantidade: "0,5", escalaComprimento: true, arredondaCima: true },
      { produtoId: "sup", quantidade: 1, arredondaCima: true }, // arredondar sem acompanhar: ignorado
    ] });
    expect(r.status, JSON.stringify(r.json)).toBeLessThan(300);
    kitId = r.json.id;
    const k = await prisma.kitMaterial.findUnique({ where: { id: kitId }, include: { itens: { orderBy: { ordem: "asc" } } } });
    expect([Number(k.comprimentoPadrao), Number(k.valorMetroAdicional)]).toEqual([3, 150]);
    expect(k.itens.map((i: any) => [i.produtoId, Number(i.quantidade), i.escalaComprimento, i.arredondaCima])).toEqual([["tubo", 0.123, true, false], ["isol", 0.5, true, true], ["sup", 1, false, false]]);
    // Tirar o comprimento com itens que acompanham: recusado
    expect((await kits("PUT", { comprimentoPadrao: "" }, kitId)).status).toBe(400);
    await prisma.servico.create({ data: { id: "sInst", empresaId: "e1", codigo: "INST01", nome: "Instalação split", valorPadrao: 800, materiais: { create: [{ kitId, quantidade: 1, ordem: 0 }] } } });
  });

  let orcId = "";
  it("orçamento: o serviço vem com os metros do kit (3 m); 5 m recalcula e soma 2 × R$ 150; o padrão é refeito no servidor", async () => {
    const pad = (await chamar("orcamentos/materiais-padrao", "GET", undefined, {}, "http://localhost/api/orcamentos/materiais-padrao?servicoId=sInst&clienteId=c1")).json;
    expect(pad.metros).toEqual({ metrosPadrao: 3, valorMetroAdicional: 150 });
    expect(pad.materiais.map((m: any) => [m.produtoId, m.quantidade, m.escalaComprimento ?? false, m.quantidadePorMetro ?? null])).toEqual([["tubo", 0.369, true, 0.123], ["isol", 2, true, 0.5], ["sup", 1, false, null]]);
    // A tela manda 5 m; o isolamento alterado à mão para 4; e um padrão falso no tubo (o servidor refaz)
    const materiais = pad.materiais.map((m: any) => m.produtoId === "isol" ? { ...m, quantidade: 4, quantidadePadrao: 3, alteradoMao: true } : m.produtoId === "tubo" ? { ...m, quantidade: 9, quantidadePadrao: 9 } : m);
    const r = await chamar("orcamentos", "POST", { clienteId: "c1", servicos: [{ catalogoId: "sInst", descricao: "Instalação split", quantidade: 1, valorUnitario: 800, metrosLinha: 5, metrosPadrao: 3, valorMetroAdicional: 150, materiais }], produtos: [] });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    orcId = r.json.id;
    const s = (await prisma.orcamentoServico.findMany({ where: { orcamentoId: orcId }, include: { materiais: { orderBy: { ordem: "asc" } } } }))[0];
    expect([Number(s.metrosLinha), Number(s.metrosPadrao), Number(s.valorMetroAdicional)]).toEqual([5, 3, 150]);
    expect(s.materiais.map((m: any) => [m.produtoId, Number(m.quantidade), Number(m.quantidadePadrao), m.alteradoMao])).toEqual([["tubo", 0.615, 0.615, false], ["isol", 4, 3, true], ["sup", 1, 1, false]]);
    // 800 + (4 − 3) × R$ 30 (o alterado à mão soma pela venda) + 2 m × R$ 150 = 800 + 30 + 300 = R$ 1.130,00
    expect([Number(s.valorBase), Number(s.ajusteMateriais), Number(s.valorTotal)]).toEqual([800, 330, 1130]);
    expect(Number((await prisma.orcamento.findUnique({ where: { id: orcId } })).totalGeral)).toBe(1130);
  });

  it("gerar a OS leva os metros e os materiais; o serviço novo direto na OS também tem metros; a separação vê o recalculado", async () => {
    await prisma.orcamento.update({ where: { id: orcId }, data: { status: "APROVADO" } });
    const mod = await import("@/app/api/orcamentos/[id]/gerar-os/route");
    const res = await mod.POST(new NextRequest("http://localhost/x", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ execucao: { tecnicoIds: ["t1"], responsavelId: "t1" } }) }), { params: Promise.resolve({ id: orcId }) });
    const g = await res.json();
    expect(res.status, JSON.stringify(g)).toBeLessThan(300);
    const osId = g.os?.id ?? g.id;
    const item = (await prisma.osItemOrcamento.findMany({ where: { ordemServicoId: osId }, include: { materiais: { orderBy: { ordem: "asc" } } } }))[0];
    expect([Number(item.metrosLinha), Number(item.metrosPadrao), Number(item.valorMetroAdicional), Number(item.valorTotal)]).toEqual([5, 3, 150, 1130]);
    expect(item.materiais.map((m: any) => [m.produtoId, Number(m.quantidade), m.escalaComprimento, m.alteradoMao, m.quantidadePorMetro == null ? null : Number(m.quantidadePorMetro)])).toEqual([["tubo", 0.615, true, false, 0.123], ["isol", 4, true, true, 0.5], ["sup", 1, false, false, null]]);

    // Item do orçamento aprovado não se edita na OS. Um serviço novo direto na OS: vem com os metros do kit e, com 6 m,
    // o tubo acompanha (0,738 kg) e as barras viram 3; 800 + 3 m × 150 = R$ 1.250,00
    const cat = await chamar("ordens/[id]/orcamento/catalogo", "GET", undefined, { id: osId }, `http://localhost/api/ordens/${osId}/orcamento/catalogo?servicoId=sInst`);
    expect(cat.json).toMatchObject({ metrosLinha: 3, metrosPadrao: 3, valorMetroAdicional: 150 });
    const { aplicarMetros } = await import("@/lib/orcamentos/metros-linha");
    const materiais = aplicarMetros(cat.json.materiais, 6);
    const novo = await chamar("ordens/[id]/orcamento", "POST", { tipo: "SERVICO", servicoId: "sInst", descricao: "Instalação split (2ª)", quantidade: 1, valorUnitario: 800, valorManual: false, metrosLinha: 6, metrosPadrao: 3, valorMetroAdicional: 150, materiais }, { id: osId });
    expect(novo.status, JSON.stringify(novo.json)).toBeLessThan(300);
    const depois = await prisma.osItemOrcamento.findFirst({ where: { ordemServicoId: osId, descricao: "Instalação split (2ª)" }, include: { materiais: { orderBy: { ordem: "asc" } } } });
    expect([Number(depois.metrosLinha), Number(depois.valorTotal)]).toEqual([6, 1250]);
    expect(depois.materiais.map((m: any) => [m.produtoId, Number(m.quantidade), Number(m.quantidadePadrao), m.escalaComprimento])).toEqual([["tubo", 0.738, 0.738, true], ["isol", 3, 3, true], ["sup", 1, 1, false]]);
    const { separacaoDaOs } = await import("@/lib/estoque/separacao-server");
    const sep = await separacaoDaOs("e1", osId);
    expect(sep!.materiais.map((m) => [m.descricao, m.quantidade, m.necessarioEmUso])).toEqual([
      ["Tubo de cobre 1/4", 0.615, "5 m · 0,615 kg"], ["Isolamento (barra 2 m)", 4, null], ["Suporte", 1, null],
      ["Tubo de cobre 1/4", 0.738, "6 m · 0,738 kg"], ["Isolamento (barra 2 m)", 3, null], ["Suporte", 1, null],
    ]);
  });
});
