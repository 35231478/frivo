/**
 * A34 (segunda rodada, item 2): as regras PURAS das ocorrências (lib/ocorrencias/regras): a etapa, o que cada ação
 * pode, os lembretes, o escalonamento, a reincidência, a regra "Quem trata" lida sem confiar, a permissão por tipo e o
 * padrão de fábrica.
 */
import { describe, expect, it } from "vitest";
import {
  ABAS_OCORRENCIAS, CONFIG_OCORRENCIAS_PADRAO, REGRA_PADRAO, ROTULO_ETAPA_CLIENTE, TIPOS_OCORRENCIA, agruparPorLocal, configOcorrenciasSchema,
  descricaoDaVisita, diasEntre, ehReincidencia, escalonamentoDevido, etapaAberta, etapaDa, lembreteDevido, linhaDoResumo, orcamentoComOutroResponsavel,
  podeAgendarCorretiva, podeGerarOrcamento, regraDoTipo, textoDaVisita, tipoDaSituacao, tiposQuePodeTratar, type EntradaEtapa,
} from "@/lib/ocorrencias/regras";
import { PRESETS } from "@/lib/permissoes";

const base: EntradaEtapa = { situacao: "ABERTA", dispensadaEm: null, confirmarEm: null, orcamento: null, corretiva: null };
const dia = (n: number) => new Date(Date.UTC(2027, 3, 1 + n, 12));

describe("A34: a etapa vem do que está ligado (um jeito só)", () => {
  it("sem nada ligado: a orçar", () => expect(etapaDa(base)).toBe("A_ORCAR"));
  it("orçamento enviado, aprovado (ou convertido) e recusado", () => {
    expect(etapaDa({ ...base, orcamento: { status: "ENVIADO" } })).toBe("ORCAMENTO_ENVIADO");
    expect(etapaDa({ ...base, orcamento: { status: "APROVADO" } })).toBe("APROVADO");
    expect(etapaDa({ ...base, orcamento: { status: "CONVERTIDA" } })).toBe("APROVADO");
    expect(etapaDa({ ...base, orcamento: { status: "REPROVADO" } })).toBe("RECUSADO");
  });
  it("orçamento em rascunho ou cancelado não conta: continua a orçar", () => {
    expect(etapaDa({ ...base, orcamento: { status: "RASCUNHO" } })).toBe("A_ORCAR");
    expect(etapaDa({ ...base, orcamento: { status: "CANCELADO" } })).toBe("A_ORCAR");
  });
  it("corretiva em aberto vence o orçamento; concluída sem resolver volta para a orçar", () => {
    expect(etapaDa({ ...base, orcamento: { status: "APROVADO" }, corretiva: { status: "AGENDADA" } })).toBe("CORRETIVA");
    expect(etapaDa({ ...base, orcamento: { status: "APROVADO" }, corretiva: { status: "CONCLUIDA" } })).toBe("A_ORCAR");
    // corretiva cancelada: o orçamento aprovado volta a mandar
    expect(etapaDa({ ...base, orcamento: { status: "APROVADO" }, corretiva: { status: "CANCELADA" } })).toBe("APROVADO");
  });
  it("confirmar, resolvida e dispensada, nessa ordem de força", () => {
    expect(etapaDa({ ...base, confirmarEm: dia(0), corretiva: { status: "AGENDADA" } })).toBe("CONFIRMAR");
    expect(etapaDa({ ...base, situacao: "RESOLVIDA", confirmarEm: dia(0) })).toBe("RESOLVIDA");
    expect(etapaDa({ ...base, situacao: "RESOLVIDA", dispensadaEm: dia(0) })).toBe("DISPENSADA");
  });
  it("aberta = nem resolvida nem dispensada; o portal tem um rótulo para cada etapa", () => {
    expect(etapaAberta("CORRETIVA")).toBe(true);
    expect(etapaAberta("RESOLVIDA")).toBe(false);
    expect(etapaAberta("DISPENSADA")).toBe(false);
    expect(Object.keys(ROTULO_ETAPA_CLIENTE)).toHaveLength(8);
  });
});

describe("A34: o que cada ação pode", () => {
  it("gerar orçamento: aberta, sem corretiva em andamento e sem orçamento que valha", () => {
    expect(podeGerarOrcamento("A_ORCAR", null)).toBe(true);
    expect(podeGerarOrcamento("RECUSADO", { status: "REPROVADO" })).toBe(true);
    expect(podeGerarOrcamento("A_ORCAR", { status: "CANCELADO" })).toBe(true);
    expect(podeGerarOrcamento("ORCAMENTO_ENVIADO", { status: "ENVIADO" })).toBe(false);
    expect(podeGerarOrcamento("CORRETIVA", null)).toBe(false);
    expect(podeGerarOrcamento("RESOLVIDA", null)).toBe(false);
  });
  it("agendar corretiva: aberta e sem corretiva em andamento", () => {
    expect(podeAgendarCorretiva("APROVADO")).toBe(true);
    expect(podeAgendarCorretiva("CORRETIVA")).toBe(false);
    expect(podeAgendarCorretiva("DISPENSADA")).toBe(false);
  });
});

