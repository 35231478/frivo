/**
 * PMOC B-1 — rotas reais com o Prisma real num PostgreSQL real (schema descartável via `prisma db push`), relógio parado em
 * 12/11/2026, 12:00 de Brasília. Dados fictícios.
 *  - B1: o técnico OU a equipe padrão do plano (e a troca por item) já nas OS geradas; as futuras sem ninguém recebem; quem
 *    foi escolhido à mão não muda; quem deixou de ser apto vira "sem técnico" com o motivo no histórico; o sino conta só o mês;
 *  - B2: o impacto e o cancelamento em lote das OS futuras não iniciadas (com motivo e trilha); o equipamento inativado ou
 *    que mudou de cliente sai sozinho das OS futuras, com o aviso;
 *  - B3: um equipamento em UM plano vigente; dois planos no mesmo local, só com aviso; o contrato ligado é do cliente;
 *  - o plano expirado ainda vai ao cliente, com "Vigência encerrada"; as leituras que o editor usa (equipes, contratos).
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/pmoc-b1-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Acao, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_pmoc_b1_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-11-12T15:00:00.000Z");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
/** Quem o cronograma manda avisar (o envio em si está em avisos-uma-vez-pg) */
const avisos = vi.hoisted(() => ({ lista: [] as string[] }));
vi.mock("@/lib/push/eventos", async (orig) => ({
  ...(await orig<typeof import("@/lib/push/eventos")>()),
  notificarOsCancelada: vi.fn(async (_e: string, os: string) => { avisos.lista.push(`cancelada ${os}`); }),
  notificarReagendamento: vi.fn(async (_e: string, a: string) => { avisos.lista.push(`reagendada ${a}`); }),
}));
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Gabriela", email: "g@x.exemplo", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const so = (m: Record<string, Acao[]>) => como(montarPermissoes(m));

const ROTAS = {
  planos: "pmocs", plano: "pmocs/[id]", equipamentos: "pmocs/[id]/equipamentos", cronograma: "pmocs/[id]/cronograma", item: "pmocs/[id]/cronograma/[itemId]",
  futuras: "pmocs/[id]/futuras", enviar: "pmocs/[id]/enviar", renovacao: "pmocs/[id]/renovacao",
  equipamento: "equipamentos/[id]", impactoEquipamento: "equipamentos/[id]/impacto", equipes: "equipes", contratos: "contratos",
} as const;
async function chamar(rota: keyof typeof ROTAS, metodo: string, op: { id?: string; itemId?: string; corpo?: unknown; query?: string } = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${ROTAS[rota]}/route`);
  const req = new NextRequest(`http://localhost/api/x${op.query ? `?${op.query}` : ""}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id: op.id ?? "", itemId: op.itemId ?? "" }) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null };
}

const RT = { rtNome: "Eng. Paula Rezende (fictícia)", rtCrea: "CREA-GO 000000", artNumero: "ART-0000-FICT" };
const corpo = (extra: Record<string, unknown> = {}) => ({ nome: "PMOC 2027 — Clínica", clienteId: "c1", unidadeId: "u1", dataInicio: "2026-11-12", dataExpiracao: "2027-11-11", ...RT, ...extra });
const item = (extra: Record<string, unknown> = {}) => ({ tipoOsId: "toMensal", dataInicio: "2026-11-12", intervaloMeses: 1, diaExecucao: 25, fimSemana: "MANTER", ...extra });

