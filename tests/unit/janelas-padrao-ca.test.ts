// @vitest-environment happy-dom
/**
 * Janelas e gavetas no padrão do Conta Azul (lib/ui/janela.ts, components/ui/padrao-janela.ts, Modal, Drawer e a
 * confirmação dos avisos): três larguras fixas, título com a linha, só o meio rola, rodapé preso com o Cancelar à
 * esquerda e a ação à direita, fundo travado, Esc e clique fora perguntando quando há algo digitado, e o teclado
 * (Enter, Ctrl+Enter, foco que volta, data digitada sem mouse).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, Fragment, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { Modal, RodapeJanela } from "@/components/ui/modal";
import { Drawer } from "@/components/ui/drawer";
import { Avisos, cancelarConfirmacao, confirmar, confirmacaoQuePerde } from "@/components/ui/avisos";
import { InputData, completarData, somarDias } from "@/components/ui/input-data";
import { abrirCamada, fecharCamada } from "@/components/ui/camadas";
import { LARGURA_MAXIMA } from "@/lib/layout/largura-conteudo";
import { BORDAS_TELA_CHEIA, CLASSE_CORPO_TELA_CHEIA, acaoDoRodape, acharRodape, marcarRodape, tamanhoDaJanela, tamanhoDaLargura, CLASSE_JANELA, CLASSE_GAVETA, LARGURA_JANELA } from "@/lib/ui/janela";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
afterEach(() => { act(() => cancelarConfirmacao()); act(() => root?.unmount()); root = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const h = createElement;
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector<T & HTMLElement>(s);
const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const tecla = (key: string, opcoes: KeyboardEventInit = {}, alvo: EventTarget = document.activeElement ?? document) =>
  act(async () => { alvo.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...opcoes })); });
const digitar = async (el: HTMLInputElement, valor: string) => act(async () => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  setter.call(el, valor);
  el.dispatchEvent(new Event("input", { bubbles: true }));
});

async function montar(no: React.ReactElement) {
  const caixa = document.createElement("div");
  document.body.appendChild(caixa);
  await act(async () => { root = createRoot(caixa); root.render(no); });
  await esperar();
}

function dom(html: string): HTMLElement {
  const d = document.createElement("div");
  d.innerHTML = html;
  document.body.appendChild(d);
  return d;
}

describe("rodapé da janela em tela cheia", () => {
  it.each([[true], ["cartao"]] as const)("telaCheia %s: com pouco conteúdo, o rodapé fica preso embaixo", async (telaCheia) => {
    await montar(h(Modal, { aberto: true, onFechar: () => {}, titulo: "Novo centro de custo", telaCheia, children: [h("p", { key: "p" }, "campo"), h(RodapeJanela, { key: "r", children: "Salvar" })] }));
    const corpo = $("[data-corpo-janela]")!, coluna = $("[data-rodape-janela]")!.parentElement!;
    expect(corpo.className).toContain("flex flex-col");
    expect(coluna.parentElement).toBe(corpo);
    expect(coluna.className).toMatch(/flex-1 flex flex-col \[&>\[data-rodape-janela\]\]:mt-auto/);
  });

  it("Importar receitas e despesas: a etapa ocupa a altura toda, e o rodapé dela desce", () => {
    const fonte = readFileSync("components/importacao/importar-lancamentos.tsx", "utf8");
    expect(fonte.match(/className="flex-1 flex flex-col gap-5" data-importar-lancamentos/g)).toHaveLength(2);
    expect(fonte.match(/<RodapeJanela className="mt-auto/g)).toHaveLength(2);
  });
});

describe("as três larguras", () => {
  it("janela e gaveta usam os mesmos três tamanhos fixos", () => {
    expect(LARGURA_JANELA).toEqual({ pequena: 480, media: 760, grande: 1120 });
    expect(CLASSE_JANELA.pequena).toContain("max-w-[480px]");
    expect(CLASSE_GAVETA.media).toContain("sm:w-[760px]");
    expect(CLASSE_GAVETA.grande).toContain("w-full");
  });

  it("em tela cheia, o conteúdo, o título e o rodapé vão na largura das páginas (1606 px), e não na da gaveta grande", () => {
    expect(CLASSE_CORPO_TELA_CHEIA).toContain(`max-w-[${LARGURA_MAXIMA.financeiro}px]`);
    expect(BORDAS_TELA_CHEIA).toContain(`${LARGURA_MAXIMA.financeiro}px`);
    const ler = (p: string) => readFileSync(p, "utf8");
    expect(ler("components/ui/drawer.tsx").match(/telaCheia && BORDAS_TELA_CHEIA/g)).toHaveLength(2);
    expect(ler("components/ui/modal.tsx")).toContain('telaCheia !== "cartao" && CLASSE_CORPO_TELA_CHEIA');
    expect(ler("components/ui/janela-cheia.tsx")).toContain(`max-w-[${LARGURA_MAXIMA.financeiro}px]`);
  });

  it("os nomes antigos do Modal caem nos três tamanhos", () => {
    expect(["sm", "md", "lg", "xl", "2xl"].map((t) => tamanhoDaJanela(t as never))).toEqual(["pequena", "pequena", "media", "grande", "grande"]);
    expect(tamanhoDaJanela(undefined)).toBe("pequena");
    expect(tamanhoDaJanela("media")).toBe("media");
  });

  it("a largura antiga das gavetas vai para o tamanho mais perto", () => {
    expect(tamanhoDaLargura(undefined)).toBe("media");
    expect(tamanhoDaLargura("w-full sm:max-w-md")).toBe("pequena");
    expect(tamanhoDaLargura("w-full sm:max-w-xl")).toBe("pequena");
    expect(tamanhoDaLargura("w-full sm:w-[480px] sm:max-w-[92vw]")).toBe("pequena");
    expect(tamanhoDaLargura("w-full sm:w-[640px]")).toBe("media");
    expect(tamanhoDaLargura("w-full sm:max-w-2xl")).toBe("media");
    expect(tamanhoDaLargura("w-full sm:w-[62vw] sm:min-w-[560px] sm:max-w-[940px]")).toBe("grande");
    expect(tamanhoDaLargura("w-full sm:w-[94vw] sm:max-w-[1480px]")).toBe("grande");
  });
});

describe("o rodapé: Cancelar à esquerda, a ação à direita", () => {
  it("acha a fileira de botões no fim do conteúdo e marca o Cancelar", () => {
    const d = dom(`<form><label>Nome<input></label><div class="flex justify-end gap-2 pt-2"><button type="submit">Salvar</button><button type="button">Cancelar</button></div></form>`);
    const rodape = marcarRodape(acharRodape(d))!;
    expect(rodape.getAttribute("data-rodape-janela")).toBe("auto");
    expect(rodape.querySelector("[data-cancelar-janela]")!.textContent).toBe("Cancelar");
    expect(acaoDoRodape(rodape)!.textContent).toBe("Salvar");
  });

  it("sem formulário, a ação é o último botão que não é Cancelar", () => {
    const d = dom(`<p>Texto</p><div class="flex flex-col-reverse sm:flex-row sm:justify-end gap-2"><button>Cancelar</button><button>Excluir</button></div>`);
    expect(acaoDoRodape(marcarRodape(acharRodape(d)))!.textContent).toBe("Excluir");
  });

  it("uma lista de opções empilhadas, um botão solto e uma fileira no meio não viram rodapé", () => {
    expect(acharRodape(dom(`<div class="space-y-2"><button>Opção A</button><button>Opção B</button></div>`))).toBeNull();
    expect(acharRodape(dom(`<p>Itens</p><div class="flex justify-end"><button type="button">Adicionar</button></div>`))).toBeNull();
    expect(acharRodape(dom(`<div class="flex justify-end gap-2"><button>A</button><button>B</button></div><p>Depois</p>`))).toBeNull();
  });

  it("o marcado com data-rodape-janela vale sem procurar; data-sem-rodape desliga", () => {
    const d = dom(`<div data-rodape-janela=""><button>Fechar</button></div><p>fim</p>`);
    expect(acharRodape(d)).toBe(d.querySelector("[data-rodape-janela]"));
    expect(acharRodape(dom(`<div data-sem-rodape><div class="flex justify-end gap-2"><button>A</button><button>B</button></div></div>`))).toBeNull();
  });

  it("o CSS prende o rodapé embaixo do conteúdo que rola, com a linha em cima, e o Cancelar à esquerda", () => {
    const css = readFileSync("app/globals.css", "utf8");
    expect(css).toMatch(/\[data-corpo-janela\] \[data-rodape-janela\] \{[^}]*position: sticky;[^}]*bottom: 0;[^}]*border-top/);
    expect(css).toMatch(/\[data-rodape-janela\] > \[data-cancelar-janela\] \{ order: -1; margin-right: auto; \}/);
    // Os botões da gaveta num bloco próprio (Transferência, Categoria, Agendador): o bloco ocupa a largura do rodapé
    expect(css).toMatch(/\[data-rodape-acoes\] > \[data-rodape-janela\] \{ flex: 1 1 auto; \}/);
    expect(css).toMatch(/\[data-corpo-janela\]:has\(\[data-rodape-janela\]\) \{ padding-bottom: 0; \}/);
  });
});

function TelaModal({ onSalvar, comForm = false, tamanho }: { onSalvar: () => void; comForm?: boolean; tamanho?: "sm" | "lg" | "xl" }) {
  const [aberto, setAberto] = useState(false);
  const campos = h(Fragment, null,
    h("input", { "data-campo": "" }),
    h("textarea", { "data-obs": "" }),
    h("div", { className: "flex justify-end gap-2" },
      h("button", { type: "button", onClick: () => setAberto(false) }, "Cancelar"),
      h("button", { type: comForm ? "submit" : "button", "data-salvar": "", onClick: comForm ? undefined : onSalvar }, "Salvar")));
  return h("div", null,
    h("button", { type: "button", "data-abrir": "", onClick: () => setAberto(true) }, "Nova categoria"),
    h(Modal, {
      aberto, onFechar: () => setAberto(false), titulo: "Nova categoria", tamanho,
      children: comForm ? h("form", { onSubmit: (e: React.FormEvent) => { e.preventDefault(); onSalvar(); } }, campos) : campos,
    }),
    h(Avisos));
}

async function abrirModal(props: Parameters<typeof TelaModal>[0]) {
  await montar(h(TelaModal, props));
  const botao = $<HTMLButtonElement>("[data-abrir]")!;
  botao.focus();
  await act(async () => { botao.click(); });
  await esperar();
  return botao;
}

describe("Modal no padrão", () => {
  it("título com a linha fora da rolagem, só o meio rola, a largura fixa e o rodapé marcado", async () => {
    await abrirModal({ onSalvar: () => {}, tamanho: "lg" });
    const painel = $("[data-painel-modal]")!;
    expect(painel.className).toContain("max-w-[760px]");
    expect(painel.className).toContain("overflow-hidden");
    expect($("[data-cabecalho-janela]")!.className).toContain("border-b");
    const corpo = $("[data-corpo-janela]")!;
    expect(corpo.className).toMatch(/overflow-y-auto/);
    expect(corpo.className).toMatch(/overscroll-contain/);
    expect(corpo.contains($("[data-cabecalho-janela]"))).toBe(false);
    const rodape = $("[data-rodape-janela]")!;
    expect(corpo.contains(rodape)).toBe(true);
    expect(rodape.querySelector("[data-cancelar-janela]")!.textContent).toBe("Cancelar");
  });

  it("sem nada digitado, Esc e clique fora fecham direto; o foco volta para o botão", async () => {
    const botao = await abrirModal({ onSalvar: () => {} });
    await tecla("Escape");
    expect($("[data-painel-modal]")).toBeNull();
    expect(document.activeElement).toBe(botao);
    await act(async () => { botao.click(); });
    await esperar();
    await act(async () => { $("[data-fundo-janela]")!.click(); });
    expect($("[data-painel-modal]")).toBeNull();
  });

  it("com algo digitado, o Esc pergunta; o Esc na pergunta só fecha a pergunta; confirmar fecha a janela", async () => {
    await abrirModal({ onSalvar: () => {} });
    await digitar($<HTMLInputElement>("[data-campo]")!, "Manutenção");
    await tecla("Escape", {}, $("[data-campo]")!);
    await esperar();
    expect($("[data-confirmacao]")).not.toBeNull();
    // O Esc na pergunta é "Voltar à edição": a janela fica, com o que foi digitado
    await tecla("Escape");
    await esperar();
    expect($("[data-confirmacao]")).toBeNull();
    expect($("[data-painel-modal]")).not.toBeNull();
    expect($<HTMLInputElement>("[data-campo]")!.value).toBe("Manutenção");
    // O clique fora também pergunta; "Descartar edições" fecha
    await act(async () => { $("[data-fundo-janela]")!.click(); });
    await esperar();
    await act(async () => { $("[data-confirmar-sim]")!.click(); });
    await esperar();
    expect($("[data-painel-modal]")).toBeNull();
  });

  it("Descartar edições abre com o foco em Voltar à edição: um Enter sem querer não perde o que foi digitado", async () => {
    await abrirModal({ onSalvar: () => {} });
    await digitar($<HTMLInputElement>("[data-campo]")!, "Manutenção");
    await tecla("Escape", {}, $("[data-campo]")!);
    await esperar();
    const nao = $<HTMLButtonElement>("[data-confirmar-nao]")!;
    expect(nao.textContent).toBe("Voltar à edição");
    expect(document.activeElement).toBe(nao);
    // O Enter no botão em foco é o clique dele: continua editando, com o texto
    await act(async () => { nao.click(); });
    await esperar();
    expect($("[data-confirmacao]")).toBeNull();
    expect($<HTMLInputElement>("[data-campo]")!.value).toBe("Manutenção");
  });

  it("a pergunta tem o rodapé do padrão: Cancelar à esquerda e a ação à direita, na largura pequena", async () => {
    await abrirModal({ onSalvar: () => {} });
    await digitar($<HTMLInputElement>("[data-campo]")!, "x");
    await tecla("Escape", {}, $("[data-campo]")!);
    await esperar();
    const caixa = $("[data-confirmacao] [data-rodape-janela]")!;
    expect(caixa.className).toContain("justify-between");
    expect(caixa.firstElementChild!.hasAttribute("data-cancelar-janela")).toBe(true);
    expect($("[data-confirmacao] > div:last-child")!.className).toContain("max-w-[480px]");
  });

  it("Enter num campo fora de formulário confirma a ação; Ctrl+Enter confirma da caixa de texto", async () => {
    const onSalvar = vi.fn();
    await abrirModal({ onSalvar });
    await tecla("Enter", {}, $("[data-campo]")!);
    expect(onSalvar).toHaveBeenCalledTimes(1);
    await tecla("Enter", {}, $("[data-obs]")!);
    expect(onSalvar).toHaveBeenCalledTimes(1);
    await tecla("Enter", { ctrlKey: true }, $("[data-obs]")!);
    expect(onSalvar).toHaveBeenCalledTimes(2);
  });

  it("num formulário, o Ctrl+Enter da caixa de texto envia pelo botão de enviar", async () => {
    const onSalvar = vi.fn();
    await abrirModal({ onSalvar, comForm: true });
    await tecla("Enter", { metaKey: true }, $("[data-obs]")!);
    expect(onSalvar).toHaveBeenCalledTimes(1);
  });

  it("no computador, o foco entra no 1º campo ao abrir", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("pointer: fine"), media: q, addEventListener() {}, removeEventListener() {} }));
    await abrirModal({ onSalvar: () => {} });
    expect(document.activeElement).toBe($("[data-campo]"));
  });
});

describe("o foco da confirmação", () => {
  it("abre em voltar quando a ação apaga ou perde dado; na ação quando não perde nada", () => {
    expect(confirmacaoQuePerde({ mensagem: "x", perigo: true, confirmarTexto: "Descartar edições" })).toBe(true);
    expect(confirmacaoQuePerde({ mensagem: "x", confirmarTexto: "Excluir" })).toBe(true);
    expect(confirmacaoQuePerde({ mensagem: "x", titulo: "Desfazer o ajuste", confirmarTexto: "Desfazer" })).toBe(true);
    expect(confirmacaoQuePerde({ mensagem: "x", confirmarTexto: "Substituir" })).toBe(true);
    expect(confirmacaoQuePerde({ mensagem: "x", confirmarTexto: "Estornar pagamento" })).toBe(true);
    // Sem texto no botão, vale o verbo da pergunta
    expect(confirmacaoQuePerde({ mensagem: "Cancelar esta conta?" })).toBe(true);
    expect(confirmacaoQuePerde({ mensagem: "Cancelar o pedido de fotos? Ele some do app do responsável." })).toBe(true);
    // Não perde nada: o foco fica na ação, como antes
    expect(confirmacaoQuePerde({ mensagem: "x", confirmarTexto: "Emitir boleto" })).toBe(false);
    expect(confirmacaoQuePerde({ mensagem: "x", confirmarTexto: "Desvincular" })).toBe(false);
    expect(confirmacaoQuePerde({ mensagem: "x", confirmarTexto: "Inativar" })).toBe(false);
    expect(confirmacaoQuePerde({ mensagem: "Enviar o lembrete agora?" })).toBe(false);
  });

  it("na tela: Excluir abre com o foco em Cancelar; Emitir abre com o foco em Emitir", async () => {
    await montar(h(Avisos));
    let excluir!: Promise<boolean>;
    await act(async () => { excluir = confirmar({ titulo: "Excluir a categoria?", mensagem: "Some de todas as listas.", confirmarTexto: "Excluir" }); });
    await esperar();
    expect(document.activeElement).toBe($("[data-confirmar-nao]"));
    await act(async () => { $<HTMLButtonElement>("[data-confirmar-nao]")!.click(); });
    expect(await excluir).toBe(false);
    let emitir!: Promise<boolean>;
    await act(async () => { emitir = confirmar({ mensagem: "Emitir a nota?", confirmarTexto: "Emitir" }); });
    await esperar();
    expect(document.activeElement).toBe($("[data-confirmar-sim]"));
    await act(async () => { $<HTMLButtonElement>("[data-confirmar-sim]")!.click(); });
    expect(await emitir).toBe(true);
  });
});

describe("Drawer no padrão", () => {
  function TelaGaveta({ largura, comRodape }: { largura?: string; comRodape?: boolean }) {
    const [aberto, setAberto] = useState(true);
    return h(Fragment, null,
      h(Drawer, {
        aberto, onFechar: () => setAberto(false), titulo: "Editar regra", largura,
        rodape: comRodape ? h(Fragment, null, h("button", { type: "button", "data-salvar": "" }, "Salvar"), h("button", { type: "button", onClick: () => setAberto(false) }, "Cancelar")) : undefined,
        children: h("input", { "data-campo": "" }),
      }),
      h(Avisos));
  }

  it("a largura fixa do tamanho; o rodapé da prop no padrão; com algo digitado o Esc pergunta", async () => {
    await montar(h(TelaGaveta, { largura: "w-full sm:max-w-xl", comRodape: true }));
    await esperar();
    const painel = $("[role=dialog][aria-labelledby]")!;
    expect(painel.className).toContain("sm:w-[480px]");
    const rodape = $("[data-rodape-acoes]")!;
    expect(rodape.getAttribute("data-rodape-janela")).toBe("auto");
    expect(rodape.querySelector("[data-cancelar-janela]")!.textContent).toBe("Cancelar");
    await digitar($<HTMLInputElement>("[data-campo]")!, "abc");
    await tecla("Escape", {}, $("[data-campo]")!);
    await esperar();
    expect($("[data-confirmacao]")).not.toBeNull();
  });
});

describe("o fundo fica travado", () => {
  it("a área que rola do painel não rola com uma camada aberta, e volta ao fechar", () => {
    const main = document.createElement("main");
    main.id = "conteudo-scroll";
    main.style.overflow = "";
    document.body.appendChild(main);
    const c = abrirCamada();
    expect(main.style.overflow).toBe("hidden");
    expect(document.body.style.overflow).toBe("hidden");
    fecharCamada(c);
    expect(main.style.overflow).toBe("");
    expect(document.body.style.overflow).toBe("");
  });
});

describe("data digitada sem mouse", () => {
  it("completa a data pela metade com este mês e este ano", () => {
    expect(completarData("5", "2026-12-22")).toBe("05/12/2026");
    expect(completarData("0503", "2026-12-22")).toBe("05/03/2026");
    expect(completarData("05/03/27", "2026-12-22")).toBe("05/03/2027");
    expect(completarData("3102", "2026-12-22")).toBeNull();
    expect(completarData("", "2026-12-22")).toBeNull();
    expect(somarDias("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("H põe hoje, ↑ e ↓ andam um dia, o calendário fica fora do Tab e a data pela metade completa ao sair", async () => {
    const mudou = vi.fn();
    await montar(h(InputData, { onChange: mudou, "aria-label": "Vencimento" }));
    const campo = $<HTMLInputElement>("[data-input-data]")!;
    expect($("[data-abrir-calendario]")!.getAttribute("tabindex")).toBe("-1");
    campo.focus();
    await tecla("h", {}, campo);
    expect(campo.value).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
    await digitar(campo, "10/01/2027");
    await tecla("ArrowUp", {}, campo);
    expect(campo.value).toBe("11/01/2027");
    await tecla("ArrowDown", {}, campo);
    await tecla("ArrowDown", {}, campo);
    expect(campo.value).toBe("09/01/2027");
    expect(mudou).toHaveBeenLastCalledWith("2027-01-09");
    await digitar(campo, "15/03");
    await act(async () => { campo.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); campo.blur(); });
    expect(campo.value).toMatch(/^15\/03\/\d{4}$/);
  });
});
