/**
 * Pontas soltas do escritório (05/12), PR 2, Financeiro: regras e estrutura (o comportamento com banco de verdade está
 * em pontas-soltas-pr2-financeiro-pg; as telas em pontas-soltas-pr2-financeiro-ui).
 *  - F3: a regra única do status pelo vencimento (A_RECEBER ↔ ATRASADO), usada pela edição e pelo lote;
 *  - F8: o card "Contas a pagar vencidas" com a condição do card "Vencidos" da lista;
 *  - F9: (o total da semana saiu com as abas do fluxo no F4; a regra da perda está no teste com banco);
 *  - F11: o link da NFS-e na gaveta com todo o período e as canceladas;
 *  - N4: os cards de contas a receber do painel só com link para quem tem a permissão.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { statusReceberPeloVencimento } from "@/lib/financeiro-server";

const RAIZ = path.resolve(__dirname, "../..");
const ler = (f: string) => readFileSync(path.join(RAIZ, f), "utf8");
/** "Agora": 15/11/2026, 23h30 em Brasília (já 16/11 em UTC) */
const AGORA = new Date("2026-11-16T02:30:00.000Z");
const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

describe("F3: status da conta a receber pelo vencimento", () => {
  it("atrasada adiada para hoje ou depois volta a A_RECEBER; vencimento passado é ATRASADO (dia de Brasília)", () => {
    expect(statusReceberPeloVencimento("ATRASADO", dia("2026-11-30"), AGORA)).toBe("A_RECEBER");
    expect(statusReceberPeloVencimento("ATRASADO", dia("2026-11-15"), AGORA)).toBe("A_RECEBER"); // vence hoje (ainda é 15 no Brasil)
    expect(statusReceberPeloVencimento("ATRASADO", dia("2026-11-14"), AGORA)).toBe("ATRASADO");
    expect(statusReceberPeloVencimento("A_RECEBER", dia("2026-11-14"), AGORA)).toBe("ATRASADO");
    expect(statusReceberPeloVencimento("A_RECEBER", "2026-11-20T00:00:00.000Z", AGORA)).toBe("A_RECEBER");
    expect(statusReceberPeloVencimento("ATRASADO", null, AGORA)).toBe("A_RECEBER"); // sem data não está vencida
  });

  it("os outros status não mudam por data", () => {
    for (const s of ["PREVISTO", "RECEBIDO", "CANCELADO", "PARCELADO", "PERDA", "RENEGOCIADO"]) {
      expect(statusReceberPeloVencimento(s, dia("2026-11-01"), AGORA)).toBe(s);
      expect(statusReceberPeloVencimento(s, dia("2026-12-01"), AGORA)).toBe(s);
    }
  });

  it("edição e lote usam a mesma regra (nada de regra paralela)", () => {
    const rota = ler("app/api/contas-receber/[id]/route.ts");
    expect(rota).toMatch(/statusReceberPeloVencimento\(d\.status \?\? existente\.status, novoVencimento\)/);
    const lote = ler("lib/financeiro/lote-server.ts");
    expect(lote).toMatch(/status: statusReceberPeloVencimento\(c\.status, dataNova\)/);
  });
});

describe("F8: 'Contas a pagar vencidas' do painel = card 'Vencidos' da lista", () => {
  it("a mesma condição (condCardPeriodoPagar) e o mesmo campo (saldo restante)", () => {
    const src = ler("lib/financeiro-server.ts");
    // Varredura 16/12: o painel conta pelo where da lista que o link abre (card Vencidos, todo o período)
    expect(src).toMatch(/contaPagar\.aggregate\(\{ where: naListaPagar\(f\.vencidoPagar\), _sum: \{ saldoRestante: true \}/);
    expect(ler("lib/financeiro/painel-links.ts")).toContain('vencidoPagar: { card: "VENCIDO", periodo: "todos" }');
    expect(src).not.toMatch(/contaPagar\.aggregate\(\{ where: \{ empresaId, status: "VENCIDO" \}/);
  });
});

describe("F11: link da NFS-e no detalhe da conta a receber", () => {
  it("abre a central em todo o período, que já mostra as canceladas", () => {
    const src = ler("components/financeiro/detalhe/detalhe-conta-receber.tsx"); // PR A: o painel do detalhe no lugar da gaveta
    expect(src).toMatch(/\/financeiro\/notas-fiscais\?q=\$\{encodeURIComponent\(n\.numero \?\? d\.numero\)\}&periodo=todos`/);
    // o parâmetro que a central lê (lib/nfse/central: período "todos" permitido); a cancelada aparece sem marcar nada
    const central = ler("lib/nfse/central.ts");
    expect(central).toMatch(/lerPeriodo\(sp, agora, \{ permitirTodos: true \}\)/);
    expect(central).toContain("a cancelada inclusive");
    expect(central).not.toContain("sp.cancelados");
  });
});

describe("N4: painel financeiro sem a permissão de contas a receber", () => {
  // 18/12: o Painel financeiro virou a Visão geral do Conta Azul. Sem Contas a receber, o lado "A receber" não é
  // consultado nem aparece, o Faturamento (que soma o recebido) some e o "Novo" não oferece a receita
  it("sem Contas a receber, nada de contas a receber no painel (nem número, nem link, nem a Nova receita)", () => {
    const servidor = ler("lib/dashboard/visao-geral-server.ts");
    expect(servidor).toContain('dadosReceberPagar(empresaId, { receber: podeVer("financeiro", "contasReceber") }, agora)');
    expect(servidor).toContain("ver.receber ? Promise.all(filtros.map(receber)) : null");
    expect(ler("components/dashboard/secoes.tsx")).toContain("{d.receber && <LadoReceberPagar");
    expect(ler("lib/dashboard/blocos.ts")).toMatch(/id: "faturamento",[^}]*fin\(p, r, "contasReceber"\)/);
    expect(ler("app/(dashboard)/financeiro/page.tsx")).toContain('receber: podeVer("financeiro", "contasReceber")');
    // a página de destino exige a mesma ação
    expect(ler("app/(dashboard)/financeiro/contas-receber/page.tsx")).toMatch(/"financeiro", "contasReceber"/);
  });
});
