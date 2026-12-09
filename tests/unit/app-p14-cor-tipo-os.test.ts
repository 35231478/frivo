// @vitest-environment happy-dom
/**
 * P-14 (aprovada pelo Edione em 08/12): a cor do tipo de OS sem verde, vermelho e âmbar (cores do estado no app).
 *  - a paleta permitida (lib/os/cor-tipo-os › PALETA_TIPO_OS) não tem nenhuma cor proibida e passa 3:1 sobre o branco;
 *  - a família pelo matiz: vermelho, âmbar, verde, verde-água; cinza e os outros matizes passam;
 *  - o app mostra o tipo antigo numa cor proibida já na cor do de-para (a mesma que o UPDATE grava) e o permitido
 *    como está;
 *  - os tipos de fábrica (empresa nova), a semente e a demo de vendas usam a paleta, e as cores antigas de fábrica caem
 *    exatamente nas novas pelo de-para.
 */
import { readFileSync } from "node:fs";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import {
  CROMA_NEUTRO, DE_PARA_FAMILIA, PALETA_TIPO_OS, canais, corPermitidaTipoOs, ehCorHex, familiaProibida, matizECroma,
} from "@/lib/os/cor-tipo-os";
import { TIPOS_OS_PADRAO } from "@/lib/empresa/padroes";
import { corDoTipo, identidadeDaOs } from "@/lib/tecnico/linha-os";
import { contraste, corDado, status } from "@/lib/ui/tokens";
import { TIPOS_OS as TIPOS_OS_DEMO } from "@/scripts/vendas/demo-dados";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const naPaleta = (c: string) => PALETA_TIPO_OS.some((p) => p.cor.toLowerCase() === c.toLowerCase());

describe("a paleta do tipo de OS", () => {
  it("sete cores, com nome, sem repetir, nenhuma de família proibida e todas com 3:1 ou mais sobre o branco", () => {
    expect(PALETA_TIPO_OS.map((p) => p.nome)).toEqual(["Azul", "Petróleo", "Marinho", "Roxo", "Fúcsia", "Rosa", "Cinza"]);
    expect(new Set(PALETA_TIPO_OS.map((p) => p.cor.toLowerCase())).size).toBe(7);
    for (const p of PALETA_TIPO_OS) {
      expect(familiaProibida(p.cor), p.nome).toBeNull();
      expect(corPermitidaTipoOs(p.cor), p.nome).toBe(p.cor);
      expect(contraste(p.cor, "#FFFFFF"), p.nome).toBeGreaterThanOrEqual(3);
    }
  });

  it("as cores de estado do app (Normal, Atenção, Parado) ficam fora da paleta e são proibidas", () => {
    for (const c of [status.ok.DEFAULT, status.atencao.DEFAULT, status.atrasado.DEFAULT, corDado.verde, corDado.ambar, corDado.vermelho, corDado.amarelo]) {
      expect(naPaleta(c), c).toBe(false);
      expect(familiaProibida(c), c).not.toBeNull();
    }
  });

  it("o de-para leva cada família a uma cor da paleta", () => {
    expect(DE_PARA_FAMILIA).toEqual({ vermelho: "#BE185D", ambar: "#A21CAF", verde: "#0E7490", "verde-agua": "#1E3A8A" });
    for (const c of Object.values(DE_PARA_FAMILIA)) expect(naPaleta(c), c).toBe(true);
  });
});

describe("a família da cor, pelo matiz", () => {
  it.each([
    ["#ef4444", "vermelho"], ["#B42318", "vermelho"], ["#dc2626", "vermelho"], ["#e11d48", "vermelho"], ["#f00", "vermelho"],
    ["#f59e0b", "ambar"], ["#B45309", "ambar"], ["#A16207", "ambar"], ["#f97316", "ambar"], ["#eab308", "ambar"],
    ["#22c55e", "verde"], ["#15803D", "verde"], ["#10b981", "verde"], ["#84cc16", "verde"], ["#0f0", "verde"],
    ["#0d9488", "verde-agua"], ["#14b8a6", "verde-agua"], ["#0F766E", "verde-agua"],
  ])("%s é %s", (cor, familia) => {
    expect(familiaProibida(cor)).toBe(familia);
  });

  it.each(["#3b82f6", "#8b5cf6", "#06b6d4", "#0EA5E9", "#0E7490", "#4338CA", "#BE185D", "#db2777", "#475569", "#abc", "#000000", "#ffffff", "#00ffff"])(
    "%s passa (outro matiz ou cinza)", (cor) => {
      expect(familiaProibida(cor)).toBeNull();
    });

  it("as divisas das faixas: 15, 70, 165, 180 e 345 graus caem na faixa de cima", () => {
    expect(matizECroma(canais("#ff6937")!).matiz).toBe(15);
    expect(familiaProibida("#ff6937")).toBe("ambar");
    expect(matizECroma(canais("#d7ff0f")!).matiz).toBe(70);
    expect(familiaProibida("#d7ff0f")).toBe("verde");
    expect(matizECroma(canais("#37ffcd")!).matiz).toBe(165);
    expect(familiaProibida("#37ffcd")).toBe("verde-agua");
    expect(matizECroma(canais("#00ffff")!).matiz).toBe(180);
    expect(familiaProibida("#00ffff")).toBeNull();
    expect(matizECroma(canais("#ff3769")!).matiz).toBe(345);
    expect(familiaProibida("#ff3769")).toBe("vermelho");
  });

  it("abaixo do croma neutro é cinza, mesmo puxando para o verde", () => {
    expect(CROMA_NEUTRO).toBe(39);
    expect(familiaProibida("#5a8060")).toBeNull(); // croma 38
    expect(familiaProibida("#5a8160")).toBe("verde"); // croma 39
  });

  it("texto que não é cor: sem família e sem cor na tela", () => {
    for (const c of ["red", "red; background:url(x)", "#12", "#1234567", "", null, undefined]) {
      expect(ehCorHex(c)).toBe(false);
      expect(familiaProibida(c)).toBeNull();
      expect(corPermitidaTipoOs(c)).toBeNull();
    }
  });
});

