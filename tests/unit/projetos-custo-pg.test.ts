/**
 * Projetos / obras (O-2, PR B) — a planilha de custo com rotas reais, Prisma real e PostgreSQL real, relógio parado em
 * 01/12/2026. Dados fictícios.
 *  - a mão de obra: a média do custo por dia da função pelo custo real do Custo de pessoal (salário, encargos do modelo e
 *    benefícios ÷ 22 dias; o diarista pelos dias dele), só dos ativos com custo; 1 pessoa e o número de pessoas só para
 *    quem tem Financeiro › Custo de pessoal; o salário de ninguém sai da rota;
 *  - salvar: o grupo, pessoas × dias (sem dias, o prazo da obra — e recalcula quando o prazo muda), o custo por dia
 *    congelado (mudar o salário não muda a obra), o produto e a função da empresa, a obra sem prazo;
 *  - o resultado previsto (receita, custo por grupo, lucro e margem);
 *  - os modelos de composição (criar, editar, excluir, nome único, aplicar com multiplicador e o custo atual, o capítulo
 *    que vira modelo) e os capítulos padrão da empresa;
 *  - exportar e copiar a planilha de custo;
 *  - a permissão Ver custo e margem em todas as rotas (o técnico nunca), a trilha de custo escondida de quem não vê custo,
 *    e multiempresa.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/projetos-custo-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, PRESETS, type Acao, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_projetos_custo_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-01T15:00:00.000Z");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1", role = "OPERADOR") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Gabriela (fictícia)", email: "g@x.exemplo", empresaId, role, permissoes, tecnicoId: null } };
};
const so = (m: Record<string, Acao[]>) => como(montarPermissoes(m));
const sp = (s: string) => s.replace(/ /g, " ");

const ROTAS = {
  projetos: "projetos", projeto: "projetos/[id]", planilha: "projetos/[id]/planilhas/[planilha]", apoio: "projetos/[id]/planilhas/[planilha]/apoio",
  exportar: "projetos/[id]/planilhas/[planilha]/exportar", copiar: "projetos/[id]/planilhas/[planilha]/copiar",
  composicoes: "projetos/composicoes", composicao: "projetos/composicoes/[composicaoId]", aplicar: "projetos/composicoes/[composicaoId]/aplicar",
  deCapitulo: "projetos/composicoes/de-capitulo", padrao: "projetos/capitulos-padrao",
} as const;
type Op = { id?: string; planilha?: string; composicaoId?: string; corpo?: unknown; busca?: string };
async function chamar(rota: keyof typeof ROTAS, metodo: string, op: Op = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${ROTAS[rota]}/route`);
  const req = new NextRequest(`http://localhost/api/x${op.busca ?? ""}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id: op.id ?? "", planilha: op.planilha ?? "custo", composicaoId: op.composicaoId ?? "" }) });
  const tipo = res.headers.get("content-type") ?? "";
  return { status: res.status, json: tipo.includes("json") ? await res.json() : null, bytes: tipo.includes("json") ? null : Buffer.from(await res.arrayBuffer()) };
}
const item = (descricao: string, quantidade: number | string, valorUnitario: number | string, extra: Record<string, unknown> = {}) => ({ descricao, quantidade, valorUnitario, ...extra });
const mo = (cargoId: string, pessoas: number | string, dias: number | string | null, custoDia: number | string, origem = "MEDIA") =>
  ({ descricao: cargoId, quantidade: 0, valorUnitario: custoDia, cargoId, pessoas, dias, custoDiaOrigem: origem });

describe.skipIf(!URL_PG)("Projetos O-2, PR B — a planilha de custo (PostgreSQL real)", () => {
  let prisma: any;
  let obra: string;
  const ler = async (id = obra) => (await chamar("planilha", "GET", { id })).json;
  const salvar = (capitulos: unknown[], base: string | null = null, id = obra) => chamar("planilha", "PUT", { id, corpo: { base, capitulos } });
  const apoio = async () => (await chamar("apoio", "GET", { id: obra })).json;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(Object.values(ROTAS).map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "04.252.011/0001-10", email: "e@x.exemplo" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.exemplo" },
    ] });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Gabriela (fictícia)", email: "g@x.exemplo", senha: "x" }, { id: "uB", empresaId: "e2", nome: "Beto (fictício)", email: "b@x.exemplo", senha: "x" }] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Condomínio Aurora (fictício)", cpfCnpj: "11222333000181" },
      { id: "c9", empresaId: "e2", nome: "Cliente da outra (fictício)", cpfCnpj: "45723174000110" },
    ] });
    // Funções e colaboradores (Custo de pessoal): CLT com 20% de encargos no modelo padrão da empresa
    await prisma.cargo.createMany({ data: [
      { id: "cgInst", empresaId: "e1", nome: "Instalador" }, { id: "cgAjud", empresaId: "e1", nome: "Ajudante" },
      { id: "cgSup", empresaId: "e1", nome: "Supervisor" }, { id: "cgVelho", empresaId: "e1", nome: "Função inativa", ativo: false },
      { id: "cgOutra", empresaId: "e2", nome: "Instalador da outra" },
    ] });
    await prisma.modeloEncargos.createMany({ data: [
      { id: "meClt", empresaId: "e1", nome: "CLT (fictício)", regime: "CLT", padrao: true, itens: [{ nome: "Encargos", percentual: 20 }] },
      { id: "meDia", empresaId: "e1", nome: "Diarista (fictício)", regime: "DIARISTA", padrao: true, itens: [] },
    ] });
    const tec = (id: string, empresaId: string, cargoId: string | null, salario: number | null, ativo = true) =>
      prisma.tecnico.create({ data: { id, empresaId, nome: `Colaborador ${id} (fictício)`, cpf: id, telefone: "62900000000", cargoId, salario, ativo } });
    await tec("t1", "e1", "cgInst", 3000); // 3.600/mês → 163,64/dia
    await tec("t2", "e1", "cgInst", 4000); // 4.800/mês → 218,18/dia
    await tec("t3", "e1", "cgAjud", null); // diarista 200 × 20 dias → 200/dia
    await prisma.colaboradorFolha.create({ data: { empresaId: "e1", colaboradorId: "t3", regime: "DIARISTA", valorDiaria: 200, diasMes: 20 } });
    await tec("t4", "e1", "cgSup", null); // sem salário e sem folha: não entra
    await tec("t5", "e1", "cgInst", 90000, false); // inativo: não entra
    await tec("t9", "e2", "cgOutra", 2000);
    await prisma.produto.createMany({ data: [
      { id: "pSplit", empresaId: "e1", nome: "Split 12.000 BTU/h (fictício)", unidade: "un" },
      { id: "pTubo", empresaId: "e1", nome: "Tubo de cobre 3/8 (fictício)", unidade: "m" },
      { id: "pSemCusto", empresaId: "e1", nome: "Suporte (fictício)", unidade: "un" },
      { id: "pOutra", empresaId: "e2", nome: "Produto da outra (fictício)", unidade: "un" },
    ] });
    const entrada = (produtoId: string, custo: number, data: string) => prisma.movimentacaoEstoque.create({ data: { empresaId: "e1", produtoId, tipo: "ENTRADA", origem: "COMPRA", quantidade: 10, saldoApos: 10, custoUnitario: custo, data: new Date(data) } });
    await entrada("pSplit", 2700, "2026-10-01T12:00:00Z");
    await entrada("pSplit", 2890, "2026-11-10T12:00:00Z"); // o último custo vale
    await entrada("pTubo", 96.8, "2026-11-12T12:00:00Z");
  }, 180_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
    await prisma.projeto.deleteMany({});
    await prisma.projetoComposicao.deleteMany({});
    await prisma.projetoCapituloPadrao.deleteMany({});
    await prisma.numeracao.deleteMany({});
    await prisma.tecnico.update({ where: { id: "t1" }, data: { salario: 3000 } });
    como();
    obra = (await chamar("projetos", "POST", { corpo: { titulo: "Sede (fictícia)", clienteId: "c1", dataInicio: "2026-12-01", dataFim: "2026-12-14", valorFechado: 480000 } })).json.id;
  });

  describe("mão de obra: a média da função", () => {
    it("pelo custo real dos ativos com custo; sem Custo de pessoal: a média de 2 ou mais pessoas, sem o número; nunca o salário", async () => {
      so({ projetos: ["visualizar", "verCusto"] });
      const a = await apoio();
      expect(a.podeVerOrigem).toBe(false);
      expect(a.funcoes).toEqual([
        { cargoId: "cgAjud", nome: "Ajudante", colaboradores: 0, custoDia: null }, // 1 pessoa: seria o custo dela
        { cargoId: "cgInst", nome: "Instalador", colaboradores: 0, custoDia: 190.91 }, // (163,64 + 218,18) ÷ 2; o inativo não entra
        { cargoId: "cgSup", nome: "Supervisor", colaboradores: 0, custoDia: null }, // sem custo cadastrado
      ]);
      const texto = JSON.stringify(a);
      for (const proibido of ["salario", "3000", "4000", "163.64", "218.18", "Colaborador"]) expect(texto, proibido).not.toContain(proibido);
    });
    it("com Financeiro › Custo de pessoal: a média de 1 pessoa (o diarista pelos dias dele) e quantas pessoas", async () => {
      so({ projetos: ["visualizar", "verCusto"], financeiro: ["visualizar", "folha"] });
      const a = await apoio();
      expect(a.podeVerOrigem).toBe(true);
      expect(a.funcoes.map((f: any) => [f.nome, f.custoDia, f.colaboradores])).toEqual([["Ajudante", 200, 1], ["Instalador", 190.91, 2], ["Supervisor", null, 0]]);
    });
    it("o catálogo e o custo atual (o último custo de compra), só da empresa", async () => {
      const a = await apoio();
      expect(a.catalogo.map((p: any) => p.id)).toEqual(["pSplit", "pSemCusto", "pTubo"]);
      const c = await chamar("apoio", "GET", { id: obra, busca: "?custos=pSplit,pSemCusto,pOutra" });
      expect(c.json.custos).toEqual({ pSplit: 2890 });
    });
  });

  describe("salvar a planilha de custo", () => {
    it("grupo, catálogo e mão de obra: pessoas × dias, sem dias o prazo (e recalcula quando o prazo muda), o custo por dia congelado", async () => {
      const r = await salvar([
        { nome: "Equipamentos", grupo: "MATERIAL", itens: [item("Split 12.000 BTU/h", 40, 2890, { produtoId: "pSplit", unidade: "un" })] },
        { nome: "Mão de obra", grupo: "MAO_DE_OBRA", itens: [mo("cgInst", 3, null, 190.91), mo("cgAjud", 1, 5, "200,00", "DIGITADO")] },
        { nome: "Sem grupo", itens: [item("Frete", 1, 1500)] },
      ]);
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      // 01/12 a 14/12/2026: 10 dias de trabalho → 3 × 10 = 30 dias
      expect(r.json.total).toBe(115600 + 30 * 190.91 + 5 * 200 + 1500);
      const p = await ler();
      expect(p.diasPrazo).toBe(10);
      expect(p.capitulos.map((c: any) => [c.nome, c.grupo])).toEqual([["Equipamentos", "MATERIAL"], ["Mão de obra", "MAO_DE_OBRA"], ["Sem grupo", "MATERIAL"]]);
      expect(p.capitulos[1].itens.map((i: any) => [i.descricao, i.cargoId, i.pessoas, i.dias, i.quantidade, i.valorUnitario, i.custoDiaOrigem])).toEqual([
        ["Instalador", "cgInst", 3, null, 30, 190.91, "MEDIA"], ["Ajudante", "cgAjud", 1, 5, 5, 200, "DIGITADO"],
      ]);
      expect(p.capitulos[0].itens[0]).toMatchObject({ produtoId: "pSplit", quantidade: 40, valorUnitario: 2890 });
      // O prazo da obra muda: a linha sem dias acompanha (15 dias), a com dias não
      await prisma.projeto.update({ where: { id: obra }, data: { dataFim: new Date("2026-12-21") } });
      const p2 = await ler();
      expect(p2.capitulos[1].itens.map((i: any) => i.quantidade)).toEqual([45, 5]);
      // O salário muda: a média de hoje muda, a obra não (congelado)
      await prisma.tecnico.update({ where: { id: "t1" }, data: { salario: 5000 } });
      expect((await apoio()).funcoes.find((f: any) => f.cargoId === "cgInst").custoDia).toBe(245.46); // (272,73 + 218,18) ÷ 2
      expect((await ler()).capitulos[1].itens[0].valorUnitario).toBe(190.91);
      // A trilha diz o que mudou de valor, na planilha de custo
      expect(await prisma.projetoHistorico.count({ where: { projetoId: obra, acao: "PLANILHA_CUSTO" } })).toBe(1);
    });
    it("erro no campo: produto ou função de outra empresa; sem dias numa obra sem prazo", async () => {
      const r1 = await salvar([{ nome: "Equipamentos", itens: [item("Split", 1, 1), item("Da outra", 1, 1, { produtoId: "pOutra" })] }]);
      expect([r1.status, r1.json.campos]).toEqual([404, { "capitulos.0.itens.1.descricao": "Produto não encontrado. Atualize a página." }]);
      const r2 = await salvar([{ nome: "Mão de obra", grupo: "MAO_DE_OBRA", itens: [mo("cgOutra", 1, 2, 100)] }]);
      expect([r2.status, r2.json.campos]).toEqual([404, { "capitulos.0.itens.0.cargoId": "Função não encontrada. Atualize a página." }]);
      await prisma.projeto.update({ where: { id: obra }, data: { dataInicio: null, dataFim: null } });
      const r3 = await salvar([{ nome: "Mão de obra", grupo: "MAO_DE_OBRA", itens: [mo("cgInst", 2, null, 190.91)] }]);
      expect([r3.status, r3.json.campos]).toEqual([400, { "capitulos.0.itens.0.dias": "Informe os dias: a obra não tem início e fim previstos." }]);
      expect(await prisma.projetoItem.count({ where: { projetoId: obra } })).toBe(0);
    });
    it("o resultado previsto: a receita, o custo por grupo, o lucro e a margem", async () => {
      const { resultadoDaObra } = await import("@/lib/projetos/custo-server");
      expect(await resultadoDaObra("e1", obra)).toMatchObject({ receita: 480000, origemReceita: "VALOR_FECHADO", custo: 0, temCusto: false });
      await salvar([
        { nome: "Equipamentos", grupo: "MATERIAL", itens: [item("Split", 40, 2890)] },
        { nome: "Mão de obra", grupo: "MAO_DE_OBRA", itens: [mo("cgInst", 3, null, 200)] },
        { nome: "Terceiros", grupo: "TERCEIROS", itens: [item("Içamento", 1, 18000)] },
        { nome: "Impostos estimados", grupo: "IMPOSTOS", itens: [item("Impostos sobre a nota", 1, 43200)] },
      ]);
      const r = await resultadoDaObra("e1", obra);
      expect(r.grupos.map((g: any) => g.valor)).toEqual([115600, 6000, 18000, 0, 43200]);
      expect([r.custo, r.lucro, r.margem]).toEqual([182800, 297200, 61.9]);
      // Sem valor fechado: a planilha do contrato
      await prisma.projeto.update({ where: { id: obra }, data: { valorFechado: null } });
      await chamar("planilha", "PUT", { id: obra, planilha: "contrato", corpo: { base: null, capitulos: [{ nome: "Contrato", itens: [item("Global", 1, 200000)] }] } });
      expect(await resultadoDaObra("e1", obra)).toMatchObject({ receita: 200000, origemReceita: "PLANILHA_CONTRATO", lucro: 17200, margem: 8.6 });
      await expect(resultadoDaObra("e2", obra)).rejects.toThrow();
    });
  });

  describe("modelos de composição e capítulos padrão", () => {
    it("criar, nome único (sem diferenciar maiúsculas), editar, excluir; produto de outra empresa não entra", async () => {
      const novo = { nome: "Ponto de split 12.000", unidade: "ponto", grupo: "MATERIAL", itens: [
        { descricao: "Tubo de cobre 3/8", unidade: "m", quantidade: "6,5", custoUnitario: "90,00", produtoId: "pTubo" },
        { descricao: "Suporte", unidade: "un", quantidade: 1, custoUnitario: 70, produtoId: "pSemCusto" },
        { descricao: "Fita e isolamento", unidade: "vb", quantidade: 1, custoUnitario: 35 },
      ] };
      const c = await chamar("composicoes", "POST", { corpo: novo });
      expect(c.status, JSON.stringify(c.json)).toBe(201);
      expect(c.json).toMatchObject({ nome: "Ponto de split 12.000", unidade: "ponto", custoUnidade: 690 }); // 6,5 × 90 + 70 + 35
      expect((await chamar("composicoes", "POST", { corpo: { ...novo, nome: "ponto de SPLIT 12.000" } })).json).toMatchObject({ campos: { nome: "Já existe um modelo com este nome." } });
      expect((await chamar("composicoes", "POST", { corpo: { ...novo, nome: "Outro", itens: [{ descricao: "X", quantidade: 1, custoUnitario: 1, produtoId: "pOutra" }] } })).json.campos).toEqual({ "itens.0.descricao": "Produto não encontrado. Atualize a página." });
      const ed = await chamar("composicao", "PUT", { composicaoId: c.json.id, corpo: { ...novo, nome: "Ponto de split 12.000 BTU/h", itens: novo.itens.slice(0, 2), ativo: false } });
      expect(ed.json).toMatchObject({ nome: "Ponto de split 12.000 BTU/h", ativo: false, custoUnidade: 655 });
      expect((await chamar("composicoes", "GET")).json.composicoes.map((x: any) => x.itens.length)).toEqual([2]);
      expect((await chamar("composicao", "DELETE", { composicaoId: c.json.id })).status).toBe(200);
      expect((await chamar("composicao", "DELETE", { composicaoId: c.json.id })).status).toBe(404);
    });
    it("aplicar com multiplicador: o custo atual do catálogo (sem custo de compra, o do modelo); não grava; outra empresa não aplica", async () => {
      const c = (await chamar("composicoes", "POST", { corpo: { nome: "Ponto de split", unidade: "ponto", grupo: "MATERIAL", itens: [
        { descricao: "Tubo de cobre 3/8", unidade: "m", quantidade: 6.5, custoUnitario: 90, produtoId: "pTubo" },
        { descricao: "Suporte", unidade: "un", quantidade: 1, custoUnitario: 70, produtoId: "pSemCusto" },
      ] } })).json;
      const a = await chamar("aplicar", "POST", { composicaoId: c.id, corpo: { multiplicador: "12" } });
      expect(a.json).toMatchObject({ nome: "Ponto de split × 12 ponto", grupo: "MATERIAL" });
      expect(a.json.itens.map((i: any) => [i.descricao, i.quantidade, i.valorUnitario, i.produtoId])).toEqual([["Tubo de cobre 3/8", 78, 96.8, "pTubo"], ["Suporte", 12, 70, "pSemCusto"]]);
      expect(await prisma.projetoItem.count()).toBe(0);
      expect((await chamar("aplicar", "POST", { composicaoId: c.id, corpo: { multiplicador: 0 } })).json.campos).toEqual({ multiplicador: "Informe quantas unidades (maior que zero)." });
      como(permissoesTotais(), "e2");
      expect((await chamar("aplicar", "POST", { composicaoId: c.id, corpo: { multiplicador: 1 } })).status).toBe(404);
      expect((await chamar("composicoes", "GET")).json.composicoes).toEqual([]);
    });
    it("o capítulo salvo vira modelo (por 1 unidade; a mão de obra fica de fora)", async () => {
      await salvar([
        { nome: "Pontos de split", grupo: "MATERIAL", itens: [item("Tubo de cobre", 78, 96.8, { unidade: "m", produtoId: "pTubo" }), item("Suporte", 12, 70)] },
        { nome: "Mão de obra", grupo: "MAO_DE_OBRA", itens: [mo("cgInst", 2, 3, 200)] },
      ]);
      const caps = (await ler()).capitulos;
      const r = await chamar("deCapitulo", "POST", { corpo: { capituloId: caps[0].id, nome: "Ponto de split (da obra)", unidade: "ponto", unidades: 12 } });
      expect(r.status, JSON.stringify(r.json)).toBe(201);
      expect(r.json.itens.map((i: any) => [i.descricao, i.quantidade, i.custoUnitario, i.produtoId])).toEqual([["Tubo de cobre", 6.5, 96.8, "pTubo"], ["Suporte", 1, 70, null]]);
      expect((await chamar("deCapitulo", "POST", { corpo: { capituloId: caps[1].id, nome: "Só mão de obra", unidades: 1 } })).json.campos).toEqual({ capituloId: "O capítulo não tem itens de material ou serviço para virar modelo." });
      expect((await chamar("deCapitulo", "POST", { corpo: { capituloId: "naoexiste", nome: "X", unidades: 1 } })).status).toBe(404);
    });
    it("capítulos padrão: os do sistema; a empresa grava os seus; a outra empresa continua com os do sistema", async () => {
      const g = (await chamar("padrao", "GET")).json;
      expect([g.daEmpresa, g.capitulos.length, g.capitulos[4]]).toEqual([false, 8, { nome: "Mão de obra", grupo: "MAO_DE_OBRA" }]);
      const s = await chamar("padrao", "PUT", { corpo: { capitulos: [{ nome: "Equipamentos", grupo: "MATERIAL" }, { nome: "Equipe própria", grupo: "MAO_DE_OBRA" }] } });
      expect(s.json).toEqual({ daEmpresa: true, capitulos: [{ nome: "Equipamentos", grupo: "MATERIAL" }, { nome: "Equipe própria", grupo: "MAO_DE_OBRA" }] });
      expect((await apoio()).capitulosPadrao.capitulos.map((c: any) => c.nome)).toEqual(["Equipamentos", "Equipe própria"]);
      expect((await chamar("padrao", "PUT", { corpo: { capitulos: [{ nome: "", grupo: "MATERIAL" }] } })).json.campos).toEqual({ "capitulos.0.nome": "Informe o nome do capítulo." });
      como(permissoesTotais(), "e2");
      expect((await chamar("padrao", "GET")).json.daEmpresa).toBe(false);
    });
  });

  describe("exportar e copiar", () => {
    it("exporta com o grupo do resultado; copia de outra obra com a função e o produto", async () => {
      await salvar([
        { codigo: "1", nome: "Equipamentos", grupo: "MATERIAL", itens: [item("Split", 40, 2890, { produtoId: "pSplit" })] },
        { codigo: "2", nome: "Mão de obra", grupo: "MAO_DE_OBRA", itens: [mo("cgInst", 3, 4, 200)] },
      ]);
      const x = await chamar("exportar", "GET", { id: obra });
      const { lerPlanilha } = await import("@/lib/folha/planilha");
      const linhas = lerPlanilha(x.bytes!, "x.xlsx").map((l) => l.map((c) => (c === null ? "" : String(c))));
      expect(linhas[0]).toEqual(["Capítulo", "Código", "Descrição", "Unidade", "Quantidade", "Custo unitário", "Total", "Grupo"]);
      expect(linhas[2]).toEqual(["Equipamentos", "", "Split", "", "40", "2890", "115600", "Material"]);
      expect(linhas[5]).toEqual(["Mão de obra", "", "Instalador", "dia", "12", "200", "2400", "Mão de obra"]);
      const outra = (await chamar("projetos", "POST", { corpo: { titulo: "Galpão (fictício)", clienteId: "c1", dataInicio: "2026-12-01", dataFim: "2026-12-04" } })).json.id;
      expect((await chamar("copiar", "POST", { id: outra, corpo: { origemId: obra } })).json).toEqual({ itens: 2 });
      expect((await ler(outra)).capitulos.map((c: any) => [c.grupo, c.itens.map((i: any) => [i.cargoId ?? i.produtoId, i.quantidade])])).toEqual([["MATERIAL", [["pSplit", 40]]], ["MAO_DE_OBRA", [["cgInst", 12]]]]);
      expect((await prisma.projetoHistorico.findFirst({ where: { projetoId: outra, acao: "PLANILHA_CUSTO" } })).detalhes).toContain("Planilha de custo copiada de OBR-1 Sede (fictícia) (2 itens)");
    });
  });

  describe("permissões", () => {
    it("sem Ver custo e margem: 403 em todas as rotas de custo; o técnico nunca; a trilha de custo some do projeto", async () => {
      await salvar([{ nome: "Equipamentos", itens: [item("Split", 1, 2890)] }]);
      const comCusto = (await chamar("projeto", "GET", { id: obra })).json.historico.map((h: any) => h.acao);
      expect(comCusto).toContain("PLANILHA_CUSTO");
      for (const perfil of [montarPermissoes({ projetos: ["visualizar", "criar", "editar", "excluir"] })]) {
        como(perfil);
        const proibidas = [
          await chamar("planilha", "GET", { id: obra }), await salvar([]), await chamar("apoio", "GET", { id: obra }), await chamar("exportar", "GET", { id: obra }),
          await chamar("copiar", "POST", { id: obra, corpo: { origemId: obra } }), await chamar("composicoes", "GET"), await chamar("composicoes", "POST", { corpo: {} }),
          await chamar("composicao", "PUT", { composicaoId: "x", corpo: {} }), await chamar("composicao", "DELETE", { composicaoId: "x" }), await chamar("aplicar", "POST", { composicaoId: "x", corpo: {} }),
          await chamar("deCapitulo", "POST", { corpo: {} }), await chamar("padrao", "GET"), await chamar("padrao", "PUT", { corpo: {} }),
        ];
        expect(proibidas.map((r) => r.status)).toEqual(Array(proibidas.length).fill(403));
        expect(proibidas[0].json.erro).toBe("Sem permissão para ver o custo da obra. Fale com o administrador.");
        const semCusto = (await chamar("projeto", "GET", { id: obra })).json.historico.map((h: any) => h.acao);
        expect(semCusto).not.toContain("PLANILHA_CUSTO");
        expect(semCusto).toContain("CRIOU");
      }
      // Ver custo sem Editar: lê, não grava
      so({ projetos: ["visualizar", "verCusto"] });
      expect((await chamar("planilha", "GET", { id: obra })).status).toBe(200);
      expect((await salvar([])).status).toBe(403);
      expect((await chamar("composicoes", "POST", { corpo: {} })).status).toBe(403);
      // O papel técnico nunca vê custo, nem com a permissão no perfil
      como(montarPermissoes({ projetos: ["visualizar", "verCusto"] }), "e1", "TECNICO");
      expect((await chamar("planilha", "GET", { id: obra })).status).toBe(403);
      // O administrador (papel) vê; os presets não ganham a permissão
      como(montarPermissoes({}), "e1", "ADMIN");
      expect((await chamar("planilha", "GET", { id: obra })).status).toBe(200);
      for (const tipo of ["SUPERVISOR", "FINANCEIRO", "TECNICO", "AUXILIAR"]) expect(PRESETS[tipo].projetos?.verCusto ?? false, tipo).toBe(false);
      // Multiempresa: a obra da outra empresa não abre
      como(permissoesTotais(), "e2");
      expect((await chamar("planilha", "GET", { id: obra })).status).toBe(404);
      expect((await chamar("apoio", "GET", { id: obra })).status).toBe(404);
    });
  });
});
