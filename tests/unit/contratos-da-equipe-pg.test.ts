/**
 * OS CONTRATOS DE CADA EQUIPE (30/12), PR 2. Rotas reais, Prisma real, PostgreSQL real (schema descartável). Prova:
 *  - a aba Contratos: só os ativos, com locais, equipamentos, próxima visita e visitas no mês (a corretiva não conta);
 *  - adicionar: a busca traz a equipe atual, e nunca os da própria equipe nem os de outra empresa;
 *  - passar em lote: a contagem das OS futuras é a que muda; só a não iniciada, a escolha à mão fica, o veículo acompanha, e
 *    o item ou o plano com executor próprio não muda; o Histórico do contrato e o da OS dizem a troca;
 *  - outra empresa, equipe inativa e falta de permissão não passam; repetir o pedido não muda nada;
 *  - inativar a equipe com contratos ativos pede o destino antes, pelo botão, pelo formulário e em massa;
 *  - a lista de Contratos filtra por equipe, colaborador e sem equipe; a consulta de diagnóstico lê e não grava.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/contratos-da-equipe-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_contr_da_equipe_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-11-12T15:00:00.000Z");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Gabriela", email: "g@x.exemplo", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};

const ROTAS = { daEquipe: "equipes/[id]/contratos", mover: "equipes/contratos/mover", equipe: "equipes/[id]", impacto: "equipes/[id]/impacto", colaborador: "tecnicos/[id]", impactoColaborador: "tecnicos/[id]/impacto", demitir: "tecnicos/[id]/demitir", sugerida: "contratos/equipe-sugerida", ocupacao: "equipes/contratos/ocupacao" } as const;
async function chamar(rota: keyof typeof ROTAS, metodo: string, op: { id?: string; corpo?: unknown; query?: string } = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${ROTAS[rota]}/route`);
  const req = new NextRequest(`http://localhost/api/x${op.query ? `?${op.query}` : ""}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id: op.id ?? "" }) });
  return { status: res.status, json: await res.json() };
}
const mover = (contratoIds: string[], para: string | null, extra: Record<string, unknown> = {}) => chamar("mover", "POST", { corpo: { contratoIds, para, ...extra } });

describe.skipIf(!URL_PG)("Contratos da equipe (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const contrato = (id: string, extra: Record<string, unknown> = {}) => prisma.contrato.create({ data: {
    id, empresaId: "e1", numero: id.toUpperCase(), clienteId: "c1", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", periodicidade: "MENSAL", dataInicio: new Date("2026-01-01"), valorMensal: 100, ...extra,
  } });
  /** Uma OS com uma visita; `item`: gerada por este item do cronograma */
  const os = async (contratoId: string, dia: string, extra: Record<string, unknown> = {}, op: { status?: string; item?: string; empresaId?: string } = {}) => {
    const id = `os${++n}`, empresaId = op.empresaId ?? "e1";
    await prisma.ordemServico.create({ data: { id, empresaId, numero: `OS-${n}`, clienteId: empresaId === "e1" ? "c1" : "cB", contratoId, criadoPorId: empresaId === "e1" ? "uA" : "uB", descricao: "Visita", status: op.status ?? "AGENDADA" } });
    await prisma.atividadeOs.create({ data: { id: `a${id}`, empresaId, ordemServicoId: id, tipoOsId: "toPrev", titulo: "Visita", status: "AGENDADA", dataAgendada: new Date(`${dia}T12:00:00Z`), ...extra } });
    if (op.item) await prisma.pmocExecucao.create({ data: { pmocId: op.item.slice(1), cronogramaId: op.item, equipamentoId: "q1", periodo: dia.slice(0, 7), dataPrevista: new Date(`${dia}T12:00:00Z`), ordemServicoId: id } });
    return id;
  };
  const plano = async (id: string, contratoId: string, doPlano: Record<string, unknown> = {}, doItem: Record<string, unknown> = {}) => {
    await prisma.pmoc.create({ data: { id, empresaId: "e1", clienteId: "c1", unidadeId: "u1", nome: `Plano ${id}`, status: "PUBLICADO", contratoId, dataInicio: new Date("2026-01-01"), dataExpiracao: new Date("2027-12-31"), ...doPlano } });
    await prisma.pmocCronograma.create({ data: { id: `i${id}`, pmocId: id, tipoOsId: "toPrev", dataInicio: new Date("2026-01-01"), intervaloMeses: 1, diaExecucao: 10, ...doItem } });
    return `i${id}`;
  };
  const visita = async (osId: string) => {
    const a = await prisma.atividadeOs.findFirst({ where: { ordemServicoId: osId }, select: { tecnicoId: true, equipeId: true, veiculoId: true } });
    return [a.tecnicoId, a.equipeId, a.veiculoId];
  };
  const NORTE = { tecnicoId: "tLia", equipeId: "eqNorte", veiculoId: "v1" };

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
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Gabriela", email: "g@x.exemplo", senha: "x" }, { id: "uB", empresaId: "e2", nome: "Beto", email: "b@x.exemplo", senha: "x" }] });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Clínica Boa Saúde (fictícia)", cpfCnpj: "11222333000181" }, { id: "cB", empresaId: "e2", nome: "Cliente da outra (fictício)", cpfCnpj: "11444777000161" }] });
    await prisma.unidade.createMany({ data: [{ id: "u1", empresaId: "e1", clienteId: "c1", nome: "Sede" }, { id: "u2", empresaId: "e1", clienteId: "c1", nome: "Anexo" }] });
    await prisma.tipoOs.createMany({ data: [{ id: "toPrev", empresaId: "e1", nome: "Preventiva", usarEquipeContrato: true }, { id: "toCorr", empresaId: "e1", nome: "Corretiva" }] });
    const comp = { competencias: { connect: [{ id: "toPrev" }] } };
    for (const [id, nome, extra] of [["tLia", "Lia Souza (fictícia)", comp], ["tBeto", "Beto Lima (fictício)", comp], ["tRita", "Rita Campos (fictícia)", comp], ["tSem", "Sem competência (fictício)", {}]] as const)
      await prisma.tecnico.create({ data: { id, empresaId: "e1", nome, cpf: id, telefone: "62900000000", ...extra } });
    await prisma.tecnico.create({ data: { id: "tOutra", empresaId: "e2", nome: "Da outra (fictícia)", cpf: "tOutra", telefone: "62900000000" } });
    for (const [id, nome, lider, membros] of [["eqNorte", "Norte", "tLia", ["tLia", "tBeto"]], ["eqSul", "Sul", "tRita", ["tRita"]], ["eqVazia", "Sem aptos", "tSem", ["tSem"]]] as const)
      await prisma.equipe.create({ data: { id, empresaId: "e1", nome, liderId: lider, membros: { connect: membros.map((m) => ({ id: m })) } } });
    await prisma.equipe.create({ data: { id: "eqOutra", empresaId: "e2", nome: "Outra", liderId: "tOutra", membros: { connect: [{ id: "tOutra" }] } } });
    await prisma.veiculo.createMany({ data: [{ id: "v1", empresaId: "e1", placa: "FIC0A01", modelo: "Furgão", marca: "Fictícia", ano: "2024", equipeId: "eqNorte" }, { id: "v2", empresaId: "e1", placa: "FIC0A02", modelo: "Furgão", marca: "Fictícia", ano: "2024", equipeId: "eqSul" }, { id: "v3", empresaId: "e1", placa: "FIC0A03", modelo: "Furgão", marca: "Fictícia", ano: "2024" }] });
    await prisma.equipamento.createMany({ data: [
      { id: "q1", empresaId: "e1", unidadeId: "u1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Fictícia", modelo: "S4", nome: "Split 1" }, { id: "q2", empresaId: "e1", unidadeId: "u2", tipo: "AR_CONDICIONADO_SPLIT", marca: "Fictícia", modelo: "S4", nome: "Split 2" },
      { id: "q3", empresaId: "e1", unidadeId: "u2", tipo: "AR_CONDICIONADO_SPLIT", marca: "Fictícia", modelo: "S4", nome: "Baixado", ativo: false },
    ] });
  }, 180_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
    await prisma.pmoc.deleteMany({}); await prisma.ordemServico.deleteMany({}); await prisma.contrato.deleteMany({});
    await prisma.equipe.updateMany({ data: { status: "ATIVA" } });
    como();
  });

  it("a aba Contratos: só os ativos, com locais, equipamentos, próxima visita e visitas no mês", async () => {
    await contrato("ct1", { equipePreventivaId: "eqNorte", unidades: { create: [{ unidadeId: "u1" }, { unidadeId: "u2" }] } });
    await contrato("ct2", { equipePreventivaId: "eqNorte", status: "SUSPENSO" });
    await contrato("ct3", { equipePreventivaId: "eqNorte", status: "ENCERRADO" });
    await contrato("ct4");
    await contrato("ct5", { tecnicoPreventivaId: "tRita" });
    await os("ct1", "2026-11-03", { ...NORTE, status: "CONCLUIDA" }, { status: "CONCLUIDA" });
    await os("ct1", "2026-11-20", NORTE); await os("ct1", "2026-12-05", NORTE);
    await os("ct1", "2026-11-14", { tipoOsId: "toCorr" }); // a corretiva não conta
    await os("ct1", "2026-11-13", { ...NORTE, status: "CANCELADA" }, { status: "CANCELADA" });
    const { contratos } = (await chamar("daEquipe", "GET", { id: "eqNorte" })).json;
    expect(contratos).toEqual([{ id: "ct1", numero: "CT1", nome: null, cliente: "Clínica Boa Saúde (fictícia)", equipe: "Equipe Norte", locais: ["Anexo", "Sede"], equipamentos: 2, proximaVisita: "2026-11-20", visitasNoMes: 2 }]);
    // Sem equipe: nem equipe nem colaborador
    expect((await chamar("daEquipe", "GET", { id: "sem-equipe" })).json.contratos.map((c: any) => c.id)).toEqual(["ct4"]);
    const { numerosDasEquipes } = await import("@/lib/equipes/contratos-da-equipe-server");
    const r = await numerosDasEquipes("e1", ["eqNorte", "eqSul"], true);
    expect([r.porEquipe.get("eqNorte"), r.porEquipe.get("eqSul"), r.semEquipe]).toEqual([{ contratos: 1, visitas: 2 }, undefined, 1]);
    // Quem não vê a OS não recebe as visitas; quem não vê contratos não recebe nada; outra empresa não acha a equipe
    como(montarPermissoes({ equipes: ["visualizar"], contratos: ["visualizar"] }));
    const semOs = (await chamar("daEquipe", "GET", { id: "eqNorte" })).json.contratos[0];
    expect([semOs.proximaVisita, semOs.visitasNoMes]).toEqual([undefined, undefined]);
    como(montarPermissoes({ equipes: ["visualizar"] }));
    expect((await chamar("daEquipe", "GET", { id: "eqNorte" })).status).toBe(403);
    como(permissoesTotais(), "e2");
    expect((await chamar("daEquipe", "GET", { id: "eqNorte" })).status).toBe(404);
  });

  it("adicionar: os ativos das outras equipes e os sem equipe, com a equipe atual; a busca acha pela equipe", async () => {
    await contrato("ct1", { equipePreventivaId: "eqNorte" }); await contrato("ct2", { equipePreventivaId: "eqSul" }); await contrato("ct3"); await contrato("ct4", { status: "ENCERRADO" });
    await contrato("ctb", { empresaId: "e2", clienteId: "cB" });
    const ler = async (q = "") => (await chamar("daEquipe", "GET", { id: "eqNorte", query: `adicionar=1&q=${q}` })).json;
    expect((await ler()).itens.map((c: any) => [c.id, c.equipe])).toEqual([["ct3", null], ["ct2", "Equipe Sul"]]);
    expect((await ler("Sul")).itens.map((c: any) => c.id)).toEqual(["ct2"]);
    expect((await ler("CT3")).total).toBe(1);
  });

  it("passar em lote leva as OS futuras não iniciadas: a escolha à mão fica e o veículo acompanha", async () => {
    await contrato("ct1", { equipePreventivaId: "eqNorte" }); await contrato("ct2");
    const futura = await os("ct1", "2026-11-20", NORTE), vazia = await os("ct2", "2026-11-21");
    const comVeiculo = await os("ct1", "2026-11-22", { ...NORTE, veiculoId: "v3" });
    const aMao = await os("ct1", "2026-11-23", { tecnicoId: "tBeto" });
    const passada = await os("ct1", "2026-11-05", NORTE);
    const andando = await os("ct1", "2026-11-12", { ...NORTE, status: "EM_ANDAMENTO" }, { status: "EM_ANDAMENTO" });
    const corretiva = await os("ct1", "2026-11-24", { ...NORTE, tipoOsId: "toCorr" });
    expect((await mover(["ct1", "ct2"], "eqSul", { simular: true })).json).toEqual({ n: 3 });
    const r = await mover(["ct1", "ct2"], "eqSul", { levarFuturas: true });
    expect(r.json).toEqual({ contratos: 2, os: 3, ficaram: [] });
    expect(await visita(futura)).toEqual(["tRita", "eqSul", "v2"]);
    expect(await visita(vazia)).toEqual(["tRita", "eqSul", "v2"]);
    expect(await visita(comVeiculo)).toEqual(["tRita", "eqSul", "v3"]); // o veículo escolhido à mão fica
    expect(await visita(aMao)).toEqual(["tBeto", null, null]);
    for (const x of [passada, andando, corretiva]) expect((await visita(x))[1]).toBe("eqNorte");
    expect((await prisma.contrato.findMany({ where: { id: { in: ["ct1", "ct2"] } } })).every((c: any) => c.equipePreventivaId === "eqSul")).toBe(true);
    const h = await prisma.contratoHistoricoStatus.findMany({ where: { contratoId: { in: ["ct1", "ct2"] } }, orderBy: { contratoId: "asc" } });
    expect(h.map((x: any) => x.motivo)).toEqual(["Equipe da preventiva: Equipe Norte → Equipe Sul", "Equipe da preventiva: — → Equipe Sul"]);
    expect((await prisma.osHistorico.findFirst({ where: { ordemServicoId: futura } })).detalhes).toContain("Contrato CT1: Equipe da preventiva: Equipe Norte → Equipe Sul. Veículo: FIC0A01 → FIC0A02.");
    // Repetir não muda nada
    expect((await mover(["ct1", "ct2"], "eqSul", { levarFuturas: true })).json).toEqual({ contratos: 0, os: 0, ficaram: [] });
  });

  it("OS do cronograma: muda a que vem do contrato; a do item ou do plano com executor próprio fica", async () => {
    await contrato("ct1", { equipePreventivaId: "eqNorte" });
    const herda = await os("ct1", "2026-12-10", NORTE, { item: await plano("p1", "ct1") });
    const doPlano = await os("ct1", "2026-12-11", NORTE, { item: await plano("p2", "ct1", { equipePadraoId: "eqNorte" }) });
    const doItem = await os("ct1", "2026-12-12", NORTE, { item: await plano("p3", "ct1", {}, { equipeId: "eqNorte" }) });
    expect((await mover(["ct1"], "eqSul", { levarFuturas: true })).json.os).toBe(1);
    expect([(await visita(herda))[1], (await visita(doPlano))[1], (await visita(doItem))[1]]).toEqual(["eqSul", "eqNorte", "eqNorte"]);
  });

  it("sem levar, sem equipe e equipe sem ninguém apto: as OS ficam como estavam", async () => {
    await contrato("ct1", { equipePreventivaId: "eqNorte" });
    const x = await os("ct1", "2026-11-20", NORTE);
    expect((await mover(["ct1"], "eqSul")).json).toEqual({ contratos: 1, os: 0, ficaram: [] });
    expect((await visita(x))[1]).toBe("eqNorte");
    expect((await mover(["ct1"], null, { levarFuturas: true })).json).toEqual({ contratos: 1, os: 0, ficaram: [] });
    await prisma.contrato.update({ where: { id: "ct1" }, data: { equipePreventivaId: "eqNorte" } });
    const r = (await mover(["ct1"], "eqVazia", { levarFuturas: true })).json;
    expect([r.contratos, r.os, r.ficaram.length]).toEqual([1, 0, 1]);
    expect((await visita(x))[1]).toBe("eqNorte");
  });

  it("outra empresa, equipe inativa, contrato encerrado e falta de permissão não passam", async () => {
    await contrato("ct1", { equipePreventivaId: "eqNorte" }); await contrato("ct2", { status: "ENCERRADO" });
    await contrato("ctb", { empresaId: "e2", clienteId: "cB" });
    expect((await mover(["ct1"], "eqOutra")).status).toBe(400);
    await prisma.equipe.update({ where: { id: "eqSul" }, data: { status: "INATIVA" } });
    expect((await mover(["ct1"], "eqSul")).status).toBe(400);
    expect((await mover(["ctb", "ct2"], "eqNorte")).json.contratos).toBe(0);
    expect((await prisma.contrato.findUnique({ where: { id: "ctb" } })).equipePreventivaId).toBeNull();
    como(permissoesTotais(), "e2");
    expect((await mover(["ct1"], "eqOutra")).json.contratos).toBe(0);
    for (const p of [{ equipes: ["gerenciar"] }, { contratos: ["editar"] }] as any[]) { como(montarPermissoes(p)); expect((await mover(["ct1"], null)).status).toBe(403); }
    // Quem não edita OS passa o contrato, mas as OS ficam
    await prisma.equipe.update({ where: { id: "eqSul" }, data: { status: "ATIVA" } });
    const x = await os("ct1", "2026-11-20", NORTE);
    como(montarPermissoes({ equipes: ["gerenciar"], contratos: ["editar"] }));
    expect((await mover(["ct1"], "eqSul", { simular: true })).json).toEqual({ n: 0 });
    expect((await mover(["ct1"], "eqSul", { levarFuturas: true })).json).toEqual({ contratos: 1, os: 0, ficaram: [] });
    expect((await visita(x))[1]).toBe("eqNorte");
    como();
    expect((await mover(Array.from({ length: 11 }, (_, i) => `x${i}`), "eqSul")).status).toBe(400);
  });

  it("inativar a equipe com contratos ativos pede o destino antes, nos três caminhos", async () => {
    await contrato("ct1", { equipePreventivaId: "eqNorte" }); await contrato("ct2", { equipePreventivaId: "eqNorte", status: "SUSPENSO" });
    const i = (await chamar("impacto", "GET", { id: "eqNorte" })).json;
    expect([i.bloqueio, i.contratosDaEquipe]).toEqual(["Esta equipe tem 1 contrato. Escolha para qual equipe ele vai antes de inativar.", ["ct1"]]);
    expect((await chamar("equipe", "DELETE", { id: "eqNorte", corpo: {} })).status).toBe(409);
    expect((await chamar("equipe", "PUT", { id: "eqNorte", corpo: { status: "INATIVA" } })).status).toBe(409);
    const { inativarEquipe } = await import("@/lib/acoes-massa/regras");
    expect(await inativarEquipe("eqNorte", { empresaId: "e1", usuarioId: "uA", usuarioNome: "Gabriela", motivo: "", massa: true } as any)).toMatchObject({ ok: false, codigo: "bloqueado" });
    await mover(["ct1"], "eqSul");
    expect((await chamar("equipe", "DELETE", { id: "eqNorte", corpo: {} })).status).toBe(200);
    expect((await prisma.equipe.findUnique({ where: { id: "eqNorte" } })).status).toBe("INATIVA");
  });

  it("inativar a equipe: as atrasadas não iniciadas vão com as futuras, com a prévia das duas; começou, não muda", async () => {
    await contrato("ct1", { equipePreventivaId: "eqNorte" });
    const atrasada = await os("ct1", "2026-11-05", NORTE), antiga = await os("ct1", "2026-08-03", NORTE), futura = await os("ct1", "2026-11-20", NORTE);
    // Na mesma OS, a primeira visita já foi feita: quem diz se começou é a visita
    const emDuas = await os("ct1", "2026-11-09", { ...NORTE, status: "CONCLUIDA" }, { status: "EM_ANDAMENTO" });
    await prisma.atividadeOs.create({ data: { id: "aSegunda", empresaId: "e1", ordemServicoId: emDuas, tipoOsId: "toPrev", titulo: "Segunda visita", status: "AGENDADA", dataAgendada: new Date("2026-11-10T12:00:00Z"), ...NORTE } });
    const andando = await os("ct1", "2026-11-11", { ...NORTE, status: "EM_ANDAMENTO" }, { status: "EM_ANDAMENTO" });
    const pausada = await os("ct1", "2026-11-06", { ...NORTE, status: "EM_ANDAMENTO" }, { status: "PAUSADA" });
    await prisma.atividadePausa.create({ data: { empresaId: "e1", atividadeId: `a${pausada}`, motivo: "Sem acesso", inicio: new Date("2026-11-06T13:00:00Z"), clientId: "p-pausada" } });
    const feita = await os("ct1", "2026-11-04", { ...NORTE, status: "CONCLUIDA" }, { status: "CONCLUIDA" }), cancelada = await os("ct1", "2026-11-03", NORTE, { status: "CANCELADA" });
    const aMao = await os("ct1", "2026-11-07", { tecnicoId: "tBeto" }), corretiva = await os("ct1", "2026-11-08", { ...NORTE, tipoOsId: "toCorr" });

    // Fora da inativação, a conta e a troca seguem só com as futuras
    expect((await mover(["ct1"], "eqSul", { simular: true })).json).toEqual({ n: 1 });
    expect((await mover(["ct1"], "eqSul", { simular: true, levarAtrasadas: true })).json).toEqual({ atrasadas: 3, futuras: 1 });
    expect((await visita(atrasada))[1]).toBe("eqNorte"); // a prévia não grava
    const r = (await mover(["ct1"], "eqSul", { levarFuturas: true, levarAtrasadas: true })).json;
    expect(r).toEqual({ contratos: 1, os: 4, visitas: { atrasadas: 3, futuras: 1 }, ficaram: [] });
    for (const x of [atrasada, antiga, futura]) expect(await visita(x)).toEqual(["tRita", "eqSul", "v2"]);
    const duas = await prisma.atividadeOs.findMany({ where: { ordemServicoId: emDuas }, orderBy: { dataAgendada: "asc" }, select: { equipeId: true } });
    expect(duas.map((a: any) => a.equipeId)).toEqual(["eqNorte", "eqSul"]);
    for (const x of [andando, pausada, feita, cancelada, corretiva]) expect((await visita(x))[1]).toBe("eqNorte");
    expect(await visita(aMao)).toEqual(["tBeto", null, null]);
    // A data não muda, e o Histórico da OS diz de quem para quem e que estava atrasada
    expect((await prisma.atividadeOs.findUnique({ where: { id: `a${atrasada}` } })).dataAgendada.toISOString()).toBe("2026-11-05T12:00:00.000Z");
    const h = async (x: string) => (await prisma.osHistorico.findFirst({ where: { ordemServicoId: x, acao: "Equipe trocada pelo contrato" } }))?.detalhes;
    expect(await h(atrasada)).toBe("Contrato CT1: Equipe da preventiva: Equipe Norte → Equipe Sul. Visita atrasada, marcada para 05/11/2026. Veículo: FIC0A01 → FIC0A02.");
    expect(await h(futura)).not.toContain("atrasada");

    // A corretiva não é do contrato: continua na equipe, com aviso antes de confirmar, e vai para as Pendências
    const avisos = (await chamar("impacto", "GET", { id: "eqNorte" })).json.avisos;
    expect(avisos).toContain("1 visita atrasada continua nesta equipe e aparece em Pendências até alguém assumir.");
    const { contarVisitasDaEquipeInativa } = await import("@/lib/equipes/visitas-da-equipe-inativa");
    expect(await contarVisitasDaEquipeInativa("e1", AGORA)).toEqual({ visitasEquipeInativa: 0, visitaEquipeInativaOsId: null });
    expect((await chamar("equipe", "DELETE", { id: "eqNorte", corpo: {} })).status).toBe(200);
    expect(await contarVisitasDaEquipeInativa("e1", AGORA)).toEqual({ visitasEquipeInativa: 1, visitaEquipeInativaOsId: corretiva });
    expect((await contarVisitasDaEquipeInativa("e2", AGORA)).visitasEquipeInativa).toBe(0);
    expect((await contarVisitasDaEquipeInativa("e1", AGORA, { criadoPorId: "ninguém" })).visitasEquipeInativa).toBe(0);
    // O número é o da lista que ele abre, e a visita segue com a equipe até alguém trocar
    const { carregarAtividades } = await import("@/lib/atividades/lista-server");
    const lista = async () => (await carregarAtividades("e1", { pendencia: "equipe_inativa", arquivadas: "1" }, AGORA, sessao.atual.user)).total;
    expect(await lista()).toBe(1);
    expect((await visita(corretiva))[1]).toBe("eqNorte");
    await prisma.atividadeOs.update({ where: { id: `a${corretiva}` }, data: { equipeId: "eqSul", tecnicoId: "tRita" } });
    expect([await lista(), (await contarVisitasDaEquipeInativa("e1", AGORA)).visitasEquipeInativa]).toEqual([0, 0]);
  });

  it("a visita de hoje que passou da hora vai com a equipe nova, e o atraso passa para quem assume em Equipe hoje", async () => {
    await contrato("ct1", { equipePreventivaId: "eqNorte" });
    const dia = AGORA.toISOString().slice(0, 10);
    const deHoje = await os("ct1", dia, { ...NORTE, dataAgendada: new Date(AGORA.getTime() - 40 * 60_000) });
    await os("ct1", "2026-11-05", NORTE);
    const { dadosEquipe } = await import("@/lib/dashboard/visao-geral-server");
    const atrasos = async () => Object.fromEntries((await dadosEquipe("e1", AGORA)).linhas.filter((l) => l.atraso).map((l) => [l.chave, l.atraso]));
    expect(await atrasos()).toEqual({ tLia: "Não iniciada há 40 min" });
    expect((await mover(["ct1"], "eqSul", { levarFuturas: true, levarAtrasadas: true })).json).toMatchObject({ os: 2, visitas: { atrasadas: 1, futuras: 1 } });
    expect(await visita(deHoje)).toEqual(["tRita", "eqSul", "v2"]);
    expect(await atrasos()).toEqual({ tRita: "Não iniciada há 40 min" });
  });

  it("inativar o colaborador segue a mesma regra, e quem não edita OS passa só o contrato", async () => {
    await prisma.tecnico.create({ data: { id: "tVai", empresaId: "e1", nome: "Ivo Prado (fictício)", cpf: "tVai", telefone: "62900000000", competencias: { connect: [{ id: "toPrev" }] } } });
    await contrato("ct1", { tecnicoPreventivaId: "tVai" }); await contrato("ct2", { tecnicoPreventivaId: "tVai" });
    const a = await os("ct1", "2026-11-05", { tecnicoId: "tVai" }), b = await os("ct1", "2026-12-10", { tecnicoId: "tVai" }), fica = await os("ct2", "2026-11-05", { tecnicoId: "tVai" });
    expect((await mover(["ct1"], "t:tBeto", { simular: true, levarAtrasadas: true })).json).toEqual({ atrasadas: 1, futuras: 1 });
    expect((await mover(["ct1"], "t:tBeto", { levarFuturas: true, levarAtrasadas: true })).json).toMatchObject({ os: 2, visitas: { atrasadas: 1, futuras: 1 } });
    expect([(await visita(a))[0], (await visita(b))[0]]).toEqual(["tBeto", "tBeto"]);
    como(montarPermissoes({ equipes: ["gerenciar"], contratos: ["editar"] }));
    expect((await mover(["ct2"], "eqSul", { simular: true, levarAtrasadas: true })).json).toEqual({ atrasadas: 0, futuras: 0 });
    expect((await mover(["ct2"], "eqSul", { levarFuturas: true, levarAtrasadas: true })).json).toMatchObject({ contratos: 1, os: 0 });
    expect((await visita(fica))[0]).toBe("tVai");
    // A que ficou com o colaborador inativo já aparece em "OS sem técnico"
    como();
    expect((await chamar("colaborador", "DELETE", { id: "tVai", corpo: {} })).status).toBe(200);
    const { whereOsSemTecnico } = await import("@/lib/os/sem-tecnico");
    expect((await prisma.ordemServico.findMany({ where: { empresaId: "e1", ...whereOsSemTecnico(AGORA) }, select: { id: true } })).map((o: any) => o.id)).toEqual([fica]);
  });

  it("a série inteira vai, inclusive a visita que estava com a reserva; a reserva fica, e sai quando ela mesma assume", async () => {
    await contrato("ct1", { equipePreventivaId: "eqVazia", equipeReservaId: "eqNorte" });
    const daReserva = await os("ct1", "2026-12-10", NORTE), longe = await os("ct1", "2028-03-10"), escolhida = await os("ct1", "2027-01-10", { tecnicoId: "tBeto" });
    expect((await mover(["ct1"], "eqSul", { levarFuturas: true })).json).toEqual({ contratos: 1, os: 2, ficaram: [] });
    expect([await visita(daReserva), await visita(longe), await visita(escolhida)]).toEqual([["tRita", "eqSul", "v2"], ["tRita", "eqSul", "v2"], ["tBeto", null, null]]);
    const campos = { equipePreventivaId: true, tecnicoPreventivaId: true, equipeReservaId: true, tecnicoReservaId: true };
    expect(await prisma.contrato.findUnique({ where: { id: "ct1" }, select: campos })).toEqual({ equipePreventivaId: "eqSul", tecnicoPreventivaId: null, equipeReservaId: "eqNorte", tecnicoReservaId: null });
    // o destino sem ninguém apto: a OS vai para a reserva, com o motivo no Histórico dela
    await mover(["ct1"], "eqVazia", { levarFuturas: true });
    expect((await visita(longe))[1]).toBe("eqNorte");
    expect(JSON.stringify(await prisma.osHistorico.findMany({ where: { ordemServicoId: longe } }))).toContain("Reserva do contrato: a equipe Sem aptos não tem colaboradores aptos");
    await mover(["ct1"], "eqNorte");
    expect(await prisma.contrato.findUnique({ where: { id: "ct1" }, select: campos })).toEqual({ equipePreventivaId: "eqNorte", tecnicoPreventivaId: null, equipeReservaId: null, tecnicoReservaId: null });
    expect((await prisma.contratoHistoricoStatus.findMany({ where: { contratoId: "ct1" } })).map((h: any) => h.motivo)).toContain("Equipe da preventiva: Equipe Sem aptos → Equipe Norte; Equipe reserva: Equipe Norte → —");
  });

  it("inativar ou demitir o colaborador com contratos pede quem assume; vai para outro colaborador ou equipe com as visitas", async () => {
    await prisma.tecnico.create({ data: { id: "tSai", empresaId: "e1", nome: "Caio Reis (fictício)", cpf: "tSai", telefone: "62900000000", competencias: { connect: [{ id: "toPrev" }] } } });
    await contrato("ct1", { tecnicoPreventivaId: "tSai" }); await contrato("ct2", { tecnicoPreventivaId: "tSai" }); await contrato("ct3", { tecnicoPreventivaId: "tSai", status: "ENCERRADO" });
    const a = await os("ct1", "2026-12-10", { tecnicoId: "tSai" }), b = await os("ct2", "2027-05-10", { tecnicoId: "tSai" });
    const i = (await chamar("impactoColaborador", "GET", { id: "tSai" })).json;
    expect([i.bloqueio, i.contratosDaEquipe]).toEqual(["Este colaborador atende as preventivas de 2 contratos. Escolha quem assume antes de inativar.", ["ct1", "ct2"]]);
    expect((await chamar("colaborador", "DELETE", { id: "tSai", corpo: {} })).status).toBe(409);
    expect((await chamar("demitir", "POST", { id: "tSai", corpo: { data: "2026-11-12", motivo: "" } })).status).toBe(409);
    expect((await prisma.tecnico.findUnique({ where: { id: "tSai" } })).dataDemissao).toBeNull();
    const { inativarColaborador } = await import("@/lib/acoes-massa/regras");
    expect(await inativarColaborador("tSai", { empresaId: "e1", usuarioId: "uA", usuarioNome: "Gabriela", motivo: "", massa: true } as any)).toMatchObject({ ok: false, codigo: "bloqueado" });
    expect((await mover(["ct1"], "t:tOutra")).status).toBe(400);
    expect((await mover(["ct1"], "t:tBeto", { levarFuturas: true })).json).toMatchObject({ contratos: 1, os: 1 });
    expect((await mover(["ct2"], "eqSul", { levarFuturas: true })).json).toMatchObject({ contratos: 1, os: 1 });
    expect([(await visita(a)).slice(0, 2), (await visita(b)).slice(0, 2)]).toEqual([["tBeto", null], ["tRita", "eqSul"]]);
    expect((await chamar("colaborador", "DELETE", { id: "tSai", corpo: {} })).status).toBe(200);
  });

  it("contrato sem equipe: sugere a que mais atendeu o cliente nos últimos 12 meses, com o número de visitas", async () => {
    await contrato("ct1"); await contrato("ct2", { equipePreventivaId: "eqNorte" });
    const feita = { status: "CONCLUIDA" };
    for (const dia of ["2026-02-10", "2026-05-10", "2026-08-10"]) await os("ct2", dia, { ...NORTE, ...feita, tipoOsId: "toCorr" }, feita);
    for (const dia of ["2026-09-10", "2026-10-10"]) await os("ct2", dia, { tecnicoId: "tRita", equipeId: "eqSul", ...feita }, feita);
    for (const dia of ["2024-01-10", "2024-02-10", "2024-03-10"]) await os("ct2", dia, { tecnicoId: "tRita", equipeId: "eqSul", ...feita }, feita); // antes dos 12 meses
    await os("ct2", "2026-11-20", { tecnicoId: "tRita", equipeId: "eqSul" }); await os("ct2", "2026-11-25", { tecnicoId: "tRita", equipeId: "eqSul" }); // ainda não feitas
    const pedir = async (query = "clienteId=c1") => (await chamar("sugerida", "GET", { query })).json.sugestao;
    expect(await pedir()).toEqual({ equipeId: "eqNorte", nome: "Equipe Norte", visitas: 3 });
    expect((await chamar("daEquipe", "GET", { id: "sem-equipe" })).json.contratos.map((c: any) => [c.id, c.sugestao])).toEqual([["ct1", { equipeId: "eqNorte", nome: "Equipe Norte", visitas: 3 }]]);
    // a equipe inativa não é sugerida
    await prisma.equipe.update({ where: { id: "eqNorte" }, data: { status: "INATIVA" } });
    expect(await pedir()).toMatchObject({ equipeId: "eqSul", visitas: 2 });
    como(montarPermissoes({ contratos: ["visualizar"] })); expect(await pedir()).toBeNull();
    como(permissoesTotais(), "e2"); expect(await pedir()).toBeNull();
  });

  it("a carga: visitas, equipamentos e horas por mês, pela duração ou pela média do local, contra a jornada", async () => {
    const faixas = [{ dias: ["SEG", "TER", "QUA", "QUI", "SEX"], entrada: "08:00", saida: "17:00", intervaloInicio: "12:00", intervaloFim: "13:00" }];
    await prisma.tecnico.updateMany({ where: { id: { in: ["tLia", "tBeto", "tRita"] } }, data: { jornadaFaixas: faixas } });
    await contrato("ct1", { equipePreventivaId: "eqNorte" }); await contrato("ct2", { equipePreventivaId: "eqNorte" }); await contrato("ct3", { equipePreventivaId: "eqSul" }); await contrato("ct4", { equipePreventivaId: "eqNorte", status: "SUSPENSO" });
    const noLocal = async (id: string, unidadeId: string, equipamentos: string[] = []) => {
      await prisma.ordemServico.update({ where: { id }, data: { unidadeId } });
      if (equipamentos.length) await prisma.atividadeEquipamento.createMany({ data: equipamentos.map((equipamentoId) => ({ atividadeId: `a${id}`, equipamentoId })) });
      return id;
    };
    // O histórico do Anexo: 3 h em julho (com 1 h de pausa) e 1 h em agosto = média de 1h30
    const julho = await noLocal(await os("ct2", "2026-07-10", { ...NORTE, status: "CONCLUIDA", iniciadaEm: new Date("2026-07-10T12:00:00Z"), concluidaEm: new Date("2026-07-10T15:00:00Z") }, { status: "CONCLUIDA" }), "u2");
    await prisma.atividadePausa.create({ data: { empresaId: "e1", atividadeId: `a${julho}`, motivo: "Almoço", clientId: "p1", inicio: new Date("2026-07-10T13:00:00Z"), fim: new Date("2026-07-10T14:00:00Z") } });
    await noLocal(await os("ct2", "2026-08-10", { ...NORTE, status: "CONCLUIDA", iniciadaEm: new Date("2026-08-10T12:00:00Z"), concluidaEm: new Date("2026-08-10T13:00:00Z") }, { status: "CONCLUIDA" }), "u2");
    await noLocal(await os("ct1", "2026-11-20", { ...NORTE, duracaoMin: 240 }), "u1", ["q1", "q2"]);
    await noLocal(await os("ct2", "2026-11-23", NORTE), "u2", ["q2"]);
    await noLocal(await os("ct1", "2026-12-10", NORTE), "u1", ["q1"]); // a Sede não tem histórico
    await os("ct1", "2026-11-24", { ...NORTE, duracaoMin: 600, tipoOsId: "toCorr" }); await os("ct4", "2026-11-25", { ...NORTE, duracaoMin: 600 });
    const { carga } = (await chamar("daEquipe", "GET", { id: "eqNorte" })).json;
    // Novembro de 2026: 21 dias úteis menos Finados (02) e a Consciência Negra (20)
    expect(carga).toEqual([
      { mes: "2026-11", jornada: 19 * 480, visitas: 2, equipamentos: 3, minutos: 330, semDuracao: 0 },
      { mes: "2026-12", jornada: 22 * 480, visitas: 1, equipamentos: 1, minutos: 0, semDuracao: 1 },
      { mes: "2027-01", jornada: 20 * 480, visitas: 0, equipamentos: 0, minutos: 0, semDuracao: 0 },
    ]);

    // Como fica: quem perde e quem recebe, sem gravar nada
    const pedir = async (corpo: unknown) => await chamar("ocupacao", "POST", { corpo });
    const fica = (await pedir({ contratoIds: ["ct1"], de: "eqNorte", para: "eqSul" })).json.ocupacao;
    expect(fica.map((l: any) => [l.nome, l.meses[0]])).toEqual([["Equipe Norte", { mes: "2026-11", antes: 4, depois: 1 }], ["Equipe Sul", { mes: "2026-11", antes: 0, depois: 3 }]]);
    expect(fica[1].meses[1]).toEqual({ mes: "2026-12", antes: 0, depois: null }); // só a visita sem duração: sem número
    expect((await prisma.contrato.findUnique({ where: { id: "ct1" } })).equipePreventivaId).toBe("eqNorte");
    expect((await pedir({ contratoIds: ["ct1"], de: "eqNorte", para: null })).json.ocupacao).toHaveLength(1);
    expect((await pedir({ contratoIds: ["ct1"], de: "eqNorte", para: "t:tRita" })).json.ocupacao[1]).toMatchObject({ nome: "Rita Campos (fictícia)", meses: [{ antes: 0, depois: 3 }, {}, {}] });
    // Depois de passar, é o que a conta disse
    await mover(["ct1"], "eqSul", { levarFuturas: true });
    const { cargaDasEquipes } = await import("@/lib/equipes/carga-server"), { ocupacao } = await import("@/lib/equipes/carga");
    const depois = await cargaDasEquipes("e1", ["eqNorte", "eqSul"], 1);
    expect([ocupacao(depois.get("eqNorte")![0]), ocupacao(depois.get("eqSul")![0])]).toEqual([1, 3]);
    // A visita feita fica com quem a fez: ao passar, só a que falta fazer muda de equipe
    await prisma.ordemServico.deleteMany({}); await prisma.contrato.update({ where: { id: "ct1" }, data: { equipePreventivaId: "eqNorte" } });
    const feita = { status: "CONCLUIDA", duracaoMin: 240 }, osFeita = { status: "CONCLUIDA" };
    await os("ct1", "2026-11-03", { ...NORTE, ...feita }, osFeita); await os("ct1", "2026-11-04", { ...NORTE, duracaoMin: 240, status: "EM_ANDAMENTO", iniciadaEm: AGORA }, { status: "EM_ANDAMENTO" });
    await os("ct1", "2026-11-05", { ...feita, tecnicoId: "tBeto" }, osFeita); // sem equipe na OS: a do colaborador
    await os("ct1", "2026-11-06", { ...feita, tecnicoId: "tRita", equipeId: "eqSul" }, osFeita); // a Sul substituiu a Norte
    await os("ct1", "2026-11-27", { ...NORTE, duracaoMin: 240 });
    const visitas = async () => {
      const { numerosDasEquipes } = await import("@/lib/equipes/contratos-da-equipe-server");
      const carga = await cargaDasEquipes("e1", ["eqNorte", "eqSul"], 1), n = await numerosDasEquipes("e1", ["eqNorte", "eqSul"], true);
      return ["eqNorte", "eqSul"].map((q) => [carga.get(q)![0].visitas, n.porEquipe.get(q)?.visitas, ocupacao(carga.get(q)![0])]);
    };
    expect(await visitas()).toEqual([[4, 4, 11], [1, 1, 3]]);
    expect((await chamar("daEquipe", "GET", { id: "eqNorte" })).json.contratos.find((c: any) => c.id === "ct1").visitasNoMes).toBe(4);
    expect((await pedir({ contratoIds: ["ct1"], de: "eqNorte", para: "eqSul" })).json.ocupacao.map((l: any) => [l.meses[0].antes, l.meses[0].depois])).toEqual([[11, 8], [3, 5]]);
    await mover(["ct1"], "eqSul", { levarFuturas: true });
    expect(await visitas()).toEqual([[3, 3, 8], [2, 2, 5]]);
    expect((await chamar("daEquipe", "GET", { id: "eqSul" })).json.contratos.find((c: any) => c.id === "ct1").visitasNoMes).toBe(2);
    // Contrato sem equipe: quem recebe ganha só a que falta fazer; atendido por colaborador, a feita por ele fica com ele
    await prisma.contrato.update({ where: { id: "ct1" }, data: { equipePreventivaId: null } });
    expect((await pedir({ contratoIds: ["ct1"], de: null, para: "eqVazia" })).json.ocupacao).toHaveLength(1);
    expect((await pedir({ contratoIds: ["ct1"], de: null, para: "eqNorte" })).json.ocupacao.map((l: any) => [l.meses[0].antes, l.meses[0].depois])).toEqual([[8, 11]]);
    await prisma.contrato.update({ where: { id: "ct1" }, data: { tecnicoPreventivaId: "tBeto" } });
    expect((await cargaDasEquipes("e1", ["t:tBeto", "eqNorte"], 1)).get("t:tBeto")).toMatchObject([{ visitas: 2 }]);
    expect((await cargaDasEquipes("e1", ["eqNorte"], 1)).get("eqNorte")).toMatchObject([{ visitas: 2 }]);
    await prisma.contrato.update({ where: { id: "ct1" }, data: { tecnicoPreventivaId: null, equipePreventivaId: "eqSul" } });

    // Outra empresa não lê; quem não vê as OS não recebe a conta; sem permissão, não entra
    como(permissoesTotais(), "e2"); expect((await pedir({ contratoIds: ["ct1"], de: "eqSul", para: "eqNorte" })).json.ocupacao).toEqual([]);
    como(montarPermissoes({ equipes: ["visualizar", "gerenciar"], contratos: ["visualizar", "editar"] }));
    expect((await pedir({ contratoIds: ["ct1"], de: "eqSul", para: "eqNorte" })).json.ocupacao).toEqual([]);
    expect((await chamar("daEquipe", "GET", { id: "eqSul" })).json).not.toHaveProperty("carga");
    como(montarPermissoes({ equipes: ["visualizar"], contratos: ["editar"] })); expect((await pedir({ contratoIds: ["ct1"], de: null, para: null })).status).toBe(403);
  });

  it("a lista de Contratos filtra por equipe, colaborador e sem equipe; a consulta de diagnóstico só lê", async () => {
    const { whereContratos } = await import("@/lib/listas/filtros");
    await contrato("ct1", { equipePreventivaId: "eqNorte" }); await contrato("ct2", { tecnicoPreventivaId: "tRita" }); await contrato("ct3");
    const ids = async (equipeId: string) => (await prisma.contrato.findMany({ where: whereContratos("e1", { equipeId }), select: { id: true } })).map((c: any) => c.id);
    expect([await ids("eqNorte"), await ids("t:tRita"), await ids("SEM")]).toEqual([["ct1"], ["ct2"], ["ct3"]]);
    await plano("p1", "ct3", { equipePadraoId: "eqSul" }); await plano("p2", "ct3", { equipePadraoId: "eqSul" });
    const arq = path.join(RAIZ, "prisma/sql/diagnostico/contratos-e-equipe-dos-planos.sql");
    const comandos = fs.readFileSync(arq, "utf8").replace(/--.*$/gm, "");
    expect(comandos).not.toMatch(/\b(insert|update|delete|alter|drop|create|truncate)\b/i);
    const saida = execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-At", "-f", arq], { env: { ...process.env, PGOPTIONS: `-c search_path=${SCHEMA} -c default_transaction_read_only=on` } }).toString();
    expect(saida).toContain("|CT3|Clínica Boa Saúde (fictícia)||Plano p1: Sul | Plano p2: Sul|Sul|Pronto para aprovar");
    expect(saida).toContain("|CT1|Clínica Boa Saúde (fictícia)|Norte|");
  });
});
