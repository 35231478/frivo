/**
 * O padrão dos PDFs feitos no servidor (docs/varredura/pdfs.md): o timbre com a empresa, o total na folha da última
 * linha, "Página X de Y" em cada folha e nada cortado com reticências.
 */
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { cartasDeReajustePdf, type CartaReajuste } from "@/lib/contratos/carta-reajuste-pdf";
import { desenharTabela } from "@/lib/relatorios/tabela-exportar";
import type { RelatorioTabela } from "@/lib/relatorios/tabela";
import { trechosDoPdf } from "./pdf-texto-util";

const EMPRESA = { nome: "Clima Fictícia Refrigeração Ltda", nomeFantasia: "Clima Fictícia", cnpj: "11222333000181", telefone: "6533334444", email: "contato@ficticia.example.com", cidade: "Cuiabá", estado: "MT", logo: null };
const AGORA = new Date("2026-12-23T14:30:00-03:00");

/** O texto de cada folha: a folha sai sozinha num PDF para ler */
async function folhas(bytes: Uint8Array): Promise<string[]> {
  const doc = await PDFDocument.load(bytes), saida: string[] = [];
  for (let i = 0; i < doc.getPageCount(); i++) {
    const uma = await PDFDocument.create();
    uma.addPage((await uma.copyPages(doc, [i]))[0]);
    saida.push((await trechosDoPdf(await uma.save())).join("\n"));
  }
  return saida;
}
const carta = (n: number, numero = "CTR-0012"): CartaReajuste => ({
  numero, cliente: "Mercado Exemplo Ltda", documento: "12345678000195", endereco: "Avenida Brasil, 500", indice: "IPCA", percentual: 4.62, aniversario: { mes: 1, ano: 2027 }, inicioContrato: "2026-01-10",
  valorAtual: 1000, valorNovo: 1046.2, valeDesde: { mes: 2, ano: 2027 }, primeiroVencimento: "2027-02-10", periodicidade: "MENSAL", pedeAceite: true,
  itens: Array.from({ length: n }, (_, i) => ({ descricao: `Serviço ${i + 1}`, de: 10, para: 10.46 })),
});

describe("carta de reajuste", () => {
  it("de 2 a 45 serviços: o total com o último serviço, a despedida com o nome da empresa e a página em todas", async () => {
    for (let n = 2; n <= 45; n++) {
      const f = await folhas(await cartasDeReajustePdf(EMPRESA, [carta(n)], AGORA));
      const total = f.findIndex((t) => t.includes("R$ 1.046,20") && t.includes("Valor atual\nR$ 1.000,00\nValor novo") && new RegExp(`Serviço ${n}\\n`).test(t));
      expect(total, `${n} serviços`).toBeGreaterThanOrEqual(0);
      expect(f.find((t) => t.includes("Atenciosamente,")), `${n} serviços`).toMatch(/Atenciosamente,\nClima Fictícia/);
      f.forEach((t, i) => expect(t, `${n} serviços`).toContain(`Página ${i + 1} de ${f.length}`));
    }
  });

  it("várias cartas num arquivo: cada uma com o seu número e a sua contagem de páginas", async () => {
    const f = await folhas(await cartasDeReajustePdf(EMPRESA, [carta(0, "CTR-1"), carta(0, "CTR-2")], AGORA));
    expect(f).toHaveLength(2);
    for (const [i, n] of ["CTR-1", "CTR-2"].entries()) {
      expect(f[i]).toContain(`Reajuste do contrato ${n} · Clima Fictícia · CNPJ 11.222.333/0001-81`);
      expect(f[i]).toContain("Página 1 de 1");
    }
  });
});

describe("relatório em tabela", () => {
  const relatorio = (n: number): RelatorioTabela => ({
    titulo: "Compras por fornecedor", arquivo: "compras", filtros: ["Período: dezembro de 2026"],
    secoes: [
      { titulo: "Compras por fornecedor", colunas: [{ titulo: "Fornecedor" }, { titulo: "Total", tipo: "valor" }], linhas: [
        ...Array.from({ length: n }, (_, i) => ({ celulas: [`Fornecedor ${i + 1}`, 10] })), { estilo: "total" as const, celulas: ["Total do período", n * 10] }] },
      { titulo: "Sem fornecedor", colunas: [{ titulo: "Data" }], linhas: [] },
    ],
  });
  it("de 1 a 60 linhas: o total com a última linha e a seção vazia junto da tabela, nunca numa folha só dela", async () => {
    for (let n = 1; n <= 60; n++) {
      const f = await folhas((await desenharTabela({ relatorio: relatorio(n), empresa: EMPRESA, geradoEm: "23/12/2026 às 14:30" })).pdf);
      const ultima = f[f.length - 1];
      for (const t of [`Fornecedor ${n}\n`, "Total do período", "Sem fornecedor", "Nada neste período."]) expect(ultima, `${n} linhas`).toContain(t);
    }
  });
});

it("nome comprido não sai cortado: o timbre quebra em linhas e o pé fica inteiro", async () => {
  const nome = "Clima Fictícia Refrigeração, Climatização, Manutenção Predial e Instalações Elétricas Comerciais e Industriais Ltda";
  const f = await folhas(await cartasDeReajustePdf({ ...EMPRESA, nome, nomeFantasia: null, email: "atendimento.comercial.e.contratos@clima-ficticia-refrigeracao.example.com" }, [carta(0)], AGORA));
  expect(f.join("\n")).not.toMatch(/\.\.\.|…/);
  expect(f[0].replace(/\n/g, " ")).toContain(nome);
  expect(f[0]).toContain("atendimento.comercial.e.contratos@clima-ficticia-refrigeracao.example.com");
});
