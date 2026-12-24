/**
 * As versões do orçamento sem o módulo Frivo IA, num PostgreSQL real: guardar, comparar e restaurar; o enviado que volta a
 * rascunho guarda sozinho a que o cliente recebeu; outra empresa e quem só vê ficam de fora; o custo não sai.
 *
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/unidade_teste" npx vitest run tests/unit/orcamento-versoes-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_orc_versoes_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/eventos", async (orig) => ({ ...(await orig<object>()), agendarPush: () => {} }));
vi.setConfig({ testTimeout: 60_000 });

const logar = (id: string, empresaId: string, soVe = false) => {
  sessao.atual = { user: { id, name: id, email: `${id}@x.com`, empresaId, role: soVe ? "OPERADOR" : "ADMIN", tecnicoId: null,
    permissoes: soVe ? montarPermissoes({ orcamentos: ["visualizar"] }) : permissoesTotais() } };
};

describe.skipIf(!URL_PG)("versões do orçamento sem o módulo Frivo IA (PostgreSQL real)", () => {
  let prisma: any, lista: any, uma: any, comparar: any, orc: any, publico: any;
  const p = (extra: Record<string, string>) => ({ params: Promise.resolve(extra) });
  const req = (url: string, method = "GET", corpo?: unknown) =>
    new NextRequest(`http://localhost${url}`, { method, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const versoes = async (id = "o1") => (await (await lista.GET(req("/"), p({ id }))).json()).versoes;
  const guardar = (nome: string, id = "o1") => lista.POST(req("/", "POST", { nome }), p({ id }));
  const lado = async (de: string, para = "atual", id = "o1") => (await comparar.GET(req(`/?de=${de}&para=${para}`), p({ id }))).json();
  const status = (id: string, novo: string) => orc.PUT(req("/", "PUT", { status: novo }), p({ id }));

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"],
      { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    lista = await import("@/app/api/orcamentos/[id]/versoes/route");
    uma = await import("@/app/api/orcamentos/[id]/versoes/[versaoId]/route");
    comparar = await import("@/app/api/orcamentos/[id]/versoes/comparar/route");
    orc = await import("@/app/api/orcamentos/[id]/route");
    publico = await import("@/app/api/publico/orcamentos/[token]/ajuste/route");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Polar Clima (fictícia)", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98765432000110", email: "o@x.com" }] });
    await prisma.usuario.createMany({ data: [
      { id: "uAna", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x", role: "ADMIN" },
      { id: "uVer", empresaId: "e1", nome: "Vera", email: "v@x.com", senha: "x", role: "OPERADOR" },
      { id: "uBeto", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x", role: "ADMIN" }] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2" }] });
    // O módulo Frivo IA desligado: as versões continuam
    await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "frivoIa", ativo: false } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Clínica Exemplo (fictícia)", cpfCnpj: "00.000.000/0001-00" } });
    for (const [id, st] of [["o1", "RASCUNHO"], ["oEnv", "ENVIADO"], ["oLink", "ENVIADO"]]) {
      await prisma.orcamento.create({ data: { id, empresaId: "e1", codigo: `ORC-${id}`, nome: "Clínica", clienteId: "c1", criadoPorId: "uAna", tokenPublico: `t-${id}`, status: st,
        ...(st === "ENVIADO" && { enviadoEm: new Date("2026-12-10T15:00:00Z") }), totalServicos: 1800, totalProdutos: 7000, totalGeral: 8800 } });
      await prisma.orcamentoServico.create({ data: { id: `s-${id}`, orcamentoId: id, descricao: "Instalação de split", quantidade: 2, valorUnitario: 900, valorTotal: 1800, valorBase: 1800, ordem: 0 } });
      await prisma.orcamentoMaterial.create({ data: { orcamentoId: id, orcamentoServicoId: `s-${id}`, descricao: "Condensadora", unidade: "un",
        comportamento: "VENDA_A_PARTE", quantidade: 2, quantidadePadrao: 2, valorVendaUnit: 3500, custoUnit: 2611.37, ordem: 0 } });
    }
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(async () => { (await import("@/lib/modulos/servidor")).esquecerModulos(); logar("uAna", "e1"); });

  it("guarda, compara com o de agora sem mostrar o custo e restaura, com o total de volta", async () => {
    expect((await guardar("Primeira")).status).toBe(200);
    const [v1] = await versoes();
    expect(v1).toMatchObject({ numero: 1, nome: "Primeira", totalGeral: 8800, criadoPor: "Ana" });
    expect(await lado(v1.id)).toMatchObject({ diferencas: 0, totalDe: 8800, totalPara: 8800 });

    await prisma.orcamentoServico.update({ where: { id: "s-o1" }, data: { valorUnitario: 1000, valorTotal: 2000, valorBase: 2000 } });
    await prisma.orcamentoProduto.create({ data: { orcamentoId: "o1", descricao: "Dreno", quantidade: 1, valorUnitario: 90, valorTotal: 90, ordem: 0 } });
    const c = await lado(v1.id);
    expect(c.pares.filter((x: any) => x.situacao !== "IGUAL").map((x: any) => [x.situacao, (x.para ?? x.de).descricao])).toEqual([["MUDOU", "Instalação de split"], ["ENTROU", "Dreno"]]);
    expect(c.totalPara - c.totalDe).toBe(290);
    expect(JSON.stringify(c)).not.toMatch(/2611|custo/i);

    const r = await uma.POST(req("/", "POST", {}), p({ id: "o1", versaoId: v1.id }));
    expect(await r.json()).toEqual({ ok: true, totalGeral: 8800 });
    expect((await versoes()).map((v: any) => v.nome)).toEqual(["Antes de restaurar a versão 1", "Primeira"]);
    expect(await lado(v1.id)).toMatchObject({ diferencas: 0 });
  });

  it("o enviado que volta a rascunho guarda a versão que o cliente recebeu, uma vez só", async () => {
    expect((await status("oEnv", "RASCUNHO")).status).toBe(200);
    expect(await versoes("oEnv")).toMatchObject([{ numero: 1, nome: "Enviada em 10/12/2026", totalGeral: 8800, criadoPor: "Ana" }]);
    // Reenviado sem mudar nada e reaberto: a mesma versão não se repete
    await prisma.orcamento.update({ where: { id: "oEnv" }, data: { status: "ENVIADO", enviadoEm: new Date("2026-12-12T15:00:00Z") } });
    await status("oEnv", "RASCUNHO");
    expect(await versoes("oEnv")).toHaveLength(1);
    // Mudou entre um envio e outro: guarda a segunda
    await prisma.orcamentoServico.update({ where: { id: "s-oEnv" }, data: { valorUnitario: 800, valorTotal: 1600, valorBase: 1600 } });
    await prisma.orcamento.update({ where: { id: "oEnv" }, data: { status: "ENVIADO", enviadoEm: new Date("2026-12-14T15:00:00Z") } });
    await status("oEnv", "RASCUNHO");
    expect((await versoes("oEnv")).map((v: any) => v.nome)).toEqual(["Enviada em 14/12/2026", "Enviada em 10/12/2026"]);
  });

  it("o cliente que pede ajuste no link também deixa a versão guardada", async () => {
    const r = await publico.POST(req("/", "POST", { nome: "Rita Exemplo", comentario: "Trocar a condensadora por outra marca" }), p({ token: "t-oLink" }));
    expect(r.status).toBe(200);
    expect(await versoes("oLink")).toMatchObject([{ nome: "Enviada em 10/12/2026", criadoPor: null }]);
    expect((await prisma.orcamento.findUnique({ where: { id: "oLink" } })).status).toBe("RASCUNHO");
  });

  it("o desconto que passa de um pavimento para outro é diferença, mesmo com a mesma soma; restaurar devolve o de antes", async () => {
    const desconto = (pavimento: string) => ({ pavimentos: [{ pavimento, valor: 100, tipo: "VALOR" }], geral: { valor: 0, tipo: "VALOR" } });
    await prisma.orcamento.create({ data: { id: "oPav", empresaId: "e1", codigo: "ORC-oPav", nome: "Clínica", clienteId: "c1", criadoPorId: "uAna", tokenPublico: "t-oPav", status: "RASCUNHO",
      totalServicos: 2000, totalGeral: 1900, descontoServicos: 100, tipoDescontoServicos: "VALOR", descontosPavimento: desconto("Térreo") } });
    await prisma.orcamentoServico.createMany({ data: ["Térreo", "1º andar"].map((pavimento, ordem) => ({ orcamentoId: "oPav", descricao: `Instalação ${ordem + 1}`, quantidade: 1, valorUnitario: 1000, valorTotal: 1000, pavimento, ordem })) });
    expect((await guardar("Primeira", "oPav")).status).toBe(200);
    const [v] = await versoes("oPav");
    expect(await lado(v.id, "atual", "oPav")).toMatchObject({ diferencas: 0, totalDe: 1900 });
    await prisma.orcamento.update({ where: { id: "oPav" }, data: { descontosPavimento: desconto("1º andar") } });
    const c = await lado(v.id, "atual", "oPav");
    expect(c).toMatchObject({ diferencas: 2, totalDe: 1900, totalPara: 1900 });
    expect(c.resumo.filter((r: any) => /^Desconto/.test(r.rotulo))).toEqual([{ rotulo: "Desconto · 1º andar", de: 0, para: -100 }, { rotulo: "Desconto · Térreo", de: -100, para: 0 }]);
    expect((await uma.POST(req("/", "POST", {}), p({ id: "oPav", versaoId: v.id }))).status).toBe(200);
    expect((await prisma.orcamento.findUnique({ where: { id: "oPav" } })).descontosPavimento).toEqual(desconto("Térreo"));
  });

  it("a porta: outra empresa não vê; quem só vê lista e compara, mas não guarda; versão de outro orçamento não serve", async () => {
    const [deOutro] = await versoes("oEnv");
    expect((await comparar.GET(req(`/?de=${deOutro.id}`), p({ id: "o1" }))).status).toBe(404);
    expect((await uma.POST(req("/", "POST", {}), p({ id: "o1", versaoId: deOutro.id }))).status).toBe(404);
    logar("uVer", "e1", true);
    expect((await lista.GET(req("/"), p({ id: "o1" }))).status).toBe(200);
    expect((await guardar("Não pode")).status).toBe(403);
    logar("uBeto", "e2");
    expect((await lista.GET(req("/"), p({ id: "o1" }))).status).toBe(404);
    expect((await comparar.GET(req("/"), p({ id: "o1" }))).status).toBe(404);
    expect((await guardar("Não pode")).status).toBe(404);
  });
});
