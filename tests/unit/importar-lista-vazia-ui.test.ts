// @vitest-environment happy-dom
/** O "Importar planilha" da lista vazia: a lista só recarrega ao fechar, para o resultado não sumir junto com o botão. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { ImportarNoVazio } from "@/components/importacao/importar-no-vazio";
import { ImportarPlanilha } from "@/components/importacao/importar-planilha";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/clientes", useSearchParams: () => new URLSearchParams() }));

let root: Root;
let caixa: HTMLDivElement;
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); vi.clearAllMocks(); });
const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const botao = (t: RegExp) => [...document.querySelectorAll<HTMLElement>("button")].find((b) => t.test(b.textContent || b.getAttribute("aria-label") || ""))!;
const clicar = async (el: HTMLElement) => { await act(async () => el.click()); await esperar(); };

async function importar(atualizarAoFechar: boolean) {
  await importarCom(createElement(ImportarPlanilha, { entidade: "clientes", rotulo: "Importar planilha", atualizarAoFechar }), /Importar planilha/);
}
async function importarCom(tela: ReactElement, rotulo: RegExp) {
  const linha = { linha: 2, rotulo: "Dona Célia", status: "criar", erros: [], avisos: [], valores: {} };
  vi.stubGlobal("fetch", vi.fn(async (u: string, o?: RequestInit) => {
    if (o?.method !== "POST") return Response.json({ valor: null });
    const confirma = u.includes("confirmar") || (o.body as FormData).get("confirmar") != null;
    return Response.json(confirma ? { criados: 1, atualizados: 0 } : { analise: { linhas: [linha], resumo: { total: 1, criar: 1, atualizar: 0, erro: 0, fora: 0 }, colunasIgnoradas: [] } });
  }));
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), usuarioId: "u1", children: tela } as any)));
  await clicar(botao(rotulo));
  const campo = document.querySelector<HTMLInputElement>("input[type=file]")!;
  Object.defineProperty(campo, "files", { configurable: true, value: [new File(["nome\nDona Célia"], "clientes.csv", { type: "text/csv" })] });
  await act(async () => { campo.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
  await clicar(botao(/Confirmar importação/));
}

describe("importar na lista vazia", () => {
  it("o resultado fica na janela e a lista recarrega ao fechar", async () => {
    await importar(true);
    expect(document.querySelector("[data-resultado]")?.textContent).toContain("Importação concluída");
    expect(nav.refresh).not.toHaveBeenCalled();
    await clicar(botao(/^Fechar/));
    expect(nav.refresh).toHaveBeenCalledTimes(1);
  });
  it("nas outras telas segue igual: a lista recarrega ao concluir", async () => {
    await importar(false);
    expect(nav.refresh).toHaveBeenCalledTimes(1);
  });
  it("cadastro e Situação de estoque sem nenhum registro: a janela fica com o resultado, e a lista recarrega ao fechar", async () => {
    const recarregar = vi.fn();
    await importarCom(createElement(ImportarNoVazio, { entidade: "produtos", plural: "produtos", onConcluido: recarregar }), /Importar produtos/);
    expect(document.querySelector("[data-resultado]")?.textContent).toContain("Importação concluída");
    expect(recarregar).not.toHaveBeenCalled();
    await clicar(botao(/^Fechar/));
    expect(recarregar).toHaveBeenCalledTimes(1);
    expect(nav.refresh).not.toHaveBeenCalled();
  });
  it("sem confirmar nada, fechar não recarrega; sem quem recarregue, recarrega a página", async () => {
    await importarCom(createElement(ImportarNoVazio, { entidade: "produtos", plural: "produtos" }), /Importar produtos/);
    await clicar(botao(/^Fechar/));
    expect(nav.refresh).toHaveBeenCalledTimes(1);
    await clicar(botao(/Importar produtos/));
    await clicar(botao(/^Fechar/));
    expect(nav.refresh).toHaveBeenCalledTimes(1);
  });
});
