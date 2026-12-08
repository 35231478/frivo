// @vitest-environment happy-dom
/**
 * R1 (teste de campo 05/12) — as fotos do relatório na TELA e na impressão, num DOM de verdade:
 *  - revisão do relatório ao cliente (REL-4453): a célula em retrato 3:4 PREENCHIDA (object-cover, encostada embaixo,
 *    onde fica a marca d'água), sem faixas laterais; 3 por linha no celular, 4 a partir do tablet;
 *  - faixas "Antes do serviço", "Depois do serviço" (com a quantidade) e as demais por último; a legenda que só repete
 *    a faixa sai;
 *  - impressão: linhas de 4 fotos, cada uma um bloco com break-inside/page-break-inside avoid (na tela as linhas somem
 *    e a grade decide as colunas); o bloco do equipamento sem avoid; o cabeçalho do equipamento preso ao primeiro
 *    conteúdo (checklist ou primeira linha de fotos);
 *  - galeria em tela cheia (components/ui/lightbox): o toque abre a foto cheia, com a faixa, a legenda, setas (botões e
 *    teclado) e Esc.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { BlocoEquip, SecaoAdicionais, SecaoFotosServico } from "@/components/relatorio/relatorio-os-documento";
import { SecaoAtividade } from "@/components/relatorio/secao-atividade";
import type { AdicionalRelatorio, BlocoEquipamento, FotoRelatorio } from "@/lib/relatorio-os/dados";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const foto = (id: string, momento: FotoRelatorio["momento"], legenda: string): FotoRelatorio =>
  ({ url: `/relatorio/atividade/a1/foto/fa.${id}?t=T&tam=mini`, urlCheia: `/relatorio/atividade/a1/foto/fa.${id}?t=T&tam=cheia`, legenda, momento, ref: `fa:${id}` });

const FOTOS: FotoRelatorio[] = [
  ...Array.from({ length: 4 }, (_, i) => foto(`a${i}`, "ANTES", i === 1 ? "Filtro sujo" : "Antes do serviço")),
  ...Array.from({ length: 3 }, (_, i) => foto(`d${i}`, "DEPOIS", "Depois do serviço")),
  foto("x0", null, "Dreno desobstruído"),
];

const bloco = (x: Partial<BlocoEquipamento> = {}): BlocoEquipamento => ({
  id: "eq1", local: { principal: "Recepção", complemento: "Térreo", unidade: null }, titulo: "Split 12.000", descricao: "Split 12.000", fabricante: "Daikin FTX",
  tag: "AC-01", numeroSerie: null, observacoes: [], checklist: [], fotos: FOTOS,
  checklistTipo: [{ atividade: "Preventiva", itens: ["Limpeza do filtro", "Dreno", "Serpentina", "Gabinete", "Tensão"].map((texto) => ({ texto, status: "OK" as const, observacao: null, medicao: null, audio: false })) }],
  resumoChecklist: { ok: 5, atencao: 0, naoSeAplica: 0, medicoes: 0 },
  ...x,
});

let el: HTMLElement, raiz: Root | null = null;
beforeEach(() => { el = document.createElement("div"); document.body.appendChild(el); });
afterEach(() => { if (raiz) act(() => raiz!.unmount()); raiz = null; el.remove(); });
/** O HTML do servidor (é o que o navegador imprime): os estilos de quebra saem como no atributo style */
const estatico = (no: React.ReactElement) => { el.innerHTML = renderToStaticMarkup(no); };
const montar = (no: React.ReactElement) => { raiz = createRoot(el); act(() => raiz!.render(no)); };
const $ = <T extends Element = HTMLElement>(s: string, de: ParentNode = el) => de.querySelector<T & HTMLElement>(s);
const $$ = (s: string, de: ParentNode = el) => [...de.querySelectorAll<HTMLElement>(s)];
const estilo = (e: Element | null) => (e?.getAttribute("style") ?? "").replace(/\s/g, "");
const naoParte = (e: Element | null) => estilo(e).includes("break-inside:avoid") && estilo(e).includes("page-break-inside:avoid");
const tecla = (key: string) => act(() => { document.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })); });

