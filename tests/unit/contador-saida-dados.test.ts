/**
 * O contador e a saída dos dados, as partes puras:
 *  - a conferência do fechamento: cada aviso só quando há o que conferir, no singular e no plural, com onde arrumar;
 *  - os nomes das pastas novas do pacote (extrato por conta, comprovantes) sem acento, barra nem nome vazio;
 *  - a exportação em segundo plano: a situação na tela (vencida, caiu no meio, baixada na hora), o vencimento do link
 *    e os nomes seguros das fotos dentro do ZIP (nunca sai da pasta).
 */
import { describe, expect, it } from "vitest";
import { avisosDoFechamento, extensaoDoTipo, nomeDeArquivo, nomeDoComprovante, type ContagensFechamento } from "@/lib/contador/fechamento";
import { emAndamento, extensaoDaFoto, PRAZO_GERANDO_MS, situacaoNaTela, trechoDeNome, VALIDADE_DIAS, venceEm } from "@/lib/exportacao/segundo-plano-regras";

const ZERO: ContagensFechamento = { mesAberto: false, pagasSemComprovante: 0, semCategoria: 0, nfseComProblema: 0, recebidasSemXml: 0, naoConciliados: 0, contasSemSaldoInicial: 0 };

describe("conferência do fechamento", () => {
  it("nada pendente: nenhum aviso", () => {
    expect(avisosDoFechamento(ZERO, "2026-11")).toEqual([]);
  });

  it("um de cada: singular, na ordem de importância, com onde arrumar", () => {
    const todos = { mesAberto: true, pagasSemComprovante: 1, semCategoria: 1, nfseComProblema: 1, recebidasSemXml: 1, naoConciliados: 1, contasSemSaldoInicial: 1 };
    expect(avisosDoFechamento(todos, "2026-12").map((a) => [a.id, a.texto, a.href])).toEqual([
      ["mesAberto", "O mês ainda não terminou: o que for lançado até o fim só entra se baixar de novo.", "/financeiro/extrato?de=2026-12-01"],
      ["nfseComProblema", "Uma NFS-e do mês sem autorização (rejeitada, interrompida ou na prefeitura): não entra no pacote.", "/financeiro/notas-fiscais"],
      ["pagasSemComprovante", "Uma despesa paga sem comprovante nem anexo.", "/financeiro/contas-pagar"],
      ["semCategoria", "Uma conta baixada sem categoria: fica fora do lugar na DRE.", "/financeiro/extrato"],
      ["recebidasSemXml", "Uma nota recebida sem o XML.", "/financeiro/notas-recebidas"],
      ["naoConciliados", "Um movimento do mês sem conciliar com o extrato do banco.", "/financeiro/extrato"],
      ["contasSemSaldoInicial", "Uma conta financeira sem a data do saldo inicial: o extrato dela não fecha com o banco.", "/financeiro/contas-financeiras"],
    ]);
  });

  it("vários: plural com o número", () => {
    const t = avisosDoFechamento({ ...ZERO, nfseComProblema: 2, pagasSemComprovante: 3, semCategoria: 4, contasSemSaldoInicial: 2 }, "2026-11").map((a) => a.texto);
    expect(t).toEqual([
      "2 NFS-e do mês sem autorização (rejeitada, interrompida ou na prefeitura): não entram no pacote.",
      "3 despesas pagas sem comprovante nem anexo.",
      "4 contas baixadas sem categoria: ficam fora do lugar na DRE.",
      "2 contas financeiras sem a data do saldo inicial: o extrato delas não fecha com o banco.",
    ]);
  });
});

