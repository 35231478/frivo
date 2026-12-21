// @vitest-environment happy-dom
/**
 * App do técnico, PR E: a barra de baixo em cápsula flutuante de vidro (referência: WhatsApp no iPhone).
 *  - o envoltório fixo dá as margens (lados, rodapé e a área do gesto de início) e deixa o toque passar;
 *  - a cápsula arredondada, translúcida, desfoca o que rola por trás (com fallback de fundo sólido);
 *  - UMA bolha atrás do item ativo, que desliza de um item para o outro (mola curta); com "menos animação", só troca;
 *  - ativo na cor de destaque, os outros em cinza; alvo de 44 px; rótulos sem cortar;
 *  - a barra some com o teclado (hotfix-chat-ios) e as barras de ação/câmera da OS ficam acima dela (--tec-barra).
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { readFileSync } from "node:fs";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/perfil/perfil-client", () => ({ PerfilClient: () => null }));

const CSS = readFileSync("app/globals.css", "utf8");
/** O corpo de uma regra do CSS (o primeiro bloco com aquele seletor) */
const regra = (seletor: string, css = CSS) => {
  const i = css.indexOf(`${seletor} {`);
  if (i < 0) return "";
  return css.slice(i, css.indexOf("}", i) + 1);
};

describe("a barra em cápsula: o desenho", () => {
  let root: Root; let caixa: HTMLDivElement;
  const perfilInicial = { nome: "João Silva", email: "joao@exemplo.test", avatar: null, empresaNome: "Empresa Exemplo", perfilNome: null, cargo: "Técnico" };
  const USUARIO = { id: "uT", nome: "João Silva", email: "joao@exemplo.test", empresaNome: "Empresa Exemplo", podeGravar: true };
  const esperar = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
  async function esperarAte(cond: () => boolean, msg: string) { for (let i = 0; i < 120; i++) { if (cond()) return; await esperar(1); } throw new Error(`não aconteceu: ${msg}`); }
  const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
  const nav = (ver: string) => $<HTMLButtonElement>(`[data-nav="${ver}"]`)!;
  const tocar = async (ver: string) => { await act(async () => { nav(ver).click(); }); await esperar(); };
  const bolha = () => $("[data-bolha-barra]");

  beforeAll(async () => { await import("@/components/tecnico/app-tecnico"); }, 120_000);
  beforeEach(() => {
    (globalThis as any).indexedDB = new IDBFactory();
    vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(
      JSON.stringify(String(url).includes("/agenda") ? { tecnico: null, dias: [] } : { tecnico: null, dia: "2026-12-05", atividades: [], anteriores: [] }),
      { status: 200, headers: { "content-type": "application/json" } },
    )));
  });
  afterEach(() => { if (root) act(() => root.unmount()); caixa?.remove(); document.body.innerHTML = ""; root = undefined as unknown as Root; vi.unstubAllGlobals(); });

  async function abrirApp(usuario: Record<string, unknown> = USUARIO, endereco = "/tecnico") {
    window.history.replaceState(null, "", endereco);
    const { AppTecnico } = await import("@/components/tecnico/app-tecnico");
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root.render(createElement(AppTecnico, { usuario: usuario as any, config: CONFIG_APP_PADRAO, perfilInicial })); });
    await esperarAte(() => !!$("[data-nav]"), "app carregado");
  }

  it("o envoltório fixo deixa o toque passar; a cápsula é arredondada, de vidro, centrada e com largura máxima (não é mais a faixa colada na borda)", async () => {
    await abrirApp();
    const barra = $("[data-barra-app]")!;
    expect(barra.className).toMatch(/\bfixed\b/);
    expect(barra.className).toContain("barra-app");
    // a faixa antiga: fundo branco e borda em cima, colada na borda
    expect(barra.className).not.toMatch(/\bbg-white\b|\bborder-t\b|\bsafe-bottom\b/);
    const capsula = barra.querySelector("[data-capsula-barra]")!;
    expect(capsula.className).toContain("barra-app-capsula");
    expect(capsula.className).toMatch(/\bmax-w-md\b/);
    expect(capsula.className).toMatch(/\bmx-auto\b/);
    // os itens ficam dentro da cápsula
    expect(capsula.querySelectorAll("[data-nav]").length).toBe(4);
  });

  it("UMA bolha atrás do ativo: começa no Meu dia e DESLIZA (o mesmo elemento) para o item tocado; a largura é a de um item", async () => {
    await abrirApp();
    const b = bolha()!;
    expect(b.getAttribute("data-bolha-barra")).toBe("dia");
    expect(b.getAttribute("aria-hidden")).toBe("true");
    expect(b.className).toContain("barra-app-bolha");
    expect(b.className).toContain("rounded-full");
    expect(b.style.transform).toBe("translateX(0%)");
    expect(b.style.width).toBe("calc((100% - 0.75rem) / 4)");
    await tocar("chat");
    expect(bolha()).toBe(b); // o mesmo elemento: a transição do CSS faz deslizar
    expect(b.getAttribute("data-bolha-barra")).toBe("chat");
    expect(b.style.transform).toBe("translateX(200%)");
    await tocar("perfil");
    expect(b.style.transform).toBe("translateX(300%)");
    await tocar("agenda");
    expect(b.style.transform).toBe("translateX(100%)");
    expect(document.body.querySelectorAll("[data-bolha-barra]").length).toBe(1);
  });

  it("com o Desempenho, cinco itens: a bolha mede um quinto e vai até o Perfil", async () => {
    await abrirApp({ ...USUARIO, desempenho: true });
    expect(bolha()!.style.width).toBe("calc((100% - 0.5rem) / 5)");
    // a borda interna menor e o rótulo mais junto: "Desempenho" cabe em 360 px
    expect(nav("dia").parentElement!.className).toMatch(/\bp-1\b/);
    expect(bolha()!.className).toMatch(/\binset-y-1\b.*\bleft-1\b/);
    expect(nav("desempenho").querySelector("[data-rotulo-nav]")!.className).toContain("tracking-tight");
    await tocar("perfil");
    expect(bolha()!.style.transform).toBe("translateX(400%)");
    await tocar("desempenho");
    expect(bolha()!.style.transform).toBe("translateX(300%)");
  });

  it("o ativo na cor de destaque, os outros em cinza; 44 px de toque; rótulo inteiro (sem corte) e o ícone fora da leitura", async () => {
    await abrirApp({ ...USUARIO, desempenho: true });
    for (const ver of ["dia", "agenda", "chat", "desempenho", "perfil"]) {
      const b = nav(ver);
      expect(b.className, ver).toContain("touch-target");
      expect(b.className, ver).toContain("min-h-[52px]");
      expect(b.className, ver).toContain("barra-app-item");
      expect(b.className, ver).toContain(ver === "dia" ? "text-acento" : "text-ink-muted");
      const rotulo = b.querySelector("[data-rotulo-nav]")!;
      expect(rotulo.className, ver).toContain("whitespace-nowrap");
      expect(rotulo.className, ver).not.toContain("truncate");
      expect(b.querySelector("svg")!.getAttribute("aria-hidden"), ver).toBe("true");
    }
    expect(nav("desempenho").textContent).toBe("Desempenho");
  });

  it("dentro da OS, a bolha fica na aba de onde ela veio (Meu dia), como o destaque de hoje", async () => {
    await abrirApp(USUARIO, "/tecnico?ver=os&a=a1");
    await esperar();
    expect(nav("dia").getAttribute("aria-current")).toBe("page");
    expect(bolha()!.getAttribute("data-bolha-barra")).toBe("dia");
    expect(bolha()!.style.transform).toBe("translateX(0%)");
  });

  it("T1 (19): na OS o cabeçalho é o lugar da barra fina (sem a marca); o \"Meu dia\" de baixo volta à lista (o topo do início: sem marca, com 'Hoje')", async () => {
    await abrirApp(USUARIO, "/tecnico?ver=os&a=a1");
    await esperar();
    const topo = $("[data-topo-app]")!;
    expect(topo.hasAttribute("data-topo-interno")).toBe(true);
    expect(topo.querySelector("[data-lugar-barra-interna]")).not.toBeNull();
    expect(topo.textContent).not.toContain("Técnico");
    await tocar("dia");
    expect(new URL(window.location.href).searchParams.get("ver")).toBeNull();
    expect($("[data-topo-app]")!.hasAttribute("data-topo-interno")).toBe(false);
    // Nova tela inicial (direção A, 20/12): no Meu dia o topo fica limpo e a tela diz "Hoje"
    expect($("[data-topo-app]")!.hasAttribute("data-topo-inicio")).toBe(true);
    await esperarAte(() => !!$("[data-cabecalho-inicio]"), "cabeçalho do início");
    expect($("[data-cabecalho-inicio] h1")!.textContent).toBe("Hoje");
  });

  it("prints 05/12: a 390 px a marca não sai cortada — só 'Frivo' com o ícone, sem reticências, ao lado da localização, da sincronização e do avatar (nas abas fora do Meu dia)", async () => {
    await abrirApp(USUARIO, "/tecnico?ver=agenda");
    const topo = $("[data-topo-app]")!;
    const marca = topo.querySelector("[data-marca-topo]")!;
    expect(marca.textContent!.trim()).toBe("Frivo");
    expect(marca.className).toMatch(/\bshrink-0\b/);
    expect(marca.className).toMatch(/\bwhitespace-nowrap\b/);
    expect(marca.getAttribute("aria-label")).toBe("Frivo Técnico, Meu dia");
    // nada no topo do Meu dia corta com reticências
    expect(topo.querySelectorAll(".truncate, [class*='line-clamp']").length).toBe(0);
    expect(topo.querySelector("[data-sync]")).not.toBeNull();
    expect(topo.querySelector("[data-avatar-topo]")).not.toBeNull();
  });
});

