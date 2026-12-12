/**
 * Contas a receber, PR 8 (proposta, Parte 4): as regras puras da Relação de contas a receber.
 *  - o filtro em texto (período e cada filtro ligado, com os nomes; o id que não é da empresa não mostra nome);
 *  - o modelo: agrupado por vencimento (do mais antigo ao mais novo; sem vencimento no fim), subtotal por grupo e
 *    total geral em centavos, número com "2/3", "2 categorias", situação e "Em aberto" como a lista; o teto com aviso;
 *  - o texto do PDF: normalização WinAnsi (o pdf-lib recusa o que a fonte padrão não escreve) e o corte medido pela fonte;
 *  - a paginação: cabeçalho do grupo nunca sozinho no pé da folha, "(continuação)" na folha seguinte, lista vazia.
 */
import { describe, expect, it } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import {
  ALTURA_RELACAO, MAX_LINHAS_RELACAO, cortarTexto, montarRelacao, paginarRelacao, paraWinAnsi, textoDoFiltroReceber, type ContaDaRelacao, type ItemRelacao,
} from "@/lib/financeiro/relacao-receber";
import { capacidadesRelacao, desenharRelacao } from "@/lib/financeiro/relacao-receber-pdf";
import { origemFiltroDaConta } from "@/lib/financeiro/lista-receber";

const AGORA = new Date("2026-11-15T15:00:00.000Z"); // 15/11/2026, meio-dia em Brasília
const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const conta = (numero: string, o: Partial<ContaDaRelacao> = {}): ContaDaRelacao => ({
  numero, descricao: `Conta ${numero}`, cliente: "Condomínio Jardim das Acácias", status: "A_RECEBER", valor: 100, valorRecebido: 0,
  dataVencimento: dia("2026-11-20"), categoriaId: null, categoria: null, ...o,
});
const CATEGORIAS = [{ id: "cat1", nome: "Manutenção preventiva", cor: "#0E7490", ativo: true }];
const modelo = (contas: ContaDaRelacao[], o: { noFiltro?: number } = {}) =>
  montarRelacao({ contas, categorias: CATEGORIAS, empresa: "Clima Fictício Ltda", filtro: ["Vencimento: Todo o período"], geradoEm: "15/11/2026 às 12:00", agora: AGORA, ...o });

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

