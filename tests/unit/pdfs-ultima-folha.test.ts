import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { readFileSync } from "node:fs";
import { C, MARGEM, type Desenho } from "@/lib/pdf/desenho";
import { documentoPadrao, timbre } from "@/lib/pdf/timbre";
import { comUltimaFolhaCheia, MINIMO_ULTIMA, pontoQueCede, type AjustesFolhas } from "@/lib/pdf/folhas";
import { CSS_APERTO } from "@/lib/documentos/folhas-impressao";

const empresa = { nome: "Clima Fictícia Ltda", cnpj: "11222333000181" };

/** Um documento de `n` seções curtas, com as letras usadas em cada tentativa */
async function documento(secoes: number, linhasPorSecao = 1) {
  const letras: number[][] = [], tentativas: AjustesFolhas[] = [];
  let ultimo!: Desenho;
  const pdf = await comUltimaFolhaCheia(async (ajustes) => {
    const doc = await PDFDocument.create(), p = await documentoPadrao(doc, empresa, "Teste", "23/12/2026", ajustes), { d } = p, usadas: number[] = [];
    const escrever = d.escrever.bind(d);
    d.escrever = (t, x, y, op = {}) => { usadas.push(op.tamanho ?? 10); escrever(t, x, y, op); };
    d.novaPagina(); timbre(p, "Teste");
    for (let i = 0; i < secoes; i++) { d.titulo(`Seção ${i + 1}`); d.paragrafo(Array.from({ length: linhasPorSecao }, () => "Texto").join("\n"), { tamanho: 9.5, depois: 14 }); }
    letras.push([...usadas]); tentativas.push(ajustes); ultimo = d;
    return { d, salvar: async () => { d.rodapes(d.paginas.length); return doc.save(); } };
  });
  return { folhas: (await PDFDocument.load(pdf)).getPageCount(), d: ultimo, letras, tentativas };
}

describe("a última folha dos PDFs do servidor", () => {
  it("com menos de um terço, aperta os espaços até caber numa folha a menos, sem mudar a letra", async () => {
    const r = await documento(16);
    expect(r.tentativas.length).toBeGreaterThan(1);
    expect(r.folhas).toBe(1);
    for (const l of r.letras) expect(l).toEqual(r.letras[0]);
  });
  it("cheia, ou de uma folha só, sai de primeira", async () => {
    expect((await documento(3)).tentativas).toHaveLength(1);
    expect((await documento(24)).tentativas).toHaveLength(1);
  });
  it("de 1 a 60 seções, a última folha nunca fica com menos de um terço", async () => {
    for (let n = 1; n <= 60; n++) {
      const { d, folhas } = await documento(n, 2), [m] = d.medidas();
      expect(m.folhas, `${n} seções`).toBe(folhas);
      if (m.folhas > 1) expect(m.ultima, `${n} seções`).toBeGreaterThanOrEqual(MINIMO_ULTIMA - 0.001);
    }
  }, 60_000);
  it("o bloco que cede é o que leva menos conteúdo; sem nenhum que chegue ao terço, o que mais aproxima", () => {
    const m = { folhas: 2, ultima: 0.1, penultima: 0.95 };
    expect(pontoQueCede({ ...m, pontos: [{ n: 1, ate: 0.3 }, { n: 2, ate: 0.6 }, { n: 3, ate: 0.7 }, { n: 4, ate: 0.9 }] })).toBe(3);
    expect(pontoQueCede({ ...m, pontos: [{ n: 1, ate: 0.3 }, { n: 4, ate: 0.8 }, { n: 5, ate: 0.9 }] })).toBe(4);
    expect(pontoQueCede({ ...m, pontos: [{ n: 1, ate: 0.3 }] })).toBeUndefined();
  });
  it("a caixa e a linha também contam como conteúdo da folha; o rodapé não", async () => {
    const doc = await PDFDocument.create(), { d } = await documentoPadrao(doc, empresa, "Teste", "23/12/2026");
    d.novaPagina(); d.novaPagina();
    d.caixa(MARGEM, d.topo, 100, 300, C.fundo);
    const antes = d.medidas()[0].ultima;
    expect(antes).toBeGreaterThan(MINIMO_ULTIMA);
    d.rodapes(2);
    expect(d.medidas()[0].ultima).toBe(antes);
  });
});

describe("a última folha na impressão do navegador", () => {
  it("o aperto só mexe em margem, recuo e distância entre linhas de grade, e só na impressão", () => {
    const regras = [...CSS_APERTO.matchAll(/\[data-aperto\][^{]*\{([^}]*)\}/g)].flatMap((m) => m[1].split(";").map((x) => x.split(":")[0].trim()).filter(Boolean));
    expect(regras.length).toBeGreaterThan(15);
    for (const r of regras) expect(r).toMatch(/^(padding|margin)-(top|bottom)$|^row-gap$/);
    expect(CSS_APERTO.trim().startsWith("@media print {")).toBe(true);
  });
  it.each([
    "app/(publico)/orcamento/[token]/imprimir/page.tsx", "app/(publico)/medicao/[token]/imprimir/page.tsx", "app/(publico)/pedido-compra/[token]/page.tsx",
    "app/(impressao)/licitacoes/[id]/proposta/page.tsx", "app/(impressao)/financeiro/contas-receber/[id]/recibo/page.tsx", "app/(impressao)/financeiro/contas-pagar/[id]/recibo/page.tsx",
    "app/(dashboard)/orcamentos/imprimir/page.tsx", "components/financeiro/folha-impressao.tsx",
  ])("%s é medido antes de imprimir", (f) => {
    const s = readFileSync(f, "utf8");
    expect(s).toContain("<EstiloFolha />");
    expect(s).toContain("data-folhas");
  });
});
