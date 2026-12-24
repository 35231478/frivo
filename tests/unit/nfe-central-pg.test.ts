/**
 * NF-e de produto (PR5): arquivos, e-mail e a aba NF-e da central de notas — PlugNotas sandbox FALSO no fetch, Prisma
 * real num PostgreSQL real, pelas rotas e pela página de verdade. Prova:
 *  - arquivos: só da nota autorizada; os bytes vêm do PlugNotas com o tipo e o nome certos; o cancelamento só da
 *    cancelada; sem Fiscal nem Emitir NF-e = 403; de outra empresa = 404;
 *  - e-mail: sugere os e-mails de cobrança do cliente; envia aos digitados pelo PlugNotas e registra no histórico;
 *    e-mail inválido e nota não emitida são recusados sem enviar; só com Emitir NF-e;
 *  - aba NF-e: cartões (PR7: Canceladas, Pendentes = em transmissão e com falha, Emitidas, Total do período),
 *    filtro pelo cartão, busca, o motivo da falha com o atalho, "Em aberto" (orçamentos aprovados com produtos sem
 *    NF-e viva); a outra empresa não aparece; a página abre a aba;
 *  - PR7: a configuração em 3 passos lida do banco; a planilha (Excel e CSV) com os filtros, só da empresa e só com
 *    Fiscal ou Emitir NF-e.
 *
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/postgres" npx vitest run tests/unit/nfe-central-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_nfe_central_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const SANDBOX = "https://api.sandbox.plugnotas.com.br";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`REDIRECT ${url}`); }, notFound: () => { throw new Error("NOT_FOUND"); } }));
const logar = (id: string, empresaId: string, quem: "tudo" | "fiscal" | "nada" = "tudo") => {
  sessao.atual = { user: {
    id, name: id, email: `${id}@x.com`, empresaId, role: quem === "tudo" ? "ADMIN" : "OPERADOR", tecnicoId: null,
    permissoes: quem === "tudo" ? permissoesTotais() : quem === "fiscal" ? montarPermissoes({ financeiro: ["visualizar", "fiscal"] }) : montarPermissoes({ financeiro: ["visualizar"] }),
  } };
};

const plug = { chamadas: [] as { metodo: string; caminho: string; json?: any }[], emailFalha: false };
function instalarPlug() {
  vi.stubGlobal("fetch", async (entrada: string | URL, init: RequestInit = {}) => {
    const url = String(entrada);
    if (!url.startsWith(SANDBOX)) return new Response("{}", { status: 404 });
    const caminho = url.slice(SANDBOX.length);
    const metodo = String(init.method ?? "GET");
    plug.chamadas.push({ metodo, caminho, json: typeof init.body === "string" ? JSON.parse(init.body) : undefined });
    if (caminho.endsWith("/pdf")) return new Response(new Uint8Array([37, 80, 68, 70, 45]), { status: 200, headers: { "content-type": "application/pdf" } });
    if (caminho.endsWith("/xml")) return new Response("<nfeProc/>", { status: 200, headers: { "content-type": "application/xml" } });
    if (caminho.endsWith("/email")) return plug.emailFalha ? new Response(JSON.stringify({ error: { message: "Destinatário recusado pelo servidor de e-mail" } }), { status: 400 }) : new Response(JSON.stringify({ message: "ok" }), { status: 200 });
    return new Response("{}", { status: 200 });
  });
}

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("NF-e de produto: arquivos, e-mail e aba NF-e (PostgreSQL real)", () => {
  let prisma: any;
  let arquivo: typeof import("@/app/api/fiscal/nfe/[id]/arquivo/route");
  let email: typeof import("@/app/api/fiscal/nfe/[id]/email/route");
  let central: typeof import("@/lib/nfe/central-nfe-server");
  let exportar: typeof import("@/app/api/fiscal/nfe/exportar/route");
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
  const baixar = async (id: string, tipo: string) => {
    const r = await arquivo.GET(new NextRequest(`http://localhost/api/fiscal/nfe/${id}/arquivo?tipo=${tipo}`), ctx(id));
    return { status: r.status, tipo: r.headers.get("content-type"), disp: r.headers.get("content-disposition"), corpo: r.headers.get("content-type")?.includes("json") ? await r.json() : new Uint8Array(await r.arrayBuffer()) };
  };
  const enviar = async (id: string, para: unknown) => {
    const r = await email.POST(new Request("http://localhost/x", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ para }) }), ctx(id));
    return { status: r.status, corpo: await r.json() };
  };
  let seq = 0;
  const nota = async (extra: Record<string, unknown> = {}, empresaId = "e1", clienteId = "c1") => {
    const id = `n${++seq}`;
    await prisma.notaFiscalProduto.create({ data: {
      id, empresaId, clienteId, origem: "ORCAMENTO", naturezaNome: "Venda", serie: 1, numero: seq, destCpfCnpj: "11222333000181",
      destNome: `Escola Exemplo ${seq} (fictícia)`, destIndicadorIe: 9, destUf: "SP", valorProdutos: 100 * seq, valorTotal: 100 * seq,
      status: "CONCLUIDO", plugnotasId: `pn-${id}`, autorizadaEm: new Date("2026-12-10T12:00:00Z"), criadoEm: new Date("2026-12-10T12:00:00Z"), ...extra,
    } });
    return id;
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    process.env.PLUGNOTAS_API_TOKEN = "token-sandbox-teste";
    delete process.env.PLUGNOTAS_API_URL;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    arquivo = await import("@/app/api/fiscal/nfe/[id]/arquivo/route");
    email = await import("@/app/api/fiscal/nfe/[id]/email/route");
    central = await import("@/lib/nfe/central-nfe-server");
    exportar = await import("@/app/api/fiscal/nfe/exportar/route");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total (fictícia)", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x", role: "ADMIN" },
      { id: "u2", empresaId: "e2", nome: "Bia", email: "b@x.com", senha: "x", role: "ADMIN" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Escola Técnica Exemplo (fictícia)", cpfCnpj: "11222333000181", email: "geral@escola.exemplo", emailsFaturamento: ["financeiro@escola.exemplo", "compras@escola.exemplo"] },
      { id: "c2", empresaId: "e2", nome: "Cliente da outra (fictícia)", cpfCnpj: "11444777000161" },
    ] });
    await prisma.produto.create({ data: { id: "p1", empresaId: "e1", codigo: 1, nome: "Compressor (fictício)", unidade: "un", ncm: "84143011" } });
    const orc = (id: string, status = "APROVADO") => ({ id, empresaId: "e1", clienteId: "c1", codigo: id.toUpperCase(), nome: `Venda ${id}`, criadoPorId: "u1", status, tokenPublico: `tok-${id}`, totalProdutos: 500 });
    await prisma.orcamento.createMany({ data: [orc("orcsem"), orc("orccom"), orc("orcrasc", "RASCUNHO"), orc("orccanc")] });
    await prisma.orcamentoProduto.createMany({ data: ["orcsem", "orccom", "orcrasc", "orccanc"].map((o) => ({ orcamentoId: o, produtoId: "p1", descricao: "Compressor", quantidade: 1, valorUnitario: 500, valorTotal: 500, ordem: 0 })) });
  });
  afterAll(async () => {
    vi.unstubAllGlobals();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });
  beforeEach(() => { plug.chamadas = []; plug.emailFalha = false; instalarPlug(); logar("u1", "e1"); });

  it("arquivos: bytes do PlugNotas com tipo e nome; só autorizada; cancelamento só da cancelada", async () => {
    const id = await nota();
    const pdf = await baixar(id, "pdf");
    expect(pdf).toMatchObject({ status: 200, tipo: "application/pdf", disp: `inline; filename="danfe-001-${String(seq).padStart(9, "0")}.pdf"` });
    expect(Array.from(pdf.corpo as Uint8Array)).toEqual([37, 80, 68, 70, 45]);
    expect(plug.chamadas[0]).toMatchObject({ metodo: "GET", caminho: `/nfe/pn-${id}/pdf` });
    const xml = await baixar(id, "xml");
    expect(xml).toMatchObject({ status: 200, tipo: "application/xml", disp: expect.stringMatching(/^attachment; filename="nfe-001-/) });
    expect(await baixar(id, "cancelamento-xml")).toMatchObject({ status: 409, corpo: { erro: "A nota não foi cancelada." } });
    expect((await baixar(id, "outro")).status).toBe(400);
    const processando = await nota({ status: "PROCESSANDO", autorizadaEm: null });
    expect((await baixar(processando, "pdf")).status).toBe(409);
    const cancelada = await nota({ status: "CANCELADO", cancelamentoStatus: "CONCLUIDO" });
    expect((await baixar(cancelada, "cancelamento-xml")).status).toBe(200);
    expect(plug.chamadas.map((c) => c.caminho)).toEqual([`/nfe/pn-${id}/pdf`, `/nfe/pn-${id}/xml`, `/nfe/pn-${cancelada}/cancelamento/xml`]);
  });

  it("arquivos: Fiscal baixa; sem Fiscal nem Emitir NF-e = 403; outra empresa = 404", async () => {
    const id = await nota();
    logar("u9", "e1", "fiscal");
    expect((await baixar(id, "pdf")).status).toBe(200);
    logar("u8", "e1", "nada");
    expect((await baixar(id, "pdf")).status).toBe(403);
    logar("u2", "e2");
    expect((await baixar(id, "pdf")).status).toBe(404);
  });

  it("e-mail: sugere os e-mails de cobrança; envia aos digitados e registra; inválido e não emitida recusados", async () => {
    const id = await nota({ destEmail: "nota@escola.exemplo" });
    const g = await email.GET(new Request("http://localhost/x"), ctx(id));
    expect(await g.json()).toMatchObject({ sugeridos: ["financeiro@escola.exemplo", "compras@escola.exemplo", "nota@escola.exemplo"], envios: [] });
    expect(await enviar(id, "financeiro@escola.exemplo; x@")).toMatchObject({ status: 400, corpo: { erro: "E-mail inválido: x@." } });
    expect((await enviar(id, "")).status).toBe(400);
    expect(plug.chamadas).toHaveLength(0);
    const r = await enviar(id, "Financeiro@escola.exemplo, compras@escola.exemplo");
    expect(r).toMatchObject({ status: 200, corpo: { para: ["financeiro@escola.exemplo", "compras@escola.exemplo"] } });
    expect(plug.chamadas[0]).toMatchObject({ metodo: "POST", caminho: `/nfe/pn-${id}/email`, json: { destinatarios: ["financeiro@escola.exemplo", "compras@escola.exemplo"] } });
    const ev = await prisma.notaFiscalProdutoEvento.findMany({ where: { notaId: id, tipo: "EMAIL" } });
    expect(ev).toMatchObject([{ status: "ENVIADO", usuarioId: "u1", mensagem: "financeiro@escola.exemplo, compras@escola.exemplo" }]);
    expect((await (await email.GET(new Request("http://localhost/x"), ctx(id))).json()).envios).toHaveLength(1);
    // recusa do PlugNotas: erro legível e registrado
    plug.emailFalha = true;
    expect(await enviar(id, "financeiro@escola.exemplo")).toMatchObject({ status: 422, corpo: { erro: expect.stringMatching(/recusado/) } });
    expect(await prisma.notaFiscalProdutoEvento.count({ where: { notaId: id, tipo: "EMAIL", status: "ERRO" } })).toBe(1);
    const rejeitada = await nota({ status: "REJEITADO", autorizadaEm: null });
    expect((await enviar(rejeitada, "financeiro@escola.exemplo")).status).toBe(409);
  });

  it("e-mail: só com Emitir NF-e; outra empresa = 404", async () => {
    const id = await nota();
    logar("u9", "e1", "fiscal");
    expect((await enviar(id, "financeiro@escola.exemplo")).status).toBe(403);
    logar("u2", "e2");
    expect((await enviar(id, "financeiro@escola.exemplo")).status).toBe(404);
    expect(plug.chamadas).toHaveLength(0);
  });

  it("aba NF-e: cartões, filtro, busca, motivo com atalho e Em aberto; a outra empresa não aparece", async () => {
    await prisma.notaFiscalProduto.deleteMany({});
    const emitida = await nota({ orcamentoId: "orccom" });
    await nota({ status: "REJEITADO", autorizadaEm: null, motivo: "Rejeição 778: Informado NCM inexistente", orcamentoId: "orccanc" });
    await nota({ status: "CANCELADO", orcamentoId: "orccanc" });
    await nota({ status: "PROCESSANDO", autorizadaEm: null });
    await nota({}, "e2", "c2");
    const sp = { periodo: "todos" };
    const d = await central.carregarCentralNfe("e1", sp);
    expect(d.resumo).toMatchObject({ emitidas: { q: 1 }, falha: { q: 1 }, canceladas: { q: 1 }, transmissao: { q: 1 } });
    // PR7: Pendentes = em transmissão + com falha; Total = todas as notas do período, canceladas inclusive
    expect(d.resumo.pendentes).toEqual({ q: 2, v: d.resumo.transmissao.v + d.resumo.falha.v });
    expect(d.resumo.total).toEqual({ q: 4, v: d.resumo.pendentes.v + d.resumo.emitidas.v + d.resumo.canceladas.v });
    // Em aberto: orcsem (sem nota) e orccanc (só falha e cancelada); orccom tem a emitida; rascunho não conta
    expect(d.resumo.aberto).toEqual({ q: 2, v: 1000 });
    expect((await central.carregarCentralNfe("e1", { ...sp, situacao: "pendentes" })).notas.map((n) => n.status).sort()).toEqual(["PROCESSANDO", "REJEITADO"]);
    expect(d.total).toBe(4);
    const falha = await central.carregarCentralNfe("e1", { ...sp, situacao: "falha" });
    expect(falha.notas).toHaveLength(1);
    expect(falha.notas[0]).toMatchObject({ motivo: expect.stringMatching(/NCM/), atalho: { link: "/configuracoes/nfe-produto" }, origem: { rotulo: "ORCCANC", link: "/orcamentos/orccanc?aba=cobranca" } });
    const pend = await central.carregarCentralNfe("e1", { ...sp, situacao: "aberto" });
    expect(pend.pendentes.map((o) => o.codigo).sort()).toEqual(["ORCCANC", "ORCSEM"]);
    expect(pend.notas).toEqual([]);
    const busca = await central.carregarCentralNfe("e1", { ...sp, q: "ORCCOM" });
    expect(busca.notas.map((n) => n.id)).toEqual([emitida]);
    expect(busca.notas[0].temArquivos).toBe(true);
    expect(busca.notas[0]).toMatchObject({ tipo: "Saída", naturezaNome: "Venda", correcoes: [] });
    expect(JSON.stringify(d)).not.toContain("pn-");
    // PR6: produtos sem NCM só dos orçamentos pendentes (o do orçamento com NF-e emitida e o do rascunho não contam)
    expect(d.semNcm).toBe(0);
    await prisma.produto.createMany({ data: [
      { id: "pSem1", empresaId: "e1", codigo: 2, nome: "Filtro sem NCM (fictício)", unidade: "un" },
      { id: "pSem2", empresaId: "e1", codigo: 3, nome: "Suporte sem NCM (fictício)", unidade: "un" },
    ] });
    await prisma.orcamentoProduto.createMany({ data: [
      { orcamentoId: "orcsem", produtoId: "pSem1", descricao: "Filtro", quantidade: 1, valorUnitario: 10, valorTotal: 10, ordem: 1 },
      { orcamentoId: "orccanc", produtoId: "pSem1", descricao: "Filtro", quantidade: 1, valorUnitario: 10, valorTotal: 10, ordem: 1 },
      { orcamentoId: "orccom", produtoId: "pSem2", descricao: "Suporte", quantidade: 1, valorUnitario: 10, valorTotal: 10, ordem: 1 },
      { orcamentoId: "orcrasc", produtoId: "pSem2", descricao: "Suporte", quantidade: 1, valorUnitario: 10, valorTotal: 10, ordem: 1 },
    ] });
    expect((await central.carregarCentralNfe("e1", sp)).semNcm).toBe(1);
    expect((await central.carregarCentralNfe("e2", sp)).semNcm).toBe(0);
    const outra = await central.carregarCentralNfe("e2", sp);
    expect(outra.total).toBe(1);
    expect(outra.resumo.aberto.q).toBe(0);
  });

  it("configuração em 3 passos: o que falta e, configurada, o resumo de cada passo", async () => {
    const agora = new Date("2026-12-22T12:00:00Z");
    let passos = await central.configuracaoNfe("e1", agora);
    expect(passos.map((p) => [p.id, p.ok, p.texto])).toEqual([
      ["empresa", false, "A empresa ainda não está ativa como emitente."],
      ["ie-numeracao", false, "Falta a inscrição estadual."],
      ["certificado", false, "Envie o certificado A1."],
    ]);
    await prisma.empresa.update({ where: { id: "e1" }, data: { inscricaoEstadual: "110.042.490.114" } });
    await prisma.empresaFiscal.create({ data: {
      empresaId: "e1", status: "ATIVO", emitenteCnpj: "12345678000190", regimeTributario: "SIMPLES_NACIONAL", municipioUf: "SP",
      certificadoValidoAte: new Date("2027-03-12T12:00:00Z"),
    } });
    passos = await central.configuracaoNfe("e1", agora);
    expect(passos[1]).toMatchObject({ ok: false, texto: "Falta a série da NF-e.", link: "/configuracoes/nfe-produto" });
    await prisma.nfeSerie.create({ data: { empresaId: "e1", nome: "Série 1", serie: 1, proximoNumero: 15, padrao: true } });
    await prisma.nfeSerie.create({ data: { empresaId: "e2", nome: "Série 9", serie: 9, proximoNumero: 99, padrao: true } });
    passos = await central.configuracaoNfe("e1", agora);
    expect(passos.map((p) => [p.ok, p.texto])).toEqual([
      [true, "CNPJ 12.345.678/0001-90 · Simples Nacional · SP"],
      [true, "IE 110042490114 · Série 001, próxima nota 15"],
      [true, "A1 válido até 12/03/2027"],
    ]);
    expect((await central.configuracaoNfe("e1", new Date("2027-04-01T12:00:00Z")))[2]).toMatchObject({ ok: false, texto: "O certificado venceu em 12/03/2027." });
    expect((await central.carregarCentralNfe("e1", { periodo: "todos" }, agora)).passos.every((p) => p.ok)).toBe(true);
    expect((await central.configuracaoNfe("e2", agora))[0].ok).toBe(false);
  });

  it("planilha: Excel e CSV com os filtros da tela, só a empresa da sessão; sem Fiscal nem Emitir NF-e = 403", async () => {
    const baixarPlanilha = (qs: string) => exportar.GET(new NextRequest(`http://localhost/api/fiscal/nfe/exportar?${qs}`));
    const csv = await baixarPlanilha("periodo=todos&formato=csv");
    expect(csv.status).toBe(200);
    expect(csv.headers.get("content-type")).toMatch(/text\/csv/);
    expect(csv.headers.get("content-disposition")).toMatch(/notas-fiscais-produto-.*\.csv/);
    const texto = (await csv.text()).replace(/^\uFEFF/, "");
    const linhas = texto.trim().split("\r\n");
    expect(linhas[0]).toBe("Série;NF;Emissão;Cliente/Fornecedor;CPF/CNPJ;Tipo;Natureza;Situação;Valor (R$);Chave de acesso;Venda");
    expect(linhas).toHaveLength(5);
    expect(texto).not.toContain("Cliente da outra");
    expect(texto).toMatch(/;Saída;Venda;Falha na emissão;/);
    const soFalha = (await (await baixarPlanilha("periodo=todos&formato=csv&situacao=falha")).text()).trim().split("\r\n");
    expect(soFalha).toHaveLength(2);
    expect(soFalha[1]).toMatch(/ORCCANC$/);
    const xlsx = await baixarPlanilha("periodo=todos");
    expect(xlsx.headers.get("content-type")).toMatch(/spreadsheetml/);
    const bytes = new Uint8Array(await xlsx.arrayBuffer());
    expect([bytes[0], bytes[1]]).toEqual([0x50, 0x4b]);
    logar("u9", "e1", "fiscal");
    expect((await baixarPlanilha("periodo=todos&formato=csv")).status).toBe(200);
    logar("u8", "e1", "nada");
    expect((await baixarPlanilha("periodo=todos&formato=csv")).status).toBe(403);
  });

  it("página: ?tipo=nfe abre a aba NF-e; sem Fiscal vai para sem-permissão", async () => {
    vi.doMock("@/lib/modulos/pagina", () => ({ exigirModuloNaPagina: async () => sessao.atual }));
    const pagina = await import("@/app/(dashboard)/financeiro/notas-fiscais/page");
    const el: any = await pagina.default({ searchParams: Promise.resolve({ tipo: "nfe", periodo: "todos" }) });
    const filhos = el.props.children;
    expect(filhos[0].props.atual).toBe("nfe");
    expect(filhos[1].props.dados.resumo.emitidas.q).toBe(1);
    logar("u8", "e1", "nada");
    await expect(pagina.default({ searchParams: Promise.resolve({ tipo: "nfe" }) })).rejects.toThrow("REDIRECT /sem-permissao");
  });

  it("o período da NF-e é o da autorização, como a coluna Data; sem ela, o do envio (a NFS-e é que segue a emissão)", async () => {
    await prisma.notaFiscalProduto.deleteMany({});
    const virou = await nota({ criadoEm: new Date("2026-10-31T23:00:00Z"), autorizadaEm: new Date("2026-11-02T12:00:00Z") });
    const espera = await nota({ status: "PROCESSANDO", criadoEm: new Date("2026-10-31T12:00:00Z"), autorizadaEm: null });
    const doMes = async (mes: string) => { const d = await central.carregarCentralNfe("e1", { mes }); return [d.notas.map((n) => n.id), d.resumo.total.q]; };
    expect(await doMes("2026-10")).toEqual([[espera], 1]);
    expect(await doMes("2026-11")).toEqual([[virou], 1]);
  });
});
