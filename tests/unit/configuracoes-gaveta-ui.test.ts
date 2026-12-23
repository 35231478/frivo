// @vitest-environment happy-dom
/**
 * Página de Configurações num DOM de verdade:
 *  - abas Operacionais/Financeiras/Conta trocam os cartões na hora (e a URL acompanha);
 *  - clicar num cartão abre a gaveta NA HORA (carregando) e pede a URL do item (?aba&secao);
 *    a tela completa chega do servidor e aparece dentro dela, sem o "voltar" da página;
 *  - fechar (X, Esc ou fundo) volta aos cartões e limpa a URL; o foco volta para o cartão;
 *  - um modal aberto DENTRO da gaveta: Esc fecha só o modal;
 *  - só os cartões que o perfil pode ver; ?secao negada mostra aviso.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Modal } from "@/components/ui/modal";
import { PageHeader } from "@/components/ui/page-header";
import { Drawer } from "@/components/ui/drawer";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: nav.replace, refresh: nav.refresh, back: () => {} }),
  usePathname: () => "/configuracoes", useSearchParams: () => new URLSearchParams(),
}));

let root: Root;
let caixa: HTMLDivElement;

beforeAll(async () => { await import("@/components/config/painel-configuracoes"); }, 120_000);
beforeEach(() => { nav.push.mockClear(); nav.replace.mockClear(); });
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); document.body.innerHTML = ""; document.body.style.overflow = ""; });

const TODOS = ["tipos-os", "formularios", "prazos", "impressao-os", "tipos-equipamento", "servicos", "produtos", "tabelas-preco",
  "categorias-financeiras", "centros-custo", "banco-inter", "empresa", "preferencias", "usuarios", "perfis", "cargos", "email", "email-templates", "portal", "qr-code"];

/** Tela "de verdade" de exemplo: um CRUD com um modal de edição (como os cadastros) */
function TelaExemplo() {
  const [aberto, setAberto] = useState(false);
  return createElement("div", { "data-tela-exemplo": true },
    createElement(PageHeader, { title: "Tipos de OS", backHref: "/configuracoes" }),
    createElement("button", { type: "button", onClick: () => setAberto(true) }, "Novo tipo"),
    createElement(Modal, { aberto, onFechar: () => setAberto(false), titulo: "Novo tipo de OS", children: createElement("input", { "aria-label": "Nome" }) }),
  );
}

async function montar(props: Record<string, unknown>) {
  const { PainelConfiguracoes } = await import("@/components/config/painel-configuracoes");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  const render = async (p: Record<string, unknown>) => {
    await act(async () => { root.render(createElement(PainelConfiguracoes as any, { visiveis: TODOS, abaInicial: null, secaoAberta: null, ...p })); });
    await esperar();
  };
  await render(props);
  return render;
}
const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const tecla = async (key: string) => { await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })); }); await esperar(); };
const cartoes = () => $$("[data-cartao-config]").map((c) => c.getAttribute("data-cartao-config"));

