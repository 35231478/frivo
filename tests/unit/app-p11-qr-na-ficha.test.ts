/**
 * P-11 (g3-35) — a regra do QR na ficha do equipamento (lib/tecnico/qr-na-ficha): quando a ficha diz "Sem QR" e
 * quando aparece "Colar etiqueta QR" (a mesma permissão de vincular QR no escritório). E o que fica no código: a rota
 * do app confere a mesma permissão e o módulo e usa o serviço do escritório sem tirar o QR de outro equipamento.
 * 24/12: qualquer etiqueta serve (lib/qrcodes/etiqueta-lida) e, sem sinal, a gravação vai para a fila.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  MSG_QR_SEM_SINAL, ROTULO_COLAR_QR, ROTULO_SEM_QR, msgQrColado, podeColarQr, recusaSemSinal, semQrNoAparelho, urlColarQr,
} from "@/lib/tecnico/qr-na-ficha";

import { etiquetaNova, MSG_ETIQUETA_RECUSADA } from "@/lib/qrcodes/etiqueta-lida";
import { lerValorQr } from "@/lib/tecnico/qr-campo";
import { alvoDoQrGrande } from "@/lib/tecnico/ficha-equipamento";
import { NAO_VALEM_RECUSADAS } from "@/lib/tecnico/offline/estado";
import { NAO_TRAVAM, PERDEM_DEPOIS_DE_CONCLUIDA } from "@/lib/tecnico/offline/trava";
import { operacaoSchema } from "@/lib/tecnico/sync";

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
    expect(msgQrColado("QR-0077")).toBe("Etiqueta QR-0077 vinculada ao equipamento.");
    expect(urlColarQr("eq 1")).toBe("/api/tecnico/equipamentos/eq%201/qr");
  });
});

describe("o código", () => {
  const rota = ler("app/api/tecnico/equipamentos/[id]/qr/route.ts");
  const servidor = ler("lib/qrcodes/etiqueta-lida-server.ts");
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
    for (const arq of ["lib/tecnico/qr-na-ficha-server.ts", "app/api/equipamentos/[id]/qrcode/route.ts"]) expect(ler(arq), arq).toContain("vincularEtiquetaLida(");
  });
  it("sem sinal: operação da fila que não segura o serviço; recusada, a ficha volta a dizer 'Sem QR'", () => {
    const op = { id: "00000000-0000-4000-8000-000000000001", em: "2026-12-24T12:00:00.000Z", tipo: "colarEtiquetaQr", atividadeId: "a1", equipamentoId: "e1", dados: { valor: "ETIQUETA-0001" } };
    expect(operacaoSchema.safeParse(op).success).toBe(true);
    expect(operacaoSchema.safeParse({ ...op, dados: { valor: " " } }).success).toBe(false);
    expect([NAO_TRAVAM, PERDEM_DEPOIS_DE_CONCLUIDA, NAO_VALEM_RECUSADAS].map((l) => l.has("colarEtiquetaQr"))).toEqual([true, true, true]);
  });
});

describe("qualquer etiqueta (24/12)", () => {
  const UUID = "0a1b2c3d-1111-4222-8333-444455556666";
  it("o valor lido vira o token: o link inteiro, o UUID do fim em minúsculas ou o texto", () => {
    expect(etiquetaNova(` https://etiquetas.exemplo.test/e/00012345 `)).toEqual({ token: "https://etiquetas.exemplo.test/e/00012345" });
    for (const v of [UUID.toUpperCase(), `https://etiquetas.exemplo.test/#/${UUID.toUpperCase()}`]) expect(etiquetaNova(v), v).toEqual({ token: UUID });
    expect(etiquetaNova("ETQ-00012")).toEqual({ token: "ETQ-00012" });
  });
  it("curta demais, veículo e o código daqui não viram etiqueta nova", () => {
    for (const v of ["1234567", "ETQ-1", "12345678901", "https://app.exemplo.test/qr/abc"]) expect(etiquetaNova(v), v).toEqual({ recusa: "curta" });
    expect(etiquetaNova("123456789012")).toEqual({ token: "123456789012" });
    expect(etiquetaNova("https://app.exemplo.test/veiculos/checklist?veiculoId=v1")).toEqual({ recusa: "veiculo" });
    for (const v of ["QR-2277", "qr 2026-0001", "https://app.exemplo.test/qr/QR-2026-0001"]) expect(etiquetaNova(v), v).toEqual({ recusa: "codigo" });
  });
  it("o endereço da etiqueta (…/qr/<token>) lê de volta o mesmo valor, com qualquer caractere", () => {
    for (const token of ["https://etiquetas.exemplo.test/e/00012345", "ETQ 01/2026 50%", UUID]) {
      const alvo = alvoDoQrGrande({ tokenPublico: token, codigo: "QR-1" }, null, "https://app.exemplo.test");
      expect(lerValorQr((alvo as { url: string }).url).token, token).toBe(token);
    }
    expect(lerValorQr("https://app.exemplo.test/qr/50%").token).toBe("50%");
  });
  it("sem sinal: o que o aparelho já sabe recusa; o resto pergunta", () => {
    const r = retrato([{ ...eq("a", { codigo: "QR-1", tokenPublico: "ETIQUETA-0001" } as any), titulo: "Split A" }, eq("b", null)]);
    const naOs = [{ id: "b", titulo: "Split B" }, { id: "c", titulo: "Split C", etiquetaColada: `https://x.exemplo.test/#/${UUID}` }];
    expect(recusaSemSinal(r, naOs, "b", "ETIQUETA-0001")).toBe("Este QR já é de Split A.");
    expect(recusaSemSinal(r, naOs, "b", UUID)).toBe("Este QR já é de Split C."); // colada agora há pouco, ainda na fila
    expect(recusaSemSinal(r, naOs, "b", "ETQ-1")).toBe(MSG_ETIQUETA_RECUSADA.curta);
    expect(recusaSemSinal(r, naOs, "b", "QR-9999")).toBe(MSG_QR_SEM_SINAL);
    expect(recusaSemSinal(r, naOs, "b", "ETIQUETA-0002")).toBeNull();
  });
});
