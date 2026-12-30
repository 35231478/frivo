/** Os contracheques do contador: ler o PDF por texto e posição, conferir a página e achar de quem é */
import { beforeAll, describe, expect, it } from "vitest";
import { CATEGORIA_CONTRACHEQUE, CATEGORIAS, rotuloCategoria } from "@/lib/colaborador/documentos";
import { categoriaEnviavel } from "@/lib/documentacao/pacote";
import { casarContracheque } from "@/lib/folha/contracheque/casar";
import { juntarPalavras, MODELOS, problemasDoContracheque, type Contracheque, type Pedaco } from "@/lib/folha/contracheque/leitura";
import { pedacosDoPdf, separarPaginas } from "@/lib/folha/contracheque/pdf-server";
import { jaNoContracheque, resumoDasRubricas, type Rubrica } from "@/lib/folha/contracheque/rubricas";
import { contrachequesFicticios, pdfSemTexto, type FolhaFicticia } from "../util/contracheque-ficticio";

const FOLHA: FolhaFicticia = {
  empresa: "VENTO NORTE CLIMATIZACAO LTDA", cnpj: "11.222.333/0001-81", mes: "Outubro de 2026",
  pessoas: [
    {
      codigo: "12", nome: "ANA PRADO DE SOUZA", cargo: "MECANICO DE REFRIGERACAO E CLIMATIZACAO", cbo: "725705", admissao: "01/02/2024", salarioBase: 2400,
      rubricas: [
        { codigo: "8781", descricao: "SALARIO EMPREGADO", ref: "220:00", venc: 2400 },
        { codigo: "250", descricao: "REFLEXO EXTRAS DSR", ref: "1,00", venc: 12.35, refDy: -7 },
        { codigo: "150", descricao: "HORAS EXTRAS 50%", ref: "4:00", venc: 65.45, refDy: 6 },
        { codigo: "200", descricao: "HORAS EXTRAS 100%", ref: "2:00", venc: 43.64 },
        { codigo: "149", descricao: "PERICULOSIDADE", ref: "30,00", venc: 720 },
        { codigo: "998", descricao: "I.N.S.S.", ref: "9,03", desc: 292.7 },
        { codigo: "821", descricao: "INSS DIFERENCA FERIAS", desc: 7.3 },
        { codigo: "8069", descricao: "HORAS FALTAS PARCIAL", ref: "1:30", desc: 16.36, refDy: -5 },
        { codigo: "48", descricao: "VALE TRANSPORTE", ref: "6,00", desc: 144 },
      ],
    },
    { codigo: "7", nome: "BRUNO LEMOS", cargo: "AUXILIAR", cbo: "4110-05", admissao: "10/10/2026", salarioBase: 1800, rubricas: [{ codigo: "8781", descricao: "SALARIO EMPREGADO", ref: "22,00", venc: 1320 }, { codigo: "998", descricao: "I.N.S.S.", ref: "7,50", desc: 99 }] },
  ],
};
const ler = async (bytes: Uint8Array) => (await pedacosDoPdf(bytes))!.map((p) => MODELOS.find((m) => m.reconhece(p))?.ler(p) ?? []);
const R = (descricao: string, vencimento = 0, desconto = 0): Rubrica => ({ codigo: "1", descricao, referencia: null, vencimento, desconto });

