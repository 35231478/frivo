/**
 * O teste da emissão do Inter pela tela e as chaves (docs/financeiro/boleto-inter-teste-e-chaves.md). PostgreSQL real,
 * rota real; só a REDE é simulada: o módulo `https` vira um Inter falso. Nenhuma chamada sai da máquina.
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/inter-teste-pg
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_inter_emissao_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const MIN = 60_000;

const sessao = vi.hoisted(() => ({ atual: null as any }));
const banco = vi.hoisted(() => ({
  cobrancas: [] as any[], chamadas: [] as { metodo: string; caminho: string; corpo: any; host: string }[], n: 0,
  /** Um jeito por pedido, na ordem (vazio = cria): "cria", "cria e cala", "cala" ou { status, corpo } */
  jeitos: [] as any[],
  demoraNaBusca: 40_000,
  repetido: "recusa" as "recusa" | "mesmo codigo" | "outro boleto" | "cala" | "429" | "500",
  buscaErro: 0, cancelarErro: 0,
  /** Muda o item da busca (o banco com outros campos) */
  item: null as null | ((x: any) => any),
}));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const emails = vi.hoisted(() => [] as string[]);
vi.mock("@/lib/email", () => ({ enviarBoleto: vi.fn(async (id: string) => { emails.push(id); return { ok: true }; }), getEmailsCobranca: vi.fn(async () => []) }));
vi.mock("https", async () => {
  const { EventEmitter: EE } = await import("node:events");
  const criar = (c: any) => { const x = { codigo: `cs-${++banco.n}`, seuNumero: c.seuNumero, valor: c.valorNominal, venc: c.dataVencimento, doc: c.pagador.cpfCnpj, situacao: "A_RECEBER", em: Date.now() }; banco.cobrancas.push(x); return x.codigo; };
  const responder = (metodo: string, caminho: string, corpo: any): [number, any] | "cala" => {
    if (caminho === "/oauth/v2/token") return [200, { access_token: "tok-secreto", expires_in: 3600 }];
    if (metodo === "POST" && caminho === "/cobranca/v3/cobrancas") {
      const igual = banco.cobrancas.find((c) => Date.now() - c.em < 30 * 60_000 && c.seuNumero === corpo.seuNumero && c.valor === corpo.valorNominal && c.venc === corpo.dataVencimento && c.doc === corpo.pagador.cpfCnpj);
      if (igual) {
        const r = banco.repetido;
        if (r === "recusa") return [400, { title: "Pedido inválido. Atualize a página e tente de novo.", detail: "Cobrança já solicitada." }];
        if (r === "mesmo codigo") return [200, { codigoSolicitacao: igual.codigo }];
        if (r === "cala") return "cala";
        if (r === "429") { banco.repetido = "recusa"; return [429, { title: "Limite" }]; }
        if (r === "500") return [500, { title: "Erro interno" }];
        return [200, { codigoSolicitacao: criar(corpo) }];
      }
      const j = banco.jeitos.shift() ?? "cria";
      if (j === "cala") return "cala";
      if (j === "cria e cala") { criar(corpo); return "cala"; }
      if (typeof j === "object") return [j.status, j.corpo];
      return [200, { codigoSolicitacao: criar(corpo) }];
    }
    if (metodo === "GET" && caminho.startsWith("/cobranca/v3/cobrancas?")) {
      if (banco.buscaErro > 0) { banco.buscaErro--; return [500, { title: "Fora do ar" }]; }
      const q = new URLSearchParams(caminho.split("?")[1]);
      const lista = banco.cobrancas.filter((c) => c.seuNumero === q.get("seuNumero") && Date.now() - c.em >= banco.demoraNaBusca);
      return [200, { totalPaginas: 1, totalElementos: lista.length, cobrancas: lista.map((c) => {
        const x = { cobranca: { codigoSolicitacao: c.codigo, seuNumero: c.seuNumero, valorNominal: c.valor, situacao: c.situacao, pagador: { cpfCnpj: c.doc } }, boleto: { nossoNumero: "1" } };
        return banco.item ? banco.item(x) : x;
      }) }];
    }
    const m = /^\/cobranca\/v3\/cobrancas\/([^/]+)(\/cancelar)?$/.exec(caminho);
    const c = m && banco.cobrancas.find((x) => x.codigo === m[1]);
    if (!c) return [404, { title: "Cobrança não encontrada" }];
    if (m![2]) { if (banco.cancelarErro > 0) { banco.cancelarErro--; return [500, { title: "Fora do ar" }]; } c.situacao = "CANCELADO"; return [204, null]; }
    return [200, { cobranca: { situacao: c.situacao } }];
  };
  const request = (o: any, cb: (r: any) => void) => {
    const req: any = new EE(); let texto = "", limite = () => {};
    req.write = (c: string) => { texto += c; };
    req.setTimeout = (_: number, f: () => void) => { limite = f; return req; };
    req.destroy = (e: Error) => req.emit("error", e);
    req.end = () => {
      let corpo: any = null; try { corpo = texto ? JSON.parse(texto) : null; } catch { corpo = "form"; }
      banco.chamadas.push({ metodo: o.method, caminho: o.path, corpo, host: o.hostname });
      setTimeout(() => {
        const r = responder(o.method, o.path, corpo);
        if (r === "cala") { limite(); return; }
        const res: any = new EE(); res.statusCode = r[0];
        cb(res); if (r[1] !== null) res.emit("data", JSON.stringify(r[1])); res.emit("end");
      }, 0);
    };
    return req;
  };
  return { default: { request }, request };
});
vi.setConfig({ testTimeout: 60_000 });

