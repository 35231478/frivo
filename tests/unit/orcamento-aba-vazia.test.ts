/**
 * Os dois textos apontados em 23/12: a aba Cobrança da OS de contrato leva a Contas a receber › Faturar o mês, e a aba
 * Cobrança do orçamento já aprovado não diz que a conta "nasce na aprovação" (que já passou).
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { textoSemCobranca, textoSemOs } from "@/lib/orcamentos/aba-vazia";

const ligado = { geraCobranca: true, financeiro: true, podeFaturar: true };
const comum = (status: string) => ({ tipo: "COMUM", status });
const RAIZ = path.resolve(__dirname, "../..");

describe("aba Cobrança do orçamento, vazia", () => {
  it("antes da aprovação segue a chave da empresa; aprovado manda faturar", () => {
    for (const s of ["RASCUNHO", "ENVIADO"]) {
      expect(textoSemCobranca(comum(s), ligado)).toBe("Nenhuma cobrança ainda. A conta a receber nasce sozinha na aprovação.");
      expect(textoSemCobranca(comum(s), { ...ligado, geraCobranca: false })).toBe("Nenhuma cobrança ainda. Depois da aprovação, fature o orçamento para criar a conta a receber.");
    }
    expect(textoSemCobranca(comum("APROVADO"), ligado)).toBe("Nenhuma cobrança ainda. Fature o orçamento para criar a conta a receber.");
    expect(textoSemCobranca(comum("APROVADO"), { ...ligado, podeFaturar: false })).toBe("Nenhuma cobrança ainda. A conta a receber é criada quando o orçamento é faturado.");
  });

  it("cancelado, recusado, sem o Financeiro ou proposta de contrato: não promete conta nenhuma", () => {
    for (const s of ["CANCELADO", "REPROVADO"]) expect(textoSemCobranca(comum(s), ligado)).toBe("Este orçamento não tem cobrança.");
    expect(textoSemCobranca(comum("ENVIADO"), { ...ligado, financeiro: false })).toBe("Este orçamento não tem cobrança.");
    expect(textoSemCobranca({ tipo: "PROPOSTA_CONTRATO", status: "APROVADO" }, ligado)).toBe("Nenhuma cobrança aqui. A cobrança sai pelo contrato.");
  });

  it("aba OS: a mesma regra", () => {
    expect(textoSemOs(comum("ENVIADO"), { geraOs: true })).toBe("Nenhuma OS ainda. Ela nasce sozinha quando o orçamento é aprovado.");
    expect(textoSemOs(comum("ENVIADO"), { geraOs: false })).toBe("Nenhuma OS ainda. Depois da aprovação, use Gerar OS.");
    expect(textoSemOs(comum("CANCELADO"), { geraOs: true })).toBe("Este orçamento não tem OS.");
    expect(textoSemOs({ tipo: "PROPOSTA_CONTRATO", status: "ENVIADO" }, { geraOs: true })).toBe("Nenhuma OS aqui. As OS saem do contrato.");
  });
});

it("a OS de contrato aponta para Faturar o mês, uma tela que existe; o caminho antigo saiu da tela e da mensagem", () => {
  const tela = readFileSync(path.join(RAIZ, "components/os/os-financeiro.tsx"), "utf8");
  const rota = readFileSync(path.join(RAIZ, "app/api/ordens/[id]/gerar-medicao-completa/route.ts"), "utf8");
  expect(tela).toContain('href="/financeiro/faturar"');
  expect(rota).toContain("Contas a receber › Faturar o mês");
  expect(tela + rota).not.toContain("Gerar mês");
  expect(existsSync(path.join(RAIZ, "app/(dashboard)/financeiro/faturar/page.tsx"))).toBe(true);
});
