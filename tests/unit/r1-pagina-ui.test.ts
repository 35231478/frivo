// @vitest-environment happy-dom
/**
 * R1 (teste de campo 05/12) — as fotos do relatório na TELA e na impressão, num DOM de verdade:
 *  - foto inteira: moldura 4:3 com object-contain no fundo do tema (nada de h-32 object-cover);
 *  - faixas "Antes do serviço", "Depois do serviço" e as demais por último; a legenda que só repete a faixa sai;
 *  - impressão: linhas de 3 fotos, cada uma um bloco com break-inside/page-break-inside avoid; o bloco do equipamento
 *    sem avoid; o cabeçalho do equipamento preso ao primeiro conteúdo (checklist ou primeira linha de fotos);
 *  - visualizador: o toque abre a foto cheia, com a faixa, a legenda, setas (botões e teclado) e Esc.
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

describe("foto inteira, sem recorte", () => {
  it("moldura 4:3, object-contain, fundo do tema; nenhum object-cover nem altura fixa", () => {
    estatico(createElement(BlocoEquip, { b: bloco(), checklist: true, fotos: true }));
    const imgs = $$("[data-fotos] img");
    expect(imgs).toHaveLength(8);
    for (const img of imgs) {
      expect(img.className).toContain("object-contain");
      expect(img.className).not.toContain("object-cover");
      expect(img.className).not.toMatch(/\bh-32\b/);
      expect(img.parentElement!.className).toContain("aspect-[4/3]");
      expect(img.parentElement!.className).toContain("bg-surface-alt");
    }
    expect(el.innerHTML).not.toMatch(/#[0-9a-f]{3,6}\b/i); // nenhuma cor escrita à mão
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
    expect(imgs.every((i) => i.className.includes("object-contain") && !i.className.includes("object-cover"))).toBe(true);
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
  it("fotos em LINHAS de 3, cada linha um bloco (não grade) que não se parte", () => {
    estatico(createElement(BlocoEquip, { b: bloco(), checklist: true, fotos: true }));
    const linhas = $$("[data-linha-fotos]");
    expect(linhas.map((l) => $$("figure", l).length)).toEqual([3, 1, 3, 1]); // antes 4 = 3+1, depois 3, outras 1
    for (const l of linhas) {
      expect(l.tagName).toBe("DIV");
      expect(naoParte(l)).toBe(true);
      expect(l.className).not.toContain("grid");
      expect($("div.flex", l)).not.toBeNull();
    }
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
    expect($$("figure", primeira)).toHaveLength(3);
    expect($("[data-inicio-equipamento]")).toBeNull();
  });

  it("o título da faixa nunca sozinho: vai no bloco da primeira linha dela", () => {
    estatico(createElement(BlocoEquip, { b: bloco(), checklist: true, fotos: true }));
    for (const t of $$("[data-titulo-faixa]")) {
      expect(t.parentElement!.hasAttribute("data-linha-fotos")).toBe(true);
      expect(estilo(t)).toContain("break-after:avoid");
    }
  });
});

describe("visualizador da foto cheia", () => {
  it("toque abre a foto cheia com faixa e legenda; setas (botões e teclado) andam entre as fotos; Esc fecha", () => {
    montar(createElement(BlocoEquip, { b: bloco(), checklist: true, fotos: true }));
    const botoes = $$("[data-fotos] figure button");
    expect(botoes).toHaveLength(8);
    act(() => botoes[1].click());
    const cheia = () => $<HTMLImageElement>("[data-foto-cheia]", document.body);
    expect(cheia()!.getAttribute("src")).toBe("/relatorio/atividade/a1/foto/fa.a1?t=T&tam=cheia");
    expect($("[data-modal] h3", document.body)!.textContent).toBe("Antes do serviço · 2 de 8");
    expect($("[data-legenda-visualizador]", document.body)!.textContent).toBe("Filtro sujo");

    tecla("ArrowRight");
    expect(cheia()!.getAttribute("src")).toContain("fa.a2");
    expect($("[data-legenda-visualizador]", document.body)!.textContent).toBe(""); // sem legenda própria: a faixa já está no título, não se repete embaixo
    act(() => $("[data-foto-proxima]", document.body)!.click());
    act(() => $("[data-foto-proxima]", document.body)!.click());
    expect($("[data-modal] h3", document.body)!.textContent).toBe("Depois do serviço · 5 de 8");
    tecla("ArrowLeft");
    expect(cheia()!.getAttribute("src")).toContain("fa.a3");
    act(() => botoes[0].click());
    tecla("ArrowLeft"); // da primeira volta para a última
    expect(cheia()!.getAttribute("src")).toContain("fa.x0");
    expect($("[data-modal] h3", document.body)!.textContent).toBe("Outras fotos · 8 de 8");

    tecla("Escape");
    expect($("[data-visualizador-foto]", document.body)).toBeNull();
  });

  it("R4: as fotos gerais da OS (até 60) em grade pequena, 6 por linha sem legenda embaixo; o toque amplia com a legenda", () => {
    const gerais = Array.from({ length: 60 }, (_, i) => foto(`g${i}`, null, i === 7 ? "Quadro elétrico" : "Foto do serviço"));
    montar(createElement(SecaoFotosServico, { fotos: gerais }));
    expect($("[data-secao='fotosServico'] h2")!.textContent).toContain("Fotos gerais da OS (60)");
    const linhas = $$("[data-secao='fotosServico'] [data-linha-fotos]");
    expect(linhas).toHaveLength(10);
    expect(linhas.every((l) => l.querySelectorAll("figure").length === 6 && naoParte(l))).toBe(true);
    expect($$("[data-secao='fotosServico'] figure")[0].className).toContain("w-[calc((100%-1.875rem)/6)]");
    expect($$("[data-secao='fotosServico'] figcaption")).toHaveLength(0);
    // a miniatura leve na grade; a foto cheia só ao ampliar
    expect($$("[data-secao='fotosServico'] img").every((i) => i.getAttribute("src")!.endsWith("tam=mini"))).toBe(true);
    const botoes = $$("[data-secao='fotosServico'] figure button");
    expect(botoes[7].getAttribute("title")).toBe("Quadro elétrico");
    act(() => botoes[7].click());
    expect($("[data-foto-cheia]", document.body)!.getAttribute("src")).toBe("/relatorio/atividade/a1/foto/fa.g7?t=T&tam=cheia");
    expect($("[data-modal] h3", document.body)!.textContent).toBe("Fotos · 8 de 60");
    expect($("[data-legenda-visualizador]", document.body)!.textContent).toBe("Quadro elétrico");
    tecla("Escape");
  });

  it("sem foto cheia (versão do escritório, data URL), abre a própria url", () => {
    montar(createElement(BlocoEquip, { b: bloco({ fotos: [{ url: "data:image/jpeg;base64,AAAA", legenda: "Dreno" }] }), checklist: true, fotos: true }));
    act(() => $("[data-fotos] figure button")!.click());
    expect($("[data-foto-cheia]", document.body)!.getAttribute("src")).toBe("data:image/jpeg;base64,AAAA");
    expect($("[data-foto-anterior]", document.body)!.hasAttribute("disabled")).toBe(true);
  });
});
