// @vitest-environment happy-dom
/** O responsável técnico assina na página de impressão, fora do painel: a pergunta e os avisos precisam aparecer ali */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { cancelarConfirmacao } from "@/components/ui/avisos";
import { FaixaRevisaoRt } from "@/components/relatorio/revisao-rt";
import { textoDaPendencia } from "@/lib/relatorio-os/revisao-rt";

const m = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", async (o) => ({ ...(await o<object>()), useRouter: () => m }));
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null; let caixa: HTMLDivElement | null = null;
afterEach(async () => { await act(async () => { cancelarConfirmacao(); root?.unmount(); }); caixa?.remove(); vi.unstubAllGlobals(); m.refresh.mockClear(); });

const abrir = async (marca: string | null) => {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(FaixaRevisaoRt, { osId: "os1", texto: "Aguarda a revisão", assinado: false, marca })); });
};
const clicar = async (sel: string) => { await act(async () => { document.querySelector<HTMLElement>(sel)!.click(); await new Promise((r) => setTimeout(r, 20)); }); };

describe("Assinar relatório", () => {
  it("pergunta, envia a marca do que foi lido e atualiza a página", async () => {
    const fetchFalso = vi.fn(async () => new Response("{}", { status: 200 })); vi.stubGlobal("fetch", fetchFalso);
    await abrir("a".repeat(64));
    await clicar("[data-assinar-rt]");
    expect(fetchFalso).not.toHaveBeenCalled();
    await clicar("[data-confirmar-sim]");
    expect(fetchFalso).toHaveBeenCalledWith("/api/ordens/os1/relatorio-rt", expect.objectContaining({ method: "POST", body: JSON.stringify({ marca: "a".repeat(64) }) }));
    expect(m.refresh).toHaveBeenCalled();
    expect(document.querySelector("[data-toast=sucesso]")?.textContent).toContain("Relatório assinado.");
  });
  it("recusado: mostra o motivo e não atualiza", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ erro: "Cadastre a assinatura." }), { status: 409 })));
    await abrir("a".repeat(64));
    await clicar("[data-assinar-rt]"); await clicar("[data-confirmar-sim]");
    expect(document.querySelector("[data-toast=erro]")?.textContent).toContain("Cadastre a assinatura.");
    expect(m.refresh).not.toHaveBeenCalled();
  });
  it("quem não é o responsável técnico só lê a frase", async () => {
    await abrir(null);
    expect(document.querySelector("[data-assinar-rt]")).toBeNull();
    const rt = { id: "t", nome: "Beatriz Lemos", semAcesso: false };
    expect(textoDaPendencia({ situacao: "PENDENTE", rt, osConcluida: true, mudou: true })).toContain("Aguarda nova revisão de Beatriz Lemos");
    expect(textoDaPendencia({ situacao: "PENDENTE", rt, osConcluida: false, mudou: false })).toContain("Depois da conclusão da OS");
  });
});
