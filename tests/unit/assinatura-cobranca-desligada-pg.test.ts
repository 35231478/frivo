/**
 * A trava antes de publicar (Edione, 22/12), em PostgreSQL real:
 *
 *  1. Produção SEM a chave do Asaas (modo desligado): "Plano e faturamento" não existe para a empresa cliente (item de
 *     Configurações, página, ver, começar teste, assinar, cupom). Ninguém fica em somente leitura, sem faixa, sem limite
 *     de plano e sem aviso por e-mail, nem a empresa que já tinha teste vencido. Só o dono do Frivo abre o painel.
 *  2. A chave ligada não inicia teste, aviso nem trava em empresa que já existe (sem linha) nem na isenta (a Termofrio):
 *     continuam com uso livre e sem a tela. Só depois de o dono ligar a cobrança daquela empresa ela vê "Plano e
 *     assinatura" e escolhe o plano, sem teste, sem fatura e sem trava até assinar.
 * Pula sem PG_TESTE_URL.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_assin_desligada_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/acesso/exigir-sessao", () => ({ exigirSessao: vi.fn(async () => sessao.atual) }));

describe.skipIf(!URL_PG)("cobrança desligada e empresas que já existem (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/assinatura/servidor");
  let ligada: typeof import("@/lib/assinatura/ligada");
  let plano: typeof import("@/lib/assinatura/plano-da-empresa");
  let avisos: typeof import("@/lib/assinatura/avisos-teste");
  let fimDesconto: typeof import("@/lib/assinatura/fim-do-desconto");
  let reajuste: typeof import("@/lib/assinatura/reajuste-servidor");
  let sessaoAtiva: typeof import("@/lib/sessao-ativa");
  let rota: typeof import("@/app/api/assinatura/route");
  let rotaDono: typeof import("@/app/api/admin/assinaturas/route");
  let pagina: typeof import("@/app/(dashboard)/configuracoes/assinatura/page");

  const usuario = (id: string, empresaId: string, role = "ADMIN") => ({ user: { id, name: id, email: `${id}@x.exemplo`, empresaId, role, permissoes: {} } });
  const enviar = vi.fn(async () => ({ ok: true }));
  const AGORA = new Date("2027-03-10T13:00:00Z");

  /** O que o cliente consegue: ver a tela e cada ação (status HTTP). */
  async function cliente(usuarioId: string, empresaId: string) {
    sessao.atual = usuario(usuarioId, empresaId);
    const ver = (await rota.GET()).status;
    const acoes: Record<string, number> = {};
    for (const corpo of [{ acao: "teste", planoId: "pC" }, { acao: "assinar", planoId: "pE", forma: "PIX" }, { acao: "conferir-cupom", cupom: "FUNDADOR" }, { acao: "aplicar-cupom", cupom: "FUNDADOR" }]) {
      acoes[corpo.acao] = (await rota.POST(new Request("http://x/api/assinatura", { method: "POST", body: JSON.stringify(corpo) }) as any)).status;
    }
    // O item "Plano e faturamento" em Configurações (a página monta os cartões só com os itens visíveis)
    const config = await (await import("@/app/(dashboard)/configuracoes/page")).default({ searchParams: Promise.resolve({}) }) as any;
    const noMenu = (config.props.visiveis as string[]).includes("assinatura");
    const paginaAbre = await pagina.default({ searchParams: Promise.resolve({}) }).then(() => true, (e: any) => (String(e?.digest ?? e?.message).includes("404") ? false : Promise.reject(e)));
    return { aparece: await srv.assinaturaDaEmpresaAparece(empresaId), noMenu, ver, ...acoes, paginaAbre };
  }
  const bloqueada = async (usuarioId: string, empresaId: string) =>
    (await sessaoAtiva.conferirTokenAtivo({ id: usuarioId, empresaId, role: "ADMIN", permissoes: {} } as any, false))!.assinaturaBloqueada === true;
  const linhas = async (empresaId: string) => ({
    assinaturas: await prisma.assinaturaFrivo.count({ where: { empresaId } }),
    faturas: await prisma.cobrancaFrivo.count({ where: { empresaId } }),
    eventos: await prisma.assinaturaFrivoEvento.count({ where: { empresaId } }),
  });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    delete process.env.ASAAS_API_KEY;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    srv = await import("@/lib/assinatura/servidor");
    ligada = await import("@/lib/assinatura/ligada");
    plano = await import("@/lib/assinatura/plano-da-empresa");
    avisos = await import("@/lib/assinatura/avisos-teste");
    fimDesconto = await import("@/lib/assinatura/fim-do-desconto");
    reajuste = await import("@/lib/assinatura/reajuste-servidor");
    sessaoAtiva = await import("@/lib/sessao-ativa");
    rota = await import("@/app/api/assinatura/route");
    rotaDono = await import("@/app/api/admin/assinaturas/route");
    pagina = await import("@/app/(dashboard)/configuracoes/assinatura/page");

    await prisma.empresa.createMany({ data: [
      { id: "eLivre", nome: "Refrigeração que já usa (fictícia)", cnpj: "33.444.555/0001-66", email: "a@livre.exemplo" },
      { id: "eTermo", nome: "Isenta (fictícia)", cnpj: "44.555.666/0001-77", email: "a@termo.exemplo" },
      { id: "eVencida", nome: "Teste vencido (fictícia)", cnpj: "12.345.678/0001-90", email: "a@vencida.exemplo" },
      { id: "eFrivo", nome: "Casa Frivo (fictícia)", cnpj: "11.222.333/0001-44", email: "a@frivo.exemplo" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uLivre", empresaId: "eLivre", nome: "Lia", email: "lia@livre.exemplo", senha: "x", role: "ADMIN" },
      { id: "uTermo", empresaId: "eTermo", nome: "Teo", email: "teo@termo.exemplo", senha: "x", role: "ADMIN" },
      { id: "uVencida", empresaId: "eVencida", nome: "Vera", email: "vera@vencida.exemplo", senha: "x", role: "ADMIN" },
      { id: "uDono", empresaId: "eFrivo", nome: "Dono", email: "dono@frivo.exemplo", senha: "x", role: "SUPER_ADMIN" },
    ] });
    await prisma.planoFrivo.createMany({ data: [
      { id: "pE", ordem: 1, nome: "Essencial", valorCentavos: 39700, diasTeste: 0, limiteTecnicos: 5, limiteUsuariosEscritorio: 3 },
      { id: "pC", ordem: 2, nome: "Completo", valorCentavos: 69700, diasTeste: 30, limiteTecnicos: 15, frivoIa: true, licitacoes: true, limiteIaTeste: 5 },
    ] });
    await prisma.cupomFrivo.create({ data: { id: "k1", codigo: "FUNDADOR", diasTeste: 60, tipoDesconto: "PRECO_GARANTIDO", meses: 12, limiteUsos: 10 } });
    await prisma.assinaturaFrivo.createMany({ data: [
      { empresaId: "eTermo", situacao: "ISENTA" },
      // Um teste que acabou sem assinar (com a cobrança ligada: somente leitura) e com o aviso de 1 dia por mandar
      { empresaId: "eVencida", planoId: "pC", situacao: "TESTE", valorCentavos: 69700, testeDesde: new Date("2027-01-01T00:00:00Z"), testeAte: new Date("2027-01-30T00:00:00Z") },
    ] });
  }, 180_000);

  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); delete process.env.ASAAS_API_KEY; enviar.mockClear(); });

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("produção sem a chave: nenhuma empresa vê Plano e faturamento (página e rotas 404) e só o dono abre o painel", async () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(ligada.cobrancaLigada()).toBe(false);
    const nada = { aparece: false, noMenu: false, ver: 404, teste: 404, assinar: 404, "conferir-cupom": 404, "aplicar-cupom": 404, paginaAbre: false };
    expect(await cliente("uLivre", "eLivre")).toEqual(nada);
    expect(await cliente("uTermo", "eTermo")).toEqual(nada);
    expect(await cliente("uVencida", "eVencida")).toEqual(nada);
    expect(await linhas("eLivre")).toEqual({ assinaturas: 0, faturas: 0, eventos: 0 });

    sessao.atual = usuario("uLivre", "eLivre");
    expect((await rotaDono.GET()).status).toBe(403);
    sessao.atual = usuario("uDono", "eFrivo", "SUPER_ADMIN");
    const painel = await rotaDono.GET();
    expect(painel.status).toBe(200);
    expect((await painel.json()).modo).toBe("desligado");
  });

  it("produção sem a chave: sem trava, sem faixa, sem limite de plano e sem e-mail, mesmo com o teste vencido", async () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(ligada.cobrancaLigada()).toBe(false); // o layout só monta a faixa com a cobrança ligada
    for (const [u, e] of [["uLivre", "eLivre"], ["uTermo", "eTermo"], ["uVencida", "eVencida"]]) expect(await bloqueada(u, e)).toBe(false);
    expect(await plano.planoDaEmpresa("eVencida")).toBeNull();
    expect(await plano.conferirVaga("eVencida", "tecnicos", 500)).toBeNull();
    expect(await plano.conferirIaNoTeste("eVencida")).toBeNull();
    for (const dia of ["2027-01-24", "2027-01-28", "2027-01-30"]) {
      const agora = new Date(`${dia}T13:00:00Z`);
      expect(await avisos.avisarFimDoTeste(agora, enviar)).toEqual({ avisosEnviados: 0, avisosSoNoSistema: 0 });
      await fimDesconto.avisarFimDoDesconto(agora, enviar);
      await reajuste.reajustesDoDia(agora, enviar);
    }
    expect(enviar).not.toHaveBeenCalled();
  });

  it("produção sem a chave: o dono não começa um teste grátis que correria sem aviso; com a chave, começa", async () => {
    await prisma.empresa.create({ data: { id: "eNova", nome: "Nova (fictícia)", cnpj: "55.666.777/0001-88", email: "a@nova.exemplo" } });
    vi.stubEnv("NODE_ENV", "production");
    await expect(srv.acaoDoDono("eNova", { acao: "iniciar-teste", planoId: "pC" }, AGORA, "Edione")).rejects.toThrow("Falta a chave do Asaas");
    expect(await linhas("eNova")).toEqual({ assinaturas: 0, faturas: 0, eventos: 0 });
    vi.stubEnv("ASAAS_API_KEY", "chave-ficticia-de-teste");
    await srv.acaoDoDono("eNova", { acao: "iniciar-teste", planoId: "pC" }, AGORA, "Edione");
    expect(await linhas("eNova")).toEqual({ assinaturas: 1, faturas: 0, eventos: 1 });
  });

  it("conexão com o Asaas: só o dono vê; aponta a chave trocada de ambiente, a chave recusada, o token que falta e o último aviso", async () => {
    const { conferirConexao } = await import("@/lib/assinatura/conexao");
    const rotaConexao = await import("@/app/api/admin/assinaturas/conexao/route");
    sessao.atual = usuario("uLivre", "eLivre");
    expect((await rotaConexao.GET()).status).toBe(403);
    sessao.atual = usuario("uDono", "eFrivo", "SUPER_ADMIN");
    expect(await (await rotaConexao.GET()).json()).toEqual({ modo: "simulado", ambiente: null, problemas: [], ultimoAviso: null });

    const pedidos: string[] = [];
    let status = 200;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
      pedidos.push(`${init.method} ${url}`);
      return new Response(JSON.stringify(status === 200 ? { data: [] } : { errors: [{ description: "Chave inválida." }] }), { status });
    }));
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const env = (o: Record<string, string>) => ({ NODE_ENV: "production", ASAAS_API_KEY: "$aact_prod_ficticia", ASAAS_AMBIENTE: "producao", ASAAS_WEBHOOK_TOKEN: "token-ficticio", ...o }) as unknown as NodeJS.ProcessEnv;
    expect(await conferirConexao(env({}))).toEqual({ modo: "real", ambiente: "producao", problemas: [], ultimoAviso: null });
    expect(pedidos).toEqual(["GET https://api.asaas.com/v3/customers?limit=1"]);
    expect((await conferirConexao(env({ ASAAS_WEBHOOK_TOKEN: "" }))).problemas).toEqual([expect.stringContaining("ASAAS_WEBHOOK_TOKEN")]);
    status = 401;
    expect(await conferirConexao(env({ ASAAS_AMBIENTE: "" }))).toMatchObject({ ambiente: "teste", problemas: ["A chave é de produção e o ambiente é de teste. Confira ASAAS_AMBIENTE na Vercel."] });
    expect((await conferirConexao(env({}))).problemas).toEqual(["O Asaas não aceitou a chave. Confira ASAAS_API_KEY na Vercel."]);
    status = 503;
    expect((await conferirConexao(env({}))).problemas).toEqual(["O Asaas não respondeu. Atualize a página em alguns minutos."]);
    status = 200;
    await prisma.avisoAsaas.create({ data: { eventoId: "evt_1", tipo: "PAYMENT_CREATED", recebidoEm: new Date("2027-01-05T13:20:00Z") } });
    const r = await conferirConexao(env({}));
    expect(r.ultimoAviso).toBe("2027-01-05T13:20:00.000Z");
    expect(JSON.stringify([r, log.mock.calls])).not.toContain("ficticia");
    log.mockRestore();
  });

  it("a mesma empresa com a cobrança ligada (simulação): o teste vencido trava e tem o limite do plano (o contraste)", async () => {
    expect(ligada.cobrancaLigada()).toBe(true);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA); // 10/03/2027: o teste acabou em 30/01
    try {
      expect(await bloqueada("uVencida", "eVencida")).toBe(true);
      vi.stubEnv("NODE_ENV", "production"); // a mesma data, sem a chave: solta
      expect(await bloqueada("uVencida", "eVencida")).toBe(false);
      vi.unstubAllEnvs();
    } finally {
      vi.useRealTimers();
    }
    expect(await plano.planoDaEmpresa("eVencida")).not.toBeNull();
    expect(await cliente("uVencida", "eVencida")).toMatchObject({ aparece: true, noMenu: true, ver: 200, paginaAbre: true });
  });

  it("ligar a chave não inicia teste, aviso nem trava em quem já existe nem na isenta", async () => {
    process.env.ASAAS_API_KEY = "chave-ficticia-de-teste";
    const pedidos: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
      pedidos.push(`${url} ${String(init.body ?? "")}`);
      return new Response(JSON.stringify({ data: [], id: "x" }), { status: 200 });
    }));
    expect(ligada.cobrancaLigada()).toBe(true);
    for (const dia of ["2027-03-01", "2027-03-10", "2027-04-15"]) {
      const agora = new Date(`${dia}T13:00:00Z`);
      await avisos.avisarFimDoTeste(agora, enviar);
      await fimDesconto.avisarFimDoDesconto(agora, enviar);
      await reajuste.reajustesDoDia(agora, enviar);
      await srv.conferirAssinaturas();
    }
    for (const empresaId of ["eLivre", "eTermo"]) {
      expect(enviar.mock.calls.some((c: any[]) => c[0] === empresaId)).toBe(false);
      expect(pedidos.some((p) => p.includes(empresaId))).toBe(false);
    }
    expect(await bloqueada("uLivre", "eLivre")).toBe(false);
    expect(await bloqueada("uTermo", "eTermo")).toBe(false);
    expect(await plano.planoDaEmpresa("eLivre")).toBeNull();
    expect(await plano.planoDaEmpresa("eTermo")).toBeNull();
    const nada = { aparece: false, noMenu: false, ver: 404, teste: 404, assinar: 404, "conferir-cupom": 404, "aplicar-cupom": 404, paginaAbre: false };
    expect(await cliente("uLivre", "eLivre")).toEqual(nada);
    expect(await cliente("uTermo", "eTermo")).toEqual(nada);
    expect(await linhas("eLivre")).toEqual({ assinaturas: 0, faturas: 0, eventos: 0 });
    expect((await prisma.assinaturaFrivo.findUnique({ where: { empresaId: "eTermo" } })).situacao).toBe("ISENTA");
    expect((await srv.painelDoDono(AGORA)).linhas.find((l) => l.empresaId === "eLivre")).toMatchObject({ fase: "SEM_ASSINATURA", rotulo: "Uso livre" });
  });

  it("o dono liga a cobrança de uma empresa: ela passa a ver Plano e faturamento, sem teste, sem fatura e sem trava", async () => {
    const painel = await srv.acaoDoDono("eLivre", { acao: "ligar-cobranca" }, AGORA, "Edione");
    expect(painel.linhas.find((l) => l.empresaId === "eLivre")).toMatchObject({ fase: "EM_DIA", planoNome: null, testeAte: null });
    expect(await srv.assinaturaDaEmpresaAparece("eLivre")).toBe(true);
    sessao.atual = usuario("uLivre", "eLivre");
    expect((await rota.GET()).status).toBe(200);
    expect(await pagina.default({ searchParams: Promise.resolve({}) })).toBeTruthy();
    const config = await (await import("@/app/(dashboard)/configuracoes/page")).default({ searchParams: Promise.resolve({}) }) as any;
    expect(config.props.visiveis).toContain("assinatura");
    expect(await bloqueada("uLivre", "eLivre")).toBe(false);
    expect(await linhas("eLivre")).toEqual({ assinaturas: 1, faturas: 0, eventos: 1 });
    // O teste grátis não vem por aqui (a cobrança ligada é para escolher o plano e assinar)
    const r = await rota.POST(new Request("http://x/api/assinatura", { method: "POST", body: JSON.stringify({ acao: "teste", planoId: "pC" }) }) as any);
    expect(r.status).toBe(409);
    // De novo, e na isenta: recusado com o motivo
    await expect(srv.acaoDoDono("eLivre", { acao: "ligar-cobranca" }, AGORA, "Edione")).rejects.toThrow("A cobrança desta empresa já está ligada.");
    await expect(srv.acaoDoDono("eTermo", { acao: "ligar-cobranca" }, AGORA, "Edione")).rejects.toThrow("A empresa é isenta: tire a isenção para cobrar.");
    // Sem a chave em produção, nem a empresa ligada vê a tela
    vi.stubEnv("NODE_ENV", "production");
    expect(await srv.assinaturaDaEmpresaAparece("eLivre")).toBe(false);
  });
});
