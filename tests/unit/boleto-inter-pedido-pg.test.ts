/**
 * Correção da emissão do boleto do Inter, pontos 1, 2 e 5 (docs/financeiro/boleto-inter-correcao.md). PostgreSQL real,
 * código real; só a REDE é simulada: o módulo `https` vira um Inter falso que guarda as cobranças, respeita os 30
 * minutos do banco e erra do jeito que o teste pedir. Nenhuma chamada sai da máquina.
 *
 *  - chaves desligadas (a da empresa ou a geral do ambiente): o caminho é o de antes, com as mesmas chamadas, e nada
 *    novo é gravado; sem a geral, nenhuma consulta a mais;
 *  - ponto 1: cria e não responde, erro 500, duas rotinas juntas, queda no meio, resposta estranha à repetição, dois no
 *    banco (só avisa), nunca outro no mesmo dia sem clique;
 *  - ponto 2: falha passageira tenta de novo no mesmo dia; dado errado vira pendência na hora;
 *  - ponto 5: 37 de uma vez com 3 conexões, no máximo 5 por vez e dentro do limite por minuto.
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/boleto-inter-pedido-pg
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_inter_pedido_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
const email = vi.hoisted(() => ({ enviados: [] as string[], resposta: { ok: true } as { ok: boolean; erro?: string } }));
type Cobranca = { codigo: string; seuNumero: string; valor: number; venc: string; doc: string; situacao: string; em: number };
/** cria = o normal; "cria e cala" = cria e nunca responde; numero = responde com esse erro (com ou sem criar) */
type Jeito = "cria" | "cria e cala" | "cala" | "cria e corta" | { status: number; cria?: boolean; corpo?: unknown };
const banco = vi.hoisted(() => ({
  cobrancas: [] as any[], chamadas: [] as { metodo: string; caminho: string; corpo: any; em: number }[], n: 0,
  /** O jeito dos próximos pedidos (vazio = cria) */
  jeitos: [] as any[],
  busca: [] as (number | "ok")[], token: [] as number[],
  /** A busca só mostra a cobrança depois de tantos ms */
  demoraNaBusca: 0,
  /** O que o banco responde a um pedido repetido em menos de 30 minutos (a documentação não diz) */
  repetido: "recusa" as "recusa" | "mesmo codigo",
  atraso: 0, juntas: 0, maximo: 0, soMinuto: [] as number[],
}));
/** Toda consulta feita pelo Prisma, na ordem */
const consultas = vi.hoisted(() => [] as { op: string; args: any }[]);
vi.mock("@/lib/prisma", async (original) => ({
  prisma: (await original<{ prisma: any }>()).prisma.$extends({
    query: { $allModels: { $allOperations: ({ model, operation, args, query }: any) => {
      consultas.push({ op: `${model[0].toLowerCase()}${model.slice(1)}.${operation}`, args });
      return query(args);
    } } },
  }),
}));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({
  getEmailsCobranca: vi.fn(async () => []), enviarMedicao: vi.fn(async () => ({ ok: true })), enviarConfirmacaoPagamento: vi.fn(async () => {}), enviarLembreteVencimento: vi.fn(async () => ({ ok: true })),
  enviarBoleto: vi.fn(async (id: string) => { email.enviados.push(id); return email.resposta; }),
}));
vi.mock("https", async () => {
  const { EventEmitter: EE } = await import("node:events");
  const achar = (cs: string) => banco.cobrancas.find((c) => c.codigo === cs);
  const emitir = (corpo: any): string => {
    const c = { codigo: `cs-${++banco.n}`, seuNumero: corpo.seuNumero, valor: corpo.valorNominal, venc: corpo.dataVencimento, doc: corpo.pagador.cpfCnpj, situacao: "A_RECEBER", em: Date.now() };
    banco.cobrancas.push(c);
    return c.codigo;
  };
  const responder = (metodo: string, caminho: string, corpo: any): [number, any] | "cala" | "corta" => {
    if (caminho === "/oauth/v2/token") { const s = banco.token.shift(); return s ? [s, { title: "indisponível" }] : [200, { access_token: "tok", expires_in: 3600 }]; }
    if (metodo === "POST" && caminho === "/cobranca/v3/cobrancas") {
      const igual = banco.cobrancas.find((c) => Date.now() - c.em < 30 * 60_000 && c.seuNumero === corpo.seuNumero && c.valor === corpo.valorNominal && c.venc === corpo.dataVencimento && c.doc === corpo.pagador.cpfCnpj);
      const jeito = banco.jeitos.shift() ?? "cria";
      if (igual) return banco.repetido === "recusa" ? [400, { title: "Requisição inválida", detail: "Cobrança já solicitada." }] : [200, { codigoSolicitacao: igual.codigo }];
      if (jeito === "cala") return "cala";
      if (jeito === "cria e cala") { emitir(corpo); return "cala"; }
      if (jeito === "cria e corta") { emitir(corpo); return "corta"; }
      if (typeof jeito === "object") { if (jeito.cria) emitir(corpo); return [jeito.status, jeito.corpo ?? { title: "Erro" }]; }
      return [200, { codigoSolicitacao: emitir(corpo) }];
    }
    if (metodo === "GET" && caminho.startsWith("/cobranca/v3/cobrancas?")) {
      const s = banco.busca.shift();
      if (s && s !== "ok") return [s, { title: "Erro" }];
      const q = new URLSearchParams(caminho.split("?")[1]);
      const dia = (ms: number) => new Date(ms - 3 * 3_600_000).toISOString().slice(0, 10);
      expect(q.get("filtrarDataPor")).toBe("EMISSAO");
      const lista = banco.cobrancas.filter((c) => c.seuNumero === q.get("seuNumero") && dia(c.em) >= q.get("dataInicial")! && dia(c.em) <= q.get("dataFinal")! && Date.now() - c.em >= banco.demoraNaBusca);
      return [200, { totalPaginas: 1, totalElementos: lista.length, cobrancas: lista.map((c) => ({ cobranca: { codigoSolicitacao: c.codigo, seuNumero: c.seuNumero, valorNominal: c.valor, situacao: c.situacao, pagador: { cpfCnpj: c.doc } } })) }];
    }
    const m = /^\/cobranca\/v3\/cobrancas\/([^/]+)(\/cancelar)?$/.exec(caminho);
    const c = m && achar(m[1]);
    if (!c) return [404, { title: "Cobrança não encontrada" }];
    if (m![2]) { c.situacao = "CANCELADO"; return [204, null]; }
    return [200, { cobranca: { situacao: c.situacao, dataSituacao: "2027-02-02", valorTotalRecebido: c.situacao === "RECEBIDO" ? c.valor : undefined }, boleto: { nossoNumero: `nn-${c.codigo}`, linhaDigitavel: `0779 ${c.codigo}`, codigoBarras: `0779${c.codigo}` }, pix: { pixCopiaECola: `pix-${c.codigo}` } }];
  };
  const request = (opts: any, cb: (res: any) => void) => {
    const req: any = new EE();
    let corpo = "", noLimite: (() => void) | null = null;
    req.write = (c: string) => { corpo += c; };
    req.setTimeout = (_ms: number, f: () => void) => { noLimite = f; return req; };
    req.destroy = (e: Error) => req.emit("error", e);
    req.end = () => {
      if (!/inter(\.co|\.com\.br)$/.test(opts.hostname)) throw new Error(`host inesperado: ${opts.hostname}`);
      let json: any = null; try { json = corpo ? JSON.parse(corpo) : null; } catch { json = corpo; }
      const pedido = opts.method === "POST" && opts.path === "/cobranca/v3/cobrancas";
      banco.chamadas.push({ metodo: opts.method, caminho: opts.path, corpo: json, em: Date.now() });
      if (pedido) { banco.juntas++; banco.maximo = Math.max(banco.maximo, banco.juntas); }
      setTimeout(() => {
        const r = responder(opts.method, opts.path, json);
        if (pedido) banco.juntas--;
        if (r === "cala") { noLimite!(); return; }
        if (r === "corta") { req.emit("error", Object.assign(new Error("socket hang up"), { code: "ECONNRESET" })); return; }
        const res: any = new EE(); res.statusCode = r[0];
        cb(res); if (r[1] !== null) res.emit("data", JSON.stringify(r[1])); res.emit("end");
      }, pedido ? banco.atraso : 0);
    };
    return req;
  };
  return { default: { request }, request };
});

