/**
 * Faturar o mês (PR3): o menu Medições sai e os endereços antigos continuam abrindo.
 *  - /financeiro/medicoes sem filtro → aba Faturas de Contas a receber; com filtro → lista de faturas com o mesmo filtro
 *  - /financeiro/medicoes/... → /financeiro/faturas/... (next.config.ts, com a query)
 *  - na gestão é sempre "Fatura N"; "Medição" fica só no boletim que o cliente aprova
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { destinoMedicoesAntigo } from "@/lib/faturamento/fatura-detalhe";
import { rotuloDocumentoMedicao, rotuloMedicao } from "@/lib/faturamento/fatura";
import { ROTULO_ORIGEM_FILTRO } from "@/lib/financeiro/lista-receber";

const RAIZ = path.resolve(__dirname, "../..");
const ler = (rel: string) => readFileSync(path.join(RAIZ, rel), "utf8");

describe("endereços antigos de medições", () => {
  it("sem filtro vai para a aba Faturas; com filtro, para a lista de faturas com o mesmo filtro", () => {
    expect(destinoMedicoesAntigo({})).toBe("/financeiro/contas-receber?fatura=1");
    expect(destinoMedicoesAntigo({ busca: "", status: undefined })).toBe("/financeiro/contas-receber?fatura=1");
    expect(destinoMedicoesAntigo({ status: "PC_RECEBIDO", nota: "sem", mes: "2026-11" })).toBe("/financeiro/faturas?status=PC_RECEBIDO&nota=sem&mes=2026-11");
    expect(destinoMedicoesAntigo({ clienteId: ["c1", "c2"] })).toBe("/financeiro/faturas?clienteId=c1&clienteId=c2");
  });

  it("a página antiga só redireciona; as de dentro redirecionam no next.config.ts", async () => {
    expect(ler("app/(dashboard)/financeiro/medicoes/page.tsx")).toContain("redirect(destinoMedicoesAntigo(await searchParams))");
    for (const sub of ["[id]/page.tsx", "[id]/editar/page.tsx", "nova/page.tsx"]) {
      expect(existsSync(path.join(RAIZ, "app/(dashboard)/financeiro/medicoes", sub)), sub).toBe(false);
      expect(existsSync(path.join(RAIZ, "app/(dashboard)/financeiro/faturas", sub)), sub).toBe(true);
    }
    const config = (await import("../../next.config")).default as { redirects?: () => Promise<unknown[]> };
    expect(await config.redirects!()).toContainEqual({ source: "/financeiro/medicoes/:caminho+", destination: "/financeiro/faturas/:caminho+", permanent: false });
  });

  it("o menu não tem mais Medições; ninguém no painel aponta para /financeiro/medicoes (fora o sino, que redireciona)", () => {
    expect(ler("components/layout/sidebar.tsx")).not.toMatch(/financeiro\/medicoes|"Medições"/);
    for (const arq of ["components/medicao/medicao-acoes.tsx", "components/medicao/medicao-form.tsx", "components/fiscal/notas-central.tsx",
      "components/financeiro/faturamento-contratos-view.tsx", "lib/nfse/central.ts", "lib/financeiro/conta-receber-gestao.ts"]) {
      expect(ler(arq), arq).not.toContain("/financeiro/medicoes");
    }
  });
});

describe("rótulos", () => {
  it("na gestão é Fatura; o boletim impresso continua Medição", () => {
    expect(rotuloMedicao({ numero: "MED-31" })).toBe("Fatura 31");
    expect(rotuloDocumentoMedicao({ numero: "MED-31" })).toBe("Medição MED-31");
    expect(ROTULO_ORIGEM_FILTRO.MEDICAO).toBe("Fatura");
    const lista = ler("app/(dashboard)/financeiro/faturas/page.tsx");
    expect(lista).toContain('{ title: "Faturas" }');
    expect(lista).toContain("Nova fatura");
  });
});
