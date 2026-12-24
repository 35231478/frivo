/**
 * D-55 — separar de uma vez o material da etapa, com rotas, Prisma e PostgreSQL reais. Dados fictícios.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/projetos-separar-etapa-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Acao, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_separar_etapa_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Gabriela (fictícia)", email: "g@x.exemplo", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const so = (m: Record<string, Acao[]>) => como(montarPermissoes(m));

const ROTAS = {
  projetos: "projetos", planilha: "projetos/[id]/planilhas/[planilha]", materiais: "projetos/[id]/materiais", compra: "projetos/[id]/materiais/compra",
  separar: "projetos/[id]/etapas/[etapaId]/materiais", reserva: "projetos/[id]/materiais/reserva", notaObra: "compras/notas/[id]/obra", pedidos: "pedidos-compra", pedido: "pedidos-compra/[id]",
} as const;
type Op = { id?: string; etapaId?: string; planilha?: string; corpo?: unknown; query?: string };
async function chamar(rota: keyof typeof ROTAS, metodo: string, op: Op = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${ROTAS[rota]}/route`);
  const init: RequestInit = { method: metodo, headers: { "Content-Type": "application/json" }, body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo) };
  const res: Response = await mod[metodo](new NextRequest(`http://localhost/api/x${op.query ? `?${op.query}` : ""}`, init as never), { params: Promise.resolve({ id: op.id ?? "", etapaId: op.etapaId ?? "", planilha: op.planilha ?? "" }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

const hojeBR = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const maisDias = (n: number) => new Date(Date.parse(`${hojeBR()}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

describe.skipIf(!URL_PG)("D-55 — separar o material da etapa (PostgreSQL real)", () => {
  let prisma: any;
  let obra: string, E1: string, E2: string;
  let os1: string, os2: string, osOutra: string;

  const entrada = async (produtoId: string, q: number, custo: number, refId: string | null = null) => {
    const { movimentar } = await import("@/lib/estoque/servidor");
    await movimentar({ empresaId: "e1", produtoId, operacao: "ENTRADA", valor: q, custoUnitario: custo, origem: "COMPRA", refId: refId ?? undefined, usuarioId: "uA" });
  };
  const saldo = async (id: string) => Number((await prisma.produto.findUnique({ where: { id }, select: { saldo: true } })).saldo);
  const trilha = async (acao: string) => (await prisma.projetoHistorico.findMany({ where: { projetoId: obra, acao }, orderBy: { criadoEm: "asc" }, select: { detalhes: true } })).map((h: any) => h.detalhes);
  const novaOs = async (numero: string, etapaId: string | null, projetoId: string | null, status = "AGENDADA") => {
    const o = await prisma.ordemServico.create({ data: { empresaId: "e1", numero, clienteId: "c1", criadoPorId: "uA", descricao: `OS ${numero} (fictícia)`, status } });
    if (projetoId) await prisma.projetoOs.create({ data: { empresaId: "e1", projetoId, etapaId, ordemServicoId: o.id, origem: "VINCULADA" } });
    return o.id as string;
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(Object.values(ROTAS).map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "04.252.011/0001-10", email: "e@x.exemplo" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.exemplo" },
    ] });
    // A outra empresa não usa Compras (gravado antes de qualquer leitura dos módulos)
    await prisma.empresaModulo.create({ data: { empresaId: "e2", modulo: "compras", ativo: false } });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Gabriela (fictícia)", email: "g@x.exemplo", senha: "x" }, { id: "uB", empresaId: "e2", nome: "Beto (fictício)", email: "b@x.exemplo", senha: "x" }] });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Condomínio Aurora (fictício)", cpfCnpj: "11222333000181" }, { id: "c2", empresaId: "e2", nome: "Cliente B (fictício)", cpfCnpj: "11222333000262" }] });
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "Distribuidora Frio Sul (fictícia)" } });
  }, 180_000);
  afterAll(async () => { await prisma?.$disconnect(); execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  beforeEach(async () => {
    await prisma.pedidoCompraInterno.deleteMany({});
    await prisma.notaCompra.deleteMany({});
    await prisma.movimentacaoEstoque.deleteMany({});
    await prisma.projeto.deleteMany({});
    await prisma.ordemServico.deleteMany({});
    await prisma.produto.deleteMany({});
    await prisma.numeracao.deleteMany({});
    como();
    await prisma.produto.createMany({ data: [
      { id: "tubo", empresaId: "e1", codigo: 10, nome: "Tubo de cobre 1/4 (fictício)", unidade: "m" },
      { id: "split", empresaId: "e1", codigo: 11, nome: "Split 12.000 BTU/h (fictício)", unidade: "un" },
      { id: "gas", empresaId: "e1", codigo: 12, nome: "Gás R-410A (fictício)", unidade: "kg", controlaEstoque: false },
      { id: "outroP", empresaId: "e2", codigo: 1, nome: "Produto da outra (fictício)", unidade: "un" },
    ] });
    await entrada("tubo", 30, 12);
    obra = (await chamar("projetos", "POST", { corpo: { titulo: "Sede (fictícia)", clienteId: "c1", dataInicio: maisDias(1), dataFim: maisDias(90) } })).json.id;
    E1 = (await prisma.projetoEtapa.create({ data: { empresaId: "e1", projetoId: obra, ordem: 1, nome: "Rede frigorígena", dataInicio: new Date(`${maisDias(3)}T00:00:00Z`), dataFim: new Date(`${maisDias(30)}T00:00:00Z`) } })).id;
    E2 = (await prisma.projetoEtapa.create({ data: { empresaId: "e1", projetoId: obra, ordem: 2, nome: "Equipamentos", dataInicio: new Date(`${maisDias(40)}T00:00:00Z`), dataFim: new Date(`${maisDias(60)}T00:00:00Z`) } })).id;
    // A planilha de custo pela rota real: a etapa nos itens de material é o que este PR trouxe
    const base = (await chamar("planilha", "GET", { id: obra, planilha: "custo" })).json.versao;
    const item = (descricao: string, unidade: string, quantidade: number, valorUnitario: number, produtoId: string | null, etapaId: string | null) =>
      ({ id: null, codigo: null, descricao, unidade, quantidade, valorUnitario, produtoId, etapaId, cargoId: null, pessoas: null, dias: null, custoDiaOrigem: null });
    const r = await chamar("planilha", "PUT", { id: obra, planilha: "custo", corpo: { base, capitulos: [
      { id: null, codigo: "1", nome: "Rede frigorígena", grupo: "MATERIAL", itens: [item("Tubo de cobre 1/4", "m", 100, 12, "tubo", E1), item("Tubo de cobre 1/4", "m", 60, 12, "tubo", E2), item("Gás R-410A", "kg", 12, 80, "gas", E1)] },
      { id: null, codigo: "2", nome: "Equipamentos", grupo: "MATERIAL", itens: [item("Split 12.000", "un", 4, 2500, "split", E2), item("Frete", "vb", 1, 300, null, null)] },
    ] } });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    os1 = await novaOs("OS-901", E1, obra);
    os2 = await novaOs("OS-902", null, obra);
    osOutra = await novaOs("OS-903", null, null);
  });

  const ver = (etapaId = E2) => chamar("separar", "GET", { id: obra, etapaId });
  const separar = (corpo: unknown, etapaId = E2) => chamar("separar", "POST", { id: obra, etapaId, corpo });
  const resumo = (r: any) => r.json.linhas.map((l: any) => [l.produtoId, l.previsto, l.separado, l.pendente, l.emEstoque, l.sugerido, l.faltaNoEstoque]);

  it("a etapa inteira numa OS, numa vez: reserva no estoque, trilha por material e o que falta à vista", async () => {
    await entrada("split", 3, 2500);
    const os = await novaOs("OS-910", E2, obra);
    const r = await ver();
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json.osAbertas.map((o: any) => o.numero)).toEqual(["OS-910"]);
    expect(resumo(r)).toEqual([["tubo", 60, 0, 60, 30, 30, 30], ["split", 4, 0, 4, 3, 3, 1]]);
    const s = await separar({ ordemServicoId: os, itens: [{ produtoId: "tubo", quantidade: "30" }, { produtoId: "split", quantidade: 3 }] });
    expect(s.status, JSON.stringify(s.json)).toBe(200);
    expect(s.json).toMatchObject({ separados: 2, os: { numero: "OS-910" } });
    expect([await saldo("tubo"), await saldo("split")]).toEqual([0, 0]);
    expect(await prisma.osItemOrcamento.count({ where: { ordemServicoId: os } })).toBe(1);
    expect((await prisma.osMaterial.findMany({ where: { ordemServicoId: os }, orderBy: { ordem: "asc" } })).map((m: any) => [m.produtoId, Number(m.quantidadeSeparada), m.estadoSeparacao])).toEqual([["tubo", 30, "SEPARADO"], ["split", 3, "SEPARADO"]]);
    expect(await trilha("MATERIAL_RESERVADO")).toHaveLength(2);
    expect(resumo(await ver())).toEqual([["tubo", 60, 30, 30, 0, 0, 30], ["split", 4, 3, 1, 0, 0, 1]]);
  });

  it("o separado de uma etapa não conta na outra; o produto sem controle de estoque aparece sem quantidade a separar", async () => {
    expect((await chamar("reserva", "POST", { id: obra, corpo: { produtoId: "tubo", ordemServicoId: os1, quantidade: 20 } })).status).toBe(200);
    expect(resumo(await ver(E1))).toEqual([["tubo", 100, 20, 80, 10, 10, 70], ["gas", 12, 0, 12, null, 0, 0]]);
    expect(resumo(await ver(E2))[0]).toEqual(["tubo", 60, 0, 60, 10, 10, 50]);
  });

  it("clique em dobro separa uma vez; se um material é recusado, nenhum é separado", async () => {
    await entrada("tubo", 100, 12); await entrada("split", 10, 2500);
    const os = await novaOs("OS-911", E2, obra);
    const corpo = { ordemServicoId: os, itens: [{ produtoId: "split", quantidade: 4 }, { produtoId: "tubo", quantidade: 60 }] };
    const rs = await Promise.all([separar(corpo), separar(corpo)]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(rs.find((r) => r.status === 409)!.json.erro).toContain("falta separar só 0 un");
    expect([await saldo("tubo"), await saldo("split")]).toEqual([70, 6]);
    const e1 = await separar({ ordemServicoId: os1, itens: [{ produtoId: "tubo", quantidade: 10 }, { produtoId: "gas", quantidade: 1 }] }, E1);
    expect(e1.status).toBe(400);
    expect(await saldo("tubo")).toBe(70);
  });

  it("recusas: OS de outra etapa ou concluída, lista vazia, sem permissão, outra empresa, obra inativa", async () => {
    const item = [{ produtoId: "tubo", quantidade: 1 }];
    expect((await separar({ ordemServicoId: os1, itens: item })).json.campos).toEqual({ ordemServicoId: "Escolha uma OS aberta desta etapa." });
    const fechada = await novaOs("OS-912", E2, obra, "CONCLUIDA");
    expect((await separar({ ordemServicoId: fechada, itens: item })).status).toBe(409);
    expect((await separar({ ordemServicoId: os1, itens: [] }, E1)).status).toBe(400);
    expect((await separar({ ordemServicoId: os1, itens: [...item, ...item] }, E1)).status).toBe(400);
    so({ projetos: ["visualizar"], estoque: ["visualizar"] });
    expect([(await ver()).status, (await separar({ ordemServicoId: os1, itens: item }, E1)).status]).toEqual([403, 403]);
    so({ estoque: ["separar"] });
    expect((await ver()).status).toBe(403);
    como(permissoesTotais(), "e2");
    expect((await ver()).status).toBe(404);
    como();
    await prisma.projeto.update({ where: { id: obra }, data: { ativo: false } });
    expect((await separar({ ordemServicoId: os1, itens: item }, E1)).status).toBe(409);
    expect(await saldo("tubo")).toBe(30);
  });
});