describe("as barras de ação da OS e a câmera, com a cápsula", () => {
  let root: Root | undefined; let caixa: HTMLDivElement | undefined;
  afterEach(() => { if (root) act(() => root!.unmount()); caixa?.remove(); root = undefined; });

  it("o rodapé da OS: o fundo desce até a borda (por trás da cápsula) e os botões ficam logo acima da barra medida", async () => {
    const { RodapeOs, RODAPE_SOBRE_A_BARRA, ACIMA_DA_BARRA } = await import("@/components/tecnico/os-moldura");
    // app-08: o fundo vai até o fim da área do app (nada passa dela, onde o iPhone instalado corta) e os botões ficam em
    // cima da barra inteira
    expect(RODAPE_SOBRE_A_BARRA).toEqual({ bottom: "0px", paddingBottom: "var(--tec-barra, calc(4rem + var(--area-segura-baixo, 0px)))" });
    expect(ACIMA_DA_BARRA.bottom).toBe("var(--tec-barra, calc(4rem + var(--area-segura-baixo, 0px)))");
    caixa = document.body.appendChild(document.createElement("div")); root = createRoot(caixa);
    await act(async () => {
      root!.render(createElement(RodapeOs, { acao: { tipo: "proximo", equipamentoId: "e2" }, tocando: false, onAcao: () => {},
        proximo: { linha: { sala: "Sala 2", bloco: "Bloco A", nome: null, tipo: "Split Hi-Wall 12.000 BTU/h", tipoCurto: "Split 12.000", marca: "LG", tag: null }, posicao: 2, total: 7 } }));
    });
    const rodape = document.body.querySelector("[data-rodape-os]") as HTMLElement;
    expect(rodape.style.bottom).toBe(RODAPE_SOBRE_A_BARRA.bottom);
    expect(rodape.style.paddingBottom).toBe(RODAPE_SOBRE_A_BARRA.paddingBottom);
    // abaixo da barra (z-30), para a cápsula ficar por cima do fundo do rodapé
    expect(rodape.className).toContain("z-20");
    // A18: um botão só, na largura toda, plano (sem sombra nem seta)
    const botoes = rodape.querySelectorAll("button");
    expect(botoes.length).toBe(1);
    expect(botoes[0].className).toContain("w-full");
    expect(botoes[0].className).not.toContain("shadow");
    expect(botoes[0].querySelector("svg")).toBeNull();
    // Varredura g2-04/g2-13: na OS, sem a posição "2 de 7" e com a linha curta do cartão da lista
    expect(rodape.querySelector("[data-contador-proximo]")).toBeNull();
    expect(rodape.querySelector("[data-linha-proximo]")!.textContent).toBe("Split 12.000 · LG");
  });

  it("B1 (auditoria 05/12): a folha \"Mais ações\" abre FORA das barras — A18: o ⋯ fica na barra fina do topo e a folha vai para o body", async () => {
    const { AcoesDaBarraOs } = await import("@/components/tecnico/os-moldura");
    caixa = document.body.appendChild(document.createElement("div"));
    // a barra fina do topo também desfoca (backdrop-blur): a folha não pode nascer dentro dela
    const barra = caixa.appendChild(document.createElement("div"));
    barra.className = "sticky backdrop-blur";
    barra.setAttribute("data-barra-teste", "");
    root = createRoot(barra);
    await act(async () => {
      root!.render(createElement(AcoesDaBarraOs, {
        menu: (fechar: () => void) => createElement("button", { type: "button", onClick: fechar, "data-item-teste": "" }, "Pausar atividade"),
      }));
    });
    await act(async () => { (document.body.querySelector("[data-mais-acoes]") as HTMLButtonElement).click(); });
    const folha = document.body.querySelector("[data-modal][data-folha]") as HTMLElement;
    expect(folha).toBeTruthy();
    expect(folha.querySelector("[data-menu-os] [data-item-teste]")).toBeTruthy();
    expect(document.body.querySelector("[data-barra-teste]")!.contains(folha)).toBe(false);
    // nenhum ancestral da folha cria a caixa dos "fixed" (desfoque, transform, filter)
    for (let el = folha.parentElement; el && el !== document.body; el = el.parentElement) {
      expect(el.className).not.toMatch(/backdrop-blur|\btransform\b|\bfilter\b/);
    }
    // e o item fecha a folha
    await act(async () => { (document.body.querySelector("[data-item-teste]") as HTMLButtonElement).click(); });
    expect(document.body.querySelector("[data-modal]")).toBeNull();
  });

  it("o rodapé do equipamento usa a mesma posição; A18: nada flutua — a câmera rápida é um ícone na barra fina", async () => {
    const fonte = readFileSync("components/tecnico/equipamento.tsx", "utf8");
    expect(fonte).toMatch(/style=\{RODAPE_SOBRE_A_BARRA\} data-rodape-equipamento/);
    const moldura = await import("@/components/tecnico/os-moldura");
    expect("BotaoCameraRapida" in moldura).toBe(false);
    caixa = document.body.appendChild(document.createElement("div")); root = createRoot(caixa);
    await act(async () => { root!.render(createElement(moldura.AcoesDaBarraOs, { menu: null, camera: () => {} })); });
    const camera = document.body.querySelector("[data-abrir-camera-rapida]") as HTMLElement;
    expect(camera.getAttribute("aria-label")).toBe("Câmera rápida");
    expect(camera.className).toContain("touch-target");
    for (let el: HTMLElement | null = camera; el && el !== document.body; el = el.parentElement) expect(el.className).not.toMatch(/\bfixed\b|\babsolute\b|shadow/);
  });
});

