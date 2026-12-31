/**
 * O DIA DO DESPACHANTE (auditoria Field, lote 9) no servidor de verdade (PostgreSQL real): a ação em lote da lista de
 * Atividades (app/api/atividades/lote) e o filtro "Passou do horário".
 *  - técnico faltou: "Trocar técnico" de várias visitas de uma vez; a que já começou, a de outro técnico e a de outra
 *    empresa voltam com o motivo; o dia e a hora não mudam; histórico "Técnico trocado"; competência conferida;
 *  - chuva: "Remarcar" para outro dia na hora de cada uma; o e-mail "Visita remarcada" ao cliente, com o resultado no
 *    Histórico (avisado ou o motivo); o conflito de horário volta e só move com a confirmação;
 *  - a visita sem hora muda de dia e segue sem hora; sem "ordens › editar", 403;
 *  - "Passou do horário": hoje, com a hora já passada e sem início.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_qa" npx vitest run tests/unit/despacho-lote-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { chaveHojeBR } from "@/lib/fuso";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_despacho_lote_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
const emails = vi.hoisted(() => ({ enviados: [] as any[], resposta: { ok: true } as { ok: boolean; erro?: string } }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const push = vi.hoisted(() => ({ agendados: [] as (() => Promise<unknown>)[], pedidos: [] as any[] }));
vi.mock("@/lib/push/eventos", async (o) => ({ ...(await o<object>()), agendarPush: vi.fn((fn: () => Promise<unknown>) => { push.agendados.push(fn); }) }));
vi.mock("@/lib/push/servidor", async (o) => ({ ...(await o<object>()), enviarPush: vi.fn(async (p: unknown) => { push.pedidos.push(p); return { enviados: [], pulados: 0 }; }) }));
/** Roda os avisos que ficaram para depois da resposta e devolve só os de quem SAIU da visita */
async function avisosDeSaida() {
  while (push.agendados.length) await push.agendados.shift()!();
  return push.pedidos.splice(0).filter((p) => String(p.chave).startsWith("saiu-da-visita:"))
    .map((p) => ({ usuarios: p.usuarios, ...p.mensagem({ restrito: true }), corpo: p.mensagem({ restrito: true }).corpo.replace(/\s/g, " ") }));
}
vi.mock("@/lib/email", async (o) => ({
  ...(await o<object>()),
  enviarEmail: vi.fn(async (_empresaId: string, p: unknown) => { emails.enviados.push(p); return emails.resposta; }),
}));
vi.setConfig({ testTimeout: 60_000 });
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1", id = "uA") => {
  sessao.atual = { user: { id, name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};

async function lote(corpo: Record<string, unknown>) {
  const mod = await import("@/app/api/atividades/lote/route");
  const req = new NextRequest("http://localhost/api/atividades/lote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const res: Response = await mod.POST(req);
  return { status: res.status, json: await res.json().catch(() => null) };
}

const DIA = "2027-03-15";
const AMANHA = "2027-03-16";
const br = (hhmm: string, dia = DIA) => new Date(`${dia}T${hhmm}:00.000-03:00`);

describe.skipIf(!URL_PG)("Dia do despachante — ação em lote da lista de Atividades (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x" },
      { id: "uAnaCampo", empresaId: "e1", nome: "Ana Campo", email: "tana@exemplo.test", senha: "x", role: "TECNICO" },
      { id: "uAnaE2", empresaId: "e2", nome: "Ana de outra", email: "tAna@exemplo.test ", senha: "x", role: "TECNICO" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.com", senha: "x" },
    ] });
    await prisma.tipoOs.createMany({ data: [{ id: "tPrev", empresaId: "e1", nome: "Preventiva" }, { id: "tOut", empresaId: "e2", nome: "Preventiva" }] });
    const tec = (id: string, nome: string, extra: Record<string, unknown> = {}, empresaId = "e1") =>
      prisma.tecnico.create({ data: { id, empresaId, nome, cpf: id, telefone: "1", email: `${id}@exemplo.test`, ...(empresaId === "e1" && { competencias: { connect: [{ id: "tPrev" }] } }), ...extra } });
    await tec("tAna", "Ana Campo");
    await tec("tBia", "Bia Campo");
    await tec("tCaio", "Caio Sem Competência", { competencias: { connect: [] } });
    await tec("tFora", "Fora", {}, "e2");
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Santa Clara Ltda", nomeFantasia: "Santa Clara", cpfCnpj: "1", email: "contato@santaclara.test" },
      { id: "c2", empresaId: "e1", nome: "Obra Sem E-mail", cpfCnpj: "2", emailReceberOs: false },
      { id: "cX", empresaId: "e2", nome: "Cliente de outra", cpfCnpj: "3" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" },
      { id: "un2", empresaId: "e1", clienteId: "c2", nome: "Obra" },
      { id: "unX", empresaId: "e2", clienteId: "cX", nome: "Sede" },
    ] });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  let n = 0;
  async function visita(dados: Record<string, unknown>, os: { clienteId?: string; unidadeId?: string; empresaId?: string } = {}) {
    n++;
    const empresaId = os.empresaId ?? "e1";
    const criada = await prisma.ordemServico.create({ data: {
      empresaId, numero: `OS-${String(n).padStart(4, "0")}`, clienteId: os.clienteId ?? "c1", unidadeId: os.unidadeId ?? "un1",
      criadoPorId: empresaId === "e1" ? "uA" : "uB", status: "AGENDADA", descricao: "x",
    } });
    const at = await prisma.atividadeOs.create({ data: { empresaId, ordemServicoId: criada.id, titulo: "Visita", tipoOsId: empresaId === "e1" ? "tPrev" : "tOut", ...dados } });
    return at.id as string;
  }
  const historico = async (atividadeId: string) => {
    const a = await prisma.atividadeOs.findUnique({ where: { id: atividadeId }, select: { ordemServicoId: true } });
    return prisma.osHistorico.findMany({ where: { ordemServicoId: a.ordemServicoId }, orderBy: { criadoEm: "asc" }, select: { acao: true, detalhes: true } });
  };

  beforeEach(async () => {
    como();
    emails.enviados = []; emails.resposta = { ok: true };
    push.agendados.length = 0; push.pedidos.length = 0;
    await prisma.osHistorico.deleteMany({});
    await prisma.atividadeTecnico.deleteMany({});
    await prisma.atividadeOs.deleteMany({});
    await prisma.ordemServico.deleteMany({});
  });

  it("técnico faltou: troca as visitas dele de uma vez; a que começou, a de outro e a de outra empresa voltam com o motivo", async () => {
    const v9 = await visita({ tecnicoId: "tAna", dataAgendada: br("09:00"), duracaoMin: 60 });
    const v14 = await visita({ tecnicoId: "tAna", dataAgendada: br("14:00"), duracaoMin: 60 });
    const comecou = await visita({ tecnicoId: "tAna", dataAgendada: br("08:00"), status: "EM_ANDAMENTO" });
    const deOutro = await visita({ tecnicoId: "tBia", dataAgendada: br("16:00") });
    const fora = await visita({ tecnicoId: "tFora", dataAgendada: br("10:00") }, { empresaId: "e2", clienteId: "cX", unidadeId: "unX" });

    const r = await lote({ acao: "trocar-tecnico", ids: [v9, v14, comecou, deOutro, fora], de: "tAna", para: "tBia" });
    expect(r.status).toBe(200);
    const porId = Object.fromEntries(r.json.itens.map((i: any) => [i.id, i]));
    expect(porId[v9]).toMatchObject({ ok: true, rotulo: expect.stringMatching(/^OS-/) });
    expect(porId[v14].ok).toBe(true);
    expect(porId[comecou]).toMatchObject({ ok: false, motivo: expect.stringMatching(/já iniciada/) });
    expect(porId[deOutro]).toMatchObject({ ok: false, motivo: "A visita não é deste técnico." });
    expect(porId[fora]).toMatchObject({ ok: false, motivo: "Atividade não encontrada. Atualize a página." });

    const depois = await prisma.atividadeOs.findUnique({ where: { id: v9 }, select: { tecnicoId: true, dataAgendada: true } });
    expect(depois.tecnicoId).toBe("tBia");
    expect(depois.dataAgendada.toISOString()).toBe(br("09:00").toISOString()); // o dia e a hora não mudam
    expect((await prisma.atividadeOs.findUnique({ where: { id: fora } })).tecnicoId).toBe("tFora");
    const h = await historico(v9);
    expect(h.map((x: any) => x.acao)).toContain("Técnico trocado");
    expect(h.find((x: any) => x.acao === "Técnico trocado").detalhes).toBe("Movida para 15/03/2027 às 09:00 pela lista de Atividades (de Ana Campo para Bia Campo)");
    // Trocar técnico não muda a data: o cliente não recebe e-mail
    expect(emails.enviados).toHaveLength(0);
  });

  it("técnico faltou, um para cada visita: vai cada uma para o seu; a sem hora segue sem hora; o cliente só é avisado quando marcado", async () => {
    const v9 = await visita({ tecnicoId: "tAna", dataAgendada: br("09:00"), duracaoMin: 60 });
    const semHora = await visita({ tecnicoId: "tAna", dataAgendada: br("12:00"), semHorario: true });
    const r = await lote({ acao: "trocar-tecnico", ids: [v9, semHora], de: "tAna", destinos: { [v9]: "tBia", [semHora]: "tBia" }, avisarClientes: true });
    expect(r.json.itens.map((i: any) => i.ok)).toEqual([true, true]);
    const d = await prisma.atividadeOs.findUnique({ where: { id: semHora }, select: { tecnicoId: true, semHorario: true } });
    expect(d).toEqual({ tecnicoId: "tBia", semHorario: true });
    expect(emails.enviados.map((e: any) => [e.tipo, e.variaveis.data_visita]).sort()).toEqual([
      ["VISITA_OUTRO_TECNICO", "segunda-feira, 15/03/2027"], ["VISITA_OUTRO_TECNICO", "segunda-feira, 15/03/2027 às 09:00"],
    ]);
    // O técnico de outra empresa não existe; a visita sem quem entra é recusada
    expect((await lote({ acao: "trocar-tecnico", ids: [v9], de: "tBia", destinos: { [v9]: "tFora" } })).status).toBe(404);
    expect((await lote({ acao: "trocar-tecnico", ids: [v9, semHora], de: "tBia", destinos: { [v9]: "tAna" } })).status).toBe(400);
  });

  it("chuva: o próximo dia útil pula o fim de semana; o motivo vai no Histórico e no e-mail", async () => {
    const { GET } = await import("@/app/api/despacho/proximo-dia/route");
    const dia = async (depois: string) => (await (await GET(new NextRequest(`http://localhost/api/despacho/proximo-dia?depois=${depois}`))).json()).dia;
    expect(await dia("2027-03-12")).toBe("2027-03-15"); // sexta → segunda
    expect(await dia("x") > chaveHojeBR()).toBe(true); // o dia de Brasília: em UTC, falhava das 21h à meia-noite
    const v = await visita({ tecnicoId: "tAna", dataAgendada: br("09:00"), duracaoMin: 60 });
    expect((await lote({ acao: "remarcar", ids: [v], dia: AMANHA, motivo: " Chuva ", avisarClientes: true })).json.itens[0].ok).toBe(true);
    const textos = (await historico(v)).map((x: any) => x.detalhes).join(" | ");
    expect(textos).toContain("pela lista de Atividades (motivo: Chuva)");
    expect(textos).toContain("Motivo: Chuva.");
    expect(emails.enviados[0].dados).toContainEqual({ rotulo: "Motivo", valor: "Chuva" });
  });

  it("quem pode cobrir: só quem é apto e trabalha; duas no mesmo horário não vão para a mesma pessoa; empresa e permissão", async () => {
    const pedir = async (corpo: unknown) => {
      const mod = await import("@/app/api/despacho/quem-pode/route");
      const res: Response = await mod.POST(new NextRequest("http://localhost/api/despacho/quem-pode", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }));
      return { status: res.status, json: await res.json().catch(() => null) };
    };
    const a = await visita({ tecnicoId: "tAna", dataAgendada: br("09:00"), duracaoMin: 60 });
    const b = await visita({ tecnicoId: "tAna", dataAgendada: br("09:30"), duracaoMin: 60 });
    const comecou = await visita({ tecnicoId: "tAna", dataAgendada: br("08:00"), status: "EM_ANDAMENTO" });
    const fora = await visita({ tecnicoId: "tFora", dataAgendada: br("10:00") }, { empresaId: "e2", clienteId: "cX", unidadeId: "unX" });
    const r = await pedir({ ids: [a, b, comecou, fora], exceto: "tAna" });
    expect(r.json.itens.map((i: any) => i.id)).toEqual([a, b]);
    const nomes = r.json.itens[0].opcoes.map((o: any) => o.id);
    expect(nomes).toContain("tBia");
    expect(nomes).not.toContain("tAna");
    expect(nomes).not.toContain("tFora");
    const sugeridos = r.json.itens.map((i: any) => i.sugerido).filter(Boolean);
    expect(sugeridos.length).toBeGreaterThan(0);
    expect(new Set(sugeridos).size).toBe(sugeridos.length);
    await prisma.tecnico.update({ where: { id: "tBia" }, data: { statusColaborador: "FERIAS" } });
    expect((await pedir({ ids: [a], exceto: "tAna" })).json.itens[0].opcoes.map((o: any) => o.id)).not.toContain("tBia");
    await prisma.tecnico.update({ where: { id: "tBia" }, data: { statusColaborador: "ATIVO" } });
    como(montarPermissoes({ ordens: ["visualizar"] }));
    expect((await pedir({ ids: [a], exceto: "tAna" })).status).toBe(403);
  });

  it("quem saiu recebe UM aviso com as visitas do lote; Mover mesmo assim atualiza o mesmo aviso; visita que não trocou não conta", async () => {
    vi.useFakeTimers({ now: br("07:00"), toFake: ["Date"] });
    try {
      const v9 = await visita({ tecnicoId: "tAna", dataAgendada: br("09:00"), duracaoMin: 60 });
      const v11 = await visita({ tecnicoId: "tAna", dataAgendada: br("11:00"), duracaoMin: 60 });
      const v14 = await visita({ tecnicoId: "tAna", dataAgendada: br("14:00"), duracaoMin: 60 });
      await visita({ tecnicoId: "tBia", dataAgendada: br("14:00"), duracaoMin: 60 });
      const corpo = { acao: "trocar-tecnico", de: "tAna", para: "tBia" };
      expect((await lote({ ...corpo, ids: [v9, v11, v14] })).json.itens.map((i: any) => i.ok)).toEqual([true, true, false]);
      const [um, ...resto] = await avisosDeSaida();
      expect(resto).toEqual([]);
      expect(um).toMatchObject({ usuarios: ["uAnaCampo"], titulo: "2 visitas de hoje passaram para outro técnico", url: `/tecnico?ver=dia&aviso=${br("07:00").getTime()}` });
      expect(um.corpo).toMatch(/^seg\. 15\/03 · OS-\d+, OS-\d+ · Não precisa mais ir\.$/);
      await lote({ ...corpo, ids: [v14], confirmarConflito: true, jaTrocadas: [v9, v11] });
      const [dois, ...mais] = await avisosDeSaida();
      expect(mais).toEqual([]);
      expect(dois).toMatchObject({ titulo: "3 visitas de hoje passaram para outro técnico", tag: um.tag });
      // Remarcar não tira ninguém da visita
      await lote({ acao: "remarcar", ids: [v9], dia: AMANHA });
      expect(await avisosDeSaida()).toEqual([]);
    } finally { vi.useRealTimers(); }
  });

  it("fora do lote (Linha do tempo) quem saiu também é avisado; visita de dia passado, não", async () => {
    const { moverAtividade } = await import("@/lib/despacho/mover-server");
    vi.useFakeTimers({ now: br("07:00"), toFake: ["Date"] });
    try {
      const mover = async (dia: string) => {
        const v = await visita({ tecnicoId: "tAna", dataAgendada: br("09:00", dia), duracaoMin: 60 });
        const r = await moverAtividade({ empresaId: "e1", usuarioId: "uA" }, { atividadeId: v, dia: null, hora: null, troca: { de: "tAna", para: "tBia" }, origem: "na Linha do tempo" });
        expect(r.ok).toBe(true);
        return avisosDeSaida();
      };
      const [um, ...resto] = await mover(DIA);
      expect(resto).toEqual([]);
      expect(um.titulo).toMatch(/^Visita passou para outro técnico: OS-/);
      expect(um.corpo).toBe("Santa Clara · seg. 15/03 às 09:00 · Não precisa mais ir.");
      expect(await mover("2027-03-14")).toEqual([]);
    } finally { vi.useRealTimers(); }
  });

  it("dois gestores ao mesmo tempo: só uma troca vale, e a visita fica com um técnico só; a Linha do tempo velha é recusada", async () => {
    const { moverAtividade } = await import("@/lib/despacho/mover-server");
    const v = await visita({ tecnicoId: "tAna", dataAgendada: br("09:00"), duracaoMin: 60 });
    const [um, outro] = await Promise.all([1, 2].map(() => lote({ acao: "trocar-tecnico", ids: [v], de: "tAna", para: "tBia" })));
    expect([um, outro].map((r) => r.json.itens[0].ok).sort()).toEqual([false, true]);
    const a = await prisma.atividadeOs.findUnique({ where: { id: v }, select: { tecnicoId: true, tecnicosEquipe: true } });
    expect([a.tecnicoId, a.tecnicosEquipe.length]).toEqual(["tBia", 0]);
    const velha = await moverAtividade({ empresaId: "e1", usuarioId: "uA" }, { atividadeId: v, dia: DIA, hora: "10:00", troca: { de: "tAna", para: "tBia" }, conferirTela: true, origem: "na Linha do tempo" });
    expect(velha).toMatchObject({ ok: false, status: 409, codigo: "MUDOU" });
  });

  it("a competência no tipo de OS vale; quem entra de outra empresa não existe; o mesmo técnico nos dois lados é recusado", async () => {
    const v = await visita({ tecnicoId: "tAna", dataAgendada: br("09:00") });
    const semCompetencia = await lote({ acao: "trocar-tecnico", ids: [v], de: "tAna", para: "tCaio" });
    expect(semCompetencia.json.itens[0]).toMatchObject({ ok: false, motivo: expect.stringMatching(/Preventiva|competência/i) });
    expect((await lote({ acao: "trocar-tecnico", ids: [v], de: "tAna", para: "tFora" })).status).toBe(404);
    expect((await lote({ acao: "trocar-tecnico", ids: [v], de: "tAna", para: "tAna" })).json.erro).toBe("Escolha outro técnico para cobrir.");
  });

  it("chuva: remarca para o dia seguinte na hora de cada uma e avisa os clientes por e-mail; o cliente sem e-mail fica no Histórico", async () => {
    const a = await visita({ tecnicoId: "tAna", dataAgendada: br("08:00"), duracaoMin: 60 });
    const b = await visita({ tecnicoId: "tBia", dataAgendada: br("13:30"), duracaoMin: 60 }, { clienteId: "c2", unidadeId: "un2" });

    const r = await lote({ acao: "remarcar", ids: [a, b], dia: AMANHA, avisarClientes: true });
    expect(r.status).toBe(200);
    const [ia, ib] = r.json.itens;
    expect(ia).toMatchObject({ id: a, ok: true, avisado: true });
    expect(ib).toMatchObject({ id: b, ok: true, avisado: false, aviso: expect.stringMatching(/não recebe e-mails/) });

    expect((await prisma.atividadeOs.findUnique({ where: { id: a } })).dataAgendada.toISOString()).toBe(br("08:00", AMANHA).toISOString());
    expect((await prisma.atividadeOs.findUnique({ where: { id: b } })).dataAgendada.toISOString()).toBe(br("13:30", AMANHA).toISOString());

    expect(emails.enviados).toHaveLength(1);
    expect(emails.enviados[0]).toMatchObject({
      tipo: "VISITA_REMARCADA", para: "contato@santaclara.test",
      variaveis: { cliente_nome: "Santa Clara", data_visita: "terça-feira, 16/03/2027 às 08:00" },
    });
    const ha = await historico(a);
    expect(ha.map((x: any) => x.acao)).toEqual(["OS reagendada", "Cliente avisado da remarcação"]);
    expect(ha[1].detalhes).toBe("E-mail para contato@santaclara.test: visita em terça-feira, 16/03/2027 às 08:00.");
    const hb = await historico(b);
    expect(hb[1]).toEqual({ acao: "Cliente não avisado da remarcação", detalhes: "O cliente não recebe e-mails de OS (cadastro do cliente)." });

    // Sem marcar "Avisar os clientes", nada sai
    emails.enviados = [];
    expect((await lote({ acao: "remarcar", ids: [a], dia: DIA })).json.itens[0].ok).toBe(true);
    expect(emails.enviados).toHaveLength(0);
  });

  it("o e-mail da empresa desligado vira o motivo no Histórico", async () => {
    emails.resposta = { ok: false, erro: "E-mail não configurado ou inativo." };
    const a = await visita({ tecnicoId: "tAna", dataAgendada: br("08:00") });
    const r = await lote({ acao: "remarcar", ids: [a], dia: AMANHA, avisarClientes: true });
    expect(r.json.itens[0]).toMatchObject({ ok: true, avisado: false, aviso: "e-mail da empresa não configurado (Configurações › E-mail)" });
  });

  it("conflito de horário volta com o motivo e só move com a confirmação; uma hora para todas", async () => {
    await visita({ tecnicoId: "tBia", dataAgendada: br("10:00", AMANHA), duracaoMin: 60 });
    const a = await visita({ tecnicoId: "tBia", dataAgendada: br("15:00"), duracaoMin: 60 });
    const r = await lote({ acao: "remarcar", ids: [a], dia: AMANHA, hora: "10:30" });
    expect(r.json.itens[0]).toMatchObject({ ok: false, conflito: true, motivo: expect.stringMatching(/^Conflito de horário/) });
    expect((await prisma.atividadeOs.findUnique({ where: { id: a } })).dataAgendada.toISOString()).toBe(br("15:00").toISOString());
    const ok = await lote({ acao: "remarcar", ids: [a], dia: AMANHA, hora: "10:30", confirmarConflito: true });
    expect(ok.json.itens[0].ok).toBe(true);
    expect((await prisma.atividadeOs.findUnique({ where: { id: a } })).dataAgendada.toISOString()).toBe(br("10:30", AMANHA).toISOString());
    expect((await historico(a))[0].detalhes).toMatch(/com conflito confirmado/);
  });

  it("chuva em dia cheio: Usar horários livres põe cada uma na primeira hora livre, sem empilhar; sem hora livre no dia, volta com o motivo", async () => {
    await visita({ tecnicoId: "tBia", dataAgendada: br("08:00", AMANHA), duracaoMin: 240 });
    const a = await visita({ tecnicoId: "tBia", dataAgendada: br("08:00"), duracaoMin: 60 });
    const b = await visita({ tecnicoId: "tBia", dataAgendada: br("09:00"), duracaoMin: 60 });
    const longa = await visita({ tecnicoId: "tBia", dataAgendada: br("10:00"), duracaoMin: 600 });
    const fora = await visita({ tecnicoId: "tFora", dataAgendada: br("10:00") }, { empresaId: "e2", clienteId: "cX", unidadeId: "unX" });
    const r = await lote({ acao: "remarcar", ids: [a, b, longa, fora], dia: AMANHA, horarioLivre: true, motivo: "Chuva" });
    const [ra, rb, rl, rf] = r.json.itens;
    expect([ra.ok, rb.ok, rl.ok, rf.ok]).toEqual([true, true, false, false]);
    expect(rl).toMatchObject({ conflito: true, motivo: "Sem hora livre no dia para a duração da visita." });
    expect(ra.hora >= "12:00" && rb.hora > ra.hora, `${ra.hora} e ${rb.hora}`).toBe(true);
    for (const [v, item] of [[a, ra], [b, rb]] as const) {
      expect((await prisma.atividadeOs.findUnique({ where: { id: v } })).dataAgendada.toISOString()).toBe(br(item.hora, AMANHA).toISOString());
      expect((await historico(v))[0].detalhes).not.toMatch(/conflito confirmado/);
    }
    expect((await prisma.atividadeOs.findUnique({ where: { id: longa } })).dataAgendada.toISOString()).toBe(br("10:00").toISOString());
    // Editar a OS: a própria visita não choca com ela mesma
    const { GET } = await import("@/app/api/calendario/conflitos/route");
    const choques = async (exceto: string) => (await (await GET(new NextRequest(`http://localhost/x?${new URLSearchParams({ quando: br(ra.hora, AMANHA).toISOString(), tecnicos: "tBia", duracao: "60", exceto })}`))).json()).conflitos;
    expect(await choques("")).toHaveLength(1);
    expect(await choques(a)).toEqual([]);
  });

  it("duas pessoas (24/12): remarcar em lote não passa por cima da visita que outra pessoa já mudou; as outras vão", async () => {
    const mudou = await visita({ tecnicoId: "tAna", dataAgendada: br("09:00") });
    const igual = await visita({ tecnicoId: "tBia", dataAgendada: br("10:00") });
    const semHora = await visita({ tecnicoId: "tBia", dataAgendada: br("08:00"), semHorario: true });
    const naTela = { [mudou]: { dia: DIA, hora: "09:00" }, [igual]: { dia: DIA, hora: "10:00" }, [semHora]: { dia: DIA, hora: null } };
    await prisma.atividadeOs.update({ where: { id: mudou }, data: { dataAgendada: br("15:00") } });
    const r = await lote({ acao: "remarcar", ids: [mudou, igual, semHora], dia: AMANHA, hora: "13:00", naTela, confirmarConflito: true });
    const porId = Object.fromEntries(r.json.itens.map((i: any) => [i.id, i]));
    expect(porId[mudou]).toMatchObject({ ok: false, motivo: "Visita alterada por outra pessoa. Atualize a lista e tente de novo." });
    expect([porId[igual].ok, porId[semHora].ok]).toEqual([true, true]);
    expect((await prisma.atividadeOs.findUnique({ where: { id: mudou } })).dataAgendada.toISOString()).toBe(br("15:00").toISOString());
  });

  it("D-65: a visita sem hora muda de dia e segue sem hora, junto com a que tem hora; o e-mail e o Histórico dizem só o dia", async () => {
    const semHora = await visita({ tecnicoId: "tAna", dataAgendada: br("12:00"), semHorario: true, duracaoMin: 60 });
    const v9 = await visita({ tecnicoId: "tAna", dataAgendada: br("09:00"), duracaoMin: 60 });
    await visita({ tecnicoId: "tAna", dataAgendada: br("12:00", AMANHA), duracaoMin: 60 }); // meio-dia ocupado: sem hora não disputa
    const r = await lote({ acao: "remarcar", ids: [semHora, v9], dia: AMANHA, avisarClientes: true });
    expect(r.json.itens.map((i: any) => i.ok)).toEqual([true, true]);
    const ler = (id: string) => prisma.atividadeOs.findUnique({ where: { id }, select: { dataAgendada: true, semHorario: true, tecnicoId: true } });
    expect(await ler(semHora)).toEqual({ dataAgendada: br("12:00", AMANHA), semHorario: true, tecnicoId: "tAna" });
    expect(await ler(v9)).toEqual({ dataAgendada: br("09:00", AMANHA), semHorario: false, tecnicoId: "tAna" });
    expect((await historico(semHora))[0].detalhes).toBe("Movida para 16/03/2027 sem hora marcada pela lista de Atividades");
    expect(emails.enviados.map((e: any) => e.variaveis.data_visita).sort()).toEqual(["terça-feira, 16/03/2027", "terça-feira, 16/03/2027 às 09:00"]);
    // Com a hora escolhida, passa a ter hora
    expect((await lote({ acao: "remarcar", ids: [semHora], dia: AMANHA, hora: "15:00" })).json.itens[0].ok).toBe(true);
    expect(await ler(semHora)).toMatchObject({ dataAgendada: br("15:00", AMANHA), semHorario: false });
  });

  it("Agenda e Linha do tempo: o cliente é avisado do dia que ficou gravado; a que começou, a de outra empresa e o perfil sem acesso não avisam", async () => {
    const avisar = async (corpo: Record<string, unknown>) => {
      const mod = await import("@/app/api/despacho/avisar-remarcada/route");
      const res: Response = await mod.POST(new NextRequest("http://localhost/x", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }));
      return { status: res.status, json: await res.json().catch(() => null) };
    };
    const v = await visita({ tecnicoId: "tAna", dataAgendada: br("10:30", AMANHA) });
    expect(await avisar({ atividadeId: v, motivo: "O cliente pediu outra data" })).toEqual({ status: 200, json: { avisado: true } });
    expect(emails.enviados).toHaveLength(1);
    expect(JSON.stringify(emails.enviados[0])).toMatch(/16\/03[\s\S]*10:30/);
    expect((await historico(v)).map((h: any) => h.acao)).toContain("Cliente avisado da remarcação");
    // O envio que falha volta com o motivo, e a visita fica onde está
    emails.resposta = { ok: false, erro: "caixa cheia" };
    expect((await avisar({ atividadeId: v })).json).toMatchObject({ avisado: false, motivo: expect.any(String) });
    emails.enviados = [];
    const comecou = await visita({ tecnicoId: "tAna", dataAgendada: br("08:00"), status: "EM_ANDAMENTO" });
    expect((await avisar({ atividadeId: comecou })).status).toBe(422);
    como(permissoesTotais(), "e2", "uB");
    expect((await avisar({ atividadeId: v })).status).toBe(404);
    como(montarPermissoes({ ordens: ["visualizar"] }));
    expect((await avisar({ atividadeId: v })).status).toBe(403);
    expect(emails.enviados).toHaveLength(0);
  });

  it("sem dia, recusa; sem ordens › editar, 403", async () => {
    const semHora = await visita({ tecnicoId: "tAna", dataAgendada: br("12:00"), semHorario: true });
    expect((await lote({ acao: "remarcar", ids: [semHora], dia: AMANHA, hora: "09:00" })).json.itens[0].ok).toBe(true);
    expect((await lote({ acao: "remarcar", ids: [semHora] })).status).toBe(400);
    como(montarPermissoes({ ordens: ["visualizar"] }));
    expect((await lote({ acao: "remarcar", ids: [semHora], dia: AMANHA, hora: "09:00" })).status).toBe(403);
  });

  it("Passou do horário: hoje, com a hora já passada e sem início", async () => {
    const { whereAtividades } = await import("@/lib/atividades/lista");
    const agora = br("10:00");
    const passou = await visita({ tecnicoId: "tAna", dataAgendada: br("09:00") });
    await visita({ tecnicoId: "tAna", dataAgendada: br("11:00") }); // ainda não
    await visita({ tecnicoId: "tAna", dataAgendada: br("08:00"), status: "EM_ANDAMENTO" }); // já começou
    await visita({ tecnicoId: "tAna", dataAgendada: br("09:00", "2027-03-14") }); // ontem: é das "Atrasadas"
    await visita({ tecnicoId: "tAna", dataAgendada: br("12:00"), semHorario: true }); // sem hora marcada
    const achadas = await prisma.atividadeOs.findMany({ where: whereAtividades("e1", { passouHorario: "1" }, agora), select: { id: true } });
    expect(achadas.map((a: any) => a.id)).toEqual([passou]);
    // O filtro "Colaborador" acha o técnico também quando ele não é o responsável
    const comAna = await visita({ tecnicoId: "tBia", dataAgendada: br("16:00") });
    await prisma.atividadeTecnico.create({ data: { atividadeId: comAna, tecnicoId: "tAna" } });
    const daAna = await prisma.atividadeOs.findMany({ where: whereAtividades("e1", { tecnicoId: "tAna" }, agora), select: { id: true } });
    expect(daAna.map((a: any) => a.id)).toContain(comAna);
  });
});
