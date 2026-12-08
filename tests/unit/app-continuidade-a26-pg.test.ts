/**
 * Item 15 (A26 no app) — o lado do servidor, no PostgreSQL REAL e pelas rotas reais (dados fictícios):
 *  - o retrato da atividade leva `continuidade.feitos`: onde cada equipamento da OS já conta FORA desta atividade (o
 *    selo "Feito em 05/12 por Equipe 3"): atendido (com quando e por quem), em aberto, sem a cancelada e sem a própria;
 *  - a operação `recado` da fila (o "Recado para a próxima equipe" ao encerrar sem concluir): grava pelo mesmo
 *    gravarRecado da rota; repetir não muda; vazio apaga; atividade cancelada recusa (409) SEM segurar o resto da
 *    atividade (NAO_TRAVAM); quem não é da atividade não grava; outra empresa nunca.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/postgres" npx vitest run tests/unit/app-continuidade-a26-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_app_a26_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/servidor", async (orig) => ({
  ...(await orig<typeof import("@/lib/push/servidor")>()),
  usuariosComAparelho: vi.fn(async () => []),
  enviarPush: vi.fn(async () => ({ enviados: 0 })),
}));

const TEC = { ana: ["uAna", "tAna"], beto: ["uBeto", "tBeto"], caio: ["uCaio", "tCaio"] } as const;
const comoTec = (quem: keyof typeof TEC, empresaId = "e1") => {
  const [id, tecnicoId] = TEC[quem];
  sessao.atual = { user: { id, name: id, email: `${id.toLowerCase()}@exemplo.test`, empresaId, role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId } };
};

async function chamar(rota: string, metodo = "GET", params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const sync = async (operacoes: unknown[]) => (await chamar("tecnico/sync", "POST", {}, { operacoes })).json.resultados as any[];
const op = (tipo: string, atividadeId: string, resto: Record<string, unknown> = {}) => ({ id: randomUUID(), tipo, atividadeId, em: new Date().toISOString(), ...resto });

describe.skipIf(!URL_PG)("Item 15 (A26 no app): retrato com os feitos e o recado pela fila (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const agora = new Date();
  const horas = (h: number) => new Date(agora.getTime() + h * 3_600_000);

  /**
   * A OS: a da Equipe 3 (Ana) concluída, com o eq1 feito e o eq2 não; a do Caio em andamento com o eq3; a cancelada com
   * o eq2 feito (não conta); e a do Beto, agendada, com o eq1 entrando de novo (refazer).
   */
  async function cenario() {
    const k = ++n;
    const os = `os${k}`, aAna = `aAna${k}`, aCaio = `aCaio${k}`, aCanc = `aCanc${k}`, aBeto = `aBeto${k}`;
    await prisma.ordemServico.create({ data: { id: os, empresaId: "e1", numero: `OS-${7000 + k}`, clienteId: "c1", unidadeId: "un1", criadoPorId: "uAna", descricao: "Manutenção", status: "EM_ANDAMENTO" } });
    const atv = (id: string, titulo: string, tecnicoId: string, status: string, extra: Record<string, unknown> = {}) => prisma.atividadeOs.create({ data: {
      id, empresaId: "e1", ordemServicoId: os, titulo, tipoOsId: "tpCorr", tecnicoId, status, dataAgendada: horas(-5), criadoEm: horas(-6),
      tecnicosEquipe: { create: [{ tecnicoId }] }, ...extra,
    } });
    await atv(aAna, "Preventiva", "tAna", "CONCLUIDA", { equipeId: "eq3", iniciadaEm: horas(-5), concluidaEm: horas(-3), resumo: "Limpeza feita." });
    await atv(aCaio, "Corretiva", "tCaio", "EM_ANDAMENTO", { iniciadaEm: horas(-1) });
    await atv(aCanc, "Cancelada", "tCaio", "CANCELADA");
    await atv(aBeto, "Retorno", "tBeto", "AGENDADA", { dataAgendada: horas(1), criadoEm: horas(-2) });
    await prisma.atividadeEquipamento.createMany({ data: [
      { atividadeId: aAna, equipamentoId: "eq1", feito: true, feitoEm: horas(-4), feitoPorId: "tAna" },
      { atividadeId: aAna, equipamentoId: "eq2", feito: false, observacao: "Peça em falta" },
      { atividadeId: aCaio, equipamentoId: "eq3", feito: false },
      { atividadeId: aCanc, equipamentoId: "eq2", feito: true, feitoEm: horas(-2) },
      { atividadeId: aBeto, equipamentoId: "eq1", refazer: true },
    ] });
    return { os, aAna, aCaio, aCanc, aBeto };
  }

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["tecnico/sync", "tecnico/atividades/[atividadeId]"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Empresa Exemplo", cnpj: "12.345.678/0001-90", email: "contato@exemplo.test" },
      { id: "e2", nome: "Outra Empresa", cnpj: "98.765.432/0001-10", email: "outra@exemplo.test" },
    ] });
    const usuario = (id: string, nome: string, empresaId = "e1") => ({ id, empresaId, nome, email: `${id.toLowerCase()}@exemplo.test`, senha: "x", role: "TECNICO" });
    await prisma.usuario.createMany({ data: [usuario("uAna", "Ana Lima"), usuario("uBeto", "Beto Souza"), usuario("uCaio", "Caio Reis")] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1", appOsSimultaneas: "LIVRE" }, { empresaId: "e2" }] });
    await prisma.tipoOs.create({ data: { id: "tpCorr", empresaId: "e1", nome: "Corretiva", exigeEquipamento: false } });
    for (const [id, nome, cpf, email] of [["tAna", "Ana Lima", "1", "uana"], ["tBeto", "Beto Souza", "2", "ubeto"], ["tCaio", "Caio Reis", "3", "ucaio"]]) {
      await prisma.tecnico.create({ data: { id, empresaId: "e1", nome, cpf, telefone: "1", email: `${email}@exemplo.test`, competencias: { connect: { id: "tpCorr" } } } });
    }
    await prisma.equipe.create({ data: { id: "eq3", empresaId: "e1", nome: "3", liderId: "tAna", membros: { connect: [{ id: "tAna" }] } } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Mercado Exemplo", cpfCnpj: "1" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Loja Centro" } });
    const eq = (id: string, nome: string) => ({ id, empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca", modelo: "M1", nome });
    await prisma.equipamento.createMany({ data: [eq("eq1", "Split Sala"), eq("eq2", "Split Copa"), eq("eq3", "Split Recepção")] });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("o retrato leva onde cada equipamento já conta: atendido (quando, por quem), em aberto; sem a cancelada e sem a própria", async () => {
    const c = await cenario();
    comoTec("beto");
    const r = await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId: c.aBeto });
    expect(r.status).toBe(200);
    const feitos = [...r.json.continuidade.feitos].sort((a: any, b: any) => a.equipamentoId.localeCompare(b.equipamentoId));
    expect(feitos).toEqual([
      // o eq1 entrou de novo nesta (refazer): o selo diz onde ele já tinha sido feito
      { equipamentoId: "eq1", atividadeId: c.aAna, atividade: "Preventiva", tipo: "ATENDIDO", em: horas(-4).toISOString(), por: "Equipe 3" },
      // o eq3 está na do Caio, em andamento (sem equipe: o nome do responsável)
      { equipamentoId: "eq3", atividadeId: c.aCaio, atividade: "Corretiva", tipo: "EM_ABERTO", em: null, por: "Caio Reis" },
    ]);
    // o eq2: não feito na concluída e feito só na cancelada — não conta (é pendente, entra sem refazer)
    expect(feitos.some((f: any) => f.equipamentoId === "eq2")).toBe(false);
    // o que o #455 já mandava continua igual
    expect(r.json.continuidade.anterior).toMatchObject({ id: c.aAna, resumo: "Limpeza feita." });
    // na do Caio: o eq1 aparece duas vezes fora dela; vale o atendido (a Ana), não o em aberto (o Beto, refazer)
    comoTec("caio");
    const doCaio = (await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId: c.aCaio })).json.continuidade.feitos;
    expect(doCaio.find((f: any) => f.equipamentoId === "eq1")).toMatchObject({ atividadeId: c.aAna, tipo: "ATENDIDO", por: "Equipe 3" });
  });

  it("feito sem data nem equipe: o nome de quem marcou; o da atividade concluída sem a hora do feito usa a da conclusão", async () => {
    const c = await cenario();
    await prisma.atividadeOs.update({ where: { id: c.aAna }, data: { equipeId: null } });
    await prisma.atividadeEquipamento.updateMany({ where: { atividadeId: c.aAna, equipamentoId: "eq1" }, data: { feitoEm: null, feitoPorId: "tCaio" } });
    comoTec("beto");
    const feitos = (await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId: c.aBeto })).json.continuidade.feitos;
    expect(feitos.find((f: any) => f.equipamentoId === "eq1")).toMatchObject({ por: "Caio Reis", em: horas(-3).toISOString() });
  });

  it("a operação 'recado' da fila: grava (quem e quando), repetir não muda, vazio apaga; o retrato devolve", async () => {
    const c = await cenario();
    comoTec("beto");
    const o = op("recado", c.aBeto, { dados: { texto: "  Falta o Split Copa; chave com o zelador  " } });
    const [r1] = await sync([o]);
    expect(r1).toMatchObject({ ok: true, status: 200, dados: { recado: "Falta o Split Copa; chave com o zelador", recadoPor: "Beto Souza" } });
    const a = await prisma.atividadeOs.findUnique({ where: { id: c.aBeto }, select: { recadoProxima: true, recadoProximaPorId: true, recadoProximaEm: true } });
    expect([a.recadoProxima, a.recadoProximaPorId, !!a.recadoProximaEm]).toEqual(["Falta o Split Copa; chave com o zelador", "uBeto", true]);
    // o mesmo envio de novo (resposta perdida): repetida, nada muda
    const [r2] = await sync([o]);
    expect(r2).toMatchObject({ ok: true, repetida: true });
    expect((await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId: c.aBeto })).json.continuidade.recado).toMatchObject({ recado: "Falta o Split Copa; chave com o zelador", recadoPor: "Beto Souza" });
    // o limite é o da rota (1.000)
    const [longo] = await sync([op("recado", c.aBeto, { dados: { texto: "x".repeat(1001) } })]);
    expect(longo).toMatchObject({ ok: false, status: 400, erro: "Recado com no máximo 1000 caracteres." });
    // vazio apaga
    const [r3] = await sync([op("recado", c.aBeto, { dados: { texto: "" } })]);
    expect(r3).toMatchObject({ ok: true, dados: { recado: null, recadoPor: null, recadoEm: null } });
  });

  it("recado recusado (atividade cancelada) não segura o resto da atividade; quem não é da atividade não grava", async () => {
    const c = await cenario();
    await prisma.atividadeOs.update({ where: { id: c.aBeto }, data: { status: "CANCELADA" } });
    comoTec("beto");
    const [rec, seguinte] = await sync([op("recado", c.aBeto, { dados: { texto: "Voltar amanhã" } }), op("iniciar", c.aBeto)]);
    expect(rec).toMatchObject({ ok: false, status: 409, erro: "Atividade cancelada não leva recado." });
    // a seguinte é tentada (tem a recusa dela), não fica "aguardando a gravação anterior"
    expect(seguinte.adiada).toBeFalsy();
    expect(seguinte.status).not.toBe(0);
    // a do Ana (outro técnico): fora do escopo do Beto
    const [fora] = await sync([op("recado", c.aAna, { dados: { texto: "Não é minha" } })]);
    expect(fora.ok).toBe(false);
    expect((await prisma.atividadeOs.findUnique({ where: { id: c.aAna }, select: { recadoProxima: true } })).recadoProxima).toBeNull();
    // outra empresa: a atividade não existe para ela
    sessao.atual = { user: { ...sessao.atual.user, empresaId: "e2" } };
    const [outra] = await sync([op("recado", c.aBeto, { dados: { texto: "x" } })]);
    expect(outra.ok).toBe(false);
  });

  it("g2-59: o retrato diz se a anterior e o recado foram de quem está com o aparelho (souEu); o escritório não recebe o campo", async () => {
    const c = await cenario();
    // a Ana volta à OS: a anterior (a Preventiva) foi só dela
    const aAna2 = `aAna2-${n}`;
    await prisma.atividadeOs.create({ data: {
      id: aAna2, empresaId: "e1", ordemServicoId: c.os, titulo: "Retorno da Ana", tipoOsId: "tpCorr", tecnicoId: "tAna", status: "AGENDADA",
      dataAgendada: horas(2), criadoEm: horas(-1), tecnicosEquipe: { create: [{ tecnicoId: "tAna" }] },
      recadoProxima: "Voltar com a escada", recadoProximaPorId: "uAna", recadoProximaEm: horas(-0.5),
    } });
    comoTec("ana");
    const daAna = (await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId: aAna2 })).json.continuidade;
    expect(daAna.anterior).toMatchObject({ id: c.aAna, souEu: true });
    expect(daAna.recado).toMatchObject({ recado: "Voltar com a escada", recadoPor: "Ana Lima", souEu: true });
    // o Beto vê a mesma anterior: não foi ele
    comoTec("beto");
    const doBeto = (await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId: c.aBeto })).json.continuidade;
    expect(doBeto.anterior).toMatchObject({ id: c.aAna, souEu: false });
    expect(doBeto.recado).toEqual({ recado: null, recadoPor: null, recadoEm: null }); // sem recado: sem o campo
    // a anterior feita com mais alguém (o Caio na equipe): há com quem falar, mesmo para a Ana
    await prisma.atividadeTecnico.create({ data: { atividadeId: c.aAna, tecnicoId: "tCaio" } });
    comoTec("ana");
    expect((await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId: aAna2 })).json.continuidade.anterior.souEu).toBe(false);
    // o recado deixado pelo Beto na atividade da Ana: não é dela
    await prisma.atividadeOs.update({ where: { id: aAna2 }, data: { recadoProximaPorId: "uBeto" } });
    expect((await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId: aAna2 })).json.continuidade.recado.souEu).toBe(false);
    // o escritório (continuidadeDaOs) segue sem o campo
    const { continuidadeDaOs } = await import("@/lib/os/continuidade-server");
    expect((await continuidadeDaOs("e1", c.os, aAna2))!.anterior).not.toHaveProperty("souEu");
  });

  it("na visita encerrada como não concluída, o recado vai junto (antes) e as duas entram", async () => {
    const c = await cenario();
    await prisma.atividadeOs.update({ where: { id: c.aBeto }, data: { status: "EM_ANDAMENTO", iniciadaEm: horas(-1) } });
    await prisma.atividadePausa.create({ data: { empresaId: "e1", atividadeId: c.aBeto, clientId: `pausa-beto-${n}`, motivo: "Falta de peça", impedimento: true, inicio: horas(-0.5), pausadoPorId: "uBeto" } });
    comoTec("beto");
    const rs = await sync([op("recado", c.aBeto, { dados: { texto: "Capacitor encomendado" } }), op("naoConcluida", c.aBeto, { dados: { pausaClientId: `pausa-beto-${n}` } })]);
    expect(rs.map((r) => r.ok)).toEqual([true, true]);
    const a = await prisma.atividadeOs.findUnique({ where: { id: c.aBeto }, select: { status: true, recadoProxima: true } });
    expect(a).toEqual({ status: "AGENDADA", recadoProxima: "Capacitor encomendado" });
  });
});
