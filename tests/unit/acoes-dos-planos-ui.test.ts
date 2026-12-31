// @vitest-environment happy-dom
/**
 * Contrato, aba Planos de manutenção: renovar de uma vez os planos que terminam antes do contrato e inativar o plano do
 * local que saiu com as OS futuras, sem abrir plano por plano (o servidor é um substituto; as rotas são as do plano).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
vi.setConfig({ testTimeout: 30_000 });
const refresh = vi.hoisted(() => vi.fn());
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }), usePathname: () => "/contratos/k", useSearchParams: () => new URLSearchParams() }));

let root: Root | undefined; let pedidos: string[]; let podeCancelar = true;
const PLANOS = [
  { id: "p1", nome: "PMOC Loja 01", status: "PUBLICADO", unidadeId: "u1", dataInicio: "2027-01-01", dataExpiracao: "2998-12-31" },
  { id: "p2", nome: "PMOC Loja 02", status: "PUBLICADO", unidadeId: "u2", dataInicio: "2027-01-01", dataExpiracao: "2998-12-31" },
  { id: "p9", nome: "PMOC Loja 09", status: "PUBLICADO", unidadeId: "u9", dataInicio: "2027-01-01", dataExpiracao: "2998-12-31" },
];
beforeEach(() => {
  refresh.mockClear(); pedidos = []; podeCancelar = true;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const m = init?.method ?? "GET"; pedidos.push(`${m} ${url}${init?.body ? ` ${init.body}` : ""}`);
    const corpo = m === "GET" && url.endsWith("/futuras") ? { ordens: [{ id: "o1" }, { id: "o2" }], podeCancelar }
      : m === "POST" && url.endsWith("/futuras") ? { canceladas: ["OS-1", "OS-2"], travadas: [] } : { planos: [] };
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); root = undefined; document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const $ = (s: string) => document.querySelector<HTMLElement>(s);
const texto = (e: Element | null) => (e?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (s: string) => { expect($(s)).toBeTruthy(); await act(async () => { $(s)!.click(); }); for (let i = 0; i < 8; i++) await act(async () => { await new Promise((r) => setTimeout(r, 3)); }); };
async function abrir(props: object, permissoes = permissoesTotais()) {
  const [{ PlanosManutencaoDoContrato }, { Avisos }, { PermissoesProvider }] = await Promise.all([import("@/components/pmoc/pmoc-do-contrato"), import("@/components/ui/avisos"), import("@/components/providers/permissoes-provider")]);
  const caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement("div", null, createElement(PlanosManutencaoDoContrato, { planos: PLANOS, novoHref: null, ...props }), createElement(Avisos)) } as any)); });
}

describe("renovar os planos do contrato", () => {
  it("abre a janela da lista de PMOC com todos os que terminam antes, menos o do local que saiu", async () => {
    await abrir({ contratoFim: "2999-12-31", locaisIds: ["u1", "u2"] });
    expect(texto($("[data-renovar-planos]"))).toBe("Renovar os 2 planos");
    await clicar("[data-renovar-planos]");
    expect($("[data-janela-lote-pmoc='renovar']")).toBeTruthy();
    expect(pedidos).toEqual(["GET /api/pmocs/renovacao?ids=p1%2Cp2"]);
  });

  it("sem PMOC › Criar, com o contrato suspenso ou só com rascunho: sem o botão", async () => {
    await abrir({ contratoFim: "2999-12-31" }, montarPermissoes({ pmoc: ["visualizar"] }));
    expect($("[data-planos-terminam-antes]")).toBeTruthy();
    expect($("[data-renovar-planos]")).toBeNull();
    act(() => root!.unmount()); document.body.innerHTML = "";
    await abrir({ contratoFim: "2999-12-31", contratoStatus: "SUSPENSO" });
    expect($("[data-renovar-planos]")).toBeNull();
    act(() => root!.unmount()); document.body.innerHTML = "";
    await abrir({ contratoFim: "2999-12-31", planos: PLANOS.map((p) => ({ ...p, status: "RASCUNHO" })) });
    expect($("[data-renovar-planos]")).toBeNull();
  });
});

describe("inativar o plano do local que saiu", () => {
  it("uma confirmação: inativa e cancela as OS que não começaram", async () => {
    await abrir({ locaisIds: ["u1", "u2"] });
    await clicar("[data-parar-planos]");
    expect(texto($("[data-confirmacao]"))).toContain("PMOC Loja 09 2 OS que ainda não começaram saem da agenda.");
    expect(pedidos.filter((p) => !p.startsWith("GET"))).toEqual([]);
    await clicar("[data-confirmar-sim]");
    expect(pedidos.filter((p) => !p.startsWith("GET"))).toEqual(["DELETE /api/pmocs/p9", 'POST /api/pmocs/p9/futuras {"motivo":"Local saiu do contrato."}']);
    expect(texto($("[data-toast='sucesso'] [data-toast-texto]"))).toBe("1 plano inativado, 2 OS canceladas.");
    expect(refresh).toHaveBeenCalled();
  });

  it("sem poder cancelar OS: diz que ficam na agenda e só inativa; sem PMOC › Excluir, sem o botão", async () => {
    podeCancelar = false;
    await abrir({ locaisIds: ["u1", "u2"] });
    await clicar("[data-parar-planos]");
    expect(texto($("[data-confirmacao]"))).toContain("2 OS ficam na agenda: cancelar pede Ordens de serviço › Excluir.");
    await clicar("[data-confirmar-sim]");
    expect(pedidos.filter((p) => !p.startsWith("GET"))).toEqual(["DELETE /api/pmocs/p9"]);
    act(() => root!.unmount()); document.body.innerHTML = "";
    await abrir({ locaisIds: ["u1", "u2"] }, montarPermissoes({ pmoc: ["visualizar", "editar"] }));
    expect($("[data-planos-fora-do-contrato]")).toBeTruthy();
    expect($("[data-parar-planos]")).toBeNull();
  });
});
