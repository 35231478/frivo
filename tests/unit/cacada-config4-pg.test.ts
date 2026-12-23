/**
 * Caçada de defeitos das Configurações, 4ª volta (rotas reais, PostgreSQL real, Resend falso):
 *  - CF4-1: "E-mail de resposta" salvo vazio grava null (antes ""), e um "" já gravado não tira o "Responder para"
 *    de reserva (o do pedido, depois o e-mail da empresa);
 *  - CF4-2: remetente e e-mail de resposta precisam ser e-mail; os dias e o número de lembretes têm teto (antes
 *    99999999999 estourava a coluna e dava 500);
 *  - CF4-3: a cor do portal é #RRGGBB (antes "azul" gravava e o portal ficava sem a cor); as boas-vindas têm teto.
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/cacada-config4-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cacada_config4_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const resend = vi.hoisted(() => ({ enviados: [] as any[] }));
vi.mock("resend", () => ({
  Resend: class { emails = { send: async (m: any) => { resend.enviados.push(m); return { data: { id: "x" } }; } }; },
}));
const logar = () => {
  sessao.atual = { user: { id: "u1", name: "Ana", email: "u1@x.com", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Caçada das Configurações, 4ª volta (PostgreSQL real)", () => {
  let prisma: any;
  let rotaEmail: typeof import("@/app/api/email/config/route");
  let rotaConfig: typeof import("@/app/api/configuracoes/route");

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    rotaEmail = await import("@/app/api/email/config/route");
    rotaConfig = await import("@/app/api/configuracoes/route");
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictício", cnpj: "12.345.678/0001-90", email: "contato@clima-ficticio.test" } });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const put = async (rota: { PUT: (r: NextRequest) => Promise<Response> }, corpo: unknown) => {
    const r = await rota.PUT(new NextRequest("http://localhost/api/x", {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo),
    }));
    return { status: r.status, json: await r.json() };
  };

  it("CF4-1: o e-mail de resposta vazio grava null e o envio usa o de reserva", async () => {
    logar();
    const r = await put(rotaEmail, { ativo: true, apiKey: "re_teste", remetente: "avisos@clima-ficticio.test", nomeRemetente: "Clima", replyTo: "" });
    expect(r.status).toBe(200);
    expect((await prisma.emailConfig.findUnique({ where: { empresaId: "e1" } })).replyTo).toBeNull();

    // Um "" gravado antes desta correção também não pode tirar a reserva
    await prisma.emailConfig.update({ where: { empresaId: "e1" }, data: { replyTo: "" } });
    const { enviarEmail } = await import("@/lib/email");
    resend.enviados.length = 0;
    const comPedido = await enviarEmail("e1", { tipo: "teste", para: "cliente@x.test", variaveis: {}, responderPara: "comprador@clima-ficticio.test" });
    expect(comPedido.ok).toBe(true);
    expect(resend.enviados[0].replyTo).toBe("comprador@clima-ficticio.test");
    await enviarEmail("e1", { tipo: "teste", para: "cliente@x.test", variaveis: {} });
    expect(resend.enviados[1].replyTo).toBe("contato@clima-ficticio.test");
  });

  it("CF4-2: remetente e resposta precisam ser e-mail; dias e lembretes têm teto", async () => {
    logar();
    const remetente = await put(rotaEmail, { remetente: "contato" });
    expect(remetente.status).toBe(400);
    expect(remetente.json.erro).toBe("E-mail do remetente: e-mail inválido.");
    expect((await put(rotaEmail, { replyTo: "financeiro" })).json.erro).toBe("E-mail de resposta: e-mail inválido.");
    const dias = await put(rotaEmail, { diasLembreteVencimento: 99999999999 });
    expect(dias.status).toBe(400);
    expect(dias.json.erro).toBe("Use de 1 a 365 dias.");
    expect((await put(rotaEmail, { maxLembretesOrcamento: 50 })).status).toBe(400);
    expect((await prisma.emailConfig.findUnique({ where: { empresaId: "e1" } })).remetente).toBe("avisos@clima-ficticio.test");
    // O que é válido continua passando, com espaços aparados
    expect((await put(rotaEmail, { replyTo: " financeiro@clima-ficticio.test ", diasLembreteVencimento: 3, maxLembretesOrcamento: 3 })).status).toBe(200);
    expect((await prisma.emailConfig.findUnique({ where: { empresaId: "e1" } })).replyTo).toBe("financeiro@clima-ficticio.test");
  });

  it("CF4-3: a cor do portal é #RRGGBB e as boas-vindas têm teto", async () => {
    logar();
    const cor = await put(rotaConfig, { portalCorPrimaria: "azul" });
    expect(cor.status).toBe(400);
    expect(cor.json.erro).toBe("Cor do portal: use o formato #RRGGBB.");
    expect((await put(rotaConfig, { portalBoasVindas: "x".repeat(1001) })).status).toBe(400);
    expect((await put(rotaConfig, { portalCorPrimaria: "#0E7490", portalBoasVindas: "Bem-vindo" })).status).toBe(200);
    const c = await prisma.configuracao.findUnique({ where: { empresaId: "e1" } });
    expect(c.portalCorPrimaria).toBe("#0E7490");
    // Sem cor (null) continua valendo: o portal usa a de fábrica
    expect((await put(rotaConfig, { portalCorPrimaria: null })).status).toBe(200);
  });
});
