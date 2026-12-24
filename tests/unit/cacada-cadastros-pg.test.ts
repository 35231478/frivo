/**
 * Caçada dos cadastros (docs/varredura/cacada-cadastros.md): rotas reais com PostgreSQL real.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/cacada-cadastros-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cacada_cad_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

describe.skipIf(!URL_PG)("Caçada dos cadastros (PostgreSQL real)", () => {
  let prisma: any;
  const chamar = async (rota: string, metodo: string, params: Record<string, string>, corpo?: unknown) => {
    const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
    const req = new NextRequest("https://app.exemplo.com/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
    const r: Response = await mod[metodo](req, { params: Promise.resolve(params) });
    return { s: r.status, j: await r.json().catch(() => null) };
  };
  const criar = (entidade: string, corpo: object) => chamar("cadastros/[entidade]", "POST", { entidade }, corpo);
  const excluir = (entidade: string, id: string) => chamar("cadastros/[entidade]/[id]/excluir", "POST", { entidade, id }, {});
  const idDe = (j: any) => (j.item ?? j).id as string;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Modelo", cnpj: "1", email: "a@x.exemplo" }, { id: "e2", nome: "Outra", cnpj: "2", email: "b@x.exemplo" }] });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@x.exemplo", senha: "x" } });
    sessao.atual = { user: { id: "u1", name: "Ana", email: "ana@x.exemplo", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  });
  afterAll(async () => { await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await prisma?.$disconnect(); });

  it("nome repetido é recusado no campo, com 409, e nunca vira erro 500", async () => {
    for (const [e, extra] of [["motivos-pausa", { tipo: "INTERVALO" }], ["cargos", {}], ["tipos-os", {}]] as const) {
      expect((await criar(e, { nome: "Almoço da equipe", ...extra })).s, e).toBeLessThan(300);
      const r = await criar(e, { nome: "almoço da EQUIPE", ...extra });
      expect(r.s, e).toBe(409);
      expect(r.j.campos.nome, e).toContain("Já existe");
    }
  });

  it("nome repetido sem o acento também é recusado, em todo cadastro de nome único", async () => {
    const cadastros: [string, object][] = [
      ["cargos", {}], ["marcas", {}], ["tipos-os", {}], ["tabelas-preco", {}], ["perfis-acesso", {}], ["tipos-equipamento", {}], ["categorias-produto", {}],
      ["centros-custo", {}], ["contas-bancarias", {}], ["locais-estoque", {}], ["os-marcadores", {}], ["classificacoes-atividade", {}],
      ["naturezas-operacao", { tipo: "VENDA", cfopDentroEstado: "5102", cfopForaEstado: "6102" }],
    ];
    for (const [e, extra] of cadastros) {
      const a = await criar(e, { nome: "Elétrica São João", ...extra });
      expect(a.s, `${e} ${JSON.stringify(a.j)}`).toBeLessThan(300);
      expect((await criar(e, { nome: "eletrica sao joao", ...extra })).s, e).toBe(409);
      expect((await criar(e, { nome: "Elétrica São José", ...extra })).s, e).toBeLessThan(300);
    }
    // A categoria financeira tem rota própria (o plano); o mesmo nome no outro lado continua valendo
    const categoria = (nome: string, tipo: string) => chamar("categorias-financeiras/plano", "POST", {}, { nome, tipo, grupo: false });
    expect((await categoria("Manutenção avulsa", "RECEITA")).s).toBe(201);
    expect((await categoria("manutencao avulsa", "RECEITA")).s).toBe(409);
    expect((await categoria("manutencao avulsa", "DESPESA")).s).toBe(201);
    // De outra empresa não conta
    await prisma.marca.create({ data: { empresaId: "e2", nome: "Fábrica Única" } });
    expect((await criar("marcas", { nome: "Fabrica Unica" })).s).toBeLessThan(300);
  }, 60_000);

  it("natureza de operação: sem uso se exclui; com nota emitida fica, com o motivo", async () => {
    const nova = async (nome: string) => idDe((await criar("naturezas-operacao", { nome, tipo: "VENDA", cfopDentroEstado: "5102", cfopForaEstado: "6102" })).j);
    const livre = await nova("Venda livre"), usada = await nova("Venda usada");
    await prisma.cliente.create({ data: { id: "cNat", empresaId: "e1", nome: "Cliente fictício" } });
    await prisma.notaFiscalProduto.create({ data: {
      empresaId: "e1", clienteId: "cNat", origem: "RECEITA", naturezaId: usada, naturezaNome: "Venda usada", serie: 1, numero: 1,
      destCpfCnpj: "11222333000181", destNome: "Cliente fictício", destIndicadorIe: 9, destUf: "SP", valorProdutos: 10, valorTotal: 10,
    } });
    expect((await excluir("naturezas-operacao", livre)).s).toBe(200);
    const r = await excluir("naturezas-operacao", usada);
    expect([r.s, r.j.erro]).toEqual([409, expect.stringContaining("1 nota fiscal de produto")]);
  });

  it("“1.500” grava mil e quinhentos, e “1.234,56” vale", async () => {
    const a = await criar("produtos", { nome: "Bomba A", valorPadrao: "1.500" });
    const b = await criar("produtos", { nome: "Bomba B", valorPadrao: "1.234,56" });
    expect([a.s, b.s].every((s) => s < 300)).toBe(true);
    const v = async (id: string) => Number((await prisma.produto.findUnique({ where: { id } })).valorPadrao);
    expect(await v(idDe(a.j))).toBe(1500);
    expect(await v(idDe(b.j))).toBe(1234.56);
  });

  it("mensagem de texto longo sai em português", async () => {
    const r = await criar("cargos", { nome: "x".repeat(5000) });
    expect(r.s).toBe(400);
    expect(JSON.stringify(r.j)).not.toMatch(/String must|Required|Expected/);
  });

  it("excluir: sem uso apaga; em uso recusa e diz onde; de outra empresa é 404", async () => {
    const livre = idDe((await criar("cargos", { nome: "Cargo livre" })).j), usado = idDe((await criar("cargos", { nome: "Cargo usado" })).j);
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Caio Inácio", cpf: "1", telefone: "1", cargoId: usado, ativo: false } });
    expect((await excluir("cargos", livre)).s).toBe(200);
    expect(await prisma.cargo.findUnique({ where: { id: livre } })).toBeNull();
    const r = await excluir("cargos", usado);
    expect(r.s).toBe(409);
    expect(await prisma.cargo.findUnique({ where: { id: usado } })).not.toBeNull();
    const alheio = await prisma.cargo.create({ data: { empresaId: "e2", nome: "Alheio" } });
    expect((await excluir("cargos", alheio.id)).s).toBe(404);
  });

  it("a pesquisa ignora acento, só dentro da empresa", async () => {
    const { BUSCA_SEM_ACENTO, idsSemAcento } = await import("@/lib/busca-sem-acento");
    const { whereClientes } = await import("@/lib/listas/filtros");
    const c = await prisma.cliente.create({ data: { empresaId: "e1", nome: "Clínica São João", cpfCnpj: "11" } });
    await prisma.cliente.create({ data: { empresaId: "e2", nome: "Clínica São João", cpfCnpj: "11" } });
    const { where } = whereClientes("e1", { busca: "clinica sao" }, await BUSCA_SEM_ACENTO.clientes("e1", "clinica sao"));
    expect((await prisma.cliente.findMany({ where })).map((x: any) => x.id)).toEqual([c.id]);
    expect(await BUSCA_SEM_ACENTO.colaboradores("e1", "inacio")).toEqual([{ id: { in: ["t1"] } }]);
    expect(await BUSCA_SEM_ACENTO.equipamentos("e1", "clinica")).toHaveLength(1);
    expect(await BUSCA_SEM_ACENTO.veiculos("e1", "inacio")).toHaveLength(1);
    // % e _ são texto, não curinga
    expect(await idsSemAcento("Cliente", ["nome"], "e1", "c%a")).toEqual([]);
  });

  it("equipe com nome repetido e veículo com a mesma placa sem hífen são recusados", async () => {
    expect((await chamar("equipes", "POST", {}, { nome: "Equipe Água" })).s).toBe(201);
    const r = await chamar("equipes", "POST", {}, { nome: "equipe agua" });
    expect(r.s).toBe(409);
    expect(r.j.campos.nome).toContain("Equipe Água");
    expect((await chamar("veiculos", "POST", {}, { placa: "ABC-1234", modelo: "Furgão" })).s).toBe(201);
    expect((await chamar("veiculos", "POST", {}, { placa: "abc 1234", modelo: "Furgão" })).s).toBe(409);
  });

  it("colaborador: o CPF repetido é recusado com ou sem máscara; a planilha sai com os rótulos", async () => {
    const t = { nome: "Colaborador Modelo", cpf: "111.444.777-35", telefone: "(62) 90000-2222", tipo: "TECNICO_CAMPO" };
    const novo = await chamar("tecnicos", "POST", {}, t);
    expect(novo.s).toBe(201);
    const r = await chamar("tecnicos", "POST", {}, { ...t, cpf: "11144477735" });
    expect([r.s, r.j.campos?.cpf]).toEqual([409, "CPF já cadastrado"]);
    const v = await prisma.veiculo.create({ data: { empresaId: "e1", placa: "EXP-0001", modelo: "Furgão", tipo: "CAMINHAO", status: "MANUTENCAO" } });
    const { POST } = await import("@/app/api/acoes-massa/route");
    const exportar = async (entidade: string, id: string) => (await POST(new NextRequest("https://app.exemplo.com/x", { method: "POST", body: JSON.stringify({ entidade, acao: "exportar", ids: [id] }) }))).text();
    expect(await exportar("veiculos", v.id)).toContain(";Caminhão;Em manutenção;");
    expect(await exportar("colaboradores", novo.j.id)).toMatch(/;Ativo\s*$/);
  });

  it("importação: 0.369 é decimal; 1.500 e 1.500,00 são mil e quinhentos", async () => {
    const { numero } = await import("@/lib/importacao/motor");
    expect(["0.369", "1.500", "1.500,00", "12,5", "1234.56"].map(numero)).toEqual([0.369, 1500, 1500, 12.5, 1234.56]);
  });

  it("texto longo demais é recusado em local, equipe, veículo e equipamento; “45.000” km são 45 mil", async () => {
    const L = "x".repeat(3000);
    const cliente = await prisma.cliente.findFirst({ where: { empresaId: "e1" } });
    const erros = await Promise.all([
      chamar("unidades", "POST", {}, { clienteId: cliente.id, nome: L }), chamar("equipes", "POST", {}, { nome: L }),
      chamar("veiculos", "POST", {}, { placa: "XYZ-0001", modelo: L }), chamar("veiculos", "POST", {}, { placa: L, modelo: "x" }),
      chamar("equipamentos", "POST", {}, { unidadeId: "u", tipo: "SPLIT", marca: L, modelo: "x" }),
    ]);
    expect(erros.map((r) => r.s)).toEqual([400, 400, 400, 400, 400]);
    const v = await chamar("veiculos", "POST", {}, { placa: "XYZ-0002", modelo: "Furgão", quilometragemAtual: "45.000" });
    expect((await prisma.veiculo.findUnique({ where: { id: v.j.id } })).quilometragemAtual).toBe(45000);
  });

  it("ações em lote nos cadastros simples: inativa, reativa e respeita a trava do local padrão", async () => {
    const lote = (entidade: string, acao: string, ids: string[]) => chamar("acoes-massa", "POST", {}, { entidade, acao, ids });
    for (const [e, corpo] of [["tipos-os", {}], ["motivos-pausa", { tipo: "INTERVALO" }], ["unidades-medida", { sigla: "lt9" }], ["locais-estoque", {}], ["os-marcadores", { cor: "#112233" }], ["classificacoes-atividade", {}]] as const) {
      const r = await criar(e, { nome: `Lote ${e}`, ...corpo });
      expect(r.s, `${e} ${JSON.stringify(r.j)}`).toBe(201);
      for (const acao of ["inativar", "reativar"]) {
        const l = await lote(e, acao, [idDe(r.j)]);
        expect(l.j?.resumo?.feitas, `${e} ${acao} ${JSON.stringify(l.j)}`).toBe(1);
      }
    }
    const padrao = await prisma.localEstoque.findFirst({ where: { empresaId: "e1", padrao: true } });
    expect((await lote("locais-estoque", "inativar", [padrao.id])).j.resumo.feitas).toBe(0);
    const equipe = await prisma.equipe.create({ data: { empresaId: "e1", nome: "Equipe do lote" } });
    for (const [acao, status] of [["inativar", "INATIVA"], ["reativar", "ATIVA"]]) {
      expect((await lote("equipes", acao, [equipe.id])).j?.resumo?.feitas, acao).toBe(1);
      expect((await prisma.equipe.findUnique({ where: { id: equipe.id } })).status).toBe(status);
    }
    const equipeDeFora = await prisma.equipe.create({ data: { empresaId: "e2", nome: "Equipe de fora" } });
    await lote("equipes", "inativar", [equipeDeFora.id]);
    expect((await prisma.equipe.findUnique({ where: { id: equipeDeFora.id } })).status).toBe("ATIVA");
    const { linhasExportacao, idsDoFiltro } = await import("@/lib/acoes-massa/server");
    expect((await linhasExportacao("equipes", [equipe.id, equipeDeFora.id], "e1")).slice(1).map((l: string[]) => l[0])).toEqual(["Equipe do lote"]);
    expect((await idsDoFiltro("equipes", "q=do lote", "e1")).ids).toEqual([equipe.id]);
    // Outra empresa: o id não é encontrado
    const deFora = await prisma.osMarcador.create({ data: { empresaId: "e2", nome: "De fora", cor: "#000000" } });
    await lote("os-marcadores", "inativar", [deFora.id]);
    expect((await prisma.osMarcador.findUnique({ where: { id: deFora.id } })).ativo).toBe(true);
  });
});

describe("Leitura de número nos formulários", () => {
  it("cadastro rápido, preço e comissão leem ponto de milhar e decimal", async () => {
    const { numeroDigitado } = await import("@/lib/forms/erros");
    expect([numeroDigitado("1.500"), numeroDigitado("12.50"), numeroDigitado("1.234,56"), numeroDigitado("0.369"), numeroDigitado("abc")]).toEqual([1500, 12.5, 1234.56, 0.369, null]);
  });
});

describe("Preferências sem efeito saíram da tela", () => {
  it("as três chaves que ninguém lê não aparecem mais", async () => {
    const { readFileSync } = await import("node:fs");
    const tela = readFileSync(path.join(RAIZ, "components/forms/configuracoes-client.tsx"), "utf8");
    for (const k of ["clienteRtObrigatorio", "clienteArtObrigatorio", "clienteExigirDocumento"]) expect(tela).not.toContain(k);
  });
});
