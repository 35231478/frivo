/**
 * O adaptador do Itaú de ponta a ponta (PR 4): PostgreSQL real, rotas reais e o código real de lib/bancos/itau*.ts;
 * só a REDE é simulada (o módulo `https` vira um Itaú de mentira). Nada sai da máquina, nenhum boleto de verdade.
 *  - Testar conexão: token com mTLS em sts.itau.com.br, com o certificado da empresa;
 *  - Ligar: recusa com o que falta; em Produção registra o aviso de pagamento (segredo cifrado, nunca devolvido);
 *  - modo teste: etapa "validacao", nada registrado, nosso número não gasto;
 *  - Produção: "efetivacao", nosso número em sequência sob trava (também em paralelo), códigos e Pix gravados;
 *  - PDF montado pelo Frivo; cancelar = baixa; vencimento novo;
 *  - aviso do Itaú: OAuth2 com Basic, token, e o aviso só dispara a consulta; pago = baixa na conta do Itaú;
 *  - com o Inter e o Itaú ligados, a emissão nova continua pelo Inter.
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/itau-adaptador-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_itau_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
/** O Itaú de mentira: o que recebeu e a situação de cada boleto (por nosso número) */
const itau = vi.hoisted(() => ({
  chamadas: [] as { host: string; metodo: string; caminho: string; corpo: any; cert: unknown; headers: Record<string, any> }[],
  situacao: {} as Record<string, string>,
  pagamento: {} as Record<string, { valor: string; data: string }>,
  avisos: [] as any[],
  hosts: new Set<string>(),
  recusarToken: false,
  consultaFora: false,
  avisosForaDoAr: false,
}));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("https", async () => {
  const { EventEmitter: EE } = await import("node:events");
  const barras = (nn: string) => `34191942700000700001090${nn.slice(1)}${"5"}1500572639000`.slice(0, 44);
  const responder = (host: string, metodo: string, caminho: string, corpo: any): [number, any] => {
    if (host === "sts.itau.com.br" && caminho === "/api/oauth/token") return itau.recusarToken ? [401, { mensagem: "invalid_client" }] : [200, { access_token: "tok-itau", expires_in: 300 }];
    if (host === "boletos.cloud.itau.com.br" && caminho === "/boletos/v3/notificacoes_boletos" && metodo === "POST") { itau.avisos.push(corpo); return [201, corpo?.data]; }
    if (host === "boletos.cloud.itau.com.br" && caminho.startsWith("/boletos/v3/notificacoes_boletos?")) return itau.avisosForaDoAr ? [503, null] : [200, { data: [] }];
    if (host === "api.itau.com.br" && caminho === "/cash_management/v2/boletos" && metodo === "POST") {
      const ind = corpo?.data?.dado_boleto?.dados_individuais_boleto?.[0];
      if (corpo?.data?.etapa_processo_boleto === "validacao") return [200, { data: { etapa_processo_boleto: "validacao" } }];
      const nn = ind.numero_nosso_numero;
      itau.situacao[nn] = "Em Aberto";
      // Só o código de barras: a linha digitável sai dele
      return [200, { data: { dado_boleto: { dados_individuais_boleto: [{ numero_nosso_numero: nn, codigo_barras: barras(nn) }] }, dados_qrcode: { emv: `000201pix-itau-${nn}` } } }];
    }
    const patch = /^\/cash_management\/v2\/boletos\/(\d{23})\/(baixa|data_vencimento)$/.exec(caminho);
    if (host === "api.itau.com.br" && metodo === "PATCH" && patch) {
      const nn = patch[1].slice(15);
      if (!(nn in itau.situacao)) return [404, { mensagem: "Boleto não encontrado" }];
      if (patch[2] === "baixa") itau.situacao[nn] = "Baixada";
      return [204, null];
    }
    if (host === "secure.api.cloud.itau.com.br" && caminho.startsWith("/boletoscash/v2/boletos?")) {
      if (itau.consultaFora) return [503, { mensagem: "Serviço indisponível" }];
      const q = new URLSearchParams(caminho.split("?")[1]);
      const nn = q.get("nosso_numero")!;
      if (!(nn in itau.situacao)) return [404, { mensagem: "Boleto não encontrado" }];
      const pg = itau.pagamento[nn];
      return [200, { data: [{ dado_boleto: {
        dados_individuais_boleto: [{ numero_nosso_numero: nn, situacao_geral_boleto: itau.situacao[nn], codigo_barras: barras(nn) }],
        ...(pg ? { pagamentos_cobranca: [{ valor_pago_total_cobranca: pg.valor, data_inclusao_pagamento: pg.data }] } : {}),
      } }] }];
    }
    return [404, { mensagem: `rota inesperada ${metodo} ${host}${caminho}` }];
  };
  const request = (opts: any, cb: (res: any) => void) => {
    const req: any = new EE();
    let corpo = "";
    req.write = (c: string) => { corpo += c; };
    req.setTimeout = () => req;
    req.destroy = (e: Error) => req.emit("error", e);
    req.end = () => {
      if (!/itau\.com(\.br)?$/.test(opts.hostname)) throw new Error(`host inesperado: ${opts.hostname}`);
      let json: any = null;
      try { json = corpo ? JSON.parse(corpo) : null; } catch { json = Object.fromEntries(new URLSearchParams(corpo)); }
      itau.hosts.add(opts.hostname);
      itau.chamadas.push({ host: opts.hostname, metodo: opts.method, caminho: opts.path, corpo: json, cert: opts.cert, headers: opts.headers ?? {} });
      const [status, resposta] = responder(opts.hostname, opts.method, opts.path, json);
      const res: any = new EE(); res.statusCode = status;
      queueMicrotask(() => { cb(res); if (resposta !== null && resposta !== undefined) res.emit("data", JSON.stringify(resposta)); res.emit("end"); });
    };
    return req;
  };
  return { default: { request }, request };
});

