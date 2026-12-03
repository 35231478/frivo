// @vitest-environment happy-dom
/**
 * ANOTAÇÕES 02/12 (5) — a imagem anexada, num DOM de verdade:
 *  - no BALÃO: colar uma imagem (Ctrl+V) vira anexo com miniatura; colar TEXTO continua texto (e o colar do Excel,
 *    que leva texto + figura, também); o botão "Anexar imagem" abre o seletor; até 4; tirar do rascunho;
 *  - salvar manda a anotação e DEPOIS cada imagem para a rota dela, em multipart, já reduzida (JPEG);
 *  - a miniatura amplia no visualizador de fotos do sistema, numa camada acima da ferramenta, e o Esc fecha só ela;
 *  - no PIN: miniaturas pela rota própria, tirar (com confirmação) e colar no cartão anexa direto;
 *  - na LISTA: miniatura, ampliar e anexar;
 *  - e o que não se mexe: o chunk da ferramenta segue só para o dono (nada de fora importa estas peças).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import fs from "node:fs";
import path from "node:path";
import { IMAGENS_MAX, MSG_IMAGENS_LIMITE } from "@/lib/anotacoes/regras";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const roteador = { push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() };
vi.mock("next/navigation", () => ({
  useRouter: () => roteador,
  usePathname: () => "/ordens/cmwbwrppt00037dmturdlfhp7",
  useSearchParams: () => new URLSearchParams(),
}));
const avisos = vi.hoisted(() => ({ toast: vi.fn(), confirmar: vi.fn(async () => true) }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), ...avisos }));
vi.mock("@/lib/anotacoes/print-cliente", () => ({ capturarPrintDaViewport: vi.fn(async () => null) }));
// o happy-dom não tem canvas: a redução devolve um JPEG pronto (a de verdade é o reduzirImagem de sempre)
const reduzir = vi.hoisted(() => vi.fn(async (_f: Blob, lado: number) => ({
  imagem: { dataUrl: "data:image/jpeg;base64,/9j/4AAQ", largura: Math.min(lado, 1280), altura: 720, bytes: 6 },
  qualidade: { escura: false, borrada: false, nitidez: 100, brilho: 100 },
})));
vi.mock("@/lib/imagem-cliente", async (original) => ({ ...(await original<object>()), reduzirImagem: reduzir }));

let raiz: Root;
let caixa: HTMLDivElement;
const chamadas: { url: string; init?: RequestInit }[] = [];
let anotacoesDaTela: unknown[] = [];

beforeEach(() => {
  chamadas.length = 0;
  anotacoesDaTela = [];
  avisos.toast.mockClear();
  avisos.confirmar.mockClear();
  roteador.refresh.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    chamadas.push({ url: String(url), init });
    const metodo = init?.method ?? "GET";
    let corpo: unknown = { ok: true };
    if (metodo === "GET" && String(url).startsWith("/api/anotacoes?")) corpo = { anotacoes: anotacoesDaTela };
    else if (metodo === "POST" && url === "/api/anotacoes") corpo = { id: "nova1" };
    else if (metodo === "POST" && /\/imagens$/.test(String(url))) corpo = { imagem: { id: `img${chamadas.length}`, nome: "x.jpg", largura: 1, altura: 1 } };
    return new Response(JSON.stringify(corpo), { status: metodo === "POST" ? 201 : 200, headers: { "Content-Type": "application/json" } });
  }));
  (document as any).elementsFromPoint = () => [];
});
afterEach(() => { act(() => raiz?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)];

async function montar(el: ReactElement) {
  caixa = document.createElement("div"); document.body.appendChild(caixa); raiz = createRoot(caixa);
  await act(async () => { raiz.render(el); });
  await esperar();
}

async function digitar(el: Element | null, v: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(el, v);
    el!.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await esperar();
}

const imagem = (nome = "image.png", tipo = "image/png") => new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], nome, { type: tipo });

/** Um colar como o navegador entrega: `text/plain` (se houver) e os arquivos da área de transferência. */
function colar(alvo: Element, o: { texto?: string; arquivos?: File[] }) {
  const arquivos = o.arquivos ?? [];
  const dados = {
    getData: (t: string) => (t === "text/plain" ? o.texto ?? "" : ""),
    items: [
      ...(o.texto ? [{ kind: "string", type: "text/plain", getAsFile: () => null }] : []),
      ...arquivos.map((f) => ({ kind: "file", type: f.type, getAsFile: () => f })),
    ],
    files: arquivos,
  };
  const ev = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(ev, "clipboardData", { value: dados });
  let cancelado = false;
  act(() => { alvo.dispatchEvent(ev); cancelado = ev.defaultPrevented; });
  return () => cancelado;
}

