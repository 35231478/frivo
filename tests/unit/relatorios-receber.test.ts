/**
 * O que sobrou da antiga Relação de contas a receber em PDF (a Relação agora é a tela do CA, relacao-contas):
 *  - o filtro em texto da impressão da lista (período e cada filtro ligado, com os nomes; o id que não é da empresa não
 *    mostra nome);
 *  - o texto do PDF: normalização WinAnsi (o pdf-lib recusa o que a fonte padrão não escreve) e o corte medido pela
 *    fonte (o PDF da Relação usa os dois).
 */
import { describe, expect, it } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { cortarTexto, paraWinAnsi, textoDoFiltroReceber } from "@/lib/financeiro/relacao-receber";
import { origemFiltroDaConta } from "@/lib/financeiro/lista-receber";

const CATEGORIAS = [{ id: "cat1", nome: "Manutenção preventiva", cor: "#0E7490", ativo: true }];

describe("o filtro em texto", () => {
  it("só o período: uma linha", () => {
    expect(textoDoFiltroReceber({}, "Novembro de 2026")).toEqual(["Vencimento: Novembro de 2026"]);
  });

  it("cada filtro ligado, na ordem da tela, com os nomes do cadastro (e não os ids)", () => {
    const sp = {
      card: "VENCIDO", q: "  PED-77  ", contas: "cbA,branco", clienteId: "c1", categoria: "cat1", centro: "cc1", lancDe: "2026-11-01", lancAte: "2026-11-30",
      forma: "PIX", origem: "CONTRATO", prevDe: "2026-12-01", vencAte: "2026-12-31", valorMin: "100", valorMax: "2500.5", status: "VENCIDO,PARCIAL",
      aviso: "pendente", cancelados: "1", conta: "cr1", ordem: "total", pagina: "2",
      recDe: "2026-11-01", recAte: "2026-11-15", recorrencia: "SIM", cadAte: "2026-11-10",
    };
    expect(textoDoFiltroReceber(sp, "Todo o período", {
      clientes: [{ id: "c1", nome: "Hospital Fictício São Lucas" }], categorias: CATEGORIAS, centros: [{ id: "cc1", nome: "Obras" }], contas: [{ id: "cbA", nome: "Inter PJ" }],
    })).toEqual([
      "Vencimento: Todo o período",
      "Resumo: Vencidos",
      'Pesquisa: "PED-77"',
      "Conta: Inter PJ, (Em branco)",
      "Cliente: Hospital Fictício São Lucas",
      "Categoria: Manutenção preventiva",
      "Centro de custo: Obras",
      "Data do lançamento: 01/11/2026 a 30/11/2026",
      "Forma de recebimento: PIX",
      "Origem do lançamento: Contrato",
      "Previsão de recebimento: a partir de 01/12/2026",
      "Recebimento: 01/11/2026 a 15/11/2026",
      "Recorrência: Sim",
      "Situação: Vencido, Recebido em parte",
      "Valor da parcela: de R$ 100,00 até R$ 2.500,50",
      "Data de cadastro: até 10/11/2026",
      "Vencimento (de/até): até 31/12/2026",
      "Aviso ao cliente: vencidas há mais de 3 dias, sem aviso",
      "Com as canceladas",
    ]);
  });

  it("id que não está no cadastro da empresa: não mostra nome; 'nenhuma' conta; origem e situação inventadas não entram", () => {
    expect(textoDoFiltroReceber({ contas: "cbX", clienteId: "cX" }, "Novembro de 2026", { contas: [{ id: "cbA", nome: "Inter PJ" }] }))
      .toEqual(["Vencimento: Novembro de 2026", "Conta: (conta não encontrada)", "Cliente: (cliente não encontrado)"]);
    expect(textoDoFiltroReceber({ contas: "nenhuma" }, "X")).toEqual(["Vencimento: X", "Conta: nenhuma"]);
    expect(textoDoFiltroReceber({ origem: "XYZ", status: "FOO", card: "BAR" }, "X")).toEqual(["Vencimento: X"]);
    // O chip "Cancelado" já diz: "Com as canceladas" não repete
    expect(textoDoFiltroReceber({ status: "CANCELADO", cancelados: "1" }, "X")).toEqual(["Vencimento: X", "Situação: Cancelado"]);
  });
});

