/**
 * Cadastro público da empresa (/teste-gratis), em PostgreSQL real e com a cobrança em simulação:
 *  - desligado sem CADASTRO_PUBLICO=ligado e também em produção sem a chave do Asaas (as rotas dão 404);
 *  - o pedido só guarda e manda o link: nenhuma empresa nasce antes de confirmar o e-mail;
 *  - robô (campo escondido, envio rápido demais) recebe a resposta de sempre e nada é gravado;
 *  - CNPJ de empresa que já usa o Frivo é recusado (no pedido, na consulta e na confirmação); CNPJ baixado também;
 *  - limite por IP, por e-mail e por CNPJ, e o teto do dia;
 *  - o e-mail que já é login não muda a resposta: chega a ele o aviso de que já tem acesso;
 *  - confirmar cria empresa, 1º administrador (com a senha escolhida, sem troca obrigatória) e o teste grátis do plano;
 *    o link é de uso único (dois cliques ao mesmo tempo: uma empresa só) e vence em 24 h;
 *  - o cupom do link entra no teste; cupom que não vale não impede o teste.
 * Pula sem PG_TESTE_URL.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";

const URL_PG = process.env.PG_TESTE_URL;
// A Receita não é consultada no teste: fora do ar por padrão; o caso do endereço responde por ela
const receitaNaConfirmacao = vi.hoisted(() => vi.fn(async (_c: string): Promise<any> => ({ ok: false, status: 502, erro: "Fora do ar." })));
vi.mock("@/lib/cnpj/consulta", async (o) => ({ ...(await o() as object), consultarCnpj: receitaNaConfirmacao }));
const SCHEMA = `teste_cadastro_publico_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

describe.skipIf(!URL_PG)("cadastro público da empresa (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/cadastro-publico/servidor");
  let regras: typeof import("@/lib/cadastro-publico/regras");
  let rotaPedido: typeof import("@/app/api/publico/cadastro/route");
  let rotaConfirmar: typeof import("@/app/api/publico/cadastro/confirmar/route");
  let rotaCnpj: typeof import("@/app/api/publico/cadastro/cnpj/[cnpj]/route");
  let bcrypt: typeof import("bcryptjs");

  const enviados: { para: string; assunto: string; html: string }[] = [];
  const enviar = vi.fn(async (_e: string, para: string, assunto: string, html: string) => { enviados.push({ para, assunto, html }); return { ok: true }; });
  const AGORA = new Date("2027-03-01T13:00:00Z");
  const depois = (ms: number) => new Date(AGORA.getTime() + ms);
  let ipSeq = 0;
  const ip = () => `10.0.0.${++ipSeq}`;
  const carimbo = () => srv.carimboDoFormulario(depois(-60_000));
  const pedido = (extra: Record<string, unknown> = {}) => ({
    cnpj: "11.222.333/0001-81", razaoSocial: "Clima Bom Refrigeração Ltda (fictícia)", nomeFantasia: "Clima Bom", emailEmpresa: "contato@climabom.exemplo",
    telefone: "(62) 3333-4444", nome: "Renata Souza", email: "renata@climabom.exemplo", planoId: "pC", cupom: null, aceite: true, site: "", carimbo: carimbo(), ...extra,
  });
  const tokenDoEmail = () => {
    const m = enviados.at(-1)!.html.match(/token=([A-Za-z0-9_-]+)/);
    return m ? decodeURIComponent(m[1]) : "";
  };
  const contar = async () => ({ empresas: await prisma.empresa.count(), pedidos: await prisma.cadastroPublico.count() });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.AUTH_SECRET = "segredo-de-teste-do-cadastro-publico";
    delete process.env.ASAAS_API_KEY;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    srv = await import("@/lib/cadastro-publico/servidor");
    regras = await import("@/lib/cadastro-publico/regras");
    rotaPedido = await import("@/app/api/publico/cadastro/route");
    rotaConfirmar = await import("@/app/api/publico/cadastro/confirmar/route");
    rotaCnpj = await import("@/app/api/publico/cadastro/cnpj/[cnpj]/route");
    bcrypt = (await import("bcryptjs")).default as any;

    await prisma.empresa.create({ data: { id: "eFrivo", nome: "Casa Frivo (fictícia)", cnpj: "44.555.666/0001-77", email: "a@frivo.exemplo" } });
    await prisma.usuario.create({ data: { id: "uDono", empresaId: "eFrivo", nome: "Dono", email: "dono@frivo.exemplo", senha: "x", role: "SUPER_ADMIN" } });
    await prisma.empresa.create({ data: { id: "eVelha", nome: "Já Usa Ltda (fictícia)", cnpj: "90.000.021/0001-08", email: "a@jausa.exemplo" } });
    await prisma.usuario.create({ data: { id: "uVelha", empresaId: "eVelha", nome: "Sônia", email: "sonia@jausa.exemplo", senha: "x", role: "ADMIN" } });
    await prisma.planoFrivo.createMany({ data: [
      { id: "pE", ordem: 1, nome: "Essencial", valorCentavos: 39700, diasTeste: 0 },
      { id: "pC", ordem: 2, nome: "Completo", valorCentavos: 69700, diasTeste: 30, frivoIa: true, licitacoes: true },
    ] });
    await prisma.cupomFrivo.create({ data: { id: "k1", codigo: "FUNDADOR", diasTeste: 60, tipoDesconto: "PRECO_GARANTIDO", meses: 12, limiteUsos: 10 } });
  }, 180_000);

  beforeEach(() => { process.env.CADASTRO_PUBLICO = "ligado"; enviados.length = 0; enviar.mockClear(); });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.useRealTimers(); });
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("desligado: sem a chave do cadastro, e em produção sem a chave do Asaas, as rotas dão 404", async () => {
    const post = () => rotaPedido.POST(new NextRequest("http://x/api/publico/cadastro", { method: "POST", body: JSON.stringify(pedido()) }));
    delete process.env.CADASTRO_PUBLICO;
    expect(srv.cadastroPublicoLigado()).toBe(false);
    expect((await post()).status).toBe(404);
    expect((await rotaConfirmar.GET(new NextRequest("http://x/api/publico/cadastro/confirmar?token=x"))).status).toBe(404);
    expect((await rotaCnpj.GET(new NextRequest("http://x/api/publico/cadastro/cnpj/11222333000181"), { params: Promise.resolve({ cnpj: "11222333000181" }) })).status).toBe(404);
    process.env.CADASTRO_PUBLICO = "ligado";
    vi.stubEnv("NODE_ENV", "production");
    expect(srv.cadastroPublicoLigado()).toBe(false); // sem a cobrança ligada a empresa nasceria com uso livre
    expect((await post()).status).toBe(404);
    expect(await contar()).toEqual({ empresas: 2, pedidos: 0 });
  });

  it("os planos da página: só os que têm teste grátis e valor", async () => {
    expect((await srv.planosDoCadastro()).map((p) => p.nome)).toEqual(["Completo"]);
  });

  it("robô: campo escondido ou envio rápido demais recebem a resposta de sempre e nada é gravado; carimbo falso é recusado", async () => {
    expect(await srv.pedirCadastro(pedido({ site: "http://spam.exemplo" }), ip(), AGORA, enviar)).toEqual({ ok: true, email: "renata@climabom.exemplo" });
    expect(await srv.pedirCadastro(pedido({ carimbo: srv.carimboDoFormulario(depois(-1_000)) }), ip(), AGORA, enviar)).toMatchObject({ ok: true });
    expect(await srv.pedirCadastro(pedido({ carimbo: "1700000000000.falso" }), ip(), AGORA, enviar)).toMatchObject({ ok: false, status: 400, erro: regras.MSG_FORMULARIO_VENCIDO });
    expect(await srv.pedirCadastro(pedido({ carimbo: srv.carimboDoFormulario(depois(-7 * 60 * 60_000)) }), ip(), AGORA, enviar)).toMatchObject({ ok: false, erro: regras.MSG_FORMULARIO_VENCIDO });
    expect(enviar).not.toHaveBeenCalled();
    expect(await contar()).toEqual({ empresas: 2, pedidos: 0 });
  });

  it("campos: todos os erros de uma vez; plano sem teste grátis é recusado; sem aceite dos termos, não segue", async () => {
    const r = await srv.pedirCadastro({ ...pedido(), cnpj: "11.111.111/1111-11", emailEmpresa: "x", nome: "", aceite: false }, ip(), AGORA, enviar);
    expect(r).toMatchObject({ ok: false, status: 400 });
    expect(Object.keys((r as any).erros).sort()).toEqual(["aceite", "cnpj", "emailEmpresa", "nome"]);
    expect(await srv.pedirCadastro(pedido({ planoId: "pE" }), ip(), AGORA, enviar)).toMatchObject({ ok: false, erros: { planoId: expect.any(String) } });
    expect(await contar()).toEqual({ empresas: 2, pedidos: 0 });
  });

  it("CNPJ de empresa que já usa o Frivo: recusado no pedido e na consulta, com ou sem máscara; CNPJ baixado na Receita também", async () => {
    expect(await srv.pedirCadastro(pedido({ cnpj: "90000021000108" }), ip(), AGORA, enviar)).toMatchObject({ ok: false, status: 409, erro: regras.MSG_CNPJ_JA_CADASTRADO });
    const dados = (situacao: string, extra: Record<string, string> = {}) => ({ ok: true as const, dados: {
      nome: "X", nomeFantasia: "", email: "", telefone: "", endereco: "", numero: "", complemento: "", bairro: "", cidade: "", estado: "", cep: "", optanteSimples: null, situacao, cnae: "4322302", dataAbertura: "2015-03-10", ...extra,
    } });
    const receita = vi.fn(async () => dados("BAIXADA"));
    expect(await srv.consultarCnpjDoCadastro("90.000.021/0001-08", ip(), receita)).toMatchObject({ ok: false, status: 409, erro: regras.MSG_CNPJ_JA_CADASTRADO });
    expect(receita).not.toHaveBeenCalled(); // nem vai à Receita
    expect(await srv.consultarCnpjDoCadastro("11222333000181", ip(), receita)).toMatchObject({ ok: false, erro: regras.MSG_CNPJ_NAO_ATIVO });
    receita.mockResolvedValueOnce(dados("ATIVA", { nome: "Clima Bom Ltda", email: "c@cb.exemplo" }));
    expect(await srv.consultarCnpjDoCadastro("11222333000181", ip(), receita)).toMatchObject({ ok: true, dados: { nome: "Clima Bom Ltda", email: "c@cb.exemplo" } });
    expect(await contar()).toEqual({ empresas: 2, pedidos: 0 });
  });

  it("e-mail que já é login: a resposta é a de sempre, nenhum pedido é gravado e chega o aviso de que já tem acesso", async () => {
    expect(await srv.pedirCadastro(pedido({ email: "SONIA@jausa.exemplo", cnpj: "90.000.013/0001-53" }), ip(), AGORA, enviar)).toEqual({ ok: true, email: "sonia@jausa.exemplo" });
    expect(enviados).toHaveLength(1);
    expect(enviados[0]).toMatchObject({ para: "sonia@jausa.exemplo", assunto: "Frivo: este e-mail já tem acesso" });
    expect(enviados[0].html).not.toContain("token=");
    expect(await contar()).toEqual({ empresas: 2, pedidos: 0 });
  });

  it("limite: 3 pedidos por CNPJ e por e-mail na hora, 5 por IP; o teto do dia vale para todos", async () => {
    const mesmoIp = "10.9.9.9";
    for (let i = 0; i < 3; i++) expect((await srv.pedirCadastro(pedido({ cnpj: "90.000.014/0001-06", email: `lim${i}@x.exemplo` }), ip(), AGORA, enviar)).ok).toBe(true);
    expect(await srv.pedirCadastro(pedido({ cnpj: "90.000.014/0001-06", email: "lim9@x.exemplo" }), ip(), AGORA, enviar)).toMatchObject({ ok: false, status: 429 });
    // Um link valendo por vez para o mesmo CNPJ
    expect(await prisma.cadastroPublico.count({ where: { cnpj: "90000014000106", expiraEm: { gt: AGORA } } })).toBe(1);
    for (const cnpj of ["90.000.025/0001-88", "90.000.026/0001-22", "90.000.010/0001-10", "90.000.020/0001-55", "90.000.024/0001-33"]) {
      expect((await srv.pedirCadastro(pedido({ cnpj, email: `ip-${cnpj.replace(/\D/g, "")}@x.exemplo` }), mesmoIp, AGORA, enviar)).ok).toBe(true);
    }
    expect(await srv.pedirCadastro(pedido({ cnpj: "90.000.011/0001-64", email: "ip6@x.exemplo" }), mesmoIp, AGORA, enviar)).toMatchObject({ ok: false, status: 429 });
    // O teto do dia (conta os pedidos gravados nas últimas 24 h, de qualquer IP)
    const faltam = regras.LIMITE_PEDIDOS_DIA - (await prisma.cadastroPublico.count({ where: { criadoEm: { gt: depois(-24 * 60 * 60_000) } } }));
    await prisma.cadastroPublico.createMany({ data: Array.from({ length: faltam }, (_, i) => ({
      cnpj: `9${String(i).padStart(13, "0")}`, razaoSocial: "x", emailEmpresa: "x@x.exemplo", nome: "x", email: `d${i}@x.exemplo`, planoId: "pC",
      tokenHash: `h${i}`, expiraEm: depois(60_000), aceiteTermosEm: AGORA, criadoEm: AGORA,
    })) });
    expect(await srv.pedirCadastro(pedido({ cnpj: "90.000.022/0001-44", email: "teto@x.exemplo" }), ip(), AGORA, enviar)).toMatchObject({ ok: false, status: 429, erro: regras.MSG_LIMITE_DIA });
    expect(await prisma.empresa.count()).toBe(2);
    await prisma.cadastroPublico.deleteMany({});
    await prisma.tentativaAcesso.deleteMany({});
  });

  it("pedido → e-mail com o link → criar a senha: nasce a empresa com o administrador e o teste grátis do plano", async () => {
    const r = await srv.pedirCadastro(pedido(), ip(), AGORA, enviar);
    expect(r).toEqual({ ok: true, email: "renata@climabom.exemplo" });
    expect(enviados).toHaveLength(1);
    expect(enviados[0]).toMatchObject({ para: "renata@climabom.exemplo", assunto: "Frivo: confirme o e-mail para começar o teste grátis" });
    expect(enviados[0].html.replace(/\u00a0/g, " ")).toContain("Teste grátis do plano Completo por 30 dias, sem cartão. Depois, R$ 697,00 por mês, só com a escolha da forma de pagamento.");
    // Com cupom, os dias e o valor mudam: o e-mail cita o cupom e não os números do plano
    const comCupom = srv.emailDeConfirmacao("Renata Souza", "Clima Bom", { nome: "Completo", diasTeste: 30, valorCentavos: 69700 }, "http://x", "FUNDADOR").html;
    expect(comCupom).toContain("Teste grátis do plano Completo, sem cartão, com o cupom FUNDADOR.");
    expect(comCupom).not.toMatch(/30 dias|697/);
    const p = await prisma.cadastroPublico.findFirst({ where: { cnpj: "11222333000181" } });
    expect(p).toMatchObject({ confirmadoEm: null, empresaId: null, planoId: "pC" });
    const token = tokenDoEmail();
    expect(p.tokenHash).not.toBe(token); // no banco, só o hash
    expect(await prisma.empresa.count()).toBe(2); // nada nasce antes de confirmar

    expect(await srv.conferirLink(token, ip(), depois(60_000))).toEqual({ ok: true, nome: "Renata Souza", email: "renata@climabom.exemplo", empresa: "Clima Bom", plano: "Completo", diasTeste: 30 });
    expect(await srv.confirmarCadastro({ token, senha: "curta", confirmar: "curta" }, ip(), depois(60_000))).toMatchObject({ ok: false, erros: { senha: expect.any(String) } });
    expect(await srv.confirmarCadastro({ token, senha: "SenhaBoa123", confirmar: "Outra123" }, ip(), depois(60_000))).toMatchObject({ ok: false, erros: { confirmar: expect.any(String) } });

    receitaNaConfirmacao.mockResolvedValueOnce({ ok: true, dados: { nome: "Outro nome", nomeFantasia: "", email: "", telefone: "", endereco: "Rua das Acácias", numero: "120", complemento: "", bairro: "Centro", cidade: "Goiânia", estado: "GO", cep: "74000-000", optanteSimples: true, situacao: "ATIVA", cnae: "4322302", dataAbertura: "" } });
    const c = await srv.confirmarCadastro({ token, senha: "SenhaBoa123", confirmar: "SenhaBoa123" }, ip(), depois(60_000));
    expect(c).toEqual({ ok: true, email: "renata@climabom.exemplo", destino: srv.DESTINO_DEPOIS_DO_CADASTRO });
    const empresa = await prisma.empresa.findFirst({ where: { cnpj: "11.222.333/0001-81" } });
    expect(empresa).toMatchObject({ nome: "Clima Bom Refrigeração Ltda (fictícia)", nomeFantasia: "Clima Bom", email: "contato@climabom.exemplo" });
    // O endereço da Receita já entra (com o código IBGE); o nome fica o que a pessoa conferiu
    expect(empresa).toMatchObject({ endereco: "Rua das Acácias", numero: "120", bairro: "Centro", cidade: "Goiânia", estado: "GO", cep: "74000-000", codigoIbge: "5208707", cnaePrincipal: "4322302" });
    const admin = await prisma.usuario.findFirst({ where: { empresaId: empresa.id } });
    expect(admin).toMatchObject({ email: "renata@climabom.exemplo", role: "ADMIN", ativo: true, trocarSenha: false });
    expect(await bcrypt.compare("SenhaBoa123", admin.senha)).toBe(true);
    const a = await prisma.assinaturaFrivo.findUnique({ where: { empresaId: empresa.id } });
    expect(a).toMatchObject({ situacao: "TESTE", planoId: "pC" });
    expect(Math.round((a.testeAte.getTime() - a.testeDesde.getTime()) / 86_400_000)).toBe(29); // 30 dias, hoje contando
    expect(await prisma.perfilAcesso.count({ where: { empresaId: empresa.id } })).toBeGreaterThan(0);
    expect((await prisma.cadastroPublico.findUnique({ where: { id: p.id } })).empresaId).toBe(empresa.id);

    // O link é de uso único; o CNPJ agora é de uma empresa que usa o Frivo
    expect(await srv.confirmarCadastro({ token, senha: "SenhaBoa123", confirmar: "SenhaBoa123" }, ip(), depois(120_000))).toMatchObject({ ok: false, status: 410, erro: regras.MSG_LINK_USADO });
    expect(await srv.pedirCadastro(pedido(), ip(), depois(120_000), enviar)).toMatchObject({ ok: false, erro: regras.MSG_CNPJ_JA_CADASTRADO });
  });

  it("dois cliques ao mesmo tempo no criar a senha: uma empresa só", async () => {
    await srv.pedirCadastro(pedido({ cnpj: "90.000.018/0001-86", email: "duplo@x.exemplo" }), ip(), AGORA, enviar);
    const token = tokenDoEmail();
    const antes = await prisma.empresa.count();
    const rs = await Promise.all([1, 2, 3].map(() => srv.confirmarCadastro({ token, senha: "SenhaBoa123", confirmar: "SenhaBoa123" }, ip(), depois(60_000))));
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    expect(await prisma.empresa.count()).toBe(antes + 1);
  });

  it("link vencido (24 h), errado, ou de um pedido trocado por outro mais novo: recusado com o motivo", async () => {
    await srv.pedirCadastro(pedido({ cnpj: "90.000.019/0001-20", email: "vence@x.exemplo" }), ip(), AGORA, enviar);
    const velho = tokenDoEmail();
    expect(await srv.conferirLink(velho, ip(), depois(25 * 60 * 60_000))).toMatchObject({ ok: false, status: 410, erro: regras.MSG_LINK_VENCIDO });
    expect(await srv.conferirLink("x".repeat(43), ip(), AGORA)).toMatchObject({ ok: false, status: 404, erro: regras.MSG_LINK_INVALIDO });
    expect(await srv.conferirLink("curto", ip(), AGORA)).toMatchObject({ ok: false, status: 400 });
    // Pediu de novo: o link anterior deixa de valer
    await srv.pedirCadastro(pedido({ cnpj: "90.000.019/0001-20", email: "vence@x.exemplo" }), ip(), depois(60_000), enviar);
    expect(await srv.conferirLink(velho, ip(), depois(120_000))).toMatchObject({ ok: false, erro: regras.MSG_LINK_VENCIDO });
    expect(await srv.conferirLink(tokenDoEmail(), ip(), depois(120_000))).toMatchObject({ ok: true });
  });

  it("o CNPJ virou empresa entre o pedido e a confirmação: recusado, e o link continua sem uso", async () => {
    await srv.pedirCadastro(pedido({ cnpj: "90.000.023/0001-99", email: "corrida@x.exemplo" }), ip(), AGORA, enviar);
    const token = tokenDoEmail();
    await prisma.empresa.create({ data: { nome: "Chegou antes (fictícia)", cnpj: "90.000.023/0001-99", email: "a@antes.exemplo" } });
    expect(await srv.confirmarCadastro({ token, senha: "SenhaBoa123", confirmar: "SenhaBoa123" }, ip(), depois(60_000))).toMatchObject({ ok: false, status: 409, erro: regras.MSG_CNPJ_JA_CADASTRADO });
    expect((await prisma.cadastroPublico.findFirst({ where: { cnpj: "90000023000199" } })).confirmadoEm).toBeNull();
  });

  it("cupom do link entra no teste (FUNDADOR: 60 dias); cupom que não vale não impede o teste do plano", async () => {
    await srv.pedirCadastro(pedido({ cnpj: "90.000.017/0001-31", email: "cupom@x.exemplo", cupom: "fundador" }), ip(), AGORA, enviar);
    expect(await srv.confirmarCadastro({ token: tokenDoEmail(), senha: "SenhaBoa123", confirmar: "SenhaBoa123" }, ip(), depois(60_000))).toMatchObject({ ok: true });
    const e1 = await prisma.empresa.findFirst({ where: { cnpj: "90.000.017/0001-31" } });
    const a1 = await prisma.assinaturaFrivo.findUnique({ where: { empresaId: e1.id } });
    expect(a1.situacao).toBe("TESTE");
    expect(Math.round((a1.testeAte.getTime() - a1.testeDesde.getTime()) / 86_400_000)).toBe(59);
    expect(await prisma.cupomFrivoUso.count({ where: { empresaId: e1.id } })).toBe(1);

    await srv.pedirCadastro(pedido({ cnpj: "90.000.012/0001-09", email: "semcupom@x.exemplo", cupom: "NAOEXISTE" }), ip(), AGORA, enviar);
    expect(await srv.confirmarCadastro({ token: tokenDoEmail(), senha: "SenhaBoa123", confirmar: "SenhaBoa123" }, ip(), depois(60_000))).toMatchObject({ ok: true });
    const e2 = await prisma.empresa.findFirst({ where: { cnpj: "90.000.012/0001-09" } });
    expect(await prisma.assinaturaFrivo.findUnique({ where: { empresaId: e2.id } })).toMatchObject({ situacao: "TESTE", planoId: "pC" });
  });

  it("o plano saiu do ar entre o pedido e a confirmação: a empresa nasce com a cobrança ligada (nunca com uso livre)", async () => {
    await srv.pedirCadastro(pedido({ cnpj: "90.000.015/0001-42", email: "semplano@x.exemplo" }), ip(), AGORA, enviar);
    const token = tokenDoEmail();
    await prisma.planoFrivo.update({ where: { id: "pC" }, data: { ativo: false } });
    try {
      expect(await srv.confirmarCadastro({ token, senha: "SenhaBoa123", confirmar: "SenhaBoa123" }, ip(), depois(60_000))).toMatchObject({ ok: true });
    } finally {
      await prisma.planoFrivo.update({ where: { id: "pC" }, data: { ativo: true } });
    }
    const e = await prisma.empresa.findFirst({ where: { cnpj: "90.000.015/0001-42" } });
    expect(await prisma.assinaturaFrivo.findUnique({ where: { empresaId: e.id } })).toMatchObject({ situacao: "ATIVA", planoId: null, testeAte: null });
  });

  it("sem e-mail configurado: fora de produção a tela recebe o link (QA); em produção o pedido não vale e a pessoa tenta de novo", async () => {
    const falha = vi.fn(async () => ({ ok: false, erro: "E-mail não configurado." }));
    const r = await srv.pedirCadastro(pedido({ cnpj: "90.000.016/0001-97", email: "qa@x.exemplo" }), ip(), AGORA, falha);
    expect(r).toMatchObject({ ok: true, linkDeTeste: expect.stringMatching(/\/teste-gratis\/confirmar\?token=/) });
    vi.stubEnv("NODE_ENV", "production");
    const r2 = await srv.pedirCadastro(pedido({ cnpj: "90.000.016/0001-97", email: "qa@x.exemplo" }), ip(), depois(60_000), falha);
    expect(r2).toMatchObject({ ok: false, status: 503, erro: regras.MSG_EMAIL_NAO_ENVIADO });
    expect(await prisma.cadastroPublico.count({ where: { cnpj: "90000016000197", expiraEm: { gt: depois(60_000) } } })).toBe(0);
  });
});
