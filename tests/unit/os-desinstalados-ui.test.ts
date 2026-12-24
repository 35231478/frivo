// @vitest-environment happy-dom
/**
 * 24/12: a OS de desinstalação oferece ao escritório inativar o equipamento num toque, com Desfazer. Nada sozinho.
 * Dados fictícios; a leitura do banco está em os-desinstalados-pg.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { ehDesinstalacao } from "@/lib/equipamento/desinstalados";
import { DesinstaladosOs } from "@/components/os/desinstalados-os";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";
import { Avisos } from "@/components/ui/avisos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }), usePathname: () => "/ordens/os1", useSearchParams: () => new URLSearchParams() }));

let root: Root | undefined, caixa: HTMLDivElement, pedidos: string[], recusa: string | null;
beforeEach(() => {
  pedidos = []; recusa = null;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    pedidos.push(`${init?.method} ${url}${init?.body ? ` ${init.body}` : ""}`);
    if (recusa && url.includes(recusa)) return Response.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
    return Response.json({ ok: true, pmoc: init?.method === "DELETE" ? "Saiu de 9 OS futuras do PMOC Matriz." : null });
  }));
});
afterEach(() => { if (root) act(() => root!.unmount()); root = undefined; caixa?.remove(); vi.unstubAllGlobals(); });
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const texto = (s: string) => ($(s)?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: HTMLElement | null) => { expect(el).toBeTruthy(); await act(async () => { el!.click(); await new Promise((r) => setTimeout(r, 30)); }); };
const A = { equipamentoId: "a", equipamento: "AC-01 · Split da recepção", futuras: "9 OS futuras do PMOC Matriz" }, B = { equipamentoId: "b", equipamento: "Split da sala 2", futuras: null };
async function montar(itens: any[], permissoes: Permissoes = permissoesTotais()) {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(PermissoesProvider, { permissoes, role: "OPERADOR" } as any, createElement(Avisos), createElement(DesinstaladosOs, { itens }))); });
}

describe("qual serviço é de desinstalação", () => {
  it("o modelo escolhido no tipo de OS decide; sem modelo, o nome", () => {
    expect([{ nome: "Retirada", modeloRelatorio: "DESINSTALACAO" }, { nome: "Desinstalação de split" }, { nome: "DESINSTALACAO", modeloRelatorio: null }].map(ehDesinstalacao)).toEqual([true, true, true]);
    expect([{ nome: "Instalação" }, { nome: "Desinstalação", modeloRelatorio: "VISTORIA" }, { nome: null }, null].map(ehDesinstalacao)).toEqual([false, false, false, false]);
  });
});

describe("o cartão na OS", () => {
  it("um toque inativa, sem pergunta; o Desfazer reativa e devolve às OS futuras do plano", async () => {
    await montar([A]);
    expect(texto("[data-desinstalados]")).toContain("Equipamento desinstalado ainda ativo");
    expect(texto("[data-futuras]")).toBe("Está em 9 OS futuras do PMOC Matriz");
    expect(pedidos).toEqual([]);
    await clicar($("[data-inativar-desinstalado]"));
    expect(pedidos).toEqual(["DELETE /api/equipamentos/a"]);
    expect($("[data-desinstalados]")).toBeNull();
    expect(texto("[data-toast]")).toContain("Saiu de 9 OS futuras do PMOC Matriz.");
    pedidos = [];
    await clicar([...document.querySelectorAll("[data-toast] button")].find((b) => b.textContent === "Desfazer") as HTMLElement);
    expect(pedidos).toEqual(['PATCH /api/equipamentos/a {"ativo":true}', "POST /api/equipamentos/a/recolocar"]);
  });

  it("vários: Inativar todos num toque; o que o servidor recusa fica, com o motivo", async () => {
    recusa = "/b"; await montar([A, B]);
    await clicar($("[data-inativar-todos]"));
    expect(pedidos).toEqual(["DELETE /api/equipamentos/a", "DELETE /api/equipamentos/b"]);
    expect($("[data-desinstalado='a']")).toBeNull();
    expect(texto("[data-desinstalado='b']")).toContain("Sem permissão para esta ação.");
  });

  it("sem equipamento, ou para quem não pode inativar, nada aparece", async () => {
    await montar([]); expect($("[data-desinstalados]")).toBeNull();
    act(() => root!.unmount()); caixa.remove();
    await montar([A], montarPermissoes({ equipamentos: ["visualizar", "editar"] }));
    expect($("[data-desinstalados]")).toBeNull();
  });
});
