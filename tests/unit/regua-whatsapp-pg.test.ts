/**
 * Cobrança C3, PostgreSQL real, rotina e rotas reais (a Meta e o Resend são de mentira): a régua de cobrança por WhatsApp.
 *  - sai o modelo da etapa (até o vencimento / atraso), com as variáveis na ordem da régua, pelo número da empresa;
 *  - só para quem escolheu o WhatsApp: o WhatsApp de cobrança do cliente ou os contatos com o Financeiro por WhatsApp
 *    (ou ambos); o celular do cadastro sozinho não recebe; contato inativo ou só por e-mail também não;
 *  - cada etapa uma vez por canal (o e-mail não segura o WhatsApp nem o contrário); histórico da parcela e conversa
 *    registrada (nasce encerrada, como mensagem do sistema);
 *  - etapa sem modelo não sai; modelo inativo ou de outra empresa não salva; sem o módulo ou sem número não liga;
 *  - a falha da Meta fica como erro e tenta de novo; multiempresa em tudo; a tela geral não mexe no WhatsApp da régua.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/regua-whatsapp-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, permissoesVazias } from "@/lib/permissoes";
import { hojeDiaCivil } from "@/lib/fuso";
import { criptografar } from "@/lib/crypto";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_regua_wa_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const DIA_MS = 86_400_000;
const venc = (atraso: number) => hojeDiaCivil(new Date(), -atraso);
const T1 = "EAAtokenficticio1111111111111111", P1 = "100000000000001", W1 = "200000000000001";

const sessao = vi.hoisted(() => ({ atual: null as any }));
// O dia da semana e a hora do teste não mudam o que sai
vi.mock("@/lib/financeiro/dia-util-cobranca", async (real) => ({
  ...(await real<typeof import("@/lib/financeiro/dia-util-cobranca")>()), ehDiaUtilDaCobranca: () => true, diaUtilAnterior: (d: string) => d, diaUtilSeguinte: (d: string) => d,
  ultimoDiaSemJuros: (v: string) => v, passouDoPrazo: (v: string, hoje: string) => hoje > v, textoSemJuros: () => null,
}));
vi.mock("@/lib/mensagens/horario", async (real) => ({ ...(await real<typeof import("@/lib/mensagens/horario")>()), diaDaSemanaBR: () => 3, diaDeMensagem: () => true, horarioDeMensagem: () => true }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("resend", () => ({ Resend: class { emails = { send: async () => ({ data: { id: "x" } }) }; } }));
const logar = (o: { empresaId?: string; perfil?: "tudo" | "receber" } = {}) => {
  const { empresaId = "e1", perfil = "tudo" } = o;
  const permissoes = perfil === "tudo" ? permissoesTotais() : permissoesVazias();
  if (perfil === "receber") { permissoes.financeiro.visualizar = true; permissoes.financeiro.contasReceber = true; }
  sessao.atual = { user: { id: empresaId === "e1" ? "u1" : "u2", name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({}) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

/* ───────── a Meta simulada: só o envio de modelo ───────── */
const meta = vi.hoisted(() => ({ envios: [] as { para: string; nome: string; idioma: string; variaveis: string[] }[], falhar: false, semResposta: false, seq: 0 }));
async function fetchFalso(entrada: string | URL | Request, init?: RequestInit) {
  const url = new URL(String(entrada));
  const resp = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
  if (url.host !== "graph.facebook.com") return resp(404, {});
  if (new Headers(init?.headers).get("authorization") !== `Bearer ${T1}`) return resp(401, { error: { message: "Invalid OAuth access token", code: 190 } });
  const corpo = JSON.parse(String(init?.body ?? "{}"));
  if (init?.method === "POST" && url.pathname.endsWith(`/${P1}/messages`) && corpo.type === "template") {
    if (meta.falhar) return resp(400, { error: { message: "Template name does not exist in the translation", code: 132001 } });
    meta.envios.push({
      para: corpo.to, nome: corpo.template.name, idioma: corpo.template.language.code,
      variaveis: (corpo.template.components?.[0]?.parameters ?? []).map((p: any) => p.text),
    });
    if (meta.semResposta) throw new TypeError("fetch failed");
    return resp(200, { messages: [{ id: `wamid.teste${++meta.seq}` }] });
  }
  return resp(400, { error: { message: "inesperado" } });
}