const hora = (h: string, dia = "2027-02-02") => vi.setSystemTime(new Date(`${dia}T${h}:00-03:00`));
const pedidos = () => banco.chamadas.filter((c) => c.metodo === "POST" && c.caminho === "/cobranca/v3/cobrancas");
const buscas = () => banco.chamadas.filter((c) => c.metodo === "GET" && c.caminho.includes("?"));
const noBanco = () => banco.cobrancas.filter((c: Cobranca) => c.situacao !== "CANCELADO");
const RECUSA = { status: 400, corpo: { title: "Dados inválidos", violacoes: [{ propriedade: "pagador.cep", razao: "CEP inexistente", valor: "74000000" }] } };

vi.setConfig({ testTimeout: 60_000 });

/** O que o #2086 pôs na emissão, só para o Itaú: trecho de agora e como era antes. Outra letra mudada reprova a trava */
const DO_ITAU = [
  [`    // Itaú: o combinado fica no evento, para o PDF que o Frivo monta e para a baixa (no Inter, o evento é o de sempre)
    const combinado = banco.id === "ITAU"
      ? textoDoCombinado({ ...enc.encargos, descontoValor: o.descontoValor, vencimento, mensagem: mensagemBoletoDaConta(serieDaConta(conta), o.mensagem) }) : "";
`, ""],
  ['" · pela rotina do contrato"}${combinado}`', '" · pela rotina do contrato"}`'],
] as const;

