// @vitest-environment happy-dom
/**
 * Decisão D14 (auditoria 05/12, O7): a tela. DOM real, dados fictícios.
 *  - lista /contratos: o contrato vencido (Ativo ou Em renovação com fim passado) aparece como "Vencido" na linha e
 *    no cartão do celular; Suspenso com fim passado continua "Suspenso"; o card "Vencidos" fica vermelho com o número;
 *    a ajuda do título diz a regra (ativos e vencido, sem encerramento automático);
 *  - painel inicial, bloco Comercial: "Contratos vencidos" com o número e o link para a lista já filtrada.
 * A marca "vencido" de cada linha vem da regra pura (lib/contratos/vigencia), como a página faz.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { contratoVencido } from "@/lib/contratos/vigencia";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: () => {} }),
  usePathname: () => "/contratos", useSearchParams: () => new URLSearchParams(),
}));

let root: Root, caixa: HTMLDivElement;
const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const $ = (sel: string, dentro: ParentNode = document) => dentro.querySelector(sel) as HTMLElement | null;

async function montar(el: ReactElement) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "ADMIN", permissoes: permissoesTotais(), children: el })); });
  await esperar();
}

beforeAll(async () => {
  await import("@/components/providers/permissoes-provider");
  await import("@/components/acoes-massa/selecao");
  await import("@/components/contratos/contratos-lista-client");
  await import("@/components/dashboard/blocos");
}, 180_000);
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

// "Agora": 05/12/2026 ao meio-dia em Brasília
const AGORA = new Date("2026-12-05T15:00:00.000Z");
const linha = (id: string, status: string, dataFim: string | null) => ({
  id, numero: id.toUpperCase(), cliente: `Cliente ${id}`, clienteLogo: null, periodicidade: "MENSAL", valorMensal: 1000,
  dataInicio: "2025-12-01T00:00:00.000Z", dataFim, status,
  vencido: contratoVencido({ status, dataFim }, AGORA), vencendo: false, proximaOs: null,
});

async function abrirLista(contratos: (ReturnType<typeof linha> & Record<string, unknown>)[], resumo = { ativos: 2, valorMensalTotal: 2000, valorAnualTotal: 24000, vencendo: 0, vencidos: 2, diasAviso: 60 }, hoje?: string) {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } })));
  const { ContratosListaClient } = await import("@/components/contratos/contratos-lista-client");
  const { SelecaoMassaProvider } = await import("@/components/acoes-massa/selecao");
  await montar(createElement(SelecaoMassaProvider, {
    entidade: "contratos", idsPagina: contratos.map((c) => c.id), total: contratos.length,
    children: createElement(ContratosListaClient, {
      contratos, total: contratos.length, pagina: 1, porPagina: 25, somaMensalFiltrada: 2000, resumo, opcoesClientes: [], hoje,
    }),
  }));
}

describe("D14 na lista /contratos", () => {
  it("Ativo e Em renovação com fim passado: \"Vencido\" na linha; Suspenso com fim passado continua \"Suspenso\"", async () => {
    await abrirLista([
      linha("ct-a", "ATIVO", "2026-12-04T00:00:00.000Z"),
      linha("ct-r", "EM_RENOVACAO", "2026-11-30T00:00:00.000Z"),
      linha("ct-s", "SUSPENSO", "2026-11-30T00:00:00.000Z"),
      linha("ct-h", "ATIVO", "2026-12-05T00:00:00.000Z"), // último dia: ainda vigente
    ]);
    const status = (id: string) => txt($(`[data-contrato='${id}']`));
    expect(status("ct-a")).toContain("Vencido");
    expect(status("ct-r")).toContain("Vencido");
    expect(status("ct-s")).toContain("Suspenso");
    expect(status("ct-s")).not.toContain("Vencido");
    expect(status("ct-h")).toContain("Ativo");
    expect(status("ct-h")).not.toContain("Vencido");
    // o cartão do celular segue a mesma marca
    expect(txt($("[data-cartao='ct-r']"))).toContain("Vencido");
    expect(txt($("[data-cartao='ct-s']"))).not.toContain("Vencido");
  });

  it("cartão \"Vencidos\" com o número e em destaque; \"Ativos\" com a contagem recebida", async () => {
    await abrirLista([linha("ct-a", "ATIVO", "2026-12-04T00:00:00.000Z")], { ativos: 7, valorMensalTotal: 2000, valorAnualTotal: 24000, vencendo: 0, vencidos: 3, diasAviso: 60 });
    const vencidos = $("[data-card='vencidos']")!;
    expect(txt(vencidos)).toContain("3 contratos");
    expect(vencidos.querySelector("[data-card-valor]")!.getAttribute("class")).toContain("text-atrasado");
    expect(txt($("[data-card='ativos']"))).toContain("7 contratos");
    // o filtro de status (no painel Filtros) oferece "Vencido"
    await act(async () => { ($("[data-abrir-filtros]") as HTMLElement).click(); });
    expect([...document.querySelectorAll("option")].some((o) => o.value === "VENCIDO" && txt(o) === "Vencido")).toBe(true);
  });

  it("a ajuda do título explica a regra: ativos, vencido e nada de encerramento automático", async () => {
    await abrirLista([linha("ct-a", "ATIVO", null)]);
    const b = $(`[data-dica][aria-label="Ajuda: Contratos"]`);
    expect(b).toBeTruthy();
    const ajuda = txt(document.getElementById(b!.getAttribute("aria-describedby") ?? ""));
    expect(ajuda).toContain("Ativos são os contratos com status Ativo ou Em renovação");
    expect(ajuda).toContain("continua ativo e não encerra sozinho");
  });
});

describe("D14 no painel inicial (bloco Comercial)", () => {
  const dados = (extra: Record<string, unknown> = {}) => ({
    contratosAtivos: 5, contratosVencendo: 1, contratosVencidos: 2, orcamentosAbertos: null, orcamentosEnviados: null, ...extra,
  });

  it("\"Contratos vencidos\" com o número e o link para a lista já no filtro Vencido", async () => {
    const { BlocoComercial } = await import("@/components/dashboard/blocos");
    await montar(createElement(BlocoComercial, { d: dados() as any }));
    const link = [...document.querySelectorAll("a")].find((a) => txt(a).includes("Contratos vencidos"));
    expect(link).toBeTruthy();
    expect(link!.getAttribute("href")).toBe("/contratos?status=VENCIDO");
    expect(txt(link)).toContain("2");
    expect(txt(link)).toContain("fim da vigência já passou");
    const ativos = [...document.querySelectorAll("a")].find((a) => txt(a).includes("Contratos ativos"));
    expect(txt(ativos)).toContain("ativo ou em renovação");
  });

  it("sem vencidos: \"nenhum vencido\"; sem ver Contratos: o indicador some", async () => {
    const { BlocoComercial } = await import("@/components/dashboard/blocos");
    await montar(createElement(BlocoComercial, { d: dados({ contratosVencidos: 0 }) as any }));
    expect(txt(document.body)).toContain("nenhum vencido");
    act(() => root.unmount()); caixa.remove();

    await montar(createElement(BlocoComercial, { d: dados({ contratosAtivos: null, contratosVencendo: null, contratosVencidos: null }) as any }));
    expect(txt(document.body)).not.toContain("Contratos vencidos");
  });
});

describe("Contratos item 4 na lista: Término, Restam, Progresso e Próximo vencimento", () => {
  it("término com 'Restam X meses' (amarelo perto do fim), barra de progresso e a próxima cobrança (vencida em vermelho)", async () => {
    await abrirLista([
      // 01/12/2025 a 01/06/2027, hoje 05/12/2026: restam 5 meses; 370 de 548 dias = 68%
      { ...linha("ct-longe", "ATIVO", "2027-06-01T00:00:00.000Z"), proximoVencimento: { id: "cr1", data: "2026-12-10T00:00:00.000Z", valor: 1000, status: "PREVISTO" } },
      { ...linha("ct-perto", "ATIVO", "2026-12-20T00:00:00.000Z"), vencendo: true, proximoVencimento: { id: "cr2", data: "2026-12-01T00:00:00.000Z", valor: 1000, status: "ATRASADO" } },
      linha("ct-sem-fim", "ATIVO", null),
      linha("ct-encerrado", "ENCERRADO", "2026-11-30T00:00:00.000Z"),
    ], undefined, "2026-12-05");
    const cel = (id: string, sel: string) => $(`[data-contrato='${id}'] ${sel}`);

    expect(txt(cel("ct-longe", "[data-restam]"))).toBe("Restam 5 meses");
    expect(cel("ct-longe", "[data-restam]")!.getAttribute("class")).not.toContain("atencao");
    expect(cel("ct-longe", "[data-progresso]")!.getAttribute("data-progresso")).toBe("68");
    expect(txt(cel("ct-longe", "[data-proximo-vencimento]"))).toBe("10/12/2026");
    expect(cel("ct-longe", "[data-proximo-vencimento]")!.getAttribute("class")).not.toContain("atrasado");

    expect(txt(cel("ct-perto", "[data-restam]"))).toBe("Restam 15 dias");
    expect(cel("ct-perto", "[data-restam]")!.getAttribute("class")).toContain("atencao");
    expect(cel("ct-perto", "[data-proximo-vencimento]")!.getAttribute("class")).toContain("atrasado");

    expect(txt(cel("ct-sem-fim", "[data-termino]"))).toBe("Indeterminado");
    expect(cel("ct-sem-fim", "[data-progresso]")).toBeNull();
    // encerrado: só a data, sem prazo correndo
    expect(cel("ct-encerrado", "[data-restam]")).toBeNull();
    expect(cel("ct-encerrado", "[data-progresso]")).toBeNull();
  });
});
