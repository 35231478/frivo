/**
 * N6 — desfazer o PRÓPRIO cadastro de equipamento em campo, no servidor (rotas reais, Prisma real, PostgreSQL real; o
 * schema é descartável). Pela MESMA fila de sincronização do app:
 *  - o retrato marca o equipamento que quem está com o aparelho cadastrou em campo nesta OS (pelo histórico da OS);
 *  - desfazer tira o vínculo e, sem mais nada ligado, apaga o equipamento (a etiqueta QR fica avulsa); com outra OS
 *    ligada, só o vínculo sai; fica no histórico da OS;
 *  - recusa com o motivo: quem não cadastrou, o escritório já alterou o equipamento, já tem checklist nesta atividade,
 *    atividade concluída; recusado, não segura o resto da atividade;
 *  - reenviar não faz de novo; o que já saiu da OS só avisa.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/decisoes-g2-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";
import {
  ACAO_CADASTRO_DESFEITO, MSG_DESFAZER_ESCRITORIO_MEXEU, MSG_DESFAZER_NAO_FOI_VOCE, MSG_JA_DESFEITO, MSG_VINCULO_COM_EXECUCAO,
} from "@/lib/tecnico/desfazer-cadastro";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_decisoes_g2_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const comoTecnico = () => { sessao.atual = { user: { id: "uT", name: "João", email: "uT@x.com", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" } }; };
const comoEscritorio = () => { sessao.atual = { user: { id: "uA", name: "Ana", email: "uA@x.com", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } }; };

async function chamar(rota: string, metodo: string, params: Record<string, string>, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null };
}
const sync = async (operacoes: unknown[]) => (await chamar("tecnico/sync", "POST", {}, { operacoes })).json.resultados as any[];
const op = (tipo: string, atividadeId: string, extra: Record<string, unknown> = {}) => ({ id: randomUUID(), tipo, atividadeId, em: new Date().toISOString(), ...extra });
const desfazer = (atividadeId: string, equipamentoId: string) => op("desfazerCadastroEquipamento", atividadeId, { dados: { equipamentoId } });

describe.skipIf(!URL_PG)("N6: desfazer o cadastro em campo (PostgreSQL real)", () => {
  let prisma: any;
  async function cadastrar(atividadeId = "a1") {
    const id = randomUUID();
    const [r] = await sync([op("cadastrarEquipamento", atividadeId, { dados: { id, tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "Dual Inverter" } })]);
    expect(r).toMatchObject({ ok: true, status: 201 });
    return id;
  }
  const vinculado = async (equipamentoId: string, atividadeId = "a1") => !!(await prisma.atividadeEquipamento.findFirst({ where: { atividadeId, equipamentoId } }));

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["tecnico/sync", "tecnico/atividades/[atividadeId]"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictícia", cnpj: "12.345.678/0001-90", email: "e@x.com" } });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x" },
      { id: "uT", empresaId: "e1", nome: "João Silva", email: "joao@x.com", senha: "x", role: "TECNICO" },
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "1", telefone: "1", email: "joao@x.com" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital Fictício", cpfCnpj: "1" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" } });
    await prisma.tipoEquipamentoCustom.create({ data: { id: "te1", empresaId: "e1", nome: "Split Hi-Wall", chaveEnum: "AR_CONDICIONADO_SPLIT" } });
    await prisma.checklistTipoItem.create({ data: { id: "i1", empresaId: "e1", tipoEquipamentoId: "te1", texto: "Limpeza dos filtros", ordem: 1 } });
    await prisma.equipamento.create({ data: { id: "eqA", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "te1", marca: "Daikin", modelo: "FTXS" } });
    await prisma.ordemServico.createMany({ data: [
      { id: "osA", empresaId: "e1", numero: "OS-0001", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Preventiva" },
      { id: "osB", empresaId: "e1", numero: "OS-0002", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Corretiva" },
    ] });
    await prisma.atividadeOs.createMany({ data: [
      { id: "a1", empresaId: "e1", ordemServicoId: "osA", titulo: "Preventiva mensal", tecnicoId: "t1", status: "EM_ANDAMENTO" },
      { id: "aB", empresaId: "e1", ordemServicoId: "osB", titulo: "Corretiva", tecnicoId: "t1", status: "EM_ANDAMENTO" },
      { id: "aFim", empresaId: "e1", ordemServicoId: "osA", titulo: "Retorno", tecnicoId: "t1", status: "EM_ANDAMENTO" },
    ] });
    await prisma.atividadeEquipamento.create({ data: { atividadeId: "a1", equipamentoId: "eqA" } });
    comoTecnico();
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("o retrato marca o equipamento que ELE cadastrou em campo (o do escritório, não)", async () => {
    comoTecnico();
    const id = await cadastrar();
    const r = (await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId: "a1" })).json;
    const porId = new Map(r.execucao.equipamentos.map((e: any) => [e.equipamento.id, e]));
    expect((porId.get(id) as any).cadastradoPorMim).toBe(true);
    expect((porId.get("eqA") as any).cadastradoPorMim).toBeUndefined();
    // Para o escritório (outro usuário), o mesmo equipamento não é "dele"
    const { cadastradosEmCampoPor } = await import("@/lib/execucao/desfazer-cadastro");
    expect([...(await cadastradosEmCampoPor("e1", "osA", "uA", [id, "eqA"]))]).toEqual([]);
    expect([...(await cadastradosEmCampoPor("e1", "osA", "uT", [id, "eqA"]))]).toEqual([id]);
  });

  it("sem mais nada ligado: o vínculo e o equipamento saem; a etiqueta QR fica avulsa; histórico da OS; reenviar não refaz", async () => {
    comoTecnico();
    const id = await cadastrar();
    const qr = await prisma.qrcode.findFirst({ where: { equipamentoId: id } });
    expect(qr).toBeTruthy();
    const d = desfazer("a1", id);
    const [r] = await sync([d]);
    expect(r).toMatchObject({ ok: true, status: 200, dados: { equipamentoId: id, equipamentoApagado: true, aviso: null } });
    expect(await vinculado(id)).toBe(false);
    expect(await prisma.equipamento.findUnique({ where: { id } })).toBeNull();
    expect((await prisma.qrcode.findUnique({ where: { id: qr.id } })).equipamentoId).toBeNull();
    const hist = await prisma.osHistorico.findMany({ where: { ordemServicoId: "osA", acao: ACAO_CADASTRO_DESFEITO } });
    expect(hist.map((h: any) => [h.usuarioId, h.detalhes])).toEqual([["uT", "LG Dual Inverter (app do colaborador): o equipamento saiu do cadastro do cliente."]]);
    // A mesma operação de novo: devolve o guardado, nada muda
    const [de2] = await sync([d]);
    expect(de2).toMatchObject({ ok: true, repetida: true });
    // Outra operação para o que já saiu da OS: só avisa
    const [de3] = await sync([desfazer("a1", id)]);
    expect(de3).toMatchObject({ ok: true, dados: { aviso: MSG_JA_DESFEITO, equipamentoApagado: false } });
    expect(await prisma.osHistorico.count({ where: { ordemServicoId: "osA", acao: ACAO_CADASTRO_DESFEITO } })).toBe(1);
  });

  it("ligado a outra OS: só o vínculo desta atividade sai; o equipamento fica", async () => {
    comoTecnico();
    const id = await cadastrar();
    await prisma.atividadeEquipamento.create({ data: { atividadeId: "aB", equipamentoId: id } });
    const [r] = await sync([desfazer("a1", id)]);
    expect(r).toMatchObject({ ok: true, dados: { equipamentoApagado: false } });
    expect(await vinculado(id)).toBe(false);
    expect(await vinculado(id, "aB")).toBe(true);
    expect(await prisma.equipamento.findUnique({ where: { id } })).toBeTruthy();
  });

  it("recusas com o motivo: quem não cadastrou, o escritório já alterou, checklist nesta atividade, atividade concluída", async () => {
    comoTecnico();
    const dele = await cadastrar();
    // O escritório (outro usuário) tenta pela mesma fila: não foi ele quem cadastrou
    comoEscritorio();
    expect((await sync([desfazer("a1", dele)]))[0]).toMatchObject({ ok: false, status: 403, erro: MSG_DESFAZER_NAO_FOI_VOCE });
    // O equipamento do escritório (não nasceu em campo): também não
    comoTecnico();
    expect((await sync([desfazer("a1", "eqA")]))[0]).toMatchObject({ ok: false, status: 403, erro: MSG_DESFAZER_NAO_FOI_VOCE });
    expect(await vinculado("eqA")).toBe(true);

    // Checklist dele gravado nesta atividade: a regra do escritório (marcar "não atendido")
    await sync([op("resposta", "a1", { equipamentoId: dele, itemId: "i1", dados: { status: "OK" } })]);
    expect((await sync([desfazer("a1", dele)]))[0]).toMatchObject({ ok: false, status: 409, erro: MSG_VINCULO_COM_EXECUCAO });
    expect(await vinculado(dele)).toBe(true);

    // O escritório editou o equipamento depois do cadastro
    const editado = await cadastrar();
    const eq = await prisma.equipamento.findUnique({ where: { id: editado } });
    // (o cadastro "foi" há 30 s: a edição de agora fica bem depois dele)
    await prisma.equipamento.update({ where: { id: editado }, data: { nome: "Split da recepção", criadoEm: new Date(eq.criadoEm.getTime() - 30_000) } });
    await prisma.atividadeEquipamento.updateMany({ where: { equipamentoId: editado }, data: { criadoEm: new Date(eq.criadoEm.getTime() - 30_000) } });
    expect((await sync([desfazer("a1", editado)]))[0]).toMatchObject({ ok: false, status: 409, erro: MSG_DESFAZER_ESCRITORIO_MEXEU });
    expect(await prisma.equipamento.findUnique({ where: { id: editado } })).toBeTruthy();

    // Atividade concluída
    const naConcluida = await cadastrar("aFim");
    await prisma.atividadeOs.update({ where: { id: "aFim" }, data: { status: "CONCLUIDA" } });
    // (N9: concluída antes de a gravação chegar = 410, dizendo o que não entrou; o cadastro fica)
    const recusa = (await sync([desfazer("aFim", naConcluida)]))[0];
    expect(recusa).toMatchObject({ ok: false, status: 410 });
    expect(recusa.erro).toMatch(/^Atividade concluída.*: o cadastro desfeito não entra mais\./);
    expect(await vinculado(naConcluida, "aFim")).toBe(true);
  });

  it("recusado, não segura o resto da atividade no mesmo envio", async () => {
    comoTecnico();
    const [rec, depois] = await sync([desfazer("a1", "eqA"), op("equipamento", "a1", { equipamentoId: "eqA", dados: { observacao: "Filtro sujo" } })]);
    expect(rec).toMatchObject({ ok: false, status: 403 });
    expect(depois).toMatchObject({ ok: true });
  });
});
