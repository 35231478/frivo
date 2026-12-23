// @vitest-environment happy-dom
/**
 * Decisões 05/12 (PR A, tema "decisoes-config"): as telas num DOM de verdade (happy-dom), API simulada.
 *  - D2: Configurações de quem só visualiza não mostram o cartão Usuários; de quem gerencia, mostram;
 *  - D3: o cartão de Categorias de produto não promete cobrança;
 *  - D4: o editor da tabela de preço não tem o campo Tipo e não manda o tipo (nova nem edição);
 *  - D5: QR Code: o celular e o site da empresa aparecem como padrão (marcador e dica); salvar vazio não copia nada;
 *  - D12: cancelar uma conta a pagar avulsa pede o motivo, que vai no DELETE; sem motivo, nada é chamado.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { ITENS_CONFIGURACOES, podeVerItemConfig } from "@/lib/navegacao/configuracoes";
import { QR_CONFIG_PADRAO } from "@/lib/qr-config";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: nav.replace, refresh: nav.refresh, back: () => {} }),
  usePathname: () => "/configuracoes", useSearchParams: () => new URLSearchParams(),
}));
const avisos = vi.hoisted(() => ({ toasts: [] as string[] }));
vi.mock("@/components/ui/avisos", async (original) => ({
  ...(await original<object>()),
  toast: (m: string) => { avisos.toasts.push(m); },
  confirmar: vi.fn(async () => true),
}));
// O módulo do QR lê o banco no servidor; aqui só os tipos e o padrão importam
vi.mock("@/lib/prisma", () => ({ prisma: {} }));

let root: Root; let caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

beforeAll(async () => {
  await import("@/components/ui/avisos");
  for (const m of [
    () => import("@/components/providers/permissoes-provider"),
    () => import("@/components/config/painel-configuracoes"),
    () => import("@/components/cadastros/editores/editor-tabela-preco"),
    () => import("@/components/config/qr-config-client"),
    () => import("@/components/financeiro/conta-pagar-acoes"),
  ]) await m();
}, 120_000);

beforeEach(() => {
  chamadas.length = 0; avisos.toasts = []; nav.refresh.mockClear();
  respostas = {
    "GET /api/cadastros/servicos": { status: 200, corpo: [{ id: "s1", nome: "Limpeza de split", valorPadrao: 180, ativo: true }] },
    "GET /api/cadastros/produtos": { status: 200, corpo: [] },
    "GET /api/cadastros/tabelas-preco/": { status: 200, corpo: { id: "tb1", itens: [] } },
    "POST /api/cadastros/tabelas-preco": { status: 201, corpo: { id: "tbNova", nome: "Belma" } },
    "PATCH /api/cadastros/tabelas-preco/": { status: 200, corpo: { id: "tb1", nome: "Contrato Belma" } },
    "PUT /api/configuracoes/qr-code": { status: 200, corpo: {} },
  };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url: String(url), metodo, corpo: init.body ? JSON.parse(String(init.body)) : null });
    const chave = Object.keys(respostas)
      .filter((k) => { const [m, u] = k.split(" "); return m === metodo && String(url).startsWith(u); })
      .sort((a, b) => b.length - a.length)[0];
    const r = chave ? respostas[chave] : { status: 200, corpo: {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; document.body.style.overflow = ""; });

const $ = <T extends Element = HTMLElement>(s: string) => document.body.querySelector(s) as T | null;
const $$ = (s: string) => [...document.body.querySelectorAll(s)] as HTMLElement[];
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const clicar = async (el: Element | string | null) => {
  const alvo = typeof el === "string" ? $(el) : el;
  expect(alvo, String(el)).toBeTruthy(); await act(async () => { (alvo as HTMLElement).click(); }); await esperar();
};
const botao = (rotulo: string) => $$("button").find((b) => texto(b) === rotulo) ?? null;
const digitar = async (el: Element | null, valor: string) => {
  expect(el).toBeTruthy();
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
};
const enviados = (metodo: string, parte: string) => chamadas.filter((c) => c.metodo === metodo && c.url.includes(parte));

async function montar(el: React.ReactElement, permissoes: Permissoes = permissoesTotais()) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: el })); });
  await esperar();
}

/* ───────────────────────── D2 + D3: cartões ───────────────────────── */

