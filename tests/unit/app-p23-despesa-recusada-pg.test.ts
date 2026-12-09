/**
 * P-23 (varredura g4-23): corrigir e reenviar pelo app a despesa que o escritório RECUSOU — fila real (POST
 * /api/tecnico/sync), Prisma real, PostgreSQL real. Prova:
 *  - recusada → corrigida e reenviada → "a decidir" (PENDENTE, sem o motivo, quem e quando da recusa: como uma nova);
 *    o histórico guarda quem reenviou, quando, o que mudou e a recusa anterior (quem, quando e o motivo);
 *  - o escritório a vê de volta nas pendentes, no sino e com a correção, pelas rotas de sempre, e decide de novo;
 *  - o reenvio repetido pela fila não grava de novo; sem nenhuma mudança, não reenvia;
 *  - a aprovada não volta; a de outro técnico não; com "Lançar despesas" desligado, não;
 *  - a correção comum (despesaEditar) continua sem mexer na recusada.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/app-p23-despesa-recusada-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";
import { chaveHojeBR, inicioHojeBR } from "@/lib/fuso";
import {
  MSG_DESPESA_DECIDIDA_CORRIGIR, MSG_DESPESA_DE_OUTRO, MSG_DESPESAS_DESLIGADAS_CORRIGIR, MSG_REENVIO_APROVADA, MSG_REENVIO_SEM_MUDANCA, SEM_OS,
} from "@/lib/tecnico/despesas";

vi.hoisted(() => {
  const noBrasil = new Date(Date.now() - 3 * 3_600_000);
  vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
  vi.setSystemTime(new Date(Date.UTC(noBrasil.getUTCFullYear(), noBrasil.getUTCMonth(), noBrasil.getUTCDate(), 15)));
});

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_p23_despesa_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
const comoTecnico = (tecnicoId = "t1", id = "uT", email = "joao@clima.com") => {
  sessao.atual = { user: { id, name: "João", email, empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId } };
};
const comoEscritorio = () => {
  sessao.atual = { user: { id: "uA", name: "Ana", email: "uA@clima.com", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, query = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${query}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  const tipo = res.headers.get("content-type") ?? "";
  return { status: res.status, json: tipo.includes("json") ? await res.json().catch(() => null) : null };
}
const FOTO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const FOTO_NOVA = FOTO.replace("ggg==", "ggA==");
const HOJE = chaveHojeBR();
const HOJE_BR = HOJE.split("-").reverse().join("/");
const sync = async (operacoes: unknown[]) => (await chamar("tecnico/sync", "POST", {}, { operacoes })).json.resultados as any[];
const lancar = (clientId: string, extra: Record<string, unknown> = {}, atividadeId = SEM_OS) => ({
  id: randomUUID(), tipo: "despesa", atividadeId, em: new Date().toISOString(),
  dados: { clientId, categoria: "ALIMENTACAO", valor: 62.5, data: HOJE, pagamento: "PROPRIO", foto: FOTO, descricao: "Almoço", ...extra },
});
const reenviar = (clientId: string, extra: Record<string, unknown> = {}, atividadeId = SEM_OS) => ({
  id: randomUUID(), tipo: "despesaReenviar", atividadeId, em: new Date().toISOString(),
  dados: { clientId, categoria: "ALIMENTACAO", valor: 62.5, data: HOJE, pagamento: "PROPRIO", descricao: "Almoço", ...extra },
});
const editar = (clientId: string, extra: Record<string, unknown> = {}) => ({ ...reenviar(clientId, extra), tipo: "despesaEditar" });
const H = 3_600_000;

describe.skipIf(!URL_PG)("P-23: corrigir e reenviar a despesa recusada (PostgreSQL real)", () => {
  let prisma: any;
  const idDe = async (clientId: string) => (await prisma.despesaCampo.findFirst({ where: { clientId }, select: { id: true } })).id as string;
  const linha = (clientId: string) => prisma.despesaCampo.findFirst({ where: { clientId }, include: { foto: true } });
  const trilha = async (clientId: string) => (await prisma.despesaCampoHistorico.findMany({ where: { clientId }, orderBy: { criadoEm: "asc" } })).map((h: any) => [h.acao, h.detalhes, h.usuarioId, h.tecnicoId]);
  const recusar = async (clientId: string, motivo: string) => { comoEscritorio(); expect((await chamar("despesas-campo/[id]/recusar", "POST", { id: await idDe(clientId) }, { motivo })).status).toBe(200); };
  const aprovar = async (clientId: string) => { comoEscritorio(); return chamar("despesas-campo/[id]/aprovar", "POST", { id: await idDe(clientId) }, {}); };
  const minhas = async () => (await chamar("tecnico/despesas", "GET")).json.despesas as any[];

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["tecnico/sync", "tecnico/despesas", "despesas-campo", "despesas-campo/[id]/aprovar", "despesas-campo/[id]/recusar", "alertas"]
      .map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", reembolsoConfig: { quando: "NA_APROVACAO" } } });
    await prisma.usuario.createMany({ data: [
      { id: "uT", empresaId: "e1", nome: "João Silva", email: "joao@clima.com", senha: "x", role: "TECNICO" },
      { id: "uT2", empresaId: "e1", nome: "Maria Souza", email: "maria@clima.com", senha: "x", role: "TECNICO" },
      { id: "uA", empresaId: "e1", nome: "Ana Escritório", email: "uA@clima.com", senha: "x" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "1", telefone: "1", email: "joao@clima.com" },
      { id: "t2", empresaId: "e1", nome: "Maria Souza", cpf: "2", telefone: "2", email: "maria@clima.com" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "1" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" } });
    await prisma.ordemServico.create({ data: { id: "osA", empresaId: "e1", numero: "OS-1", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Preventiva" } });
    await prisma.atividadeOs.create({ data: { id: "aA", empresaId: "e1", ordemServicoId: "osA", titulo: "Preventiva", tecnicoId: "t1", dataAgendada: new Date(inicioHojeBR().getTime() + 9 * H), status: "EM_ANDAMENTO" } });
    await prisma.categoriaFinanceira.create({ data: { id: "cfA", empresaId: "e1", nome: "Alimentação" } });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("recusada → corrigida e reenviada → a decidir, como uma nova; o histórico guarda quem, quando, o que mudou e a recusa anterior", async () => {
    comoTecnico();
    expect((await sync([lancar("r1")]))[0]).toMatchObject({ ok: true, status: 201 });
    await recusar("r1", "Almoço acima do limite sem justificativa.");
    const recusada = await linha("r1");
    expect([recusada.status, recusada.decididoPorId]).toEqual(["RECUSADA", "uA"]);

    comoTecnico();
    const op = reenviar("r1", { valor: 45, descricao: "Almoço com o cliente, nota em anexo" });
    expect((await sync([op]))[0]).toMatchObject({ ok: true, status: 200, dados: { mudou: true } });
    const d = await linha("r1");
    expect([d.status, d.motivoRecusa, d.decididoPorId, d.decididoEm, Number(d.valor), d.descricao, d.foto.conteudo]).toEqual(
      ["PENDENTE", null, null, null, 45, "Almoço com o cliente, nota em anexo", FOTO]);
    // o histórico: quem (usuário e colaborador), o que mudou e a recusa anterior (quem, quando e o motivo)
    const t = await trilha("r1");
    expect(t).toHaveLength(1);
    expect(t[0][0]).toBe("EDITADA");
    expect(t[0][2]).toBe("uT");
    expect(t[0][3]).toBe("t1");
    expect(t[0][1]).toMatch(new RegExp(`^Reenviada depois da recusa \\(Ana Escritório, ${HOJE_BR.replace(/\//g, "\\/")} \\d{2}:\\d{2}\\): “Almoço acima do limite sem justificativa\\.” · `));
    expect(t[0][1].split(" · ").slice(1)).toEqual(["Valor: R$ 62,50 → R$ 45,00", "Descrição: “Almoço” → “Almoço com o cliente, nota em anexo”"]);
    // quando: a hora do histórico (o relógio do banco; o Date do teste é falso, o performance não)
    const h = await prisma.despesaCampoHistorico.findFirst({ where: { clientId: "r1" } });
    expect(Math.abs(h.criadoEm.getTime() - (performance.timeOrigin + performance.now()))).toBeLessThan(60_000);

    // o app: "a decidir", sem o motivo
    expect((await minhas()).find((x) => x.clientId === "r1")).toMatchObject({ situacao: "PENDENTE", motivoRecusa: null, valor: 45 });
    // a fila manda o mesmo reenvio de novo: ok, nada novo no histórico
    expect((await sync([op]))[0]).toMatchObject({ ok: true });
    expect((await sync([reenviar("r1", { valor: 45, descricao: "Almoço com o cliente, nota em anexo" })]))[0]).toMatchObject({ ok: true, dados: { mudou: false } });
    expect(await trilha("r1")).toHaveLength(1);

    // o escritório, pelas rotas de sempre: pendente, no sino, com a correção (e a recusa anterior nela); decide de novo
    comoEscritorio();
    const pendentes = (await chamar("despesas-campo", "GET")).json.despesas;
    const doEscritorio = pendentes.find((x: any) => x.id === d.id);
    expect(doEscritorio).toMatchObject({ status: "PENDENTE", motivoRecusa: null, decididoPor: null, decididoEm: null, valor: 45 });
    expect(doEscritorio.correcoes).toEqual([{ em: expect.any(String), detalhes: t[0][1] }]);
    expect((await chamar("alertas", "GET")).json.despesasCampo).toBe(1);
    const ap = await aprovar("r1");
    expect(ap.status).toBe(200);
    const aprovada = await prisma.despesaCampo.findFirst({ where: { clientId: "r1" }, include: { reembolsoConta: true } });
    expect([aprovada.status, aprovada.decididoPorId]).toEqual(["APROVADA", "uA"]);
    expect(Number(aprovada.reembolsoConta.valorTotal)).toBe(45);
  });

  it("a aprovada não pode ser reenviada (nem a reembolsada): nada muda", async () => {
    comoTecnico();
    await sync([lancar("r2")]);
    expect((await aprovar("r2")).status).toBe(200);
    comoTecnico();
    const r = (await sync([reenviar("r2", { valor: 10 })]))[0];
    expect(r).toMatchObject({ ok: false, status: 409, erro: MSG_REENVIO_APROVADA });
    const d = await linha("r2");
    expect([d.status, Number(d.valor), d.decididoPorId]).toEqual(["APROVADA", 62.5, "uA"]);
    expect(await trilha("r2")).toEqual([]);
  });

  it("outro técnico não reenvia a recusada do João; o João sim", async () => {
    comoTecnico();
    await sync([lancar("r3")]);
    await recusar("r3", "Cupom ilegível.");
    comoTecnico("t2", "uT2", "maria@clima.com");
    expect((await sync([reenviar("r3", { valor: 30 })]))[0]).toMatchObject({ ok: false, status: 403, erro: MSG_DESPESA_DE_OUTRO });
    const d = await linha("r3");
    expect([d.status, d.motivoRecusa, Number(d.valor)]).toEqual(["RECUSADA", "Cupom ilegível.", 62.5]);
    expect(await trilha("r3")).toEqual([]);
    // a Maria nem vê a despesa do João
    expect((await minhas()).map((x) => x.clientId)).not.toContain("r3");
  });

  it("sem nenhuma mudança não reenvia; com a foto nova, sim (pela fila da OS também); recusada de novo, as duas recusas ficam", async () => {
    comoTecnico();
    await sync([lancar("r4", {}, "aA")]);
    await recusar("r4", "Cupom ilegível.");
    comoTecnico();
    expect((await sync([reenviar("r4", {}, "aA")]))[0]).toMatchObject({ ok: false, status: 422, erro: MSG_REENVIO_SEM_MUDANCA });
    expect((await linha("r4")).status).toBe("RECUSADA");
    expect((await sync([reenviar("r4", { foto: FOTO_NOVA }, "aA")]))[0]).toMatchObject({ ok: true, dados: { mudou: true } });
    const d = await linha("r4");
    expect([d.status, d.ordemServicoId, d.foto.conteudo]).toEqual(["PENDENTE", "osA", FOTO_NOVA]);
    expect((await trilha("r4"))[0][1]).toMatch(/: “Cupom ilegível\.” · Foto do cupom trocada$/);
    // o escritório recusa de novo: o motivo novo na despesa, o antigo no histórico; reenvia de novo com outra mudança
    await recusar("r4", "Ainda ilegível.");
    comoTecnico();
    expect((await minhas()).find((x) => x.clientId === "r4")).toMatchObject({ situacao: "RECUSADA", motivoRecusa: "Ainda ilegível." });
    expect((await sync([reenviar("r4", { foto: FOTO_NOVA, descricao: "Almoço (2ª via do cupom)" }, "aA")]))[0]).toMatchObject({ ok: true });
    const t = await trilha("r4");
    expect(t).toHaveLength(2);
    expect(t[1][1]).toMatch(/^Reenviada depois da recusa \(Ana Escritório, .+\): “Ainda ilegível\.” · Descrição: “Almoço” → “Almoço \(2ª via do cupom\)”$/);
  });

  it("a correção comum continua sem mexer na recusada; o reenvio da pendente vale como correção", async () => {
    comoTecnico();
    await sync([lancar("r5"), lancar("r6")]);
    await recusar("r5", "Sem justificativa.");
    comoTecnico();
    expect((await sync([editar("r5", { valor: 40 })]))[0]).toMatchObject({ ok: false, status: 409, erro: MSG_DESPESA_DECIDIDA_CORRIGIR });
    expect((await linha("r5")).status).toBe("RECUSADA");
    // a pendente: o "reenvio" é só a correção (sem a recusa no histórico)
    expect((await sync([reenviar("r6", { valor: 50 })]))[0]).toMatchObject({ ok: true, dados: { mudou: true } });
    expect(await trilha("r6")).toEqual([["EDITADA", "Valor: R$ 62,50 → R$ 50,00", "uT", "t1"]]);
    expect((await linha("r6")).status).toBe("PENDENTE");
  });

  it("com 'Lançar despesas' desligado na empresa, não reenvia (a lista do app é só leitura); religado, sim", async () => {
    comoTecnico();
    await sync([lancar("r7")]);
    await recusar("r7", "Sem cupom.");
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appLancarDespesas: false } });
    try {
      comoTecnico();
      expect((await sync([reenviar("r7", { valor: 20 })]))[0]).toMatchObject({ ok: false, status: 403, erro: MSG_DESPESAS_DESLIGADAS_CORRIGIR });
      expect((await linha("r7")).status).toBe("RECUSADA");
    } finally {
      await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appLancarDespesas: true } });
    }
    expect((await sync([reenviar("r7", { valor: 20 })]))[0]).toMatchObject({ ok: true });
  });

  it("despesa que não existe ou excluída: não encontrada", async () => {
    comoTecnico();
    expect((await sync([reenviar("nao-existe", { valor: 20 })]))[0]).toMatchObject({ ok: false, status: 404 });
  });
});
