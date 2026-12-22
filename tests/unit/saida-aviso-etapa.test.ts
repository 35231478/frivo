/** SAI-32: o aviso da etapa pelo WhatsApp. O cliente não entra em /ordens; a equipe, sim. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const h = vi.hoisted(() => ({ responsavel: "CLIENTE", mensagem: null as string | null, link: {} as unknown }));
vi.mock("@/lib/permissoes-server", () => ({ exigirPermissao: async () => ({ session: { user: { empresaId: "e1", name: "Ana", role: "ADMIN" } } }) }));
vi.mock("@/lib/os/compartilhar-server", () => ({ linkDaOsNoServidor: async () => h.link, urlDoLink: (o: string, l: { caminho: string }) => o + l.caminho }));
vi.mock("@/lib/escopo/proprios", () => ({ comEscopo: (a: unknown) => a, filtroOrdens: () => ({}) }));
vi.mock("@/lib/prisma", () => ({ prisma: {
  osPrazo: { update: async () => ({}), findFirst: async () => ({
    id: "p1", status: "ATIVO", etapaAtual: 1,
    etapas: [{ id: "a", ordem: 1 }, { id: "b", ordem: 2, nome: "Aprovação", canal: "WHATSAPP", responsavel: h.responsavel, mensagem: h.mensagem }],
    ordemServico: { id: "os1", numero: "OS-12", cliente: { nome: "Vitta", nomeFantasia: null, celular: "62999991234" }, responsavel: { nome: "Rafael", telefone: "62988881234" } },
  }) },
  osPrazoEtapa: { update: async () => ({}) }, osHistorico: { create: async () => ({}) }, historicoOS: { create: async () => ({}) }, historicoOs: { create: async () => ({}) },
} }));

const avancar = async () => {
  const { POST } = await import("@/app/api/os-prazos/[id]/avancar/route");
  const r = await POST(new NextRequest("http://x/api/os-prazos/p1/avancar", { method: "POST" }), { params: Promise.resolve({ id: "p1" }) });
  return decodeURIComponent((await r.json()).whatsappUrl);
};
beforeEach(() => { h.responsavel = "CLIENTE"; h.mensagem = null; h.link = { tipo: "relatorio", caminho: "/relatorio/os/tk" }; });

describe("aviso da etapa", () => {
  it("cliente: o link que ele abre; sem nenhum, a mensagem vai sem link", async () => {
    expect(await avancar()).toContain("http://x/relatorio/os/tk");
    h.link = { tipo: "nenhum", motivo: "" };
    const sem = await avancar();
    expect(sem).toMatch(/^https:\/\/wa\.me\/5562999991234/);
    expect(sem).not.toContain("http://x");
  });
  it("técnico: continua com a ficha da OS", async () => {
    h.responsavel = "TECNICO"; h.mensagem = "Etapa {{prazo_etapa}}: {{link}}";
    expect(await avancar()).toContain("http://x/ordens/os1");
  });
});
