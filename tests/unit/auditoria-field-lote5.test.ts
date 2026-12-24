import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { rotuloDasOrigens } from "@/components/ordens/ordens-lista-client";

/** Auditoria de padrão Field, lote 5 (docs/os-field/auditoria/lote5.md) */
const ler = (a: string) => readFileSync(a, "utf8");

describe("auditoria Field, lote 5", () => {
  it("Solicitações: a etiqueta da Origem mostra o nome de cada origem, não o código", () => {
    expect(rotuloDasOrigens("PORTAL_CLIENTE,WHATSAPP")).not.toContain("_");
    expect(rotuloDasOrigens("PORTAL_CLIENTE,WHATSAPP").split(", ")).toHaveLength(2);
    expect(rotuloDasOrigens("")).toBe("");
  });

  it("Rotas: o Otimizador no alto da lista de Atividades (um clique, como no Field), fora do Mais ações", () => {
    const f = ler("components/atividades/atividades-lista-client.tsx");
    expect(f).not.toContain('{ id: "otimizador"');
    expect(f).toContain("filtros={<>{botaoOtimizador}<BotaoFiltros");
  });

  // 23/12, com o print da lista do Field: a linha tem o menu de ações dele (antes, só o Editar)
  it("PMOC: o menu de ações na linha, 25 por página e o rodapé do Field", () => {
    const p = ler("app/(dashboard)/pmoc/page.tsx");
    expect(p).toContain("<AcoesLinhaPmoc");
    expect(p).toContain('{ id: "acoes", titulo: "Ações", fixa: true, grudada: true, largura: 64');
    expect(p).toContain("lerPaginacao(sp, TAMANHO_OPERACIONAL)");
    expect(p).toContain('estilo="field" padrao={TAMANHO_OPERACIONAL}');
    const editor = ler("components/pmoc/pmoc-editor.tsx");
    expect(editor).toContain(">Criar cópia</ItemMenu>");
    expect(editor).toContain(">Inativar</ItemMenu>");
  });
});