describe("a leitura do PDF", () => {
  let bytes: Uint8Array, lidos: Contracheque[][];
  beforeAll(async () => { bytes = await contrachequesFicticios(FOLHA); lidos = await ler(bytes); });

  it("uma pessoa por página, com as duas vias contando uma vez só", () => expect(lidos.map((p) => p.length)).toEqual([1, 1]));

  it("lê o cabeçalho, as rubricas e o rodapé, cada um no lugar", () => {
    const c = lidos[0][0];
    expect(c).toMatchObject({
      empresa: "VENTO NORTE CLIMATIZACAO LTDA", cnpj: "11222333000181", mensal: true, competencia: "2026-10",
      codigo: "12", nome: "ANA PRADO DE SOUZA", cargo: "MECANICO DE REFRIGERAC", cbo: "725705", admissao: "2024-02-01",
      vencimentos: 3241.44, descontos: 460.36, liquido: 2781.08, salarioBase: 2400, baseInss: 3241.44, baseFgts: 3241.44, fgts: 259.32, baseIrrf: 2781.08,
    });
    expect(c.rubricas.map((r) => [r.codigo, r.descricao, r.referencia, r.vencimento, r.desconto])).toEqual([
      ["8781", "SALARIO EMPREGADO", "220:00", 2400, 0], ["250", "REFLEXO EXTRAS DSR", "1,00", 12.35, 0], ["150", "HORAS EXTRAS 50%", "4:00", 65.45, 0], ["200", "HORAS EXTRAS 100%", "2:00", 43.64, 0],
      ["149", "PERICULOSIDADE", "30,00", 720, 0], ["998", "I.N.S.S.", "9,03", 0, 292.7], ["821", "INSS DIFERENCA FERIAS", null, 0, 7.3], ["8069", "HORAS FALTAS PARCIAL", "1:30", 0, 16.36], ["48", "VALE TRANSPORTE", "6,00", 0, 144],
    ]);
    expect(problemasDoContracheque(c)).toEqual([]);
    expect(lidos[1][0]).toMatchObject({ codigo: "7", nome: "BRUNO LEMOS", cbo: "411005", admissao: "2026-10-10", liquido: 1221 });
  });

  it("vias lado a lado, em página deitada, e página de uma via só dão a mesma leitura", async () => {
    expect(await ler(await contrachequesFicticios(FOLHA, { deitada: true }))).toEqual(lidos);
    expect(await ler(await contrachequesFicticios(FOLHA, { umaVia: true }))).toEqual(lidos);
  });

  it("o texto palavra por palavra, em qualquer ordem, dá a mesma leitura", async () => {
    const soltos = (await pedacosDoPdf(bytes))![0].flatMap((p): Pedaco[] => {
      const letra = p.largura / p.texto.length;
      let i = 0;
      return p.texto.split(" ").map((t) => { const x = p.x + i * letra; i += t.length + 1; /* o espaço de verdade é mais estreito que a letra média */ return { ...p, texto: t, x, largura: (t.length + 0.5) * letra }; });
    }).reverse();
    const [c] = MODELOS[0].ler(soltos);
    expect(c).toMatchObject({ nome: "ANA PRADO DE SOUZA", codigo: "12", liquido: 2781.08, fgts: 259.32, admissao: "2024-02-01", competencia: "2026-10" });
    expect(c.rubricas).toEqual(lidos[0][0].rubricas);
  });

  it("em letra de largura fixa, com cada palavra num pedaço, o nome sai inteiro e a leitura é a mesma", async () => {
    const fixa = await contrachequesFicticios(FOLHA, { fixa: true });
    const pagina = (await pedacosDoPdf(fixa))![0];
    const ana = pagina.find((p) => p.texto === "ANA")!, prado = pagina.find((p) => p.texto === "PRADO" && Math.abs(p.y - ana.y) < 1)!;
    expect([ana.altura, ana.largura / 3, prado.x - ana.x - ana.largura].map((v) => Math.round(v * 10) / 10)).toEqual([9, 5.4, 5.4]);
    expect(pagina.filter((p) => /\s/.test(p.texto.trim()))).toEqual([]);
    expect(await ler(fixa)).toEqual(lidos);
    expect(await ler(await contrachequesFicticios(FOLHA, { fixa: true, deitada: true }))).toEqual(lidos);
  });

  it("a coluna vizinha não gruda: a dois espaços na largura fixa, e na letra comum", () => {
    const linha = (letra: number, altura: number, ...ps: [string, number][]) => juntarPalavras(ps.map(([texto, x]) => ({ texto, x: x * letra, y: 10, largura: texto.length * letra, altura }))).map((p) => p.texto);
    // A segunda conta é em letras: "12", dois espaços, o nome, dois espaços, o CBO, dois espaços, o departamento
    expect(linha(5.4, 9, ["12", 0], ["ANA", 4], ["PRADO", 8], ["725705", 15], ["1", 23])).toEqual(["12", "ANA PRADO", "725705", "1"]);
    expect(linha(5.4, 9, ["48", 0], ["VALE", 4], ["TRANSPORTE", 9], ["6,00", 20], ["144,00", 25])).toEqual(["48", "VALE TRANSPORTE", "6,00", "144,00"]);
    expect(linha(4, 8, ["Código", 0], ["Nome", 8], ["do", 12.7], ["Funcionário", 15.4], ["CBO", 28.4])).toEqual(["Código", "Nome do Funcionário", "CBO"]);
    // A letra larga do vizinho não estica o limite: vale a menor das duas
    expect(juntarPalavras([{ texto: "GERAL", x: 0, y: 10, largura: 60, altura: 9 }, { texto: "1", x: 67, y: 10, largura: 5.4, altura: 9 }])).toHaveLength(2);
  });

  it("a página que não fecha diz por quê", async () => {
    const errada = { ...FOLHA, pessoas: [{ ...FOLHA.pessoas[1], liquido: 1300 }] };
    const [[c]] = await ler(await contrachequesFicticios(errada));
    expect(problemasDoContracheque(c)).toEqual(["Vencimentos menos descontos não dá o líquido."]);
    expect(problemasDoContracheque({ ...lidos[0][0], rubricas: lidos[0][0].rubricas.slice(1) })).toEqual(["As linhas não somam os totais."]);
    expect(problemasDoContracheque({ ...lidos[0][0], liquido: null })).toEqual(["Sem os totais."]);
  });

  it("PDF que é imagem não tem texto; o que não é PDF não abre", async () => {
    expect((await pedacosDoPdf(await pdfSemTexto()))!.flat()).toEqual([]);
    expect(await pedacosDoPdf(new TextEncoder().encode("isto não é um PDF"))).toBeNull();
  });

  it("o arquivo separado de uma pessoa só tem ela", async () => {
    const so = (await separarPaginas(bytes, [2]))!.get(2)!;
    const texto = (await pedacosDoPdf(so))!.flat().map((p) => p.texto).join(" ");
    expect(texto).toContain("BRUNO LEMOS");
    expect(texto).not.toContain("ANA");
  });
});

