/**
 * Contratos PR2b (envio automático como no CA) — regras puras:
 *  - "Emitir a NFS-e só quando pago": a ordem das etapas vira aprovação → boleto → NFS-e (quando paga) → concluída;
 *    sem a NFS-e automática a opção não muda nada;
 *  - o dia do e-mail com os detalhes da cobrança: dia 29 a 31 em mês mais curto sai no último dia;
 *  - as permissões: "só quando pago" é da NFS-e (Fiscal); o dia do e-mail é da automação (Medições).
 */
import { describe, expect, it } from "vitest";
import { etapaAposAprovacao, etapaAposBoleto, etapaAposNf, nfseQuandoPago } from "@/lib/faturamento/rotina-contratos";
import { filtroDiaDoEmail } from "@/lib/contratos/envio-detalhes-server";
import { ERRO_SEM_PERMISSAO_AUTOMACAO, ERRO_SEM_PERMISSAO_NFSE_AUTO, faltaPermissaoAutomacao, mudaAutomacao } from "@/lib/contratos/automacao";
import { contratoSchema } from "@/lib/validations";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

describe("NFS-e só quando pago: a ordem das etapas", () => {
  it("com a NFS-e automática: boleto primeiro (se ligado), a NFS-e depois, e acabou", () => {
    const c = { emitirNfseAuto: true, emitirBoletoAuto: true, nfseSoQuandoPago: true };
    expect([nfseQuandoPago(c), etapaAposAprovacao(c), etapaAposBoleto(c), etapaAposNf(c)]).toEqual([true, "BOLETO", "NFSE", "CONCLUIDA"]);
    const semBoleto = { ...c, emitirBoletoAuto: false };
    expect([etapaAposAprovacao(semBoleto), etapaAposNf(semBoleto)]).toEqual(["NFSE", "CONCLUIDA"]);
  });
  it("sem a NFS-e automática a opção não muda nada; desligada, a ordem de sempre", () => {
    const semNfse = { emitirNfseAuto: false, emitirBoletoAuto: true, nfseSoQuandoPago: true };
    expect([nfseQuandoPago(semNfse), etapaAposAprovacao(semNfse), etapaAposBoleto(semNfse)]).toEqual([false, "BOLETO", "CONCLUIDA"]);
    const deSempre = { emitirNfseAuto: true, emitirBoletoAuto: true, nfseSoQuandoPago: false };
    expect([etapaAposAprovacao(deSempre), etapaAposNf(deSempre), etapaAposBoleto(deSempre)]).toEqual(["NFSE", "BOLETO", "CONCLUIDA"]);
  });
});

describe("o dia do e-mail com os detalhes", () => {
  it("o próprio dia; no último dia do mês, também os dias que o mês não tem", () => {
    expect(filtroDiaDoEmail({ ano: 2026, mes: 11, dia: 10 })).toBe(10);
    expect(filtroDiaDoEmail({ ano: 2026, mes: 11, dia: 30 })).toEqual({ gte: 30 }); // novembro: 30 dias
    expect(filtroDiaDoEmail({ ano: 2027, mes: 2, dia: 28 })).toEqual({ gte: 28 }); // fevereiro: 28 dias
    expect(filtroDiaDoEmail({ ano: 2026, mes: 12, dia: 30 })).toBe(30); // dezembro tem 31
  });
  it("o formulário: vazio = não envia; fora de 1 a 31 é recusado", () => {
    const base = { clienteId: "c1", numero: "CT-1", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: "2026-01-01" };
    expect(contratoSchema.safeParse({ ...base, emailDetalhesDia: "" }).data?.emailDetalhesDia).toBeNull();
    expect(contratoSchema.safeParse({ ...base, emailDetalhesDia: "5" }).data?.emailDetalhesDia).toBe(5);
    expect(contratoSchema.safeParse({ ...base, emailDetalhesDia: 32 }).success).toBe(false);
    expect(contratoSchema.safeParse({ ...base, emailDetalhesDia: 0 }).success).toBe(false);
  });
});

describe("permissões das opções novas", () => {
  const so = (perms: Record<string, string[]>) => ({ role: "OPERADOR", permissoes: montarPermissoes(perms as never) });
  it("'só quando pago' pede Fiscal; o dia do e-mail pede Medições; não mudar não pede nada", () => {
    const medicoes = so({ financeiro: ["medicoes"] });
    expect(faltaPermissaoAutomacao({ nfseSoQuandoPago: true }, { nfseSoQuandoPago: false }, medicoes)).toBe(ERRO_SEM_PERMISSAO_NFSE_AUTO);
    expect(faltaPermissaoAutomacao({ emailDetalhesDia: 5 }, { emailDetalhesDia: null }, medicoes)).toBeNull();
    expect(faltaPermissaoAutomacao({ emailDetalhesDia: 5 }, {}, so({ financeiro: ["fiscal"] }))).toBe(ERRO_SEM_PERMISSAO_AUTOMACAO);
    expect(mudaAutomacao({ emailDetalhesDia: null, nfseSoQuandoPago: false }, { emailDetalhesDia: null, nfseSoQuandoPago: false })).toBe(false);
    expect(faltaPermissaoAutomacao({ nfseSoQuandoPago: true, emailDetalhesDia: 31 }, {}, { role: "ADMIN", permissoes: permissoesTotais() })).toBeNull();
  });
});
