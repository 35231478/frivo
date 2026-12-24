/**
 * T5 (leva de campo 05/12) — DESVINCULAR equipamento da OS, no servidor (rotas reais, Prisma real, PostgreSQL real; o
 * schema é descartável). Pela fila de sincronização do app e pela rota da OS do escritório:
 *  - empresa: nada de outra empresa entra (a atividade, o removido, a recuperação);
 *  - quem pode: o vinculado em campo, por quem vinculou ou pelo responsável; a permissão da empresa (desligada recusa);
 *  - previsto (escritório/contrato) × vinculado em campo: o previsto não sai pelo app;
 *  - colega com fotos/respostas: só o responsável;
 *  - OS concluída: não desvincula; atividade concluída enquanto sem sinal: a recusa N9 (410);
 *  - mover: respostas, fotos, observação e materiais vão para o outro; item respondido nos dois recusa;
 *  - apagar: sai das tabelas da execução (o relatório não vê), fica nos removidos e o escritório recupera até concluir;
 *  - histórico da OS: quem, quando, o quê;
 *  - comissão e contagem refeitas (o equipamento que saiu deixa de contar e a parte do outro sobe);
 *  - sem sinal: a fila chega em ordem (vincular › responder › apagar); recusado não trava o resto.
 * Dados fictícios.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/leva-campo-t5-pg --maxWorkers=1
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";
import {
  ACAO_DESVINCULADO, ACAO_DESVINCULADO_APAGADO, ACAO_DESVINCULADO_MOVIDO, ACAO_REMOVIDO_RECUPERADO, MSG_CONFLITO_MOVER, MSG_DESTINO_FORA,
  MSG_DESVINCULAR_DESLIGADO, MSG_JA_FORA, MSG_OS_CONCLUIDA, MSG_PREVISTO, MSG_SO_QUEM_VINCULOU, MSG_TEM_REGISTROS, msgSoResponsavel,
} from "@/lib/tecnico/desvincular";
import { MSG_VINCULO_COM_EXECUCAO } from "@/lib/tecnico/desfazer-cadastro";
// (lib/execucao/contexto abre o Prisma: importado antes do DATABASE_URL do schema descartável, cairia sem banco)
const MSG_BLOQUEADA = "Atividade concluída: reabra a atividade para alterar a execução.";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_leva_t5_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const tecnico = (id: string, nome: string, tecnicoId: string, empresaId = "e1") =>
  () => { sessao.atual = { user: { id, name: nome, email: `${id}@ficticio.test`, empresaId, role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId } }; };
/** Carlos: o responsável da atividade (líder) */
const comoCarlos = tecnico("uC", "Carlos", "tC");
/** João: da equipe, não é o responsável */
const comoJoao = tecnico("uJ", "João", "tJ");
const comoEscritorio = () => { sessao.atual = { user: { id: "uA", name: "Ana", email: "uA@ficticio.test", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } }; };
const comoOutraEmpresa = () => { sessao.atual = { user: { id: "uB", name: "Beto", email: "uB@ficticio.test", empresaId: "e2", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } }; };

async function chamar(rota: string, metodo: string, params: Record<string, string>, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null };
}
const sync = async (operacoes: unknown[]) => (await chamar("tecnico/sync", "POST", {}, { operacoes })).json.resultados as any[];
const op = (tipo: string, atividadeId: string, extra: Record<string, unknown> = {}) => ({ id: randomUUID(), tipo, atividadeId, em: new Date().toISOString(), ...extra });
const desvincular = (atividadeId: string, equipamentoId: string, modo = "desvincular", destinoId?: string) =>
  op("desvincularEquipamento", atividadeId, { dados: { equipamentoId, modo, ...(destinoId && { destinoId }) } });
const vincular = (atividadeId: string, ...equipamentoIds: string[]) => op("vincular", atividadeId, { equipamentoIds });
const responder = (atividadeId: string, equipamentoId: string, itemId = "i1", status = "OK") => op("resposta", atividadeId, { equipamentoId, itemId, dados: { status } });
const ESC = "ordens/[id]/atividades/[atividadeId]/equipamentos/[vinculoId]";

