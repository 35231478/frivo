/**
 * EDITOR DA NOTA (Frente F, item 3b): os e-mails que recebem a NFS-e (não vão ao PlugNotas).
 */
import { describe, expect, it } from "vitest";
import { emailValido, MAX_EMAILS_NOTA, normalizarEmails, separarEmails } from "@/lib/nfse/emails";
import { corpoNotaPlugNotas } from "@/lib/nfse/nota";

describe("e-mails da nota", () => {
  it("só os válidos, sem repetir (sem diferença de maiúscula), na ordem", () => {
    expect(normalizarEmails([" a@x.com ", "A@X.com", "b@x", "", 3, null, "c@y.com.br", "d e@x.com"])).toEqual(["a@x.com", "c@y.com.br"]);
    expect(normalizarEmails(null)).toEqual([]);
  });
  it("até o teto", () => {
    const muitos = Array.from({ length: 15 }, (_, i) => `p${i}@x.com`);
    expect(normalizarEmails(muitos)).toHaveLength(MAX_EMAILS_NOTA);
  });
  it("separa o que foi colado com vírgula, ponto e vírgula ou espaço", () => {
    expect(separarEmails("a@x.com; b@x.com, c@x.com  d@x.com")).toEqual(["a@x.com", "b@x.com", "c@x.com", "d@x.com"]);
    expect(emailValido("a@x.com")).toBe(true);
    expect(emailValido("a@x.com;b@x.com")).toBe(false);
  });
  it("o corpo do PlugNotas continua com um e-mail só no tomador (o da lista nunca entra)", () => {
    const corpo = corpoNotaPlugNotas({
      id: "n1", prestadorCnpj: "12345678000190",
      tomador: { id: "c1", nome: "Cliente", cpfCnpj: "11222333000181", email: "nf@x.com", endereco: "Av. Goiás", numero: "1", bairro: "Centro", cidade: "Goiânia", estado: "GO", cep: "74000000", codigoCidade: "5208707" },
      servico: { codigo: "14.01", codigoTributacao: "140101", aliquota: 2, retido: false } as any,
      discriminacao: "Serviço", valorServicos: 100, valorDesconto: 0,
    } as any);
    expect(corpo.tomador.email).toBe("nf@x.com");
    expect(JSON.stringify(corpo)).not.toMatch(/emails/);
  });
});
