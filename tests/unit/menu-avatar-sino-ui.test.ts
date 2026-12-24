// @vitest-environment happy-dom
/**
 * Anotações do Edione (07/12) nos componentes compartilhados:
 *  (c) o avatar usa a foto quando existe; a foto que não carrega cai nas iniciais (nunca a imagem quebrada); o menu e
 *      o cabeçalho usam o mesmo componente e a foto vai por endereço, não dentro da página;
 *  (d) o sino só relê a contagem depois de gravada a marca de lido (antes a tela de destino relia antes e o número
 *      voltava).
 * A regra do menu (a) e a do lido (d) estão em leva-i.test e sino-lidos.test; a foto no banco, em menu-avatar-pg.
 */
import { afterEach, describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import path from "node:path";
import { AvatarTecnico } from "@/components/ui/avatar-tecnico";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const RAIZ = path.resolve(__dirname, "../..");
const ler = (p: string) => readFileSync(path.join(RAIZ, p), "utf8");
let root: Root | null = null; let caixa: HTMLDivElement | null = null;
afterEach(async () => { if (root) await act(async () => root!.unmount()); caixa?.remove(); root = null; caixa = null; });
async function montar(el: any) {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(el); });
}

describe("(c) avatar com foto", () => {
  it("com foto mostra a foto; a foto que falha vira as iniciais", async () => {
    await montar(createElement(AvatarTecnico, { nome: "Paula Fictícia", fotoUrl: "/api/tecnicos/t1/avatar?v=1", size: 36 }));
    const img = caixa!.querySelector("img[data-avatar-foto]") as HTMLImageElement;
    expect(img).not.toBeNull();
    expect(img.getAttribute("src")).toBe("/api/tecnicos/t1/avatar?v=1");
    await act(async () => { img.dispatchEvent(new Event("error")); });
    expect(caixa!.querySelector("img")).toBeNull();
    expect(caixa!.querySelector("[data-avatar-iniciais]")!.textContent).toBe("PF");
  });

  it("sem foto, as iniciais; title \"\" tira a dica (o nome já está escrito ao lado)", async () => {
    await montar(createElement(AvatarTecnico, { nome: "Ana Souza", size: 36, title: "" }));
    const s = caixa!.querySelector("[data-avatar-iniciais]")!;
    expect(s.textContent).toBe("AS");
    expect(s.getAttribute("title")).toBeNull();
  });

  it("abaixo de lg o nome e o e-mail vão para dentro do menu: o nome da tela precisa do lugar (tablet em pé, 24/12)", () => {
    const menu = ler("components/layout/menu-pessoa.tsx");
    expect(menu).toContain('<span className="text-right hidden lg:block">');
    expect(menu).toMatch(/className="lg:hidden [^"]*" data-pessoa-no-menu>[\s\S]{0,120}\{nome\}[\s\S]{0,120}\{email\}/);
  });
  it("menu e cabeçalho usam o mesmo avatar; o layout manda o endereço da foto (com o colaborador de reserva), não o base64", () => {
    expect(ler("components/layout/sidebar.tsx")).toContain("<AvatarTecnico nome={usuario.name} fotoUrl={avatarUrl ?? usuario.image}");
    expect(ler("components/layout/header.tsx")).toContain("<MenuPessoa nome={usuario.name} email={usuario.email} avatarUrl={avatarUrl}");
    expect(ler("components/layout/menu-pessoa.tsx")).toContain("<AvatarTecnico nome={nome} fotoUrl={avatarUrl}");
    const layout = ler("app/(dashboard)/layout.tsx");
    expect(layout).toContain("fotoDoUsuarioPorEndereco(session.user.empresaId, session.user.id)");
    expect(layout).not.toMatch(/select: \{ avatar: true \}/);
  });
});

describe("(d) sino: o toque marca lido de verdade", () => {
  it("a releitura espera a marca gravada (a tela de destino não traz o número de volta)", () => {
    const h = ler("components/layout/header.tsx");
    expect(h).toContain("marcando.current.then(() => fetch(\"/api/alertas\"))");
    expect(h).toMatch(/marcando\.current = anterior\.then\(\(\) => fetch\("\/api\/alertas\/lidos"/);
  });

  it("até lg, o quadro do sino para antes da barra de baixo: o rodapé (Central, Ver pendências) fica ao alcance do toque", () => {
    const menu = ler("components/layout/header.tsx").match(/data-sino-menu className="([^"]+)"/)![1];
    expect(menu).toContain("max-lg:max-h-[calc(100dvh-9rem-var(--area-segura-topo)-var(--area-segura-baixo))]");
    expect(ler("components/layout/mobile-bottom-nav.tsx")).toContain("lg:hidden print:hidden fixed bottom-0");
  });
});
