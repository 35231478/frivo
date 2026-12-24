// @vitest-environment happy-dom
/**
 * Cada tipo de serviço (24/12): a OS de UM equipamento abre direto nele. O serviço (instalação, desinstalação…) e o
 * problema relatado ficam à vista na tela do equipamento; com mais de um, o técnico já passou pela tela da OS.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { ServicoNoEquipamento } from "@/components/tecnico/os-moldura";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";

vi.mock("@/components/tecnico/contexto", async (original) => ({ ...(await original<object>()), useTecnico: () => ({ config: CONFIG_APP_PADRAO }) }));
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root; let caixa: HTMLDivElement;
afterEach(() => { act(() => root.unmount()); caixa.remove(); });
const abrir = (p: { tipo?: string | null; descricao?: string; chamado?: boolean; n?: number }) => {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  const tipoOs = p.tipo === null ? null : { nome: p.tipo ?? "Manutenção corretiva", cor: "" };
  const r: any = { cartao: { titulo: "Atividade", tipoOs, osNumero: "OS-1", descricao: p.descricao ?? "", ...(p.chamado && { chamado: { numero: "1" } }), equipamentos: p.n ?? 1 } };
  const x: any = { atividade: { id: "a", titulo: "Atividade", tipoOs }, equipamentos: Array.from({ length: p.n ?? 1 }, () => ({})) };
  act(() => root.render(createElement(ServicoNoEquipamento, { r, x })));
};
const t = (sel: string) => (caixa.querySelector(sel)?.textContent ?? "").trim();

describe("o serviço na tela do equipamento", () => {
  it("OS de um equipamento: o tipo de serviço e o texto da OS; do chamado, 'Problema relatado'", () => {
    abrir({ descricao: "Vazamento de água após o serviço" });
    expect([t("h2"), t("[data-texto-servico]")]).toEqual(["Manutenção corretiva", "Vazamento de água após o serviço"]);
    act(() => root.unmount()); caixa.remove();
    abrir({ descricao: "Não gela", chamado: true });
    expect([t("h2"), t("[data-texto-servico]")]).toEqual(["Problema relatado", "Não gela"]);
  });
  it("sem descrição, ou igual ao tipo: só o tipo, uma vez", () => {
    abrir({ tipo: "Desinstalação", descricao: "desinstalação" });
    expect([t("h2"), t("[data-texto-servico]")]).toEqual(["O que fazer", "Desinstalação"]);
  });
  it("mais de um equipamento: nada (já está na tela da OS); texto longo abre no 'Ver tudo'", () => {
    abrir({ descricao: "Não gela", n: 2 });
    expect(caixa.innerHTML).toBe("");
    act(() => root.unmount()); caixa.remove();
    abrir({ descricao: "Câmara com temperatura alta. ".repeat(12) });
    expect(caixa.querySelector("[data-texto-servico]")!.className).toContain("line-clamp-4");
    act(() => caixa.querySelector<HTMLButtonElement>("[data-ver-tudo-servico]")!.click());
    expect(caixa.querySelector("[data-texto-servico]")!.className).not.toContain("line-clamp-4");
  });
  it("a tela do equipamento mostra o bloco no topo", () => {
    expect(readFileSync("components/tecnico/equipamento.tsx", "utf8")).toContain("<ServicoNoEquipamento r={r} x={x} />");
  });
});