const logar = () => {
  sessao.atual = { user: { id: "u1", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, headers: Record<string, string> = {}, cru?: string) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", {
    method: metodo, headers: { "Content-Type": cru !== undefined ? "application/x-www-form-urlencoded" : "application/json", ...headers },
    body: cru !== undefined ? cru : corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  const tipo = res.headers.get("Content-Type") ?? "";
  return { status: res.status, json: tipo.includes("json") ? await res.json() : null };
}
const chamadasA = (trecho: string, metodo?: string) => itau.chamadas.filter((c) => (c.host + c.caminho).includes(trecho) && (!metodo || c.metodo === metodo));
const basic = (id: string, s: string) => `Basic ${Buffer.from(`${id}:${s}`).toString("base64")}`;

vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("Itaú: adaptador, aviso de pagamento e gaveta (PostgreSQL real, rede simulada)", () => {
  let prisma: any;
  let n = 0;
  const novaConta = async () => {
    const id = `cr-${++n}`;
    await prisma.contaReceber.create({ data: { id, empresaId: "e1", clienteId: "c1", numero: `CR-${700 + n}`, descricao: "Manutenção", valor: 700, dataVencimento: new Date("2026-12-28T00:00:00Z"), status: "A_RECEBER" } });
    return id;
  };
  const conta = (id: string) => prisma.contaReceber.findUnique({ where: { id }, include: { recebimentos: true } });
  const integ = () => prisma.integracaoBancaria.findUnique({ where: { empresaId_banco: { empresaId: "e1", banco: "ITAU" } } });
  const erros: string[] = [];

  beforeAll(async () => {
    // Os boletos vencem em 28/12/2026: emitir com vencimento muito antigo é recusado, então "hoje" fica parado antes disso
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-18T15:00:00Z") });
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=12`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    for (const sql of ["2026-11-14_faturamento_travas_retencoes.sql", "2026-11-16_faturar_avulso.sql", "2026-11-18_contas_receber_parcelas.sql", "2027-05-09_recebimento_juros_desconto.sql", "2027-06-09_itau_nosso_numero.sql"]) {
      execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "--single-transaction", "-f", path.join(RAIZ, "prisma/sql", sql)], {
        env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, stdio: "pipe",
      });
    }
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    process.env.NEXTAUTH_URL = "https://frivo.teste";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["integracoes/bancos/[banco]", "contas-receber/[id]/boleto", "contas-receber/[id]/boleto/pdf", "webhooks/itau", "webhooks/itau/token"]
      .map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    const { criptografar } = await import("@/lib/crypto");
    await prisma.empresa.create({ data: { id: "e1", nome: "Termofrio de teste", cnpj: "12345678000190", email: "e@x.com", cidade: "Goiânia", estado: "GO" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "11222333000181", cep: "74000000", endereco: "Rua 1", numero: "10", bairro: "Centro", cidade: "Goiânia", estado: "GO" } });
    await prisma.contaBancaria.create({ data: { id: "kItau", empresaId: "e1", nome: "Itaú PJ", codigoBanco: "341" } });
    // Gravada como a gaveta grava: segredos cifrados; ainda desligada e em modo teste
    await prisma.integracaoBancaria.create({ data: {
      empresaId: "e1", banco: "ITAU", ativo: false, ambiente: "SANDBOX", clientId: "cid-itau", clientSecret: criptografar("SEGREDO-ITAU"),
      certificado: criptografar("CERT-ITAU"), chavePrivada: criptografar("CHAVE-ITAU"), agencia: "1500", conta: "572639", carteira: "109", contaBancariaId: "kItau",
    } });
    const orig = console.error;
    vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => { erros.push(a.map(String).join(" ")); void orig; });
  }, 240_000);

  beforeEach(async () => {
    logar(); itau.chamadas.length = 0; itau.recusarToken = false;
    (await import("@/lib/bancos/itau-api")).esquecerTokensItau();
  });

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("Testar conexão: token com mTLS em sts.itau.com.br; credencial recusada vira a causa em português e aparece na tela", async () => {
    expect((await chamar("integracoes/bancos/[banco]", "POST", { banco: "itau" })).json).toEqual({ ok: true });
    const [t] = chamadasA("sts.itau.com.br/api/oauth/token", "POST");
    expect([t.cert, t.corpo]).toEqual(["CERT-ITAU", { grant_type: "client_credentials", client_id: "cid-itau", client_secret: "SEGREDO-ITAU" }]);
    itau.recusarToken = true;
    (await import("@/lib/bancos/itau-api")).esquecerTokensItau();
    const r = (await chamar("integracoes/bancos/[banco]", "POST", { banco: "itau" })).json;
    expect(r).toEqual({ ok: false, erro: "O Itaú recusou o Client ID ou o Client Secret: confira os dois na gaveta do Itaú." });
    expect((await integ()).ultimoErro).toBe(r.erro);
    itau.recusarToken = false;
    await chamar("integracoes/bancos/[banco]", "POST", { banco: "itau" });
    expect((await integ()).ultimoErro).toBeNull();
  });

  it("Contas financeiras: a coluna Boleto da conta de recebimento do Itaú mostra a situação do Itaú", async () => {
    const { dadosDasContas } = await import("@/lib/financeiro/contas-bancarias-server");
    // desligada (ainda em modo teste, antes de ligar)
    expect((await dadosDasContas("e1", [{ id: "kItau" }])).get("kItau")!.boleto).toMatchObject({ codigo: "DESLIGADA" });
    await prisma.integracaoBancaria.updateMany({ where: { empresaId: "e1", banco: "ITAU" }, data: { ativo: true, ultimoErro: "Credencial recusada pelo Itaú." } });
    expect((await dadosDasContas("e1", [{ id: "kItau" }])).get("kItau")!.boleto).toMatchObject({ codigo: "ERRO", causa: "Credencial recusada pelo Itaú." });
    await prisma.integracaoBancaria.updateMany({ where: { empresaId: "e1", banco: "ITAU" }, data: { ativo: false, ultimoErro: null } });
  });

  it("modo teste: liga, emite com 'validacao', nada é registrado nem gravado e o nosso número não é gasto", async () => {
    expect((await chamar("integracoes/bancos/[banco]", "PUT", { banco: "itau" }, { ativo: true })).status).toBe(200);
    expect(itau.avisos).toHaveLength(0); // modo teste não registra aviso
    const id = await novaConta();
    const r = await chamar("contas-receber/[id]/boleto", "POST", { id }, { vencimento: "2026-12-28" });
    expect([r.status, r.json.teste]).toEqual([409, true]); // a janela mostra como aviso; ninguém conta como emitido
    expect(r.json.erro).toMatch(/^Itaú em modo teste: o banco conferiu este boleto e ele está certo, mas não foi registrado/);
    const [e] = chamadasA("api.itau.com.br/cash_management/v2/boletos", "POST");
    expect(e.corpo.data).toMatchObject({ etapa_processo_boleto: "validacao", beneficiario: { id_beneficiario: "150000572639" },
      dado_boleto: { codigo_carteira: "109", dados_individuais_boleto: [{ numero_nosso_numero: "00000001", valor_titulo: "00000000000070000", data_vencimento: "2026-12-28" }] } });
    expect([e.corpo.data.dado_boleto.descricao_instrumento_cobranca, "dados_qrcode" in e.corpo.data]).toEqual(["boleto", false]);
    expect([e.headers["x-itau-apikey"], e.headers.Authorization, e.cert]).toEqual(["cid-itau", "Bearer tok-itau", "CERT-ITAU"]);
    const c = await conta(id);
    expect([c.boletoId, c.boletoStatus]).toEqual([null, null]);
    expect(Number((await integ()).nossoNumeroProximo)).toBe(1);
  });

  it("ligar falta o que falta; nosso número não volta; Produção ligada registra o aviso com o nosso OAuth e o segredo cifrado", async () => {
    await prisma.integracaoBancaria.update({ where: { empresaId_banco: { empresaId: "e1", banco: "ITAU" } }, data: { ativo: false } });
    expect((await chamar("integracoes/bancos/[banco]", "PUT", { banco: "itau" }, { ativo: true, carteira: "" })).json.erro).toBe("Para ligar, falta carteira.");
    expect((await chamar("integracoes/bancos/[banco]", "PUT", { banco: "itau" }, { nossoNumeroProximo: 5 })).status).toBe(200);
    expect((await chamar("integracoes/bancos/[banco]", "PUT", { banco: "itau" }, { nossoNumeroProximo: 3 })).json.erro).toBe("O próximo nosso número não pode voltar: o atual é 5.");
    // Sem saber o que já está cadastrado, nada é cadastrado: fica pendente e a próxima gravação tenta de novo
    itau.avisosForaDoAr = true;
    expect((await chamar("integracoes/bancos/[banco]", "PUT", { banco: "itau" }, { ativo: true, ambiente: "PRODUCAO" })).json)
      .toEqual({ ok: true, avisoRegistrado: false, avisoPendente: "O Itaú não mostrou os avisos já cadastrados (503)." });
    expect(itau.avisos).toHaveLength(0);
    itau.avisosForaDoAr = false;
    const r = await chamar("integracoes/bancos/[banco]", "PUT", { banco: "itau" }, { ativo: true });
    expect(r.json).toEqual({ ok: true, avisoRegistrado: true, avisoPendente: null });
    expect(itau.avisos.map((a) => Array.isArray(a.data) && a.data.length)).toEqual([1]);
    const aviso = { data: itau.avisos[0].data[0] };
    const i = await integ();
    expect(aviso.data).toMatchObject({ id_beneficiario: "150000572639", webhook_url: "https://frivo.teste/api/webhooks/itau", webhook_oauth_url: "https://frivo.teste/api/webhooks/itau/token",
      webhook_client_id: i.id, tipos_notificacoes: ["BAIXA_EFETIVA", "BAIXA_OPERACIONAL"] });
    // Gravado cifrado; a tela nunca recebe o segredo
    expect(i.webhookSecret).not.toContain(aviso.data.webhook_client_secret);
    const { descriptografar } = await import("@/lib/crypto");
    expect(descriptografar(i.webhookSecret)).toBe(aviso.data.webhook_client_secret);
    const g = (await chamar("integracoes/bancos/[banco]", "GET", { banco: "itau" })).json;
    expect(JSON.stringify(g)).not.toContain(aviso.data.webhook_client_secret);
    expect(JSON.stringify(g)).not.toContain("SEGREDO-ITAU");
    expect([g.situacaoBanco.codigo, g.nossoNumeroProximo, !!g.avisoRegistradoEm]).toEqual(["CONECTADO", 5, true]);
  });

  it("Produção: 'efetivacao', nosso número em sequência, id de 23 números, códigos (linha a partir das barras) e Pix gravados", async () => {
    const a = await novaConta(), b = await novaConta();
    expect((await chamar("contas-receber/[id]/boleto", "POST", { id: a }, { vencimento: "2026-12-28" })).status).toBe(201);
    expect((await chamar("contas-receber/[id]/boleto", "POST", { id: b }, { vencimento: "2026-12-28" })).status).toBe(201);
    const ea = chamadasA("cash_management/v2/boletos", "POST").map((c) => [c.corpo.data.etapa_processo_boleto, c.corpo.data.dado_boleto.dados_individuais_boleto[0].numero_nosso_numero]);
    expect(ea).toEqual([["efetivacao", "00000005"], ["efetivacao", "00000006"]]);
    const c = await conta(a);
    expect([c.boletoBanco, c.boletoId, c.boletoNossoNumero, c.boletoStatus]).toEqual(["ITAU", "15000057263910900000005", "00000005", "EMITIDO"]);
    expect(c.boletoCodigoBarras).toHaveLength(44);
    expect(c.boletoLinhaDigitavel).toHaveLength(47);
    expect(c.boletoPixCopiaECola).toBe("000201pix-itau-00000005");
  });

  it("nosso número sob trava: 20 emissões ao mesmo tempo pegam 20 números diferentes, em sequência", async () => {
    const { proximoNossoNumeroItau } = await import("@/lib/bancos/itau-api");
    const antes = Number((await integ()).nossoNumeroProximo);
    const nums = await Promise.all(Array.from({ length: 20 }, () => proximoNossoNumeroItau("e1", true)));
    expect(new Set(nums).size).toBe(20);
    expect([...nums].sort((x, y) => x - y)).toEqual(Array.from({ length: 20 }, (_, i) => antes + i));
    expect(Number((await integ()).nossoNumeroProximo)).toBe(antes + 20);
  });

  it("pago a menor: entra só o que o banco recebeu, o resto fica em aberto e outra conferência não recebe de novo", async () => {
    const id = await novaConta();
    await chamar("contas-receber/[id]/boleto", "POST", { id }, {});
    const nn = (await conta(id)).boletoNossoNumero;
    itau.situacao[nn] = "Paga"; itau.pagamento[nn] = { valor: "000000000000065000", data: "2026-12-27" };
    const { conferirBoletoDaConta } = await import("@/lib/financeiro/boleto-conferir-server");
    await conferirBoletoDaConta("e1", id);
    await conferirBoletoDaConta("e1", id);
    const c = await conta(id);
    expect(c).toMatchObject({ status: "A_RECEBER", boletoStatus: "PAGO" });
    expect(Number(c.valorRecebido)).toBe(650);
    expect(c.recebimentos.map((r: any) => [Number(r.valor), Number(r.jurosMulta), Number(r.desconto), r.origem, r.contaBancariaId])).toEqual([[650, 0, 0, "BOLETO", "kItau"]]);
    const ev = await prisma.contaReceberEvento.findFirst({ where: { contaReceberId: id, tipo: "RECEBIMENTO_PARCIAL" } });
    expect(ev.detalhe.replace(/\u00a0/g, " ")).toContain("em aberto R$ 50,00");
  });

  it("desconto combinado na emissão: pago com ele, a conta quita com desconto; o PDF traz multa, juros, desconto e a mensagem", async () => {
    const id = await novaConta();
    await chamar("contas-receber/[id]/boleto", "POST", { id }, { descontoValor: 50, mensagem: "Entregar na recepção" });
    const nn = (await conta(id)).boletoNossoNumero;
    const pdf = await import("@/lib/bancos/itau-pdf");
    const gerar = vi.spyOn(pdf, "gerarPdfBoletoItau");
    expect((await chamar("contas-receber/[id]/boleto/pdf", "GET", { id })).status).toBe(200);
    const instrucoes = gerar.mock.calls.at(-1)![0].instrucoes!.map((l) => l.replace(/\u00a0/g, " "));
    gerar.mockRestore();
    expect(instrucoes[0]).toMatch(/^Após o vencimento, multa de \d+,\d\d% e juros de \d+,\d\d% ao mês\.$/);
    expect(instrucoes.slice(1)).toEqual(["Desconto de R$ 50,00 até 28/12/2026.", "Entregar na recepção"]);
    itau.situacao[nn] = "Paga"; itau.pagamento[nn] = { valor: "000000000000065000", data: "2026-12-27" };
    await (await import("@/lib/financeiro/boleto-conferir-server")).conferirBoletoDaConta("e1", id);
    const c = await conta(id);
    expect(c.status).toBe("RECEBIDO");
    expect(c.recebimentos.map((r: any) => [Number(r.valor), Number(r.desconto)])).toEqual([[700, 50]]);
  });

  it("PDF montado pelo Frivo; vencimento novo (PATCH data_vencimento); cancelar = baixa no Itaú", async () => {
    const id = await novaConta();
    await chamar("contas-receber/[id]/boleto", "POST", { id }, { vencimento: "2026-12-28" });
    const { boletoId } = await conta(id);
    const pdf = (await chamar("contas-receber/[id]/boleto/pdf", "GET", { id })).json.pdf as string;
    expect(Buffer.from(pdf.replace("data:application/pdf;base64,", ""), "base64").subarray(0, 5).toString()).toBe("%PDF-");
    expect((await chamar("contas-receber/[id]/boleto", "PATCH", { id }, { vencimento: "2027-01-05" })).status).toBe(200);
    expect(chamadasA(`/boletos/${boletoId}/data_vencimento`, "PATCH")[0].corpo).toEqual({ data_vencimento: "2027-01-05" });
    expect((await chamar("contas-receber/[id]/boleto", "DELETE", { id })).json).toEqual({ ok: true, boletoStatus: "CANCELADO" });
    expect(chamadasA(`/boletos/${boletoId}/baixa`, "PATCH")[0].corpo).toEqual({});
  });

  it("vencimento novo com a consulta fora do ar: os códigos do vencimento antigo saem, e a conferência traz os certos", async () => {
    const id = await novaConta();
    await chamar("contas-receber/[id]/boleto", "POST", { id }, { vencimento: "2026-12-28" });
    const codigo = (await conta(id)).boletoCodigoBarras;
    expect(codigo).toBeTruthy();
    itau.consultaFora = true;
    expect((await chamar("contas-receber/[id]/boleto", "PATCH", { id }, { vencimento: "2027-01-05" })).status).toBe(200);
    itau.consultaFora = false;
    let c = await conta(id);
    expect([c.boletoLinhaDigitavel, c.boletoCodigoBarras, c.boletoStatus]).toEqual([null, null, "EMITIDO"]);
    // O PDF busca os códigos na hora; sem eles, diz por quê em vez de sair sem barras e sem valor
    expect((await chamar("contas-receber/[id]/boleto/pdf", "GET", { id })).status).toBe(200);
    itau.consultaFora = true;
    const semCodigo = await chamar("contas-receber/[id]/boleto/pdf", "GET", { id });
    expect([semCodigo.status >= 400, semCodigo.json.erro]).toEqual([true, expect.stringMatching(/ainda não informou o código de barras/)]);
    itau.consultaFora = false;
    await (await import("@/lib/financeiro/boleto-conferir-server")).conferirBoletoDaConta("e1", id);
    c = await conta(id);
    expect([!!c.boletoLinhaDigitavel, c.boletoCodigoBarras]).toEqual([true, codigo]);
  });

  it("aviso do Itaú: OAuth2 com Basic; o aviso só dispara a consulta; pago no banco = recebido, com juros, no caixa do Itaú", async () => {
    const i = await integ();
    const { descriptografar } = await import("@/lib/crypto");
    const segredo = descriptografar(i.webhookSecret)!;
    sessao.atual = null;
    expect((await chamar("webhooks/itau/token", "POST", {}, undefined, { authorization: basic(i.id, "errado") }, "grant_type=client_credentials")).status).toBe(401);
    expect((await chamar("webhooks/itau/token", "POST", {}, undefined, { authorization: basic(i.id, segredo) }, "grant_type=password")).status).toBe(400);
    const tk = await chamar("webhooks/itau/token", "POST", {}, undefined, { authorization: basic(i.id, segredo) }, "grant_type=client_credentials");
    expect([tk.status, tk.json.token_type, tk.json.expires_in]).toEqual([200, "Bearer", 300]);
    logar();
    const id = await novaConta();
    await chamar("contas-receber/[id]/boleto", "POST", { id }, { vencimento: "2026-12-28" });
    const { boletoNossoNumero: nn } = await conta(id);
    sessao.atual = null;
    const avisar = (auth: string) => chamar("webhooks/itau", "POST", {}, { boletos: [{ numeroNossoNumero: nn, idBeneficiario: "150000572639", dataInclusaoPagamento: "2026-12-18" }] }, { authorization: auth });
    expect((await avisar("Bearer qualquer")).status).toBe(401);
    // Aviso de boleto ainda em aberto no banco: nada muda
    expect((await avisar(`Bearer ${tk.json.access_token}`)).json).toEqual({ ok: true, processados: 0 });
    expect((await conta(id)).status).toBe("A_RECEBER");
    itau.situacao[nn] = "Paga";
    itau.pagamento[nn] = { valor: "707.00", data: "2026-12-18" };
    expect((await avisar(`Bearer ${tk.json.access_token}`)).json).toEqual({ ok: true, processados: 1 });
    const c = await conta(id);
    expect([c.status, c.boletoStatus]).toEqual(["RECEBIDO", "PAGO"]);
    expect(c.recebimentos.map((r: any) => [Number(r.valor), Number(r.jurosMulta), r.contaBancariaId, r.data.toISOString().slice(0, 10)])).toEqual([[700, 7, "kItau", "2026-12-18"]]);
    const depois = await integ();
    expect(depois.ultimoAvisoTexto).toBe(`boleto pago ${c.numero}`);
    // A efetiva depois da operacional: nada entra de novo
    expect((await avisar(`Bearer ${tk.json.access_token}`)).json).toEqual({ ok: true, processados: 0 });
    expect((await conta(id)).recebimentos).toHaveLength(1);
    // Pago a menor (a conta segue em aberto) e os dois avisos ao mesmo tempo: uma baixa só
    logar();
    const parcial = await novaConta();
    await chamar("contas-receber/[id]/boleto", "POST", { id: parcial }, { vencimento: "2026-12-28" });
    const nnParcial = (await conta(parcial)).boletoNossoNumero;
    sessao.atual = null;
    itau.situacao[nnParcial] = "Paga"; itau.pagamento[nnParcial] = { valor: "300.00", data: "2026-12-18" };
    const corpo = { boletos: [{ idBeneficiario: "150000572639", codigoCarteira: "109", numeroNossoNumero: nnParcial, valorPagoTotalCobranca: "300.00", valorCreditado: null, dataInclusaoPagamento: "2026-12-18", dataCredito: "2026-12-19", chavePix: null, txid: null, endToEndId: null }] };
    const rs = await Promise.all([1, 2, 3].map(() => chamar("webhooks/itau", "POST", {}, corpo, { authorization: `Bearer ${tk.json.access_token}` })));
    expect(rs.map((r) => r.status)).toEqual([200, 200, 200]);
    const p = await conta(parcial);
    expect([p.status, p.boletoStatus, Number(p.valorRecebido), p.recebimentos.map((r: any) => Number(r.valor))]).toEqual(["A_RECEBER", "PAGO", 300, [300]]);
  });

  it("aguardando pagamento e vencido no Itaú: a conta não baixa e a conferência diária segue até o pagamento com multa e juros", async () => {
    const id = await novaConta();
    await chamar("contas-receber/[id]/boleto", "POST", { id }, {});
    const nn = (await conta(id)).boletoNossoNumero;
    const { conferirBoletosEmAberto } = await import("@/lib/financeiro/boleto-conferir-server");
    for (const situacao of ["Aguardando Pagamento", "emPagamento", "Vencida"]) {
      itau.situacao[nn] = situacao;
      await conferirBoletosEmAberto("e1");
      expect(await conta(id), situacao).toMatchObject({ status: "A_RECEBER", boletoStatus: "EMITIDO", recebimentos: [] });
    }
    itau.situacao[nn] = "Paga"; itau.pagamento[nn] = { valor: "000000000000072100", data: "2027-01-10" };
    await conferirBoletosEmAberto("e1");
    const paga = await conta(id);
    expect(paga).toMatchObject({ status: "RECEBIDO", boletoStatus: "PAGO" });
    expect(paga.recebimentos.map((r: any) => [Number(r.valor), Number(r.jurosMulta)])).toEqual([[700, 21]]);
  });

  it("com o Inter e o Itaú ligados, a emissão nova continua pelo Inter (o de sempre)", async () => {
    const { criptografar } = await import("@/lib/crypto");
    await prisma.integracaoInter.create({ data: { empresaId: "e1", ativo: true, ambiente: "PRODUCAO", clientId: "cid", clientSecret: criptografar("S"), certificado: criptografar("C"), chavePrivada: criptografar("K") } });
    const { bancoDeEmissao, adaptadorDoBoleto } = await import("@/lib/bancos");
    expect((await bancoDeEmissao("e1")).id).toBe("INTER");
    expect([adaptadorDoBoleto(null).id, adaptadorDoBoleto("ITAU").id]).toEqual(["INTER", "ITAU"]);
    await prisma.integracaoInter.delete({ where: { empresaId: "e1" } });
  });

  it("nada saiu para fora do Itaú de mentira, e nenhum segredo, certificado ou token foi para o log", () => {
    expect([...itau.hosts].sort()).toEqual(["api.itau.com.br", "boletos.cloud.itau.com.br", "secure.api.cloud.itau.com.br", "sts.itau.com.br"]);
    const log = erros.join("\n");
    for (const s of ["SEGREDO-ITAU", "CERT-ITAU", "CHAVE-ITAU", "tok-itau"]) expect(log).not.toContain(s);
  });
});
