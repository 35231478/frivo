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

describe("ficha da OS e do orçamento no iPhone instalado", () => {
  it("OS: o painel soma a área segura no topo (o cabeçalho preso desconta só a margem) e no fim", () => {
    const c = ler("components/os/ficha/painel-os.tsx");
    expect(c).toMatch(/className="[^"]*p-4 sm:p-6 pt-\[calc\(1rem\+var\(--area-segura-topo\)\)\] sm:pt-\[calc\(1\.5rem\+var\(--area-segura-topo\)\)\] pb-\[calc\(1rem\+var\(--area-segura-baixo\)\)\] sm:pb-\[calc\(1\.5rem\+var\(--area-segura-baixo\)\)\][^"]*print:!p-0[^"]*"\s+data-painel-os-conteudo/);
  });
  it("orçamento: o topo branco desce abaixo do relógio e o conteúdo termina acima da barra de início", () => {
    const c = ler("components/orcamento/painel-orcamento.tsx");
    expect(c).toMatch(/<header className="shrink-0 flex items-center gap-3 px-4 sm:px-6 py-3 pt-\[calc\(0\.75rem\+var\(--area-segura-topo\)\)\] bg-white border-b border-surface-border" data-topo-orcamento>/);
    expect(c).toMatch(/className="flex-1 overflow-y-auto overscroll-contain p-6 pb-\[calc\(1\.5rem\+var\(--area-segura-baixo\)\)\]" data-conteudo-orcamento/);
  });
});

describe("camadas de tela cheia e folhas que sobem, no iPhone instalado", () => {
  it("foto ampliada: Baixar e Fechar abaixo do relógio; a legenda acima da barra de início", () => {
    const c = ler("components/ui/lightbox.tsx");
    expect(c).toMatch(/"fixed inset-0 flex flex-col bg-ink\/95 pt-\[var\(--area-segura-topo\)\] pb-\[var\(--area-segura-baixo\)\]"/);
  });
  it("ações em massa: a folha que sobe no celular termina acima da barra de início (no sm+, janela no meio)", () => {
    const c = ler("components/acoes-massa/barra.tsx");
    // No padrão das janelas (lib/ui/janela.ts) só o corpo rola; o painel guarda o espaço da barra de início
    expect(c).toMatch(/"relative bg-white w-full rounded-t-card sm:rounded-card border border-surface-border shadow-elevated max-h-\[92vh\] flex flex-col overflow-hidden pb-\[var\(--area-segura-baixo\)\] sm:pb-0"/);
    expect(c).toMatch(/className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 space-y-4" data-corpo-janela/);
  });
  it("solicitações da agenda: fim acima da barra de início; tela cheia (aceitando) abaixo do relógio; X com 44 px", () => {
    const c = ler("components/calendario/solicitacoes-gaveta.tsx");
    expect(c).toMatch(/"fixed z-50 bg-white flex flex-col shadow-2xl pb-\[var\(--area-segura-baixo\)\]"/);
    expect(c).toMatch(/aceitando \? "inset-0 h-\[100dvh\] rounded-none pt-\[var\(--area-segura-topo\)\]"/);
    expect(c).toMatch(/title="Fechar solicitações" className="p-1\.5 rounded-lg text-ink-muted hover:bg-surface-alt max-md:min-w-11 max-md:min-h-11 max-md:inline-flex max-md:items-center max-md:justify-center"/);
  });
});

describe("funil da lista de orçamentos no celular", () => {
  it("os contadores (Em aberto, Aprovados, Recusados, Total) descem para a linha de baixo, inteiros e roláveis", () => {
    const c = ler("components/orcamento/orcamentos-periodo.tsx");
    // antes: o período ocupava a faixa e os contadores ficavam com 19 px (cortados, sem como tocar)
    expect(c).toMatch(/<div className="flex items-center gap-2 min-w-0 max-md:flex-wrap" data-faixa-orcamentos>/);
    expect(c).toMatch(/<ContadoresLista contadores=\{contadores\} className="max-md:basis-full" \/>/);
  });
});
