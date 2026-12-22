/**
 * App do gestor no celular, segunda rodada (docs/varredura/app-gestor-mapa.md). Achados do robô
 * (tests/robo/app-gestor.mjs) conferidos no aparelho e corrigidos no ponto comum, sem mudar o computador.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const ler = (f: string) => readFileSync(path.join(process.cwd(), f), "utf8");

describe("barra de ações fixa dos cadastros no celular", () => {
  it("abaixo do lg encosta no fim da área rolável (o pb-24 do main já separa da barra de baixo)", () => {
    const css = ler("app/globals.css");
    expect(css).toMatch(/@media \(max-width: 1023\.98px\) \{\s*\.sticky\[data-barra-acoes\] \{ bottom: 0; \}\s*\}/);
    // o main do celular reserva o espaço da barra de baixo: é ele que o sticky desconta
    expect(ler("app/(dashboard)/layout.tsx")).toMatch(/<main[^>]*overflow-y-auto[^>]* pb-24 /);
  });

  it("as barras que a regra alcança: veículo e equipamento (lg:bottom-4 continua no computador)", () => {
    for (const f of ["components/forms/veiculo-form.tsx", "components/forms/equipamento-form.tsx"]) {
      expect(ler(f)).toMatch(/className="sticky bottom-20 lg:bottom-4 z-20" data-barra-acoes/);
    }
  });
});
