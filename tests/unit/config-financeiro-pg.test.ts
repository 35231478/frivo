/**
 * Configurações do financeiro, nas rotas reais com o Prisma num PostgreSQL real (PlugNotas e Inter falsos):
 *  - NF-e: sem texto da pessoa, a informação complementar é a da natureza escolhida; o texto editado fica, vazio inclusive;
 *    a natureza de Devolução não aparece na emissão, e a venda que a tem não emite sozinha com outra;
 *  - notas recebidas: desligar tira a empresa da rotina e do botão, sem apagar a nota; ligada, a rotina passa por ela;
 *  - Inter: ligar com credencial faltando é recusado e diz o que falta; completa, liga; desligar sempre pode;
 *  - categorias padrão: a operação fora da tela continua gravada e não prende mais a exclusão da categoria.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/postgres" npx vitest run tests/unit/config-financeiro-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_config_financeiro_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/inter-api", () => ({ configurarWebhookInter: vi.fn(async () => undefined), consultarBoletoInter: vi.fn(), testarConexaoInter: vi.fn() }));

const logar = (permissoes: Permissoes = permissoesTotais(), role = "ADMIN") => {
  sessao.atual = { user: { id: "u1", name: "Ana", email: "ana@x.com", empresaId: "e1", role, tecnicoId: null, permissoes } };
};
async function chamar(rota: string, metodo: string, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const res: Response = await mod[metodo](new NextRequest(`http://localhost/api/${rota}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) }));
  return { status: res.status, json: await res.json().catch(() => null) };
}

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Configurações do financeiro (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.PLUGNOTAS_API_TOKEN = "token-sandbox-teste";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total (fictícia)", cnpj: "12345678000190", email: "e@x.com", inscricaoEstadual: "244.555.666.777", estado: "SP" } });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" } });
    await prisma.empresaFiscal.create({ data: {
      empresaId: "e1", status: "ATIVO", ambiente: "HOMOLOGACAO", emitenteAmbiente: "HOMOLOGACAO", emitenteCnpj: "12345678000190", certificadoId: "cert-1",
      regimeTributario: "SIMPLES_NACIONAL", codigoMunicipio: "3509502", municipioNome: "Campinas", municipioUf: "SP", certificadoValidoAte: new Date("2030-01-01"),
      recebidasAtiva: true, recebidasAtivadaEm: new Date("2026-12-01T12:00:00Z"), recebidasErro: "Falha antiga",
    } });
    await prisma.notaRecebida.create({ data: { id: "nr1", empresaId: "e1", tipo: "NFSE", ambiente: "HOMOLOGACAO", chave: "5".repeat(50), numero: "1", emitenteCnpj: "22123456000155", emitenteNome: "Fornecedor Exemplo", dataEmissao: new Date("2026-12-05T12:00:00Z"), valor: 100 } });
    await prisma.cliente.create({ data: {
      id: "c1", empresaId: "e1", nome: "Escola Exemplo (fictícia)", cpfCnpj: "11222333000181", indicadorInscricaoEstadual: "NAO_CONTRIBUINTE", email: "contato@exemplo.com.br",
      endereco: "Rua das Palmeiras", numero: "100", bairro: "Centro", cidade: "Campinas", estado: "SP", cep: "13010000", codigoIbge: "3509502",
    } });
    await prisma.produto.create({ data: { id: "p1", empresaId: "e1", codigo: 12, nome: "Compressor (fictício)", unidade: "un", ncm: "84143011" } });
    await prisma.regraFiscalProduto.create({ data: { empresaId: "e1", nome: "Simples", csosn: "102", observacao: "Optante pelo Simples Nacional." } });
    const nat = (id: string, nome: string, tipo: string, ordem: number, info: string | null) => ({ id, empresaId: "e1", nome, tipo, ordem, cfopDentroEstado: "5102", cfopForaEstado: "6102", consumidorFinal: false, informacoesComplementares: info, ativo: true });
    await prisma.naturezaOperacao.createMany({ data: [nat("nDev", "Devolução de compra", "DEVOLUCAO", 0, null), nat("nVenda", "Venda", "VENDA", 1, "Texto da venda."), nat("nRem", "Remessa", "REMESSA", 2, "Texto da remessa.")] });
    for (const [id, naturezaId] of [["o1", null], ["o2", "nDev"]] as const) {
      await prisma.orcamento.create({ data: { id, empresaId: "e1", clienteId: "c1", codigo: id, nome: "Troca", criadoPorId: "u1", status: "APROVADO", tokenPublico: `t-${id}`, naturezaId, observacaoNota: "Pedido 77." } });
      await prisma.orcamentoProduto.create({ data: { orcamentoId: id, produtoId: "p1", descricao: "Compressor (fictício)", quantidade: 1, valorUnitario: 1800, valorTotal: 1800, ordem: 0 } });
    }
  }, 240_000);
  beforeEach(() => { logar(); vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("sem rede no teste"); })); });
  afterAll(async () => {
    vi.unstubAllGlobals();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const proposta = async (x: object = {}, id = "o1") => (await chamar("fiscal/nfe/proposta", "POST", { origem: { tipo: "ORCAMENTO", id }, ...x })).json;

  it("NF-e: o texto acompanha a natureza; editado fica como está, e apagado sai sem o da natureza", async () => {
    expect((await proposta()).informacoesComplementares).toBe("Texto da venda. Optante pelo Simples Nacional. Pedido 77.");
    expect((await proposta({ naturezaId: "nRem", informacoesComplementares: null })).informacoesComplementares).toBe("Texto da remessa. Optante pelo Simples Nacional. Pedido 77.");
    expect((await proposta({ naturezaId: "nRem", informacoesComplementares: "Meu texto." })).informacoesComplementares).toBe("Meu texto. Optante pelo Simples Nacional.");
    expect((await proposta({ informacoesComplementares: "" })).informacoesComplementares).toBe("Optante pelo Simples Nacional.");
  });

  it("NF-e: Devolução não aparece na emissão; a venda que a tem fica com pendência e não emite; com outra, segue", async () => {
    const p = await proposta({}, "o2");
    expect(p.naturezas.map((n: any) => n.id)).toEqual(["nVenda", "nRem"]);
    expect([p.naturezaId, p.pendencias.map((x: any) => x.texto)]).toEqual(["nVenda", ["A natureza do tipo Devolução não vale na nota da venda. Escolha outra natureza."]]);
    expect((await chamar("fiscal/nfe", "POST", { origem: { tipo: "ORCAMENTO", id: "o2" } })).status).toBe(422);
    expect(await prisma.notaFiscalProduto.count()).toBe(0);
    expect((await proposta({ naturezaId: "nRem" }, "o2")).pendencias).toEqual([]);
    const { vendaParaOFormulario } = await import("@/lib/orcamentos/venda-server");
    expect((await vendaParaOFormulario("e1", { vendedorId: "u1", podeTrocar: true })).naturezas.map((n) => n.id)).toEqual(["nVenda", "nRem"]);
  });

  it("notas recebidas: ligada, a rotina passa pela empresa; desligada, nem a rotina nem o botão, e a nota fica", async () => {
    const srv = await import("@/lib/notas-recebidas/servidor");
    expect((await srv.buscarRecebidasDeTodas()).empresas).toBe(1);
    logar(montarPermissoes({ financeiro: ["visualizar"] }), "OPERADOR");
    expect((await chamar("fiscal/recebidas/ativar", "DELETE")).status).toBe(403);
    logar(montarPermissoes({ financeiro: ["visualizar", "fiscal"] }), "OPERADOR");
    expect((await chamar("fiscal/recebidas/ativar", "DELETE")).status).toBe(200);
    expect(await prisma.empresaFiscal.findUnique({ where: { empresaId: "e1" } })).toMatchObject({ recebidasAtiva: false, recebidasErro: null });
    expect((await srv.buscarRecebidasDeTodas()).empresas).toBe(0);
    expect(await srv.buscarRecebidas("e1", { manual: true })).toMatchObject({ ok: false, motivo: "inativa" });
    expect(await prisma.notaRecebida.count({ where: { empresaId: "e1" } })).toBe(1);
  });

  it("Inter: ligar sem credencial é recusado e diz o que falta; completa, liga; desligar sempre pode", async () => {
    const { criptografar } = await import("@/lib/crypto");
    const inter = () => prisma.integracaoInter.findUnique({ where: { empresaId: "e1" } });
    const r = await chamar("integracoes/inter", "PUT", { ativo: true });
    expect([r.status, r.json.erro]).toEqual([400, "Para ligar, falta Client ID, Client Secret, certificado e chave privada."]);
    expect(await inter()).toBeNull();
    expect((await chamar("integracoes/inter", "PUT", { clientId: "cid" })).status).toBe(200); // salvar aos poucos continua valendo
    await prisma.integracaoInter.update({ where: { empresaId: "e1" }, data: { clientSecret: criptografar("s"), certificado: criptografar("c") } });
    expect((await chamar("integracoes/inter", "PUT", { ativo: true })).json.erro).toBe("Para ligar, falta chave privada.");
    expect((await inter()).ativo).toBe(false);
    await prisma.integracaoInter.update({ where: { empresaId: "e1" }, data: { chavePrivada: criptografar("k") } });
    expect((await chamar("integracoes/inter", "PUT", { ativo: true })).status).toBe(200);
    expect((await inter()).ativo).toBe(true);
    expect((await chamar("integracoes/inter", "PUT", { ativo: false })).status).toBe(200);
    expect((await inter()).ativo).toBe(false);
  });

  it("categorias padrão: salvar a tela não apaga a operação de fora dela, que também não prende a exclusão; a da tela prende", async () => {
    const { OPERACOES_DA_TELA } = await import("@/lib/financeiro/plano-categorias");
    const { usoParaExcluir, excluirCategoria } = await import("@/lib/financeiro/plano-categorias-server");
    await prisma.categoriaFinanceira.createMany({ data: [{ id: "kFrete", empresaId: "e1", nome: "Fretes pagos", tipo: "DESPESA" }, { id: "kTarifa", empresaId: "e1", nome: "Tarifas", tipo: "DESPESA" }] });
    await prisma.categoriaPadrao.create({ data: { empresaId: "e1", operacao: "FRETES_PAGOS", categoriaId: "kFrete" } });
    const padroes = Object.fromEntries(OPERACOES_DA_TELA.map((o) => [o.id, o.id === "TARIFAS" ? "kTarifa" : null]));
    expect((await chamar("categorias-financeiras/padrao", "PUT", { padroes })).json.padroes).toEqual({ FRETES_PAGOS: "kFrete", TARIFAS: "kTarifa" });
    expect((await usoParaExcluir("e1", "kTarifa")).operacoes).toEqual(["Tarifas"]);
    expect(await usoParaExcluir("e1", "kFrete")).toMatchObject({ operacoes: [], uso: { padroes: 0 } });
    expect([await excluirCategoria("e1", "kTarifa"), await excluirCategoria("e1", "kFrete")]).toEqual(["inativada", "excluida"]);
  });
});
