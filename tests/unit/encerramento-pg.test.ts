/**
 * LGPD, encerramento da conta com as rotas reais, o Auth.js real e um PostgreSQL real. As duas empresas canário do robô de
 * isolamento têm um registro em CADA tabela: a impressão digital de tudo prova que encerrar uma não toca na outra e que
 * reativar devolve a empresa como estava.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { encode } from "next-auth/jwt";
import { bancoDeTeste, chamarRota, logarComo, URL_PG } from "@/tests/util/modulos-pg";

process.env.AUTH_SECRET = "segredo-de-teste-encerramento-32-chars!!";
process.env.AUTH_URL = "http://localhost/api/auth";

const sessao = vi.hoisted(() => ({ atual: null as any }));
const depois = vi.hoisted(() => ({ fila: [] as (() => unknown)[] }));
const emails = vi.hoisted(() => ({ enviados: [] as { empresaId: string; para: string; assunto: string; html: string }[], ok: true }));
vi.mock("@/lib/auth", async (original) => ({ ...(await original<typeof import("@/lib/auth")>()), auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: (f: () => unknown) => { depois.fila.push(f); } }));
vi.mock("@/lib/email", async (original) => ({
  ...(await original<typeof import("@/lib/email")>()),
  enviarEmailInterno: vi.fn(async (empresaId: string, para: string, assunto: string, html: string) => { if (emails.ok) emails.enviados.push({ empresaId, para, assunto, html }); return { ok: emails.ok }; }),
}));
vi.setConfig({ testTimeout: 120_000, hookTimeout: 240_000 });

const A = "cana0Empresa", B = "canb0Empresa", ANA = "cana0Usuario", BETO = "canb0Usuario";
const SENHA = "Senha-ficticia-1";
const COOKIE = "authjs.session-token";
const banco = bancoDeTeste("teste_encerramento");
let nomeA = "", nomeB = "";
let modelos: { tabela: string; condicao: string }[] = [];

/** O conteúdo de todas as tabelas da empresa, menos a trilha e o próprio encerramento */
async function impressao(empresaId: string, fora: string[] = []) {
  const saida: Record<string, string> = {};
  for (const t of modelos) {
    if (["empresa_eventos", "empresa_encerramentos", ...fora].includes(t.tabela)) continue;
    const [r] = await banco.prisma.$queryRawUnsafe(`SELECT md5(coalesce(string_agg(x::text, '|' ORDER BY x::text), '')) AS m FROM (SELECT * FROM "${t.tabela}" WHERE ${t.condicao}) x`, empresaId);
    saida[t.tabela] = r.m;
  }
  return saida;
}
const pedir = (extra: Record<string, unknown> = {}) => chamarRota("configuracoes/encerrar-conta", "POST", { nomeEmpresa: nomeA, confirmacao: SENHA, ...extra });
const reativar = () => chamarRota("configuracoes/encerrar-conta/reativar", "POST");
const rodarDepois = async () => { for (const f of depois.fila.splice(0)) await f(); };

const cookieDe = async (id: string, empresaId: string, extra: Record<string, unknown> = {}) =>
  `${COOKIE}=${await encode({ salt: COOKIE, secret: process.env.AUTH_SECRET!, token: { sub: id, id, empresaId, role: "ADMIN", permissoes: {}, ...extra } })}`;
/** A sessão como o servidor a lê, com o Auth.js de verdade */
async function lerSessao(cookie: string) {
  const { handlers } = await import("@/lib/auth");
  return (await handlers.GET(new NextRequest("http://localhost/api/auth/session", { headers: { cookie } }))).json();
}
/** O login de verdade: a senha pelo provedor de credenciais. Devolve o cookie novo, ou null se não entrou */
async function entrar(email: string) {
  const { handlers } = await import("@/lib/auth");
  const csrf = await handlers.GET(new NextRequest("http://localhost/api/auth/csrf"));
  const { csrfToken } = await csrf.json();
  const res = await handlers.POST(new NextRequest("http://localhost/api/auth/callback/credentials", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", cookie: csrf.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") },
    body: new URLSearchParams({ csrfToken, email, senha: SENHA, json: "true" }),
  }));
  return res.headers.getSetCookie().find((c) => c.startsWith(`${COOKIE}=`))?.split(";")[0] ?? null;
}

