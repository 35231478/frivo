/**
 * Frivo IA, custo e limite por empresa, em PostgreSQL real e com o modelo simulado (nada sai para a rede):
 *  - o gasto do mês soma o chat e a leitura de foto, só da empresa e só do mês de Brasília;
 *  - 80%: aviso na resposta e no sino de quem gerencia, uma vez; 100%: nada vai ao modelo e o cartão pronto segue;
 *  - a falha depois de uma consulta conta no gasto; o XML da nota e a regra do "Contar" seguem no limite;
 *  - o dono do Frivo muda o limite de uma empresa; ninguém mais muda.
 * Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ia_limite_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-15T15:00:00Z");

const sessao = vi.hoisted(() => ({ atual: null as any }));
const modelo = vi.hoisted(() => ({ chamadas: 0, responder: null as null | (() => unknown) }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@anthropic-ai/sdk", async (orig) => {
  const real = (await orig<any>()).default;
  class Falso extends real {
    constructor() {
      super({ apiKey: "ficticia" });
      const create = async () => { modelo.chamadas++; return modelo.responder!(); };
      (this as any).beta = { messages: { create } };
      (this as any).messages = { create };
    }
  }
  return { default: Falso };
});

const resposta = (texto: string, entrada = 1000) => ({ model: "claude-opus-5-5", stop_reason: "end_turn", usage: { input_tokens: entrada, output_tokens: 100 }, content: [{ type: "text", text: texto }] });
const como = (id: string, empresaId: string, role = "ADMIN") => { sessao.atual = { user: { id, name: id, email: `${id}@ficticio.exemplo`, empresaId, role, permissoes: {} } }; };

describe.skipIf(!URL_PG)("limite de gasto da Frivo IA (PostgreSQL real)", () => {
  let prisma: any;
  let lim: typeof import("@/lib/ia/limite-server");
  let chat: typeof import("@/app/api/ia/chat/route");
  const usar = (empresaId: string, custoUsd: number, extra: object = {}) =>
    prisma.iaUso.create({ data: { empresaId, usuarioId: "uA", modelo: "m", pergunta: "x", sucesso: true, custoUsd, criadoEm: AGORA, ...extra } });
  const limitar = (empresaId: string, v: number | null) =>
    prisma.configuracao.upsert({ where: { empresaId }, create: { empresaId, iaLimiteMensalUsd: v }, update: { iaLimiteMensalUsd: v } });
  const perguntar = (pergunta = "Quantas OS abertas?") => chat.POST(new NextRequest("http://localhost/api/ia/chat", { method: "POST", body: JSON.stringify({ pergunta }) }));
  const sinos = (empresaId: string) => prisma.pushEnvio.findMany({ where: { empresaId, tipo: "IA_LIMITE" }, orderBy: { criadoEm: "asc" } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    vi.useFakeTimers({ toFake: ["Date"], now: AGORA });
    vi.stubEnv("ANTHROPIC_API_KEY", "chave-ficticia");
    ({ prisma } = await import("@/lib/prisma"));
    // A linha de uso nasce com a hora do relógio do teste: sem isto, o Prisma grava a hora real e, fora de dezembro/2026, ela cai em outro mês
    const criar = prisma.iaUso.create.bind(prisma.iaUso);
    prisma.iaUso.create = (args: any) => criar({ ...args, data: { criadoEm: new Date(), ...args.data } });
    lim = await import("@/lib/ia/limite-server");
    chat = await import("@/app/api/ia/chat/route");
    await prisma.empresa.createMany({ data: [
      { id: "eA", nome: "Clima Norte (fictícia)", cnpj: "12.345.678/0001-90", email: "a@a.exemplo" },
      { id: "eB", nome: "Frio Sul (fictícia)", cnpj: "98.765.432/0001-10", email: "b@b.exemplo" },
    ] });
    await prisma.empresaModulo.createMany({ data: ["eA", "eB"].map((empresaId) => ({ empresaId, modulo: "frivoIa", ativo: true })) });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "eA", nome: "Ana", email: "ana@a.exemplo", senha: "x", role: "ADMIN" },
      { id: "uT", empresaId: "eA", nome: "Tiago", email: "tiago@a.exemplo", senha: "x", role: "TECNICO" },
      { id: "uB", empresaId: "eB", nome: "Beto", email: "beto@b.exemplo", senha: "x", role: "ADMIN" },
    ] });
  }, 180_000);
  beforeEach(async () => {
    for (const t of ["iaUso", "usoServicoFrivo", "pushEnvio"]) await prisma[t].deleteMany();
    await prisma.configuracao.updateMany({ data: { iaLimiteMensalUsd: null } });
    modelo.chamadas = 0; modelo.responder = () => resposta("Nenhuma OS aberta.");
    como("uA", "eA");
  });
  afterAll(async () => {
    vi.useRealTimers(); vi.unstubAllEnvs();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("o gasto do mês: chat e leitura de foto, só desta empresa e só deste mês de Brasília", async () => {
    await usar("eA", 1.25); await usar("eA", 0.75, { origem: "manual", sucesso: false });
    await usar("eB", 30);
    await usar("eA", 99, { criadoEm: new Date("2026-12-01T02:59:59Z") }); // ainda 30/11 em Brasília
    await usar("eA", 0.5, { criadoEm: new Date("2026-12-01T03:00:00Z") });
    await prisma.usoServicoFrivo.createMany({ data: [
      { empresaId: "eA", item: "leitura-foto", tokensEntrada: 500_000, tokensSaida: 0, criadoEm: AGORA }, // US$ 2,00
      { empresaId: "eA", item: "email-frivo", tokensEntrada: 9_000_000, criadoEm: AGORA },
    ] });
    expect(await lim.gastoDoMes("eA")).toBeCloseTo(4.5, 6);
    expect(await lim.estadoDoLimite("eA")).toMatchObject({ limiteUsd: 50, proprio: false, pct: 9, fase: "livre", volta: "01/01" });
    expect((await lim.limitesDeTodas(["eA", "eB"])).get("eB")).toMatchObject({ usadoUsd: 30, pct: 60 });
  });

  it("80%: a resposta sai com o aviso; o sino de quem gerencia recebe um, e só um", async () => {
    await limitar("eA", 10); await usar("eA", 7.999);
    expect((await (await perguntar()).json()).limite).toEqual({ fase: "aviso", texto: "Frivo IA em 80% do limite do mês, que recomeça em 01/01." });
    await perguntar();
    const s = await sinos("eA");
    expect(s.map((x: any) => [x.usuarioId, x.titulo, x.url])).toEqual([["uA", "Frivo IA em 80% do limite do mês", "/configuracoes/frivo-ia"]]);
    expect(await sinos("eB")).toEqual([]);
  });

  it("100%: nada vai ao modelo, a mensagem diz quando volta, o sino avisa e a outra empresa segue", async () => {
    await limitar("eA", 10); await usar("eA", 9.999);
    expect((await perguntar()).status).toBe(200); // a última que coube
    expect(modelo.chamadas).toBe(1);
    const r = await perguntar();
    expect(r.status).toBe(429);
    const acabou = "Limite do mês da Frivo IA atingido. Volta em 01/01. As telas do sistema seguem normais.";
    expect(await r.json()).toEqual({ erro: acabou, limite: { fase: "acabou", texto: acabou } });
    expect(modelo.chamadas).toBe(1);
    expect((await (await chat.GET()).json()).limite.fase).toBe("acabou");
    expect((await sinos("eA")).map((x: any) => x.titulo)).toEqual(["Limite do mês da Frivo IA atingido"]);
    expect(await lim.conferirLimiteIa("eA", { automatica: true })).toBe(acabou);
    como("uB", "eB");
    expect((await perguntar()).status).toBe(200);
  });

  it("virou o mês em Brasília: volta sozinha", async () => {
    await limitar("eA", 10); await usar("eA", 12);
    expect((await lim.estadoDoLimite("eA", new Date("2027-01-01T02:59:59Z"))).fase).toBe("acabou");
    expect(await lim.estadoDoLimite("eA", new Date("2027-01-01T03:00:00Z"))).toMatchObject({ fase: "livre", pct: 0, volta: "01/02" });
  });

  it("a falha depois de uma consulta entra no gasto; sem custo, não", async () => {
    let vez = 0;
    modelo.responder = () => {
      if (vez++ === 0) return { ...resposta("", 1_000_000), stop_reason: "tool_use", content: [{ type: "tool_use", id: "t1", name: "nao_existe", input: {} }] };
      throw Object.assign(new Error("caiu"), { status: 500 });
    };
    expect((await perguntar()).status).toBeGreaterThanOrEqual(500);
    expect(await prisma.iaUso.findFirst({ where: { empresaId: "eA" } })).toMatchObject({ sucesso: false, tokensEntrada: 1_000_000 });
    expect(await lim.gastoDoMes("eA")).toBeGreaterThan(3.9);
  });

  it("no limite: a leitura de foto para, o XML da nota segue e o limite sem banco não derruba ninguém", async () => {
    await limitar("eA", 0);
    const { chamarClaude } = await import("@/lib/ocr-ia");
    await expect(chamarClaude("p", {}, { mediaType: "image/jpeg", base64: "x" } as never, "eA")).rejects.toMatchObject({ status: 429, message: expect.stringMatching(/Limite do mês/) });
    expect(modelo.chamadas).toBe(0);
    const rota = await import("@/app/api/contas-pagar/ler-documento/route");
    const enviar = (nome: string, tipo: string, corpo: BlobPart) => {
      const f = new FormData(); f.append("arquivo", new File([corpo], nome, { type: tipo }));
      return rota.POST(new NextRequest("http://localhost/api/contas-pagar/ler-documento", { method: "POST", body: f }));
    };
    const foto = await enviar("nota.pdf", "application/pdf", "%PDF-1.4 ficticio");
    expect([foto.status, (await foto.json()).erro]).toEqual([429, "Limite do mês da Frivo IA atingido. Volta em 01/01. As telas do sistema seguem normais."]);
    // O XML é lido pelo sistema: a recusa aqui é do conteúdo do XML, nunca do limite
    const xml = await enviar("nota.xml", "text/xml", "<nfeProc></nfeProc>");
    expect((await xml.json()).erro).not.toMatch(/Limite/);
    const agrupar = prisma.iaUso.groupBy;
    prisma.iaUso.groupBy = async () => { throw new Error("banco fora"); };
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await lim.conferirLimiteIa("eA")).toBeNull();
    prisma.iaUso.groupBy = agrupar;
  });

  it("só o dono do Frivo muda o limite; vazio volta ao padrão; aumentar avisa de novo em 80%", async () => {
    const rota = await import("@/app/api/admin/assinaturas/custos/limite-ia/[empresaId]/route");
    const { painelCustos } = await import("@/lib/custos/servidor");
    const mudar = (valor: string, empresaId = "eA") => rota.PUT(new NextRequest("http://localhost/x", { method: "PUT", body: JSON.stringify({ valor }) }), { params: Promise.resolve({ empresaId }) });
    expect((await mudar("20")).status).toBeGreaterThanOrEqual(403);
    expect((await prisma.configuracao.findUnique({ where: { empresaId: "eA" } })).iaLimiteMensalUsd).toBeNull();
    como("uDono", "eA", "SUPER_ADMIN");
    expect((await mudar("abc")).status).toBe(400);
    expect((await mudar("20", "naoExiste")).status).toBe(404);
    expect((await mudar("12,50")).status).toBe(200);
    await usar("eA", 11);
    const linha = (await painelCustos("2026-12", AGORA)).linhas.find((l) => l.empresaId === "eA")!;
    expect(linha.limiteIa).toMatchObject({ limiteUsd: 12.5, proprio: true, usadoUsd: 11, pct: 88, fase: "aviso" });
    expect((await painelCustos("2026-11", AGORA)).linhas[0].limiteIa).toBeNull();
    await lim.avisarLimiteIa("eA"); await lim.avisarLimiteIa("eA");
    await mudar("13"); await lim.avisarLimiteIa("eA");
    expect(await sinos("eA")).toHaveLength(2);
    await mudar("");
    expect(await lim.estadoDoLimite("eA")).toMatchObject({ limiteUsd: 50, proprio: false });
    expect((await prisma.assinaturaFrivoEvento.findMany({ where: { empresaId: "eA", tipo: "LIMITE_IA" }, orderBy: { criadoEm: "asc" } })).map((e: any) => e.descricao))
      .toEqual(["Limite da Frivo IA: US$ 12,50 por mês.", "Limite da Frivo IA: US$ 13,00 por mês.", "Limite da Frivo IA: US$ 50,00 por mês (padrão)."]);
  });
});
