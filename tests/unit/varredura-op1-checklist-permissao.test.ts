/**
 * Varredura do Operacional 1 (16/12), FR 7: "Veículos › Checklist" sozinha abre a tela de preencher.
 * O portão do middleware barrava /veiculos/checklist para quem não tem "Veículos › Visualizar", e a tela
 * escrita para "quem só preenche" nunca aparecia. Agora a página confere sozinha: Checklist OU Visualizar.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { montarPermissoes, moduloDaRota, portaoBarra } from "@/lib/permissoes";

describe("FR 7: o portão e a tela de preencher o checklist", () => {
  const soPreenche = montarPermissoes({ veiculos: ["checklist"] });
  const nada = montarPermissoes({});

  it("só /veiculos/checklist sai do portão; o resto da frota continua pedindo Veículos › Visualizar", () => {
    expect(moduloDaRota("/veiculos/checklist")).toBeNull();
    expect(moduloDaRota("/veiculos")).toBe("veiculos");
    expect(moduloDaRota("/veiculos/v1/editar")).toBe("veiculos");
    expect(moduloDaRota("/veiculos/checklist/x")).toBe("veiculos");
    expect(portaoBarra("/veiculos/checklist", soPreenche)).toBe(false);
    expect(portaoBarra("/veiculos", soPreenche)).toBe(true);
    expect(portaoBarra("/veiculos/v1/editar", soPreenche)).toBe(true);
  });

  it("a página barra quem não tem nem Checklist nem Visualizar, e a seta não leva à lista bloqueada", () => {
    const pagina = readFileSync("app/(dashboard)/veiculos/checklist/page.tsx", "utf8");
    expect(pagina).toContain('if (!podeVer && !pode(u.permissoes, "veiculos", "checklist", u.role)) redirect(destinoSemPermissao("/veiculos/checklist"));');
    expect(pagina).toContain('backHref={podeVer ? "/veiculos" : "/"}');
    // (sem permissão nenhuma, o portão já não decide: quem barra é a página)
    expect(portaoBarra("/veiculos/checklist", nada)).toBe(false);
  });
});
