/**
 * 31/12 — passar a etiqueta QR do cadastro INATIVO para um ativo do mesmo local, e o aviso ao escritório, pela fila do
 * app (processarLote), com o Prisma real num PostgreSQL real.
 *
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/etiqueta-inativo-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_etiqueta_inativo_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: () => {} }));
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => null) }));
vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("etiqueta de cadastro inativo (PostgreSQL real)", () => {
  let prisma: any, processarLote: any;
  const ator = { empresaId: "e1", usuarioId: "uT", escopo: { ehTecnico: true, tecnicoId: "t1" } } as any;
  const PODE = { podeEditarEquipamento: true, podeCriarEquipamento: false }, NAO_PODE = { podeEditarEquipamento: false, podeCriarEquipamento: false };
  const troca = (para = "novo", etiquetaAtual: string | null = "QR-10", mais: object = {}) => ({
    id: randomUUID(), em: new Date().toISOString(), tipo: "passarEtiquetaQr", atividadeId: "a1", dados: { valor: "https://app.exemplo.test/qr/tok-velho", deEquipamentoId: "velho", paraEquipamentoId: para, etiquetaAtual, ...mais },
  });
  const aviso = (atividadeId = "a1") => ({ id: randomUUID(), em: new Date().toISOString(), tipo: "avisarEtiquetaInativa", atividadeId, dados: { valor: "tok-velho" } });
  const enviar = async (op: any, permissoes = PODE) => (await processarLote(ator, [op], permissoes))[0];
  const dono = async (codigo: string) => (await prisma.qrcode.findFirst({ where: { codigo } })).equipamentoId;
  const cadastro = (equipamentoId: string) => prisma.equipamentoAlteracao.findMany({ where: { equipamentoId } });
  const avisos = () => prisma.equipamentoAlteracaoCampo.findMany({ where: { origem: "QR_INATIVO" } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ processarLote } = await import("@/lib/tecnico/sync"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Exemplo", cnpj: "1", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "2", email: "o@x.com" }] });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Ana Gestora", email: "ana@x.com", senha: "x" }, { id: "uT", empresaId: "e1", nome: "Téo Técnico", email: "teo@x.com", senha: "x" }] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2" }] });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Hospital Exemplo", cpfCnpj: "1" }, { id: "c9", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "9" }] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" }, { id: "un2", empresaId: "e1", clienteId: "c1", nome: "Filial" }, { id: "un9", empresaId: "e2", clienteId: "c9", nome: "Sede" },
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Téo Técnico", cpf: "1", telefone: "1", email: "teo@x.com" } });
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-0001", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Preventiva" } });
    await prisma.atividadeOs.create({ data: { id: "a1", empresaId: "e1", ordemServicoId: "os1", titulo: "Visita", tecnicoId: "t1", status: "EM_ANDAMENTO" } });
  }, 240_000);

  beforeEach(async () => {
    await prisma.osHistorico.deleteMany({}); await prisma.equipamentoAlteracao.deleteMany({}); await prisma.equipamentoAlteracaoCampo.deleteMany({});
    await prisma.empresaModulo.deleteMany({}); (await import("@/lib/modulos/servidor")).esquecerModulos();
    await prisma.atividadeOs.update({ where: { id: "a1" }, data: { status: "EM_ANDAMENTO" } });
    await prisma.qrcode.deleteMany({}); await prisma.equipamento.deleteMany({});
    const split = { tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca Fria", modelo: "MF-12" };
    await prisma.equipamento.createMany({ data: [
      { id: "velho", empresaId: "e1", unidadeId: "un1", nome: "Split Salão antigo", ativo: false, ...split }, { id: "novo", empresaId: "e1", unidadeId: "un1", nome: "Split Salão", ...split },
      { id: "recepcao", empresaId: "e1", unidadeId: "un1", nome: "Split Recepção", ...split }, { id: "filial", empresaId: "e1", unidadeId: "un2", nome: "Split Filial", ...split },
      { id: "alheio", empresaId: "e2", unidadeId: "un9", nome: "Split da outra", ...split },
    ] });
    await prisma.qrcode.createMany({ data: [
      { id: "q90", empresaId: "e1", codigo: "QR-90", tokenPublico: "tok-velho", equipamentoId: "velho" }, { id: "q10", empresaId: "e1", codigo: "QR-10", tokenPublico: "tok-novo", equipamentoId: "novo" },
    ] });
  });
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("passa para o ativo que já tinha etiqueta: a antiga fica livre, e o Histórico dos dois e da OS registram", async () => {
    expect(await enviar(troca())).toMatchObject({ ok: true, dados: { codigo: "QR-90", equipamentoId: "novo", jaEra: false } });
    expect([await dono("QR-90"), await dono("QR-10")]).toEqual(["novo", null]);
    const [de] = await cadastro("velho"), [para] = await cadastro("novo");
    expect(de).toMatchObject({ acao: "ATUALIZADO", usuarioNome: "Téo Técnico", alteracoes: [{ rotulo: "Etiqueta QR", de: "QR-90", para: "Passou para Split Salão" }] });
    expect(para.alteracoes).toEqual([{ campo: "etiquetaQr", rotulo: "Etiqueta QR", de: "QR-10", para: "QR-90 (era de Split Salão antigo, inativo)" }]);
    expect((await prisma.osHistorico.findMany({ where: { acao: "Etiqueta QR passada para outro equipamento" } })).map((h: any) => h.detalhes)[0]).toContain("no lugar da QR-10");
  });

  it("para o ativo sem etiqueta; a mesma gravação de novo (ou outra igual) não repete nada", async () => {
    const op = troca("recepcao", null);
    expect((await enviar(op)).ok).toBe(true);
    expect((await enviar(op)).ok).toBe(true);
    expect(await enviar(troca("recepcao", null))).toMatchObject({ ok: true, dados: { jaEra: true } });
    expect([await dono("QR-90"), await dono("QR-10")]).toEqual(["recepcao", "novo"]);
    expect([(await cadastro("velho")).length, (await cadastro("recepcao")).length]).toEqual([1, 1]);
  });

  it("envios ao mesmo tempo: uma troca só, um registro em cada equipamento", async () => {
    const rs = await Promise.all(Array.from({ length: 5 }, () => enviar(troca())));
    expect(rs.every((r) => r.ok)).toBe(true);
    expect([await dono("QR-90"), await dono("QR-10")]).toEqual(["novo", null]);
    expect([(await cadastro("velho")).length, (await cadastro("novo")).length]).toEqual([1, 1]);
  });

  it("duas pessoas para destinos diferentes: uma vale, a outra recebe o motivo", async () => {
    const rs = await Promise.all([enviar(troca()), enviar(troca("recepcao", null))]);
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    expect(rs.find((r) => !r.ok)).toMatchObject({ status: 409, erro: "A etiqueta mudou de equipamento. Escanear de novo." });
    expect((await prisma.equipamentoAlteracao.count({}))).toBe(2);
  });

  it("recusa sem mudar nada: outra etiqueta no destino, cadastro reativado, destino inativo, outro local e outra empresa", async () => {
    const recusas = async (op: any) => { const r = await enviar(op); expect(r.ok).toBe(false); expect([await dono("QR-90"), await dono("QR-10")]).toEqual(["velho", "novo"]); return r.erro; };
    expect(await recusas(troca("novo", null))).toBe("Split Salão já tem a etiqueta QR-10. Escanear de novo para confirmar a troca.");
    expect(await recusas(troca("filial", null))).toContain("outro local");
    expect(await recusas(troca("alheio", null))).toContain("não encontrado");
    await prisma.equipamento.update({ where: { id: "novo" }, data: { ativo: false } });
    expect(await recusas(troca())).toContain("está inativo");
    await prisma.equipamento.updateMany({ where: { id: { in: ["novo", "velho"] } }, data: { ativo: true } });
    expect(await recusas(troca())).toBe("O cadastro de Split Salão antigo está ativo. A etiqueta continua nele.");
    expect(await prisma.equipamentoAlteracao.count({})).toBe(0);
  });

  it("a permissão é a de vincular etiqueta; o módulo QR Codes desligado e a atividade concluída recusam", async () => {
    expect(await enviar(troca(), NAO_PODE)).toMatchObject({ ok: false, status: 403 });
    await prisma.atividadeOs.update({ where: { id: "a1" }, data: { status: "CONCLUIDA" } });
    expect((await enviar(troca())).ok).toBe(false);
    await prisma.atividadeOs.update({ where: { id: "a1" }, data: { status: "EM_ANDAMENTO" } });
    await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "qrcodes", ativo: false } });
    (await import("@/lib/modulos/servidor")).esquecerModulos();
    expect(await enviar(troca())).toMatchObject({ ok: false, status: 403 });
    expect(await enviar(aviso())).toMatchObject({ ok: false, status: 403 });
    expect(await dono("QR-90")).toBe("velho");
  });

  it("sem permissão, o aviso vai para as Pendências uma vez só, com ou sem OS; a troca feita depois fecha o aviso", async () => {
    const { contarAlteracoesPendentes } = await import("@/lib/equipamento/alteracoes-campo-server");
    const rs = await Promise.all([aviso(), aviso(), aviso("sem-os")].map((o) => enviar(o, NAO_PODE)));
    expect(rs.every((r) => r.ok)).toBe(true);
    expect(await avisos()).toHaveLength(1);
    expect((await avisos())[0]).toMatchObject({ equipamentoId: "velho", valorDepois: "QR-90", aplicada: false, situacao: "PENDENTE", porId: "uT" });
    expect(await contarAlteracoesPendentes("e1")).toBe(1);
    await enviar(troca());
    expect(await contarAlteracoesPendentes("e1")).toBe(0);
    // Já trocada: a leitura guardada sem sinal que chega depois não abre aviso
    expect(await enviar(aviso(), NAO_PODE)).toMatchObject({ ok: true, dados: { avisado: false } });
    expect(await contarAlteracoesPendentes("e1")).toBe(0);
  });

  it("o escritório reativa o cadastro ou desvincula a etiqueta: o aviso fecha sozinho", async () => {
    const { definirAtivoEquipamento } = await import("@/lib/acoes-massa/regras");
    const ctx = { empresaId: "e1", usuarioId: "uA", usuarioNome: "Ana", role: "ADMIN", permissoes: montarPermissoes({ equipamentos: ["visualizar", "editar"] }) } as any;
    await enviar(aviso(), NAO_PODE);
    await definirAtivoEquipamento("velho", true, ctx);
    expect((await avisos()).map((a: any) => a.situacao)).toEqual(["MANTIDA"]);
    await prisma.equipamento.update({ where: { id: "velho" }, data: { ativo: false } });
    await enviar(aviso(), NAO_PODE);
    sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "ADMIN", permissoes: montarPermissoes({ equipamentos: ["visualizar", "editar"], qrcodes: ["visualizar", "editar"] }) } };
    const { PATCH } = await import("@/app/api/qrcodes/[id]/route");
    const res = await PATCH(new NextRequest("http://localhost/api/x", { method: "PATCH", body: JSON.stringify({ equipamentoId: null }) }), { params: Promise.resolve({ id: "q90" }) });
    expect(res.status).toBe(200);
    expect((await avisos()).map((a: any) => a.situacao)).toEqual(["MANTIDA", "MANTIDA"]);
  });

  it("a OS que o app baixa leva a etiqueta do inativo do local, e só dele", async () => {
    await prisma.equipamento.create({ data: { id: "velho2", empresaId: "e1", unidadeId: "un2", nome: "Split Filial antigo", tipo: "AR_CONDICIONADO_SPLIT", marca: "M", modelo: "X", ativo: false } });
    await prisma.qrcode.create({ data: { empresaId: "e1", codigo: "QR-91", tokenPublico: "tok-velho2", equipamentoId: "velho2" } });
    sessao.atual = { user: { id: "uT", name: "Téo", email: "teo@x.com", empresaId: "e1", role: "TECNICO", permissoes: montarPermissoes({ equipamentos: ["visualizar"], ordens: ["visualizar"] }), tecnicoId: "t1" } };
    const { GET } = await import("@/app/api/tecnico/atividades/[atividadeId]/route");
    const res = await GET(new NextRequest("http://localhost/api/x"), { params: Promise.resolve({ atividadeId: "a1" }) } as any);
    const r = await res.json();
    expect(r.etiquetasInativas).toMatchObject([{ id: "velho", titulo: expect.stringContaining("Split Salão antigo"), qr: { codigo: "QR-90", tokenPublico: "tok-velho" } }]);
    expect(r.equipamentosUnidade.map((e: any) => e.id).sort()).toEqual(["novo", "recepcao"]);
  });
});