describe("a barra em cápsula: o CSS", () => {
  it("margem lateral e do rodapé com a área do gesto de início (safe-area); o envoltório não pega o toque", () => {
    const r = regra(".barra-app");
    // a área do indicador de início UMA vez (a variável que é o env()) e no máximo 8 px de margem; app-08: a barra fica
    // inteira dentro da área do app
    expect(r).toMatch(/padding:\s*8px 10px calc\(var\(--area-segura-baixo\) \+ 8px\);/);
    expect(r).not.toContain("env(");
    expect(r).toContain("bottom: 0;");
    expect(r).toContain("pointer-events: none");
  });

  it("vidro: fundo translúcido, desfoque com saturação (com o prefixo do Safari), borda fina e sombra suave; a cápsula pega o toque", () => {
    const r = regra(".barra-app-capsula");
    expect(r).toContain("pointer-events: auto");
    expect(r).toContain("border-radius: 9999px");
    expect(r).toMatch(/background-color:\s*rgb\(255 255 255 \/ 0\.\d+\)/);
    expect(r).toContain("-webkit-backdrop-filter: blur(20px) saturate(180%)");
    // o build (autoprefixer) não pode tirar o prefixo: o iPhone com iOS até o 17 só desfoca com ele
    expect(r).toMatch(/\/\* autoprefixer: ignore next \*\/\s*-webkit-backdrop-filter/);
    expect(r).toMatch(/\n\s*backdrop-filter: blur\(20px\) saturate\(180%\)/);
    expect(r).toMatch(/border:\s*1px solid/);
    expect(r).toContain("box-shadow:");
  });

  it("sem suporte ao desfoque: fundo branco sólido", () => {
    const i = CSS.indexOf("@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))");
    expect(i).toBeGreaterThan(-1);
    expect(regra(".barra-app-capsula", CSS.slice(i))).toContain("background-color: #fff");
  });

  it("a bolha desliza com uma mola curta (250 a 300 ms, com leve passada); o item dá um leve aperto ao toque", () => {
    const b = regra(".barra-app-bolha");
    const ms = Number(/transform (\d+)ms/.exec(b)?.[1]);
    expect(ms).toBeGreaterThanOrEqual(250);
    expect(ms).toBeLessThanOrEqual(300);
    // a mola: o 2º ponto de controle passa de 1 (a bolha passa um tiquinho e volta)
    const curva = /cubic-bezier\(([^)]+)\)/.exec(b)![1].split(",").map(Number);
    expect(curva[1]).toBeGreaterThan(1);
    expect(regra(".barra-app-item:active")).toMatch(/transform:\s*scale\(0\.9\d\)/);
  });

  it("\"menos animação\" no aparelho: sem deslizar e sem apertar (a bolha só troca de lugar)", () => {
    const i = CSS.indexOf(".barra-app-bolha, .barra-app-item { transition: none; }");
    expect(i).toBeGreaterThan(-1);
    const bloco = CSS.slice(CSS.lastIndexOf("@media (prefers-reduced-motion: reduce)", i), CSS.indexOf("}\n}", i) + 3);
    expect(bloco).toContain(".barra-app-item:active { transform: none; }");
  });
});