describe.skipIf(!URL_PG)("encerramento da conta", () => {
  beforeAll(async () => {
    await banco.subir();
    execFileSync(path.resolve("node_modules/.bin/vite-node"), ["--config", "vitest.config.ts", "tests/robo/seed-isolamento.ts"], { env: { ...process.env }, stdio: "pipe" });
    const { default: bcrypt } = await import("bcryptjs");
    const senha = await bcrypt.hash(SENHA, 4);
    await banco.prisma.usuario.updateMany({ data: { senha } });
    await banco.prisma.usuario.updateMany({ where: { id: { in: [ANA, BETO] } }, data: { role: "ADMIN", ativo: true, trocarSenha: false, totpSegredo: null, totpAtivadoEm: null } });
    for (const [id, e] of [["ana2", A], ["beto2", B]]) await banco.prisma.usuario.create({ data: { id, empresaId: e, nome: id, email: `${id}@ficticio.test`, senha, role: "ADMIN" } });
    await banco.prisma.usuario.create({ data: { id: "gil", empresaId: A, nome: "Gil", email: "gil@ficticio.test", senha, role: "OPERADOR" } });
    // Os canários têm um registro em cada tabela, inclusive no encerramento: aqui a conta começa sem pedido
    await banco.prisma.empresaEncerramento.deleteMany();
    await banco.prisma.empresa.updateMany({ data: { ativo: true } });
    for (const e of await banco.prisma.empresa.findMany({ where: { id: { in: [A, B] } } })) { if (e.id === A) nomeA = e.nomeFantasia || e.nome; else nomeB = e.nomeFantasia || e.nome; }
    const { tabelasDoEncerramento } = await import("@/lib/encerramento/classificacao");
    modelos = tabelasDoEncerramento();
  });
  afterAll(() => banco.descer());
  beforeEach(async () => {
    depois.fila.length = 0; emails.enviados.length = 0; emails.ok = true;
    delete process.env.FRIVO_EMAIL_API_KEY;
    await banco.prisma.tentativaAcesso.deleteMany();
    await banco.prisma.empresaEncerramento.deleteMany();
    await banco.prisma.plataformaConfig.deleteMany();
    await banco.prisma.empresaEvento.deleteMany({ where: { tipo: "TRILHA_ACESSO" } });
    await banco.prisma.empresa.updateMany({ data: { ativo: true } });
    await banco.prisma.assinaturaFrivo.updateMany({ data: { asaasAssinaturaId: null, situacao: "TESTE" } });
    logarComo(sessao, { id: ANA, empresaId: A });
  });
  const ativas = async () => Object.fromEntries((await banco.prisma.empresa.findMany({ where: { id: { in: [A, B] } }, select: { id: true, ativo: true } })).map((e: any) => [e.id, e.ativo]));

  it("pede o nome da empresa e a senha; errado não muda nada", async () => {
    expect((await pedir({ nomeEmpresa: nomeB })).json.campos).toHaveProperty("nomeEmpresa");
    expect((await pedir({ nomeEmpresa: undefined })).status).toBe(400);
    expect((await pedir({ confirmacao: "errada" })).json.campos).toHaveProperty("confirmacao");
    expect((await pedir({ confirmacao: "" })).status).toBe(400);
    expect(await ativas()).toEqual({ [A]: true, [B]: true });
    expect(await banco.prisma.empresaEncerramento.count()).toBe(0);
  });

  it("só o administrador, conferido no banco; a conta do Frivo não encerra", async () => {
    logarComo(sessao, { id: "gil", empresaId: A, role: "ADMIN" }); // o cookie diz administrador, o cadastro não
    expect((await pedir()).status).toBe(403);
    logarComo(sessao, { id: ANA, empresaId: B }); // administrador de A com a empresa B na sessão
    expect((await pedir({ nomeEmpresa: nomeB })).status).toBe(403);
    logarComo(sessao, { id: ANA, empresaId: A });
    await banco.prisma.usuario.update({ where: { id: "gil" }, data: { role: "SUPER_ADMIN" } });
    expect((await pedir()).status).toBe(409);
    await banco.prisma.usuario.update({ where: { id: "gil" }, data: { role: "OPERADOR" } });
    expect(await ativas()).toEqual({ [A]: true, [B]: true });
  });

  it("encerra só a empresa dela, guarda o prazo do dia, registra e avisa os administradores", async () => {
    await banco.prisma.plataformaConfig.create({ data: { prazoEncerramentoDias: 120 } });
    const antesB = await impressao(B);
    const r = await pedir();
    expect(r).toMatchObject({ status: 200, json: { ok: true } });
    await rodarDepois();
    expect(await ativas()).toEqual({ [A]: false, [B]: true });
    const [e, ...resto] = await banco.prisma.empresaEncerramento.findMany();
    expect(resto).toEqual([]);
    const { ultimoDiaParaReativar } = await import("@/lib/encerramento/regras");
    expect(e).toMatchObject({ empresaId: A, situacao: "EM_ANDAMENTO", solicitadoPorId: ANA, prazoDias: 120, reativarAte: ultimoDiaParaReativar(120) });
    expect(await impressao(B)).toEqual(antesB);
    const trilha = await banco.prisma.empresaEvento.findMany({ where: { tipo: "TRILHA_ACESSO" } });
    expect(trilha).toMatchObject([{ empresaId: A, usuarioId: ANA, detalhe: expect.stringMatching(/^Encerrou a conta\n/) }]);
    expect(emails.enviados.every((m) => m.empresaId === A)).toBe(true);
    expect(emails.enviados.map((m) => m.para)).toContain("ana2@ficticio.test");
    expect(emails.enviados.map((m) => m.para)).not.toContain("beto2@ficticio.test");
    // Mudar o prazo depois não mexe em quem já pediu
    await banco.prisma.plataformaConfig.updateMany({ data: { prazoEncerramentoDias: 30 } });
    expect((await banco.prisma.empresaEncerramento.findFirst()).prazoDias).toBe(120);
  });

  it("dois pedidos juntos: um só encerramento", async () => {
    const r = await Promise.all([pedir(), pedir(), pedir()]);
    expect(r.map((x) => x.status).sort()).toEqual([200, 409, 409]);
    expect(await banco.prisma.empresaEncerramento.count()).toBe(1);
  });

  it("login e sessão: o administrador entra em somente leitura; os outros, a empresa inativada e o prazo vencido não", async () => {
    const [emailAna, emailBeto] = await Promise.all([ANA, BETO].map(async (id) => (await banco.prisma.usuario.findUnique({ where: { id } })).email));
    const velhoAna = await cookieDe("ana2", A), velhoGil = await cookieDe("gil", A, { role: "OPERADOR" }), beto = await cookieDe(BETO, B);
    expect((await lerSessao(velhoAna)).user.contaEncerrando).toBe(false);
    await pedir();
    // Cookie de antes, sem a marca: cai, porque o middleware deixaria gravar
    expect(await lerSessao(velhoAna)).toBeNull();
    expect(await lerSessao(velhoGil)).toBeNull();
    expect((await lerSessao(await cookieDe(ANA, A, { contaEncerrando: true }))).user).toMatchObject({ id: ANA, contaEncerrando: true });
    expect(await lerSessao(await cookieDe("gil", A, { role: "OPERADOR", contaEncerrando: true }))).toBeNull();
    expect((await lerSessao(beto)).user).toMatchObject({ id: BETO, contaEncerrando: false });
    const novo = await entrar(emailAna);
    expect((await lerSessao(novo!)).user.contaEncerrando).toBe(true);
    expect(await entrar("gil@ficticio.test")).toBeNull();
    expect((await lerSessao((await entrar(emailBeto))!)).user.contaEncerrando).toBe(false);
    // Passou o prazo: nem o administrador
    await banco.prisma.empresaEncerramento.updateMany({ data: { reativarAte: new Date("2020-01-01") } });
    expect(await lerSessao(novo!)).toBeNull();
    expect(await entrar(emailAna)).toBeNull();
    expect((await reativar()).status).toBe(409);
    // Inativada pelo dono do Frivo, sem pedido: ninguém
    await banco.prisma.empresaEncerramento.deleteMany();
    expect(await entrar(emailAna)).toBeNull();
  });

  it("a sessão de quem confirmou continua, já com a marca", async () => {
    const { POST } = await import("@/app/api/configuracoes/encerrar-conta/route");
    const res = await POST(new NextRequest("http://localhost/api/configuracoes/encerrar-conta", {
      method: "POST", headers: { "Content-Type": "application/json", cookie: await cookieDe(ANA, A) }, body: JSON.stringify({ nomeEmpresa: nomeA, confirmacao: SENHA }),
    }));
    expect(res.status).toBe(200);
    const novo = res.headers.getSetCookie().find((c) => c.startsWith(`${COOKIE}=`) && !c.startsWith(`${COOKIE}=;`))!.split(";")[0];
    expect((await lerSessao(novo)).user.contaEncerrando).toBe(true);
  });

  it("portal e recuperação de senha: cliente fora, só o administrador recupera", async () => {
    await pedir();
    const convite = await import("@/lib/usuarios/convite");
    const u = async (id: string) => banco.prisma.usuario.findUnique({ where: { id } });
    expect((await convite.verificarTokenConvite(convite.gerarTokenSenha(await u("ana2"), "recuperacao"))).ok).toBe(true);
    expect((await convite.verificarTokenConvite(convite.gerarTokenSenha(await u("ana2"), "convite"))).ok).toBe(false);
    expect((await convite.verificarTokenConvite(convite.gerarTokenSenha(await u("gil"), "recuperacao"))).ok).toBe(false);
    const { conferirTokenPortal } = await import("@/lib/sessao-portal");
    const contato = (k: string) => conferirTokenPortal({ id: `${k}ContatoCliente`, empresaId: `${k}Empresa` } as any, false);
    expect(await contato("cana0")).toBeNull();
    expect(await contato("canb0")).toMatchObject({ id: "canb0ContatoCliente" });
    expect((await reativar()).status).toBe(200);
    expect(await contato("cana0")).toMatchObject({ id: "cana0ContatoCliente" });
  });

  it("reativar em um clique devolve tudo como estava, só dentro da própria empresa", async () => {
    const antes = await impressao(A, ["tentativas_acesso"]);
    await pedir();
    logarComo(sessao, { id: BETO, empresaId: B });
    expect((await reativar()).status).toBe(409); // o administrador de B não reativa nada
    expect((await ativas())[A]).toBe(false);
    logarComo(sessao, { id: "ana2", empresaId: A });
    expect((await reativar()).status).toBe(200);
    await rodarDepois();
    expect(await ativas()).toEqual({ [A]: true, [B]: true });
    const agora = await impressao(A, ["tentativas_acesso"]);
    // Só a data de alteração da própria empresa muda
    const mudou = Object.keys(antes).filter((t) => antes[t] !== agora[t]);
    expect(mudou.filter((t) => t !== "empresas")).toEqual([]);
    expect(await banco.prisma.empresaEncerramento.findFirst()).toMatchObject({ situacao: "CANCELADO", canceladoPorId: "ana2" });
    expect((await reativar()).status).toBe(409);
    expect((await pedir()).status).toBe(200); // pode pedir de novo, com outro prazo
  });

  it("o dono do Frivo reativa pelo painel, mesmo depois do prazo, e o pedido some", async () => {
    await pedir();
    await banco.prisma.empresaEncerramento.updateMany({ data: { reativarAte: new Date("2020-01-01") } });
    const { alterarSituacaoEmpresa } = await import("@/lib/empresa/criar-empresa");
    expect((await alterarSituacaoEmpresa({ id: A, ativo: true, empresaDoDono: "x", autorId: null })).ok).toBe(true);
    expect(await banco.prisma.empresaEncerramento.findFirst()).toMatchObject({ situacao: "CANCELADO", canceladoPorNome: "Frivo" });
  });

  it("a assinatura é cancelada antes de fechar; se o Asaas falhar, a conta não encerra; a da outra empresa não muda", async () => {
    const { assinaturaRenova } = await import("@/lib/encerramento/servidor");
    const assinatura = (e: string) => banco.prisma.assinaturaFrivo.findUnique({ where: { empresaId: e } });
    const viva = { situacao: "ATIVA", asaasAssinaturaId: "sub_a", canceladaEm: null, acessoAte: null };
    await banco.prisma.assinaturaFrivo.updateMany({ where: { empresaId: A }, data: viva });
    await banco.prisma.assinaturaFrivo.updateMany({ where: { empresaId: B }, data: { ...viva, asaasAssinaturaId: "sub_b" } });
    expect([await assinaturaRenova(A), await assinaturaRenova(B)]).toEqual([true, true]);
    const deB = await assinatura(B);
    // Senha errada: nada é cancelado
    expect((await pedir({ confirmacao: "errada" })).status).not.toBe(200);
    expect(await assinaturaRenova(A)).toBe(true);
    // O Asaas não responde
    const antesFetch = globalThis.fetch;
    process.env.ASAAS_API_KEY = "chave-ficticia";
    globalThis.fetch = vi.fn(async () => new Response("{}", { status: 500 })) as any;
    try { expect((await pedir()).status).toBe(502); } finally { globalThis.fetch = antesFetch; delete process.env.ASAAS_API_KEY; }
    expect((await ativas())[A]).toBe(true);
    expect(await assinaturaRenova(A)).toBe(true);
    // Responde (modo simulado): dois pedidos juntos, um encerra e a assinatura fica cancelada
    expect((await Promise.all([pedir(), pedir()])).map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await assinatura(A)).toMatchObject({ situacao: "CANCELADA", asaasAssinaturaId: null });
    expect(await assinatura(B)).toEqual(deB);
    // O teste grátis não tem o que renovar: fica como estava
    expect((await reativar()).status).toBe(200);
    await banco.prisma.assinaturaFrivo.updateMany({ where: { empresaId: A }, data: { situacao: "TESTE", canceladaEm: null, acessoAte: null } });
    expect((await pedir()).status).toBe(200);
    expect((await assinatura(A)).situacao).toBe("TESTE");
  });

  it("pendências: contam só a própria empresa", async () => {
    const { pendenciasDoEncerramento } = await import("@/lib/encerramento/servidor");
    const antes = await pendenciasDoEncerramento(A);
    await banco.prisma.contaReceber.update({ where: { id: "canb0ContaReceber" }, data: { boletoStatus: "EMITIDO", excluidaEm: null } });
    await banco.prisma.notaFiscal.update({ where: { id: "canb0NotaFiscal" }, data: { status: "PROCESSANDO" } });
    expect(await pendenciasDoEncerramento(A)).toEqual(antes);
    await banco.prisma.contaReceber.update({ where: { id: "cana0ContaReceber" }, data: { boletoStatus: "EMITIDO", excluidaEm: null, valor: 321 } });
    expect((await pendenciasDoEncerramento(A)).boletos).toEqual({ quantidade: 1, valor: 321 });
  });

  it("rotinas: a empresa em encerramento sai de todas; a outra continua", async () => {
    const { empresasComModulo } = await import("@/lib/modulos/servidor");
    const { soAtivas } = await import("@/lib/rotinas/servidor");
    await pedir();
    for (const m of ["financeiro", "contratos", "compras", "orcamentos", "dashboard"]) expect(await empresasComModulo([A], m), m).toEqual([]);
    expect(await empresasComModulo([A, B], "clientes")).toEqual([B]);
    expect(await soAtivas([A, B])).toEqual([B]);
    const { rolarHorizonteDePrevisoes } = await import("@/lib/financeiro-server");
    const { rolarHorizonteDeRecorrentes } = await import("@/lib/financeiro/conta-pagar-recorrencia-server");
    const { rodarFaturamentoContratos } = await import("@/lib/faturamento/rotina-contratos-server");
    const { enviarDetalhesDoDia } = await import("@/lib/contratos/envio-detalhes-server");
    const { processarRecorrencias } = await import("@/lib/compras/recorrencia-server");
    const { rodarAutonomiaNivel3 } = await import("@/lib/ia/autonomia-rotina-server");
    const { enviarResumosFinanceiros } = await import("@/lib/notificacoes-email/avisos-financeiros-server");
    await banco.prisma.contrato.updateMany({ where: { empresaId: A }, data: { status: "ATIVO", dataFim: null, valorMensal: 100, faturamentoAutomatico: true, emailDetalhesDia: 1 } });
    await banco.prisma.contaPagarRecorrencia.updateMany({ where: { empresaId: A }, data: { situacao: "ATIVA" } });
    await banco.prisma.pedidoCompraRecorrencia.updateMany({ where: { empresaId: A }, data: { ativo: true, proximaEm: new Date("2020-01-01"), fimEm: null } });
    await banco.prisma.iaAutonomia.updateMany({ where: { empresaId: A }, data: { tipo: "gerar_os_pmoc", nivel: 3 } });
    const { CHAVE_PREFERENCIA_EMAIL, emailLigado, lerPreferenciaEmail } = await import("@/lib/notificacoes-email/tipos");
    const pref = await banco.prisma.preferenciaUsuario.create({ data: { usuarioId: "ana2", chave: CHAVE_PREFERENCIA_EMAIL, valor: { RESUMO_FINANCEIRO: true } } });
    expect(emailLigado(lerPreferenciaEmail(pref.valor), "RESUMO_FINANCEIRO")).toBe(true);
    const antes = await impressao(A);
    emails.enviados.length = 0;
    await rolarHorizonteDePrevisoes({ empresaId: A });
    await rolarHorizonteDeRecorrentes({ empresaId: A });
    await rodarFaturamentoContratos({ empresaId: A });
    await enviarDetalhesDoDia({ empresaId: A, agora: new Date("2027-01-01T15:00:00Z") });
    await processarRecorrencias(new Date(), A);
    await rodarAutonomiaNivel3();
    await enviarResumosFinanceiros();
    expect(emails.enviados.filter((m) => m.empresaId === A)).toEqual([]);
    expect(await impressao(A)).toEqual(antes);
  });

  describe("a rotina do encerramento", () => {
    const rodar = async (agora: Date) => (await import("@/lib/encerramento/lista-server")).rodarEncerramentos(agora);
    const emDias = (n: number) => new Date(Date.now() + n * 864e5);

    it("avisa 30, 7 e 1 dia antes, uma vez cada; sem e-mail, tenta de novo no dia seguinte", async () => {
      await pedir(); await rodarDepois(); emails.enviados.length = 0;
      expect((await rodar(emDias(59))).avisados).toBe(0);
      emails.ok = false;
      expect(await rodar(emDias(60))).toMatchObject({ avisados: 0, semEmail: 1 });
      emails.ok = true;
      expect((await rodar(emDias(61))).avisados).toBe(1);
      expect((await rodar(emDias(61))).avisados).toBe(0);
      expect((await rodar(emDias(83))).avisados).toBe(1);
      expect((await rodar(emDias(89))).avisados).toBe(1);
      expect((await rodar(emDias(90)))).toMatchObject({ avisados: 0, listados: 0 });
      expect([...(await banco.prisma.empresaEncerramento.findFirst()).avisos].sort((a: number, b: number) => a - b)).toEqual([1, 7, 30]);
      expect(emails.enviados.every((m) => m.empresaId === A)).toBe(true);
      const { enviados } = emails;
      expect(new Set(enviados.map((m) => m.assunto)).size).toBe(3);
    });

    it("no fim do prazo só LISTA, sem apagar nada nem tocar na outra empresa", async () => {
      await pedir();
      const [antesA, antesB] = [await impressao(A), await impressao(B)];
      expect(await rodar(emDias(91))).toMatchObject({ listados: 1 });
      expect(await impressao(A)).toEqual(antesA);
      expect(await impressao(B)).toEqual(antesB);
      expect(await rodar(emDias(92))).toMatchObject({ listados: 0 });
      const { lista } = await banco.prisma.empresaEncerramento.findFirst();
      const por = Object.fromEntries(lista.map((l: any) => [l.tabela, l]));
      expect(lista.length).toBeGreaterThan(280);
      expect(por.notas_fiscais).toMatchObject({ destino: "GUARDA", linhas: await banco.prisma.notaFiscal.count({ where: { empresaId: A } }) });
      expect(por.contatos_clientes ?? por.contatos_cliente).toMatchObject({ destino: "APAGA" });
      // Só contagem: nenhum dado da empresa dentro da lista
      expect(JSON.stringify(lista)).not.toMatch(/CANARIO|can[ab]0/i);
    });

    it("conta reativada não recebe aviso nem lista; a rota pede o segredo", async () => {
      await pedir(); await reativar(); await rodarDepois(); emails.enviados.length = 0;
      expect(await rodar(emDias(60))).toEqual({ avisados: 0, semEmail: 0, listados: 0 });
      expect(await rodar(emDias(200))).toEqual({ avisados: 0, semEmail: 0, listados: 0 });
      expect((await chamarRota("cron/encerramentos", "GET")).status).toBe(401);
    });
  });

  it("o prazo no painel: só o dono do Frivo muda", async () => {
    const salvar = (prazoDias: unknown) => chamarRota("admin/encerramentos", "PUT", { prazoDias });
    expect((await salvar(60)).status).toBe(403);
    logarComo(sessao, { id: ANA, empresaId: A, role: "SUPER_ADMIN" });
    expect((await salvar(10)).status).toBe(400);
    expect((await salvar("60")).status).toBe(200);
    expect((await banco.prisma.plataformaConfig.findMany()).map((c: any) => [c.id, c.prazoEncerramentoDias])).toEqual([["frivo", 60]]);
  });
});
