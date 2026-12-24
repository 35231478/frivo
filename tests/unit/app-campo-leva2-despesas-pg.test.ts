/**
 * App de campo, leva 2 (PR B) — DESPESAS DE CAMPO com rotas reais, Prisma real, PostgreSQL real:
 *  - o técnico lança pela fila (com ou sem OS; idempotente; só nas OS dele; dia e foto validados; permissão da empresa;
 *    usuário sem colaborador não lança) e vê SÓ as próprias (sem custo da OS);
 *  - a foto do cupom: o colaborador vê a dele; o escritório vê qualquer uma da empresa;
 *  - o escritório aprova (do bolso → UMA conta a pagar de reembolso ao colaborador, mesmo com dois cliques; pela
 *    empresa → só registra) ou recusa (motivo obrigatório); categoria financeira (de mesmo nome, criada, ligada pela
 *    empresa ou escolhida na hora); reembolsada quando a conta é paga;
 *  - as despesas da OS (o custo na OS), o sino (quem lança contas a pagar) e as permissões.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/app-campo-leva2-despesas-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { chaveHojeBR, inicioHojeBR } from "@/lib/fuso";
import { MSG_DESPESAS_DESLIGADAS, MSG_DESPESAS_DESLIGADAS_CORRIGIR, MSG_SEM_COLABORADOR, SEM_OS } from "@/lib/tecnico/despesas";

// Relógio fixo ao meio-dia de Brasília (15h UTC) do dia de HOJE no Brasil, andando normalmente (shouldAdvanceTime):
// as datas do teste são montadas uma vez ("hoje", "agora") e comparadas depois com o relógio. Rodando perto da
// meia-noite, o dia virava no meio da rodada e o teste falhava (falha de calendário, não do código).
vi.hoisted(() => {
  const noBrasil = new Date(Date.now() - 3 * 3_600_000);
  vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
  vi.setSystemTime(new Date(Date.UTC(noBrasil.getUTCFullYear(), noBrasil.getUTCMonth(), noBrasil.getUTCDate(), 15)));
});

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_app_campo_l2b_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
const comoTecnico = (tecnicoId: string | null = "t1", id = "uT", email = "joao@clima.com") => {
  sessao.atual = { user: { id, name: "João", email, empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId } };
};
const comoEscritorio = (permissoes: Permissoes = permissoesTotais(), id = "uA", empresaId = "e1") => {
  sessao.atual = { user: { id, name: "Ana", email: `${id}@clima.com`, empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, query = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${query}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  const tipo = res.headers.get("content-type") ?? "";
  return { status: res.status, tipo, json: tipo.includes("json") ? await res.json().catch(() => null) : null };
}
const FOTO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const HOJE = chaveHojeBR();
const despesa = (atividadeId: string, clientId: string, extra: Record<string, unknown> = {}) => ({
  id: randomUUID(), tipo: "despesa", atividadeId, em: new Date().toISOString(),
  dados: { clientId, categoria: "COMBUSTIVEL", valor: 187.4, data: HOJE, pagamento: "PROPRIO", foto: FOTO, ...extra },
});
const sync = async (operacoes: unknown[]) => (await chamar("tecnico/sync", "POST", {}, { operacoes })).json.resultados as any[];
const H = 3_600_000;

describe.skipIf(!URL_PG)("app de campo, leva 2 (PR B): despesas de campo (PostgreSQL real)", () => {
  let prisma: any;
  const hoje = inicioHojeBR();
  const minhas = async () => (await chamar("tecnico/despesas", "GET")).json;
  const idDe = async (clientId: string) => (await prisma.despesaCampo.findFirst({ where: { clientId }, select: { id: true } })).id as string;
  const aprovar = (id: string, corpo: unknown = {}) => chamar("despesas-campo/[id]/aprovar", "POST", { id }, corpo);
  const recusar = (id: string, corpo: unknown) => chamar("despesas-campo/[id]/recusar", "POST", { id }, corpo);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all([
      "tecnico/sync", "tecnico/despesas", "tecnico/despesas/[id]/foto", "despesas-campo", "despesas-campo/[id]/foto", "despesas-campo/[id]/aprovar",
      "despesas-campo/[id]/recusar", "despesas-campo/categorias", "ordens/[id]/despesas-campo", "alertas", "configuracoes",
    ].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" }] });
    // REEMBOLSO: este arquivo roda com "Quando reembolsar = na aprovação" (uma conta por despesa, vencendo no dia),
    // o mais perto do fluxo de antes; o agrupamento (padrão: junto com o salário) é provado em reembolso-pg.test.ts
    await prisma.configuracao.create({ data: { empresaId: "e1", reembolsoConfig: { quando: "NA_APROVACAO" } } });
    await prisma.usuario.createMany({ data: [
      { id: "uT", empresaId: "e1", nome: "João Silva", email: "joao@clima.com", senha: "x", role: "TECNICO" },
      { id: "uT2", empresaId: "e1", nome: "Maria Souza", email: "maria@clima.com", senha: "x", role: "TECNICO" },
      { id: "uX", empresaId: "e1", nome: "Sem colaborador", email: "solto@clima.com", senha: "x", role: "TECNICO" },
      { id: "uA", empresaId: "e1", nome: "Ana Escritório", email: "uA@clima.com", senha: "x" },
      { id: "uE2", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "1", telefone: "1", email: "joao@clima.com" },
      { id: "t2", empresaId: "e1", nome: "Maria Souza", cpf: "2", telefone: "2", email: "maria@clima.com" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "1" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" } });
    const os = (id: string, numero: string) => ({ id, empresaId: "e1", numero, clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Preventiva" });
    await prisma.ordemServico.createMany({ data: [os("osA", "OS-1"), os("osM", "OS-2"), os("osC", "OS-3")] });
    await prisma.atividadeOs.createMany({ data: [
      { id: "aA", empresaId: "e1", ordemServicoId: "osA", titulo: "Preventiva", tecnicoId: "t1", dataAgendada: new Date(hoje.getTime() + 9 * H), status: "EM_ANDAMENTO" },
      { id: "aM", empresaId: "e1", ordemServicoId: "osM", titulo: "Da Maria", tecnicoId: "t2", dataAgendada: new Date(hoje.getTime() + 9 * H), status: "EM_ANDAMENTO" },
      { id: "aC", empresaId: "e1", ordemServicoId: "osC", titulo: "Concluída", tecnicoId: "t1", dataAgendada: new Date(hoje.getTime() + 8 * H), status: "CONCLUIDA" },
    ] });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "cfV", empresaId: "e1", nome: "Veículos" }, { id: "cfEst", empresaId: "e1", nome: "ESTACIONAMENTO" }, { id: "cfX", empresaId: "e2", nome: "Da outra" },
    ] });
    // A conta única da empresa: a paga pela empresa vira conta já paga nela (decisão de 12/12)
    await prisma.contaBancaria.create({ data: { id: "cbUnica", empresaId: "e1", nome: "Caixa (fictício)", tipo: "CAIXINHA" } });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  describe("o técnico lança pela fila", () => {
    it("sem OS: grava com o colaborador, sem OS, pendente e com a foto; reenviar ou repetir o clientId não duplica", async () => {
      comoTecnico();
      const o = despesa(SEM_OS, "d1", { descricao: "  Abastecimento da van  " });
      expect((await sync([o]))[0]).toMatchObject({ ok: true, status: 201 });
      expect((await sync([o]))[0]).toMatchObject({ ok: true, repetida: true });
      expect((await sync([despesa(SEM_OS, "d1", { valor: 999 })]))[0]).toMatchObject({ ok: true, status: 200 });
      await Promise.all([1, 2, 3].map(() => sync([despesa(SEM_OS, "d2", { categoria: "PEDAGIO", valor: 12.5, pagamento: "EMPRESA" })])));
      const l = await prisma.despesaCampo.findMany({ where: { clientId: { in: ["d1", "d2"] } }, orderBy: { clientId: "asc" }, include: { foto: true } });
      expect(l.map((d: any) => [d.clientId, d.tecnicoId, d.usuarioId, d.ordemServicoId, d.atividadeId, d.categoria, Number(d.valor), d.pagamento, d.status, d.descricao])).toEqual([
        ["d1", "t1", "uT", null, null, "COMBUSTIVEL", 187.4, "PROPRIO", "PENDENTE", "Abastecimento da van"],
        ["d2", "t1", "uT", null, null, "PEDAGIO", 12.5, "EMPRESA", "PENDENTE", null],
      ]);
      expect(l[0].foto.conteudo).toBe(FOTO);
      // Descrição só de espaços: fica vazia (não grava texto em branco)
      expect((await sync([despesa(SEM_OS, "d0", { descricao: "   " })]))[0]).toMatchObject({ ok: true, status: 201 });
      expect((await prisma.despesaCampo.findFirst({ where: { clientId: "d0" } })).descricao).toBeNull();
      await prisma.despesaCampo.deleteMany({ where: { clientId: "d0" } });
    });
    it("da OS: liga à OS e à atividade (também com a atividade concluída); nunca na OS de outro técnico", async () => {
      comoTecnico();
      expect((await sync([despesa("aA", "d3", { categoria: "ESTACIONAMENTO", valor: 18, pagamento: "EMPRESA" })]))[0]).toMatchObject({ ok: true, status: 201 });
      expect((await sync([despesa("aC", "d4", { categoria: "ALIMENTACAO", valor: 35 })]))[0]).toMatchObject({ ok: true, status: 201 });
      expect((await sync([despesa("aM", "d5")]))[0]).toMatchObject({ ok: false, status: 403 });
      const d3 = await prisma.despesaCampo.findFirst({ where: { clientId: "d3" } });
      expect([d3.ordemServicoId, d3.atividadeId]).toEqual(["osA", "aA"]);
      expect(await prisma.despesaCampo.count({ where: { clientId: "d5" } })).toBe(0);
    });
    it("o servidor confere o dia, a foto e o formato; o mesmo clientId de outro colaborador é recusado", async () => {
      comoTecnico();
      const amanha = chaveHojeBR(1);
      expect((await sync([despesa(SEM_OS, "d6", { data: amanha })]))[0]).toMatchObject({ ok: false, status: 422 });
      expect((await sync([despesa(SEM_OS, "d7", { data: chaveHojeBR(-61) })]))[0]).toMatchObject({ ok: false, status: 422 });
      expect((await sync([despesa(SEM_OS, "d8", { foto: "data:image/png;base64,isto-nao-e-uma-imagem-de-verdade" })]))[0]).toMatchObject({ ok: false, status: 400 });
      expect((await sync([despesa(SEM_OS, "d9", { categoria: "OUTROS" })]))[0]).toMatchObject({ ok: false, status: 400 });
      comoTecnico("t2", "uT2", "maria@clima.com");
      expect((await sync([despesa(SEM_OS, "d1")]))[0]).toMatchObject({ ok: false, status: 409 });
      expect(await prisma.despesaCampo.count({ where: { clientId: { in: ["d6", "d7", "d8", "d9"] } } })).toBe(0);
    });
    it("a empresa desliga 'Lançar despesas pelo app': o app não lança; usuário sem colaborador também não", async () => {
      await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appLancarDespesas: false } });
      comoTecnico();
      expect((await sync([despesa(SEM_OS, "d10")]))[0]).toMatchObject({ ok: false, status: 403, erro: MSG_DESPESAS_DESLIGADAS });
      await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appLancarDespesas: true } });
      comoTecnico(null, "uX", "solto@clima.com");
      expect((await sync([despesa(SEM_OS, "d11")]))[0]).toMatchObject({ ok: false, status: 403, erro: MSG_SEM_COLABORADOR });
      expect(await minhas()).toEqual({ despesas: [], aviso: MSG_SEM_COLABORADOR });
      expect(await prisma.despesaCampo.count({ where: { clientId: { in: ["d10", "d11"] } } })).toBe(0);
    });
    it("colaborador ligado depois do login (sessão sem tecnicoId): acha pelo e-mail", async () => {
      comoTecnico(null);
      expect((await sync([despesa(SEM_OS, "d12", { valor: 9.9, categoria: "ALIMENTACAO" })]))[0]).toMatchObject({ ok: true, status: 201 });
      expect((await prisma.despesaCampo.findFirst({ where: { clientId: "d12" } })).tecnicoId).toBe("t1");
    });
  });

  describe("o técnico vê só as próprias", () => {
    it("'Minhas despesas': as do João, com a OS e a situação; nunca a da Maria, nem foto, nem custo da OS", async () => {
      comoTecnico("t2", "uT2", "maria@clima.com");
      await sync([despesa("aM", "dM", { categoria: "HOSPEDAGEM", valor: 220 })]);
      comoTecnico();
      const r = await minhas();
      expect(r.despesas.map((d: any) => d.clientId).sort()).toEqual(["d1", "d12", "d2", "d3", "d4"]);
      const d3 = r.despesas.find((d: any) => d.clientId === "d3");
      expect(d3).toEqual({ id: expect.any(String), clientId: "d3", categoria: "ESTACIONAMENTO", valor: 18, data: HOJE, pagamento: "EMPRESA", meio: null, descricao: null, osNumero: "OS-1", situacao: "PENDENTE", motivoRecusa: null, previsao: null, litros: null, veiculoId: null, veiculo: null }); // REEMBOLSO: pendente ainda não tem previsão
      expect(JSON.stringify(r)).not.toMatch(/data:image|contaPagar|custo/);
    });
    it("a foto: a própria sim; a da Maria não (não encontrada)", async () => {
      comoTecnico();
      const minha = await chamar("tecnico/despesas/[id]/foto", "GET", { id: await idDe("d1") });
      expect([minha.status, minha.tipo]).toEqual([200, "image/png"]);
      expect((await chamar("tecnico/despesas/[id]/foto", "GET", { id: await idDe("dM") })).status).toBe(404);
    });
    it("o modo técnico não usa as rotas do escritório", async () => {
      comoTecnico();
      expect((await chamar("despesas-campo", "GET")).status).toBe(403);
      expect((await chamar("despesas-campo/[id]/foto", "GET", { id: await idDe("dM") })).status).toBe(403);
      expect((await aprovar(await idDe("d1"))).status).toBe(403);
      expect((await recusar(await idDe("d1"), { motivo: "Eu mesmo" })).status).toBe(403);
      expect((await chamar("ordens/[id]/despesas-campo", "GET", { id: "osA" })).status).toBe(403);
      expect((await chamar("alertas", "GET")).json.despesasCampo).toBe(0);
    });
    it("nem com o Financeiro liberado: o técnico (modo técnico) não lê, não decide, não vê custo da OS nem o sino", async () => {
      comoTecnico();
      sessao.atual.user.permissoes = permissoesTotais();
      sessao.atual.user.role = "TECNICO";
      const bloqueadas = await Promise.all([
        chamar("despesas-campo", "GET"), chamar("despesas-campo/[id]/foto", "GET", { id: await idDe("dM") }), aprovar(await idDe("d1")),
        recusar(await idDe("d1"), { motivo: "Eu mesmo" }), chamar("despesas-campo/categorias", "GET"), chamar("despesas-campo/categorias", "PUT", {}, { mapa: {} }),
        chamar("ordens/[id]/despesas-campo", "GET", { id: "osA" }),
      ]);
      expect(bloqueadas.map((r) => r.status)).toEqual([403, 403, 403, 403, 403, 403, 403]);
      expect((await chamar("alertas", "GET")).json.despesasCampo).toBe(0);
      expect((await prisma.despesaCampo.findFirst({ where: { clientId: "d1" } })).status).toBe("PENDENTE");
    });
  });

  describe("o escritório decide", () => {
    it("lista as pendentes (padrão) com colaborador e OS, sem foto; o sino conta para quem lança contas a pagar", async () => {
      comoEscritorio();
      const r = await chamar("despesas-campo", "GET");
      expect(r.json.despesas).toHaveLength(6);
      const d3 = r.json.despesas.find((d: any) => d.categoria === "ESTACIONAMENTO");
      expect(d3).toMatchObject({ colaborador: "João Silva", categoriaNome: "Estacionamento", valor: 18, pagamento: "EMPRESA", os: { id: "osA", numero: "OS-1" }, status: "PENDENTE", contaPagar: null });
      expect(JSON.stringify(r.json)).not.toMatch(/data:image/);
      const foto = await chamar("despesas-campo/[id]/foto", "GET", { id: await idDe("dM") });
      expect(foto.status).toBe(200);
      expect((await chamar("alertas", "GET")).json.despesasCampo).toBe(6);
      comoEscritorio(montarPermissoes({ financeiro: ["visualizar"] } as never));
      expect((await chamar("alertas", "GET")).json.despesasCampo).toBe(0);
      expect((await chamar("despesas-campo", "GET")).status).toBe(200);
      expect((await aprovar(await idDe("d3"))).status).toBe(403);
      expect((await recusar(await idDe("d3"), { motivo: "Sem permissão para esta ação. Fale com o administrador." })).status).toBe(403);
      comoEscritorio(permissoesTotais(), "uE2", "e2");
      expect((await chamar("despesas-campo", "GET")).json.despesas).toEqual([]);
      expect((await aprovar(await idDe("d3"))).status).toBe(404);
      expect((await chamar("despesas-campo/[id]/foto", "GET", { id: await idDe("d3") })).status).toBe(404);
    });
    it("paga pela empresa: aprovar cria UMA conta a pagar JÁ PAGA na conta da empresa, ligada à despesa (decisão de 12/12)", async () => {
      comoEscritorio();
      const contas = await prisma.contaPagar.count();
      const r = await aprovar(await idDe("d3"));
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      expect(r.json.reembolso).toBeNull();
      const d = await prisma.despesaCampo.findFirst({ where: { clientId: "d3" } });
      expect([d.status, d.decididoPorId, !!d.decididoEm, d.contaPagarId, d.contaBancariaId]).toEqual(["APROVADA", "uA", true, r.json.contaPagarId, "cbUnica"]);
      expect(await prisma.contaPagar.count()).toBe(contas + 1);
      const conta = await prisma.contaPagar.findUnique({ where: { id: r.json.contaPagarId } });
      expect([conta.status, conta.tecnicoId, conta.contaBancariaId, Number(conta.saldoRestante)]).toEqual(["PAGO_TOTAL", null, "cbUnica", 0]);
    });
    it("do bolso: gera UMA conta a pagar de reembolso ao colaborador, no dia da regra da empresa (dois cliques não geram duas)", async () => {
      comoEscritorio();
      const id = await idDe("d1");
      // REEMBOLSO: o vencimento não é mais pedido na aprovação: vem da regra da empresa (aqui, "na aprovação" = hoje)
      const venc = HOJE;
      const rs = await Promise.all([aprovar(id), aprovar(id), aprovar(id)]);
      expect(rs.map((r) => r.status).sort()).toEqual([200, 409, 409]);
      const contas = await prisma.contaPagar.findMany({ where: { tecnicoId: "t1" } });
      expect(contas).toHaveLength(1);
      const c = contas[0];
      expect([c.fornecedor, c.tecnicoId, Number(c.valorTotal), Number(c.saldoRestante), Number(c.valorPago), c.status, c.dataVencimento.toISOString().slice(0, 10)])
        .toEqual(["João Silva", "t1", 187.4, 187.4, 0, "PENDENTE", venc]);
      expect(c.descricao).toBe(`Reembolso – despesa de campo · Combustível · ${HOJE.split("-").reverse().join("/")} · Abastecimento da van`);
      expect(c.numero).toMatch(/\S/);
      // Nenhuma categoria ligada nem de mesmo nome: criou "Combustível"
      expect((await prisma.categoriaFinanceira.findUnique({ where: { id: c.categoriaId } })).nome).toBe("Combustível");
      // REEMBOLSO: a despesa aponta para a conta do reembolso pela ligação nova (a 1-1 antiga fica para as de antes)
      expect((await prisma.despesaCampo.findFirst({ where: { clientId: "d1" } })).reembolsoContaId).toBe(c.id);
      expect(await prisma.categoriaFinanceira.count({ where: { empresaId: "e1", nome: "Combustível" } })).toBe(1);
    });
    it("categorias: a de mesmo nome já existente; a ligada pela empresa; a escolhida na hora", async () => {
      comoEscritorio();
      // Alimentação: ligada a "Veículos" pela empresa (o padrão que a empresa trocou)
      expect((await chamar("despesas-campo/categorias", "PUT", {}, { mapa: { ALIMENTACAO: "cfX" } })).status).toBe(400); // de outra empresa
      expect((await chamar("despesas-campo/categorias", "PUT", {}, { mapa: { ALIMENTACAO: "cfV" } })).status).toBe(200);
      const tela = (await chamar("despesas-campo/categorias", "GET")).json;
      expect(tela.efetivas).toMatchObject({ ALIMENTACAO: "cfV", ESTACIONAMENTO: "cfEst", PEDAGIO: null });
      await aprovar(await idDe("d4"));
      expect((await prisma.contaPagar.findFirst({ where: { despesasReembolso: { some: { clientId: "d4" } } } })).categoriaId).toBe("cfV");
      // Escolhida só nesta aprovação (o padrão continua; vale para a conta própria — aqui "na aprovação")
      await aprovar(await idDe("d12"), { categoriaId: "cfEst" });
      expect((await prisma.contaPagar.findFirst({ where: { despesasReembolso: { some: { clientId: "d12" } } } })).categoriaId).toBe("cfEst");
      expect((await chamar("despesas-campo/categorias", "GET")).json.efetivas.ALIMENTACAO).toBe("cfV");
      // A tela geral de Configurações manda a configuração inteira de volta: não sobrescreve o mapa (rota própria)
      const cfg = (await chamar("configuracoes", "GET")).json;
      expect((await chamar("configuracoes", "PUT", {}, { ...cfg, despesasCampoCategorias: {} })).status).toBe(200);
      expect((await chamar("despesas-campo/categorias", "GET")).json.mapa).toEqual({ ALIMENTACAO: "cfV" });
      // A de mesmo nome (sem diferença de maiúsculas): ESTACIONAMENTO
      comoTecnico();
      await sync([despesa(SEM_OS, "d13", { categoria: "ESTACIONAMENTO", valor: 7 })]);
      comoEscritorio();
      await aprovar(await idDe("d13"));
      expect((await prisma.contaPagar.findFirst({ where: { despesasReembolso: { some: { clientId: "d13" } } } })).categoriaId).toBe("cfEst");
    });
    it("recusar pede motivo; o colaborador lê o motivo; decidida não muda mais", async () => {
      comoEscritorio();
      const id = await idDe("dM");
      expect((await recusar(id, { motivo: "  " })).status).toBe(400);
      expect((await recusar(id, {})).status).toBe(400);
      expect((await recusar(id, { motivo: "  Cupom ilegível: tire outra foto.  " })).status).toBe(200);
      expect((await recusar(id, { motivo: "De novo" })).status).toBe(409);
      expect((await aprovar(id)).status).toBe(409);
      expect(await aprovar(id)).toMatchObject({ status: 409, json: { erro: "Esta despesa já foi decidida. Atualize a página." } }); // não pede vencimento de quem já foi decidida
      expect(await prisma.contaPagar.count({ where: { tecnicoId: "t2" } })).toBe(0);
      comoTecnico("t2", "uT2", "maria@clima.com");
      expect((await minhas()).despesas).toEqual([expect.objectContaining({ clientId: "dM", situacao: "RECUSADA", motivoRecusa: "Cupom ilegível: tire outra foto." })]);
    });
    it("o colaborador vê 'Aprovada' e, com a conta paga, 'Reembolsada'; a paga pela empresa fica 'Aprovada'", async () => {
      comoTecnico();
      const sit = async () => Object.fromEntries((await minhas()).despesas.map((d: any) => [d.clientId, d.situacao]));
      expect(await sit()).toMatchObject({ d1: "APROVADA", d3: "APROVADA", d2: "PENDENTE" });
      await prisma.contaPagar.updateMany({ where: { despesasReembolso: { some: { clientId: "d1" } } }, data: { status: "PAGO_TOTAL" } });
      expect(await sit()).toMatchObject({ d1: "REEMBOLSADA", d3: "APROVADA" });
    });
    it("filtros e as despesas da OS (o custo na OS); outra empresa não encontra a OS", async () => {
      comoEscritorio();
      const st = async (s: string) => (await chamar("despesas-campo", "GET", {}, undefined, `?status=${s}`)).json.despesas.length;
      expect([await st("PENDENTE"), await st("APROVADA"), await st("RECUSADA"), await st("TODAS"), await st("lixo")]).toEqual([1, 5, 1, 7, 1]);
      const os = await chamar("ordens/[id]/despesas-campo", "GET", { id: "osA" });
      expect(os.json.despesas.map((d: any) => [d.categoria, d.status])).toEqual([["ESTACIONAMENTO", "APROVADA"]]);
      expect((await chamar("ordens/[id]/despesas-campo", "GET", { id: "osM" })).json.despesas.map((d: any) => d.status)).toEqual(["RECUSADA"]);
      expect((await chamar("alertas", "GET")).json.despesasCampo).toBe(1);
      comoEscritorio(permissoesTotais(), "uE2", "e2");
      expect((await chamar("ordens/[id]/despesas-campo", "GET", { id: "osA" })).status).toBe(404);
    });
  });

  /* ═════════════ D7 (App pronto pra janeiro 2): corrigir e excluir enquanto o escritório não decidiu ═════════════ */
  describe("D7: o colaborador corrige ou exclui antes da decisão (com trilha)", () => {
    const editar = (clientId: string, extra: Record<string, unknown> = {}, atividadeId = "sem-os") => ({
      id: randomUUID(), tipo: "despesaEditar", atividadeId, em: new Date().toISOString(),
      dados: { clientId, categoria: "COMBUSTIVEL", valor: 187.4, data: HOJE, pagamento: "PROPRIO", ...extra },
    });
    const excluir = (clientId: string, atividadeId = "sem-os") => ({ id: randomUUID(), tipo: "despesaExcluir", atividadeId, em: new Date().toISOString(), dados: { clientId } });
    const trilha = async (clientId: string) => (await prisma.despesaCampoHistorico.findMany({ where: { clientId }, orderBy: { criadoEm: "asc" } })).map((h: any) => [h.acao, h.detalhes, h.usuarioId, h.tecnicoId]);

    it("corrige (também sem OS e com a despesa da OS); grava o que mudou; reenviar ou corrigir para o mesmo não grava de novo", async () => {
      comoTecnico();
      await sync([despesa("sem-os", "e7a", { descricao: "Posto" }), despesa("aA", "e7b", { categoria: "PEDAGIO", valor: 12.5, pagamento: "EMPRESA" })]);
      const op = editar("e7a", { valor: 178.9, descricao: "Posto Shell" });
      const [r] = await sync([op]);
      expect(r).toMatchObject({ ok: true, status: 200, dados: { mudou: true } });
      expect(await sync([op])).toMatchObject([{ ok: true }]); // a mesma operação: idempotente
      expect((await sync([editar("e7a", { valor: 178.9, descricao: "Posto Shell" })]))[0]).toMatchObject({ ok: true, dados: { mudou: false } });
      const d = await prisma.despesaCampo.findFirst({ where: { clientId: "e7a" } });
      expect([Number(d.valor), d.descricao, d.status]).toEqual([178.9, "Posto Shell", "PENDENTE"]);
      expect(await trilha("e7a")).toEqual([["EDITADA", "Valor: R$ 187,40 → R$ 178,90 · Descrição: “Posto” → “Posto Shell”", "uT", "t1"]]);
      // a da OS: pela fila da atividade (atrás do lançamento), troca a foto e o pagamento; continua na OS
      const NOVA = FOTO.replace("ggg==", "ggA==");
      expect((await sync([editar("e7b", { categoria: "PEDAGIO", valor: 12.5, pagamento: "PROPRIO", foto: NOVA }, "aA")]))[0]).toMatchObject({ ok: true });
      const b = await prisma.despesaCampo.findFirst({ where: { clientId: "e7b" }, include: { foto: true } });
      expect([b.pagamento, b.ordemServicoId, b.foto.conteudo]).toEqual(["PROPRIO", "osA", NOVA]);
      expect((await trilha("e7b"))[0][1]).toBe("Pagamento: Cartão ou dinheiro da empresa → Do meu bolso · Foto do cupom trocada");
      // o escritório vê o que mudou, na despesa
      comoEscritorio();
      const lista = (await chamar("despesas-campo", "GET")).json.despesas;
      expect(lista.find((x: any) => x.id === d.id).correcoes).toEqual([{ em: expect.any(String), detalhes: "Valor: R$ 187,40 → R$ 178,90 · Descrição: “Posto” → “Posto Shell”" }]);
    });

    it("fotos fora do banco (b): com armazenamento, a foto NOVA do cupom vai para ele; a correção com a mesma foto não troca; com outra, troca", async () => {
      const { definirArmazenamento } = await import("@/lib/arquivos/armazenamento");
      const { armazenamentoEmMemoria } = await import("@/lib/arquivos/memoria");
      const mem = armazenamentoEmMemoria();
      definirArmazenamento(mem);
      const bytes = (u: string) => Buffer.from(u.split(",")[1], "base64");
      try {
        comoTecnico();
        expect((await sync([despesa("sem-os", "e7s")]))[0]).toMatchObject({ ok: true });
        const f = (await prisma.despesaCampo.findFirst({ where: { clientId: "e7s" }, include: { foto: true } })).foto;
        expect([f.conteudo, f.arquivoPendente]).toEqual(["", false]);
        expect(f.chaveArquivo).toMatch(/^e1\/despesa-cupom\//);
        expect(Buffer.from(mem.arquivos.get(f.chaveArquivo)!.bytes).equals(bytes(FOTO))).toBe(true);
        // o técnico e o escritório veem a mesma imagem
        const id = await idDe("e7s");
        expect((await chamar("tecnico/despesas/[id]/foto", "GET", { id })).tipo).toBe("image/png");
        comoEscritorio();
        expect((await chamar("despesas-campo/[id]/foto", "GET", { id })).tipo).toBe("image/png");
        // corrigir mandando a MESMA foto (o app reenvia a que tem): nada muda, nada novo no armazenamento
        comoTecnico();
        const antes = mem.arquivos.size;
        expect((await sync([editar("e7s", { foto: FOTO })]))[0]).toMatchObject({ ok: true, dados: { mudou: false } });
        expect(mem.arquivos.size).toBe(antes);
        // outra foto: troca (chave nova), e a trilha diz
        const NOVA = FOTO.replace("ggg==", "ggA==");
        expect((await sync([editar("e7s", { foto: NOVA })]))[0]).toMatchObject({ ok: true, dados: { mudou: true } });
        const g = (await prisma.despesaCampo.findFirst({ where: { clientId: "e7s" }, include: { foto: true } })).foto;
        expect(g.chaveArquivo).not.toBe(f.chaveArquivo);
        expect(Buffer.from(mem.arquivos.get(g.chaveArquivo)!.bytes).equals(bytes(NOVA))).toBe(true);
        expect((await trilha("e7s"))[0][1]).toBe("Foto do cupom trocada");
        // linha adulterada com chave de outra empresa: nunca é servida
        await prisma.despesaCampoFoto.update({ where: { despesaId: id }, data: { chaveArquivo: g.chaveArquivo.replace(/^e1\//, "e2/") }, select: { despesaId: true } });
        comoEscritorio();
        expect((await chamar("despesas-campo/[id]/foto", "GET", { id })).status).toBe(404);
      } finally {
        definirArmazenamento(undefined);
      }
      // sem armazenamento: fica no banco, marcada para migrar
      comoTecnico();
      await sync([despesa("sem-os", "e7t")]);
      const b = (await prisma.despesaCampo.findFirst({ where: { clientId: "e7t" }, include: { foto: true } })).foto;
      expect([b.conteudo, b.chaveArquivo, b.arquivoPendente]).toEqual([FOTO, null, true]);
    });

    it("as regras: só a sua; a decidida não muda (aprovada ou recusada); o dia novo também precisa valer; Outros pede a descrição", async () => {
      comoTecnico();
      await sync([despesa("sem-os", "e7c"), despesa("sem-os", "e7d")]);
      comoTecnico("t2", "uT2", "maria@clima.com");
      expect((await sync([editar("e7c", { valor: 1 })]))[0]).toMatchObject({ ok: false, status: 403, erro: "Só quem lançou corrige ou exclui a despesa." });
      expect((await sync([excluir("e7c")]))[0]).toMatchObject({ ok: false, status: 403 });
      comoEscritorio();
      expect((await recusar(await idDe("e7c"), { motivo: "Cupom ilegível" })).status).toBe(200);
      expect((await aprovar(await idDe("e7d"))).status).toBe(200);
      comoTecnico();
      for (const cid of ["e7c", "e7d"]) {
        expect((await sync([editar(cid, { valor: 1 })]))[0]).toMatchObject({ ok: false, status: 409, erro: "O escritório já decidiu esta despesa: não dá mais para corrigir nem excluir." });
        expect((await sync([excluir(cid)]))[0]).toMatchObject({ ok: false, status: 409 });
        // "corrigir" sem mudar nada também é recusado (não responde "ok" para a decidida)
        expect((await sync([editar(cid)]))[0]).toMatchObject({ ok: false, status: 409 });
      }
      expect(Number((await prisma.despesaCampo.findFirst({ where: { clientId: "e7d" } })).valor)).toBe(187.4);
      await sync([despesa("sem-os", "e7e")]);
      expect((await sync([editar("e7e", { data: chaveHojeBR(-90) })]))[0]).toMatchObject({ ok: false, status: 422 });
      expect((await sync([editar("e7e", { data: chaveHojeBR(1) })]))[0]).toMatchObject({ ok: false, status: 422 });
      expect((await sync([editar("e7e", { categoria: "OUTROS" })]))[0]).toMatchObject({ ok: false, status: 400 });
      expect((await sync([editar("nao-existe")]))[0]).toMatchObject({ ok: false, status: 404 });
      expect(await trilha("e7c")).toEqual([]);
    });

    it("corrigida entre a tela do escritório e o clique: a aprovação usa o que está gravado AGORA (virou 'do bolso': já sai o reembolso com o valor corrigido)", async () => {
      // REEMBOLSO: antes a aprovação de "pela empresa" que virava "do bolso" falhava por falta do vencimento; agora o dia
      // do reembolso vem da regra da empresa, então ela simplesmente gera o reembolso com o valor gravado
      comoTecnico();
      await sync([despesa("sem-os", "e7f", { pagamento: "EMPRESA", valor: 50 })]);
      const id = await idDe("e7f");
      await sync([editar("e7f", { pagamento: "PROPRIO", valor: 45 })]);
      comoEscritorio();
      const ok = await aprovar(id);
      expect(ok.status).toBe(200);
      const conta = await prisma.contaPagar.findUnique({ where: { id: ok.json.contaPagarId } });
      expect([Number(conta.valorTotal), conta.tecnicoId, conta.reembolsoTipo]).toEqual([45, "t1", "AVULSO"]);
    });

    it("exclui: sai da lista do app, do escritório e do sino; a trilha guarda o que era; um reenvio atrasado do lançamento não a traz de volta", async () => {
      comoTecnico();
      const lanc = despesa("sem-os", "e7g", { categoria: "ESTACIONAMENTO", valor: 22, descricao: "Shopping" });
      await sync([lanc]);
      comoEscritorio();
      const sinoAntes = (await chamar("alertas", "GET")).json.despesasCampo;
      comoTecnico();
      const op = excluir("e7g");
      expect((await sync([op]))[0]).toMatchObject({ ok: true });
      expect((await sync([excluir("e7g")]))[0]).toMatchObject({ ok: true }); // de novo: nada a fazer
      expect(await prisma.despesaCampo.count({ where: { clientId: "e7g" } })).toBe(0);
      expect((await minhas()).despesas.map((d: any) => d.clientId)).not.toContain("e7g");
      // o lançamento reenviado depois (outra operação, o mesmo clientId): não volta
      expect((await sync([{ ...lanc, id: randomUUID() }]))[0]).toMatchObject({ ok: true, dados: { repetida: true } });
      expect(await prisma.despesaCampo.count({ where: { clientId: "e7g" } })).toBe(0);
      expect((await sync([editar("e7g")]))[0]).toMatchObject({ ok: false, status: 404, erro: "Esta despesa foi excluída." });
      expect(await trilha("e7g")).toEqual([["EXCLUIDA", `Estacionamento · R$ 22,00 · ${HOJE.split("-").reverse().join("/")} · Do meu bolso · Shopping`, "uT", "t1"]]);
      comoEscritorio();
      expect((await chamar("alertas", "GET")).json.despesasCampo).toBe(sinoAntes - 1);
      const ex = (await chamar("despesas-campo", "GET", {}, undefined, "?status=EXCLUIDAS")).json;
      expect(ex.despesas).toEqual([]);
      expect(ex.excluidas[0]).toMatchObject({ colaborador: "João Silva", detalhes: expect.stringContaining("Estacionamento · R$ 22,00") });
      // outra empresa não vê
      comoEscritorio(permissoesTotais(), "uE2", "e2");
      expect((await chamar("despesas-campo", "GET", {}, undefined, "?status=EXCLUIDAS")).json.excluidas).toEqual([]);
    });

    it("N2 (decisão do Edione): com 'Lançar despesas' desligado, o app também não corrige nem exclui (mensagem clara); religado, volta", async () => {
      comoTecnico();
      await sync([despesa("sem-os", "n2a", { valor: 50 }), despesa("aA", "n2b", { valor: 60 })]);
      await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appLancarDespesas: false } });
      try {
        expect((await sync([editar("n2a", { valor: 45 })]))[0]).toMatchObject({ ok: false, status: 403, erro: MSG_DESPESAS_DESLIGADAS_CORRIGIR });
        expect((await sync([excluir("n2b", "aA")]))[0]).toMatchObject({ ok: false, status: 403, erro: MSG_DESPESAS_DESLIGADAS_CORRIGIR });
        // nada mudou e nada saiu; a lista do app (só leitura) continua com as duas
        expect((await prisma.despesaCampo.findMany({ where: { clientId: { in: ["n2a", "n2b"] } }, orderBy: { clientId: "asc" } })).map((d: any) => Number(d.valor))).toEqual([50, 60]);
        expect(await trilha("n2a")).toEqual([]);
        expect((await minhas()).despesas.filter((d: any) => d.clientId.startsWith("n2")).map((d: any) => d.clientId).sort()).toEqual(["n2a", "n2b"]);
      } finally {
        await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appLancarDespesas: true } });
      }
      expect((await sync([editar("n2a", { valor: 45 })]))[0]).toMatchObject({ ok: true, dados: { mudou: true } });
    });

    it("corrigir e aprovar ao mesmo tempo: uma das duas vale inteira (nunca a conta com um valor e a despesa com outro)", async () => {
      const { editarDespesa, aprovarDespesa } = await import("@/lib/execucao/despesas");
      const { atorDaSessao } = await import("@/lib/execucao/contexto");
      comoTecnico();
      const ator = atorDaSessao(sessao.atual);
      for (let i = 0; i < 6; i++) {
        const cid = `e7h${i}`;
        await sync([despesa("sem-os", cid, { valor: 100 })]);
        const id = await idDe(cid);
        // as duas de verdade ao mesmo tempo (sem a sessão do teste no meio), alternando quem sai primeiro
        const dados = { clientId: cid, categoria: "COMBUSTIVEL" as const, valor: 80, data: HOJE, pagamento: "PROPRIO" as const };
        const corr = () => editarDespesa(ator, dados);
        const apr = () => aprovarDespesa("e1", id, "uA");
        const [a, b] = await Promise.all(i % 2 ? [corr(), apr()] : [apr(), corr()]);
        const [rc, ra] = i % 2 ? [a, b] : [b, a];
        expect(ra.ok).toBe(true);
        const d = await prisma.despesaCampo.findUnique({ where: { id }, include: { reembolsoConta: true } });
        expect(d.status).toBe("APROVADA");
        expect(Number(d.reembolsoConta.valorTotal)).toBe(Number(d.valor));
        // a correção passou (antes da aprovação: a conta é de 80) ou foi recusada (depois: fica 100)
        expect(Number(d.valor)).toBe(rc.ok ? 80 : 100);
        if (!rc.ok) expect(rc.status).toBe(409);
      }
    });
  });
});
