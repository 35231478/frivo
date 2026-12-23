/**
 * Frivo IA › manuais: as regras puras (lib/manuais/regras). Códigos da pergunta, marca e modelo, o código lido pela IA
 * conferido contra a página, o trecho literal, o assunto perigoso, a tabela CSV, os textos da tela.
 */
import { describe, expect, it } from "vitest";
import {
  MSG, assuntoPerigoso, codigoNoTexto, codigosDaPergunta, conferirCodigo, cortarTrecho, forcaDoModelo, hrefDaFonte, lerTabelaCsv,
  marcaCombina, normalizarCodigo, paginaComCodigos, pontosDaPagina, pontosDeTabela, posicaoDoCodigo, rotuloDaFonte, termosDaPergunta, textoDaTabela, trechoDaPagina,
} from "@/lib/manuais/regras";

describe("códigos de erro", () => {
  it("acha o código na pergunta do jeito que o técnico digita", () => {
    expect(codigosDaPergunta("E4 neste cassete")).toEqual(["E4"]);
    expect(codigosDaPergunta("erro e-4 piscando")).toEqual(["E4"]);
    expect(codigosDaPergunta("o que é CH 05?")).toEqual(["CH05"]);
    expect(codigosDaPergunta("display mostra P1 e depois U4")).toEqual(["P1", "U4"]);
    expect(codigosDaPergunta("erro 43 no split")).toEqual(["43"]);
    // refrigerante, norma e capacidade não são código
    expect(codigosDaPergunta("carga de R410A e R32 pela NBR16401")).toEqual([]);
    expect(codigosDaPergunta("limpeza do filtro")).toEqual([]);
  });

  it("normaliza e acha o código como palavra no texto, nunca dentro de outro", () => {
    expect(normalizarCodigo(" e-4 ")).toBe("E4");
    expect(codigoNoTexto("E4", "Código E-4: falha")).toBe(true);
    expect(codigoNoTexto("E4", "Código E 4: falha")).toBe(true);
    expect(codigoNoTexto("E4", "E41 sensor; PE4 placa")).toBe(false);
    expect(posicaoDoCodigo("CH05", "Tabela\nCH05 Erro")).toBe(7);
    expect(paginaComCodigos("E1 erro; E2 erro")).toBe(true);
    expect(paginaComCodigos("Use R410A no lugar do R22")).toBe(false);
    // no manual grande, a tabela de erro passa na frente da especificação cheia de modelos
    const especificacao = Array.from({ length: 60 }, (_, i) => `A${i + 1} 7,1 kW`).join("; ");
    expect(pontosDeTabela("Códigos de erro\nE1 sensor\nE2 placa")).toBeGreaterThan(pontosDeTabela(especificacao));
    expect(pontosDeTabela("Error codes: U4")).toBeGreaterThan(pontosDeTabela("U4 na página 9"));
  });

  it("o código lido pela IA só entra se estiver escrito na página; o que não está escrito fica vazio", () => {
    const paginas = new Map([[7, "E4 Falha no sensor da serpentina. Causa: sensor solto. Solução: conferir o conector do sensor."]]);
    expect(conferirCodigo({ codigo: "E4", descricao: "Falha no sensor da serpentina.", causa: "sensor solto.", solucao: "conferir o conector do sensor.", pagina: 7 }, paginas))
      .toEqual({ codigo: "E4", descricao: "Falha no sensor da serpentina.", causa: "sensor solto.", solucao: "conferir o conector do sensor.", pagina: 7 });
    expect(conferirCodigo({ codigo: "E4", descricao: "Falha no sensor da serpentina.", causa: null, solucao: "Recarregue o gás até 120 psi.", pagina: 7 }, paginas)?.solucao).toBeNull();
    expect(conferirCodigo({ codigo: "E9", descricao: "Falha no sensor da serpentina.", causa: null, solucao: null, pagina: 7 }, paginas)).toBeNull();
    expect(conferirCodigo({ codigo: "E4", descricao: "Compressor travado por falta de óleo.", causa: null, solucao: null, pagina: 7 }, paginas)).toBeNull();
    expect(conferirCodigo({ codigo: "E4", descricao: "Falha no sensor da serpentina.", causa: null, solucao: null, pagina: 3 }, paginas)).toBeNull();
    expect(conferirCodigo({ codigo: "E4", descricao: "Falha no sensor da serpentina.", causa: null, solucao: null, pagina: null }, paginas)).toBeNull();
  });
});

describe("marca e modelo", () => {
  it("a marca do manual vale pelo nome inteiro, sem acento nem caixa", () => {
    expect(marcaCombina("LG", "LG Electronics")).toBe(true);
    expect(marcaCombina("Springer Midea", "springer midea")).toBe(true);
    expect(marcaCombina("LG", "Elgin")).toBe(false);
    expect(marcaCombina("Midea", "Springer Midea")).toBe(true);
    expect(marcaCombina("LG", null)).toBe(false);
  });

  it("modelo vazio vale para a marca toda; a série vale pelo início; vários modelos com barra", () => {
    expect(forcaDoModelo(null, "ATNQ24GPLE7")).toBe(0);
    expect(forcaDoModelo("ATNQ", "ATNQ24GPLE7")).toBe(1);
    expect(forcaDoModelo("ATNQ18 / ATNQ24GPLE7", "atnq24-gple7")).toBe(2);
    expect(forcaDoModelo("K4", "K4 Cassete")).toBe(1);
    expect(forcaDoModelo("K", "K4 Cassete")).toBeNull();
    expect(forcaDoModelo("ARNU", "ATNQ24GPLE7")).toBeNull();
    expect(forcaDoModelo("ATNQ", "")).toBeNull();
  });
});

