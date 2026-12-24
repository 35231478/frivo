/**
 * Equipamento sem checklist e com formulário ligado (Prisma real num PostgreSQL real): na aba Formulários da OS, o
 * cartão do equipamento é o próprio formulário, com as fotos dele, e responde ali; o selo da aba conta o mesmo.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, permissoesVazias, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_form_equip_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (empresaId = "e1", permissoes: Permissoes = permissoesTotais(), id = "uA") => {
  sessao.atual = { user: { id, name: "Ana", email: "ana@ficticio.test", empresaId, role: "OPERADOR", permissoes } };
};

describe.skipIf(!URL_PG)("equipamento sem checklist: o cartão é o formulário (PostgreSQL real)", () => {
  let prisma: any;
  let formulariosDaOs: typeof import("@/lib/os/formularios-server").formulariosDaOs;
  let contarFormulariosDaOs: typeof import("@/lib/os/formularios-server").contarFormulariosDaOs;
  const FEQ = "feq:a1:eq1:f1";

  const salvar = async (chave: string, respostas: unknown[], os = "o1") => {
    const { PUT } = await import("@/app/api/ordens/[id]/formularios/respostas/route");
    const r = await PUT(new NextRequest("http://localhost/x", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chave, respostas }) }), { params: Promise.resolve({ id: os }) });
    return { status: r.status, json: await r.json() };
  };
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ formulariosDaOs, contarFormulariosDaOs } = await import("@/lib/os/formularios-server"));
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
    await prisma.tipoOs.create({ data: { id: "tos1", empresaId: "e1", nome: "Preventiva", checklistGeral: false } });
    await prisma.ordemServico.createMany({ data: ["o1", "o2"].map((id, i) => ({ id, empresaId: "e1", numero: `OS-${i + 1}`, clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "x" })) });
    await prisma.atividadeOs.create({ data: { id: "a1", empresaId: "e1", ordemServicoId: "o1", tecnicoId: "t1", titulo: "Preventiva", tipoOsId: "tos1", status: "EM_ANDAMENTO" } });
    await prisma.atividadeEquipamento.create({ data: { id: "v1", atividadeId: "a1", equipamentoId: "eq1" } });
    await prisma.formularioTemplate.create({ data: { id: "f1", empresaId: "e1", nome: "Vistoria (fictícia)" } });
    await prisma.formularioCampo.createMany({ data: [
      { id: "k1", formularioId: "f1", label: "Há vazamento?", tipo: "SIM_NAO", ordem: 0 },
      { id: "k2", formularioId: "f1", label: "Onde?", tipo: "TEXTO_CURTO", ordem: 1 },
      { id: "k3", formularioId: "f1", label: "Telefone do responsável", tipo: "TELEFONE", ordem: 2 },
    ] });
    await prisma.formularioVinculo.create({ data: { empresaId: "e1", formularioId: "f1", alvo: "TIPO_EQUIPAMENTO", tipoOsId: "tos1", tipoEquipamentoId: "te1" } });
    logar();
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  const cartoes = async () => { const l = await formulariosDaOs("e1", "o1"); expect(await contarFormulariosDaOs("e1", "o1")).toBe(l.length); return l; };

  it("sem resposta ainda: um cartão só, o do formulário, com as perguntas, as fotos do equipamento e editável", async () => {
    const [f, ...resto] = await cartoes();
    expect(resto).toEqual([]);
    expect(f).toMatchObject({ chave: FEQ, origem: "formulario_equipamento", tipo: "Vistoria (fictícia)", situacao: "NAO_RESPONDIDO", editavel: true, fotosGerais: [], respondido: null });
    expect(f.perguntas.map((p) => p.texto)).toEqual(["Há vazamento?", "Onde?", "Telefone do responsável"]);
  });

  it("responde ali: grava, o equipamento fica atendido e continua um cartão só", async () => {
    expect(await salvar(FEQ, [{ id: "k1", resposta: "Sim" }])).toEqual({ status: 200, json: { salvas: 1 } });
    const l = await cartoes();
    expect(l.map((f) => [f.chave, f.situacao])).toEqual([[FEQ, "EM_ANDAMENTO"]]);
    expect(await prisma.atividadeEquipamento.findUnique({ where: { id: "v1" }, select: { feito: true } })).toEqual({ feito: true });
  });

  it("formulário interno: o cartão sem resposta já nasce Interno", async () => {
    await prisma.formularioTemplate.update({ where: { id: "f1" }, data: { visibilidade: "INTERNO" } });
    await prisma.respostaFormularioEquipamento.deleteMany({}); await prisma.formularioPreenchimento.deleteMany({});
    expect((await cartoes())[0]).toMatchObject({ chave: FEQ, interno: true, privado: true, situacao: "NAO_RESPONDIDO" });
    await prisma.formularioTemplate.update({ where: { id: "f1" }, data: { visibilidade: "PUBLICO" } });
  });

  it("respondido e sem o vínculo: continua um cartão só, sem o vazio", async () => {
    expect((await salvar(FEQ, [{ id: "k1", resposta: "Não" }])).status).toBe(200);
    const v = await prisma.formularioVinculo.findFirst({ where: { formularioId: "f1" } });
    await prisma.formularioVinculo.delete({ where: { id: v.id } });
    expect((await cartoes()).map((f) => [f.chave, f.fotosGerais])).toEqual([[FEQ, []]]);
    await prisma.formularioVinculo.create({ data: v });
  });

  it("com checklist do tipo: o checklist primeiro e o formulário respondido depois", async () => {
    await prisma.tipoOs.update({ where: { id: "tos1" }, data: { checklistGeral: true } });
    await prisma.atividadeChecklistModelo.deleteMany({});
    const { espelharChecklistDaEmpresa } = await import("@/lib/formularios/checklist-novo");
    await espelharChecklistDaEmpresa(prisma, "e1");
    const l = await cartoes();
    expect(l.map((f) => f.chave)).toEqual(["chk:a1:eq1", FEQ]);
    expect(l[1].fotosGerais).toBeUndefined();
  });
});