async function escolherArquivos(entrada: HTMLInputElement, arquivos: File[]) {
  Object.defineProperty(entrada, "files", { value: arquivos, configurable: true });
  await act(async () => { entrada.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
}

async function abrirBalao() {
  const fundo = document.createElement("section");
  fundo.setAttribute("data-secao", "materiais");
  fundo.innerHTML = '<button type="button">Separar</button>';
  document.body.appendChild(fundo);
  (document as any).elementsFromPoint = () => [fundo.querySelector("button")];
  const { AnotacoesFerramenta } = await import("@/components/anotacoes/ferramenta");
  await montar(createElement(AnotacoesFerramenta));
  await act(async () => { $<HTMLButtonElement>("[data-anotacoes-botao]")!.click(); });
  await esperar();
  await act(async () => { $<HTMLElement>("[data-anotacoes-veu]")!.click(); });
  await esperar();
  expect($("[data-anotacoes-balao]")).toBeTruthy();
}

/* ═════════ o balão ═════════ */

describe("No balão: Ctrl+V com imagem anexa, texto continua texto", () => {
  it("colar uma IMAGEM no campo vira anexo com miniatura (reduzida para JPEG antes)", async () => {
    await abrirBalao();
    const cancelado = colar($("[data-anotacoes-texto]")!, { arquivos: [imagem()] });
    await esperar();
    expect(cancelado()).toBe(true); // a imagem não vai parar dentro do texto
    expect($$("[data-anotacao-miniatura]")).toHaveLength(1);
    expect($("[data-anotacao-miniatura] img")!.getAttribute("src")).toBe("data:image/jpeg;base64,/9j/4AAQ");
    expect(reduzir).toHaveBeenCalledWith(expect.any(File), 1920, 0.85);
  });

  it("colar TEXTO não cria anexo e segue o colar normal", async () => {
    await abrirBalao();
    const cancelado = colar($("[data-anotacoes-texto]")!, { texto: "texto copiado" });
    await esperar();
    expect(cancelado()).toBe(false);
    expect($$("[data-anotacao-miniatura]")).toHaveLength(0);
  });

  it("colar do Excel/Word (texto + figura junto): o texto vence, nada vira imagem", async () => {
    await abrirBalao();
    const cancelado = colar($("[data-anotacoes-texto]")!, { texto: "A1\tB1", arquivos: [imagem()] });
    await esperar();
    expect(cancelado()).toBe(false);
    expect($$("[data-anotacao-miniatura]")).toHaveLength(0);
  });

  it(`o botão "Anexar imagem" abre o seletor; até ${IMAGENS_MAX}, e o que passa avisa`, async () => {
    await abrirBalao();
    const entrada = $<HTMLInputElement>("[data-anotacoes-balao] [data-anotacoes-arquivo]")!;
    let abriu = false;
    entrada.click = () => { abriu = true; };
    await act(async () => { $<HTMLButtonElement>("[data-anotacoes-balao] [data-anotacoes-anexar]")!.click(); });
    expect(abriu).toBe(true);
    await escolherArquivos(entrada, [1, 2, 3, 4, 5].map((i) => imagem(`tela${i}.png`)));
    expect($$("[data-anotacao-miniatura]")).toHaveLength(IMAGENS_MAX);
    expect(avisos.toast).toHaveBeenCalledWith(MSG_IMAGENS_LIMITE, "erro");
    expect($<HTMLButtonElement>("[data-anotacoes-balao] [data-anotacoes-anexar]")!.disabled).toBe(true);
  });

  it("tirar do rascunho (antes de salvar) não chama o servidor", async () => {
    await abrirBalao();
    colar($("[data-anotacoes-texto]")!, { arquivos: [imagem("a.png"), imagem("b.png")] });
    await esperar();
    expect($$("[data-anotacao-miniatura]")).toHaveLength(2);
    await act(async () => { $<HTMLButtonElement>("[data-anotacao-remover-imagem]")!.click(); });
    await esperar();
    expect($$("[data-anotacao-miniatura]")).toHaveLength(1);
    expect(chamadas.some((c) => c.init?.method === "DELETE")).toBe(false);
  });

  it("salvar manda a anotação e DEPOIS cada imagem para a rota dela, em multipart, com o nome que diz o que é", async () => {
    await abrirBalao();
    await digitar($("[data-anotacoes-texto]"), "O total some no celular");
    colar($("[data-anotacoes-texto]")!, { arquivos: [imagem("image.png")] });
    await esperar();
    await escolherArquivos($<HTMLInputElement>("[data-anotacoes-balao] [data-anotacoes-arquivo]")!, [imagem("tela do orçamento.png")]);
    await act(async () => { $<HTMLButtonElement>("[data-anotacoes-salvar]")!.click(); });
    await esperar();

    const posts = chamadas.filter((c) => c.init?.method === "POST");
    expect(posts.map((c) => c.url)).toEqual(["/api/anotacoes", "/api/anotacoes/nova1/imagens", "/api/anotacoes/nova1/imagens"]);
    expect(JSON.parse(String(posts[0].init!.body)).texto).toBe("O total some no celular");
    const fd = posts[1].init!.body as FormData;
    expect(fd).toBeInstanceOf(FormData);
    const arquivo = fd.get("arquivo") as File;
    expect(arquivo.name).toBe("imagem-colada.jpg");
    expect(arquivo.type).toBe("image/jpeg");
    expect(fd.get("largura")).toBe("1280");
    expect(((posts[2].init!.body as FormData).get("arquivo") as File).name).toBe("tela do orçamento.jpg");
    expect(avisos.toast).toHaveBeenCalledWith("Anotação salva.");
    expect($("[data-anotacoes-balao]")).toBeNull();
  });

  it("a miniatura amplia ACIMA da ferramenta; Esc fecha a imagem ampliada e o balão continua aberto", async () => {
    await abrirBalao();
    colar($("[data-anotacoes-texto]")!, { arquivos: [imagem("print.png")] });
    await esperar();
    await act(async () => { $<HTMLButtonElement>("[data-anotacao-miniatura]")!.click(); });
    await esperar();
    const caixaAmpliada = $("[data-lightbox]")!;
    expect(caixaAmpliada).toBeTruthy();
    expect(caixaAmpliada.className).toContain("z-[90]");
    expect(caixaAmpliada.querySelector("img")!.getAttribute("src")).toBe("data:image/jpeg;base64,/9j/4AAQ");
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); });
    await esperar();
    expect($("[data-lightbox]")).toBeNull();
    expect($("[data-anotacoes-balao]")).toBeTruthy();
  });
});

