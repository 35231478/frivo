/**
 * Segunda rodada da varredura do app (22/12): o nome do "+" do Meu dia para o leitor de tela diz só o que a gaveta
 * tem. Quem só consulta OS não lança despesa (a fila recusa) e ouvia "Escanear etiqueta ou lançar despesa".
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { rotuloBotaoMais } from "@/components/tecnico/inicio-dia";

describe("rótulo do + do Meu dia", () => {
  it("diz só o que a gaveta oferece", () => {
    expect(rotuloBotaoMais({ qr: true, despesa: true, comissoes: false })).toBe("Escanear etiqueta ou lançar despesa");
    expect(rotuloBotaoMais({ qr: true, despesa: false, comissoes: false })).toBe("Escanear etiqueta");
    expect(rotuloBotaoMais({ qr: false, despesa: true, comissoes: true })).toBe("Lançar despesa ou ver comissões");
    expect(rotuloBotaoMais({ qr: true, despesa: true, comissoes: true })).toBe("Escanear etiqueta, lançar despesa ou ver comissões");
    expect(rotuloBotaoMais({ novaOs: true, qr: true, despesa: true, comissoes: false })).toBe("Nova OS, escanear etiqueta ou lançar despesa");
    expect(rotuloBotaoMais({ novaOs: true, qr: false, despesa: false, comissoes: false })).toBe("Nova OS");
  });

  it("o botão usa a regra (nada de rótulo fixo)", () => {
    const fonte = readFileSync(path.resolve(__dirname, "../../components/tecnico/inicio-dia.tsx"), "utf8");
    expect(fonte).not.toContain('aria-label="Escanear etiqueta ou lançar despesa"');
    expect(fonte).toContain("aria-label={rotuloBotaoMais(");
  });
});
