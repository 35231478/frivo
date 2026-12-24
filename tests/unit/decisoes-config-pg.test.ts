/**
 * Decisões 05/12 (PR A, tema "decisoes-config"), com o Prisma real num PostgreSQL real e as rotas de verdade:
 *  - D12: o SQL de produção (prisma/sql/2027-04-10_conta_pagar_motivo_cancelamento.sql) rodado DUAS vezes num schema
 *    com as contas como estão hoje: a coluna nasce vazia e nada existente muda. Pelas rotas: o lote e a conta guardam
 *    o motivo; sem motivo, 400 sem tocar no banco; outra empresa intacta; sem a permissão, 403; o detalhe mostra o
 *    motivo; a cancelada antes fica como está (motivo vazio);
 *  - D4: tabela de preço criada sem o Tipo grava Personalizada; editada sem o Tipo mantém o gravado (Contrato);
 *  - D5: a página pública do QR usa o celular e o site da empresa quando o campo do QR está vazio, o do próprio QR
 *    quando preenchido, e nunca os da outra empresa; a configuração gravada não muda;
 *  - D3: categoria criada sem comportamento grava o padrão da coluna; produto novo em "Peças de reposição" sem Uso é
 *    Material; as categorias que já existem não mudam.
 *
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/decisoes-config-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_decisoes_config_${process.pid}`;
const SCHEMA_SQL = `teste_decisoes_config_sql_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO_SQL = path.join(RAIZ, "prisma/sql/2027-04-10_conta_pagar_motivo_cancelamento.sql");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => null) }));
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: () => {} }));

const FINANCEIRO = montarPermissoes({ financeiro: ["visualizar", "fluxoCaixa"] });
const SO_VE_FINANCEIRO = montarPermissoes({ financeiro: ["visualizar"] });
const logar = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1", id = "uA") => {
  sessao.atual = { user: { id, name: "Ana Gestora", email: `${id}@x.com`, empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};

vi.setConfig({ testTimeout: 90_000 });

async function chamar(rota: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", {
    method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const res: Response = await (mod as any)[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}


/* ───────────────────────── SQL de produção (D12) ───────────────────────── */

