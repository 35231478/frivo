// @vitest-environment happy-dom
/**
 * Defeitos da sessão QA (docs/varredura/qa.md, dono Configurações) nos componentes compartilhados:
 *  - "frivo by Termofrio" no menu de outra empresa: a assinatura só aparece onde a tela pede (o site do produto);
 *  - QA-12: a Implantação numera só as etapas que contam ("0 de 7" e a lista até 7); a opcional sem número;
 *  - QA-20: o seletor de cliente (orçamento, OS) com papéis ARIA, rótulo na busca e teclado; /clientes/novo sem
 *    permissão mostra "Sem permissão".
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import path from "node:path";
import { montarEtapas, progresso, type Contagens } from "@/lib/implantacao/etapas";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

const RAIZ = path.resolve(__dirname, "../..");
let root: Root | null = null; let caixa: HTMLDivElement | null = null;
afterEach(async () => { if (root) await act(async () => root!.unmount()); caixa?.remove(); root = null; caixa = null; });
const $ = (sel: string) => document.body.querySelector(sel) as HTMLElement | null;
async function montar(el: any) {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(el); });
}

describe("\"by Termofrio\" fora das telas das empresas", () => {
  it("o logo sem a assinatura por padrão (menu, login, erro); só quem pede mostra", async () => {
    const { FrivoLogo } = await import("@/components/layout/frivo-logo");
    expect(renderToStaticMarkup(createElement(FrivoLogo, { size: "sm", variant: "dark" }))).not.toContain("Termofrio");
    expect(renderToStaticMarkup(createElement(FrivoLogo, { showSubtitle: true }))).toContain("by Termofrio");
  });

  it("a abertura do app instalado também não assina", () => {
    expect(readFileSync(path.join(RAIZ, "components/pwa/splash-screen.tsx"), "utf8")).not.toMatch(/>\s*by Termofrio\s*</);
  });
});

describe("QA-12: numeração da Implantação", () => {
  const VAZIO: Contagens = { dadosEmpresa: false, logo: false, tiposOs: 0, usuarios: 1, clientes: 0, unidades: 0, contatos: 0, equipamentos: 0, produtosEstoque: 0, produtosComSaldo: 0, colaboradores: 0, veiculos: 0, contratos: 0, pmocs: 0 };

  it("as obrigatórias de 1 a N (N = o total do cabeçalho); a opcional sem número e sem \"Opcional\" repetido no texto", () => {
    const etapas = montarEtapas(VAZIO, () => true);
    const p = progresso(etapas);
    const numeros = etapas.filter((e) => !e.opcional).map((e) => e.numero);
    expect(numeros).toEqual(Array.from({ length: p.total }, (_, i) => i + 1));
    const opcional = etapas.find((e) => e.opcional)!;
    expect(opcional.numero).toBeNull();
    expect(opcional.descricao).not.toMatch(/opcional/i);
  });
});

describe("QA-20: seletor de cliente acessível", () => {
  const OPCOES = Array.from({ length: 8 }, (_, i) => ({ value: `c${i}`, label: `Cliente Fictício ${i}` }));

  it("combobox → listbox com options; a busca tem rótulo; ↓ ↓ Enter escolhe, Esc fecha e devolve o foco", async () => {
    const { SelectCadastroRapido } = await import("@/components/ui/select-cadastro-rapido");
    const onChange = vi.fn();
    await montar(createElement(SelectCadastroRapido as any, {
      value: "", onChange, opcoes: OPCOES, id: "cli", campos: [], criar: async () => null,
      entidade: { singular: "cliente", plural: "clientes" },
    }));
    const botao = $("#cli")!;
    expect(botao.getAttribute("role")).toBe("combobox");
    expect(botao.getAttribute("aria-haspopup")).toBe("listbox");
    expect(botao.getAttribute("aria-expanded")).toBe("false");
    await act(async () => { botao.click(); });
    expect(botao.getAttribute("aria-expanded")).toBe("true");
    const lista = $("[role='listbox']")!;
    expect(botao.getAttribute("aria-controls")).toBe(lista.id);
    expect(lista.querySelectorAll("[role='option']")).toHaveLength(8);
    const busca = $("input[role='searchbox']") as HTMLInputElement;
    expect(busca.getAttribute("aria-label")).toBe("Pesquisar cliente");
    const tecla = async (key: string) => { await act(async () => { busca.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })); }); };
    await tecla("ArrowDown"); await tecla("ArrowDown");
    expect(busca.getAttribute("aria-activedescendant")).toBe(`${lista.id}-1`);
    await tecla("Enter");
    expect(onChange).toHaveBeenLastCalledWith("c1");
    expect($("[role='listbox']")).toBeNull();
    expect(document.activeElement).toBe(botao);
    await act(async () => { botao.click(); });
    await act(async () => { ($("input[role='searchbox']") as HTMLElement).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect($("[role='listbox']")).toBeNull();
    expect(document.activeElement).toBe(botao);
  });

  it("o combobox de cliente das outras telas: a busca é combobox com rótulo; a lista e as opções têm papel", async () => {
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify([{ valor: "c1", nome: "Hotel Fictício", tipo: "Cliente", falta: false }]), { status: 200 })) as any;
    const { ClienteCombobox } = await import("@/components/ui/cliente-combobox");
    await montar(createElement(ClienteCombobox, { value: "", onChange: () => {} }));
    const busca = $("input[role='combobox']") as HTMLInputElement;
    expect(busca.getAttribute("aria-label")).toBe("Pesquisar cliente");
    await act(async () => { busca.focus(); busca.dispatchEvent(new FocusEvent("focusin", { bubbles: true })); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(busca.getAttribute("aria-expanded")).toBe("true");
    expect($("[role='listbox']")?.getAttribute("aria-label")).toBe("Clientes");
    expect($("[role='listbox'] [role='option']")?.textContent).toContain("Hotel Fictício");
  });

  it("/clientes/novo sem permissão de criar: \"Sem permissão\" (não volta calado para a lista)", () => {
    const fonte = readFileSync(path.join(RAIZ, "app/(dashboard)/clientes/novo/page.tsx"), "utf8");
    // Tela única (22/12): entra quem cria cliente OU grava fornecedor; sem nenhum dos dois, "Sem permissão"
    expect(fonte).toContain('const criaCliente = p("clientes", "criar");');
    expect(fonte).toContain('if (!criaCliente && !criaFornecedor) redirect("/sem-permissao");');
  });
});
