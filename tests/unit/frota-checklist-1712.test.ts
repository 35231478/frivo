/**
 * Varredura 16/12, rodada de 17/12 — Frota, checklist do veículo (correções que não mudam regra):
 *  - FR 5: a dica do checklist obrigatório apontava para "Veículos › Checklist › Diário", caminho que não existe;
 *    agora a tela de modelos tem o link para a tela "Checklist de veículo" (Preenchidos e Diário).
 *  - FR 11: o checklist preenchido é inativado (sai das listas, volta pela aba Inativos), então o botão, a confirmação,
 *    o aviso e a coluna dizem "Inativar" / "Inativado em" (docs/vocabulario.md: Excluir é apagar de vez).
 *    A validação diz "Modelo de checklist", não "Template".
 *  - FR 12: a explicação "veículo padrão × responsável" aparecia duas vezes (ⓘ e parágrafo); fica só no ⓘ.
 *    A ajuda da tela não fala em "conforme a permissão" e o atalho do CRLV perde o selo "Recomendado".
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { checklistPreenchidoSchema } from "@/lib/validations";

const ler = (p: string) => readFileSync(p, "utf8");

describe("17/12 — Frota: textos do checklist do veículo", () => {
  it("FR 5: nenhum texto aponta para o caminho que não existe; a tela de modelos leva aos preenchidos", () => {
    const config = ler("components/config/checklist-diario-config.tsx");
    expect(config).not.toContain("Veículos › Checklist › Diário");
    expect(config).not.toContain("app do técnico");
    expect(config).toContain('href="/veiculos/checklist?aba=preenchidos"');
    expect(config).toContain("data-link-preenchidos");
  });

  it("FR 12: a explicação do responsável × veículo padrão aparece uma vez só (no ⓘ)", () => {
    const config = ler("components/config/checklist-diario-config.tsx");
    expect(config.match(/\{DICA_RESPONSAVEL_X_PADRAO\}/g)).toHaveLength(1);
    expect(ler("app/(dashboard)/veiculos/checklist/page.tsx")).not.toContain("conforme a permissão");
    expect(ler("components/veiculos/crlv-por-foto.tsx")).not.toContain("Recomendado");
  });

  it("FR 11: checklist preenchido é inativado, não excluído", () => {
    const lista = ler("components/veiculos/checklists-preenchidos.tsx");
    expect(lista).not.toMatch(/Excluir|Excluído|excluído/);
    expect(lista).toContain('titulo: "Inativado em"');
    expect(lista).toContain("Inativar este checklist?");
  });

  it("FR 11: sem modelo, a mensagem diz 'Modelo de checklist'", () => {
    const r = checklistPreenchidoSchema.safeParse({ veiculoId: "v1", templateId: "" });
    expect(r.success).toBe(false);
    expect(JSON.stringify(r.error?.issues)).toContain("Modelo de checklist é obrigatório");
  });
});
