/**
 * Acessos por local (#607, item h): o contato que a pessoa digitou no QR sem login, sem banco.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { contatoDigitadoNoQr, telefoneDoContato } from "@/lib/os/quem-abriu";

const ler = (rel: string) => readFileSync(join(__dirname, "../..", rel), "utf8");

describe("o contato digitado no QR", () => {
  it("telefone e e-mail, nessa ordem; um só; nada", () => {
    expect(contatoDigitadoNoQr({ telefone: " (11) 97777-6666 ", email: "ana@x.test" }, false)).toBe("(11) 97777-6666 · ana@x.test");
    expect(contatoDigitadoNoQr({ email: "ana@x.test" }, false)).toBe("ana@x.test");
    expect(contatoDigitadoNoQr({ telefone: "", email: "" }, false)).toBeNull();
  });

  it("logado no portal: nada (o contato já é conhecido)", () => {
    expect(contatoDigitadoNoQr({ telefone: "(11) 97777-6666" }, true)).toBeNull();
  });

  it("o telefone para ligar: só quando o contato começa por ele", () => {
    expect(telefoneDoContato("(11) 97777-6666 · ana@x.test")).toBe("11977776666");
    expect(telefoneDoContato("ana@x.test")).toBeNull();
    expect(telefoneDoContato("123")).toBeNull();
    expect(telefoneDoContato(null)).toBeNull();
  });
});

describe("onde aparece", () => {
  it("a rota do QR grava o campo; a ficha da OS mostra 'Contato', com o link para ligar", () => {
    expect(ler("app/api/qr/[token]/chamado/route.ts")).toContain("solicitanteContato: contatoDigitadoNoQr(d, logado),");
    const ficha = ler("components/os/ficha/ficha-os.tsx");
    expect(ficha).toContain('<Info rotulo="Contato">');
    expect(ficha).toContain("href={`tel:${telefoneDoContato(os.solicitanteContato)}`}");
  });
});
