/**
 * A empresa que já usa o Frivo e NÃO tem linha em assinaturas_frivo continua exatamente como antes, mesmo com os planos
 * cadastrados, cupons, outras empresas em teste e o Asaas ligado (PostgreSQL real):
 *  - nenhum aviso: a faixa do topo e o aviso do fim do desconto ficam vazios; nenhum e-mail dos crons vai para ela;
 *  - nenhuma trava: a sessão não ganha a marca de bloqueio e gravar passa no middleware;
 *  - nenhum limite: vagas de técnico e de escritório, Frivo IA e Licitações e o uso da IA, como antes;
 *  - nenhuma cobrança: os crons e a conferência no Asaas não criam assinatura, fatura nem histórico, e nada sai para o
 *    Asaas em nome dela; "Plano e faturamento" nem existe para ela (404) até o dono ligar a cobrança.
 * Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_assin_existente_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

describe.skipIf(!URL_PG)("empresa que já existe, sem assinatura (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/assinatura/servidor");
  let regras: typeof import("@/lib/assinatura/regras");
  let plano: typeof import("@/lib/assinatura/plano-da-empresa");
  let avisos: typeof import("@/lib/assinatura/avisos-teste");
  let fimDesconto: typeof import("@/lib/assinatura/fim-do-desconto");
  let bloqueio: typeof import("@/lib/assinatura/bloqueio");
  let sessaoAtiva: typeof import("@/lib/sessao-ativa");
  let rota: typeof import("@/app/api/assinatura/route");

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    delete process.env.ASAAS_API_KEY;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    srv = await import("@/lib/assinatura/servidor");
    regras = await import("@/lib/assinatura/regras");
    plano = await import("@/lib/assinatura/plano-da-empresa");
    avisos = await import("@/lib/assinatura/avisos-teste");
    fimDesconto = await import("@/lib/assinatura/fim-do-desconto");
    bloqueio = await import("@/lib/assinatura/bloqueio");
    sessaoAtiva = await import("@/lib/sessao-ativa");
    rota = await import("@/app/api/assinatura/route");

    await prisma.empresa.createMany({ data: [
      { id: "eVelha", nome: "Refrigeração Antiga Ltda (fictícia)", cnpj: "33.444.555/0001-66", email: "a@antiga.exemplo" },
      { id: "eTeste", nome: "Clima Novo Ltda (fictícia)", cnpj: "12.345.678/0001-90", email: "c@novo.exemplo" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uVelha", empresaId: "eVelha", nome: "Sônia", email: "sonia@antiga.exemplo", senha: "x", role: "ADMIN" },
      { id: "uTeste", empresaId: "eTeste", nome: "Caio", email: "caio@novo.exemplo", senha: "x", role: "ADMIN" },
    ] });
    // Os planos do PR, com limites e recursos; um cupom; e uma empresa em teste e com desconto acabando, para os crons terem o que fazer
    await prisma.planoFrivo.createMany({ data: [
      { id: "pE", ordem: 1, nome: "Essencial", valorCentavos: 39700, diasTeste: 0, limiteTecnicos: 5, limiteUsuariosEscritorio: 3, frivoIa: false, licitacoes: false },
      { id: "pC", ordem: 2, nome: "Completo", valorCentavos: 69700, diasTeste: 30, limiteTecnicos: 15, frivoIa: true, licitacoes: true, limiteIaTeste: 5 },
    ] });
    await prisma.cupomFrivo.create({ data: { id: "k1", codigo: "FUNDADOR", diasTeste: 60, tipoDesconto: "PRECO_GARANTIDO", meses: 12, limiteUsos: 10 } });
    await prisma.assinaturaFrivo.create({ data: {
      empresaId: "eTeste", planoId: "pC", situacao: "TESTE", valorCentavos: 55760, valorCheioCentavos: 69700,
      testeDesde: new Date("2027-01-01T00:00:00Z"), testeAte: new Date("2027-01-30T00:00:00Z"), descontoAte: new Date("2027-02-05T00:00:00Z"),
    } });
  }, 180_000);

  afterAll(async () => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  const nadaCriado = async () => {
    expect(await prisma.assinaturaFrivo.count({ where: { empresaId: "eVelha" } })).toBe(0);
    expect(await prisma.cobrancaFrivo.count({ where: { empresaId: "eVelha" } })).toBe(0);
    expect(await prisma.assinaturaFrivoEvento.count({ where: { empresaId: "eVelha" } })).toBe(0);
    expect(await prisma.cupomFrivoUso.count({ where: { empresaId: "eVelha" } })).toBe(0);
  };

  it("sem aviso e sem trava: faixa vazia, sessão sem a marca de bloqueio, gravar passa", async () => {
    const agora = new Date("2027-01-27T13:00:00Z");
    const e = await srv.estadoDaEmpresa("eVelha", agora);
    expect(e.estado.fase).toBe("SEM_ASSINATURA");
    expect(regras.textoDaFaixa(e.estado, e.testeAte)).toBeNull();
    expect(fimDesconto.textoDoFimDoDesconto(e.fimDoDesconto, agora)).toBeNull();
    // A empresa em teste, no mesmo dia, vê a faixa (o teste é que é sensível, não a falta de linha)
    const t = await srv.estadoDaEmpresa("eTeste", agora);
    expect(regras.textoDaFaixa(t.estado, t.testeAte)).not.toBeNull();

    const token = await sessaoAtiva.conferirTokenAtivo({ id: "uVelha", empresaId: "eVelha", role: "ADMIN", permissoes: {} } as any, false);
    expect(token).not.toBeNull();
    expect(token!.assinaturaBloqueada).toBeFalsy();
    for (const [rotaApi, metodo] of [["/api/clientes", "POST"], ["/api/ordens-servico", "POST"], ["/api/acoes-massa", "POST"], ["/api/tecnicos/x", "PATCH"]] as const) {
      expect(bloqueio.decisaoAssinatura(rotaApi, metodo, token)).toBeNull();
    }
    await nadaCriado();
  });

  it("sem limite: vagas, Frivo IA, Licitações e o uso da IA como antes", async () => {
    expect(await plano.planoDaEmpresa("eVelha")).toBeNull();
    expect(plano.modulosForaDoPlano(null)).toEqual([]);
    expect(await plano.conferirVaga("eVelha", "tecnicos", 500)).toBeNull();
    expect(await plano.conferirVaga("eVelha", "usuarios", 500)).toBeNull();
    expect(await plano.conferirIaNoTeste("eVelha")).toBeNull();
    expect(await plano.iaNoTeste("eVelha")).toBeNull();
    const v = await plano.vagasDaEmpresa("eVelha");
    expect(v.tecnicos.limite).toBeNull();
    expect(v.usuarios.limite).toBeNull();
    await nadaCriado();
  });

  it("sem cobrança: os crons e a conferência no Asaas ligado não tocam nela; abrir a tela não cria assinatura", async () => {
    // O Asaas "de verdade" (chave fictícia; a rede é simulada): nenhum pedido pode citar a empresa sem assinatura
    process.env.ASAAS_API_KEY = "chave-ficticia-de-teste";
    const pedidos: { url: string; corpo: string }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
      pedidos.push({ url: String(url), corpo: String(init.body ?? "") });
      return new Response(JSON.stringify({ data: [], id: "x" }), { status: 200 });
    }));
    const enviar = vi.fn(async () => ({ ok: true }));
    try {
      for (const dia of ["2027-01-23", "2027-01-27", "2027-01-29", "2027-01-30", "2027-01-31", "2027-02-10"]) {
        const agora = new Date(`${dia}T13:00:00Z`);
        await avisos.avisarFimDoTeste(agora, enviar);
        await fimDesconto.avisarFimDoDesconto(agora, enviar);
        await srv.conferirAssinaturas();
      }
      // A empresa em teste recebeu os avisos; a sem assinatura, nenhum
      expect(enviar).toHaveBeenCalled();
      expect(enviar.mock.calls.every((c: any[]) => c[0] !== "eVelha" && c[1] !== "sonia@antiga.exemplo")).toBe(true);
      expect(pedidos.every((p) => !p.url.includes("eVelha") && !p.corpo.includes("eVelha") && !p.corpo.includes("33444555000166"))).toBe(true);
    } finally {
      delete process.env.ASAAS_API_KEY;
      vi.unstubAllGlobals();
    }

    // "Plano e faturamento" não existe para ela até o dono ligar a cobrança: ver, começar o teste e assinar dão 404
    sessao.atual = { user: { id: "uVelha", name: "Sônia", email: "sonia@antiga.exemplo", empresaId: "eVelha", role: "ADMIN", permissoes: {} } };
    const r = await rota.GET();
    expect(r.status).toBe(404);
    for (const corpo of [{ acao: "teste", planoId: "pC" }, { acao: "assinar", planoId: "pE", forma: "PIX" }, { acao: "aplicar-cupom", cupom: "FUNDADOR" }]) {
      const rp = await rota.POST(new Request("http://x/api/assinatura", { method: "POST", body: JSON.stringify(corpo) }) as any);
      expect(rp.status).toBe(404);
    }

    // No painel do dono: "Uso livre", sem plano, sem valor e fora do resumo
    const p = await srv.painelDoDono(new Date("2027-01-27T13:00:00Z"));
    expect(p.linhas.find((l) => l.empresaId === "eVelha")).toMatchObject({ fase: "SEM_ASSINATURA", planoNome: null, valorCentavos: null, cupom: null, proximoVencimento: null });
    expect(p.resumo).toMatchObject({ pagantes: 0, emTeste: 1, emAtraso: 0 });
    await nadaCriado();
  });
});