describe("a origem da conta (a coluna Origem da planilha) segue as regras do filtro", () => {
  it("renegociação e repetição primeiro; depois o documento (o da parcela vem do lançamento); sem nada, manual", () => {
    expect(origemFiltroDaConta({ ehRenegociacao: true, contratoId: "ct" })).toBe("RENEGOCIACAO");
    expect(origemFiltroDaConta({ recorrenciaId: "r1" })).toBe("REPETICAO");
    expect(origemFiltroDaConta({ medicaoId: "m", medicaoAvulsa: true })).toBe("OS_ORCAMENTO");
    expect(origemFiltroDaConta({ medicaoId: "m" })).toBe("MEDICAO");
    expect(origemFiltroDaConta({ orcamentoId: "o" })).toBe("OS_ORCAMENTO");
    expect(origemFiltroDaConta({ lancamento: { projetoId: "pj" } })).toBe("OBRA");
    expect(origemFiltroDaConta({ lancamento: {} })).toBe("MANUAL");
  });
});

describe("o texto do PDF", () => {
  it("normaliza para WinAnsi: traço longo, aspas curvas, reticências, setas, emoji, letra fora do Latin-1, espaços", () => {
    expect(paraWinAnsi("Manutenção — bloco “A” → ok… 🚀 ✓ Łódź ő")).toBe('Manutenção - bloco "A" -> ok... ódz o');
    expect(paraWinAnsi("Cond. Bosque\tdos  Ipês\n")).toBe("Cond. Bosque dos Ipês");
    expect(paraWinAnsi(null)).toBe("");
    // Acento decomposto (NFD) vira o composto
    expect(paraWinAnsi("São João")).toBe("São João");
  });

  it("o que sai da normalização a fonte padrão escreve; o texto cru, não", async () => {
    const doc = await PDFDocument.create();
    const fonte = await doc.embedFont(StandardFonts.Helvetica);
    const sujo = "Obra 2/3 — “Bloco B” 🚀 ≥ 10 ✓ 中文";
    expect(() => fonte.widthOfTextAtSize(sujo, 8)).toThrow();
    expect(() => fonte.widthOfTextAtSize(paraWinAnsi(sujo), 8)).not.toThrow();
  });

  it("corta o que não cabe na coluna com '...', medido pela fonte; o que cabe fica; sem espaço nem para '...', vazio", async () => {
    const porLetra = (t: string) => t.length;
    expect(cortarTexto("abcdefghij", 10, porLetra)).toBe("abcdefghij");
    expect(cortarTexto("abcdefghij", 7, porLetra)).toBe("abcd...");
    expect(cortarTexto("abc defghij", 7, porLetra)).toBe("abc...");
    expect(cortarTexto("abcdefghij", 2, porLetra)).toBe("");
    const doc = await PDFDocument.create();
    const fonte = await doc.embedFont(StandardFonts.Helvetica);
    const medir = (t: string) => fonte.widthOfTextAtSize(t, 7.5);
    const longo = "Manutenção corretiva do sistema de climatização do bloco cirúrgico, com troca de compressor";
    const cortado = cortarTexto(longo, 120, medir);
    expect(cortado.endsWith("...")).toBe(true);
    expect(medir(cortado)).toBeLessThanOrEqual(120);
    // A maior que cabe: uma letra a mais já não cabe
    let k = cortado.length - 3 + 1;
    while (longo[k - 1] === " ") k++;
    expect(medir(`${longo.slice(0, k).trimEnd()}...`)).toBeGreaterThan(120);
  });
});

