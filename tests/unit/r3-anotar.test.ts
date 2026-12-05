/**
 * Teste de campo 05/12, R3 (2): o botão flutuante "Anotar" cobria "Salvar"/"Inativar" no rodapé dos cadastros.
 * Regra pura: na posição padrão, o botão sobe acima da barra de ações que estiver embaixo dele.
 */
import { describe, expect, it } from "vitest";
import { alturaPadraoBotao, BASE_BOTAO, FOLGA_BARRA, reservaNoFim, SELETOR_BARRA_ACOES } from "@/lib/anotacoes/posicao-botao";

const JANELA = { w: 1366, h: 768 };
const BOTAO = { w: 110, h: 36 };
/** Barra presa do formulário de equipamento no desktop: lg:bottom-4, ~66 px de altura, na largura do conteúdo */
const barraForm = { top: 768 - 82, bottom: 768 - 16, left: 280, right: 1366 - 24 };

describe("alturaPadraoBotao", () => {
  it("sem barra: os 80 px de sempre", () => {
    expect(alturaPadraoBotao([], BOTAO, JANELA)).toBe(BASE_BOTAO);
  });

  it("barra presa do formulário embaixo do botão: sobe acima dela, com folga", () => {
    expect(alturaPadraoBotao([barraForm], BOTAO, JANELA)).toBe(82 + FOLGA_BARRA);
  });

  it("rodapé alto da gaveta (botões quebrando em duas linhas): sobe acima do rodapé", () => {
    const rodape = { top: 768 - 120, bottom: 768, left: 1366 - 710, right: 1366 };
    expect(alturaPadraoBotao([rodape], BOTAO, JANELA)).toBe(120 + FOLGA_BARRA);
  });

  it("barras empilhadas: sobe acima das duas", () => {
    const outra = { top: 768 - 130, bottom: 768 - 88, left: 900, right: 1366 };
    expect(alturaPadraoBotao([barraForm, outra], BOTAO, JANELA)).toBe(130 + FOLGA_BARRA);
  });

  it("barra fora do canto do botão, invisível ou longe dele não muda nada", () => {
    expect(alturaPadraoBotao([{ top: 700, bottom: 750, left: 0, right: 600 }], BOTAO, JANELA)).toBe(BASE_BOTAO);
    expect(alturaPadraoBotao([{ top: 0, bottom: 0, left: 0, right: 0 }], BOTAO, JANELA)).toBe(BASE_BOTAO);
    expect(alturaPadraoBotao([{ top: 100, bottom: 160, left: 300, right: 1366 }], BOTAO, JANELA)).toBe(BASE_BOTAO);
    // rodapé baixo da gaveta (72 px) não encosta no botão a 80 px
    expect(alturaPadraoBotao([{ top: 768 - 72, bottom: 768, left: 600, right: 1366 }], BOTAO, JANELA)).toBe(BASE_BOTAO);
  });

  it("a reserva do fim da página cobre o botão inteiro", () => {
    expect(reservaNoFim(BASE_BOTAO, 36)).toBe(80 + 36 + FOLGA_BARRA);
    expect(SELETOR_BARRA_ACOES).toContain("[data-rodape-acoes]");
    expect(SELETOR_BARRA_ACOES).toContain("[data-barra-acoes]");
  });
});
