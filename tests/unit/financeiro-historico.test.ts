/**
 * Financeiro › Histórico (lib/financeiro/historico.ts): as regras puras. O texto de cada evento (e os que ficam de
 * fora, porque outro registro já é a linha deles), a busca sem acento nem maiúscula e a ordem da Data e hora.
 */
import { describe, expect, it } from "vitest";
import {
  ACAO_EVENTO_RECEITA, acaoDoEvento, entreAspas, filtrarHistorico, ordenarHistorico, USUARIO_FRIVO, type LinhaHistorico,
} from "@/lib/financeiro/historico";

const linha = (id: string, quando: string, o: Partial<LinhaHistorico> = {}): LinhaHistorico => ({
  id, fonte: "despesa-criada", quando, usuario: "Marina Duarte", acao: "Adicionou a despesa “Aluguel”", detalhe: null,
  valor: 100, sentido: "SAIDA", href: null, lado: "pagar", ...o,
});

describe("Histórico do financeiro: o texto da ação", () => {
  it("o verbo e o nome do lançamento entre aspas, como no Conta Azul", () => {
    expect(entreAspas("  Venda 1042 ")).toBe("“Venda 1042”");
    expect(acaoDoEvento("receber", "EDITADA", "Venda 1042")).toBe("Editou a receita “Venda 1042”");
    expect(acaoDoEvento("receber", "COBRANCA_ENVIADA", "Venda 1042")).toBe("Enviou a cobrança da receita “Venda 1042”");
    expect(acaoDoEvento("pagar", "EDITADA", "Aluguel")).toBe("Editou a despesa “Aluguel”");
    expect(acaoDoEvento("pagar", "CANCELADA", "Aluguel")).toBe("Cancelou a despesa “Aluguel”");
    expect(acaoDoEvento("pagar", "EXCLUIDA", "Aluguel")).toBe("Excluiu a despesa “Aluguel”");
  });

  it("os eventos que já têm linha por outro registro não viram linha (nada aparece duas vezes)", () => {
    for (const t of ["CRIADA", "RECEBIDA", "RECEBIMENTO_PARCIAL", "ESTORNADA"]) {
      expect(ACAO_EVENTO_RECEITA[t], t).toBeUndefined();
      expect(acaoDoEvento("receber", t, "x"), t).toBeNull();
    }
    expect(acaoDoEvento("pagar", "PAGA", "x")).toBeNull();
    expect(acaoDoEvento("receber", "QUALQUER", "x")).toBeNull();
  });
});

describe("Histórico do financeiro: busca e ordem", () => {
  const linhas = [
    linha("a", "2026-12-10T20:04:00.000Z", { usuario: "Edione Leite" }),
    linha("b", "2026-12-10T17:29:00.000Z", { usuario: null, acao: "Informou o recebimento da receita “Venda 236075”", detalhe: "Boleto pago" }),
    linha("c", "2026-12-10T17:29:00.000Z", { acao: "Editou a receita “Venda 236075”", detalhe: "Valor: R$ 7.500,00 → R$ 7.497,81" }),
  ];

  it("pesquisa no usuário (o Frivo também), na ação e no detalhe, sem acento nem maiúscula", () => {
    expect(filtrarHistorico(linhas, "").map((l) => l.id)).toEqual(["a", "b", "c"]);
    expect(filtrarHistorico(linhas, "edione").map((l) => l.id)).toEqual(["a"]);
    expect(filtrarHistorico(linhas, USUARIO_FRIVO.toUpperCase()).map((l) => l.id)).toEqual(["b"]);
    expect(filtrarHistorico(linhas, "236075").map((l) => l.id)).toEqual(["b", "c"]);
    expect(filtrarHistorico(linhas, "VALOR: r$ 7.500").map((l) => l.id)).toEqual(["c"]);
    expect(filtrarHistorico(linhas, "recebimento da RECEITA").map((l) => l.id)).toEqual(["b"]);
  });

  it("a mais recente primeiro; ao contrário com asc; no empate, o id na mesma direção", () => {
    expect(ordenarHistorico(linhas).map((l) => l.id)).toEqual(["a", "c", "b"]);
    expect(ordenarHistorico(linhas, "asc").map((l) => l.id)).toEqual(["b", "c", "a"]);
    expect(ordenarHistorico([...linhas].reverse()).map((l) => l.id)).toEqual(["a", "c", "b"]);
  });
});
