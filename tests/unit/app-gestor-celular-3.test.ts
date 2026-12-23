/**
 * App do gestor no celular, terceira rodada: contratos e PMOC, estoque, extrato, fluxo de caixa, conciliação e notas
 * (docs/varredura/app-gestor-mapa.md). Achados conferidos no aparelho e corrigidos no ponto comum, sem mudar o
 * computador: a área segura vale 0 fora do app instalado no iPhone.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const ler = (f: string) => readFileSync(path.join(process.cwd(), f), "utf8");

describe("tela cheia dos cadastros (Novo PMOC, orçamento, cadastros do operacional) no iPhone instalado", () => {
  const c = ler("components/ui/tela-cheia.tsx");
  it("a barra do título soma a área segura do topo: título e X abaixo do relógio, com os mesmos 64 px de barra", () => {
    expect(c).toMatch(/<header className="shrink-0 h-\[calc\(4rem\+var\(--area-segura-topo\)\)\] pt-\[var\(--area-segura-topo\)\] [^"]*" data-tela-cheia-barra>/);
  });
  it("o rodapé (Cancelar, Salvar) soma a área segura de baixo: acima da barra de início", () => {
    expect(c).toMatch(/<footer className=\{cn\("shrink-0 pb-\[var\(--area-segura-baixo\)\] [^"]*", !comRodape && "hidden"\)\} data-rodape-tela-cheia>/);
  });
  it("sem rodapé, o fim do corpo soma a área segura de baixo", () => {
    expect(c).toMatch(/cn\(FAIXA_TELA_CHEIA, "pt-4", comRodape \? "pb-4" : "pb-\[calc\(1rem\+var\(--area-segura-baixo\)\)\]"\)/);
  });
});

describe("painel de detalhes da conta (Contas a pagar e a receber) no iPhone instalado", () => {
  const c = ler("components/financeiro/detalhe/painel-detalhe.tsx");
  it("o cabeçalho (título e X) soma a área segura do topo", () => {
    expect(c).toMatch(/<header className=\{cn\("shrink-0 min-h-\[calc\(4rem\+var\(--area-segura-topo\)\)\] sm:h-\[calc\(4rem\+var\(--area-segura-topo\)\)\] py-2 pt-\[calc\(0\.5rem\+var\(--area-segura-topo\)\)\] sm:py-0 sm:pt-\[var\(--area-segura-topo\)\] /);
  });
  it("o rodapé usa a mesma área segura de baixo do resto do app", () => {
    expect(c).toMatch(/pb-\[max\(0\.75rem,var\(--area-segura-baixo\)\)\]/);
    expect(c).not.toMatch(/env\(safe-area-inset-bottom\)/);
  });
});

describe("cabeçalho fixo (Novo contrato) no celular", () => {
  it("o backdrop-blur leva também o -webkit-backdrop-filter, com o mesmo desfoque de 8 px do Tailwind", () => {
    expect(ler("app/globals.css")).toMatch(/\n\.backdrop-blur \{ -webkit-backdrop-filter: blur\(8px\); \}/);
    // O cabeçalho do contrato ficou opaco (#1402): nada aparece por trás dele em navegador nenhum
    expect(ler("components/forms/contrato-form.tsx")).toMatch(/sticky -top-4 sm:-top-6 z-30 [^"]*bg-surface-page border-b/);
  });
  it("no celular o cabeçalho gruda rente à barra do topo: sobe os 16 px do p-4 do main, sem faixa por onde o formulário aparece", () => {
    const c = ler("components/forms/contrato-form.tsx");
    expect(c).toMatch(/<div className="sticky -top-4 sm:-top-6 z-30 -mx-4 sm:-mx-6 px-4 sm:px-6 py-2\.5 sm:py-3 /);
    // o main do app tem p-4 no celular e sm:p-6 a partir do sm: o -top acompanha os dois
    expect(ler("app/(dashboard)/layout.tsx")).toMatch(/<main[^>]*className="[^"]*overflow-y-auto scroller-mobile p-4 sm:p-6 /);
  });
});

describe("menu Nova (Extrato, Fluxo de caixa, Competência) no celular", () => {
  const c = ler("components/financeiro/menu-novo-lancamento.tsx");
  it("as dicas de atalho Alt+R, Alt+D e Alt+T aparecem só no computador, que tem teclado", () => {
    const dicas = c.match(/<kbd className="[^"]*">Alt\+[RDT]<\/kbd>/g) ?? [];
    expect(dicas).toHaveLength(3);
    for (const d of dicas) expect(d).toMatch(/className="max-lg:hidden text-\[11px\] text-ink-subtle"/);
  });
});

describe("Mais filtros (Contas a receber e a pagar, Extrato, Medições, conta financeira) e o voltar do Android", () => {
  const c = ler("components/listagem/barra-filtros.tsx");
  it("com a lista aberta, o voltar do aparelho fecha só a lista, como no menu de ações (antes saía da tela)", () => {
    expect(c).toMatch(/import \{ registrarVoltar \} from "@\/components\/ui\/camadas";/);
    expect(c).toMatch(/const soltarVoltar = registrarVoltar\(\{ fechar: \(\) => setMenu\(false\) \}\);/);
    expect(c).toMatch(/return \(\) => \{ document\.removeEventListener\("mousedown", onDoc\); document\.removeEventListener\("keydown", onKey\); soltarVoltar\(\); \};/);
    // o mesmo padrão do menu de ações, que já fechava pelo voltar
    expect(ler("components/ui/menu-acoes.tsx")).toMatch(/registrarVoltar\(\{ fechar: \(\) => setAberto\(false\) \}\)/);
  });
});