describe("abas e cartões", () => {
  const grupos = () => $$("[role='tab']").map((t) => [t.querySelector("[data-rotulo-grupo]")?.textContent, t.getAttribute("aria-selected")]);

  it("16/12: 6 grupos na ordem de uso; cada um mostra os seus cartões; trocar de grupo não vai ao servidor e a URL acompanha", async () => {
    const replaceState = vi.spyOn(window.history, "replaceState");
    await montar({});
    expect(grupos()).toEqual([["Empresa", "true"], ["Usuários e acesso", "false"], ["Equipe de campo", "false"], ["Operação", "false"], ["Comercial e financeiro", "false"], ["Clientes e comunicação", "false"]]);
    expect(cartoes()).toEqual(["empresa"]);
    await clicar($("[data-aba-config='operacao']"));
    expect(cartoes()).toEqual(["tipos-os", "formularios", "preferencias", "impressao-os", "servicos", "produtos", "tabelas-preco", "tipos-equipamento"]);
    expect(replaceState).toHaveBeenLastCalledWith(null, "", "/configuracoes?aba=operacao");
    await clicar($("[data-aba-config='comercial']"));
    expect(cartoes()).toEqual(["categorias-financeiras", "centros-custo", "banco-inter"]);
    await clicar($("[data-aba-config='pessoas']"));
    expect(cartoes()).toEqual(["usuarios", "perfis"]);
    await clicar($("[data-aba-config='equipe']"));
    expect(cartoes()).toEqual(["cargos"]);
    await clicar($("[data-aba-config='clientes']"));
    expect(cartoes()).toEqual(["portal", "email", "qr-code"]);
    expect(nav.push).not.toHaveBeenCalled();
    // Cada cartão também é um link de verdade (abrir em nova aba leva à mesma gaveta)
    expect($("[data-cartao-config='portal']")?.getAttribute("href")).toBe("/configuracoes?aba=clientes&secao=portal");
    expect($("[data-cartao-config='portal']")?.getAttribute("aria-haspopup")).toBe("dialog");
    replaceState.mockRestore();
  });

  it("grupo inicial pela URL; só os grupos e cartões liberados para o perfil", async () => {
    await montar({ abaInicial: "pessoas", visiveis: ["usuarios", "tipos-os"] });
    expect(grupos().map((g) => g[0])).toEqual(["Usuários e acesso", "Operação"]);
    expect(cartoes()).toEqual(["usuarios"]);
  });

  it("celular: a lista de grupos aparece até escolher um; 'Todos os grupos' volta à lista", async () => {
    await montar({});
    const lista = () => $("[data-grupos-config]")!.className;
    const painel = () => $("[data-secao-config]")!.className;
    expect(lista()).not.toContain("hidden");
    expect(painel()).toContain("hidden lg:block");
    await clicar($("[data-aba-config='operacao']"));
    expect(lista()).toContain("hidden lg:flex");
    expect(painel()).not.toContain("hidden");
    await clicar($("[data-voltar-grupos]"));
    expect(lista()).not.toContain("hidden");
  });

  it("avançado fica fechado no grupo e abre no 'Mostrar avançado'", async () => {
    await montar({ visiveis: ["empresa", "numeracao", "exportar-dados"], abaInicial: "empresa" });
    expect(cartoes()).toEqual(["empresa"]);
    const botao = $("[data-mostrar-avancado='empresa']")!;
    expect(botao.textContent).toContain("Mostrar avançado (2)");
    await clicar(botao);
    expect(cartoes()).toEqual(["empresa", "numeracao", "exportar-dados"]);
    expect(botao.getAttribute("aria-expanded")).toBe("true");
  });

  it("busca: acha em todos os grupos (avançado incluído), mostra o grupo de cada achado e limpa", async () => {
    // CF-07: a alíquota de ISS foi para o cartão Orçamentos (Comercial e financeiro)
    await montar({ visiveis: [...TODOS, "numeracao", "orcamento"] });
    const campo = $<HTMLInputElement>("[data-busca-config]")!;
    const digitar = async (v: string) => {
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(campo, v);
        campo.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await esperar();
    };
    await digitar("aliquota");
    expect(cartoes()).toEqual(["orcamento", "servicos"]);
    expect($("[data-cartao-config='orcamento'] [data-opcao-do-achado]")!.textContent).toBe("Alíquota de ISS sobre serviços (%)");
    expect($("[data-grupo-do-achado]")!.textContent).toBe("Comercial e financeiro");
    expect($("[role='tablist']")).toBeNull();
    await digitar("numero");
    expect(cartoes()).toContain("numeracao");
    await digitar("xyzzy");
    expect($("[data-busca-vazia]")).toBeTruthy();
    await clicar($("[data-limpar-busca-config]"));
    expect($("[role='tablist']")).toBeTruthy();
  });

  it("22/12: telas juntas num cartão: um cartão só; na gaveta, a troca entre elas; quem só vê uma tem o cartão dela", async () => {
    const render = await montar({ visiveis: ["cobrancas", "regua-cobranca", "portal"], abaInicial: "comercial" });
    expect(cartoes()).toEqual(["cobrancas"]);
    expect($("[data-cartao-config='cobrancas']")!.textContent).toContain("Cobrança");
    await clicar($("[data-cartao-config='cobrancas']"));
    await render({ visiveis: ["cobrancas", "regua-cobranca", "portal"], abaInicial: "comercial", secaoAberta: "cobrancas", children: createElement(TelaExemplo) });
    expect($$("[data-tela-do-cartao]").map((t) => t.textContent)).toEqual(["Multa e juros", "Régua de cobrança"]);
    expect($("[data-onde-vale='cobrancas']")!.textContent).toContain("Contas a receber");
    await clicar($("[data-tela-do-cartao='regua-cobranca']"));
    expect(nav.push).toHaveBeenLastCalledWith("/configuracoes?aba=comercial&secao=regua-cobranca", { scroll: false });
  });

  it("22/12: o perfil que só vê a segunda tela tem o cartão dela, sem a troca", async () => {
    await montar({ visiveis: ["regua-cobranca"], abaInicial: "comercial" });
    expect(cartoes()).toEqual(["regua-cobranca"]);
  });

  it("perfil sem nenhuma configuração: aviso, sem abas", async () => {
    await montar({ visiveis: [] });
    expect($("[role='tablist']")).toBeNull();
    expect(document.body.textContent).toContain("não libera nenhuma configuração");
  });

  it("?secao negada: aviso com o nome do item", async () => {
    await montar({ secaoNegada: "usuarios" });
    expect($("[data-secao-negada]")?.textContent).toContain("(Usuários)");
    expect($("[data-motivo='perfil']")).not.toBeNull();
    expect($("[data-motivo='modulo']")).toBeNull();
  });

  it("QA-53: o que falta é o módulo, não o perfil: diz Módulo desligado e leva a Módulos", async () => {
    await montar({ secaoNegada: "whatsapp", moduloDesligado: { nome: "Atendimento", hrefModulos: "/configuracoes?secao=modulos" } });
    const aviso = $("[data-secao-negada]")!;
    expect(aviso.textContent).toContain("Módulo desligado: Atendimento");
    expect(aviso.textContent).not.toContain("Seu perfil");
    expect($("[data-atalho-modulos]")?.getAttribute("href")).toBe("/configuracoes?secao=modulos");
  });

  it("QA-53: sem acesso a Módulos, avisa sem o atalho", async () => {
    await montar({ secaoNegada: "whatsapp", moduloDesligado: { nome: "Atendimento", hrefModulos: null } });
    expect($("[data-motivo='modulo']")).not.toBeNull();
    expect($("[data-atalho-modulos]")).toBeNull();
  });
});

