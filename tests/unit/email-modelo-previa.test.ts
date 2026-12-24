/**
 * Prévia dos modelos de e-mail (prova de 22/12, linha 35): o assunto aparece resolvido acima da prévia, e o exemplo do
 * prazo segue o texto do envio (textoPrazo: "em 3 dias"). Com "vence em 3 dias" no exemplo, o lembrete saía
 * "cobrança vence vence em 3 dias" na prévia, diferente do e-mail que o cliente recebe.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { TEMPLATES_PADRAO, substituirVariaveis, textoPrazo } from "@/lib/email-templates";
import { deQuem } from "@/lib/email-remetente";
import { corpoSemPix, modeloAtual, modeloDoAutomatico, temTextoProprio } from "@/lib/relatorio-envio/modelo";
import { AMOSTRA_EMAIL, amostraDoModelo } from "@/lib/email-variaveis";

describe("prévia dos modelos de e-mail", () => {
  it("o exemplo do prazo é o mesmo texto do envio", () => {
    expect(AMOSTRA_EMAIL.prazo_vencimento).toBe(textoPrazo(3));
  });

  it("o lembrete de vencimento sai inteiro na prévia, assunto e corpo", () => {
    const t = TEMPLATES_PADRAO.find((x) => x.tipo === "LEMBRETE_VENCIMENTO")!;
    const amostra = amostraDoModelo(t.tipo);
    expect(substituirVariaveis(t.assunto, amostra)).toBe(`Vence em 3 dias: ${AMOSTRA_EMAIL.descricao} · Sua Empresa`);
    expect(substituirVariaveis(t.corpo, amostra)).toContain("vence <strong>em 3 dias</strong>");
  });

  it("o assunto diz qual é a cobrança; a cópia gravada e nunca editada acompanha, a editada fica", () => {
    for (const tipo of ["LEMBRETE_VENCIMENTO", "COBRANCA_ATRASO", "CONFIRMACAO_PAGAMENTO"]) {
      expect(TEMPLATES_PADRAO.find((t) => t.tipo === tipo)!.assunto).toContain("{{descricao}}");
    }
    const atraso = TEMPLATES_PADRAO.find((t) => t.tipo === "COBRANCA_ATRASO")!;
    for (const sep of ["\u2014", "·"]) {
      const gravado = { tipo: "COBRANCA_ATRASO", assunto: `Cobrança em atraso ${sep} {{empresa_nome}}`, corpo: atraso.corpo };
      expect([modeloAtual(gravado).assunto, temTextoProprio(gravado)]).toEqual([atraso.assunto, false]);
    }
    expect(modeloAtual({ tipo: "COBRANCA_ATRASO", assunto: "Aviso do financeiro", corpo: atraso.corpo }).assunto).toBe("Aviso do financeiro");
  });

  it("os lembretes levam a chave Pix; a cópia nunca editada do texto antigo acompanha, a editada fica", () => {
    for (const tipo of ["LEMBRETE_VENCIMENTO", "COBRANCA_ATRASO"] as const) {
      const f = TEMPLATES_PADRAO.find((t) => t.tipo === tipo)!;
      expect(f.corpo).toContain("{{pix_empresa}}");
      expect(f.corpo).not.toContain("botão abaixo");
      const antigo = { tipo, assunto: f.assunto, corpo: corpoSemPix(tipo) };
      expect(antigo.corpo).not.toContain("pix_empresa");
      expect(antigo.corpo.includes("O pagamento pode ser feito pelo botão abaixo.")).toBe(tipo === "COBRANCA_ATRASO");
      expect([modeloAtual(antigo).corpo, temTextoProprio(antigo)]).toEqual([f.corpo, false]);
      expect(modeloAtual({ ...antigo, corpo: `${antigo.corpo}<p>Meu texto</p>` }).corpo).toContain("Meu texto");
    }
  });

  it("relatório: o assunto diz a OS; a cópia nunca editada não conta como texto próprio (o automático segue com o modelo OS concluída)", () => {
    const rel = TEMPLATES_PADRAO.find((t) => t.tipo === "RELATORIO_SERVICO")!, concluida = TEMPLATES_PADRAO.find((t) => t.tipo === "OS_CONCLUIDA")!;
    expect(substituirVariaveis(rel.assunto, { numero_os: "OS-12", empresa_nome: "Polar" })).toBe("Relatório de serviço da OS-12 · Polar");
    const antigo = { tipo: rel.tipo, assunto: "Relatório de serviço · {{empresa_nome}}", corpo: rel.corpo, ativo: true };
    expect(modeloDoAutomatico([antigo, { ...concluida, ativo: true }])).toBe("OS_CONCLUIDA");
  });

  it("quem manda: o nome configurado; sem ele, o da empresa; com sinal, entre aspas", () => {
    expect(deQuem("Polar", "a@x.com", "Polar Ltda.")).toBe("Polar <a@x.com>");
    expect(deQuem("  ", "a@x.com", "Polar Climatização")).toBe("Polar Climatização <a@x.com>");
    expect(deQuem(null, "a@x.com", 'Silva, "Frio" Ltda.')).toBe('"Silva, \\"Frio\\" Ltda." <a@x.com>');
    expect(deQuem(null, "a@x.com")).toBe("a@x.com");
  });

  it("o editor mostra o assunto resolvido acima da prévia", () => {
    const src = readFileSync("components/config/editor-modelo-email.tsx", "utf8");
    expect(src).toContain("data-previa-assunto");
    expect(src).toMatch(/substituirVariaveis\(assunto, exemplos\)/);
  });
});
