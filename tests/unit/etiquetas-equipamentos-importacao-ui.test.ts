// @vitest-environment happy-dom
/**
 * A tela dos importadores que completam os equipamentos (fotos e etiquetas QR), DOM real e servidor falso: a prévia
 * mostra a aba e a linha, o que foi pulado e a situação; grava 100 etiquetas por vez, todas no mesmo lote, e só as
 * achadas; quem não pode não vê o botão.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ImportarEtiquetasEquipamentos } from "@/components/implantacao/importar-fotos-equipamentos";
import { PainelImplantacao } from "@/components/implantacao/painel-implantacao";
import { ModulosProvider } from "@/components/providers/modulos-provider";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";
import { montarEtapas, progresso, type Contagens } from "@/lib/implantacao/etapas";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }), usePathname: () => "/configuracoes", useSearchParams: () => new URLSearchParams() }));

let root: Root | null = null;
afterEach(() => { act(() => root?.unmount()); vi.unstubAllGlobals(); document.body.innerHTML = ""; });
const $ = (s: string) => document.querySelector<HTMLElement>(s);
const espera = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
async function render(el: ReactElement, permissoes: Permissoes = permissoesTotais(), desligados: string[] = []) {
  const caixa = document.body.appendChild(document.createElement("div"));
  root = createRoot(caixa);
  await act(async () => { root!.render(createElement(ModulosProvider as any, { desligados }, createElement(PermissoesProvider as any, { permissoes, role: "OPERADOR" }, el))); });
}

describe("importar etiquetas QR dos equipamentos", () => {
  it("prévia com aba, linha e puladas; grava de 100 em 100, só as achadas, no mesmo lote", async () => {
    const achadas = Array.from({ length: 130 }, (_, i) => ({ linha: i + 2, aba: "Split", linhaAba: i + 2, situacao: "achado", chave: `S${i}`, qr: "q", equipamento: `Equip ${i}` }));
    const emUso = { linha: 140, aba: "Cassete", linhaAba: 3, situacao: "em_uso", motivo: "este QR Code já está em outra etiqueta", chave: "X", qr: "q" };
    const envios: { linhas: number[]; loteId: string }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, o: { body: FormData }) => {
      expect(url).toBe("/api/importacao/etiquetas-equipamentos");
      if (o.body.get("etapa") === "previa")
        return Response.json({ analise: { linhas: [...achadas, emUso], resumo: { total: 131, achado: 130, nao_achado: 0, repetido: 0, ja_tem: 0, em_uso: 1, invalido: 0 }, colunasIgnoradas: [], puladas: 4, abasIgnoradas: ["Resumo"] } });
      const linhas = JSON.parse(String(o.body.get("linhas")));
      envios.push({ linhas, loteId: String(o.body.get("loteId")) });
      return Response.json({ loteId: "l1", resultados: linhas.map((linha: number) => (linha === 5 ? { linha, ok: false, erro: "o equipamento foi apagado" } : { linha, ok: true })) });
    }));
    const pronto = vi.fn();
    await render(createElement(ImportarEtiquetasEquipamentos, { onConcluido: pronto }));
    await act(async () => { $("[data-acao='importar-etiquetas-equipamentos']")!.click(); });
    const campo = $("[data-campo='arquivo-etiquetas']") as HTMLInputElement;
    Object.defineProperty(campo, "files", { value: [new File(["x"], "e.xlsx")], configurable: true });
    await act(async () => { campo.dispatchEvent(new Event("change", { bubbles: true })); });
    await espera();
    expect($("[data-puladas]")!.textContent).toBe("4 linhas sem etiqueta: puladas.");
    expect($("[data-previa='etiquetas']")!.textContent).toMatch(/Abas sem as colunas da planilha \(ignoradas\): Resumo/);
    expect($("[data-linha='140']")!.textContent).toMatch(/3Cassete.*QR Code em uso.*já está em outra etiqueta/);
    expect($("[data-acao='gravar-etiquetas']")!.textContent).toBe("Importar 130 etiquetas");
    await act(async () => { $("[data-acao='gravar-etiquetas']")!.click(); });
    await espera();
    expect(envios.map((e) => [e.linhas.length, e.loteId])).toEqual([[100, ""], [30, "l1"]]);
    expect($("[data-resultado]")!.textContent).toMatch(/130 de 130 · 129 etiquetas importadas · 1 com erro/);
    expect($("[data-erros]")!.textContent).toMatch(/linha 5 da aba Split.*Equip 3.*foi apagado/);
    expect(pronto).toHaveBeenCalledOnce();
  });

  it("na Implantação: a etapa com o botão e o modelo; sem editar equipamentos, sem botão", async () => {
    const C: Contagens = { dadosEmpresa: true, logo: true, tiposOs: 1, usuarios: 1, clientes: 1, unidades: 1, contatos: 1, equipamentos: 5, produtosEstoque: 1, produtosComSaldo: 1, colaboradores: 1, veiculos: 1, contratos: 1, pmocs: 1 };
    const etapas = montarEtapas(C, () => true);
    await render(createElement(PainelImplantacao as any, { etapas, progresso: progresso(etapas) }));
    const etapa = $("[data-etapa='etiquetasEquipamentos']")!;
    expect(etapa.querySelector("[data-acao='importar-etiquetas-equipamentos']")!.textContent).toMatch(/Importar etiquetas/);
    expect(etapa.querySelector("[data-modelo]")!.getAttribute("href")).toBe("/api/importacao/etiquetas-equipamentos/modelo?formato=xlsx");
    act(() => root!.unmount()); document.body.innerHTML = "";
    await render(createElement(PainelImplantacao as any, { etapas, progresso: progresso(etapas) }), montarPermissoes({ equipamentos: ["visualizar"], configuracoes: ["gerenciar"] }));
    expect($("[data-acao='importar-etiquetas-equipamentos']")).toBeNull();
  });
});