describe("gaveta com a tela completa", () => {
  it("clicar abre a gaveta na hora (carregando) e pede a URL do item; a tela do servidor aparece dentro dela", async () => {
    const render = await montar({ abaInicial: "operacao" });
    const cartao = $("[data-cartao-config='tipos-os']")!;
    cartao.focus();
    await clicar(cartao);
    expect(nav.push).toHaveBeenCalledWith("/configuracoes?aba=operacao&secao=tipos-os", { scroll: false });
    const dialogo = $("[role='dialog']")!;
    expect(dialogo).toBeTruthy();
    expect(dialogo.getAttribute("aria-modal")).toBe("true");
    expect(document.getElementById(dialogo.getAttribute("aria-labelledby")!)?.textContent).toContain("Tipos de OS");
    expect($("[data-carregando-config]")).toBeTruthy();
    expect(document.activeElement).toBe(dialogo); // foco entrou na gaveta
    expect(document.body.style.overflow).toBe("hidden");

    // O servidor responde com a tela do item
    await render({ secaoAberta: "tipos-os", abaInicial: "operacao", children: createElement(TelaExemplo) });
    expect($("[data-gaveta-config='tipos-os'] [data-tela-exemplo]")).toBeTruthy();
    expect($("[data-carregando-config]")).toBeNull();
    // O "voltar" da página fica escondido dentro da gaveta (quem fecha é a gaveta)
    expect($("[data-gaveta-config]")?.className).toContain("[&_[data-voltar]]:hidden");
    expect($("[data-gaveta-config] [data-voltar]")).toBeTruthy();
  });

  it("Esc fecha: volta aos cartões, limpa a URL (aba do item) e devolve o foco ao cartão", async () => {
    const render = await montar({ abaInicial: "operacao" });
    const cartao = $("[data-cartao-config='servicos']")!;
    cartao.focus();
    await clicar(cartao);
    await render({ secaoAberta: "servicos", abaInicial: "operacao", children: createElement(TelaExemplo) });
    await tecla("Escape");
    expect(nav.replace).toHaveBeenCalledWith("/configuracoes?aba=operacao", { scroll: false });
    await render({ secaoAberta: null, abaInicial: "operacao", children: null });
    await act(async () => { await new Promise((r) => setTimeout(r, 350)); }); // animação de saída
    expect($("[role='dialog']")).toBeNull();
    expect(document.activeElement).toBe($("[data-cartao-config='servicos']"));
    expect(document.body.style.overflow).toBe("");
    expect(cartoes().length).toBe(8);
  });

  it("deeplink/refresh: a gaveta já abre com a tela; o botão Fechar também volta aos cartões", async () => {
    await montar({ secaoAberta: "email-templates", abaInicial: "clientes", children: createElement(TelaExemplo) });
    expect($("[role='dialog']")?.textContent).toContain("Modelos de e-mail");
    expect($("[data-aba-config='clientes']")?.getAttribute("aria-selected")).toBe("true");
    await clicar($("[role='dialog'] button[aria-label='Fechar']"));
    expect(nav.replace).toHaveBeenCalledWith("/configuracoes?aba=clientes", { scroll: false });
  });

  it("modal DENTRO da gaveta: Esc fecha só o modal; o segundo Esc fecha a gaveta", async () => {
    await montar({ secaoAberta: "tipos-os", abaInicial: "operacao", children: createElement(TelaExemplo) });
    await clicar([...document.querySelectorAll("button")].find((b) => b.textContent === "Novo tipo"));
    expect($$("[role='dialog']").length).toBe(2);
    await tecla("Escape");
    expect($$("[role='dialog']").length).toBe(1);
    expect(nav.replace).not.toHaveBeenCalled();
    expect(document.body.style.overflow).toBe("hidden"); // a gaveta continua aberta: página segue travada
    await tecla("Escape");
    expect(nav.replace).toHaveBeenCalledWith("/configuracoes?aba=operacao", { scroll: false });
  });

  it("Tab não sai da gaveta (foco preso)", async () => {
    await montar({ secaoAberta: "tipos-os", abaInicial: "operacao", children: createElement(TelaExemplo) });
    const dialogo = $("[role='dialog']")!;
    const focaveis = [...dialogo.querySelectorAll<HTMLElement>("a[href], button")];
    const ultimo = focaveis[focaveis.length - 1];
    ultimo.focus();
    await act(async () => {
      const ev = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
      document.dispatchEvent(ev);
      if (!ev.defaultPrevented) throw new Error("Tab escapou da gaveta");
    });
    expect(dialogo.contains(document.activeElement)).toBe(true);
  });

  it("clicar com Ctrl (nova aba) não abre a gaveta aqui: deixa o navegador seguir o link", async () => {
    await montar({ abaInicial: "operacao" });
    const ev = new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true });
    await act(async () => { $("[data-cartao-config='servicos']")!.dispatchEvent(ev); });
    expect(nav.push).not.toHaveBeenCalled();
    expect($("[role='dialog']")).toBeNull();
  });
});

