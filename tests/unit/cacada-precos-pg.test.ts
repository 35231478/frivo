/**
 * Caçada de defeitos, 13ª volta (tabelas de preço e retornos previstos), com PostgreSQL real:
 *  - item sem preço no catálogo não sai por R$ 0,00 travado pela regra nem pelo desconto da tabela;
 *  - salvar a tabela aberta há tempo não volta o preço que outra pessoa mudou; o mesmo item mudado pelas duas é recusado;
 *  - o mesmo reajuste enviado duas vezes vale uma vez;
 *  - o cliente é achado pelo documento digitado sem pontuação;
 *  - "Cliente desistiu" em dois cliques cria um só ciclo; cliente com contrato ativo fica fora da previsão.
 *
 *   PG_TESTE_URL=postgresql://frivo:frivo@localhost:5432/frivo_teste npx vitest run tests/unit/cacada-precos-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { juntarItens } from "@/lib/precos/juntar-itens";
import { hojeISO } from "@/lib/pmoc";
import { somarDias } from "@/lib/retornos/regras";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_caca_precos_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = { user: { id: "u1", name: "Ana", email: "ana@x.test", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao) }));
vi.setConfig({ testTimeout: 60_000 });

const fixo = (servicoId: string, valorFixo: number) => ({ servicoId, produtoId: null, tipoPreco: "VALOR_FIXO", valorFixo });

describe("juntar os itens de duas edições", () => {
  it("o que não mexi fica como está agora; o que só eu mexi é gravado", () => {
    const antes = [fixo("a", 10), fixo("b", 20), fixo("c", 30)];
    const r = juntarItens(antes, [fixo("a", 15), fixo("b", 20), fixo("c", 30), fixo("d", 40)], [fixo("a", 10), fixo("b", 22)]);
    expect(r.conflitos).toEqual([]);
    expect(r.itens.map((i) => [i.servicoId, i.valorFixo])).toEqual([["a", 15], ["b", 22], ["d", 40]]);
  });
  it("as duas mudaram o mesmo item: recusa; para o mesmo valor, passa", () => {
    expect(juntarItens([fixo("a", 10)], [fixo("a", 15)], [fixo("a", 12)]).conflitos).toEqual(["s:a"]);
    expect(juntarItens([fixo("a", 10)], [fixo("a", 15)], [fixo("a", 15)]).conflitos).toEqual([]);
    expect(juntarItens([fixo("a", 10)], [], [fixo("a", 12)]).conflitos).toEqual(["s:a"]);
  });
});

describe.skipIf(!URL_PG)("Caçada: tabelas de preço e retornos (PostgreSQL real)", () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let prisma: any;
  const pedido = (corpo?: unknown) => new NextRequest("http://localhost/api/x", corpo ? { method: "POST", body: JSON.stringify(corpo) } : undefined);
  const ctx = (id: string) => ({ params: Promise.resolve({ entidade: "tabelas-preco", id }) });
  const salvar = async (corpo: unknown) => {
    const { PATCH } = await import("@/app/api/cadastros/[entidade]/[id]/route");
    const r: Response = await PATCH(new NextRequest("http://localhost/api/x", { method: "PATCH", body: JSON.stringify(corpo) }), ctx("t1"));
    return { status: r.status, d: await r.json() };
  };
  const precos = async () => Object.fromEntries((await prisma.tabelaPrecoItem.findMany({ where: { tabelaId: "t1" } })).map((i: { servicoId: string; valorFinal: unknown }) => [i.servicoId, Number(i.valorFinal)]));

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima", cnpj: "12.345.678/0001-90", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@x.test", senha: "x", role: "ADMIN" } });
    await prisma.servico.createMany({ data: [
      { id: "s1", empresaId: "e1", nome: "Limpeza", valorPadrao: 100 }, { id: "s2", empresaId: "e1", nome: "Visita", valorPadrao: 200 },
      { id: "s0", empresaId: "e1", nome: "Sob consulta" }, { id: "s9", empresaId: "e1", nome: "Projeto" },
    ] });
    await prisma.tabelaPreco.create({ data: { id: "t1", empresaId: "e1", nome: "Lojas", itens: { create: [
      { servicoId: "s1", tipoPreco: "VALOR_FIXO", valorFixo: 90, valorFinal: 90 }, { servicoId: "s2", tipoPreco: "VALOR_FIXO", valorFixo: 180, valorFinal: 180 },
    ] } } });
    await prisma.tabelaPreco.create({ data: { id: "t2", empresaId: "e1", nome: "Regra", regraPercentual: -10, regraAplicaEm: "TODOS", itens: { create: [
      { servicoId: "s9", tipoPreco: "DESCONTO_PERCENTUAL", descontoPercent: 5, valorFinal: 0 },
    ] } } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Padaria", cpfCnpj: "11.222.333/0001-81", tabelaPrecoId: "t2" }, { id: "c2", empresaId: "e1", nome: "Mercado" },
    ] });
  }, 120_000);
  afterAll(async () => { await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await prisma?.$disconnect(); });

  it("sem preço no catálogo, a regra e o desconto não dão R$ 0,00: a pessoa digita o preço", async () => {
    const { precosDoDocumento, precosDosItens } = await import("@/lib/precos/tabela-vigente-server");
    const { precos } = await precosDoDocumento("e1", { clienteId: "c1" });
    expect([...precos.keys()].sort()).toEqual(["s1", "s2"]);
    expect(precos.get("s1")?.valorFinal).toBe(90);
    expect((await precosDosItens("e1", { clienteId: "c1" }, [{ tipo: "SERVICO", id: "s0" }, { tipo: "SERVICO", id: "s9" }])).size).toBe(0);
    const { verificarPrecoDeTabela } = await import("@/lib/precos/trava-tabela-server");
    const r = await verificarPrecoDeTabela({ user: { role: "OPERADOR", permissoes: {} }, empresaId: "e1", clienteId: "c1", itens: [{ tipo: "servico", catalogoId: "s0", descricao: "Sob consulta", valorUnitario: 350 }] });
    expect(r.veredito.ok).toBe(true);
  });

  it("salvar a tabela aberta antes não volta o preço que outra pessoa mudou", async () => {
    const aberta = [fixo("s1", 90), fixo("s2", 180)];
    expect((await salvar({ itens: [fixo("s1", 95), fixo("s2", 180)], itensAntes: aberta })).status).toBe(200);
    // A outra pessoa abriu junto e só mexeu na visita
    expect((await salvar({ itens: [fixo("s1", 90), fixo("s2", 190)], itensAntes: aberta })).status).toBe(200);
    expect(await precos()).toEqual({ s1: 95, s2: 190 });
    const r = await salvar({ nome: "Outro nome", itens: [fixo("s1", 80), fixo("s2", 180)], itensAntes: aberta });
    expect(r.status).toBe(409);
    expect(r.d.erro.replace(/\s/g, " ")).toContain("Limpeza (R$ 95,00)");
    expect(await precos()).toEqual({ s1: 95, s2: 190 });
    expect((await prisma.tabelaPreco.findUnique({ where: { id: "t1" } })).nome).toBe("Lojas");
    // Sem o que a tela abriu (integração): vale a lista enviada
    expect((await salvar({ itens: [fixo("s1", 100), fixo("s2", 200)] })).status).toBe(200);
    expect(await precos()).toEqual({ s1: 100, s2: 200 });
  });

  it("o mesmo reajuste enviado duas vezes vale uma vez", async () => {
    const { MSG_REAJUSTE_REPETIDO, reajustarTabela } = await import("@/lib/precos/reajuste-tabela-server");
    const pedir = () => reajustarTabela({ empresaId: "e1", usuarioId: "u1", tabelaId: "t1", corpo: { tipo: "PERCENTUAL", valor: 10, motivo: "Reajuste anual", previa: false } });
    const r = await Promise.all([pedir(), pedir()]);
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    expect(r.find((x) => !x.ok)).toMatchObject({ status: 409, erro: MSG_REAJUSTE_REPETIDO });
    expect(await precos()).toEqual({ s1: 110, s2: 220 });
    expect(await prisma.tabelaPrecoReajuste.count({ where: { tabelaPrecoId: "t1" } })).toBe(1);
  });

  it("o cliente aparece pelo CNPJ digitado sem pontuação", async () => {
    const { buscarClientesParaTabela } = await import("@/lib/precos/clientes-tabela-server");
    for (const q of ["11222333000181", "11222333", "11.222.333"]) expect((await buscarClientesParaTabela("e1", q)).map((c) => c.id)).toEqual(["c1"]);
    const { GET } = await import("@/app/api/clientes/route");
    const lista = await (await GET(new NextRequest("http://localhost/api/clientes?busca=11222333000181"))).json();
    expect(lista.map((c: { id: string }) => c.id)).toEqual(["c1"]);
  });

  it("Localizações: acha o local pelo CNPJ com e sem pontuação, e conta só os equipamentos ativos", async () => {
    await prisma.unidade.create({ data: { id: "l1", empresaId: "e1", clienteId: "c1", nome: "Filial", cnpj: "11.222.333/0002-62", equipamentos: { create: [
      { empresaId: "e1", nome: "Split", marca: "LG", modelo: "X", tipo: "OUTRO" }, { empresaId: "e1", nome: "Baixado", marca: "LG", modelo: "X", tipo: "OUTRO", ativo: false },
    ] } } });
    const { carregarLocalizacoes } = await import("@/lib/localizacoes/lista-server");
    for (const q of ["11.222.333/0002-62", "11222333000262"]) expect((await carregarLocalizacoes("e1", { q })).linhas).toMatchObject([{ id: "l1", equipamentos: 1 }]);
  });

  it("desistir em dois cliques cria um só ciclo, e o fechado não volta a Adiado", async () => {
    const hoje = hojeISO();
    await prisma.retornoProgramado.create({ data: { id: "r1", empresaId: "e1", clienteId: "c1", dataPrevista: new Date(`${somarDias(hoje, 5)}T00:00:00Z`), criadoPorNome: "Ana" } });
    const { desistirRetorno, adiarRetorno } = await import("@/lib/retornos/pendencia-server");
    const autor = { empresaId: "e1", nome: "Ana" };
    const r = await Promise.all([1, 2, 3].map(() => desistirRetorno(autor, "r1", { motivo: "Viagem", avisarDeNovoEmMeses: 6 })));
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    expect(await prisma.retornoProgramado.count({ where: { clienteId: "c1" } })).toBe(2);
    expect(await adiarRetorno(autor, "r1", { dataPrevista: somarDias(hoje, 9) })).toMatchObject({ status: 409 });
  });

  it("a observação do retorno vencido muda sem obrigar a adiar", async () => {
    const vencida = somarDias(hojeISO(), -10);
    await prisma.retornoProgramado.create({ data: { id: "r2", empresaId: "e1", clienteId: "c2", dataPrevista: new Date(`${vencida}T00:00:00Z`), criadoPorNome: "Ana", valorEstimado: 300 } });
    const { editarRetorno } = await import("@/lib/retornos/servidor");
    const autor = { empresaId: "e1", nome: "Ana" };
    expect(await editarRetorno(autor, "c2", "r2", { dataPrevista: vencida, observacao: "Ligar à tarde" })).toMatchObject({ ok: true });
    expect(await editarRetorno(autor, "c2", "r2", { dataPrevista: somarDias(vencida, 1) })).toMatchObject({ status: 400 });
  });

  it("cliente com contrato ativo fica fora da previsão, como já ficava em Pendências", async () => {
    const { resumoRetornos, retornosPrevistos } = await import("@/lib/retornos/lista-server");
    expect((await resumoRetornos("e1")).proximos30).toEqual({ quantidade: 1, valor: 300 });
    await prisma.contrato.create({ data: { id: "k1", empresaId: "e1", clienteId: "c2", numero: "CT-1", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", dataInicio: new Date(), valorMensal: 100 } });
    expect((await resumoRetornos("e1")).proximos30).toEqual({ quantidade: 0, valor: 0 });
    const doC2 = async (f: "aConfirmar" | "todos") => (await retornosPrevistos("e1", f)).meses.flatMap((m) => m.linhas).filter((l) => l.cliente.id === "c2");
    expect(await doC2("aConfirmar")).toEqual([]);
    expect((await doC2("todos"))[0]).toMatchObject({ selo: { texto: "Segue o contrato" }, href: "/clientes/c2" });
  });
});
