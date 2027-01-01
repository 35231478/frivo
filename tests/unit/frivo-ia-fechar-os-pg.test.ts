/**
 * Frivo IA, "Fechar a OS falando", no PostgreSQL real: o pedido vira um cartão com os passos, e o Confirmar grava cada
 * passo pela rota da tela dele. O que se prova:
 *  1. preparar não grava e nada sai; o que falta aparece no próprio passo; cliente, OS e material parecidos viram pergunta;
 *  2. Confirmar grava só o que ficou marcado, com as quantidades e o vencimento do cartão, uma vez só, até em paralelo;
 *  3. um passo que falha não derruba os outros, o cartão diz o que saiu e o que faltou, e nada se repete;
 *  4. permissão, empresa e escolha fora do selo: recusadas antes de gravar.
 * O banco, o PlugNotas e o e-mail são falsos: nenhuma chamada sai.
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/frivo-ia-fechar-os-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { criptografar } from "@/lib/crypto";
import { PRESETS, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { liquidoDoBoleto, montarEdicao, valorDaFatura, type EdicaoFechar, type FormularioFechar } from "@/lib/ia/fechar-os";
import { AGORA, novaOs, semearFecharOs, type NovaOs } from "./helpers/prova-ia/semente-fechar-os";
import { modeloSimulado } from "./helpers/prova-ia/modelo-simulado";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ia_fechar_os_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const HOJE = "2026-12-15";
vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/eventos", async (orig) => ({ ...(await orig<typeof import("@/lib/push/eventos")>()), agendarPush: () => {} }));
const inter = vi.hoisted(() => ({ falha: null as string | null, emitidos: [] as any[] }));
vi.mock("@/lib/inter-api", async (orig) => ({
  ...(await orig<typeof import("@/lib/inter-api")>()),
  carregarConfigInter: vi.fn(async () => ({ ativo: true, config: {} })),
  emitirBoletoInter: vi.fn(async (_e: string, d: any) => {
    if (inter.falha) throw new Error(inter.falha);
    inter.emitidos.push(d);
    const n = inter.emitidos.length;
    return { codigoSolicitacao: `cs-${n}`, nossoNumero: `nn-${n}`, codigoBarras: `0779${n}`, linhaDigitavel: `0779 ${n}` };
  }),
  consultarBoletoInter: vi.fn(async () => ({})),
  baixarPdfBoletoInter: vi.fn(async () => Buffer.from("%PDF-1.4 boleto").toString("base64")),
}));
const correio = vi.hoisted(() => ({ enviados: [] as any[], falha: null as string | null }));
vi.mock("resend", () => ({ Resend: class { emails = { send: async (m: any) => { if (correio.falha) return { error: { message: correio.falha } }; correio.enviados.push(m); return { data: { id: "1" } }; } }; } }));
const pn = vi.hoisted(() => ({ envios: [] as any[], falha: false }));
const resposta = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
async function fetchFalso(entrada: string | URL, init?: RequestInit) {
  const url = String(entrada);
  if (url.startsWith("https://viacep.com.br/")) return resposta(200, { ibge: "5220454", localidade: "Senador Canedo", uf: "GO" });
  if ((init?.method ?? "GET") === "POST" && url.endsWith("/nfse")) {
    if (pn.falha) return resposta(400, { error: { message: "Serviço recusado pela prefeitura" } });
    const corpo = JSON.parse(String(init!.body));
    pn.envios.push(...corpo);
    return resposta(200, { documents: corpo.map((n: any, i: number) => ({ idIntegracao: n.idIntegracao, prestador: n.prestador.cpfCnpj, id: `pn-${i}` })), message: "Em processamento", protocol: "prot-1" });
  }
  return resposta(404, { error: { message: "rota desconhecida" } });
}

const limpa = (s: string) => s.replace(/\u00a0/g, " ");

describe.skipIf(!URL_PG)("Frivo IA: Fechar a OS falando (PostgreSQL real)", () => {
  let prisma: any;
  const segredoAntes = process.env.AUTH_SECRET;
  const entrar = (permissoes: Permissoes = permissoesTotais(), role = "ADMIN", empresaId = "e1") => {
    sessao.atual = { user: { id: `u-${empresaId}`, name: "Gestão", email: "x@x.exemplo", empresaId, role, permissoes } };
  };
  const contexto = async () => ({ ...(await (await import("@/lib/ia/contexto-server")).contextoDaSessao())!, agora: AGORA });
  const os = (o: NovaOs) => novaOs(prisma, o);
  /** Tudo o que o fechamento pode gravar, e o que sairia para fora */
  const foto = async () => JSON.stringify([
    await Promise.all(["ordemServico", "atividadeOs", "osItemOrcamento", "osMaterial", "movimentacaoEstoque", "medicao", "contaReceber", "notaFiscal", "relatorioEnvio", "emailLog", "historicoOs"].filter((t) => prisma[t])
      .map((t) => prisma[t].findMany({ orderBy: { id: "asc" } }))), inter.emitidos, correio.enviados, pn.envios,
  ]);
  const preparar = async (entrada: Record<string, unknown>) => (await (await import("@/lib/ia/ferramentas")).executarFerramenta("preparar_fechamento_os", entrada, await contexto()) as any).dados;
  async function cartao(entrada: Record<string, unknown>): Promise<{ token: string; f: FormularioFechar }> {
    const antes = await foto();
    const d = await preparar(entrada);
    expect(d, JSON.stringify(d)).toHaveProperty("proposta");
    expect(await foto()).toBe(antes);
    expect(JSON.stringify(d)).not.toContain("SIGILOSO");
    return { token: d.proposta.token, f: d.proposta.fechamento };
  }
  async function confirmar(token: string, fechamento?: unknown) {
    const { POST } = await import("@/app/api/ia/acoes/route");
    const res = await POST(new NextRequest("http://localhost/api/ia/acoes", { method: "POST", body: JSON.stringify({ token, ...(fechamento !== undefined && { fechamento }) }), headers: { "content-type": "application/json" } }));
    return { status: res.status, json: await res.json().catch(() => null) };
  }
  /** O que o cartão manda, com a mudança que a pessoa fez */
  const escolhas = (f: FormularioFechar, muda: Partial<EdicaoFechar> = {}): EdicaoFechar => ({ ...montarEdicao(f, HOJE)!, ...muda });
  const passo = (f: FormularioFechar, p: string) => f.passos.find((x) => x.passo === p);
  /** "materiais pronto x, boleto falta" */
  const situacoes = (f: FormularioFechar) => f.passos.map((p) => `${p.passo} ${p.situacao}${p.marcado ? " x" : ""}`);
  const lida = async (id: string) => prisma.ordemServico.findUniqueOrThrow({ where: { id }, include: { atividades: { orderBy: { id: "asc" } }, itensOrcamento: { orderBy: { ordem: "asc" } }, historico: true } });
  const faturaDa = (id: string) => prisma.medicao.findMany({ where: { itens: { some: { ordemServicoId: id } } }, include: { itens: true, contasReceber: true } });
  const saldo = async (id: string) => Number((await prisma.produto.findUniqueOrThrow({ where: { id } })).saldo);

  beforeAll(async () => {
    process.env.AUTH_SECRET = "segredo-de-teste";
    vi.stubEnv("NEXTAUTH_URL", "http://localhost");
    vi.stubEnv("ENCRYPTION_KEY", "chave-de-teste");
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    prisma = (await import("@/lib/prisma")).prisma;
    await import("@/app/api/ia/acoes/route");
  });
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: AGORA });
    await prisma.$executeRawUnsafe(`TRUNCATE "${SCHEMA}".empresas CASCADE`);
    await semearFecharOs(prisma, { chaveEmail: criptografar("chave-ficticia") });
    vi.stubGlobal("fetch", vi.fn(fetchFalso));
    vi.stubEnv("PLUGNOTAS_API_TOKEN", "token-de-teste");
    vi.stubEnv("PLUGNOTAS_API_URL", "");
    inter.falha = null; inter.emitidos = []; correio.enviados = []; correio.falha = null; pn.envios = []; pn.falha = false;
    entrar();
  });
  afterAll(async () => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    if (segredoAntes === undefined) delete process.env.AUTH_SECRET; else process.env.AUTH_SECRET = segredoAntes;
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  /** A prefeitura autorizou a nota da fatura: a cobrança libera, pelo mesmo caminho do aviso do PlugNotas */
  async function autorizarNota(id: string) {
    const [fat] = await faturaDa(id);
    const nota = await prisma.notaFiscal.findFirstOrThrow({ where: { medicaoId: fat.id } });
    await prisma.notaFiscal.update({ where: { id: nota.id }, data: { status: "CONCLUIDO", numero: "101" } });
    await (await import("@/lib/nfse/emissao-server")).aplicarEfeitosAutorizacao(nota.id, null);
  }
  const SEM_NOTA = "A nota ainda não foi emitida.";

  const TUDO = { cliente: "santa clara", materiais: [{ nome: "tubo", quantidade: 2, unidade: "m" }], passos: ["faturar", "boleto", "nota", "relatorio"], vencimento: "2027-01-10", enviarBoleto: true };

  it("pelo chat: a frase vira um cartão, sem gravar; o selo e os ids não vão ao modelo", async () => {
    await os({ id: "os-1" });
    const antes = await foto();
    const { responderPergunta } = await import("@/lib/ia/assistente");
    const { cliente, pedidos } = modeloSimulado([{ ferramenta: "preparar_fechamento_os", entrada: { ...TUDO, passos: ["boleto", "relatorio"] } }]);
    const r = await responderPergunta({ pergunta: "fecha a OS do santa clara, usei 2 m de tubo, manda o relatório e o boleto para o dia 10", ctx: await contexto(), cliente, historico: [] });
    expect(r.propostas).toHaveLength(1);
    const f = r.propostas![0].fechamento!;
    // A fatura entra com o boleto, já com o vencimento dito. A nota aparece sem marca: ninguém a pediu, e o boleto avisa
    expect(situacoes(f)).toEqual(["materiais pronto x", "concluir pronto x", "faturar pronto x", "nota pronto", "boleto pronto x", "relatorio pronto x"]);
    expect(passo(f, "boleto")).toMatchObject({ falta: [], avisos: [SEM_NOTA], precisa: ["faturar"] });
    expect([f.vencimento, f.valorBase, f.parcelas]).toEqual(["2027-01-10", 350, 1]);
    expect(f.os).toEqual({ numero: "OS-1", cliente: "Santa Clara", id: "os-1", local: expect.any(String), tipo: expect.any(String), descricao: "Split sem gelar" });
    // Os padrões da conta: hoje, a categoria da medição e a conta padrão; o boleto foi dito
    expect(f.cobranca).toEqual({ dataCompetencia: HOJE, categoriaId: "k-serv", formaPagamento: "BOLETO", contaBancariaId: "b1" });
    expect(JSON.stringify(pedidos)).not.toMatch(/k-serv|"b1"/);
    expect(f.materiais).toEqual([{ chave: "m1", nome: "Tubo de cobre 1/4", unidade: "m", quantidade: 2, valorUnitario: 32.5, detalhe: expect.stringContaining("Estoque: 50 m") }]);
    expect(f.contatos.map((c) => [c.nome, c.marcado])).toEqual([["Jorge Lima", true], ["Paula Reis", true]]);
    expect(JSON.stringify(pedidos)).not.toContain(r.propostas![0].token);
    expect(JSON.stringify(pedidos)).not.toMatch(/p-tubo|k-jorge|os-1-v1/);
    expect(await foto()).toBe(antes);
  });

  it("material da composição do serviço: o previsto já vem × a quantidade vendida, e a fatura cobra a peça à parte por ela", async () => {
    await os({ id: "os-1", valor: 0 });
    await prisma.servico.create({ data: { id: "s-linha", empresaId: "e1", nome: "Metro adicional", valorPadrao: 95.5, materiais: { create: [
      { produtoId: "p-tubo", quantidade: 1, ordem: 0, comportamento: "INCLUSO_NO_SERVICO" }, { produtoId: "p-gas", quantidade: 0.2, ordem: 1, comportamento: "VENDA_A_PARTE" },
    ] } } });
    const catalogo = await (await (await import("@/app/api/ordens/[id]/orcamento/catalogo/route")).GET(new NextRequest("http://localhost/x?servicoId=s-linha"), { params: Promise.resolve({ id: "os-1" }) })).json();
    const item = await (await import("@/app/api/ordens/[id]/orcamento/route")).POST(new NextRequest("http://localhost/x", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ tipo: "SERVICO", servicoId: "s-linha", descricao: "Metro adicional", quantidade: 5, valorUnitario: 95.5, materiais: catalogo.materiais }) }), { params: Promise.resolve({ id: "os-1" }) });
    expect(item.status, JSON.stringify(await item.clone().json())).toBe(201);
    const { token, f } = await cartao({ os: "OS-1", materiais: [{ nome: "tubo", quantidade: 6, unidade: "m" }, { nome: "fluido refrigerante", quantidade: 1, unidade: "kg" }], passos: ["faturar"], vencimento: "2027-01-10" });
    expect(f.materiais.map((m) => [m.nome, m.quantidade, m.detalhe])).toEqual([["Tubo de cobre 1/4", 6, "Já está na OS: 5 m previstos"], ["Fluido refrigerante R-410A", 1, "Já está na OS: 1 kg previsto"]]);
    // 5 × 95,50 + 1 kg × 180,00
    expect(f.valorBase).toBe(657.5);
    const r = await confirmar(token, escolhas(f));
    expect(r.json.feito?.passos.map((p: any) => `${p.passo} ${p.situacao}`), JSON.stringify(r.json)).toEqual(["materiais feito", "concluir feito", "faturar feito"]);
    expect([await saldo("p-tubo"), await saldo("p-gas"), Number((await faturaDa("os-1"))[0].valorTotal)]).toEqual([44, 10.3, 657.5]);
  });

  it("Confirmar tudo: material, conclusão, fatura, nota e relatório, cada um uma vez; o boleto não espera a nota", async () => {
    await os({ id: "os-1" });
    const { token, f } = await cartao(TUDO);
    const r = await confirmar(token, escolhas(f, { materiais: [{ chave: "m1", quantidade: 2.5 }], contatoIds: ["k-jorge"] }));
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const feito = r.json.feito;
    expect(feito.passos.map((p: any) => `${p.passo} ${p.situacao}`), JSON.stringify(feito)).toEqual(["materiais feito", "concluir feito", "faturar feito", "nota feito", "boleto feito", "relatorio feito"]);
    expect([feito.href, feito.desfazer]).toEqual(["/ordens/os-1", undefined]);

    const o = await lida("os-1");
    expect([o.status, o.atividades.map((v: any) => v.status), o.itensOrcamento.map((i: any) => [i.descricao, Number(i.quantidade), Number(i.valorTotal), i.executado])])
      .toEqual(["CONCLUIDA", ["CONCLUIDA"], [["Manutenção corretiva", 1, 350, true], ["Tubo de cobre 1/4", 2.5, 81.25, true]]]);
    // 50 - 2,5
    expect(await saldo("p-tubo")).toBe(47.5);
    const [fat, ...outras] = await faturaDa("os-1");
    expect([outras.length, Number(fat.valorTotal), fat.contasReceber.map((c: any) => [Number(c.valor), c.dataVencimento.toISOString().slice(0, 10), c.status, c.boletoId])]).toEqual([0, 431.25, [[431.25, "2027-01-10", "A_RECEBER", "cs-1"]]]);
    expect([fat.status, inter.emitidos.map((b) => b.valorNominal)]).toEqual(["PC_RECEBIDO", [431.25]]);
    const notas = await prisma.notaFiscal.findMany({ where: { empresaId: "e1" } });
    expect(notas.map((n: any) => [n.medicaoId, n.ambiente, n.status])).toEqual([[fat.id, "HOMOLOGACAO", "PROCESSANDO"]]);
    expect(pn.envios).toHaveLength(1);
    // O boleto e um relatório: a Paula foi desmarcada
    expect(correio.enviados.map((m) => [m.to].flat().join())).toEqual(["financeiro@santaclara.exemplo", "manutencao@santaclara.exemplo"]);
    expect(o.historico.filter((h: any) => /Frivo IA/.test(JSON.stringify(h))).length).toBeGreaterThan(0);

    // Confirmar de novo não repete e diz o que já saiu
    const depois = await foto();
    const de2 = await confirmar(token, escolhas(f));
    expect([de2.status, de2.json.href, de2.json.erro]).toEqual([409, "/ordens/os-1", "Esta proposta já foi confirmada. Feito: informar o material usado, concluir a OS, faturar, emitir NFS-e, emitir boleto, enviar o relatório da OS."]);
    expect(await foto()).toBe(depois);

    // A nota autorizada depois segue a fatura, e o boleto fica como saiu
    await autorizarNota("os-1");
    const [f2] = await faturaDa("os-1");
    expect([f2.status, f2.contasReceber.map((c: any) => [c.status, c.boletoId, Number(c.valor)])]).toEqual(["NF_EMITIDA", [["A_RECEBER", "cs-1", 431.25]]]);
    expect(await preparar({ os: "OS-1", passos: ["boleto"] })).toMatchObject({ erro: expect.stringContaining("Nada a fazer na OS-1") });
  });

  it("fatura já feita e sem nota: o boleto sai com o aviso, uma vez só; banco fora do ar devolve a conta a prevista", async () => {
    await os({ id: "os-1" });
    const a = await cartao({ os: "OS-1", passos: ["faturar"], vencimento: "2027-01-10" });
    expect((await confirmar(a.token, escolhas(a.f))).status).toBe(200);
    expect((await faturaDa("os-1"))[0].contasReceber[0].status).toBe("PREVISTO");
    const fora = await cartao({ os: "OS-1", passos: ["boleto"] });
    expect(passo(fora.f, "boleto")).toMatchObject({ situacao: "pronto", avisos: [SEM_NOTA] });
    expect(passo(fora.f, "boleto")!.linhas.join(" ")).not.toContain(SEM_NOTA);
    inter.falha = "Banco fora do ar";
    expect(JSON.stringify((await confirmar(fora.token, escolhas(fora.f))).json)).toContain("Banco fora do ar");
    const [parada] = (await faturaDa("os-1"))[0].contasReceber;
    expect([parada.status, parada.boletoId]).toEqual(["PREVISTO", null]);
    inter.falha = null;
    const b = await cartao({ os: "OS-1", passos: ["boleto"], enviarBoleto: true });
    expect(situacoes(b.f)).toEqual(["concluir feito", "faturar feito", "nota pronto", "boleto pronto x"]);
    const rb = await Promise.all([1, 2, 3].map(() => confirmar(b.token, escolhas(b.f))));
    expect(rb.map((x) => x.status).sort(), JSON.stringify(rb)).toEqual([200, 409, 409]);
    const [conta] = (await faturaDa("os-1"))[0].contasReceber;
    expect([inter.emitidos.length, conta.boletoStatus, conta.boletoId, conta.boletoVencimento.toISOString().slice(0, 10)]).toEqual([1, "EMITIDO", "cs-1", "2027-01-10"]);
    expect(correio.enviados.map((m) => [m.to].flat().join())).toEqual(["financeiro@santaclara.exemplo"]);
    expect([conta.status, (await faturaDa("os-1"))[0].status]).toEqual(["A_RECEBER", "PC_RECEBIDO"]);
    // De novo: o boleto consta como feito, e só a nota fica a emitir
    expect(situacoes((await cartao({ os: "OS-1", passos: ["boleto"] })).f)).toEqual(["concluir feito", "faturar feito", "nota pronto", "boleto feito"]);
  });

  it("cinco toques ao mesmo tempo no mesmo cartão, e dois cartões da mesma OS: grava uma vez", async () => {
    await os({ id: "os-1" });
    const a = await cartao(TUDO), b = await cartao(TUDO);
    const r = await Promise.all([...Array(5)].map(() => confirmar(a.token, escolhas(a.f))).concat(confirmar(b.token, escolhas(b.f))));
    expect(r.filter((x) => x.status === 200), JSON.stringify(r)).toHaveLength(1);
    expect(r.filter((x) => x.status !== 200).every((x) => [409, 423].includes(x.status))).toBe(true);
    // O segundo cartão, depois: a OS já não é a que ele mostrou
    const venceuA = r.slice(0, 5).some((x) => x.status === 200);
    const outro = venceuA ? b : a;
    const tarde = await confirmar(outro.token, escolhas(outro.f));
    expect(tarde.status).toBe(409);
    expect([(await faturaDa("os-1")).length, correio.enviados.length, pn.envios.length, await saldo("p-tubo"), inter.emitidos.length]).toEqual([1, 3, 1, 48, 1]);
    expect((await lida("os-1")).itensOrcamento).toHaveLength(2);
  });

  it("só o que a pessoa deixou marcado grava", async () => {
    await os({ id: "os-1" });
    const { token, f } = await cartao(TUDO);
    const r = await confirmar(token, { passos: ["concluir"], materiais: [], vencimento: null, contatoIds: [] });
    expect(r.json.feito?.passos?.map((p: any) => p.passo), JSON.stringify(r.json)).toEqual(["concluir"]);
    expect((await lida("os-1")).status).toBe("CONCLUIDA");
    expect([(await faturaDa("os-1")).length, inter.emitidos.length, pn.envios.length, correio.enviados.length, await saldo("p-tubo")]).toEqual([0, 0, 0, 0, 50]);
    expect(f.passos).toHaveLength(6);

    // "Cobra a OS" depois: a concluída sem fatura é achada, e só o que falta entra
    const de2 = await cartao({ cliente: "santa clara", passos: ["nota"], vencimento: "2027-01-10" });
    expect(situacoes(de2.f)).toEqual(["concluir feito", "faturar pronto x", "nota pronto x"]);
    const r2 = await confirmar(de2.token, escolhas(de2.f));
    expect(r2.json.feito?.passos?.map((p: any) => `${p.passo} ${p.situacao}`), JSON.stringify(r2.json)).toEqual(["faturar feito", "nota feito"]);
  });

  it("um passo falha: os outros saem, o cartão diz o que faltou, e o próximo cartão traz só o que falta", async () => {
    await os({ id: "os-1" });
    const { token, f } = await cartao(TUDO);
    pn.falha = true;
    const r = await confirmar(token, escolhas(f));
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json.feito.passos.map((p: any) => `${p.passo} ${p.situacao}`)).toEqual(["materiais feito", "concluir feito", "faturar feito", "nota faltou", "boleto feito", "relatorio feito"]);
    expect(r.json.feito.texto).toMatch(/faltou|não saiu/i);
    // Repetir o mesmo cartão não emite de novo, nem com a recusa resolvida
    pn.falha = false;
    expect((await confirmar(token, escolhas(f))).status).toBe(409);
    expect(pn.envios).toEqual([]);
    const de2 = await cartao({ os: "OS-1", passos: ["nota"] });
    expect(situacoes(de2.f)).toEqual(["concluir feito", "faturar feito", "nota pronto x"]);
    const r2 = await confirmar(de2.token, escolhas(de2.f));
    expect([r2.status, pn.envios.length, (await faturaDa("os-1")).length], JSON.stringify(r2.json)).toEqual([200, 1, 1]);
  });

  it("o relatório que não saiu por e-mail aparece como falta, com a OS concluída", async () => {
    await os({ id: "os-1" });
    const { token, f } = await cartao({ os: "OS-1", passos: ["relatorio"] });
    correio.falha = "Domínio não verificado";
    const r = await confirmar(token, escolhas(f));
    expect(r.json.feito.passos.map((p: any) => `${p.passo} ${p.situacao}`)).toEqual(["concluir feito", "relatorio faltou"]);
    expect(r.json.feito.passos[1].texto).toMatch(/^Não saiu: manutencao@santaclara\.exemplo/);
  });

  it("a trava da visita impede concluir: a falta aparece no passo, e os que dependem dela não saem", async () => {
    await os({ id: "os-1", tipo: "to-pre" });
    const { token, f } = await cartao(TUDO);
    expect(passo(f, "concluir")).toMatchObject({ situacao: "falta", marcado: false, falta: ["Nenhum equipamento atendido na visita."], resolver: { rotulo: "Abrir a OS", href: "/ordens/os-1" } });
    expect(f.passos.filter((p) => p.marcado).map((p) => p.passo)).toEqual(["materiais"]);
    // Nem com o pedido montado à mão
    const antes = await foto();
    const r = await confirmar(token, { passos: ["concluir"], materiais: [], vencimento: null, contatoIds: [] });
    expect([r.status, r.json.erro]).toEqual([400, "Concluir a OS: este passo não pode sair por este cartão."]);
    expect(await foto()).toBe(antes);
    // E a trava que apareceu depois do cartão é da rota: nada concluído
    await prisma.atividadeOs.update({ where: { id: "os-1-v1" }, data: { tipoOsId: "to-cor" } });
    const de2 = await cartao({ os: "OS-1" });
    await prisma.atividadeOs.update({ where: { id: "os-1-v1" }, data: { tipoOsId: "to-pre" } });
    const r2 = await confirmar(de2.token, escolhas(de2.f));
    expect([r2.status, r2.json.erro]).toEqual([422, expect.stringMatching(/^Nada foi gravado\. Concluir a OS: /)]);
    expect((await lida("os-1")).status).not.toBe("CONCLUIDA");
    // Nada foi gravado: resolvida a trava, o mesmo cartão ainda vale
    await prisma.atividadeOs.update({ where: { id: "os-1-v1" }, data: { tipoOsId: "to-cor" } });
    expect((await confirmar(de2.token, escolhas(de2.f))).status).toBe(200);
  });

  it("nunca adivinha: cliente, OS e material parecidos viram pergunta", async () => {
    await os({ id: "os-1", cliente: "c-bp1" });
    await os({ id: "os-2", cliente: "c-bp2" });
    await os({ id: "os-3", cliente: "c-esc", descricao: "Split da sala 1" });
    await os({ id: "os-4", cliente: "c-esc", descricao: "Câmara fria da cantina", tecnico: "t-ana" });
    expect(await preparar({ cliente: "bom preço" })).toMatchObject({ escolher: "cliente", opcoes: [expect.any(String), expect.any(String)] });
    const qual = await preparar({ cliente: "escola" });
    expect([qual.escolher, qual.opcoes.map((o: string) => o.slice(0, 4))]).toEqual(["OS", ["OS-4", "OS-3"]]);
    expect((await cartao({ cliente: "escola", qual: "câmara fria" })).f.os.numero).toBe("OS-4");
    expect((await cartao({ cliente: "escola", qual: "da Ana" })).f.os.numero).toBe("OS-4");
    expect(await preparar({ os: "OS-3", materiais: [{ nome: "capacitor", quantidade: 1 }] })).toEqual({ escolher: 'material para "capacitor"', opcoes: ["Capacitor 35 µF 440 V", "Capacitor 45 µF 440 V"] });
    // O número de uma OS com o nome de outro cliente
    expect(await preparar({ os: "OS-3", cliente: "santa clara" })).toHaveProperty("erro");
    expect(await preparar({ os: "OS-900" })).toHaveProperty("erro");
    expect(await preparar({})).toEqual({ faltando: "o número da OS ou o cliente" });
    // Material que não existe: a falta fica no passo, e a cobrança sem ele espera a pessoa marcar
    const { f } = await cartao({ os: "OS-3", materiais: [{ nome: "compressor scroll", quantidade: 1 }], passos: ["faturar"] });
    expect(passo(f, "materiais")).toMatchObject({ situacao: "falta", falta: ['Nenhum produto com "compressor scroll" no cadastro.'] });
    expect(passo(f, "faturar")).toMatchObject({ situacao: "pronto", marcado: false });
  });

  it("cliente com muitas OS abertas: a parecida mais antiga também conta, e vira pergunta", async () => {
    await os({ id: "os-900", cliente: "c-esc", descricao: "Câmara fria do refeitório", dados: { criadoEm: new Date("2026-01-05T12:00:00Z") } });
    for (let n = 1; n <= 55; n++) await os({ id: `os-${n + 100}`, cliente: "c-esc", descricao: "Split da sala 1", valor: 0 });
    await os({ id: "os-200", cliente: "c-esc", descricao: "Câmara fria da cantina" });
    const r = await preparar({ cliente: "escola", qual: "câmara fria" });
    expect([r.escolher, r.opcoes?.map((o: string) => o.split(",")[0])]).toEqual(["OS", ["OS-200", "OS-900"]]);
  });

  it("a quantidade: converte a unidade dita, e a que não converte fica em branco", async () => {
    await os({ id: "os-1" });
    const { f } = await cartao({ os: "OS-1", materiais: [{ nome: "fluido refrigerante", quantidade: 800, unidade: "g" }, { nome: "tubo", quantidade: 1, unidade: "rolo" }, { nome: "fita", quantidade: 1 }] });
    expect(f.materiais.map((m) => [m.nome, m.quantidade, m.unidade])).toEqual([["Fluido refrigerante R-410A", 0.8, "kg"], ["Tubo de cobre 1/4", null, "m"], ["Fita isolante", 1, "un"]]);
    // Com quantidade em branco o Confirmar não sai do cartão
    expect(montarEdicao(f, HOJE)).toBeNull();
  });

  it("a medida ou o modelo dito tem de bater: R-22 não vira R-410A, e o capacitor de 50 não vira o de 35", async () => {
    await os({ id: "os-1" });
    const material = async (nome: string) => { const d = await preparar({ os: "OS-1", materiais: [{ nome, quantidade: 1 }] }); return d.escolher ? d.opcoes : d.proposta.fechamento.materiais.map((m: any) => m.nome); };
    for (const nome of ["gás r22", "fluido refrigerante R-22", "capacitor 50", "tubo de cobre 3/8", "tubo 4", "capacitor 350", "capacitor 5"]) expect(await material(nome), nome).toEqual([]);
    for (const [nome, certo] of [["gás r410", "Fluido refrigerante R-410A"], ["gás", "Fluido refrigerante R-410A"], ["410a", "Fluido refrigerante R-410A"], ["capacitor 45uf", "Capacitor 45 µF 440 V"], ["tubo 1/4", "Tubo de cobre 1/4"], ["cap 35", "Capacitor 35 µF 440 V"]]) expect(await material(nome), nome).toEqual([certo]);
    for (const nome of ["capacitor", "cap"]) expect(await material(nome), nome).toHaveLength(2);
  });

  /**
   * À mão: serviço 349,99 + 0,13 kg × 180,00 = 23,40 (a linha da OS cobra com 2 casas) + 2,33 m × 32,50 = 75,73 → 449,12.
   * O estoque baixa o que foi usado: 11,3 − 0,125 = 11,175 kg e 50 − 2,333 = 47,667 m.
   */
  it("quantidade com 3 casas: a fatura sai com o valor do cartão, e o estoque baixa o que foi usado", async () => {
    const { valorDaFatura } = await import("@/lib/ia/fechar-os");
    await os({ id: "os-1", valor: 349.99 });
    const { token, f } = await cartao({ os: "OS-1", materiais: [{ nome: "fluido refrigerante", quantidade: 125, unidade: "g" }, { nome: "tubo", quantidade: 2.333, unidade: "m" }], passos: ["faturar"] });
    const r = await confirmar(token, escolhas(f));
    expect(r.json.feito?.passos?.map((p: any) => `${p.passo} ${p.situacao}`), JSON.stringify(r.json)).toEqual(["materiais feito", "concluir feito", "faturar feito"]);
    const [fat] = await faturaDa("os-1");
    expect([valorDaFatura(f), Number(fat.valorTotal), fat.contasReceber.map((c: any) => Number(c.valor))]).toEqual([449.12, 449.12, [449.12]]);
    expect([await saldo("p-gas"), await saldo("p-tubo")]).toEqual([11.175, 47.667]);
    expect((await lida("os-1")).itensOrcamento.map((i: any) => [Number(i.quantidade), Number(i.valorTotal)])).toEqual([[1, 349.99], [0.13, 23.4], [2.33, 75.73]]);
  });

  it("material que já está na OS: informa o consumo, sem item novo e sem cobrar duas vezes", async () => {
    await os({ id: "os-1", materiais: { "p-tubo": 5 } });
    const { token, f } = await cartao({ os: "OS-1", materiais: [{ nome: "tubo", quantidade: 3, unidade: "metros" }], passos: ["faturar"] });
    expect(f.materiais[0]).toMatchObject({ quantidade: 3, detalhe: "Já está na OS: 5 m previstos" });
    expect(f.materiais[0]).not.toHaveProperty("valorUnitario");
    const r = await confirmar(token, escolhas(f));
    expect(r.json.feito?.passos?.map((p: any) => `${p.passo} ${p.situacao}`), JSON.stringify(r.json)).toEqual(["materiais feito", "concluir feito", "faturar feito"]);
    const mat = await prisma.osMaterial.findUniqueOrThrow({ where: { id: "os-1-m0" } });
    expect([Number(mat.quantidadeConsumida), (await lida("os-1")).itensOrcamento.length, await saldo("p-tubo")]).toEqual([3, 2, 47]);
    // O valor da fatura é o do cartão
    expect(Number((await faturaDa("os-1"))[0].valorTotal)).toBe(f.valorBase);
  });

  describe("material que o técnico já lançou no app", () => {
    const noApp = async (id: string, quantidade: number, dados: Record<string, unknown> = {}) => {
      const { gravarMaterial } = await import("@/lib/execucao/materiais-campo");
      const r = await gravarMaterial({ empresaId: "e1", usuarioId: "u-e1", escopo: { tecnicoId: "t-rafael" }, atividade: { id: `${id}-v1`, ordemServico: { id } } } as any, { clientId: `app-${id}`, quantidade, produtoId: "p-tubo", ...dados } as any);
      expect(r.ok, JSON.stringify(r)).toBe(true);
    };
    const TUBO = (quantidade?: number) => ({ os: "OS-1", materiais: [{ nome: "tubo", ...(quantidade && { quantidade, unidade: "m" }) }], passos: ["faturar"] });
    beforeEach(() => prisma.configuracao.update({ where: { empresaId: "e1" }, data: { controlarEstoqueVeiculo: true } }));

    it("não baixa nem cobra de novo: 50 m menos os 2 do app = 48", async () => {
      await os({ id: "os-1" });
      await noApp("os-1", 2);
      expect(await saldo("p-tubo")).toBe(48);
      const { token, f } = await cartao(TUBO(2));
      expect([situacoes(f), passo(f, "materiais")!.linhas, f.materiais, f.valorBase]).toEqual([["materiais feito", "concluir pronto x", "faturar pronto x"], ["Tubo de cobre 1/4: 2 m, pelo app"], [], 350]);
      expect((await confirmar(token, escolhas(f))).json.feito?.passos?.map((p: any) => `${p.passo} ${p.situacao}`)).toEqual(["concluir feito", "faturar feito"]);
      expect([await saldo("p-tubo"), Number((await faturaDa("os-1"))[0].valorTotal), (await lida("os-1")).itensOrcamento.length]).toEqual([48, 350, 1]);
    });

    it("outra quantidade, material previsto e material do cliente: o passo diz o que já foi lançado", async () => {
      await os({ id: "os-1", materiais: { "p-tubo": 5 } });
      await noApp("os-1", 2);
      expect(passo((await cartao(TUBO(3))).f, "materiais")).toMatchObject({ situacao: "falta", falta: ["Tubo de cobre 1/4: já lançado pelo app (2 m). Corrija na tela da OS."] });
      expect(passo((await cartao(TUBO())).f, "materiais")).toMatchObject({ situacao: "feito" });
      await os({ id: "os-2" });
      await noApp("os-2", 4, { doCliente: true });
      expect(passo((await cartao({ ...TUBO(4), os: "OS-2" })).f, "materiais")).toMatchObject({ situacao: "feito" });
      expect(await saldo("p-tubo")).toBe(48);
    });

    it("material da composição × a quantidade vendida: o lançado no app baixa uma vez, com as três casas", async () => {
      await os({ id: "os-1", valor: 0 });
      await prisma.servico.create({ data: { id: "s-linha", empresaId: "e1", nome: "Metro adicional", valorPadrao: 95.5, materiais: { create: [{ produtoId: "p-tubo", quantidade: 1, ordem: 0, comportamento: "INCLUSO_NO_SERVICO" }] } } });
      const params = { params: Promise.resolve({ id: "os-1" }) };
      const catalogo = await (await (await import("@/app/api/ordens/[id]/orcamento/catalogo/route")).GET(new NextRequest("http://localhost/x?servicoId=s-linha"), params)).json();
      const item = await (await import("@/app/api/ordens/[id]/orcamento/route")).POST(new NextRequest("http://localhost/x", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ tipo: "SERVICO", servicoId: "s-linha", descricao: "Metro adicional", quantidade: 5, valorUnitario: 95.5, materiais: catalogo.materiais }) }), params);
      expect(item.status).toBe(201);
      await noApp("os-1", 5.125);
      expect(await saldo("p-tubo")).toBe(44.875);
      const { token, f } = await cartao(TUBO(5.125));
      expect([passo(f, "materiais")!.situacao, f.materiais, f.valorBase]).toEqual(["feito", [], 477.5]);
      expect((await confirmar(token, escolhas(f))).json.feito?.passos?.map((p: any) => `${p.passo} ${p.situacao}`)).toEqual(["concluir feito", "faturar feito"]);
      expect([await saldo("p-tubo"), Number((await faturaDa("os-1"))[0].valorTotal)]).toEqual([44.875, 477.5]);
    });

    it("lançado no app depois do cartão: o Confirmar não baixa de novo", async () => {
      await os({ id: "os-1" });
      const { token, f } = await cartao(TUBO(2));
      await noApp("os-1", 2);
      const r = await confirmar(token, escolhas(f));
      // A fatura do cartão contava com o tubo: sem ele, espera a pessoa
      expect(r.json.feito.passos.map((p: any) => `${p.passo} ${p.situacao}`)).toEqual(["materiais faltou", "concluir feito", "faturar faltou"]);
      expect(r.json.feito.passos[0].texto).toBe("O material da OS mudou depois do cartão. Confira na tela da OS.");
      expect([await saldo("p-tubo"), (await faturaDa("os-1")).length]).toEqual([48, 0]);
    });

    it("sem o controle de estoque do veículo, o uso no app baixa do estoque principal e o cartão não baixa de novo", async () => {
      await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { controlarEstoqueVeiculo: false } });
      await os({ id: "os-1" });
      await noApp("os-1", 2);
      expect(await saldo("p-tubo")).toBe(48);
      const { token, f } = await cartao(TUBO(2));
      await confirmar(token, escolhas(f));
      expect(await saldo("p-tubo")).toBe(48);
    });
  });

  it("o valor da OS mudou depois do cartão: não fatura outro valor", async () => {
    await os({ id: "os-1" });
    const { token, f } = await cartao({ os: "OS-1", passos: ["faturar", "nota"] });
    await prisma.osItemOrcamento.update({ where: { id: "os-1-s" }, data: { valorUnitario: 900, valorTotal: 900 } });
    const r = await confirmar(token, escolhas(f));
    expect(r.json.feito.passos.map((p: any) => `${p.passo} ${p.situacao}`)).toEqual(["concluir feito", "faturar faltou", "nota faltou"]);
    expect(limpa(r.json.feito.passos[1].texto)).toContain("A OS vale R$ 900,00 e o cartão mostrava R$ 350,00.");
    expect([(await faturaDa("os-1")).length, pn.envios.length]).toEqual([0, 0]);
  });

  it("escolha fora do selo: recusada, sem gravar", async () => {
    await os({ id: "os-1" });
    const { token, f } = await cartao(TUDO);
    const antes = await foto();
    const e = escolhas(f);
    for (const ruim of [
      undefined, { ...e, passos: [] }, { ...e, passos: ["nota"] }, { ...e, passos: [...e.passos, "boleto"] }, { ...e, passos: ["concluir", "concluir"] }, { ...e, materiais: [] }, { ...e, materiais: [{ chave: "m9", quantidade: 1 }] },
      { ...e, materiais: [{ chave: "m1", quantidade: 0 }] }, { ...e, materiais: [{ chave: "m1", quantidade: 1.23456 }] }, { ...e, vencimento: null }, { ...e, vencimento: "2026-12-14" }, { ...e, vencimento: "2027-02-31" },
      { ...e, contatoIds: [] }, { ...e, contatoIds: ["k-rita"] }, { ...e, empresaId: "e2" },
      { ...e, parcelas: 0 }, { ...e, parcelas: 49 }, { ...e, passos: ["concluir"], materiais: [], contatoIds: [] },
      ...[{ categoriaId: "k-x" }, { categoriaId: "k-aluguel" }, { categoriaId: "" }, { contaBancariaId: "b-x" }, { contaBancariaId: "b-velha" }, { formaPagamento: "FIADO" }, { dataCompetencia: "2026-02-31" }, { valor: 1 }]
        .map((x) => ({ ...e, cobranca: { ...e.cobranca, ...x } })),
    ]) expect((await confirmar(token, ruim)).status, JSON.stringify(ruim)).toBe(400);
    expect(await foto()).toBe(antes);
    expect((await confirmar(token, e)).status).toBe(200);
  });

  it("outra empresa e outro perfil: o cartão não vale, e cada passo respeita a permissão da tela", async () => {
    await os({ id: "os-1" });
    const { token, f } = await cartao(TUDO);
    const antes = await foto();
    entrar(permissoesTotais(), "ADMIN", "e2");
    expect((await confirmar(token, escolhas(f))).status).toBeGreaterThanOrEqual(400);
    expect(await preparar({ os: "OS-1" })).toHaveProperty("erro");
    // O técnico não vê valor: conclui pelo app, não por este cartão
    entrar(PRESETS.TECNICO, "TECNICO");
    const tecnico = await (await import("@/lib/ia/ferramentas")).executarFerramenta("preparar_fechamento_os", TUDO, await contexto());
    expect(tecnico).toEqual({ ok: false, erro: "O perfil deste usuário não tem permissão para esta informação." });
    // Sem o financeiro: os passos pedidos dizem que falta permissão, e o valor não aparece
    entrar({ ...permissoesTotais(), financeiro: PRESETS.TECNICO.financeiro } as Permissoes, "OPERADOR");
    const s = await cartao(TUDO);
    expect(["faturar", "boleto", "nota"].map((p) => passo(s.f, p)?.situacao)).toEqual(["falta", "falta", "falta"]);
    expect(JSON.stringify(s.f)).not.toMatch(/350|32,5/);
    // O cartão feito com permissão e confirmado depois de perdê-la
    const semPerfil = await confirmar(token, escolhas(f));
    expect([semPerfil.status, semPerfil.json.erro]).toEqual([403, "Faturar: O perfil não permite este passo."]);
    expect(await foto()).toBe(antes);
  });

  it("nota só em teste: com a empresa em produção, o passo diz para emitir pela tela", async () => {
    await os({ id: "os-1" });
    const { token, f } = await cartao(TUDO);
    await prisma.empresaFiscal.update({ where: { empresaId: "e1" }, data: { ambiente: "PRODUCAO", emitenteAmbiente: "PRODUCAO" } });
    expect(passo((await cartao(TUDO)).f, "nota")).toMatchObject({ situacao: "falta", falta: ["A empresa emite nota em produção. Emita pela tela da fatura."] });
    const r = await confirmar(token, escolhas(f));
    expect(r.json.feito.passos.find((p: any) => p.passo === "nota")).toMatchObject({ situacao: "faltou", texto: "A empresa emite nota em produção. Emita pela tela da fatura." });
    expect(pn.envios).toEqual([]);
  });

  it("o que falta no cadastro aparece no próprio passo; o que a empresa usa entra desmarcado", async () => {
    await os({ id: "os-1", cliente: "c-pao" });
    const { f } = await cartao({ cliente: "pão quente", passos: ["boleto", "relatorio"] });
    expect(passo(f, "boleto")).toMatchObject({ situacao: "falta", marcado: false, resolver: { rotulo: "Abrir o cliente", href: "/clientes/c-pao" } });
    expect(passo(f, "boleto")!.falta.join(" ")).toMatch(/CEP/);
    expect(passo(f, "relatorio")).toMatchObject({ situacao: "falta", falta: ["Nenhum contato marcado para receber o relatório por e-mail."] });
    // Só WhatsApp
    await os({ id: "os-2", cliente: "c-esc" });
    expect(passo((await cartao({ cliente: "escola", passos: ["relatorio"] })).f, "relatorio")!.falta[0]).toContain("só por WhatsApp");
    // Sem pedir nada, uma empresa nova vê só o concluir
    await os({ id: "os-3" });
    const um = await cartao({ cliente: "santa clara" });
    expect(situacoes(um.f)).toEqual(["concluir pronto x"]);
    // Depois de usar tudo uma vez, a próxima OS traz os passos, desmarcados
    const tudo = await cartao(TUDO);
    expect((await confirmar(tudo.token, escolhas(tudo.f))).status).toBe(200);
    await os({ id: "os-4" });
    expect(situacoes((await cartao({ os: "OS-4" })).f)).toEqual(["concluir pronto x", "faturar pronto", "nota pronto", "boleto pronto", "relatorio pronto"]);
  });

  it("duas visitas: conclui as duas; a que ainda não aconteceu impede", async () => {
    await os({ id: "os-1", visitas: ["2026-12-14T08:00", "2026-12-15T08:00"] });
    const a = await cartao({ os: "OS-1" });
    expect(passo(a.f, "concluir")!.linhas).toEqual(["Visita de Rafael Lima, 14/12: sem pendência", "Visita de Rafael Lima, 15/12: sem pendência", "Marca os itens da OS como executados"]);
    expect((await confirmar(a.token, escolhas(a.f))).status).toBe(200);
    expect((await lida("os-1")).atividades.map((v: any) => v.status)).toEqual(["CONCLUIDA", "CONCLUIDA"]);
    await os({ id: "os-2", visitas: ["2026-12-15T08:00", "2026-12-20T08:00"] });
    expect(passo((await cartao({ os: "OS-2" })).f, "concluir")).toMatchObject({ situacao: "falta", falta: [expect.stringContaining("ainda não aconteceu")] });
    // Uma visita marcada depois do cartão: ele não descreve mais a OS
    await os({ id: "os-3" });
    const c = await cartao({ os: "OS-3" });
    await prisma.atividadeOs.create({ data: { id: "nova", empresaId: "e1", ordemServicoId: "os-3", titulo: "Retorno", tecnicoId: "t-ana", dataAgendada: new Date("2026-12-22T11:00:00Z"), status: "AGENDADA" } });
    expect([(await confirmar(c.token, escolhas(c.f))).status, (await lida("os-3")).status]).toEqual([409, "EM_ANDAMENTO"]);
  });

  const contasDe = (id: string) => prisma.contaReceber.findMany({ where: { OR: [{ medicao: { itens: { some: { ordemServicoId: id } } } }, { lancamento: { medicao: { itens: { some: { ordemServicoId: id } } } } }] }, orderBy: [{ dataVencimento: "asc" }, { valor: "desc" }] });
  const dia = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;
  const daConta = (c: any) => [c.status, Number(c.valor), dia(c.dataVencimento), dia(c.dataCompetencia), c.categoriaId, c.formaPagamento, c.contaBancariaId];

  it("a cobrança do cartão: competência, categoria, forma, conta e 3 parcelas gravadas; a nota sai com a conta parcelada", async () => {
    await os({ id: "os-1" });
    const { token, f } = await cartao({ os: "OS-1", passos: ["faturar", "nota"], vencimento: "2027-01-31" });
    const muda = escolhas(f, { parcelas: 3, cobranca: { dataCompetencia: "2026-12-10", categoriaId: "k-pmoc", formaPagamento: "PIX", contaBancariaId: "b2" } });
    const r = await Promise.all([confirmar(token, muda), confirmar(token, muda)]);
    expect(r.map((x) => x.status).sort(), JSON.stringify(r)).toEqual([200, 409]);
    const passos = r.find((x) => x.status === 200)!.json.feito.passos;
    expect(passos.map((p: any) => `${p.passo} ${p.situacao}`), JSON.stringify(passos)).toEqual(["concluir feito", "faturar feito", "nota feito"]);
    expect(limpa(passos[1].texto)).toContain("em 3x, 1º vencimento 31/01/2027");
    const contas = await contasDe("os-1");
    expect(contas.filter((c: any) => c.status !== "PARCELADO").map(daConta)).toEqual([
      ["PREVISTO", 116.68, "2027-01-31", "2026-12-10", "k-pmoc", "PIX", "b2"], ["PREVISTO", 116.66, "2027-02-28", "2026-12-10", "k-pmoc", "PIX", "b2"], ["PREVISTO", 116.66, "2027-03-31", "2026-12-10", "k-pmoc", "PIX", "b2"],
    ]);
    expect(contas.filter((c: any) => c.status === "PARCELADO")).toHaveLength(1);
    expect([(await faturaDa("os-1")).length, pn.envios.length]).toEqual([1, 1]);
    // O próximo cartão traz as parcelas, sem a conta que foi dividida, e um aviso só; cada uma sai com o seu boleto
    await prisma.contaReceber.updateMany({ where: { empresaId: "e1", formaPagamento: "PIX" }, data: { contaBancariaId: "b1" } });
    const depois = await cartao({ os: "OS-1", passos: ["boleto"] });
    expect(passo(depois.f, "boleto")).toMatchObject({ situacao: "pronto", avisos: [SEM_NOTA] });
    expect((await confirmar(depois.token, escolhas(depois.f))).status).toBe(200);
    expect(inter.emitidos.map((b) => b.valorNominal)).toEqual([116.68, 116.66, 116.66]);
  });

  /** Pelo chat: a condição sai das palavras da pessoa; o modelo só manda a OS e os passos */
  async function falar(pergunta: string, entrada: Record<string, unknown>, antes: string[] = []) {
    const { responderPergunta } = await import("@/lib/ia/assistente");
    const { cliente, pedidos } = modeloSimulado([{ ferramenta: "preparar_fechamento_os", entrada }]);
    const r = await responderPergunta({ pergunta, ctx: await contexto(), cliente, historico: antes.flatMap((texto) => [{ papel: "usuario" as const, texto }, { papel: "assistente" as const, texto: "Qual delas? Parcelo em 9x no cheque." }]) });
    const [p] = r.propostas!;
    return { token: p.token, f: p.fechamento!, linhas: p.linhas, paraOModelo: JSON.stringify(pedidos) };
  }

  it("dito na frase: entrada e mais duas no Pix preenche o cartão e, confirmado, grava as 3 parcelas", async () => {
    await os({ id: "os-1" });
    const antes = await foto();
    const { token, f, linhas, paraOModelo } = await falar("fecha a os 1 e fatura com entrada e mais duas no pix", { os: "1", passos: ["faturar"] });
    expect(await foto()).toBe(antes);
    expect([f.parcelas, f.vencimento, f.cobranca]).toEqual([3, HOJE, { dataCompetencia: HOJE, categoriaId: "k-serv", formaPagamento: "PIX", contaBancariaId: "b1" }]);
    // O modelo conta o que ficou no cartão
    expect(linhas).toContain("Faturar: marcado, 3x, PIX, vence 15/12/2026");
    expect(paraOModelo).toContain("Faturar: marcado, 3x, PIX, vence 15/12/2026");
    const r = await confirmar(token, escolhas(f));
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect((await contasDe("os-1")).filter((c: any) => c.status !== "PARCELADO").map((c: any) => [Number(c.valor), dia(c.dataVencimento), c.formaPagamento])).toEqual([[116.68, HOJE, "PIX"], [116.66, "2027-01-15", "PIX"], [116.66, "2027-02-15", "PIX"]]);
  });

  it("dito na frase, colado ao número da OS: 2x, entrada e 30 dias grava hoje e o mês seguinte, e não 30 e 60 dias", async () => {
    await os({ id: "os-1" });
    const { token, f } = await falar("fecha a os 1, 2x no pix, entrada e 30 dias", { os: "1", passos: ["faturar"] });
    expect([f.parcelas, f.vencimento, f.cobranca?.formaPagamento]).toEqual([2, HOJE, "PIX"]);
    expect((await confirmar(token, escolhas(f))).status).toBe(200);
    // 350,00 em 2x
    expect((await contasDe("os-1")).filter((c: any) => c.status !== "PARCELADO").map((c: any) => [Number(c.valor), dia(c.dataVencimento)])).toEqual([[175, HOJE], [175, "2027-01-15"]]);
  });

  it("dito na frase: o prazo em dias vale sobre a data do modelo; o que não foi dito fica no padrão", async () => {
    await os({ id: "os-1" });
    const { f } = await falar("fecha a os 1 e manda o boleto para 20 dias", { os: "1", passos: ["boleto"], vencimento: "2027-03-03" });
    expect([f.parcelas, f.vencimento, f.cobranca?.formaPagamento, f.cobranca?.categoriaId]).toEqual([1, "2027-01-04", "BOLETO", "k-serv"]);
    const padrao = await falar("fecha a os 1 e fatura", { os: "1", passos: ["faturar"] });
    expect([padrao.f.parcelas, padrao.f.vencimento, padrao.f.cobranca?.formaPagamento]).toEqual([1, "2027-01-14", null]);
  });

  it("a condição dita antes da pergunta \"qual OS\" continua valendo; a de outro pedido e a do texto da IA, não", async () => {
    await os({ id: "os-1" });
    const { f } = await falar("OS-1", { os: "OS-1", passos: ["faturar"] }, ["fecha a os do santa clara em 3x no pix"]);
    expect([f.parcelas, f.cobranca?.formaPagamento]).toEqual([3, "PIX"]);
    const outra = await falar("fecha a os 1 e fatura", { os: "OS-1", passos: ["faturar"] }, ["fecha a os 7 em 3x no pix"]);
    expect([outra.f.parcelas, outra.f.cobranca?.formaPagamento]).toEqual([1, null]);
  });

  it("dito de dois jeitos, ou sem Contas a receber: o cartão fica no padrão e diz por quê", async () => {
    await os({ id: "os-1" });
    const duas = await falar("fecha a os 1 e fatura em 2x ou 3x no pix ou boleto", { os: "1", passos: ["faturar"] });
    expect([duas.f.parcelas, duas.f.cobranca?.formaPagamento]).toEqual([1, null]);
    expect(passo(duas.f, "faturar")).toMatchObject({ marcado: true, avisos: ["A frase traz mais de um parcelamento. Escolha um.", "A frase traz mais de uma forma de pagamento. Escolha uma."] });
    const p = permissoesTotais();
    p.financeiro!.contasReceber = false;
    sessao.atual = { user: { ...sessao.atual.user, role: "GESTOR", permissoes: p } };
    const sem = await falar("fecha a os 1 em 3x no pix", { os: "1", passos: ["faturar"] });
    expect([sem.f.parcelas, sem.f.cobranca]).toEqual([3, null]);
    expect(passo(sem.f, "faturar")!.avisos).toEqual(["A forma de pagamento dita depende da permissão de Contas a receber."]);
  });

  it("OS de orçamento: a cobrança abre com o que foi vendido, e o centro de custo dele continua", async () => {
    await prisma.centroCusto.create({ data: { id: "cc1", empresaId: "e1", nome: "Obras" } });
    await prisma.orcamento.create({ data: {
      id: "o1", empresaId: "e1", codigo: "ORC-1", nome: "Manutenção", clienteId: "c-hsc", criadoPorId: "u-e1", status: "APROVADO", tipo: "COMUM", tokenPublico: "tok-1", totalGeral: 350, totalServicos: 350,
      dataVenda: new Date("2026-12-01"), categoriaId: "k-pmoc", centroCustoId: "cc1", contaBancariaId: "b2", formaPagamento: "PIX",
    } });
    await os({ id: "os-1", dados: { orcamentoOrigemId: "o1" } });
    const { token, f } = await cartao({ os: "OS-1", passos: ["faturar"] });
    expect(f.cobranca).toEqual({ dataCompetencia: "2026-12-01", categoriaId: "k-pmoc", formaPagamento: "PIX", contaBancariaId: "b2" });
    const r = await confirmar(token, escolhas(f, { cobranca: { ...f.cobranca!, contaBancariaId: "b1" } }));
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const [c] = await contasDe("os-1");
    expect([daConta(c).slice(3), c.centroCustoId]).toEqual([["2026-12-01", "k-pmoc", "PIX", "b1"], "cc1"]);
  });

  it("dois bancos ligados: o passo do boleto diz que o banco segue a conta de recebimento", async () => {
    const { adaptador } = await import("@/lib/bancos");
    const itau = adaptador("ITAU")!;
    const antes = [vi.spyOn(itau, "ativo").mockResolvedValue(true), vi.spyOn(itau, "contaDeRecebimento").mockResolvedValue("b2"), vi.spyOn(itau, "bloqueioDeEmissao").mockResolvedValue(null)];
    try {
      await os({ id: "os-1" });
      const { f } = await cartao({ os: "OS-1", passos: ["boleto"] });
      expect(passo(f, "boleto")!.linhas[0]).toBe("Banco: o da conta de recebimento");
    } finally { antes.forEach((x) => x.mockRestore()); }
    expect(passo((await cartao({ os: "OS-1", passos: ["boleto"] })).f, "boleto")!.linhas[0]).toBe("Banco: Banco Inter");
  });

  it("mês fechado: a competência é recusada antes de a OS ser concluída", async () => {
    await os({ id: "os-1" });
    const { token, f } = await cartao({ os: "OS-1", passos: ["faturar"] });
    await (await import("@/lib/financeiro/mes-fechado-server")).mudarFechamento({ empresaId: "e1", mes: "2026-11", acao: "FECHAR", usuarioId: "u-e1", usuarioNome: "Gestão" });
    const antes = await foto();
    const r = await confirmar(token, escolhas(f, { cobranca: { ...f.cobranca!, dataCompetencia: "2026-11-20" } }));
    expect([r.status, r.json.erro]).toEqual([400, expect.stringMatching(/fechado/i)]);
    expect(await foto()).toBe(antes);
    // A rota do Faturar também recusa
    await prisma.ordemServico.update({ where: { id: "os-1" }, data: { status: "CONCLUIDA" } });
    await prisma.osItemOrcamento.updateMany({ where: { ordemServicoId: "os-1" }, data: { executado: true } });
    const { POST } = await import("@/app/api/ordens/[id]/faturar/route");
    const naRota = await POST(new NextRequest("http://localhost/x", { method: "POST", body: JSON.stringify({ classificacao: { ...f.cobranca!, dataCompetencia: "2026-11-20" } }), headers: { "content-type": "application/json" } }), { params: Promise.resolve({ id: "os-1" }) });
    expect([naRota.status, (await naRota.json()).erro, (await faturaDa("os-1")).length]).toEqual([409, expect.stringMatching(/fechado/i), 0]);
  });

  it("perfil que fatura sem Contas a receber: só parcelas e vencimento, com os padrões; escolher a conta é recusado", async () => {
    await os({ id: "os-1" });
    const total = permissoesTotais();
    entrar({ ...total, financeiro: { ...total.financeiro, contasReceber: false } } as Permissoes, "OPERADOR");
    const { token, f } = await cartao({ os: "OS-1", passos: ["faturar"] });
    expect([f.cobranca, f.valorBase]).toEqual([null, 350]);
    const antes = await foto();
    const cobranca = { dataCompetencia: HOJE, categoriaId: "k-serv", formaPagamento: null, contaBancariaId: null };
    expect((await confirmar(token, escolhas(f, { cobranca }))).status).toBe(403);
    const { POST } = await import("@/app/api/ordens/[id]/faturar/route");
    const naRota = await POST(new NextRequest("http://localhost/x", { method: "POST", body: JSON.stringify({ classificacao: cobranca }), headers: { "content-type": "application/json" } }), { params: Promise.resolve({ id: "os-1" }) });
    expect(naRota.status).toBe(403);
    expect(await foto()).toBe(antes);
    // O cartão aberto antes destes campos não os manda
    const { parcelas: _p, cobranca: _c, ...antigo } = escolhas(f);
    expect((await confirmar(token, antigo)).status).toBe(200);
    expect((await contasDe("os-1")).map((c: any) => [c.categoriaId, c.formaPagamento])).toEqual([["k-serv", null]]);
  });

  /*
   * O imposto retido, conferido à mão. A retenção é só do serviço; o material entra na fatura e não na base:
   *  - ISS 5% e INSS 11% do serviço: 1.000,00 → 50,00 + 110,00 = 160,00; fatura 1.065,00, a pagar 905,00;
   *  - regra automática (IR 1,5%, PIS 0,65%, COFINS 3%, CSLL 1%): 1.333,33 → 20,00 + 8,67 + 40,00 + 13,33 = 82,00; a pagar 1.259,33;
   *  - só um dos dois serviços retém ISS e INSS: 999,99 → 50,00 + 110,00 = 160,00; fatura 1.208,09, a pagar 1.048,09.
   */
  const RETIDOS = [
    { nome: "o serviço retém ISS e INSS", valor: 1000, material: { nome: "tubo", quantidade: 2, unidade: "m" }, fatura: 1065, retido: 160, aPagar: 905,
      preparo: () => prisma.servico.update({ where: { id: "s-man" }, data: { issRetido: true, retInss: true, aliquotaINSS: 11 } }) },
    { nome: "regra automática pelo regime do cliente", valor: 1333.33, material: { nome: "fita", quantidade: 1 }, fatura: 1341.33, retido: 82, aPagar: 1259.33,
      preparo: async () => {
        const { REGRA_PADRAO } = await import("@/lib/financeiro/regra-retencao");
        await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { regraRetencao: { ...REGRA_PADRAO, ativa: true } } });
      } },
    { nome: "só um dos dois serviços retém", valor: 999.99, segundo: 200.1, material: { nome: "fita", quantidade: 1 }, fatura: 1208.09, retido: 160, aPagar: 1048.09,
      preparo: async () => {
        await prisma.servico.update({ where: { id: "s-man" }, data: { issRetido: true, retInss: true, aliquotaINSS: 11 } });
        await prisma.servico.create({ data: { id: "s-visita", empresaId: "e1", nome: "Visita", codigoLc116: "14.01", codigoMunicipal: "140101", aliquotaISS: 5 } });
      } },
  ];
  it.each(RETIDOS)("imposto retido na fatura: $nome", async (c) => {
    await c.preparo();
    await os({ id: "os-1", valor: c.valor });
    if (c.segundo) await prisma.osItemOrcamento.create({ data: { ordemServicoId: "os-1", tipo: "SERVICO", servicoId: "s-visita", descricao: "Visita", quantidade: 1, valorUnitario: c.segundo, valorTotal: c.segundo, ordem: 1 } });
    const { token, f } = await cartao({ os: "OS-1", materiais: [c.material], passos: ["faturar", "nota"], vencimento: "2027-01-10" });
    expect((await confirmar(token, escolhas(f))).status).toBe(200);
    const conferir = async () => {
      const faturas = await faturaDa("os-1");
      expect(faturas).toHaveLength(1);
      expect([Number(faturas[0].valorLiquido), Number(faturas[0].valorRetencoes), faturas[0].contasReceber.map((x: any) => Number(x.valor))]).toEqual([c.fatura, c.retido, [c.aPagar]]);
    };
    await conferir();
    // A nota leva o serviço cheio e o mesmo imposto retido (o ISS vai pela alíquota)
    const servicos = pn.envios.flatMap((n: any) => n.servico);
    const doIss = servicos.reduce((s: number, x: any) => s + (x.iss.retido ? Math.round(x.valor.servico * x.iss.aliquota) : 0), 0);
    const federais = servicos.flatMap((x: any) => Object.values(x.retencao ?? {})).reduce((s: number, x: any) => s + Math.round(x.valor * 100), 0);
    expect((doIss + federais) / 100).toBe(c.retido);
    // Repetir o Confirmar não fatura de novo
    expect((await confirmar(token, escolhas(f))).status).toBe(409);
    await conferir();
    // Sem esperar a nota, o boleto sai pelo líquido, e o aviso diz o valor
    const boleto = await cartao({ os: "OS-1", passos: ["boleto"] });
    expect(passo(boleto.f, "boleto")!.avisos!.map(limpa)).toEqual([`${SEM_NOTA} O boleto sai pelo líquido: R$ ${c.aPagar.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}.`]);
    expect((await confirmar(boleto.token, escolhas(boleto.f))).status).toBe(200);
    expect(inter.emitidos.map((b: any) => b.valorNominal)).toEqual([c.aPagar]);
  });

  it.each(RETIDOS)("fatura e boleto no mesmo cartão, com retenção: o boleto é o líquido do aviso. $nome", async (c) => {
    await c.preparo();
    await os({ id: "os-1", valor: c.valor });
    if (c.segundo) await prisma.osItemOrcamento.create({ data: { ordemServicoId: "os-1", tipo: "SERVICO", servicoId: "s-visita", descricao: "Visita", quantidade: 1, valorUnitario: c.segundo, valorTotal: c.segundo, ordem: 1 } });
    const { token, f } = await cartao({ os: "OS-1", materiais: [c.material], passos: ["boleto"], vencimento: "2027-01-10" });
    expect([valorDaFatura(f), f.retido, liquidoDoBoleto(f)]).toEqual([c.fatura, c.retido, c.aPagar]);
    // O dobro de material: a retenção é a mesma, e o líquido acompanha
    const dobro = { ...f, materiais: f.materiais.map((m) => ({ ...m, quantidade: m.quantidade! * 2 })) };
    const esperado = Math.round((c.aPagar + f.materiais.reduce((s, m) => s + m.quantidade! * m.valorUnitario!, 0)) * 100) / 100;
    expect(liquidoDoBoleto(dobro)).toBe(esperado);
    const r = await confirmar(token, escolhas(dobro));
    expect(r.json.feito?.passos.map((p: any) => `${p.passo} ${p.situacao}`), JSON.stringify(r.json)).toEqual(["materiais feito", "concluir feito", "faturar feito", "boleto feito"]);
    expect([inter.emitidos.map((b) => b.valorNominal), pn.envios.length]).toEqual([[esperado], 0]);
  });

  it("boleto pedido pela conta: o cartão avisa da nota, só aquela parcela sai, e a fatura de contrato continua esperando", async () => {
    await os({ id: "os-1" });
    const a = await cartao({ os: "OS-1", passos: ["faturar"], vencimento: "2027-01-10" });
    expect((await confirmar(a.token, escolhas(a.f, { parcelas: 2 }))).status).toBe(200);
    const contas = (await contasDe("os-1")).filter((c: any) => c.status !== "PARCELADO");
    const pedir = async () => (await (await import("@/lib/ia/ferramentas")).executarFerramenta("preparar_boleto", { conta: contas[1].numero }, await contexto()) as any).dados;
    const p = (await pedir()).proposta;
    expect(p.avisos[0]).toBe(SEM_NOTA);
    expect((await contasDe("os-1")).some((c: any) => c.status === "A_RECEBER")).toBe(false);
    expect((await confirmar(p.token)).status).toBe(200);
    expect((await contasDe("os-1")).filter((c: any) => c.status !== "PARCELADO").map((c: any) => [c.status, c.boletoId])).toEqual([["PREVISTO", null], ["A_RECEBER", "cs-1"]]);
    await prisma.medicao.updateMany({ where: { empresaId: "e1" }, data: { avulsa: false } });
    contas[1] = contas[0];
    expect((await pedir()).erro).toContain("Cobrança ainda prevista");
  });

  it("o boleto fica desmarcado quando ninguém o pediu, e a retenção que mudou depois do cartão não deixa sair outro valor", async () => {
    await os({ id: "os-1", valor: 1000 });
    const { token, f } = await cartao({ os: "OS-1", passos: ["boleto"], vencimento: "2027-01-10" });
    await prisma.servico.update({ where: { id: "s-man" }, data: { issRetido: true } });
    const r = await confirmar(token, escolhas(f));
    expect(limpa(r.json.feito.passos.find((p: any) => p.passo === "boleto").texto)).toBe("O valor mudou: R$ 950,00, e não R$ 1.000,00. Emita pela fatura.");
    expect([inter.emitidos, (await faturaDa("os-1"))[0].contasReceber[0].status]).toEqual([[], "PREVISTO"]);
    await os({ id: "os-2" });
    expect(passo((await cartao({ os: "OS-2", passos: ["faturar"] })).f, "boleto")?.marcado ?? false).toBe(false);
  });
});
