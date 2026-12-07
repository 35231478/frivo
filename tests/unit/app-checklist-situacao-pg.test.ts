/**
 * SEGUNDA RODADA DO APP, item 9 (A22+A33) — checklist e situação, no PostgreSQL real (rotas de verdade):
 *  - a regra da empresa (Configuracao.app_situacao_equipamento): vazia = padrão de fábrica (situação obrigatória, foto
 *    do problema opcional); PUT /api/configuracoes grava (Configurações › Gerenciar), recusa valor ruim, igual ao de
 *    fábrica volta a vazio; o retrato do app leva a regra; a outra empresa não muda;
 *  - o áudio do "O que está acontecendo" (op audioSituacao): grava no vínculo, não marca o atendido, null tira, áudio
 *    inválido é recusado, atividade concluída diz quem concluiu; o retrato diz que tem áudio;
 *  - a foto do problema (op foto com `problema`): sem item e sem antes/depois, não marca o atendido, volta no retrato
 *    marcada; problema + item é recusado;
 *  - a rota do áudio: só da empresa de quem pede, só das atividades do técnico (escopo), com permissão;
 *  - o servidor nunca exige a situação (a obrigatoriedade é só do app): concluir sem situação continua valendo.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/postgres" npx vitest run tests/unit/app-checklist-situacao-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, montarPermissoes } from "@/lib/permissoes";
import { PNG, WEBM, dataUrl } from "./arquivos-exemplo";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_checklist_situacao_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const FOTO = dataUrl("image/png", PNG);
const AUDIO = dataUrl("audio/webm", WEBM);

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
const comoTecnico = (empresaId = "e1", id = "uT", tecnicoId = "t1", permissoes: unknown = PRESETS.TECNICO) => {
  sessao.atual = { user: { id, name: "João Demo", email: `${id}@demo.test`, empresaId, role: "TECNICO", permissoes, tecnicoId } };
};
const comoGestor = (empresaId = "e1", permissoes: unknown = montarPermissoes({ configuracoes: ["visualizar", "gerenciar"] })) => {
  sessao.atual = { user: { id: "uG", name: "Ana Demo", email: "ana@demo.test", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};

async function chamar(carregar: () => Promise<any>, metodo: string, params: Record<string, string>, corpo?: unknown) {
  const mod = await carregar();
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  const tipo = res.headers.get("content-type") ?? "";
  return { status: res.status, tipo, json: tipo.includes("json") ? await res.json().catch(() => null) : null };
}
const op = (tipo: string, atividadeId: string, extra: Record<string, unknown> = {}) => ({ id: randomUUID(), tipo, atividadeId, em: new Date().toISOString(), ...extra });
const syncBruto = (operacoes: unknown[]) => chamar(() => import("@/app/api/tecnico/sync/route"), "POST", {}, { operacoes, agora: new Date().toISOString() });
const sync = async (operacoes: unknown[]) => (await syncBruto(operacoes)).json.resultados as any[];
const retrato = async (id: string) => (await chamar(() => import("@/app/api/tecnico/atividades/[atividadeId]/route"), "GET", { atividadeId: id })).json;
const configuracoes = (metodo: "GET" | "PUT", corpo?: unknown) => chamar(() => import("@/app/api/configuracoes/route"), metodo, {}, corpo);
const ouvir = (vinculoId: string) => chamar(() => import("@/app/api/atividade-equipamentos/[id]/audio-situacao/route"), "GET", { id: vinculoId });

describe.skipIf(!URL_PG)("Item 9: checklist e situação (PostgreSQL real)", () => {
  let prisma: any;
  const vinculo = (atividadeId: string, equipamentoId: string) => prisma.atividadeEquipamento.findFirst({ where: { atividadeId, equipamentoId }, select: { id: true, feito: true, situacaoAudioUrl: true } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all([
      import("@/app/api/tecnico/sync/route"), import("@/app/api/tecnico/atividades/[atividadeId]/route"),
      import("@/app/api/configuracoes/route"), import("@/app/api/atividade-equipamentos/[id]/audio-situacao/route"),
    ]);
    for (const e of ["e1", "e2"]) {
      await prisma.empresa.create({ data: { id: e, nome: `Empresa Demo ${e}`, cnpj: `00.000.000/000${e === "e1" ? 1 : 2}-00`, email: `${e}@demo.test` } });
      await prisma.configuracao.create({ data: { empresaId: e, appOsSimultaneas: "LIVRE" } });
    }
    await prisma.usuario.createMany({ data: [
      { id: "uT", empresaId: "e1", nome: "João Demo", email: "uT@demo.test", senha: "x", role: "TECNICO" },
      { id: "uT2", empresaId: "e1", nome: "Bruno Demo", email: "uT2@demo.test", senha: "x", role: "TECNICO" },
      { id: "uG", empresaId: "e1", nome: "Ana Demo", email: "ana@demo.test", senha: "x", role: "ADMIN" },
      { id: "uX", empresaId: "e2", nome: "Outro Demo", email: "uX@demo.test", senha: "x", role: "TECNICO" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "João Demo", cpf: "1", telefone: "1", email: "uT@demo.test" },
      { id: "t2", empresaId: "e1", nome: "Bruno Demo", cpf: "2", telefone: "2", email: "uT2@demo.test" },
      { id: "tX", empresaId: "e2", nome: "Outro Demo", cpf: "3", telefone: "3", email: "uX@demo.test" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Demo", cpfCnpj: "1" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Sede" } });
    await prisma.tipoEquipamentoCustom.create({ data: { id: "tSplit", empresaId: "e1", nome: "Split Hi-Wall", chaveEnum: "AR_CONDICIONADO_SPLIT" } });
    await prisma.checklistTipoItem.createMany({ data: [
      { id: "iFiltro", empresaId: "e1", tipoEquipamentoId: "tSplit", texto: "Limpeza dos filtros de ar", ordem: 1 },
    ] });
    const eq = (id: string, nome: string) => ({ id, empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "tSplit", marca: "LG", modelo: "S4", capacidade: "12000", nome, localizacao: "Sala" });
    await prisma.equipamento.createMany({ data: [eq("eq1", "Split 1"), eq("eq2", "Split 2")] });
    await prisma.ordemServico.create({ data: { id: "osA", empresaId: "e1", numero: "OS-1", clienteId: "c1", unidadeId: "un1", criadoPorId: "uG", descricao: "Preventiva" } });
    const atv = (id: string, tecnicoId: string, status = "EM_ANDAMENTO") => ({ id, empresaId: "e1", ordemServicoId: "osA", titulo: "Preventiva", tecnicoId, dataAgendada: new Date(), status, iniciadaEm: new Date(Date.now() - 3_600_000) });
    await prisma.atividadeOs.createMany({ data: [atv("aA", "t1"), atv("aOutro", "t2"), atv("aFim", "t1", "CONCLUIDA")] });
    await prisma.atividadeOs.update({ where: { id: "aFim" }, data: { concluidaEm: new Date() } });
    await prisma.atividadeEquipamento.createMany({ data: [
      { atividadeId: "aA", equipamentoId: "eq1", feito: false },
      { atividadeId: "aA", equipamentoId: "eq2", feito: false },
      { atividadeId: "aOutro", equipamentoId: "eq1", feito: false },
      { atividadeId: "aFim", equipamentoId: "eq1", feito: true, feitoEm: new Date() },
    ] });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("a regra da empresa: vazia = padrão de fábrica no retrato; PUT grava (com permissão), recusa valor ruim, igual ao de fábrica volta a vazio; a outra empresa não muda", async () => {
    comoTecnico();
    expect((await retrato("aA")).execucao.regrasSituacao).toEqual({ situacao: "OBRIGATORIA", fotoProblema: "OPCIONAL" });
    comoGestor();
    const lido = (await configuracoes("GET")).json;
    expect(lido.appSituacaoEquipamento).toBeNull();
    // ida e volta do formulário inteiro não quebra
    expect((await configuracoes("PUT", lido)).status).toBe(200);
    const salvo = await configuracoes("PUT", { appSituacaoEquipamento: { situacao: "OPCIONAL", fotoProblema: "OBRIGATORIA" } });
    expect(salvo.status, JSON.stringify(salvo.json)).toBe(200);
    comoTecnico();
    expect((await retrato("aA")).execucao.regrasSituacao).toEqual({ situacao: "OPCIONAL", fotoProblema: "OBRIGATORIA" });
    // só um campo: o outro fica o de fábrica
    comoGestor();
    expect((await configuracoes("PUT", { appSituacaoEquipamento: { situacao: "DESLIGADA" } })).status).toBe(200);
    comoTecnico();
    expect((await retrato("aA")).execucao.regrasSituacao).toEqual({ situacao: "DESLIGADA", fotoProblema: "OPCIONAL" });
    // valor ruim / chave desconhecida: 400, nada muda
    comoGestor();
    for (const ruim of [{ situacao: "TALVEZ" }, { fotoProblema: "SEMPRE" }, { situacao: "OPCIONAL", outra: true }, "OBRIGATORIA"]) {
      expect((await configuracoes("PUT", { appSituacaoEquipamento: ruim })).status).toBe(400);
    }
    expect((await prisma.configuracao.findUnique({ where: { empresaId: "e1" }, select: { appSituacaoEquipamento: true } })).appSituacaoEquipamento).toEqual({ situacao: "DESLIGADA", fotoProblema: "OPCIONAL" });
    // sem "Configurações › Gerenciar": 403
    comoGestor("e1", montarPermissoes({ configuracoes: ["visualizar"] }));
    expect((await configuracoes("PUT", { appSituacaoEquipamento: null })).status).toBe(403);
    // igual ao de fábrica: a coluna volta a vazia (a empresa segue o padrão)
    comoGestor();
    expect((await configuracoes("PUT", { appSituacaoEquipamento: { situacao: "OBRIGATORIA", fotoProblema: "OPCIONAL" } })).status).toBe(200);
    expect((await prisma.configuracao.findUnique({ where: { empresaId: "e1" }, select: { appSituacaoEquipamento: true } })).appSituacaoEquipamento).toBeNull();
    expect((await configuracoes("PUT", { appSituacaoEquipamento: { situacao: "OPCIONAL" } })).status).toBe(200);
    expect((await configuracoes("PUT", { appSituacaoEquipamento: null })).status).toBe(200);
    expect((await prisma.configuracao.findUnique({ where: { empresaId: "e1" }, select: { appSituacaoEquipamento: true } })).appSituacaoEquipamento).toBeNull();
    // a outra empresa nunca mudou
    expect((await prisma.configuracao.findUnique({ where: { empresaId: "e2" }, select: { appSituacaoEquipamento: true } })).appSituacaoEquipamento).toBeNull();
  });

  it("o áudio do 'O que está acontecendo': grava no vínculo sem marcar o atendido; o retrato diz que tem; inválido é recusado; null tira", async () => {
    comoTecnico();
    const [r1] = await sync([op("audioSituacao", "aA", { equipamentoId: "eq2", dataUrl: AUDIO })]);
    expect([r1.ok, r1.dados]).toEqual([true, { audio: true }]);
    const v = await vinculo("aA", "eq2");
    expect(v.feito).toBe(false);
    expect(v.situacaoAudioUrl).toMatch(/^data:audio\/webm;base64,/);
    const e2 = (await retrato("aA")).execucao.equipamentos.find((e: any) => e.equipamento.id === "eq2");
    expect(e2.situacaoAudio).toBe(true);
    // o retrato não carrega o áudio em si (é ouvido pela rota)
    expect(JSON.stringify(e2)).not.toContain("base64");
    const [ruim] = await sync([op("audioSituacao", "aA", { equipamentoId: "eq2", dataUrl: dataUrl("image/png", PNG) })]);
    expect([ruim.ok, ruim.status]).toEqual([false, 400]);
    expect((await vinculo("aA", "eq2")).situacaoAudioUrl).toMatch(/^data:audio\/webm/);
    // o técnico tira o áudio
    const [r2] = await sync([op("audioSituacao", "aA", { equipamentoId: "eq2", dataUrl: null })]);
    expect([r2.ok, r2.dados]).toEqual([true, { audio: false }]);
    expect((await vinculo("aA", "eq2")).situacaoAudioUrl).toBeNull();
    const e2b = (await retrato("aA")).execucao.equipamentos.find((e: any) => e.equipamento.id === "eq2");
    expect(e2b.situacaoAudio).toBeUndefined();
  });

  it("a rota do áudio: o técnico ouve o das atividades dele; outra empresa e outra atividade não alcançam; sem permissão, 403", async () => {
    comoTecnico();
    await sync([op("audioSituacao", "aA", { equipamentoId: "eq1", dataUrl: AUDIO })]);
    const v = await vinculo("aA", "eq1");
    const ok = await ouvir(v.id);
    expect([ok.status, ok.tipo]).toEqual([200, "audio/webm"]);
    // a atividade de outro técnico (escopo): o vínculo com áudio existe, mas não para ele
    const outro = await vinculo("aOutro", "eq1");
    await prisma.atividadeEquipamento.update({ where: { id: outro.id }, data: { situacaoAudioUrl: AUDIO } });
    expect((await ouvir(outro.id)).status).toBe(404);
    // o escritório (OS › Visualizar) ouve os dois
    comoGestor("e1", montarPermissoes({ ordens: ["visualizar"] }));
    expect((await ouvir(outro.id)).status).toBe(200);
    // outra empresa: 404
    comoTecnico("e2", "uX", "tX");
    expect((await ouvir(v.id)).status).toBe(404);
    comoGestor("e2", montarPermissoes({ ordens: ["visualizar"] }));
    expect((await ouvir(v.id)).status).toBe(404);
    // sem OS nem Equipamentos › Visualizar: 403
    comoGestor("e1", montarPermissoes({ configuracoes: ["visualizar"] }));
    expect((await ouvir(v.id)).status).toBe(403);
    // vínculo sem áudio: 404
    comoTecnico();
    expect((await ouvir((await vinculo("aA", "eq2")).id)).status).toBe(404);
  });

  it("a foto do problema: do equipamento, sem item e sem antes/depois; não marca o atendido; volta marcada no retrato; com item é recusada", async () => {
    comoTecnico();
    const [r1] = await sync([op("foto", "aA", { equipamentoId: "eq2", dados: { dataUrl: FOTO, problema: true, clientId: "foto-problema-eq2-0001" } })]);
    expect(r1.ok, JSON.stringify(r1)).toBe(true);
    expect(r1.dados.feito).toBe(false);
    const gravada = await prisma.fotoAtendimento.findFirst({ where: { atividadeId: "aA", equipamentoId: "eq2" }, select: { problema: true, momento: true, itemId: true, empresaId: true } });
    expect(gravada).toEqual({ problema: true, momento: null, itemId: null, empresaId: "e1" });
    expect((await vinculo("aA", "eq2")).feito).toBe(false);
    const e2 = (await retrato("aA")).execucao.equipamentos.find((e: any) => e.equipamento.id === "eq2");
    expect(e2.fotos).toHaveLength(1);
    expect(e2.fotos[0].problema).toBe(true);
    // a foto comum continua marcando o atendido, e não vem marcada como do problema
    const [r2] = await sync([op("foto", "aA", { equipamentoId: "eq2", dados: { dataUrl: FOTO, momento: "ANTES", clientId: "foto-antes-eq2-0001" } })]);
    expect([r2.ok, r2.dados.feito]).toEqual([true, true]);
    const e2b = (await retrato("aA")).execucao.equipamentos.find((e: any) => e.equipamento.id === "eq2");
    expect(e2b.fotos.map((f: any) => [f.momento ?? null, f.problema ?? false])).toEqual([[null, true], ["ANTES", false]]);
    // problema + item (ou + antes/depois): recusada pelo schema da fila
    const ruim = await syncBruto([op("foto", "aA", { equipamentoId: "eq1", dados: { dataUrl: FOTO, problema: true, itemId: "iFiltro", clientId: "foto-problema-ruim-1" } })]);
    const recusada = ruim.status === 400 || ruim.json?.resultados?.[0]?.ok === false;
    expect(recusada).toBe(true);
    expect(await prisma.fotoAtendimento.count({ where: { atividadeId: "aA", equipamentoId: "eq1" } })).toBe(0);
  });

  it("atividade concluída: o áudio atrasado é recusado dizendo o que era; o servidor não exige a situação para concluir", async () => {
    comoTecnico();
    const [fim] = await sync([op("audioSituacao", "aFim", { equipamentoId: "eq1", dataUrl: AUDIO })]);
    expect([fim.ok, fim.status]).toEqual([false, 410]);
    expect(fim.erro).toMatch(/o áudio da situação não entra mais/);
    expect((await vinculo("aFim", "eq1")).situacaoAudioUrl).toBeNull();
    // a regra da empresa é obrigatória (padrão), mas o servidor conclui sem situação (a conta é só do app)
    await prisma.checklistResposta.createMany({ data: [
      { empresaId: "e1", atividadeId: "aA", equipamentoId: "eq1", itemId: "iFiltro", textoItem: "Limpeza dos filtros de ar", status: "OK" },
      { empresaId: "e1", atividadeId: "aA", equipamentoId: "eq2", itemId: "iFiltro", textoItem: "Limpeza dos filtros de ar", status: "OK" },
    ] });
    await prisma.atividadeEquipamento.updateMany({ where: { atividadeId: "aA" }, data: { feito: true, feitoEm: new Date() } });
    const [c] = await sync([op("concluir", "aA", { dados: {} })]);
    expect(c.ok, JSON.stringify(c)).toBe(true);
    expect((await prisma.atividadeOs.findUnique({ where: { id: "aA" }, select: { status: true } })).status).toBe("CONCLUIDA");
  });
});
