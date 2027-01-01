/**
 * REGRESSÃO DO INTER (docs/boletos: "nada pode quebrar o que funciona hoje"). Roda em cada PR da sessão BOLETOS.
 * PostgreSQL real, rotas reais e o código real de lib/inter-api.ts; só a REDE é simulada (o módulo `https` vira um
 * Inter de mentira que responde token, emissão, consulta, PDF e cancelamento). Nenhuma chamada sai da máquina.
 *
 * A integração é criada como a que está em produção hoje (antes das telas novas): Produção, credencial e certificado
 * cifrados, conta de recebimento ligada, sem a data do registro do aviso. Sem reconectar nada:
 *  - a tela mostra Conectado e Testar conexão funciona;
 *  - emitir pela conta a receber: corpo da Cobrança v3, códigos e Pix gravados;
 *  - PDF pela conta e pelo link público assinado; link de boleto cancelado morre;
 *  - cancelar no banco; baixa pelo aviso do banco (webhook) e pela sincronização, no caixa da conta do Inter;
 *  - um boleto emitido ANTES (gravado direto no banco, sem campos novos) continua abrindo, com PDF, link e baixa.
 * PR2 (ciclo completo): a página do link no celular (valor, linha, Pix com QR e PDF), a segunda via com data nova, o
 * "Emitir boletos" em lote e o banco do boleto gravado (o antigo, sem banco, segue no Inter).
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/boletos-regressao-inter-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_regressao_inter_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
/** O Inter de mentira: o que recebeu e a situação de cada cobrança */
const banco = vi.hoisted(() => ({
  chamadas: [] as { host: string; metodo: string; caminho: string; corpo: any; cert: unknown; conta: unknown }[],
  situacao: {} as Record<string, string>,
  /** Quanto o banco recebeu (sem nada aqui = R$ 707,00, com juros) */
  recebido: {} as Record<string, number>,
  /** Consultas que o banco segura até chegarem todas (0 = responde na hora) */
  segurar: 0,
  presas: [] as (() => void)[],
  n: 0,
  /** Todos os endereços chamados na suíte inteira (não zera entre os testes) */
  hosts: new Set<string>(),
}));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("https", async () => {
  const { EventEmitter: EE } = await import("node:events");
  const responder = (metodo: string, caminho: string, corpo: any): [number, any] => {
    if (caminho === "/oauth/v2/token") return [200, { access_token: "tok-falso", expires_in: 3600 }];
    if (metodo === "POST" && caminho === "/cobranca/v3/cobrancas") { const cs = `cs-${++banco.n}`; banco.situacao[cs] = "A_RECEBER"; return [200, { codigoSolicitacao: cs }]; }
    if (metodo === "PUT" && caminho === "/cobranca/v3/cobrancas/webhook") return [204, null];
    const m = /^\/cobranca\/v3\/cobrancas\/([^/]+)(\/pdf|\/cancelar)?$/.exec(caminho);
    if (!m || !(m[1] in banco.situacao)) return [404, { title: "Cobrança não encontrada" }];
    const cs = m[1];
    if (m[2] === "/pdf") return [200, { pdf: Buffer.from(`%PDF-1.4 boleto ${cs}`).toString("base64") }];
    if (m[2] === "/cancelar") { banco.situacao[cs] = "CANCELADO"; return [204, null]; }
    const pago = banco.situacao[cs] === "RECEBIDO";
    return [200, {
      cobranca: { situacao: banco.situacao[cs], dataSituacao: "2026-12-10", ...(pago ? { valorTotalRecebido: banco.recebido[cs] ?? 707 } : {}) },
      boleto: { nossoNumero: `nn-${cs}`, linhaDigitavel: `07790.00116 ${cs}`, codigoBarras: `0779${cs}` },
      pix: { pixCopiaECola: `00020101pix-${cs}` },
    }];
  };
  const request = (opts: any, cb: (res: any) => void) => {
    const req: any = new EE();
    let corpo = "";
    req.write = (c: string) => { corpo += c; };
    req.setTimeout = () => req;
    req.destroy = (e: Error) => req.emit("error", e);
    req.end = () => {
      if (!/inter(\.co|\.com\.br)$/.test(opts.hostname)) throw new Error(`host inesperado: ${opts.hostname}`);
      let json: any = null; try { json = corpo ? JSON.parse(corpo) : null; } catch { json = corpo; }
      banco.hosts.add(opts.hostname);
      banco.chamadas.push({ host: opts.hostname, metodo: opts.method, caminho: opts.path, corpo: json, cert: opts.cert, conta: opts.headers?.["x-conta-corrente"] });
      const [status, resposta] = responder(opts.method, opts.path, json);
      const res: any = new EE(); res.statusCode = status;
      const responde = () => queueMicrotask(() => { cb(res); if (resposta !== null) res.emit("data", JSON.stringify(resposta)); res.emit("end"); });
      if (!banco.segurar || opts.method !== "GET") return responde();
      if (banco.presas.push(responde) === banco.segurar) { banco.segurar = 0; banco.presas.splice(0).forEach((solta) => solta()); }
    };
    return req;
  };
  return { default: { request }, request };
});

