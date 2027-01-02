/** Capacidade em HP e kW: guardada como a etiqueta traz, sem converter; as contas em BTU/h e TR não a leem errado. */
import { describe, expect, it } from "vitest";
import { exemploCapacidade, separarCapacidade, unidadeDaCapacidade, UNIDADES_CAPACIDADE } from "@/lib/equipamento/capacidade";
import { formatarCapacidade } from "@/lib/equipamento-descricao";
import { capacidadeCurta } from "@/lib/equipamento/rotulo-sala";
import { lerCapacidade } from "@/lib/importacao/entidades";
import { totalTr } from "@/lib/arts/art";
import { capacidadeBtuh as btuhPmoc } from "@/lib/pmoc-ambientes";
import { capacidadeDoc } from "@/lib/pmoc-documento";
import { capacidadeBtuh as btuhObra } from "@/lib/projetos/sugestao";
import { capacidadeEmBtu } from "@/lib/tecnico/tipo-sugestao";
import { btuDe, externaDaEtiqueta, externaDoForm, formDaExterna } from "@/lib/tecnico/unidade-externa";
import { capacidadeDita, equipamentoNaFala } from "@/lib/ia/equipamento-dito";

describe("capacidade em HP e kW", () => {
  it("as unidades do cadastro e o exemplo de cada uma", () => {
    expect([...UNIDADES_CAPACIDADE]).toEqual(["BTU/h", "TR", "HP", "kW"]);
    expect(UNIDADES_CAPACIDADE.map(exemploCapacidade)).toEqual(["Ex.: 12.000", "Ex.: 5", "Ex.: 10", "Ex.: 28"]);
    expect([unidadeDaCapacidade("kw"), unidadeDaCapacidade("btu"), unidadeDaCapacidade(null)]).toEqual(["kW", "BTU/h", "BTU/h"]);
  });

  it("separa o número da unidade; o que não dá para separar fica inteiro", () => {
    expect(separarCapacidade("10 HP")).toEqual({ valor: "10", unidade: "HP" });
    expect(separarCapacidade("28kw")).toEqual({ valor: "28", unidade: "kW" });
    expect(separarCapacidade("12.000 BTU/h")).toEqual({ valor: "12.000", unidade: "BTU/h" });
    expect(separarCapacidade("7.000 kcal/h")).toEqual({ valor: "7.000 kcal/h", unidade: "BTU/h" });
  });

  it("aparece como está, nunca convertida", () => {
    expect(["10 HP", "10hp", "28,5 kW", "7.5 TR", "48000"].map(formatarCapacidade)).toEqual(["10 HP", "10 HP", "28,5 kW", "7,5 TR", "48.000 BTU/h"]);
    expect([capacidadeCurta("10 HP"), capacidadeDoc("28 kW")]).toEqual(["10 HP", "28 kW"]);
  });

  it("as contas em BTU/h e TR deixam de fora, sem ler 10 HP como 10 BTU/h", () => {
    for (const ler of [btuhPmoc, btuhObra, capacidadeEmBtu, btuDe]) expect([ler("10 HP"), ler("28 kW")]).toEqual([null, null]);
    expect(totalTr(["60.000 BTU/h", "10 HP"])).toEqual({ tr: 5, semCapacidade: 1 });
  });

  it("planilha, etiqueta da condensadora, formulário do app e fala", () => {
    expect([lerCapacidade("10 hp"), lerCapacidade("28,5 KW")]).toEqual([{ valor: "10 HP" }, { valor: "28,5 kW" }]);
    expect(lerCapacidade("60").erro).toContain("Escreva BTU, TR, HP ou kW");
    expect(externaDaEtiqueta({ capacidade_valor: "28", capacidade_unidade: "kW" })).toEqual({ capacidade: "28 kW" });
    const f = formDaExterna({ capacidade: "10 HP" } as never);
    expect([f.capacidade, f.unidadeCap, externaDoForm(f).capacidade]).toEqual(["10", "HP", "10 HP"]);
    expect(equipamentoNaFala("um VRF de 10 hp").capacidade).toBe(true);
    expect(capacidadeDita("10 hp", "VRF" as never)).toBe("10 HP");
  });
});
