/**
 * Reforma tributária: o IBS e a CBS da NFS-e são SÓ DESTAQUE no Frivo. Nenhum valor deles entra em total, fatura,
 * contas a receber ou boleto até o Edione e o contador decidirem se, a partir de 2027, o cliente paga esse valor.
 *
 * Fontes oficiais:
 *  - LC 214/2025, art. 12, § 2º, I: o montante do IBS e da CBS não integra a própria base de cálculo (tributo "por fora").
 *  - Anexo VI da NT 009 da NFS-e Nacional (anexovi-leiautesrn_rtc_ibscbs-v1-04-02-nt009.xlsx), aba "LEIAUTE DPS_NFS-e - RT",
 *    campo NFSe/infNFSe/IBSCBS/totCIBS/vTotNF, e aba "RN DPS_NFS-e", regra E1555: o vTotNF da NFS-e (gerado pela Sefin)
 *    é vLiq em 2026 e vLiq + vCBS + vIBSTot a partir de 2027 no regime regular; para o Simples com IBS/CBS pelo Simples
 *    (regApIBSCBSSN = 1), vTotNF = vLiq sempre.
 * Ou seja: o documento fiscal soma o IBS e a CBS ao total da nota a partir de 2027, mas cobrar isso do cliente é decisão
 * comercial e contábil pendente. Este teste trava o comportamento conservador.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { totaisDaNota } from "@/lib/nfse/totais-nota";

const RAIZ = path.resolve(__dirname, "../..");
const ALIQ = { ibsUf: 0.05, ibsMun: 0.05, cbs: 0.9 };

function arquivos(dir: string): string[] {
  const abs = path.join(RAIZ, dir);
  try { statSync(abs); } catch { return []; }
  return readdirSync(abs, { recursive: true, encoding: "utf8" })
    .filter((f) => /\.(ts|tsx)$/.test(f))
    .map((f) => path.join(dir, f).split(path.sep).join("/"));
}

describe("IBS/CBS: só destaque, nunca no valor cobrado", () => {
  it("o painel não tem total com o IBS e a CBS, e o líquido é o mesmo com ou sem eles", () => {
    const casos = [
      { valorServicos: 1000, valorDesconto: 0, aliquotaIss: 5, issRetido: false },
      { valorServicos: 3900, valorDesconto: 0, aliquotaIss: 5, issRetido: true },
      { valorServicos: 400, valorDesconto: 40, aliquotaIss: 5, issRetido: false, retencoes: [{ chave: "inss", rotulo: "INSS", aliquota: 11, valor: 39.6 }] },
    ];
    for (const c of casos) {
      const sem = totaisDaNota(c);
      const com = totaisDaNota({ ...c, ibscbs: { classTrib: "000001", destaca: true, aliquotas: ALIQ } });
      expect(com.ibscbs?.tipo).toBe("valores");
      expect(com.liquido).toBe(sem.liquido);
      expect(com.subtraem).toBe(sem.subtraem);
      expect(Object.keys(com).sort()).toEqual(Object.keys(sem).sort());
      expect(com).not.toHaveProperty("totalNota");
    }
  });

  it("só a tela fiscal, a emissão (que grava as alíquotas na nota) e a configuração usam os valores do IBS/CBS", () => {
    const usam = ["lib", "app", "components"].flatMap(arquivos)
      .filter((f) => /from "@\/lib\/nfse\/ibscbs-valores"/.test(readFileSync(path.join(RAIZ, f), "utf8")));
    expect(usam.sort()).toEqual([
      "app/api/fiscal/ibscbs-padrao/route.ts",
      "components/fiscal/nfse-notas.tsx",
      "components/fiscal/nota-layout.tsx",
      "lib/nfse/central-server.ts",
      "lib/nfse/emissao-server.ts",
      "lib/nfse/totais-nota.ts",
    ]);
  });

  it("financeiro, faturamento, bancos e boleto não falam de IBS/CBS", () => {
    const dinheiro = ["lib/financeiro", "lib/faturamento", "lib/bancos", "app/api/financeiro", "components/financeiro"].flatMap(arquivos)
      .concat(["lib/financeiro-server.ts", "lib/faturamento-os.ts"]);
    expect(dinheiro.length).toBeGreaterThan(20);
    const comIbsCbs = dinheiro.filter((f) => /ibscbs|ibs_?aliquota|cbs_?aliquota|cbsAliquota/i.test(readFileSync(path.join(RAIZ, f), "utf8")));
    expect(comIbsCbs).toEqual([]);
  });
});
