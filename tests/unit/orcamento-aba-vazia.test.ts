/**
 * Os dois textos apontados em 23/12: a aba Cobrança da OS de contrato leva a Contas a receber › Faturar o mês, e a aba
 * Cobrança do orçamento já aprovado não diz que a conta "nasce na aprovação" (que já passou).
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { semCobranca, semOs } from "@/lib/orcamentos/aba-vazia";

const ligado = { geraCobranca: true, financeiro: true, podeFaturar: true };
const comum = (status: string) => ({ tipo: "COMUM", status });
const RAIZ = path.resolve(__dirname, "../..");

describe("aba Cobrança do orçamento, vazia", () => {
  const frase = "Nenhuma cobrança gerada.";
  it("antes da aprovação segue a chave da empresa; aprovado manda faturar", () => {
    for (const s of ["RASCUNHO", "ENVIADO"]) {
      expect(semCobranca(comum(s), ligado)).toEqual({ frase, texto: "A conta a receber é criada na aprovação do orçamento." });
      expect(semCobranca(comum(s), { ...ligado, geraCobranca: false })).toEqual({ frase, texto: "Depois da aprovação, fature o orçamento para criar a conta a receber." });
    }
    // Quem não vê o Financeiro não lê "nenhuma cobrança" numa venda que pode ter
    expect(semCobranca(comum("APROVADO"), { ...ligado, podeFaturar: false, veFinanceiro: false }).frase).toMatch(/só no Financeiro/);
    expect(semCobranca(comum("APROVADO"), ligado)).toEqual({ frase, texto: "Fature o orçamento para criar a conta a receber." });
    expect(semCobranca(comum("APROVADO"), { ...ligado, podeFaturar: false })).toEqual({ frase, texto: "A conta a receber é criada quando o orçamento é faturado." });
  });

  it("cancelado, recusado, sem o Financeiro ou proposta de contrato: não promete conta nenhuma", () => {
    for (const s of ["CANCELADO", "REPROVADO"]) expect(semCobranca(comum(s), ligado)).toEqual({ frase });
    expect(semCobranca(comum("ENVIADO"), { ...ligado, financeiro: false })).toEqual({ frase });
    expect(semCobranca({ tipo: "PROPOSTA_CONTRATO", status: "APROVADO" }, ligado)).toEqual({ frase, texto: "A cobrança sai pelo contrato." });
  });

  it("aba OS: a mesma regra", () => {
    const os = "Nenhuma OS gerada.";
    expect(semOs(comum("ENVIADO"), { geraOs: true })).toEqual({ frase: os, texto: "A OS é criada na aprovação do orçamento." });
    expect(semOs(comum("ENVIADO"), { geraOs: false })).toEqual({ frase: os, texto: "Depois da aprovação, use Gerar OS." });
    expect(semOs(comum("CANCELADO"), { geraOs: true })).toEqual({ frase: os });
    expect(semOs({ tipo: "PROPOSTA_CONTRATO", status: "ENVIADO" }, { geraOs: true })).toEqual({ frase: os, texto: "As OS saem do contrato." });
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
