// @vitest-environment happy-dom
/**
 * Cobertura do operacional, VO-19: registrar uma reclamação estando na aba "Equipamentos parados e em atenção"
 * fechava o formulário e deixava a lista naquela aba, com 0 e "Nenhuma pendência aberta aqui": a pendência
 * parecia não ter sido salva. Agora o painel vai para a aba do tipo registrado e o aviso diz qual é.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ABAS_OCORRENCIAS, abaDoTipo } from "@/lib/ocorrencias/regras";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/ocorrencias", useSearchParams: () => new URLSearchParams(),
}));

const RECLAMACAO = {
  id: "oc9", tipo: "RECLAMACAO", origem: "ESCRITORIO", gravidade: null, descricao: "Ruído no split da recepção (fictício)", etapa: "A_ORCAR", aberta: true,
  criadoEm: "2026-12-18T12:00:00.000Z", diasAberta: 0, diasNaEtapa: 0, reincidente: false, eventos: 1, dispensaMotivo: null,
  clienteId: "c1", unidadeId: null, cliente: "Cliente (fictício)", unidade: null, equipamento: null,
  os: null, orcamento: null, corretiva: null, responsaveis: ["Ana"], confirmar: false,
};

let root: Root | null = null, caixa: HTMLDivElement;
let segurarEquipamentos: (() => void) | null = null;
const pedidos: string[] = [];
beforeEach(() => {
  pedidos.length = 0; segurarEquipamentos = null;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const u = String(url);
    pedidos.push(`${init.method ?? "GET"} ${u}`);
    const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { "Content-Type": "application/json" } });
    if (init.method === "POST" && u === "/api/ocorrencias") return json({ id: "oc9" }, 201);
    if (u.startsWith("/api/ocorrencias?")) {
      const aba = new URLSearchParams(u.split("?")[1]).get("aba");
      if (aba === "reclamacoes") return json({ linhas: [RECLAMACAO] });
      // o pedido da aba antiga, feito ao registrar, responde por último
      if (segurarEquipamentos === null && pedidos.some((p) => p.startsWith("POST"))) await new Promise<void>((r) => { segurarEquipamentos = r; });
      return json({ linhas: [] });
    }
    return json([]);
  }));
});
afterEach(async () => { await act(async () => root?.unmount()); caixa?.remove(); root = null; vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };

describe("VO-19: a pendência registrada aparece", () => {
  it("cada tipo tem a sua aba", () => {
    expect(abaDoTipo("RECLAMACAO")?.id).toBe("reclamacoes");
    expect(abaDoTipo("PARADO")?.id).toBe("equipamentos");
    expect(abaDoTipo("ATENCAO")?.id).toBe("equipamentos");
    expect(abaDoTipo("IMPEDIMENTO")?.id).toBe("impedimentos");
    expect(ABAS_OCORRENCIAS.length).toBe(3);
  });

  it("registrar uma reclamação na aba de equipamentos leva para Reclamações, com a pendência na lista", async () => {
    const { PainelOcorrencias } = await import("@/components/ocorrencias/painel-ocorrencias");
    const { Avisos } = await import("@/components/ui/avisos");
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => {
      root!.render(createElement("div", null,
        createElement(PainelOcorrencias, { tipos: ["PARADO", "ATENCAO", "RECLAMACAO", "IMPEDIMENTO"], abaInicial: "equipamentos", idInicial: null, aviso: null, podeOrcar: true, podeCriarOs: true }),
        createElement(Avisos)));
    });
    await esperar();
    expect(txt($("[data-total-lista]"))).toBe("0");

    await clicar($("[data-registrar-ocorrencia]"));
    await clicar([...document.querySelectorAll("[data-modal-registrar] button")].find((b) => txt(b) === "Registrar") ?? null);
    expect(pedidos.some((p) => p.startsWith("POST /api/ocorrencias"))).toBe(true);
    expect(txt(document.body)).toContain("Pendência registrada em Reclamações.");
    // a resposta atrasada da aba antiga chega depois e não pode cobrir a lista
    await act(async () => { (segurarEquipamentos as (() => void) | null)?.(); });
    await esperar();
    expect(txt($("[data-total-lista]"))).toBe("1");
    expect(txt(document.body)).toContain("Ruído no split da recepção (fictício)");
    expect(pedidos.filter((p) => p.startsWith("GET /api/ocorrencias?")).at(-1)).toContain("aba=reclamacoes");
  });

  it("vindo da ficha do cliente (24/12): o registro abre com o cliente e o tipo, e a gravação leva os dois", async () => {
    const { PainelOcorrencias } = await import("@/components/ocorrencias/painel-ocorrencias");
    window.history.replaceState(null, "", "/ocorrencias?registrar=reclamacao&clienteId=c1");
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root!.render(createElement(PainelOcorrencias, { tipos: ["PARADO", "RECLAMACAO"], abaInicial: "reclamacoes", idInicial: null, aviso: null, podeOrcar: true, podeCriarOs: true, registrarDe: "c1" })); });
    await esperar();
    expect(($("[data-modal-registrar] select[aria-label='Tipo']") as HTMLSelectElement).value).toBe("RECLAMACAO");
    expect(pedidos).toContain("GET /api/equipamentos?clienteId=c1&resumo=1");
    expect(window.location.search).toBe(""); // atualizar a página não abre de novo
    await clicar([...document.querySelectorAll("[data-modal-registrar] button")].find((b) => txt(b) === "Registrar") ?? null);
    const envio = vi.mocked(fetch).mock.calls.find(([, i]) => (i as RequestInit | undefined)?.method === "POST")!;
    expect(JSON.parse(String((envio[1] as RequestInit).body))).toMatchObject({ tipo: "RECLAMACAO", clienteId: "c1" });
    expect($("[data-modal-registrar]")).toBeNull();
  });
});
