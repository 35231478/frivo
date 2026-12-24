// @vitest-environment happy-dom
/** Vários arquivos de uma vez na tela: a ordem, a espera de quem depende, a parada no erro e no que atualiza, e continuar. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { Assunto } from "@/lib/importacao/reconhecer";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: () => {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/importacao/importar-planilha", () => ({
  AssistenteImportacao: ({ entidade, inicial, onConcluido }: any) => createElement("button", { "data-assistente": `${entidade}:${inicial.name}`, onClick: () => onConcluido({ criados: 5, atualizados: 0 }) }),
}));
vi.mock("@/components/importacao/importar-lancamentos", () => ({
  Assistente: ({ inicial, onImportado }: any) => createElement("button", { "data-lancamentos": inicial.name, onClick: () => onImportado({ receitas: 3, despesas: 2 }) }),
}));

const TODOS: Assunto[] = ["clientes", "fornecedores", "unidades", "produtos", "lancamentos"];
let caixa: HTMLDivElement, root: Root, chamadas: string[];
let resumos: Record<string, any>;
const r = (criar: number, mais = {}) => ({ criar, atualizar: 0, erros: 0, ...mais });
beforeEach(() => {
  caixa = document.body.appendChild(document.createElement("div")); root = createRoot(caixa); chamadas = [];
  resumos = { clientes: r(10), fornecedores: r(4), unidades: r(20), produtos: r(7) };
  globalThis.fetch = vi.fn(async (url: string, o?: RequestInit) => {
    const f = o!.body as FormData, nome = (f.get("arquivo") as File).name, alvo = String(url).split("/").pop()!, etapa = f.get("etapa");
    if (alvo === "reconhecer") {
      if (nome.startsWith("ruim")) return Response.json({ erro: "Arquivo não é uma planilha." }, { status: 400 });
      const a = nome.split(".")[0];
      return Response.json({ assunto: a === "misterio" ? null : a, linhas: 9 });
    }
    chamadas.push(`${etapa} ${alvo}`);
    if (etapa === "previa") return Response.json({ analise: { resumo: resumos[alvo] } });
    return Response.json({ criados: resumos[alvo].criar, atualizados: resumos[alvo].atualizar });
  }) as any;
});
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ""; });

const $ = (s: string) => document.querySelector<HTMLElement>(s)!;
const espera = async () => { for (let i = 0; i < 30; i++) await new Promise((x) => setTimeout(x, 0)); };
const linha = (n: string) => $(`[data-arquivo='${n}.xlsx']`);
const clicar = (s: string) => act(async () => { $(s).click(); await espera(); });
async function soltar(...nomes: string[]) {
  const { VariosArquivos } = await import("@/components/importacao/varios-arquivos");
  await act(async () => { root.render(createElement(VariosArquivos, { liberados: TODOS })); });
  const e = new Event("drop", { bubbles: true, cancelable: true });
  Object.assign(e, { dataTransfer: { files: nomes.map((n) => new File(["x"], n.includes(".") ? n : `${n}.xlsx`)) } });
  await act(async () => { $("[data-soltar-planilhas]").dispatchEvent(e); await espera(); });
}

describe("vários arquivos de uma vez", () => {
  it("põe em ordem, mostra o que grava e importa um depois do outro", async () => {
    await soltar("lancamentos", "unidades", "produtos", "clientes");
    expect([...document.querySelectorAll("[data-arquivo]")].map((l) => l.getAttribute("data-arquivo"))).toEqual(["clientes.xlsx", "unidades.xlsx", "produtos.xlsx", "lancamentos.xlsx"]);
    expect(linha("clientes").textContent).toContain("10 a criar");
    expect(linha("unidades").textContent).toContain("espera clientes");
    // Nada gravado antes de Importar; o que depende ainda não foi conferido
    expect(chamadas).toEqual(["previa clientes", "previa produtos"]);
    chamadas.length = 0;
    await clicar("[data-importar-todas]");
    expect(chamadas).toEqual(["previa clientes", "confirmar clientes", "previa unidades", "confirmar unidades", "previa produtos", "confirmar produtos"]);
    expect($("[data-resumo-lote]").textContent).toBe("3 de 4 arquivos no Frivo.");
    // Receitas e despesas: sempre pela conferência própria
    expect(linha("lancamentos").dataset.estado).toBe("olhar");
    await act(async () => { linha("lancamentos").querySelector<HTMLElement>("[data-conferir]")!.click(); await espera(); });
    await clicar("[data-lancamentos='lancamentos.xlsx']");
    expect(linha("lancamentos").textContent).toContain("5 criados");
  });

  it("com erro, para esse e quem depende dele; os outros entram; resolvido na conferência, continua", async () => {
    resumos.clientes = r(8, { erros: 2 });
    await soltar("clientes", "unidades", "fornecedores");
    expect(linha("clientes").textContent).toContain("2 com erro");
    chamadas.length = 0;
    await clicar("[data-importar-todas]");
    expect(chamadas.filter((c) => c.startsWith("confirmar"))).toEqual(["confirmar fornecedores"]);
    expect(linha("unidades").dataset.estado).toBe("espera");
    await act(async () => { linha("clientes").querySelector<HTMLElement>("[data-conferir]")!.click(); await espera(); });
    await clicar("[data-assistente='clientes:clientes.xlsx']");
    expect(linha("clientes").textContent).toContain("5 criados");
    await clicar("[data-importar-todas]");
    expect(linha("unidades").dataset.estado).toBe("feita");
  });

  it("atualizar cadastro existente só depois de mostrar o número", async () => {
    resumos.unidades = r(1, { atualizar: 6 });
    await soltar("clientes", "unidades");
    await clicar("[data-importar-todas]");
    expect(chamadas).not.toContain("confirmar unidades");
    expect(linha("unidades").textContent).toContain("6 a atualizar");
    await clicar("[data-importar-todas]");
    expect(chamadas).toContain("confirmar unidades");
  });

  it("não reconhecida pede o cadastro; sem permissão, arquivo estragado e PDF ficam de fora com o motivo", async () => {
    await soltar("misterio", "pmocs", "ruim", "foto.pdf");
    expect(linha("misterio").textContent).toContain("Escolha o cadastro");
    expect(linha("pmocs").textContent).toContain("Sem permissão para importar planos PMOC");
    expect(linha("ruim").textContent).toContain("Arquivo não é uma planilha.");
    expect($("[role=alert]").textContent).toContain("Só planilha");
    expect($("[data-importar-todas]")).toBeNull();
    const s = linha("misterio").querySelector("select")!;
    await act(async () => { s.value = "produtos"; s.dispatchEvent(new Event("change", { bubbles: true })); await espera(); });
    expect(linha("misterio").textContent).toContain("7 a criar");
  });
});
