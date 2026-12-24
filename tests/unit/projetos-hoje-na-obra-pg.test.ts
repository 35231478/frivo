/** Hoje na obra: a leitura do quadro do Resumo com o PostgreSQL real. Dados fictícios. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Acao, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_hoje_obra_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Gabriela (fictícia)", email: "g@x.exemplo", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const so = (m: Record<string, Acao[]>) => como(montarPermissoes(m));

const ROTAS = {
  projetos: "projetos", planilha: "projetos/[id]/planilhas/[planilha]", materiais: "projetos/[id]/materiais", compra: "projetos/[id]/materiais/compra",
  reserva: "projetos/[id]/materiais/reserva", notaObra: "compras/notas/[id]/obra", pedidos: "pedidos-compra", pedido: "pedidos-compra/[id]",
} as const;
type Op = { id?: string; planilha?: string; corpo?: unknown; query?: string };
async function chamar(rota: keyof typeof ROTAS, metodo: string, op: Op = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${ROTAS[rota]}/route`);
  const init: RequestInit = { method: metodo, headers: { "Content-Type": "application/json" }, body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo) };
  const res: Response = await mod[metodo](new NextRequest(`http://localhost/api/x${op.query ? `?${op.query}` : ""}`, init as never), { params: Promise.resolve({ id: op.id ?? "", planilha: op.planilha ?? "" }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

const hojeBR = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const maisDias = (n: number) => new Date(Date.parse(`${hojeBR()}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

describe.skipIf(!URL_PG)("Projetos O-3, PR A — os materiais da obra (PostgreSQL real)", () => {
  let prisma: any;
  let obra: string, E1: string, E2: string;
  let os1: string, os2: string, osOutra: string;

  const materiais = async (horizonte = 0) => {
    const r = await chamar("materiais", "GET", { id: obra, query: `horizonte=${horizonte}` });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    return r.json;
  };
  const linha = (m: any, produtoId: string) => m.linhas.find((l: any) => l.produtoId === produtoId);
  const numeros = (l: any) => [l.previsto, l.emEstoque, l.reservado, l.solicitado, l.comprado, l.recebido, l.usado, l.saldo, l.falta, l.faltaHorizonte];
  const comprar = (horizonte: number) => chamar("compra", "POST", { id: obra, corpo: { horizonte } });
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
  const quadro = async (op: { projeto?: string; escopo?: any; empresa?: string } = {}) => {
    const { hojeNaObra } = await import("@/lib/projetos/hoje-na-obra-server");
    return hojeNaObra(op.empresa ?? "e1", op.projeto ?? obra, op.escopo);
  };
  const as = (dia: string, hora: string) => new Date(`${dia}T${hora}:00.000-03:00`);
  const visita = (ordemServicoId: string, extra: Record<string, unknown> = {}) => prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId, titulo: "Visita", dataAgendada: as(hojeBR(), "12:00"), ...extra } });

  it("o material que falta é o mesmo da aba Materiais; sem material previsto, vem nulo", async () => {
    const daAba = (await materiais(2)).linhas.filter((l: any) => l.faltaHorizonte > 0).map((l: any) => [l.produtoId, l.faltaHorizonte]);
    const q = await quadro();
    expect(q.materiais!.map((m) => [m.produtoId, m.quantidade])).toEqual(daAba);
    expect(q.materiais!.find((m) => m.produtoId === "tubo")).toMatchObject({ quantidade: 70, unidade: "m" });
    expect((await quadro({ projeto: "sem-planilha" })).materiais).toBeNull();
  });

  it("a equipe do dia: só as visitas de hoje da obra, com a equipe, as pessoas, a hora e a situação", async () => {
    const tec = (id: string, nome: string) => prisma.tecnico.upsert({ where: { id }, update: {}, create: { id, empresaId: "e1", nome, cpf: id, telefone: "62900000000" } });
    await tec("tLia", "Lia Souza (fictícia)"); await tec("tBeto", "Beto Lima (fictício)");
    await prisma.equipe.upsert({ where: { id: "eqN" }, update: {}, create: { id: "eqN", empresaId: "e1", nome: "Norte" } });
    const a = await visita(os1, { tecnicoId: "tLia", equipeId: "eqN", dataAgendada: as(hojeBR(), "08:00"), tecnicosEquipe: { create: [{ tecnicoId: "tBeto" }] } });
    await visita(os2, { semHorario: true });
    await visita(os2, { dataAgendada: as(maisDias(1), "08:00") });
    await visita(os2, { status: "CANCELADA" });
    await visita(osOutra);
    const v = (await quadro()).visitas;
    expect(v).toHaveLength(2);
    expect(v[0]).toEqual({ id: a.id, osId: os1, numero: "OS-901", etapa: "Rede frigorígena", equipe: "Equipe Norte", pessoas: ["Lia Souza (fictícia)", "Beto Lima (fictício)"], hora: "08:00", situacao: "AGENDADA" });
    expect(v[1]).toMatchObject({ numero: "OS-902", etapa: null, equipe: null, pessoas: [], hora: null, situacao: "PENDENTE" });
    // "Ver só os próprios": a OS que a pessoa não vê na lista não aparece aqui; outra empresa não vê nada
    expect((await quadro({ escopo: { id: os2 } })).visitas.map((x) => x.numero)).toEqual(["OS-902"]);
    expect((await quadro({ empresa: "e2" }))).toEqual({ visitas: [], materiais: null, impedimentos: [] });
  });

  it("o impedimento aberto aparece até a retomada, mesmo de visita de outro dia; a pausa comum não entra", async () => {
    const a = await visita(os1, { status: "EM_ANDAMENTO", dataAgendada: as(maisDias(-1), "08:00"), iniciadaEm: as(maisDias(-1), "08:10") });
    const b = await visita(os2, { status: "EM_ANDAMENTO", iniciadaEm: as(hojeBR(), "08:10") });
    const fora = await visita(osOutra, { status: "EM_ANDAMENTO" });
    const pausa = (atividadeId: string, motivo: string, impedimento: boolean) => prisma.atividadePausa.create({ data: { empresaId: "e1", atividadeId, motivo, impedimento, observacao: "Aguarda o gesseiro", inicio: as(maisDias(-1), "10:00"), clientId: `${motivo}-${atividadeId}` } });
    const p = await pausa(a.id, "Forro fechado", true);
    await pausa(b.id, "Almoço", false);
    await pausa(fora.id, "Sem energia", true);
    const q = await quadro();
    expect(q.impedimentos).toEqual([{ id: a.id, osId: os1, numero: "OS-901", etapa: "Rede frigorígena", motivo: "Forro fechado", observacao: "Aguarda o gesseiro", desde: p.inicio.toISOString() }]);
    expect(q.visitas.map((x) => [x.numero, x.situacao])).toEqual([["OS-902", "PAUSADA"]]);
    expect((await quadro({ escopo: { id: os2 } })).impedimentos).toEqual([]);
    await prisma.atividadePausa.update({ where: { id: p.id }, data: { fim: new Date() } });
    expect((await quadro()).impedimentos).toEqual([]);
  });
});
