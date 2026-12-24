// @vitest-environment happy-dom
/**
 * O FORMULÁRIO EM TELA CHEIA (components/ui/tela-cheia.tsx; pedido do Edione de 22/12, como no Conta Azul): criar,
 * editar e ver o detalhe no financeiro abrem na tela toda, com a barra do título (64px), o corpo na largura de
 * lib/layout/largura-conteudo.ts e o rodapé fixo. O X, o Voltar e o Esc voltam para a tela de onde a pessoa veio.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/financeiro/contas-receber/nova", useSearchParams: () => new URLSearchParams(),
}));

let root: Root;
let caixa: HTMLDivElement;
beforeAll(async () => { await import("@/components/ui/tela-cheia"); }, 120_000);
beforeEach(() => { nav.push.mockClear(); nav.refresh.mockClear(); });
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
async function montar(el: React.ReactElement) {
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(el); });
  await esperar();
}

async function tela(filhos?: React.ReactNode) {
  const { TelaCheia, RodapeTelaCheia, useTelaCheia } = await import("@/components/ui/tela-cheia");
  const { FormField } = await import("@/components/ui/form-field");
  function Rodape() {
    const t = useTelaCheia();
    return createElement("button", { type: "button", onClick: () => t?.voltar(), "data-voltar": "" }, "Voltar");
  }
  const corpo = filhos ?? createElement("div", null,
    createElement(FormField, { label: "Cliente", name: "clienteId", children: createElement("button", { type: "button", "aria-haspopup": "listbox" }, "Selecione") }),
    createElement(FormField, { label: "Descrição", name: "descricao", children: createElement("input", { defaultValue: "" }) }),
    createElement(RodapeTelaCheia, { children: createElement(Rodape) }));
  await montar(createElement(TelaCheia, { titulo: "Nova receita", dica: "Receita avulsa.", lista: "/financeiro/contas-receber", children: corpo }));
}

describe("a casca", () => {
  it("um diálogo rotulado pelo título (o leitor de tela anuncia), com o (i) ao lado, o X à direita e a largura das páginas", async () => {
    await tela();
    const raiz = $("[data-tela-cheia]")!;
    expect(raiz.getAttribute("role")).toBe("dialog");
    expect(raiz.getAttribute("aria-modal")).toBe("true");
    const titulo = document.getElementById(raiz.getAttribute("aria-labelledby")!)!;
    expect(titulo.tagName).toBe("H1");
    expect(titulo.textContent).toContain("Nova receita");
    expect(titulo.querySelector("button, [role=button]")).not.toBeNull(); // o (i)
    const barra = $("[data-tela-cheia-barra]")!;
    // 64 px de barra mais a área segura do topo (0 fora do app instalado no iPhone)
    expect(barra.className.split(/\s+/)).toContain("h-[calc(4rem+var(--area-segura-topo))]");
    expect(barra.className.split(/\s+/)).toContain("pt-[var(--area-segura-topo)]");
    expect(barra.querySelector("[data-fechar-tela-cheia]")!.getAttribute("aria-label")).toBe("Fechar");
    // Barra, corpo e rodapé na mesma faixa: 1606px do conteúdo + o respiro dos lados
    const { LARGURA_MAXIMA } = await import("@/lib/layout/largura-conteudo");
    const faixas = [barra.firstElementChild, $("[data-tela-cheia-corpo]")!.firstElementChild, $("[data-rodape-tela-cheia]")!.firstElementChild] as HTMLElement[];
    for (const f of faixas) expect(f.style.maxWidth).toBe(`${LARGURA_MAXIMA.financeiro + 48}px`);
  });

  it("o rodapé do formulário vai para o rodapé fixo da tela (Voltar à esquerda, Salvar à direita)", async () => {
    await tela();
    const rodape = $("[data-rodape-tela-cheia]")!;
    expect(rodape.className.split(/\s+/)).not.toContain("hidden");
    expect(rodape.querySelector("[data-voltar]")).not.toBeNull();
  });

  it("o foco entra no 1º campo (o Cliente, um seletor), sem a marca de foco inicial depois", async () => {
    await tela();
    const ativo = document.activeElement as HTMLElement;
    expect(ativo.getAttribute("aria-haspopup")).toBe("listbox");
    expect(ativo.hasAttribute("data-foco-inicial")).toBe(false);
  });
});

describe("o X, o Voltar e o Esc", () => {
  it("aberta por link (sem origem), o X leva à lista", async () => {
    await tela();
    await act(async () => { $("[data-fechar-tela-cheia]")!.click(); });
    expect(nav.push).toHaveBeenCalledWith("/financeiro/contas-receber", { scroll: false });
  });

  it("o Voltar do rodapé é o mesmo que o X; o Esc também, quando nada mais quer o Esc", async () => {
    await tela();
    await act(async () => { $("[data-voltar]")!.click(); });
    expect(nav.push).toHaveBeenCalledTimes(1);
    const { escFechaTelaCheia } = await import("@/components/ui/tela-cheia");
    const raiz = $("[data-tela-cheia]")!;
    // A própria tela cheia é um diálogo e não conta
    expect(escFechaTelaCheia(raiz)).toBe(true);
  });

  it("Esc, Tab e Ctrl+Enter valem com a seção do formulário aberta; com um menu aberto, não", async () => {
    const { escFechaTelaCheia } = await import("@/components/ui/tela-cheia");
    const com = (html: string) => {
      const d = document.createElement("div"); d.innerHTML = html;
      for (const el of d.querySelectorAll("*")) (el as any).getClientRects = () => [1]; // visível
      return escFechaTelaCheia(null, d);
    };
    expect(com('<button aria-expanded="true" data-secao-recolhe>Dados gerais</button>')).toBe(true);
    expect(com('<button aria-expanded="true">Mais opções</button>')).toBe(false);
  });

  it("salvar e voltar para a ficha que a lista intercepta carrega a página; para a lista, segue pelo router", async () => {
    const assign = vi.spyOn(window.location, "assign").mockImplementation(() => {});
    const { TelaCheia, useTelaCheia } = await import("@/components/ui/tela-cheia");
    const Salvar = ({ de }: { de: string }) => { const t = useTelaCheia(); return createElement("button", { "data-salvar": "", onClick: () => t!.voltar({ salvo: true, recarregar: de }) }, "Salvar"); };
    for (const [de, recarrega] of [["/clientes/c1", true], ["/clientes/outro", false]] as const) {
      assign.mockClear(); nav.push.mockClear();
      await montar(createElement(TelaCheia, { titulo: "Editar cadastro", lista: "/clientes/c1", children: createElement(Salvar, { de }) }));
      await act(async () => { $("[data-salvar]")!.click(); });
      expect(assign.mock.calls.length, de).toBe(recarrega ? 1 : 0);
      expect(nav.push.mock.calls.length, de).toBe(recarrega ? 0 : 1);
      act(() => root.unmount()); caixa.remove();
    }
    assign.mockRestore();
  });

  it("para onde volta: a tela de onde veio (com filtros e página); da própria tela ou sem origem, a lista", async () => {
    const { destinoDaTelaCheia } = await import("@/components/ui/tela-cheia");
    expect(destinoDaTelaCheia("/financeiro/contas-receber", "/financeiro/contas-receber?status=ATRASADO&pagina=3", "/financeiro/contas-receber/nova"))
      .toBe("/financeiro/contas-receber?status=ATRASADO&pagina=3");
    expect(destinoDaTelaCheia("/financeiro/contas-receber", "/financeiro/extrato?mes=2026-12", "/financeiro/contas-receber/nova")).toBe("/financeiro/extrato?mes=2026-12");
    expect(destinoDaTelaCheia("/financeiro/contas-receber", null, "/financeiro/contas-receber/nova")).toBe("/financeiro/contas-receber");
    expect(destinoDaTelaCheia("/financeiro/contas-receber", "/financeiro/contas-receber/nova?clonar=x", "/financeiro/contas-receber/nova")).toBe("/financeiro/contas-receber");
  });
});

describe("as telas do financeiro que abrem em tela cheia (como no Conta Azul)", () => {
  const ler = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
  it.each([
    ["Nova receita", "app/(dashboard)/financeiro/contas-receber/nova/page.tsx"],
    ["Nova despesa", "app/(dashboard)/financeiro/contas-pagar/nova/page.tsx"],
    ["Editar despesa", "app/(dashboard)/financeiro/contas-pagar/[id]/editar/page.tsx"],
    ["Nova e Editar fatura", "components/medicao/medicao-form.tsx"],
    ["Editar conta financeira", "components/financeiro/conta-financeira-editar.tsx"],
    ["Novo pedido de compra avulso", "app/(dashboard)/compras/pedidos/novo/page.tsx"],
  ])("%s", (_, arquivo) => {
    const s = ler(arquivo);
    expect(s).toMatch(/<TelaCheia\b/);
    // O cabeçalho de página (seta de voltar + título) saiu: o título é o da barra
    expect(s).not.toMatch(/<PageHeader\b/);
  });

  it("o detalhe da receita e da despesa: a mesma casca (barra de 64px, bordas de 1606px, sem fundo escuro nem margem)", () => {
    const s = ler("components/financeiro/detalhe/painel-detalhe.tsx");
    expect(s).toContain("sm:h-[calc(4rem+var(--area-segura-topo))]");
    expect(s).toContain("calc((100%_-_1606px)/2)");
    expect(s).not.toContain("md:inset-4");
    expect(s).not.toContain("bg-ink/40");
  });

  it("o formulário de lançamento põe o rodapé no da tela cheia e, fora dela, mantém o de antes", () => {
    const s = ler("components/financeiro/lancamento/form-lancamento.tsx");
    expect(s).toMatch(/<RodapeTelaCheia fora=\{rodapeDaPagina\}>/);
    expect(s).toContain("telaCheia.voltar({ salvo: true })");
  });
});

describe("o orçamento e os cadastros do operacional também abrem em tela cheia", () => {
  const ler = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
  it.each([
    ["Nova OS", "app/(dashboard)/ordens/nova/page.tsx"],
    ["Novo cliente", "app/(dashboard)/clientes/novo/page.tsx"],
    ["Novo colaborador", "app/(dashboard)/colaboradores/novo/page.tsx"],
    ["Novo equipamento", "app/(dashboard)/equipamentos/novo/page.tsx"],
    ["Novo veículo", "app/(dashboard)/veiculos/novo/page.tsx"],
    ["Novo PMOC", "app/(dashboard)/pmoc/novo/page.tsx"],
    ["Novo e Editar orçamento", "components/forms/orcamento-form.tsx"],
  ])("%s", (_, arquivo) => {
    const s = ler(arquivo);
    expect(s).toMatch(/<TelaCheia\b/);
    expect(s).not.toMatch(/<PageHeader\b/);
  });

  it("os formulários usados também no painel sobre a lista ou na OS põem o rodapé na tela cheia só quando estão nela", () => {
    for (const f of ["components/forms/orcamento-form.tsx", "components/forms/colaborador-form.tsx", "components/forms/equipamento-form.tsx",
      "components/forms/veiculo-form.tsx", "components/pmoc/pmoc-editor.tsx", "components/forms/cliente-form.tsx"]) {
      expect(ler(f), f).toContain("<RodapeTelaCheia");
    }
    // O orçamento embutido na OS continua sem a tela cheia
    expect(ler("components/forms/orcamento-form.tsx")).toContain("if (embutido) return formulario;");
  });

  it("o Cancelar (SairDaTela): fora da tela cheia, faz o de antes (fechar o painel, voltar)", async () => {
    const { SairDaTela } = await import("@/components/ui/tela-cheia");
    const aoSairFora = vi.fn();
    await montar(createElement(SairDaTela, { aoSairFora }));
    act(() => $<HTMLButtonElement>("[data-sair-da-tela]")!.click());
    expect(aoSairFora).toHaveBeenCalledTimes(1);
    expect($("[data-sair-da-tela]")!.textContent).toBe("Cancelar");
  });

  it("dentro da tela cheia, o Cancelar é o mesmo que o X (sem origem, vai para a lista)", async () => {
    const { SairDaTela } = await import("@/components/ui/tela-cheia");
    const aoSairFora = vi.fn();
    await tela(createElement("div", null, createElement("input"), createElement(SairDaTela, { aoSairFora })));
    await act(async () => { $<HTMLButtonElement>("[data-sair-da-tela]")!.click(); });
    await esperar();
    expect(aoSairFora).not.toHaveBeenCalled();
    expect(nav.push).toHaveBeenCalledWith("/financeiro/contas-receber", { scroll: false });
  });
});