describe.skipIf(!URL_PG)("Inter: pedido confirmado (PostgreSQL real, Inter falso)", () => {
  let prisma: any, emitirBoletoDaConta: any, rodarPedidos: any, contarSino: any;
  let n = 0;
  const criar = async (o: Record<string, unknown> = {}) => {
    const id = `cr-${++n}`;
    await prisma.contaReceber.create({ data: { id, empresaId: "e1", clienteId: "c1", numero: `CR-${500 + n}`, descricao: "Manutenção", valor: 700, dataVencimento: new Date("2027-02-20T00:00:00Z"), status: "A_RECEBER", ...o } });
    return id;
  };
  const conta = (id: string) => prisma.contaReceber.findUnique({ where: { id }, include: { recebimentos: true, eventos: true } });
  const chaves = (boletoConfirmar: boolean, boletoNovaTentativa = false, boletoFila = false) =>
    prisma.integracaoInter.update({ where: { empresaId: "e1" }, data: { boletoConfirmar, boletoNovaTentativa, boletoFila, chamadasDesde: null, chamadas: 0 } });
  /** A tela: o clique em "Emitir boleto" ou "Emitir de novo" */
  const clicar = async (id: string, corpo: unknown = {}) => {
    const { POST } = await import("@/app/api/contas-receber/[id]/boleto/route");
    const r = await POST(new NextRequest("http://localhost/api/x", { method: "POST", body: JSON.stringify(corpo) }), { params: Promise.resolve({ id }) });
    return { status: r.status, json: await r.json() };
  };
  /** A rotina dos contratos emitindo (sem pessoa) */
  const rotinaEmite = (id: string) => emitirBoletoDaConta("e1", id, { usuarioId: null }).then(() => "saiu", (e: any) => e.constructor.name as string);
  const passada = (dormir?: (ms: number) => Promise<void>) => rodarPedidos("e1", Date.now() + 240_000, dormir);
  const sino = async () => {
    const { escopoDoSino } = await import("@/lib/alertas/sino");
    const r = await contarSino({ empresaId: "e1", usuarioId: "u1", escopo: escopoDoSino({ permissoes: permissoesTotais(), role: "OPERADOR", restrito: false }), filtroTecnico: {} as never });
    return r.boletosAConferir as number;
  };

  beforeAll(async () => {
    // Poucas conexões de propósito: é o aperto do ponto 5
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=3`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    // O arquivo do PR roda por cima, duas vezes: é aditivo e idempotente
    for (const sql of ["2026-11-18_contas_receber_parcelas.sql", "2027-05-09_recebimento_juros_desconto.sql", "2027-07-12_boleto_inter_confirmar.sql", "2027-07-12_boleto_inter_confirmar.sql"]) {
      execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-f", path.join(RAIZ, "prisma/sql", sql)], { env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, stdio: "pipe" });
    }
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ emitirBoletoDaConta } = await import("@/lib/financeiro/boleto-server"));
    ({ rodarPedidos } = await import("@/lib/financeiro/boleto-pedido-server"));
    ({ contarSino } = await import("@/lib/alertas/sino-server"));
    await import("@/app/api/contas-receber/[id]/boleto/route");
    const { criptografar } = await import("@/lib/crypto");
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "11.222.333/0001-81", cep: "74000-000", endereco: "Av. Goiás", cidade: "Goiânia", estado: "GO" } });
    await prisma.integracaoInter.create({ data: { empresaId: "e1", ativo: true, ambiente: "PRODUCAO", clientId: "id", clientSecret: criptografar("s"), certificado: criptografar("cert"), chavePrivada: criptografar("chave"), contaCorrente: "123456" } });
  }, 120_000);

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    hora("08:20");
    vi.stubEnv("BOLETO_INTER_CONFIRMAR", "1");
    vi.spyOn(console, "error").mockImplementation(() => {});
    Object.assign(banco, { cobrancas: [], chamadas: [], n: 0, jeitos: [], busca: [], token: [], demoraNaBusca: 0, repetido: "recusa", atraso: 0, juntas: 0, maximo: 0 });
    email.enviados = []; email.resposta = { ok: true };
    sessao.atual = { user: { id: "u1", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
    await prisma.faturamentoContratoExecucao.deleteMany({});
    await prisma.contaReceber.deleteMany({});
  });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllEnvs(); });
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  describe.each([
    ["as da empresa", "1", false],
    ["a geral do ambiente, com as três da empresa ligadas", "", true],
  ] as const)("chaves desligadas (%s): o caminho de antes", (_nome, geral, daEmpresa) => {
    beforeEach(async () => { vi.stubEnv("BOLETO_INTER_CONFIRMAR", geral); await chaves(daEmpresa, daEmpresa, daEmpresa); });

    it("o código da emissão de sempre é o mesmo, letra por letra: só entrou o desvio marcado", () => {
      const fonte = readFileSync(path.join(RAIZ, "lib/financeiro/boleto-server.ts"), "utf8");
      const ini = fonte.indexOf("export async function emitirBoletoDaConta"), fim = fonte.indexOf("const SELECAO_EMITIDA") - "export ".length;
      let antes = fonte.slice(ini, fim).replace(/  \/\/ \[pedido-confirmado\][\s\S]*?\/\/ \[\/pedido-confirmado\]\n\n/, "");
      // #2086: o combinado do Itaú no evento. Cada trecho sai pelo texto exato e uma vez só; no Inter ele é sempre vazio
      for (const [trecho, original] of DO_ITAU) {
        expect(antes.split(trecho)).toHaveLength(2);
        antes = antes.replace(trecho, () => original);
      }
      expect(createHash("sha256").update(antes.trim()).digest("hex")).toBe("0a396f7a616cf3b143b584c9abad975ea6ec08fa960dfa47a15cb7b41f973623");
    });

    it("emite com as mesmas chamadas ao banco e não anota pedido nenhum", async () => {
      const id = await criar();
      expect((await clicar(id, { vencimento: "2027-02-20", mensagem: "Obrigado" })).status).toBe(201);
      expect(banco.chamadas.map((c) => `${c.metodo} ${c.caminho}`).filter((c) => !c.includes("token"))).toEqual(["POST /cobranca/v3/cobrancas", "GET /cobranca/v3/cobrancas/cs-1"]);
      expect(await conta(id)).toMatchObject({ boletoStatus: "EMITIDO", boletoId: "cs-1", boletoPedidoSituacao: null, boletoPedidoEm: null, boletoPedidoDados: null });
      expect(email.enviados).toEqual([id]);
    });

    it("sem resposta, 500, 429 e recusa: a mesma mensagem de antes, a conta sem marca e a rotina nova não toca nela", async () => {
      for (const [jeito, texto] of [["cria e cala", "O banco não respondeu em 20 s."], [{ status: 500 }, "O banco recusou o boleto (500): Erro"], [{ status: 429 }, "O banco recusou o boleto (429): Erro"], [RECUSA, 'O banco recusou o boleto (400): CEP do cliente: CEP inexistente (enviado: "74000000")']] as const) {
        const id = await criar();
        banco.jeitos = [jeito];
        expect(await clicar(id)).toEqual({ status: 502, json: { erro: texto } });
        expect(await conta(id)).toMatchObject({ boletoStatus: null, boletoId: null, boletoPedidoSituacao: null, boletoPedidoAviso: null });
      }
      const antes = banco.chamadas.length;
      hora("08:45");
      expect(await passada()).toMatchObject({ vistos: 0 });
      expect(banco.chamadas).toHaveLength(antes);
      expect(await sino()).toBe(0);
    });

    it("as chaves 2 e 3 sozinhas não mudam nada", async () => {
      await chaves(daEmpresa, true, true);
      const id = await criar();
      banco.jeitos = [{ status: 429 }];
      expect((await clicar(id)).status).toBe(502);
      expect(await conta(id)).toMatchObject({ boletoPedidoSituacao: null });
    });
  });

  it("sem a chave geral, a emissão nem lê as chaves da empresa: zero consulta a mais", async () => {
    await chaves(false);
    const consultasDaEmissao = async (geral: string) => {
      vi.stubEnv("BOLETO_INTER_CONFIRMAR", geral);
      const id = await criar();
      consultas.length = 0;
      expect((await clicar(id)).status).toBe(201);
      return consultas.slice(0, consultas.findIndex((c) => c.op === "contaReceber.update") + 1);
    };
    const lerChaves = (c: (typeof consultas)[number]) => c.op === "integracaoInter.findUnique" && !!c.args?.select?.boletoConfirmar;
    const sem = await consultasDaEmissao(""), com = await consultasDaEmissao("1");
    expect(sem.filter(lerChaves)).toEqual([]);
    // Com a geral ligada, a única diferença é ler as chaves (e o contador funciona)
    expect(com.filter(lerChaves)).toHaveLength(1);
    expect(com.filter((c) => !lerChaves(c)).map((c) => c.op)).toEqual(sem.map((c) => c.op));
  });

  describe("ponto 1: um boleto só", () => {
    beforeEach(() => chaves(true));

    it("tudo certo: a mesma resposta e as mesmas chamadas de antes, e a conta fica sem marca", async () => {
      const id = await criar();
      const r = await clicar(id);
      expect(r.status).toBe(201);
      expect(r.json).toMatchObject({ boletoId: "cs-1", boletoLinhaDigitavel: "0779 cs-1", boletoPixCopiaECola: "pix-cs-1" });
      expect(banco.chamadas.filter((c) => !c.caminho.includes("token"))).toHaveLength(2);
      expect(await conta(id)).toMatchObject({ boletoStatus: "EMITIDO", boletoBanco: "INTER", boletoPedidoSituacao: null, boletoPedidoDados: null });
      expect(email.enviados).toEqual([id]);
      expect((await clicar(id)).json.erro).toMatch(/Já existe um boleto/);
      expect(pedidos()).toHaveLength(1);
    });

    for (const jeito of ["cria e cala", "cria e corta", { status: 500, cria: true }, { status: 503, cria: true }] as Jeito[]) {
      it(`${typeof jeito === "string" ? jeito : `cria e responde ${jeito.status}`}: a busca acha e adota; um boleto só, com códigos e e-mail`, async () => {
        const id = await criar();
        banco.jeitos = [jeito];
        const r = await clicar(id);
        expect(r.status).toBe(202);
        expect(r.json).toMatchObject({ emEspera: true, situacao: "A_CONFIRMAR", texto: expect.stringContaining("Próxima busca às 08:30") });
        expect(await conta(id)).toMatchObject({ boletoStatus: null, boletoPedidoSituacao: "A_CONFIRMAR" });
        expect(email.enviados).toEqual([]);
        hora("08:30");
        expect(await passada()).toMatchObject({ emitidos: 1 });
        const c = await conta(id);
        expect(c).toMatchObject({ boletoStatus: "EMITIDO", boletoId: "cs-1", boletoLinhaDigitavel: "0779 cs-1", boletoPedidoSituacao: null, boletoPedidoAviso: null });
        expect(c.eventos.map((e: any) => e.detalhe)).toEqual(["Banco Inter · vence 20/02/2027 · encontrado no banco"]);
        expect([noBanco().length, pedidos().length, email.enviados.length]).toEqual([1, 1, 1]);
      });
    }

    it("não criou: repete dentro do prazo do banco, com exatamente os mesmos dados", async () => {
      const id = await criar({ dataVencimento: null });
      banco.jeitos = ["cala"];
      expect((await clicar(id, { mensagem: "Obrigado", descontoValor: 10 })).status).toBe(202);
      hora("08:30");
      expect(await passada()).toMatchObject({ emitidos: 1 });
      expect(pedidos()).toHaveLength(2);
      expect(pedidos()[1].corpo).toEqual(pedidos()[0].corpo);
      expect(noBanco()).toHaveLength(1);
    });

    it("a busca demora a mostrar e o banco estranha a repetição: volta para a procura, nunca vira dado errado", async () => {
      await chaves(true, true);
      const id = await criar();
      banco.jeitos = ["cria e cala"]; banco.demoraNaBusca = 40 * 60_000;
      await clicar(id);
      hora("08:30"); await passada();
      expect(pedidos()).toHaveLength(2);
      expect(await conta(id)).toMatchObject({ boletoPedidoSituacao: "A_CONFIRMAR", boletoPedidoAviso: "Resposta do banco: O banco recusou o boleto (400): Cobrança já solicitada." });
      hora("09:30"); await passada();
      expect(await conta(id)).toMatchObject({ boletoStatus: "EMITIDO", boletoId: "cs-1" });
      expect(noBanco()).toHaveLength(1);
    });

    it("se o banco devolver o mesmo código na repetição, é o mesmo boleto", async () => {
      const id = await criar();
      banco.jeitos = ["cria e cala"]; banco.demoraNaBusca = 40 * 60_000; banco.repetido = "mesmo codigo";
      await clicar(id);
      hora("08:30"); await passada();
      expect(await conta(id)).toMatchObject({ boletoId: "cs-1", boletoStatus: "EMITIDO" });
      expect(noBanco()).toHaveLength(1);
    });

    it("passada a trava de 30 minutos, a rotina só procura o dia todo; avisa depois das 3 h e só emite na manhã seguinte", async () => {
      const id = await criar();
      banco.jeitos = ["cala", "cala"];
      await clicar(id);
      hora("08:30"); await passada();
      expect(pedidos()).toHaveLength(2);
      for (let m = 8 * 60 + 45; m < 24 * 60; m += 15) {
        hora(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
        await passada();
        if (m === 11 * 60) expect(await sino()).toBe(0);
        if (m === 11 * 60 + 30) expect(await sino()).toBe(1);
      }
      expect(pedidos()).toHaveLength(2);
      expect(buscas()).toHaveLength(3); // ~15 min, 1 h e 3 h
      hora("06:00", "2027-02-03"); await passada();
      expect(pedidos()).toHaveLength(2);
      hora("08:00", "2027-02-03");
      expect(await passada()).toMatchObject({ emitidos: 1 });
      expect(buscas()).toHaveLength(4);
      expect(pedidos()).toHaveLength(3);
      expect(banco.chamadas.filter((c) => !c.caminho.includes("token")).map((c) => c.caminho.includes("?") ? "busca" : c.metodo).filter((x) => x !== "GET").slice(-2)).toEqual(["busca", "POST"]);
      expect(noBanco()).toHaveLength(1);
      expect(await sino()).toBe(0);
    });

    it("Emitir de novo: antes das 3 h só procura; depois, procura mais uma vez e pede", async () => {
      const id = await criar();
      banco.jeitos = ["cala", "cala"];
      await clicar(id);
      hora("08:30"); await passada();
      hora("10:00");
      expect((await clicar(id)).status).toBe(202);
      expect(pedidos()).toHaveLength(2);
      hora("11:30"); await passada();
      hora("14:00");
      const antes = buscas().length;
      expect((await clicar(id, { vencimento: "2027-02-25" })).status).toBe(201);
      expect(buscas()).toHaveLength(antes + 1);
      expect(pedidos()).toHaveLength(3);
      expect(await conta(id)).toMatchObject({ boletoStatus: "EMITIDO", boletoPedidoSituacao: null });
      expect(pedidos()[2].corpo.dataVencimento).toBe("2027-02-25");
    });

    it("Emitir de novo acha o boleto que apareceu tarde: adota, não pede outro", async () => {
      const id = await criar();
      banco.jeitos = ["cria e cala"]; banco.demoraNaBusca = 5 * 3_600_000;
      await clicar(id);
      for (const h of ["08:30", "09:30", "11:30"]) { hora(h); await passada(); }
      const antes = pedidos().length;
      hora("14:00");
      expect((await clicar(id)).status).toBe(201);
      expect(pedidos()).toHaveLength(antes);
      expect(noBanco()).toHaveLength(1);
    });

    it("busca que falha não conta como vazia: nem o clique, nem a manhã seguinte pedem outro", async () => {
      const id = await criar();
      banco.jeitos = ["cria e cala"]; banco.busca = Array(6).fill(500);
      await clicar(id);
      hora("08:30"); await passada();
      hora("14:00"); expect((await clicar(id)).status).toBe(202);
      hora("08:00", "2027-02-03"); await passada();
      expect(pedidos()).toHaveLength(1);
      expect(await sino()).toBe(1);
      banco.busca = [];
      hora("08:15", "2027-02-03"); await passada();
      expect(await conta(id)).toMatchObject({ boletoId: "cs-1", boletoStatus: "EMITIDO" });
    });

    it("dois no banco: só avisa, com os dois códigos; não cancela nem adota. Cancelado um deles, o outro entra sozinho", async () => {
      const id = await criar();
      banco.jeitos = ["cria e cala"];
      await clicar(id);
      banco.cobrancas.push({ ...banco.cobrancas[0], codigo: "cs-outro" });
      hora("08:30"); await passada();
      expect(await conta(id)).toMatchObject({ boletoStatus: null, boletoPedidoSituacao: "DOIS", boletoPedidoAviso: "O banco tem 2 boletos desta conta: cs-1 e cs-outro. Cancele o que sobra no Internet Banking do Inter." });
      expect(await sino()).toBe(1);
      expect(banco.chamadas.some((c) => c.caminho.includes("cancelar"))).toBe(false);
      hora("15:00"); expect((await clicar(id)).status).toBe(202);
      expect(pedidos()).toHaveLength(1);
      banco.cobrancas[0].situacao = "CANCELADO";
      hora("08:00", "2027-02-03"); await passada();
      expect(await conta(id)).toMatchObject({ boletoId: "cs-outro", boletoStatus: "EMITIDO", boletoPedidoSituacao: null });
    });

    it("Procurar no banco só procura: nunca emite, nem depois das 3 h, nem com a chave desligada", async () => {
      const id = await criar(), limpa = await criar();
      banco.jeitos = ["cala"];
      await clicar(id);
      const antes = pedidos().length;
      hora("08:32"); expect((await clicar(id, { soProcurar: true })).status).toBe(202);
      hora("14:00"); expect((await clicar(id, { soProcurar: true })).status).toBe(202);
      expect(buscas()).toHaveLength(2);
      expect((await clicar(limpa, { soProcurar: true })).status).toBe(400);
      await chaves(false);
      expect((await clicar(id, { soProcurar: true })).status).toBe(400);
      expect(pedidos()).toHaveLength(antes);
    });

    it("conta com boleto em dúvida não pode ser excluída; recebida em dinheiro, o aviso de recusa some", async () => {
      const { DELETE } = await import("@/app/api/contas-receber/[id]/route");
      const { pedidoNaTela } = await import("@/lib/financeiro/boleto-pedido");
      const id = await criar();
      banco.jeitos = ["cria e cala"];
      await clicar(id);
      const r = await DELETE(new NextRequest("http://localhost/api/x", { method: "DELETE", body: "{}" }), { params: Promise.resolve({ id }) });
      expect(r.status).toBeGreaterThanOrEqual(400);
      expect((await conta(id)).excluidaEm).toBeNull();
      const b = await criar({ boletoPedidoSituacao: "RECUSADO", boletoPedidoAviso: "CEP inexistente" });
      expect(await sino()).toBe(1);
      await prisma.contaReceber.update({ where: { id: b }, data: { status: "RECEBIDO", valorRecebido: 700 } });
      expect(await sino()).toBe(0);
      expect(pedidoNaTela(await conta(b))).toBeNull();
    });

    it("duas rotinas e o clique ao mesmo tempo: um pedido só", async () => {
      const id = await criar();
      banco.atraso = 80;
      const r = await Promise.all([rotinaEmite(id), rotinaEmite(id), clicar(id).then((x) => String(x.status)), rotinaEmite(id)]);
      expect(r.filter((x) => x === "saiu" || x === "201")).toHaveLength(1);
      expect(pedidos()).toHaveLength(1);
      expect(noBanco()).toHaveLength(1);
      expect(email.enviados).toHaveLength(1);
    });

    it("duas passadas juntas sobre o pedido em dúvida: uma busca e um pedido", async () => {
      const id = await criar();
      banco.jeitos = ["cala"];
      await clicar(id);
      hora("08:30");
      await Promise.all([passada(), passada(), rotinaEmite(id)]);
      expect(buscas()).toHaveLength(1);
      expect(pedidos()).toHaveLength(2);
      expect(noBanco()).toHaveLength(1);
    });

    it("o servidor caiu depois de pedir: a posse vence e o próximo procura antes de tudo", async () => {
      const id = await criar();
      await clicar(id);
      const c = await conta(id);
      await prisma.contaReceber.update({ where: { id }, data: {
        boletoId: null, boletoStatus: null, boletoPedidoSituacao: "ENVIANDO", boletoPedidoEm: new Date(), boletoPedidoAte: new Date(Date.now() + 90_000), boletoPedidoProxima: new Date(Date.now() + 600_000),
        boletoPedidoDados: { envio: { seuNumero: c.numero.replace(/\D/g, ""), valorNominal: 700, dataVencimento: "2027-02-20", pagador: { nome: "Hospital", cpfCnpj: "11222333000181", tipoPessoa: "JURIDICA" } }, opcoes: { usuarioId: "u1" } },
      } });
      expect(await rotinaEmite(id)).toBe("BoletoEmEspera");
      hora("08:30");
      expect(await passada()).toMatchObject({ emitidos: 1 });
      expect(pedidos()).toHaveLength(1);
      expect(await conta(id)).toMatchObject({ boletoId: "cs-1", boletoStatus: "EMITIDO" });
    });

    it("a conta foi recebida à mão enquanto o pedido estava em dúvida: grava o boleto, avisa e não manda ao cliente", async () => {
      const id = await criar();
      banco.jeitos = ["cria e cala"];
      await clicar(id);
      await prisma.contaReceber.update({ where: { id }, data: { status: "RECEBIDO", valorRecebido: 700 } });
      hora("08:30"); await passada();
      expect(await conta(id)).toMatchObject({ boletoId: "cs-1", boletoStatus: "EMITIDO", boletoPedidoSituacao: "DIVERGE", boletoPedidoAviso: "A conta saiu da cobrança e o boleto cs-1 vale no banco. Cancele o boleto." });
      expect(email.enviados).toEqual([]);
      expect(await sino()).toBe(1);
    });

    it("o cliente pagou o boleto que estava em dúvida: a conta baixa pelo caminho de sempre", async () => {
      const id = await criar();
      banco.jeitos = ["cria e cala"];
      await clicar(id);
      banco.cobrancas[0].situacao = "RECEBIDO";
      hora("08:30"); await passada();
      expect(await conta(id)).toMatchObject({ boletoStatus: "PAGO", status: "RECEBIDO", recebimentos: [expect.objectContaining({ origem: "BOLETO" })] });
      expect(email.enviados).toEqual([]);
    });

    it("segunda via: o boleto antigo cancelado e o número igual em outra conta não confundem a busca", async () => {
      const id = await criar({ numero: "CR-77", boletoId: "cs-velho", boletoStatus: "CANCELADO", boletoBanco: "INTER" });
      await criar({ numero: "CR-7/7", boletoId: "cs-vizinha", boletoStatus: "EMITIDO", boletoBanco: "INTER" });
      const igual = { seuNumero: "77", valor: 700, venc: "2027-02-20", doc: "11222333000181", em: Date.now() - 86_400_000 };
      banco.cobrancas.push({ ...igual, codigo: "cs-velho", situacao: "CANCELADO" }, { ...igual, codigo: "cs-vizinha", situacao: "A_RECEBER" });
      banco.jeitos = ["cria e cala"];
      await clicar(id);
      hora("08:30"); await passada();
      expect(await conta(id)).toMatchObject({ boletoId: "cs-1", boletoStatus: "EMITIDO" });
    });

    it("dado errado no primeiro pedido, sem a chave 2: a mensagem de sempre e a conta livre", async () => {
      const id = await criar();
      banco.jeitos = [RECUSA];
      expect((await clicar(id)).status).toBe(502);
      expect(await conta(id)).toMatchObject({ boletoPedidoSituacao: null });
      expect((await clicar(id)).status).toBe(201);
    });
  });

  describe("ponto 2: nova tentativa no mesmo dia", () => {
    beforeEach(() => chaves(true, true));

    it("limite de chamadas (429): falha passageira, tenta em 15 min", async () => {
      const id = await criar();
      hora("09:00"); banco.jeitos = [{ status: 429 }];
      const r = await clicar(id);
      expect(r).toMatchObject({ status: 202, json: { situacao: "NOVA_TENTATIVA", texto: expect.stringContaining("Nova tentativa às 09:15.") } });
      hora("09:15");
      expect(await passada()).toMatchObject({ emitidos: 1 });
      expect([buscas().length, pedidos().length, noBanco().length]).toEqual([0, 2, 1]);
      expect(email.enviados).toEqual([id]);
    });

    it("banco fora do ar antes do pedido: 15 min, 1 h e 3 h; depois para e avisa", async () => {
      // Empresa sem token na memória: a falha é na autenticação, antes de qualquer pedido
      await prisma.integracaoInter.update({ where: { empresaId: "e1" }, data: { clientId: "outro" } });
      const id = await criar();
      hora("09:00"); banco.token = [503, 503, 503, 503];
      expect((await clicar(id)).status).toBe(202);
      for (const h of ["09:15", "10:00"]) { hora(h); await passada(); expect(await conta(id)).toMatchObject({ boletoPedidoSituacao: "NOVA_TENTATIVA" }); }
      expect(await sino()).toBe(0);
      hora("12:00"); await passada();
      expect(await conta(id)).toMatchObject({ boletoPedidoSituacao: "FALHOU" });
      expect(await sino()).toBe(1);
      expect(pedidos()).toHaveLength(0);
      expect((await clicar(id)).status).toBe(201);
      await prisma.integracaoInter.update({ where: { empresaId: "e1" }, data: { clientId: "id" } });
    });

    it("recusa por dado errado: na hora, sem insistir; corrigido o cadastro, a rotina emite", async () => {
      const id = await criar();
      banco.jeitos = [RECUSA];
      expect(await rotinaEmite(id)).toBe("BoletoRecusado");
      expect(await conta(id)).toMatchObject({ boletoPedidoSituacao: "RECUSADO", boletoPedidoAviso: expect.stringContaining("CEP inexistente") });
      expect(await sino()).toBe(1);
      hora("09:30"); await passada();
      hora("08:23", "2027-02-03");
      expect(await rotinaEmite(id)).toBe("BoletoRecusado");
      expect(pedidos()).toHaveLength(1);
      await prisma.cliente.update({ where: { id: "c1" }, data: { cep: "74001-000" } });
      expect(await rotinaEmite(id)).toBe("saiu");
      await prisma.cliente.update({ where: { id: "c1" }, data: { cep: "74000-000" } });
      expect(await sino()).toBe(0);
    });

    it("sem resposta continua no ponto 1: procura antes de tentar de novo", async () => {
      const id = await criar();
      banco.jeitos = ["cria e cala"];
      await clicar(id);
      expect(await conta(id)).toMatchObject({ boletoPedidoSituacao: "A_CONFIRMAR" });
      hora("08:30"); await passada();
      expect([buscas().length, pedidos().length]).toEqual([1, 1]);
    });

    it("contrato: espera o banco sem gastar tentativa, conclui quando o boleto aparece; recusa vira pendência na hora", async () => {
      const { processarExecucao } = await import("@/lib/faturamento/rotina-contratos-server");
      const montar = async (k: string) => {
        await prisma.contrato.create({ data: { id: `ct-${k}`, empresaId: "e1", clienteId: "c1", numero: `CT-${k}`, tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2027-01-01"), status: "ATIVO", faturamentoAutomatico: true, emitirBoletoAuto: true, valorMensal: 700 } });
        await prisma.medicao.create({ data: { id: `m-${k}`, empresaId: "e1", clienteId: "c1", contratoId: `ct-${k}`, numero: `M-${k}`, status: "NF_EMITIDA", ano: 2027, mes: 2, tokenPublico: `tok-${k}`, valorLiquido: 700 } });
        const id = await criar({ medicaoId: `m-${k}` });
        const ex = await prisma.faturamentoContratoExecucao.create({ data: { empresaId: "e1", contratoId: `ct-${k}`, refAno: 2027, refMes: 2, medicaoId: `m-${k}`, etapa: "BOLETO", situacao: "PENDENTE" } });
        return { id, ex: ex.id as string };
      };
      const situacao = (id: string) => prisma.faturamentoContratoExecucao.findUnique({ where: { id }, select: { situacao: true, tentativas: true, erro: true } });
      const a = await montar("a");
      banco.jeitos = ["cria e cala"];
      await processarExecucao(a.ex);
      expect(await situacao(a.ex)).toEqual({ situacao: "AGUARDANDO", tentativas: 0, erro: null });
      hora("08:30"); await passada();
      expect(await situacao(a.ex)).toMatchObject({ situacao: "CONCLUIDA" });
      const b = await montar("b");
      banco.jeitos = [RECUSA];
      await processarExecucao(b.ex);
      expect(await situacao(b.ex)).toMatchObject({ situacao: "PENDENCIA", erro: expect.stringContaining("CEP inexistente") });
      const antes = pedidos().length;
      await processarExecucao(b.ex);
      expect(pedidos()).toHaveLength(antes);
      // "Tentar de novo" volta a execução para a fila e insiste
      await prisma.faturamentoContratoExecucao.update({ where: { id: b.ex }, data: { situacao: "PENDENTE" } });
      await processarExecucao(b.ex);
      expect(await situacao(b.ex)).toMatchObject({ situacao: "CONCLUIDA" });
      expect(noBanco()).toHaveLength(2);
    });
  });

  describe("ponto 5: muitos ao mesmo tempo", () => {
    it("37 de uma vez com 3 conexões: todos saem, no máximo 5 por vez, dentro do limite por minuto e nenhum em dobro", async () => {
      await chaves(true, true, true);
      hora("08:23", "2027-02-02");
      const ids = await Promise.all(Array.from({ length: 37 }, () => criar()));
      banco.atraso = 40;
      const r = await Promise.all(ids.map(rotinaEmite));
      expect(new Set(r)).toEqual(new Set(["saiu", "BoletoEmEspera"]));
      expect(banco.maximo).toBeLessThanOrEqual(5);
      expect(await prisma.contaReceber.count({ where: { boletoPedidoSituacao: "FILA" } })).toBeGreaterThan(20);
      hora("08:30");
      const dormir = async (ms: number) => { vi.setSystemTime(Date.now() + ms); };
      await rodarPedidos("e1", Date.now() + 600_000, dormir);
      expect(await prisma.contaReceber.count({ where: { boletoStatus: "EMITIDO", boletoLinhaDigitavel: { not: null }, boletoPedidoSituacao: null } })).toBe(37);
      expect(new Set(banco.cobrancas.map((c: Cobranca) => c.seuNumero)).size).toBe(37);
      expect([noBanco().length, pedidos().length, email.enviados.length]).toEqual([37, 37, 37]);
      // Mais de uma por vez, nunca mais de 5
      expect(banco.maximo).toBeGreaterThan(1);
      expect(banco.maximo).toBeLessThanOrEqual(5);
      // Nenhuma janela de 60 s passa do limite do banco (120 em Produção)
      const t = banco.chamadas.filter((c) => !c.caminho.includes("token")).map((c) => c.em);
      expect(Math.max(...t.map((x) => t.filter((y) => y >= x && y < x + 60_000).length))).toBeLessThanOrEqual(100);
    });

    it("37 com o banco calado: ninguém fica em dobro e todos se resolvem na busca", async () => {
      await chaves(true, true, true);
      const ids = await Promise.all(Array.from({ length: 37 }, () => criar()));
      banco.jeitos = Array.from({ length: 37 }, (_, i) => (i % 2 ? "cria e cala" : { status: 500, cria: true }));
      await Promise.all(ids.map(rotinaEmite));
      const dormir = async (ms: number) => { vi.setSystemTime(Date.now() + ms); };
      for (const h of ["08:30", "08:45", "09:00", "09:30", "09:45", "10:00"]) { hora(h); await rodarPedidos("e1", Date.now() + 600_000, dormir); }
      expect(await prisma.contaReceber.count({ where: { boletoStatus: "EMITIDO" } })).toBe(37);
      expect([noBanco().length, pedidos().length]).toEqual([37, 37]);
    });

    it("sai da fila e o banco falha, sem a chave 2: a conta mostra que não saiu", async () => {
      await chaves(true, false, true);
      const id = await criar({ boletoPedidoSituacao: "FILA", boletoPedidoProxima: new Date(), boletoPedidoDados: { envio: {}, opcoes: { usuarioId: "u1" } } });
      banco.jeitos = [{ status: 429 }];
      expect(await passada()).toMatchObject({ erros: 1 });
      expect(await conta(id)).toMatchObject({ boletoPedidoSituacao: "FALHOU", boletoPedidoAviso: "O banco respondeu com erro (429): Erro" });
      expect(await sino()).toBe(1);
    });

    it("o banco devolve 429: o minuto fecha para a empresa e a conta volta na nova tentativa", async () => {
      await chaves(true, true, true);
      const a = await criar(), b = await criar();
      banco.jeitos = [{ status: 429 }];
      await clicar(a);
      expect((await clicar(b)).json).toMatchObject({ situacao: "FILA" });
      expect(pedidos()).toHaveLength(1);
      hora("08:45"); await passada();
      expect(noBanco()).toHaveLength(2);
    });
  });
});