const emitidos = () => banco.chamadas.filter((c) => c.metodo === "POST" && c.caminho === "/cobranca/v3/cobrancas");
const vivos = () => banco.cobrancas.filter((c) => c.situacao === "A_RECEBER");
const INICIO = new Date("2027-02-02T14:00:00-03:00");

describe.skipIf(!URL_PG)("Inter: o teste da emissão pela tela e as chaves (Inter falso)", () => {
  let prisma: any, rota: any;
  const erros: string[] = [];
  const chamar = async (corpo?: unknown) => {
    const r = corpo === undefined ? await rota.GET() : await rota.POST(new NextRequest("http://localhost/api/integracoes/inter/emissao", { method: "POST", body: JSON.stringify(corpo) }));
    return { status: r.status, json: await r.json() };
  };
  const logar = (id = "u1", empresaId = "e1", role = "ADMIN") => { sessao.atual = { user: { id, empresaId, role, permissoes: permissoesTotais() } }; };
  const iniciar = () => chamar({ acao: "INICIAR", confirmo: true });
  const etapa = (j: any, id: string) => j.teste.etapas.find((e: any) => e.id === id);
  const passar = (ms: number) => vi.setSystemTime(new Date(Date.now() + ms));
  /** A janela aberta: anda na hora de cada passo, até acabar, até `ate` ms ou até a condição */
  const janela = async (o: { ate?: number; parar?: (j: any) => boolean } = {}) => {
    const fim = Date.now() + (o.ate ?? 5 * 60 * MIN);
    let j = (await chamar()).json;
    for (let i = 0; i < 600 && j.teste?.emAndamento && !o.parar?.(j); i++) {
      const em = Math.max(new Date(j.teste.proximaEm).getTime(), Date.now() + 2_000);
      if (em > fim) break;
      vi.setSystemTime(new Date(em));
      const r = await chamar({ acao: "SEGUIR" });
      expect(r.status).toBe(200);
      j = r.json;
    }
    return j;
  };
  const integ = (data: object, empresaId = "e1") => prisma.integracaoInter.update({ where: { empresaId }, data });
  const chave = (id: string, ligar: boolean) => chamar({ acao: "CHAVE", chave: id, ligar });
  const ligadas = async () => { const i = await prisma.integracaoInter.findUnique({ where: { empresaId: "e1" } }); return [i.boletoConfirmar, i.boletoNovaTentativa, i.boletoFila]; };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=12`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    rota = await import("@/app/api/integracoes/inter/emissao/route");
    const { criptografar } = await import("@/lib/crypto");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Termofrio de teste", cnpj: "12.345.678/0001-90", email: "e@x.com", cep: "74000-000", endereco: "Rua 1", numero: "10", bairro: "Centro", cidade: "Goiânia", estado: "GO" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" }, { id: "u2", empresaId: "e2", nome: "Bia", email: "bia@x.com", senha: "x", role: "ADMIN" },
      { id: "u3", empresaId: "e1", nome: "Caio", email: "caio@x.com", senha: "x", role: "OPERADOR" },
    ] });
    const cred = { ativo: true, ambiente: "PRODUCAO" as const, clientId: "cid", contaCorrente: "123456", clientSecret: criptografar("SEGREDO-CLIENTE"), certificado: criptografar("CERT-PEM"), chavePrivada: criptografar("CHAVE-PEM") };
    await prisma.integracaoInter.createMany({ data: [{ empresaId: "e1", ...cred }, { empresaId: "e2", ...cred, clientId: "cid2" }] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "11222333000181", cep: "74000000", endereco: "Rua 1", cidade: "Goiânia", estado: "GO" } });
    vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => { erros.push(a.map(String).join(" ")); });
  }, 240_000);
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(INICIO);
    vi.stubEnv("BOLETO_INTER_CONFIRMAR", "");
    Object.assign(banco, { cobrancas: [], chamadas: [], n: 0, jeitos: [], demoraNaBusca: 40_000, repetido: "recusa", buscaErro: 0, cancelarErro: 0, item: null });
    await prisma.interTesteEmissao.deleteMany();
    await prisma.contaReceber.deleteMany();
    await prisma.empresaEvento.deleteMany();
    await integ({ ativo: true, ambiente: "PRODUCAO", clientId: "cid", boletoConfirmar: false, boletoNovaTentativa: false, boletoFila: false });
    logar();
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });
  afterAll(async () => { await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await prisma?.$disconnect(); });

  it("aprovado: aparece em 40 segundos, a repetição sai aos 10 minutos e é recusada, tudo cancelado no fim", async () => {
    expect((await chamar()).json).toMatchObject({ producao: true, impedimento: null, teste: null, aprovado: false });
    expect(banco.chamadas).toEqual([]); // abrir a tela não fala com o banco
    const r = await iniciar();
    expect([r.status, r.json.teste.emAndamento, banco.chamadas.length]).toEqual([200, true, 0]);
    const j = await janela();
    expect([j.teste.emAndamento, j.teste.veredito, j.teste.titulo, j.aprovado]).toEqual([false, "PODE", "Pode ligar", true]);
    expect(j.teste.motivos).toEqual([expect.stringMatching(/^O boleto apareceu na busca em \d+ segundos\.$/), "O banco recusou o pedido repetido e não criou outro boleto. Resposta: Cobrança já solicitada."]);
    // O pedido: CNPJ da própria empresa, R$ 2,50, número reservado, igual nas duas vezes
    expect(emitidos()).toHaveLength(2);
    expect(emitidos()[1].corpo).toEqual(emitidos()[0].corpo);
    expect(emitidos()[0].corpo).toMatchObject({ valorNominal: 2.5, dataVencimento: "2027-02-12", pagador: { cpfCnpj: "12345678000190", nome: "Termofrio de teste" } });
    expect(emitidos()[0].corpo.seuNumero).toMatch(/^99\d{13}$/);
    // Fora de tudo: nenhuma conta, nenhum e-mail; no banco, nada em aberto
    expect([await prisma.contaReceber.count(), emails.length, banco.cobrancas.length, vivos().length]).toEqual([0, 0, 1, 0]);
    const minutos = (new Date(j.teste.concluidoEm).getTime() - INICIO.getTime()) / MIN;
    expect(minutos).toBeGreaterThan(10); expect(minutos).toBeLessThan(14);
    // Desligadas: o teste não liga nada
    expect(await ligadas()).toEqual([false, false, false]);
    const trilha = await prisma.empresaEvento.findMany({ orderBy: { criadoEm: "asc" } });
    expect(trilha.map((e: any) => [e.tipo, e.usuarioId, e.detalhe.split("\n")[0]])).toEqual([
      ["TRILHA_INTEGRACAO", "u1", "Iniciou o teste da emissão do Banco Inter"], ["TRILHA_INTEGRACAO", "u1", "Terminou o teste da emissão do Banco Inter"]]);
  });

  it("o banco devolve o mesmo código na repetição: pode ligar", async () => {
    banco.repetido = "mesmo codigo";
    await iniciar();
    const j = await janela();
    expect([j.teste.veredito, j.teste.motivos[1], banco.cobrancas.length, vivos().length]).toEqual(["PODE", "O pedido repetido devolveu o mesmo boleto.", 1, 0]);
  });

  it("a repetição cria outro boleto: não pode, e os dois são cancelados", async () => {
    banco.repetido = "outro boleto";
    await iniciar();
    const j = await janela();
    expect([j.teste.veredito, j.teste.titulo, j.aprovado]).toEqual(["NAO_PODE", "Não pode ligar", false]);
    expect(j.teste.motivos[0]).toBe("O pedido repetido criou outro boleto. Ligar poderia cobrar o cliente em dobro.");
    expect([banco.cobrancas.length, vivos().length, j.teste.boletos.map((b: any) => b.situacao)]).toEqual([2, 0, ["CANCELADO", "CANCELADO"]]);
    vi.stubEnv("BOLETO_INTER_CONFIRMAR", "1");
    expect(await chave("confirmar", true)).toMatchObject({ status: 409, json: { erro: "Disponível depois do teste da emissão aprovado." } });
  });

  it("a repetição fica sem resposta e o banco criou outro: a contagem descobre", async () => {
    banco.repetido = "cala";
    await iniciar();
    await janela({ parar: (j) => etapa(j, "REPETIR").estado === "feita" });
    // O segundo aparece na busca só depois, sem código conhecido
    banco.cobrancas.push({ ...banco.cobrancas[0], codigo: "cs-escondido", em: Date.now() });
    const j = await janela();
    expect([j.teste.veredito, vivos().length]).toEqual(["NAO_PODE", 0]);
    expect(j.teste.boletos.map((b: any) => b.codigo)).toContain("cs-escondido");
  });

  it.each(["cala", "500"] as const)("repetição sem resposta que diga algo (%s) e um boleto só: sem conclusão, nunca aprovado", async (repetido) => {
    banco.repetido = repetido;
    await iniciar();
    const j = await janela();
    expect([j.teste.veredito, j.aprovado, vivos().length]).toEqual(["SEM_CONCLUSAO", false, 0]);
    expect(j.teste.motivos[1]).toMatch(/^O banco não respondeu direito ao pedido repetido/);
  });

  it("limite de chamadas na repetição (429): o banco nem avaliou, então ela sai de novo um minuto depois", async () => {
    banco.repetido = "429";
    await iniciar();
    const j = await janela();
    expect([j.teste.veredito, emitidos().length, banco.cobrancas.length]).toEqual(["PODE", 3, 1]);
  });

  it("fechou no meio e voltou: continua de onde parou, sem pedir de novo", async () => {
    await iniciar();
    await janela({ ate: 2 * MIN });
    expect(emitidos()).toHaveLength(1);
    const chamadas = banco.chamadas.length;
    passar(12 * MIN); // janela fechada
    expect(banco.chamadas).toHaveLength(chamadas);
    const j = await janela();
    expect([j.teste.veredito, emitidos().length, banco.cobrancas.length, vivos().length]).toEqual(["PODE", 2, 1, 0]);
  });

  it("voltou depois dos 30 minutos: um pedido novo, uma vez só; no pior caso são três boletos, todos cancelados", async () => {
    banco.repetido = "outro boleto";
    await iniciar();
    await janela({ ate: 2 * MIN });
    passar(50 * MIN);
    const j = await janela();
    expect([j.teste.veredito, banco.cobrancas.length, vivos().length]).toEqual(["NAO_PODE", 3, 0]);
    expect(new Set(banco.cobrancas.map((c) => c.seuNumero)).size).toBe(2);
  });

  it("perdeu o prazo duas vezes: sem conclusão, com dois boletos no máximo, cancelados", async () => {
    await iniciar();
    await janela({ ate: 1 * MIN }); passar(40 * MIN);
    await janela({ ate: 1 * MIN }); passar(40 * MIN);
    const j = await janela();
    expect([j.teste.veredito, banco.cobrancas.length, vivos().length]).toEqual(["SEM_CONCLUSAO", 2, 0]);
    expect(j.teste.motivos[0]).toMatch(/^O pedido repetido não saiu no prazo/);
  });

  it("busca lenta (25 minutos) sem outro boleto: pode, com o aviso; a contagem espera o segundo ter tempo de aparecer", async () => {
    banco.demoraNaBusca = 25 * MIN;
    await iniciar();
    const j = await janela();
    expect([j.teste.veredito, j.teste.motivos.length]).toEqual(["PODE", 3]);
    expect((new Date(j.teste.concluidoEm).getTime() - INICIO.getTime()) / MIN).toBeGreaterThan(35);
  });

  it("não aparece em 3 horas: não pode, e o boleto conhecido é cancelado mesmo assim", async () => {
    banco.demoraNaBusca = 9e9;
    await iniciar();
    const j = await janela();
    expect([j.teste.veredito, j.teste.motivos[0], vivos().length]).toEqual(["NAO_PODE", "O boleto não apareceu na busca em 3 horas. A proteção depende dessa busca.", 0]);
    expect(banco.chamadas.filter((c) => c.caminho.includes("?")).length).toBeLessThan(90);
  });

  it("campos diferentes na busca: não pode, com os nomes dos campos e nenhum valor", async () => {
    banco.item = (x) => ({ cobranca: { codigoSolicitacao: x.cobranca.codigoSolicitacao, numero: x.cobranca.seuNumero, valorNominal: 2.5, situacao: x.cobranca.situacao, pagador: x.cobranca.pagador } });
    await iniciar();
    const j = await janela();
    expect(j.teste.veredito).toBe("NAO_PODE");
    expect(j.teste.motivos).toEqual(["A busca do banco veio em outro formato. Campos que faltam: seuNumero.", "Campos recebidos: cobranca.codigoSolicitacao, cobranca.numero, cobranca.pagador, cobranca.situacao, cobranca.valorNominal."]);
    expect(vivos()).toEqual([]);
  });

  it("o primeiro pedido fica sem resposta, mas o banco criou: a busca acha, e o teste segue", async () => {
    banco.jeitos = ["cria e cala"];
    await iniciar();
    const j = await janela();
    expect([j.teste.veredito, banco.cobrancas.length, vivos().length]).toEqual(["PODE", 1, 0]);
  });

  it("o banco recusa o boleto de teste: sem conclusão, com o motivo, e nada para cancelar", async () => {
    banco.jeitos = [{ status: 400, corpo: { title: "x", violacoes: [{ propriedade: "pagador.cpfCnpj", razao: "igual ao beneficiário" }] } }];
    await iniciar();
    const j = await janela();
    expect([j.teste.veredito, j.teste.boletos]).toEqual(["SEM_CONCLUSAO", []]);
    expect(j.teste.motivos[0]).toBe("O banco não fez o boleto de teste. O banco recusou o boleto (400): CPF/CNPJ do cliente: igual ao beneficiário.");
    expect(etapa(j, "CANCELAR").texto).toBe("Nenhum boleto para cancelar.");
  });

  it("a busca que falha não conta como vazia e o teste continua", async () => {
    banco.buscaErro = 4;
    await iniciar();
    const j = await janela();
    expect(j.teste.veredito).toBe("PODE");
  });

  it("o servidor caiu no meio do pedido: ele conta como sem resposta, nunca pede de novo", async () => {
    await iniciar();
    const l = await prisma.interTesteEmissao.findFirst();
    const d = l.dados; d.pedidos[0].em = new Date().toISOString();
    banco.cobrancas.push({ codigo: "cs-orfao", seuNumero: d.pedidos[0].seuNumero, valor: 2.5, venc: d.pedidos[0].vencimento, doc: "12345678000190", situacao: "A_RECEBER", em: Date.now() });
    await prisma.interTesteEmissao.update({ where: { id: l.id }, data: { dados: d } });
    const j = await janela();
    expect([j.teste.veredito, emitidos().length, vivos().length]).toEqual(["PODE", 1, 0]);
  });

  it("duas janelas e dois cliques juntos: um teste só e um pedido só", async () => {
    await Promise.all([iniciar(), iniciar(), iniciar()]);
    expect(await prisma.interTesteEmissao.count()).toBe(1);
    await Promise.all(Array.from({ length: 6 }, () => chamar({ acao: "SEGUIR" })));
    expect(emitidos()).toHaveLength(1);
  });

  it("encerrar no meio: cancela o que saiu e fica sem conclusão", async () => {
    await iniciar();
    await janela({ ate: 2 * MIN });
    await chamar({ acao: "ENCERRAR" });
    const j = await janela();
    expect([j.teste.veredito, j.teste.motivos, vivos().length, emitidos().length]).toEqual(["SEM_CONCLUSAO", ["O teste foi encerrado antes do fim."], 0, 1]);
  });

  it("cancelar falha: tenta cinco vezes, mostra o que sobrou, e o botão cancela depois", async () => {
    banco.cancelarErro = 5;
    await iniciar();
    const j = await janela();
    expect([j.teste.emAndamento, j.teste.veredito, j.teste.boletos[0].situacao, vivos().length]).toEqual([false, "PODE", "ABERTO", 1]);
    const r = await chamar({ acao: "CANCELAR" });
    expect([r.json.teste.boletos[0].situacao, vivos().length]).toEqual(["CANCELADO", 0]);
  });

  it("boleto de teste pago por alguém: aparece como pago e não trava o fim", async () => {
    await iniciar();
    await janela({ ate: 2 * MIN });
    banco.cobrancas[0].situacao = "RECEBIDO";
    const j = await janela();
    expect([j.teste.emAndamento, j.teste.boletos[0].situacao]).toEqual([false, "PAGO"]);
  });

  it("só com Produção ligada: Sandbox ou desligado recusa sem falar com o banco; trocado no meio, para e deixa encerrar", async () => {
    for (const x of [{ ambiente: "SANDBOX" }, { ambiente: "PRODUCAO", ativo: false }]) {
      await integ(x);
      expect(await iniciar()).toMatchObject({ status: 409, json: { erro: "O teste só existe com o ambiente Produção ligado.", estado: { producao: false } } });
    }
    expect(banco.chamadas).toEqual([]);
    await integ({ ativo: true, ambiente: "PRODUCAO" });
    await iniciar();
    await janela({ ate: 1 * MIN });
    const n = banco.chamadas.length;
    await integ({ clientId: "outra-credencial" });
    passar(10 * MIN);
    expect(await chamar({ acao: "SEGUIR" })).toMatchObject({ status: 409, json: { erro: expect.stringMatching(/^A credencial mudou/) } });
    const j = (await chamar({ acao: "ENCERRAR" })).json;
    expect([j.teste.emAndamento, j.teste.boletos[0].situacao, banco.chamadas.length]).toEqual([false, "ABERTO", n]);
  });

  it("só o administrador, conferido no banco; sem confirmar o custo não começa; empresa sem endereço diz o que falta", async () => {
    logar("u3", "e1", "ADMIN"); // o cookie mente, o banco diz OPERADOR
    for (const c of [undefined, { acao: "INICIAR", confirmo: true }, { acao: "CHAVE", chave: "confirmar", ligar: true }]) expect((await chamar(c)).status).toBe(403);
    logar();
    for (const c of [{ acao: "INICIAR" }, { acao: "INICIAR", confirmo: false }, { acao: "OUTRA" }, { acao: "CHAVE", chave: "ativo", ligar: true }]) expect((await chamar(c)).status).toBe(400);
    logar("u2", "e2");
    expect(await iniciar()).toMatchObject({ status: 400, json: { erro: "Complete os dados da empresa para o boleto de teste: CEP, endereço, cidade, UF." } });
    expect(banco.chamadas).toEqual([]);
  });

  it("multiempresa: a outra não vê, não anda, não encerra e não herda a aprovação", async () => {
    await iniciar();
    logar("u2", "e2");
    expect((await chamar()).json.teste).toBeNull();
    await chamar({ acao: "SEGUIR" }); await chamar({ acao: "ENCERRAR" });
    expect(banco.chamadas).toEqual([]);
    logar();
    expect((await janela()).aprovado).toBe(true);
    logar("u2", "e2");
    vi.stubEnv("BOLETO_INTER_CONFIRMAR", "1");
    expect((await chave("confirmar", true)).status).toBe(409);
  });

  it("nada roda sozinho: a rotina de 15 em 15 minutos não toca no teste, e só a rota da tela chama o arquivo", async () => {
    vi.stubEnv("BOLETO_INTER_CONFIRMAR", "1"); vi.stubEnv("CRON_SECRET", "s");
    await integ({ boletoConfirmar: true });
    await iniciar();
    passar(20 * MIN);
    const { GET } = await import("@/app/api/cron/boletos-pendentes/route");
    expect((await GET(new NextRequest("http://x/api/cron/boletos-pendentes", { headers: { authorization: "Bearer s" } }))).status).toBe(200);
    expect(banco.chamadas).toEqual([]);
    const usam: string[] = [];
    const ler = (d: string) => { for (const f of readdirSync(d)) { const p = path.join(d, f); if (statSync(p).isDirectory()) ler(p); else if (/\.tsx?$/.test(f) && /from "@\/lib\/financeiro\/inter-teste-server"/.test(readFileSync(p, "utf8").replace(/^import type .*$/gm, ""))) usam.push(path.relative(RAIZ, p)); } };
    ["app", "lib", "components"].forEach((d) => ler(path.join(RAIZ, d)));
    expect(usam).toEqual(["app/api/integracoes/inter/emissao/route.ts"]);
  });

  describe("as chaves", () => {
    const aprovar = async () => { await iniciar(); expect((await janela()).aprovado).toBe(true); };

    it("uma por vez, na ordem, só com o teste aprovado e a chave geral; cada mudança fica na trilha", async () => {
      expect((await chave("confirmar", true)).json.erro).toBe("Disponível depois do teste da emissão aprovado.");
      await aprovar();
      expect((await chave("confirmar", true)).json.erro).toBe("Falta a chave geral BOLETO_INTER_CONFIRMAR na Vercel.");
      vi.stubEnv("BOLETO_INTER_CONFIRMAR", "1");
      expect((await chave("fila", true)).json.erro).toBe('Primeiro, "Pesquisar no banco antes de repetir".');
      expect(await ligadas()).toEqual([false, false, false]);
      const r = await chave("confirmar", true);
      expect([r.status, await ligadas()]).toEqual([200, [true, false, false]]);
      expect(r.json.chaves.map((c: any) => [c.ligada, c.impedimento])).toEqual([[true, null], [false, null], [false, null]]);
      await chave("novaTentativa", true);
      expect(await ligadas()).toEqual([true, true, false]);
      await chave("fila", true);
      expect(await ligadas()).toEqual([true, true, true]);
      const t = await prisma.empresaEvento.findMany({ where: { detalhe: { contains: "proteção" } }, orderBy: { criadoEm: "asc" } });
      expect(t.map((e: any) => e.detalhe)).toEqual(["Pesquisar no banco antes de repetir", "Tentar de novo no mesmo dia", "Fila para muitos boletos"].map((n) => `Ligou a proteção da emissão do Banco Inter “${n}”`));
    });

    it("desligar: as outras duas antes, e a primeira só sem boleto esperando o banco", async () => {
      await integ({ boletoConfirmar: true, boletoFila: true });
      expect((await chave("confirmar", false)).json.erro).toBe("Antes, as outras duas precisam estar desligadas.");
      expect((await chave("fila", false)).status).toBe(200);
      await prisma.contaReceber.create({ data: { id: "cr1", empresaId: "e1", clienteId: "c1", numero: "CR-1", descricao: "x", valor: 10, dataVencimento: INICIO, status: "A_RECEBER", boletoPedidoSituacao: "A_CONFIRMAR" } });
      expect((await chave("confirmar", false)).json.erro).toBe("1 boleto espera o banco. Resolva antes de desligar.");
      expect(await ligadas()).toEqual([true, false, false]);
      await prisma.contaReceber.update({ where: { id: "cr1" }, data: { boletoPedidoSituacao: null } });
      expect((await chave("confirmar", false)).status).toBe(200);
      expect(await ligadas()).toEqual([false, false, false]);
    });

    it("um teste novo reprovado tira a liberação; ligar exige Produção ligada", async () => {
      vi.stubEnv("BOLETO_INTER_CONFIRMAR", "1");
      await aprovar();
      await integ({ ambiente: "SANDBOX" });
      expect((await chave("confirmar", true)).json.erro).toBe("Disponível com o Banco Inter ligado em Produção.");
      await integ({ ambiente: "PRODUCAO" });
      banco.repetido = "outro boleto";
      passar(60 * MIN);
      await iniciar(); await janela();
      expect((await chave("confirmar", true)).status).toBe(409);
      expect(await ligadas()).toEqual([false, false, false]);
    });
  });

  it("o SQL cria a mesma tabela do schema, pode rodar duas vezes e não muda nenhuma outra", async () => {
    const outro = `${SCHEMA}_sql`;
    const psql = (...a: string[]) => execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-qAt", ...a], { env: { ...process.env, PGOPTIONS: `--search_path=${outro} --client_min_messages=warning` }, encoding: "utf8" });
    const colunas = (s: string) => psql("-c", `SELECT column_name, data_type, character_maximum_length, is_nullable, column_default FROM information_schema.columns WHERE table_schema='${s}' AND table_name='inter_testes_emissao' ORDER BY 1`);
    psql("-c", `CREATE SCHEMA ${outro}; CREATE TABLE ${outro}.empresas (id TEXT PRIMARY KEY)`);
    try {
      const sql = path.join(RAIZ, "prisma/sql/2027-07-13_inter_teste_emissao.sql");
      psql("-f", sql); psql("-f", sql);
      expect(colunas(outro)).toBe(colunas(SCHEMA));
      expect(psql("-c", `SELECT table_name FROM information_schema.tables WHERE table_schema='${outro}' ORDER BY 1`).trim().split("\n")).toEqual(["empresas", "inter_testes_emissao"]);
    } finally { psql("-c", `DROP SCHEMA ${outro} CASCADE`); }
  });

  it("nenhum segredo sai na resposta, na linha gravada ou no log", async () => {
    await iniciar();
    const j = JSON.stringify(await janela());
    const linha = JSON.stringify(await prisma.interTesteEmissao.findMany());
    for (const s of ["SEGREDO-CLIENTE", "CERT-PEM", "CHAVE-PEM", "tok-secreto"]) for (const t of [j, linha, erros.join("\n")]) expect(t).not.toContain(s);
    expect(new Set(banco.chamadas.map((c) => c.host))).toEqual(new Set(["cdpj.partners.bancointer.com.br"]));
  });
});