describe("D2/D3: cartões das Configurações", () => {
  // O mesmo filtro da página (app/(dashboard)/configuracoes/page.tsx)
  const visiveis = (p: Permissoes) => ITENS_CONFIGURACOES.filter((i) => podeVerItemConfig(i, p, "OPERADOR")).map((i) => i.id);
  const painel = async (p: Permissoes) => {
    const { PainelConfiguracoes } = await import("@/components/config/painel-configuracoes");
    await montar(createElement(PainelConfiguracoes as any, { visiveis: visiveis(p), abaInicial: "pessoas", secaoAberta: null, secaoNegada: null }), p);
  };
  const cartoes = () => $$("[data-cartao-config]").map((c) => c.getAttribute("data-cartao-config"));

  it("D2: quem só visualiza não vê o cartão Usuários (a lista da API exige gerenciar)", async () => {
    await painel(montarPermissoes({ configuracoes: ["visualizar"] }));
    expect(cartoes()).toContain("perfis");
    expect(cartoes()).not.toContain("usuarios");
  });
  it("D2: quem gerencia vê o cartão Usuários", async () => {
    await painel(montarPermissoes({ configuracoes: ["visualizar", "gerenciar"] }));
    expect(cartoes()).toContain("usuarios");
  });
  it("D3: o cartão de Categorias de produto não promete cobrança", async () => {
    const { PainelConfiguracoes } = await import("@/components/config/painel-configuracoes");
    await montar(createElement(PainelConfiguracoes as any, { visiveis: ["categorias-produto"], abaInicial: "operacao", secaoAberta: null, secaoNegada: null }));
    await clicar($("[data-mostrar-avancado]"));
    const cartao = $("[data-cartao-config='categorias-produto']");
    expect(texto(cartao)).toContain("Grupos de produtos para listas, filtros e contagens");
    expect(texto(cartao)).not.toMatch(/cobrança/i);
  });
});

/* ───────────────────────── D4: tabela de preço ───────────────────────── */

describe("D4: editor da tabela de preço sem o Tipo", () => {
  const editor = async (item: Record<string, unknown> | null) => {
    const { EditorTabelaPreco } = await import("@/components/cadastros/editores/editor-tabela-preco");
    await montar(createElement(EditorTabelaPreco, { item: item as any, aberto: true, onFechar: () => {}, onSalvo: () => {} }));
    await esperar();
  };
  const rotulos = () => $$("label").map((l) => texto(l));

  it("tabela nova: sem o campo Tipo; o POST não manda tipo (o servidor grava o padrão)", async () => {
    await editor(null);
    expect(rotulos()).not.toContain("Tipo");
    expect(texto()).not.toMatch(/Personalizada/);
    await digitar($("input[placeholder='Ex.: Contrato, Varejo']"), "Belma");
    await clicar(botao("Salvar e ativar"));
    const [post] = enviados("POST", "/api/cadastros/tabelas-preco");
    expect(post.corpo.nome).toBe("Belma");
    expect(post.corpo).not.toHaveProperty("tipo");
  });
  it("tabela gravada como Contrato: editar não mostra nem manda o Tipo (o gravado fica)", async () => {
    await editor({ id: "tb1", nome: "Contrato Belma", descricao: null, tipo: "CONTRATO", ativo: true });
    expect(rotulos()).not.toContain("Tipo");
    await digitar($("input[placeholder='Ex.: Contrato, Varejo']"), "Contrato Belma 2027");
    await clicar(botao("Salvar"));
    const [patch] = enviados("PATCH", "/api/cadastros/tabelas-preco/tb1");
    expect(patch.corpo.nome).toBe("Contrato Belma 2027");
    expect(patch.corpo).not.toHaveProperty("tipo");
  });
  it("tabela inativa: o aviso fala dos preços do catálogo (não de uma tabela 'Padrão')", async () => {
    await editor({ id: "tb1", nome: "Contrato Belma", descricao: null, tipo: "PADRAO", ativo: false });
    expect(texto()).toContain("os clientes ligados a ela usam os preços do catálogo até ela ser reativada");
    expect(texto()).not.toContain("tabela Padrão");
  });
});

/* ───────────────────────── D5: QR Code ───────────────────────── */

