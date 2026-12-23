/**
 * PUT /api/ordens/[id]/formularios/respostas (o Salvar da aba Formulários da OS) com o Prisma real num PostgreSQL real:
 *  - corrige o checklist e o formulário do equipamento, e fica no histórico da OS uma vez por Salvar;
 *  - a aba mostra quem respondeu (o técnico) e quem editou por último (o escritório);
 *  - a condicional que não se aplica não conta e não muda o número das outras;
 *  - atividade concluída, outra OS, outra empresa, sem permissão e chave da versão anterior: recusado, nada gravado;
 *  - a recusa no meio diz qual pergunta parou e guarda as anteriores.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/os-formularios-respostas-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, permissoesVazias, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_form_respostas_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (empresaId = "e1", permissoes: Permissoes = permissoesTotais(), id = "uA") => {
  sessao.atual = { user: { id, name: "Ana", email: "ana@ficticio.test", empresaId, role: "OPERADOR", permissoes } };
};

describe.skipIf(!URL_PG)("corrigir as respostas na aba Formulários da OS (PostgreSQL real)", () => {
  let prisma: any;
  let formulariosDaOs: typeof import("@/lib/os/formularios-server").formulariosDaOs;
  const CHK = "chk:a1:eq1"; const FEQ = "feq:a1:eq1:f1";

  const salvar = async (chave: string, respostas: unknown[], os = "o1") => {
    const { PUT } = await import("@/app/api/ordens/[id]/formularios/respostas/route");
    const r = await PUT(new NextRequest("http://localhost/x", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chave, respostas }) }), { params: Promise.resolve({ id: os }) });
    return { status: r.status, json: await r.json() };
  };
  const formulario = async (chave: string) => (await formulariosDaOs("e1", "o1")).find((f) => f.chave === chave)!;
  const historico = () => prisma.osHistorico.findMany({ where: { ordemServicoId: "o1", acao: "Formulário alterado" }, orderBy: { criadoEm: "asc" }, select: { detalhes: true, usuarioId: true } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ formulariosDaOs } = await import("@/lib/os/formularios-server"));
    await import("@/app/api/ordens/[id]/formularios/respostas/route");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Refrigeração Teste (fictícia)", cnpj: "45.723.174/0001-10", email: "e1@ficticio.test" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "e2@ficticio.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana do escritório", email: "uA@ficticio.test", senha: "x" },
      { id: "uT", empresaId: "e1", nome: "João", email: "uT@ficticio.test", senha: "x", role: "TECNICO" },
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Teste", cpf: "1", telefone: "1", email: "uT@ficticio.test" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Teste", cpfCnpj: "1" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" } });
    await prisma.tipoEquipamentoCustom.create({ data: { id: "te1", empresaId: "e1", nome: "Split (fictício)" } });
    await prisma.checklistTipoItem.createMany({ data: [
      { id: "i1", empresaId: "e1", tipoEquipamentoId: "te1", texto: "Filtro limpo", ordem: 0 },
      { id: "i2", empresaId: "e1", tipoEquipamentoId: "te1", texto: "Corrente de operação", tipoResposta: "MEDICAO", unidade: "A", ordem: 1 },
    ] });
    await prisma.equipamento.create({ data: { id: "eq1", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "te1", marca: "Marca", modelo: "Modelo" } });
    await prisma.tipoOs.create({ data: { id: "tos1", empresaId: "e1", nome: "Preventiva" } });
    await prisma.ordemServico.createMany({ data: ["o1", "o2"].map((id, i) => ({ id, empresaId: "e1", numero: `OS-${i + 1}`, clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "x" })) });
    await prisma.atividadeOs.create({ data: { id: "a1", empresaId: "e1", ordemServicoId: "o1", tecnicoId: "t1", titulo: "Preventiva", tipoOsId: "tos1", status: "EM_ANDAMENTO" } });
    await prisma.atividadeEquipamento.create({ data: { id: "v1", atividadeId: "a1", equipamentoId: "eq1" } });
    await prisma.formularioTemplate.create({ data: { id: "f1", empresaId: "e1", nome: "Vistoria (fictícia)" } });
    await prisma.formularioCampo.createMany({ data: [
      { id: "k1", formularioId: "f1", label: "Há vazamento?", tipo: "SIM_NAO", ordem: 0 },
      { id: "k2", formularioId: "f1", label: "Onde?", tipo: "TEXTO_CURTO", ordem: 1 },
      { id: "k3", formularioId: "f1", label: "Telefone do responsável", tipo: "TELEFONE", ordem: 2 },
    ] });
    await prisma.formularioCondicao.create({ data: { campoId: "k2", campoOrigemId: "k1", operador: "IGUAL", valor: "Sim" } });
    await prisma.formularioVinculo.create({ data: { empresaId: "e1", formularioId: "f1", alvo: "TIPO_EQUIPAMENTO", tipoOsId: "tos1", tipoEquipamentoId: "te1" } });
    // Há vínculo no modelo único: o checklist do tipo também é lido dele
    const { espelharChecklistDaEmpresa } = await import("@/lib/formularios/checklist-novo");
    await espelharChecklistDaEmpresa(prisma, "e1");
    logar();
    // O que o técnico respondeu no celular
    const { responderFormulario } = await import("@/lib/execucao/acoes");
    const ctx = {
      ok: true, empresaId: "e1", usuarioId: "uT", escopo: { restrito: true, tecnicoId: "t1" }, canal: "app",
      atividade: { id: "a1", titulo: "Preventiva", status: "EM_ANDAMENTO", tipoOsId: "tos1", tecnicoId: "t1", ordemServico: { id: "o1", clienteId: "c1", unidadeId: "un1" } },
      vinculo: { id: "v1", feito: false, equipamento: { id: "eq1", tipoEquipamentoId: "te1" } },
    };
    for (const [campoId, resposta] of [["k1", "Não"], ["k3", "(11) 98765-4321"]]) expect((await responderFormulario(ctx as any, { formularioId: "f1", campoId, resposta })).ok).toBe(true);
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  it("a condicional que não se aplica não conta: o formulário está concluído, e a 3 continua sendo a 3", async () => {
    const f = await formulario(FEQ);
    expect(f).toMatchObject({ situacao: "RESPONDIDO", editavel: true, motivoTravado: null, respondido: { nome: "João Teste" }, editado: null });
    expect(f.perguntas.map((p) => [p.numero, !!p.oculta])).toEqual([[1, false], [2, true], [3, false]]);
  });

  it("o escritório corrige o checklist: grava, conta no histórico uma vez e a aba mostra", async () => {
    const r = await salvar(CHK, [{ id: "i1", status: "ATENCAO", observacao: "Sujo" }, { id: "i2", valor: 22.4 }]);
    expect(r).toEqual({ status: 200, json: { salvas: 2 } });
    const f = await formulario(CHK);
    expect(f.situacao).toBe("RESPONDIDO");
    expect(f.perguntas.map((p) => p.resposta)).toEqual(["Atenção", "22,4 A"]);
    expect(f.perguntas[0].observacao).toBe("Sujo");
    expect(f.respondido?.nome).toBe("Ana do escritório");
    expect(await historico()).toEqual([{ usuarioId: "uA", detalhes: 'Formulário da atividade "Preventiva": 2 respostas alteradas' }]);
  });

  it("o escritório corrige o formulário: quem respondeu continua o técnico, a última edição é de quem corrigiu", async () => {
    // O técnico respondeu uma hora antes (até 1 minuto depois não é edição)
    const antes = new Date(Date.now() - 3_600_000);
    await prisma.respostaFormularioEquipamento.updateMany({ data: { respondidoEm: antes } });
    await prisma.formularioResposta.updateMany({ where: { campoId: { in: ["k1", "k3"] } }, data: { respondidoEm: antes, criadoEm: antes } });
    expect((await salvar(FEQ, [{ id: "k1", resposta: "Sim" }, { id: "k2", resposta: "Condensadora" }])).json).toEqual({ salvas: 2 });
    const f = await formulario(FEQ);
    expect(f.perguntas.map((p) => !!p.oculta)).toEqual([false, false, false]);
    expect(f.perguntas[1].resposta).toBe("Condensadora");
    expect(f.respondido?.nome).toBe("João Teste");
    expect(f.editado?.nome).toBe("Ana do escritório");
  });

  it("a recusa no meio: guarda as anteriores e diz qual pergunta parou", async () => {
    const r = await salvar(FEQ, [{ id: "k2", resposta: "Evaporadora" }, { id: "k3", resposta: "123" }]);
    expect(r.status).toBe(400);
    expect(r.json).toMatchObject({ pergunta: "k3", salvas: 1 });
    const f = await formulario(FEQ);
    expect(f.perguntas.map((p) => p.resposta).slice(1)).toEqual(["Evaporadora", "(11) 98765-4321"]);
  });

  it("recusado sem gravar: outra OS, outra empresa, sem editar, chave da versão anterior, pergunta de fora e corpo inválido", async () => {
    const antes = (await historico()).length;
    const certa = [{ id: "i1", status: "OK" }];
    expect((await salvar(CHK, certa, "o2")).status).toBe(404);
    logar("e2");
    expect((await salvar(CHK, certa)).status).toBe(404);
    logar("e1", { ...permissoesVazias(), ordens: { visualizar: true, concluir: true } } as unknown as Permissoes);
    expect((await salvar(CHK, certa)).status).toBe(403);
    logar();
    expect((await salvar("fat:a1:f1", [{ id: "k1", resposta: "Sim" }])).status).toBe(400);
    expect((await salvar(CHK, [{ id: "inexistente", status: "OK" }])).status).toBe(400);
    expect((await salvar(CHK, [])).status).toBe(400);
    expect((await salvar(CHK, [{ id: "i1", status: "TALVEZ" }])).status).toBe(400);
    expect((await formulario(CHK)).perguntas[0].resposta).toBe("Atenção");
    expect(await historico()).toHaveLength(antes);
  });

  it("o escritório corrige o que o técnico respondeu: o cartão guarda quem respondeu e mostra quem editou", async () => {
    await prisma.checklistResposta.deleteMany({ where: { atividadeId: "a1" } });
    const antes = new Date(Date.now() - 3_600_000);
    await prisma.checklistResposta.create({ data: { empresaId: "e1", atividadeId: "a1", equipamentoId: "eq1", itemId: "i1", textoItem: "Filtro limpo", status: "OK", respondidoPorId: "uT", respondidoEm: antes, criadoEm: antes } });
    for (const status of ["OK", "ATENCAO"]) expect((await salvar(CHK, [{ id: "i1", status }])).status).toBe(200);
    expect(await prisma.checklistResposta.findFirst({ where: { itemId: "i1" }, select: { primeiroPorId: true, respondidoPorId: true } })).toEqual({ primeiroPorId: "uT", respondidoPorId: "uA" });
    const f = await formulario(CHK);
    expect(f.respondido).toEqual({ nome: "João", em: antes.toISOString() });
    expect(f.editado?.nome).toBe("Ana do escritório");
  });

  it("o respondido que perdeu o vínculo continua na aba, com as respostas, e pode ser corrigido", async () => {
    const v = await prisma.formularioVinculo.findFirst({ where: { formularioId: "f1" } });
    await prisma.formularioVinculo.delete({ where: { id: v.id } });
    const f = await formulario(FEQ);
    expect(f).toMatchObject({ tipo: "Vistoria (fictícia)", editavel: true, respondido: { nome: "João Teste" } });
    expect(f.perguntas.map((p) => p.resposta)).toEqual(["Sim", "Evaporadora", "(11) 98765-4321"]);
    expect((await salvar(FEQ, [{ id: "k2", resposta: "Condensadora" }])).status).toBe(200);
    expect((await formulario(FEQ)).perguntas[1].resposta).toBe("Condensadora");
    await prisma.formularioVinculo.create({ data: v });
  });

  it("atividade concluída: a aba diz por que não edita, e o servidor recusa", async () => {
    await prisma.atividadeOs.update({ where: { id: "a1" }, data: { status: "CONCLUIDA" } });
    const f = await formulario(CHK);
    expect(f.editavel).toBe(false);
    expect(f.motivoTravado).toContain("Atividade concluída");
    expect((await salvar(CHK, [{ id: "i1", status: "OK" }])).status).toBe(409);
    expect((await formulario(CHK)).perguntas[0].resposta).toBe("Atenção");
  });
});
