/**
 * Inativar o local com os equipamentos e o plano em rascunho, com as rotas de verdade: a prévia, o Histórico em cada um, o
 * Desfazer e o que continua recusado (OS aberta, ART vigente, plano publicado). Nada é apagado. Dados fictícios.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/inativar-conjunto-pg --maxWorkers=1
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { URL_PG } from "../util/modulos-pg";
import { bancoComDuasEmpresas, daEmpresa, entrar, pedir } from "../util/varredura-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });
const banco = bancoComDuasEmpresas("teste_inativar_conjunto");
const DIA = (n: number) => new Date(new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10));

describe.skipIf(!URL_PG)("inativar o local com os equipamentos (PostgreSQL real)", () => {
  const empresaId = daEmpresa("a", "Empresa");
  const p = () => banco.prisma;
  let clienteId = "", local = "", outro = "", eqs: string[] = [], rascunho = "", n = 0;
  const equip = async (unidadeId: string, nome: string, extra = {}) => (await p().equipamento.create({ data: { empresaId, unidadeId, tipo: "OUTRO", marca: "Marca Fictícia", modelo: "MF-1", nome, ...extra } })).id as string;
  const plano = async (nome: string, ids: string[], extra = {}) => (await p().pmoc.create({ data: { empresaId, clienteId, unidadeId: local, nome, dataInicio: DIA(-30), dataExpiracao: DIA(300), equipamentos: { create: ids.map((equipamentoId) => ({ equipamentoId })) }, ...extra } })).id as string;
  const impacto = async () => (await pedir("unidades/[id]/impacto", "GET", { params: { id: local } })).json;
  const inativar = (corpo: unknown = { equipamentos: eqs, planos: [rascunho] }) => pedir("unidades/[id]/conjunto", "POST", { params: { id: local }, corpo });
  const desfazer = () => pedir("unidades/[id]/conjunto/desfazer", "POST", { params: { id: local } });
  const ativos = async () => [
    (await p().unidade.findUnique({ where: { id: local } })).ativo, await p().equipamento.count({ where: { id: { in: eqs }, ativo: true } }), (await p().pmoc.findUnique({ where: { id: rascunho } })).ativo,
  ];
  /** Recusa com o motivo, na prévia e no pedido, sem gravar nada */
  const recusa = async (motivo: string) => {
    const { conjunto } = await impacto();
    expect(conjunto.motivos).toEqual([motivo]);
    const r = await inativar();
    expect([r.status, r.json.erro]).toEqual([409, motivo]);
    expect(await ativos()).toEqual([true, 2, true]);
    expect(await p().unidadeAlteracao.count({ where: { unidadeId: local } })).toBe(0);
  };

  beforeAll(() => banco.subir(), 180_000);
  afterAll(() => banco.descer());
  beforeEach(async () => {
    entrar(sessao, "a", "administrador");
    n++;
    clienteId = (await p().cliente.create({ data: { empresaId, nome: `Clínica Fictícia ${n}` } })).id;
    await p().unidade.create({ data: { empresaId, clienteId, nome: "Matriz", principal: true } });
    local = (await p().unidade.create({ data: { empresaId, clienteId, nome: "Filial em dobro" } })).id;
    outro = (await p().unidade.create({ data: { empresaId, clienteId, nome: "Anexo" } })).id;
    eqs = [await equip(local, "Split da recepção"), await equip(local, "Split da sala 2")];
    rascunho = await plano(`PMOC rascunho ${n}`, eqs);
  });

  it("a prévia lista o que sai; inativa tudo com Histórico em cada um; o Desfazer reativa só o que saiu junto", async () => {
    const antigo = await equip(local, "Split antigo", { ativo: false });
    const { conjunto, avisos } = await impacto();
    // O plano sai junto: não cabe avisar que continua valendo
    expect(avisos).toEqual([]);
    expect(conjunto).toEqual({ equipamentos: [{ id: eqs[0], nome: expect.stringContaining("Split da recepção") }, { id: eqs[1], nome: expect.stringContaining("Split da sala 2") }], planos: [{ id: rascunho, nome: `PMOC rascunho ${n}` }], motivos: [] });
    const total = await p().equipamento.count();
    expect((await inativar()).json).toEqual({ ok: true, equipamentos: 2, planos: 1 });
    expect(await ativos()).toEqual([false, 0, false]);
    expect(await p().equipamento.count()).toBe(total);
    expect(await p().pmocEquipamento.count({ where: { pmocId: rascunho } })).toBe(2);
    const doLocal = async () => (await pedir("unidades/[id]/alteracoes", "GET", { params: { id: local } })).json.registros;
    expect((await doLocal())[0]).toMatchObject({ acao: "ARQUIVADO", alteracoes: [{ campo: "ativo", de: "Ativo", para: "Inativo" }, { rotulo: "Equipamentos", de: "2 ativos", para: "2 inativos" }, { rotulo: "Planos em rascunho", de: "1 ativo", para: "1 inativo" }] });
    const doEquipamento = (id: string) => p().equipamentoAlteracao.findMany({ where: { equipamentoId: id }, orderBy: { criadoEm: "asc" } });
    for (const id of eqs) expect((await doEquipamento(id)).map((h: any) => [h.acao, h.alteracoes])).toEqual([["INATIVADO", [{ campo: "ativo", rotulo: "Situação", de: "Ativo", para: "Inativo" }]]]);
    expect(await p().pmocHistorico.findMany({ where: { pmocId: rascunho }, select: { acao: true, detalhes: true } })).toEqual([{ acao: "Plano inativado", detalhes: "Inativado com o local Filial em dobro." }]);

    const { carregarLocal } = await import("@/lib/localizacoes/ficha-server");
    const ficha = () => carregarLocal(empresaId, local, { equipamentos: true, contratos: true, pmoc: true, projetos: true });
    expect((await ficha())!.inativadoCom).toBe("2 equipamentos e 1 plano em rascunho");
    expect((await desfazer()).json).toEqual({ ok: true, equipamentos: 2, planos: 1 });
    expect(await ativos()).toEqual([true, 2, true]);
    expect((await p().equipamento.findUnique({ where: { id: antigo } })).ativo).toBe(false);
    expect((await doLocal())[0]).toMatchObject({ acao: "DESARQUIVADO" });
    for (const id of eqs) expect((await doEquipamento(id)).map((h: any) => h.acao)).toEqual(["INATIVADO", "REATIVADO"]);
    expect(await p().pmocHistorico.count({ where: { pmocId: rascunho } })).toBe(2);
    expect((await ficha())!.inativadoCom).toBeNull();
    // Desfazer de novo: nada a desfazer
    expect((await desfazer()).status).toBe(409);
  });

  it("o equipamento levado a outro local depois não volta no Desfazer; o local reativado sozinho não tem o que desfazer", async () => {
    await inativar();
    await p().equipamento.update({ where: { id: eqs[1] }, data: { unidadeId: outro } });
    expect((await desfazer()).json).toEqual({ ok: true, equipamentos: 1, planos: 1 });
    expect((await p().equipamento.findUnique({ where: { id: eqs[1] } })).ativo).toBe(false);
    await inativar({ equipamentos: [eqs[0]], planos: [rascunho] });
    await pedir("unidades/[id]", "PATCH", { params: { id: local }, corpo: { ativo: true } });
    expect((await desfazer()).status).toBe(409);
  });

  it("a etiqueta lida com o cadastro inativo deixa o aviso nas Pendências; o Desfazer do local fecha o aviso", async () => {
    const { avisarEtiquetaInativa } = await import("@/lib/equipamento/etiqueta-inativo-server");
    await p().qrcode.create({ data: { empresaId, codigo: `QR-FIC-${n}`, tokenPublico: `tok-fic-${n}`, equipamentoId: eqs[0] } });
    await inativar();
    const usuarioId = sessao.atual.user.id;
    expect(await avisarEtiquetaInativa({ empresaId, usuarioId, valor: `tok-fic-${n}`, ordemServicoId: null })).toMatchObject({ ok: true, dados: { avisado: true } });
    const aviso = () => p().equipamentoAlteracaoCampo.findMany({ where: { equipamentoId: eqs[0] }, select: { situacao: true, decididoPorId: true } });
    expect(await aviso()).toEqual([{ situacao: "PENDENTE", decididoPorId: null }]);
    expect((await desfazer()).status).toBe(200);
    expect(await aviso()).toEqual([{ situacao: "MANTIDA", decididoPorId: usuarioId }]);
  });

  it("OS em aberto do local, ou de um equipamento dele: recusado; concluída ou cancelada, pode", async () => {
    const os = await p().ordemServico.create({ data: { empresaId, clienteId, unidadeId: local, numero: `OSF-${n}`, criadoPorId: daEmpresa("a", "Usuario"), descricao: "Fictícia" } });
    const motivo = `Tem 1 OS em aberto (OSF-${n}): conclua ou cancele antes.`;
    await recusa(motivo);
    await p().ordemServico.update({ where: { id: os.id }, data: { unidadeId: outro, equipamentoId: eqs[0] } });
    await recusa(motivo);
    await p().ordemServico.update({ where: { id: os.id }, data: { status: "CANCELADA" } });
    expect((await inativar()).status).toBe(200);
  });

  it("ART vigente do local, do contrato dele ou do plano: recusado; vencida ou encerrada, pode", async () => {
    const motivo = `Tem 1 ART vigente (FIC${n}): encerre a ART antes.`;
    const art = await p().art.create({ data: { empresaId, clienteId, numero: `FIC${n}`, termino: DIA(60), itens: { create: { empresaId, unidadeId: local } } }, include: { itens: true } });
    await recusa(motivo);
    const ct = await p().contrato.create({ data: { empresaId, clienteId, numero: `CTF-${n}`, tipo: "MANUTENCAO_PREVENTIVA", dataInicio: DIA(-30), unidades: { create: [{ unidadeId: local }] } } });
    await p().artItem.update({ where: { id: art.itens[0].id }, data: { unidadeId: null, contratoId: ct.id } });
    await recusa(motivo);
    // O item que diz outro local não prende este
    await p().artItem.update({ where: { id: art.itens[0].id }, data: { unidadeId: outro } });
    expect((await impacto()).conjunto.motivos).toEqual([]);
    await p().pmoc.update({ where: { id: rascunho }, data: { artId: art.id } });
    await recusa(motivo);
    await p().art.update({ where: { id: art.id }, data: { termino: DIA(-2) } });
    expect((await impacto()).conjunto.motivos).toEqual([]);
    await p().art.update({ where: { id: art.id }, data: { termino: null } });
    await recusa(motivo);
    await p().art.update({ where: { id: art.id }, data: { encerradaEm: new Date() } });
    expect((await inativar()).status).toBe(200);
  });

  it("plano publicado do local ou com um equipamento dele: recusado; rascunho com equipamento de outro local também", async () => {
    const pub = await plano("PMOC publicado", eqs, { status: "PUBLICADO" });
    await recusa("Tem 1 plano publicado (PMOC publicado): inative o plano antes.");
    await p().pmoc.update({ where: { id: pub }, data: { unidadeId: outro } });
    await recusa("Tem 1 plano publicado (PMOC publicado): inative o plano antes.");
    await p().pmoc.update({ where: { id: pub }, data: { ativo: false } });
    const deFora = await equip(outro, "Split do anexo");
    await p().pmocEquipamento.create({ data: { pmocId: rascunho, equipamentoId: deFora } });
    await recusa(`O plano em rascunho PMOC rascunho ${n} tem equipamentos de outros locais: retire o local do plano antes.`);
  });

  it("mudou desde a prévia, principal, outra empresa e sem permissão: nada muda", async () => {
    expect((await inativar({ equipamentos: [eqs[0]], planos: [rascunho] })).status).toBe(409);
    expect((await inativar({ equipamentos: "x" })).status).toBe(400);
    entrar(sessao, "a", "administrador");
    await p().unidade.update({ where: { id: local }, data: { principal: true } });
    expect((await impacto()).conjunto).toBeUndefined();
    expect((await inativar()).status).toBe(409);
    await p().unidade.update({ where: { id: local }, data: { principal: false } });
    entrar(sessao, "b", "administrador");
    expect((await inativar()).status).toBe(404);
    entrar(sessao, "a", "soVe");
    expect([(await inativar()).status, (await desfazer()).status]).toEqual([403, 403]);
    // Edita o cliente, mas não inativa equipamento: a prévia diz, e o pedido é recusado
    entrar(sessao, "a", "soVe", { clientes: { editar: true } });
    expect((await impacto()).conjunto.motivos).toEqual(["Sem permissão para inativar equipamentos. Fale com o administrador.", "Sem permissão para inativar planos. Fale com o administrador."]);
    expect((await inativar()).status).toBe(403);
    // O Inativar comum continua recusado com equipamento ativo
    expect((await pedir("unidades/[id]", "DELETE", { params: { id: local } })).status).toBe(409);
    expect(await ativos()).toEqual([true, 2, true]);
  });
});
