// @vitest-environment happy-dom
/**
 * Lote 2 da lista de diferenças para o Conta Azul (docs/financeiro/diferencas-conta-azul.csv), o que não cabe nos testes
 * das telas:
 *  - a estrela do menu: marcar uma tela a põe em Favoritos, no alto do menu das duas vistas; a preferência é da pessoa;
 *    sem a permissão da tela, o favorito não aparece;
 *  - etiquetas de "Mais filtros selecionados": escolher fecha o campo e deixa a etiqueta; o nome reabre; o × tira;
 *  - transferência entre contas: a descrição sugerida acompanha as contas até a pessoa escrever; o comprovante escolhido
 *    na nova vai depois do POST, para a transferência criada; o que falhar não a desfaz.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ModulosProvider } from "@/components/providers/modulos-provider";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";
import { Sidebar } from "@/components/layout/sidebar";
import { BarraFiltros, textoEtiqueta, textoIntervalo, type FiltroDef } from "@/components/listagem/barra-filtros";
import { TransferenciaGaveta } from "@/components/financeiro/transferencia-gaveta";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
const nav = vi.hoisted(() => ({ qs: "", path: "/financeiro/contas-receber", refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: nav.refresh, push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => nav.path, useSearchParams: () => new URLSearchParams(nav.qs),
}));
const avisos = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: avisos.toast, confirmar: async () => true }));

let caixa: HTMLDivElement;
let raiz: Root;
let chamadas: { url: string; metodo: string; corpo: any }[] = [];
let responder: (url: string, metodo: string) => { status: number; corpo: unknown } | null;
beforeEach(() => {
  chamadas = []; responder = () => null; nav.qs = ""; nav.path = "/financeiro/contas-receber"; nav.refresh.mockClear(); avisos.toast.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url: String(url), metodo, corpo: typeof init.body === "string" ? JSON.parse(init.body) : init.body ?? null });
    const r = responder(String(url), metodo) ?? { status: 200, corpo: {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
  localStorage.clear();
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  raiz = createRoot(caixa);
});
afterEach(() => { act(() => raiz.unmount()); document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const desenhar = async (el: React.ReactElement) => { await act(async () => { raiz.render(el); }); await esperar(); };
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T | null;
const $$ = (s: string) => [...document.querySelectorAll(s)] as HTMLElement[];
const txt = (e: Element | null) => (e?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (e: Element | null) => { expect(e).not.toBeNull(); await act(async () => { (e as HTMLElement).click(); }); await esperar(); };
const digitar = async (e: Element | null, v: string) => {
  expect(e).not.toBeNull();
  const proto = e instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(e, v);
    e!.dispatchEvent(new Event(e instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
  await esperar();
};

describe("Favoritos no menu", () => {
  const sessao = (permissoes = permissoesTotais(), role = "ADMIN") =>
    ({ user: { id: "u1", name: "Gabi", email: "g@x.com", empresaId: "e1", role, permissoes, perfilNome: "Gestor", empresaNome: "Clima Total" } }) as any;
  const menu = (s = sessao()) => desenhar(createElement(ModulosProvider as any, { desligados: [] }, createElement(Sidebar as any, { session: s, variant: "desktop" })));

  it("a estrela põe a tela em Favoritos, no alto; de novo, tira; a escolha é gravada para a pessoa", async () => {
    await menu();
    expect($("[data-menu-favoritos]")).toBeNull();
    const estrela = () => $("[data-favoritar-menu='/financeiro/contas-receber']");
    expect(estrela()!.getAttribute("aria-label")).toBe("Marcar Contas a receber como favorito");
    await clicar(estrela());
    expect($$("[data-favorito-menu]").map(txt)).toEqual(["Contas a receber"]);
    expect($("[data-favorito-menu] a")!.getAttribute("href")).toContain("/financeiro/contas-receber");
    expect(chamadas.filter((c) => c.metodo === "PUT").map((c) => [c.url, c.corpo])).toEqual([["/api/preferencias/filtros:menu", { favoritos: ["/financeiro/contas-receber"] }]]);
    // Favoritos vem antes do resto do menu
    const favorito = $("[data-menu-favoritos]")!, painel = $$("nav a").find((a) => txt(a) === "Painel")!;
    expect(favorito.compareDocumentPosition(painel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await clicar($("[data-favorito-menu] [data-favoritar-menu]"));
    expect($("[data-menu-favoritos]")).toBeNull();
  });

  it("no Agendador de relatórios, o item aceso é Relatórios, não Painel", async () => {
    nav.path = "/financeiro/agendador";
    try {
      await menu();
      const aceso = (nome: string) => $$("nav a").find((x) => txt(x) === nome)!.className.includes("bg-acento-claro");
      expect([aceso("Relatórios"), aceso("Painel")]).toEqual([true, false]);
    } finally { nav.path = "/financeiro/contas-receber"; }
  });

  it("os gravados voltam na ordem; o de uma tela sem permissão não aparece", async () => {
    responder = (url) => (url === "/api/preferencias/filtros:menu" ? { status: 200, corpo: { valor: { favoritos: ["/financeiro/extrato", "/financeiro/contas-receber"] } } } : null);
    await menu();
    expect($$("[data-favorito-menu]").map(txt)).toEqual(["Extrato de movimentações", "Contas a receber"]);
    act(() => raiz.unmount()); raiz = createRoot(caixa); localStorage.clear();
    await menu(sessao(montarPermissoes({ financeiro: ["visualizar", "contasReceber"] }), "OPERADOR"));
    expect($$("[data-favorito-menu]").map(txt)).toEqual(["Contas a receber"]);
  });
});

describe("Mais filtros selecionados: as etiquetas", () => {
  const navegar = vi.fn();
  const filtros = (): FiltroDef[] => [
    { id: "centro", label: "Centro de custo", params: ["centro"], etiqueta: () => textoEtiqueta("Centro de custo", "Obra Norte"), render: () => createElement("input", { "data-filtro": "centro" }) },
    { id: "valor", label: "Valor", params: ["valorDe", "valorAte"], etiqueta: () => textoIntervalo("Valor", "10", null, (v) => `R$ ${v}`), render: () => createElement("input", { "data-filtro": "valor" }) },
  ];
  const barra = () => desenhar(createElement(BarraFiltros as any, { filtros: filtros(), navegar, etiquetas: true }));

  it("escolher o valor fecha o campo e deixa a etiqueta; o nome reabre o campo; o × tira o filtro", async () => {
    navegar.mockClear();
    await barra();
    expect($("[data-filtros-selecionados]")).toBeNull();
    await clicar($("[data-mais-filtros]"));
    await clicar($("[data-filtro-opcao=centro]"));
    expect($("[data-filtro=centro]")).not.toBeNull();
    nav.qs = "centro=cc1";
    await barra();
    expect($("[data-filtro=centro]"), "o campo fecha").toBeNull();
    expect(txt($("[data-filtros-selecionados]"))).toBe("Mais filtros selecionadosCentro de custo: Obra Norte");
    await clicar($("[data-etiqueta-filtro=centro] button"));
    expect($("[data-filtro=centro]")).not.toBeNull();
    await clicar($("[data-tirar-etiqueta=centro]"));
    expect(navegar).toHaveBeenLastCalledWith({ centro: null });
  });

  it("o texto do intervalo: de e até, só de, só até", () => {
    const f = (v: string) => `R$ ${v}`;
    expect(textoIntervalo("Valor", "10", "20", f)).toBe("Valor: R$ 10 a R$ 20");
    expect(textoIntervalo("Valor", "10", null, f)).toBe("Valor: a partir de R$ 10");
    expect(textoIntervalo("Valor", null, "20", f)).toBe("Valor: até R$ 20");
    expect(textoIntervalo("Valor", null, null, f)).toBe("Valor");
  });
});

describe("Nova transferência entre contas", () => {
  const contas = [
    { id: "a", nome: "Inter", ativo: true, saldo: 1000 }, { id: "b", nome: "Caixa", ativo: true, saldo: 50 }, { id: "c", nome: "Cora", ativo: true, saldo: 0 },
  ];
  const gaveta = (props: Record<string, unknown> = {}) => desenhar(createElement(PermissoesProvider as any, { role: "OPERADOR", permissoes: permissoesTotais() },
    createElement(TransferenciaGaveta as any, { aberto: true, onFechar, contas, hoje: "2026-12-20", ...props })));
  const onFechar = vi.fn();
  const campo = (rotulo: string) => {
    const l = ($$("label") as HTMLLabelElement[]).find((x) => txt(x).startsWith(rotulo))!;
    return (l.htmlFor && document.getElementById(l.htmlFor)) || l.parentElement!.querySelector("input, select");
  };
  const descricao = () => (campo("Descrição") as HTMLInputElement).value;

  it("a descrição sugerida acompanha as contas até a pessoa escrever a dela", async () => {
    await gaveta();
    expect(txt($('[role="dialog"] h2, [role="dialog"] h3'))).toBe("Nova transferência entre contas");
    await digitar(campo("Conta de origem"), "a");
    await digitar(campo("Conta de destino"), "b");
    expect(descricao()).toBe("Origem: Inter / Destino: Caixa");
    await digitar(campo("Conta de destino"), "c");
    expect(descricao()).toBe("Origem: Inter / Destino: Cora");
    await digitar(campo("Descrição"), "Reforço do caixa");
    await digitar(campo("Conta de destino"), "b");
    expect(descricao()).toBe("Reforço do caixa");
  });

  it("o comprovante vai depois de criar, para a transferência criada; falhou o anexo: a transferência fica e o aviso diz qual", async () => {
    let anexo = 201;
    responder = (url, metodo) => metodo !== "POST" ? null
      : url === "/api/financeiro/transferencias" ? { status: 201, corpo: { id: "t9" } }
      : url === "/api/financeiro/transferencias/t9/anexos" ? { status: anexo, corpo: anexo === 201 ? [{ id: "x" }] : { erro: "Arquivo recusado." } } : null;
    for (const status of [201, 400]) {
      anexo = status; chamadas = []; onFechar.mockClear(); avisos.toast.mockClear();
      act(() => raiz.unmount()); raiz = createRoot(caixa);
      await gaveta({ inicial: { contaOrigemId: "a", contaDestinoId: "b", descricao: "Reforço", valor: 90 } });
      const entrada = $<HTMLInputElement>("[data-anexos-transferencia] input[type=file]")!;
      const arquivo = new File(["%PDF-1.7\n"], "ted.pdf", { type: "application/pdf" });
      Object.defineProperty(entrada, "files", { configurable: true, value: [arquivo] });
      await act(async () => { entrada.dispatchEvent(new Event("change", { bubbles: true })); });
      await esperar();
      expect(txt($("[data-anexos-transferencia]"))).toContain("ted.pdf");
      await clicar($$('[role="dialog"] button').find((b) => txt(b) === "Salvar")!);
      expect(chamadas.filter((c) => c.metodo === "POST").map((c) => c.url)).toEqual(["/api/financeiro/transferencias", "/api/financeiro/transferencias/t9/anexos"]);
      expect(onFechar).toHaveBeenCalledTimes(1);
      const aviso = avisos.toast.mock.calls.at(-1)!;
      if (status === 201) expect(aviso).toEqual(["Transferência criada."]);
      else { expect(aviso[0]).toContain("Transferência criada."); expect(aviso[0]).toContain("ted.pdf"); expect(aviso[1]).toBe("erro"); }
    }
  });
});
