// @vitest-environment happy-dom
/**
 * O Relatório mensal em Outras ações do contrato (a rede de lojas). DOM real, dados fictícios.
 *  - a janela traz os meses do contrato e, com mais de um local, o campo Local (o contrato inteiro vem escolhido);
 *  - com um local só, o campo não aparece; o contrato que ainda não começou não tem o item;
 *  - a rota do escritório usa Contratos › Visualizar.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/contratos/k", useSearchParams: () => new URLSearchParams() }));

let root: Root;
const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const LOJAS = [{ id: "u10", nome: "Loja 10" }, { id: "u2", nome: "Loja 2" }];
async function abrir(relatorio: { meses: string[]; locais: { id: string; nome: string }[] }) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { OutrasAcoesContrato } = await import("@/components/contratos/outras-acoes-contrato");
  const caixa = document.body.appendChild(document.createElement("div"));
  root = createRoot(caixa);
  const el = createElement(OutrasAcoesContrato, { contrato: { id: "k", numero: "CT-1", status: "ATIVO", cliente: "Rede", clienteId: "c" }, podeEditar: false, podeCancelar: false, duplicarHref: null, relatorio });
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "ADMIN", permissoes: permissoesTotais(), children: el })); });
  await act(async () => { (document.querySelector("[data-outras-acoes-contrato]") as HTMLElement).click(); });
  await esperar();
  return [...document.querySelectorAll('[role="menuitem"]')].find((x) => /Relatório mensal/.test(x.textContent ?? "")) as HTMLElement | undefined;
}
afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ""; });

describe("Relatório mensal no contrato", () => {
  it("a rede: o Local com o contrato inteiro escolhido, as lojas em ordem e o PDF em outra aba", async () => {
    const item = await abrir({ meses: ["2026-12", "2026-11"], locais: LOJAS });
    await act(async () => item!.click());
    await esperar();
    const form = document.querySelector("[data-dialogo-relatorio-mensal]") as HTMLFormElement;
    expect([form.getAttribute("action"), form.getAttribute("target")]).toEqual(["/api/contratos/k/relatorio-mensal", "_blank"]);
    expect([...form.querySelectorAll('[name="local"] option')].map((o) => o.textContent)).toEqual(["Todos os locais, com resumo", "Loja 2", "Loja 10"]);
    expect([...form.querySelectorAll('[name="mes"] option')].map((o) => o.textContent)).toEqual(["Dezembro de 2026", "Novembro de 2026"]);
    expect(form.querySelector("label[for=relatorio-local]")).toBeTruthy();
  });

  it("um local só: sem o campo Local; sem mês, sem o item", async () => {
    const item = await abrir({ meses: ["2026-11"], locais: LOJAS.slice(0, 1) });
    await act(async () => item!.click());
    await esperar();
    expect(document.querySelector('[name="local"]')).toBeNull();
    await act(async () => root.unmount());
    document.body.innerHTML = "";
    expect(await abrir({ meses: [], locais: LOJAS })).toBeUndefined();
  });

  it("a rota do escritório pede Contratos › Visualizar e só lê a empresa da sessão", () => {
    const rota = fs.readFileSync("app/api/contratos/[id]/relatorio-mensal/route.ts", "utf8");
    expect(rota).toContain('exigirPermissao("contratos", "visualizar")');
    expect(rota).toContain("empresaId: guard.session.user!.empresaId");
  });
});
