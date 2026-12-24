/**
 * Ficha do PMOC e ficha da obra (24/12): quatro campos por linha, como na ficha do cliente e do colaborador, e as listas de
 * dentro repartem a largura entre as colunas, em vez de deixar toda a sobra em uma só.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const ler = (p: string) => readFileSync(p, "utf8");
const bloco = (s: string, de: string, ate: string) => { const i = s.indexOf(de); expect(i).toBeGreaterThan(-1); return s.slice(i, s.indexOf(ate, i)); };
const naOrdem = (s: string, partes: string[]) => { const o = partes.map((p) => s.indexOf(p)); expect(o.every((x) => x > -1)).toBe(true); expect(o).toEqual([...o].sort((a, b) => a - b)); };

describe("ficha do PMOC", () => {
  const f = ler("components/pmoc/pmoc-editor.tsx");
  it("dados gerais: nome e vigência na primeira linha, cliente e local na segunda", () => {
    const s = bloco(f, '<FormSection title="Dados gerais">', "</FormSection>");
    naOrdem(s, ["<FormGrid cols={4}>", 'label="Nome do PMOC"', 'label="Data de início"', 'label="Data de expiração"', "<FormGrid>", 'label="Cliente"', 'label="Local"']);
  });
  it("responsável técnico: o cadastrado, o nome e o registro na mesma linha, sem perder campo", () => {
    const s = bloco(f, '<FormSection title="Responsável técnico e ART">', "</FormSection>");
    naOrdem(s, ["<FormGrid cols={4}>", 'label="Responsável técnico cadastrado"', 'label="Nome do responsável técnico"', 'label="Registro (CREA/CFT/CRT)"', "<FormGrid>", 'label="ART"', 'label="Arquivo da ART"']);
  });
});

describe("ficha da obra", () => {
  it("a obra e a etapa editam na gaveta grande, com quatro campos por linha", () => {
    const obra = ler("components/projetos/projeto-gaveta.tsx"), etapa = ler("components/projetos/projeto-etapas.tsx");
    for (const s of [obra, etapa]) { expect(s).toContain('tamanho="grande"'); expect(s.match(/<FormGrid cols=\{4\}>/g)).toHaveLength(1); }
    naOrdem(obra, ['label="Título"', 'label="Cliente"', 'label="Local"', 'label="Responsável"', 'label="Início previsto"', 'label="Fim previsto"', 'label="Valor fechado (R$)"']);
    naOrdem(etapa, ['label="Nome"', 'label="Peso (%)"', 'label="Gerar OS"', 'label="Início"', 'label="Fim"', 'label="Quem executa"', 'label="Tipo de OS"', 'label="Quantidade prevista"', 'label="Unidade"', 'label="Valor no contrato (R$)"', 'label="Avanço manual (%)"', 'label="Motivo do ajuste"']);
  });
  it("o cabeçalho e a linha das listas têm as mesmas colunas", () => {
    for (const [arq, grade] of [["projeto-aditivos", "lg:grid-cols-[1fr_1fr_2fr_1fr_1fr]"], ["projeto-medicoes", "2xl:grid-cols-[minmax(0,2fr)_4rem_repeat(5,minmax(0,1fr))_minmax(0,1.2fr)]"]]) {
      expect(ler(`components/projetos/${arq}.tsx`).split(grade)).toHaveLength(3);
    }
    expect(ler("components/projetos/projeto-medicoes.tsx").split("lg:grid-cols-[1fr_1.5fr_1fr_1fr_1fr]")).toHaveLength(4);
  });
});
