/**
 * Local em dobro com as rotas de verdade: a planilha de locais ocupa o "Principal" de mesmo endereço, e os que já estão em
 * dobro se juntam pela prévia, sem apagar nada e sem mexer em quem tem registro. Dados fictícios.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/locais-em-dobro-pg --maxWorkers=1
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { gerarXlsx } from "@/lib/folha/planilha";
import { URL_PG } from "../util/modulos-pg";
import { bancoComDuasEmpresas, daEmpresa, entrar, pedir } from "../util/varredura-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });
const banco = bancoComDuasEmpresas("teste_locais_em_dobro");
const DOC = "11.222.333/0001-81";
const END = { logradouro: "Rua das Acácias", numero: "140", bairro: "Centro", cidade: "Cidade Fictícia", estado: "MG", cep: "30140-000" };

describe.skipIf(!URL_PG)("local em dobro (PostgreSQL real)", () => {
  const empresaId = daEmpresa("a", "Empresa");
  let clienteId = "", principalId = "";
  const p = () => banco.prisma;
  const locais = () => p().unidade.findMany({ where: { empresaId, clienteId }, orderBy: { criadoEm: "asc" } });
  const planilha = async (entidade: string, linhas: (string | number)[][], etapa: "previa" | "confirmar") => {
    const form = new FormData();
    form.append("arquivo", new File([new Uint8Array(gerarXlsx([{ nome: "Plan1", linhas }]))], `${entidade}.xlsx`));
    form.append("etapa", etapa);
    return pedir("importacao/[entidade]", "POST", { params: { entidade }, form });
  };
  const TITULOS = ["cnpj_cpf", "nome", "cep", "endereco", "numero", "cidade", "observacoes"];
  const matriz = [DOC, "Matriz", "30140-000", "RUA DAS ACACIAS", "140", "Cidade Fictícia", "Portão 2"];
  const outro = (nome: string, extra = {}) => p().unidade.create({ data: { empresaId, clienteId, nome, ...END, ...extra } });

  beforeAll(() => banco.subir(), 180_000);
  afterAll(() => banco.descer());
  beforeEach(async () => {
    entrar(sessao, "a", "administrador");
    const antes = (await p().cliente.findMany({ where: { empresaId, cpfCnpj: DOC }, select: { id: true } })).map((c: any) => c.id);
    await p().equipamento.deleteMany({ where: { unidade: { clienteId: { in: antes } } } });
    await p().unidade.deleteMany({ where: { clienteId: { in: antes } } });
    await p().cliente.deleteMany({ where: { id: { in: antes } } });
    clienteId = (await p().cliente.create({ data: { empresaId, nome: "Clínica Fictícia Ltda", cpfCnpj: DOC } })).id;
    principalId = (await p().unidade.create({ data: { empresaId, clienteId, nome: "Principal", principal: true, ...END, telefone: "(31) 3000-0000" } })).id;
  });

  it("a planilha de locais: a Matriz ocupa o Principal, já avisado na prévia; a filial entra como novo", async () => {
    const linhas = [TITULOS, matriz, [DOC, "Filial Norte", "30140-000", "Rua das Acácias", "900", "Cidade Fictícia", ""], [DOC, "Matriz 2", "30140-000", "Rua das Acácias", "140", "Cidade Fictícia", ""]];
    const previa = await planilha("unidades", linhas, "previa");
    expect(previa.json.analise.resumo).toMatchObject({ criar: 2, atualizar: 1, erros: 0 });
    expect(previa.json.analise.linhas[0].muda).toContain("Mesmo endereço do Principal");
    expect(await locais()).toHaveLength(1);
    expect((await planilha("unidades", linhas, "confirmar")).json).toMatchObject({ ok: true, criados: 2, atualizados: 1 });
    const ls = await locais();
    expect(ls.map((u: any) => u.nome).sort()).toEqual(["Filial Norte", "Matriz", "Matriz 2"]);
    expect(ls.find((u: any) => u.id === principalId)).toMatchObject({ nome: "Matriz", principal: true, observacoes: "Portão 2", telefone: "(31) 3000-0000" });
    // De novo, o mesmo arquivo: já está igual (#1951), nada é gravado
    expect((await planilha("unidades", linhas, "previa")).json.analise.resumo).toMatchObject({ criar: 0, atualizar: 0, erros: 0 });
    // O equipamento da planilha acha o local pelo nome novo e também por "Principal"
    const eq = await planilha("equipamentos", [["cnpj_cpf", "unidade", "tipo", "marca", "modelo", "numero_serie"], [DOC, "Matriz", "Split", "Marca Fictícia", "MF-1", "FIC-1"], [DOC, "Principal", "Split", "Marca Fictícia", "MF-1", "FIC-2"]], "confirmar");
    expect(eq.json, eq.texto).toMatchObject({ ok: true, criados: 2 });
    expect(await p().equipamento.count({ where: { unidadeId: principalId } })).toBe(2);
  });

  it("outro endereço, Principal com nome próprio ou já citado na planilha: nada é ocupado", async () => {
    expect((await planilha("unidades", [TITULOS, [DOC, "Anexo", "30140-111", "Rua dos Ipês", "9", "Cidade Fictícia", ""]], "previa")).json.analise.resumo).toMatchObject({ criar: 1, atualizar: 0 });
    expect((await planilha("unidades", [TITULOS, [DOC, "Principal", "30140-000", "Rua das Acácias", "140", "Cidade Fictícia", "Novo aviso"], matriz], "previa")).json.analise.resumo).toMatchObject({ criar: 1, atualizar: 1 });
    await p().unidade.update({ where: { id: principalId }, data: { nome: "Sede" } });
    expect((await planilha("unidades", [TITULOS, matriz], "previa")).json.analise.resumo).toMatchObject({ criar: 1, atualizar: 0 });
  });

  it("junta: fica o que tem equipamento, com o que faltava; o outro fica inativo, com histórico; e a lista zera", async () => {
    const m = await outro("Matriz");
    await p().equipamento.create({ data: { empresaId, unidadeId: m.id, tipo: "OUTRO", marca: "Marca Fictícia", modelo: "MF-1" } });
    const { json } = await pedir("unidades/em-dobro", "GET");
    expect(json.pares.find((x: any) => x.clienteId === clienteId)).toMatchObject({ id: m.id, fica: "Matriz", ficaId: m.id, principal: { usos: [] }, outro: { usos: ["1 equipamento"] } });
    expect((await pedir("unidades/em-dobro", "POST", { corpo: { ids: [m.id] } })).json).toEqual({ juntados: 1, naoJuntados: 0 });
    const ls = await locais();
    expect(ls.find((u: any) => u.id === m.id)).toMatchObject({ ativo: true, principal: true, telefone: "(31) 3000-0000" });
    expect(ls.find((u: any) => u.id === principalId)).toMatchObject({ ativo: false, principal: false, nome: "Principal" });
    expect(await p().unidadeAlteracao.count({ where: { unidadeId: { in: [m.id, principalId] } } })).toBe(2);
    expect((await pedir("unidades/em-dobro", "GET")).json.pares.filter((x: any) => x.clienteId === clienteId)).toEqual([]);
    expect((await pedir("unidades/em-dobro", "POST", { corpo: { ids: [m.id] } })).json).toEqual({ juntados: 0, naoJuntados: 1 });
  });

  it("o Principal em uso fica, com o nome escolhido; os dois em uso ficam como estão, mesmo pedindo", async () => {
    const m = await outro("Matriz", { observacoes: "Portão 2" });
    const equip = (unidadeId: string) => p().equipamento.create({ data: { empresaId, unidadeId, tipo: "OUTRO", marca: "Marca Fictícia", modelo: "MF-1" } });
    await equip(principalId);
    const extra = await equip(m.id);
    expect((await pedir("unidades/em-dobro", "GET")).json.pares.find((x: any) => x.id === m.id)).toMatchObject({ fica: null, ficaId: null });
    expect((await pedir("unidades/em-dobro", "POST", { corpo: { ids: [m.id] } })).json).toEqual({ juntados: 0, naoJuntados: 1 });
    expect((await locais()).every((u: any) => u.ativo)).toBe(true);
    await p().equipamento.delete({ where: { id: extra.id } });
    expect((await pedir("unidades/em-dobro", "POST", { corpo: { ids: [m.id] } })).json).toEqual({ juntados: 1, naoJuntados: 0 });
    expect((await locais()).find((u: any) => u.id === principalId)).toMatchObject({ ativo: true, principal: true, nome: "Matriz", observacoes: "Portão 2" });
    expect((await locais()).find((u: any) => u.id === m.id)).toMatchObject({ ativo: false });
  });

  it("outra empresa e quem não edita cliente não veem nem juntam", async () => {
    const m = await outro("Matriz");
    entrar(sessao, "b", "administrador");
    expect((await pedir("unidades/em-dobro", "GET")).json.pares.some((x: any) => x.id === m.id)).toBe(false);
    expect((await pedir("unidades/em-dobro", "POST", { corpo: { ids: [m.id] } })).json).toEqual({ juntados: 0, naoJuntados: 1 });
    entrar(sessao, "a", "soVe");
    expect((await pedir("unidades/em-dobro", "GET")).status).toBe(403);
    expect((await pedir("unidades/em-dobro", "POST", { corpo: { ids: [m.id] } })).status).toBe(403);
    entrar(sessao, "a", "administrador");
    expect((await pedir("unidades/em-dobro", "POST", { corpo: { ids: [] } })).status).toBe(400);
    expect((await locais()).every((u: any) => u.ativo)).toBe(true);
  });
});