describe("busca por assunto e trecho literal", () => {
  const pagina = "Limpeza do filtro de ar\nRetire a grelha frontal e puxe o filtro de ar para baixo.\nLave o filtro com água corrente.";

  it("as palavras que importam e a página que tem a maioria delas", () => {
    expect(termosDaPergunta("como fazer a limpeza do filtro neste cassete?")).toEqual(["limp", "filt"]);
    expect(pontosDaPagina(pagina, termosDaPergunta("limpeza do filtro"))).toBe(2);
    expect(pontosDaPagina(pagina, termosDaPergunta("troca do capacitor"))).toBe(0);
  });

  it("o trecho é cópia do texto da página, cortado em palavra", () => {
    const t = trechoDaPagina(pagina, ["limp", "filt"]);
    expect(pagina).toContain(t.replace(/ …$/, ""));
    const longo = `${"palavra ".repeat(200)}E4 Falha no sensor ${"fim ".repeat(200)}`;
    const c = cortarTrecho(longo, posicaoDoCodigo("E4", longo));
    expect(c).toMatch(/^… /);
    expect(c).toMatch(/ …$/);
    expect(c).toContain("E4 Falha no sensor");
    expect(c.length).toBeLessThan(560);
  });

  it("elétrico, gás e pressão são marcados", () => {
    for (const p of ["como recarregar o gás", "pressão de sucção", "tensão no capacitor", "teste com nitrogênio", "solda na linha", "carga de R-410A"]) expect(assuntoPerigoso(p), p).toBe(true);
    for (const p of ["limpeza do filtro", "E4 neste cassete", "dreno entupido"]) expect(assuntoPerigoso(p), p).toBe(false);
  });
});

describe("tabela CSV", () => {
  it("lê com ponto e vírgula, aspas e acento no cabeçalho; marca e modelo opcionais", () => {
    const r = lerTabelaCsv('\uFEFFCódigo;Descrição;Solução\nE1;"Erro de comunicação; cabo";Conferir o cabo\nE2;Sensor;\n');
    expect(r).toEqual({ ok: true, linhas: [
      { marca: null, modelo: null, codigo: "E1", descricao: "Erro de comunicação; cabo", causa: null, solucao: "Conferir o cabo", linha: 2 },
      { marca: null, modelo: null, codigo: "E2", descricao: "Sensor", causa: null, solucao: null, linha: 3 },
    ] });
    expect(lerTabelaCsv("code,description,cause\nF1,Room sensor,Broken")).toMatchObject({ ok: true, linhas: [{ codigo: "F1", descricao: "Room sensor", causa: "Broken" }] });
    // o CSV do Excel no Brasil sai em Windows-1252; o UTF-8 continua valendo
    const csv = "Código;Descrição;Solução\nE1;Falha na comunicação;Conferir a ligação";
    const linhas = [{ codigo: "E1", descricao: "Falha na comunicação", solucao: "Conferir a ligação" }];
    expect(lerTabelaCsv(textoDaTabela(new Uint8Array(Buffer.from(csv, "latin1"))))).toMatchObject({ ok: true, linhas });
    expect(lerTabelaCsv(textoDaTabela(new TextEncoder().encode(csv)))).toMatchObject({ ok: true, linhas });
    expect(lerTabelaCsv("nome;valor\nA;1")).toEqual({ ok: false, erro: MSG.tabelaSemColunas });
    expect(lerTabelaCsv("codigo;descricao\n")).toEqual({ ok: false, erro: MSG.tabelaVazia });
  });
});

describe("a fonte citada", () => {
  it("o PDF abre na página; a tabela, na linha", () => {
    expect(hrefDaFonte("m1", 12, "PDF")).toBe("/api/manuais/m1/arquivo?inline=1#page=12");
    expect(hrefDaFonte("m1", 8, "TABELA")).toBe("/api/manuais/m1/arquivo?inline=1&linha=8#l8");
    expect(hrefDaFonte("m1", null, "PDF")).toBe("/api/manuais/m1/arquivo?inline=1");
    expect(rotuloDaFonte({ nome: "Manual Cassete", tipo: "PDF", pagina: 12 })).toBe("Manual Cassete, p. 12");
    expect(rotuloDaFonte({ nome: "Códigos", tipo: "TABELA", pagina: 8 })).toBe("Códigos, linha 8");
  });

  it("os textos da tela: curtos, sem tom de assistente", () => {
    for (const [k, v] of Object.entries(MSG)) {
      expect(v.length, k).toBeLessThan(110);
      expect(v, k).not.toMatch(/você|!|por favor|com sucesso|Olá/i);
    }
  });
});
