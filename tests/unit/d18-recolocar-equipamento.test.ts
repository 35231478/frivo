/**
 * D-18 (decisão do Edione, 22/12): reativar o equipamento pergunta, com a caixa já marcada, "Recolocar nas OS futuras do
 * plano (N)"; inativar avisa de quantas OS futuras ele sai. Aqui: o recorte do plano por equipamento e as guardas.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { osTocadas, planoVazio, soDoEquipamento, type PlanoCronograma } from "@/lib/pmoc-cronograma";

const ler = (p: string) => readFileSync(p, "utf8");
const d = new Date("2027-01-10T12:00:00Z");

describe("D-18 — só o que falta para o equipamento reativado", () => {
  const plano: PlanoCronograma = {
    ...planoVazio(),
    criar: [
      { itemId: "i1", periodo: "2027-01", data: d, unidadeId: "u1", equipamentoIds: ["eqA", "eqB"] },
      { itemId: "i1", periodo: "2027-02", data: d, unidadeId: "u1", equipamentoIds: ["eqB"] },
    ],
    incluir: [
      { osId: "os1", atividadeId: "a1", itemId: "i1", periodo: "2027-03", data: d, equipamentoId: "eqA" },
      { osId: "os2", atividadeId: "a2", itemId: "i1", periodo: "2027-04", data: d, equipamentoId: "eqB" },
      { osId: "os1", atividadeId: "a1", itemId: "i2", periodo: "2027-03", data: d, equipamentoId: "eqA" },
    ],
    mover: [{ osId: "os9", atividadeId: "a9", de: "2027-01-10", para: d, execucaoIds: ["x"] }],
    cancelar: ["os8"],
  };

  it("a OS nova leva só o reativado; a OS em que ele entra conta uma vez; nada se move nem se cancela", () => {
    const p = soDoEquipamento(plano, "eqA");
    expect(p.criar).toEqual([{ itemId: "i1", periodo: "2027-01", data: d, unidadeId: "u1", equipamentoIds: ["eqA"] }]);
    expect(p.incluir.map((i) => i.osId)).toEqual(["os1", "os1"]);
    expect(p.mover).toEqual([]);
    expect(p.cancelar).toEqual([]);
    expect(osTocadas(p)).toBe(2);
  });

  it("equipamento que não falta em lugar nenhum: zero (o Reativar vai direto)", () => {
    expect(osTocadas(soDoEquipamento(plano, "eqZ"))).toBe(0);
  });

  it("o motivo de não gerar (plano em rascunho, vencido) passa adiante", () => {
    expect(soDoEquipamento(planoVazio("RASCUNHO" as never), "eqA").motivo).toBe("RASCUNHO");
  });
});

describe("D-18 — guardas", () => {
  it("o cronograma aplica só o recorte do equipamento e não atribui executor às outras OS", () => {
    const src = ler("lib/pmoc-cronograma-server.ts");
    expect(src).toMatch(/soEquipamento \? soDoEquipamento\(soCriar\(completo\), soEquipamento\)/);
    expect(src).toMatch(/if \(soEquipamento\) return r;/);
  });
  it("a prévia trata o equipamento como ativo; só planos ativos do mesmo cliente", () => {
    const src = ler("lib/pmoc-futuras-server.ts");
    expect(src).toMatch(/e\.id === equipamentoId \? \{ \.\.\.e, ativo: true \}/);
    expect(src).toMatch(/pmoc: \{ empresaId, ativo: true, clienteId: eq\.unidade\?\.clienteId/);
  });
  it("a rota exige Editar e recusa recolocar equipamento inativo", () => {
    const src = ler("app/api/equipamentos/[id]/recolocar/route.ts");
    expect(src.match(/exigirPermissao\("equipamentos", "editar"\)/g)?.length).toBe(2);
    expect(src).toMatch(/if \(!e\.ativo\) return NextResponse\.json\(\{ erro: "Reative o equipamento antes/);
  });
  it("o Reativar pergunta com a caixa marcada e a quantidade; inativar mantém o aviso de quantas OS futuras sai", () => {
    const src = ler("components/equipamentos/equipamento-ativo-botao.tsx");
    expect(src).toMatch(/useState\(true\)/);
    expect(src).toMatch(/Recolocar nas OS futuras do plano \(\{recolocar\.total\}\)/);
    expect(src).toMatch(/\/api\/equipamentos\/\$\{id\}\/impacto/);
    expect(ler("app/api/equipamentos/[id]/impacto/route.ts")).toMatch(/Sai de \$\{futuras\} ainda não/);
  });
});
