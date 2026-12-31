/**
 * Boletos do Itaú de ponta a ponta com o BANCO SIMULADO (ITAU_SIMULADO=1): PostgreSQL real, rotas reais e o código
 * real do Frivo; quem responde no lugar do Itaú é lib/bancos/itau-simulado.ts. O módulo `https` vira uma armadilha:
 * qualquer chamada para fora falha o teste. Nenhum boleto de verdade, nenhuma credencial de verdade.
 *  - desligado até a credencial: o cartão diz o que espera e o "Gerar boleto" não oferece o Itaú;
 *  - certificado pedido pelo Frivo com o token temporário: chave, certificado e Client Secret cifrados, nunca de volta;
 *  - Pix no boleto (Bolecode) com a chave validada; ligar em Produção registra o aviso de pagamento;
 *  - escolha do banco pela conta de recebimento (a do Itaú → Itaú; sem conta ou a do Inter → Inter, o de sempre);
 *  - registrar, consultar, alterar vencimento, cancelar (baixa), PDF com o Pix, pagamento avisado = baixa automática;
 *  - erros do banco em português, com o campo; multiempresa; o simulado nunca liga na produção da Vercel.
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/itau-simulado-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { chaveHojeBR } from "@/lib/fuso";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_itau_sim_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
const saida = vi.hoisted(() => ({ https: [] as string[] }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
// Nada sai da máquina: o simulado responde antes de qualquer conexão
vi.mock("https", () => {
  const request = (opts: any) => { saida.https.push(String(opts?.hostname)); throw new Error(`chamada de rede inesperada: ${opts?.hostname}`); };
  return { default: { request }, request };
});

const logar = (empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "u1" : "u2", name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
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

vi.setConfig({ testTimeout: 120_000 });
const em = (dias: number) => chaveHojeBR(dias);

describe.skipIf(!URL_PG)("Itaú de ponta a ponta com o banco simulado (PostgreSQL real, nada sai da máquina)", () => {
  let prisma: any;
  let n = 0;
  const erros: string[] = [];
  const novaConta = async (dados: Record<string, unknown> = {}, empresaId = "e1") => {
    const id = `cr-${++n}`;
    await prisma.contaReceber.create({ data: { id, empresaId, clienteId: empresaId === "e1" ? "c1" : "c2", numero: `CR-${900 + n}`, descricao: "Manutenção", valor: 450, dataVencimento: new Date(`${em(15)}T00:00:00Z`), status: "A_RECEBER", ...dados } });
    return id;
  };
  const conta = (id: string) => prisma.contaReceber.findUnique({ where: { id }, include: { recebimentos: true, eventos: true } });
  const integ = () => prisma.integracaoBancaria.findUnique({ where: { empresaId_banco: { empresaId: "e1", banco: "ITAU" } } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=12`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    for (const sql of ["2026-11-14_faturamento_travas_retencoes.sql", "2026-11-16_faturar_avulso.sql", "2026-11-18_contas_receber_parcelas.sql", "2027-05-09_recebimento_juros_desconto.sql", "2027-06-09_itau_nosso_numero.sql", "2027-06-30_itau_pix_certificado.sql"]) {
      execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "--single-transaction", "-f", path.join(RAIZ, "prisma/sql", sql)], {
        env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, stdio: "pipe",
      });
    }
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    process.env.NEXTAUTH_URL = "http://localhost:3123";
    process.env.ITAU_SIMULADO = "1";
    delete process.env.VERCEL_ENV;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    const rotas = ["integracoes/bancos/[banco]", "integracoes/bancos/itau/certificado", "integracoes/bancos/itau/simulado", "integracoes/bancos",
      "contas-receber/[id]/boleto", "contas-receber/[id]/boleto/pdf", "webhooks/itau", "webhooks/itau/token"];
    await Promise.all(rotas.map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    // O simulado avisa o pagamento por HTTP: aqui o "servidor" são as próprias rotas
    vi.stubGlobal("fetch", async (url: string, init: any) => {
      const caminho = new URL(url).pathname;
      const rota = caminho === "/api/webhooks/itau/token" ? "webhooks/itau/token" : caminho === "/api/webhooks/itau" ? "webhooks/itau" : null;
      if (!rota) throw new Error(`fetch inesperado: ${url}`);
      const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
      return mod.POST(new NextRequest(`http://localhost:3123${caminho}`, { method: "POST", headers: init?.headers, body: init?.body }));
    });
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Termofrio de teste", cnpj: "12345678000190", email: "e@x.com", cidade: "Goiânia", estado: "GO" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [{ id: "u1", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" }, { id: "u2", empresaId: "e2", nome: "Bia", email: "bia@x.com", senha: "x" }] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "11222333000181", cep: "74000000", endereco: "Rua 1", numero: "10", bairro: "Centro", cidade: "Goiânia", estado: "GO" },
      { id: "c2", empresaId: "e2", nome: "Da outra", cpfCnpj: "11444777000161", cep: "01000000", endereco: "Rua 2", numero: "2", bairro: "Sé", cidade: "São Paulo", estado: "SP" },
    ] });
    await prisma.contaBancaria.createMany({ data: [
      { id: "kItau", empresaId: "e1", nome: "Itaú PJ", codigoBanco: "341" },
      { id: "kInter", empresaId: "e1", nome: "Inter PJ", codigoBanco: "077" },
    ] });
    vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => { erros.push(a.map(String).join(" ")); });
  }, 240_000);

  beforeEach(async () => {
    logar();
    (await import("@/lib/bancos/itau-api")).esquecerTokensItau();
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
    delete process.env.ITAU_SIMULADO;
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("desligado até a credencial: o cartão diz o que espera, não liga e a conta a receber não oferece boleto", async () => {
    const g = (await chamar("integracoes/bancos/[banco]", "GET", { banco: "itau" })).json;
    expect([g.ativo, g.situacaoBanco.motivo, g.simulado]).toEqual([false, "Desligado até a credencial do Itaú ser informada", expect.stringContaining("Banco simulado")]);
    const r = await chamar("integracoes/bancos/[banco]", "PUT", { banco: "itau" }, { ativo: true });
    expect([r.status, r.json.erro]).toEqual([400, expect.stringMatching(/^Para ligar, falta /)]);
    const { contextoDasAcoes } = await import("@/lib/financeiro/conta-receber-server");
    expect((await contextoDasAcoes("e1")).interAtivo).toBe(false);
  });

  it("certificado pelo token temporário: o Frivo gera a chave e o pedido; tudo fica cifrado e nada volta para a tela", async () => {
    // Token recusado: a causa em português, nada gravado
    const ruim = await chamar("integracoes/bancos/itau/certificado", "POST", {}, { clientId: "cid-sim", tokenTemporario: "curto" });
    expect([ruim.status, ruim.json.erro]).toEqual([400, "Cole o token temporário que veio no e-mail do Itaú."]);
    const r = await chamar("integracoes/bancos/itau/certificado", "POST", {}, { clientId: "cid-sim", tokenTemporario: "TOKEN-TEMPORARIO-7-DIAS" });
    expect(r.status).toBe(200);
    expect(Object.keys(r.json).sort()).toEqual(["ok", "validoAte"]);
    const i = await integ();
    // Cifrados no banco (não é PEM em claro) e abertos só no servidor
    expect([i.clientId, i.certificado.includes("BEGIN"), i.chavePrivada.includes("BEGIN"), i.clientSecret.startsWith("sim-")]).toEqual(["cid-sim", false, false, false]);
    const { descriptografar } = await import("@/lib/crypto");
    expect(descriptografar(i.certificado)).toContain("BEGIN CERTIFICATE");
    expect(descriptografar(i.chavePrivada)).toContain("BEGIN PRIVATE KEY");
    expect(descriptografar(i.clientSecret)).toMatch(/^sim-/);
    const g = JSON.stringify((await chamar("integracoes/bancos/[banco]", "GET", { banco: "itau" })).json);
    for (const s of ["BEGIN", descriptografar(i.clientSecret), "TOKEN-TEMPORARIO"]) expect(g).not.toContain(s);
    expect(g).toContain('"temClientSecret":true');
  });

  it("antes de gastar o token: trocado, incompleto, vencido ou empresa sem cidade não chega ao banco; sem resposta, repetir com o mesmo", async () => {
    const simulado = await import("@/lib/bancos/itau-simulado");
    const antes = await integ();
    let falha: "nada" | "rede" | "500" | "sem segredo" | "401" = "nada";
    const original = simulado.respostaItauSimulada;
    const espia = vi.spyOn(simulado, "respostaItauSimulada").mockImplementation(async (host, caminho, o) => {
      if (falha === "rede") throw new Error("O Itaú não respondeu em 45 s.");
      if (falha === "500") return { status: 503, json: { mensagem: "Serviço indisponível" } };
      if (falha === "401") return { status: 401, json: {} };
      const r = await original(host, caminho, o);
      return falha === "sem segredo" ? { ...r, json: { certificado: String(r.json).slice(String(r.json).indexOf("-----")) } } : r;
    });
    const gerar = (clientId: string, tokenTemporario = "TOKEN-TEMPORARIO-7-DIAS") => chamar("integracoes/bancos/itau/certificado", "POST", {}, { clientId, tokenTemporario });
    const vencido = `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ exp: 1_700_000_000 })).toString("base64url")}.ass`;
    for (const [id, token, texto] of [["cid-sim", "eyJhbGciOiJIUzI1NiJ9.eyJ", /incompleto/], ["cid-sim", vencido, /venceu em 14\/11\/2023/], [vencido, "TOKEN-TEMPORARIO", /No Client ID está um token/], ["TOKEN-IGUAL", "TOKEN-IGUAL", /igual ao Client ID/]] as const) {
      const r = await gerar(id, token);
      expect([r.status, r.json.erro]).toEqual([400, expect.stringMatching(texto)]);
    }
    logar("e2");
    expect((await gerar("cid-2")).json.erro).toBe("Falta a cidade e o estado (UF) da empresa. Preencha em Configurações › Dados da empresa antes de gerar o certificado.");
    logar();
    expect(espia).not.toHaveBeenCalled();
    // O banco não respondeu ou caiu: ninguém sabe se o token foi usado
    falha = "rede";
    expect((await gerar("cid-outro")).json.erro).toBe("O Itaú não respondeu em 45 s. Repita com o mesmo token. Se for recusado, ele já foi usado: peça outro ao gerente.");
    falha = "500";
    expect((await gerar("cid-outro")).json.erro).toMatch(/\(503\): Serviço indisponível\. Repita com o mesmo token/);
    falha = "401";
    expect((await gerar("cid-outro")).json.erro).toMatch(/^O Itaú recusou o token temporário: .*Client ID do mesmo e-mail/);
    expect(await integ()).toMatchObject({ clientId: antes.clientId, certificado: antes.certificado, clientSecret: antes.clientSecret });
    // O certificado que veio sem o Client Secret fica salvo; o segredo do outro Client ID não vale para este
    falha = "sem segredo";
    expect((await gerar("cid-novo")).status).toBe(200);
    expect(await integ()).toMatchObject({ clientId: "cid-novo", clientSecret: null });
    falha = "nada";
    expect((await gerar("cid-sim")).status).toBe(200);
    expect((await integ()).clientSecret).toBeTruthy();
    espia.mockRestore();
  });

  it("renovar: com o certificado em dia vai pela renovação com o certificado atual; recusada ali, segue pelo pedido novo com o mesmo token", async () => {
    const api = await import("@/lib/bancos/itau-api");
    const simulado = await import("@/lib/bancos/itau-simulado");
    const rotas: string[] = [];
    let modo: "renova" | "so certificado" | "recusa" = "renova";
    const original = simulado.respostaItauSimulada;
    const espia = vi.spyOn(simulado, "respostaItauSimulada").mockImplementation(async (host, caminho, o) => {
      rotas.push(caminho.split("/").pop()!);
      if (caminho.endsWith("/renovacao") && modo === "recusa") return { status: 404, json: { mensagem: "não encontrado" } };
      const r = await original(host, caminho, o);
      return caminho.endsWith("/renovacao") && modo === "so certificado" ? { ...r, json: { certificado: String(r.json).slice(String(r.json).indexOf("-----")) } } : r;
    });
    const { descriptografar } = await import("@/lib/crypto");
    const gerar = () => chamar("integracoes/bancos/itau/certificado", "POST", {}, { clientId: "Client ID: cid-sim", tokenTemporario: "Bearer TOKEN-TEMPORARIO-\n7-DIAS" });
    const secret = async () => descriptografar((await integ()).clientSecret);
    const antes = await secret();
    expect((await gerar()).status).toBe(200);
    expect(rotas).toEqual(["renovacao"]);
    const novo = await secret();
    expect(novo).not.toBe(antes);
    modo = "so certificado"; rotas.length = 0;
    expect((await gerar()).status).toBe(200);
    expect([rotas, await secret()]).toEqual([["renovacao"], novo]);
    modo = "recusa"; rotas.length = 0;
    expect((await gerar()).status).toBe(200);
    expect(rotas).toEqual(["renovacao", "solicitacao"]);
    // Outro Client ID não é renovação
    rotas.length = 0;
    await api.solicitarCertificadoItau("TOKEN-TEMPORARIO-7-DIAS", "outro", "csr").catch(() => null);
    expect(rotas).toEqual(["solicitacao"]);
    expect((await integ()).clientId).toBe("cid-sim");
    espia.mockRestore();
  });

  it("beneficiário, Pix no boleto com a chave validada e ligar em Produção: o aviso de pagamento é registrado", async () => {
    const put = (b: unknown) => chamar("integracoes/bancos/[banco]", "PUT", { banco: "itau" }, b);
    expect((await put({ pixNoBoleto: true })).json.erro).toBe("Para o Pix no boleto, informe a chave Pix da empresa no Itaú.");
    expect((await put({ pixNoBoleto: true, pixChave: "não é chave" })).json.erro).toMatch(/^Chave Pix inválida/);
    expect((await put({ agencia: "1500", conta: "572639", carteira: "109", contaBancariaId: "kItau", ambiente: "PRODUCAO", pixNoBoleto: true, pixChave: "11.222.333/0001-81" })).status).toBe(200);
    expect((await integ()).pixChave).toBe("11222333000181");
    // Testar conexão com a credencial que veio no certificado
    expect((await chamar("integracoes/bancos/[banco]", "POST", { banco: "itau" })).json).toEqual({ ok: true });
    const r = await put({ ativo: true });
    expect([r.status, r.json.avisoRegistrado]).toEqual([200, true]);
    const i = await integ();
    expect([i.ativo, !!i.webhookSecret, !!i.webhookRegistradoEm]).toEqual([true, true, true]);
    const g = (await chamar("integracoes/bancos/[banco]", "GET", { banco: "itau" })).json;
    expect([g.situacaoBanco.texto, g.pixNoBoleto, g.pixChave]).toEqual(["Conectado", true, "11222333000181"]);
    const { contextoDasAcoes } = await import("@/lib/financeiro/conta-receber-server");
    expect((await contextoDasAcoes("e1")).interAtivo).toBe(true);
  });

  it("registrar: boleto do Itaú com Pix (Bolecode), linha 341 válida, id de 23 números e o evento com o banco", async () => {
    const id = await novaConta({ contaBancariaId: "kItau" });
    const r = await chamar("contas-receber/[id]/boleto", "POST", { id }, { vencimento: em(10) });
    expect(r.status).toBe(201);
    const c = await conta(id);
    expect([c.boletoBanco, c.boletoStatus, c.boletoId.length, c.boletoLinhaDigitavel.slice(0, 3), c.boletoLinhaDigitavel.length, c.boletoCodigoBarras.length]).toEqual(["ITAU", "EMITIDO", 23, "341", 47, 44]);
    const { codigoBarrasDaLinha } = await import("@/lib/bancos/itau-regras");
    expect(codigoBarrasDaLinha(c.boletoLinhaDigitavel)).toBe(c.boletoCodigoBarras);
    expect(c.boletoPixCopiaECola).toMatch(/^000201.*br\.gov\.bcb\.pix.*6304[0-9A-F]{4}$/);
    expect(c.eventos.find((e: any) => e.tipo === "BOLETO_EMITIDO").detalhe).toMatch(/^Itaú · vence /);
    // PDF montado pelo Frivo, com o QR do Pix
    const pdf = (await chamar("contas-receber/[id]/boleto/pdf", "GET", { id })).json.pdf as string;
    expect(pdf.startsWith("data:application/pdf;base64,")).toBe(true);
    // Consultar: em aberto no banco, nada muda
    const { conferirBoletoDaConta } = await import("@/lib/financeiro/boleto-conferir-server");
    expect((await conferirBoletoDaConta("e1", id)).conferencia).toBe("EM_ABERTO");
  });

  it("Bolecode no endereço novo, com boleto_pix; nome e endereço limpos; a mesma credencial consulta, muda o vencimento, baixa e registra o aviso", async () => {
    const simulado = await import("@/lib/bancos/itau-simulado");
    const espia = vi.spyOn(simulado, "respostaItauSimulada");
    await prisma.cliente.create({ data: { id: "c3", empresaId: "e1", nome: "Müller & Filhos (Matriz) [\"Loja\"]", cpfCnpj: "11444777000161", cep: "74000000", endereco: "Quadra 12/13; Lote #4 *fundos*", numero: "S/N", bairro: "Setor: Sul", cidade: "Goiânia", estado: "GO" } });
    const id = await novaConta({ contaBancariaId: "kItau", clienteId: "c3" });
    expect((await chamar("contas-receber/[id]/boleto", "POST", { id }, { vencimento: em(10) })).status).toBe(201);
    const { conferirBoletoDaConta } = await import("@/lib/financeiro/boleto-conferir-server");
    expect((await conferirBoletoDaConta("e1", id)).conferencia).toBe("EM_ABERTO");
    expect((await chamar("contas-receber/[id]/boleto", "PATCH", { id }, { vencimento: em(20) })).status).toBe(200);
    expect((await chamar("contas-receber/[id]/boleto", "DELETE", { id })).status).toBe(200);
    expect((await chamar("integracoes/bancos/[banco]", "PUT", { banco: "itau" }, { clientId: "cid-sim", ambiente: "PRODUCAO", agencia: "1500", conta: "572639", certificado: undefined, clientSecret: (await import("@/lib/crypto")).descriptografar((await integ()).clientSecret) })).json.avisoRegistrado).toBe(true);
    const c = espia.mock.calls.map(([host, caminho, o]) => ({ url: host + caminho.split("?")[0], o: o as any }));
    const emissao = c.find((x) => x.url === "pix-pj.api.itau.com/recebimentos-pix/v1/boletos-pix")!;
    expect(emissao.o.body.data).toMatchObject({ etapa_processo_boleto: "efetivacao", dados_qrcode: { chave: "11222333000181" }, dado_boleto: { descricao_instrumento_cobranca: "boleto_pix", pagador: {
      pessoa: { nome_pessoa: "Muller e Filhos Matriz Loja" }, endereco: { nome_logradouro: "Quadra 12-13 Lote 4 fundos, SN", nome_bairro: "Setor Sul", nome_cidade: "Goiânia" } } } });
    // O aviso já está cadastrado desde a ligação: consultado, e nada é cadastrado em dobro
    expect(c.filter((x) => x.url === "boletos.cloud.itau.com.br/boletos/v3/notificacoes_boletos").map((x) => x.o.method ?? "GET")).toEqual(["GET", "GET"]);
    expect(simulado.avisosSimulados("150000572639").map((a) => a.tipo)).toEqual(["BAIXA_EFETIVA", "BAIXA_OPERACIONAL"]);
    // Um client_id só em todos os pedidos de acesso
    expect([...new Set(c.filter((x) => x.url.endsWith("/oauth/token")).map((x) => x.o.form.client_id))]).toEqual(["cid-sim"]);
    expect(c.some((x) => /secure\.api\.itau$|boletos_pix/.test(x.url))).toBe(false);
    espia.mockRestore();
  });

  it("aviso de pagamento: vai como lista; como objeto só se o banco recusar o formato; só o que falta; sem o segredo do que está lá, avisa", async () => {
    const simulado = await import("@/lib/bancos/itau-simulado");
    const { descriptografar } = await import("@/lib/crypto");
    const espia = vi.spyOn(simulado, "respostaItauSimulada");
    const la = () => simulado.avisosSimulados("150000572639");
    const chave = { empresaId_banco: { empresaId: "e1", banco: "ITAU" } };
    const segredo = descriptografar((await integ()).webhookSecret);
    const salvar = async () => {
      await prisma.integracaoBancaria.update({ where: chave, data: { webhookRegistradoEm: null } });
      espia.mockClear();
      const r = (await chamar("integracoes/bancos/[banco]", "PUT", { banco: "itau" }, { carteira: "109" })).json;
      return { r, envios: espia.mock.calls.filter(([, rota, o]) => rota === "/boletos/v3/notificacoes_boletos" && o.method === "POST").map(([, , o]) => (o.body as any).data) };
    };
    la().length = 0;
    let s = await salvar();
    expect([s.r.avisoRegistrado, s.envios.map(Array.isArray), Object.keys(s.envios[0][0])]).toEqual([true, [true],
      ["id_beneficiario", "webhook_url", "webhook_client_id", "webhook_client_secret", "webhook_oauth_url", "valor_minimo", "tipos_notificacoes"]]);
    // Já está lá: fica como registrado, sem outro cadastro
    s = await salvar();
    expect([s.r.avisoRegistrado, s.envios, la().length, !!(await integ()).webhookRegistradoEm]).toEqual([true, [], 2, true]);
    // Só a efetiva está lá: cadastra a que falta, com o mesmo segredo
    la().pop();
    s = await salvar();
    expect([s.envios[0][0].tipos_notificacoes, new Set(la().map((a) => a.segredo))]).toEqual([["BAIXA_OPERACIONAL"], new Set([segredo])]);
    // O banco recusa a lista: uma vez como objeto
    la().length = 0;
    simulado.avisoSoEmObjetoSimulado(true);
    s = await salvar();
    expect([s.r.avisoRegistrado, s.envios.map(Array.isArray), la().length]).toEqual([true, [true, false], 2]);
    simulado.avisoSoEmObjetoSimulado(false);
    // Está lá, mas de um cadastro que o Frivo não conhece
    const cifrado = (await integ()).webhookSecret;
    await prisma.integracaoBancaria.update({ where: chave, data: { webhookSecret: null } });
    s = await salvar();
    expect([s.r.avisoRegistrado, s.r.avisoPendente, s.envios]).toEqual([false, "já existe lá um aviso de um cadastro anterior. Peça ao gerente para excluir e salve de novo", []]);
    await prisma.integracaoBancaria.update({ where: chave, data: { webhookSecret: cifrado } });
    expect((await salvar()).r.avisoRegistrado).toBe(true);
    espia.mockRestore();
  });

  it("Pix do boleto: o txid da emissão fica guardado; pago pelo QR, sem aviso nenhum, a conferência diária dá uma baixa só", async () => {
    const { pagarBoletoSimulado } = await import("@/lib/bancos/itau-simulado");
    const { conferirBoletosEmAberto } = await import("@/lib/financeiro/boleto-conferir-server");
    const id = await novaConta({ contaBancariaId: "kItau" });
    expect((await chamar("contas-receber/[id]/boleto", "POST", { id }, { vencimento: em(10) })).status).toBe(201);
    const c = await conta(id);
    expect([c.boletoPixCopiaECola.includes(c.boletoTxid), c.boletoTxid.length <= 35]).toEqual([true, true]);
    expect(await pagarBoletoSimulado(c.boletoId, { pix: true })).toEqual({ ok: true, avisado: false });
    expect((await conta(id)).status).toBe("A_RECEBER");
    await conferirBoletosEmAberto("e1");
    await conferirBoletosEmAberto("e1");
    const p = await conta(id);
    expect([p.status, p.boletoStatus, p.recebimentos.length, p.recebimentos[0].contaBancariaId]).toEqual(["RECEBIDO", "PAGO", 1, "kItau"]);
  });

  it("202 (em andamento): a consulta acha e o boleto sai completo, com um número só", async () => {
    const { falharProximaEmissaoSimulada } = await import("@/lib/bancos/itau-simulado");
    const id = await novaConta({ contaBancariaId: "kItau" });
    const antes = Number((await integ()).nossoNumeroProximo);
    falharProximaEmissaoSimulada("em andamento");
    expect((await chamar("contas-receber/[id]/boleto", "POST", { id }, { vencimento: em(10) })).status).toBe(201);
    const c = await conta(id);
    expect([c.boletoStatus, Number(c.boletoNossoNumero), c.boletoLinhaDigitavel.length, !!c.boletoPixCopiaECola, Number((await integ()).nossoNumeroProximo)]).toEqual(["EMITIDO", antes, 47, true, antes + 1]);
  });

  it("202 que demora: a conta fica com aquele número, não emite outro nem cancela, e a conferência completa os códigos", async () => {
    const sim = await import("@/lib/bancos/itau-simulado");
    const id = await novaConta({ contaBancariaId: "kItau" });
    const antes = Number((await integ()).nossoNumeroProximo);
    sim.falharProximaEmissaoSimulada("em andamento demorado");
    expect((await chamar("contas-receber/[id]/boleto", "POST", { id }, { vencimento: em(10) })).status).toBe(201);
    expect(await conta(id)).toMatchObject({ boletoStatus: "EMITIDO", boletoNossoNumero: String(antes).padStart(8, "0"), boletoLinhaDigitavel: null, boletoCodigoBarras: null });
    const outra = await chamar("contas-receber/[id]/boleto", "POST", { id }, { vencimento: em(10) });
    expect([outra.json.erro, Number((await integ()).nossoNumeroProximo)]).toEqual(["Já existe um boleto emitido para esta conta.", antes + 1]);
    const EM_REGISTRO = "O Itaú ainda não mostra este boleto: ele pode estar em registro. Tente de novo em alguns minutos.";
    const { conferirBoletoDaConta } = await import("@/lib/financeiro/boleto-conferir-server");
    expect((await conferirBoletoDaConta("e1", id)).erro).toBe(EM_REGISTRO);
    expect((await chamar("contas-receber/[id]/boleto", "DELETE", { id })).json.erro).toBe(EM_REGISTRO);
    expect((await chamar("contas-receber/[id]/boleto", "PATCH", { id }, { vencimento: em(20) })).json.erro).toBe(EM_REGISTRO);
    sim.concluirRegistrosSimulados();
    expect((await conferirBoletoDaConta("e1", id)).conferencia).toBe("EM_ABERTO");
    const c = await conta(id);
    expect([c.boletoStatus, c.boletoLinhaDigitavel.length, !!c.boletoPixCopiaECola]).toEqual(["EMITIDO", 47, true]);
  });

  it("202 que o banco nunca registrou: passado um dia, Cancelar boleto libera a conta", async () => {
    const id = await novaConta({ contaBancariaId: "kItau" });
    (await import("@/lib/bancos/itau-simulado")).falharProximaEmissaoSimulada("em andamento demorado");
    await chamar("contas-receber/[id]/boleto", "POST", { id }, { vencimento: em(10) });
    await prisma.contaReceber.update({ where: { id }, data: { boletoEmitidoEm: new Date(Date.now() - 25 * 3600_000) } });
    expect((await chamar("contas-receber/[id]/boleto", "DELETE", { id })).json).toEqual({ ok: true, boletoStatus: "CANCELADO" });
  });

  it("modo teste: 200 e 202 contam como conferido; nada é gravado e o nosso número não é gasto", async () => {
    const { falharProximaEmissaoSimulada } = await import("@/lib/bancos/itau-simulado");
    const { TEXTO_VALIDACAO_ITAU } = await import("@/lib/bancos/itau-regras");
    const modo = (ambiente: string) => prisma.integracaoBancaria.update({ where: { empresaId_banco: { empresaId: "e1", banco: "ITAU" } }, data: { ambiente } });
    await modo("SANDBOX");
    const id = await novaConta({ contaBancariaId: "kItau" });
    const antes = (await integ()).nossoNumeroProximo;
    for (const falha of [null, "em andamento"] as const) {
      if (falha) falharProximaEmissaoSimulada(falha);
      const r = await chamar("contas-receber/[id]/boleto", "POST", { id }, { vencimento: em(10) });
      expect([r.status, r.json]).toEqual([409, { erro: TEXTO_VALIDACAO_ITAU, teste: true }]);
    }
    await modo("PRODUCAO");
    expect([(await conta(id)).boletoId, (await integ()).nossoNumeroProximo]).toEqual([null, antes]);
  });

  it("escolha do banco pela conta: a do Itaú → Itaú; sem conta ou a do Inter → o Inter de sempre (com os dois ligados)", async () => {
    const { criptografar } = await import("@/lib/crypto");
    await prisma.integracaoInter.create({ data: { empresaId: "e1", ativo: true, ambiente: "PRODUCAO", clientId: "cid", clientSecret: criptografar("S"), certificado: criptografar("C"), chavePrivada: criptografar("K"), contaBancariaId: "kInter" } });
    const { bancoDeEmissao } = await import("@/lib/bancos");
    expect([(await bancoDeEmissao("e1")).id, (await bancoDeEmissao("e1", null)).id, (await bancoDeEmissao("e1", "kInter")).id, (await bancoDeEmissao("e1", "kItau")).id, (await bancoDeEmissao("e1", "outra")).id])
      .toEqual(["INTER", "INTER", "INTER", "ITAU", "INTER"]);
    // Com o Itaú desligado, a conta do Itaú volta para o Inter (nada sai por banco desligado)
    await prisma.integracaoBancaria.update({ where: { empresaId_banco: { empresaId: "e1", banco: "ITAU" } }, data: { ativo: false } });
    expect((await bancoDeEmissao("e1", "kItau")).id).toBe("INTER");
    await prisma.integracaoBancaria.update({ where: { empresaId_banco: { empresaId: "e1", banco: "ITAU" } }, data: { ativo: true } });
    await prisma.integracaoInter.delete({ where: { empresaId: "e1" } });
  });

  it("dois bancos ligados e o certificado de um vencido: o lote emite pelo outro e a conta do banco parado diz o motivo", async () => {
    const { criptografar } = await import("@/lib/crypto");
    const forge = (await import("node-forge")).default;
    const k = forge.pki.rsa.generateKeyPair({ bits: 1024, e: 0x10001 }), c = forge.pki.createCertificate();
    c.publicKey = k.publicKey; c.serialNumber = "01"; c.validity.notBefore = new Date("2020-01-01T12:00:00Z"); c.validity.notAfter = new Date("2021-01-10T12:00:00Z");
    c.setSubject([{ name: "commonName", value: "TESTE" }]); c.setIssuer([{ name: "commonName", value: "Banco Teste" }]); c.sign(k.privateKey, forge.md.sha256.create());
    const vencido = criptografar(forge.pki.certificateToPem(c));
    await prisma.integracaoInter.create({ data: { empresaId: "e1", ativo: true, ambiente: "PRODUCAO", clientId: "cid", clientSecret: criptografar("S"), certificado: vencido, chavePrivada: criptografar("K"), contaBancariaId: "kInter" } });
    const { emitirBoletosDoLote } = await import("@/lib/financeiro/lote-boletos-server");
    const { bloqueioDeTodosOsBancos } = await import("@/lib/bancos");
    const doItau = await novaConta({ contaBancariaId: "kItau" }), doInter = await novaConta({ contaBancariaId: "kInter" });
    const MOTIVO = "O certificado do Banco Inter venceu em 10/01/2021: envie o novo em Configurações › Banco Inter.";
    const r = await emitirBoletosDoLote("e1", [doInter, doItau], "u1");
    expect(r.feitas.map((f) => f.id)).toEqual([doItau]);
    expect(r.ignoradas.map((i) => [i.id, i.motivo])).toEqual([[doInter, MOTIVO]]);
    expect([(await conta(doItau)).boletoBanco, (await conta(doInter)).boletoId]).toEqual(["ITAU", null]);
    // Nenhum dos dois emite: a janela mostra a causa e nada é chamado
    const itau = (data: object) => prisma.integracaoBancaria.update({ where: { empresaId_banco: { empresaId: "e1", banco: "ITAU" } }, data });
    const { certificado } = await integ();
    await itau({ certificado: vencido });
    await expect(emitirBoletosDoLote("e1", [doInter], "u1")).rejects.toThrow(MOTIVO);
    // Só o Inter ligado: o bloqueio de sempre. Inter em dia e Itaú vencido: há banco que emite
    await itau({ ativo: false });
    expect(await bloqueioDeTodosOsBancos("e1")).toBe(MOTIVO);
    await itau({ ativo: true });
    await prisma.integracaoInter.update({ where: { empresaId: "e1" }, data: { certificado: criptografar("C") } });
    expect(await bloqueioDeTodosOsBancos("e1")).toBeNull();
    await prisma.integracaoInter.delete({ where: { empresaId: "e1" } });
    await itau({ certificado });
    expect(await bloqueioDeTodosOsBancos("e1")).toBeNull();
  });

  it("alterar vencimento (a linha muda com o fator) e cancelar com baixa no banco; erro do banco em português com o campo", async () => {
    const id = await novaConta({ contaBancariaId: "kItau" });
    await chamar("contas-receber/[id]/boleto", "POST", { id }, { vencimento: em(10) });
    const antes = (await conta(id)).boletoLinhaDigitavel;
    expect((await chamar("contas-receber/[id]/boleto", "PATCH", { id }, { vencimento: em(20) })).status).toBe(200);
    const { conferirBoletoDaConta } = await import("@/lib/financeiro/boleto-conferir-server");
    await conferirBoletoDaConta("e1", id);
    const depois = await conta(id);
    expect([chaveHojeBR(0, depois.boletoVencimento).length, depois.boletoLinhaDigitavel !== antes]).toEqual([10, true]);
    expect((await chamar("contas-receber/[id]/boleto", "DELETE", { id })).json).toEqual({ ok: true, boletoStatus: "CANCELADO" });
    expect((await conferirBoletoDaConta("e1", id)).conferencia).toBe("CANCELADO");
    // Vencimento no passado: o banco recusa e a pessoa lê o campo e o motivo
    const id2 = await novaConta({ contaBancariaId: "kItau" });
    const r = await chamar("contas-receber/[id]/boleto", "POST", { id: id2 }, { vencimento: em(-3) });
    expect(r.json.erro).toBe("O Itaú recusou o boleto (400): Requisição inválida — data_vencimento: Data de vencimento não pode ser anterior à data atual.");
    expect((await conta(id2)).boletoStatus).toBeNull();
  });

  it("aviso de pagamento com baixa automática: o banco simulado avisa pelo OAuth2 e o webhook; a conta fica recebida no caixa do Itaú", async () => {
    const id = await novaConta({ contaBancariaId: "kItau" });
    await chamar("contas-receber/[id]/boleto", "POST", { id }, { vencimento: em(10) });
    const r = await chamar("integracoes/bancos/itau/simulado", "POST", {}, { contaId: id });
    expect(r.json).toEqual({ ok: true, avisado: true });
    const c = await conta(id);
    expect([c.status, c.boletoStatus, c.recebimentos.length, c.recebimentos[0].contaBancariaId, Number(c.recebimentos[0].valor)]).toEqual(["RECEBIDO", "PAGO", 1, "kItau", 450]);
    expect(c.eventos.some((e: any) => /Boleto pago no Itaú/.test(e.detalhe ?? ""))).toBe(true);
    expect((await integ()).ultimoAvisoTexto).toMatch(/^boleto pago/);
    // Pagar de novo: o banco diz que já está pago, nada duplica
    expect((await chamar("integracoes/bancos/itau/simulado", "POST", {}, { contaId: id })).status).toBe(409);
    expect((await conta(id)).recebimentos).toHaveLength(1);
  });

  it("conciliar: o extrato do Itaú (OFX) sugere a baixa do boleto pago pelo valor e pelo dia, e a linha fica conciliada sem outra baixa", async () => {
    const id = await novaConta({ contaBancariaId: "kItau", valor: 731.45 });
    await chamar("contas-receber/[id]/boleto", "POST", { id }, { vencimento: em(10) });
    expect((await chamar("integracoes/bancos/itau/simulado", "POST", {}, { contaId: id })).json).toEqual({ ok: true, avisado: true });
    const dia = chaveHojeBR().replace(/-/g, "");
    const ofx = `OFXHEADER:100\nDATA:OFXSGML\n<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST><DTSTART>${dia}<DTEND>${dia}\n<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>${dia}<TRNAMT>731.45<FITID>IT1<MEMO>BOLETO RECEBIDO\n</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
    const { importarExtrato, conciliar, conciliacaoDaConta } = await import("@/lib/financeiro/conciliacao-server");
    const imp = await importarExtrato({ empresaId: "e1", contaId: "kItau", usuarioId: "u1", arquivoNome: "itau.ofx", bytes: new TextEncoder().encode(ofx) });
    expect(imp).toMatchObject({ ok: true, novos: 1 });
    const linha = await prisma.extratoItem.findFirst({ where: { empresaId: "e1" } });
    const baixa = (await conta(id)).recebimentos[0];
    const tela: any = await conciliacaoDaConta("e1", "kItau", { de: chaveHojeBR(), ate: chaveHojeBR() });
    expect(JSON.stringify(tela)).toContain(`r:${baixa.id}`);
    expect(await conciliar({ empresaId: "e1", usuarioId: "u1", itemId: linha.id, chave: `r:${baixa.id}` })).toMatchObject({ ok: true });
    const c = await conta(id);
    expect([c.status, c.boletoStatus, c.recebimentos.length]).toEqual(["RECEBIDO", "PAGO", 1]);
  });

  it("o banco fez o boleto e a resposta se perdeu: a consulta pelo nosso número acha, e sai um boleto só", async () => {
    const { falharProximaEmissaoSimulada } = await import("@/lib/bancos/itau-simulado");
    const id = await novaConta({ contaBancariaId: "kItau" });
    const antes = Number((await integ()).nossoNumeroProximo);
    falharProximaEmissaoSimulada("registra e cala");
    expect((await chamar("contas-receber/[id]/boleto", "POST", { id }, { vencimento: em(10) })).status).toBe(201);
    const c = await conta(id);
    expect([c.boletoStatus, Number(c.boletoNossoNumero), c.boletoLinhaDigitavel.length, !!c.boletoPixCopiaECola]).toEqual(["EMITIDO", antes, 47, true]);
    expect(Number((await integ()).nossoNumeroProximo)).toBe(antes + 1);
  });

  it.each([["cala", "O Itaú não respondeu em 20 s."], ["erro 500", "O Itaú recusou o boleto (500): Erro interno."]] as const)("sem resposta (%s) e sem aparecer na consulta: não grava e diz qual número conferir antes de emitir de novo", async (falha, causa) => {
    const { falharProximaEmissaoSimulada } = await import("@/lib/bancos/itau-simulado");
    const id = await novaConta({ contaBancariaId: "kItau" });
    const n = String((await integ()).nossoNumeroProximo).padStart(8, "0");
    falharProximaEmissaoSimulada(falha);
    const r = await chamar("contas-receber/[id]/boleto", "POST", { id }, { vencimento: em(10) });
    expect([r.status, r.json.erro]).toEqual([502, `${causa} Antes de emitir de novo, confira no Itaú se saiu o boleto de nosso número ${n}.`]);
    expect((await conta(id)).boletoStatus).toBeNull();
    expect((await chamar("contas-receber/[id]/boleto", "POST", { id }, { vencimento: em(10) })).status).toBe(201);
  });

  it("multiempresa: a outra empresa não paga, não lê nem mexe no boleto do Itaú desta", async () => {
    const id = await novaConta({ contaBancariaId: "kItau" });
    await chamar("contas-receber/[id]/boleto", "POST", { id }, { vencimento: em(10) });
    logar("e2");
    expect((await chamar("integracoes/bancos/itau/simulado", "POST", {}, { contaId: id })).status).toBe(404);
    // A rota não acha a conta na empresa da sessão (responde como "sem boleto"): nada é baixado no banco
    expect((await chamar("contas-receber/[id]/boleto", "DELETE", { id })).status).toBeGreaterThanOrEqual(400);
    const g = (await chamar("integracoes/bancos/[banco]", "GET", { banco: "itau" })).json;
    expect([g.ativo, g.clientId]).toEqual([false, ""]);
    logar();
    expect((await conta(id)).boletoStatus).toBe("EMITIDO");
  });

  it("o simulado nunca liga na produção da Vercel: lá a rota de pagar some e as chamadas iriam ao Itaú de verdade", async () => {
    const { itauSimulado } = await import("@/lib/bancos/itau-simulado");
    process.env.VERCEL_ENV = "production";
    try {
      expect(itauSimulado()).toBe(false);
      expect((await chamar("integracoes/bancos/itau/simulado", "POST", {}, { contaId: "x" })).status).toBe(404);
      expect((await chamar("integracoes/bancos/[banco]", "GET", { banco: "itau" })).json.simulado).toBeNull();
    } finally { delete process.env.VERCEL_ENV; }
    expect(itauSimulado()).toBe(true);
  });

  it("nada saiu da máquina e nenhum segredo, certificado, chave ou token foi para o log", async () => {
    expect(saida.https).toEqual([]);
    const { descriptografar } = await import("@/lib/crypto");
    const i = await integ();
    const log = erros.join("\n");
    for (const s of [descriptografar(i.clientSecret)!, "BEGIN PRIVATE KEY", "BEGIN CERTIFICATE", "TOKEN-TEMPORARIO"]) expect(log).not.toContain(s);
  });
});
