// @vitest-environment happy-dom
/**
 * Varredura 16/12, CO-07 (decisão do Edione: "Compartilhar só compartilha, um Editar e um PDF"), num DOM de verdade:
 *  - o painel do orçamento tem um Editar só (o lápis do topo) e um PDF só (Mais opções), com o menu e a janela
 *    Compartilhar abertos;
 *  - a janela Compartilhar tem só e-mail, WhatsApp e Copiar link (sem Editar, PDF, Voltar para rascunho nem a
 *    resposta do cliente);
 *  - "Cliente aprovou" e "Cliente recusou" passam para Mais opções, com as mesmas permissões e etapas;
 *  - sem nada para enviar (aprovado, vencido, sem permissão), o Compartilhar fica desligado com o motivo.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ refresh: 0 }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => { nav.refresh++; }, back: () => {}, prefetch: () => {} }),
  usePathname: () => "/orcamentos/o1", useSearchParams: () => new URLSearchParams(),
}));

// O quadro da assinatura, já assinado (o canvas não existe no happy-dom)
vi.mock("react-signature-canvas", async () => {
  const { forwardRef, useImperativeHandle, createElement: criar } = await import("react");
  return { default: forwardRef((_p: unknown, ref) => {
    useImperativeHandle(ref, () => ({ isEmpty: () => false, clear: () => {}, toData: () => [], fromData: () => {}, on: () => {}, off: () => {}, getCanvas: () => ({ toDataURL: () => "data:image/png;base64,AAA", addEventListener: () => {}, removeEventListener: () => {} }) }));
    return criar("canvas");
  }) };
});

let root: Root | null = null;
let caixa: HTMLDivElement | null = null;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

beforeAll(async () => {
  await Promise.all([import("@/components/orcamento/painel-orcamento"), import("@/components/orcamento/acoes-envio"), import("@/components/providers/permissoes-provider")]);
}, 120_000);
beforeEach(() => {
  nav.refresh = 0; chamadas.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    chamadas.push({ url, metodo: String(init.method ?? "GET"), corpo: typeof init.body === "string" ? JSON.parse(init.body) : null });
    return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});
function desmontar() {
  act(() => root?.unmount());
  caixa?.remove();
  root = null; caixa = null;
  document.body.innerHTML = "";
}
afterEach(() => { desmontar(); vi.unstubAllGlobals(); });

const esperar = () => act(async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };

async function montar(etapa: string, permissoes: unknown = permissoesTotais(), podeEditar = etapa === "RASCUNHO", venda = false, extra: object = {}) {
  const [{ PainelOrcamento }, { AcoesEnvio }, { PermissoesProvider }] = await Promise.all([
    import("@/components/orcamento/painel-orcamento"), import("@/components/orcamento/acoes-envio"), import("@/components/providers/permissoes-provider"),
  ]);
  const status = etapa === "VISUALIZADO" || etapa === "EXPIRADO" ? "ENVIADO" : etapa;
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => {
    root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoes as any, children: createElement(PainelOrcamento as any, {
      topo: { id: "o1", codigo: "ORC-9", nome: "Teste", atualizadoEm: "16/12/2026 22:07", etapa, tokenPublico: "tk", podeEditar, venda, ...extra },
      aba: "geral", paineis: { geral: createElement("div", null, "geral") }, abas: [{ id: "geral" }],
      compartilhar: createElement(AcoesEnvio as any, { orcamentoId: "o1", codigo: "ORC-9", tokenPublico: "tk", status, etapa }),
    }) }));
  });
  await esperar();
}
const textoBotoes = (raiz: Element) => [...raiz.querySelectorAll("button, a")].map((b) => (b.textContent ?? "").trim()).filter(Boolean);

describe("CO-07: um Editar, um PDF e o Compartilhar só compartilha", () => {
  it("rascunho: com o menu e a janela abertos, um só Editar (o lápis) e um só PDF (Mais opções)", async () => {
    await montar("RASCUNHO");
    await clicar($("[data-compartilhar]"));
    await clicar($("[data-mais-acoes]"));
    expect($("[data-janela-compartilhar]")).toBeTruthy();
    expect($$("a[href='/orcamentos/o1/editar']").map((a) => a.hasAttribute("data-lapis-orcamento"))).toEqual([true]);
    expect($$("a[href='/orcamento/tk/imprimir']").map((a) => a.getAttribute("data-item"))).toEqual(["pdf"]);
    expect($$("[role=menuitem]").filter((i) => /Editar/.test(i.textContent ?? ""))).toEqual([]);
  });

  it("a janela Compartilhar tem só e-mail, WhatsApp e Copiar link", async () => {
    await montar("ENVIADO");
    await clicar($("[data-compartilhar]"));
    const janela = $("[data-janela-compartilhar]")!;
    expect(textoBotoes(janela)).toEqual(["Enviar por e-mail", "WhatsApp", "Copiar link"]);
    for (const sel of ["[data-voltar-rascunho]", "[data-marcar-recusado]", "[data-marcar-aprovado]", "a[href*='imprimir']", "a[href*='editar']"]) {
      expect(janela.querySelector(sel), sel).toBeNull();
    }
  });

  it("aguardando o cliente: Cliente aprovou e Cliente recusou ficam em Mais opções; recusar pede o motivo", async () => {
    await montar("VISUALIZADO");
    await clicar($("[data-mais-acoes]"));
    expect($$("[role=menuitem]").map((i) => (i.textContent ?? "").trim())).toEqual([
      "Gerar PDF ou imprimir", "Abrir o link do cliente", "Clonar orçamento", "Salvar como modelo", "Assinar agora", "Cliente aprovou", "Cliente recusou", "Cancelar orçamento", "Excluir",
    ]);
    await clicar($("[role=menuitem][data-marcar-recusado]"));
    await clicar($("[data-confirmar-recusa-equipe]"));
    expect($("[data-erro-recusa]")!.textContent).toContain("Informe o motivo da recusa.");
    expect(chamadas.filter((c) => c.metodo === "PUT")).toEqual([]);
    await clicar($('[data-motivo-recusa="Prazo não atende"]'));
    await clicar($("[data-confirmar-recusa-equipe]"));
    expect(chamadas.at(-1)).toMatchObject({ url: "/api/orcamentos/o1", metodo: "PUT", corpo: { status: "REPROVADO", motivo: "Prazo não atende" } });
    expect(nav.refresh).toBe(1);
    await clicar($("[data-mais-acoes]"));
    await clicar($("[role=menuitem][data-marcar-aprovado]"));
    expect($("[data-modal-aprovacao-equipe]")).toBeTruthy();
  });

  const escrever = async (el: Element | null, v: string) => {
    expect(el).toBeTruthy();
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  };

  it("Assinar agora (24/12): o cliente assina no aparelho do vendedor; o rascunho passa a Enviado antes, e o orçamento abre aprovado", async () => {
    await montar("RASCUNHO", montarPermissoes({ orcamentos: ["visualizar", "criar", "editar"] }));
    await clicar($("[data-mais-acoes]"));
    await clicar($("[role=menuitem][data-assinar-agora]"));
    expect(chamadas.filter((c) => c.metodo !== "GET")).toEqual([{ url: "/api/orcamentos/o1", metodo: "PUT", corpo: { status: "ENVIADO" } }]);
    const janela = $("[data-modal-assinar-agora]")!;
    const [nome, cpf] = [...janela.querySelectorAll("input")];
    await escrever(nome, "Joana Prado");
    await escrever(cpf, "12345678909");
    await clicar([...janela.querySelectorAll("button")].find((b) => b.textContent!.includes("Confirmar aprovação"))!);
    expect(chamadas.at(-1)).toEqual({ url: "/api/publico/orcamentos/tk/aprovar", metodo: "POST", corpo: { nome: "Joana Prado", cpf: "123.456.789-09", assinaturaUrl: "data:image/png;base64,AAA" } });
    expect($("[data-modal-assinar-agora]")).toBeNull();
    expect(nav.refresh).toBe(1);
  });

  it("Assinar agora só para quem envia, com o orçamento em aberto", async () => {
    for (const [etapa, perm] of [["ENVIADO", montarPermissoes({ orcamentos: ["visualizar", "aprovar"] })], ["APROVADO", permissoesTotais()], ["EXPIRADO", permissoesTotais()], ["RECUSADO", permissoesTotais()]] as const) {
      await montar(etapa, perm);
      await clicar($("[data-mais-acoes]"));
      expect($("[data-assinar-agora]"), etapa).toBeNull();
      desmontar();
    }
  });

  it("as mesmas permissões de antes: recusar exige editar; aprovar exige aprovar", async () => {
    await montar("ENVIADO", montarPermissoes({ orcamentos: ["visualizar", "aprovar"] }));
    await clicar($("[data-mais-acoes]"));
    expect($("[role=menuitem][data-marcar-aprovado]")).toBeTruthy();
    expect($("[role=menuitem][data-marcar-recusado]")).toBeNull();
  });

  it("sem nada para enviar, o Compartilhar fica desligado com o motivo", async () => {
    const casos = [
      ["APROVADO", "Aprovado: não há mais o que enviar.", permissoesTotais()],
      ["EXPIRADO", "Orçamento vencido: use Reabrir para enviar de novo.", permissoesTotais()],
      ["ENVIADO", "Sem permissão para enviar orçamentos. Fale com o administrador.", montarPermissoes({ orcamentos: ["visualizar"] })],
    ] as const;
    for (const [etapa, motivo, perm] of casos) {
      await montar(etapa, perm);
      const b = $("[data-compartilhar]") as HTMLButtonElement;
      expect(b.disabled, etapa).toBe(true);
      expect(b.title).toBe(motivo);
      desmontar();
    }
  });

  it("a venda aberta fala de venda: menu, janelas e confirmação", async () => {
    await montar("APROVADO", permissoesTotais(), false, true);
    expect($("[role=dialog]")!.getAttribute("aria-label")).toBe("Venda ORC-9");
    await clicar($("[data-mais-acoes]"));
    const itens = $$("[role=menuitem]").map((i) => (i.textContent ?? "").trim());
    expect(itens).toEqual(expect.arrayContaining(["Clonar venda", "Cancelar venda"]));
    expect(itens.join(" ")).not.toMatch(/orçamento/i);
  });

  it("celular: os botões do topo têm 44 px de alvo", async () => {
    await montar("RASCUNHO");
    for (const sel of ["[data-lapis-orcamento]", "[data-mais-acoes]", "[data-compartilhar]", "[data-fechar-orcamento]"]) expect($(sel)!.className, sel).toContain("max-md:h-11");
  });
});

describe("primeira hora: o próximo passo à vista, no computador e no rodapé do celular", () => {
  it("rascunho: Enviar ao cliente abre a janela; enviado, volta a Compartilhar", async () => {
    await montar("RASCUNHO");
    expect($("[data-compartilhar]")!.textContent!.trim()).toBe("Enviar ao cliente");
    await clicar($("[data-enviar-celular]"));
    expect($("[data-janela-compartilhar]")).toBeTruthy();
    desmontar();
    await montar("ENVIADO");
    expect($("[data-compartilhar]")!.textContent!.trim()).toBe("Compartilhar");
    expect($("[data-rodape-enviar]")).toBeNull();
    expect($("[data-rodape-aprovou]")).toBeTruthy();
  });

  it("quem não envia não ganha o botão de enviar", async () => {
    await montar("RASCUNHO", montarPermissoes({ orcamentos: ["visualizar"] }));
    expect($("[data-rodape-enviar]")).toBeNull();
    expect($("[data-compartilhar]")!.textContent!.trim()).toBe("Compartilhar");
  });

  it("aprovado com a OS sem visita: Agendar visita abre a OS já na data; com visita, some", async () => {
    await montar("APROVADO", undefined, false, false, { agendarOs: { id: "s1" } });
    expect(["[data-agendar-visita]", "[data-agendar-celular]"].map((s) => $(s)!.getAttribute("href"))).toEqual(["/ordens/s1?agendar=1", "/ordens/s1?agendar=1"]);
    desmontar();
    await montar("APROVADO");
    expect($("[data-agendar-visita]")).toBeNull();
    expect($("[data-rodape-agendar]")).toBeNull();
  });

  it("Cliente aprovou: o nome de quem aprova já vem escrito", async () => {
    await montar("ENVIADO", undefined, false, false, { contatos: [{ nome: "Marta Alves", principal: true }] });
    await clicar($("[data-registrar-aprovacao=topo]"));
    expect(($("[data-modal-aprovacao-equipe] [data-campo=nome]") as HTMLInputElement).value).toBe("Marta Alves");
  });
});
