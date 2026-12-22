/** "Emitir boleto" na fatura: a frase do resultado e o botão só com o banco ligado */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { textoBoletosDaFatura } from "@/components/medicao/medicao-acoes";

describe("boleto na fatura", () => {
  it("a frase diz o que saiu, o que já tinha e o e-mail que falhou", () => {
    expect(textoBoletosDaFatura({ emitidas: ["CR-1"], jaTinham: [], emailNaoSaiu: [] })).toBe("Boleto emitido: CR-1.");
    expect(textoBoletosDaFatura({ emitidas: ["CR-1", "CR-2"], jaTinham: ["CR-3"], emailNaoSaiu: ["CR-2: sem e-mail"] }))
      .toBe("Boletos emitidos: CR-1, CR-2. Já tinham boleto: CR-3. O e-mail não saiu (CR-2: sem e-mail): mande pela conta a receber.");
  });

  it("a tela da fatura só oferece emitir com o banco ligado e a permissão de contas a receber", () => {
    const s = readFileSync(path.resolve(__dirname, "../../components/medicao/medicao-acoes.tsx"), "utf8");
    expect(s).toContain('const podeEmitirBoleto = usePermissoes().pode("financeiro", "contasReceber");');
    expect(s).toContain("const emiteNoBanco = !!bancoAtivo && podeMexer && podeEmitirBoleto;");
    expect(s).toContain("data-emitir-boleto-fatura");
    const p = readFileSync(path.resolve(__dirname, "../../app/(dashboard)/financeiro/faturas/[id]/page.tsx"), "utf8");
    // O Inter (como sempre) ou o Itaú ligado
    expect(p).toContain("const bancoBoletoLigado = !!integracaoInter?.ativo || await adaptadorItau.ativo(empresaId);");
    expect(p).toContain("bancoAtivo={bancoBoletoLigado}");
  });
});
