/**
 * Linguagem (7): o erro genérico da API chega ao toast com a frase da casa e o que fazer. A resposta da API não muda;
 * só o texto exibido.
 */
import { describe, expect, it } from "vitest";
import { textoDeErroParaTela } from "@/lib/ui/erro-generico";

describe("textoDeErroParaTela", () => {
  it("troca os genéricos, com ou sem ponto final e em qualquer caixa", () => {
    expect(textoDeErroParaTela("Acesso não autorizado. Entre de novo.")).toBe("Sessão encerrada. Entre de novo.");
    expect(textoDeErroParaTela("Sem permissão para esta ação. Fale com o administrador.")).toBe("Sem permissão para esta ação. Fale com o administrador.");
    expect(textoDeErroParaTela("Módulo desativado")).toBe("Módulo inativo nesta empresa (Configurações › Módulos).");
    expect(textoDeErroParaTela("E-mail não enviado. Tente de novo.")).toBe("Não foi possível enviar. Tente de novo.");
    expect(textoDeErroParaTela("erro inesperado")).toBe("Erro inesperado. Tente de novo.");
    expect(textoDeErroParaTela("Dados inválidos. Revise os campos e tente de novo.")).toBe("Dados inválidos. Confira os campos e tente de novo.");
    expect(textoDeErroParaTela("Registro não encontrado. Atualize a página.")).toBe("Registro não encontrado. Atualize a página.");
  });

  it("a mensagem que já diz o problema e a ação passa como veio", () => {
    expect(textoDeErroParaTela("OS não encontrada. Atualize a página.")).toBe("OS não encontrada. Atualize a página.");
    expect(textoDeErroParaTela("Informe o motivo.")).toBe("Informe o motivo.");
  });
});
