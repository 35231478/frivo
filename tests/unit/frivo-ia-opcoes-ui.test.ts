/** Frivo IA: os botões da dúvida (período de duas leituras, nome repetido) na resposta do chat. */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { OpcoesRespostaIA, opcoesDaResposta } from "@/components/ia/opcoes-resposta-ia";
import { opcoesDosResultados } from "@/lib/ia/duvida";

describe("opções da resposta", () => {
  const opcoes = [{ rotulo: "Janeiro de 2026", pergunta: "fluxo de janeiro de 2026" }, { rotulo: "Janeiro de 2027", pergunta: "fluxo de janeiro de 2027" }];

  it("um botão por opção, com altura de toque, e nada quando não há dúvida", () => {
    const html = renderToStaticMarkup(createElement(OpcoesRespostaIA, { opcoes, aoEscolher: () => {} } as any));
    expect(html.match(/<button/g)).toHaveLength(2);
    expect(html).toContain("Janeiro de 2027");
    expect(html).toContain("data-opcoes-ia");
  });

  it("só aceita do servidor o que tem rótulo e pergunta", () => {
    expect(opcoesDaResposta(opcoes)).toEqual(opcoes);
    expect(opcoesDaResposta(null)).toEqual([]);
    expect(opcoesDaResposta([{ rotulo: "x" }, 7, null])).toEqual([]);
  });

  it("entre clientes parecidos, o rótulo diz que falta escolher; nas outras dúvidas, não há rótulo", () => {
    const ver = (l: unknown) => renderToStaticMarkup(createElement(OpcoesRespostaIA, { opcoes: opcoesDaResposta(l), aoEscolher: () => {} } as any));
    const deClientes = opcoesDosResultados([{ escolher: "cliente", opcoes: ["Mercado Bom Preço (Cliente)", "Mercado Bom Preço Filial (Cliente)"] }]);
    expect(ver(deClientes)).toContain("Cliente: escolha entre os parecidos");
    expect(ver(opcoesDosResultados([{ escolher: "técnico", opcoes: ["Rafael Lima", "Rafael Souza"] }]))).not.toContain("data-rotulo-opcoes");
    expect(ver(opcoes)).not.toContain("data-rotulo-opcoes");
  });

  it("o nome do cadastro sai como texto, nunca como marcação", () => {
    const html = renderToStaticMarkup(createElement(OpcoesRespostaIA, { opcoes: [{ rotulo: "<script>x</script>", pergunta: "a" }], aoEscolher: () => {} } as any));
    expect(html).not.toContain("<script>");
  });
});
