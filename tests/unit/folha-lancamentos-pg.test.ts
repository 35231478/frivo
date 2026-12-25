/**
 * LANÇAMENTOS DO MÊS (anotação do dono, 30/11) — as ROTAS num PostgreSQL real (schema descartável). Prova:
 *  - sem "Financeiro › Custo de pessoal", 403 em todas e o banco fica igual; sem sessão, 401;
 *  - lançar hora extra por horas (horas × valor da hora, com centavos), bônus e desconto por valor; quem lançou e quando;
 *  - o custo do mês (folhaAtual) é o MESMO calcularCusto, com a HE + bônus nas horas extras e o desconto nos descontos —
 *    contas feitas à mão abaixo; o excluído sai da conta;
 *  - editar grava quem alterou; excluir só marca (a linha fica) e não volta;
 *  - a data não passa do fim do mês (erro no campo); só o mês atual recebe lançamento;
 *  - "Fechar mês" grava a foto com os lançamentos (e o detalhe deles) e TRAVA: lançar, editar e excluir respondem 409;
 *  - nada atravessa de outra empresa (o colaborador e o lançamento de lá são 404).
 *
 * As contas (Carlos: CLT, salário R$ 3.200,00, 220 h, encargos 20% + 8% = 28%, VT 220 com desconto, VA 400, saúde 180):
 *   hora normal = 3.200 ÷ 220 = 14,5454… → 14,55; sugestão da HE = 14,55 × 1,5 = 21,825 → 21,83
 *   HE 10 h × 21,83 = 218,30 · bônus 300,00 · desconto 50,00 (e um desconto de 999,00 excluído, que não conta)
 *   remuneração = 3.200 + 218,30 + 300 = 3.718,30 · encargos = 28% de 3.718,30 = 1.041,124 → 1.041,12
 *   benefícios = 220 + 400 + 180 = 800 · descontos = VT (6% de 3.200 = 192, menor que 220) + 50 = 242
 *   custo total = 3.718,30 + 1.041,12 + 800 − 242 = 5.317,42
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/folha-lancamentos-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_folha_lanc_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1", nome = "Ana Souza") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: nome, email: "ana@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const SO_VE = montarPermissoes({ financeiro: ["visualizar", "contasReceber"] });

const req = (corpo?: unknown, url = "http://localhost/api/x", method = "POST") =>
  new NextRequest(url, { method, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
const resposta = async (res: Response) => ({ status: res.status, json: await res.json().catch(() => null) });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

const rotas = {
  lista: () => import("@/app/api/folha/lancamentos/route"),
  um: () => import("@/app/api/folha/lancamentos/[id]/route"),
  excluir: () => import("@/app/api/folha/lancamentos/[id]/excluir/route"),
  fechar: () => import("@/app/api/folha/fechar-mes/route"),
};
const listar = async (colaboradorId = "t1", competencia = "") =>
  resposta(await (await rotas.lista()).GET(req(undefined, `http://localhost/api/folha/lancamentos?colaboradorId=${colaboradorId}${competencia ? `&competencia=${competencia}` : ""}`, "GET")));
const lancar = async (corpo: Record<string, unknown>) => resposta(await (await rotas.lista()).POST(req({ colaboradorId: "t1", ...corpo })));
const editar = async (id: string, corpo: Record<string, unknown>) => resposta(await (await rotas.um()).PUT(req(corpo, undefined, "PUT"), ctx(id)));
const excluir = async (id: string) => resposta(await (await rotas.excluir()).POST(req(), ctx(id)));
const fechar = async (competencia = "2026-12") => resposta(await (await rotas.fechar()).POST(req({ competencia })));

const HE = { tipo: "HORA_EXTRA", data: "2026-12-05", porHoras: true, horas: 10, valorHora: 21.83, observacao: "Plantão do sábado" };
const BONUS = { tipo: "BONUS", data: "2026-12-08", porHoras: false, valor: 300 };
const DESCONTO = { tipo: "DESCONTO", data: "2026-11-30", porHoras: false, valor: 50, observacao: "Adiantamento" };

describe.skipIf(!URL_PG)("Lançamentos do mês — rotas reais (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.com", senha: "x" },
    ] });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T15:00:00-03:00"));
  }, 240_000);

  afterAll(async () => {
    vi.useRealTimers();
    if (!URL_PG) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    await prisma.folhaLancamento.deleteMany({});
    await prisma.folhaSnapshot.deleteMany({});
    await prisma.colaboradorFolha.deleteMany({});
    await prisma.tecnico.deleteMany({});
    await prisma.modeloEncargos.deleteMany({});
    await prisma.modeloEncargos.create({ data: {
      id: "mod1", empresaId: "e1", nome: "CLT com 13º e férias", regime: "CLT", padrao: true,
      itens: [{ nome: "INSS patronal", percentual: 20 }, { nome: "FGTS", percentual: 8 }] as any,
    } });
    await prisma.tecnico.create({ data: {
      id: "t1", empresaId: "e1", nome: "Carlos Dias", cpf: "529.982.247-25", telefone: "11999990000", tipo: "TECNICO_CAMPO", salario: 3200, jornadaDias: ["SEG"],
      folha: { create: { empresaId: "e1", regime: "CLT", horasMes: 220, valeTransporte: 220, descontaVt: true, valeAlimentacao: 400, planoSaude: 180, modeloEncargosId: "mod1" } },
    } });
    await prisma.tecnico.create({ data: { id: "tB", empresaId: "e2", nome: "Da outra", cpf: "111.444.777-35", telefone: "11999990001", tipo: "TECNICO_CAMPO", salario: 2000, jornadaDias: ["SEG"] } });
    como();
  });

  const custoDoCarlos = async () => {
    const { folhaAtual } = await import("@/lib/folha/server");
    return (await folhaAtual("e1", "2026-12")).linhas.find((l: any) => l.id === "t1")!;
  };

  it("sem Custo de pessoal: 403 em todas e nada muda; sem sessão, 401", async () => {
    const r = await lancar(BONUS);
    expect(r.status).toBe(201);
    const antes = await prisma.folhaLancamento.findMany();
    como(SO_VE);
    expect((await listar()).status).toBe(403);
    expect((await lancar(BONUS)).status).toBe(403);
    expect((await editar(r.json.id, { ...BONUS, valor: 1 })).status).toBe(403);
    expect((await excluir(r.json.id)).status).toBe(403);
    sessao.atual = null;
    expect((await lancar(BONUS)).status).toBe(401);
    expect(await prisma.folhaLancamento.findMany()).toEqual(antes);
  });

  it("lança HE por horas (horas × valor da hora), bônus e desconto; grava quem e quando; o custo do mês é o calcularCusto de sempre com eles", async () => {
    const semLancamento = await custoDoCarlos();
    // a sugestão da tela: hora normal + 50%
    const { valorHoraExtraSugerido } = await import("@/lib/folha/lancamentos");
    expect(valorHoraExtraSugerido(semLancamento.custo)).toBe(21.83);

    const he = await lancar(HE);
    expect(he.status, JSON.stringify(he.json)).toBe(201);
    expect((await lancar(BONUS)).status).toBe(201);
    expect((await lancar(DESCONTO)).status).toBe(201); // 30/11: a data do fim do mês anterior entra na folha de dezembro
    const errado = await lancar({ ...DESCONTO, valor: 999 });
    await excluir(errado.json.id);

    const g = await prisma.folhaLancamento.findUnique({ where: { id: he.json.id } });
    expect({ comp: g.competencia, tipo: g.tipo, horas: Number(g.horas), vh: Number(g.valorHora), valor: Number(g.valor), quem: g.criadoPorNome, id: g.criadoPorId })
      .toEqual({ comp: "2026-12", tipo: "HORA_EXTRA", horas: 10, vh: 21.83, valor: 218.3, quem: "Ana Souza", id: "uA" });
    expect(g.criadoEm.toISOString()).toBe("2026-12-10T18:00:00.000Z");

    const l = await custoDoCarlos();
    expect(l.lancamentos).toEqual({ horasExtras: 218.3, bonus: 300, descontos: 50, quantidade: 3 });
    expect(l.custo.remuneracao).toBe(3718.3);
    expect(l.custo.encargos).toBe(1041.12);
    expect(l.custo.beneficios).toBe(800);
    expect(l.custo.descontos).toBe(242);
    expect(l.custo.total).toBe(5317.42);
    // o cálculo é o mesmo de sempre, só com os dados do mês somados
    const { calcularCusto } = await import("@/lib/folha/calculo");
    const { dadosDoColaborador } = await import("@/lib/folha/server");
    const t = await prisma.tecnico.findUnique({ where: { id: "t1" }, include: { folha: true, folhaItensFixos: true } });
    const dados = { ...dadosDoColaborador(t), horasExtrasValor: 518.3, descontos: 50 };
    expect(l.custo).toEqual(calcularCusto(dados, [{ nome: "INSS patronal", percentual: 20 }, { nome: "FGTS", percentual: 8 }]));
  });

  it("editar grava quem alterou e quando; excluir só marca (a linha fica, fora da conta) e não volta", async () => {
    const { json: { id } } = await lancar(BONUS);
    vi.setSystemTime(new Date("2026-12-11T09:30:00-03:00"));
    como(permissoesTotais(), "e1", "Bruno Lima");
    const e = await editar(id, { ...BONUS, valor: 450, observacao: "Meta batida" });
    expect(e.status, JSON.stringify(e.json)).toBe(200);
    let g = await prisma.folhaLancamento.findUnique({ where: { id } });
    expect([Number(g.valor), g.observacao, g.criadoPorNome, g.alteradoPorNome, g.alteradoEm.toISOString()]).toEqual([450, "Meta batida", "Ana Souza", "Bruno Lima", "2026-12-11T12:30:00.000Z"]);
    expect((await custoDoCarlos()).lancamentos.bonus).toBe(450);

    expect((await excluir(id)).status).toBe(200);
    g = await prisma.folhaLancamento.findUnique({ where: { id } });
    expect(g).not.toBeNull();
    expect([g.excluidoPorNome, g.excluidoEm.toISOString()]).toEqual(["Bruno Lima", "2026-12-11T12:30:00.000Z"]);
    expect((await custoDoCarlos()).lancamentos.quantidade).toBe(0);
    // a lista mostra o excluído (o registro de quem fez fica à vista)
    expect((await listar()).json.lancamentos.map((x: any) => [x.id, !!x.excluidoEm])).toEqual([[id, true]]);
    expect((await excluir(id)).status).toBe(409);
    expect((await editar(id, BONUS)).status).toBe(409);
    vi.setSystemTime(new Date("2026-12-10T15:00:00-03:00"));
  });

  it("validação no campo: sem valor, horas sem valor da hora, data depois do fim do mês", async () => {
    let r = await lancar({ tipo: "BONUS", data: "2026-12-08", porHoras: false });
    expect([r.status, r.json.campos?.valor]).toEqual([400, "Informe o valor"]);
    r = await lancar({ ...HE, valorHora: null });
    expect([r.status, r.json.campos?.valorHora]).toEqual([400, "Informe o valor da hora"]);
    r = await lancar({ ...BONUS, data: "2027-01-02" });
    expect([r.status, r.json.campos?.data]).toEqual([400, "A data não pode passar do fim do mês da folha"]);
    r = await lancar({ ...BONUS, tipo: "VALE" });
    expect(r.status).toBe(400);
    expect(await prisma.folhaLancamento.count()).toBe(0);
  });

  it("Fechar mês: a foto leva os lançamentos (e o detalhe deles) e TRAVA o mês — lançar, editar e excluir respondem 409", async () => {
    await lancar(HE); const b = await lancar(BONUS); await lancar(DESCONTO);
    const f = await fechar();
    expect(f.status).toBe(200);
    const foto = await prisma.folhaSnapshot.findFirst({ where: { empresaId: "e1", competencia: "2026-12", colaboradorId: "t1" } });
    expect(Number(foto.custoTotal)).toBe(5317.42);
    expect(Number(foto.adicionais)).toBe(518.3);
    expect(Number(foto.descontos)).toBe(242);
    expect(foto.detalhe.lancamentos).toEqual({ horasExtras: 218.3, bonus: 300, descontos: 50, quantidade: 3 });

    const antes = await prisma.folhaLancamento.findMany({ orderBy: { id: "asc" } });
    const r = await lancar(BONUS);
    expect([r.status, r.json.erro]).toEqual([409, "A folha de dezembro de 2026 já foi fechada: os lançamentos dela não mudam."]);
    expect((await editar(b.json.id, { ...BONUS, valor: 1 })).status).toBe(409);
    expect((await excluir(b.json.id)).status).toBe(409);
    expect(await prisma.folhaLancamento.findMany({ orderBy: { id: "asc" } })).toEqual(antes);
    const l = await listar();
    expect([l.json.aberta, l.json.fechada]).toEqual([false, true]);
  });

  it("o mês passado ainda aberto recebe lançamento; o que não começou, não", async () => {
    const { json: { id } } = await lancar(BONUS);
    vi.setSystemTime(new Date("2027-01-05T10:00:00-03:00"));
    try {
      const r = await editar(id, { ...BONUS, valor: 10 });
      expect(r.status).toBe(200);
      expect((await listar("t1", "2026-12")).json.aberta).toBe(true);
      const novo = await lancar({ ...BONUS, competencia: "2026-12" });
      expect(novo.status).toBe(201);
      expect((await prisma.folhaLancamento.findUnique({ where: { id: novo.json.id } })).competencia).toBe("2026-12");
      const futuro = await lancar({ ...BONUS, competencia: "2027-02" });
      expect([futuro.status, futuro.json.erro]).toEqual([409, "A folha de fevereiro de 2027 ainda não começou."]);
    } finally { vi.setSystemTime(new Date("2026-12-10T15:00:00-03:00")); }
  });

  it("outra empresa: o colaborador e o lançamento de lá são 404, e o de cá não aparece para ela", async () => {
    const { json: { id } } = await lancar(BONUS);
    expect((await lancar({ ...BONUS, colaboradorId: "tB" })).status).toBe(404);
    como(permissoesTotais(), "e2", "Beto");
    expect((await listar("t1")).status).toBe(404);
    expect((await editar(id, { ...BONUS, valor: 1 })).status).toBe(404);
    expect((await excluir(id)).status).toBe(404);
    const { folhaAtual } = await import("@/lib/folha/server");
    expect((await folhaAtual("e2", "2026-12")).linhas.every((l: any) => l.lancamentos.quantidade === 0)).toBe(true);
    expect(Number((await prisma.folhaLancamento.findUnique({ where: { id } })).valor)).toBe(300);
  });
});
