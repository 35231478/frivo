/**
 * D4 (Edione): o plano de manutenção segue o contrato ligado a ele, calculado na hora (nada gravado):
 *  - suspenso pausa o plano ainda vigente; cancelado/encerrado encerra (vale mais que a data); outro status não mexe;
 *  - o plano pausado ou encerrado não gera OS nem avisa vencimento; o reativado volta a Vigente;
 *  - o selo, a aba "Planos de manutenção" do contrato, o portal e a linha do Início dizem a situação certa.
 * O caminho real (rotas, cronograma, lista, portal) está em pmoc-contrato-os-pg.
 */
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));

import { efeitoDoContrato, filtroStatusPmoc, LABELS_STATUS_PMOC, motivoDoContrato, situacaoPmoc } from "@/lib/pmoc";
import { motivoSemGerar, TEXTO_SEM_GERAR } from "@/lib/pmoc-cronograma";
import { avisoDoPlano } from "@/lib/pmoc-avisos";
import { situacaoNoPortal, LABEL_SITUACAO_PORTAL } from "@/lib/pmoc-portal-server";
import { pmocNumaLinha } from "@/lib/portal/inicio";
import { PmocStatusSelo } from "@/components/pmoc/pmoc-status-selo";
import { AVISO_PLANOS_ENCERRADOS, AVISO_PLANOS_PAUSADOS, PlanosManutencaoDoContrato } from "@/components/pmoc/pmoc-do-contrato";

const AGORA = new Date("2026-11-12T15:00:00Z");
const plano = (contrato: string | null, extra: Record<string, unknown> = {}) => ({
  status: "PUBLICADO", ativo: true, dataInicio: "2026-11-12", dataExpiracao: "2027-11-11", contrato: contrato ? { status: contrato } : null, ...extra,
});

describe("D4: a situação do plano pelo contrato", () => {
  it("suspenso pausa; cancelado e encerrado encerram; os outros status e o plano sem contrato não mudam nada", () => {
    expect(efeitoDoContrato({ status: "SUSPENSO" })).toBe("PAUSADO");
    expect(efeitoDoContrato({ status: "CANCELADO" })).toBe("ENCERRADO");
    expect(efeitoDoContrato({ status: "ENCERRADO" })).toBe("ENCERRADO");
    for (const s of ["ATIVO", "VENCIDO", "AGUARDANDO_ASSINATURA", "EM_RENOVACAO"]) expect(efeitoDoContrato({ status: s })).toBeNull();
    expect(efeitoDoContrato(null)).toBeNull();
    expect(efeitoDoContrato({})).toBeNull();
    expect(motivoDoContrato({ status: "SUSPENSO" })).toBe("contrato suspenso");
    expect(motivoDoContrato({ status: "CANCELADO" })).toBe("contrato cancelado");
    expect(motivoDoContrato({ status: "ATIVO" })).toBeNull();
  });

  it("o status exibido: encerrado vence a data, pausado só enquanto vigente, rascunho continua rascunho", () => {
    expect(situacaoPmoc(plano("SUSPENSO"), AGORA).status).toBe("PAUSADO");
    expect(situacaoPmoc(plano("CANCELADO"), AGORA).status).toBe("ENCERRADO");
    expect(situacaoPmoc(plano("ATIVO"), AGORA).status).toBe("VIGENTE");
    expect(situacaoPmoc(plano(null), AGORA).status).toBe("VIGENTE");
    // vencido pela data: suspenso continua "Expirado"; cancelado diz "Encerrado"
    const vencido = { dataInicio: "2025-11-12", dataExpiracao: "2026-11-11" };
    expect(situacaoPmoc(plano("SUSPENSO", vencido), AGORA).status).toBe("EXPIRADO");
    expect(situacaoPmoc(plano("CANCELADO", vencido), AGORA).status).toBe("ENCERRADO");
    expect(situacaoPmoc(plano("SUSPENSO", { status: "RASCUNHO" }), AGORA).status).toBe("RASCUNHO");
    expect(LABELS_STATUS_PMOC.PAUSADO).toBe("Pausado");
    expect(LABELS_STATUS_PMOC.ENCERRADO).toBe("Encerrado");
  });

  it("pausado e encerrado não geram OS nem avisam vencimento; reativado volta a gerar", () => {
    expect(motivoSemGerar(plano("SUSPENSO"), AGORA)).toBe("PAUSADO");
    expect(motivoSemGerar(plano("ENCERRADO"), AGORA)).toBe("ENCERRADO");
    expect(motivoSemGerar(plano("ATIVO"), AGORA)).toBeNull();
    expect(TEXTO_SEM_GERAR.PAUSADO).toContain("contrato suspenso");
    const perto = { dataExpiracao: "2026-11-20" };
    expect(avisoDoPlano(plano("ATIVO", perto), 30, AGORA)).toEqual({ tipo: "VENCENDO", dias: 8 });
    expect(avisoDoPlano(plano("SUSPENSO", perto), 30, AGORA)).toBeNull();
    expect(avisoDoPlano(plano("CANCELADO", perto), 30, AGORA)).toBeNull();
  });

  it("o filtro da lista separa Pausado e Encerrado de Vigente, Vencendo e Expirado", () => {
    expect(filtroStatusPmoc("PAUSADO", AGORA)).toMatchObject({ status: "PUBLICADO", contrato: { status: { in: ["SUSPENSO"] } } });
    expect(filtroStatusPmoc("ENCERRADO", AGORA)).toEqual({ status: "PUBLICADO", contrato: { status: { in: ["CANCELADO", "ENCERRADO"] } } });
    const semContratoParado = { OR: [{ contratoId: null }, { contrato: { status: { notIn: ["SUSPENSO", "CANCELADO", "ENCERRADO"] } } }] };
    expect(filtroStatusPmoc("VIGENTE", AGORA)).toMatchObject({ AND: [semContratoParado] });
    expect(filtroStatusPmoc("VENCENDO", AGORA)).toMatchObject({ AND: [semContratoParado] });
    expect(filtroStatusPmoc("EXPIRADO", AGORA)).toMatchObject({ AND: [{ OR: [{ contratoId: null }, { contrato: { status: { notIn: ["CANCELADO", "ENCERRADO"] } } }] }] });
  });
});