describe.skipIf(!URL_PG)("PMOC B-1 (PostgreSQL real)", () => {
  let prisma: any;
  const rascunho = async (equipamentoIds: string[], extra: Record<string, unknown> = {}) => (await prisma.pmoc.create({ data: {
    empresaId: "e1", clienteId: "c1", unidadeId: "u1", nome: "PMOC 2027 — Clínica", status: "RASCUNHO", ...RT,
    dataInicio: new Date("2026-11-12T00:00:00Z"), dataExpiracao: new Date("2027-11-11T00:00:00Z"), ...extra,
    equipamentos: { create: equipamentoIds.map((equipamentoId) => ({ equipamentoId })) },
  }, select: { id: true } })).id as string;
  const novoItem = async (id: string, extra: Record<string, unknown> = {}) => {
    const r = await chamar("cronograma", "POST", { id, corpo: item(extra) });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return r.json.cronograma.itens.at(-1).id as string;
  };
  const publicar = (id: string, extra: Record<string, unknown> = {}) => chamar("plano", "PUT", { id, corpo: corpo({ status: "PUBLICADO", ...extra }) });
  /** As atividades das OS do plano, em ordem de data: quem executa */
  type Exec = { dia: string; tecnicoId: string | null; equipeId: string | null; outros: string[]; status: string; osId: string };
  const executores = async (id: string): Promise<Exec[]> => (await prisma.atividadeOs.findMany({
    where: { ordemServico: { pmocExecucoes: { some: { pmocId: id } } } }, orderBy: { dataAgendada: "asc" },
    select: { dataAgendada: true, tecnicoId: true, equipeId: true, status: true, ordemServicoId: true, tecnicosEquipe: { select: { tecnicoId: true }, orderBy: { tecnicoId: "asc" } } },
  })).map((a: any) => ({ dia: a.dataAgendada.toISOString().slice(0, 10), tecnicoId: a.tecnicoId, equipeId: a.equipeId, outros: a.tecnicosEquipe.map((t: any) => t.tecnicoId), status: a.status, osId: a.ordemServicoId }));
  const historicoDaOs = async (osId: string) => (await prisma.osHistorico.findMany({ where: { ordemServicoId: osId }, orderBy: { criadoEm: "asc" }, select: { acao: true, detalhes: true } }));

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
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Clínica Boa Saúde (fictícia)", cpfCnpj: "11222333000181", email: "c@x.exemplo", celular: "62900002000" },
      { id: "c2", empresaId: "e1", nome: "Escritório Delta (fictício)", cpfCnpj: "45723174000110" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "u1", empresaId: "e1", clienteId: "c1", nome: "Sede Centro" },
      { id: "u1b", empresaId: "e1", clienteId: "c1", nome: "Anexo Norte" },
      { id: "u2", empresaId: "e1", clienteId: "c2", nome: "Delta Matriz" },
    ] });
    await prisma.tipoOs.createMany({ data: [{ id: "toMensal", empresaId: "e1", nome: "Manutenção Preventiva" }, { id: "toQuimica", empresaId: "e1", nome: "Limpeza química" }] });
    await prisma.tipoEquipamentoCustom.createMany({ data: [{ id: "teSplit", empresaId: "e1", nome: "Split", chaveEnum: "AR_CONDICIONADO_SPLIT" }] });
    const tec = (id: string, nome: string, extra: Record<string, unknown> = {}) => prisma.tecnico.create({ data: { id, empresaId: "e1", nome, cpf: id, telefone: "62900000000", ...extra } });
    await tec("tRita", "Rita Campos (fictícia)", { competencias: { connect: [{ id: "toMensal" }, { id: "toQuimica" }] } });
    await tec("tLia", "Lia Souza (fictícia)", { competencias: { connect: [{ id: "toMensal" }] } });
    await tec("tBeto", "Beto Lima (fictício)", { competencias: { connect: [{ id: "toMensal" }] } });
    await tec("tSem", "Sem Competência (fictício)");
    await tec("tInativo", "Inativo (fictício)", { ativo: false, competencias: { connect: [{ id: "toMensal" }] } });
    await prisma.equipe.create({ data: { id: "eqNorte", empresaId: "e1", nome: "Norte", liderId: "tLia", membros: { connect: [{ id: "tLia" }, { id: "tBeto" }, { id: "tSem" }] } } });
    await prisma.equipe.create({ data: { id: "eqVazia", empresaId: "e1", nome: "Sem aptos", membros: { connect: [{ id: "tSem" }] } } });
    await prisma.contrato.createMany({ data: [
      { id: "k1", empresaId: "e1", clienteId: "c1", numero: "CT-2027-001", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2026-11-01") },
      { id: "k2", empresaId: "e1", clienteId: "c2", numero: "CT-2027-002", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2026-11-01") },
    ] });
    const eq = (id: string, unidadeId: string, nome: string) => ({ id, empresaId: "e1", unidadeId, tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4", tipoEquipamentoId: "teSplit", nome });
    await prisma.equipamento.createMany({ data: [eq("q1", "u1", "Split recepção"), eq("q2", "u1", "Split consultório"), eq("q3", "u1b", "Split sala de espera")] });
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
    await prisma.equipamento.updateMany({ data: { ativo: true } });
    for (const [id, unidadeId] of [["q1", "u1"], ["q2", "u1"], ["q3", "u1b"]]) await prisma.equipamento.update({ where: { id }, data: { unidadeId } });
    await prisma.tecnico.update({ where: { id: "tRita" }, data: { ativo: true, competencias: { set: [{ id: "toMensal" }, { id: "toQuimica" }] } } });
    como();
  });

  /* ───────── B1: quem executa ───────── */
  it("técnico padrão: as OS do cronograma já nascem com ele", async () => {
    const id = await rascunho(["q1"]);
    await novoItem(id, { intervaloMeses: 6 });
    expect((await publicar(id, { tecnicoPadraoId: "tRita" })).status).toBe(200);
    expect(await prisma.pmoc.findUnique({ where: { id }, select: { tecnicoPadraoId: true, equipePadraoId: true } })).toEqual({ tecnicoPadraoId: "tRita", equipePadraoId: null });
    expect((await executores(id)).map((a) => [a.dia, a.tecnicoId, a.equipeId, a.outros])).toEqual([["2026-11-25", "tRita", null, []], ["2027-05-25", "tRita", null, []]]);
  });

  it("equipe no ITEM (troca o padrão do plano): entram os membros aptos no tipo de OS, o líder responde", async () => {
    const id = await rascunho(["q1"]);
    await novoItem(id, { intervaloMeses: 6, equipeId: "eqNorte" });
    expect((await publicar(id, { tecnicoPadraoId: "tRita" })).status).toBe(200);
    // tSem (sem competência) fica de fora; a líder Lia responde e o Beto vai junto
    expect((await executores(id)).map((a) => [a.tecnicoId, a.equipeId, a.outros])).toEqual([["tLia", "eqNorte", ["tBeto"]], ["tLia", "eqNorte", ["tBeto"]]]);
  });

  it("sem nada no plano nem no item: a OS nasce sem técnico, como antes", async () => {
    const id = await rascunho(["q1"]);
    await novoItem(id, { intervaloMeses: 6 });
    expect((await publicar(id)).status).toBe(200);
    expect((await executores(id)).map((a) => [a.tecnicoId, a.equipeId])).toEqual([[null, null], [null, null]]);
  });

  it("padrão escolhido DEPOIS: as OS futuras sem ninguém recebem; a escolhida à mão e a iniciada não mudam", async () => {
    const id = await rascunho(["q1"]);
    await novoItem(id, { intervaloMeses: 3 });
    expect((await publicar(id)).status).toBe(200);
    const [a1, a2, a3] = await executores(id);
    await prisma.atividadeOs.updateMany({ where: { ordemServicoId: a2.osId }, data: { tecnicoId: "tLia" } });  // escolhida à mão
    await prisma.atividadeOs.updateMany({ where: { ordemServicoId: a3.osId }, data: { status: "EM_ANDAMENTO" } }); // já começou
    const r = await publicar(id, { tecnicoPadraoId: "tRita" });
    expect(r.json.osAtribuidas).toBe(2); // a 1ª e a 4ª
    const depois = await executores(id);
    expect(depois.map((a) => a.tecnicoId)).toEqual(["tRita", "tLia", null, "tRita"]);
    expect((await historicoDaOs(a1.osId)).map((h: any) => h.acao)).toContain("Executor atribuído pelo cronograma do PMOC");
  });

  it("quem deixou de ser apto depois de escolhido (perdeu a competência): a OS nasce sem técnico e o histórico diz por quê", async () => {
    const id = await rascunho(["q1"]);
    await novoItem(id, { intervaloMeses: 6 });
    expect((await chamar("plano", "PUT", { id, corpo: corpo({ tecnicoPadraoId: "tRita" }) })).status).toBe(200);
    await prisma.tecnico.update({ where: { id: "tRita" }, data: { competencias: { set: [] } } });
    expect((await publicar(id)).status).toBe(200);
    const [a] = await executores(id);
    expect(a.tecnicoId).toBeNull();
    expect((await historicoDaOs(a.osId))[0].detalhes).toContain("Sem técnico: Rita Campos (fictícia) não tem competência neste tipo de OS.");
  });

  it("escolher: técnico inativo, sem competência no tipo do item, equipe sem aptos e os dois juntos → recusa no campo 'Quem executa'", async () => {
    const id = await rascunho(["q1"]);
    await novoItem(id);
    const p1 = await chamar("plano", "PUT", { id, corpo: corpo({ tecnicoPadraoId: "tInativo" }) });
    expect(p1).toMatchObject({ status: 400, json: { erro: "Técnico inválido ou inativo. Escolha outro.", campos: { executorPadrao: "Técnico inválido ou inativo. Escolha outro." } } });
    const p2 = await chamar("plano", "PUT", { id, corpo: corpo({ tecnicoPadraoId: "tSem" }) });
    expect(p2.json.campos.executorPadrao).toBe("Sem competência neste tipo de OS: Sem Competência (fictício) (item “Manutenção Preventiva” do cronograma).");
    const p3 = await chamar("plano", "PUT", { id, corpo: corpo({ tecnicoPadraoId: "tRita", equipePadraoId: "eqNorte" }) });
    expect(p3.json.campos.executorPadrao).toBe("Escolha um técnico OU uma equipe, não os dois.");
    const i1 = await chamar("cronograma", "POST", { id, corpo: item({ equipeId: "eqVazia" }) });
    expect(i1).toMatchObject({ status: 400, json: { campos: { executor: "A equipe não tem colaboradores ativos com competência neste tipo de OS. Adicione colaboradores à equipe." } } });
    const i2 = await chamar("cronograma", "POST", { id, corpo: item({ tecnicoId: "tSem" }) });
    expect(i2.json.campos.executor).toBe("Sem competência neste tipo de OS: Sem Competência (fictício).");
    expect(await prisma.pmoc.findUnique({ where: { id }, select: { tecnicoPadraoId: true } })).toEqual({ tecnicoPadraoId: null }); // nada gravado
  });

  it("QA-35: item com \"O do plano\" num tipo que a equipe do plano não atende é recusado NA HORA, no próprio item", async () => {
    const id = await rascunho(["q1"]);
    // A equipe Norte atende Manutenção Preventiva (Lia e Beto), mas ninguém dela tem Limpeza química
    expect((await chamar("plano", "PUT", { id, corpo: corpo({ equipePadraoId: "eqNorte" }) })).status).toBe(200);
    const recusado = await chamar("cronograma", "POST", { id, corpo: item({ tipoOsId: "toQuimica" }) });
    expect(recusado.status).toBe(400);
    expect(recusado.json.campos.executor).toBe("Quem executa o plano não atende este tipo de OS: escolha quem executa este item. A equipe não tem colaboradores ativos com competência neste tipo de OS. Adicione colaboradores à equipe.");
    expect(await prisma.pmocCronograma.count({ where: { pmocId: id } })).toBe(0); // nada gravado
    // No tipo que a equipe atende, ou com quem tem a competência escolhido no item, passa
    const preventiva = await novoItem(id);
    await novoItem(id, { tipoOsId: "toQuimica", tecnicoId: "tRita" });
    // Editar o item da preventiva para Limpeza química sem mandar o executor (fica "O do plano"): recusado também
    const edicao = await chamar("item", "PUT", { id, itemId: preventiva, corpo: item({ tipoOsId: "toQuimica" }) });
    expect(edicao.status).toBe(400);
    expect(edicao.json.campos.executor).toContain("Quem executa o plano não atende este tipo de OS");
    // E a identificação do plano continua salvando (o erro não aparece mais só lá, depois)
    expect((await chamar("plano", "PUT", { id, corpo: corpo({ equipePadraoId: "eqNorte" }) })).status).toBe(200);
  });

  it("QA-35: o seletor do item lista só as equipes com alguém competente no tipo de OS (como os técnicos)", async () => {
    const nomes = async (query: string) => (await chamar("equipes", "GET", { query })).json.map((e: any) => e.nome);
    expect(await nomes("resumo=1")).toEqual(["Norte", "Sem aptos"]);
    expect(await nomes("resumo=1&tipoOsId=toMensal")).toEqual(["Norte"]);
    expect(await nomes("resumo=1&tipoOsId=toQuimica")).toEqual([]);
    // Tipo de outra empresa não abre nada
    como(permissoesTotais(), "e2");
    expect(await nomes("resumo=1&tipoOsId=toMensal")).toEqual([]);
  });

  it("o sino e as Pendências: a OS do PMOC sem técnico conta só do mês corrente para trás", async () => {
    const { whereOsSemTecnico } = await import("@/lib/os/sem-tecnico");
    const id = await rascunho(["q1"]);
    await novoItem(id, { diaExecucao: 25 });
    expect((await publicar(id)).status).toBe(200);
    expect(await prisma.ordemServico.count({ where: { pmocExecucoes: { some: { pmocId: id } } } })).toBe(12);
    const conta = () => prisma.ordemServico.count({ where: { empresaId: "e1", ...whereOsSemTecnico(AGORA) } });
    expect(await conta()).toBe(1); // só a de 25/11 (o mês corrente)
    // Uma OS comum sem técnico, para daqui a 3 meses: conta (a regra de sempre); e uma do PMOC atrasada também
    await prisma.ordemServico.create({ data: { empresaId: "e1", numero: "OS-AVULSA", clienteId: "c1", unidadeId: "u1", criadoPorId: "uA", descricao: "Corretiva", status: "AGENDADA", atividades: { create: { empresaId: "e1", titulo: "Corretiva", status: "AGENDADA", dataAgendada: new Date("2027-02-10T15:00:00Z") } } } });
    expect(await conta()).toBe(2);
    expect(await prisma.ordemServico.count({ where: { empresaId: "e1", ...whereOsSemTecnico(new Date("2027-01-20T15:00:00Z")) } })).toBe(4); // nov, dez (atrasadas), jan + a avulsa
  });

  /* ───────── B2: as OS futuras ───────── */
  it("cancelar em lote: só as futuras NÃO iniciadas, com o motivo em cada OS e a trilha no plano; exige 'Ordens de serviço › Excluir'", async () => {
    const id = await rascunho(["q1"]);
    await novoItem(id, { intervaloMeses: 3 });
    expect((await publicar(id)).status).toBe(200);
    const [a1, a2] = await executores(id);
    await prisma.atividadeOs.updateMany({ where: { ordemServicoId: a1.osId }, data: { status: "EM_ANDAMENTO" } });
    await prisma.atividadeEquipamento.updateMany({ where: { atividade: { ordemServicoId: a2.osId } }, data: { feito: true } });
    expect((await chamar("plano", "DELETE", { id })).status).toBe(200); // inativar
    const lista = await chamar("futuras", "GET", { id });
    expect(lista.json.podeCancelar).toBe(true);
    expect(lista.json.ordens.map((o: any) => [o.data, o.local, o.equipamentos])).toEqual([["2027-05-25", "Sede Centro", 1], ["2027-08-25", "Sede Centro", 1]]);
    // Sem "Ordens de serviço › Excluir": vê o impacto, não cancela
    so({ pmoc: ["visualizar", "editar"] });
    expect((await chamar("futuras", "GET", { id })).json.podeCancelar).toBe(false);
    expect(await chamar("futuras", "POST", { id, corpo: { motivo: "Cliente encerrou o contrato" } })).toMatchObject({ status: 403 });
    como();
    expect(await chamar("futuras", "POST", { id, corpo: { motivo: "ok" } })).toMatchObject({ status: 400, json: { campos: { motivo: "Informe o motivo do cancelamento (mín. 3 caracteres)." } } });
    avisos.lista = [];
    const r = await chamar("futuras", "POST", { id, corpo: { motivo: "Cliente encerrou o contrato" } });
    expect(r.json.canceladas).toHaveLength(2);
    await vi.waitFor(() => expect(avisos.lista.filter((a) => a.startsWith("cancelada "))).toHaveLength(2)); // os colaboradores escalados são avisados
    expect((await executores(id)).map((a) => a.status)).toEqual(["EM_ANDAMENTO", "AGENDADA", "AGENDADA", "AGENDADA"]);
    const status = await prisma.ordemServico.findMany({ where: { pmocExecucoes: { some: { pmocId: id } } }, orderBy: { previsaoConclusao: "asc" }, select: { status: true } });
    expect(status.map((s: any) => s.status)).toEqual(["AGENDADA", "AGENDADA", "CANCELADA", "CANCELADA"]);
    const [, , a3] = await executores(id);
    expect((await historicoDaOs(a3.osId)).at(-1)).toEqual({ acao: "OS inativada (cancelada)", detalhes: "AGENDADA → CANCELADA — Motivo: Cliente encerrou o contrato (cancelamento em lote do PMOC 2027 — Clínica)." });
    expect(await prisma.pmocHistorico.findFirst({ where: { pmocId: id, acao: "2 OS futuras canceladas" }, select: { detalhes: true } })).toMatchObject({ detalhes: expect.stringContaining("Motivo: Cliente encerrou o contrato.") });
    // De novo: nada mais a cancelar
    expect((await chamar("futuras", "GET", { id })).json.ordens).toEqual([]);
  });

  it("a OS futura que já está numa MEDIÇÃO não é cancelada no lote: fica, e o retorno diz qual e por quê (a trava de sempre)", async () => {
    const id = await rascunho(["q1"]);
    await novoItem(id, { intervaloMeses: 6 });
    expect((await publicar(id)).status).toBe(200);
    const [a1, a2] = await executores(id);
    const med = await prisma.medicao.create({ data: { empresaId: "e1", clienteId: "c1", numero: "MED-1", tokenPublico: "tok-med-b1", status: "APROVADA" } });
    await prisma.medicaoItem.create({ data: { medicaoId: med.id, ordemServicoId: a2.osId, descricao: "OS da medição", quantidade: 1, valorUnitario: 1, valorTotal: 1 } });
    const r = await chamar("futuras", "POST", { id, corpo: { motivo: "Cliente encerrou o contrato" } });
    expect(r.json.canceladas).toHaveLength(1);
    expect(r.json.travadas).toEqual([{ numero: expect.any(String), motivo: expect.stringMatching(/já está na fatura/) }]);
    const status = async (osId: string) => (await prisma.ordemServico.findUnique({ where: { id: osId }, select: { status: true } })).status;
    expect([await status(a1.osId), await status(a2.osId)]).toEqual(["CANCELADA", "AGENDADA"]);
    expect((await prisma.pmocHistorico.findFirst({ where: { pmocId: id, acao: "1 OS futura cancelada" } })).detalhes).toMatch(/Ficaram: OS-/);
  });

  it("encurtar a vigência: o impacto e o cancelamento só pegam as OS depois do novo último dia", async () => {
    const id = await rascunho(["q1"]);
    await novoItem(id, { intervaloMeses: 3 });
    expect((await publicar(id)).status).toBe(200);
    expect((await publicar(id, { dataExpiracao: "2027-06-30" })).status).toBe(200);
    expect((await chamar("futuras", "GET", { id, query: "apos=2027-06-30" })).json.ordens.map((o: any) => o.data)).toEqual(["2027-08-25"]);
    expect((await chamar("futuras", "POST", { id, corpo: { motivo: "Vigência encurtada", apos: "2027-06-30" } })).json.canceladas).toHaveLength(1);
  });

  it("equipamento inativado: o aviso antes e, depois, sai sozinho das OS futuras; a OS que fica vazia é cancelada; o plano registra", async () => {
    const id = await rascunho(["q1", "q2", "q3"]);
    await novoItem(id, { intervaloMeses: 6 });
    expect((await publicar(id)).status).toBe(200);
    const aviso = await chamar("impactoEquipamento", "GET", { id: "q3" });
    expect(aviso.json.avisos).toEqual(["Sai de 2 OS futuras do PMOC 2027 — Clínica ainda não iniciadas; a que ficar sem equipamento é cancelada."]);
    const r = await chamar("equipamento", "DELETE", { id: "q3" });
    expect(r.json.pmoc).toBe("Saiu de 2 OS futuras do PMOC 2027 — Clínica (2 canceladas por ficar sem equipamento).");
    // q3 era sozinho no Anexo: as 2 OS dele foram canceladas; as da Sede seguem com q1 e q2
    const os = await prisma.ordemServico.findMany({ where: { pmocExecucoes: { some: { pmocId: id } } }, select: { status: true, unidadeId: true } });
    expect(os.filter((o: any) => o.unidadeId === "u1").every((o: any) => o.status === "AGENDADA")).toBe(true);
    expect(await prisma.ordemServico.count({ where: { unidadeId: "u1b", status: "CANCELADA" } })).toBe(2);
    expect(await prisma.pmocHistorico.findFirst({ where: { pmocId: id, acao: "Equipamento inativado: saiu das OS futuras" } })).toBeTruthy();
    // Um da Sede inativado: sai da OS, que continua com o outro
    await chamar("equipamento", "DELETE", { id: "q2" });
    expect((await executores(id)).filter((a) => a.status === "AGENDADA").length).toBeGreaterThan(0);
    expect(await prisma.atividadeEquipamento.count({ where: { equipamentoId: "q2", atividade: { status: "AGENDADA", ordemServico: { status: "AGENDADA" } } } })).toBe(0);
  });

  it("equipamento levado para OUTRO cliente pela edição do cadastro: sai sozinho das OS futuras do plano, com o aviso", async () => {
    const id = await rascunho(["q1", "q2"]);
    await novoItem(id, { intervaloMeses: 6 });
    expect((await publicar(id)).status).toBe(200);
    const r = await chamar("equipamento", "PUT", { id: "q2", corpo: { tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "teSplit", marca: "LG", modelo: "S4", nome: "Split consultório", unidadeId: "u2" } });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json.pmoc).toBe("Saiu de 2 OS futuras do PMOC 2027 — Clínica.");
    expect(await prisma.atividadeEquipamento.count({ where: { equipamentoId: "q2" } })).toBe(0);
    // Mudar de unidade DENTRO do mesmo cliente: as OS futuras do plano vão com ele para o local novo
    const r2 = await chamar("equipamento", "PUT", { id: "q1", corpo: { tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "teSplit", marca: "LG", modelo: "S4", nome: "Split recepção", unidadeId: "u1b" } });
    expect(r2.json.pmoc).toBe("2 OS futuras do PMOC 2027 — Clínica no novo local.");
    const dele = await prisma.ordemServico.findMany({ where: { status: { not: "CANCELADA" }, atividades: { some: { equipamentos: { some: { equipamentoId: "q1" } } } } }, select: { unidadeId: true } });
    expect(dele.map((o: { unidadeId: string }) => o.unidadeId)).toEqual(["u1b", "u1b"]);
  });

  /* ───────── B3: um plano vigente por equipamento; contrato ───────── */
  it("um equipamento em UM plano vigente: publicar o segundo, ou incluir nele, é recusado; a renovação (vigência seguinte) passa", async () => {
    const a = await rascunho(["q1"]);
    expect((await publicar(a)).status).toBe(200);
    const b = await rascunho(["q1", "q2"]);
    const r = await publicar(b);
    expect(r).toMatchObject({ status: 409, json: { erro: "Split recepção já está no PMOC 2027 — Clínica, vigente até 11/11/2027. Um equipamento só pode estar em um plano vigente: tire-o de um dos dois." } });
    // Sem o q1, o B publica; incluir o q1 nele depois também é recusado
    await chamar("equipamentos", "DELETE", { id: b, query: "equipamentoId=q1" });
    expect((await publicar(b)).status).toBe(200);
    expect((await chamar("equipamentos", "POST", { id: b, corpo: { equipamentoIds: ["q1"] } })).status).toBe(409);
    // A renovação de A (vigência seguinte, sem cruzar) publica com o mesmo q1
    const ren = await chamar("renovacao", "POST", { id: a, corpo: { nome: "PMOC 2028 — Clínica", dataInicio: "2027-11-12", dataExpiracao: "2028-11-11" } });
    expect((await publicar(ren.json.id, { nome: "PMOC 2028 — Clínica", dataInicio: "2027-11-12", dataExpiracao: "2028-11-11" })).status).toBe(200);
    // Plano INATIVO não conta como vigente: com A inativado, outro plano deste período pode ter o q1
    // (a renovação começa em 12/11/2027, depois do fim deste período: não cruza)
    await chamar("plano", "DELETE", { id: a });
    const c = await rascunho(["q1"]);
    expect((await publicar(c)).status).toBe(200);
  });

  it("o equipamento que MUDOU DE CLIENTE não prende o plano antigo: o plano do cliente novo publica com ele", async () => {
    const a = await rascunho(["q1", "q2"]);
    expect((await publicar(a)).status).toBe(200);
    // q2 vai para a unidade do Escritório Delta (o plano da Clínica deixa de cobri-lo, mas o vínculo fica guardado)
    await prisma.equipamento.update({ where: { id: "q2" }, data: { unidadeId: "u2" } });
    const delta = await rascunho(["q2"], { clienteId: "c2", unidadeId: "u2", nome: "PMOC 2027 — Delta" });
    const r = await publicar(delta, { clienteId: "c2", unidadeId: "u2", nome: "PMOC 2027 — Delta" });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
  });

  it("dois planos vigentes no MESMO local: permitido, com o aviso na resposta e no histórico", async () => {
    const a = await rascunho(["q1"]);
    expect((await publicar(a)).status).toBe(200);
    const b = await rascunho(["q2"], { nome: "PMOC 2027 — Clínica (sistema 2)" });
    const r = await publicar(b, { nome: "PMOC 2027 — Clínica (sistema 2)" });
    expect(r.status).toBe(200);
    expect(r.json.avisos).toEqual(["Já há o PMOC 2027 — Clínica vigente neste local (até 11/11/2027). Os dois valem: confira se cada um cobre um sistema."]);
    expect(await prisma.pmocHistorico.findFirst({ where: { pmocId: b, acao: "Publicado com outro plano vigente no mesmo local" } })).toBeTruthy();
    // Em outro local, nenhum aviso
    const c = await rascunho(["q3"], { unidadeId: "u1b" });
    expect((await publicar(c, { unidadeId: "u1b" })).json.avisos).toEqual([]);
  });

  it("contrato ligado: opcional e do MESMO cliente (o erro cai no campo); ausente mantém, vazio desliga", async () => {
    const id = await rascunho(["q1"]);
    expect(await chamar("plano", "PUT", { id, corpo: corpo({ contratoId: "k2" }) })).toMatchObject({ status: 400, json: { campos: { contratoId: "O contrato não é deste cliente." } } });
    expect((await chamar("plano", "PUT", { id, corpo: corpo({ contratoId: "k1" }) })).json.contrato).toMatchObject({ id: "k1", numero: "CT-2027-001", status: "ATIVO" });
    expect((await chamar("plano", "PUT", { id, corpo: corpo() })).json.contratoId).toBe("k1");     // ausente: fica
    expect((await chamar("plano", "PUT", { id, corpo: corpo({ contratoId: "" }) })).json.contratoId).toBeNull(); // vazio: sai
  });

  /* ───────── pequenas e leituras ───────── */
  it("plano expirado vai ao cliente, mas com 'Vigência encerrada' no texto e no histórico", async () => {
    const id = await rascunho(["q1"], { status: "PUBLICADO", dataInicio: new Date("2025-11-01T00:00:00Z"), dataExpiracao: new Date("2026-10-31T00:00:00Z") });
    const r = await chamar("enviar", "POST", { id, corpo: { canal: "WHATSAPP" } });
    expect(r.status).toBe(200);
    expect(decodeURIComponent(r.json.whatsappUrl)).toContain("VIGÊNCIA ENCERRADA em 31/10/2026: este plano não está mais em vigor.");
    expect((await prisma.pmocHistorico.findFirst({ where: { pmocId: id, acao: "Documento enviado por WhatsApp" } })).detalhes).toContain("Vigência encerrada em 31/10/2026.");
  });

  it("o que o editor lê: equipes (resumo) e contratos para quem cria/edita PMOC; nada além", async () => {
    so({ pmoc: ["visualizar", "editar"] });
    expect((await chamar("equipes", "GET", { query: "resumo=1" })).json.map((e: any) => e.nome)).toEqual(["Norte", "Sem aptos"]);
    expect((await chamar("equipes", "GET")).status).toBe(403); // a lista completa (com fotos), não
    expect((await chamar("contratos", "GET", { query: "clienteId=c1" })).json.map((c: any) => c.numero)).toEqual(["CT-2027-001"]);
    so({ pmoc: ["visualizar"] });
    expect((await chamar("equipes", "GET", { query: "resumo=1" })).status).toBe(403);
    expect((await chamar("contratos", "GET")).status).toBe(403);
  });
});
