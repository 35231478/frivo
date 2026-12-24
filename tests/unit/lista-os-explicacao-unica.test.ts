/**
 * 17/12, OP M8: a lista de OS explicava três vezes o mesmo (o ⓘ do título, o aviso fixo da gaveta Filtros e o ⓘ do
 * período). A explicação fica só no ⓘ do título; o ⓘ do período fica só com os atalhos, e a gaveta sem aviso.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const tela = fs.readFileSync(path.join(__dirname, "../../components/ordens/ordens-lista-client.tsx"), "utf8");

describe("lista de OS: a explicação do período uma vez só", () => {
  it("só o ⓘ do título diz por quais datas a lista filtra e que as canceladas ficam fora", () => {
    expect(tela.match(/data agendada ou de execução/g)).toHaveLength(1);
    expect(tela.match(/[Cc]anceladas ficam fora/g)).toHaveLength(1);
    expect(tela).toMatch(/const AJUDA = "Abre com as OS criadas nos últimos 3 meses[^"]*data agendada ou de execução/);
  });

  it("a gaveta Filtros sem aviso fixo e o ⓘ do período só com os atalhos", () => {
    expect(tela).not.toMatch(/AVISO_(FILTROS|PERIODO)/);
    expect(tela).not.toMatch(/<GavetaFiltros[^>]*aviso=/);
    expect(tela).toContain('dica="Atalhos: ← → mudam o período, T volta para hoje."');
  });
});