function psql(args: string[]) {
  return execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA_SQL} --client_min_messages=warning` },
    encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);

describe.skipIf(!URL_PG)("D12: SQL da coluna motivo_cancelamento (PostgreSQL real)", () => {
  const retrato = () => sql(`SELECT string_agg(concat_ws('|', id, empresa_id, status, observacao, valor_total), ';' ORDER BY id) FROM "contas_pagar"`);
  let antes = "";
  beforeAll(() => {
    execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA_SQL} CASCADE; CREATE SCHEMA ${SCHEMA_SQL};`]);
    sql(`
      CREATE TABLE "contas_pagar" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'PENDENTE',
        "observacao" TEXT, "valor_total" DECIMAL(12,2) NOT NULL);
      INSERT INTO "contas_pagar" VALUES ('cp1', 'e1', 'PENDENTE', NULL, 100), ('cp2', 'e1', 'CANCELADO', 'Cancelada antes', 250.5), ('cp9', 'e2', 'PAGO_TOTAL', NULL, 80);
    `);
    antes = retrato();
    psql(["-f", ARQUIVO_SQL]);
    psql(["-f", ARQUIVO_SQL]); // idempotente
  });
  afterAll(() => { execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA_SQL} CASCADE;`]); });

  it("cria a coluna TEXT, sem padrão e opcional; rodar 2x não duplica", () => {
    const cols = sql(`SELECT concat_ws('|', data_type, is_nullable, COALESCE(column_default, '-')) FROM information_schema.columns WHERE table_schema = '${SCHEMA_SQL}' AND table_name = 'contas_pagar' AND column_name = 'motivo_cancelamento'`);
    expect(cols).toBe("text|YES|-");
    expect(sql(`SELECT count(*) FROM information_schema.columns WHERE table_schema = '${SCHEMA_SQL}' AND table_name = 'contas_pagar'`)).toBe("6");
  });
  it("nada existente muda: as contas (inclusive a cancelada antes) ficam como estavam, com o motivo vazio", () => {
    expect(retrato()).toBe(antes);
    expect(sql(`SELECT count(*) FROM "contas_pagar" WHERE "motivo_cancelamento" IS NOT NULL`)).toBe("0");
  });
});

/* ───────────────────────── Rotas (D3, D4, D5, D12) ───────────────────────── */

describe.skipIf(!URL_PG)("Decisões D3, D4, D5 e D12 pelas rotas (PostgreSQL real)", () => {
  let prisma: any;
  const contaPagar = (id: string) => prisma.contaPagar.findUnique({ where: { id } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["contas-pagar/lote", "contas-pagar/[id]", "contas-pagar/[id]/pular", "cadastros/[entidade]", "cadastros/[entidade]/[id]"]
      .map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Exemplo", cnpj: "12.345.678/0001-90", email: "e@x.com", celular: "(11) 98888-7777", site: "www.climaexemplo.com.br" },
      { id: "e2", nome: "Outra Exemplo", cnpj: "98.765.432/0001-10", email: "o@x.com", celular: "(31) 95555-4444", site: "https://outra.exemplo.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Gestora", email: "ana@x.com", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.com", senha: "x" },
    ] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2" }] });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Hospital Exemplo", cpfCnpj: "1" }, { id: "c9", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "9" }] });
    await prisma.unidade.createMany({ data: [{ id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" }, { id: "un9", empresaId: "e2", clienteId: "c9", nome: "Sede" }] });
    await prisma.equipamento.createMany({ data: [
      { id: "eq1", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", nome: "Split UTI 1", marca: "Daikin", modelo: "FTXS" },
      { id: "eq9", empresaId: "e2", unidadeId: "un9", tipo: "AR_CONDICIONADO_SPLIT", marca: "Outra", modelo: "Z" },
    ] });
    await prisma.qrcode.createMany({ data: [
      { id: "q1", empresaId: "e1", codigo: "QR-1", equipamentoId: "eq1", tokenPublico: "tok-q1" },
      { id: "q9", empresaId: "e2", codigo: "QR-1", equipamentoId: "eq9", tokenPublico: "tok-q9" },
    ] });
    await prisma.contaPagarRecorrencia.create({ data: { id: "r1", empresaId: "e1", descricao: "Aluguel do galpão", favorecidoNome: "Imobiliária Exemplo", diaVencimento: 10, valor: 2500, inicioAno: 2026, inicioMes: 11 } });
  }, 240_000);

  beforeEach(async () => {
    logar();
    await prisma.contaPagar.deleteMany({});
    const base = { fornecedor: "Refrigeração Exemplo", descricao: "Compressor", valorTotal: 900, saldoRestante: 900 };
    await prisma.contaPagar.createMany({ data: [
      { id: "cp1", empresaId: "e1", numero: "CP-1", ...base },
      { id: "cp2", empresaId: "e1", numero: "CP-2", ...base },
      { id: "cpPaga", empresaId: "e1", numero: "CP-3", ...base, valorPago: 900, saldoRestante: 0, status: "PAGO_TOTAL" },
      { id: "cpAntiga", empresaId: "e1", numero: "CP-4", ...base, status: "CANCELADO", observacao: "Cancelada antes do campo" },
      { id: "cpRec", empresaId: "e1", numero: "CP-5", ...base, recorrenciaId: "r1", refAno: 2026, refMes: 12 },
      { id: "cp9", empresaId: "e2", numero: "CP-1", ...base },
    ] });
  });
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`]);
  });

  /* ── D12 ── */

  it("D12 lote: cancelar grava o motivo nas contas; a paga fica de fora; a da outra empresa não é encontrada e fica intacta", async () => {
    logar(FINANCEIRO);
    const r = await chamar("contas-pagar/lote", "POST", { acao: "cancelar", ids: ["cp1", "cp2", "cpPaga", "cp9"], motivo: "  Cobrança em duplicidade " });
    expect(r.status).toBe(200);
    expect(r.json.feitas.map((f: any) => f.id)).toEqual(["cp1", "cp2"]);
    expect(r.json.ignoradas.map((i: any) => i.id).sort()).toEqual(["cp9", "cpPaga"]);
    for (const id of ["cp1", "cp2"]) expect(await contaPagar(id)).toMatchObject({ status: "CANCELADO", motivoCancelamento: "Cobrança em duplicidade" });
    expect(await contaPagar("cpPaga")).toMatchObject({ status: "PAGO_TOTAL", motivoCancelamento: null });
    expect(await contaPagar("cp9")).toMatchObject({ status: "PENDENTE", motivoCancelamento: null });
  });
  it("D12 lote: sem motivo é 400 e nada muda; sem Financeiro › fluxo de caixa é 403", async () => {
    logar(FINANCEIRO);
    const sem = await chamar("contas-pagar/lote", "POST", { acao: "cancelar", ids: ["cp1"], motivo: " " });
    expect([sem.status, sem.json.erro]).toEqual([400, "Informe o motivo do cancelamento."]);
    logar(SO_VE_FINANCEIRO);
    expect((await chamar("contas-pagar/lote", "POST", { acao: "cancelar", ids: ["cp1"], motivo: "Fornecedor desistiu" })).status).toBe(403);
    expect(await contaPagar("cp1")).toMatchObject({ status: "PENDENTE", motivoCancelamento: null });
  });
  it("D12 na conta: o motivo é pedido (400 sem ele, nada muda) e fica guardado", async () => {
    logar(FINANCEIRO);
    const sem = await chamar("contas-pagar/[id]", "DELETE", undefined, { id: "cp1" });
    expect([sem.status, sem.json.erro]).toEqual([400, "Informe o motivo do cancelamento."]);
    expect((await chamar("contas-pagar/[id]", "DELETE", { motivo: "x".repeat(501) }, { id: "cp1" })).status).toBe(400);
    expect(await contaPagar("cp1")).toMatchObject({ status: "PENDENTE", motivoCancelamento: null });
    const ok = await chamar("contas-pagar/[id]", "DELETE", { motivo: " Lançada em duplicidade " }, { id: "cp1" });
    expect(ok.status).toBe(200);
    expect(await contaPagar("cp1")).toMatchObject({ status: "CANCELADO", motivoCancelamento: "Lançada em duplicidade" });
  });
  it("D12 na conta: outra empresa = 404 e intacta; sem permissão = 403; paga = 409", async () => {
    logar(FINANCEIRO, "e2", "uB");
    expect((await chamar("contas-pagar/[id]", "DELETE", { motivo: "Tentativa de fora" }, { id: "cp1" })).status).toBe(404);
    logar(SO_VE_FINANCEIRO);
    expect((await chamar("contas-pagar/[id]", "DELETE", { motivo: "Sem permissão para esta ação. Fale com o administrador." }, { id: "cp1" })).status).toBe(403);
    logar(FINANCEIRO);
    expect((await chamar("contas-pagar/[id]", "DELETE", { motivo: "Já paga" }, { id: "cpPaga" })).status).toBe(409);
    expect(await contaPagar("cp1")).toMatchObject({ status: "PENDENTE", motivoCancelamento: null });
    expect(await contaPagar("cpPaga")).toMatchObject({ status: "PAGO_TOTAL", motivoCancelamento: null });
  });
  it("D12 conta que se repete: o motivo do 'Cancelar conta' fica na ocorrência; sem corpo, só pula como antes", async () => {
    logar(FINANCEIRO);
    expect((await chamar("contas-pagar/[id]/pular", "POST", { motivo: "ok" }, { id: "cpRec" })).status).toBe(400);
    expect((await contaPagar("cpRec")).status).toBe("PENDENTE");
    expect((await chamar("contas-pagar/[id]/pular", "POST", { motivo: "Galpão fechado em dezembro" }, { id: "cpRec" })).status).toBe(200);
    expect(await contaPagar("cpRec")).toMatchObject({ status: "CANCELADO", motivoCancelamento: "Galpão fechado em dezembro" });
    await prisma.contaPagar.update({ where: { id: "cpRec" }, data: { status: "PENDENTE", motivoCancelamento: null } });
    expect((await chamar("contas-pagar/[id]/pular", "POST", undefined, { id: "cpRec" })).status).toBe(200);
    expect(await contaPagar("cpRec")).toMatchObject({ status: "CANCELADO", motivoCancelamento: null });
  });
  it("D12 detalhe: a cancelada com motivo mostra a linha; a cancelada antes do campo fica sem ela", async () => {
    logar(FINANCEIRO);
    await chamar("contas-pagar/[id]", "DELETE", { motivo: "Fornecedor desistiu" }, { id: "cp1" });
    // PR C: o detalhe é o painel da lista; ele mostra "Cancelada: <motivo>" quando o servidor manda o motivo
    // (o desenho está em detalhe-pagar-ui), e aqui vale o que sai do banco para ele
    const { detalheContaPagar } = await import("@/lib/financeiro/conta-pagar-detalhe-server");
    const com = await detalheContaPagar("e1", "cp1", { permissoes: FINANCEIRO, role: "OPERADOR" });
    expect(com).toMatchObject({ status: "CANCELADO", motivoCancelamento: "Fornecedor desistiu" });
    const antiga = await detalheContaPagar("e1", "cpAntiga", { permissoes: FINANCEIRO, role: "OPERADOR" });
    expect(antiga).toMatchObject({ status: "CANCELADO", motivoCancelamento: null });
    // a rota do painel: quem só vê o financeiro lê; de outra empresa, 404
    logar(SO_VE_FINANCEIRO);
    const rota = await chamar("contas-pagar/[id]/detalhe", "GET", undefined, { id: "cp1" });
    expect(rota.status).toBe(200);
    expect(rota.json).toMatchObject({ id: "cp1", motivoCancelamento: "Fornecedor desistiu" });
    logar(FINANCEIRO, "e2", "uB");
    expect((await chamar("contas-pagar/[id]/detalhe", "GET", undefined, { id: "cp1" })).status).toBe(404);
    expect(await contaPagar("cpAntiga")).toMatchObject({ status: "CANCELADO", observacao: "Cancelada antes do campo", motivoCancelamento: null });
  });
  it("PR E: a rota do Editar empilhado dá os MESMOS dados da página; cancelada = 409 com o motivo; paga abre travada; só ver = 403; outra empresa = 404", async () => {
    logar(FINANCEIRO);
    const r = await chamar("contas-pagar/[id]/editar", "GET", undefined, { id: "cp1" });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ titulo: "Editar lançamento", subtitulo: "Refrigeração Exemplo" });
    expect(r.json.conta).toMatchObject({ id: "cp1", numero: "CP-1", descricao: "Compressor", valorTotal: 900, valorPago: 0, fornecedorTexto: "Refrigeração Exemplo", rateio: [] });
    const { dadosDoEditarPagar } = await import("@/lib/financeiro/conta-pagar-editar-server");
    expect(await dadosDoEditarPagar("e1", "cp1", { permissoes: FINANCEIRO, role: "OPERADOR" })).toEqual(r.json);
    const fechada = await chamar("contas-pagar/[id]/editar", "GET", undefined, { id: "cpAntiga" });
    expect(fechada.status).toBe(409);
    expect(fechada.json.erro).toBeTruthy();
    // A paga abre: a tela libera só a categoria, a competência e o centro de custo
    expect(r.json.conta.paga).toBe(false);
    expect((await chamar("contas-pagar/[id]/editar", "GET", undefined, { id: "cpPaga" })).json.conta).toMatchObject({ id: "cpPaga", paga: true });
    logar(SO_VE_FINANCEIRO);
    expect((await chamar("contas-pagar/[id]/editar", "GET", undefined, { id: "cp1" })).status).toBe(403);
    logar(FINANCEIRO, "e2", "uB");
    expect((await chamar("contas-pagar/[id]/editar", "GET", undefined, { id: "cp1" })).status).toBe(404);
  });

  /* ── D4 ── */

  it("D4: tabela criada sem o Tipo grava Personalizada; a editada sem o Tipo mantém Contrato; outra empresa = 404; só visualizar = 403", async () => {
    const nova = await chamar("cadastros/[entidade]", "POST", { nome: "Tabela Belma", descricao: null, precosBloqueados: false, itens: [] }, { entidade: "tabelas-preco" });
    expect(nova.status).toBe(201);
    expect((await prisma.tabelaPreco.findUnique({ where: { id: nova.json.id } })).tipo).toBe("PERSONALIZADA");

    await prisma.tabelaPreco.create({ data: { id: "tbContrato", empresaId: "e1", nome: "Contrato Hospital", tipo: "CONTRATO" } });
    const ed = await chamar("cadastros/[entidade]/[id]", "PATCH", { nome: "Contrato Hospital 2027", descricao: null, precosBloqueados: false, itens: [] }, { entidade: "tabelas-preco", id: "tbContrato" });
    expect(ed.status).toBe(200);
    expect(await prisma.tabelaPreco.findUnique({ where: { id: "tbContrato" } })).toMatchObject({ nome: "Contrato Hospital 2027", tipo: "CONTRATO" });

    logar(permissoesTotais(), "e2", "uB");
    expect((await chamar("cadastros/[entidade]/[id]", "PATCH", { nome: "Invasão" }, { entidade: "tabelas-preco", id: "tbContrato" })).status).toBe(404);
    logar(montarPermissoes({ configuracoes: ["visualizar"] }));
    expect((await chamar("cadastros/[entidade]", "POST", { nome: "Sem permissão para esta ação. Fale com o administrador." }, { entidade: "tabelas-preco" })).status).toBe(403);
    expect((await prisma.tabelaPreco.findUnique({ where: { id: "tbContrato" } })).nome).toBe("Contrato Hospital 2027");
  });

  /* ── D5 ── */

  it("D5: página pública com o QR vazio usa o celular e o site da empresa (nunca os da outra); preenchido, o do QR; a configuração gravada não muda", async () => {
    const { default: QrPublicoPage } = await import("@/app/(publico)/qr/[token]/page");
    const botoes = async (token: string) => ((await QrPublicoPage({ params: Promise.resolve({ token }) })) as any).props.dados.botoes;

    expect(await botoes("tok-q1")).toMatchObject({ whatsapp: "https://wa.me/5511988887777", site: "https://www.climaexemplo.com.br" });
    expect(await botoes("tok-q9")).toMatchObject({ whatsapp: "https://wa.me/5531955554444", site: "https://outra.exemplo.com" });

    const proprio = { whatsappNumero: "(21) 97777-6666", linkSite: "https://qr.climaexemplo.com.br" };
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { qrConfig: proprio } });
    expect(await botoes("tok-q1")).toMatchObject({ whatsapp: "https://wa.me/5521977776666", site: "https://qr.climaexemplo.com.br" });
    expect((await prisma.configuracao.findUnique({ where: { empresaId: "e1" } })).qrConfig).toEqual(proprio);

    // Botão do WhatsApp desligado: continua sem botão, mesmo com o celular da empresa
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { qrConfig: { botaoWhatsapp: false } } });
    expect((await botoes("tok-q1")).whatsapp).toBeNull();

    // Empresa sem celular nem site e QR vazio: sem os dois botões
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { qrConfig: {} } });
    await prisma.empresa.update({ where: { id: "e1" }, data: { celular: null, site: null } });
    expect(await botoes("tok-q1")).toMatchObject({ whatsapp: null, site: null });
    await prisma.empresa.update({ where: { id: "e1" }, data: { celular: "(11) 98888-7777", site: "www.climaexemplo.com.br" } });
  });
  it("D5: a configuração do QR (tela) recebe o padrão da empresa da sessão", async () => {
    const { getContatoDaEmpresaQr } = await import("@/lib/qr-config");
    expect(await getContatoDaEmpresaQr("e1")).toEqual({ whatsapp: "(11) 98888-7777", site: "www.climaexemplo.com.br" });
    expect(await getContatoDaEmpresaQr("e2")).toEqual({ whatsapp: "(31) 95555-4444", site: "https://outra.exemplo.com" });
    expect(await getContatoDaEmpresaQr("nao-existe")).toEqual({ whatsapp: "", site: "" });
  });

  /* ── D3 ── */

  it("D3: categoria nova sem comportamento grava o padrão da coluna; produto novo em 'Peças de reposição' sem Uso é Material; as categorias existentes não mudam", async () => {
    const lista = await chamar("cadastros/[entidade]", "GET", undefined, { entidade: "categorias-produto" }); // seed das duas
    expect(lista.status).toBe(200);
    const antes = await prisma.categoriaProduto.findMany({ where: { empresaId: "e1" }, orderBy: { nome: "asc" }, select: { id: true, nome: true, comportamento: true } });
    expect(antes.map((c: any) => [c.nome, c.comportamento])).toEqual([["Materiais de instalação/consumo", "INCLUSO_NO_SERVICO"], ["Peças de reposição", "VENDA_A_PARTE"]]);

    const nova = await chamar("cadastros/[entidade]", "POST", { nome: "Consumíveis de obra" }, { entidade: "categorias-produto" });
    expect(nova.status).toBe(201);
    expect((await prisma.categoriaProduto.findUnique({ where: { id: nova.json.id } })).comportamento).toBe("INCLUSO_NO_SERVICO");

    const pecas = antes.find((c: any) => c.nome === "Peças de reposição");
    const prod = await chamar("cadastros/[entidade]", "POST", { nome: "Compressor 1/4", unidade: "un", categoriaProdutoId: pecas.id }, { entidade: "produtos" });
    expect(prod.status).toBe(201);
    expect((await prisma.produto.findUnique({ where: { id: prod.json.id } })).uso).toBe("MATERIAL");
    const peca = await chamar("cadastros/[entidade]", "POST", { nome: "Placa eletrônica", unidade: "un", categoriaProdutoId: pecas.id, uso: "PECA" }, { entidade: "produtos" });
    expect((await prisma.produto.findUnique({ where: { id: peca.json.id } })).uso).toBe("PECA");

    const depois = await prisma.categoriaProduto.findMany({ where: { id: { in: antes.map((c: any) => c.id) } }, orderBy: { nome: "asc" }, select: { id: true, nome: true, comportamento: true } });
    expect(depois).toEqual(antes);
  });
});
