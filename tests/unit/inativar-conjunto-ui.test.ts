// @vitest-environment happy-dom
import { createElement } from "react";
import { act } from "react-dom/test-utils";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ refresh: vi.fn(), toast: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: h.refresh }) }));
vi.mock("@/components/ui/avisos", () => ({ toast: h.toast }));
vi.mock("@/components/providers/permissoes-provider", () => ({ usePermissoes: () => ({ pode: () => true }) }));
import { InativarRegistro } from "@/components/ui/inativar-registro";

const BLOQUEIO = "Tem 2 equipamentos ativos neste local: mova ou inative os equipamentos antes.";
const previa = (extra = {}) => ({ equipamentos: [{ id: "e1", nome: "Split da recepção" }, { id: "e2", nome: "Split da sala 2" }], planos: [{ id: "p1", nome: "PMOC rascunho" }], motivos: [], ...extra });
let raiz: Root, casa: HTMLElement, impacto: unknown, posts: [string, unknown][], resposta: () => Response;
const $ = (s: string) => document.querySelector<HTMLElement>(s);
const botao = (t: string) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === t) as HTMLButtonElement | undefined;
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  posts = []; h.refresh.mockClear(); h.toast.mockClear(); resposta = () => Response.json({ ok: true });
  vi.stubGlobal("fetch", vi.fn(async (u: string, o?: RequestInit) => { if (o?.method) { posts.push([`${o.method} ${u}`, JSON.parse(String(o.body))]); return resposta(); } return Response.json(impacto); }));
  casa = document.body.appendChild(document.createElement("div")); raiz = createRoot(casa);
});
afterEach(() => { act(() => raiz.unmount()); casa.remove(); vi.unstubAllGlobals(); });
const abrir = async () => {
  await act(async () => { raiz.render(createElement(InativarRegistro, { url: "/api/unidades/l1", modulo: "clientes", acaoInativar: "editar", acaoReativar: "editar", ativo: true, nome: "Filial", entidade: "local", variante: "botao", comMotivo: false })); });
  await act(async () => $("[data-inativar-registro]")!.click());
};

describe("inativar o local com os equipamentos: a janela", () => {
  it("mostra o que sai, inativa só o que mostrou e oferece Desfazer", async () => {
    impacto = { bloqueio: BLOQUEIO, avisos: [], conjunto: previa() };
    await abrir();
    expect($("[data-conjunto]")!.textContent).toContain("Ficam inativos com o local: 2 equipamentos e 1 plano em rascunho");
    expect($("[data-conjunto]")!.textContent).toContain("Split da sala 2");
    expect($("[data-bloqueio]")).toBeNull();
    await act(async () => botao("Inativar tudo")!.click());
    expect(posts).toEqual([["POST /api/unidades/l1/conjunto", { equipamentos: ["e1", "e2"], planos: ["p1"] }]]);
    const [texto, , acao] = h.toast.mock.calls[0];
    expect([texto, acao.rotulo]).toEqual(["Local inativado com 2 equipamentos e 1 plano em rascunho.", "Desfazer"]);
    expect(h.refresh).toHaveBeenCalledTimes(1);
    await act(async () => acao.onClick());
    expect(posts[1][0]).toBe("POST /api/unidades/l1/conjunto/desfazer");
    expect(h.toast).toHaveBeenLastCalledWith("Inativação desfeita.");
    expect(h.refresh).toHaveBeenCalledTimes(2);
  });
  it("com impedimento, mostra o motivo e trava o botão", async () => {
    impacto = { bloqueio: BLOQUEIO, avisos: [], conjunto: previa({ motivos: ["Tem 1 OS em aberto (OS-1): conclua ou cancele antes."] }) };
    await abrir();
    expect($("[data-conjunto-impedido]")!.textContent).toBe("Tem 1 OS em aberto (OS-1): conclua ou cancele antes.");
    expect(botao("Sim, inativar")!.disabled).toBe(true);
  });
  it("a recusa do servidor aparece na janela; sem conjunto, tudo como antes", async () => {
    impacto = { bloqueio: BLOQUEIO, avisos: [], conjunto: previa() };
    resposta = () => Response.json({ erro: "Os equipamentos ou os planos mudaram desde a prévia. Abra de novo e confira." }, { status: 409 });
    await abrir();
    await act(async () => botao("Inativar tudo")!.click());
    expect(document.body.textContent).toContain("mudaram desde a prévia");
    expect(h.toast).not.toHaveBeenCalled();
    await act(async () => raiz.render(null));
    impacto = { bloqueio: "O local principal não pode ser inativado: marque outro local como principal antes.", avisos: [], conjunto: null };
    await abrir();
    expect($("[data-bloqueio]")!.textContent).toContain("principal");
    expect(botao("Sim, inativar")!.disabled).toBe(true);
  });
});
