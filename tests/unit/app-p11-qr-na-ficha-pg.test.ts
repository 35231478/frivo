/**
 * P-11 (g3-35) — "Colar etiqueta QR" na ficha do equipamento, o lado do SERVIDOR, com o Prisma real num PostgreSQL
 * real e a rota de verdade (POST /api/tecnico/equipamentos/[id]/qr):
 *  - a MESMA permissão de vincular QR no escritório (Equipamentos › Editar ou Criar) e o módulo QR Codes;
 *  - o equipamento tem de estar na atividade do técnico (o escopo dele), com ela aberta;
 *  - liga a etiqueta livre (pela URL, o token ou o código) e grava no histórico da OS; a mesma leitura de novo não
 *    muda nada;
 *  - nunca tira o QR de outro equipamento ("Este QR Code já está vinculado."); cancelada e equipamento que já tem QR
 *    recusam com a mensagem do servidor;
 *  - 24/12: a etiqueta que não existe pergunta e, confirmada, nasce com o valor lido (app com e sem sinal, e
 *    escritório); a de outra empresa recusa com a mesma mensagem da que já está em outro equipamento;
 *  - o serviço do escritório (vincularQrcode) sem a opção nova segue como era.
 *
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/app-p11-qr-na-ficha-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_p11_qr_ficha_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => null) }));
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: () => {} }));

const EDITAR = montarPermissoes({ equipamentos: ["visualizar", "editar"], ordens: ["visualizar"] });
const SO_CRIAR = montarPermissoes({ equipamentos: ["visualizar", "criar"], ordens: ["visualizar"] });
const SO_VER = montarPermissoes({ equipamentos: ["visualizar"], ordens: ["visualizar"] });
const logar = (permissoes: Permissoes = EDITAR, tecnicoId = "t1", empresaId = "e1") => {
  sessao.atual = { user: { id: "uT", name: "Téo Técnico", email: "teo@x.com", empresaId, role: "TECNICO", permissoes, tecnicoId } };
};

vi.setConfig({ testTimeout: 90_000 });

async function colar(equipamentoId: string, corpo: unknown) {
  const mod = await import("@/app/api/tecnico/equipamentos/[id]/qr/route");
  const req = new NextRequest("http://localhost/api/x", {
    method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": `10.0.0.${Math.floor(Math.random() * 250)}` }, body: JSON.stringify(corpo),
  });
  const res: Response = await mod.POST(req, { params: Promise.resolve({ id: equipamentoId }) });
  return { status: res.status, json: await res.json() };
}

describe.skipIf(!URL_PG)("P-11: colar etiqueta QR pela ficha do app (PostgreSQL real)", () => {
  let prisma: any;
  let msg: { NAO_RECONHECIDO: string; CANCELADO: (c: string) => string; JA_VINCULADO: string; FORA: string; BLOQUEADA: string };
  const qr = (id: string) => prisma.qrcode.findUnique({ where: { id } });
  const historico = () => prisma.osHistorico.findMany({ where: { acao: "QR colado em campo" }, orderBy: { criadoEm: "asc" } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await import("@/app/api/tecnico/equipamentos/[id]/qr/route");
    const [{ MSG_QR_NAO_RECONHECIDO }, { MSG_QR_CANCELADO }, { MSG_QR_JA_VINCULADO }, { MSG_FORA_DO_ESCOPO }, { MSG_BLOQUEADA }] = await Promise.all([
      import("@/lib/tecnico/qr-campo"), import("@/lib/qrcode-server"), import("@/lib/qrcodes/regras"), import("@/lib/tecnico/escopo"), import("@/lib/execucao/contexto"),
    ]);
    msg = { NAO_RECONHECIDO: MSG_QR_NAO_RECONHECIDO, CANCELADO: MSG_QR_CANCELADO, JA_VINCULADO: MSG_QR_JA_VINCULADO, FORA: MSG_FORA_DO_ESCOPO, BLOQUEADA: MSG_BLOQUEADA };

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Exemplo", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra Exemplo", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Gestora", email: "ana@x.com", senha: "x" },
      { id: "uT", empresaId: "e1", nome: "Téo Técnico", email: "teo@x.com", senha: "x" },
    ] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2" }] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Exemplo", cpfCnpj: "1" },
      { id: "c9", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "9" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" },
      { id: "un9", empresaId: "e2", clienteId: "c9", nome: "Sede" },
    ] });
    await prisma.equipamento.createMany({ data: [
      { id: "eq1", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", nome: "Split UTI 1", marca: "Daikin", modelo: "FTXS" },
      { id: "eq2", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", nome: "Split UTI 2", marca: "LG", modelo: "S4" },
      { id: "eq3", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Carrier", modelo: "X" },
      { id: "eq9", empresaId: "e2", unidadeId: "un9", tipo: "AR_CONDICIONADO_SPLIT", marca: "Outra", modelo: "Z" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "Téo Técnico", cpf: "1", telefone: "1", email: "teo@x.com" },
      { id: "t2", empresaId: "e1", nome: "Outro Técnico", cpf: "2", telefone: "2", email: "outro@x.com" },
    ] });
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-0001", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Preventiva" } });
    await prisma.atividadeOs.createMany({ data: [
      { id: "a1", empresaId: "e1", ordemServicoId: "os1", titulo: "Visita", tecnicoId: "t1", status: "EM_ANDAMENTO" },
      { id: "a2", empresaId: "e1", ordemServicoId: "os1", titulo: "Visita do outro", tecnicoId: "t2", status: "EM_ANDAMENTO" },
      { id: "a3", empresaId: "e1", ordemServicoId: "os1", titulo: "Visita concluída", tecnicoId: "t1", status: "CONCLUIDA" },
    ] });
    await prisma.atividadeEquipamento.createMany({ data: [
      { atividadeId: "a1", equipamentoId: "eq1" }, { atividadeId: "a1", equipamentoId: "eq2" },
      { atividadeId: "a2", equipamentoId: "eq2" }, { atividadeId: "a3", equipamentoId: "eq2" },
    ] });
  }, 240_000);

  /** Estado de partida: eq1 com o QR-1; QR-2 e QR-4 livres; QR-3 cancelada; a da outra empresa */
  beforeEach(async () => {
    logar();
    await prisma.osHistorico.deleteMany({});
    await prisma.empresaModulo.deleteMany({});
    (await import("@/lib/modulos/servidor")).esquecerModulos();
    await prisma.qrcode.deleteMany({});
    await prisma.qrcode.createMany({ data: [
      { id: "q1", empresaId: "e1", codigo: "QR-1", equipamentoId: "eq1", tokenPublico: "tok-q1" },
      { id: "q2", empresaId: "e1", codigo: "QR-2", tokenPublico: "tok-q2" },
      { id: "q3", empresaId: "e1", codigo: "QR-3", tokenPublico: "tok-q3", ativo: false, canceladoEm: new Date(), cancelamentoMotivo: "Perdida" },
      { id: "q4", empresaId: "e1", codigo: "QR-4", tokenPublico: "tok-q4" },
      { id: "q9", empresaId: "e2", codigo: "QR-9", tokenPublico: "tok-da-outra-9" },
    ] });
  });

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("liga a etiqueta livre (lida pela URL) ao equipamento sem QR e grava no histórico da OS, com quem colou", async () => {
    const r = await colar("eq2", { atividadeId: "a1", valor: "https://app.exemplo.test/qr/tok-q2" });
    expect(r).toEqual({ status: 200, json: { codigo: "QR-2", tokenPublico: "tok-q2", jaEra: false } });
    expect((await qr("q2")).equipamentoId).toBe("eq2");
    const h = await historico();
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({ ordemServicoId: "os1", usuarioId: "uT", detalhes: "Split UTI 2: etiqueta QR-2 colada em campo (app do colaborador)." });
  });

  it("etiqueta de outro sistema (link que termina num UUID): liga pelo UUID gravado como token", async () => {
    const uuid = "0a1b2c3d-1111-4222-8333-444455556666";
    await prisma.qrcode.update({ where: { id: "q2" }, data: { tokenPublico: uuid } });
    const r = await colar("eq2", { atividadeId: "a1", valor: `https://etiquetas.exemplo.test/qrcode-publico/#/${uuid}` });
    expect(r).toEqual({ status: 200, json: { codigo: "QR-2", tokenPublico: uuid, jaEra: false } });
  });

  it("pelo código também; a mesma etiqueta lida de novo no mesmo equipamento não muda nada", async () => {
    expect((await colar("eq2", { atividadeId: "a1", valor: "QR-4" })).json).toEqual({ codigo: "QR-4", tokenPublico: "tok-q4", jaEra: false });
    const de_novo = await colar("eq2", { atividadeId: "a1", valor: "tok-q4" });
    expect(de_novo).toEqual({ status: 200, json: { codigo: "QR-4", tokenPublico: "tok-q4", jaEra: true } });
    expect(await historico()).toHaveLength(1);
  });

  const LINK = "https://etiquetas.exemplo.test/e/00012345";
  it("etiqueta que não existe: pergunta sem gravar; confirmada, nasce com o valor lido e o número do contador; lida de novo, já era", async () => {
    expect(await colar("eq2", { atividadeId: "a1", valor: LINK })).toEqual({ status: 404, json: { erro: msg.NAO_RECONHECIDO, perguntar: true } });
    expect(await prisma.qrcode.count()).toBe(5);
    const r = await colar("eq2", { atividadeId: "a1", valor: LINK, criar: true });
    expect(r).toEqual({ status: 200, json: { codigo: expect.stringMatching(/^QR-\d+$/), tokenPublico: LINK, jaEra: false } });
    expect(await prisma.qrcode.findUnique({ where: { equipamentoId: "eq2" } })).toMatchObject({ empresaId: "e1", codigo: r.json.codigo, tokenPublico: LINK, ativo: true });
    expect((await historico())[0].detalhes).toContain(`etiqueta ${r.json.codigo} colada em campo`);
    expect((await colar("eq2", { atividadeId: "a1", valor: LINK, criar: true })).json).toEqual({ ...r.json, jaEra: true });
    expect(await historico()).toHaveLength(1);
    // Já em um equipamento, a mesma etiqueta não vai para outro
    await prisma.qrcode.update({ where: { equipamentoId: "eq2" }, data: { equipamentoId: "eq3" } });
    expect(await colar("eq2", { atividadeId: "a1", valor: LINK, criar: true })).toEqual({ status: 400, json: { erro: msg.JA_VINCULADO } });
  });

  it("dois envios da mesma etiqueta ao mesmo tempo: uma etiqueta só", async () => {
    const rs = await Promise.all(Array.from({ length: 6 }, () => colar("eq2", { atividadeId: "a1", valor: LINK, criar: true })));
    expect(rs.map((r) => r.status)).toEqual(Array(6).fill(200));
    expect(await prisma.qrcode.count({ where: { tokenPublico: LINK } })).toBe(1);
  });

  it("sem sinal: a gravação da fila cria a etiqueta; recusada, não segura a gravação seguinte; permissão e módulo", async () => {
    const { processarLote } = await import("@/lib/tecnico/sync");
    const ator = { empresaId: "e1", usuarioId: "uT", escopo: { ehTecnico: true, tecnicoId: "t1" } } as any;
    const op = (valor: string, equipamentoId = "eq2") => ({ id: randomUUID(), em: new Date().toISOString(), tipo: "colarEtiquetaQr", atividadeId: "a1", equipamentoId, dados: { valor } });
    const [semPermissao] = await processarLote(ator, [op(LINK)], { podeEditarEquipamento: false, podeCriarEquipamento: false });
    expect(semPermissao).toMatchObject({ ok: false, status: 403 });
    const [emUso, cria] = await processarLote(ator, [op("tok-da-outra-9"), op(LINK)]);
    expect(emUso).toMatchObject({ ok: false, status: 400, erro: msg.JA_VINCULADO });
    expect(cria).toMatchObject({ ok: true, dados: { tokenPublico: LINK, jaEra: false } });
    await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "qrcodes", ativo: false } });
    (await import("@/lib/modulos/servidor")).esquecerModulos();
    expect((await processarLote(ator, [op("ETIQUETA-0009")]))[0]).toMatchObject({ ok: false, status: 403 });
  });

  it("no escritório: a mesma regra pela etiqueta lida na ficha do equipamento", async () => {
    const { POST } = await import("@/app/api/equipamentos/[id]/qrcode/route");
    const vincular = async (id: string, corpo: unknown) => {
      const res = await POST(new NextRequest("http://localhost/api/x", { method: "POST", body: JSON.stringify(corpo) }), { params: Promise.resolve({ id }) });
      return { status: res.status, json: await res.json() };
    };
    sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes: EDITAR } };
    expect(await vincular("eq2", { valor: LINK })).toEqual({ status: 404, json: { erro: msg.NAO_RECONHECIDO, perguntar: true } });
    const nova = await vincular("eq2", { valor: LINK, criar: true });
    expect(nova).toMatchObject({ status: 201, json: { codigo: expect.stringMatching(/^QR-\d+$/) } });
    expect((await qr(nova.json.id)).tokenPublico).toBe(LINK);
    expect(await vincular("eq3", { valor: LINK, criar: true })).toEqual({ status: 400, json: { erro: msg.JA_VINCULADO } });
    expect(await vincular("eq3", { valor: "tok-da-outra-9", criar: true })).toEqual({ status: 400, json: { erro: msg.JA_VINCULADO } });
    expect(await vincular("eq3", { valor: "tok-q3" })).toEqual({ status: 409, json: { erro: msg.CANCELADO("QR-3") } });
    expect(await vincular("eq3", { valor: "tok-q2" })).toEqual({ status: 200, json: { id: "q2", codigo: "QR-2" } });
    expect((await vincular("eq9", { valor: "ETIQUETA-0009", criar: true })).status).toBe(404);
    sessao.atual.user.permissoes = SO_VER;
    expect((await vincular("eq2", { valor: "ETIQUETA-0009" })).status).toBe(403);
  });

  it("etiqueta de OUTRO equipamento: recusa com a mensagem do escritório e não tira o QR de lá", async () => {
    await prisma.qrcode.update({ where: { id: "q1" }, data: { equipamentoId: "eq3" } });
    const r = await colar("eq2", { atividadeId: "a1", valor: "https://app.exemplo.test/qr/tok-q1" });
    expect(r).toEqual({ status: 400, json: { erro: msg.JA_VINCULADO } });
    expect(msg.JA_VINCULADO).toBe("Este QR Code já está vinculado.");
    expect((await qr("q1")).equipamentoId).toBe("eq3");
    expect(await historico()).toHaveLength(0);
  });

  it("cancelada, de outra empresa e código que não existe: recusa com a mensagem do servidor", async () => {
    expect(await colar("eq2", { atividadeId: "a1", valor: "tok-q3" })).toEqual({ status: 409, json: { erro: msg.CANCELADO("QR-3") } });
    expect(await colar("eq2", { atividadeId: "a1", valor: "https://app.exemplo.test/qr/tok-da-outra-9", criar: true })).toEqual({ status: 400, json: { erro: msg.JA_VINCULADO } });
    expect(await colar("eq2", { atividadeId: "a1", valor: "tok-da-outra-9" })).toEqual({ status: 400, json: { erro: msg.JA_VINCULADO } });
    expect(await colar("eq2", { atividadeId: "a1", valor: "QR-9999", criar: true })).toEqual({ status: 404, json: { erro: msg.NAO_RECONHECIDO } });
    expect(await colar("eq2", { atividadeId: "a1", valor: "1234", criar: true })).toEqual({ status: 400, json: { erro: "Etiqueta curta demais. Use outra etiqueta." } });
    expect((await qr("q3")).equipamentoId).toBeNull();
    expect((await qr("q9")).equipamentoId).toBeNull();
  });

  it("equipamento que já tem QR: recusa (trocar a etiqueta continua no escritório)", async () => {
    const r = await colar("eq1", { atividadeId: "a1", valor: "tok-q2" });
    expect(r).toEqual({ status: 400, json: { erro: "Este equipamento já possui um QR Code vinculado." } });
    expect((await qr("q2")).equipamentoId).toBeNull();
    expect((await qr("q1")).equipamentoId).toBe("eq1");
  });

  it("a mesma permissão do escritório: Editar ou Criar passa; só Visualizar, não", async () => {
    logar(SO_VER);
    const sem = await colar("eq2", { atividadeId: "a1", valor: "tok-q2" });
    expect(sem.status).toBe(403);
    expect((await qr("q2")).equipamentoId).toBeNull();
    logar(SO_CRIAR);
    expect((await colar("eq2", { atividadeId: "a1", valor: "tok-q2" })).status).toBe(200);
    expect((await qr("q2")).equipamentoId).toBe("eq2");
  });

  it("módulo QR Codes desligado: recusa sem tocar na etiqueta", async () => {
    await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "qrcodes", ativo: false } });
    (await import("@/lib/modulos/servidor")).esquecerModulos();
    const r = await colar("eq2", { atividadeId: "a1", valor: "tok-q2" });
    expect(r.status).toBe(403);
    expect((await qr("q2")).equipamentoId).toBeNull();
  });

  it("escopo: equipamento fora da atividade, atividade de outro técnico e atividade concluída recusam", async () => {
    expect(await colar("eq3", { atividadeId: "a1", valor: "tok-q2" })).toEqual({ status: 404, json: { erro: "Este equipamento não está vinculado a esta atividade." } });
    expect(await colar("eq2", { atividadeId: "a2", valor: "tok-q2" })).toEqual({ status: 403, json: { erro: msg.FORA } });
    expect(await colar("eq2", { atividadeId: "a3", valor: "tok-q2" })).toEqual({ status: 409, json: { erro: msg.BLOQUEADA } });
    expect(await colar("eq9", { atividadeId: "a1", valor: "tok-q2" })).toMatchObject({ status: 404 });
    expect((await qr("q2")).equipamentoId).toBeNull();
  });

  it("corpo inválido: 400 sem tocar no banco", async () => {
    expect((await colar("eq2", { atividadeId: "a1" })).status).toBe(400);
    expect((await colar("eq2", { atividadeId: "a1", valor: "tok-q2", equipamentoId: "eq1" })).status).toBe(400);
    expect((await qr("q2")).equipamentoId).toBeNull();
  });

  it("o serviço do escritório (vincularQrcode) sem a opção nova segue como era: o escritório ainda move a etiqueta", async () => {
    const { vincularQrcode } = await import("@/lib/qrcodes/regras");
    const r = await vincularQrcode("q1", "eq3", { empresaId: "e1", usuarioId: "uA", usuarioNome: "Ana Gestora", origem: "individual" });
    expect(r.ok).toBe(true);
    expect((await qr("q1")).equipamentoId).toBe("eq3");
  });
});
