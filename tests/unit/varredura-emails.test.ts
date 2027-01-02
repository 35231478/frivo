/**
 * Varredura (Financeiro, portais, relatórios e PDFs), PR 3: e-mails e mensagens ao cliente.
 *  - EML-01 e 02: sem "não responda" no rodapé; a resposta vai para a empresa;
 *  - EML-03, 04 e 05: sem "(s)", "(ns)", "(es)" e "(a)" no texto (fora o "Prezado(a)" formal), sem exclamação nem
 *    pergunta de vendedor, e o prazo pronto ("hoje", "amanhã", "em 3 dias");
 *  - EML-06: modelo próprio para a nova senha do portal, com "1 hora";
 *  - EML-08: o link do relatório só no botão; "—" nos assuntos;
 *  - EML-09: a cobrança pelo WhatsApp diz o que é, como pagar e quem cobra;
 *  - EML-10 e 11: o logo em anexo em linha (não em `data:`), só a altura fixa; cores pelos tokens;
 *  - EML-12 e 13: "Ver orçamento" no vencido, valores escapados, a lista de variáveis completa;
 *  - POR-12 e 14: a cor da empresa no cabeçalho e no botão; sem artigo antes do nome da empresa.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import {
  TEMPLATES_PADRAO, VARIAVEIS_DISPONIVEIS, montarEmailHtml, substituirVariaveis, substituirVariaveisHtml, textoPrazo,
} from "@/lib/email-templates";
import { acento, neutro } from "@/lib/ui/tokens";
import { mensagemParaHtml } from "@/lib/relatorio-envio/regras";
import { mensagemCobranca } from "@/lib/financeiro/mensagem-cobranca";
import { mensagemPedido } from "@/lib/os/aceite";

const RAIZ = path.resolve(__dirname, "../..");
const ler = (f: string) => readFileSync(path.join(RAIZ, f), "utf8");
const EMPRESA = { nome: "Clima & Cia", telefone: "(62) 3333-4444", email: "contato@clima.exemplo" };

describe("EML-01 e 02: a resposta do cliente chega à empresa", () => {
  it("o rodapé não manda \"não responder\"", () => {
    const html = montarEmailHtml({ empresa: EMPRESA, corpoHtml: "<p>x</p>" });
    expect(html).not.toMatch(/não responda/i);
  });

  it("sem \"Responder para\" configurado: o de quem chama, senão o e-mail da empresa; o pedido de compra volta ao comprador", () => {
    const s = ler("lib/email.ts");
    expect(s).toContain("cfg.replyTo ?? (p.responderPara?.trim() || empresa.email?.trim() || undefined)");
    expect(s).toContain("responderPara: p.comprador?.email");
  });
});

describe("EML-03, 04 e 05: tom de documento", () => {
  const textos = TEMPLATES_PADRAO.map((t) => ({ tipo: t.tipo, texto: `${t.assunto}\n${t.corpo}\n${t.botaoLabel ?? ""}` }));

  it("sem plural nem gênero entre parênteses (o \"Prezado(a)\" formal dos avisos de pedido de compra fica)", () => {
    for (const { tipo, texto } of textos) {
      expect(texto.replace(/Prezado\(a\)/g, ""), tipo).not.toMatch(/\((s|ns|es|a)\)/);
    }
  });

  it("saudação única: nenhum modelo de fábrica começa com \"Prezado(a)\"", () => {
    for (const { tipo, texto } of textos) expect(texto, tipo).not.toMatch(/Prezad/);
  });

  it("sem exclamação, sem pergunta no assunto e sem frase de vendedor", () => {
    for (const { tipo, texto } of textos) {
      expect(texto, tipo).not.toMatch(/!/);
      expect(texto, tipo).not.toMatch(/Aproveite|podemos renovar|menos de um minuto|Obrigado/i);
    }
    for (const t of TEMPLATES_PADRAO) expect(t.assunto, t.tipo).not.toMatch(/\?/);
  });

  it("o prazo vem pronto: nunca \"em 0 dias\" nem \"em 1 dias\"", () => {
    expect([0, -2, 1, 2, 15].map(textoPrazo)).toEqual(["hoje", "hoje", "amanhã", "em 2 dias", "em 15 dias"]);
    for (const tipo of ["LEMBRETE_VENCIMENTO", "ORCAMENTO_VENCENDO"]) {
      const t = TEMPLATES_PADRAO.find((x) => x.tipo === tipo)!;
      expect(`${t.assunto}${t.corpo}`, tipo).toContain("{{prazo_vencimento}}");
      expect(`${t.assunto}${t.corpo}`, tipo).not.toContain("{{dias_para_vencer}}");
    }
    // O número continua indo, para os modelos que a empresa editou
    expect(ler("lib/email.ts")).toContain("dias_para_vencer: String(dias), prazo_vencimento: textoPrazo(dias)");
  });

  it("a mensagem do aceite pelo WhatsApp sem exclamação", () => {
    expect(mensagemPedido({ contato: "Maria Souza", numeroOs: "OS-1", empresa: "E", url: "u" })).toMatch(/^Olá, Maria\. Concluímos/);
    expect(mensagemPedido({ numeroOs: "OS-1", empresa: "E", url: "u" })).toMatch(/^Olá\. Concluímos/);
  });
});

describe("POR-14: sem artigo antes do nome da empresa", () => {
  it("nenhum modelo diz \"da\", \"pela\", \"à\" ou \"na\" antes de {{empresa_nome}}", () => {
    for (const t of TEMPLATES_PADRAO) {
      expect(`${t.assunto}${t.corpo}`, t.tipo).not.toMatch(/\b(da|pela|à|na|do|pelo|ao|no)\s+(<strong>)?\{\{empresa_nome\}\}/i);
    }
    expect(ler("lib/relatorio-envio/regras.ts")).not.toContain("feito pela {{empresa_nome}}");
  });
});

describe("EML-06: a nova senha do portal tem modelo próprio", () => {
  it("o contato do cliente lê \"portal do cliente\", e a validade na mesma unidade da tela", () => {
    const t = TEMPLATES_PADRAO.find((x) => x.tipo === "PORTAL_RECUPERACAO_SENHA")!;
    expect(t.assunto).toBe("Nova senha do portal do cliente · {{empresa_nome}}");
    expect(t.corpo).toContain("portal do cliente");
    expect(t.corpo).not.toContain("sistema");
    const s = ler("lib/portal/recuperacao.ts");
    expect(s).toContain('tipo: "PORTAL_RECUPERACAO_SENHA"');
    expect(s).toContain('VALIDADE_RECUPERACAO_PORTAL_MIN === 60 ? "1 hora"');
  });
});

describe("EML-08: menos repetição", () => {
  it("a linha que é só o link do botão sai do corpo do e-mail; o link no meio da frase fica", () => {
    const url = "https://app.exemplo/r/Ab12";
    const html = mensagemParaHtml(`Olá, Ana.\nSegue o relatório.\n${url}`, url);
    expect(html).toBe("<p>Olá, Ana.<br/>Segue o relatório.</p>");
    expect(mensagemParaHtml(`Acesse: ${url}`, url)).toContain(`<a href="${url}">`);
  });

  // Passada 13 (23/12): pedido de não usar travessão no que sai do sistema; o separador único dos assuntos passou de "—" para "·"
  it("os assuntos usam \"·\", nunca \"—\"", () => {
    for (const t of TEMPLATES_PADRAO) expect(t.assunto, t.tipo).not.toContain("—");
  });
});

describe("EML-09: a cobrança pelo WhatsApp", () => {
  const base = { cliente: "Academia Movimento", descricao: "Manutenção de dezembro", valor: "R$ 1.200,00", vencimento: "10/12/2026", empresa: "Clima Exemplo" };

  it("o que é, o valor, o vencimento, a linha do boleto e quem cobra", () => {
    expect(mensagemCobranca({ ...base, linhaDigitavel: "34191.79001 01043.510047", pix: "pix@clima.exemplo" })).toBe([
      "Olá.", "",
      "A cobrança de Manutenção de dezembro, no valor de R$ 1.200,00, vence em 10/12/2026.", "",
      "Linha digitável do boleto: 34191.79001 01043.510047", "",
      "Se o pagamento já foi feito, desconsidere esta mensagem.", "",
      "Clima Exemplo",
    ].join("\n"));
  });

  it("sem boleto, a chave PIX; vencida, diz que está em aberto", () => {
    // Boleto em aberto sem a linha digitável: vai o link, e não a chave PIX, que não daria baixa nele
    expect(mensagemCobranca({ ...base, pix: "pix@clima.exemplo", linkBoleto: "https://frivo.exemplo/b/1" })).toMatch(/Boleto: https:\/\/frivo\.exemplo\/b\/1\n(?![^]*Chave PIX)/);
    const m = mensagemCobranca({ ...base, pix: "pix@clima.exemplo", vencida: true });
    expect(m).toContain("venceu em 10/12/2026 e está em aberto.");
    expect(m).toContain("Chave PIX: pix@clima.exemplo");
    expect(m).not.toMatch(/Prezado\(a\)|Entre em contato para regularização/);
  });

  it("a tela de contas a receber passa quem cobra e a chave PIX", () => {
    expect(ler("components/financeiro/conta-receber-acoes.tsx")).toContain("mensagemCobranca({");
    expect(ler("app/(dashboard)/financeiro/contas-receber/page.tsx")).toContain("select: { nome: true, nomeFantasia: true, pixChave: true }");
  });
});

describe("EML-10, 11 e POR-12: o cabeçalho do e-mail", () => {
  it("a cor da empresa no cabeçalho e no botão; sem ela (ou inválida), o acento do sistema", () => {
    const com = montarEmailHtml({ empresa: EMPRESA, corpoHtml: "", botaoLabel: "Ver", botaoUrl: "https://x", cor: "#7A1F5C" });
    expect(com.match(/background:#7A1F5C/g)).toHaveLength(2);
    const sem = montarEmailHtml({ empresa: EMPRESA, corpoHtml: "", botaoLabel: "Ver", botaoUrl: "https://x", cor: "red;x" });
    expect(sem).toContain(`background:${acento.DEFAULT}`);
    expect(sem).not.toContain("red;x");
  });

  it("o logo por cid, só com a altura fixa (o retangular não deforma); `data:` nunca vai", () => {
    const html = montarEmailHtml({ empresa: { ...EMPRESA, logo: "data:image/png;base64,AAAA" }, corpoHtml: "", logoSrc: "cid:logo-empresa" });
    expect(html).toContain('src="cid:logo-empresa"');
    expect(html).toContain("height:40px;width:auto");
    expect(html).not.toContain('width="40"');
    expect(montarEmailHtml({ empresa: { ...EMPRESA, logo: "data:image/png;base64,AAAA" }, corpoHtml: "" })).not.toContain("data:image");
  });

  it("o logo do cadastro vira um PNG de 80 px de altura", async () => {
    const { logoEmLinha } = await import("@/lib/email");
    const png = await sharp({ create: { width: 800, height: 200, channels: 3, background: "#0E7490" } }).png().toBuffer();
    const buf = await logoEmLinha(`data:image/png;base64,${png.toString("base64")}`);
    const meta = await sharp(buf!).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["png", 320, 80]);
    expect(await logoEmLinha("https://x/logo.png")).toBeNull();
    expect(await logoEmLinha(null)).toBeNull();
  });

  it("sem cor em hex nos modelos nem na tabela da ART", () => {
    const corpoDosModelos = TEMPLATES_PADRAO.map((t) => t.corpo).join("\n");
    // As cores antigas, soltas, saíram; o que aparece no HTML vem dos tokens
    expect(corpoDosModelos).not.toMatch(/#(?:64748b|f8fafc|94a3b8|ffffff)\b/i);
    expect(corpoDosModelos).toContain(neutro.secundario);
    expect(ler("lib/email-templates.ts")).not.toMatch(/#[0-9a-fA-F]{6}\b/);
    expect(ler("lib/arts/art.ts")).not.toMatch(/#[0-9a-fA-F]{6}\b/);
  });
});

describe("EML-12 e 13: botão certo, valores escapados e a lista de variáveis", () => {
  it("o orçamento vencido abre o orçamento: \"Ver orçamento\"", () => {
    expect(TEMPLATES_PADRAO.find((t) => t.tipo === "ORCAMENTO_VENCIDO")!.botaoLabel).toBe("Ver orçamento");
  });

  it("no corpo, o texto entra escapado; o HTML montado pelo sistema entra como está; o assunto não muda", () => {
    const vars = { cliente_nome: 'Clima & <Cia> "SA"', lista_pendencias: "<ul><li>OS-1</li></ul>" };
    expect(substituirVariaveisHtml("<p>{{cliente_nome}}</p>{{lista_pendencias}}", vars)).toBe("<p>Clima &amp; &lt;Cia&gt; &quot;SA&quot;</p><ul><li>OS-1</li></ul>");
    expect(substituirVariaveis("{{cliente_nome}}", vars)).toBe('Clima & <Cia> "SA"');
    expect(montarEmailHtml({ empresa: EMPRESA, corpoHtml: "" })).toContain("Clima &amp; Cia");
    expect(ler("lib/email.ts")).toContain("const corpoHtml = substituirVariaveisHtml(corpoBase, vars) + quadroDeDados(p.dados) + quadroDeValores(p.valores);");
  });

  it("toda variável usada num modelo de fábrica está na lista do editor", () => {
    const usadas = new Set(TEMPLATES_PADRAO.flatMap((t) => [...`${t.assunto}${t.corpo}`.matchAll(/\{\{\s*([a-z_]+)\s*\}\}/g)].map((m) => m[1])));
    for (const v of usadas) expect(VARIAVEIS_DISPONIVEIS as readonly string[], v).toContain(v);
  });
});

describe("ROBO-03: o assunto do PMOC não repete \"PMOC\"", () => {
  const modelo = TEMPLATES_PADRAO.find((t) => t.tipo === "PMOC_DOCUMENTO")!;
  const mensal = TEMPLATES_PADRAO.find((t) => t.tipo === "PMOC_RELATORIO_MENSAL")!;
  const vars = { pmoc_nome: "PMOC 2026/2027 — Clínica Vitta", empresa_nome: "Polar Climatização", mes_referencia: "maio de 2026" };

  it("o plano que já se chama \"PMOC …\" não ganha outro do modelo", () => {
    expect(substituirVariaveis(modelo.assunto, vars)).toBe("PMOC 2026/2027 — Clínica Vitta · Polar Climatização");
    expect(substituirVariaveis(mensal.assunto, vars)).toBe("Relatório de maio de 2026 · PMOC 2026/2027 — Clínica Vitta · Polar Climatização");
    expect(substituirVariaveisHtml("<p>Segue o PMOC <strong>{{pmoc_nome}}</strong>.</p>", vars)).not.toMatch(/PMOC\s+<strong>PMOC/);
    expect(substituirVariaveisHtml("<p>Segue o PMOC {{pmoc_nome}}.</p>", vars)).toBe("<p>Segue o PMOC 2026/2027 — Clínica Vitta.</p>");
  });

  it("o plano com outro nome continua com o \"PMOC\" do modelo", () => {
    expect(substituirVariaveis(modelo.assunto, { ...vars, pmoc_nome: "Matriz 2026" })).toBe("PMOC Matriz 2026 · Polar Climatização");
  });
});