vi.setConfig({ testTimeout: 120_000 });

describe.skipIf(!URL_PG)("Cobrança C3: régua de cobrança por WhatsApp (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/financeiro/regua-cobranca-server");
  const lembretes = async (conta: string, canal = "WHATSAPP") => (await prisma.cobrancaLembrete.findMany({ where: { contaReceberId: conta, canal }, orderBy: { etapa: "asc" } }))
    .map((l: any) => `${l.etapa} ${l.status}`);
  const eventos = (conta: string) => prisma.contaReceberEvento.findMany({ where: { contaReceberId: conta, tipo: "COBRANCA_ENVIADA" }, orderBy: { criadoEm: "asc" } });
  const modelo: Record<string, string> = {};

  beforeAll(async () => {
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    srv = await import("@/lib/financeiro/regua-cobranca-server");
    const modulos = await import("@/lib/modulos/servidor");
    vi.stubGlobal("fetch", vi.fn(fetchFalso));
    vi.spyOn(console, "error").mockImplementation(() => {});

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
      { id: "e3", nome: "Sem módulo", cnpj: "11222333000144", email: "s@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" },
      { id: "u2", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x" },
    ] });
    for (const e of ["e1", "e2"]) await modulos.definirModulo(e, "whatsapp", true, null);
    modulos.esquecerModulos();
    const conta1 = await prisma.whatsappConta.create({ data: { empresaId: "e1", phoneNumberId: P1, wabaId: W1, tokenCifrado: criptografar(T1), chaveWebhook: "a".repeat(32) } });
    const conta2 = await prisma.whatsappConta.create({ data: { empresaId: "e2", phoneNumberId: "100000000000002", wabaId: "200000000000002", tokenCifrado: criptografar("EAAoutro"), chaveWebhook: "b".repeat(32) } });
    const m = async (id: string, empresaId: string, contaId: string, nome: string, corpo: string, ativo = true) =>
      (modelo[id] = (await prisma.whatsappModelo.create({ data: { empresaId, contaId, nome, idioma: "pt_BR", corpo, ativo } })).id);
    await m("antes", "e1", conta1.id, "lembrete_vencimento", "Olá, {{1}}. A parcela de {{2}} vence em {{3}} ({{4}}).");
    await m("atraso", "e1", conta1.id, "cobranca_atraso", "{{1}}, a parcela de {{2}} venceu em {{3}}.");
    await m("cinco", "e1", conta1.id, "muitas_variaveis", "{{1}} {{2}} {{3}} {{4}} {{5}}");
    await m("inativo", "e1", conta1.id, "modelo_antigo", "Antigo {{1}}", false);
    await m("outra", "e2", conta2.id, "da_outra", "Outra {{1}}");

    await prisma.configuracao.createMany({ data: [
      { empresaId: "e1", reguaCobrancaAtiva: true, reguaWhatsappAtivo: true, reguaWhatsappModeloAntesId: modelo.antes, reguaWhatsappModeloAtrasoId: modelo.atraso },
      { empresaId: "e2", reguaCobrancaAtiva: true, reguaWhatsappAtivo: false, reguaWhatsappModeloAntesId: modelo.outra },
      { empresaId: "e3", reguaCobrancaAtiva: true, reguaWhatsappAtivo: true },
    ] });
    await prisma.cliente.createMany({ data: [
      // WhatsApp de cobrança dedicado (com DDD, sem o 55)
      { id: "kDed", empresaId: "e1", nome: "Condomínio Alfa", nomeFantasia: "Alfa", cpfCnpj: "11111111000111", whatsappFaturamento: "(62) 99999-0001", celular: "62988880000" },
      // Sem dedicado: contatos da aba Comunicação
      { id: "kCom", empresaId: "e1", nome: "Hotel Beta", cpfCnpj: "22222222000122" },
      // Só o celular do cadastro: não recebe
      { id: "kCel", empresaId: "e1", nome: "Só celular", cpfCnpj: "33333333000133", celular: "62977770000" },
      { id: "kFora", empresaId: "e1", nome: "Fora da régua", cpfCnpj: "44444444000144", whatsappFaturamento: "62966660000", reguaCobrancaAtiva: false },
      { id: "k2", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "99999999000199", whatsappFaturamento: "62955550000" },
      { id: "k3", empresaId: "e3", nome: "Cliente da sem módulo", cpfCnpj: "88888888000188", whatsappFaturamento: "62944440000" },
    ] });
    await prisma.contatoCliente.createMany({ data: [
      { id: "ctWa", empresaId: "e1", clienteId: "kCom", nome: "Financeiro", whatsapp: "62 99999-0002", ativo: true },
      { id: "ctAmbos", empresaId: "e1", clienteId: "kCom", nome: "Gerente", whatsapp: "+55 62 99999-0003", email: "g@beta.com", ativo: true, principal: true },
      { id: "ctEmail", empresaId: "e1", clienteId: "kCom", nome: "Contador", whatsapp: "62999990004", email: "c@beta.com", ativo: true },
      { id: "ctInativo", empresaId: "e1", clienteId: "kCom", nome: "Saiu", whatsapp: "62999990005", ativo: false },
      { id: "ctOrdens", empresaId: "e1", clienteId: "kCom", nome: "Zelador", whatsapp: "62999990006", ativo: true },
    ] });
    await prisma.comunicacaoPreferencia.createMany({ data: [
      { empresaId: "e1", clienteId: "kCom", contatoId: "ctWa", tipo: "FINANCEIRO", canal: "WHATSAPP" },
      { empresaId: "e1", clienteId: "kCom", contatoId: "ctAmbos", tipo: "FINANCEIRO", canal: "AMBOS" },
      { empresaId: "e1", clienteId: "kCom", contatoId: "ctEmail", tipo: "FINANCEIRO", canal: "EMAIL" },
      { empresaId: "e1", clienteId: "kCom", contatoId: "ctInativo", tipo: "FINANCEIRO", canal: "WHATSAPP" },
      { empresaId: "e1", clienteId: "kCom", contatoId: "ctOrdens", tipo: "ORDENS", canal: "WHATSAPP" },
    ] });
    const cr = (id: string, clienteId: string, atraso: number, x: Record<string, unknown> = {}) => ({
      id, empresaId: "e1", clienteId, numero: `R-${id}`, descricao: `Manutenção ${id}`, valor: 250,
      status: atraso > 0 ? "ATRASADO" : "A_RECEBER", dataVencimento: venc(atraso), ...x,
    });
    await prisma.contaReceber.createMany({ data: [
      cr("crA", "kDed", -3), cr("crB", "kDed", 3), cr("crC", "kCom", 0, { valorRecebido: 50 }), cr("crD", "kCel", 0), cr("crF", "kFora", 0),
      cr("crR", "kDed", 0, { status: "RECEBIDO", valorRecebido: 250 }),
      { ...cr("cr2", "k2", 0), empresaId: "e2" }, { ...cr("cr3", "k3", 0), empresaId: "e3" },
    ] });
  }, 240_000);

  beforeEach(() => { meta.envios.length = 0; meta.falhar = false; logar(); });

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("a prévia mostra o e-mail e o WhatsApp de cada parcela: para quem vai, ou por que não vai", async () => {
    const itens = (await srv.previaDoDia("e1")).filter((i) => i.canal === "WHATSAPP");
    const por = Object.fromEntries(itens.map((i) => [i.contaId, i]));
    expect(Object.keys(por).sort()).toEqual(["crA", "crB", "crC", "crD"]);
    expect(por.crA).toMatchObject({ etapa: -3, para: ["+55 62 99999-0001"], motivo: null });
    // Sem dedicado: os contatos com o Financeiro por WhatsApp ou ambos (o principal primeiro); nada do contato só por e-mail, do inativo nem do de OS
    expect(por.crC.para).toEqual(["+55 62 99999-0003", "+55 62 99999-0002"]);
    expect(por.crD).toMatchObject({ para: [], motivo: "Sem WhatsApp de cobrança nem contato com o Financeiro por WhatsApp" });
    // O e-mail continua na prévia, à parte
    expect((await srv.previaDoDia("e1")).filter((i) => i.canal === "EMAIL").map((i) => i.contaId).sort()).toEqual(["crA", "crB", "crC", "crD"]);
  });

  it("a rotina manda o modelo da etapa, com as variáveis na ordem da régua, e registra tudo", async () => {
    const r = await srv.processarReguaCobranca();
    expect(r.whatsapp).toEqual({ empresas: 1, enviados: 3, semDestinatario: 1, falhas: 0 });
    expect(r.empresas).toBe(0); // sem e-mail transacional configurado: o WhatsApp sai assim mesmo
    const para = (n: string) => meta.envios.filter((e) => e.para === n);
    expect(para("5562999990001").map((e) => e.nome).sort()).toEqual(["cobranca_atraso", "lembrete_vencimento"]);
    const antes = para("5562999990001").find((e) => e.nome === "lembrete_vencimento")!;
    expect(antes.idioma).toBe("pt_BR");
    expect(antes.variaveis).toEqual(["Alfa", expect.stringMatching(/^R\$\s?250,00$/), expect.stringMatching(/^\d{2}\/\d{2}\/\d{4}$/), "Manutenção crA"]);
    // O modelo do atraso tem 3 variáveis: vão só as 3 primeiras
    expect(para("5562999990001").find((e) => e.nome === "cobranca_atraso")!.variaveis).toHaveLength(3);
    // Os dois contatos do Hotel Beta, com o saldo (250 - 50)
    expect(meta.envios.filter((e) => e.variaveis[0] === "Hotel Beta").map((e) => e.para).sort()).toEqual(["5562999990002", "5562999990003"]);
    expect(meta.envios.find((e) => e.variaveis[0] === "Hotel Beta")!.variaveis[1]).toMatch(/200,00/);
    // Ninguém mais: nem o celular do cadastro, nem quem está fora da régua, nem a parcela paga, nem as outras empresas
    expect(meta.envios).toHaveLength(4);
    expect(await lembretes("crA")).toEqual(["-3 ENVIADO"]);
    expect(await lembretes("crB")).toEqual(["3 ENVIADO"]);
    expect(await lembretes("crD")).toEqual(["0 SEM_DESTINATARIO"]);
    for (const id of ["crF", "crR", "cr2", "cr3"]) expect(await lembretes(id), id).toEqual([]);
    // O histórico da parcela: uma linha por canal
    const ev = (await eventos("crC")).map((e: any) => e.detalhe);
    expect(ev).toEqual(["Lembrete automático D0 (no dia do vencimento) por WhatsApp para +55 62 99999-0003, +55 62 99999-0002"]);
    expect(await lembretes("crC", "EMAIL")).toEqual([]);
    // A conversa do número fica registrada (encerrada, com o cliente), com a mensagem do sistema e o texto que saiu
    const cv = await prisma.whatsappConversa.findFirst({ where: { empresaId: "e1", telefone: "5562999990001" }, include: { mensagens: true } });
    expect(cv).toMatchObject({ situacao: "ENCERRADA", clienteId: "kDed" });
    expect(cv.mensagens.every((x: any) => x.autorId === null && x.status === "ENVIADA" && x.direcao === "SAIDA")).toBe(true);
    expect(cv.mensagens.map((x: any) => x.texto).find((t: string) => t.startsWith("Olá"))).toMatch(/^Olá, Alfa\. A parcela de R\$\s?250,00 vence em \d{2}\/\d{2}\/\d{4} \(Manutenção crA\)\.$/);
  });

  it("rodar de novo no mesmo dia não repete", async () => {
    const r = await srv.processarReguaCobranca();
    expect(r.whatsapp.enviados).toBe(0);
    expect(meta.envios).toHaveLength(0);
    expect(await eventos("crA")).toHaveLength(1);
  });

  it("etapa sem modelo não sai por WhatsApp (a prévia diz por quê)", async () => {
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { reguaWhatsappModeloAtrasoId: null } });
    await prisma.contaReceber.create({ data: { id: "crN", empresaId: "e1", clienteId: "kDed", numero: "R-N", descricao: "Nova", valor: 90, status: "ATRASADO", dataVencimento: venc(3) } });
    const item = (await srv.previaDoDia("e1")).find((i) => i.contaId === "crN" && i.canal === "WHATSAPP");
    expect(item?.motivo).toBe("Sem modelo para o atraso: as etapas D+x não saem por WhatsApp.");
    await srv.processarReguaCobranca();
    expect(meta.envios).toHaveLength(0);
    expect(await lembretes("crN")).toEqual([]);
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { reguaWhatsappModeloAtrasoId: modelo.atraso } });
  });

  it("a falha da Meta fica como erro, sem histórico, e tenta de novo no dia seguinte", async () => {
    meta.falhar = true;
    const r = await srv.processarReguaCobranca();
    expect(r.whatsapp.falhas).toBe(1);
    expect(await lembretes("crN")).toEqual(["3 ERRO"]);
    expect((await eventos("crN")).filter((e: any) => e.detalhe.includes("WhatsApp"))).toHaveLength(0);
    expect((await prisma.cobrancaLembrete.findFirst({ where: { contaReceberId: "crN", canal: "WHATSAPP", etapa: 3 } })).erro).toMatch(/O modelo não foi aceito pela Meta/);
    meta.falhar = false;
    await srv.processarReguaCobranca({ agora: new Date(Date.now() + DIA_MS) });
    expect(await lembretes("crN")).toEqual(["3 ENVIADO"]);
  });

  it("a Meta não respondeu (pode ter saído): conta como enviado, sem confirmação, e não sai de novo", async () => {
    await prisma.contaReceber.create({ data: { id: "crSR", empresaId: "e1", clienteId: "kDed", numero: "R-SR", descricao: "Sem resposta", valor: 90, status: "ATRASADO", dataVencimento: venc(3) } });
    const antes = meta.envios.length;
    meta.semResposta = true;
    await srv.processarReguaCobranca();
    meta.semResposta = false;
    await srv.processarReguaCobranca({ agora: new Date(Date.now() + DIA_MS) });
    expect(meta.envios.slice(antes).filter((e) => e.variaveis.join().includes("R$") && e.para === "5562999990001")).toHaveLength(1);
    expect(await lembretes("crSR")).toEqual(["3 ENVIADO"]);
    expect((await eventos("crSR")).at(-1).detalhe).toMatch(/Entrega não confirmada$/);
  });

  it("WhatsApp da régua desligado: só o e-mail; empresa sem o módulo: nada por WhatsApp", async () => {
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { reguaWhatsappAtivo: false } });
    await prisma.contaReceber.create({ data: { id: "crM", empresaId: "e1", clienteId: "kDed", numero: "R-M", descricao: "Mais", valor: 70, status: "A_RECEBER", dataVencimento: venc(-3) } });
    expect((await srv.previaDoDia("e1")).some((i) => i.canal === "WHATSAPP")).toBe(false);
    const r = await srv.processarReguaCobranca();
    expect(r.whatsapp.empresas).toBe(0);
    expect(meta.envios).toHaveLength(0);
    expect(await lembretes("crM")).toEqual([]);
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { reguaWhatsappAtivo: true } });
    // e3 tem o WhatsApp da régua ligado, mas não tem o módulo (nem número): a prévia diz por quê
    expect((await srv.previaDoDia("e3")).find((i) => i.canal === "WHATSAPP")?.motivo).toBe("O Atendimento pelo WhatsApp não está contratado nesta empresa: a régua manda só por e-mail.");
  });

  it("cada canal liga sozinho: com o e-mail da régua desligado, o WhatsApp sai assim mesmo e a prévia diz que o e-mail não sai", async () => {
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { reguaCobrancaAtiva: false } });
    await prisma.contaReceber.create({ data: { id: "crW", empresaId: "e1", clienteId: "kDed", numero: "R-W", descricao: "Só WhatsApp", valor: 80, status: "A_RECEBER", dataVencimento: venc(-3) } });
    const previa = (await srv.previaDoDia("e1")).filter((i) => i.contaId === "crW");
    expect(previa.map((i) => [i.canal, i.motivo])).toEqual([["EMAIL", "O e-mail da régua está desligado"], ["WHATSAPP", null]]);
    const r = await srv.processarReguaCobranca();
    expect(r.whatsapp.enviados).toBeGreaterThanOrEqual(1);
    expect(await lembretes("crW")).toEqual(["-3 ENVIADO"]);
    expect(await lembretes("crW", "EMAIL")).toEqual([]);
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { reguaCobrancaAtiva: true } });
  });

  it("rotas: lê a situação do WhatsApp; salva só modelo ativo do número da empresa, com até 4 variáveis", async () => {
    logar({ perfil: "receber" });
    const lido = await chamar("configuracoes/regua-cobranca", "GET");
    expect(lido.status).toBe(200);
    expect(lido.json.whatsapp).toEqual({ ativo: true, modeloAntesId: modelo.antes, modeloAtrasoId: modelo.atraso });
    expect(lido.json.situacaoWhatsapp).toMatchObject({ modulo: true, conectado: true });
    expect(lido.json.situacaoWhatsapp.modelos.map((x: any) => x.nome)).toEqual(["cobranca_atraso", "lembrete_vencimento", "muitas_variaveis"]); // só os ativos, só da empresa
    const base = { ativa: true, dias: [-3, 0, 3, 7], maxEnvios: 4 };
    expect((await chamar("configuracoes/regua-cobranca", "PUT", { ...base, whatsapp: { ativo: false, modeloAntesId: null, modeloAtrasoId: null } })).status).toBe(403);
    logar();
    const put = (whatsapp: unknown) => chamar("configuracoes/regua-cobranca", "PUT", { ...base, whatsapp });
    expect((await put({ ativo: true, modeloAntesId: null, modeloAtrasoId: null })).json.erro).toBe("Escolha ao menos um modelo para ligar o WhatsApp na régua.");
    expect((await put({ ativo: true, modeloAntesId: modelo.inativo, modeloAtrasoId: null })).status).toBe(400);
    expect((await put({ ativo: true, modeloAntesId: modelo.outra, modeloAtrasoId: null })).status).toBe(400);
    expect((await put({ ativo: true, modeloAntesId: modelo.cinco, modeloAtrasoId: null })).json.erro).toMatch(/até 4 variáveis/);
    const ok = await put({ ativo: true, modeloAntesId: modelo.antes, modeloAtrasoId: "" });
    expect(ok.status).toBe(200);
    expect(ok.json.whatsapp).toEqual({ ativo: true, modeloAntesId: modelo.antes, modeloAtrasoId: null });
    // Sem o campo whatsapp (quem só mexe no e-mail), o WhatsApp da régua fica como está
    expect((await chamar("configuracoes/regua-cobranca", "PUT", base)).json.whatsapp).toEqual({ ativo: true, modeloAntesId: modelo.antes, modeloAtrasoId: null });
    // A empresa sem o módulo não liga
    logar({ empresaId: "e2" });
    await prisma.empresaModulo.updateMany({ where: { empresaId: "e2", modulo: "whatsapp" }, data: { ativo: false } });
    (await import("@/lib/modulos/servidor")).esquecerModulos();
    expect((await chamar("configuracoes/regua-cobranca", "PUT", { ...base, whatsapp: { ativo: true, modeloAntesId: modelo.outra, modeloAtrasoId: null } })).status).toBe(400);
    expect((await prisma.configuracao.findUnique({ where: { empresaId: "e2" } })).reguaWhatsappAtivo).toBe(false);
    // VF-32: sem o módulo, o modelo guardado não existe mais para a régua; desligado, salvar os dias do e-mail não trava:
    // o modelo sumido vira "Não mandar" (antes: 400 "O modelo escolhido não existe mais", sem como trocar na tela)
    await prisma.configuracao.update({ where: { empresaId: "e2" }, data: { reguaWhatsappModeloAntesId: modelo.outra } });
    const desligado = await chamar("configuracoes/regua-cobranca", "PUT", { ...base, maxEnvios: 3, whatsapp: { ativo: false, modeloAntesId: modelo.outra, modeloAtrasoId: null } });
    expect(desligado.status).toBe(200);
    expect(desligado.json).toMatchObject({ maxEnvios: 3, whatsapp: { ativo: false, modeloAntesId: null, modeloAtrasoId: null } });
  });

  it("a tela geral de Configurações (que manda tudo de volta) não mexe no WhatsApp da régua", async () => {
    logar();
    const geral = await chamar("configuracoes", "GET");
    const volta = await chamar("configuracoes", "PUT", { ...geral.json, reguaWhatsappAtivo: false, reguaWhatsappModeloAntesId: null, reguaWhatsappModeloAtrasoId: modelo.cinco });
    expect(volta.status).toBe(200);
    expect(await prisma.configuracao.findUnique({ where: { empresaId: "e1" }, select: { reguaWhatsappAtivo: true, reguaWhatsappModeloAntesId: true, reguaWhatsappModeloAtrasoId: true } }))
      .toEqual({ reguaWhatsappAtivo: true, reguaWhatsappModeloAntesId: modelo.antes, reguaWhatsappModeloAtrasoId: null });
  });

  it("quem parou de receber em todos os e-mails de cobrança: nem WhatsApp antes do vencimento, nem 'em atraso' no dia seguinte; a cobrança em atraso segue", async () => {
    await prisma.cliente.createMany({ data: [
      { id: "kParou", empresaId: "e1", nome: "Parou", cpfCnpj: "55555555000155", emailsFaturamento: ["Fin@Parou.com"], emailsCopia: ["dono@parou.com"], whatsappFaturamento: "62999990011" },
      { id: "kMetade", empresaId: "e1", nome: "Metade", cpfCnpj: "66666666000166", emailsFaturamento: ["fin@metade.com", "outro@metade.com"], whatsappFaturamento: "62999990012" },
    ] });
    await prisma.avisoParado.createMany({ data: ["fin@parou.com", "dono@parou.com", "fin@metade.com"].map((email) => ({ empresaId: "e1", email, grupo: "VENCIMENTO" })) });
    const cr = (id: string, clienteId: string, atraso: number) => ({ id, empresaId: "e1", clienteId, numero: `R-${id}`, descricao: id, valor: 90, status: atraso > 0 ? "ATRASADO" : "A_RECEBER", dataVencimento: venc(atraso) });
    await prisma.contaReceber.createMany({ data: [cr("pAntes", "kParou", -3), cr("pOntem", "kParou", 1), cr("pAtraso", "kParou", 3), cr("mAntes", "kMetade", -3)] });

    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { reguaWhatsappAtivo: true, reguaWhatsappModeloAntesId: modelo.antes, reguaWhatsappModeloAtrasoId: modelo.atraso } });
    const previa = async () => Object.fromEntries((await srv.previaDoDia("e1")).filter((i) => i.canal === "WHATSAPP").map((i) => [i.contaId, i.motivo]));
    const parou = "O cliente parou de receber os lembretes de vencimento.";
    expect(await previa()).toMatchObject({ pAntes: parou, pOntem: parou, pAtraso: null, mAntes: null });
    await srv.processarReguaCobranca({ empresaId: "e1" });
    expect(meta.envios.filter((e) => e.para === "5562999990011").map((e) => e.nome)).toEqual(["cobranca_atraso"]);
    expect(meta.envios.filter((e) => e.para === "5562999990012").map((e) => e.nome)).toEqual(["lembrete_vencimento"]);
    expect([await lembretes("pAntes"), await lembretes("pOntem"), await lembretes("pAtraso")]).toEqual([["-3 SEM_DESTINATARIO"], ["0 SEM_DESTINATARIO"], ["3 ENVIADO"]]);
    expect(await prisma.cobrancaLembrete.findFirst({ where: { contaReceberId: "pAntes" }, select: { erro: true, para: true } })).toEqual({ erro: parou, para: null });

    // Voltar a receber num dos e-mails: o lembrete volta
    await prisma.avisoParado.delete({ where: { empresaId_email_grupo: { empresaId: "e1", email: "dono@parou.com", grupo: "VENCIMENTO" } } });
    meta.envios.length = 0;
    await srv.processarReguaCobranca({ empresaId: "e1" });
    expect(meta.envios.filter((e) => e.para === "5562999990011").map((e) => e.nome)).toContain("lembrete_vencimento");
  });
});