describe.skipIf(!URL_PG)("T5: desvincular equipamento da OS (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const vinculado = async (equipamentoId: string, atividadeId = "a1") => prisma.atividadeEquipamento.findFirst({ where: { atividadeId, equipamentoId } });
  const historico = (acao: string, osId = "osA") => prisma.osHistorico.findMany({ where: { ordemServicoId: osId, acao }, orderBy: { criadoEm: "asc" } });
  /** Um equipamento novo na unidade (o técnico vincula pelo app) */
  async function equipamento(nome: string) {
    n++;
    const id = `eq${n}`;
    await prisma.equipamento.create({ data: { id, empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "te1", marca: "Marca Fictícia", modelo: `M${n}`, nome } });
    return id;
  }
  const foto = (atividadeId: string, equipamentoId: string, criadoPorId: string) =>
    prisma.fotoAtendimento.create({ data: { empresaId: "e1", atividadeId, equipamentoId, url: `https://ficticio.test/f${randomUUID()}.jpg`, criadoPorId } });
  const material = (atividadeId: string, equipamentoId: string, osId = "osA") =>
    prisma.atividadeMaterial.create({ data: { empresaId: "e1", ordemServicoId: osId, atividadeId, equipamentoId, descricao: "Fluido fictício", quantidade: 1, clientId: randomUUID() } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    for (const sql of ["2027-02-11_comissoes.sql", "2027-02-14_comissao_executor.sql"]) {
      execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "--single-transaction", "-f", path.join(RAIZ, "prisma/sql", sql)], {
        env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, stdio: "pipe",
      });
    }
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["tecnico/sync", "tecnico/atividades/[atividadeId]", ESC, "ordens/[id]/equipamentos-removidos", "ordens/[id]/equipamentos-removidos/[removidoId]"]
      .map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictícia", cnpj: "12.345.678/0001-90", email: "e1@ficticio.test" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98.765.432/0001-10", email: "e2@ficticio.test" },
    ] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2" }] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Escritório", email: "uA@ficticio.test", senha: "x" },
      { id: "uC", empresaId: "e1", nome: "Carlos Fictício", email: "uC@ficticio.test", senha: "x", role: "TECNICO" },
      { id: "uJ", empresaId: "e1", nome: "João Fictício", email: "uJ@ficticio.test", senha: "x", role: "TECNICO" },
      { id: "uB", empresaId: "e2", nome: "Beto Outra", email: "uB@ficticio.test", senha: "x" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "tC", empresaId: "e1", nome: "Carlos Fictício", cpf: "1", telefone: "1", email: "uC@ficticio.test" },
      { id: "tJ", empresaId: "e1", nome: "João Fictício", cpf: "2", telefone: "1", email: "uJ@ficticio.test" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e2", nome: "Cliente da Outra", cpfCnpj: "11222333000262" },
    ] });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" } });
    await prisma.tipoEquipamentoCustom.create({ data: { id: "te1", empresaId: "e1", nome: "Split", chaveEnum: "AR_CONDICIONADO_SPLIT" } });
    await prisma.checklistTipoItem.createMany({ data: [
      { id: "i1", empresaId: "e1", tipoEquipamentoId: "te1", texto: "Limpeza dos filtros", tipoResposta: "OK_ATENCAO_NA", ordem: 1 },
      { id: "i2", empresaId: "e1", tipoEquipamentoId: "te1", texto: "Dreno", tipoResposta: "OK_ATENCAO_NA", ordem: 2 },
    ] });
    await prisma.servico.create({ data: { id: "sLimp", empresaId: "e1", nome: "Limpeza", codigo: "LIMP01", categoria: "Manutenção" } });
    await prisma.comissaoRegra.create({ data: { id: "rTodos", empresaId: "e1", quemTipo: "TODOS", papel: "EXECUTOR", sobreTipo: "TODOS_SERVICOS", base: "PERC_VENDA", valor: 10, divisao: "IGUAL" } });
    for (const [id, numero] of [["osA", "OS-0001"], ["osB", "OS-0002"], ["osC", "OS-0003"]]) {
      await prisma.ordemServico.create({ data: {
        id, empresaId: "e1", numero, clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Preventiva fictícia",
        itensOrcamento: { create: [{ descricao: "Limpeza de split", quantidade: 1, valorUnitario: 300, valorTotal: 300, servicoId: "sLimp", tipo: "SERVICO" }] },
      } });
    }
    // a1: Carlos é o responsável, João da equipe. aFim: concluída depois. aB: outra OS (a que será concluída)
    await prisma.atividadeOs.create({ data: { id: "a1", empresaId: "e1", ordemServicoId: "osA", titulo: "Preventiva mensal", tecnicoId: "tC", status: "EM_ANDAMENTO", tecnicosEquipe: { create: [{ tecnicoId: "tJ" }] } } });
    await prisma.atividadeOs.create({ data: { id: "aFim", empresaId: "e1", ordemServicoId: "osA", titulo: "Retorno", tecnicoId: "tC", status: "EM_ANDAMENTO", tecnicosEquipe: { create: [{ tecnicoId: "tJ" }] } } });
    await prisma.atividadeOs.create({ data: { id: "aB", empresaId: "e1", ordemServicoId: "osB", titulo: "Corretiva", tecnicoId: "tC", status: "EM_ANDAMENTO" } });
    await prisma.atividadeOs.create({ data: { id: "aC", empresaId: "e1", ordemServicoId: "osC", titulo: "Limpeza", tecnicoId: "tC", status: "EM_ANDAMENTO" } });
    // O previsto: o escritório vinculou (sem a marca do campo)
    await prisma.equipamento.create({ data: { id: "eqP", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "te1", marca: "Marca Fictícia", modelo: "Previsto", nome: "Split previsto" } });
    await prisma.atividadeEquipamento.create({ data: { atividadeId: "a1", equipamentoId: "eqP" } });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("previsto × vinculado em campo: a marca nasce no vínculo do app; o retrato diz quem vinculou e se é o responsável", async () => {
    const x = await equipamento("Split recepção");
    comoJoao();
    expect((await sync([vincular("a1", x)]))[0]).toMatchObject({ ok: true });
    expect((await vinculado(x)).vinculadoEmCampoPorId).toBe("uJ");
    expect((await vinculado("eqP")).vinculadoEmCampoPorId).toBeNull();
    const rJ = (await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId: "a1" })).json;
    const porId = (r: any) => new Map(r.execucao.equipamentos.map((e: any) => [e.equipamento.id, e.desvinculo]));
    expect(rJ.desvincular).toEqual({ lider: false });
    expect(porId(rJ).get(x)).toEqual({ emCampo: true, porMim: true, colegas: [] });
    expect(porId(rJ).get("eqP")).toEqual({ emCampo: false, porMim: false, colegas: [] });
    comoCarlos();
    const rC = (await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId: "a1" })).json;
    expect(rC.desvincular).toEqual({ lider: true });
    expect(porId(rC).get(x)).toEqual({ emCampo: true, porMim: false, colegas: [] });
    // O previsto não sai pelo app (nem pelo responsável): "não atendido" com o motivo
    expect((await sync([desvincular("a1", "eqP")]))[0]).toMatchObject({ ok: false, status: 403, erro: MSG_PREVISTO });
    expect(await vinculado("eqP")).toBeTruthy();
  });

  it("quem pode: quem vinculou ou o responsável; o colega da equipe, não", async () => {
    const x = await equipamento("Split sala 2");
    comoCarlos();
    await sync([vincular("a1", x)]);
    comoJoao();
    expect((await sync([desvincular("a1", x)]))[0]).toMatchObject({ ok: false, status: 403, erro: MSG_SO_QUEM_VINCULOU });
    expect(await vinculado(x)).toBeTruthy();
    // O responsável tira o que o João vinculou
    const y = await equipamento("Split sala 3");
    await sync([vincular("a1", y)]);
    comoCarlos();
    const d = desvincular("a1", y);
    const [r] = await sync([d]);
    expect(r).toMatchObject({ ok: true, dados: { equipamentoId: y, modo: "desvincular", removidoId: null, aviso: null } });
    expect(await vinculado(y)).toBeNull();
    // O equipamento continua cadastrado no local
    expect(await prisma.equipamento.findUnique({ where: { id: y } })).toBeTruthy();
    const [h] = (await historico(ACAO_DESVINCULADO)).slice(-1);
    expect([h.usuarioId, h.detalhes]).toEqual(["uC", expect.stringMatching(/^"Preventiva mensal": Split sala 3.*\(app do colaborador\)\. Nada lançado nele\.$/)]);
    // Reenviar a mesma: devolve o guardado; outra para o que já saiu: só avisa
    expect((await sync([d]))[0]).toMatchObject({ ok: true, repetida: true });
    expect((await sync([desvincular("a1", y)]))[0]).toMatchObject({ ok: true, dados: { aviso: MSG_JA_FORA } });
  });

  it("a permissão é da empresa (Equipes › App do colaborador): desligada recusa e o retrato não oferece", async () => {
    const x = await equipamento("Split sala 4");
    comoJoao();
    await sync([vincular("a1", x)]);
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appDesvincularEquipamento: false } });
    try {
      expect((await sync([desvincular("a1", x)]))[0]).toMatchObject({ ok: false, status: 403, erro: MSG_DESVINCULAR_DESLIGADO });
      const r = (await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId: "a1" })).json;
      expect(r.desvincular).toBeNull();
      expect(r.execucao.equipamentos.every((e: any) => e.desvinculo === undefined)).toBe(true);
    } finally {
      await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appDesvincularEquipamento: true } });
    }
    expect((await sync([desvincular("a1", x)]))[0]).toMatchObject({ ok: true });
  });

  it("empresa: outra empresa não alcança a atividade, os removidos nem a recuperação", async () => {
    const x = await equipamento("Split sala 5");
    comoJoao();
    await sync([vincular("a1", x), responder("a1", x)]);
    const [ap] = await sync([desvincular("a1", x, "apagar")]);
    expect(ap).toMatchObject({ ok: true });
    comoOutraEmpresa();
    expect((await sync([desvincular("a1", "eqP", "apagar")]))[0]).toMatchObject({ ok: false, status: 404 });
    const v = await vinculado("eqP");
    expect((await chamar(ESC, "DELETE", { id: "osA", atividadeId: "a1", vinculoId: v.id })).status).toBe(404);
    const lista = await chamar("ordens/[id]/equipamentos-removidos", "GET", { id: "osA" });
    expect(lista.json?.removidos ?? []).toEqual([]);
    expect((await chamar("ordens/[id]/equipamentos-removidos/[removidoId]", "POST", { id: "osA", removidoId: ap.dados.removidoId })).status).toBe(404);
    expect(await prisma.osEquipamentoRemovido.findUnique({ where: { id: ap.dados.removidoId } })).toMatchObject({ empresaId: "e1", recuperadoEm: null });
  });

  it("colega com fotos ou respostas: o app avisa e só o responsável confirma", async () => {
    const x = await equipamento("Split sala 6");
    comoJoao();
    await sync([vincular("a1", x)]);
    comoCarlos();
    expect((await sync([responder("a1", x)]))[0]).toMatchObject({ ok: true });
    await foto("a1", x, "uC");
    comoJoao();
    const r = (await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId: "a1" })).json;
    expect(r.execucao.equipamentos.find((e: any) => e.equipamento.id === x).desvinculo).toEqual({ emCampo: true, porMim: true, colegas: ["Carlos"] });
    expect((await sync([desvincular("a1", x, "apagar")]))[0]).toMatchObject({ ok: false, status: 403, erro: msgSoResponsavel(["Carlos"]) });
    expect(await prisma.checklistResposta.count({ where: { atividadeId: "a1", equipamentoId: x } })).toBe(1);
    comoCarlos();
    expect((await sync([desvincular("a1", x, "apagar")]))[0]).toMatchObject({ ok: true, dados: { existia: { fotos: 1, respostas: 1 } } });
  });

  it("mover: respostas, fotos, observação e materiais vão para o outro; conflito e destino fora recusam", async () => {
    const [x, y] = [await equipamento("Split origem"), await equipamento("Split destino")];
    comoJoao();
    await sync([vincular("a1", x, y), responder("a1", x, "i1", "ATENCAO"), op("equipamento", "a1", { equipamentoId: x, dados: { observacao: "Filtro sujo" } }),
      responder("a1", y, "i2"), op("equipamento", "a1", { equipamentoId: y, dados: { observacao: "Dreno ok" } })]);
    await foto("a1", x, "uJ");
    await foto("a1", x, "uJ");
    await material("a1", x);
    // Com registros, "desvincular" sem escolher é recusado (nada se apaga calado) e diz o que existe
    const [semEscolha] = await sync([desvincular("a1", x)]);
    expect(semEscolha).toMatchObject({ ok: false, status: 409, erro: MSG_TEM_REGISTROS, extra: { existe: { fotos: 2, respostas: 1, materiais: 1, observacao: true } } });
    expect((await sync([desvincular("a1", x, "mover", "eqNaoExiste")]))[0]).toMatchObject({ ok: false, status: 409, erro: MSG_DESTINO_FORA });
    const [r] = await sync([desvincular("a1", x, "mover", y)]);
    expect(r).toMatchObject({ ok: true, dados: { modo: "mover", destinoId: y, removidoId: null } });
    expect(await vinculado(x)).toBeNull();
    const destino = await vinculado(y);
    expect(destino.observacao).toBe("Dreno ok\nFiltro sujo");
    expect(destino.feito).toBe(true);
    expect((await prisma.checklistResposta.findMany({ where: { atividadeId: "a1", equipamentoId: y }, orderBy: { itemId: "asc" } })).map((q: any) => [q.itemId, q.status])).toEqual([["i1", "ATENCAO"], ["i2", "OK"]]);
    expect(await prisma.fotoAtendimento.count({ where: { atividadeId: "a1", equipamentoId: y } })).toBe(2);
    expect(await prisma.atividadeMaterial.count({ where: { atividadeId: "a1", equipamentoId: y } })).toBe(1);
    expect(await prisma.checklistResposta.count({ where: { equipamentoId: x } })).toBe(0);
    const [h] = await historico(ACAO_DESVINCULADO_MOVIDO);
    expect(h.usuarioId).toBe("uJ");
    expect(h.detalhes).toMatch(/Split origem.*→.*Split destino.*\(app do colaborador\)\. Movido: 2 fotos, 1 resposta, 1 material e 1 observação\./);

    // Os dois responderam o mesmo item: recusa (não escolhe resposta por ninguém)
    const [a, b] = [await equipamento("Split A"), await equipamento("Split B")];
    await sync([vincular("a1", a, b), responder("a1", a), responder("a1", b)]);
    expect((await sync([desvincular("a1", a, "mover", b)]))[0]).toMatchObject({ ok: false, status: 409, erro: MSG_CONFLITO_MOVER });
    expect(await vinculado(a)).toBeTruthy();
  });

  it("apagar: sai da execução (o relatório lê dela), fica nos removidos e o escritório recupera; histórico de cada passo", async () => {
    const x = await equipamento("Split apagado");
    comoJoao();
    await sync([vincular("a1", x), responder("a1", x, "i1", "ATENCAO"), op("equipamento", "a1", { equipamentoId: x, dados: { observacao: "Vazamento" } })]);
    await foto("a1", x, "uJ");
    const mat = await material("a1", x);
    const [r] = await sync([desvincular("a1", x, "apagar")]);
    expect(r).toMatchObject({ ok: true, dados: { modo: "apagar", existia: { fotos: 1, respostas: 1, materiais: 1, observacao: true } } });
    // As tabelas que o relatório lê não têm mais nada dele; o material fica na OS, sem o equipamento
    expect(await vinculado(x)).toBeNull();
    expect(await prisma.checklistResposta.count({ where: { atividadeId: "a1", equipamentoId: x } })).toBe(0);
    expect(await prisma.fotoAtendimento.count({ where: { atividadeId: "a1", equipamentoId: x } })).toBe(0);
    expect((await prisma.atividadeMaterial.findUnique({ where: { id: mat.id } })).equipamentoId).toBeNull();
    const removido = await prisma.osEquipamentoRemovido.findUnique({ where: { id: r.dados.removidoId } });
    expect(removido).toMatchObject({ empresaId: "e1", ordemServicoId: "osA", atividadeId: "a1", equipamentoId: x, fotos: 1, respostas: 1, materiais: 1, canal: "app", removidoPorId: "uJ", recuperadoEm: null });
    const [h] = (await historico(ACAO_DESVINCULADO_APAGADO)).slice(-1);
    expect([h.usuarioId, h.detalhes]).toEqual(["uJ", expect.stringMatching(/Split apagado.*\(app do colaborador\)\. Apagado: 1 foto, 1 resposta, 1 material e 1 observação\. Os materiais ficam na OS, sem o equipamento\./)]);

    // O escritório vê e recupera
    comoEscritorio();
    const lista = (await chamar("ordens/[id]/equipamentos-removidos", "GET", { id: "osA" })).json.removidos;
    expect(lista.find((q: any) => q.id === removido.id)).toMatchObject({ atividadeId: "a1", equipamentoId: x, fotos: 1, respostas: 1, materiais: 1, removidoPor: "João Fictício", canal: "app" });
    // Um registro guardado sem todas as partes: 400 com o motivo (era erro do servidor) e nada é gravado
    for (const dados of [{}, [], { ...removido.dados, fotos: undefined }, { ...removido.dados, vinculo: null }]) {
      await prisma.osEquipamentoRemovido.update({ where: { id: removido.id }, data: { dados: JSON.parse(JSON.stringify(dados)) } });
      expect(await chamar("ordens/[id]/equipamentos-removidos/[removidoId]", "POST", { id: "osA", removidoId: removido.id }))
        .toEqual({ status: 400, json: { erro: "O registro está incompleto e não pode ser recuperado. Preencha de novo." } });
    }
    expect(await vinculado(x)).toBeNull();
    await prisma.osEquipamentoRemovido.update({ where: { id: removido.id }, data: { dados: removido.dados } });
    const rec = await chamar("ordens/[id]/equipamentos-removidos/[removidoId]", "POST", { id: "osA", removidoId: removido.id });
    expect(rec).toMatchObject({ status: 200, json: { ok: true, equipamentoId: x, atividadeId: "a1" } });
    const volta = await vinculado(x);
    expect([volta.observacao, volta.vinculadoEmCampoPorId]).toEqual(["Vazamento", "uJ"]);
    expect((await prisma.checklistResposta.findMany({ where: { atividadeId: "a1", equipamentoId: x } })).map((q: any) => [q.itemId, q.status, q.respondidoPorId])).toEqual([["i1", "ATENCAO", "uJ"]]);
    expect(await prisma.fotoAtendimento.count({ where: { atividadeId: "a1", equipamentoId: x } })).toBe(1);
    expect((await prisma.atividadeMaterial.findUnique({ where: { id: mat.id } })).equipamentoId).toBe(x);
    expect((await prisma.osEquipamentoRemovido.findUnique({ where: { id: removido.id } })).recuperadoPorId).toBe("uA");
    expect((await chamar("ordens/[id]/equipamentos-removidos", "GET", { id: "osA" })).json.removidos.some((q: any) => q.id === removido.id)).toBe(false);
    expect((await chamar("ordens/[id]/equipamentos-removidos/[removidoId]", "POST", { id: "osA", removidoId: removido.id })).status).toBe(409);
    const [hr] = await historico(ACAO_REMOVIDO_RECUPERADO);
    expect([hr.usuarioId, hr.detalhes]).toEqual(["uA", expect.stringMatching(/Split apagado.* \(escritório\)\. Voltou: 1 foto, 1 resposta, 1 material e 1 observação\./)]);
  });

  it("OS concluída: não desvincula; concluída enquanto sem sinal: a recusa diz quem concluiu; o removido não volta mais", async () => {
    const x = await equipamento("Split da OS B");
    comoCarlos();
    await sync([vincular("aB", x), responder("aB", x)]);
    const [ap] = await sync([desvincular("aB", x, "apagar")]);
    const y = await equipamento("Split da OS B 2");
    await sync([vincular("aB", y)]);
    // A atividade concluída (por outro caminho) antes de a gravação chegar
    await prisma.atividadeOs.update({ where: { id: "aB" }, data: { status: "CONCLUIDA", concluidaEm: new Date() } });
    const recusa = (await sync([desvincular("aB", y)]))[0];
    expect(recusa).toMatchObject({ ok: false, status: 410 });
    expect(recusa.erro).toMatch(/^Atividade concluída.*: o equipamento desvinculado não entra mais\./);
    expect(await vinculado(y, "aB")).toBeTruthy();
    // O escritório: atividade concluída também recusa
    comoEscritorio();
    expect((await chamar(ESC, "DELETE", { id: "osB", atividadeId: "aB", vinculoId: (await vinculado(y, "aB")).id })).json).toEqual({ erro: MSG_BLOQUEADA });
    expect((await chamar("ordens/[id]/equipamentos-removidos/[removidoId]", "POST", { id: "osB", removidoId: ap.dados.removidoId })).status).toBe(409);
    // A OS encerrada com a atividade ainda aberta: a regra da OS
    await prisma.atividadeOs.update({ where: { id: "aB" }, data: { status: "EM_ANDAMENTO", concluidaEm: null } });
    await prisma.ordemServico.update({ where: { id: "osB" }, data: { status: "CONCLUIDA" } });
    comoCarlos();
    expect((await sync([desvincular("aB", y)]))[0]).toMatchObject({ ok: false, status: 409, erro: MSG_OS_CONCLUIDA });
    expect(await vinculado(y, "aB")).toBeTruthy();
  });

  it("sem sinal: a fila chega em ordem (vincular › responder › apagar › mais nada); recusado não trava o resto", async () => {
    const x = await equipamento("Split sem sinal");
    comoJoao();
    const lote = await sync([vincular("a1", x), responder("a1", x), desvincular("a1", x, "apagar"), desvincular("a1", "eqP"), op("equipamento", "a1", { equipamentoId: "eqP", dados: { observacao: "Sem acesso ao forro" } })]);
    // (o 4º: o previsto não sai pelo app — recusado, não segura a observação que vem depois)
    expect(lote.map((q) => q.ok)).toEqual([true, true, true, false, true]);
    expect(lote[3]).toMatchObject({ status: 403, erro: MSG_PREVISTO });
    expect(await vinculado(x)).toBeNull();
    const removido = await prisma.osEquipamentoRemovido.findUnique({ where: { id: lote[2].dados.removidoId } });
    expect(removido.respostas).toBe(1);
    expect((await vinculado("eqP")).observacao).toBe("Sem acesso ao forro");
  });

  it("escritório: a mesma pergunta — sem escolher, recusa dizendo o que existe; apagar e mover pela rota da OS; o previsto sai", async () => {
    const [x, y] = [await equipamento("Split escritório"), await equipamento("Split escritório 2")];
    comoJoao();
    await sync([vincular("a1", x, y), responder("a1", x)]);
    comoEscritorio();
    const v = await vinculado(x);
    const semModo = await chamar(ESC, "DELETE", { id: "osA", atividadeId: "a1", vinculoId: v.id });
    expect(semModo).toMatchObject({ status: 409, json: { erro: MSG_VINCULO_COM_EXECUCAO, existe: { fotos: 0, respostas: 1, materiais: 0, observacao: false } } });
    const mover = await chamar(ESC, "DELETE", { id: "osA", atividadeId: "a1", vinculoId: v.id }, { modo: "mover", destinoId: y });
    expect(mover).toMatchObject({ status: 200, json: { ok: true, modo: "mover", destinoId: y } });
    expect(await prisma.checklistResposta.count({ where: { atividadeId: "a1", equipamentoId: y } })).toBe(1);
    const apagar = await chamar(ESC, "DELETE", { id: "osA", atividadeId: "a1", vinculoId: (await vinculado(y)).id }, { modo: "apagar" });
    expect(apagar.json).toMatchObject({ ok: true, modo: "apagar" });
    expect(await prisma.osEquipamentoRemovido.findUnique({ where: { id: apagar.json.removidoId } })).toMatchObject({ canal: "escritorio", removidoPorId: "uA" });
    // O previsto, sem nada lançado, sai pelo escritório (fica no histórico)
    const antes = (await historico(ACAO_DESVINCULADO)).length;
    const p = await equipamento("Split previsto 2");
    await prisma.atividadeEquipamento.create({ data: { atividadeId: "a1", equipamentoId: p } });
    expect((await chamar(ESC, "DELETE", { id: "osA", atividadeId: "a1", vinculoId: (await vinculado(p)).id })).status).toBe(200);
    const hs = await historico(ACAO_DESVINCULADO);
    expect(hs.length).toBe(antes + 1);
    expect([hs.at(-1).usuarioId, hs.at(-1).detalhes]).toEqual(["uA", expect.stringMatching(/Split previsto 2.*\(escritório\)\. Nada lançado nele\./)]);
  });

  it("comissão e contagem: o equipamento que sai deixa de contar e a parte do que ficou sobe", async () => {
    const [x, y] = [await equipamento("Split comissão 1"), await equipamento("Split comissão 2")];
    comoCarlos();
    // Os dois feitos e com o checklist completo (a trava de qualidade da comissão)
    await sync([vincular("aC", x, y), ...[x, y].flatMap((e) => [responder("aC", e, "i1"), responder("aC", e, "i2")])]);
    const { sincronizarExecutor } = await import("@/lib/comissoes/executor-server");
    await sincronizarExecutor("e1", { osIds: ["osC"] });
    const valores = async () => (await prisma.comissao.findMany({ where: { ordemServicoId: "osC" }, orderBy: { equipamentoId: "asc" } })).map((c: any) => [c.equipamentoId, Math.round(Number(c.valor) * 100) / 100]);
    // R$ 300 ÷ 2 equipamentos, 10%: R$ 15 cada
    expect(await valores()).toEqual([[x, 15], [y, 15]]);
    const [r] = await sync([desvincular("aC", y, "apagar")]);
    expect(r).toMatchObject({ ok: true });
    // Refeita na hora (sem esperar o retrato): só o que ficou, com a linha inteira
    expect(await valores()).toEqual([[x, 30]]);
    const retrato = (await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId: "aC" })).json;
    expect(retrato.execucao.equipamentos.map((e: any) => e.equipamento.id)).toEqual([x]);
    expect(retrato.cartao.equipamentos).toBe(1);
  });

  it("23/12, dupla: a marca muda quando o colega grava (foto, resposta, equipamento) e só então; de outra empresa, 404", async () => {
    const { NextRequest: Req } = await import("next/server");
    const { GET } = await import("@/app/api/tecnico/atividades/[atividadeId]/route");
    const ler = async (id = "a1", so = true) => {
      const r = await GET(new Req(`http://localhost/api/tecnico/atividades/${id}${so ? "?marca=1" : ""}`), { params: Promise.resolve({ atividadeId: id }) });
      return { status: r.status, json: await r.json() };
    };
    const e = await equipamento("Split da dupla");
    comoCarlos();
    await sync([vincular("a1", e)]);
    const antes = await ler();
    expect(Object.keys(antes.json)).toEqual(["marca"]);
    expect((await ler()).json).toEqual(antes.json);
    expect((await ler("a1", false)).json.marca).toBe(antes.json.marca); // o retrato leva a mesma marca
    const marcas = [antes.json.marca];
    comoJoao();
    await sync([responder("a1", e, "i1")]); marcas.push((await ler()).json.marca);
    await foto("a1", e, "uJ"); marcas.push((await ler()).json.marca);
    expect((await sync([responder("a1", e, "i1", "NAO_SE_APLICA")]))[0]).toMatchObject({ ok: true }); marcas.push((await ler()).json.marca);
    await prisma.atividadeEquipamento.updateMany({ where: { atividadeId: "a1", equipamentoId: e }, data: { feito: true, situacao: "PARADO" } }); marcas.push((await ler()).json.marca);
    expect(marcas.filter((m, i) => marcas.indexOf(m) !== i)).toEqual([]); // cada gravação, uma marca nova
    // Quem não está na atividade: a recusa diz que ela é de outro técnico (a tela aberta vira só consulta)
    comoJoao();
    const fora = await ler("aC");
    expect([fora.status, fora.json.foraDoEscopo]).toEqual([403, true]);
    comoOutraEmpresa();
    expect((await ler()).status).toBe(404);
  });
});
