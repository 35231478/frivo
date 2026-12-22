/**
 * Caçada de configurações C-8: o logo do portal (Configurações › Portal) passa pela PUT geral de Configurações.
 * Antes, ela aceitava qualquer texto (um link externo, um HTML, uma imagem de 20 MB) e o portal abria isso em toda
 * página do cliente. Agora: só imagem (tipo pelos bytes), até 1 MB; o logo já gravado volta igual e passa; tirar o logo
 * continua valendo. Prisma real, PostgreSQL real, dados fictícios.
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/portal-logo-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { URL_PG, bancoDeTeste, logarComo } from "../util/modulos-pg";
import { erroDoArquivoDeLogo, MSG_PORTAL_LOGO_TAMANHO, MSG_PORTAL_LOGO_TIPO } from "@/lib/portal/logo";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 90_000 });

// PNG de 1×1 (cabeçalho real)
const PNG_1PX = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

describe("erroDoArquivoDeLogo (a tela confere antes de ler o arquivo)", () => {
  it("PNG pequeno passa; HEIC, SVG e PDF não; acima de 1 MB não", () => {
    expect(erroDoArquivoDeLogo({ type: "image/png", size: 50_000 })).toBeNull();
    expect(erroDoArquivoDeLogo({ type: "image/heic", size: 50_000 })).toBe(MSG_PORTAL_LOGO_TIPO);
    expect(erroDoArquivoDeLogo({ type: "image/svg+xml", size: 500 })).toBe(MSG_PORTAL_LOGO_TIPO);
    expect(erroDoArquivoDeLogo({ type: "application/pdf", size: 500 })).toBe(MSG_PORTAL_LOGO_TIPO);
    expect(erroDoArquivoDeLogo({ type: "image/jpeg", size: 1024 * 1024 + 1 })).toBe(MSG_PORTAL_LOGO_TAMANHO);
  });
});

describe.skipIf(!URL_PG)("Configurações › Portal: o logo (PostgreSQL real; caçada C-8)", () => {
  const banco = bancoDeTeste("teste_portal_logo");
  let prisma: any;

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Teste Um", cnpj: "11111111000111", email: "e1@ficticio.test" } });
    await prisma.usuario.create({ data: { id: "uAdmin", empresaId: "e1", nome: "Admin Um", email: "a1@ficticio.test", senha: "x", role: "ADMIN" } });
  });
  afterAll(() => banco.descer());

  async function salvar(portalLogo: unknown) {
    const { PUT } = await import("@/app/api/configuracoes/route");
    const r = await PUT(new NextRequest("http://localhost/api/configuracoes", {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ portalLogo }),
    }));
    return { status: r.status, json: await r.json() };
  }
  const gravado = async () => (await prisma.configuracao.findUnique({ where: { empresaId: "e1" }, select: { portalLogo: true } }))?.portalLogo ?? null;

  it("imagem pequena grava com o tipo dos bytes; link, HTML disfarçado e imagem grande: 400 sem gravar; tirar o logo vale", async () => {
    logarComo(sessao);
    // o prefixo diz JPEG, os bytes são PNG: grava como PNG
    const ok = await salvar(`data:image/jpeg;base64,${PNG_1PX}`);
    expect(ok.status, JSON.stringify(ok.json)).toBe(200);
    expect(await gravado()).toBe(`data:image/png;base64,${PNG_1PX}`);

    const link = await salvar("https://rastreio.exemplo/pixel.png");
    expect(link).toEqual({ status: 400, json: { erro: MSG_PORTAL_LOGO_TIPO } });
    const html = await salvar(`data:image/png;base64,${Buffer.from("<html><script>alert(1)</script></html>").toString("base64")}`);
    expect(html).toEqual({ status: 400, json: { erro: MSG_PORTAL_LOGO_TIPO } });
    const grande = Buffer.concat([Buffer.from(PNG_1PX, "base64"), Buffer.alloc(1024 * 1024 + 10)]);
    const g = await salvar(`data:image/png;base64,${grande.toString("base64")}`);
    expect(g).toEqual({ status: 400, json: { erro: MSG_PORTAL_LOGO_TAMANHO } });
    expect(await gravado()).toBe(`data:image/png;base64,${PNG_1PX}`);

    // o logo que já está gravado volta igual (a tela manda tudo de novo) e passa, mesmo fora da regra nova
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { portalLogo: "data:image/png;base64,legado" } });
    expect((await salvar("data:image/png;base64,legado")).status).toBe(200);

    expect((await salvar(null)).status).toBe(200);
    expect(await gravado()).toBeNull();
  });
});