/* ═════════ o pin ═════════ */

describe("No cartão do pin: ver, tirar e anexar", () => {
  async function abrirPin() {
    anotacoesDaTela = [{
      id: "a1", texto: "Ver o total", status: "aberta", ancora: "data-secao=materiais", ancoraIndice: 0, caminho: null,
      rotulo: null, papel: null, fx: 0.5, fy: 0.5, x: 0, y: 0, viewportW: 1440,
      imagens: [{ id: "i1", nome: "tela.jpg" }, { id: "i2", nome: "outra.jpg" }],
    }];
    const fundo = document.createElement("section");
    fundo.setAttribute("data-secao", "materiais");
    document.body.appendChild(fundo);
    const { AnotacoesFerramenta } = await import("@/components/anotacoes/ferramenta");
    await montar(createElement(AnotacoesFerramenta));
    await act(async () => { $<HTMLButtonElement>("[data-anotacoes-botao]")!.click(); });
    await esperar();
    await act(async () => { $<HTMLButtonElement>('[data-anotacoes-pin="a1"]')!.click(); });
    await esperar();
    expect($('[data-anotacoes-cartao="a1"]')).toBeTruthy();
  }

  it("as miniaturas vêm pela rota própria da imagem (que confere o dono)", async () => {
    await abrirPin();
    const srcs = $$('[data-anotacoes-cartao="a1"] [data-anotacao-miniatura] img').map((i) => i.getAttribute("src"));
    expect(srcs).toEqual(["/api/anotacoes/a1/imagens/i1", "/api/anotacoes/a1/imagens/i2"]);
  });

  it("tirar pergunta antes e manda o DELETE da imagem", async () => {
    await abrirPin();
    await act(async () => { $<HTMLButtonElement>('[data-anotacao-remover-imagem="i2"]')!.click(); });
    await esperar();
    expect(avisos.confirmar).toHaveBeenCalled();
    expect(chamadas.find((c) => c.init?.method === "DELETE")!.url).toBe("/api/anotacoes/a1/imagens/i2");
  });

  it("colar uma imagem com o cartão em foco anexa direto na anotação salva", async () => {
    await abrirPin();
    colar($('[data-anotacoes-cartao="a1"]')!, { arquivos: [imagem()] });
    await esperar();
    const post = chamadas.find((c) => c.init?.method === "POST");
    expect(post!.url).toBe("/api/anotacoes/a1/imagens");
    expect(((post!.init!.body as FormData).get("arquivo") as File).type).toBe("image/jpeg");
    expect(avisos.toast).toHaveBeenCalledWith("Imagem anexada.");
  });

  it("com o foco ainda no pin (logo depois de abrir) o colar também anexa; com o cartão fechado, não", async () => {
    await abrirPin();
    colar($('[data-anotacoes-pin="a1"]')!, { arquivos: [imagem()] });
    await esperar();
    expect(chamadas.filter((c) => c.init?.method === "POST")).toHaveLength(1);
    await act(async () => { $<HTMLButtonElement>('[data-anotacoes-pin="a1"]')!.click(); }); // fecha o cartão
    await esperar();
    expect($('[data-anotacoes-cartao="a1"]')).toBeNull();
    const cancelado = colar($('[data-anotacoes-pin="a1"]')!, { arquivos: [imagem()] });
    await esperar();
    expect(cancelado()).toBe(false);
    expect(chamadas.filter((c) => c.init?.method === "POST")).toHaveLength(1);
  });
});

