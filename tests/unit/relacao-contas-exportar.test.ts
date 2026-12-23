/**
 * Exportar da Relação de contas a receber/pagar (Imprimir, CSV, XLS; print r03 do CA): as linhas da planilha, o número
 * do CSV, o filtro do cabeçalho, o PDF com os três níveis e a planilha com números de verdade.
 */
import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { hrefExportarRelacao, montarRelacao, type ParamsRelacao, type ParcelaRelacao } from "@/lib/financeiro/relacao-contas";
import {
  desenharRelacaoContas, linhasImpressao, linhasPlanilha, nomeDoArquivo, numeroCsv, textoDoFiltro, titulosPlanilha,
} from "@/lib/financeiro/relacao-contas-exportar";
import { gerarCsv, gerarXlsx, lerXlsx } from "@/lib/folha/planilha";

const HOJE = "2026-12-12";
let n = 0;
const p = (x: Partial<ParcelaRelacao>): ParcelaRelacao => ({
  id: `p${++n}`, lado: "receber", data: "2026-12-01", descricao: "Serviço", nome: "Cliente", vencimento: "2026-12-01",
  aberto: 0, baixado: 0, perda: 0, href: `/c/${n}`, ...x,
});
const PARAMS: ParamsRelacao = { mes: "2026-12", filtro: "vencimento", lados: ["pagar", "receber"] };
const relacao = montarRelacao([
  p({ descricao: "Combustível", nome: "Posto Fictício", lado: "pagar", aberto: 150000 }),
  p({ descricao: "Manutenção", nome: "Clínica Fictícia", aberto: 120000, baixado: 5050 }),
  p({ data: "2026-12-08", descricao: "Copa", nome: "Mercado Fictício", lado: "pagar", vencimento: "2026-12-20", aberto: 50000 }),
], HOJE);

describe("CSV e XLS", () => {
  it("uma linha por Data › Descrição › Nome e o Total geral, em reais", () => {
    expect(titulosPlanilha(PARAMS)).toEqual([
      "Data de vencimento", "Descrição da parcela", "Nome do cliente ou fornecedor", "Valor em aberto", "Valor a vencer",
      "Valor vencendo hoje", "Valor vencido", "Valor baixado (líquido)", "Valor da perda",
    ]);
    expect(titulosPlanilha({ ...PARAMS, filtro: "baixa" })[0]).toBe("Data da baixa");
    expect(linhasPlanilha(relacao)).toEqual([
      ["01/12/2026", "Combustível", "Posto Fictício", -1500, 0, 0, -1500, 0, 0],
      ["01/12/2026", "Manutenção", "Clínica Fictícia", 1200, 0, 0, 1200, 50.5, 0],
      ["08/12/2026", "Copa", "Mercado Fictício", -500, -500, 0, 0, 0, 0],
      ["Total geral", "", "", -800, -500, 0, -300, 50.5, 0],
    ]);
  });

  it("o CSV escreve o número sem milhar e sem apóstrofo (o Excel lê como número)", () => {
    expect(numeroCsv(-1500)).toBe("-1500,00");
    expect(numeroCsv(50.5)).toBe("50,50");
    expect(gerarCsv([["a", numeroCsv(-1500)]])).toBe("﻿a;-1500,00\r\n");
  });

  it("o XLS guarda os valores como números", () => {
    const buf = gerarXlsx([{ nome: "Relação", linhas: [titulosPlanilha(PARAMS), ...linhasPlanilha(relacao)] }]);
    const lida = lerXlsx(buf);
    expect(lida[1]).toEqual(["01/12/2026", "Combustível", "Posto Fictício", -1500, 0, 0, -1500, 0, 0]);
    // O Total geral, Valor vencido
    expect(lida[4][6]).toBe(-300);
  });
});

describe("o endereço, o nome do arquivo e o filtro", () => {
  it("os filtros da tela vão para o arquivo", () => {
    expect(hrefExportarRelacao("csv", PARAMS)).toBe("/api/financeiro/relatorios/relacao-contas?formato=csv&mes=2026-12&filtro=vencimento&lados=pagar%2Creceber");
    expect(nomeDoArquivo("xlsx", { ...PARAMS, filtro: "competencia" })).toBe("relacao-contas-2026-12-competencia.xlsx");
  });

  it("o cabeçalho do CA: o período e o chip", () => {
    expect(textoDoFiltro(PARAMS)).toEqual(["Filtrar período por: Vencimento (caixa)", "Período: Dezembro de 2026", "A pagar ou a receber: Todos"]);
    expect(textoDoFiltro({ ...PARAMS, lados: ["receber"] })[2]).toBe("A pagar ou a receber: Contas a receber");
    // Os chips com seleção entram com os nomes (os em Todos ficam fora)
    const opcoes = { origens: [{ valor: "NF", rotulo: "Nota de compra" }], categorias: [{ valor: "c1", rotulo: "Peças" }, { valor: "sem", rotulo: "(Sem categoria)" }], centros: [] };
    expect(textoDoFiltro({ ...PARAMS, categorias: ["c1", "sem"], centros: ["de-outro-mes"] }, opcoes).slice(3))
      .toEqual(["Categoria: Peças, (Sem categoria)", "Centro de custo: Nenhum"]);
    // A engrenagem dos níveis: a ordem invertida e os valores tirados (até três pelo nome)
    expect(textoDoFiltro({ ...PARAMS, ordem: ["za", "az", "za"], ocultos: [["2026-12-01"], ["A", "B", "C", "D", "E"], []] }).slice(3)).toEqual([
      "Data de vencimento: de Z a A; sem 01/12/2026", "Descrição da parcela: sem A, B, C e mais 2", "Nome do cliente ou fornecedor: de Z a A",
    ]);
  });
});

describe("Imprimir (PDF)", () => {
  it("os três níveis abertos, recuados, na ordem da tela", () => {
    expect(linhasImpressao(relacao).map((l) => `${l.nivel}:${l.rotulo}`)).toEqual([
      "0:01/12/2026", "1:Combustível", "2:Posto Fictício", "1:Manutenção", "2:Clínica Fictícia",
      "0:08/12/2026", "1:Copa", "2:Mercado Fictício",
    ]);
  });

  it("o PDF abre, com o título, e pagina quando não cabe", async () => {
    const um = await desenharRelacaoContas({ relacao, params: PARAMS, empresa: { nome: "Clima Fictício Ltda", cnpj: "11222333000181" }, geradoEm: "12/12/2026 às 12:00" });
    const doc = await PDFDocument.load(um.pdf);
    expect(doc.getTitle()).toBe("Relação de contas a receber/pagar");
    expect(um.folhas).toBe(1);
    const muitas = montarRelacao(Array.from({ length: 120 }, (_, i) => p({ descricao: `Conta ${i}`, nome: `Pessoa ${i}`, aberto: 100 })), HOJE);
    const varias = await desenharRelacaoContas({ relacao: muitas, params: PARAMS, empresa: { nome: "Clima Fictício Ltda", cnpj: "11222333000181" }, geradoEm: "12/12/2026 às 12:00" });
    expect(varias.folhas).toBeGreaterThan(1);
    expect((await PDFDocument.load(varias.pdf)).getPageCount()).toBe(varias.folhas);
  });

  it("sem conta, uma folha com o aviso", async () => {
    const vazio = await desenharRelacaoContas({ relacao: montarRelacao([], HOJE), params: PARAMS, empresa: { nome: "X", cnpj: "" }, geradoEm: "agora" });
    expect(vazio.folhas).toBe(1);
  });
});
