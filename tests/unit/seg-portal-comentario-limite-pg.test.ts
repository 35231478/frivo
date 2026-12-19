/**
 * SEG-29 (varredura de segurança 18/12) — a resposta do cliente no chamado pelo portal não tinha limite.
 *
 * Antes: `POST /api/portal/chamados/[id]/comentarios` gravava quantas respostas viessem (cada uma vai para a aba
 * Comentários, o Histórico da OS e o aviso do escritório). Agora: 30 por hora por contato; a 31ª volta 429 com
 * "Muitas respostas em sequência. Tente de novo em N min." e nada é gravado. Resposta recusada (texto vazio, OS
 * cancelada) não conta; outro contato do mesmo cliente segue respondendo.
 *   PG_TESTE_URL=... npx vitest run tests/unit/seg-portal-comentario-limite-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
const portal = vi.hoisted(() => ({ sessao: null as any }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => portal.sessao) }));
vi.mock("@/lib/push/eventos", async (orig) => ({ ...(await orig<object>()), agendarPush: () => {} }));
vi.mock("next/server", async (orig) => ({ ...(await orig<object>()), after: () => {} }));
vi.setConfig({ testTimeout: 120_000 });

const banco = bancoDeTeste("teste_seg29");
const comoContato = (id: string) => { portal.sessao = { user: { id, name: `Contato ${id}`, clienteId: "c1", clienteNome: "Escola Fictícia", empresaId: "e1", permissoes: { verOS: true, abrirChamados: true } } }; };

async function responder(osId: string, texto: string) {
  const fd = new FormData();
  fd.set("texto", texto);
  const { POST } = await import("@/app/api/portal/chamados/[id]/comentarios/route");
  const r: Response = await POST(new NextRequest(`http://localhost/api/portal/chamados/${osId}/comentarios`, { method: "POST", body: fd }), { params: Promise.resolve({ id: osId }) });
  return { status: r.status, json: await r.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("SEG-29 — limite das respostas do cliente no portal (PostgreSQL real)", () => {
  let prisma: any;
  const respostas = (contatoClienteId: string) => prisma.osComentarioExterno.count({ where: { contatoClienteId } });

  beforeAll(async () => {
    prisma = await banco.subir();
    await import("@/app/api/portal/chamados/[id]/comentarios/route");
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictício Ltda", cnpj: "12.345.678/0001-90", email: "e@exemplo.test" } });
    await prisma.usuario.create({ data: { id: "uG", empresaId: "e1", nome: "Gabi", email: "g@exemplo.test", senha: "x", role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Escola Fictícia", cpfCnpj: "11222333000181", portalAtivo: true } });
    await prisma.contatoCliente.createMany({ data: [
      { id: "k1", empresaId: "e1", clienteId: "c1", nome: "Paula", email: "paula@exemplo.test", principal: true },
      { id: "k2", empresaId: "e1", clienteId: "c1", nome: "Rui", email: "rui@exemplo.test" },
    ] });
    await prisma.ordemServico.createMany({ data: [
      { id: "os1", empresaId: "e1", clienteId: "c1", numero: "OS-1", descricao: "Split pingando", status: "AGENDADA", criadoPorId: "uG" },
      { id: "os2", empresaId: "e1", clienteId: "c1", numero: "OS-2", descricao: "Cancelada", status: "CANCELADA", criadoPorId: "uG" },
    ] });
  }, 240_000);

  afterAll(() => banco.descer());

  it("30 respostas por hora por contato; a 31ª volta 429 e não grava; recusadas não contam", async () => {
    comoContato("k1");
    // recusadas antes (texto vazio, OS cancelada): não contam
    expect((await responder("os1", "")).status).toBe(400);
    expect((await responder("os2", "oi")).status).toBe(409);
    for (let i = 1; i <= 30; i++) expect((await responder("os1", `Resposta ${i}`)).status, `resposta ${i}`).toBe(201);
    const parado = await responder("os1", "Resposta 31");
    expect(parado.status).toBe(429);
    expect(parado.json.erro).toMatch(/^Muitas respostas em sequência\. Tente de novo em \d+ min\.$/);
    expect(await respostas("k1")).toBe(30);
  });

  it("outro contato do mesmo cliente segue respondendo", async () => {
    comoContato("k2");
    expect((await responder("os1", "Confirmo a visita.")).status).toBe(201);
    expect(await respostas("k2")).toBe(1);
  });
});
