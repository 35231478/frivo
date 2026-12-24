/**
 * D10 — CHECKLIST POR TIPO DE OS, PostgreSQL real, pelas rotas e pela fila do app de verdade (dados fictícios):
 *  - sem configurar nada, toda OS usa o checklist GERAL (nada muda);
 *  - o modelo "Corretiva (curto)": a corretiva abre o checklist curto e a preventiva o geral — no app do técnico e na
 *    execução do escritório, o MESMO conjunto;
 *  - a OS em andamento não troca de checklist no meio: congela ao iniciar (mesmo se o modelo mudar de tipos de OS, a OS
 *    mudar de tipo, ou o modelo for inativado); atividade que começou antes do modelo existir fica no geral;
 *  - "Tudo OK" marca só os itens do modelo; a resposta feita sem sinal num item do outro modelo nunca se perde;
 *  - criar/editar/inativar pela tela de modelos (sem tela nova): só tipos de OS da empresa, um tipo de OS em um modelo
 *    só, só quem gerencia Configurações; a outra empresa não enxerga;
 *  - desempenho: "completo" pelo modelo da atividade (o técnico não é cobrado pelo checklist do outro modelo).
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/d10-checklist-tipo-os-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_d10_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const comoEscritorio = (empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uE2", name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};
const comoTecnico = () => {
  sessao.atual = { user: { id: "uT", name: "João", email: "joao@x.com", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" } };
};

async function chamar(mod: string, metodo: string, params: Record<string, string>, corpo?: unknown, busca = "") {
  const m = await import(/* @vite-ignore */ `@/app/api/${mod}/route`);
  const req = new NextRequest(`http://localhost/api/x${busca}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const r: Response = await m[metodo](req, { params: Promise.resolve(params) });
  return { status: r.status, json: await r.json().catch(() => null) };
}
const checklistTipo = (metodo: string, corpo?: unknown, modelo = "geral", tipo = "teHW") => chamar("tipos-equipamento/[id]/checklist", metodo, { id: tipo }, corpo, `?modelo=${modelo}`);
const criarModelo = (corpo: unknown, tipo = "teHW") => chamar("tipos-equipamento/[id]/checklist/modelos", "POST", { id: tipo }, corpo);
const editarModelo = (modeloId: string, corpo: unknown, tipo = "teHW") => chamar("tipos-equipamento/[id]/checklist/modelos/[modeloId]", "PATCH", { id: tipo, modeloId }, corpo);
async function sync(operacoes: unknown[]) {
  comoTecnico();
  const { POST } = await import("@/app/api/tecnico/sync/route");
  const res = await POST(new NextRequest("http://localhost/api/tecnico/sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ operacoes }) }));
  return (await res.json()).resultados as { ok: boolean; status?: number; erro?: string }[];
}
const op = (atividadeId: string, tipo: string, extra: Record<string, unknown> = {}) => ({ id: randomUUID(), tipo, atividadeId, em: new Date().toISOString(), ...extra });

describe.skipIf(!URL_PG)("D10 — checklist por tipo de OS (PostgreSQL real)", () => {
  let prisma: any;
  let carregarExecucao: typeof import("@/lib/execucao/dados").carregarExecucao;
  const itensNoEscritorio = async (osId: string, atividadeId: string, equipamentoId = "eq1") => {
    const x = await carregarExecucao("e1", osId, atividadeId);
    return x!.equipamentos.find((e) => e.equipamento.id === equipamentoId)!.itens.filter((i) => i.ativo).map((i) => i.texto);
  };
  let corretiva = ""; // id do modelo "Corretiva (curto)"

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ carregarExecucao } = await import("@/lib/execucao/dados"));
    await Promise.all([
      "tipos-equipamento/[id]/checklist", "tipos-equipamento/[id]/checklist/modelos", "tipos-equipamento/[id]/checklist/modelos/[modeloId]",
      "tecnico/sync", "tecnico/atividades/[atividadeId]", "ordens/[id]/atividades/[atividadeId]/execucao",
    ].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima", cnpj: "1", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "2", email: "o@x.com" }] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2" }] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" },
      { id: "uT", empresaId: "e1", nome: "João", email: "joao@x.com", senha: "x", role: "TECNICO" },
      { id: "uE2", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x" },
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João", cpf: "1", telefone: "1", email: "joao@x.com" } });
    await prisma.tipoEquipamentoCustom.createMany({ data: [
      { id: "teHW", empresaId: "e1", nome: "Split Hi-Wall" }, { id: "teE2", empresaId: "e2", nome: "Split da outra" },
    ] });
    await prisma.tipoOs.createMany({ data: [
      { id: "toPrev", empresaId: "e1", nome: "Preventiva" }, { id: "toCorr", empresaId: "e1", nome: "Corretiva" },
      { id: "toInst", empresaId: "e1", nome: "Instalação" }, { id: "toE2", empresaId: "e2", nome: "Corretiva da outra" },
    ] });
    // O checklist GERAL do tipo (o de sempre)
    await prisma.checklistTipoItem.createMany({ data: ["Limpeza dos filtros", "Serpentina", "Dreno", "Isolamento"].map((texto, ordem) => ({ id: `g${ordem + 1}`, empresaId: "e1", tipoEquipamentoId: "teHW", texto, ordem })) });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Padaria (fictícia)", cpfCnpj: "1" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Loja" } });
    await prisma.equipamento.create({ data: { id: "eq1", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "teHW", marca: "X", modelo: "Y", nome: "Split salão" } });
    const dezDias = new Date(Date.now() - 10 * 86_400_000);
    const oss = [["osP", "toPrev"], ["osC", "toCorr"], ["osC2", "toCorr"], ["osOld", "toCorr"], ["osD", "toCorr"]];
    await prisma.ordemServico.createMany({ data: oss.map(([id], i) => ({ id, empresaId: "e1", numero: `OS-${i + 1}`, clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "x" })) });
    await prisma.atividadeOs.createMany({ data: oss.map(([osId, tipoOsId]) => ({
      id: osId.replace("os", "a"), empresaId: "e1", ordemServicoId: osId, titulo: "Visita", tecnicoId: "t1", tipoOsId,
      ...(osId === "osOld" ? { status: "EM_ANDAMENTO", iniciadaEm: dezDias, criadoEm: dezDias } : { status: "AGENDADA", dataAgendada: new Date() }),
    })) });
    await prisma.atividadeEquipamento.createMany({ data: oss.map(([osId]) => ({ atividadeId: osId.replace("os", "a"), equipamentoId: "eq1" })) });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  const GERAL = ["Limpeza dos filtros", "Serpentina", "Dreno", "Isolamento"];
  const CURTO = ["Defeito confirmado", "Teste após o reparo"];

  it("sem configurar nada: corretiva e preventiva usam o checklist geral (nada muda)", async () => {
    expect(await itensNoEscritorio("osP", "aP")).toEqual(GERAL);
    expect(await itensNoEscritorio("osC", "aC")).toEqual(GERAL);
    comoEscritorio();
    const r = await checklistTipo("GET");
    expect(r.status).toBe(200);
    expect(r.json.modelos).toEqual([{ id: null, nome: "Geral", tiposOsIds: [], ativo: true, itens: 4 }]);
  });

  it("criar o modelo pela tela de modelos: só tipos de OS da empresa, nome obrigatório, só quem gerencia Configurações", async () => {
    comoEscritorio();
    expect((await criarModelo({ nome: "C", tiposOsIds: ["toCorr"] })).status).toBe(400);
    expect((await criarModelo({ nome: "Corretiva (curto)", tiposOsIds: [] })).json.erro).toMatch(/tipos de OS/);
    expect((await criarModelo({ nome: "Corretiva (curto)", tiposOsIds: ["toE2"] })).json.erro).toBe("Escolha tipos de OS desta empresa.");
    comoTecnico();
    expect((await criarModelo({ nome: "Corretiva (curto)", tiposOsIds: ["toCorr"] })).status).toBe(403);
    comoEscritorio("e2");
    expect((await criarModelo({ nome: "Corretiva (curto)", tiposOsIds: ["toE2"] })).status).toBe(404); // o tipo de equipamento é da e1
    comoEscritorio();
    const r = await criarModelo({ nome: "Corretiva (curto)", tiposOsIds: ["toCorr"] });
    expect(r.status).toBe(201);
    corretiva = r.json.id;
    // os itens do modelo, pela mesma tela de checklist (?modelo=); o geral fica intacto
    const put = await checklistTipo("PUT", { itens: CURTO.map((texto) => ({ texto, tipoResposta: "OK_ATENCAO_NA", pedirFoto: false, pedirObservacao: false })) }, corretiva);
    expect(put.status).toBe(200);
    expect(put.json.itens.map((i: any) => i.texto)).toEqual(CURTO);
    expect((await checklistTipo("GET")).json.itens.map((i: any) => i.texto)).toEqual(GERAL);
    expect((await checklistTipo("GET")).json.modelos.map((m: any) => [m.nome, m.itens])).toEqual([["Geral", 4], ["Corretiva (curto)", 2]]);
    // um tipo de OS vale em um modelo só
    expect((await criarModelo({ nome: "Outra corretiva", tiposOsIds: ["toCorr", "toInst"] })).json.erro).toBe('"Corretiva" já está no modelo "Corretiva (curto)". Um tipo de OS vale em um modelo só.');
    // a outra empresa não enxerga o modelo
    comoEscritorio("e2");
    expect((await checklistTipo("GET", undefined, corretiva, "teE2")).status).toBe(404);
    expect((await editarModelo(corretiva, { ativo: false }, "teE2")).status).toBe(404);
  });

  it("a corretiva abre o checklist curto e a preventiva o geral — no app do técnico e no escritório, o mesmo conjunto", async () => {
    expect(await itensNoEscritorio("osC", "aC")).toEqual(CURTO);
    expect(await itensNoEscritorio("osP", "aP")).toEqual(GERAL);
    comoEscritorio();
    const esc = await chamar("ordens/[id]/atividades/[atividadeId]/execucao", "GET", { id: "osC", atividadeId: "aC" });
    expect(esc.json.equipamentos[0].itens.map((i: any) => i.texto)).toEqual(CURTO);
    comoTecnico();
    const app = await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId: "aC" });
    expect(app.status).toBe(200);
    expect(app.json.execucao.equipamentos[0].itens.map((i: any) => i.texto)).toEqual(CURTO);
    // o checklist que o app guarda para o uso sem sinal (de cada tipo da unidade) também é o do modelo
    expect(app.json.checklistsPorTipo.teHW.map((i: any) => i.texto)).toEqual(CURTO);
    comoTecnico();
    expect((await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId: "aP" })).json.checklistsPorTipo.teHW.map((i: any) => i.texto)).toEqual(GERAL);
    // agendada: nada congela ainda
    expect(await prisma.atividadeChecklistModelo.count({ where: { atividadeId: "aC" } })).toBe(0);
  });

  it("congela ao iniciar: a OS em andamento não troca de checklist (modelo editado, OS de outro tipo, modelo inativado)", async () => {
    expect((await sync([op("aC", "iniciar")]))[0]).toMatchObject({ ok: true });
    expect(await prisma.atividadeChecklistModelo.findMany({ where: { atividadeId: "aC" }, select: { tipoEquipamentoId: true, modeloId: true } })).toEqual([{ tipoEquipamentoId: "teHW", modeloId: corretiva }]);
    comoEscritorio();
    // o modelo passa a valer só para Instalação: a corretiva AGENDADA volta ao geral; a que já começou segue no curto
    expect((await editarModelo(corretiva, { nome: "Corretiva (curto)", tiposOsIds: ["toInst"] })).status).toBe(200);
    expect(await itensNoEscritorio("osC2", "aC2")).toEqual(GERAL);
    expect(await itensNoEscritorio("osC", "aC")).toEqual(CURTO);
    // a OS muda de tipo no meio: segue no que congelou
    await prisma.atividadeOs.update({ where: { id: "aC" }, data: { tipoOsId: "toPrev" } });
    expect(await itensNoEscritorio("osC", "aC")).toEqual(CURTO);
    // inativado: some das próximas, a que começou segue
    expect((await editarModelo(corretiva, { nome: "Corretiva (curto)", tiposOsIds: ["toCorr"] })).status).toBe(200);
    expect((await editarModelo(corretiva, { ativo: false })).status).toBe(200);
    expect(await itensNoEscritorio("osC2", "aC2")).toEqual(GERAL);
    expect(await itensNoEscritorio("osC", "aC")).toEqual(CURTO);
    // reativar com o tipo de OS já em outro modelo ativo: não deixa (409)
    const outro = await criarModelo({ nome: "Corretiva B", tiposOsIds: ["toCorr"] });
    expect(outro.status).toBe(201);
    expect((await editarModelo(corretiva, { ativo: true })).status).toBe(409);
    expect((await editarModelo(outro.json.id, { ativo: false })).status).toBe(200);
    expect((await editarModelo(corretiva, { ativo: true })).status).toBe(200);
    expect(await itensNoEscritorio("osC2", "aC2")).toEqual(CURTO);
  });

  it("'Não concluída — precisa voltar' (volta a agendada): segue com o modelo congelado das respostas que já tem", async () => {
    comoEscritorio();
    expect((await editarModelo(corretiva, { nome: "Corretiva (curto)", tiposOsIds: ["toInst"] })).status).toBe(200);
    await prisma.atividadeOs.update({ where: { id: "aC" }, data: { status: "AGENDADA", iniciadaEm: null } });
    expect(await itensNoEscritorio("osC", "aC")).toEqual(CURTO);
    expect((await editarModelo(corretiva, { nome: "Corretiva (curto)", tiposOsIds: ["toCorr"] })).status).toBe(200);
  });

  it("item tirado do modelo some da execução; 'Começar com os itens do Geral' copia o geral para o modelo novo", async () => {
    comoEscritorio();
    const atuais = (await checklistTipo("GET", undefined, corretiva)).json.itens;
    const so1 = atuais.filter((i: any) => i.texto === CURTO[0]).map(({ id, texto, tipoResposta, pedirFoto, pedirObservacao }: any) => ({ id, texto, tipoResposta, pedirFoto, pedirObservacao }));
    expect((await checklistTipo("PUT", { itens: so1 }, corretiva)).status).toBe(200);
    expect(await itensNoEscritorio("osC2", "aC2")).toEqual([CURTO[0]]);
    expect((await checklistTipo("PUT", { itens: [...so1, { texto: CURTO[1], tipoResposta: "OK_ATENCAO_NA", pedirFoto: false, pedirObservacao: false }] }, corretiva)).status).toBe(200);
    const copia = await criarModelo({ nome: "Instalação (cópia)", tiposOsIds: ["toInst"], copiarDoGeral: true });
    expect(copia.status).toBe(201);
    const itens = await prisma.checklistTipoItem.findMany({ where: { modeloId: copia.json.id, ativo: true }, orderBy: { ordem: "asc" }, select: { texto: true } });
    expect(itens.map((i: any) => i.texto)).toEqual(GERAL);
    expect((await checklistTipo("GET")).json.itens.map((i: any) => i.texto)).toEqual(GERAL); // o geral fica como estava
    expect((await editarModelo(copia.json.id, { ativo: false })).status).toBe(200);
  });

  it("quem só VISUALIZA Configurações lê os modelos mas não cria nem edita", async () => {
    const { montarPermissoes } = await import("@/lib/permissoes");
    sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes: montarPermissoes({ configuracoes: ["visualizar"] }), tecnicoId: null } };
    expect((await checklistTipo("GET", undefined, corretiva)).status).toBe(200);
    expect((await criarModelo({ nome: "Corretiva B2", tiposOsIds: ["toPrev"] })).status).toBe(403);
    expect((await editarModelo(corretiva, { ativo: false })).status).toBe(403);
    expect((await checklistTipo("PUT", { itens: [] }, corretiva)).status).toBe(403);
  });

  it("atividade que começou ANTES do modelo existir fica no geral (e congela assim)", async () => {
    expect(await itensNoEscritorio("osOld", "aOld")).toEqual(GERAL);
    expect(await prisma.atividadeChecklistModelo.findMany({ where: { atividadeId: "aOld" }, select: { modeloId: true } })).toEqual([{ modeloId: null }]);
  });

  it("'Tudo OK' marca só os itens do modelo; a resposta sem sinal num item do outro modelo não se perde (fica à mostra, sem exigir)", async () => {
    expect((await sync([op("aD", "iniciar"), op("aD", "tudoOk", { equipamentoId: "eq1" })])).every((r) => r.ok)).toBe(true);
    const marcadas = await prisma.checklistResposta.findMany({ where: { atividadeId: "aD" }, select: { textoItem: true } });
    expect(marcadas.map((m: any) => m.textoItem).sort()).toEqual([...CURTO].sort());
    // o aparelho tinha o checklist geral (baixado antes de a empresa criar o modelo) e respondeu um item dele sem sinal
    expect((await sync([op("aD", "resposta", { equipamentoId: "eq1", itemId: "g1", dados: { status: "OK" } })]))[0]).toMatchObject({ ok: true });
    const x = await carregarExecucao("e1", "osD", "aD");
    const eq = x!.equipamentos[0];
    expect(eq.itens.filter((i) => i.ativo).map((i) => i.texto)).toEqual(CURTO);
    expect(eq.itens.find((i) => i.id === "g1")).toMatchObject({ texto: "Limpeza dos filtros", ativo: false });
    expect(eq.respostas.g1?.status).toBe("OK");
    expect(eq.completo).toBe(true);
  });

  it("ΔT calculado: só nas medições do modelo da atividade (nunca grava no item do outro modelo)", async () => {
    const med = (id: string, texto: string, grandeza: string, modeloId: string | null) =>
      ({ id, empresaId: "e1", tipoEquipamentoId: "teHW", modeloId, texto, tipoResposta: "MEDICAO", unidade: "°C", grandeza, ordem: 50 });
    await prisma.checklistTipoItem.createMany({ data: [
      med("mIns", "Temperatura de insuflamento", "INSUFLAMENTO", corretiva), med("mRet", "Temperatura de retorno", "RETORNO", corretiva),
      med("mDt", "ΔT (corretiva)", "DELTA_T", corretiva), med("gDt", "ΔT (geral)", "DELTA_T", null),
    ] });
    const { recalcularCalculadas } = await import("@/lib/execucao/faixas-server");
    await prisma.checklistResposta.createMany({ data: [
      { empresaId: "e1", atividadeId: "aD", equipamentoId: "eq1", itemId: "mIns", textoItem: "Ins", valor: 12, unidade: "°C" },
      { empresaId: "e1", atividadeId: "aD", equipamentoId: "eq1", itemId: "mRet", textoItem: "Ret", valor: 24, unidade: "°C" },
    ] });
    await recalcularCalculadas({ empresaId: "e1", atividadeId: "aD", equipamentoId: "eq1", tipoEquipamentoId: "teHW", usuarioId: "uT" });
    const dts = await prisma.checklistResposta.findMany({ where: { atividadeId: "aD", itemId: { in: ["mDt", "gDt"] } }, select: { itemId: true } });
    expect(dts.map((r: any) => r.itemId)).toEqual(["mDt"]);
    await prisma.checklistResposta.deleteMany({ where: { itemId: { in: ["mIns", "mRet", "mDt", "gDt"] } } });
    await prisma.checklistTipoItem.deleteMany({ where: { id: { in: ["mIns", "mRet", "mDt", "gDt"] } } });
  });

  it("desempenho: o atendimento está completo pelo modelo da atividade (não cobra o checklist do outro modelo)", async () => {
    await prisma.atividadeEquipamento.updateMany({ where: { atividadeId: "aD" }, data: { feito: true } });
    const { relatoriosDasAtividades } = await import("@/lib/desempenho/medicao-server");
    const r = await relatoriosDasAtividades("e1", [{ id: "aD", tipoOsId: "toCorr", concluidaEm: new Date(Date.now() + 60_000) }]);
    expect(r.get("aD")?.[0]).toMatchObject({ equipamentoId: "eq1", completo: true });
  });

  it("24/12: o modelo começa com a lista pronta do serviço (instalação do split), com a faixa do vácuo", async () => {
    comoEscritorio();
    expect((await criarModelo({ nome: "Instalação", tiposOsIds: ["toInst"], pronto: "QUALQUER" })).status).toBe(400);
    const r = await criarModelo({ nome: "Instalação", tiposOsIds: ["toInst"], pronto: "INSTALACAO" });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    const { json } = await checklistTipo("GET", undefined, r.json.id);
    const { listaPronta } = await import("@/lib/checklist/prontos");
    const chave = json.tipo.chaveEnum;
    const campos = (i: any) => [i.texto, i.tipoResposta, i.pedirFoto, i.unidade, i.grandeza, i.valorMin, i.valorMax];
    expect(json.itens.map(campos)).toEqual(listaPronta("INSTALACAO", chave).map(campos));
    // salvar sem mexer passa nas regras da tela (unidade, faixa, texto repetido)
    const put = await checklistTipo("PUT", { itens: json.itens.map(({ ordem: _o, respostas: _r, ...i }: any) => i) }, r.json.id);
    expect(put.status, JSON.stringify(put.json)).toBe(200);
  });

  it("24/12: as listas prontas em todos os tipos de uma vez, sem mexer no que a empresa já montou", async () => {
    const ROTA = "tipos-equipamento/listas-prontas";
    comoTecnico();
    expect((await chamar(ROTA, "GET", {})).status).toBe(403);
    comoEscritorio();
    await prisma.tipoEquipamentoCustom.createMany({ data: [
      { id: "teCam", empresaId: "e1", nome: "Câmara fria", chaveEnum: "CAMARA_FRIA" }, { id: "teFora", empresaId: "e1", nome: "Inativo", ativo: false },
    ] });
    await prisma.tipoOs.create({ data: { id: "toDes", empresaId: "e1", nome: "Desinstalação" } });
    const foto = async () => JSON.stringify([
      await prisma.checklistModelo.findMany({ where: { tipoEquipamentoId: "teHW" }, orderBy: { id: "asc" } }),
      await prisma.checklistTipoItem.findMany({ where: { tipoEquipamentoId: "teHW" }, orderBy: { id: "asc" } }),
    ]);
    const antes = await foto();
    const previa = (await chamar(ROTA, "GET", {})).json;
    expect(previa.tiposOs.map((t: any) => [t.id, t.sugestao])).toEqual([["toCorr", "CORRETIVA"], ["toDes", "DESINSTALACAO"], ["toInst", "INSTALACAO"], ["toPrev", null]]);
    expect(previa.tiposEquipamento.map((t: any) => t.id)).toEqual(["teCam", "teHW"]); // o inativo e a outra empresa ficam de fora
    expect(await foto()).toBe(antes); // a prévia não grava

    const pedido = { escolhas: { toCorr: "CORRETIVA", toInst: "INSTALACAO", toDes: "DESINSTALACAO" }, tiposEquipamentoIds: ["teCam", "teHW"] };
    expect((await chamar(ROTA, "POST", {}, { ...pedido, escolhas: {} })).status).toBe(400);
    expect((await chamar(ROTA, "POST", {}, { ...pedido, escolhas: { toE2: "CORRETIVA" } })).status).toBe(409);
    expect((await chamar(ROTA, "POST", {}, { ...pedido, tiposEquipamentoIds: ["teE2"] })).status).toBe(409);

    // dois cliques ao mesmo tempo: um cria, o outro não repete
    const dois = await Promise.all([chamar(ROTA, "POST", {}, pedido), chamar(ROTA, "POST", {}, pedido)]);
    expect(dois.map((r) => r.json.criados).sort()).toEqual([0, 4]); // câmara: 3; split: só a desinstalação (corretiva e instalação já montadas)
    const { listaPronta } = await import("@/lib/checklist/prontos");
    const daCamara = await prisma.checklistModelo.findMany({ where: { tipoEquipamentoId: "teCam" }, include: { itens: { orderBy: { ordem: "asc" } } } });
    const corretiva = daCamara.find((m: any) => m.nome === "Manutenção corretiva");
    expect(corretiva.tiposOsIds).toEqual(["toCorr"]);
    expect(corretiva.itens.map((i: any) => i.texto)).toEqual(listaPronta("CORRETIVA", "CAMARA_FRIA").map((i) => i.texto));

    // o que já existia no split está igual, item por item; só entrou a desinstalação
    const novo = await prisma.checklistModelo.findFirstOrThrow({ where: { tipoEquipamentoId: "teHW", nome: "Desinstalação" } });
    const [ms, its] = JSON.parse(await foto());
    expect(JSON.stringify([ms.filter((m: any) => m.id !== novo.id), its.filter((i: any) => i.modeloId !== novo.id)])).toBe(antes);
    expect(await prisma.checklistModelo.count({ where: { empresaId: "e2" } })).toBe(0);
    const trilha = await prisma.empresaEvento.findMany({ where: { empresaId: "e1", detalhe: { startsWith: "Aplicou as listas prontas" } } });
    expect(trilha).toHaveLength(1);
    expect(trilha[0].detalhe).toContain("Split Hi-Wall: Desinstalação");
  });
});