/* ═════════ a lista ═════════ */

describe("Na lista: miniatura, ampliar e anexar", () => {
  const LINHA = {
    id: "a1", tela: "/ordens/:id", rota: "/ordens/os1", tituloTela: "OS-1001", rotulo: null, texto: "Atalho escondido",
    status: "aberta", criadoEm: "2027-01-20T12:00:00.000Z", temPrint: false, imagens: [{ id: "i1", nome: "tela.jpg" }],
  };
  async function lista(linhas = [LINHA]) {
    const { AnotacoesLista } = await import("@/components/anotacoes/anotacoes-lista");
    await montar(createElement(AnotacoesLista as any, { anotacoes: linhas }));
  }

  it("a miniatura aparece na linha e amplia no visualizador de fotos do sistema", async () => {
    await lista();
    expect($('[data-anotacao="a1"] [data-anotacao-miniatura] img')!.getAttribute("src")).toBe("/api/anotacoes/a1/imagens/i1");
    await act(async () => { $<HTMLButtonElement>("[data-anotacao-miniatura]")!.click(); });
    await esperar();
    expect($("[data-lightbox] img")!.getAttribute("src")).toBe("/api/anotacoes/a1/imagens/i1");
    expect($("[data-lightbox-legenda]")!.textContent).toBe("tela.jpg");
  });

  it("anexar pela linha sobe a imagem e atualiza a tela; anotação sem imagem não mostra fileira", async () => {
    await lista([{ ...LINHA, imagens: [] }]);
    expect($("[data-anotacao-miniaturas]")).toBeNull();
    await escolherArquivos($<HTMLInputElement>('[data-anotacao="a1"] [data-anotacoes-arquivo]')!, [imagem("erro.png")]);
    const post = chamadas.find((c) => c.init?.method === "POST");
    expect(post!.url).toBe("/api/anotacoes/a1/imagens");
    expect(roteador.refresh).toHaveBeenCalled();
  });

  it(`com ${IMAGENS_MAX} imagens o botão de anexar fica desligado`, async () => {
    await lista([{ ...LINHA, imagens: [1, 2, 3, 4].map((i) => ({ id: `i${i}`, nome: `t${i}.jpg` })) }]);
    expect($<HTMLButtonElement>('[data-anotacao="a1"] [data-anotacoes-anexar]')!.disabled).toBe(true);
  });
});

/* ═════════ as regras puras da imagem ═════════ */

