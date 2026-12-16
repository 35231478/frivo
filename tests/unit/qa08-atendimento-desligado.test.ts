/**
 * QA-08: /atendimento com o módulo "Atendimento pelo WhatsApp" desligado. A tela inteira aparecia (filtros e lista), e
 * cada filtro dava 403 na API. Agora a página confere o módulo da empresa e mostra só o aviso, com o caminho até
 * Configurações › Módulos para quem pode abrir; sem esse acesso, diz a quem pedir.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { permissoesTotais } from "@/lib/permissoes";

const estado = { ligado: false, role: "ADMIN" as string, permissoes: permissoesTotais() as any };

vi.mock("@/lib/auth", () => ({
  auth: async () => ({ user: { id: "u1", empresaId: "emp1", role: estado.role, permissoes: estado.permissoes } }),
}));
vi.mock("@/lib/modulos/servidor", () => ({ temModulo: vi.fn(async (_e: string, m: string) => (m === "whatsapp" ? estado.ligado : true)) }));
vi.mock("@/components/atendimento/atendimento-tela", () => ({ AtendimentoTela: () => createElement("div", { "data-tela-atendimento": "" }) }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`redirect:${u}`); }, usePathname: () => "/atendimento" }));

async function render() {
  const { default: AtendimentoPage } = await import("@/app/(dashboard)/atendimento/page");
  const el = await AtendimentoPage({ searchParams: Promise.resolve({}) });
  return renderToStaticMarkup(el);
}

beforeEach(() => { estado.ligado = false; estado.role = "ADMIN"; estado.permissoes = permissoesTotais(); });

describe("QA-08: Atendimento com o módulo desligado", () => {
  it("desligado: só o aviso, sem filtros nem lista (nada chama a API que daria 403)", async () => {
    const html = await render();
    expect(html).toContain("data-atendimento-desligado");
    expect(html).toContain("Módulo desligado: Atendimento pelo WhatsApp");
    expect(html).not.toContain("data-tela-atendimento");
  });

  it("quem abre Configurações › Módulos ganha o atalho para lá", async () => {
    const html = await render();
    expect(html).toContain("data-atalho-modulos");
    expect(html).toContain("secao=modulos");
  });

  it("quem não abre Módulos vê a quem pedir, sem link", async () => {
    estado.role = "OPERADOR";
    estado.permissoes = { ...permissoesTotais(), configuracoes: {} } as any;
    const html = await render();
    expect(html).toContain("data-atendimento-desligado");
    expect(html).not.toContain("data-atalho-modulos");
    expect(html).toContain("data-sem-atalho-modulos");
  });

  it("ligado: a tela de sempre", async () => {
    estado.ligado = true;
    const html = await render();
    expect(html).toContain("data-tela-atendimento");
    expect(html).not.toContain("data-atendimento-desligado");
  });
});
