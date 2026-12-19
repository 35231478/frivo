/**
 * SEG-33 (varredura de segurança 18/12) — o GET de `/api/configuracoes/exportar-dados/baixar` gravava um registro.
 *
 * Antes: o download do pacote era um link (GET). Qualquer GET com a sessão do administrador aberta (um link numa
 * página de fora, o pré-carregamento do navegador) gravava uma exportação na trilha e gerava o pacote inteiro.
 * Agora o download é POST (o botão da tela envia um formulário e o navegador baixa do mesmo jeito); o GET responde
 * 405 e não grava nada.
 *   PG_TESTE_URL=... npx vitest run tests/unit/seg-exportar-dados-post-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 120_000 });

const banco = bancoDeTeste("teste_seg33");
const URL = "http://localhost/api/configuracoes/exportar-dados/baixar?parte=cadastros";

describe.skipIf(!URL_PG)("SEG-33 — exportar dados só por POST (PostgreSQL real)", () => {
  let prisma: any;
  let rota: any;

  beforeAll(async () => {
    prisma = await banco.subir();
    rota = await import("@/app/api/configuracoes/exportar-dados/baixar/route");
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictício Ltda", cnpj: "12.345.678/0001-90", email: "e@exemplo.test" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana (fictícia)", email: "a@exemplo.test", senha: "x", role: "ADMIN" } });
    sessao.atual = { user: { id: "u1", name: "Ana (fictícia)", email: "a@exemplo.test", empresaId: "e1", role: "ADMIN", permissoes: {} } };
  }, 240_000);

  afterAll(() => banco.descer());

  it("GET com a sessão do administrador: 405, nada gravado e nenhum pacote", async () => {
    const r: Response = await rota.GET(new NextRequest(URL));
    await r.body?.cancel().catch(() => undefined);
    expect(r.status).toBe(405);
    expect(r.headers.get("content-type")).not.toContain("zip");
    expect(await prisma.exportacaoDados.count()).toBe(0);
  });

  it("POST (o botão da tela): baixa o .zip e registra a exportação, como antes", async () => {
    const r: Response = await rota.POST(new NextRequest(URL, { method: "POST" }));
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("application/zip");
    await r.arrayBuffer();
    expect(await prisma.exportacaoDados.findMany({ select: { parte: true, usuarioId: true } })).toEqual([{ parte: "cadastros", usuarioId: "u1" }]);
  });
});