const logar = () => {
  sessao.atual = { user: { id: "u1", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, busca = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${busca}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  const tipo = res.headers.get("Content-Type") ?? "";
  return { status: res.status, json: tipo.includes("json") ? await res.json() : null, bytes: tipo.includes("pdf") ? Buffer.from(await res.arrayBuffer()).toString() : null };
}
const chamadasA = (trecho: string, metodo?: string) => banco.chamadas.filter((c) => c.caminho.includes(trecho) && (!metodo || c.metodo === metodo));

vi.setConfig({ testTimeout: 90_000 });
// Relógio parado entre a situação no banco (10/12) e os vencimentos (15/12 e 20/12): o vencimento fixo não pode virar passado.
const AGORA = new Date("2026-12-12T15:00:00.000Z");

describe.skipIf(!URL_PG)("Regressão do Inter — o que funciona em produção continua funcionando (PostgreSQL real, rede simulada)", () => {
  let prisma: any;
  let tokenDoBoleto: (contaId: string, boletoId: string) => string | null;
  let n = 0;
  const novaConta = async () => {
    const id = `cr-${++n}`;
    await prisma.contaReceber.create({ data: { id, empresaId: "e1", clienteId: "c1", numero: `CR-${900 + n}`, descricao: "Manutenção", valor: 700, dataVencimento: new Date("2026-12-20T00:00:00Z"), status: "A_RECEBER" } });
    return id;
  };
  const emitir = async () => {
    const id = await novaConta();
    const r = await chamar("contas-receber/[id]/boleto", "POST", { id }, { vencimento: "2026-12-20" });
    expect(r.status).toBe(201);
    return id;
  };
  const conta = (id: string) => prisma.contaReceber.findUnique({ where: { id }, include: { recebimentos: true } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    for (const sql of ["2026-11-14_faturamento_travas_retencoes.sql", "2026-11-16_faturar_avulso.sql", "2026-11-18_contas_receber_parcelas.sql", "2027-05-09_recebimento_juros_desconto.sql"]) {
      execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "--single-transaction", "-f", path.join(RAIZ, "prisma/sql", sql)], {
        env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, stdio: "pipe",
      });
    }
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    process.env.NEXTAUTH_URL = "https://frivo.teste";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ tokenDoBoleto } = await import("@/lib/financeiro/boleto-link"));
    await Promise.all([
      "integracoes/inter", "integracoes/bancos", "contas-receber/[id]/boleto", "contas-receber/[id]/boleto/pdf", "contas-receber/[id]/boleto/situacao",
      "publico/boleto/[token]", "webhooks/inter", "inter/sincronizar", "contas-receber/[id]/boleto/link", "contas-receber/lote/boletos",
    ].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    const { criptografar } = await import("@/lib/crypto");
    await prisma.empresa.create({ data: { id: "e1", nome: "Termofrio de teste", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "11222333000181", cep: "74000000", endereco: "Rua 1", numero: "10", bairro: "Centro", cidade: "Goiânia", estado: "GO" } });
    await prisma.empresa.create({ data: { id: "e2", nome: "Outra empresa", cnpj: "98765432000110", email: "o@x.com" } });
    await prisma.cliente.create({ data: { id: "c2", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "11222333000181", cep: "74000000", endereco: "Rua 2", cidade: "Goiânia", estado: "GO" } });
    await prisma.contaBancaria.create({ data: { id: "kInter", empresaId: "e1", nome: "Inter PJ", codigoBanco: "077" } });
    // Como está em produção hoje: gravada pela tela antiga, sem webhook_registrado_em
    await prisma.integracaoInter.create({ data: {
      empresaId: "e1", ativo: true, ambiente: "PRODUCAO", clientId: "cid-producao", clientSecret: criptografar("SEGREDO"), contaCorrente: "12345678",
      certificado: criptografar("CERTIFICADO-PEM"), chavePrivada: criptografar("CHAVE-PEM"), webhookSecret: "tk-producao", contaBancariaId: "kInter",
    } });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
  }, 240_000);

  beforeEach(() => { logar(); banco.chamadas.length = 0; });

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("a integração que já existe vale sem reconectar: Conectado, conta ligada, Testar conexão com a credencial salva", async () => {
    const cartao = (await chamar("integracoes/bancos", "GET")).json.bancos[0];
    expect([cartao.situacao.codigo, cartao.ambiente, cartao.conta?.id]).toEqual(["CONECTADO", "PRODUCAO", "kInter"]);
    expect((await chamar("integracoes/inter", "POST")).json).toEqual({ ok: true });
    const token = chamadasA("/oauth/v2/token")[0];
    expect(token.host).toBe("cdpj.partners.bancointer.com.br");
    expect(token.cert).toBe("CERTIFICADO-PEM");
    expect(token.conta).toBe("12345678");
  });

  it("emitir: o corpo da Cobrança v3 de sempre e os códigos, o Pix e o evento gravados na conta", async () => {
    const id = await emitir();
    const [emissao] = chamadasA("/cobranca/v3/cobrancas", "POST");
    expect(emissao.corpo).toMatchObject({ valorNominal: 700, dataVencimento: "2026-12-20", multa: { codigo: "PERCENTUAL", taxa: 2 }, mora: { codigo: "TAXAMENSAL", taxa: 1 },
      pagador: { cpfCnpj: "11222333000181", tipoPessoa: "JURIDICA", nome: "Hospital", cep: "74000000", uf: "GO" } });
    const c = await conta(id);
    expect(c.boletoStatus).toBe("EMITIDO");
    expect(c.boletoLinhaDigitavel).toBe(`07790.00116 ${c.boletoId}`);
    expect(c.boletoPixCopiaECola).toBe(`00020101pix-${c.boletoId}`);
    expect(c.boletoNossoNumero).toBe(`nn-${c.boletoId}`);
  });

  it("PDF pela conta e pelo link público assinado, sem login", async () => {
    const id = await emitir();
    const c = await conta(id);
    expect((await chamar("contas-receber/[id]/boleto/pdf", "GET", { id })).json.pdf).toBe(`data:application/pdf;base64,${Buffer.from(`%PDF-1.4 boleto ${c.boletoId}`).toString("base64")}`);
    sessao.atual = null;
    const pub = await chamar("publico/boleto/[token]", "GET", { token: tokenDoBoleto(id, c.boletoId)! });
    expect([pub.status, pub.bytes]).toEqual([200, `%PDF-1.4 boleto ${c.boletoId}`]);
  });

  it("cancelar: cancela no banco, o boleto passa a Cancelado e o link público morre", async () => {
    const id = await emitir();
    const { boletoId } = await conta(id);
    expect((await chamar("contas-receber/[id]/boleto", "DELETE", { id })).json).toEqual({ ok: true, boletoStatus: "CANCELADO" });
    expect(chamadasA(`/${boletoId}/cancelar`, "POST")).toHaveLength(1);
    expect((await conta(id)).boletoStatus).toBe("CANCELADO");
    expect((await chamar("publico/boleto/[token]", "GET", { token: tokenDoBoleto(id, boletoId)! })).status).toBe(404);
  });

  it("baixa pelo aviso do banco: o aviso só dispara a consulta; pago no banco = recebido, com juros, no caixa da conta do Inter", async () => {
    const id = await emitir();
    const { boletoId } = await conta(id);
    // Aviso forjado de cobrança em aberto: nada muda
    await chamar("webhooks/inter", "POST", {}, [{ codigoSolicitacao: boletoId, situacao: "RECEBIDO" }], "?token=tk-producao");
    expect((await conta(id)).status).toBe("A_RECEBER");
    banco.situacao[boletoId] = "RECEBIDO";
    expect((await chamar("webhooks/inter", "POST", {}, [{ codigoSolicitacao: boletoId }], "?token=tk-producao")).json.processados).toBe(1);
    const c = await conta(id);
    expect([c.status, c.boletoStatus]).toEqual(["RECEBIDO", "PAGO"]);
    expect(c.recebimentos.map((r: any) => [Number(r.valor), Number(r.jurosMulta), r.contaBancariaId])).toEqual([[700, 7, "kInter"]]);
    expect((await chamar("webhooks/inter", "POST", {}, [{ codigoSolicitacao: boletoId }], "?token=errado")).status).toBe(401);
  });

  it("dois avisos do mesmo pagamento ao mesmo tempo: uma baixa só, pago a menor, igual ou com juros", async () => {
    // Pago a menor no Inter: a conta quita e a diferença entra como desconto (partesDoBoletoPago), por isso o segundo aviso já a acha recebida
    for (const [recebido, juros, desconto] of [[300, 0, 400], [699.99, 0, 0.01], [700, 0, 0], [707, 7, 0]]) {
      const id = await emitir();
      const { boletoId } = await conta(id);
      banco.situacao[boletoId] = "RECEBIDO"; banco.recebido[boletoId] = recebido;
      const aviso = () => chamar("webhooks/inter", "POST", {}, [{ codigoSolicitacao: boletoId, situacao: "RECEBIDO" }], "?token=tk-producao");
      // O banco só responde quando as duas consultas chegaram: os dois avisos leem a conta em aberto antes de qualquer baixa
      banco.segurar = 2;
      expect((await Promise.all([aviso(), aviso()])).map((r) => r.status)).toEqual([200, 200]);
      expect([banco.segurar, banco.presas.length]).toEqual([0, 0]);
      await aviso(); // e o que chega depois
      const c = await conta(id);
      expect([c.status, c.boletoStatus, Number(c.valorRecebido)]).toEqual(["RECEBIDO", "PAGO", 700]);
      expect(c.recebimentos.map((r: any) => [Number(r.valor), Number(r.jurosMulta), Number(r.desconto), r.contaBancariaId])).toEqual([[700, juros, desconto, "kInter"]]);
      // Nem o aviso de "pago em dobro", que só vale para a conta recebida por outro caminho
      const eventos = await prisma.contaReceberEvento.findMany({ where: { contaReceberId: id, tipo: { in: ["RECEBIDA", "RECEBIMENTO_PARCIAL", "BOLETO_PAGO_ENCERRADA"] } }, select: { tipo: true } });
      expect(eventos).toEqual([{ tipo: "RECEBIDA" }]);
    }
  });

  it("baixa pela sincronização (a reserva do aviso que não chegou)", async () => {
    const id = await emitir();
    banco.situacao[(await conta(id)).boletoId] = "RECEBIDO";
    const r = await chamar("inter/sincronizar", "POST");
    expect(r.json.pagos).toBeGreaterThanOrEqual(1);
    expect((await conta(id)).status).toBe("RECEBIDO");
  });

  it("boleto emitido antes (gravado só com os campos de sempre) continua abrindo, com PDF, link e baixa", async () => {
    banco.situacao["cs-antigo"] = "A_RECEBER";
    await prisma.contaReceber.create({ data: {
      id: "cr-antiga", empresaId: "e1", clienteId: "c1", numero: "CR-500", descricao: "Contrato", valor: 700, dataVencimento: new Date("2026-12-15T00:00:00Z"), status: "A_RECEBER",
      boletoId: "cs-antigo", boletoStatus: "EMITIDO", boletoLinhaDigitavel: "07790.00116 antigo", boletoEmitidoEm: new Date("2026-12-01T12:00:00Z"), boletoVencimento: new Date("2026-12-15T00:00:00Z"),
    } });
    expect((await chamar("contas-receber/[id]/boleto/pdf", "GET", { id: "cr-antiga" })).status).toBe(200);
    expect((await chamar("publico/boleto/[token]", "GET", { token: tokenDoBoleto("cr-antiga", "cs-antigo")! })).bytes).toBe("%PDF-1.4 boleto cs-antigo");
    banco.situacao["cs-antigo"] = "RECEBIDO";
    expect((await chamar("contas-receber/[id]/boleto/situacao", "POST", { id: "cr-antiga" })).status).toBe(200);
    expect((await conta("cr-antiga")).status).toBe("RECEBIDO");
  });

  it("o banco do boleto fica gravado (Inter); o link da conta abre a página do celular com valor, linha, Pix e QR, e o PDF", async () => {
    const id = await emitir();
    const c = await conta(id);
    expect(c.boletoBanco).toBe("INTER");
    const r = await chamar("contas-receber/[id]/boleto/link", "GET", { id });
    expect(r.json.link).toBe(`https://frivo.teste/boleto/${tokenDoBoleto(id, c.boletoId)}`);
    expect(r.json.qrPix).toMatch(/^data:image\/png;base64,/);
    sessao.atual = null;
    const { boletoDoLink } = await import("@/lib/financeiro/boleto-publico-server");
    const pagina = await boletoDoLink(tokenDoBoleto(id, c.boletoId)!);
    expect(pagina).toMatchObject({ empresa: "Termofrio de teste", valor: 700, linhaDigitavel: `07790.00116 ${c.boletoId}`, pix: `00020101pix-${c.boletoId}`,
      urlPdf: `/api/publico/boleto/${tokenDoBoleto(id, c.boletoId)}` });
    expect(pagina!.qrPix).toMatch(/^data:image\/png;base64,/);
    expect(await boletoDoLink("token-inventado")).toBeNull();
  });

  it("link que não se paga mais: diz se foi pago, renegociado ou cancelado; o link inventado não diz de quem é", async () => {
    const id = await emitir(), c = await conta(id), token = tokenDoBoleto(id, c.boletoId)!;
    const { linkEncerrado } = await import("@/lib/financeiro/boleto-publico-server");
    const por = async (data: object, agora?: Date) => { await prisma.contaReceber.update({ where: { id }, data }); return linkEncerrado(token, agora); };
    const pagaEm = new Date("2026-12-10T00:00:00.000Z");
    expect(await por({ status: "RECEBIDO", dataRecebimento: pagaEm }, new Date("2026-12-20T12:00:00Z"))).toEqual({ motivo: "PAGA", empresa: "Termofrio de teste", numero: c.numero, pagaEm });
    expect((await linkEncerrado(token, new Date("2027-03-01T12:00:00Z"))).motivo).toBe("INDISPONIVEL");
    expect(await por({ status: "A_RECEBER", dataRecebimento: null, boletoStatus: "PAGO" })).toMatchObject({ motivo: "PAGA", pagaEm: null });
    expect((await por({ status: "RENEGOCIADO", boletoStatus: "CANCELADO" })).motivo).toBe("RENEGOCIADA");
    expect((await por({ status: "CANCELADO" })).motivo).toBe("INDISPONIVEL");
    for (const t of ["token-inventado", `${id}.assinaturaerrada`]) expect(await linkEncerrado(t)).toEqual({ motivo: "INDISPONIVEL", empresa: null, numero: null, pagaEm: null });
  });

  it("segunda via: depois de cancelado, emite outro com a data nova; o link velho morre e o novo abre", async () => {
    const id = await emitir();
    const antigo = (await conta(id)).boletoId;
    await chamar("contas-receber/[id]/boleto", "DELETE", { id });
    expect((await chamar("contas-receber/[id]/boleto", "POST", { id }, { vencimento: "2027-01-10" })).status).toBe(201);
    const c = await conta(id);
    expect(c.boletoId).not.toBe(antigo);
    expect([c.boletoStatus, c.boletoVencimento.toISOString().slice(0, 10)]).toEqual(["EMITIDO", "2027-01-10"]);
    expect(chamadasA("/cobranca/v3/cobrancas", "POST").at(-1)!.corpo.dataVencimento).toBe("2027-01-10");
    expect((await chamar("publico/boleto/[token]", "GET", { token: tokenDoBoleto(id, antigo)! })).status).toBe(404);
    expect((await chamar("publico/boleto/[token]", "GET", { token: tokenDoBoleto(id, c.boletoId)! })).bytes).toBe(`%PDF-1.4 boleto ${c.boletoId}`);
  });

  it("Emitir boletos em lote: emite a que pode; a que já tem boleto e a de outra empresa ficam de fora, com o motivo", async () => {
    const nova = await novaConta();
    const ja = await emitir();
    await prisma.contaReceber.create({ data: { id: "cr-outra", empresaId: "e2", clienteId: "c2", numero: "CR-1", descricao: "x", valor: 100, status: "A_RECEBER" } });
    banco.chamadas.length = 0;
    const r = await chamar("contas-receber/lote/boletos", "POST", {}, { ids: [nova, ja, "cr-outra"] });
    expect(r.status).toBe(200);
    expect(r.json.feitas.map((f: any) => f.id)).toEqual([nova]);
    expect(r.json.ignoradas.map((i: any) => [i.id, i.motivo])).toEqual([[ja, "Já existe um boleto emitido para esta conta."], ["cr-outra", "Conta não encontrada. Atualize a página."]]);
    expect(chamadasA("/cobranca/v3/cobrancas", "POST")).toHaveLength(1);
    expect((await conta(nova)).boletoStatus).toBe("EMITIDO");
    expect((await prisma.contaReceber.findUnique({ where: { id: "cr-outra" } })).boletoId).toBeNull();
  });

  it("boletos com problema: o filtro da lista e a contagem do cartão acham as mesmas contas, e só elas", async () => {
    const hora = (h: number) => new Date(Date.now() - h * 3_600_000);
    const criar = (id: string, d: Record<string, unknown>) => prisma.contaReceber.create({ data: {
      id, empresaId: "e1", clienteId: "c1", numero: id.toUpperCase(), descricao: "x", valor: 100, status: "A_RECEBER", boletoId: `cs-${id}`, boletoEmitidoEm: hora(3), ...d } });
    await criar("p-sem-codigo", { boletoStatus: "EMITIDO" });
    await criar("p-registrando", { boletoStatus: "EMITIDO", boletoEmitidoEm: hora(0.2) });            // ainda registrando: não
    await criar("p-pago-aberto", { boletoStatus: "PAGO", boletoLinhaDigitavel: "x", status: "ATRASADO" });
    await criar("p-dobro", { boletoStatus: "PAGO", boletoLinhaDigitavel: "x", status: "RECEBIDO", valorRecebido: 100 });
    await prisma.contaReceberRecebimento.create({ data: { empresaId: "e1", contaReceberId: "p-dobro", valor: 100, data: new Date("2026-12-10T00:00:00Z"), origem: "MANUAL" } });
    await criar("p-vencido", { boletoStatus: "VENCIDO", boletoLinhaDigitavel: "x", boletoBanco: "INTER" });
    await criar("p-cancelado", { boletoStatus: "CANCELADO", boletoLinhaDigitavel: "x" });           // cancelado à mão: não
    const { whereListaReceber } = await import("@/lib/listas/filtros");
    const { lerPeriodo } = await import("@/lib/periodo");
    const sp = { boleto: "problema", periodo: "todos" };
    const achadas = await prisma.contaReceber.findMany({ where: whereListaReceber("e1", sp, lerPeriodo(sp, new Date(), { permitirTodos: true })), select: { id: true }, orderBy: { id: "asc" } });
    expect(achadas.map((c: any) => c.id)).toEqual(["p-dobro", "p-pago-aberto", "p-sem-codigo", "p-vencido"]);
    const cartao = (await chamar("integracoes/bancos", "GET")).json.bancos.find((b: any) => b.id === "INTER");
    expect(cartao.problemas).toBe(4);
    await prisma.contaReceber.deleteMany({ where: { id: { startsWith: "p-" } } });
  });

  it("nenhuma chamada saiu para outro lugar: só o Inter de mentira", () => {
    expect([...banco.hosts]).toEqual(["cdpj.partners.bancointer.com.br"]);
  });
});
