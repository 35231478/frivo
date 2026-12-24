/**
 * ROTINAS em PostgreSQL real (docs/rotinas/README.md):
 *  - trava: a segunda rodada da mesma rotina, ao mesmo tempo, fica PULADA e registrada; a trava vencida é tomada;
 *  - registro: cada rodada deixa a linha (situação, duração, resumo) e o estado por empresa;
 *  - nova tentativa com limite: falha passageira tenta 3 vezes, falha de dado tenta 1 vez;
 *  - isolamento: uma empresa que falha não para as outras; empresa inativa fica de fora;
 *  - aviso ao administrador: a falha vira aviso com o que fazer e some quando a rotina volta a dar certo;
 *  - aviso de fora (registrarAviso), marca do dia (sem repetir) e a retomada dos efeitos da NFS-e;
 *  - a rota do cron segue recusando sem o CRON_SECRET; a tela do dono recusa quem não é dono.
 * Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_rotinas_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const h = vi.hoisted(() => ({ sessao: null as any, redirecionou: null as string | null }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => h.sessao) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => { h.redirecionou = url; throw new Error(`NEXT_REDIRECT ${url}`); },
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
}));

describe.skipIf(!URL_PG)("rotinas (PostgreSQL real)", () => {
  let prisma: typeof import("@/lib/prisma").prisma;
  let r: typeof import("@/lib/rotinas/servidor");

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    r = await import("@/lib/rotinas/servidor");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e1@x.com" },
      { id: "e2", nome: "Frio Bom", cnpj: "98765432000110", email: "e2@x.com" },
      { id: "e3", nome: "Inativa", cnpj: "11111111000191", email: "e3@x.com", ativo: false },
    ] });
  }, 120_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    await prisma.rotinaExecucao.deleteMany();
    await prisma.rotinaEstado.deleteMany();
    await prisma.rotinaTrava.deleteMany();
    await prisma.rotinaMarca.deleteMany();
    h.sessao = null; h.redirecionou = null;
  });

  it("registra a rodada que deu certo, com duração e resultado", async () => {
    const rodada = await r.executarRotina("municipios", async () => ({ atualizados: 3 }));
    expect(rodada).toMatchObject({ situacao: "OK", resultado: { atualizados: 3 } });
    const linhas = await prisma.rotinaExecucao.findMany();
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toMatchObject({ rotina: "municipios", situacao: "OK", empresaId: null, origem: "AGENDADA" });
    expect(linhas[0].terminadaEm).not.toBeNull();
    expect(linhas[0].duracaoMs).toBeGreaterThanOrEqual(0);
    // a trava é solta no fim
    expect(await prisma.rotinaTrava.count()).toBe(0);
  });

  it("duas rodadas juntas: a segunda fica PULADA e registrada; a trava vencida é tomada", async () => {
    let soltar!: () => void;
    const presa = new Promise<void>((ok) => { soltar = ok; });
    const primeira = r.executarRotina("arts", async () => { await presa; return { enviados: 1 }; });
    await new Promise((ok) => setTimeout(ok, 50));
    const segunda = await r.executarRotina("arts", async () => ({ enviados: 99 }));
    expect(segunda.situacao).toBe("PULADA");
    soltar();
    expect((await primeira).situacao).toBe("OK");
    const sit = (await prisma.rotinaExecucao.findMany({ orderBy: { iniciadaEm: "asc" } })).map((l) => l.situacao).sort();
    expect(sit).toEqual(["OK", "PULADA"]);

    // A rodada que morreu no meio deixa a trava; depois do prazo, a próxima toma
    await prisma.rotinaTrava.create({ data: { rotina: "arts", dono: "morta", ate: new Date(Date.now() - 1000) } });
    expect((await r.executarRotina("arts", async () => ({}))).situacao).toBe("OK");
  });

  it("nova tentativa com limite: passageira tenta 3 vezes; dado inválido, 1 vez", async () => {
    let n = 0;
    await expect(r.comNovaTentativa(async () => { n++; throw Object.assign(new Error("fetch failed"), { code: "ECONNRESET" }); })).rejects.toMatchObject({ tentativas: 3 });
    expect(n).toBe(3);
    n = 0;
    await expect(r.comNovaTentativa(async () => { n++; throw new Error("CNPJ do tomador inválido"); })).rejects.toMatchObject({ tentativas: 1 });
    expect(n).toBe(1);
    n = 0;
    const ok = await r.comNovaTentativa(async () => { n++; if (n < 2) throw Object.assign(new Error("Serviço indisponível"), { status: 503 }); return "feito"; });
    expect(ok).toEqual({ valor: "feito", tentativas: 2 });
  });

  it("uma empresa que falha não para as outras; empresa inativa fica de fora; a falha vira aviso com o que fazer", async () => {
    const rodou: string[] = [];
    const rodada = await r.executarRotina("regua-cobranca", (ctx) => ctx.porEmpresa(["e1", "e2", "e3"], async (id) => {
      rodou.push(id);
      if (id === "e1") throw new Error("401 Unauthorized: credencial recusada");
      return 1;
    }));
    expect(rodou).toEqual(["e1", "e2"]);
    // A rodada segue (200 para o agendador, sem repetir o que deu certo); o registro fica FALHOU com a empresa
    expect(rodada).toMatchObject({ situacao: "OK", falhas: [expect.objectContaining({ empresaId: "e1", tentativas: 1 })] });
    const linha = await prisma.rotinaExecucao.findFirstOrThrow();
    expect(linha.situacao).toBe("FALHOU");
    expect(JSON.stringify(linha.resumo)).toContain("e1");

    const avisos = await r.avisosDeRotinas("e1");
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatchObject({ rotina: "regua-cobranca", vezes: 1 });
    expect(r.textoDoAviso(avisos[0])).toMatch(/Credencial recusada\./);
    expect(await r.avisosDeRotinas("e2")).toEqual([]);

    // Falhou de novo: "2 vezes seguidas"; depois deu certo: o aviso some
    await r.executarRotina("regua-cobranca", (ctx) => ctx.porEmpresa(["e1"], async () => { throw new Error("401 Unauthorized"); }));
    expect(r.textoDoAviso((await r.avisosDeRotinas("e1"))[0])).toContain("2 vezes seguidas");
    await r.executarRotina("regua-cobranca", (ctx) => ctx.porEmpresa(["e1"], async () => 1));
    expect(await r.avisosDeRotinas("e1")).toEqual([]);
  });

  it("falhaNaRotina/acertoNaRotina: o laço que já isola a empresa marca o estado dentro da rodada", async () => {
    await r.executarRotina("ocorrencias", async () => {
      await r.falhaNaRotina("e2", new Error("timeout ao enviar"));
      await r.acertoNaRotina("e1");
      return {};
    });
    expect((await prisma.rotinaExecucao.findFirstOrThrow()).situacao).toBe("FALHOU");
    expect((await r.avisosDeRotinas("e2"))[0].motivo).toMatch(/fora do ar/);
    // fora de uma rodada não faz nada (nunca derruba)
    await r.falhaNaRotina("e1", new Error("x"));
    expect(await r.avisosDeRotinas("e1")).toEqual([]);
  });

  it("a mensagem guardada nunca leva segredo", () => {
    expect(r.mensagemDoErro(new Error("Authorization: Bearer abc.def-ghi recusado"))).toBe("Authorization: Bearer *** recusado");
    expect(r.mensagemDoErro(new Error("GET https://api.x.com/v1?token=s3cr3t&p=1"))).toBe("GET https://api.x.com/v1?token=***&p=1");
  });

  it("aviso de fora: a falha fica no estado da empresa e no histórico; o próximo que dá certo limpa", async () => {
    await r.registrarAviso("aviso-plugnotas", "e1", { ok: false, erro: new Error("O PlugNotas não respondeu à consulta (fora do ar ou lento).") });
    await r.registrarAviso("aviso-whatsapp", null, { ok: false, erro: new Error("corpo inválido") });
    expect(await prisma.rotinaExecucao.count({ where: { origem: "AVISO" } })).toBe(2);
    expect((await r.avisosDeRotinas("e1")).map((a) => a.rotina)).toEqual(["aviso-plugnotas"]);
    await r.registrarAviso("aviso-plugnotas", "e1", { ok: true });
    expect(await r.avisosDeRotinas("e1")).toEqual([]);
  });

  it("marca do dia: reservada uma vez; devolvida, pode reservar de novo", async () => {
    expect(await r.reservarMarca("ocorrencias", "e1", "resumo-2027-07-01")).toBe(true);
    expect(await r.reservarMarca("ocorrencias", "e1", "resumo-2027-07-01")).toBe(false);
    expect(await r.reservarMarca("ocorrencias", "e2", "resumo-2027-07-01")).toBe(true);
    await r.devolverMarca("ocorrencias", "e1", "resumo-2027-07-01");
    expect(await r.reservarMarca("ocorrencias", "e1", "resumo-2027-07-01")).toBe(true);
  });

  it("NFS-e: os efeitos marcados como pendentes há mais de 2 min são retomados pela reconciliação", async () => {
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Condomínio Jardim", cpfCnpj: "11.222.333/0001-81" } });
    const base = { empresaId: "e1", clienteId: "c1", origem: "AVULSA", ambiente: "HOMOLOGACAO", grupo: "g1", valorServicos: 100, discriminacao: "Serviço", tomadorCpfCnpj: "11222333000181", tomadorNome: "Condomínio Jardim", status: "CONCLUIDO", efeitosPendentes: true };
    await prisma.notaFiscal.create({ data: { ...base, id: "nVelha" } });
    await prisma.notaFiscal.create({ data: { ...base, id: "nNova", grupo: "g2" } });
    await prisma.$executeRawUnsafe(`UPDATE "notas_fiscais" SET "atualizado_em" = NOW() - INTERVAL '10 minutes' WHERE id = 'nVelha'`);
    const { retomarEfeitosPendentes } = await import("@/lib/nfse/webhook-server");
    expect(await retomarEfeitosPendentes({ empresaId: "e1" })).toBe(1);
    const [velha, nova] = await Promise.all([prisma.notaFiscal.findUniqueOrThrow({ where: { id: "nVelha" } }), prisma.notaFiscal.findUniqueOrThrow({ where: { id: "nNova" } })]);
    expect(velha.efeitosPendentes).toBe(false);
    // a recente pode estar com a gravação em andamento: espera
    expect(nova.efeitosPendentes).toBe(true);
  });

  it("a rota do cron segue recusando sem o CRON_SECRET (e não registra rodada)", async () => {
    process.env.CRON_SECRET = "segredo-de-teste-123";
    const mod = await import("@/app/api/cron/municipios/route");
    const res: Response = await mod.GET(new NextRequest("https://app.exemplo.com/api/cron/municipios", { headers: { authorization: "Bearer errado" } }));
    expect(res.status).toBe(401);
    expect(await prisma.rotinaExecucao.count()).toBe(0);
  });

  it("a tela do dono: recusa quem não é dono do Frivo; o dono vê todas as rotinas do catálogo", async () => {
    h.sessao = { user: { id: "u1", empresaId: "e1", role: "ADMIN", permissoes: {} } };
    const pagina = (await import("@/app/(dashboard)/admin/rotinas/page")).default;
    await expect(pagina()).rejects.toThrow(/NEXT_REDIRECT/);
    expect(h.redirecionou).toBe("/sem-permissao");

    await r.executarRotina("arts", (ctx) => ctx.porEmpresa(["e2"], async () => { throw new Error("SMTP recusou"); }));
    const linhas = await r.painelDasRotinas();
    const { ROTINAS } = await import("@/lib/rotinas/catalogo");
    expect(linhas.map((l) => l.id).sort()).toEqual(Object.keys(ROTINAS).sort());
    const arts = linhas.find((l) => l.id === "arts")!;
    expect(arts.ultima?.situacao).toBe("FALHOU");
    expect(arts.falhas).toEqual([expect.objectContaining({ empresa: "Frio Bom", erro: "SMTP recusou" })]);
  });

  it("a rodada que caiu inteira, sem empresa, conta como falha na tela do dono", async () => {
    await expect(r.executarRotina("municipios", async () => { throw new Error("O IBGE não respondeu"); })).resolves.toMatchObject({ situacao: "FALHOU" });
    const caiu = (await r.painelDasRotinas()).find((l) => l.id === "municipios")!;
    expect([caiu.ultima?.situacao, caiu.ultima?.erro]).toEqual(["FALHOU", "O IBGE não respondeu"]);
    expect(caiu.falhas).toEqual([expect.objectContaining({ empresa: "Rodada inteira", vezes: 1 })]);
    // Deu certo depois: sai
    await r.executarRotina("municipios", async () => ({ ok: true }));
    expect((await r.painelDasRotinas()).find((l) => l.id === "municipios")!.falhas).toEqual([]);
  });
});