describe("D4 nas telas", () => {
  it("o selo diz Pausado (atenção) e Encerrado com o motivo", () => {
    const pausado = renderToStaticMarkup(createElement(PmocStatusSelo, { pmoc: plano("SUSPENSO"), detalhe: true }));
    expect(pausado).toContain('data-status-pmoc="PAUSADO"');
    expect(pausado).toContain('data-tom="atencao"');
    expect(pausado).toContain("Pausado · contrato suspenso");
    const encerrado = renderToStaticMarkup(createElement(PmocStatusSelo, { pmoc: plano("ENCERRADO"), detalhe: true }));
    expect(encerrado).toContain("Encerrado · contrato encerrado");
  });

  it("a aba do contrato avisa e mostra o plano pausado ou encerrado; ativo, sem aviso", () => {
    const planos = [{ id: "p1", nome: "PMOC Torre A", status: "PUBLICADO", dataInicio: "2026-11-12", dataExpiracao: "2099-11-11" }];
    const aba = (contratoStatus: string) => renderToStaticMarkup(createElement(PlanosManutencaoDoContrato, { planos, novoHref: null, contratoStatus }));
    const suspenso = aba("SUSPENSO");
    expect(suspenso).toContain('data-planos-pelo-contrato="PAUSADO"');
    expect(suspenso).toContain(AVISO_PLANOS_PAUSADOS);
    expect(suspenso).toContain("· Pausado");
    const cancelado = aba("CANCELADO");
    expect(cancelado).toContain(AVISO_PLANOS_ENCERRADOS);
    expect(cancelado).toContain("· Encerrado");
    const ativo = aba("ATIVO");
    expect(ativo).not.toContain("data-planos-pelo-contrato");
    expect(ativo).toContain("· Vigente");
    // sem plano ligado, nada a avisar
    expect(renderToStaticMarkup(createElement(PlanosManutencaoDoContrato, { planos: [], novoHref: null, contratoStatus: "SUSPENSO" }))).not.toContain("data-planos-pelo-contrato");
  });

  it("o portal: Pausado e Encerrado pelo contrato, separados da vigência encerrada", () => {
    expect(situacaoNoPortal({ status: "PAUSADO", aIniciar: false })).toBe("PAUSADO");
    expect(situacaoNoPortal({ status: "ENCERRADO", aIniciar: false })).toBe("CONTRATO_ENCERRADO");
    expect(situacaoNoPortal({ status: "EXPIRADO", aIniciar: false })).toBe("ENCERRADO");
    expect(situacaoNoPortal({ status: "VIGENTE", aIniciar: true })).toBe("A_INICIAR");
    expect(LABEL_SITUACAO_PORTAL.PAUSADO).toBe("Pausado");
    expect(LABEL_SITUACAO_PORTAL.CONTRATO_ENCERRADO).toBe("Encerrado");
  });

  it("a linha do Início: sem plano valendo, diz pausado ou encerrado antes das preventivas", () => {
    const eq = [{ pmoc: { estado: "A_AGENDAR" as never, proxima: null } }];
    const um = (situacao: "PAUSADO" | "CONTRATO_ENCERRADO" | "VIGENTE") => pmocNumaLinha({ planos: [{ situacao, dataInicio: "2026-11-12", dataExpiracao: "2027-11-11" }], equipamentos: eq });
    expect(um("PAUSADO")).toEqual({ tom: "a-fazer", principal: "Plano pausado", apoio: ["Contrato suspenso"], destino: "documentos" });
    expect(um("CONTRATO_ENCERRADO")).toEqual({ tom: "a-fazer", principal: "Plano encerrado", apoio: ["Contrato encerrado"], destino: "documentos" });
    expect(um("VIGENTE")?.principal).toBe("0 de 1 equipamento em dia");
  });
});
