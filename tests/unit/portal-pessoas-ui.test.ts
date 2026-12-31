// @vitest-environment happy-dom
/**
 * Pessoas no portal (#607, item c), a tela do Administrador do cliente e a chave da empresa na aba Portal.
 *  - a lista: nome, e-mail, locais e situação; "N de M acessos em uso";
 *  - convidar: nome, e-mail e os locais (um só local já vem marcado); o aviso do convite com o WhatsApp e o link;
 *  - o e-mail não saiu: o motivo e o link para o WhatsApp;
 *  - inativar pede confirmação e devolve a vaga; reenviar; trocar os locais;
 *  - sem vaga, "Convidar pessoa" fica desligado e a tela diz o que fazer;
 *  - na aba Portal da ficha, a chave da autogestão manda `{ autogestao }`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { mensagemDoConvite } from "@/lib/portal/pessoas";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let raiz: Root; let caixa: HTMLDivElement;
let pedidos: { url: string; metodo: string; corpo: any }[] = [];
let respostas: Record<string, { status: number; corpo: unknown }> = {};
const LOCAIS = [{ id: "uN", nome: "Unidade Norte" }, { id: "uS", nome: "Unidade Sul" }];
const RUI = { id: "ctRui", nome: "Rui", email: "rui@x.test", whatsapp: null, situacao: "ATIVO", locais: [{ id: "uS", nome: "Unidade Sul", padrao: true }] };
const VERA = { id: "ctVera", nome: "Vera", email: "vera@x.test", whatsapp: "11988887777", situacao: "CONVITE", locais: [{ id: "uN", nome: "Unidade Norte", padrao: true }] };
const LINK = "https://portal.exemplo.test/portal/definir-senha?token=abc";

beforeEach(() => {
  pedidos = [];
  respostas = {};
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const metodo = init?.method ?? "GET";
    pedidos.push({ url, metodo, corpo: init?.body ? JSON.parse(String(init.body)) : null });
    const r = respostas[`${metodo} ${url}`] ?? { status: 200, corpo: {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "content-type": "application/json" } });
  }));
  caixa = document.createElement("div"); document.body.appendChild(caixa); raiz = createRoot(caixa);
});
afterEach(() => { act(() => raiz.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

const esperar = async () => { for (let i = 0; i < 5; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
const $ = (s: string, de: ParentNode = caixa) => de.querySelector(s) as HTMLElement | null;
const texto = (el: Element | null = caixa) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const digitar = async (el: HTMLElement | null, valor: string) => {
  expect(el).toBeTruthy();
  await act(async () => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    set.call(el, valor);
    el!.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const pessoa = (id: string) => $(`[data-pessoa="${id}"]`)!;

async function montar(props: Partial<Record<string, unknown>> = {}) {
  const { PessoasPortal } = await import("@/components/portal/pessoas-portal");
  await act(async () => {
    raiz.render(createElement(PessoasPortal, {
      inicial: [RUI, VERA] as any, locais: LOCAIS, limite: { limite: 5, usados: 3 }, quemConvida: "Carlos", clienteNome: "Colégio Fictício", ...props,
    }));
  });
  await esperar();
}

describe("Portal › Pessoas", () => {
  describe("rede com 40 locais", () => {
    const REDE = Array.from({ length: 40 }, (_, i) => ({ id: `u${i + 1}`, nome: i === 3 ? "Unidade Alto da Glória" : `Unidade ${String(i + 1).padStart(2, "0")}` }));
    const GENTE = REDE.map((l, i) => ({ id: `ct${i + 1}`, nome: i === 3 ? "Rita Campos" : `Pessoa ${String(i + 1).padStart(2, "0")}`, email: `p${i + 1}@x.test`, whatsapp: null,
      situacao: i < 5 ? "CONVITE" : "ATIVO", locais: [{ ...l, padrao: true }] }));
    const linhas = () => caixa.querySelectorAll("[data-pessoa]").length;
    const selecionar = async (el: HTMLElement | null, v: string) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLSelectElement).value = v; el!.dispatchEvent(new Event("change", { bubbles: true })); }); await esperar(); };

    it("acha a pessoa pelo nome, pelo e-mail ou pelo local, sem acento, e filtra pela situação", async () => {
      await montar({ inicial: GENTE, locais: REDE, limite: { limite: 44, usados: 40 } });
      expect(linhas()).toBe(25);
      expect(texto($("[data-ver-mais-lote]"))).toContain("25 de 40");
      for (const busca of ["rita", "p4@", "alto da gloria"]) {
        await digitar($("[data-busca-pessoas] input"), busca);
        await esperar();
        expect(linhas(), busca).toBe(1);
        expect(pessoa("ct4")).toBeTruthy();
      }
      await digitar($("[data-busca-pessoas] input"), "ninguem");
      await esperar();
      expect(linhas()).toBe(0);
      await digitar($("[data-busca-pessoas] input"), "");
      await selecionar($('[data-filtro-pessoas] select'), "CONVITE");
      expect(linhas()).toBe(5);
    });

    it("convidar: a busca acha o local, e o marcado continua à vista quando a busca muda", async () => {
      await montar({ inicial: GENTE, locais: REDE, limite: { limite: 44, usados: 40 } });
      await clicar($("[data-convidar]"));
      await digitar($("[data-busca-locais] input"), "gloria");
      await esperar();
      expect(caixa.querySelectorAll("[data-escolha-locais] [data-local]")).toHaveLength(1);
      await clicar($('[data-local="u4"]'));
      await digitar($("[data-busca-locais] input"), "10");
      await esperar();
      expect($('[data-local="u4"]')).toBeNull();
      expect(texto($("[data-locais-marcados]"))).toBe("Unidade Alto da Glória");
    });
  });

  it("com poucas pessoas e poucos locais, a tela é a de antes: sem busca nem filtro", async () => {
    await montar();
    await clicar($("[data-convidar]"));
    for (const s of ["[data-filtro-pessoas]", "[data-busca-locais]", "[data-ver-mais-lote]"]) expect($(s)).toBeNull();
  });

  it("a lista: nome, e-mail, locais e situação; o uso do limite", async () => {
    await montar();
    expect(texto($("[data-pessoas-uso]"))).toBe("3 de 5 acessos em usoContam os ativos e os convites enviados. Inativo e bloqueado não contam.");
    // sem outros acessos informados, a seção não aparece
    expect($("[data-pessoas-outros]")).toBeNull();
    expect(texto($("[data-pessoa-locais]", pessoa("ctRui")))).toBe("Unidade Sul");
    expect($("[data-pessoa-situacao]", pessoa("ctRui"))!.getAttribute("data-pessoa-situacao")).toBe("ATIVO");
    expect(texto($("[data-pessoa-situacao]", pessoa("ctVera")))).toBe("Convite enviado");
    // quem já criou a senha não tem "Reenviar convite"; o convite pendente tem
    expect($("[data-reenviar]", pessoa("ctRui"))).toBeNull();
    expect(texto($("[data-reenviar]", pessoa("ctVera")))).toBe("Reenviar convite");
  });

  it("a conta fecha: os outros acessos que contam (o Administrador e os liberados pela empresa) aparecem à parte", async () => {
    await montar({ outros: [
      { id: "ctCarlos", nome: "Carlos", administrador: true, situacao: "ATIVO" },
      { id: "ctPaula", nome: "Paula", administrador: false, situacao: "CONVITE" },
    ] });
    const outros = $("[data-pessoas-outros]")!;
    expect(texto($('[data-outro-acesso="ctCarlos"]', outros))).toBe("CarlosAdministrador, todos os locaisAtivo");
    expect(texto($('[data-outro-acesso="ctPaula"]', outros))).toBe("PaulaLiberado pela empresa, todos os locaisConvite enviado");
    // sem ações: quem gerencia esses acessos é a empresa
    expect(outros.querySelector("button")).toBeNull();
  });

  it("no celular, os botões do convite grudam acima da barra de baixo; no computador, no fim do formulário", async () => {
    await montar();
    await clicar($("[data-convidar]"));
    const acoes = $("[data-acoes-convite]")!.className;
    expect(acoes).toContain("sticky bottom-[calc(4rem+env(safe-area-inset-bottom))]");
    expect(acoes).toContain("md:static");
  });

  it("convidar: confere os campos, manda nome, e-mail e locais, e mostra o aviso com o WhatsApp e o link", async () => {
    await montar();
    await clicar($("[data-convidar]"));
    await clicar($("[data-enviar-convite]"));
    expect(pedidos.filter((p) => p.metodo === "POST")).toHaveLength(0);
    expect(texto(caixa)).toContain("Escolha ao menos um local.");

    const ana = { id: "ctAna", nome: "Ana", email: "ana@x.test", whatsapp: "11977776666", situacao: "CONVITE", locais: [{ id: "uN", nome: "Unidade Norte", padrao: true }] };
    respostas["POST /api/portal/pessoas"] = { status: 201, corpo: { pessoa: ana, conviteEnviado: true, conviteErro: null, link: LINK, validadeConviteHoras: 72 } };
    await digitar($("[data-convite-nome]"), "Ana");
    await digitar($("[data-convite-email]"), "ana@x.test");
    await digitar($("[data-convite-whatsapp]"), "11977776666");
    await clicar($('[data-escolha-locais] [data-local="uN"]'));
    // marcado o local, o aviso sai do campo e do resumo, sem esperar outro envio
    expect(texto(caixa)).not.toContain("Escolha ao menos um local.");
    expect($("[data-resumo-erros]")).toBeNull();
    await clicar($('[data-escolha-locais] [data-local="uS"]'));
    expect($("[data-local-padrao]")).toBeTruthy();
    await clicar($("[data-enviar-convite]"));
    expect(pedidos.find((p) => p.metodo === "POST")!.corpo).toEqual({ nome: "Ana", email: "ana@x.test", whatsapp: "11977776666", locais: ["uN", "uS"], localPadrao: null });

    expect($("[data-form-convite]")).toBeNull();
    expect($("[data-aviso-convite]")!.getAttribute("data-aviso-convite")).toBe("enviado");
    expect(texto($("[data-aviso-convite]"))).toContain("Convite enviado para ana@x.test");
    const zap = ($("[data-convite-whatsapp-link]") as HTMLAnchorElement).href;
    expect(zap).toContain("https://wa.me/5511977776666?text=");
    expect(decodeURIComponent(zap.split("text=")[1])).toBe(mensagemDoConvite({ nome: "Ana", quemConvidou: "Carlos", clienteNome: "Colégio Fictício", link: LINK, validadeHoras: 72 }));
    expect(pessoa("ctAna")).toBeTruthy();
    expect(texto($("[data-pessoas-uso]"))).toContain("4 de 5");
  });

  it("com um local só, ele já vem marcado; o erro do servidor aparece no formulário", async () => {
    await montar({ locais: [LOCAIS[0]] });
    await clicar($("[data-convidar]"));
    expect(($('[data-local="uN"]') as HTMLInputElement).checked).toBe(true);
    respostas["POST /api/portal/pessoas"] = { status: 409, corpo: { erro: "Esta pessoa já tem acesso ao portal.", campo: "email" } };
    await digitar($("[data-convite-nome]"), "Paula");
    await digitar($("[data-convite-email]"), "paula@x.test");
    await clicar($("[data-enviar-convite]"));
    expect(texto(caixa)).toContain("Esta pessoa já tem acesso ao portal.");
    expect($("[data-form-convite]")).toBeTruthy();
  });

  it("o e-mail não saiu: o motivo e o link para mandar pelo WhatsApp", async () => {
    await montar();
    respostas["POST /api/portal/pessoas/ctVera/convite"] = { status: 200, corpo: { pessoa: VERA, conviteEnviado: false, conviteErro: "E-mail da empresa não configurado.", link: LINK, validadeConviteHoras: 72 } };
    await clicar($("[data-reenviar]", pessoa("ctVera")));
    expect($("[data-aviso-convite]")!.getAttribute("data-aviso-convite")).toBe("nao-enviado");
    expect(texto($("[data-aviso-convite]"))).toContain("E-mail da empresa não configurado. Mande o link pelo WhatsApp (vale 72 h).");
    expect(($("[data-convite-whatsapp-link]") as HTMLAnchorElement).href).toContain("https://wa.me/5511988887777?text=");
  });

  it("inativar pede confirmação, devolve a vaga e troca a situação; reativar volta a ocupar", async () => {
    await montar();
    await clicar($("[data-inativar]", pessoa("ctRui")));
    expect(texto($("[data-confirmar-inativar]"))).toContain("Inativar Rui? A pessoa deixa de entrar no portal e a vaga volta.");
    respostas["DELETE /api/portal/pessoas/ctRui"] = { status: 200, corpo: { pessoa: { ...RUI, situacao: "INATIVO" } } };
    await clicar($("[data-confirmar]"));
    expect(texto($("[data-pessoa-situacao]", pessoa("ctRui")))).toBe("Inativo");
    expect(texto($("[data-pessoas-uso]"))).toContain("2 de 5");
    expect(texto($("[data-reenviar]", pessoa("ctRui")))).toBe("Reativar com convite");

    respostas["POST /api/portal/pessoas/ctRui/convite"] = { status: 200, corpo: { pessoa: { ...RUI, situacao: "CONVITE" }, conviteEnviado: true, conviteErro: null, link: LINK, validadeConviteHoras: 72 } };
    await clicar($("[data-reenviar]", pessoa("ctRui")));
    expect(texto($("[data-pessoas-uso]"))).toContain("3 de 5");
  });

  it("trocar os locais manda a escolha; o erro fica na linha", async () => {
    await montar();
    await clicar($("[data-trocar-locais]", pessoa("ctRui")));
    await clicar($('[data-editar-locais] [data-local="uN"]'));
    respostas["PATCH /api/portal/pessoas/ctRui"] = { status: 200, corpo: { pessoa: { ...RUI, locais: [{ id: "uN", nome: "Unidade Norte", padrao: false }, { id: "uS", nome: "Unidade Sul", padrao: true }] } } };
    await clicar($("[data-salvar-locais]"));
    expect(pedidos.find((p) => p.metodo === "PATCH")!.corpo).toEqual({ locais: ["uS", "uN"], localPadrao: "uS" });
    expect(texto($("[data-pessoa-locais]", pessoa("ctRui")))).toBe("Unidade Norte, Unidade Sul");
    expect($("[data-editar-locais]")).toBeNull();
  });

  it("sem vaga: Convidar desligado, com o que fazer", async () => {
    await montar({ limite: { limite: 3, usados: 3 } });
    expect(($("[data-convidar]") as HTMLButtonElement).disabled).toBe(true);
    expect(texto($("[data-pessoas-cheio]"))).toBe("Todos os acessos estão em uso. Inative alguém ou peça à empresa para aumentar o limite.");
  });
});

describe("Portal › Pessoas: bloqueado pela empresa (#607, item e)", () => {
  it("aparece como Bloqueado, sem Reenviar, Trocar locais nem Inativar: só a empresa desbloqueia", async () => {
    await montar({ inicial: [{ ...RUI, situacao: "BLOQUEADO" }, VERA] });
    expect(texto(pessoa("ctRui").querySelector("[data-pessoa-situacao]"))).toBe("Bloqueado");
    expect(texto(pessoa("ctRui").querySelector("[data-pessoa-bloqueada]"))).toBe("A empresa bloqueou este acesso. Só a empresa desbloqueia.");
    for (const s of ["[data-reenviar]", "[data-trocar-locais]", "[data-inativar]"]) expect(pessoa("ctRui").querySelector(s)).toBeNull();
    expect(pessoa("ctVera").querySelector("[data-reenviar]")).not.toBeNull();
  });
});

describe("Cliente › Portal: a autogestão", () => {
  it("a chave mostra o estado e manda { autogestao }", async () => {
    const ACESSOS = { limite: 3, limiteDaFicha: null, limitePadrao: 3, usados: 2, valendo: true, locais: LOCAIS, autogestao: false };
    respostas["GET /api/clientes/cli1/contatos"] = { status: 200, corpo: [{ id: "ct1", nome: "Carlos", email: "carlos@x.test", temAcesso: true, papelPortal: "ADMINISTRADOR", locaisPortal: [] }] };
    respostas["GET /api/clientes/cli1/portal-acessos"] = { status: 200, corpo: ACESSOS };
    const { PortalContatos } = await import("@/components/forms/portal-contatos");
    await act(async () => { raiz.render(createElement(PortalContatos, { clienteId: "cli1", ativo: true, onGerenciar: () => {} })); });
    await esperar();
    expect($("[data-autogestao]")!.getAttribute("data-autogestao")).toBe("desligada");
    respostas["PATCH /api/clientes/cli1/portal-acessos"] = { status: 200, corpo: { ...ACESSOS, autogestao: true } };
    await clicar($('[data-autogestao] [role="switch"]'));
    expect(pedidos.find((p) => p.metodo === "PATCH")!.corpo).toEqual({ autogestao: true });
    expect($("[data-autogestao]")!.getAttribute("data-autogestao")).toBe("ligada");
  });
});
