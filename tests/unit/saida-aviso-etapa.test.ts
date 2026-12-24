/** SAI-32: o aviso da etapa pelo WhatsApp. O cliente não entra em /ordens; a equipe, sim. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const h = vi.hoisted(() => ({ responsavel: "CLIENTE", mensagem: null as string | null, link: {} as unknown, canal: "WHATSAPP", contato: true, enviar: vi.fn(), marcada: vi.fn() }));
vi.mock("@/lib/permissoes-server", () => ({ exigirPermissao: async () => ({ session: { user: { empresaId: "e1", name: "Ana", role: "ADMIN" } } }) }));
vi.mock("@/lib/os/compartilhar-server", () => ({ linkDaOsNoServidor: async () => h.link, urlDoLink: (o: string, l: { caminho: string }) => o + l.caminho }));
vi.mock("@/lib/escopo/proprios", () => ({ comEscopo: (a: unknown) => a, filtroOrdens: () => ({}) }));
vi.mock("@/lib/prisma", () => ({ prisma: {
  osPrazo: { update: async () => ({}), findFirst: async () => ({
    id: "p1", status: "ATIVO", etapaAtual: 1,
    etapas: [{ id: "a", ordem: 1 }, { id: "b", ordem: 2, nome: "Aprovação", canal: h.canal, responsavel: h.responsavel, mensagem: h.mensagem }],
    ordemServico: { id: "os1", numero: "OS-12", cliente: { nome: "Vitta", nomeFantasia: null, celular: h.contato ? "62999991234" : null, email: h.contato ? "vitta@ficticio.test" : null }, responsavel: { nome: "Rafael", telefone: "62988881234", email: "rafael@ficticio.test" } },
  }) },
  osPrazoEtapa: { update: async (a: any) => { if (a.data.notificacaoEnviada) h.marcada(); return {}; } }, usuario: { findFirst: async () => ({ nome: "Gil", telefone: "62977771234", email: "gil@ficticio.test" }) }, osHistorico: { create: async () => ({}) }, historicoOS: { create: async () => ({}) }, historicoOs: { create: async () => ({}) },
} }));

vi.mock("@/lib/email", () => ({ enviarEmail: h.enviar }));

const responder = async () => {
  const { POST } = await import("@/app/api/os-prazos/[id]/avancar/route");
  const r = await POST(new NextRequest("http://x/api/os-prazos/p1/avancar", { method: "POST" }), { params: Promise.resolve({ id: "p1" }) });
  return r.json();
};
const avancar = async () => decodeURIComponent((await responder()).whatsappUrl);
beforeEach(() => { h.responsavel = "CLIENTE"; h.mensagem = null; h.link = { tipo: "relatorio", caminho: "/relatorio/os/tk" }; h.canal = "WHATSAPP"; h.contato = true; h.marcada.mockClear(); h.enviar.mockReset().mockResolvedValue({ ok: true }); });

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
  it("e-mail: sai para o responsável, com a mensagem da etapa e sem abrir o WhatsApp", async () => {
    h.canal = "EMAIL"; h.mensagem = "Etapa {{prazo_etapa}} da {{os_numero}}";
    expect(await responder()).toMatchObject({ ok: true, whatsappUrl: null, aviso: null });
    expect(h.enviar).toHaveBeenCalledWith("e1", expect.objectContaining({ para: "vitta@ficticio.test", variaveis: expect.objectContaining({ mensagem_comentario: "Etapa Aprovação da OS-12" }) }));
    expect(h.marcada).toHaveBeenCalledTimes(1);
    for (const [r, para] of [["TECNICO", "rafael@ficticio.test"], ["GESTOR", "gil@ficticio.test"]]) {
      h.responsavel = r; await responder();
      expect(h.enviar.mock.lastCall![1].para).toBe(para);
    }
  });
  it("sem contato ou com o envio recusado: a etapa avança, a tela recebe o motivo e nada fica como avisado", async () => {
    h.contato = false;
    expect(await responder()).toMatchObject({ ok: true, whatsappUrl: null, aviso: "Etapa avançada sem aviso: Cliente sem telefone no cadastro." });
    h.canal = "EMAIL";
    expect((await responder()).aviso).toBe("Etapa avançada sem aviso: Cliente sem e-mail no cadastro.");
    h.contato = true; h.enviar.mockResolvedValue({ ok: false, erro: "E-mail não configurado ou inativo." });
    expect((await responder()).aviso).toBe("Etapa avançada sem aviso: E-mail não configurado ou inativo.");
    expect(h.marcada).not.toHaveBeenCalled();
  });
  it("sem aviso: avança e não manda nada", async () => {
    h.canal = "SISTEMA";
    expect(await responder()).toMatchObject({ ok: true, whatsappUrl: null, aviso: null });
    expect(h.enviar).not.toHaveBeenCalled();
    expect(h.marcada).not.toHaveBeenCalled();
  });
});
