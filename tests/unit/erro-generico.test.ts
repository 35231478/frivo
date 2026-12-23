/**
 * Linguagem (7): o erro genérico da API chega ao toast com a frase da casa e o que fazer. A resposta da API não muda;
 * só o texto exibido.
 */
import { describe, expect, it } from "vitest";
import { textoDeErroParaTela } from "@/lib/ui/erro-generico";

describe("textoDeErroParaTela", () => {
  it("troca os genéricos, com ou sem ponto final e em qualquer caixa", () => {
    expect(textoDeErroParaTela("Não autorizado")).toBe("Sessão encerrada. Entre de novo.");
    expect(textoDeErroParaTela("Sem permissão.")).toBe("Sem permissão para esta ação. Fale com o administrador.");
    expect(textoDeErroParaTela("Módulo desativado")).toBe("Módulo inativo nesta empresa (Configurações › Módulos).");
    expect(textoDeErroParaTela("Erro no envio.")).toBe("Não foi possível enviar. Tente de novo.");
    expect(textoDeErroParaTela("erro inesperado")).toBe("Erro inesperado. Tente de novo.");
    expect(textoDeErroParaTela("Dados inválidos")).toBe("Dados inválidos. Confira os campos e tente de novo.");
    expect(textoDeErroParaTela("Não encontrada")).toBe("Registro não encontrado. Atualize a página.");
  });

  it("a mensagem que já diz o problema e a ação passa como veio", () => {
    expect(textoDeErroParaTela("OS não encontrada")).toBe("OS não encontrada");
    expect(textoDeErroParaTela("Informe o motivo.")).toBe("Informe o motivo.");
  });
});
