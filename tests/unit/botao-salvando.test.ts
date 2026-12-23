/**
 * Internet lenta no celular (docs/varredura/app-gestor-mapa.md): o botão de salvar mostra "Salvando…" enquanto espera,
 * além do ícone girando e do botão desligado. No computador (lg para cima) o rótulo continua o mesmo.
 */
import { describe, expect, it } from "vitest";
import { createElement as h, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Button } from "@/components/ui/button";

const html = (props: { loading?: boolean; variant?: "primary" | "outline" | "secondary" | "success" }, ...filhos: ReactNode[]) => renderToStaticMarkup(h(Button, props, ...filhos));

describe("Button carregando", () => {
  it("botão de salvar: 'Salvando…' abaixo do lg, rótulo original no computador, aria-busy", () => {
    const t = html({ loading: true }, h("svg"), " Salvar");
    expect(t).toContain('aria-busy="true"');
    expect(t).toContain('<span class="lg:hidden" data-salvando="">Salvando…</span>');
    expect(t).toMatch(/<span class="max-lg:hidden contents">.*Salvar<\/span>/);
  });

  it("Cadastrar, Criar, Registrar e Salvar alterações também", () => {
    for (const r of ["Cadastrar veículo", "Criar orçamento", "Registrar", "Salvar alterações", "Salvar e continuar"]) {
      expect(html({ loading: true }, r)).toContain("Salvando…");
    }
  });

  it("outras ações carregando: só o ícone girando (não diz Salvando)", () => {
    for (const r of ["Consultar CNPJ", "Excluir", "Enviar convite de acesso"]) {
      const t = html({ loading: true }, r);
      expect(t).not.toContain("Salvando");
      expect(t).toContain(r);
    }
  });

  it("botão secundário (outline, secondary) carregando: só o ícone girando, para não repetir o Salvando… ao lado do principal", () => {
    for (const variant of ["outline", "secondary"] as const) {
      const t = html({ loading: true, variant }, "Salvar e continuar");
      expect(t).not.toContain("Salvando");
      expect(t).toContain('aria-busy="true"');
    }
    expect(html({ loading: true, variant: "success" }, "Salvar")).toContain("Salvando…");
  });

  it("parado: igual a antes", () => {
    const t = html({}, h("svg"), " Salvar");
    expect(t).not.toContain("Salvando");
    expect(t).not.toContain("aria-busy");
    expect(t).not.toContain("<span");
  });
});
