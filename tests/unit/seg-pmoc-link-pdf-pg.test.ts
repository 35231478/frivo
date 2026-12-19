/**
 * SEG-30 (varredura de segurança 18/12) — o PDF do PMOC era montado antes de conferir a situação do plano.
 *
 * Antes: o link público do PMOC (documento e relatório mensal) chamava o gerador de PDF e só depois via se o plano
 * estava publicado e ativo. Com o link de um plano em rascunho ou inativado, cada chamada montava o PDF (trabalho
 * pesado, e guardado no cache por versão) para responder 404. Agora a situação é conferida antes: plano fora do ar,
 * 404 sem montar nada; plano publicado e ativo, o PDF sai como antes.
 *   PG_TESTE_URL=... npx vitest run tests/unit/seg-pmoc-link-pdf-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
// O gerador de PDF de verdade não interessa aqui: só se ele é chamado
const gerador = vi.hoisted(() => ({ documento: 0, mensal: 0 }));
vi.mock("@/lib/pmoc-documento-server", async (orig) => ({ ...(await orig<object>()), gerarDocumento: vi.fn(async () => { gerador.documento++; return null; }) }));
vi.mock("@/lib/pmoc-relatorio-mensal-server", async (orig) => ({ ...(await orig<object>()), gerarRelatorioMensal: vi.fn(async () => { gerador.mensal++; return { ok: false }; }) }));
vi.setConfig({ testTimeout: 60_000 });

const banco = bancoDeTeste("teste_seg30");
const TOKEN = { rascunho: "R".repeat(32), inativo: "I".repeat(32), publicado: "P".repeat(32) };

async function abrir(token: string, mes?: string) {
  const req = new NextRequest(`http://localhost/relatorio/pmoc/${token}${mes ? `/${mes}` : ""}`);
  if (mes) {
    const { GET } = await import("@/app/(publico)/relatorio/pmoc/[token]/[mes]/route");
    return (await GET(req, { params: Promise.resolve({ token, mes }) })).status;
  }
  const { GET } = await import("@/app/(publico)/relatorio/pmoc/[token]/route");
  return (await GET(req, { params: Promise.resolve({ token }) })).status;
}

describe.skipIf(!URL_PG)("SEG-30 — link público do PMOC confere o plano antes de montar o PDF (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    prisma = await banco.subir();
    await import("@/app/(publico)/relatorio/pmoc/[token]/route");
    await import("@/app/(publico)/relatorio/pmoc/[token]/[mes]/route");
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictício Ltda", cnpj: "12.345.678/0001-90", email: "e@exemplo.test" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "11.222.333/0001-81" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" } });
    const plano = (id: string, tokenPublico: string, extra: Record<string, unknown>) => ({
      id, empresaId: "e1", clienteId: "c1", unidadeId: "un1", nome: `Plano ${id}`,
      dataInicio: new Date("2026-01-01"), dataExpiracao: new Date("2026-12-31"), tokenPublico, ...extra,
    });
    await prisma.pmoc.createMany({ data: [
      plano("p1", TOKEN.rascunho, { status: "RASCUNHO" }),
      plano("p2", TOKEN.inativo, { status: "PUBLICADO", ativo: false }),
      plano("p3", TOKEN.publicado, { status: "PUBLICADO" }),
    ] });
  }, 240_000);

  afterAll(() => banco.descer());
  beforeEach(() => { gerador.documento = 0; gerador.mensal = 0; });

  it("rascunho, inativo ou token que não existe: 404 sem montar o PDF (documento e relatório mensal)", async () => {
    for (const t of [TOKEN.rascunho, TOKEN.inativo, "X".repeat(32)]) {
      expect(await abrir(t)).toBe(404);
      expect(await abrir(t, "2026-11")).toBe(404);
    }
    expect(gerador).toEqual({ documento: 0, mensal: 0 });
  });

  it("plano publicado e ativo: o PDF é montado como antes", async () => {
    await abrir(TOKEN.publicado);
    await abrir(TOKEN.publicado, "2026-11");
    expect(gerador).toEqual({ documento: 1, mensal: 1 });
  });
});