describe("célula em retrato preenchida", () => {
  it("3:4, object-cover encostada embaixo (a marca d'água), carga preguiçosa; nenhuma altura fixa", () => {
    estatico(createElement(BlocoEquip, { b: bloco(), checklist: true, fotos: true }));
    const imgs = $$("[data-fotos] img");
    expect(imgs).toHaveLength(8);
    for (const img of imgs) {
      expect(img.className).toContain("object-cover");
      expect(img.className).toContain("object-bottom");
      expect(img.className).not.toContain("object-contain");
      expect(img.className).not.toMatch(/\bh-32\b/);
      expect(img.getAttribute("loading")).toBe("lazy");
      expect(img.parentElement!.className).toContain("aspect-[3/4]");
      expect(img.parentElement!.className).toContain("bg-surface-alt");
    }
    // 3 por linha no celular, 4 a partir do tablet (uma grade só para todas as faixas: DOC-05)
    for (const f of $$("[data-fotos] > div")) expect(f.className).toContain("grid grid-cols-3 sm:grid-cols-4");
    expect(el.innerHTML).not.toMatch(/#[0-9a-f]{3,6}\b/i); // nenhuma cor escrita à mão
  });

  it("DOC-06: a foto deitada vai na célula 4:3, preenchida (sem as faixas cinzas em cima e embaixo)", () => {
    montar(createElement(BlocoEquip, { b: bloco({ fotos: [foto("x1", null, "Dreno")] }), checklist: true, fotos: true }));
    const img = $<HTMLImageElement>("[data-fotos] img")!;
    expect(img.parentElement!.className).toContain("aspect-[3/4]");
    Object.defineProperty(img, "naturalWidth", { value: 1600 });
    Object.defineProperty(img, "naturalHeight", { value: 900 });
    act(() => { img.dispatchEvent(new Event("load")); });
    expect(img.getAttribute("data-deitada")).toBe("true");
    expect(img.parentElement!.className).toContain("aspect-[4/3]");
    expect(img.parentElement!.className).not.toContain("aspect-[3/4]");
    expect(img.className).toContain("object-cover");
  });

  it("o mesmo componente nas fotos do serviço, dos adicionais e do formulário da atividade", () => {
    const ad: AdicionalRelatorio = { id: "ad1", descricao: "Troca do capacitor", atividade: "Preventiva", equipamento: null, fotos: [foto("s1", null, "Capacitor")], statusCobranca: "A_AVALIAR", criadoPor: null };
    estatico(createElement("div", null,
      createElement(SecaoFotosServico, { fotos: [foto("v1", null, "Quadro elétrico")] }),
      createElement(SecaoAdicionais, { adicionais: [ad], fotos: true, interna: false }),
      createElement(SecaoAtividade, { atividade: { id: "a1", titulo: "Visita", criadoEm: "2026-12-05T12:00:00Z", respostas: [{ resposta: null, arquivoUrl: "/r/foto/ra.r1?tam=mini", arquivoCheio: "/r/foto/ra.r1?tam=cheia", campo: { label: "Foto da fachada", tipo: "FOTO" } }] } }),
    ));
    const imgs = $$("img");
    expect(imgs).toHaveLength(3);
    expect(imgs.every((i) => i.className.includes("object-cover") && !i.className.includes("object-contain"))).toBe(true);
    // a seção "Fotos gerais da OS" não repete "Fotos" na faixa única; o título dela vai no bloco da primeira linha
    expect($("[data-secao='fotosServico'] [data-titulo-faixa]")).toBeNull();
    expect($("[data-secao='fotosServico'] [data-linha-fotos] h2")!.textContent).toContain("Fotos gerais da OS (1)");
    // a seção de adicionais não leva mais avoid inteira; o cabeçalho do adicional vai com a primeira linha
    expect(naoParte($("[data-secao='adicionais']"))).toBe(false);
    expect($("[data-adicional-relatorio] [data-linha-fotos] [data-cabeca-adicional]")).not.toBeNull();
  });
});

describe("faixas Antes / Depois / demais", () => {
  it("na ordem, com título; a legenda que só repete a faixa sai, a escrita fica", () => {
    estatico(createElement(BlocoEquip, { b: bloco(), checklist: true, fotos: true }));
    expect($$("[data-faixa]").map((f) => f.getAttribute("data-faixa"))).toEqual(["antes", "depois", "outras"]);
    expect($$("[data-titulo-faixa]").map((t) => t.textContent)).toEqual(["Antes do serviço", "Depois do serviço", "Outras fotos"]);
    expect($$("[data-qtd-faixa]").map((t) => t.textContent)).toEqual(["(4)", "(3)", "(1)"]);
    const legendas = $$("figcaption").map((c) => c.textContent);
    expect(legendas).toEqual(["Filtro sujo", "Dreno desobstruído"]);
    expect($$("[data-faixa='depois'] figcaption")).toHaveLength(0);
  });

  it("sem antes nem depois, uma faixa só, chamada Fotos", () => {
    estatico(createElement(BlocoEquip, { b: bloco({ fotos: [foto("x1", null, "Dreno")] }), checklist: true, fotos: true }));
    expect($$("[data-titulo-faixa]").map((t) => t.textContent)).toEqual(["Fotos"]);
  });
});

describe("quebra de página que o Safari respeita", () => {
  it("na impressão, fotos em LINHAS de 4, cada linha um bloco (não grade) que não se parte", () => {
    estatico(createElement(BlocoEquip, { b: bloco(), checklist: true, fotos: true }));
    const linhas = $$("[data-linha-fotos]");
    // DOC-05: as faixas seguem nas mesmas linhas (antes 4 | depois 3 + outras 1), sem uma linha meio vazia por faixa
    expect(linhas.map((l) => $$("figure", l).length)).toEqual([4, 4]);
    for (const l of linhas) {
      expect(l.tagName).toBe("DIV");
      expect(naoParte(l)).toBe(true);
      // na tela a linha some (a grade da faixa decide as colunas); na impressão é um bloco com as fotos lado a lado
      expect(l.className).toContain("contents print:block");
      expect(l.className).not.toContain("grid");
      expect($$("div", l).some((d) => d.className.includes("print:flex"))).toBe(true);
    }
    for (const f of $$("figure")) expect(f.className).toContain("print:w-[calc((100%-1.5rem)/4)]");
    // nenhum avoid em figura solta dentro de grade (o que o Safari ignorava)
    expect($$("figure").some((f) => estilo(f).includes("break-inside"))).toBe(false);
  });

  it("o bloco inteiro do equipamento NÃO tem avoid; o cabeçalho vai preso aos primeiros itens do checklist", () => {
    estatico(createElement(BlocoEquip, { b: bloco(), checklist: true, fotos: true }));
    const eq = $("[data-equipamento]")!;
    expect(estilo(eq)).not.toContain("break-inside");
    const cab = $("[data-cabecalho-equipamento]")!;
    expect(estilo(cab)).toContain("break-after:avoid");
    expect(estilo(cab)).toContain("page-break-after:avoid");
    const inicio = cab.parentElement!;
    expect(inicio.hasAttribute("data-inicio-equipamento")).toBe(true);
    expect(naoParte(inicio)).toBe(true);
    expect($$("[data-item-relatorio]", inicio).map((i) => i.textContent)).toEqual(["Limpeza do filtroOK", "DrenoOK", "SerpentinaOK"]);
    // o resto do checklist segue fora do bloco do cabeçalho, sem repetir o título, e todos os itens aparecem uma vez
    expect($$("[data-item-relatorio]").map((i) => i.textContent!.replace(/OK$/, ""))).toEqual(["Limpeza do filtro", "Dreno", "Serpentina", "Gabinete", "Tensão"]);
    expect($$("[data-item-relatorio]").every((i) => naoParte(i))).toBe(true);
  });

  it("sem checklist (só fotos): o cabeçalho vai dentro do bloco da primeira linha de fotos, junto do título da faixa", () => {
    estatico(createElement(BlocoEquip, { b: bloco(), checklist: false, fotos: true }));
    const primeira = $("[data-linha-fotos]")!;
    expect($("[data-cabecalho-equipamento]", primeira)).not.toBeNull();
    expect($("[data-titulo-faixa]", primeira)!.textContent).toBe("Antes do serviço");
    expect($$("figure", primeira)).toHaveLength(4);
    expect($("[data-inicio-equipamento]")).toBeNull();
  });

  it("DOC-05: o título da faixa nunca sozinho: vai em cima da primeira foto dela, no mesmo bloco que não se parte", () => {
    estatico(createElement(BlocoEquip, { b: bloco(), checklist: true, fotos: true }));
    for (const t of $$("[data-titulo-faixa]")) {
      const figura = t.closest("figure")!;
      expect(figura.getAttribute("data-faixa")).toBeTruthy();
      expect(naoParte(figura.closest("[data-linha-fotos]")!)).toBe(true);
    }
    // a segunda linha começa com "Depois do serviço" e termina com "Outras fotos", cada título na sua primeira foto
    const segunda = $$("[data-linha-fotos]")[1];
    expect($$("figure", segunda).map((f) => f.getAttribute("data-faixa"))).toEqual(["depois", null, null, "outras"]);
    // as células sem título guardam a mesma altura (as fotos da linha alinhadas)
    expect($$("figure > p", segunda).every((p) => p.className.includes("h-7"))).toBe(true);
  });
});

describe("galeria em tela cheia", () => {
  it("toque abre a foto cheia com faixa e legenda; setas (botões e teclado) andam entre as fotos; Esc fecha", () => {
    montar(createElement(BlocoEquip, { b: bloco(), checklist: true, fotos: true }));
    const botoes = $$("[data-fotos] figure button");
    expect(botoes).toHaveLength(8);
    act(() => botoes[1].click());
    const cheia = () => $<HTMLImageElement>("[data-lightbox-foto]", document.body);
    const contador = () => $("[data-lightbox-contador]", document.body)!.textContent;
    const legenda = () => $("[data-lightbox-legenda]", document.body)!.textContent;
    expect(cheia()!.getAttribute("src")).toBe("/relatorio/atividade/a1/foto/fa.a1?t=T&tam=cheia");
    expect(contador()).toBe("2 de 8");
    expect(legenda()).toBe("Filtro sujo");
    expect($("[data-lightbox-detalhe]", document.body)!.textContent).toBe("Antes do serviço");

    tecla("ArrowRight");
    expect(cheia()!.getAttribute("src")).toContain("fa.a2");
    expect(legenda()).toBe("Antes do serviço"); // sem legenda própria: o nome da faixa
    act(() => $("[data-lightbox-proxima]", document.body)!.click());
    act(() => $("[data-lightbox-proxima]", document.body)!.click());
    expect(contador()).toBe("5 de 8");
    expect(legenda()).toBe("Depois do serviço");
    tecla("ArrowLeft");
    expect(cheia()!.getAttribute("src")).toContain("fa.a3");
    act(() => botoes[0].click());
    tecla("ArrowLeft"); // da primeira volta para a última
    expect(cheia()!.getAttribute("src")).toContain("fa.x0");
    expect(contador()).toBe("8 de 8");
    expect(legenda()).toBe("Dreno desobstruído");

    tecla("Escape");
    expect($("[data-lightbox]", document.body)).toBeNull();
  });

  it("R4: as fotos gerais da OS (até 60) em grade pequena, 6 por linha sem legenda embaixo; o toque amplia com a legenda", () => {
    const gerais = Array.from({ length: 60 }, (_, i) => foto(`g${i}`, null, i === 7 ? "Quadro elétrico" : "Foto do serviço"));
    montar(createElement(SecaoFotosServico, { fotos: gerais }));
    expect($("[data-secao='fotosServico'] h2")!.textContent).toContain("Fotos gerais da OS (60)");
    const linhas = $$("[data-secao='fotosServico'] [data-linha-fotos]");
    expect(linhas).toHaveLength(10);
    expect(linhas.every((l) => l.querySelectorAll("figure").length === 6 && naoParte(l))).toBe(true);
    expect($("[data-secao='fotosServico'] [data-fotos] > div")!.className).toContain("grid grid-cols-4 sm:grid-cols-6");
    expect($$("[data-secao='fotosServico'] figure")[0].className).toContain("print:w-[calc((100%-1.875rem)/6)]");
    expect($$("[data-secao='fotosServico'] figcaption")).toHaveLength(0);
    // a miniatura leve na grade; a foto cheia só ao ampliar
    expect($$("[data-secao='fotosServico'] img").every((i) => i.getAttribute("src")!.endsWith("tam=mini"))).toBe(true);
    const botoes = $$("[data-secao='fotosServico'] figure button");
    expect(botoes[7].getAttribute("title")).toBe("Quadro elétrico");
    act(() => botoes[7].click());
    expect($("[data-lightbox-foto]", document.body)!.getAttribute("src")).toBe("/relatorio/atividade/a1/foto/fa.g7?t=T&tam=cheia");
    expect($("[data-lightbox-contador]", document.body)!.textContent).toBe("8 de 60");
    expect($("[data-lightbox-legenda]", document.body)!.textContent).toBe("Quadro elétrico");
    tecla("Escape");
  });

  it("sem foto cheia (versão do escritório, data URL), abre a própria url", () => {
    montar(createElement(BlocoEquip, { b: bloco({ fotos: [{ url: "data:image/jpeg;base64,AAAA", legenda: "Dreno" }] }), checklist: true, fotos: true }));
    act(() => $("[data-fotos] figure button")!.click());
    expect($("[data-lightbox-foto]", document.body)!.getAttribute("src")).toBe("data:image/jpeg;base64,AAAA");
    // uma foto só: sem setas
    expect($("[data-lightbox-anterior]", document.body)).toBeNull();
    tecla("Escape");
  });
});