describe("A34: abre sozinha pela situação do equipamento", () => {
  it("Parado e Atenção abrem; Normal não", () => {
    expect(tipoDaSituacao("PARADO")).toBe("PARADO");
    expect(tipoDaSituacao("COM_RESTRICAO")).toBe("ATENCAO");
    expect(tipoDaSituacao("FUNCIONANDO")).toBeNull();
    expect(tipoDaSituacao(null)).toBeNull();
  });
  it("a descrição vem do que o técnico escreveu; sem texto, da situação", () => {
    expect(descricaoDaVisita({ situacao: "PARADO", necessidade: "Trocar capacitor", osNumero: "OS-0101" })).toBe("Trocar capacitor (equipamento em Parado na visita da OS-0101)");
    expect(descricaoDaVisita({ situacao: "COM_RESTRICAO", osNumero: "OS-0101" })).toBe("Equipamento em Atenção na visita da OS-0101.");
    expect(textoDaVisita({ situacao: "PARADO", osNumero: "OS-0102", observacao: "Ruído" })).toBe("OS-0102: equipamento em Parado. Ruído");
  });
});

describe("A34: tempo (lembretes, escalonamento, reincidência)", () => {
  const c = CONFIG_OCORRENCIAS_PADRAO;
  it("padrão de fábrica: lembretes 2/7/3/30, reincidência 90, comissão desligada, portal com atenção e reclamação", () => {
    expect(c).toEqual({ ligadas: true, reincidenciaDias: 90, lembretes: { A_ORCAR: 2, ORCAMENTO_ENVIADO: 7, APROVADO: 3, RECUSADO: 30 }, comissaoIndicacao: false, portalAtencao: true, portalReclamacao: true });
  });
  it("o lembrete sai uma vez por etapa, depois dos dias dela", () => {
    expect(lembreteDevido({ etapa: "A_ORCAR", etapaEm: dia(0), lembreteEm: null }, c, dia(1))).toBeNull();
    expect(lembreteDevido({ etapa: "A_ORCAR", etapaEm: dia(0), lembreteEm: null }, c, dia(2))).toBe(2);
    expect(lembreteDevido({ etapa: "A_ORCAR", etapaEm: dia(0), lembreteEm: dia(2) }, c, dia(5))).toBeNull();
    // mudou de etapa depois do lembrete: a etapa nova tem o dela
    expect(lembreteDevido({ etapa: "ORCAMENTO_ENVIADO", etapaEm: dia(3), lembreteEm: dia(2) }, c, dia(10))).toBe(7);
    // etapas sem lembrete e lembrete zerado
    expect(lembreteDevido({ etapa: "CORRETIVA", etapaEm: dia(0), lembreteEm: null }, c, dia(40))).toBeNull();
    expect(lembreteDevido({ etapa: "A_ORCAR", etapaEm: dia(0), lembreteEm: null }, { ...c, lembretes: { ...c.lembretes, A_ORCAR: 0 } }, dia(40))).toBeNull();
  });
  it("escalona uma vez, depois dos dias da regra", () => {
    const r = REGRA_PADRAO.PARADO;
    expect(escalonamentoDevido({ criadoEm: dia(0), escalonadaEm: null }, r, dia(6))).toBe(false);
    expect(escalonamentoDevido({ criadoEm: dia(0), escalonadaEm: null }, r, dia(7))).toBe(true);
    expect(escalonamentoDevido({ criadoEm: dia(0), escalonadaEm: dia(7) }, r, dia(20))).toBe(false);
    expect(escalonamentoDevido({ criadoEm: dia(0), escalonadaEm: null }, REGRA_PADRAO.RECLAMACAO, dia(99))).toBe(false);
  });
  it("reincidente: resolvida há até N dias (zero desliga)", () => {
    expect(ehReincidencia(dia(0), dia(90), 90)).toBe(true);
    expect(ehReincidencia(dia(0), dia(91), 90)).toBe(false);
    expect(ehReincidencia(dia(0), dia(1), 0)).toBe(false);
    expect(ehReincidencia(null, dia(1), 90)).toBe(false);
    expect(diasEntre(dia(0), dia(3))).toBe(3);
  });
});

