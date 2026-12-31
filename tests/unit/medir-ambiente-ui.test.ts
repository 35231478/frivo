// @vitest-environment happy-dom
/**
 * Medir ambiente dentro do orçamento (24/12): a carga térmica, o aparelho, a instalação e a tubulação do cadastro (regra),
 * e a janela no formulário de verdade, com as fotos indo para os anexos depois de salvar.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { FORM_MEDIDA, aparelhosQueAtendem, itensDoAmbiente, medir, tubulacaoPorMetro } from "@/lib/orcamentos/medir-ambiente";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: () => {}, back: vi.fn() }),
  usePathname: () => "/orcamentos/novo", useSearchParams: () => new URLSearchParams(),
}));

const item = (id: string, nome: string, valorPadrao: number, extra: object = {}) => ({ id, nome, descricao: null, unidade: "un", valorPadrao, ...extra });
const SERVICOS = [item("i12", "Instalação de split até 12.000 BTU/h", 650, { temMateriais: true }), item("i18", "Instalação de split até 18.000 BTU/h", 750), item("lim", "Limpeza de split", 200)];
const PRODUTOS = [
  item("p18", "Split Hi-Wall Inverter 18.000 BTU/h", 3900), item("p12", "Split Hi-Wall Inverter 12.000 BTU/h", 2800), item("p12b", "Split Hi-Wall 12.000 BTU/h", 2300),
  item("p9", "Split Hi-Wall Inverter 9.000 BTU/h", 2400), item("sup", "Suporte para split até 18.000 BTU/h", 60), item("tubo", "Tubulação de cobre 1/4\" + 3/8\"", 98, { unidade: "m" }),
];

describe("a regra", () => {
  const f = (p: object) => ({ ...FORM_MEDIDA, ...p });
  it("largura × comprimento, pessoas, sol e cobertura; a área digitada manda", () => {
    expect(medir(f({ ambiente: "Suíte", largura: "4", comprimento: "4,5", sol: true })).medida).toMatchObject({ ambiente: "Suíte", area: 18, calculado: 11880, btu: 12000, aparelhos: 1, metros: null });
    expect(medir(f({ largura: "4", comprimento: "4", area: "30" })).medida).toMatchObject({ ambiente: "Quarto", area: 30, calculado: 18000, btu: 18000 });
  });
  it("vários aparelhos no mesmo ambiente dividem a carga", () => {
    expect(medir(f({ tipo: "salao", area: "80", quantidade: "2" })).medida).toMatchObject({ calculado: 64000, btu: 36000, aparelhos: 2 });
  });
  it("o que falta ou não vale, dito em uma frase", () => {
    expect(medir(f({ largura: "4" })).erro).toBe("Informe a largura e o comprimento, ou a área.");
    expect(medir(f({ area: "10", metros: "abc" })).erro).toBe("Metros de tubulação inválidos. Confira o campo.");
    expect(medir(f({ area: "10", quantidade: "1,5" })).erro).toBe("Quantidade inválida. Confira o campo.");
    expect(medir(f({ tipo: "galpao", area: "500" })).erro).toContain("Aumente a quantidade.");
  });
  it("do cadastro: o menor que atende e, na mesma capacidade, o mais barato; suporte não é aparelho", () => {
    expect(aparelhosQueAtendem(12000, PRODUTOS).map((p) => p.id)).toEqual(["p12b", "p12", "p18"]);
    expect(aparelhosQueAtendem(24000, PRODUTOS)).toEqual([]);
    expect(tubulacaoPorMetro(PRODUTOS)?.id).toBe("tubo");
    expect(tubulacaoPorMetro([...PRODUTOS, item("t2", "Tubo de cobre 1/2", 60, { unidade: "M" })])).toBeNull();
  });
  it("a instalação segue o aparelho escolhido; com kit, a tubulação já vem nele", () => {
    const m = medir(f({ area: "18", metros: "7,5", quantidade: "2", tipo: "loja" })).medida!; // 14.400 em 2: 9.000 cada
    expect(m.btu).toBe(9000);
    expect(itensDoAmbiente(m, PRODUTOS[3], SERVICOS, PRODUTOS)).toMatchObject({ instalacao: { id: "i12" }, tubulacao: null });
    expect(itensDoAmbiente(m, PRODUTOS[0], SERVICOS, PRODUTOS)).toMatchObject({ instalacao: { id: "i18" }, tubulacao: { item: { id: "tubo" }, metros: 15 }, medida: { btu: 18000 } });
  });
});

describe("no formulário do orçamento", () => {
  let root: Root | null = null;
  const posts: { url: string; corpo: any }[] = [];
  let falhaFoto = false;
  const KIT = { materiais: [{ descricao: "Mangueira de dreno", quantidade: 3, valorUnitario: 10, cobrar: false, escalaComprimento: true }], metros: { metrosPadrao: 3, valorMetroAdicional: 150 } };
  beforeAll(async () => { await import("@/components/forms/orcamento-form"); }, 120_000);
  beforeEach(() => {
    localStorage.clear(); posts.length = 0; falhaFoto = false;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
      const metodo = String(init.method ?? "GET");
      if (metodo === "POST") posts.push({ url, corpo: init.body instanceof FormData ? init.body : JSON.parse(String(init.body)) });
      if (falhaFoto && url.endsWith("/anexos")) return new Response(JSON.stringify({ erro: "x" }), { status: 500 });
      const corpo = url.includes("materiais-padrao") ? KIT : url.includes("/tabela-preco") ? null : metodo === "GET" ? [] : { id: "o1" };
      return new Response(JSON.stringify(corpo), { status: metodo === "POST" ? 201 : 200, headers: { "Content-Type": "application/json" } });
    }));
  });
  afterEach(async () => { await act(async () => { root?.unmount(); }); root = null; vi.unstubAllGlobals(); document.body.innerHTML = ""; sessionStorage.clear(); });
  const esperar = (ms = 60) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
  const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
  const clicar = async (sel: string) => { expect($(sel), sel).toBeTruthy(); await act(async () => { $(sel)!.click(); }); await esperar(); };
  const digitar = async (chave: string, v: string) => {
    const el = $<HTMLInputElement>(`input[data-medida='${chave}']`)!;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); });
  };
  async function montar() {
    const [{ OrcamentoForm }, { PermissoesProvider }] = await Promise.all([import("@/components/forms/orcamento-form"), import("@/components/providers/permissoes-provider")]);
    root = createRoot(document.body.appendChild(document.createElement("div")));
    await act(async () => { root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), empresaId: "e1", usuarioId: "u1", children: createElement(OrcamentoForm as any, {
      mode: "novo", clientes: [{ id: "c1", nome: "Jussara Lima", nomeFantasia: null }], clienteIdInicial: "c1", catalogoServicos: SERVICOS, catalogoProdutos: PRODUTOS, tecnicos: [], termoTemplates: [],
    }) } as any)); });
    await esperar(240);
  }
  const salvar = async () => { await act(async () => { $("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); }); await esperar(300); };
  const foto = async () => {
    const el = $<HTMLInputElement>("[data-foto-galeria]")!;
    Object.defineProperty(el, "files", { configurable: true, value: [new File(["%PDF-1.4 ficticio"], "ambiente.pdf", { type: "application/pdf" })] });
    await act(async () => { el.dispatchEvent(new Event("change", { bubbles: true })); });
  };

  it("mede, adiciona e salva: três linhas com a medida na observação, e a foto no anexo com o ambiente na legenda", async () => {
    await montar();
    await clicar("[data-medir-ambiente]");
    await clicar("[data-adicionar-ambiente]");
    expect($("[data-erro-medida]")?.textContent).toBe("Informe a largura e o comprimento, ou a área.");
    await digitar("ambiente", "Sala");
    await digitar("largura", "6"); await digitar("comprimento", "5"); await digitar("metros", "4");
    expect($("[data-btu-indicado]")?.textContent).toBe("18.000 BTU/h");
    expect([...$("[data-entra-no-orcamento]")!.children].map((l) => l.textContent)).toEqual(["1 × Split Hi-Wall Inverter 18.000 BTU/h", "1 × Instalação de split até 18.000 BTU/h", "4 m × Tubulação de cobre 1/4\" + 3/8\""]);
    await foto();
    await clicar("[data-adicionar-ambiente]");
    expect($("[data-modal-medir]")).toBeNull();
    expect($("[data-fotos-das-medidas]")?.getAttribute("data-fotos-das-medidas")).toBe("1");
    await salvar();
    const orc = posts.find((p) => p.url === "/api/orcamentos")!.corpo;
    expect(orc.servicos).toMatchObject([{ catalogoId: "i18", quantidade: 1, valorUnitario: 750, observacao: "Sala: 30 m², 1 aparelho de 18.000 BTU/h, 4 m de tubulação" }]);
    expect(orc.produtos).toMatchObject([{ catalogoId: "p18", quantidade: 1, valorUnitario: 3900 }, { catalogoId: "tubo", quantidade: 4, valorUnitario: 98 }]);
    const anexos = posts.filter((p) => p.url === "/api/orcamentos/o1/anexos");
    expect(anexos.map((a) => a.corpo.get("legenda"))).toEqual(["Sala"]);
  });

  it("com pavimento, as linhas da medida entram no \"Adicionar em\", e não em Sem pavimento", async () => {
    await montar();
    const medir = async (area: string) => { await clicar("[data-medir-ambiente]"); await digitar("area", area); await digitar("metros", "4"); await clicar("[data-adicionar-ambiente]"); };
    await medir("15");
    await clicar("[data-adicionar-pavimento]"); // o primeiro recebe os itens já digitados
    await clicar("[data-adicionar-pavimento]");
    expect($<HTMLSelectElement>("[data-destino-do-item] select")!.selectedOptions[0].textContent).toBe("1º pavimento");
    await medir("30");
    await salvar();
    const orc = posts.find((p) => p.url === "/api/orcamentos")!.corpo;
    const onde = (l: { catalogoId: string; pavimento: string | null }[]) => l.map((x) => [x.catalogoId, x.pavimento]);
    expect(onde(orc.servicos)).toEqual([["i12", "Térreo"], ["i18", "1º pavimento"]]);
    // Com kit na instalação de 12.000, o cano já vem nela; na de 18.000, entra à parte
    expect(onde(orc.produtos).map(([, p]) => p)).toEqual(["Térreo", "1º pavimento", "1º pavimento"]);
  });

  it("com pavimento, a janela mostra em qual entra e o ambiente medido vira o ambiente dele, com o nome uma vez só", async () => {
    await montar();
    await clicar("[data-medir-ambiente]");
    expect($("[data-pavimento-medida]")).toBeNull(); // sem pavimento no orçamento, nada muda
    await clicar("[role=dialog] button[aria-label='Fechar']");
    await clicar("[data-adicionar-pavimento]"); await clicar("[data-adicionar-pavimento]");
    await clicar("[data-medir-ambiente]");
    const sel = $<HTMLSelectElement>("[data-pavimento-medida]")!;
    expect([...sel.options].map((o) => o.textContent)).toEqual(["Térreo", "1º pavimento", "Sem pavimento"]);
    expect(sel.value).toBe("1º pavimento");
    await act(async () => { sel.value = "Térreo"; sel.dispatchEvent(new Event("change", { bubbles: true })); });
    await digitar("ambiente", "Salão"); await digitar("area", "30"); await digitar("metros", "4");
    await clicar("[data-adicionar-ambiente]");
    expect([...document.querySelectorAll("[data-titulo-grupo=ambiente]")].map((e) => e.getAttribute("data-nome-grupo"))).toEqual(["Salão"]);
    await salvar();
    const orc = posts.find((p) => p.url === "/api/orcamentos")!.corpo;
    expect([...orc.servicos, ...orc.produtos].map((l: any) => [l.pavimento, l.ambiente])).toEqual(Array(3).fill(["Térreo", "Salão"]));
    expect(orc.produtos.map((l: any) => l.observacao ?? null)).toEqual([null, null]);
  });

  it("depois de medir, o nome do pavimento não volta a pedir o teclado", async () => {
    await montar();
    await clicar("[data-adicionar-pavimento]");
    expect((document.activeElement as HTMLInputElement).value).toBe("Térreo");
    await act(async () => { (document.activeElement as HTMLElement).blur(); });
    await clicar("[data-medir-ambiente]");
    await digitar("ambiente", "Salão"); await digitar("area", "30"); await digitar("metros", "4");
    await clicar("[data-adicionar-ambiente]");
    expect((document.activeElement as HTMLInputElement | null)?.value).not.toBe("Térreo");
  });

  it("medir outro limpa a janela e conta; o aparelho que o cliente já tem fica de fora", async () => {
    await montar();
    await clicar("[data-medir-ambiente]");
    await digitar("area", "15");
    const sel = $<HTMLSelectElement>("[data-aparelho-medida]")!;
    await act(async () => { sel.value = ""; sel.dispatchEvent(new Event("change", { bubbles: true })); });
    await clicar("[data-adicionar-outro]");
    expect($("[data-ambientes-adicionados]")?.textContent).toBe("1 ambiente adicionado.");
    expect($<HTMLInputElement>("input[data-medida='area']")!.value).toBe("");
    await salvar();
    const orc = posts.find((p) => p.url === "/api/orcamentos")!.corpo;
    expect(orc.produtos).toEqual([]);
    expect(orc.servicos).toMatchObject([{ catalogoId: "i12", quantidade: 1 }]);
  });

  it("sem sinal: os materiais do kit e os metros medidos chegam quando ele volta, antes de o orçamento ser salvo", async () => {
    const rede = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await montar();
    await clicar("[data-medir-ambiente]");
    await digitar("area", "15"); await digitar("metros", "5");
    await clicar("[data-adicionar-ambiente]");
    await salvar();
    expect($("[data-esperando-sinal]")).toBeTruthy();
    expect(posts).toEqual([]);
    rede.mockReturnValue(true);
    await act(async () => { window.dispatchEvent(new Event("online")); });
    await esperar(400);
    const orcs = posts.filter((p) => p.url === "/api/orcamentos");
    expect(orcs).toHaveLength(1);
    expect(orcs[0].corpo.servicos).toMatchObject([{ catalogoId: "i12", metrosLinha: 5 }]);
    expect(orcs[0].corpo.servicos[0].materiais).toHaveLength(1);
    rede.mockRestore();
  });

  it("Enter num campo da janela não salva o orçamento por baixo", async () => {
    await montar();
    await clicar("[data-medir-ambiente]");
    const e = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    await act(async () => { $("input[data-medida='area']")!.dispatchEvent(e); });
    expect(e.defaultPrevented).toBe(true);
  });

  it("a foto que falha não perde o orçamento: o aviso espera na tela dele", async () => {
    falhaFoto = true;
    await montar();
    await clicar("[data-medir-ambiente]");
    await digitar("area", "15");
    await foto();
    await clicar("[data-adicionar-ambiente]");
    await salvar();
    expect(posts.filter((p) => p.url === "/api/orcamentos")).toHaveLength(1);
    expect(JSON.stringify({ ...sessionStorage })).toContain("1 foto não foi enviada");
  });
});
