// @vitest-environment happy-dom
/**
 * Abertura no celular: a gaveta da importação só baixa quando abre, e o que falha ao baixar avisa sem derrubar a tela.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import path from "node:path";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const baixa = vi.hoisted(() => ({ vezes: 0, falhar: false }));
const avisos = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/components/ui/avisos", () => avisos);
vi.mock("@/components/importacao/importar-planilha", () => ({
  get GavetaImportacao() {
    baixa.vezes++;
    if (baixa.falhar) throw new Error("ChunkLoadError");
    return ({ aberto, entidade }: any) => createElement("div", { "data-gaveta": entidade, "data-aberta": String(aberto) });
  },
}));
import { GavetaImportacao } from "@/components/importacao/gaveta-importacao";

let caixa: HTMLDivElement; let root: Root;
const fechar = vi.fn();
beforeEach(() => { baixa.vezes = 0; baixa.falhar = false; fechar.mockClear(); avisos.toast.mockClear(); caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa); });
afterEach(() => { act(() => root.unmount()); caixa.remove(); });
const desenhar = async (aberto: boolean) => {
  await act(async () => { root.render(createElement(GavetaImportacao, { entidade: "clientes", aberto, onFechar: fechar })); });
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
};

describe("gaveta da importação sob demanda", () => {
  it("fechada não baixa nada; aberta baixa e mostra; fechar de novo mantém montada", async () => {
    await desenhar(false);
    expect(baixa.vezes).toBe(0);
    expect(caixa.innerHTML).toBe("");
    await desenhar(true);
    expect(caixa.querySelector("[data-gaveta='clientes']")!.getAttribute("data-aberta")).toBe("true");
    await desenhar(false);
    expect(caixa.querySelector("[data-gaveta='clientes']")!.getAttribute("data-aberta")).toBe("false");
  });

  it("não baixou: avisa e fecha, sem erro na tela; abrir de novo tenta outra vez", async () => {
    baixa.falhar = true;
    await desenhar(true);
    expect(avisos.toast).toHaveBeenCalledWith(expect.stringContaining("Não foi possível abrir a importação"), "erro");
    expect(fechar).toHaveBeenCalledTimes(1);
    await desenhar(false);
    baixa.falhar = false;
    await desenhar(true);
    expect(caixa.querySelector("[data-gaveta='clientes']")).toBeTruthy();
  });
});

describe("as telas não puxam de novo o que é sob demanda", () => {
  const ler = (p: string) => readFileSync(path.resolve(__dirname, "../..", p), "utf8");
  it.each([
    ["components/ia/frivo-ia.tsx", /^import (?!type).*conversa-frivo-ia/m],
    ["components/acoes-massa/barra.tsx", /^import (?!type).*(aplicar-fiscal-massa|definir-categoria-massa|nfse\/aplicar-fiscal")/m],
    ["components/clientes/topo-lista-clientes.tsx", /^import (?!type).*(importar-planilha|importacao\/entidades)/m],
    ["components/estoque/estoque-barra.tsx", /^import (?!type).*importar-planilha/m],
    ["app/(dashboard)/equipamentos/equipamentos-lista-client.tsx", /^import (?!type).*importar-planilha/m],
    ["app/(dashboard)/veiculos/veiculos-lista-client.tsx", /^import (?!type).*importar-planilha/m],
    ["app/(dashboard)/colaboradores/colaboradores-lista-client.tsx", /^import (?!type).*importar-planilha/m],
    ["components/tecnico/app-tecnico.tsx", /^import (?!type).*(primeiro-acesso-telas|perfil-client)/m],
    ["components/tecnico/primeiro-acesso.tsx", /^import (?!type).*(primeiro-acesso-telas|perfil-client|minha-assinatura)/m],
    ["lib/nfse/aplicar-fiscal-form.ts", /^import /m],
    ["lib/estoque/definir-categoria-form.ts", /^import /m],
  ])("%s", (arquivo, proibido) => { expect(ler(arquivo)).not.toMatch(proibido); });
});
