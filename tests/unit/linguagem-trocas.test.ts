import { describe, expect, it } from "vitest";
// @ts-expect-error — ferramenta em .mjs, sem tipos
import { lerTabela, trocarFonte } from "../../scripts/linguagem/trocar.mjs";

/** O script das trocas de palavra (scripts/linguagem/trocar.mjs): só texto lido pela pessoa, igual do começo ao fim, uma vez */
const linha = (antigo: string, novo: string, onde = "*", exceto = "") => ({ grupo: "nomes", antigo, novo, onde: onde.split(" "), exceto: exceto.split(" ").filter(Boolean) });
const trocar = (fonte: string, tabela: unknown[], arquivo = "components/x.tsx") => trocarFonte(fonte, arquivo, tabela).fonte as string;

describe("trocas de palavra", () => {
  it("troca o texto entre aspas, em crase e na tela; o texto maior que só contém a palavra fica", () => {
    const f = 'const a = "Status"; const b = `Status: ${x}`; const c = <p>\n  Status\n</p>; const d = "Status da obra";';
    expect(trocar(f, [linha("Status", "Situação"), linha("Status: ", "Situação: ")]))
      .toBe('const a = "Situação"; const b = `Situação: ${x}`; const c = <p>\n  Situação\n</p>; const d = "Status da obra";');
  });

  it("não mexe em classe, data-*, import, tipo, comentário nem nome de variável", () => {
    const f = 'import x from "Status"; type T = "Status"; const Status = 1; // Status\nconst p = <p className="Status" data-a="Status" title="Status" />;';
    expect(trocar(f, [linha("Status", "Situação")])).toBe(f.replace('title="Status"', 'title="Situação"'));
  });

  it("vale só onde a linha diz, respeita a exceção, e a linha com o caminho vence a geral", () => {
    const f = 'const a = "Código";';
    expect(trocar(f, [linha("Código", "Número", "components/compras/")])).toBe(f);
    expect(trocar(f, [linha("Código", "Número", "components/compras/")], "components/compras/lista.tsx")).toContain("Número");
    expect(trocar(f, [linha("Código", "Número", "*", "components/x.tsx")])).toBe(f);
    expect(trocar(f, [linha("Código", "Número"), linha("Código", "SKU", "components/x.tsx")])).toContain("SKU");
    expect(trocar(f, [linha("Código", "Número")], "tests/unit/a.test.ts")).toBe(f);
  });

  it("rodar de novo não muda nada, nem quando o texto novo de uma linha é o antigo de outra", () => {
    const t = [linha("Status", "Situação"), linha("Situação", "Avisos")];
    const uma = trocar('const a = ["Status", "Situação"];', t);
    expect(uma).toBe('const a = ["Situação", "Avisos"];');
    expect(trocar(uma, t)).toBe(uma);
  });

  it("nunca toca nos arquivos travados (Inter, Itaú, webhook, nota)", () => {
    const f = 'const a = "Status";';
    for (const a of ["lib/bancos/inter.ts", "app/api/webhooks/x/route.ts", "lib/fiscal/plugnotas-api.ts"]) expect(trocar(f, [linha("Status", "Situação")], a)).toBe(f);
  });

  it("a tabela: toda linha completa, sem repetir o mesmo antigo no mesmo lugar, sem troca vazia", () => {
    const vistos = new Set<string>();
    for (const t of lerTabela() as { grupo: string; antigo: string; novo: string; onde: string[] }[]) {
      expect(["nomes", "erros"], t.antigo).toContain(t.grupo);
      expect(t.novo, t.antigo).not.toBe(t.antigo);
      for (const o of t.onde) { const k = `${o}\t${t.antigo}`; expect(vistos.has(k), k).toBe(false); vistos.add(k); }
    }
  });
});
