/**
 * O corpo do modelo de e-mail em texto comum (lib/email-texto): ida e volta sem perder o que a empresa personalizou.
 */
import { describe, expect, it } from "vitest";
import { TEMPLATES_PADRAO } from "@/lib/email-templates";
import { CORPO_EMAIL_MAX, conversaoSemPerda, htmlParaTexto, limiteDoCorpo, listarPerdas, textoParaHtml } from "@/lib/email-texto";

const corpoDe = (tipo: string) => TEMPLATES_PADRAO.find((t) => t.tipo === tipo)!.corpo;

describe("os textos de fábrica", () => {
  it("todos abrem em texto, sem perda, sem código à vista e dentro do limite; sem mexer, voltam letra por letra", () => {
    for (const t of TEMPLATES_PADRAO) {
      const r = htmlParaTexto(t.corpo);
      expect([t.tipo, r.perdas]).toEqual([t.tipo, []]);
      expect([t.tipo, /<|>|&[a-z#]/i.test(r.texto)]).toEqual([t.tipo, false]);
      expect([t.tipo, r.texto.length > 0 && r.texto.length <= CORPO_EMAIL_MAX]).toEqual([t.tipo, true]);
      expect([t.tipo, textoParaHtml(r.texto, t.corpo)]).toEqual([t.tipo, t.corpo]);
    }
  });

  it("um parágrafo por bloco, com linha em branco entre eles; a variável em bloco fica sozinha", () => {
    expect(htmlParaTexto(corpoDe("BOLETO_EMITIDO")).texto).toBe([
      "Olá, {{cliente_nome}}.", "O boleto de {{descricao}}, no valor de {{valor}}, vence em {{vencimento}}.", "Linha digitável:", "{{linha_digitavel}}", "{{pix_boleto}}",
    ].join("\n\n"));
  });

  it("qualquer edição de fim de texto deixa os outros parágrafos idênticos", () => {
    for (const t of TEMPLATES_PADRAO) {
      const novo = textoParaHtml(`${htmlParaTexto(t.corpo).texto}\n\nAtenciosamente,\nEquipe`, t.corpo);
      expect([t.tipo, novo]).toEqual([t.tipo, `${t.corpo}<p>Atenciosamente,<br>Equipe</p>`]);
    }
  });
});

describe("a volta para HTML", () => {
  it("trocar uma palavra: o parágrafo guarda o estilo e o negrito; os outros não mudam", () => {
    const base = corpoDe("COBRANCA_ATRASO");
    const texto = htmlParaTexto(base).texto.replace("está em aberto", "continua em aberto").replace("desconsidere esta mensagem", "desconsidere este e-mail");
    expect(textoParaHtml(texto, base)).toBe(base.replace("está em aberto", "continua em aberto").replace("desconsidere esta mensagem", "desconsidere este e-mail"));
  });

  it("parágrafo novo no meio não troca o estilo dos vizinhos", () => {
    const base = '<p>Olá, <strong>{{cliente_nome}}</strong>.</p><p style="color:#666;font-size:13px">Letra pequena do fim.</p>';
    expect(textoParaHtml("Olá, {{cliente_nome}}.\n\nTexto novo & <teste>\n\nLetra pequena no fim.", base))
      .toBe('<p>Olá, <strong>{{cliente_nome}}</strong>.</p><p>Texto novo &amp; &lt;teste&gt;</p><p style="color:#666;font-size:13px">Letra pequena no fim.</p>');
  });

  it("o negrito fica na mesma ocorrência; o trecho apagado perde só o dele", () => {
    const base = "<p>valor {{valor}} e <strong>{{valor}}</strong> com <b>prazo</b></p>";
    expect(textoParaHtml("valor {{valor}} e {{valor}} com prazo novo", base)).toBe("<p>valor {{valor}} e <strong>{{valor}}</strong> com <b>prazo</b> novo</p>");
    expect(textoParaHtml("valor {{valor}} e {{valor}}", base)).toBe("<p>valor {{valor}} e <strong>{{valor}}</strong></p>");
  });

  it("as quebras de linha ficam: simples, linha em branco e várias seguidas", () => {
    for (const t of ["a\nb", "a\n\nb", "a\n\n\nb", "a\n\n\n\nb", "a\n\n\n\n\nb\nc"]) expect(htmlParaTexto(textoParaHtml(t)).texto).toBe(t);
    expect(textoParaHtml("a\r\nb")).toBe("<p>a<br>b</p>");
  });

  it("a variável que já vem montada sai fora do parágrafo", () => {
    expect(textoParaHtml("Pague com {{pix_boleto}} hoje")).toBe("<p>Pague com</p>{{pix_boleto}}<p>hoje</p>");
    expect(textoParaHtml("{{mensagem_relatorio}}")).toBe("{{mensagem_relatorio}}");
  });

  it("sinais do texto não viram marcação, e voltam iguais", () => {
    const t = 'Clima & Cia <teste> "aspas" d\'água';
    expect(textoParaHtml(t)).not.toContain("<teste>");
    expect(htmlParaTexto(textoParaHtml(t)).texto).toBe(t);
  });
});

describe("o modelo personalizado em HTML", () => {
  it("parágrafos, títulos, negrito, cores e recuos do código: abre em texto, sem perda", () => {
    const html = '\n<h2 style="color:#0a0">Aviso</h2>\n<div>Olá,\n   <span style="color:red">{{cliente_nome}}</span>&nbsp;&amp; equipe.<br/>Até logo</div>\n';
    expect(htmlParaTexto(html)).toEqual({ texto: "Aviso\n\nOlá, {{cliente_nome}}\u00a0& equipe.\nAté logo", perdas: [] });
    expect(textoParaHtml(htmlParaTexto(html).texto, html)).toBe(html);
  });

  it("texto solto, sem parágrafo, abre e volta igual", () => {
    expect(htmlParaTexto("Bom dia<br><br>Segue")).toEqual({ texto: "Bom dia\n\nSegue", perdas: [] });
    expect(textoParaHtml("Bom dia\n\nSegue", "Bom dia<br><br>Segue")).toBe("Bom dia<br><br>Segue");
  });

  it("link, imagem, tabela, lista e código: não converte sozinho, e diz o que é", () => {
    const perdas = (h: string) => htmlParaTexto(h).perdas;
    expect(perdas('<p>Veja <a href="https://x.com">aqui</a></p>')).toEqual(["link"]);
    expect(perdas('<p><img src="a.png"></p>')).toEqual(["imagem"]);
    expect(perdas("<table><tr><td>a</td></tr></table>")).toEqual(["tabela"]);
    expect(perdas("<ul><li>a</li><li>b</li></ul>")).toEqual(["lista"]);
    for (const h of ["<!-- x --><p>a</p>", "<style>p{}</style>", "<div><p>a</p></div>", "<p><strong>a</p>", "<p>a &foo; b</p>"]) expect([h, perdas(h)]).toEqual([h, expect.arrayContaining(["formatação em código"])]);
    expect(conversaoSemPerda("<p>a</p>")).toBe(true);
    expect(listarPerdas(["link", "tabela", "imagem"])).toBe("link, tabela e imagem");
  });

  it("o texto de quem escolhe reescrever traz o que se lê", () => {
    expect(htmlParaTexto('<p>Itens:</p><ul><li>Filtro</li><li>Gás</li></ul><p>Veja <a href="#">o site</a></p>').texto).toBe("Itens:\n\nFiltro\nGás\n\nVeja o site");
  });

  it("o modelo que já passava do limite continua podendo ser salvo", () => {
    expect(limiteDoCorpo("a".repeat(1500))).toBe(1500);
    expect(limiteDoCorpo("curto")).toBe(1000);
  });
});
