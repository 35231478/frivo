/**
 * RELATÓRIOS DO OPERACIONAL: o mesmo nome aparece uma vez (PostgreSQL real; o schema é descartável). Dados fictícios.
 *  - a despesa gravada pelo nome ("Combustível") soma com a gravada pelo código (COMBUSTIVEL), no painel, na lista e no filtro;
 *  - dois tipos de OS com o mesmo nome são uma linha, e a lista que ela abre traz os dois;
 *  - os totais não mudam, e a outra empresa não entra.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5432/postgres" npx vitest run tests/unit/relatorios-mesmo-nome-pg --maxWorkers=1
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { permissoesTotais } from "@/lib/permissoes";
import { hrefLista, lerLista, SEM_TIPO, type RecorteLista } from "@/lib/relatorios-operacional/abas";
import { contextoRelatorio, type UsuarioRelatorio } from "@/lib/relatorios-operacional/contexto";
import { idsDoTipo, juntarMesmoNome, juntarNoFiltro } from "@/lib/relatorios-operacional/tipos-mesmo-nome";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_relatorios_nome_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-23T13:00:00Z");
const u: UsuarioRelatorio = { id: "uA", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null };
const r = (lista: RecorteLista["lista"], extra: Partial<RecorteLista> = {}): RecorteLista => ({ lista, em: null, nota: null, colab: null, tipo: null, ...extra });
const dia = (d: string) => new Date(`2026-12-${d}T12:00:00-03:00`);

describe("tipos com o mesmo nome (regra pura)", () => {
  it("junta sem olhar acento, caixa e espaço; nome diferente fica à parte", () => {
    const j = juntarMesmoNome([{ id: "b", nome: "INSTALACAO " }, { id: "a", nome: "Instalação" }, { id: "c", nome: "Visita" }]);
    expect(j.map((t) => idsDoTipo(t.id).sort())).toEqual([["a", "b"], ["c"]]);
  });
  it("no filtro só junta o que cabe no endereço, sem perder nenhum tipo", () => {
    const tipos = ["1", "2", "3"].map((n) => ({ id: n.repeat(25), nome: "Visita" }));
    const j = juntarNoFiltro(tipos);
    expect(j.every((t) => t.id.length <= 64)).toBe(true);
    expect(j.flatMap((t) => idsDoTipo(t.id)).sort()).toEqual(tipos.map((t) => t.id));
  });
});

describe.skipIf(!URL_PG)("Relatórios: o mesmo nome uma vez só (PostgreSQL real)", () => {
  let prisma: any;
  let s: typeof import("@/lib/relatorios-operacional/servidor");
  let ord: typeof import("@/lib/relatorios-operacional/ordens-server");
  let des: typeof import("@/lib/relatorios-operacional/despesas-server");
  let opc: typeof import("@/lib/relatorios-operacional/opcoes-server");
  const ctx = (sp: Record<string, string> = {}) => contextoRelatorio(u, sp, AGORA);
  const lista = async (c: ReturnType<typeof ctx>, x: RecorteLista): Promise<any> => s.listaDoNumero(c, x, null);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    s = await import("@/lib/relatorios-operacional/servidor");
    ord = await import("@/lib/relatorios-operacional/ordens-server");
    des = await import("@/lib/relatorios-operacional/despesas-server");
    opc = await import("@/lib/relatorios-operacional/opcoes-server");

    await prisma.empresa.createMany({ data: [["e1", "Clima Fictícia"], ["e2", "Outra Fictícia"]].map(([id, nome]) => ({ id, nome, cnpj: id, email: `${id}@ficticio.test` })) });
    await prisma.usuario.createMany({ data: [["uA", "e1"], ["uZ", "e2"]].map(([id, empresaId]) => ({ id, empresaId, nome: id, email: `${id}@ficticio.test`.toLowerCase(), senha: "x" })) });
    await prisma.tecnico.createMany({ data: [["tC", "e1", "Carlos"], ["tZ", "e2", "Zeca"]].map(([id, empresaId, nome]) => ({ id, empresaId, nome, cpf: id, telefone: "1" })) });
    await prisma.cliente.createMany({ data: [["c1", "e1"], ["cZ", "e2"]].map(([id, empresaId]) => ({ id, empresaId, nome: "Cliente Fictício", cpfCnpj: id })) });
    await prisma.tipoOs.createMany({ data: [
      { id: "inst1", empresaId: "e1", nome: "Instalação" }, { id: "inst2", empresaId: "e1", nome: "instalacao" }, { id: "prev", empresaId: "e1", nome: "Preventiva" }, { id: "instZ", empresaId: "e2", nome: "Instalação" },
    ] });
    const d = (id: string, categoria: string, valor: number, extra: Record<string, unknown> = {}) => prisma.despesaCampo.create({ data: { id, clientId: id, empresaId: "e1", tecnicoId: "tC", usuarioId: "uA", categoria, valor, data: new Date("2026-12-20T00:00:00Z"), pagamento: "PROPRIO", status: "PENDENTE", ...extra } });
    await d("d1", "COMBUSTIVEL", 180); await d("d2", "Combustível", 42.8); await d("d3", " combustivel ", 10); await d("d4", "PEDAGIO", 7.2); await d("d5", "Lavagem", 30);
    await d("dZ", "Combustível", 999, { empresaId: "e2", tecnicoId: "tZ", usuarioId: "uZ" });
    let n = 0;
    const os = (id: string, tipos: (string | null)[], tipoOsId: string | null = null) => prisma.ordemServico.create({ data: {
      id, empresaId: "e1", numero: `OS-${++n}`, clienteId: "c1", criadoPorId: "uA", descricao: "x", tipoOsId, criadoEm: dia("20"),
      atividades: { create: tipos.map((t, i) => ({ id: `${id}-${i}`, empresaId: "e1", titulo: "Visita", tipoOsId: t, tecnicoId: "tC", dataAgendada: dia("20") })) },
    } });
    await os("o1", ["inst1"]); await os("o2", ["inst2"]); await os("o3", ["inst1", "inst2"]); await os("o4", ["prev"], "inst2"); await os("o5", ["inst1", "prev"]); await os("o6", [null]);
  }, 240_000);
  afterAll(async () => {
    if (!prisma) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  it("Despesas por tipo: o nome e o código são uma linha, e a lista e o filtro trazem as duas formas", async () => {
    const p = await des.painelDespesas(ctx());
    expect(p.porTipo.map((t) => [t.id, t.nome, t.quantas, t.valor])).toEqual([["COMBUSTIVEL", "Combustível", 3, 232.8], ["Lavagem", "Lavagem", 1, 30], ["PEDAGIO", "Pedágio", 1, 7.2]]);
    expect(p.total).toEqual({ quantas: 5, valor: 270 });
    const li = await lista(ctx(), r("des-total", { cat: "COMBUSTIVEL" }));
    expect([li.total, li.valor, li.linhas.map((l: any) => l.tipo)]).toEqual([3, 232.8, ["Combustível", "Combustível", "Combustível"]]);
    expect((await des.painelDespesas(ctx({ categoria: "COMBUSTIVEL" }))).total).toEqual({ quantas: 3, valor: 232.8 });
  });

  it("Despesas de campo: o filtro da categoria acha também a gravada pelo nome", async () => {
    const { formasDaCategoria } = await import("@/lib/execucao/categoria-despesa");
    const achadas = await prisma.despesaCampo.findMany({ where: { empresaId: "e1", categoria: { in: formasDaCategoria("COMBUSTIVEL") } }, select: { id: true }, orderBy: { id: "asc" } });
    expect(achadas.map((d: any) => d.id)).toEqual(["d1", "d2"]);
  });

  it("OS e atividades por tipo: dois tipos com o mesmo nome são uma linha, e a lista bate com o número", async () => {
    const o = await ord.painelOrdens(ctx());
    // A OS com atividades dos dois tipos de mesmo nome não é "Mais de um tipo"
    expect(o.porTipo.map((t) => [t.nome.toLowerCase(), t.quantas])).toEqual([[expect.stringMatching(/^instala/), 4], ["mais de um tipo", 1], ["sem tipo", 1]]);
    for (const t of o.porTipo) expect((await lista(ctx(), r("os-abertas", { tipo: t.id }))).total, t.nome).toBe(t.quantas);
    const a = await s.painelAtividades(ctx());
    expect(a.porTipo.map((t) => t.quantas)).toEqual([5, 2, 1]);
    for (const t of a.porTipo) expect((await lista(ctx(), r("periodo", { tipo: t.id }))).total, t.nome).toBe(t.quantas);
    // O endereço da linha chega inteiro à lista
    const href = new URL(hrefLista("ordens", {}, { lista: "os-abertas", tipo: o.porTipo[0].id }), "http://x");
    expect(lerLista(Object.fromEntries(href.searchParams))?.tipo).toBe(o.porTipo[0].id);
  });

  it("o filtro Tipo de OS mostra o nome uma vez, traz os dois tipos e escreve o nome no Exportar", async () => {
    const { tipos } = await opc.opcoesDoRelatorio(ctx(), "atividades");
    expect(tipos).toHaveLength(2);
    const chave = tipos.find((t) => /^instala/i.test(t.label))!.value;
    const c = ctx({ tipoOsId: chave });
    expect((await lista(c, r("periodo"))).total).toBe(5);
    expect((await ord.painelOrdens(c)).abertas).toBe(5);
    expect((await opc.nomesDoRelatorio(c, null)).tipo).toMatch(/^instala/i);
    expect((await lista(ctx({ tipoOsId: SEM_TIPO }), r("periodo"))).total).toBe(1);
  });
});
