// @vitest-environment happy-dom
/**
 * HOTFIX CÂMERA EM TELA CHEIA (iPhone, PWA, 06/12): a câmera do rodapé do equipamento (A1, antes e depois automático)
 * abria presa numa faixa preta no pé da tela, sob a barra de navegação, sem o disparo. Causa: o rodapé tem desfoque
 * (backdrop-blur), e o desfoque faz dele a caixa dos filhos "fixed" (e a pilha z-20 do rodapé fica sob a barra z-30).
 *  - a câmera do equipamento e a câmera rápida vão para o <body>, fora de qualquer rodapé, acima da barra;
 *  - enquanto abertas, a barra de navegação some (html[data-tela-cheia] + CSS) e o fundo não rola; ao fechar, tudo volta;
 *  - o contador "14 de 15" fica numa linha.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import fs from "node:fs";
import path from "node:path";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/qr/leitor", () => ({ abrirCamera: vi.fn(async () => { throw new Error("sem câmera"); }), pararCamera: vi.fn(), causaSemCamera: () => "sem câmera", lerQrDaFoto: vi.fn(), lerQrDoCanvas: vi.fn() }));
vi.mock("@/components/tecnico/contexto", async (orig) => ({
  ...(await orig<typeof import("@/components/tecnico/contexto")>()),
  useTecnico: () => ({ config: { marcaDagua: {} }, motor: null, usuario: { id: "u1", nome: "João" } }),
}));

const RAIZ = path.resolve(__dirname, "../..");
let caixa: HTMLDivElement;
let root: Root;
async function montar(el: ReactElement) {
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(el); });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  caixa?.remove();
});

/** O rodapé do equipamento como ele é: fixo, z-20, com desfoque */
const rodape = (filho: ReactElement) => createElement("div", { className: "fixed inset-x-0 z-20 backdrop-blur", "data-rodape-teste": "" }, filho);

