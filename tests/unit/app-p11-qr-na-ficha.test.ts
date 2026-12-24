/**
 * P-11 (g3-35) — a regra do QR na ficha do equipamento (lib/tecnico/qr-na-ficha): quando a ficha diz "Sem QR" e
 * quando aparece "Colar etiqueta QR" (a mesma permissão de vincular QR no escritório). E o que fica no código: a rota
 * do app confere a mesma permissão e o módulo, usa o serviço do escritório sem tirar o QR de outro equipamento, e a
 * gravação é com sinal (não é operação da fila do aparelho).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  MSG_QR_SEM_SINAL, ROTULO_COLAR_QR, ROTULO_SEM_QR, msgQrColado, podeColarQr, semQrNoAparelho, urlColarQr,
} from "@/lib/tecnico/qr-na-ficha";

const RAIZ = path.resolve(__dirname, "../..");
const ler = (arq: string) => readFileSync(path.join(RAIZ, arq), "utf8");

const eq = (id: string, qr: { codigo: string } | null) => ({ id, qr }) as any;
const retrato = (lista: any[], modulos?: { equipamentos: boolean; qrcodes: boolean }) => ({ equipamentosUnidade: lista, modulos }) as any;

describe("semQrNoAparelho: a ficha só diz 'Sem QR' quando sabe", () => {
  it("na lista da unidade sem QR: sim; com QR: não", () => {
    const r = retrato([eq("a", null), eq("b", { codigo: "QR-1" })], { equipamentos: true, qrcodes: true });
    expect(semQrNoAparelho(r, "a")).toBe(true);
    expect(semQrNoAparelho(r, "b")).toBe(false);
  });
  it("fora da lista, sem retrato ou com o módulo QR Codes desligado: não diz nada", () => {
    expect(semQrNoAparelho(retrato([eq("a", null)]), "x")).toBe(false);
    expect(semQrNoAparelho(null, "a")).toBe(false);
    expect(semQrNoAparelho(undefined, "a")).toBe(false);
    expect(semQrNoAparelho(retrato([eq("a", null)], { equipamentos: true, qrcodes: false }), "a")).toBe(false);
  });
  it("retrato antigo (sem os módulos): vale a lista", () => {
    expect(semQrNoAparelho(retrato([eq("a", null)]), "a")).toBe(true);
  });
});

describe("podeColarQr: a mesma permissão de vincular QR no escritório", () => {
  const base = { semQr: true, podeGravar: true, modulos: { equipamentos: true, qrcodes: true }, permissao: { editar: true, criar: false } };
  it("Editar ou Criar (como POST /api/equipamentos/[id]/qrcode)", () => {
    expect(podeColarQr(base)).toBe(true);
    expect(podeColarQr({ ...base, permissao: { editar: false, criar: true } })).toBe(true);
    expect(podeColarQr({ ...base, permissao: { editar: false, criar: false } })).toBe(false);
  });
  it("só sem QR, com a OS aberta para gravar e com os módulos", () => {
    expect(podeColarQr({ ...base, semQr: false })).toBe(false);
    expect(podeColarQr({ ...base, podeGravar: false })).toBe(false);
    expect(podeColarQr({ ...base, modulos: { equipamentos: true, qrcodes: false } })).toBe(false);
    expect(podeColarQr({ ...base, modulos: { equipamentos: false, qrcodes: true } })).toBe(false);
    expect(podeColarQr({ ...base, modulos: null })).toBe(true); // retrato antigo: o servidor confere
  });
});

describe("textos e endereço", () => {
  it("os rótulos da ficha e o 'Sem sinal' padrão do app", () => {
    expect(ROTULO_SEM_QR).toBe("Sem QR");
    expect(ROTULO_COLAR_QR).toBe("Colar etiqueta QR");
    expect(MSG_QR_SEM_SINAL).toBe("Sem sinal. Tente de novo quando o sinal voltar.");
    // o mesmo texto de outra ação do app que precisa de sinal (Minha assinatura)
    expect(ler("components/tecnico/minha-assinatura.tsx")).toContain(`MSG_SEM_SINAL_ASSINATURA = "${MSG_QR_SEM_SINAL}"`);
    expect(msgQrColado("QR-0077")).toBe("Etiqueta QR-0077 ligada ao equipamento.");
    expect(urlColarQr("eq 1")).toBe("/api/tecnico/equipamentos/eq%201/qr");
  });
});

describe("o código", () => {
  const rota = ler("app/api/tecnico/equipamentos/[id]/qr/route.ts");
  const servidor = ler("lib/tecnico/qr-na-ficha-server.ts");
  const escritorio = ler("app/api/equipamentos/[id]/qrcode/route.ts");
  it("a rota do app confere a MESMA permissão e o módulo da rota do escritório", () => {
    const permissao = 'exigirAlgumaPermissao([["equipamentos", "editar"], ["equipamentos", "criar"]]';
    expect(escritorio).toContain(permissao);
    // Na rota do app, com { noCampo }: a OS em andamento continua com a assinatura do Frivo em atraso
    expect(rota).toContain(permissao);
    expect(rota).toContain('exigirModuloNaApi(empresaId, "qrcodes")');
    expect(rota).toContain('exigirModuloNaApi(empresaId, "app-tecnico")');
  });
  it("usa o serviço do escritório sem tirar o QR de outro equipamento", () => {
    expect(servidor).toMatch(/vincularQrcode\([^)]*\{ soAvulsa: true \}\)/);
  });
  it("não é operação da fila do aparelho (precisa de sinal)", () => {
    expect(ler("lib/tecnico/sync.ts")).not.toMatch(/colarEtiquetaQr|qr-na-ficha/);
    expect(ler("components/tecnico/ficha-equipamento.tsx")).toContain("fetch(urlColarQr(");
  });
});
