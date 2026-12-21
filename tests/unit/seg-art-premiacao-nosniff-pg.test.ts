/**
 * SEG-34 (varredura de segurança 18/12) — imagens antigas de ART e de premiação saíam sem nosniff.
 *
 * Antes:
 *  - o anexo antigo da ART do plano (`/api/pmocs/[id]/art`) saía com o tipo gravado no data URL e sem nosniff: um
 *    "text/html" gravado ali abria como página do sistema no ?inline=1;
 *  - a imagem da premiação (escritório, app do colaborador e TV) saía sem nosniff e sem sandbox.
 * Agora o anexo antigo passa pela mesma resposta dos demais anexos (tipo pelos bytes, nosniff, sandbox) e a imagem da
 * premiação leva nosniff e sandbox. O PDF da ART e a imagem de verdade abrem como antes.
 *   PG_TESTE_URL=... npx vitest run tests/unit/seg-art-premiacao-nosniff-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

const banco = bancoDeTeste("teste_seg34");
const HTML = `data:text/html;base64,${Buffer.from("<html><script>alert(document.cookie)</script></html>").toString("base64")}`;
const PDF = `data:application/pdf;base64,${Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF").toString("base64")}`;
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

async function art(id: string) {
  const { GET } = await import("@/app/api/pmocs/[id]/art/route");
  return GET(new NextRequest(`http://localhost/api/pmocs/${id}/art?inline=1`), { params: Promise.resolve({ id }) }) as Promise<Response>;
}

describe.skipIf(!URL_PG)("SEG-34 — nosniff na ART antiga e na imagem da premiação (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    prisma = await banco.subir();
    await import("@/app/api/pmocs/[id]/art/route");
    await import("@/app/api/desempenho/premiacoes/[id]/imagem/route");
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictício Ltda", cnpj: "12.345.678/0001-90", email: "e@exemplo.test" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana (fictícia)", email: "a@exemplo.test", senha: "x", role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "11.222.333/0001-81" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" } });
    const plano = (id: string, artArquivo: string, artArquivoNome: string) => ({
      id, empresaId: "e1", clienteId: "c1", unidadeId: "un1", nome: `Plano ${id}`,
      dataInicio: new Date("2026-01-01"), dataExpiracao: new Date("2026-12-31"), artArquivo, artArquivoNome,
    });
    await prisma.pmoc.createMany({ data: [plano("pHtml", HTML, "art.html"), plano("pPdf", PDF, "art.pdf")] });
    await prisma.desempenhoPremiacao.create({ data: { id: "pr1", empresaId: "e1", competencia: "2026-12", titulo: "Brinde (fictício)", imagem: PNG } });
    sessao.atual = { user: { id: "u1", name: "Ana", email: "a@exemplo.test", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais() } };
  }, 240_000);

  afterAll(() => banco.descer());

  it("ART antiga com HTML gravado: não sai como página (nem text/html, nem inline), com nosniff e sandbox", async () => {
    const r = await art("pHtml");
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).not.toMatch(/html/);
    expect(r.headers.get("content-disposition")).toMatch(/^attachment/);
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(r.headers.get("content-security-policy")).toMatch(/sandbox/);
  });

  it("ART antiga em PDF: abre no navegador como antes, agora com nosniff", async () => {
    const r = await art("pPdf");
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("application/pdf");
    expect(r.headers.get("content-disposition")).toMatch(/^inline/);
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("imagem da premiação: a mesma imagem, com nosniff e sandbox", async () => {
    const { GET } = await import("@/app/api/desempenho/premiacoes/[id]/imagem/route");
    const r: Response = await GET(new NextRequest("http://localhost/api/desempenho/premiacoes/pr1/imagem"), { params: Promise.resolve({ id: "pr1" }) });
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("image/png");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(r.headers.get("content-security-policy")).toMatch(/sandbox/);
    expect(Buffer.from(await r.arrayBuffer()).subarray(1, 4).toString()).toBe("PNG");
  });
});
