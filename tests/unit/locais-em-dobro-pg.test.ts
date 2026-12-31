/**
 * Local em dobro com as rotas de verdade: a planilha de locais ocupa o "Principal" de mesmo endereço, e os que já estão em
 * dobro se juntam pela prévia, sem apagar nada e sem mexer em quem tem registro. Dados fictícios.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/locais-em-dobro-pg --maxWorkers=1
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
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
    await p().contrato.deleteMany({ where: { clienteId: { in: antes } } });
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

  const contrato = (numero: string, unidadeIds: string[]) => p().contrato.create({ data: { empresaId, clienteId, numero, tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2026-01-01"), unidades: { create: unidadeIds.map((unidadeId) => ({ unidadeId })) } } });
  const parDo = async () => (await pedir("unidades/em-dobro", "GET")).json.pares.find((x: any) => x.clienteId === clienteId);

  it("o Principal que só tem contrato: a prévia diz que o contrato passa, e ele passa para o local que fica, com histórico", async () => {
    const m = await outro("Matriz");
    await p().equipamento.create({ data: { empresaId, unidadeId: m.id, tipo: "OUTRO", marca: "Marca Fictícia", modelo: "MF-1" } });
    const so = await contrato("CT-FIC-1", [principalId]), dois = await contrato("CT-FIC-2", [principalId, m.id]);
    await p().contratoRecorrenciaLocal.create({ data: { empresaId, contratoId: so.id, unidadeId: principalId } });
    expect(await parDo()).toMatchObject({ fica: "Matriz", ficaId: m.id, contratos: ["CT-FIC-1", "CT-FIC-2"] });
    expect(await p().contratoUnidade.count({ where: { unidadeId: principalId } })).toBe(2);
    expect((await pedir("unidades/em-dobro", "POST", { corpo: { ids: [m.id] } })).json).toEqual({ juntados: 1, naoJuntados: 0 });
    expect(await p().contratoUnidade.count({ where: { unidadeId: principalId } })).toBe(0);
    for (const c of [so, dois]) expect((await p().contratoUnidade.findMany({ where: { contratoId: c.id } })).map((x: any) => x.unidadeId)).toEqual([m.id]);
    expect(await p().contratoRecorrenciaLocal.count({ where: { contratoId: so.id, unidadeId: m.id } })).toBe(1);
    // Contrato por contrato: a ordem do texto muda com o idioma do banco
    const motivos = async (contratoId: string) => (await p().contratoHistoricoStatus.findMany({ where: { contratoId } })).map((h: any) => h.motivo);
    expect(await motivos(so.id)).toEqual(["Locais: saiu Principal; entrou Matriz (locais em dobro juntados)"]);
    expect(await motivos(dois.id)).toEqual(["Locais: saiu Principal (locais em dobro juntados)"]);
    expect((await locais()).find((u: any) => u.id === principalId)).toMatchObject({ ativo: false, principal: false });
    expect((await locais()).find((u: any) => u.id === m.id)).toMatchObject({ ativo: true, principal: true });
  });

  it.each([1, 2, 3, 4, 5, 6])("Juntar locais e Incluir os locais ao mesmo tempo: nenhum falha, e o contrato fica só com o local que ficou (%i)", async () => {
    const m = await outro("Matriz");
    await p().equipamento.create({ data: { empresaId, unidadeId: m.id, tipo: "OUTRO", marca: "Marca Fictícia", modelo: "MF-1" } });
    const c = await contrato("CT-FIC-9", [principalId]);
    await p().contrato.update({ where: { id: c.id }, data: { status: "ATIVO" } });
    const pl = await p().pmoc.create({ data: { empresaId, clienteId, unidadeId: m.id, contratoId: c.id, nome: "PMOC da Matriz", status: "PUBLICADO", dataInicio: new Date("2026-01-01"), dataExpiracao: new Date("2998-12-31") } });
    const { locaisFora } = await import("@/lib/contratos/locais-fora-server");
    expect((await locaisFora(empresaId, { clienteId })).flatMap((x) => x.locais.map((l) => l.nome))).toEqual(["Matriz"]);
    const rs = await Promise.all([
      pedir("unidades/em-dobro", "POST", { corpo: { ids: [m.id] } }), pedir("contratos/[id]/locais", "POST", { params: { id: c.id }, corpo: { unidadeIds: [m.id] } }),
    ]);
    expect(rs.map((r) => r.status), rs.map((r) => r.texto).join(" | ")).toEqual([200, 200]);
    expect(rs[0].json).toEqual({ juntados: 1, naoJuntados: 0 });
    expect((await p().contratoUnidade.findMany({ where: { contratoId: c.id } })).map((x: any) => x.unidadeId)).toEqual([m.id]);
    // O local que o contrato passou a cobrir sai de Pendências
    expect(await locaisFora(empresaId, { clienteId })).toEqual([]);
    await p().pmoc.delete({ where: { id: pl.id } });
  });

  describe("duas empresas com contrato no mesmo local: só o da empresa da sessão passa", () => {
    const daB = daEmpresa("b", "Empresa");
    let matriz = "", clienteB = "", nossos: string[] = [], deles: string[] = [];
    const ligacoes = async (ids: string[]) => (await p().contratoUnidade.findMany({ where: { contratoId: { in: ids } }, orderBy: { id: "asc" }, select: { id: true, contratoId: true, unidadeId: true } }));
    const historicos = (ids: string[]) => p().contratoHistoricoStatus.count({ where: { contratoId: { in: ids } } });
    beforeEach(async () => {
      matriz = (await outro("Matriz")).id;
      await p().equipamento.create({ data: { empresaId, unidadeId: matriz, tipo: "OUTRO", marca: "Marca Fictícia", modelo: "MF-1" } });
      clienteB = (await p().cliente.create({ data: { empresaId: daB, nome: "Cliente Fictício da B" } })).id;
      const criar = (empresa: string, cliente: string, numero: string, unidadeIds: string[]) => p().contrato.create({ data: { empresaId: empresa, clienteId: cliente, numero, tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2026-01-01"), unidades: { create: unidadeIds.map((unidadeId) => ({ unidadeId })) }, recorrenciasLocais: { create: { empresaId: empresa, unidadeId: principalId } } } });
      const par = async (empresa: string, cliente: string, prefixo: string) => [(await criar(empresa, cliente, `${prefixo}-1`, [principalId])).id, (await criar(empresa, cliente, `${prefixo}-2`, [principalId, matriz])).id];
      nossos = await par(empresaId, clienteId, "CT-NOSSO"); deles = await par(daB, clienteB, "CT-DELES");
    });
    afterEach(async () => { await p().contrato.deleteMany({ where: { clienteId: clienteB } }); await p().cliente.deleteMany({ where: { id: clienteB } }); });
    const confere = async (antes: unknown) => {
      expect(await ligacoes(deles)).toEqual(antes);
      expect(await historicos(deles)).toBe(0);
      expect(await p().contratoRecorrenciaLocal.count({ where: { contratoId: { in: deles }, unidadeId: principalId } })).toBe(2);
      expect((await ligacoes(nossos)).map((l: any) => l.unidadeId)).toEqual([matriz, matriz]);
      expect(await historicos(nossos)).toBe(2);
    };

    it("pela tela: a prévia não cita o contrato da B, e juntar não mexe nele", async () => {
      const antes = await ligacoes(deles);
      expect((await parDo()).contratos).toEqual(["CT-NOSSO-1", "CT-NOSSO-2"]);
      expect((await pedir("unidades/em-dobro", "POST", { corpo: { ids: [matriz] } })).json).toEqual({ juntados: 1, naoJuntados: 0 });
      await confere(antes);
    });

    it("a gravação confere a empresa por conta própria, mesmo se a leitura trouxer a ligação da B", async () => {
      const { passarContratos } = await import("@/lib/clientes/locais-em-dobro-server");
      const antes = await ligacoes(deles);
      const usuario = daEmpresa("a", "Usuario");
      await p().$transaction(async (tx: any) => {
        // Leitura furada de propósito: devolve as ligações das duas empresas
        const contratoUnidade = new Proxy(tx.contratoUnidade, { get: (alvo, k) => k === "findMany" ? (a: any) => alvo.findMany({ ...a, where: { unidadeId: a.where.unidadeId } }) : alvo[k] });
        const furada = new Proxy(tx, { get: (alvo, k) => k === "contratoUnidade" ? contratoUnidade : alvo[k] });
        expect(await furada.contratoUnidade.findMany({ where: { unidadeId: principalId } })).toHaveLength(4);
        await passarContratos(furada, empresaId, usuario, { id: principalId, nome: "Principal" }, { id: matriz, nome: "Matriz" });
      });
      await confere(antes);
    });
  });

  it("o Principal com contrato e mais alguma coisa continua como está", async () => {
    const m = await outro("Matriz");
    for (const unidadeId of [principalId, m.id]) await p().equipamento.create({ data: { empresaId, unidadeId, tipo: "OUTRO", marca: "Marca Fictícia", modelo: "MF-1" } });
    await contrato("CT-FIC-1", [principalId]);
    expect(await parDo()).toMatchObject({ fica: null, contratos: [] });
    expect((await pedir("unidades/em-dobro", "POST", { corpo: { ids: [m.id] } })).json).toEqual({ juntados: 0, naoJuntados: 1 });
    expect(await p().contratoUnidade.count({ where: { unidadeId: principalId } })).toBe(1);
  });

  it("o local com nome de outro cliente ativo da empresa entra só para conferir", async () => {
    const criar = (empresa: string, nome: string, extra = {}) => p().cliente.create({ data: { empresaId: empresa, nome, ...extra } });
    const outros = await Promise.all([criar(empresaId, "Padaria Trigo Fictício Ltda"), criar(empresaId, "Mercado Inativo Fictício", { ativo: false }), criar(daEmpresa("b", "Empresa"), "Hotel da Outra Empresa")]);
    try {
      const igual = await outro("PADARIA TRIGO FICTICIO"), quase = await outro("Padaria Trigo Fictícia");
      await outro("Mercado Inativo Fictício"); await outro("Hotel da Outra Empresa"); await outro("Clínica Fictícia"); await outro("Matriz");
      const { deOutro } = (await pedir("unidades/em-dobro", "GET")).json;
      expect(deOutro.filter((x: any) => x.clienteId === clienteId).map((x: any) => [x.id, x.parece.id, x.igual]).sort()).toEqual([[igual.id, outros[0].id, true], [quase.id, outros[0].id, false]].sort());
      expect((await locais()).every((u: any) => u.ativo)).toBe(true);
    } finally { await p().cliente.deleteMany({ where: { id: { in: outros.map((c: any) => c.id) } } }); }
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