describe("A34: quem trata (padrão de fábrica e a regra gravada lida sem confiar)", () => {
  it("Parado, Atenção e Impedimento: Encarregado, escalonando para Gestor em 7 dias; Reclamação: Gestor", () => {
    for (const t of ["PARADO", "ATENCAO", "IMPEDIMENTO"] as const) {
      expect(REGRA_PADRAO[t]).toMatchObject({ responsavel: "PAPEL", papel: "ENCARREGADO", escalonaPapel: "GESTOR", escalonaDias: 7, avisoSino: true, avisoPush: true, avisoResumo: false });
    }
    expect(REGRA_PADRAO.RECLAMACAO).toMatchObject({ responsavel: "PAPEL", papel: "GESTOR", escalonaPapel: null, escalonaDias: null });
  });
  it("sem linha gravada: o padrão; com lixo: cai no seguro", () => {
    expect(regraDoTipo([], "PARADO")).toEqual(REGRA_PADRAO.PARADO);
    const r = regraDoTipo([{ tipo: "PARADO", responsavel: "QUALQUER", papel: "CHEFE", escalonaPapel: "GESTOR", escalonaDias: -2, avisoSino: false, orcamentoResponsavel: "PESSOA", orcamentoUsuarioId: "" }], "PARADO");
    expect(r).toMatchObject({ responsavel: "PAPEL", papel: "ENCARREGADO", escalonaPapel: "GESTOR", escalonaDias: null, avisoSino: false, avisoPush: true, orcamentoResponsavel: "PESSOA", orcamentoUsuarioId: null });
  });
  it("a etapa A orçar com outro responsável só quando a regra pede", () => {
    const r = regraDoTipo([{ tipo: "ATENCAO", responsavel: "PAPEL", papel: "ENCARREGADO", orcamentoResponsavel: "PAPEL", orcamentoPapel: "GESTOR" }], "ATENCAO");
    expect(orcamentoComOutroResponsavel(r, "A_ORCAR")).toBe(true);
    expect(orcamentoComOutroResponsavel(r, "CORRETIVA")).toBe(false);
    expect(orcamentoComOutroResponsavel(REGRA_PADRAO.ATENCAO, "A_ORCAR")).toBe(false);
  });
  it("a tela valida: papel escolhido, pessoa escolhida, dias do escalonamento e limites", () => {
    const ok = { ligadas: true, reincidenciaDias: 90, lembretes: { A_ORCAR: 2, ORCAMENTO_ENVIADO: 7, APROVADO: 3, RECUSADO: 30 }, comissaoIndicacao: false, portalAtencao: true, portalReclamacao: true, regras: TIPOS_OCORRENCIA.map((t) => REGRA_PADRAO[t]) };
    expect(configOcorrenciasSchema.safeParse(ok).success).toBe(true);
    expect(configOcorrenciasSchema.safeParse({ ...ok, reincidenciaDias: 999 }).success).toBe(false);
    expect(configOcorrenciasSchema.safeParse({ ...ok, regras: [{ ...REGRA_PADRAO.PARADO, responsavel: "PESSOA", usuarioId: null }] }).success).toBe(false);
    expect(configOcorrenciasSchema.safeParse({ ...ok, regras: [{ ...REGRA_PADRAO.PARADO, escalonaDias: null }] }).success).toBe(false);
  });
});

describe("A34: permissão por tipo (RBAC Ocorrências › Tratar …)", () => {
  it("o administrador trata todos; sem permissão, nenhum; cada tipo pela sua ação", () => {
    expect(tiposQuePodeTratar(null, "ADMIN")).toEqual([...TIPOS_OCORRENCIA]);
    expect(tiposQuePodeTratar({}, "TECNICO")).toEqual([]);
    expect(tiposQuePodeTratar({ ocorrencias: { tratarReclamacao: true } }, "GERENTE")).toEqual(["RECLAMACAO"]);
  });
  it("os modelos de perfil: administrador e supervisor tratam os quatro tipos; o financeiro, nenhum (a empresa muda no perfil)", () => {
    expect(tiposQuePodeTratar(PRESETS.ADMINISTRADOR)).toEqual([...TIPOS_OCORRENCIA]);
    expect(tiposQuePodeTratar(PRESETS.SUPERVISOR)).toEqual([...TIPOS_OCORRENCIA]);
    expect(tiposQuePodeTratar(PRESETS.FINANCEIRO)).toEqual([]);
  });
  it("as abas cobrem os quatro tipos, sem repetir", () => {
    expect(ABAS_OCORRENCIAS.flatMap((a) => a.tipos).sort()).toEqual([...TIPOS_OCORRENCIA].sort());
  });
});

describe("A34: lote e resumo", () => {
  it("o orçamento em lote junta por cliente e local", () => {
    const g = agruparPorLocal([
      { id: "1", clienteId: "c1", unidadeId: "u1" }, { id: "2", clienteId: "c1", unidadeId: "u2" }, { id: "3", clienteId: "c1", unidadeId: "u1" }, { id: "4", clienteId: "c2", unidadeId: null },
    ]);
    expect(g.map((x) => x.map((i) => i.id))).toEqual([["1", "3"], ["2"], ["4"]]);
  });
  it("a linha do resumo diário", () => {
    expect(linhaDoResumo({ tipo: "PARADO", titulo: "Split 12k", etapa: "A_ORCAR", diasNaEtapa: 3 })).toBe("Equipamento parado · Split 12k · A orçar há 3 dias");
    expect(linhaDoResumo({ tipo: "RECLAMACAO", titulo: "Loja 1", etapa: "ORCAMENTO_ENVIADO", diasNaEtapa: 0 })).toBe("Reclamação do cliente · Loja 1 · Orçamento enviado desde hoje");
  });
});
