/**
 * Leva de campo 05/12, T2 — PostgreSQL real, pelas rotas e pela fila do app de verdade (dados fictícios):
 *  - (13) o perfil do tipo de OS (abas) chega ao app no retrato da atividade; tipo que já existia = o de sempre;
 *  - (8) com as abas Antes/Depois, "Foto antes"/"Foto depois" saem do checklist da atividade (app, escritório,
 *    checklist guardado para o uso sem sinal, "Tudo normal" e desempenho) — sem resposta, não vão para o relatório;
 *    na vistoria (sem Antes/Depois) continuam.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/leva-campo-t2-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_t2_${process.pid}`;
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
const comoTecnicoE2 = () => {
  sessao.atual = { user: { id: "uTE2", name: "Rui", email: "rui@x.com", empresaId: "e2", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "tE2" } };
};
async function sync(operacoes: unknown[], quem: () => void = comoTecnico) {
  quem();
  const { POST } = await import("@/app/api/tecnico/sync/route");
  const res = await POST(new NextRequest("http://localhost/api/tecnico/sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ operacoes }) }));
  return (await res.json()).resultados as { ok: boolean; status?: number; erro?: string }[];
}
const op = (atividadeId: string, tipo: string, extra: Record<string, unknown> = {}) => ({ id: randomUUID(), tipo, atividadeId, em: new Date().toISOString(), ...extra });

const GERAL = ["Foto antes do serviço", "Limpeza dos filtros", "Dreno", "Fotos depois"];
const SEM_FOTOS = ["Limpeza dos filtros", "Dreno"];

describe.skipIf(!URL_PG)("T2 — fotos, checklist e abas por tipo de OS (PostgreSQL real)", () => {
  let prisma: any;
  let carregarExecucao: typeof import("@/lib/execucao/dados").carregarExecucao;
  const itensNoEscritorio = async (osId: string, atividadeId: string) => {
    const x = await carregarExecucao("e1", osId, atividadeId);
    return x!.equipamentos[0].itens.filter((i) => i.ativo).map((i) => i.texto);
  };
  const doApp = async (atividadeId: string) => { comoTecnico(); return chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId }); };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ carregarExecucao } = await import("@/lib/execucao/dados"));
    await Promise.all(["tecnico/sync", "tecnico/atividades/[atividadeId]", "ordens/[id]/atividades/[atividadeId]/execucao"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima", cnpj: "1", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "2", email: "o@x.com" }] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2" }] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" },
      { id: "uT", empresaId: "e1", nome: "João", email: "joao@x.com", senha: "x", role: "TECNICO" },
      { id: "uE2", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x" },
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João", cpf: "1", telefone: "1", email: "joao@x.com" } });
    await prisma.tipoEquipamentoCustom.createMany({ data: [{ id: "teHW", empresaId: "e1", nome: "Split Hi-Wall" }, { id: "teVRF", empresaId: "e1", nome: "VRF" }] });
    await prisma.tipoOs.createMany({ data: [
      // "Preventiva": o tipo que já existia (padrões do banco = o de sempre)
      { id: "toPrev", empresaId: "e1", nome: "Preventiva" },
      { id: "toHig", empresaId: "e1", nome: "Higienização", etapasEquipamento: "ANTES_DEPOIS", abaMateriais: true, checklistGeral: true },
      { id: "toVis", empresaId: "e1", nome: "Vistoria", etapasEquipamento: "FOTOS", abaMateriais: false, checklistGeral: true },
      // (12) sem modelo próprio e sem o checklist geral: abre SEM checklist
      { id: "toInst", empresaId: "e1", nome: "Instalação", checklistGeral: false },
      // (12) a "Vistoria" de produção: modelo provisório criado por SQL (1 item), sem o checklist geral
      { id: "toVisP", empresaId: "e1", nome: "Vistoria (produção)", etapasEquipamento: "FOTOS", abaMateriais: false, checklistGeral: false },
    ] });
    // O modelo provisório como o SQL de produção o criou (direto nas tabelas, sem a tela)
    await prisma.$executeRawUnsafe(`INSERT INTO checklist_modelos (id, empresa_id, tipo_equipamento_id, nome, tipos_os_ids, ativo, criado_em, atualizado_em)
      VALUES ('mVis', 'e1', 'teHW', 'Vistoria', ARRAY['toVisP'], true, now() - interval '30 days', now() - interval '30 days')`);
    await prisma.$executeRawUnsafe(`INSERT INTO checklist_tipo_itens (id, empresa_id, tipo_equipamento_id, modelo_id, texto, ordem, ativo, criado_em, atualizado_em)
      VALUES ('iVis', 'e1', 'teHW', 'mVis', 'Estado geral do equipamento', 1, true, now() - interval '30 days', now() - interval '30 days')`);
    // O checklist GERAL do tipo: com os itens de foto antes/depois (pedem foto), como muitas empresas cadastraram
    await prisma.checklistTipoItem.createMany({ data: GERAL.map((texto, ordem) => ({ id: `g${ordem + 1}`, empresaId: "e1", tipoEquipamentoId: "teHW", texto, ordem, pedirFoto: /foto/i.test(texto) })) });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Padaria (fictícia)", cpfCnpj: "1" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Loja" } });
    await prisma.equipamento.createMany({ data: [
      { id: "eq1", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "teHW", marca: "X", modelo: "Y", nome: "Split salão" },
      { id: "eqV", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "teVRF", marca: "X", modelo: "Z", nome: "VRF cobertura" },
    ] });
    const oss = [["osP", "toPrev", "eq1"], ["osH", "toHig", "eq1"], ["osV", "toVis", "eq1"], ["osN", null, "eq1"], ["osI", "toInst", "eq1"], ["osVP", "toVisP", "eq1"], ["osT", "toPrev", "eqV"]] as const;
    await prisma.ordemServico.createMany({ data: oss.map(([id], i) => ({ id, empresaId: "e1", numero: `OS-${i + 1}`, clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "x" })) });
    await prisma.atividadeOs.createMany({ data: oss.map(([osId, tipoOsId]) => ({
      id: osId.replace("os", "a"), empresaId: "e1", ordemServicoId: osId, titulo: "Visita", tecnicoId: "t1", tipoOsId, status: "AGENDADA", dataAgendada: new Date(),
    })) });
    await prisma.atividadeEquipamento.createMany({ data: oss.map(([osId, , eq]) => ({ atividadeId: osId.replace("os", "a"), equipamentoId: eq })) });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("(13) o perfil do tipo de OS chega ao app; o tipo que já existia fica como hoje", async () => {
    const hig = await doApp("aH");
    expect(hig.status).toBe(200);
    expect(hig.json.execucao.atividade.tipoOs).toMatchObject({ nome: "Higienização", etapasEquipamento: "ANTES_DEPOIS", abaMateriais: true, checklistGeral: true });
    expect((await doApp("aV")).json.execucao.atividade.tipoOs).toMatchObject({ nome: "Vistoria", etapasEquipamento: "FOTOS", abaMateriais: false });
    expect((await doApp("aP")).json.execucao.atividade.tipoOs).toMatchObject({ nome: "Preventiva", etapasEquipamento: "ANTES_DEPOIS", abaMateriais: true, checklistGeral: true });
    expect((await doApp("aN")).json.execucao.atividade.tipoOs).toBeNull();
  });

  it("OS reaberta: o app recebe o resumo da conclusão anterior; concluída, só o resumo dela", async () => {
    await prisma.atividadeOs.update({ where: { id: "aN" }, data: { resumo: "Troca da contatora." } });
    let a = (await doApp("aN")).json.execucao.atividade;
    expect([a.resumoAnterior, a.resumo]).toEqual(["Troca da contatora.", undefined]);
    await prisma.atividadeOs.update({ where: { id: "aN" }, data: { status: "CONCLUIDA" } });
    a = (await doApp("aN")).json.execucao.atividade;
    expect([a.resumoAnterior, a.resumo]).toEqual([undefined, "Troca da contatora."]);
    await prisma.atividadeOs.update({ where: { id: "aN" }, data: { status: "AGENDADA", resumo: null } });
    expect((await doApp("aN")).json.execucao.atividade).not.toHaveProperty("resumoAnterior");
  });

  it("(8) com as abas Antes/Depois, o checklist não pede 'Foto antes'/'Foto depois' — no app, no escritório e no checklist sem sinal", async () => {
    expect(await itensNoEscritorio("osH", "aH")).toEqual(SEM_FOTOS);
    expect(await itensNoEscritorio("osP", "aP")).toEqual(SEM_FOTOS);
    expect(await itensNoEscritorio("osN", "aN")).toEqual(SEM_FOTOS); // OS sem tipo: as abas de sempre
    const app = await doApp("aH");
    expect(app.json.execucao.equipamentos[0].itens.map((i: any) => i.texto)).toEqual(SEM_FOTOS);
    expect(app.json.checklistsPorTipo.teHW.map((i: any) => i.texto)).toEqual(SEM_FOTOS);
    comoEscritorio();
    const esc = await chamar("ordens/[id]/atividades/[atividadeId]/execucao", "GET", { id: "osH", atividadeId: "aH" });
    expect(esc.json.equipamentos[0].itens.map((i: any) => i.texto)).toEqual(SEM_FOTOS);
  });

  it("(8) na vistoria (sem Antes/Depois), os itens de foto continuam no checklist", async () => {
    expect(await itensNoEscritorio("osV", "aV")).toEqual(GERAL);
    expect((await doApp("aV")).json.checklistsPorTipo.teHW.map((i: any) => i.texto)).toEqual(GERAL);
  });

  it("(8) 'Tudo normal' não marca os itens de foto; sem resposta, eles não vão para o relatório; o equipamento conclui sem eles", async () => {
    expect((await sync([op("aH", "iniciar"), op("aH", "tudoOk", { equipamentoId: "eq1" })])).every((r) => r.ok)).toBe(true);
    const marcadas = await prisma.checklistResposta.findMany({ where: { atividadeId: "aH" }, select: { textoItem: true } });
    expect(marcadas.map((m: any) => m.textoItem).sort()).toEqual([...SEM_FOTOS].sort());
    const x = await carregarExecucao("e1", "osH", "aH");
    expect(x!.equipamentos[0].completo).toBe(true);
    expect(x!.equipamentos[0].faltas.semFoto).toEqual([]);
  });

  it("(12) tipo de OS sem modelo próprio e sem o checklist geral: abre SEM checklist (e congela assim ao iniciar)", async () => {
    expect(await itensNoEscritorio("osI", "aI")).toEqual([]);
    const app = await doApp("aI");
    expect(app.json.execucao.equipamentos[0].itens).toEqual([]);
    expect(app.json.checklistsPorTipo.teHW ?? []).toEqual([]);
    expect((await sync([op("aI", "iniciar")]))[0]).toMatchObject({ ok: true });
    expect(await prisma.atividadeChecklistModelo.findMany({ where: { atividadeId: "aI" }, select: { modeloId: true, semChecklist: true } })).toEqual([{ modeloId: null, semChecklist: true }]);
    // ligar o checklist geral depois não muda a atividade que já começou
    await prisma.tipoOs.update({ where: { id: "toInst" }, data: { checklistGeral: true } });
    expect(await itensNoEscritorio("osI", "aI")).toEqual([]);
    // "Tudo normal" não acha o que marcar; o equipamento sem checklist conclui
    expect((await sync([op("aI", "tudoOk", { equipamentoId: "eq1" })]))[0]).toMatchObject({ ok: true });
    expect(await prisma.checklistResposta.count({ where: { atividadeId: "aI" } })).toBe(0);
    await prisma.atividadeEquipamento.updateMany({ where: { atividadeId: "aI" }, data: { feito: true } });
    const { relatoriosDasAtividades } = await import("@/lib/desempenho/medicao-server");
    const r = await relatoriosDasAtividades("e1", [{ id: "aI", tipoOsId: "toInst", concluidaEm: new Date(Date.now() + 60_000) }]);
    expect(r.get("aI")?.[0]).toMatchObject({ completo: true });
    await prisma.tipoOs.update({ where: { id: "toInst" }, data: { checklistGeral: false } });
  });

  it("(12) a 'Vistoria' com o modelo provisório criado por SQL (1 item) continua abrindo o item dele", async () => {
    expect(await itensNoEscritorio("osVP", "aVP")).toEqual(["Estado geral do equipamento"]);
    expect((await doApp("aVP")).json.checklistsPorTipo.teHW.map((i: any) => i.texto)).toEqual(["Estado geral do equipamento"]);
    expect((await sync([op("aVP", "iniciar")]))[0]).toMatchObject({ ok: true });
    expect(await prisma.atividadeChecklistModelo.findMany({ where: { atividadeId: "aVP" }, select: { modeloId: true, semChecklist: true } })).toEqual([{ modeloId: "mVis", semChecklist: false }]);
    expect(await itensNoEscritorio("osVP", "aVP")).toEqual(["Estado geral do equipamento"]);
  });

  it("(12) texto longo: o escritório cadastra, o app recebe, OK/Atenção não valem, o texto responde; 'Tudo normal' não o marca", async () => {
    comoEscritorio();
    const put = await chamar("tipos-equipamento/[id]/checklist", "PUT", { id: "teVRF" }, { itens: [
      { texto: "Condição da casa de máquinas", tipoResposta: "TEXTO_LONGO", pedirFoto: false, pedirObservacao: true },
      { texto: "Ruído anormal", tipoResposta: "OK_ATENCAO_NA", pedirFoto: false, pedirObservacao: false },
    ] }, "?modelo=geral");
    expect(put.status).toBe(200);
    expect(put.json.itens.map((i: any) => [i.texto, i.tipoResposta, i.pedirObservacao])).toEqual([["Condição da casa de máquinas", "TEXTO_LONGO", false], ["Ruído anormal", "OK_ATENCAO_NA", false]]);
    // no banco o enum de sempre; o formato ao lado
    const noBanco = await prisma.checklistTipoItem.findFirst({ where: { tipoEquipamentoId: "teVRF", texto: "Condição da casa de máquinas" }, select: { id: true, tipoResposta: true, formatoResposta: true } });
    expect(noBanco).toMatchObject({ tipoResposta: "OK_ATENCAO_NA", formatoResposta: "TEXTO_LONGO" });
    // salvar de novo sem mudar nada não recria o item
    const put2 = await chamar("tipos-equipamento/[id]/checklist", "PUT", { id: "teVRF" }, { itens: put.json.itens.map(({ id, texto, tipoResposta, pedirFoto, pedirObservacao }: any) => ({ id, texto, tipoResposta, pedirFoto, pedirObservacao })) }, "?modelo=geral");
    expect(put2.json.itens.map((i: any) => i.id)).toEqual(put.json.itens.map((i: any) => i.id));

    const app = await doApp("aT");
    expect(app.json.checklistsPorTipo.teVRF.map((i: any) => [i.texto, i.tipoResposta])).toEqual([["Condição da casa de máquinas", "TEXTO_LONGO"], ["Ruído anormal", "OK_ATENCAO_NA"]]);
    expect(app.json.execucao.equipamentos[0].itens[0].tipoResposta).toBe("TEXTO_LONGO");
    const res = await sync([
      op("aT", "iniciar"),
      op("aT", "tudoOk", { equipamentoId: "eqV" }),
      op("aT", "resposta", { equipamentoId: "eqV", itemId: noBanco.id, dados: { status: "OK" } }),
    ]);
    expect(res[0].ok && res[1].ok).toBe(true);
    expect(res[2]).toMatchObject({ ok: false, status: 400, erro: "Item de texto: escreva a resposta (ou “Não se aplica”)." });
    let x = await carregarExecucao("e1", "osT", "aT");
    expect(x!.equipamentos[0].respostas[noBanco.id]).toBeUndefined(); // o "Tudo normal" não respondeu o texto longo
    expect(x!.equipamentos[0].faltas.semResposta).toEqual(["Condição da casa de máquinas"]);
    expect((await sync([op("aT", "resposta", { equipamentoId: "eqV", itemId: noBanco.id, dados: { observacao: "Piso úmido perto do dreno; ventilação ok." } })]))[0]).toMatchObject({ ok: true });
    x = await carregarExecucao("e1", "osT", "aT");
    expect(x!.equipamentos[0].respostas[noBanco.id]).toMatchObject({ status: null, observacao: "Piso úmido perto do dreno; ventilação ok." });
    expect(x!.equipamentos[0].completo).toBe(true);
    // o relatório lê a resposta (texto do item + observação): o dado está lá
    const r = await prisma.checklistResposta.findFirst({ where: { atividadeId: "aT", itemId: noBanco.id }, select: { textoItem: true, status: true, observacao: true, item: { select: { formatoResposta: true } } } });
    expect(r).toEqual({ textoItem: "Condição da casa de máquinas", status: null, observacao: "Piso úmido perto do dreno; ventilação ok.", item: { formatoResposta: "TEXTO_LONGO" } });
  });

  it("(8) desempenho: 'relatório completo' sem cobrar os itens de foto do checklist na OS com Antes/Depois", async () => {
    await prisma.atividadeEquipamento.updateMany({ where: { atividadeId: "aH" }, data: { feito: true } });
    const { relatoriosDasAtividades } = await import("@/lib/desempenho/medicao-server");
    const r = await relatoriosDasAtividades("e1", [{ id: "aH", tipoOsId: "toHig", concluidaEm: new Date(Date.now() + 60_000) }]);
    expect(r.get("aH")?.[0]).toMatchObject({ equipamentoId: "eq1", completo: true });
  });

  it("(20) foto da galeria: grava a origem e a data original, legenda opcional; o escritório vê; a empresa que só aceita câmera recusa", async () => {
    const { PNG, dataUrl } = await import("./arquivos-exemplo");
    const img = dataUrl("image/png", PNG);
    const tirada = "2026-11-11T13:20:00.000Z";
    const res = await sync([
      op("aV", "iniciar"),
      op("aV", "fotoOs", { dados: { dataUrl: img, equipamentoId: null, legenda: null, clientId: "t2-galeria-0001", origem: "GALERIA", tiradaEm: tirada } }),
      op("aV", "fotoOs", { dados: { dataUrl: img, equipamentoId: "eq1", clientId: "t2-camera-0001" } }),
    ]);
    expect(res.map((r) => r.ok)).toEqual([true, true, true]);
    const anexos = await prisma.osAnexo.findMany({ where: { ordemServicoId: "osV" }, orderBy: { clientId: "asc" }, select: { clientId: true, legenda: true, origem: true, tiradaEm: true, equipamentoId: true } });
    expect(anexos).toEqual([
      { clientId: "t2-camera-0001", legenda: null, origem: null, tiradaEm: null, equipamentoId: "eq1" },
      { clientId: "t2-galeria-0001", legenda: null, origem: "GALERIA", tiradaEm: new Date(tirada), equipamentoId: null },
    ]);
    // O escritório: a galeria da OS marca a foto da galeria (com a data original); a do app sem legenda tem referência
    const { carregarGaleria } = await import("@/lib/os/galeria-server");
    const g = await carregarGaleria("e1", "osV");
    const porLegenda = g.fotos.filter((f) => f.origem === "ANEXO");
    expect(porLegenda.map((f) => [f.equipamentoId, f.galeria ?? null, f.semReferencia ?? false]).sort()).toEqual([
      ["eq1", null, false],
      [null, { tiradaEm: tirada }, false],
    ].sort());
    // O retrato do app traz a origem (a lista da aba Fotos mostra "Da galeria")
    const app = await doApp("aV");
    expect(app.json.execucao.fotosServico.find((f: any) => f.clientId === "t2-galeria-0001")).toMatchObject({ origem: "GALERIA", tiradaEm: tirada });

    // "Foto somente pela câmera" ligado: P-06 — a foto GERAL da galeria entra (as fotos gerais da OS aceitam a galeria
    // sempre); a da galeria já com equipamento é recusada (a foto do equipamento é só pela câmera)
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appFotoSomenteCamera: true } });
    try {
      const [geral] = await sync([op("aV", "fotoOs", { dados: { dataUrl: img, equipamentoId: null, clientId: "t2-galeria-0002", origem: "GALERIA", tiradaEm: tirada } })]);
      expect(geral).toMatchObject({ ok: true });
      expect(await prisma.osAnexo.findFirst({ where: { clientId: "t2-galeria-0002" }, select: { origem: true, equipamentoId: true } })).toEqual({ origem: "GALERIA", equipamentoId: null });
      const [recusada] = await sync([op("aV", "fotoOs", { dados: { dataUrl: img, equipamentoId: "eq1", clientId: "t2-galeria-0003", origem: "GALERIA", tiradaEm: tirada } })]);
      expect(recusada).toMatchObject({ ok: false, status: 400 });
      expect(recusada.erro).toBe("A empresa só aceita foto tirada na hora, pela câmera. Fotos da galeria ficam bloqueadas.");
      expect(await prisma.osAnexo.count({ where: { clientId: "t2-galeria-0003" } })).toBe(0);
      // a da câmera segue
      expect((await sync([op("aV", "fotoOs", { dados: { dataUrl: img, equipamentoId: null, clientId: "t2-camera-0002" } })]))[0]).toMatchObject({ ok: true });
    } finally {
      await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appFotoSomenteCamera: false } });
    }
  });

  it("(5/20) fotos gerais: entram como Geral, o lote é classificado depois; limite por OS (somando as atividades) e por empresa", async () => {
    const { PNG, dataUrl } = await import("./arquivos-exemplo");
    const img = dataUrl("image/png", PNG);
    const foto = (clientId: string, equipamentoId: string | null = null) => ({ dados: { dataUrl: img, equipamentoId, legenda: null, clientId } });
    // A configuração: padrão 60; a tela do escritório grava de 1 a 300 (por empresa)
    expect((await prisma.configuracao.findUnique({ where: { empresaId: "e1" } })).appFotosGeraisLimite).toBe(60);
    comoEscritorio();
    expect((await chamar("configuracoes", "PUT", {}, { appFotosGeraisLimite: 0 })).status).toBe(400);
    expect((await chamar("configuracoes", "PUT", {}, { appFotosGeraisLimite: 301 })).status).toBe(400);
    expect((await chamar("configuracoes", "PUT", {}, { appFotosGeraisLimite: 3 })).status).toBe(200);
    comoEscritorio("e2");
    expect((await chamar("configuracoes", "PUT", {}, { appFotosGeraisLimite: 1 })).status).toBe(200);
    expect((await prisma.configuracao.findMany({ orderBy: { empresaId: "asc" }, select: { empresaId: true, appFotosGeraisLimite: true } })))
      .toEqual([{ empresaId: "e1", appFotosGeraisLimite: 3 }, { empresaId: "e2", appFotosGeraisLimite: 1 }]);

    // Duas atividades na mesma OS (osP): o limite é da OS
    await prisma.atividadeOs.create({ data: { id: "aP2", empresaId: "e1", ordemServicoId: "osP", titulo: "Retorno", tecnicoId: "t1", tipoOsId: "toPrev", status: "AGENDADA", dataAgendada: new Date() } });
    await prisma.atividadeEquipamento.create({ data: { atividadeId: "aP2", equipamentoId: "eq1" } });
    expect((await sync([op("aP", "iniciar"), op("aP", "fotoOs", foto("t2-geral-0001")), op("aP", "fotoOs", foto("t2-geral-0002")), op("aP", "fotoOs", foto("t2-equip-0001", "eq1"))])).map((r) => r.ok))
      .toEqual([true, true, true, true]);
    const [ini, g3, g4] = await sync([op("aP2", "iniciar"), op("aP2", "fotoOs", foto("t2-geral-0003")), op("aP2", "fotoOs", foto("t2-geral-0004"))]);
    expect([ini.ok, g3.ok]).toEqual([true, true]);
    expect(g4).toMatchObject({ ok: false, status: 400, erro: "Limite de 3 fotos gerais desta OS: a foto não entrou." });
    expect((await sync([op("aP2", "fotoOs", foto("t2-equip-0002", "eq1"))]))[0].ok).toBe(true); // a foto do equipamento não conta
    expect(await prisma.osAnexo.count({ where: { clientId: "t2-geral-0004" } })).toBe(0);
    // O app recebe as gerais das outras atividades da OS (a conta sem sinal usa o aparelho + a fila)
    const app = await doApp("aP");
    expect(app.json.execucao.fotosGeraisOutras).toBe(1);
    expect(app.json.execucao.fotosServico.filter((f: any) => !f.equipamentoId)).toHaveLength(2);

    // A classificação do lote: o equipamento e a legenda de uma vez; libera vaga de geral
    const [cls] = await sync([op("aP", "fotoOsClassificar", { dados: { fotos: [{ clientId: "t2-geral-0001" }, { clientId: "t2-geral-0002" }], equipamentoId: "eq1", legenda: "Placa da condensadora" } })]);
    expect(cls).toMatchObject({ ok: true });
    expect(await prisma.osAnexo.findMany({ where: { clientId: { in: ["t2-geral-0001", "t2-geral-0002"] } }, select: { equipamentoId: true, legenda: true } }))
      .toEqual([{ equipamentoId: "eq1", legenda: "Placa da condensadora" }, { equipamentoId: "eq1", legenda: "Placa da condensadora" }]);
    expect(await prisma.osHistorico.count({ where: { ordemServicoId: "osP", acao: "Fotos classificadas" } })).toBe(1);
    expect((await sync([op("aP2", "fotoOs", foto("t2-geral-0004"))]))[0]).toMatchObject({ ok: true });
    // Voltar para Geral passa do limite: recusado, nada muda
    const [volta] = await sync([op("aP", "fotoOsClassificar", { dados: { fotos: [{ clientId: "t2-geral-0001" }, { clientId: "t2-geral-0002" }], equipamentoId: null } })]);
    expect(volta).toMatchObject({ ok: false, status: 400, erro: "Limite de 3 fotos gerais desta OS." });
    // Equipamento de fora da OS: recusado; foto de OUTRA atividade: não é mexida
    const [fora] = await sync([op("aP", "fotoOsClassificar", { dados: { fotos: [{ clientId: "t2-geral-0001" }], equipamentoId: "eqV", legenda: null } })]);
    expect(fora).toMatchObject({ ok: false, status: 400 });
    const [outra] = await sync([op("aP", "fotoOsClassificar", { dados: { fotos: [{ clientId: "t2-geral-0003" }], equipamentoId: "eq1", legenda: null } })]);
    expect(outra).toMatchObject({ ok: true });
    expect((await prisma.osAnexo.findUnique({ where: { clientId: "t2-geral-0003" } })).equipamentoId).toBeNull();

    // OUTRA EMPRESA (limite 1): conta a dela, com a mensagem no singular; a da e1 não muda
    await prisma.usuario.create({ data: { id: "uTE2", empresaId: "e2", nome: "Rui", email: "rui@x.com", senha: "x", role: "TECNICO" } });
    await prisma.tecnico.create({ data: { id: "tE2", empresaId: "e2", nome: "Rui", cpf: "9", telefone: "9", email: "rui@x.com" } });
    await prisma.cliente.create({ data: { id: "cE2", empresaId: "e2", nome: "Mercado (fictício)", cpfCnpj: "9" } });
    await prisma.ordemServico.create({ data: { id: "osE2", empresaId: "e2", numero: "OS-E2", clienteId: "cE2", criadoPorId: "uE2", descricao: "x" } });
    await prisma.atividadeOs.create({ data: { id: "aE2", empresaId: "e2", ordemServicoId: "osE2", titulo: "Visita", tecnicoId: "tE2", status: "AGENDADA", dataAgendada: new Date() } });
    const e2 = await sync([op("aE2", "iniciar"), op("aE2", "fotoOs", foto("t2-e2-0001")), op("aE2", "fotoOs", foto("t2-e2-0002"))], comoTecnicoE2);
    expect(e2.map((r) => r.ok)).toEqual([true, true, false]);
    expect(e2[2].erro).toBe("Limite de 1 foto geral desta OS: a foto não entrou.");
    // O técnico da e2 não classifica foto da e1
    const [alheia] = await sync([op("aP", "fotoOsClassificar", { dados: { fotos: [{ clientId: "t2-geral-0003" }], equipamentoId: null } })], comoTecnicoE2);
    expect(alheia.ok).toBe(false);
    expect(await prisma.osAnexo.findMany({ where: { ordemServicoId: "osP", equipamentoId: null }, orderBy: { clientId: "asc" }, select: { clientId: true } }))
      .toEqual([{ clientId: "t2-geral-0003" }, { clientId: "t2-geral-0004" }]);
  });

  it("(22) Minha assinatura: a MESMA do Executado por — cada gravação é uma linha nova em tecnico_assinaturas (nada se apaga); a tela lê a mais recente", async () => {
    // Como em produção: o SQL do R1 (gatilhos do histórico) roda por cima do que o schema criou
    execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-f", path.join(RAIZ, "prisma/sql/2027-04-12_tecnico_assinatura.sql")],
      { env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA}` }, stdio: "pipe" });
    const { default: sharp } = await import("sharp");
    const { definirArmazenamento } = await import("@/lib/arquivos/armazenamento");
    const { armazenamentoEmMemoria } = await import("@/lib/arquivos/memoria");
    const png = async (r: number) => `data:image/png;base64,${(await sharp({ create: { width: 60, height: 24, channels: 4, background: { r, g: 30, b: 40, alpha: 1 } } }).png().toBuffer()).toString("base64")}`;
    const [A, B] = [await png(10), await png(200)];
    const historico = () => prisma.tecnicoAssinatura.findMany({ where: { tecnicoId: "t1" }, orderBy: { criadoEm: "asc" }, select: { empresaId: true, url: true, chave: true } });
    await prisma.tecnico.create({ data: { id: "t2", empresaId: "e2", nome: "Outro", cpf: "2", telefone: "2", email: "outro@x.com" } });

    definirArmazenamento(null); // armazenamento desligado: o data URL na linha
    try {
      comoTecnico();
      expect((await chamar("tecnico/assinatura", "GET", {})).json).toEqual({ assinatura: null });
      expect((await chamar("tecnico/assinatura", "PUT", {}, { assinatura: A })).status).toBe(200);
      expect(await historico()).toEqual([{ empresaId: "e1", url: A, chave: null }]);
      expect((await chamar("tecnico/assinatura", "GET", {})).json).toEqual({ assinatura: A });

      // Refazer com o armazenamento ligado: linha NOVA com a chave; a antiga fica
      definirArmazenamento(armazenamentoEmMemoria());
      expect((await chamar("tecnico/assinatura", "PUT", {}, { assinatura: B })).status).toBe(200);
      const h = await historico();
      expect(h).toHaveLength(2);
      expect(h[0]).toEqual({ empresaId: "e1", url: A, chave: null });
      expect(h[1]).toMatchObject({ empresaId: "e1", url: null, chave: expect.stringContaining("assinatura-tecnico") });
      expect((await chamar("tecnico/assinatura", "GET", {})).json).toEqual({ assinatura: B }); // a mais recente, lida como o relatório lê

      // Inválida (não é o PNG do quadro) e campo a mais: 400, nada muda
      expect((await chamar("tecnico/assinatura", "PUT", {}, { assinatura: "data:image/jpeg;base64,xxx" })).status).toBe(400);
      expect((await chamar("tecnico/assinatura", "PUT", {}, { assinatura: A, tecnicoId: "t2" })).status).toBe(400);
      // Usuário do escritório sem técnico ligado: não há "minha assinatura" para gravar
      comoEscritorio();
      expect((await chamar("tecnico/assinatura", "PUT", {}, { assinatura: A })).status).toBe(404);
      expect(await historico()).toHaveLength(2);
      expect(await prisma.tecnicoAssinatura.count({ where: { tecnicoId: "t2" } })).toBe(0);
    } finally { definirArmazenamento(null); }
  });
});
