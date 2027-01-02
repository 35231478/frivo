// @vitest-environment happy-dom
/**
 * Projetos / obras (O-2, PR A) — a aba "Planilha do contrato" na tela, num DOM de verdade (o servidor é um substituto;
 * as regras e o banco estão em projetos-planilha-regras e projetos-planilha-pg):
 *  - a grade: capítulos, itens, subtotais e total ao vivo; o aviso de divergência com o valor fechado; a etapa do item;
 *  - o teclado: Enter e setas descem e sobem; Enter na última linha cria outra; Alt+seta move a linha;
 *  - colar várias linhas de uma planilha a partir da célula;
 *  - o erro na célula (da tela e do servidor, na linha certa mesmo com linha vazia no meio) e o resumo clicável;
 *  - o que vai ao servidor; "alterada por outra pessoa" com Recarregar;
 *  - o estado vazio (e o total das etapas com valor), só leitura sem permissão, o celular só com leitura e totais;
 *  - importar (ler, prévia com erros por linha, ligar colunas, acrescentar ou substituir) e copiar de outra obra.
 * Dados fictícios.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const navegacao = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: navegacao.refresh, push: vi.fn(), replace: vi.fn() }), usePathname: () => "/projetos/p1", useSearchParams: () => new URLSearchParams() }));

const BASE = "/api/projetos/p1/planilhas/contrato";
const PLANILHA = (extra: Record<string, unknown> = {}) => ({
  planilha: "CONTRATO", valorFechado: 150000, versao: "v1", total: 145357.6,
  capitulos: [
    { id: "c1", codigo: "1", nome: "Dutos e difusão", grupo: null, subtotal: 29757.6, itens: [
      { id: "i1", codigo: "1.1", descricao: "Duto em chapa galvanizada", unidade: "m²", quantidade: 120, valorUnitario: 185.5, etapaId: null, origem: "CONTRATO" },
      { id: "i2", codigo: "1.2", descricao: "Grelha 625x625", unidade: "un", quantidade: 24, valorUnitario: 312.4, etapaId: "et1", origem: "CONTRATO" },
    ] },
    { id: "c2", codigo: "2", nome: "Equipamentos", grupo: null, subtotal: 115600, itens: [
      { id: "i3", codigo: "2.1", descricao: "Split hi-wall 12.000 BTU/h", unidade: "un", quantidade: 40, valorUnitario: 2890, etapaId: null, origem: "CONTRATO" },
    ] },
  ],
  ...extra,
});
const ETAPAS = [{ id: "et1", nome: "Instalação dos aparelhos" }, { id: "et2", nome: "Infraestrutura" }];

let root: Root; let caixa: HTMLDivElement;
let pedidos: { url: string; metodo: string; corpo: any }[];
let respostas: Record<string, { status: number; corpo: unknown } | { status: number; corpo: unknown }[]>;
beforeEach(() => {
  navegacao.refresh.mockClear();
  pedidos = []; respostas = { [`GET ${BASE}`]: { status: 200, corpo: PLANILHA() } };
  vi.stubGlobal("confirm", vi.fn(() => true));
  vi.stubGlobal("fetch", vi.fn(async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = String(entrada); const metodo = init?.method ?? "GET";
    const corpo = init?.body instanceof FormData ? Object.fromEntries([...init.body.entries()].map(([k, v]) => [k, typeof v === "string" ? v : (v as File).name])) : init?.body ? JSON.parse(String(init.body)) : undefined;
    pedidos.push({ url, metodo, corpo });
    const r0 = respostas[`${metodo} ${url}`] ?? { status: 200, corpo: {} };
    const r = Array.isArray(r0) ? (r0.length > 1 ? r0.shift()! : r0[0]) : r0;
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => { if (root) act(() => root.unmount()); caixa?.remove(); document.body.innerHTML = ""; root = undefined as unknown as Root; vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const $ = <T extends Element = HTMLElement>(s: string) => (document.body.querySelector(s) as T | null);
const $$ = (s: string) => [...document.body.querySelectorAll(s)] as HTMLElement[];
const texto = (el: Element | null) => (el?.textContent ?? "").replace(/[\s ]+/g, " ").trim();
const esperar = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 2)); }); };
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const digitar = async (el: Element | null, valor: string) => {
  expect(el).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
};
const escolher = async (el: Element | null, valor: string) => {
  expect(el).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
};
const tecla = async (el: Element | null, key: string, extra: KeyboardEventInit = {}) => {
  expect(el).toBeTruthy();
  await act(async () => { el!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...extra })); });
  await esperar();
};
const colar = async (el: Element | null, conteudo: string) => {
  expect(el).toBeTruthy();
  await act(async () => {
    const ev = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(ev, "clipboardData", { value: { getData: () => conteudo } });
    el!.dispatchEvent(ev);
  });
  await esperar();
};
const cel = (ci: number, ii: number, col: string) => $<HTMLInputElement>(`[data-cel="${ci}-${ii}-${col}"]`);
const descricoes = (ci: number) => $$(`[data-capitulo="${ci}"] [data-cel$="-descricao"]`).map((e) => (e as HTMLInputElement).value);

async function montar(props: Record<string, unknown> = {}) {
  const { PlanilhaGrade } = await import("@/components/projetos/planilha-grade");
  const { Avisos } = await import("@/components/ui/avisos");
  if (root) { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; }
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root.render(createElement("div", null, createElement(PlanilhaGrade, { projetoId: "p1", planilha: "CONTRATO", podeEditar: true, etapas: ETAPAS, valorFechado: 150000, totalEtapas: null, ...props } as any), createElement(Avisos)));
  });
  await esperar();
}

describe("a grade", () => {
  it("capítulos, itens, subtotais e total; o aviso de divergência; a etapa do item; o cabeçalho fixo com rolagem", async () => {
    await montar();
    expect(descricoes(0)).toEqual(["Duto em chapa galvanizada", "Grelha 625x625"]);
    expect(texto($('[data-subtotal="0"]'))).toBe("R$ 29.757,60");
    expect(texto($('[data-subtotal="1"]'))).toBe("R$ 115.600,00");
    expect(texto($("[data-planilha-resumo]"))).toBe("Total R$ 145.357,60 · valor fechado R$ 150.000,00");
    expect(texto($("[data-divergencia]"))).toBe("O total da planilha está R$ 4.642,40 abaixo do valor fechado.");
    expect(cel(0, 1, "etapaId")!.value).toBe("et1");
    expect([...cel(0, 1, "etapaId")!.querySelectorAll("option")].map((o) => o.textContent)).toEqual(["—", "Instalação dos aparelhos", "Infraestrutura"]);
    expect($("[data-grade]")!.className).toContain("overflow-auto");
    expect($("[data-grade] thead")!.className).toContain("sticky");
    expect(($("[data-salvar-planilha]") as HTMLButtonElement).disabled).toBe(true); // nada mudou ainda
  });

  it("digitar recalcula o item, o subtotal, o total e o aviso na hora; igual ao valor fechado, o aviso some", async () => {
    await montar();
    await digitar(cel(1, 0, "valorUnitario"), "3.006,06"); // 40 × 3.006,06 = 120.242,40 → total 150.000,00
    expect(texto($$("[data-capitulo='1'] [data-total-item]")[0])).toBe("R$ 120.242,40");
    expect(texto($('[data-subtotal="1"]'))).toBe("R$ 120.242,40");
    expect(texto($("[data-planilha-total]"))).toBe("R$ 150.000,00");
    expect($("[data-divergencia]")).toBeNull();
    await digitar(cel(1, 0, "quantidade"), "41");
    expect(texto($("[data-divergencia]"))).toBe("O total da planilha está R$ 3.006,06 acima do valor fechado.");
    expect(($("[data-salvar-planilha]") as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("o teclado e colar", () => {
  it("Enter e setas descem e sobem (passando de capítulo); Enter na última linha cria outra; Alt+seta move a linha", async () => {
    await montar();
    await tecla(cel(0, 0, "descricao"), "Enter");
    expect(document.activeElement).toBe(cel(0, 1, "descricao"));
    await tecla(cel(0, 1, "quantidade"), "ArrowDown");
    expect(document.activeElement).toBe(cel(1, 0, "quantidade"));
    await tecla(cel(1, 0, "quantidade"), "ArrowUp");
    expect(document.activeElement).toBe(cel(0, 1, "quantidade"));
    await tecla(cel(1, 0, "codigo"), "Enter");
    expect(descricoes(1)).toEqual(["Split hi-wall 12.000 BTU/h", ""]);
    expect(document.activeElement).toBe(cel(1, 1, "codigo"));
    await tecla(cel(0, 0, "descricao"), "ArrowDown", { altKey: true });
    expect(descricoes(0)).toEqual(["Grelha 625x625", "Duto em chapa galvanizada"]);
    expect(document.activeElement).toBe(cel(0, 1, "descricao"));
  });

  it("colar várias linhas de uma planilha a partir da célula: preenche e cria as linhas que faltam", async () => {
    await montar();
    await colar(cel(1, 0, "descricao"), "Split 18.000 BTU/h\tun\t6\t4.150,00\r\nSuporte para condensadora\tun\t46\t75\r\n");
    expect(descricoes(1)).toEqual(["Split 18.000 BTU/h", "Suporte para condensadora"]);
    expect([cel(1, 0, "codigo")!.value, cel(1, 0, "unidade")!.value, cel(1, 0, "quantidade")!.value, cel(1, 0, "valorUnitario")!.value]).toEqual(["2.1", "un", "6", "4.150,00"]);
    expect(texto($('[data-subtotal="1"]'))).toBe("R$ 28.350,00");
    // texto de uma célula só cola normal (o navegador cuida)
    await colar(cel(0, 0, "descricao"), "só uma célula");
    expect(descricoes(0)[0]).toBe("Duto em chapa galvanizada");
  });
});

describe("salvar", () => {
  it("o erro mora na célula, com o resumo clicável; nada vai ao servidor", async () => {
    await montar();
    await digitar(cel(0, 0, "descricao"), "");
    await digitar(cel(0, 1, "quantidade"), "doze");
    await clicar($("[data-salvar-planilha]"));
    expect(cel(0, 0, "descricao")!.getAttribute("aria-invalid")).toBe("true");
    expect(cel(0, 1, "quantidade")!.getAttribute("aria-invalid")).toBe("true");
    expect(texto($("[data-erros-planilha] p"))).toBe("2 campos para corrigir");
    expect($$("[data-erros-planilha] li").map(texto)).toEqual([
      "Dutos e difusão, linha 1 (Descrição): Informe a descrição.", "Dutos e difusão, linha 2 (Quantidade): Quantidade inválida. Confira o campo.",
    ]);
    expect(document.activeElement).toBe(cel(0, 0, "descricao"));
    await clicar($$("[data-erros-planilha] li button")[1]);
    expect(document.activeElement).toBe(cel(0, 1, "quantidade"));
    expect(pedidos.filter((p) => p.metodo === "PUT")).toEqual([]);
    // corrigir limpa o erro daquela célula
    await digitar(cel(0, 1, "quantidade"), "12");
    expect(cel(0, 1, "quantidade")!.getAttribute("aria-invalid")).toBeNull();
  });

  it("manda a base e a grade sem as linhas vazias; depois recarrega", async () => {
    respostas[`PUT ${BASE}`] = { status: 200, corpo: { versao: "v2", total: 1, mudou: true } };
    await montar();
    await tecla(cel(1, 0, "codigo"), "Enter"); // linha vazia no fim: não vai
    await escolher(cel(0, 0, "etapaId"), "et2");
    await clicar($("[data-salvar-planilha]"));
    const put = pedidos.find((p) => p.metodo === "PUT")!;
    expect(put.url).toBe(BASE);
    expect(put.corpo).toEqual({ base: "v1", capitulos: [
      { id: "c1", codigo: "1", nome: "Dutos e difusão", grupo: null, itens: [
        { id: "i1", codigo: "1.1", descricao: "Duto em chapa galvanizada", unidade: "m²", quantidade: "120", valorUnitario: "185,50", etapaId: "et2" },
        { id: "i2", codigo: "1.2", descricao: "Grelha 625x625", unidade: "un", quantidade: "24", valorUnitario: "312,40", etapaId: "et1" },
      ] },
      { id: "c2", codigo: "2", nome: "Equipamentos", grupo: null, itens: [{ id: "i3", codigo: "2.1", descricao: "Split hi-wall 12.000 BTU/h", unidade: "un", quantidade: "40", valorUnitario: "2.890,00", etapaId: null }] },
    ] });
    expect(pedidos.filter((p) => p.metodo === "GET" && p.url === BASE)).toHaveLength(2);
    expect(navegacao.refresh).toHaveBeenCalled();
  });

  it("o erro do servidor vai para a célula certa, mesmo com linha vazia no meio", async () => {
    respostas[`PUT ${BASE}`] = { status: 404, corpo: { erro: "Etapa não encontrada. Atualize a página.", campos: { "capitulos.1.itens.1.etapaId": "Etapa não encontrada. Atualize a página." } } };
    await montar();
    await tecla(cel(1, 0, "codigo"), "Enter"); // linha 2 vazia
    await tecla(cel(1, 1, "codigo"), "Enter"); // linha 3
    await digitar(cel(1, 2, "descricao"), "Suporte");
    await clicar($("[data-salvar-planilha]"));
    expect(cel(1, 2, "etapaId")!.getAttribute("aria-invalid")).toBe("true");
    expect(cel(1, 1, "etapaId")!.getAttribute("aria-invalid")).toBeNull();
    expect(texto($("[data-erros-planilha] p"))).toBe("Etapa não encontrada. Atualize a página.");
    expect(document.activeElement).toBe(cel(1, 2, "etapaId"));
  });

  it("alterada por outra pessoa: o aviso e Recarregar traz a versão atual", async () => {
    respostas[`PUT ${BASE}`] = { status: 409, corpo: { erro: "A planilha foi alterada por outra pessoa enquanto estava aberta. Recarregue para ver a versão atual." } };
    await montar();
    await digitar(cel(0, 0, "quantidade"), "130");
    await clicar($("[data-salvar-planilha]"));
    expect(texto($("[data-erros-planilha] p"))).toBe("A planilha foi alterada por outra pessoa enquanto estava aberta. Recarregue para ver a versão atual.");
    respostas[`GET ${BASE}`] = { status: 200, corpo: PLANILHA({ versao: "v9" }) };
    await clicar($("[data-recarregar-planilha]"));
    expect(cel(0, 0, "quantidade")!.value).toBe("120");
    expect($("[data-erros-planilha]")).toBeNull();
  });

  it("excluir capítulo com itens pergunta; novo capítulo põe o foco no nome", async () => {
    await montar();
    await clicar($$("[data-excluir-capitulo]")[0]);
    await clicar($("[data-confirmar-sim]"));
    expect($$("[data-capitulo]")).toHaveLength(1);
    await clicar($("[data-novo-capitulo]"));
    expect($$("[data-capitulo]")).toHaveLength(2);
    expect(document.activeElement).toBe($('[data-cap="1-nome"]'));
  });
});

describe("vazio, só leitura e celular", () => {
  it("vazia: 'Sem planilha do contrato' e, na obra simples, o total das etapas com valor", async () => {
    respostas[`GET ${BASE}`] = { status: 200, corpo: PLANILHA({ capitulos: [], total: 0 }) };
    await montar({ totalEtapas: 150000 });
    expect(texto($("[data-planilha-vazia] p"))).toBe("Sem planilha do contrato");
    expect(texto($("[data-total-etapas]"))).toBe("A obra usa as etapas com valor: R$ 150.000,00");
    expect($("[data-divergencia]")).toBeNull();
    expect($("[data-importar-planilha]")).toBeTruthy();
    await montar({ totalEtapas: null });
    expect(texto($("[data-planilha-vazia]"))).toBe("Sem planilha do contrato");
    expect($("[data-total-etapas]")).toBeNull();
  });

  it("sem Projetos › Editar: só leitura (sem salvar, importar, copiar nem mover)", async () => {
    await montar({ podeEditar: false });
    expect(cel(0, 0, "descricao")!.readOnly).toBe(true);
    expect((cel(0, 0, "etapaId") as unknown as HTMLSelectElement).disabled).toBe(true);
    expect($("[data-barra-salvar]")).toBeNull();
    expect($("[data-importar-planilha]")).toBeNull();
    expect($("[data-excluir-item]")).toBeNull();
    await clicar($("[data-menu-planilha]"));
    expect($$("[role='menuitem']").map(texto)).toEqual(["Exportar planilha"]);
    expect($("[role='menuitem']")!.getAttribute("href")).toBe(`${BASE}/exportar`);
  });

  it("celular: a leitura com subtotais e total, sem campos", async () => {
    await montar();
    const l = $("[data-planilha-leitura]")!;
    expect(l.className).toContain("md:hidden");
    expect($("[data-grade]")!.className).toContain("hidden md:block");
    expect(l.querySelectorAll("input, select")).toHaveLength(0);
    expect([...l.querySelectorAll("section h3")].map(texto)).toEqual(["1 Dutos e difusão", "2 Equipamentos"]);
    expect([...l.querySelector("li")!.querySelectorAll("p")].map(texto)).toEqual(["1.1 Duto em chapa galvanizada", "120 m² × R$ 185,50 = R$ 22.260,00"]);
    expect(texto(l.lastElementChild)).toBe("Total R$ 145.357,60");
  });
});

describe("importar e copiar", () => {
  const PREVIA = {
    colunas: { cabecalho: ["Item", "Descrição", "Und", "Quant.", "Preço unitário", "Preço total"], ligadas: { descricao: "Descrição" }, faltando: [] },
    capitulos: [{ id: null, codigo: "3", nome: "EQUIPAMENTOS", grupo: null, itens: [{ id: null, codigo: "3.1", descricao: "Cassete 36.000 BTU/h", unidade: "un", quantidade: 6, valorUnitario: 9800, etapaId: null, produtoId: null, cargoId: null, pessoas: null, dias: null, custoDiaOrigem: null }] }],
    erros: [{ linha: 12, campo: "total", mensagem: "O total (R$ 2.600,00) não confere com quantidade × unitário (R$ 2.520,00)." }],
    ignoradas: 3, total: 58800, itens: 1,
  };
  const escolherArquivo = async (nome: string) => {
    const input = $<HTMLInputElement>("[data-arquivo='planilha']")!;
    await act(async () => { Object.defineProperty(input, "files", { configurable: true, value: [new File(["x"], nome)] }); input.dispatchEvent(new Event("change", { bubbles: true })); });
    await esperar();
  };

  it("ler o arquivo, a prévia com os erros por linha; substituir põe na grade (para conferir e salvar)", async () => {
    respostas[`POST ${BASE}/importar`] = { status: 200, corpo: PREVIA };
    await montar();
    await clicar($("[data-importar-planilha]"));
    expect(($("[data-ler-arquivo]") as HTMLButtonElement).disabled).toBe(true);
    await escolherArquivo("obra-planilha-contrato.xlsx");
    await clicar($("[data-ler-arquivo]"));
    expect(pedidos.at(-1)).toMatchObject({ url: `${BASE}/importar`, metodo: "POST", corpo: { arquivo: "obra-planilha-contrato.xlsx" } });
    expect(texto($("[data-resumo-importacao]"))).toBe("1 item em 1 capítulo · total R$ 58.800,00 · 1 linha com erro (ficam de fora) · Ligar colunas");
    expect(texto($("[data-erros-importacao]"))).toBe("Linha 12: O total (R$ 2.600,00) não confere com quantidade × unitário (R$ 2.520,00).");
    await clicar($("[data-substituir]"));
    await clicar($("[data-aplicar-importacao]"));
    expect($("[data-importar-dialogo]")).toBeNull();
    expect($$("[data-capitulo]")).toHaveLength(1);
    expect(descricoes(0)).toEqual(["Cassete 36.000 BTU/h"]);
    expect(pedidos.filter((p) => p.metodo === "PUT")).toEqual([]); // só grava ao salvar
    expect(($("[data-salvar-planilha]") as HTMLButtonElement).disabled).toBe(false);
  });

  it("acrescentar (o padrão) mantém o que já existe", async () => {
    respostas[`POST ${BASE}/importar`] = { status: 200, corpo: PREVIA };
    await montar();
    await clicar($("[data-importar-planilha]"));
    await escolherArquivo("x.csv");
    await clicar($("[data-ler-arquivo]"));
    await clicar($("[data-aplicar-importacao]"));
    expect($$("[data-capitulo]")).toHaveLength(3);
  });

  it("sem a coluna de descrição, abre o ligar colunas e lê de novo com a ligação escolhida; arquivo inválido mostra o erro no campo", async () => {
    respostas[`POST ${BASE}/importar`] = [
      { status: 200, corpo: { ...PREVIA, colunas: { cabecalho: ["Cod", "Serviço", "Qtd"], ligadas: { capitulo: null, codigo: "Cod", descricao: null, unidade: null, quantidade: "Qtd", valorUnitario: null, total: null }, faltando: ["Descrição"] }, capitulos: [], itens: 0, erros: [] } },
      { status: 200, corpo: PREVIA },
    ];
    await montar();
    await clicar($("[data-importar-planilha]"));
    await escolherArquivo("x.csv");
    await clicar($("[data-ler-arquivo]"));
    expect($("[data-ligar-colunas]")).toBeTruthy();
    await escolher($('[data-ligacao="descricao"]'), "Serviço");
    await clicar($('[data-acao="aplicar-ligacao"]'));
    expect(JSON.parse(pedidos.at(-1)!.corpo.ligadas)).toMatchObject({ descricao: "Serviço", codigo: "Cod", quantidade: "Qtd" });
    expect($("[data-previa-importacao]")).toBeTruthy();
    respostas[`POST ${BASE}/importar`] = { status: 400, corpo: { erro: "Arquivo Excel inválido ou corrompido. Envie outro.", campos: { arquivo: "Arquivo Excel inválido ou corrompido. Envie outro." } } };
    await escolherArquivo("velho.xls");
    await clicar($("[data-ler-arquivo]"));
    expect(texto($("[data-importar-dialogo]"))).toContain("Arquivo Excel inválido ou corrompido. Envie outro.");
  });

  it("copiar de outra obra: escolhe, confirma a substituição e recarrega", async () => {
    respostas[`GET ${BASE}?origens=1`] = { status: 200, corpo: { obras: [{ id: "p2", numero: "OBR-2", titulo: "Galpão Norte (fictício)", itens: 12 }] } };
    respostas[`POST ${BASE}/copiar`] = { status: 200, corpo: { itens: 12 } };
    await montar();
    await clicar($("[data-menu-planilha]"));
    await clicar($$("[role='menuitem']").find((e) => texto(e) === "Copiar de outra obra"));
    expect([...$("[data-origem-planilha]")!.querySelectorAll("option")].map((o) => o.textContent)).toEqual(["Escolha a obra", "OBR-2 Galpão Norte (fictício) (12 itens)"]);
    await clicar($("[data-confirmar-copiar]"));
    expect(texto($("[data-copiar-planilha]"))).toContain("Escolha a obra.");
    await escolher($("[data-origem-planilha]"), "p2");
    await clicar($("[data-confirmar-copiar]"));
    await clicar($("[data-confirmar-sim]"));
    expect(pedidos.find((p) => p.metodo === "POST" && p.url === `${BASE}/copiar`)?.corpo).toEqual({ origemId: "p2" });
    expect($("[data-copiar-planilha]")).toBeNull();
    expect(pedidos.filter((p) => p.metodo === "GET" && p.url === BASE)).toHaveLength(2);
  });
});
