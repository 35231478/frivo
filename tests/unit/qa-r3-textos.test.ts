/**
 * QA rodada 3 — textos do faturamento:
 *  - QA-17: "OS OS-1271" não volta na fatura da OS, nas linhas da OS na medição do contrato, na discriminação da
 *    NFS-e, no pedido de compra e no fluxo de caixa;
 *  - QA-47: a previsão do contrato (texto "Contrato") mostra a categoria cadastrada com esse nome, sem "(sem cadastro)";
 *    a coluna Número da lista de medições mostra o número da medição (a fatura avulsa diz que é fatura no Tipo).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { discriminacaoPadrao } from "@/lib/nfse/nota";
import { categoriaDaConta } from "@/lib/financeiro/categoria";

const ler = (arq: string) => readFileSync(arq, "utf8");

describe("QA-17: o número da OS sem o prefixo dobrado", () => {
  it("discriminação da NFS-e: OS-1271, não OS OS-1271", () => {
    const g = { itens: [{ item: { descricao: "Manutenção", quantidade: 1, valorTotal: 900, servico: null } }] } as any;
    const texto = discriminacaoPadrao(g, { medicaoNumero: "MED-12", osNumeros: ["OS-1271", "OS-1272"] });
    expect(texto).toBe("Manutenção — R$ 900,00 | Ref.: Medição MED-12 · OS-1271, OS-1272");
    expect(texto).not.toContain("OS OS-");
  });
  it("fatura da OS, linhas da OS na medição do contrato, pedido de compra e fluxo de caixa usam rotuloDaOs", () => {
    for (const arq of ["lib/faturamento/faturar-server.ts", "lib/faturamento/medicao-contrato-server.ts", "components/compras/pedido-compra-documento.tsx", "app/(dashboard)/financeiro/fluxo-caixa/page.tsx"]) {
      const src = ler(arq);
      expect(src, arq).toContain("rotuloDaOs(");
      expect(src, arq).not.toMatch(/`OS \$\{(os|origem\.os)\.numero\}/);
      expect(src, arq).not.toContain("previsão da OS ${");
    }
  });
});

describe("QA-47: categoria do contrato e número da medição", () => {
  const CATS = [
    { id: "cat-ct", nome: "Contratos", cor: "#0EA5E9", ativo: true },
    { id: "cat-old", nome: "Serviços", cor: "#22C55E", ativo: false },
  ];
  it("sem vínculo, o texto gravado casa com a categoria do mesmo nome (sem acento, caixa ou plural)", () => {
    expect(categoriaDaConta({ categoria: "Contrato" }, CATS)).toEqual({ id: "cat-ct", nome: "Contratos", cor: "#0EA5E9", ativo: true, semCadastro: false });
    expect(categoriaDaConta({ categoria: "CONTRATOS" }, CATS)?.id).toBe("cat-ct");
    // Categoria inativa não é escolhida pelo nome; sem nenhuma, continua o texto, marcado
    expect(categoriaDaConta({ categoria: "Serviço" }, CATS)).toMatchObject({ id: null, nome: "Serviço", semCadastro: true });
    expect(categoriaDaConta({ categoria: "Contrato" }, [])).toMatchObject({ id: null, semCadastro: true });
    // O vínculo pelo id continua mandando
    expect(categoriaDaConta({ categoriaId: "cat-old", categoria: "Contrato" }, CATS)?.id).toBe("cat-old");
  });
  it("lista de medições: Número é o número da medição; a avulsa diz \"Fatura avulsa\" no Tipo", () => {
    const src = ler("app/(dashboard)/financeiro/medicoes/page.tsx");
    expect(src).not.toContain("`Fatura ${numeroFatura(m.numero)}`");
    expect(src).toContain('m.avulsa ? "Fatura avulsa" : LABELS_TIPO_MEDICAO[m.tipo]');
  });
});
