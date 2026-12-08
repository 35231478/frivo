// @vitest-environment happy-dom
/**
 * O campo de cidade da lista nacional (IBGE): com a UF, só as cidades dela; sem UF, todas com "/UF" e escolher
 * preenche a UF; a cidade gravada casa com a lista sem acento e sem caixa; cidade fora da lista aparece marcada;
 * sem a lista (carga não rodou) volta o texto livre; a lista é pedida uma vez só.
 * E as telas que pedem cidade usam ESTE campo (cliente, local, empresa, regra de ISS).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import path from "node:path";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const LISTA = [
  { codigoIbge: "3509502", nome: "Campinas", uf: "SP" },
  { codigoIbge: "3550308", nome: "São Paulo", uf: "SP" },
  { codigoIbge: "5208707", nome: "Goiânia", uf: "GO" },
  { codigoIbge: "4301602", nome: "Campinas do Sul", uf: "RS" },
];
let resposta: unknown = LISTA;
let pedidos = 0;
let root: Root | null = null;
let caixa: HTMLDivElement | null = null;
let ultimo: { cidade: string; uf: string } | null = null;

beforeEach(async () => {
  resposta = LISTA; pedidos = 0; ultimo = null;
  vi.stubGlobal("fetch", vi.fn(async () => { pedidos++; return new Response(JSON.stringify(resposta), { status: 200 }); }));
  (await import("@/components/municipios/campo-municipio"))._esquecerListaMunicipios();
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); root = null; caixa = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)];
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };

/** O campo dentro de um formulário de verdade (o estado da tela guarda cidade e UF) */
async function montar(inicial: { cidade: string; uf: string }) {
  const { CampoMunicipio } = await import("@/components/municipios/campo-municipio");
  function Tela() {
    const [v, setV] = useState(inicial);
    return createElement("div", null,
      createElement(CampoMunicipio, { cidade: v.cidade, uf: v.uf, atributos: { "data-campo-cidade": true }, onChange: (n: { cidade: string; uf: string }) => { ultimo = n; setV(n); } }),
      createElement("output", { "data-estado": true }, `${v.cidade}|${v.uf}`));
  }
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(Tela)); });
  await esperar();
}
const abrir = () => clicar($("[data-campo-municipio] [role=combobox]"));
const opcoes = () => $$("[data-lista-busca] [role=option]").map((o) => o.textContent);

describe("campo de cidade (lista nacional do IBGE)", () => {
  it("com a UF: só as cidades dela; a cidade gravada sem acento e em outra caixa aparece escolhida", async () => {
    await montar({ cidade: "SAO PAULO", uf: "sp" });
    expect($("[data-campo-municipio] [data-valor-escolhido]")?.getAttribute("data-valor-escolhido")).toBe("3550308");
    await abrir();
    expect(opcoes()).toEqual(["Campinas", "São Paulo"]);
    expect($("[data-opcao='3509502']")?.getAttribute("data-municipio")).toBe("3509502");
    await clicar($("[data-opcao='3509502']"));
    expect(ultimo).toEqual({ cidade: "Campinas", uf: "SP" });
  });

  it("sem UF: todas, com '/UF', e escolher preenche a UF também", async () => {
    await montar({ cidade: "", uf: "" });
    await abrir();
    expect(opcoes()).toEqual(["Campinas/SP", "São Paulo/SP", "Goiânia/GO", "Campinas do Sul/RS"]);
    await clicar($("[data-opcao='5208707']"));
    expect($("[data-estado]")?.textContent).toBe("Goiânia|GO");
  });

  it("cidade gravada fora da lista: aparece como está, marcada; escolher troca pela da lista", async () => {
    await montar({ cidade: "Campinass", uf: "SP" });
    expect($("[data-campo-municipio]")?.textContent).toContain("Campinass (fora da lista do IBGE)");
    await abrir();
    expect($("[data-opcao='__fora_da_lista']")?.getAttribute("data-inativo")).toBe("true");
    await clicar($("[data-opcao='__fora_da_lista']"));
    expect(ultimo).toBeNull(); // escolher a marcada não muda nada
    await abrir();
    await clicar($("[data-opcao='3509502']"));
    expect($("[data-estado]")?.textContent).toBe("Campinas|SP");
  });

  it("limpar apaga a cidade e mantém a UF", async () => {
    await montar({ cidade: "Campinas", uf: "SP" });
    await clicar($("[data-campo-municipio] [data-limpar-busca]"));
    expect($("[data-estado]")?.textContent).toBe("|SP");
  });

  it("sem a lista (a carga ainda não rodou): o texto livre de antes, e pede de novo na próxima tela", async () => {
    resposta = [];
    await montar({ cidade: "Campinas", uf: "SP" });
    const input = $<HTMLInputElement>("input[data-campo-cidade]");
    expect(input?.value).toBe("Campinas");
    expect($("[data-campo-municipio]")).toBeNull();
    act(() => root?.unmount()); root = null;
    resposta = LISTA;
    await montar({ cidade: "Campinas", uf: "SP" });
    expect($("[data-campo-municipio]")).toBeTruthy();
    expect(pedidos).toBe(2);
  });

  it("a lista é pedida uma vez só por página (dois campos, um pedido)", async () => {
    await montar({ cidade: "", uf: "SP" });
    act(() => root?.unmount()); root = null;
    await montar({ cidade: "", uf: "GO" });
    expect(pedidos).toBe(1);
  });
});

describe("todas as telas que pedem cidade usam o campo da lista", () => {
  const RAIZ = path.resolve(__dirname, "../..");
  it.each([
    "components/forms/cliente-form.tsx",
    "components/forms/unidades-manager.tsx",
    "components/forms/unidades-local.tsx",
    "components/forms/configuracoes-client.tsx",
    "components/fiscal/iss-municipios.tsx",
  ])("%s", (f) => {
    const src = readFileSync(path.join(RAIZ, f), "utf8");
    expect(src).toContain("<CampoMunicipio");
    expect(src).not.toMatch(/<Input[^>]*value=\{[^}]*cidade\b/);
  });
});
