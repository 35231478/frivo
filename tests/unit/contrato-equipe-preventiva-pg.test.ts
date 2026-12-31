/**
 * A EQUIPE DE CADA CONTRATO (30/12), PR 1. Rotas reais, Prisma real, PostgreSQL real (schema descartável). Prova:
 *  - herança: o item, depois o plano, depois o contrato; o plano em branco não copia o valor, então trocar a equipe do
 *    contrato vale para a próxima OS gerada; a OS gerada leva a equipe, as pessoas aptas e o veículo;
 *  - o tipo de OS com "Usar a equipe do contrato" desligado não herda; sem equipe em lugar nenhum, a OS nasce sem técnico;
 *  - salvar: uma equipe OU um colaborador, da empresa e ativo; a troca fica no Histórico; a que foi inativada depois não
 *    barra a edição; o campo ausente não mexe;
 *  - a OS aberta à mão e a solicitação aceita: só o tipo que usa (o padrão vem do cronograma); outra empresa não lê;
 *  - a reserva entra na OS gerada quando a titular está inativa ou sem ninguém apto, e o Histórico da OS diz por quê; sem
 *    reserva, sem técnico; mudar a equipe no contrato vale em todos os planos sem executor próprio; trocar a visita não
 *    muda o contrato;
 *  - duplicar leva a equipe ativa; renovar o plano segue o contrato.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/contrato-equipe-preventiva-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_contr_equipe_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-11-12T15:00:00.000Z");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Gabriela", email: "g@x.exemplo", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};

const ROTAS = {
  contratos: "contratos", contrato: "contratos/[id]", equipeDaOs: "contratos/equipe-da-os", plano: "pmocs/[id]", executor: "pmocs/[id]/executor",
  cronograma: "pmocs/[id]/cronograma", item: "pmocs/[id]/cronograma/[itemId]", renovacao: "pmocs/[id]/renovacao", equipes: "equipes", atividade: "ordens/[id]/atividades/[atividadeId]",
} as const;
async function chamar(rota: keyof typeof ROTAS, metodo: string, op: { id?: string; itemId?: string; atividadeId?: string; corpo?: unknown; query?: string } = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${ROTAS[rota]}/route`);
  const req = new NextRequest(`http://localhost/api/x${op.query ? `?${op.query}` : ""}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id: op.id ?? "", itemId: op.itemId ?? "", atividadeId: op.atividadeId ?? "" }) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null };
}

const RT = { rtNome: "Eng. Paula Rezende (fictícia)", rtCrea: "CREA-GO 000000", artNumero: "ART-0000-FICT" };
const item = (extra: Record<string, unknown> = {}) => ({ tipoOsId: "toPrev", dataInicio: "2026-11-12", intervaloMeses: 3, diaExecucao: 25, fimSemana: "MANTER", ...extra });
const corpoContrato = (extra: Record<string, unknown> = {}) => ({
  clienteId: "c1", tipo: "MANUTENCAO_PREVENTIVA", periodicidade: "MENSAL", dataInicio: "2026-11-01", valorMensal: 1000, diaFaturamento: 10,
  tipoVencimento: "DIAS_APOS_FATURAMENTO", diasAposVencimento: 10, ajusteFinsDeSemana: "MANTER", unidadeIds: ["u1"], ...extra,
});

describe.skipIf(!URL_PG)("Equipe da preventiva do contrato (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const novoContrato = async (extra: Record<string, unknown> = {}) => {
    const r = await chamar("contratos", "POST", { corpo: corpoContrato({ numero: `CT-${++n}`, ...extra }) });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return r.json.id as string;
  };
  const editar = (id: string, numero: string, extra: Record<string, unknown>) => chamar("contrato", "PUT", { id, corpo: corpoContrato({ numero, ...extra }) });
  const equipeDe = (id: string) => prisma.contrato.findUnique({ where: { id }, select: { equipePreventivaId: true, tecnicoPreventivaId: true } });
  const plano = async (contratoId: string | null, extra: Record<string, unknown> = {}) => (await prisma.pmoc.create({ data: {
    empresaId: "e1", clienteId: "c1", unidadeId: "u1", nome: "PMOC 2027: Clínica", status: "RASCUNHO", ...RT, contratoId,
    dataInicio: new Date("2026-11-12T00:00:00Z"), dataExpiracao: new Date("2027-11-11T00:00:00Z"), ...extra, equipamentos: { create: [{ equipamentoId: "q1" }] },
  }, select: { id: true } })).id as string;
  const novoItem = async (id: string, extra: Record<string, unknown> = {}) => {
    const r = await chamar("cronograma", "POST", { id, corpo: item(extra) });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return r.json.cronograma.itens.at(-1).id as string;
  };
  const publicar = async (id: string, contratoId: string | null) => {
    const r = await chamar("plano", "PUT", { id, corpo: { nome: "PMOC 2027: Clínica", clienteId: "c1", unidadeId: "u1", dataInicio: "2026-11-12", dataExpiracao: "2027-11-11", ...RT, status: "PUBLICADO", contratoId } });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
  };
  const executores = async (id: string) => (await prisma.atividadeOs.findMany({
    where: { ordemServico: { pmocExecucoes: { some: { pmocId: id } } } }, orderBy: { dataAgendada: "asc" },
    select: { tecnicoId: true, equipeId: true, veiculoId: true, ordemServicoId: true, tecnicosEquipe: { select: { tecnicoId: true } } },
  })).map((a: any) => ({ tecnicoId: a.tecnicoId, equipeId: a.equipeId, veiculoId: a.veiculoId, outros: a.tecnicosEquipe.map((t: any) => t.tecnicoId), osId: a.ordemServicoId }));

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
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Clínica Boa Saúde (fictícia)", cpfCnpj: "11222333000181" } });
    await prisma.unidade.create({ data: { id: "u1", empresaId: "e1", clienteId: "c1", nome: "Sede Centro" } });
    await prisma.tipoOs.createMany({ data: [
      { id: "toPrev", empresaId: "e1", nome: "Manutenção Preventiva" }, { id: "toCorr", empresaId: "e1", nome: "Manutenção Corretiva" },
      { id: "toVist", empresaId: "e1", nome: "Vistoria", usarEquipeContrato: true }, { id: "toLivre", empresaId: "e1", nome: "Limpeza química", usarEquipeContrato: false },
    ] });
    await prisma.tipoEquipamentoCustom.create({ data: { id: "teSplit", empresaId: "e1", nome: "Split", chaveEnum: "AR_CONDICIONADO_SPLIT" } });
    const comp = { competencias: { connect: [{ id: "toPrev" }, { id: "toLivre" }, { id: "toVist" }] } };
    const tec = (id: string, nome: string, extra: Record<string, unknown> = {}) => prisma.tecnico.create({ data: { id, empresaId: "e1", nome, cpf: id, telefone: "62900000000", ...extra } });
    await tec("tRita", "Rita Campos (fictícia)", comp); await tec("tLia", "Lia Souza (fictícia)", comp); await tec("tBeto", "Beto Lima (fictício)", comp);
    await tec("tInativo", "Ivo Nunes (fictício)", { ativo: false, ...comp });
    await prisma.tecnico.create({ data: { id: "tOutra", empresaId: "e2", nome: "De outra empresa (fictícia)", cpf: "tOutra", telefone: "62900000000" } });
    const eq = (id: string, nome: string, liderId: string, membros: string[], extra: Record<string, unknown> = {}) => prisma.equipe.create({ data: { id, empresaId: "e1", nome, liderId, membros: { connect: membros.map((m) => ({ id: m })) }, ...extra } });
    await eq("eqNorte", "Norte", "tLia", ["tLia", "tBeto"]); await eq("eqSul", "Sul", "tRita", ["tRita"]);
    await prisma.equipe.create({ data: { id: "eqOutra", empresaId: "e2", nome: "Outra", liderId: "tOutra", membros: { connect: [{ id: "tOutra" }] } } });
    await prisma.veiculo.create({ data: { id: "v1", empresaId: "e1", placa: "FIC0A01", modelo: "Furgão", marca: "Fictícia", ano: "2024", equipeId: "eqNorte" } });
    await prisma.equipamento.create({ data: { id: "q1", empresaId: "e1", unidadeId: "u1", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4", tipoEquipamentoId: "teSplit", nome: "Split recepção" } });
  }, 180_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
    await prisma.pmoc.deleteMany({});
    await prisma.ordemServico.deleteMany({});
    await prisma.equipe.updateMany({ data: { status: "ATIVA" } });
    como();
  });

  it("item e plano em branco: a OS gerada leva a equipe do contrato, as pessoas e o veículo dela", async () => {
    const k = await novoContrato({ equipePreventivaId: "eqNorte" });
    const id = await plano(k);
    await novoItem(id);
    await publicar(id, k);
    const ex = await executores(id);
    expect(ex).toHaveLength(4);
    for (const e of ex) expect(e).toMatchObject({ tecnicoId: "tLia", equipeId: "eqNorte", veiculoId: "v1", outros: ["tBeto"] });
    // o valor não foi copiado para o plano, e a tela diz de onde vem
    expect(await prisma.pmoc.findUnique({ where: { id }, select: { equipePadraoId: true, tecnicoPadraoId: true } })).toEqual({ equipePadraoId: null, tecnicoPadraoId: null });
    const c = (await chamar("cronograma", "GET", { id })).json;
    expect([c.executorPlano, c.executorContrato]).toEqual([null, "Equipe Norte"]);
    expect((await chamar("contratos", "GET", { query: "clienteId=c1" })).json.find((x: any) => x.id === k).equipe).toBe("Equipe Norte");
  });

  it("o plano vale antes do contrato, e o item antes do plano", async () => {
    const k = await novoContrato({ equipePreventivaId: "eqNorte" });
    const doPlano = await plano(k, { equipePadraoId: "eqSul" });
    await novoItem(doPlano); await publicar(doPlano, k);
    expect((await executores(doPlano)).every((e: any) => e.equipeId === "eqSul")).toBe(true);
    await prisma.pmoc.deleteMany({}); await prisma.ordemServico.deleteMany({});
    const doItem = await plano(k);
    await novoItem(doItem, { tecnicoId: "tRita" }); await publicar(doItem, k);
    expect((await executores(doItem)).every((e: any) => e.tecnicoId === "tRita" && e.equipeId === null)).toBe(true);
  });

  it("tipo de OS com a opção desligada não herda; contrato sem equipe funciona como antes", async () => {
    const k = await novoContrato({ equipePreventivaId: "eqNorte" });
    const id = await plano(k);
    await novoItem(id, { tipoOsId: "toLivre" }); await publicar(id, k);
    expect((await executores(id)).every((e: any) => !e.tecnicoId && !e.equipeId)).toBe(true);
    await prisma.pmoc.deleteMany({}); await prisma.ordemServico.deleteMany({});
    const sem = await novoContrato();
    expect(await equipeDe(sem)).toEqual({ equipePreventivaId: null, tecnicoPreventivaId: null });
    const semEquipe = await plano(sem);
    await novoItem(semEquipe); await publicar(semEquipe, sem);
    expect((await executores(semEquipe)).every((e: any) => !e.tecnicoId && !e.equipeId)).toBe(true);
  });

  it("equipe do contrato inativada depois: a OS nasce sem técnico e o contrato continua editável", async () => {
    const k = await novoContrato({ equipePreventivaId: "eqNorte" });
    await prisma.equipe.update({ where: { id: "eqNorte" }, data: { status: "INATIVA" } });
    const id = await plano(k);
    await novoItem(id); await publicar(id, k);
    expect((await executores(id)).every((e: any) => !e.tecnicoId && !e.equipeId)).toBe(true);
    expect((await chamar("equipeDaOs", "GET", { query: `contratoId=${k}` })).json.equipe).toMatchObject({ id: "eqNorte", ativa: false });
    const r = await editar(k, `CT-${n}`, { equipePreventivaId: "eqNorte", tecnicoPreventivaId: null, observacoes: "Portaria 24 h" });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect((await equipeDe(k)).equipePreventivaId).toBe("eqNorte");
    // escolher uma inativa num contrato que não a tinha não passa
    const outro = await chamar("contratos", "POST", { corpo: corpoContrato({ numero: "CT-INAT", equipePreventivaId: "eqNorte" }) });
    expect(outro.status).toBe(400);
  });

  it("salvar: um ou outro, da empresa e ativo; a troca vai ao Histórico e o campo ausente não mexe", async () => {
    for (const ruim of [{ equipePreventivaId: "eqOutra" }, { tecnicoPreventivaId: "tOutra" }, { tecnicoPreventivaId: "tInativo" }, { equipePreventivaId: "eqNorte", tecnicoPreventivaId: "tRita" }]) {
      const r = await chamar("contratos", "POST", { corpo: corpoContrato({ numero: "CT-RUIM", ...ruim }) });
      expect(r.status, JSON.stringify([ruim, r.json])).toBe(400);
    }
    const k = await novoContrato({ equipePreventivaId: "eqNorte" }), numero = `CT-${n}`;
    expect((await editar(k, numero, { equipePreventivaId: null, tecnicoPreventivaId: "tRita" })).status).toBe(200);
    expect(await equipeDe(k)).toEqual({ equipePreventivaId: null, tecnicoPreventivaId: "tRita" });
    const hist = JSON.stringify(await prisma.contratoHistoricoStatus.findMany({ where: { contratoId: k } }));
    expect(hist).toContain("Equipe da preventiva: Equipe Norte → Rita Campos (fictícia)");
    expect((await editar(k, numero, { observacoes: "Sem mexer na equipe" })).status).toBe(200);
    expect((await equipeDe(k)).tecnicoPreventivaId).toBe("tRita");
    expect((await editar(k, numero, { equipePreventivaId: "eqOutra", tecnicoPreventivaId: null })).status).toBe(400);
    expect((await equipeDe(k)).tecnicoPreventivaId).toBe("tRita");
  });

  it("a OS aberta à mão: o padrão liga o tipo usado em cronograma, a corretiva fica livre, a escolha da empresa vale", async () => {
    const k = await novoContrato({ equipePreventivaId: "eqNorte" });
    const ler = async (query: string) => (await chamar("equipeDaOs", "GET", { query })).json;
    expect((await ler(`contratoId=${k}`)).tipos).toEqual(["toVist"]); // toPrev ainda em nenhum cronograma
    const id = await plano(k);
    await novoItem(id); await publicar(id, k);
    const daOs = await ler(`contratoId=${k}`);
    expect(daOs.equipe).toEqual({ tipo: "equipe", id: "eqNorte", nome: "Equipe Norte", ativa: true });
    expect(daOs.tipos.sort()).toEqual(["toPrev", "toVist"]);
    // a OS aberta e o plano acham o contrato
    expect((await ler(`osId=${(await executores(id))[0].osId}`)).equipe).toEqual(daOs.equipe);
    expect((await ler(`pmocId=${id}`)).equipe).toEqual(daOs.equipe);
  });

  it("outra empresa não lê a equipe do contrato, e sem permissão de OS também não", async () => {
    const k = await novoContrato({ equipePreventivaId: "eqNorte" });
    como(permissoesTotais(), "e2");
    expect((await chamar("equipeDaOs", "GET", { query: `contratoId=${k}` })).json).toEqual({ equipe: null, reserva: null, tipos: [] });
    como(montarPermissoes({ clientes: ["visualizar"] }));
    expect((await chamar("equipeDaOs", "GET", { query: `contratoId=${k}` })).status).toBe(403);
    // quem edita contrato lista as equipes para escolher
    como(montarPermissoes({ contratos: ["visualizar", "editar"] }));
    expect((await chamar("equipes", "GET", { query: "resumo=1" })).json.map((e: any) => e.id).sort()).toEqual(["eqNorte", "eqSul"]);
  });

  it("limpar o executor do item leva as OS futuras para a equipe do contrato", async () => {
    const k = await novoContrato({ equipePreventivaId: "eqNorte" });
    const id = await plano(k), it1 = await novoItem(id, { tecnicoId: "tRita" });
    await publicar(id, k);
    expect((await chamar("executor", "GET", { id, query: `item=${it1}&tecnicoId=&equipeId=` })).json).toEqual({ n: 4 });
    const r = await chamar("item", "PUT", { id, itemId: it1, corpo: { ...item(), tecnicoId: null, equipeId: null, levarExecutor: true } });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect((await executores(id)).every((e: any) => e.equipeId === "eqNorte" && e.veiculoId === "v1")).toBe(true);
  });

  const historicoDaOs = async (id: string) => JSON.stringify(await prisma.osHistorico.findMany({ where: { ordemServico: { pmocExecucoes: { some: { pmocId: id } } } }, select: { detalhes: true } }));
  it("a reserva entra quando a titular está inativa ou sem ninguém apto, e o Histórico diz por quê", async () => {
    const k = await novoContrato({ equipePreventivaId: "eqNorte", equipeReservaId: "eqSul" });
    const normal = await plano(k);
    await novoItem(normal); await publicar(normal, k);
    expect((await executores(normal)).every((e: any) => e.equipeId === "eqNorte")).toBe(true);
    expect(await historicoDaOs(normal)).not.toContain("Reserva");
    await prisma.pmoc.deleteMany({}); await prisma.ordemServico.deleteMany({});

    await prisma.equipe.update({ where: { id: "eqNorte" }, data: { status: "INATIVA" } });
    const inativa = await plano(k);
    await novoItem(inativa); await publicar(inativa, k);
    expect((await executores(inativa)).every((e: any) => e.equipeId === "eqSul" && e.tecnicoId === "tRita")).toBe(true);
    expect(await historicoDaOs(inativa)).toContain("Reserva do contrato: a equipe Norte está inativa.");
    await prisma.pmoc.deleteMany({}); await prisma.ordemServico.deleteMany({});
    await prisma.equipe.update({ where: { id: "eqNorte" }, data: { status: "ATIVA" } });

    // só a Rita (reserva) atende a corretiva
    await prisma.tecnico.update({ where: { id: "tRita" }, data: { competencias: { connect: [{ id: "toCorr" }] } } });
    const semApto = await plano(k);
    await novoItem(semApto, { tipoOsId: "toCorr" }); await publicar(semApto, k);
    expect((await executores(semApto)).every((e: any) => e.equipeId === "eqSul")).toBe(true);
    expect(await historicoDaOs(semApto)).toContain("Reserva do contrato: a equipe Norte não tem colaboradores aptos neste tipo de OS.");
    await prisma.tecnico.update({ where: { id: "tRita" }, data: { competencias: { disconnect: [{ id: "toCorr" }] } } });
    await prisma.pmoc.deleteMany({}); await prisma.ordemServico.deleteMany({});

    // nem a reserva pode: sem técnico, com os dois motivos
    const ninguem = await plano(k);
    await novoItem(ninguem, { tipoOsId: "toCorr" }); await publicar(ninguem, k);
    expect((await executores(ninguem)).every((e: any) => !e.equipeId && !e.tecnicoId)).toBe(true);
    expect(await historicoDaOs(ninguem)).toMatch(/Sem técnico: a equipe Norte .*; na reserva, a equipe Sul /);
  });

  it("salvar a reserva: pede a titular, é outra, da empresa e ativa; vai ao Histórico", async () => {
    for (const ruim of [{ equipeReservaId: "eqSul" }, { equipePreventivaId: "eqNorte", equipeReservaId: "eqNorte" }, { equipePreventivaId: "eqNorte", equipeReservaId: "eqOutra" }, { equipePreventivaId: "eqNorte", tecnicoReservaId: "tInativo" }, { equipePreventivaId: "eqNorte", equipeReservaId: "eqSul", tecnicoReservaId: "tRita" }]) {
      const r = await chamar("contratos", "POST", { corpo: corpoContrato({ numero: "CT-RUIM", ...ruim }) });
      expect(r.status, JSON.stringify([ruim, r.json])).toBe(400);
      expect(r.json.campos).toHaveProperty("equipeReservaId");
    }
    const k = await novoContrato({ equipePreventivaId: "eqNorte" }), numero = `CT-${n}`;
    expect((await editar(k, numero, { equipeReservaId: "eqSul" })).status).toBe(200);
    expect(JSON.stringify(await prisma.contratoHistoricoStatus.findMany({ where: { contratoId: k } }))).toContain("Equipe reserva: — → Equipe Sul");
    // a reserva não fica sem titular, nem igual a ela
    expect((await editar(k, numero, { equipePreventivaId: null, tecnicoPreventivaId: null })).status).toBe(400);
    expect((await editar(k, numero, { equipePreventivaId: "eqSul", tecnicoPreventivaId: null })).status).toBe(400);
    expect((await editar(k, numero, { equipePreventivaId: "eqSul", tecnicoPreventivaId: null, equipeReservaId: "eqNorte" })).status).toBe(200);
    const { impactoEquipe } = await import("@/lib/inativacao-server");
    expect((await impactoEquipe("eqNorte", "e1"))!.avisos.join(" ")).toContain("É a reserva do contrato");
  });

  it("herança viva: mudou no contrato, muda em todos os planos sem executor próprio, sem cópia", async () => {
    const k = await novoContrato({ equipePreventivaId: "eqNorte" }), numero = `CT-${n}`;
    const a = await plano(k), b = await plano(k, { nome: "PMOC 2027: Anexo" }), proprio = await plano(k, { nome: "PMOC 2027: Com técnico", tecnicoPadraoId: "tBeto" });
    for (const id of [a, b, proprio]) await novoItem(id);
    const mostra = async (id: string) => { const c = (await chamar("cronograma", "GET", { id })).json; return c.executorPlano ?? c.executorContrato; };
    expect([await mostra(a), await mostra(b), await mostra(proprio)]).toEqual(["Equipe Norte", "Equipe Norte", "Beto Lima (fictício)"]);
    expect((await editar(k, numero, { equipePreventivaId: "eqSul", tecnicoPreventivaId: null })).status).toBe(200);
    expect([await mostra(a), await mostra(b), await mostra(proprio)]).toEqual(["Equipe Sul", "Equipe Sul", "Beto Lima (fictício)"]);
    expect(await prisma.pmoc.count({ where: { id: { in: [a, b] }, OR: [{ equipePadraoId: { not: null } }, { tecnicoPadraoId: { not: null } }] } })).toBe(0);
  });

  it("é preferência: trocar quem executa uma visita não muda o contrato, o plano nem as outras visitas", async () => {
    const k = await novoContrato({ equipePreventivaId: "eqNorte", equipeReservaId: "eqSul" });
    const id = await plano(k);
    await novoItem(id); await publicar(id, k);
    const v = await prisma.atividadeOs.findFirst({ where: { ordemServico: { pmocExecucoes: { some: { pmocId: id } } } }, orderBy: { dataAgendada: "asc" }, select: { id: true, ordemServicoId: true } });
    const r = await chamar("atividade", "PUT", { id: v.ordemServicoId, atividadeId: v.id, corpo: { tecnicoIds: ["tRita"], responsavelId: "tRita", equipeId: null } });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const ex = await executores(id);
    expect(ex[0]).toMatchObject({ tecnicoId: "tRita", equipeId: null });
    expect(ex.slice(1).every((e: any) => e.equipeId === "eqNorte")).toBe(true);
    expect(await equipeDe(k)).toEqual({ equipePreventivaId: "eqNorte", tecnicoPreventivaId: null });
    expect(await prisma.pmocCronograma.count({ where: { pmocId: id, OR: [{ tecnicoId: { not: null } }, { equipeId: { not: null } }] } })).toBe(0);
  });

  it("duplicar leva a equipe ativa; renovar o plano segue o contrato", async () => {
    const { modeloParaDuplicar } = await import("@/lib/contratos/duplicar-server");
    const k = await novoContrato({ equipePreventivaId: "eqNorte", tecnicoReservaId: "tRita" });
    expect(await modeloParaDuplicar("e1", k)).toMatchObject({ equipePreventivaId: "eqNorte", tecnicoReservaId: "tRita" });
    const id = await plano(k);
    await novoItem(id); await publicar(id, k);
    const ren = await chamar("renovacao", "POST", { id, corpo: { nome: "PMOC 2028: Clínica", dataInicio: "2027-11-12", dataExpiracao: "2028-11-11" } });
    expect(ren.status, JSON.stringify(ren.json)).toBe(201);
    const novo = await prisma.pmoc.findFirst({ where: { nome: "PMOC 2028: Clínica" }, select: { contratoId: true, equipePadraoId: true } });
    expect(novo).toEqual({ contratoId: k, equipePadraoId: null });
    await prisma.equipe.update({ where: { id: "eqNorte" }, data: { status: "INATIVA" } });
    expect(await modeloParaDuplicar("e1", k)).toMatchObject({ equipePreventivaId: null, tecnicoReservaId: null });
  });
});