describe("o contracheque nos documentos do colaborador", () => {
  it("tem nome próprio, não se anexa pela ficha e não vai no pacote do cliente", () => {
    expect(rotuloCategoria({ categoria: CATEGORIA_CONTRACHEQUE })).toBe("Contracheque");
    expect(CATEGORIAS.map((c) => c.id)).not.toContain(CATEGORIA_CONTRACHEQUE);
    expect(categoriaEnviavel(CATEGORIA_CONTRACHEQUE)).toBe(false);
  });
});

describe("o que cada rubrica é", () => {
  it("INSS soma com a diferença das férias; extras, com o reflexo", () => {
    const r = resumoDasRubricas([R("SALARIO EMPREGADO", 2000), R("HORAS EXTRAS 50%", 100), R("REFLEXO EXTRAS DSR", 20), R("I.N.S.S.", 0, 180), R("INSS DIFERENCA FERIAS", 0, 7.3), R("VALE TRANSPORTE", 0, 120)]);
    expect(r).toEqual({ inss: 187.3, adiantamento: 0, extras: 120, soProLabore: false, retidos: [] });
  });
  it("adiantamento é o do salário: o de férias, o do 13º e o vale-transporte, não", () => {
    const a = (d: string) => resumoDasRubricas([R(d, 0, 300)]).adiantamento;
    expect(["ADIANTAMENTO SALARIAL", "DESC. ADTO SALARIO", "VALE"].map(a)).toEqual([300, 300, 300]);
    expect(["ADIANTAMENTO DE FERIAS", "ADIANT. 13. SALARIO", "VALE TRANSPORTE", "VALE ALIMENTACAO"].map(a)).toEqual([0, 0, 0, 0]);
  });
  it("IRRF, pensão e consignado são pagos à parte", () => {
    expect(resumoDasRubricas([R("IRRF", 0, 50), R("PENSAO ALIMENTICIA", 0, 400), R("EMPRESTIMO CONSIGNADO", 0, 90)]).retidos).toEqual([
      { nome: "IRRF descontado", valor: 50 }, { nome: "Pensão alimentícia", valor: 400 }, { nome: "Empréstimo consignado", valor: 90 },
    ]);
  });
  it("o item do Frivo que o contador já pagou não entra de novo", () => {
    const rs = [R("SALARIO EMPREGADO", 2000), R("GRATIFICACAO DE FUNCAO", 300), R("PREMIO PRODUCAO", 50), R("COMISSOES", 10), R("PRO-LABORE", 5000)];
    expect(["Gratificação", "Comissão", "Pró-labore"].map((n) => jaNoContracheque(n, rs))).toEqual([true, true, true]);
    expect(["Assiduidade", "Prêmio assiduidade", "Salário família", "Ajuda de custo"].map((n) => jaNoContracheque(n, rs))).toEqual([false, false, false, false]);
  });
});

describe("de quem é", () => {
  const gente = [{ id: "1", nome: "José Luís de Sousa" }, { id: "2", nome: "Thiago Henrique dos Santos" }, { id: "3", nome: "Maria Aparecida Lima" }, { id: "4", nome: "Maria Aparecida Lima Rocha" }];
  const casar = (nome: string, codigo = "9", codigos = [] as { codigo: string; nome: string; colaboradorId: string }[]) => casarContracheque({ codigo, nome }, gente, codigos);

  it("pelo nome, sem acento e com as grafias trocadas", () => {
    expect(casar("JOSE LUIZ SOUZA")).toEqual({ colaboradorId: "1", por: "NOME" });
    expect(casar("TIAGO HENRIQUE SANTOS")).toEqual({ colaboradorId: "2", por: "NOME" });
    expect(casar("MARIA APARECIDA LIMA")).toEqual({ colaboradorId: "3", por: "NOME" });
  });
  it("na dúvida pergunta, com o parecido primeiro", () => {
    expect(casar("MARIA A LIMA")).toEqual({ colaboradorId: null, parecidos: ["3", "4"] });
    expect(casar("JOSE LUIZ")).toEqual({ colaboradorId: null, parecidos: ["1"] });
    expect(casar("CARLOS PEREIRA")).toEqual({ colaboradorId: null, parecidos: [] });
    expect(casarContracheque({ codigo: "9", nome: "ANA LIMA" }, [{ id: "a", nome: "Ana Lima" }, { id: "b", nome: "Ana de Lima" }], [])).toEqual({ colaboradorId: null, parecidos: ["a", "b"] });
  });
  it("o código aprendido vale mais que o nome; com outro nome, pergunta", () => {
    const codigos = [{ codigo: "9", nome: "M APARECIDA L ROCHA", colaboradorId: "4" }];
    expect(casar("M APARECIDA L ROCHA", "9", codigos)).toEqual({ colaboradorId: "4", por: "CODIGO" });
    expect(casar("JOSE LUIZ DE SOUZA", "9", codigos)).toEqual({ colaboradorId: null, parecidos: ["1"] });
  });
});
