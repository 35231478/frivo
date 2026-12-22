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

describe("ficha sobre a lista (OS, orçamento) no iPhone instalado", () => {
  it("o painel soma a área segura no topo e embaixo; na impressão, sem espaço", () => {
    const c = ler("components/listagem/painel-sobre-lista.tsx");
    expect(c).toMatch(/data-painel-lista-conteudo/);
    expect(c).toMatch(/className="[^"]*p-4 sm:p-6 pt-\[calc\(1rem\+var\(--area-segura-topo\)\)\] sm:pt-\[calc\(1\.5rem\+var\(--area-segura-topo\)\)\] pb-\[calc\(1rem\+var\(--area-segura-baixo\)\)\] sm:pb-\[calc\(1\.5rem\+var\(--area-segura-baixo\)\)\][^"]*print:!p-0/);
  });
});

describe("chips de quem executa (nova OS, gerar OS, editar atividade) no celular", () => {
  const c = ler("components/os/seletor-tecnicos.tsx");
  it("o X de remover tem 44 px de toque abaixo do lg (no computador, o mesmo ícone de antes)", () => {
    expect(c).toMatch(/aria-label=\{`Remover \$\{t\?\.nome\}`\} className="p-0\.5 rounded text-ink-subtle hover:text-atrasado max-lg:min-w-11 max-lg:min-h-11 max-lg:-my-2 max-lg:-mr-1 max-lg:inline-flex max-lg:items-center max-lg:justify-center"/);
  });
  it("o Tornar responsável tem 44 px de altura de toque abaixo do lg", () => {
    expect(c).toMatch(/data-tornar-responsavel\s+className="text-\[11px\] font-medium px-1\.5 py-0\.5 rounded text-ink-muted hover:text-ink hover:bg-surface-alt max-lg:min-h-11 max-lg:-my-2 max-lg:inline-flex max-lg:items-center"/);
  });
  it("as linhas de chips ganham folga vertical abaixo do lg, para os toques não se cobrirem", () => {
    expect(c).toMatch(/<ul className="flex flex-wrap gap-1\.5 max-lg:gap-y-3" data-tecnicos-escolhidos>/);
  });
});