describe("camadas: Esc fecha só a de cima, em qualquer ordem", () => {
  it("gaveta aberta POR CIMA de um modal: Esc fecha a gaveta e o modal fica", async () => {
    const fechouModal = vi.fn(), fechouGaveta = vi.fn();
    function Cena() {
      const [gaveta, setGaveta] = useState(false);
      return createElement(Modal, {
        aberto: true, onFechar: fechouModal, titulo: "Modal",
        children: createElement("div", null,
          createElement("button", { type: "button", onClick: () => setGaveta(true) }, "Abrir gaveta"),
          createElement(Drawer, { aberto: gaveta, onFechar: () => { fechouGaveta(); setGaveta(false); }, titulo: "Gaveta", children: createElement("p", null, "dentro") }),
        ),
      });
    }
    caixa = document.createElement("div");
    document.body.appendChild(caixa);
    root = createRoot(caixa);
    await act(async () => { root.render(createElement(Cena)); });
    await esperar();
    await clicar([...document.querySelectorAll("button")].find((b) => b.textContent === "Abrir gaveta"));
    await tecla("Escape");
    expect(fechouGaveta).toHaveBeenCalledTimes(1);
    expect(fechouModal).not.toHaveBeenCalled();
    await tecla("Escape");
    expect(fechouModal).toHaveBeenCalledTimes(1);
  });
});