describe("câmera em tela cheia, fora do rodapé com desfoque", () => {
  it("a câmera do equipamento aberta pelo botão do rodapé vai para o <body>, acima da barra, e esconde a barra enquanto aberta", async () => {
    Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: vi.fn() }, configurable: true });
    const { BotaoCamera } = await import("@/components/tecnico/camera-sequencia");
    document.body.style.overflow = "auto";
    await montar(rodape(createElement(BotaoCamera, { rotulo: "Antes", titulo: "Sala de aula 03", passos: () => [{ chave: "antes", rotulo: "Foto antes do serviço", onFoto: () => {}, varias: true }] })));
    const botao = document.querySelector<HTMLButtonElement>("[data-rodape-teste] [data-botao-camera]")!;
    expect(botao).toBeTruthy();
    await act(async () => { botao.click(); });

    const camera = document.querySelector<HTMLElement>("[data-camera-sequencia]")!;
    expect(camera).toBeTruthy();
    expect(camera.parentElement).toBe(document.body);
    expect(camera.closest("[data-rodape-teste]")).toBeNull();
    expect(camera.className).toMatch(/\bfixed\b/);
    expect(camera.className).toMatch(/\binset-0\b/);
    expect(camera.className).toContain("z-[60]");
    // a tela inteira: 100dvh mais o que falta no fim da tela no app instalado do iPhone (hotfix 2)
    expect(camera.className).toContain("h-[100dvh]"); // app-08: a altura da área do app (nada passa do fim dela)
    expect(camera.querySelector("[data-disparar]")).toBeTruthy();
    expect(document.documentElement.hasAttribute("data-tela-cheia")).toBe(true);
    expect(document.body.style.overflow).toBe("hidden");

    // Fechar no X: a barra volta e o fundo rola de novo como antes
    await act(async () => { document.querySelector<HTMLButtonElement>("[data-fechar-camera]")!.click(); });
    expect(document.querySelector("[data-camera-sequencia]")).toBeNull();
    expect(document.documentElement.hasAttribute("data-tela-cheia")).toBe(false);
    expect(document.body.style.overflow).toBe("auto");
  });

  it("a câmera rápida da OS também vai para o <body> e esconde a barra; desmontar devolve tudo", async () => {
    const { CameraRapida } = await import("@/components/tecnico/camera-rapida");
    document.body.style.overflow = "";
    await montar(rodape(createElement(CameraRapida, { atividadeId: "a1", resolverQr: () => null, nomeDoEquipamento: () => "", onPronto: () => {} })));
    const camera = document.querySelector<HTMLElement>("[data-camera-rapida]")!;
    expect(camera).toBeTruthy();
    expect(camera.parentElement).toBe(document.body);
    expect(camera.className).toContain("z-[60]");
    expect(document.documentElement.hasAttribute("data-tela-cheia")).toBe(true);
    expect(document.body.style.overflow).toBe("hidden");
    await act(async () => { root.unmount(); });
    expect(document.documentElement.hasAttribute("data-tela-cheia")).toBe(false);
    expect(document.body.style.overflow).toBe("");
  });

  it("o CSS tira a barra de navegação da frente quando a câmera está aberta, e a câmera fica acima dela (z 60 > 30)", () => {
    const css = fs.readFileSync(path.join(RAIZ, "app/globals.css"), "utf8");
    expect(css).toMatch(/html\[data-tela-cheia\] \.barra-app \{ display: none; \}/);
    const app = fs.readFileSync(path.join(RAIZ, "components/tecnico/app-tecnico.tsx"), "utf8");
    // (o `bottom` da barra é o do CSS .barra-app: o fim real da tela, hotfix 2)
    expect(app).toMatch(/<nav ref=\{barra\} className="fixed inset-x-0 z-30 barra-app"/);
  });

  it("a página fica parada e só a área do app rola (100dvh, sem elástico): as barras de baixo ficam coladas embaixo", () => {
    const css = fs.readFileSync(path.join(RAIZ, "app/globals.css"), "utf8");
    const bloco = css.match(/^\.app-tecnico-rolagem \{([^}]*)\}/m)![1];
    expect(bloco).toMatch(/position: fixed;/);
    expect(bloco).toMatch(/top: 0;/);
    expect(bloco).toMatch(/height: 100dvh;/);
    expect(bloco).toMatch(/overflow-y: auto;/);
    expect(bloco).toMatch(/overscroll-behavior: none;/);
    // câmera aberta: a área do app também para
    expect(css).toMatch(/html\[data-tela-cheia\] \.app-tecnico-rolagem \{ overflow: hidden; \}/);
    // o topo fica preso no alto da área, com a área do relógio
    const app = fs.readFileSync(path.join(RAIZ, "components/tecnico/app-tecnico.tsx"), "utf8");
    // a página fica parada com o app aberto (a regra vem com o app, não de globals.css)
    expect(app).toMatch(/html:root, html:root body \{ height: 100%; overflow: hidden; overscroll-behavior: none; \}/);
    expect(app).toMatch(/data-rolagem-app>\s+<style>\{PAGINA_PARADA\}<\/style>/);
    expect(app).toMatch(/className="app-tecnico-rolagem bg-surface-page campo-sol" data-rolagem-app/);
    // (Meu dia, direção A: no início o topo fica na cor da página, sem a linha; nas outras telas, branco com a linha)
    expect(app).toMatch(/<header ref=\{topo\} className=\{cn\("sticky top-0 z-30 safe-top", inicio \? "bg-surface-page" : "bg-white border-b border-surface-border"\)\}/);
  });

  it("a posição guardada, o 'voltar ao alto' e o título ao rolar usam a área do app; fora dela, a janela", async () => {
    const { posicaoDaRolagem, rolarAte, aoRolar } = await import("@/components/tecnico/rolagem");
    // sem a área (escritório, tela solta): a janela
    Object.defineProperty(window, "scrollY", { configurable: true, value: 120 });
    expect(posicaoDaRolagem()).toBe(120);
    Object.defineProperty(window, "scrollY", { configurable: true, value: 0 });
    // com a área: ela
    const area = document.createElement("div");
    area.setAttribute("data-rolagem-app", "");
    document.body.appendChild(area);
    rolarAte(300);
    expect(area.scrollTop).toBe(300);
    expect(posicaoDaRolagem()).toBe(300);
    const viu = vi.fn();
    const parar = aoRolar(viu);
    area.dispatchEvent(new Event("scroll"));
    expect(viu).toHaveBeenCalledTimes(1);
    parar();
    area.dispatchEvent(new Event("scroll"));
    expect(viu).toHaveBeenCalledTimes(1);
    area.remove();
  });

  it("o escolhido sólido, letra branca (tokens do tema): Normal e OK em cinza escuro (P-15), Atenção âmbar, Parado vermelho, N/A cinza", async () => {
    const { ESCOLHIDO, NAO_ESCOLHIDO, SIGNIFICADO_SITUACAO, SIGNIFICADO_ITEM } = await import("@/components/tecnico/escolha");
    expect(Object.fromEntries(Object.entries(SIGNIFICADO_SITUACAO).map(([s, g]) => [s, ESCOLHIDO[g]]))).toEqual({
      FUNCIONANDO: "bg-ink border-ink text-white", COM_RESTRICAO: "bg-atencao border-atencao text-white", PARADO: "bg-atrasado border-atrasado text-white",
    });
    expect(Object.fromEntries(Object.entries(SIGNIFICADO_ITEM).map(([s, g]) => [s, ESCOLHIDO[g]]))).toEqual({
      OK: "bg-ink border-ink text-white", ATENCAO: "bg-atencao border-atencao text-white", NAO_SE_APLICA: "bg-previsto border-previsto text-white",
    });
    expect(NAO_ESCOLHIDO).toBe("bg-white text-ink-muted");
    // contraste AA (4,5:1) da letra branca sobre cada cor, com os valores do tema
    const { status, neutro } = await import("@/lib/ui/tokens");
    const lum = (hex: string) => {
      const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    };
    for (const cor of [neutro.texto, status.atencao.DEFAULT, status.atrasado.DEFAULT, status.previsto.DEFAULT]) {
      expect(1.05 / (lum(cor) + 0.05)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("o contador de equipamentos ('14 de 15') e o progresso não quebram linha", () => {
    const tela = fs.readFileSync(path.join(RAIZ, "components/tecnico/equipamento.tsx"), "utf8");
    expect(tela).toMatch(/className="[^"]*\bwhitespace-nowrap\b[^"]*\bshrink-0\b[^"]*" data-posicao-equipamento/);
    // A18: o número dos itens não aparece ao lado da barra (fica na dica e para o leitor de tela), então não quebra
    expect(tela).toMatch(/<span className="sr-only" data-progresso>/);
    // …e o "N de M" do botão Próximo é o do ConteudoProximo (o mesmo da OS), numa linha
    expect(tela).toContain("<ConteudoProximo rotulo={ROTULO_PROXIMO_EQUIPAMENTO} destino={destino} />"); // app de campo, item 1: "Próximo equipamento"
    const moldura = fs.readFileSync(path.join(RAIZ, "components/tecnico/os-moldura.tsx"), "utf8");
    expect(moldura).toMatch(/className="shrink-0 whitespace-nowrap tabular-nums" data-contador-proximo>\{textoPosicao\(destino\.posicao, destino\.total\)\}/);
  });
});
