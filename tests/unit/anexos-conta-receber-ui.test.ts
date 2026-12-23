// @vitest-environment happy-dom
/**
 * Anexos da receita na tela (Contas a receber, PR 5; docs/contas-receber/proposta.md, 1.2), num DOM de verdade:
 *  - Nova receita: Observações vira duas abas, "Observações" e "Anexo"; a despesa também (P5 do contas a pagar), e os
 *    arquivos dela vão para /api/contas-pagar/[id]/anexos;
 *  - escolher (ou arrastar) PDF e imagem, mais de um: a lista com nome, tamanho e [x]; tipo e tamanho fora da regra
 *    ficam no campo, com o nome do arquivo, e não entram (nada de toast);
 *  - os arquivos sobem DEPOIS que a conta é criada, um por pedido, na conta que o POST devolveu (no parcelado, o
 *    lançamento); um arquivo que falha não desfaz a conta e o aviso diz qual não foi;
 *  - Salvar e clonar reabre tudo preenchido, menos os anexos;
 *  - Editar: as abas com os anexos da conta; adicionar sobe na hora, [x] pergunta e apaga;
 *  - painel do detalhe (PR A; era a gaveta): o bloco "Anexos" com nome, tamanho e o link de baixar; na parcela, os do
 *    lançamento marcados; sem anexo, o bloco fica (como no Conta Azul) com "Nenhum anexo." e o "Inserir anexos".
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: vi.fn(), back: () => {} }),
  usePathname: () => "/financeiro/contas-receber", useSearchParams: () => new URLSearchParams(),
}));
const avisos = vi.hoisted(() => ({ toast: vi.fn(), confirmar: vi.fn(async (_o: unknown) => true) }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: avisos.toast, confirmar: avisos.confirmar }));

let root: Root;
let caixa: HTMLDivElement;
type Chamada = { url: string; metodo: string; corpo: any; arquivos: string[] };
const chamadas: Chamada[] = [];
const CATEGORIAS = [
  { id: "serv", nome: "Serviços avulsos", cor: "#0E7490", ativo: true, tipo: "RECEITA" },
  { id: "pecas", nome: "Peças", cor: "#B45309", ativo: true, tipo: "DESPESA" },
];
let respostas: Record<string, (c: Chamada) => { status: number; corpo: unknown }> = {};
const PADRAO: typeof respostas = {
  "GET /api/cadastros/contas-bancarias": () => ({ status: 200, corpo: [{ id: "cb1", nome: "Conta principal", ativo: true }] }),
  "GET /api/cadastros/centros-custo": () => ({ status: 200, corpo: [] }),
  "GET /api/cadastros/categorias-financeiras": () => ({ status: 200, corpo: CATEGORIAS }),
  "GET /api/escolha-cadastro?papel=cliente": () => ({ status: 200, corpo: [{ valor: "c1", nome: "Hospital Santa Luzia", tipo: "Cliente", falta: false }] }),
  "GET /api/clientes": () => ({ status: 200, corpo: [{ id: "c1", nome: "Hospital Santa Luzia" }] }),
  "POST /api/contas-receber": () => ({ status: 201, corpo: { id: "cr9", numero: "CR-2026-0099" } }),
  "POST /api/contas-pagar": () => ({ status: 201, corpo: { id: "cp1" } }),
  "POST /api/contas-pagar/cp1/anexos": (c) => ({ status: 201, corpo: c.arquivos.map((n) => ({ id: `a-${n}`, nome: n, tipo: "application/pdf", tamanho: 1000, criadoEm: "2026-12-10T15:00:00.000Z", contaId: "cp1" })) }),
  // Cada arquivo num pedido: devolve o anexo gravado
  "POST /api/contas-receber/cr9/anexos": (c) => ({ status: 201, corpo: c.arquivos.map((n, i) => ({ id: `a-${n}`, nome: n, tipo: "application/pdf", tamanho: 1000 + i, criadoEm: "2026-12-10T15:00:00.000Z", contaId: "cr9" })) }),
};

beforeAll(async () => {
  await import("@/components/ui/avisos");
  for (const m of [
    () => import("@/components/providers/permissoes-provider"),
    () => import("@/components/financeiro/lancamento/form-lancamento"),
    () => import("@/components/financeiro/conta-receber-acoes"),
    () => import("@/components/financeiro/detalhe/detalhe-conta-receber"),
  ]) await m();
}, 120_000);
beforeEach(() => {
  chamadas.length = 0;
  respostas = { ...PADRAO };
  nav.push.mockClear(); avisos.toast.mockClear(); avisos.confirmar.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    const form = init.body instanceof FormData ? init.body : null;
    const c: Chamada = {
      url, metodo, corpo: form ? null : init.body ? JSON.parse(String(init.body)) : null,
      arquivos: form ? form.getAll("arquivo").map((f) => (f as File).name) : [],
    };
    chamadas.push(c);
    const chave = Object.keys(respostas).filter((k) => { const [m, u] = k.split(" "); return m === metodo && url.startsWith(u); }).sort((a, b) => b.length - a.length)[0];
    const r = chave ? respostas[chave](c) : { status: 200, corpo: [] };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-10T15:00:00.000Z"));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); vi.useRealTimers(); document.body.innerHTML = ""; window.history.replaceState(null, "", "/"); });

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
async function montar(el: React.ReactElement) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: el })); });
  await esperar();
}
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null, v: string) {
  expect(el).not.toBeNull();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
// Com a assinatura de verdade: a tela confere o conteúdo antes de enviar
const ASSINATURA: Record<string, number[]> = { "application/pdf": [0x25, 0x50, 0x44, 0x46, 0x2d], "image/png": [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], "image/jpeg": [0xff, 0xd8, 0xff, 0xe0] };
const arquivo = (nome: string, tipo: string, tamanho = 2048) => {
  const bytes = new Uint8Array(tamanho);
  bytes.set(ASSINATURA[tipo] ?? []);
  return new File([bytes], nome, { type: tipo });
};
async function escolher(arquivos: File[], escopo = "") {
  const input = $<HTMLInputElement>(`${escopo} [data-input-anexos]`)!;
  expect(input).not.toBeNull();
  await act(async () => {
    Object.defineProperty(input, "files", { value: arquivos, configurable: true });
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await esperar();
}
const nomesNaLista = (escopo = "") => $$(`${escopo} [data-lista-anexos] [data-anexo]`).map((li) => txt(li.querySelector("span.truncate, a.truncate")));
const enviosDeAnexo = () => chamadas.filter((c) => c.metodo === "POST" && c.url.includes("/anexos"));

async function novaReceita(tipo: "receita" | "despesa" = "receita") {
  const { FormLancamento } = await import("@/components/financeiro/lancamento/form-lancamento");
  await montar(createElement(FormLancamento, { tipo, contaPadraoId: "cb1" }));
}
async function preencherReceita() {
  await act(async () => { $<HTMLInputElement>('input[aria-label="Pesquisar cliente"]')!.focus(); });
  await esperar();
  await clicar($$("[role=option]").find((o) => txt(o).includes("Hospital Santa Luzia")) ?? null);
  await digitar($('[data-campo-nome="descricao"] input'), "Manutenção preventiva");
  await digitar($("[data-input-dinheiro]"), "1850");
  await clicar($('[data-campo-nome="categoriaId"] [data-busca-select]'));
  await clicar($('[data-opcao="serv"]'));
}

describe("Nova receita: as abas Observações e Anexo", () => {
  it("duas abas; Observações abre primeiro; Anexo mostra o escolher/arrastar; na despesa também", async () => {
    await novaReceita();
    expect($$("[data-abas-observacoes] [data-aba]").map(txt)).toEqual(["Observações", "Anexo"]);
    expect($('[data-aba="observacoes"]')!.getAttribute("aria-current")).toBe("page");
    expect($('[data-aba-painel="anexo"]')!.className).toContain("hidden");
    await clicar($('[data-aba="anexo"]'));
    expect($('[data-aba-painel="anexo"]')!.className).not.toContain("hidden");
    expect($('[data-aba-painel="observacoes"]')!.className).toContain("hidden");
    expect(txt($("[data-escolher-anexos]"))).toContain("PDF ou imagem, até 4 MB cada");
    expect($<HTMLInputElement>("[data-input-anexos]")!.multiple).toBe(true);
    expect($<HTMLInputElement>("[data-input-anexos]")!.accept).toContain(".pdf");

    act(() => root.unmount()); caixa.remove();
    await novaReceita("despesa");
    expect($("[data-abas-observacoes]")).not.toBeNull();
    expect($("[data-input-anexos]")).not.toBeNull();
  });

  it("despesa (P5 do pagar): salvar cria a conta e envia cada arquivo para /api/contas-pagar/[id]/anexos", async () => {
    await novaReceita("despesa");
    await digitar($('[data-campo-nome="descricao"] input'), "Peças do chiller");
    await digitar($("[data-input-dinheiro]"), "900");
    await clicar($('[data-campo-nome="categoriaId"] [data-busca-select]'));
    await clicar($('[data-opcao="pecas"]'));
    await clicar($('[data-aba="anexo"]'));
    await escolher([arquivo("nota-8871.pdf", "application/pdf")]);
    await clicar($("[data-salvar]"));
    expect(chamadas.filter((c) => c.metodo === "POST").map((c) => c.url)).toEqual(["/api/contas-pagar", "/api/contas-pagar/cp1/anexos"]);
    expect(enviosDeAnexo()[0].arquivos).toEqual(["nota-8871.pdf"]);
    expect(avisos.toast).toHaveBeenCalledWith(expect.not.stringContaining("não foi anexado"));
  });

  it("escolher e arrastar: a lista com nome, tamanho e [x]; tipo e tamanho fora da regra ficam no campo e não entram", async () => {
    await novaReceita();
    await clicar($('[data-aba="anexo"]'));
    await escolher([arquivo("pedido-4471.pdf", "application/pdf", 12 * 1024), arquivo("foto.jpg", "image/jpeg", 3 * 1024 * 1024)]);
    expect(nomesNaLista()).toEqual(["pedido-4471.pdf", "foto.jpg"]);
    expect($$("[data-tamanho-anexo]").map(txt)).toEqual(["12 KB", "3.0 MB"]);
    expect(txt($('[data-aba="anexo"]'))).toContain("2");

    // Arrastar para a área também entra
    const drop = new Event("drop", { bubbles: true, cancelable: true });
    Object.defineProperty(drop, "dataTransfer", { value: { files: [arquivo("nota.png", "image/png")] } });
    await act(async () => { $("[data-escolher-anexos]")!.dispatchEvent(drop); });
    await esperar();
    expect(nomesNaLista()).toEqual(["pedido-4471.pdf", "foto.jpg", "nota.png"]);

    await escolher([arquivo("planilha.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"), arquivo("scan.pdf", "application/pdf", 5 * 1024 * 1024 + 1)]);
    const campo = $('[data-campo-nome="anexos"]')!;
    expect(campo.hasAttribute("data-campo-com-erro")).toBe(true);
    expect(txt(campo)).toContain("“planilha.xlsx”: Tipo de arquivo não permitido. Envie PDF ou imagem (JPG, PNG, WEBP).");
    expect(nomesNaLista()).toHaveLength(3);
    expect(avisos.toast).not.toHaveBeenCalled();
    await escolher([arquivo("scan.pdf", "application/pdf", 5 * 1024 * 1024 + 1)]);
    expect(txt($('[data-campo-nome="anexos"]'))).toContain("“scan.pdf”: Arquivo de 5,0 MB: o limite é 4 MB. Reduza o arquivo e envie de novo.");

    await clicar($('[data-remover-anexo="1"]'));
    expect(nomesNaLista()).toEqual(["pedido-4471.pdf", "nota.png"]);
    // Celular: a linha é flexível (o nome encolhe e corta), sem colunas fixas
    expect($$("[data-lista-anexos] [data-anexo]").every((li) => li.className.includes("flex") && !li.className.includes("grid-cols"))).toBe(true);
  });

  it("salvar: cria a conta e DEPOIS envia cada arquivo, um por pedido, na conta que voltou", async () => {
    await novaReceita();
    await preencherReceita();
    await clicar($('[data-aba="anexo"]'));
    await escolher([arquivo("pedido-4471.pdf", "application/pdf"), arquivo("foto.png", "image/png")]);
    await clicar($("[data-salvar]"));
    const posts = chamadas.filter((c) => c.metodo === "POST");
    expect(posts.map((c) => [c.url, c.arquivos])).toEqual([
      ["/api/contas-receber", []],
      ["/api/contas-receber/cr9/anexos", ["pedido-4471.pdf"]],
      ["/api/contas-receber/cr9/anexos", ["foto.png"]],
    ]);
    // O corpo da conta não leva os arquivos
    expect(posts[0].corpo).not.toHaveProperty("anexos");
    expect(avisos.toast).toHaveBeenCalledWith("Receita criada.");
    expect(nav.push).toHaveBeenCalledWith("/financeiro/contas-receber");
  });

  it("um arquivo falha: a conta fica criada e o aviso diz qual arquivo não foi", async () => {
    respostas["POST /api/contas-receber/cr9/anexos"] = (c) => c.arquivos[0] === "foto.png"
      ? { status: 400, corpo: { erro: "“foto.png”: Tipo de arquivo não permitido. Envie PDF ou imagem (JPG, PNG, WEBP).", campos: { anexos: "“foto.png”: Tipo de arquivo não permitido. Envie PDF ou imagem (JPG, PNG, WEBP)." } } }
      : PADRAO["POST /api/contas-receber/cr9/anexos"](c);
    await novaReceita();
    await preencherReceita();
    await clicar($('[data-aba="anexo"]'));
    await escolher([arquivo("pedido-4471.pdf", "application/pdf"), arquivo("foto.png", "image/png")]);
    await clicar($("[data-salvar]"));
    expect(enviosDeAnexo()).toHaveLength(2);
    expect(avisos.toast).toHaveBeenCalledTimes(1);
    expect(avisos.toast).toHaveBeenCalledWith(
      "Receita criada. O arquivo “foto.png” não foi anexado (Tipo de arquivo não permitido. Envie PDF ou imagem (JPG, PNG, WEBP)). Anexe de novo em Editar.", "erro",
    );
    // A conta existe: a tela segue para a lista, como no salvar sem anexo
    expect(nav.push).toHaveBeenCalledWith("/financeiro/contas-receber");
  });

  it("parcelado: os arquivos vão para o lançamento que o POST devolve", async () => {
    respostas["POST /api/contas-receber"] = () => ({ status: 201, corpo: { id: "lanc1", parcelas: [{ id: "p1", numero: "CR-1" }, { id: "p2", numero: "CR-2" }] } });
    respostas["POST /api/contas-receber/lanc1/anexos"] = (c) => ({ status: 201, corpo: c.arquivos.map((n) => ({ id: `a-${n}`, nome: n, tipo: "application/pdf", tamanho: 1, criadoEm: "", contaId: "lanc1" })) });
    await novaReceita();
    await preencherReceita();
    await act(async () => {
      const s = $<HTMLSelectElement>("[data-parcelamento]")!;
      s.value = "2";
      s.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await esperar();
    await clicar($('[data-aba="anexo"]'));
    await escolher([arquivo("contrato.pdf", "application/pdf")]);
    await clicar($("[data-salvar]"));
    expect(enviosDeAnexo().map((c) => [c.url, c.arquivos])).toEqual([["/api/contas-receber/lanc1/anexos", ["contrato.pdf"]]]);
    expect(avisos.toast).toHaveBeenCalledWith("2 parcelas criadas.");
  });

  it("repetir lançamento: os arquivos vão para a 1ª ocorrência (o POST devolve as contas, sem id próprio)", async () => {
    respostas["POST /api/contas-receber"] = () => ({ status: 201, corpo: { recorrenciaId: "rec1", ocorrencias: 3, contas: [{ id: "o1", numero: "CR-1", recorrenciaNumero: 1 }, { id: "o2", numero: "CR-2", recorrenciaNumero: 2 }] } });
    respostas["POST /api/contas-receber/o1/anexos"] = (c) => ({ status: 201, corpo: c.arquivos.map((n) => ({ id: `a-${n}`, nome: n, tipo: "application/pdf", tamanho: 1, criadoEm: "", contaId: "o1" })) });
    await novaReceita();
    await preencherReceita();
    await clicar($('[data-chave-repetir] [role="switch"]'));
    await clicar($('[data-aba="anexo"]'));
    await escolher([arquivo("contrato.pdf", "application/pdf")]);
    await clicar($("[data-salvar]"));
    expect(enviosDeAnexo().map((c) => [c.url, c.arquivos])).toEqual([["/api/contas-receber/o1/anexos", ["contrato.pdf"]]]);
    expect(avisos.toast).toHaveBeenCalledWith("12 receitas criadas.");
  });

  it("Salvar e clonar: reabre com tudo preenchido, menos os anexos", async () => {
    await novaReceita();
    await preencherReceita();
    await clicar($('[data-aba="anexo"]'));
    await escolher([arquivo("pedido-4471.pdf", "application/pdf")]);
    await clicar($("[data-salvar-mais]"));
    await clicar($('[data-menu-acoes] [data-item="salvar-clonar"]'));
    expect(enviosDeAnexo()).toHaveLength(1);
    expect(nav.push).not.toHaveBeenCalled();
    expect($<HTMLInputElement>('[data-campo-nome="descricao"] input')!.value).toBe("Manutenção preventiva");
    expect(nomesNaLista()).toEqual([]);
    // Salvar de novo cria outra conta sem anexo nenhum
    chamadas.length = 0;
    await clicar($("[data-salvar]"));
    expect(chamadas.filter((c) => c.metodo === "POST").map((c) => c.url)).toEqual(["/api/contas-receber"]);
  });
});

describe("Editar: os anexos da conta", () => {
  const conta = {
    id: "cr1", numero: "CR-2026-0042", descricao: "Manutenção preventiva", valor: 1000, dataVencimento: "2026-12-20T00:00:00.000Z",
    status: "A_RECEBER", banco: null, clienteId: "c1", clienteNome: "Hospital Santa Luzia", whatsapp: null, email: null,
    interAtivo: true, boletoStatus: null, boletoEmitidoEm: null, boletoVencimento: null, boletoLinhaDigitavel: null, boletoCodigoBarras: null,
    categoriaId: "serv", categoria: "Serviços avulsos", formaPagamento: null, observacao: "Ligar antes", centroCustoId: null, contaBancariaId: null, notas: [], valorRecebido: 0,
  };
  const ANEXO = { id: "a1", nome: "pedido-4471.pdf", tipo: "application/pdf", tamanho: 12 * 1024, criadoEm: "2026-12-01T12:00:00.000Z", contaId: "cr1" };

  it("as abas com os anexos da conta; adicionar sobe na hora; [x] pergunta e apaga; erro do arquivo fica no campo", async () => {
    respostas["GET /api/contas-receber/cr1/anexos"] = () => ({ status: 200, corpo: [ANEXO] });
    respostas["POST /api/contas-receber/cr1/anexos"] = (c) => c.arquivos[0] === "ruim.pdf"
      ? { status: 400, corpo: { erro: "“ruim.pdf”: Tipo de arquivo não permitido. Envie PDF ou imagem (JPG, PNG, WEBP).", campos: { anexos: "“ruim.pdf”: Tipo de arquivo não permitido. Envie PDF ou imagem (JPG, PNG, WEBP)." } } }
      : { status: 201, corpo: [{ ...ANEXO, id: "a2", nome: c.arquivos[0], tipo: "image/png", tamanho: 2048 }] };
    respostas["DELETE /api/contas-receber/cr1/anexos/a1"] = () => ({ status: 200, corpo: { ok: true } });
    const { ContaReceberAcoes } = await import("@/components/financeiro/conta-receber-acoes");
    await montar(createElement(ContaReceberAcoes, { conta: conta as any, categorias: CATEGORIAS, onDetalhes: vi.fn() }));
    await clicar($("[data-acao=menu]"));
    await clicar($('[data-menu-acoes] [data-item="editar"]'));
    const m = "[data-editar-conta]";
    // A aba Anexo conta os arquivos da conta, como na Nova receita
    expect($$(`${m} [data-aba]`).map(txt)).toEqual(["Observações", "Anexo1"]);
    expect($<HTMLTextAreaElement>(`${m} textarea`)!.value).toBe("Ligar antes");
    await clicar($(`${m} [data-aba="anexo"]`));
    expect(nomesNaLista(m)).toEqual(["pedido-4471.pdf"]);
    expect($(`${m} [data-baixar-anexo]`)!.getAttribute("href")).toBe("/api/contas-receber/cr1/anexos/a1");

    await escolher([arquivo("foto.png", "image/png")], m);
    expect(enviosDeAnexo().map((c) => [c.url, c.arquivos])).toEqual([["/api/contas-receber/cr1/anexos", ["foto.png"]]]);
    expect(nomesNaLista(m)).toEqual(["pedido-4471.pdf", "foto.png"]);
    expect(txt($(`${m} [data-aba="anexo"]`))).toBe("Anexo2");

    await escolher([arquivo("ruim.pdf", "application/pdf")], m);
    expect(txt($(`${m} [data-anexos-conta]`))).toContain("“ruim.pdf”: Tipo de arquivo não permitido");
    expect(nomesNaLista(m)).toEqual(["pedido-4471.pdf", "foto.png"]);

    await clicar($(`${m} [data-remover-anexo="a1"]`));
    expect(avisos.confirmar).toHaveBeenCalledWith(expect.objectContaining({ mensagem: "“pedido-4471.pdf” sai desta conta e pode ser recuperado por 30 dias.", perigo: true }));
    expect(chamadas.filter((c) => c.metodo === "DELETE").map((c) => c.url)).toEqual(["/api/contas-receber/cr1/anexos/a1"]);
    expect(nomesNaLista(m)).toEqual(["foto.png"]);
    expect(txt($(`${m} [data-aba="anexo"]`))).toBe("Anexo1");
    // Os anexos não passam pelo Salvar da conta
    await clicar($("[data-salvar-conta]"));
    const put = chamadas.find((c) => c.metodo === "PUT")!;
    expect(put.corpo).not.toHaveProperty("anexos");
  });

  it("[x] cancelado na pergunta: nada é apagado", async () => {
    respostas["GET /api/contas-receber/cr1/anexos"] = () => ({ status: 200, corpo: [ANEXO] });
    avisos.confirmar.mockResolvedValueOnce(false);
    const { ContaReceberAcoes } = await import("@/components/financeiro/conta-receber-acoes");
    await montar(createElement(ContaReceberAcoes, { conta: conta as any, categorias: CATEGORIAS, onDetalhes: vi.fn() }));
    await clicar($("[data-acao=menu]"));
    await clicar($('[data-menu-acoes] [data-item="editar"]'));
    await clicar($('[data-editar-conta] [data-aba="anexo"]'));
    await clicar($('[data-remover-anexo="a1"]'));
    expect(chamadas.filter((c) => c.metodo === "DELETE")).toHaveLength(0);
    expect(nomesNaLista("[data-editar-conta]")).toEqual(["pedido-4471.pdf"]);
  });
});

describe("painel do detalhe: o bloco Anexos", () => {
  const DETALHE = {
    id: "p1", numero: "CR-2026-0100", descricao: "Contrato anual", valor: 100, status: "A_RECEBER",
    dataVencimento: "2027-06-10T00:00:00.000Z", dataRecebimento: null, criadoEm: "2026-12-10T12:00:00.000Z",
    formaPagamento: null, banco: null, observacao: null, canceladaEm: null, motivoCancelamento: null,
    categoria: null, categoriaFinanceira: null, centroCusto: null, contaBancaria: null,
    cliente: { id: "c1", nome: "Hospital Santa Luzia", cpfCnpj: null }, origem: "MANUAL",
    medicao: null, orcamento: null, contrato: null, ordens: [], itens: [], boleto: null, notas: [], eventos: [],
    parcelaNumero: 1, parcelaTotal: 3, lancamentoId: "lanc1", lancamento: { id: "lanc1", numero: "CR-2026-0099", valor: 300 }, parcelas: [],
    anexos: [
      { id: "a2", nome: "comprovante.png", tipo: "image/png", tamanho: 2048, criadoEm: "2026-12-10T12:00:00.000Z", contaId: "p1" },
      { id: "a1", nome: "contrato-assinado.pdf", tipo: "application/pdf", tamanho: 3 * 1024 * 1024, criadoEm: "2026-12-10T12:00:00.000Z", contaId: "lanc1", doLancamento: true },
    ],
  };

  it("nome, tamanho e o link de baixar; os do lançamento marcados; sem anexo, 'Nenhum anexo.' e o Inserir anexos", async () => {
    respostas["GET /api/contas-receber/p1"] = () => ({ status: 200, corpo: DETALHE });
    const { DetalheContaReceber } = await import("@/components/financeiro/detalhe/detalhe-conta-receber");
    await montar(createElement(DetalheContaReceber, { id: "p1", onFechar: vi.fn(), onAbrirConta: vi.fn() }));
    const secao = $("[data-detalhe-anexos]")!;
    expect(secao).not.toBeNull();
    expect(txt(secao.closest("section")!.querySelector("h3"))).toBe("Anexos");
    const linhas = $$("[data-detalhe-anexos] [data-anexo]");
    expect(linhas.map((l) => txt(l.querySelector("[data-baixar-anexo]")))).toEqual(["comprovante.png", "contrato-assinado.pdf"]);
    expect(linhas.map((l) => l.querySelector("[data-baixar-anexo]")!.getAttribute("href"))).toEqual([
      "/api/contas-receber/p1/anexos/a2", "/api/contas-receber/lanc1/anexos/a1",
    ]);
    expect(linhas.map((l) => txt(l.querySelector("[data-tamanho-anexo]")))).toEqual(["2 KB", "3.0 MB · do lançamento"]);
    expect(linhas.map((l) => l.hasAttribute("data-do-lancamento"))).toEqual([false, true]);
    expect($("[data-detalhe-anexos] [data-remover-anexo]")).toBeNull();

    act(() => root.unmount()); caixa.remove();
    respostas["GET /api/contas-receber/p1"] = () => ({ status: 200, corpo: { ...DETALHE, anexos: [] } });
    await montar(createElement(DetalheContaReceber, { id: "p1", onFechar: vi.fn(), onAbrirConta: vi.fn() }));
    expect($("[data-detalhes-conta=p1]")).not.toBeNull();
    expect($("[data-detalhe-anexos]")).toBeNull();
    expect(txt($("[data-secao=anexos] [data-sem-anexos]"))).toBe("Nenhum anexo.");
    // "Inserir anexos": abre o bloco no modo de enviar (o mesmo componente do Editar), com o Concluir
    await clicar($("[data-secao=anexos] [data-inserir-anexos]"));
    expect($("[data-secao=anexos] [data-gerir-anexos]")).not.toBeNull();
    expect($("[data-secao=anexos] [data-alternar-secao]")!.getAttribute("aria-expanded")).toBe("true");
  });
});
