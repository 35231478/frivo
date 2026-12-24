/**
 * Varredura do Operacional (16/12), vocabulário de docs/vocabulario.md: OS se cancela (não se inativa), a tela das
 * atividades por dia é a Agenda (não Calendário) e o botão que abre os filtros é "Filtros" em todas as telas.
 * O texto gravado no histórico da OS ("OS inativada (cancelada)") não muda: o portal o reconhece (lib/portal/linha-do-tempo).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const ler = (p: string) => readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("vocabulário nas telas do Operacional", () => {
  it.each([
    "components/calendario/gaveta-os.tsx",
    "app/api/ordens/[id]/route.ts",
    "lib/execucao/concluir-sem-equipamento.ts",
  ])("%s: OS cancelada, não inativada", (p) => {
    const s = ler(p);
    expect(s).not.toMatch(/\bOS inativada\b/);
    expect(s).toMatch(/OS cancelada/);
  });
  it("Agenda, não Calendário", () => {
    expect(ler("components/atividades/otimizador-rotas.tsx")).toContain("Reagendar é na Agenda ou na OS.");
    expect(ler("components/dashboard/secoes.tsx")).toContain("na agenda</Link>");
  });
  it("Mapa: a gaveta Filtros é a mesma da Linha do tempo", () => {
    expect(ler("components/mapa/mapa-client.tsx")).toMatch(/<FiltrarAtividades/);
    expect(ler("components/linha-do-tempo/linha-do-tempo.tsx")).toMatch(/<FiltrarAtividades/);
    expect(ler("components/listagem/filtros-atividades.tsx")).toMatch(/<GavetaFiltros/);
  });
  it("o histórico gravado segue o mesmo (o portal compara o texto)", () => {
    expect(readFileSync("lib/portal/linha-do-tempo.ts", "utf8")).toContain('ACAO_INATIVADA = "OS inativada (cancelada)"');
  });
});
