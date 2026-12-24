/**
 * NF-e avulsa de COMPRA e de REMESSA (diferença 435 do Conta Azul): PlugNotas sandbox FALSO no fetch, Prisma real num
 * PostgreSQL real, pelas rotas de verdade. Nenhuma nota sai de verdade. Prova:
 *  - APAGADA: sem o CNPJ em NFE_AVULSA_EMPRESAS as quatro rotas recusam, nada é gravado e nenhum número é gasto;
 *  - o CFOP, o CSOSN e os CST gravados e enviados são EXATAMENTE os da pessoa, mesmo com regra fiscal cadastrada dizendo outra coisa;
 *  - compra é entrada, remessa é saída, sem pagamento; contas e estoque não mudam;
 *  - fornecedor que não é cliente; cadastro incompleto; empresa vizinha; permissão;
 *  - com falha, a nota volta com o que tinha e vai de novo com o mesmo número, uma vez.
 *  - o SQL prisma/sql/2027-07-14_nfe_avulsa.sql roda duas vezes sem erro.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_nfe_avulsa_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const SANDBOX = "https://api.sandbox.plugnotas.com.br";
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (id: string, empresaId: string, permissoes: unknown = permissoesTotais(), role = "ADMIN") => {
  sessao.atual = { user: { id, name: id, email: `${id}@x.com`, empresaId, role, tecnicoId: null, permissoes } };
};

const plug = { chamadas: [] as { metodo: string; caminho: string; json?: any }[], fora: [] as string[], emissao: null as null | { status: number; corpo: unknown }, seq: 0 };
function instalarPlug() {
  vi.stubGlobal("fetch", async (entrada: string | URL, init: RequestInit = {}) => {
    const url = String(entrada);
    if (!url.startsWith(SANDBOX)) { plug.fora.push(url); return new Response("{}", { status: 404 }); }
    const caminho = url.slice(SANDBOX.length), metodo = String(init.method ?? "GET");
    const json = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
    plug.chamadas.push({ metodo, caminho, json });
    if (metodo === "POST" && caminho === "/nfe") {
      if (plug.emissao) return new Response(JSON.stringify(plug.emissao.corpo), { status: plug.emissao.status });
      return new Response(JSON.stringify({ documents: [{ idIntegracao: json[0].idIntegracao, id: `pd-${++plug.seq}` }], protocol: "p" }), { status: 200 });
    }
    return new Response("{}", { status: 200 });
  });
}
vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("NF-e avulsa de compra e de remessa (PostgreSQL real)", () => {
  let prisma: any;
  let nova: any, daNota: any;
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
  const req = (metodo = "GET", corpo?: unknown, qs = "") => new Request(`http://localhost/x${qs}`, { method: metodo, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const ler = async (x: Response) => ({ status: x.status, corpo: await x.json() });
  const abrir = async (tipo: string) => ler(await nova.GET(req("GET", undefined, `?tipo=${tipo}`)));
  const emitir = async (c: unknown) => ler(await nova.POST(req("POST", c)));
  const corrigir = async (id: string) => ler(await daNota.GET(req(), ctx(id)));
  const reenviar = async (id: string, c: unknown) => ler(await daNota.PUT(req("PUT", c), ctx(id)));
  const enviadas = () => plug.chamadas.filter((c) => c.metodo === "POST" && c.caminho === "/nfe").map((c) => c.json[0]);
  const proximo = async (e = "e1") => (await prisma.nfeSerie.findFirst({ where: { empresaId: e } }))?.proximoNumero ?? null;
  const item = { produtoId: "p1", quantidade: 2, valorUnitario: 450.5, cfop: "1556", csosn: "900", cstPis: "98", cstCofins: "70" };
  const compra = (v: object = {}) => ({ tipo: "COMPRA", pessoa: { tipo: "FORNECEDOR", id: "f1" }, naturezaNome: "Compra de material de uso", consumidorFinal: false, itens: [item], ...v });
  const remessa = (v: object = {}) => ({ tipo: "REMESSA", pessoa: { tipo: "CLIENTE", id: "c1" }, naturezaNome: "Remessa para conserto", consumidorFinal: true,
    itens: [{ ...item, cfop: "6915", csosn: "400", cstPis: "08", cstCofins: "49" }], ...v });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    process.env.PLUGNOTAS_API_TOKEN = "token-sandbox-teste";
    delete process.env.PLUGNOTAS_API_URL;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    nova = await import("@/app/api/fiscal/nfe/avulsa/route");
    daNota = await import("@/app/api/fiscal/nfe/[id]/avulsa/route");
    const endereco = { endereco: "Rua das Palmeiras", numero: "100", bairro: "Centro", cep: "13010000" };
    for (const [e, cnpj] of [["e1", "12345678000190"], ["e2", "98765432000110"]]) {
      await prisma.empresa.create({ data: { id: e, nome: `Clima ${e} (fictícia)`, cnpj, email: `${e}@x.com`, inscricaoEstadual: "244555666777", estado: "SP", endereco: "Rua A", numero: "1", cidade: "Campinas" } });
      await prisma.configuracao.create({ data: { empresaId: e } });
      await prisma.empresaFiscal.create({ data: { empresaId: e, status: "ATIVO", ambiente: "HOMOLOGACAO", emitenteAmbiente: "HOMOLOGACAO", emitenteCnpj: cnpj, regimeTributario: "SIMPLES_NACIONAL",
        codigoMunicipio: "3509502", municipioNome: "Campinas", municipioUf: "SP", certificadoValidoAte: new Date("2030-01-01") } });
      await prisma.usuario.create({ data: { id: `u-${e}`, empresaId: e, nome: "Ana", email: `u-${e}@x.com`, senha: "x", role: "ADMIN" } });
    }
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Escola Exemplo (fictícia)", cpfCnpj: "11222333000181", indicadorInscricaoEstadual: "NAO_CONTRIBUINTE", ...endereco, cidade: "Belo Horizonte", estado: "MG", codigoIbge: "3106200" } });
    await prisma.fornecedor.createMany({ data: [
      { id: "f1", empresaId: "e1", nome: "Peças Exemplo", razaoSocial: "Peças Exemplo Ltda (fictícia)", documento: "11.444.777/0001-61", inscricaoEstadual: "110042490114", indicadorInscricaoEstadual: "CONTRIBUINTE", email: "nf@exemplo.com.br", ...endereco, cidade: "Campinas", estado: "SP", codigoIbge: "3509502" },
      { id: "f2", empresaId: "e1", nome: "Sem endereço (fictício)", documento: "11.444.777/0001-62" },
      { id: "f3", empresaId: "e1", nome: "Escola, também fornecedora (fictícia)", clienteId: "c1" },
      { id: "fx", empresaId: "e2", nome: "Da vizinha (fictício)", documento: "11444777000161" },
    ] });
    await prisma.produto.createMany({ data: [
      { id: "p1", empresaId: "e1", codigo: 12, nome: "Compressor (fictício)", unidade: "un", ncm: "84143011", origemMercadoria: "2" },
      { id: "p2", empresaId: "e1", codigo: 13, nome: "Sem origem (fictício)", unidade: "un", ncm: "84143011" },
      { id: "px", empresaId: "e2", codigo: 1, nome: "Da vizinha (fictício)", unidade: "un", ncm: "84143011", origemMercadoria: "0" },
    ] });
    // Uma regra que serve para tudo: a avulsa não pode usar nada dela
    await prisma.regraFiscalProduto.create({ data: { empresaId: "e1", nome: "Regra da venda", csosn: "102", cfop: "5102", cstPis: "49", cstCofins: "49", observacao: "OBSERVACAO DA REGRA" } });
  }, 180_000);
  afterAll(async () => {
    vi.unstubAllGlobals();
    delete process.env.NFE_AVULSA_EMPRESAS;
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });
  beforeEach(() => { plug.chamadas = []; plug.fora = []; plug.emissao = null; instalarPlug(); process.env.NFE_AVULSA_EMPRESAS = "12.345.678/0001-90"; logar("u-e1", "e1"); });

  it("apagada: sem o CNPJ na lista, as rotas recusam, nada é gravado, nenhum número sai e nada vai ao PlugNotas", async () => {
    delete process.env.NFE_AVULSA_EMPRESAS;
    const { carregarCentralNfe } = await import("@/lib/nfe/central-nfe-server");
    expect((await carregarCentralNfe("e1", {})).avulsa).toBe(false);
    for (const r of [await abrir("COMPRA"), await emitir(compra()), await corrigir("x"), await reenviar("x", compra())]) expect(r.status).toBe(403);
    // A outra empresa ligada não liga esta
    process.env.NFE_AVULSA_EMPRESAS = "98765432000110";
    expect((await emitir(compra())).status).toBe(403);
    expect(await prisma.notaFiscalProduto.count()).toBe(0);
    expect(await proximo()).toBeNull();
    expect(plug.chamadas).toEqual([]);
  });

  it("compra: entrada, com o fornecedor que não é cliente e o CFOP e os tributos da pessoa, não os da regra", async () => {
    const antes = await Promise.all([prisma.contaPagar.count(), prisma.contaReceber.count(), prisma.movimentacaoEstoque.count()]);
    const r = await emitir(compra({ valorFrete: 10, transporte: { modalidadeFrete: 0 }, informacoesComplementares: "Teste" }));
    expect(r.status).toBe(201);
    const n = await prisma.notaFiscalProduto.findUnique({ where: { id: r.corpo.nota.id }, include: { itens: true } });
    expect(n).toMatchObject({ origem: "COMPRA", entrada: true, finalidade: 1, clienteId: null, fornecedorId: "f1", ambiente: "HOMOLOGACAO", status: "PROCESSANDO", destNome: "Peças Exemplo Ltda (fictícia)", destCpfCnpj: "11444777000161", destIndicadorIe: 1, consumidorFinal: false, informacoesComplementares: "Teste" });
    expect(Number(n.valorTotal)).toBe(911);
    expect(n.itens).toHaveLength(1);
    expect(n.itens[0]).toMatchObject({ cfop: "1556", csosn: "900", cstPis: "98", cstCofins: "70", origem: "2", ncm: "84143011", regraId: null });
    const [corpo] = enviadas();
    expect(corpo).toMatchObject({ saida: false, natureza: "Compra de material de uso", finalidade: "1", consumidorFinal: false, pagamentos: [{ meio: "90", valor: 0 }] });
    expect(corpo.itens[0]).toMatchObject({ cfop: "1556", tributos: { icms: { origem: "2", cst: "900" }, pis: { cst: "98" }, cofins: { cst: "70" } } });
    expect(JSON.stringify(corpo)).not.toContain("OBSERVACAO DA REGRA");
    expect(corpo.destinatario).toMatchObject({ cpfCnpj: "11444777000161", endereco: { codigoCidade: "3509502", estado: "SP" } });
    expect(plug.fora).toEqual([]);
    expect(await Promise.all([prisma.contaPagar.count(), prisma.contaReceber.count(), prisma.movimentacaoEstoque.count()])).toEqual(antes);
  });

  it("remessa: saída, para cliente de outro estado, sem pagamento; não tem devolução de venda", async () => {
    const r = await emitir(remessa());
    expect(r.status).toBe(201);
    expect(enviadas()[0]).toMatchObject({ saida: true, consumidorFinal: true, pagamentos: [{ meio: "90", valor: 0 }] });
    expect(enviadas()[0].itens[0]).toMatchObject({ cfop: "6915", tributos: { icms: { cst: "400" }, pis: { cst: "08" }, cofins: { cst: "49" } } });
    await prisma.notaFiscalProduto.update({ where: { id: r.corpo.nota.id }, data: { status: "CONCLUIDO", chave: "3".repeat(44) } });
    const { propostaDevolucao } = await import("@/lib/nfe/devolucao-nfe-server");
    await expect(propostaDevolucao("e1", r.corpo.nota.id)).rejects.toThrow("Só a nota de venda");
  });

  it("falta escolher ou corrigir: 422 com o que falta, sem gastar número nem falar com o PlugNotas", async () => {
    const numero = await proximo();
    const casos: [object, RegExp][] = [
      [compra({ itens: [{ ...item, cfop: "" }] }), /informe o CFOP/], [compra({ itens: [{ ...item, csosn: "" }] }), /escolha o CSOSN/],
      [compra({ itens: [{ ...item, cstPis: "" }] }), /CST do PIS/], [compra({ consumidorFinal: null }), /consumidor final/],
      [compra({ itens: [{ ...item, cfop: "2556" }] }), /começa com 1\./], [remessa({ itens: [{ ...remessa().itens[0], cfop: "5915" }] }), /começa com 6\./],
      [compra({ pessoa: { tipo: "FORNECEDOR", id: "f2" } }), /Endereço do fornecedor/], [compra({ itens: [{ ...item, produtoId: "p2" }] }), /sem origem da mercadoria/],
      [compra({ itens: [{ ...item, produtoId: "px" }] }), /Produto não encontrado/], [remessa({ consumidorFinal: false }), /não é contribuinte/],
      [compra({ itens: [] }), /Adicione um produto/],
    ];
    for (const [corpo, texto] of casos) {
      const r = await emitir(corpo);
      expect(r.status).toBe(422);
      expect(r.corpo.pendencias.map((p: any) => p.texto).join(" ")).toMatch(texto);
    }
    // O fornecedor de outra empresa não existe para esta
    expect((await emitir(compra({ pessoa: { tipo: "FORNECEDOR", id: "fx" } }))).status).toBe(404);
    expect(await proximo()).toBe(numero);
    expect(plug.chamadas).toEqual([]);
  });

  it("fornecedor que também é cliente usa o cadastro do cliente e não aparece duas vezes na remessa", async () => {
    expect((await abrir("COMPRA")).corpo.fornecedores.map((f: any) => f.id).sort()).toEqual(["f1", "f2", "f3"]);
    const a = (await abrir("REMESSA")).corpo;
    expect([a.clientes.map((c: any) => c.id), a.fornecedores.map((f: any) => f.id).sort()]).toEqual([["c1"], ["f1", "f2"]]);
    const r = await emitir(compra({ pessoa: { tipo: "FORNECEDOR", id: "f3" }, itens: [{ ...item, cfop: "2556" }] }));
    expect(r.status).toBe(201);
    expect(await prisma.notaFiscalProduto.findUnique({ where: { id: r.corpo.nota.id } })).toMatchObject({ clienteId: "c1", fornecedorId: "f3", destCpfCnpj: "11222333000181" });
  });

  it("com falha: volta com o que tinha, corrige e vai de novo com o mesmo número, uma vez só", async () => {
    plug.emissao = { status: 400, corpo: { error: { message: "CFOP invalido para a operacao" } } };
    const r = await emitir(compra());
    expect(r.corpo.nota.status).toBe("REJEITADO");
    const id = r.corpo.nota.id, numero = r.corpo.nota.numero, seguinte = await proximo();
    const volta = await corrigir(id);
    expect(volta.corpo.nota).toMatchObject({ ...compra(), serie: 1, numero });
    plug.emissao = null;
    expect((await reenviar(id, remessa())).status).toBe(422);
    const corrigida = compra({ itens: [{ ...item, cfop: "1407" }, { ...item, quantidade: 1 }] });
    const dois = await Promise.all([reenviar(id, corrigida), reenviar(id, corrigida)]);
    expect(dois.map((x) => x.status).sort()).toEqual([200, 409]);
    const n = await prisma.notaFiscalProduto.findUnique({ where: { id }, include: { itens: { orderBy: { ordem: "asc" } } } });
    expect(n).toMatchObject({ numero, tentativa: 1, status: "PROCESSANDO", origem: "COMPRA" });
    expect(n.itens.map((i: any) => i.cfop)).toEqual(["1407", "1556"]);
    expect(await proximo()).toBe(seguinte);
    expect(enviadas().at(-1).idIntegracao).toBe(`${id}-1`);
    expect((await corrigir(id)).status).toBe(409);
  });

  it("a nota da venda não abre por aqui; a avulsa não vai de novo pelo caminho da venda; a prévia sai com o fornecedor", async () => {
    plug.emissao = { status: 400, corpo: { error: { message: "CFOP invalido" } } };
    const { corpo } = await emitir(compra());
    const { reenviarNfeProduto } = await import("@/lib/nfe/emissao-nfe-server");
    await expect(reenviarNfeProduto("e1", corpo.nota.id, null, {})).rejects.toThrow("pela lista de notas");
    const { previaDaNota } = await import("@/lib/nfe/previa-nfe-server");
    expect((await previaDaNota("e1", corpo.nota.id)).bytes.length).toBeGreaterThan(500);
    const { carregarCentralNfe } = await import("@/lib/nfe/central-nfe-server");
    const d = await carregarCentralNfe("e1", { periodo: "todos" });
    expect(d.avulsa).toBe(true);
    expect(d.notas.find((n) => n.id === corpo.nota.id)).toMatchObject({ tipo: "Entrada", origemTipo: "COMPRA", origem: null, atalho: null });
    // Falha do cadastro de quem só é fornecedor: o atalho é a ficha dele, não a de um cliente
    await prisma.notaFiscalProduto.update({ where: { id: corpo.nota.id }, data: { motivo: "IE do destinatario invalida" } });
    expect((await carregarCentralNfe("e1", { periodo: "todos" })).notas.find((n) => n.id === corpo.nota.id)?.atalho).toEqual({ link: "/clientes/fornecedor/f1", rotulo: "Abrir o fornecedor" });
    await prisma.notaFiscalProduto.update({ where: { id: corpo.nota.id }, data: { origem: "RECEITA" } });
    expect((await corrigir(corpo.nota.id)).status).toBe(404);
  });

  it("empresa vizinha e quem não tem Emitir NF-e não passam", async () => {
    const { corpo } = await emitir(compra());
    process.env.NFE_AVULSA_EMPRESAS = "12345678000190,98765432000110";
    logar("u-e2", "e2");
    expect((await corrigir(corpo.nota.id)).status).toBe(404);
    expect((await emitir(compra())).status).toBe(404);
    logar("u-e1", "e1", montarPermissoes({ financeiro: ["visualizar", "fiscal"] }), "OPERADOR");
    for (const r of [await abrir("COMPRA"), await emitir(compra()), await corrigir(corpo.nota.id), await reenviar(corpo.nota.id, compra())]) expect(r.status).toBe(403);
  });

  it("o SQL para a produção roda duas vezes e deixa o banco como o schema", async () => {
    const sql = readFileSync(path.join(RAIZ, "prisma/sql/2027-07-14_nfe_avulsa.sql"), "utf8");
    await prisma.$executeRawUnsafe(`ALTER TABLE "notas_fiscais_produto" DROP COLUMN "fornecedor_id"`);
    const base = URL_PG!.split("?")[0];
    const psql = () => execFileSync("psql", [base, "-v", "ON_ERROR_STOP=1", "-q"], { input: `SET search_path TO "${SCHEMA}";\n${sql}`, stdio: ["pipe", "pipe", "pipe"] });
    psql(); psql();
    const [c] = await prisma.$queryRawUnsafe(`SELECT count(*)::int AS n FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = 'notas_fiscais_produto' AND column_name IN ('fornecedor_id','cliente_id') AND is_nullable = 'YES'`);
    expect(c.n).toBe(2);
    expect((await emitir(compra())).status).toBe(201);
  });
});
