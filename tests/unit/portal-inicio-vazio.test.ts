import { describe, expect, it } from "vitest";
import { oQueApareceNoInicio } from "@/lib/portal/inicio-vazio";

describe("o Início de quem ainda não tem nada", () => {
  it("diz o que vai aparecer, só do que o contato vê", () => {
    const tudo = { chamados: true, visitas: true, orcamentos: true, faturas: true };
    expect(oQueApareceNoInicio(tudo)).toBe("Chamados, visitas, orçamentos e faturas aparecem aqui.");
    expect(oQueApareceNoInicio({ ...tudo, orcamentos: false, faturas: false })).toBe("Chamados e visitas aparecem aqui.");
    expect(oQueApareceNoInicio({ chamados: true, visitas: false, orcamentos: false, faturas: false })).toBe("Chamados aparecem aqui.");
    expect(oQueApareceNoInicio({ chamados: false, visitas: false, orcamentos: false, faturas: false })).toBeUndefined();
  });
});
