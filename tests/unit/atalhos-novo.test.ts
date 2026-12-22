/**
 * Atalhos de teclado do menu Novo (lib/atalhos/novo): N e a letra, só o que a pessoa pode criar, nada com o foco num
 * campo de texto nem com Ctrl/⌘/Alt (do navegador), e "?" abre a lista.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { ATALHOS_NOVO, ESPERA_ATALHO_MS, focoEmCampoDeTexto, itensNovoPermitidos, lerTecla, textoAtalho } from "@/lib/atalhos/novo";
import { HREF_NOVO } from "@/lib/dashboard/visao-geral";

const TODOS = ATALHOS_NOVO.map((a) => a.item);

describe("atalhos do Novo", () => {
  it("N e depois a letra abre o cadastro certo", () => {
    for (const a of ATALHOS_NOVO) {
      const n = lerTecla({ key: "n" }, null, 1000, TODOS);
      expect(n).toEqual({ esperando: 1000, acao: null });
      expect(lerTecla({ key: a.tecla.toUpperCase() }, n.esperando, 1500, TODOS)).toEqual({ esperando: null, acao: { tipo: "novo", item: a.item, href: HREF_NOVO[a.item] } });
    }
  });

  it("a segunda tecla depois do tempo, ou uma letra sem atalho, não faz nada", () => {
    expect(lerTecla({ key: "s" }, 1000, 1000 + ESPERA_ATALHO_MS + 1, TODOS).acao).toBeNull();
    expect(lerTecla({ key: "x" }, 1000, 1200, TODOS)).toEqual({ esperando: null, acao: null });
    expect(lerTecla({ key: "s" }, null, 1200, TODOS).acao).toBeNull(); // S sozinho é só uma letra
  });

  it("só o que a pessoa pode criar: sem nenhum, nem o N espera", () => {
    expect(lerTecla({ key: "p" }, 1000, 1100, ["os"]).acao).toBeNull();
    expect(lerTecla({ key: "n" }, null, 1000, []).esperando).toBeNull();
  });

  it("Ctrl, ⌘ e Alt são do navegador (Ctrl+N abre janela)", () => {
    expect(lerTecla({ key: "n", ctrlKey: true }, null, 1000, TODOS).esperando).toBeNull();
    expect(lerTecla({ key: "s", metaKey: true }, 1000, 1100, TODOS).acao).toBeNull();
    expect(lerTecla({ key: "s", altKey: true }, 1000, 1100, TODOS).acao).toBeNull();
  });

  it("? abre a lista de atalhos", () => {
    expect(lerTecla({ key: "?" }, null, 1000, TODOS).acao).toEqual({ tipo: "ajuda" });
  });

  it("com o foco num campo de texto a letra é texto; caixa de seleção e botão não", () => {
    expect(focoEmCampoDeTexto({ tagName: "INPUT", type: "text" })).toBe(true);
    expect(focoEmCampoDeTexto({ tagName: "INPUT" })).toBe(true);
    expect(focoEmCampoDeTexto({ tagName: "INPUT", type: "search" })).toBe(true);
    expect(focoEmCampoDeTexto({ tagName: "TEXTAREA" })).toBe(true);
    expect(focoEmCampoDeTexto({ tagName: "SELECT" })).toBe(true);
    expect(focoEmCampoDeTexto({ tagName: "DIV", isContentEditable: true })).toBe(true);
    expect(focoEmCampoDeTexto({ tagName: "INPUT", type: "checkbox" })).toBe(false);
    expect(focoEmCampoDeTexto({ tagName: "BUTTON" })).toBe(false);
    expect(focoEmCampoDeTexto(null)).toBe(false);
  });

  it("as permissões são as do botão Novo (o pode da tela já nega gravação ao somente leitura)", () => {
    const pode = (lista: string[]) => (m: string, a?: string) => lista.includes(`${m}.${a}`);
    expect(itensNovoPermitidos(pode(["ordens.criar", "orcamentos.criar"]), () => true)).toEqual(["os", "orcamento"]);
    expect(itensNovoPermitidos(pode(["ordens.criar", "orcamentos.criar"]), (m) => m !== "orcamentos")).toEqual(["os"]);
    expect(itensNovoPermitidos(pode(["financeiro.contasReceber", "financeiro.fluxoCaixa"]), () => true)).toEqual(["receber", "pagar"]);
    expect(itensNovoPermitidos(pode([]), () => true)).toEqual([]);
  });

  it("letras distintas, e o menu Novo e o layout do painel usam os atalhos", () => {
    expect(new Set(ATALHOS_NOVO.map((a) => a.tecla)).size).toBe(ATALHOS_NOVO.length);
    expect(ATALHOS_NOVO.map((a) => a.tecla)).not.toContain("n");
    expect(textoAtalho("os")).toBe("N S");
    expect(readFileSync("components/dashboard/novo-registro.tsx", "utf8")).toMatch(/textoAtalho\(id\)/);
    expect(readFileSync("app/(dashboard)/layout.tsx", "utf8")).toMatch(/<AtalhosTeclado \/>/);
  });
});