describe("a cor que o app mostra (enquanto o UPDATE não roda)", () => {
  it("a permitida fica como está (sem espaços, na caixa gravada); a proibida vira a do de-para; o alfa não salva a proibida", () => {
    expect(corPermitidaTipoOs(" #3B82F6 ")).toBe("#3B82F6");
    expect(corPermitidaTipoOs("#abc")).toBe("#abc");
    expect(corPermitidaTipoOs("#22c55e")).toBe("#0E7490");
    expect(corPermitidaTipoOs("#EF4444")).toBe("#BE185D");
    expect(corPermitidaTipoOs("#f59e0b")).toBe("#A21CAF");
    expect(corPermitidaTipoOs("#0d9488")).toBe("#1E3A8A");
    expect(corPermitidaTipoOs("#22c55e80")).toBe("#0E7490");
  });

  it("corDoTipo (a linha do Meu dia, da Agenda e o topo da OS) segue a mesma regra", () => {
    expect(corDoTipo("#22c55e")).toBe("#0E7490");
    expect(corDoTipo("#0EA5E9")).toBe("#0EA5E9");
    const id = identidadeDaOs({ tipoOs: { nome: "Manutenção Corretiva", cor: "#ef4444" }, titulo: "x", cliente: "C", unidade: "U", endereco: "E", equipamentos: 1 }, { verDados: true });
    expect(id.cor).toBe("#BE185D");
  });

  let raiz: Root | null = null;
  afterEach(() => { act(() => raiz?.unmount()); raiz = null; document.body.innerHTML = ""; });

  it("a barra do tipo antigo verde sai em Petróleo; a do tipo azul, como está", async () => {
    const { BarraTipo } = await import("@/components/tecnico/identidade-os");
    const el = document.createElement("div");
    document.body.appendChild(el);
    raiz = createRoot(el);
    await act(async () => {
      raiz!.render(createElement("div", null,
        createElement(BarraTipo, { cor: corDoTipo("#22c55e") }),
        createElement(BarraTipo, { cor: corDoTipo("#3b82f6") })));
    });
    expect([...document.querySelectorAll("[data-barra-tipo]")].map((b) => b.getAttribute("data-cor-tipo"))).toEqual(["#0E7490", "#3b82f6"]);
  });
});

describe("os tipos de fábrica e as sementes", () => {
  it("empresa nova: os seis tipos de fábrica na paleta, cada um numa cor", () => {
    expect(TIPOS_OS_PADRAO.map((t) => [t.nome, t.cor])).toEqual([
      ["Instalação", "#1D4ED8"], ["Manutenção Preventiva", "#0E7490"], ["Manutenção Corretiva", "#BE185D"],
      ["Visita Técnica", "#6D28D9"], ["PMOC", "#1E3A8A"], ["Orçamento/Vistoria", "#A21CAF"],
    ]);
    for (const t of TIPOS_OS_PADRAO) expect(naPaleta(t.cor), t.nome).toBe(true);
    expect(new Set(TIPOS_OS_PADRAO.map((t) => t.cor)).size).toBe(TIPOS_OS_PADRAO.length);
  });

  it("as cores antigas de fábrica caem, pelo de-para, na cor nova do mesmo tipo (a empresa antiga fica igual à nova)", () => {
    const antigas: Record<string, string> = { "Manutenção Preventiva": "#22c55e", "Manutenção Corretiva": "#ef4444", PMOC: "#0d9488", "Orçamento/Vistoria": "#f59e0b" };
    for (const [nome, antiga] of Object.entries(antigas)) {
      expect(corPermitidaTipoOs(antiga), nome).toBe(TIPOS_OS_PADRAO.find((t) => t.nome === nome)!.cor);
    }
    // Instalação (#3b82f6) e Visita Técnica (#8b5cf6) já eram permitidas: ficam como estão
    expect(corPermitidaTipoOs("#3b82f6")).toBe("#3b82f6");
    expect(corPermitidaTipoOs("#8b5cf6")).toBe("#8b5cf6");
  });

  it("a demo de vendas usa só a paleta", () => {
    for (const t of TIPOS_OS_DEMO) expect(naPaleta(t.cor), t.nome).toBe(true);
  });

  it("a semente (prisma/seed.ts) tira as cores dos tokens, sem hex de verde, vermelho e âmbar", () => {
    const src = readFileSync("prisma/seed.ts", "utf8");
    const bloco = src.slice(src.indexOf("const tiposOs = ["), src.indexOf("];", src.indexOf("const tiposOs = [")));
    expect(bloco).not.toMatch(/#[0-9a-f]{6}/i);
    expect(bloco.match(/cor: corDado\.(\w+)/g)).toEqual([
      "cor: corDado.azul", "cor: corDado.rosa", "cor: corDado.azulForte", "cor: corDado.roxo", "cor: corDado.fucsia", "cor: corDado.marinho",
    ]);
  });
});
