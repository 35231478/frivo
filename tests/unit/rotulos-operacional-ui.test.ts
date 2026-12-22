// @vitest-environment happy-dom
/**
 * Robô de acessibilidade (ROBO-06..18): todo controle do operacional tem nome para o leitor de tela.
 *  - o seletor dentro de um Controller (react-hook-form) recebe o id do rótulo do FormField pelo contexto:
 *    sem isso o "Cliente" do Contrato (novo e editar) era um combobox sem nome;
 *  - Relatório de manutenções: setas do mês, Mês, Ano e Status;
 *  - Pedido de compra: o rótulo de cada coluna do item aponta para o campo (Qtd e Un. não tinham nome);
 *  - App do colaborador: os campos de arquivo escondidos da imagem da conversa e do setor.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { act, createElement, useState, type ReactElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import fs from "node:fs";
import path from "node:path";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/contratos", useSearchParams: () => new URLSearchParams(),
}));

const RAIZ = path.resolve(__dirname, "../..");
let root: Root | undefined, caixa: HTMLDivElement | undefined;
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); document.body.innerHTML = ""; });
const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").replace(/\*$/, "").trim();
/** O nome como o leitor de tela lê (os casos usados aqui: aria-label ou <label for>) */
const nome = (el: Element | null) => {
  if (!el) return "";
  const a = el.getAttribute("aria-label"); if (a) return a;
  const id = el.getAttribute("id");
  return id ? txt(document.querySelector(`label[for="${CSS.escape(id)}"]`)) : "";
};

async function montar(el: ReactElement) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: "ADMIN", permissoes: permissoesTotais(), children: el })); });
  await esperar();
}

/** Como o Controller do react-hook-form: um componente em volta do seletor, que não repassa o id */
function ComoController({ render }: { id?: string; render: () => ReactNode }) { return createElement("div", null, render()); }

describe("seletor dentro de um Controller: o rótulo do FormField vira o nome", () => {
  it("SelectCadastroRapido (Cliente do Contrato)", async () => {
    const { FormField } = await import("@/components/ui/form-field");
    const { SelectCadastroRapido } = await import("@/components/ui/select-cadastro-rapido");
    function Tela() {
      const [v, setV] = useState("");
      return createElement(FormField, { label: "Cliente", required: true,
        children: createElement(ComoController, { render: () => createElement(SelectCadastroRapido, {
          value: v, onChange: setV, opcoes: [{ value: "c1", label: "Casa & Estilo" }], entidade: { singular: "cliente", plural: "clientes" },
          campos: [{ nome: "nome", label: "Nome", obrigatorio: true }], criar: async () => ({ value: "n", label: "Novo" }),
          permissao: { modulo: "clientes", acao: "criar" },
        }) }) });
    }
    await montar(createElement(Tela));
    const combo = $("button[role=combobox]");
    expect(combo).toBeTruthy();
    expect(nome(combo)).toBe("Cliente");
  });

  it("BuscaSelect", async () => {
    const { FormField } = await import("@/components/ui/form-field");
    const { BuscaSelect } = await import("@/components/ui/busca-select");
    function Tela() {
      const [v, setV] = useState("");
      return createElement(FormField, { label: "Técnico",
        children: createElement(ComoController, { render: () => createElement(BuscaSelect, { value: v, onChange: setV, options: [{ value: "t1", label: "Rafael" }] }) }) });
    }
    await montar(createElement(Tela));
    expect(nome($("button[role=combobox]"))).toBe("Técnico");
  });

  it("com o id dado pela tela, vale o da tela (o contexto não sobrescreve)", async () => {
    const { FormField } = await import("@/components/ui/form-field");
    const { SelectCadastroRapido } = await import("@/components/ui/select-cadastro-rapido");
    await montar(createElement(FormField, { label: "Cliente", children: createElement(SelectCadastroRapido, {
      id: "cliente-da-tela", value: "", onChange: () => {}, opcoes: [{ value: "c1", label: "Casa & Estilo" }], entidade: { singular: "cliente", plural: "clientes" },
      campos: [], criar: async () => ({ value: "n", label: "Novo" }), permissao: { modulo: "clientes", acao: "criar" },
    }) }));
    const combo = $("button[role=combobox]");
    expect(combo?.id).toBe("cliente-da-tela");
    expect(nome(combo)).toBe("Cliente");
  });
});

describe("Relatório de manutenções: os controles do mês e o filtro têm nome", () => {
  it("setas, Mês, Ano e Status", async () => {
    const { RelatorioContratosClient } = await import("@/components/contratos/relatorio-contratos-client");
    await montar(createElement(RelatorioContratosClient, { mes: 12, ano: 2026, itens: [], tecnicos: [], clientes: [] }));
    const setas = [...document.querySelectorAll("button.p-2.rounded-lg.border")];
    expect(setas.map(nome)).toEqual(["Mês anterior", "Próximo mês"]);
    const selects = [...document.querySelectorAll("select")];
    expect(selects.map(nome)).toEqual(["Mês", "Situação"]);
    expect(nome($("input[type=number]"))).toBe("Ano");
    for (const el of document.querySelectorAll("button, select, input")) {
      const n = nome(el) || txt(el);
      expect(n, el.outerHTML.slice(0, 120)).not.toBe("");
    }
  });
});

describe("Pedido de compra e App do colaborador (no código: o editor do pedido depende da API)", () => {
  const ler = (f: string) => fs.readFileSync(path.join(RAIZ, f), "utf8");
  it("cada rótulo do item aponta para o seu campo", () => {
    const src = ler("components/compras/editor-pedido.tsx");
    for (const [rotulo, campo] of [["Descrição", "descricao"], ["Qtd", "quantidade"], ["Un.", "unidade"], ["Estimado \\(R\\$/un\\.\\)", "estimado"]]) {
      expect(src).toMatch(new RegExp(`htmlFor=\\{\`item-\\$\\{it\\._k\\}-${campo}\`\\}[^>]*>${rotulo}</label>\\s*<Input id=\\{\`item-\\$\\{it\\._k\\}-${campo}\`\\}`));
    }
  });
  it("os campos de arquivo escondidos têm nome e saem da ordem do Tab (o botão ao lado é quem abre)", () => {
    expect(ler("components/equipes/conversa-config.tsx")).toMatch(/data-arquivo-conversa\s+aria-label="Imagem da conversa" tabIndex=\{-1\}/);
    expect(ler("components/equipes/setores-config.tsx")).toMatch(/data-arquivo-setor\s+aria-label="Imagem do setor" tabIndex=\{-1\}/);
  });
});