describe("Redução, nome e colar (puros)", () => {
  it("o nome: sem caminho, com .jpg; o 'image.png' do colar vira 'imagem-colada.jpg'", async () => {
    const { nomeDaImagem } = await import("@/lib/anotacoes/regras");
    expect(nomeDaImagem("image.png")).toBe("imagem-colada.jpg");
    expect(nomeDaImagem("")).toBe("imagem-colada.jpg");
    expect(nomeDaImagem(null)).toBe("imagem-colada.jpg");
    expect(nomeDaImagem("C:\\prints\\Tela <1>.PNG")).toBe("Tela 1.jpg");
    expect(nomeDaImagem("orcamento.final.webp")).toBe("orcamento.final.jpg");
  });

  it("desce pelos degraus até caber no alvo; nem o menor cabe no teto → recusa sem enviar; não-imagem → recusa", async () => {
    const { prepararImagem } = await import("@/lib/anotacoes/imagem-cliente");
    const { DEGRAUS_IMAGEM, IMAGEM_ALVO_BYTES, IMAGEM_MAX_BYTES, MSG_IMAGEM_GRANDE } = await import("@/lib/anotacoes/regras");
    const deTamanho = (bytes: number) => `data:image/jpeg;base64,${"A".repeat(Math.ceil((bytes * 4) / 3))}`;
    const lados: number[] = [];
    // o 1º degrau passa do alvo, o 2º cabe
    const r = await prepararImagem(imagem(), async (_f, lado) => {
      lados.push(lado);
      return { imagem: { dataUrl: deTamanho(lados.length === 1 ? IMAGEM_ALVO_BYTES + 10 : 1000), largura: lado, altura: 10 } };
    });
    expect(lados).toEqual([DEGRAUS_IMAGEM[0][0], DEGRAUS_IMAGEM[1][0]]);
    expect(r).toMatchObject({ ok: true, largura: DEGRAUS_IMAGEM[1][0], nome: "imagem-colada.jpg" });
    // todos os degraus passam do teto do servidor
    expect(await prepararImagem(imagem(), async () => ({ imagem: { dataUrl: deTamanho(IMAGEM_MAX_BYTES + 10), largura: 1, altura: 1 } })))
      .toEqual({ ok: false, erro: MSG_IMAGEM_GRANDE });
    expect((await prepararImagem(new File(["x"], "a.txt", { type: "text/plain" }))).ok).toBe(false);
    expect((await prepararImagem(imagem(), async () => { throw new Error("não decodifica"); })).ok).toBe(false);
  });

  it("imagensDoColar: só arquivo de imagem; com texto junto, nada", async () => {
    const { imagensDoColar } = await import("@/lib/anotacoes/imagem-cliente");
    const img = imagem();
    const pdf = new File(["%PDF"], "a.pdf", { type: "application/pdf" });
    const dt = (texto: string, arquivos: File[]) => ({
      getData: () => texto, items: arquivos.map((f) => ({ kind: "file", type: f.type, getAsFile: () => f })), files: arquivos,
    }) as unknown as DataTransfer;
    expect(imagensDoColar(dt("", [img, pdf]))).toEqual([img]);
    expect(imagensDoColar(dt("texto", [img]))).toEqual([]);
    expect(imagensDoColar(dt("", [pdf]))).toEqual([]);
    expect(imagensDoColar(null)).toEqual([]);
  });
});

/* ═════════ o que não se mexe ═════════ */

describe("O chunk da ferramenta segue só para o dono", () => {
  const RAIZ = path.resolve(__dirname, "../..");
  const arquivos = (dir: string): string[] => fs.readdirSync(path.join(RAIZ, dir), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? (e.name === "node_modules" || e.name.startsWith(".") ? [] : arquivos(path.join(dir, e.name))) : /\.(tsx?)$/.test(e.name) ? [path.join(dir, e.name)] : []);

  it("fora da própria ferramenta, só a casca (layout) e a página /anotacoes importam de components/anotacoes; e as peças da imagem só a ferramenta", () => {
    const fontes = [...arquivos("app"), ...arquivos("components"), ...arquivos("lib")];
    for (const f of fontes) {
      if (f.startsWith(path.join("components", "anotacoes"))) continue;
      const texto = fs.readFileSync(path.join(RAIZ, f), "utf8");
      const importa = [...texto.matchAll(/from "@\/components\/anotacoes\/([a-z-]+)"/g)].map((m) => m[1]);
      const permitido = f === path.join("app", "(dashboard)", "layout.tsx") ? ["carregador"] : f === path.join("app", "(dashboard)", "anotacoes", "page.tsx") ? ["anotacoes-lista"] : [];
      expect(importa.filter((i) => !permitido.includes(i)), f).toEqual([]);
      expect(texto.includes("@/lib/anotacoes/imagem-cliente"), f).toBe(false);
    }
  });
});
