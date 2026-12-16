/**
 * EQP-01 (decisão do Edione em 09/12, proposta 5.3): a aba QR Code da edição do equipamento e o cartão QR da Ficha
 * técnica saíram. O QR fica no botão único "QR Code" da ficha; quem levava à aba abre a ficha com o botão aberto.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PARAM_ABRIR_QR, pediuQrAberto, urlQrDoEquipamento } from "@/lib/equipamento/qr";

const RAIZ = path.resolve(__dirname, "../..");
const fonte = (f: string) => readFileSync(path.join(RAIZ, f), "utf8");

describe("EQP-01: uma porta só para o QR do equipamento", () => {
  it("o endereço da ficha com o 'QR Code' aberto", () => {
    expect(urlQrDoEquipamento("eq1")).toBe("/equipamentos/eq1?qr=1");
    expect(urlQrDoEquipamento("a/b")).toBe("/equipamentos/a%2Fb?qr=1");
    expect(PARAM_ABRIR_QR).toBe("qr");
    expect(pediuQrAberto("1")).toBe(true);
    expect(pediuQrAberto(undefined)).toBe(false);
    expect(pediuQrAberto("0")).toBe(false);
  });

  it("a edição não tem mais a aba QR Code nem a seção do QR", () => {
    const form = fonte("components/forms/equipamento-form.tsx");
    expect(form).not.toContain("EquipamentoQrSection");
    expect(form).not.toMatch(/id: "qrcode"/);
    expect(form).not.toMatch(/"qrcode"/);
  });

  it("o link antigo ?aba=qrcode da edição vai para a ficha com o 'QR Code' aberto", () => {
    expect(fonte("app/(dashboard)/equipamentos/[id]/editar/page.tsx")).toContain('if (aba === "qrcode") redirect(urlQrDoEquipamento(id));');
  });

  it("a Ficha técnica não tem mais o cartão QR; o botão do cabeçalho é o único", () => {
    const perfil = fonte("components/equipamentos/equipamento-perfil.tsx");
    expect(perfil).not.toContain('titulo="QR Code"');
    expect(perfil.match(/<QrBotao /g)).toHaveLength(1);
  });

  it("a lista e o cadastro por foto levam à ficha com o 'QR Code' aberto, não à edição", () => {
    for (const f of ["app/(dashboard)/equipamentos/equipamentos-lista-client.tsx", "components/equipamentos/cadastro-por-foto.tsx"]) {
      expect(fonte(f)).toContain("urlQrDoEquipamento(");
      expect(fonte(f)).not.toContain("aba=qrcode");
    }
  });
});
