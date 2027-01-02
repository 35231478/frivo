/**
 * Lista de Atividades (24/12, aproveitamento da tela): com a largura real do Field, as colunas de fábrica somam no máximo o
 * que cabe em 1366 com a barra de rolagem do navegador, e nenhuma fica menor que o próprio conteúdo.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("Atividades: as colunas de fábrica cabem em 1366", () => {
  const tela = readFileSync("components/atividades/atividades-lista-client.tsx", "utf8");
  const inicio = tela.indexOf("colunas={[");
  const linhas = tela.slice(inicio, tela.indexOf("]}", inicio)).split("\n").filter((l) => /largura: /.test(l) && !l.includes("oculta: true"));
  // "largura: verConfirmacao ? 190 : 260": a primeira é a do dia aberto, com a coluna Confirmação
  const noDia = Object.fromEntries(linhas.map((l) => [/id: "(\w+)"/.exec(l)![1], Number(/largura: (?:verConfirmacao \? )?(\d+)/.exec(l)![1])]));
  const largura = Object.fromEntries(linhas.filter((l) => !l.includes('id: "confirmacao"')).map((l) => [/id: "(\w+)"/.exec(l)![1], Number(/largura: (?:verConfirmacao \? \d+ : )?(\d+)/.exec(l)![1])]));
  it("a soma cabe", () => {
    expect(Object.keys(largura)).toEqual(["sel", "identificador", "agendamento", "cliente", "localizacao", "situacao", "colaborador", "editar"]);
    expect(Object.values(largura).reduce((s, n) => s + n, 0)).toBeLessThanOrEqual(1239);
  });
  it("com a Confirmação à vista, a soma também cabe", () => {
    expect(noDia).toHaveProperty("confirmacao");
    expect(Object.values(noDia).reduce((s, n) => s + n, 0)).toBeLessThanOrEqual(1239);
  });
  it("a data com início e fim fica inteira numa linha", () => expect(largura.agendamento).toBeGreaterThanOrEqual(200));
});