describe("D5: QR Code com os dados da empresa como padrão", () => {
  const qr = async (inicial = QR_CONFIG_PADRAO, contatoEmpresa?: { whatsapp: string; site: string }, permissoes = permissoesTotais()) => {
    const { QrConfigClient } = await import("@/components/config/qr-config-client");
    await montar(createElement(QrConfigClient, { inicial, ...(contatoEmpresa && { contatoEmpresa }) }), permissoes);
  };

  it("campos vazios: o celular e o site da empresa aparecem como padrão (marcador e dica); salvar não copia nada", async () => {
    await qr(QR_CONFIG_PADRAO, { whatsapp: "(11) 98888-7777", site: "www.climaexemplo.com.br" });
    const wpp = $<HTMLInputElement>("[data-qr-whatsapp]")!; const site = $<HTMLInputElement>("[data-qr-site]")!;
    expect([wpp.value, wpp.placeholder]).toEqual(["", "(11) 98888-7777"]);
    expect([site.value, site.placeholder]).toEqual(["", "www.climaexemplo.com.br"]);
    expect(texto($("[data-contato-qr]"))).toContain("Vazio: usa o celular da empresa, (11) 98888-7777.");
    expect(texto($("[data-contato-qr]"))).toContain("Vazio: usa o site da empresa, www.climaexemplo.com.br.");
    await clicar("[data-salvar-qr]");
    const [put] = enviados("PUT", "/api/configuracoes/qr-code");
    expect([put.corpo.whatsappNumero, put.corpo.linkSite]).toEqual(["", ""]);
  });
  it("editável: o número próprio do QR vai no PUT e vale por cima", async () => {
    await qr(QR_CONFIG_PADRAO, { whatsapp: "(11) 98888-7777", site: "" });
    await digitar($("[data-qr-whatsapp]"), "(21) 97777-6666");
    await clicar("[data-salvar-qr]");
    expect(enviados("PUT", "/api/configuracoes/qr-code")[0].corpo.whatsappNumero).toBe("(21) 97777-6666");
  });
  it("empresa sem celular nem site: a dica avisa que o botão não aparece", async () => {
    await qr(QR_CONFIG_PADRAO, { whatsapp: "", site: "" });
    expect(texto($("[data-contato-qr]"))).toContain("Vazio e sem celular em Dados da empresa: sem o botão.");
    expect(texto($("[data-contato-qr]"))).toContain("Vazio e sem site em Dados da empresa: sem o botão.");
    expect($<HTMLInputElement>("[data-qr-whatsapp]")!.placeholder).toBe("(11) 99999-9999");
  });
  it("quem só visualiza vê o padrão da empresa, mas não salva", async () => {
    await qr(QR_CONFIG_PADRAO, { whatsapp: "(11) 98888-7777", site: "" }, montarPermissoes({ configuracoes: ["visualizar"] }));
    expect($<HTMLInputElement>("[data-qr-whatsapp]")!.placeholder).toBe("(11) 98888-7777");
    expect($("[data-salvar-qr]")).toBeNull();
  });
});

/* ───────────────────────── D12: cancelar conta a pagar ───────────────────────── */

describe("D12: cancelar conta a pagar avulsa pede o motivo", () => {
  const conta = { id: "cp1", numero: "CP-1", fornecedor: "Refrigeração Exemplo", valorTotal: 900, valorPago: 0, saldoRestante: 900, status: "PENDENTE", descricao: "Compressor" };
  const abrir = async () => {
    const { ContaPagarAcoes } = await import("@/components/financeiro/conta-pagar-acoes");
    await montar(createElement(ContaPagarAcoes, { conta }));
    // PR C: "Cancelar lançamento" fica no ⋮ (o mesmo menu do Outras ações ▾ do detalhe)
    await clicar("[data-acao=menu]");
    await clicar('[data-menu-acoes] [data-item="cancelar"]');
  };

  it("abre o modal com o campo Motivo; sem motivo, nada é chamado e a mensagem aparece", async () => {
    await abrir();
    expect($("[data-cancelar-conta-avulsa]")).toBeTruthy();
    expect($("[data-motivo-cancelamento]")).toBeTruthy();
    await clicar("[data-confirmar-cancelar]");
    expect(enviados("DELETE", "/api/contas-pagar/cp1")).toHaveLength(0);
    expect(texto($("[data-erro-cancelar]"))).toBe("Informe o motivo do cancelamento.");
  });
  it("com motivo: o DELETE leva o motivo; a tela avisa e atualiza", async () => {
    respostas["DELETE /api/contas-pagar/cp1"] = { status: 200, corpo: { ok: true } };
    await abrir();
    await digitar($("[data-motivo-cancelamento]"), "  Lançada em duplicidade ");
    await clicar("[data-confirmar-cancelar]");
    expect(enviados("DELETE", "/api/contas-pagar/cp1").map((c) => c.corpo)).toEqual([{ motivo: "Lançada em duplicidade" }]);
    expect(avisos.toasts.at(-1)).toBe("Conta CP-1 cancelada.");
    expect(nav.refresh).toHaveBeenCalled();
  });
  it("servidor recusa: o motivo do servidor fica no modal e a tela não muda", async () => {
    respostas["DELETE /api/contas-pagar/cp1"] = { status: 409, corpo: { erro: "Conta paga: estorne o pagamento antes de cancelar." } };
    await abrir();
    await digitar($("[data-motivo-cancelamento]"), "Fornecedor desistiu");
    await clicar("[data-confirmar-cancelar]");
    expect(texto($("[data-erro-cancelar]"))).toBe("Conta paga: estorne o pagamento antes de cancelar.");
    expect(nav.refresh).not.toHaveBeenCalled();
  });
});
