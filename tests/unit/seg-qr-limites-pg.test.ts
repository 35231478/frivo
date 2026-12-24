/**
 * SEG-14 (varredura de segurança), num PostgreSQL real: o chamado pelo QR com teto de corpo e limite por etiqueta.
 *  - corpo acima de 6 MB: 413, sem criar OS (antes: as fotos em base64 entravam sem teto no corpo);
 *  - sem login, no máximo 20 chamados por etiqueta em 24 horas, mesmo trocando de IP; o 21º recebe 429;
 *  - o contato logado no portal continua abrindo chamado pela etiqueta cheia;
 *  - o chamado normal, com fotos reduzidas, continua passando.
 *
 *   PG_TESTE_URL="postgresql://..." npx vitest run tests/unit/seg-qr-limites-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_seg_qr_lim_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessaoPortal = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => sessaoPortal.atual) }));
// O chamado agenda o aviso para depois da resposta (after). Aqui ele fica guardado, para a limpeza esperar: apagar o
// schema com um aviso ainda gravando dá deadlock no PostgreSQL
const depoisDaResposta = vi.hoisted(() => [] as Promise<unknown>[]);
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (fn: () => Promise<unknown>) => { depoisDaResposta.push(fn()); },
}));

vi.setConfig({ testTimeout: 120_000 });

const PNG_1x1 = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
// Um "PNG" de ~1,1 MB (o cabeçalho certo e o resto zeros): passa na conferência do tipo, foto por foto
const pngGrande = () => {
  const png = Buffer.from(PNG_1x1.split(",")[1], "base64");
  return `data:image/png;base64,${Buffer.concat([png, Buffer.alloc(1_100_000)]).toString("base64")}`;
};
const foto = (nome: string, conteudo = PNG_1x1) => ({ nome, tipo: "image/png", tamanho: 100, conteudo });

describe.skipIf(!URL_PG)("SEG-14: chamado pelo QR com teto de corpo e limite por etiqueta (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Gestor", email: "g@x.com", senha: "hash", role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "11.111.111/0001-11", portalAtivo: true } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" } });
    await prisma.equipamento.createMany({ data: [
      { id: "eq1", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Daikin", modelo: "FTX" },
      { id: "eq2", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "Dual" },
    ] });
    await prisma.qrcode.createMany({ data: [
      { id: "qr1", empresaId: "e1", codigo: "QR-001", equipamentoId: "eq1", tokenPublico: "tok-cheia" },
      { id: "qr2", empresaId: "e1", codigo: "QR-002", equipamentoId: "eq2", tokenPublico: "tok-corpo" },
    ] });
    await prisma.contatoCliente.create({ data: { id: "ct1", empresaId: "e1", clienteId: "c1", nome: "Maria", email: "maria@hospital.com", ativo: true } });
  }, 240_000);

  afterAll(async () => {
    await Promise.allSettled(depoisDaResposta);
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const chamar = async (token: string, corpo: unknown, ip: string) => {
    const { POST } = await import("@/app/api/qr/[token]/chamado/route");
    const res = await POST(
      new NextRequest(`http://localhost/api/qr/${token}/chamado`, {
        method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": ip }, body: JSON.stringify(corpo),
      }),
      { params: Promise.resolve({ token }) },
    );
    return { status: res.status, json: await res.json() };
  };
  const base = { tipo: "CHAMADO", nome: "Visitante", telefone: "(62) 99999-0000", descricao: "Equipamento pingando muito na recepção" };
  const osDoEquip = (equipamentoId: string) => prisma.ordemServico.count({ where: { equipamentoId } });

  it("corpo acima de 6 MB: 413, sem criar OS; o chamado com fotos reduzidas continua passando", async () => {
    const grande = Array.from({ length: 6 }, (_, i) => foto(`f${i}.png`, pngGrande()));
    expect(JSON.stringify({ ...base, fotos: grande }).length).toBeGreaterThan(6 * 1024 * 1024);
    const r = await chamar("tok-corpo", { ...base, fotos: grande }, "10.3.0.1");
    expect(r.status).toBe(413);
    expect(r.json.erro).toMatch(/tamanho permitido/);
    expect(await osDoEquip("eq2")).toBe(0);

    const normal = await chamar("tok-corpo", { ...base, fotos: [foto("a.png"), foto("b.png")] }, "10.3.0.2");
    expect(normal.status).toBe(201);
    expect(await osDoEquip("eq2")).toBe(1);
  });

  it("sem login: 20 chamados por etiqueta em 24 horas, mesmo de IPs diferentes; o 21º recebe 429; o logado continua", async () => {
    for (let i = 0; i < 20; i++) {
      const r = await chamar("tok-cheia", { ...base, descricao: `${base.descricao} ${i + 1}` }, `10.4.0.${i + 1}`);
      expect(r.status, `chamado ${i + 1}`).toBe(201);
    }
    const r21 = await chamar("tok-cheia", base, "10.4.1.1");
    expect(r21.status).toBe(429);
    expect(r21.json.erro).toMatch(/muitos chamados hoje/);
    expect(await osDoEquip("eq1")).toBe(20);
    // Um aviso por chamado criado: é o que a limpeza espera
    expect(depoisDaResposta.length).toBeGreaterThanOrEqual(20);

    // A outra etiqueta não é afetada
    expect((await chamar("tok-corpo", { ...base, descricao: "Outro problema no aparelho" }, "10.4.1.2")).status).toBe(201);

    // O contato logado no portal do cliente continua abrindo pela etiqueta cheia
    sessaoPortal.atual = { user: { id: "ct1", empresaId: "e1", clienteId: "c1", permissoes: { abrirChamados: true } } };
    try {
      const logado = await chamar("tok-cheia", { tipo: "CHAMADO", nome: "Maria", descricao: "Equipamento pingando muito na recepção" }, "10.4.1.3");
      expect(logado.status).toBe(201);
    } finally { sessaoPortal.atual = null; }
  });
});

describe("SEG-14: leitura do corpo com teto", () => {
  it("para sem Content-Length (corpo em pedaços) assim que passa do teto; JSON inválido não é 'grande'", async () => {
    const { lerJsonLimitado } = await import("@/lib/publico/corpo-limitado");
    const pedaco = new Uint8Array(1024).fill(32);
    let enviados = 0;
    const fluxo = new ReadableStream<Uint8Array>({
      pull(c) { enviados++; if (enviados > 100) c.close(); else c.enqueue(pedaco); },
    });
    const semTamanho = new Request("http://x/", { method: "POST", body: fluxo, duplex: "half" } as RequestInit);
    expect(semTamanho.headers.get("content-length")).toBeNull();
    expect(await lerJsonLimitado(semTamanho, 10 * 1024)).toEqual({ ok: false, grande: true });
    expect(enviados).toBeLessThan(20);

    const declarado = new Request("http://x/", { method: "POST", body: "{}", headers: { "content-length": String(50 * 1024) } });
    expect(await lerJsonLimitado(declarado, 10 * 1024)).toEqual({ ok: false, grande: true });

    expect(await lerJsonLimitado(new Request("http://x/", { method: "POST", body: "{ruim" }), 1024)).toEqual({ ok: false, grande: false });
    expect(await lerJsonLimitado(new Request("http://x/", { method: "POST", body: '{"a":1}' }), 1024)).toEqual({ ok: true, json: { a: 1 } });
  });
});
