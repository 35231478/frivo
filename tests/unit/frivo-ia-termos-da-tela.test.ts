/** Frivo IA: a fala comum vira o termo da tela (docs/glossario.md), e a abreviação de nome vira a palavra inteira. */
import { describe, expect, it } from "vitest";
import { doMesmoServico, noTermoDaTela, semAbreviacao } from "@/lib/ia/termos-da-tela";
import { acaoSemPedido } from "@/lib/ia/falhas";

describe("termos da tela", () => {
  it.each([
    ["falta gás na câmara fria", "falta fluido refrigerante na câmara fria"],
    ["fazer o laudo do chiller", "fazer o relatório técnico do chiller"],
    ["aferição de temperatura", "medição de temperatura"],
    ["conserto do aquecedor a gás", "conserto do aquecedor a gás"],
    ["Trocar o compressor", "Trocar o compressor"],
  ])("%s", (dito, certo) => expect(noTermoDaTela(dito)).toBe(certo));

  it.each([["sta clara", "santa clara"], ["bl b", "bloco b"], ["split sl 3", "split sala 3"], ["rest. sabor da serra", "restaurante sabor da serra"], ["Santa Clara", "Santa Clara"]])("%s: %s", (dito, certo) => expect(semAbreviacao(dito)).toBe(certo));

  it("o tipo de OS pelo mesmo serviço, sem inventar o que não há", () => {
    const tipos = ["Corretiva", "Higienização", "Preventiva"];
    expect(doMesmoServico("conserto", tipos, (x) => x)).toEqual(["Corretiva"]);
    expect(doMesmoServico("lavagem", tipos, (x) => x)).toEqual(["Higienização"]);
    expect(doMesmoServico("jardinagem", tipos, (x) => x)).toEqual([]);
  });

  it.each(["habre uma os pra santa clara", "abre um xamado na escola", "OS escola horizonte prev 18/12 8h ana", "manda a equipe alfa na padaria amanhã", "agenda uma aferição na padaria amanhã 7h"])("pedido de OS: %s", (f) => expect(acaoSemPedido("preparar_os", {}, [f])).toBeNull());
  it.each(["Como está a OS-103?", "OS 103 às 8h", "os clientes que devem", "quais os horários de amanhã 8h", "Resumo da OS-108", "ok"])("não é pedido: %s", (f) => expect(acaoSemPedido("preparar_os", {}, [f])).not.toBeNull());
});
