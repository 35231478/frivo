/**
 * O padrão dos PDFs feitos no servidor (docs/varredura/pdfs.md): o timbre com a empresa, o total na folha da última
 * linha, "Página X de Y" em cada folha e nada cortado com reticências.
 */
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { cartasDeReajustePdf, type CartaReajuste } from "@/lib/contratos/carta-reajuste-pdf";
import { gerarPdfAditivo } from "@/lib/projetos/aditivo-pdf";
import { gerarPdfBoletim } from "@/lib/projetos/boletim-pdf";
import { empresaDaObra } from "@/lib/projetos/cabecalho-documento";
import { gerarPdfTermo } from "@/lib/projetos/termo-pdf";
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

describe("título de seção em cima da tabela", () => {
  it("em qualquer altura da folha, o título, o cabeçalho e a primeira linha saem juntos, também com a linha alta", async () => {
    const { documentoPadrao } = await import("@/lib/pdf/timbre");
    const primeira = Array.from({ length: 9 }, (_, i) => `AC-00${i}`).join("\n");
    for (let y = 500; y <= 800; y += 6) {
      const doc = await PDFDocument.create(), { d } = await documentoPadrao(doc, EMPRESA, "Teste", "24/12/2026");
      d.novaPagina(); d.y = y;
      d.tabela([{ titulo: "Equipamento", largura: 176 }, { titulo: "Serviço", largura: d.util - 176 }], [[primeira, "Limpeza"], ["AC-100", "Outra"]], { secao: "Pendências" });
      const f = await folhas(await doc.save()), com = f.filter((t) => t.includes("Pendências"));
      expect(com, `y ${y}`).toHaveLength(1);
      expect([com[0].includes("Serviço"), com[0].includes("AC-008")], `y ${y}`).toEqual([true, true]);
    }
  });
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

describe("documentos da obra", () => {
  const cadastro = { ...EMPRESA, celular: null, endereco: "Avenida Doutor José Hermano da Conceição Magalhães e Albuquerque", numero: "1200", complemento: "Edifício Comercial Águas Claras, bloco B, sala 1204", bairro: "Centro", cep: "78000000" };
  const obra = { numero: "OB-7", titulo: "Climatização da loja", cliente: "Mercado Exemplo", cpfCnpj: "12.345.678/0001-95", local: null };
  const comum = (nome = EMPRESA.nomeFantasia) => ({ empresaId: "e1", empresa: empresaDaObra({ ...cadastro, nomeFantasia: nome }), obra, emitidoEm: "2026-12-23", nomeArquivo: "x.pdf" });
  const aprovacao = { em: "2026-12-22T18:40:00.000Z", origem: "LINK", nome: "Marina Teste", documento: "123.456.789-09", assinaturaUrl: null };

  it("aditivo: nome e endereço compridos inteiros, o total na folha do último item e a situação como o cliente a lê", async () => {
    const nome = "Araguaia & Conceição Refrigeração, Climatização e Automação Predial de Mato Grosso";
    for (const n of [1, 14, 15, 16, 40]) {
      const novos = Array.from({ length: n }, (_, i) => ({ capitulo: null, codigo: `A${i + 1}`, descricao: `Item ${i + 1} novo`, unidade: "un", quantidade: 1, valorUnitario: 10, valor: 10 }));
      const f = await folhas((await gerarPdfAditivo({ ...comum(nome), situacao: "ENVIADO", situacaoRotulo: "Enviado ao cliente", novos, alteracoes: [], prazo: null, aprovacao: null, valores: { contratoAntes: 100, aditivo: n * 10, contratoDepois: 100 + n * 10 },
        aditivo: { numero: 1, titulo: "1º aditivo", data: "2026-12-20", motivo: "Pedido do cliente.", tipos: ["VALOR"], observacao: null } } as never)).bytes);
      const topo = f[0].replace(/\n/g, " ");
      for (const t of [nome, "Hermano da Conceição Magalhães e Albuquerque", "sala 1204", "Aguardando aprovação"]) expect(topo).toContain(t);
      expect(f.join("\n")).not.toMatch(/\.\.\.|…|Enviado ao cliente/);
      expect(f.find((t) => t.includes(`Item ${n} novo`)), `${n} itens`).toContain("Total dos itens novos");
      f.forEach((t, i) => expect(t).toContain(`Página ${i + 1} de ${f.length}`));
    }
  });

  it("termo: a assinatura nunca fica sozinha na última folha", async () => {
    for (let n = 1; n <= 30; n++) {
      const equipamentos = Array.from({ length: n }, (_, i) => ({ nome: `Split ${i + 1}`, fabricante: "Marca Exemplo", capacidade: null, numeroSerie: `SN${i}`, tag: null, ambiente: null, garantiaAte: null, startup: "Não se aplica" }));
      const f = await folhas((await gerarPdfTermo({ ...comum(), obra: { ...obra, dataEntrega: "2026-12-22" }, situacao: "ASSINADO", garantia: { meses: 12, ate: "2027-12-22", prevista: false }, equipamentos, testes: [], pendenciasJustificadas: [], assinatura: { ...aprovacao, assinadoEm: aprovacao.em } } as never)).bytes);
      expect(f.find((t) => t.includes("Assinado por Marina Teste")), `${n} equipamentos`).toContain("Garantia da obra");
    }
  });

  it("boletim: os totais do capítulo e da obra na folha do último item", async () => {
    const v = (x: number) => ({ contratado: x, anterior: 0, periodo: x, acumulado: x, saldo: 0 });
    for (let n = 1; n <= 40; n++) {
      const linhas = Array.from({ length: n }, (_, i) => ({ codigo: `${i + 1}`, descricao: `Item ${i + 1} medido`, unidade: "un", quantidadePeriodo: 1, percentualAcumulado: 100, ...v(10) }));
      const f = await folhas((await gerarPdfBoletim({ ...comum(), situacao: "APROVADA", situacaoRotulo: "Aprovada", medicao: { numero: 1, titulo: "Medição 1", periodo: "dezembro de 2026", inicio: "2026-12-01", fim: "2026-12-23", observacao: null },
        capitulos: [{ nome: "Projeto", linhas: linhas.slice(0, 1), total: v(10) }, { nome: "Instalação", linhas, total: v(n * 10) }], total: v(n * 10 + 10), valores: { valorBruto: n * 10 + 10, descontoEntrada: 0, retencaoPercentual: null, retencaoValor: 0, valorLiquido: n * 10 + 10 }, os: [], etapas: [], diario: null, aprovacao } as never)).bytes);
      const ultima = f.filter((t) => t.includes(`Item ${n} medido`)).pop();
      for (const t of ["Total de Instalação", "Total da obra"]) expect(ultima, `${n} itens`).toContain(t);
    }
  });
});