describe("nomes das pastas novas do pacote", () => {
  it("nome de arquivo sem acento, barra nem vazio", () => {
    expect(nomeDeArquivo("Itaú PJ / Conta 2")).toBe("itau-pj-conta-2");
    expect(nomeDeArquivo("../../etc")).toBe("etc");
    expect(nomeDeArquivo("   ")).toBe("sem-nome");
    expect(nomeDeArquivo(null, "conta")).toBe("conta");
    expect(nomeDeArquivo("a".repeat(80))).toHaveLength(60);
  });

  it("extensão pelo tipo; o desconhecido vira .bin", () => {
    expect(["application/pdf", "image/jpeg", "IMAGE/PNG", "image/webp", "application/xml", "application/octet-stream", null].map(extensaoDoTipo))
      .toEqual(["pdf", "jpg", "png", "webp", "xml", "bin", "bin"]);
  });

  it("comprovante: dia, pessoa, descrição e o sufixo", () => {
    expect(nomeDoComprovante({ dia: "2026-11-05", pessoa: "Refrigeração Sul", descricao: "Compra de gás", tipo: "application/pdf", sufixo: "comprovante" }))
      .toBe("2026-11-05-refrigeracao-sul-compra-de-gas-comprovante.pdf");
    expect(nomeDoComprovante({ dia: "2026-11-05", tipo: "image/png" })).toBe("2026-11-05-sem-pessoa-sem-descricao.png");
  });
});

describe("exportação em segundo plano: regras", () => {
  const agora = new Date("2026-12-22T15:00:00Z");
  const antes = (ms: number) => new Date(agora.getTime() - ms);

  it("a situação na tela", () => {
    const base = { criadoEm: antes(60_000), iniciadaEm: null, expiraEm: null };
    expect(situacaoNaTela({ ...base, situacao: null }, agora)).toBe("NA_HORA");
    expect(situacaoNaTela({ ...base, situacao: "NA_FILA" }, agora)).toBe("NA_FILA");
    expect(situacaoNaTela({ ...base, situacao: "GERANDO", iniciadaEm: antes(PRAZO_GERANDO_MS - 1000) }, agora)).toBe("GERANDO");
    expect(situacaoNaTela({ ...base, situacao: "GERANDO", iniciadaEm: antes(PRAZO_GERANDO_MS + 1000) }, agora)).toBe("FALHOU");
    expect(situacaoNaTela({ ...base, situacao: "NA_FILA", criadoEm: antes(PRAZO_GERANDO_MS + 1000) }, agora)).toBe("FALHOU");
    expect(situacaoNaTela({ ...base, situacao: "PRONTA", expiraEm: new Date(agora.getTime() + 1000) }, agora)).toBe("PRONTA");
    expect(situacaoNaTela({ ...base, situacao: "PRONTA", expiraEm: agora }, agora)).toBe("VENCIDA");
    expect(situacaoNaTela({ ...base, situacao: "PRONTA" }, agora)).toBe("VENCIDA");
    expect(situacaoNaTela({ ...base, situacao: "FALHOU" }, agora)).toBe("FALHOU");
    expect(["NA_FILA", "GERANDO", "PRONTA", "FALHOU", "VENCIDA", "NA_HORA"].filter((s) => emAndamento(s as any))).toEqual(["NA_FILA", "GERANDO"]);
  });

  it("o link vale VALIDADE_DIAS (7) dias", () => {
    expect(VALIDADE_DIAS).toBe(7);
    expect(venceEm(agora).toISOString()).toBe("2026-12-29T15:00:00.000Z");
  });

  it("fotos: extensão pela chave ou data URL; nome de pasta nunca sai da pasta", () => {
    expect([ "data:image/jpeg;base64,xx", "data:image/png;base64,x", "e1/foto/abc.webp", "e1/foto/abc", null].map(extensaoDaFoto)).toEqual(["jpg", "png", "webp", "jpg", "jpg"]);
    expect(trechoDeNome("OS 123/A", "x")).toBe("OS-123-A");
    expect(trechoDeNome("..", "sem-numero")).toBe("sem-numero");
    expect(trechoDeNome("../../segredo", "x")).toBe("segredo");
    expect(trechoDeNome(".", "x")).toBe("x");
    expect(trechoDeNome("Câmara fria nº 2", "x")).toBe("Camara-fria-n-2");
  });
});