describe("o modelo", () => {
  it("agrupa por vencimento, do mais antigo ao mais novo, sem vencimento no fim; dentro do grupo, a ordem da tela", () => {
    const m = modelo([
      conta("B1", { dataVencimento: dia("2026-11-20") }),
      conta("S1", { dataVencimento: null, status: "PREVISTO" }),
      conta("A1", { dataVencimento: dia("2026-11-01") }),
      conta("B2", { dataVencimento: dia("2026-11-20") }),
      conta("C1", { dataVencimento: dia("2026-12-05") }),
    ]);
    expect(m.grupos.map((g) => [g.rotulo, g.linhas.map((l) => l.numero)])).toEqual([
      ["Vencimento em 01/11/2026", ["A1"]],
      ["Vencimento em 20/11/2026", ["B1", "B2"]],
      ["Vencimento em 05/12/2026", ["C1"]],
      ["Sem vencimento", ["S1"]],
    ]);
  });

  it("subtotais e total em centavos (sem erro de ponto flutuante); recebido e em aberto pelas funções da lista", () => {
    const m = modelo([
      conta("A", { valor: 0.1, dataVencimento: dia("2026-11-20") }),
      conta("B", { valor: 0.2, dataVencimento: dia("2026-11-20") }),
      conta("C", { valor: 1000, valorRecebido: 400.55, dataVencimento: dia("2026-11-20") }),
      // Recebida antiga (sem recebimentos): o recebido é o valor
      conta("D", { valor: 300, status: "RECEBIDO", valorRecebido: 0, dataVencimento: dia("2026-12-01") }),
      // Cancelada: "—" no Em aberto, 0 no saldo
      conta("E", { valor: 50, status: "CANCELADO", dataVencimento: dia("2026-12-01") }),
    ]);
    expect(m.grupos[0].subtotal).toEqual({ quantidade: 3, valor: 100030, recebido: 40055, emAberto: 30 + 59945 });
    expect(m.grupos[1].subtotal).toEqual({ quantidade: 2, valor: 35000, recebido: 30000, emAberto: 0 });
    expect(m.total).toEqual({ quantidade: 5, valor: 135030, recebido: 70055, emAberto: 59975 });
    expect(m.grupos[0].linhas[2]).toMatchObject({ valor: 100000, recebido: 40055, emAberto: 59945, situacao: "A vencer (parcial)" });
    expect(m.grupos[1].linhas.map((l) => l.emAberto)).toEqual([0, null]);
    expect(m.avisos).toEqual([]);
  });

  it("a renegociada não soma no Valor (como o 'Total do filtro' da tela) e o PDF avisa", () => {
    const m = modelo([conta("ORIG", { valor: 650, status: "RENEGOCIADO" }), conta("NOVA", { valor: 700 })]);
    expect(m.total.valor).toBe(70000);
    expect(m.grupos[0].linhas[0]).toMatchObject({ valor: 65000, emAberto: null, situacao: "Renegociada" });
    expect(m.avisos).toEqual(["A conta renegociada não soma no Valor: o saldo dela está na renegociação, que também está na relação."]);
  });

  it("número com a parcela ou a ocorrência; '2 categorias' no rateio; a categoria pelo cadastro; situação com os dias", () => {
    const m = modelo([
      conta("CR-1", { parcelaNumero: 2, parcelaTotal: 3, categoriaId: "cat1", dataVencimento: dia("2026-11-12") }),
      conta("CR-2", { recorrenciaNumero: 5, recorrenciaTotal: 12, categoriasRateio: 2, categoriaId: "cat1", dataVencimento: dia("2026-11-15") }),
      conta("CR-3", { categoria: "Texto antigo", dataVencimento: dia("2026-11-16") }),
    ]);
    expect(m.grupos.flatMap((g) => g.linhas).map((l) => [l.numero, l.categoria, l.situacao])).toEqual([
      ["CR-1 (2/3)", "Manutenção preventiva", "Vencido 3 dias"],
      ["CR-2 (5/12)", "2 categorias", "Vence hoje"],
      ["CR-3", "Texto antigo", "A vencer"],
    ]);
  });

  it("teto: quantas entraram e quantas o filtro tem, com o aviso; sem corte, sem aviso", () => {
    const m = modelo([conta("A"), conta("B"), conta("C")], { noFiltro: 2345 });
    expect(m.corte).toEqual({ mostradas: 3, noFiltro: 2345 });
    expect(m.avisos[0]).toBe("A relação mostra 3 das 2.345 contas do filtro (o limite do PDF).");
    expect(m.avisos[1]).toMatch(/^Os subtotais e o total são das contas mostradas/);
    expect(modelo([conta("A")], { noFiltro: 1 }).corte).toBeNull();
    expect(MAX_LINHAS_RELACAO).toBeGreaterThanOrEqual(1000);
  });

  it("lista vazia: sem grupos, total zero", () => {
    const m = modelo([]);
    expect(m.grupos).toEqual([]);
    expect(m.total).toEqual({ quantidade: 0, valor: 0, recebido: 0, emAberto: 0 });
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

describe("a paginação", () => {
  const tipos = (folha: ItemRelacao[]) => folha.map((i) => (i.tipo === "grupo" && i.continuacao ? "grupo+" : i.tipo));

  it("lista vazia: uma folha com 'Nenhuma conta neste filtro.'", () => {
    expect(paginarRelacao(modelo([]), capacidadesRelacao(1)).map(tipos)).toEqual([["vazio"]]);
  });

  it("cabe numa folha: grupo, contas, subtotal, total", () => {
    const m = modelo([conta("A"), conta("B"), conta("C", { dataVencimento: null })]);
    expect(paginarRelacao(m, capacidadesRelacao(1)).map(tipos)).toEqual([["grupo", "conta", "conta", "subtotal", "grupo", "conta", "subtotal", "total"]]);
  });

  it("100 contas de um vencimento em A4 deitado: 26 na 1ª folha, 30 nas seguintes, o grupo repete '(continuação)'", () => {
    const m = modelo(Array.from({ length: 100 }, (_, i) => conta(`L-${i}`)));
    const folhas = paginarRelacao(m, capacidadesRelacao(1));
    expect(folhas.map((f) => f.filter((i) => i.tipo === "conta").length)).toEqual([26, 30, 30, 14]);
    expect(folhas.slice(1).map((f) => tipos(f)[0])).toEqual(["grupo+", "grupo+", "grupo+"]);
    expect(tipos(folhas[3]).slice(-2)).toEqual(["subtotal", "total"]);
  });

  it("o cabeçalho do grupo nunca fica sozinho no pé da folha; o total vai com o último subtotal; os avisos no fim", () => {
    // Capacidade pequena para forçar as quebras: 2 contas por folha
    const m = modelo([conta("A1", { dataVencimento: dia("2026-11-01") }), conta("A2", { dataVencimento: dia("2026-11-01") }),
      conta("B1", { dataVencimento: dia("2026-11-02") }), conta("B2", { dataVencimento: dia("2026-11-02") }), conta("B3", { dataVencimento: dia("2026-11-02") })], { noFiltro: 9 });
    const folhas = paginarRelacao(m, { primeira: 70, demais: 70 });
    for (const f of folhas) expect(f.at(-1)!.tipo).not.toBe("grupo");
    const todas = folhas.flat();
    expect(todas.filter((i) => i.tipo === "conta")).toHaveLength(5);
    expect(todas.filter((i) => i.tipo === "grupo" && !i.continuacao)).toHaveLength(2);
    const iTotal = todas.findIndex((i) => i.tipo === "total");
    expect(todas[iTotal - 1].tipo).toBe("subtotal");
    expect(folhas.find((f) => f.some((i) => i.tipo === "total"))!.some((i) => i.tipo === "subtotal")).toBe(true);
    expect(todas.slice(-2).map((i) => i.tipo)).toEqual(["aviso", "aviso"]);
    // Cada folha cabe na capacidade
    for (const f of folhas) expect(f.reduce((s, i) => s + ALTURA_RELACAO[i.tipo], 0)).toBeLessThanOrEqual(70);
  });

  it("o PDF desenhado tem as folhas da paginação, abre no pdf-lib e aceita texto sujo", async () => {
    const m = modelo(Array.from({ length: 100 }, (_, i) => conta(`L-${i}`, { cliente: "Padaria Pão “Quentinho” 🥖", descricao: "Troca — urgente → hoje ✓" })));
    const { pdf, folhas } = await desenharRelacao(m);
    expect(folhas).toBe(4);
    const lido = await PDFDocument.load(pdf);
    expect(lido.getPageCount()).toBe(4);
    const [largura, altura] = [lido.getPage(0).getWidth(), lido.getPage(0).getHeight()];
    expect(largura).toBeGreaterThan(altura); // A4 deitado
    const vazio = await desenharRelacao(modelo([]));
    expect((await PDFDocument.load(vazio.pdf)).getPageCount()).toBe(1);
  });

  it("o cabeçalho leva a logo da empresa, como no Conta Azul; a logo ilegível fica de fora, sem erro", async () => {
    // PNG 1x1 (dados fictícios): a imagem entra no PDF, e as folhas não mudam
    const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
    const contas = Array.from({ length: 100 }, (_, i) => conta(`L-${i}`));
    const sem = await desenharRelacao(modelo(contas));
    const com = await desenharRelacao({ ...modelo(contas), logo: PNG });
    expect(com.folhas).toBe(sem.folhas);
    const imagens = (pdf: Uint8Array) => (Buffer.from(pdf).toString("latin1").match(/\/Subtype\s*\/Image/g) ?? []).length;
    expect(imagens(sem.pdf)).toBe(0);
    expect(imagens(com.pdf)).toBeGreaterThan(0); // a imagem (e a máscara do PNG)
    const ruim = await desenharRelacao({ ...modelo(contas), logo: "data:image/png;base64,naoeimagem" });
    expect(imagens(ruim.pdf)).toBe(0);
    expect(ruim.folhas).toBe(sem.folhas);
  });
});
