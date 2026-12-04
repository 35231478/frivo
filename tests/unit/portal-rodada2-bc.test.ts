/**
 * PORTAL – RODADA 2 (B+C) — as regras puras (dados fictícios):
 *  - as três urgências com a definição; a prioridade da OS que cada uma pede; quem pede motivo;
 *  - a lista padrão de climatização (na ordem pedida), o "completar" que só acrescenta o que falta e a pista do tipo de OS;
 *  - o texto "urgência informada pelo cliente + motivo" e a reclassificação no aceite;
 *  - a regra do CONTRATO do atendimento (travado / escolher com sugestão / sem contrato), a mesma do aceite e da Nova OS.
 */
import { describe, expect, it } from "vitest";
import {
  MOTIVOS_URGENCIA_PADRAO, PRIORIDADE_DA_URGENCIA, TIPOS_PROBLEMA_PADRAO, URGENCIA_INFO, pedeMotivo, reclassificacao, textoUrgenciaCliente,
  tipoOsPelaPista, tiposPadraoQueFaltam,
} from "@/lib/portal/chamado-urgencia";
import { contratoDoAtendimento, vigente, type ContratoDoCliente } from "@/lib/contratos/contrato-do-chamado";

describe("urgência com critério", () => {
  it("três opções, cada uma com a definição à vista", () => {
    expect(Object.entries(URGENCIA_INFO).map(([u, i]) => [u, i.rotulo, i.definicao])).toEqual([
      ["NORMAL", "Normal", "Desconforto, o ambiente segue funcionando."],
      ["URGENTE", "Urgente", "Ambiente sem condição de uso ou equipamento parado."],
      ["CRITICO", "Crítico", "Risco a pessoas, a equipamentos sensíveis ou a produtos (CPD, laboratório, saúde, câmara fria)."],
    ]);
  });
  it("a prioridade da OS é a de sempre do portal (Urgente = Alta); só Urgente e Crítico pedem motivo", () => {
    expect(PRIORIDADE_DA_URGENCIA).toEqual({ NORMAL: "NORMAL", URGENTE: "ALTA", CRITICO: "CRITICO" });
    expect([pedeMotivo("NORMAL"), pedeMotivo("URGENTE"), pedeMotivo("CRITICO")]).toEqual([false, true, true]);
    // motivos padrão curtos, dos dois níveis
    expect(new Set(MOTIVOS_URGENCIA_PADRAO.map((m) => m.nivel))).toEqual(new Set(["URGENTE", "CRITICO"]));
    expect(MOTIVOS_URGENCIA_PADRAO.every((m) => m.nome.length <= 40)).toBe(true);
  });
  it("no escritório: 'Urgente — motivo'; reclassificar fica registrado; manter não registra", () => {
    expect(textoUrgenciaCliente("URGENTE", "Equipamento parado")).toBe("Urgente — Equipamento parado");
    expect(textoUrgenciaCliente("CRITICO", null)).toBe("Crítico");
    expect(textoUrgenciaCliente(null, "x")).toBeNull();
    const rotulo = (p: string) => ({ NORMAL: "Normal", ALTA: "Alta", CRITICO: "Crítica" }[p] ?? p);
    expect(reclassificacao({ urgenciaCliente: "URGENTE", motivo: "Equipamento parado", prioridadeFinal: "ALTA", rotuloPrioridade: rotulo })).toBeNull();
    expect(reclassificacao({ urgenciaCliente: "URGENTE", motivo: "Equipamento parado", prioridadeFinal: "NORMAL", rotuloPrioridade: rotulo }))
      .toBe("Cliente informou Urgente — Equipamento parado; escritório classificou como Normal.");
    // chamado de antes (sem urgência do cliente): nada a registrar
    expect(reclassificacao({ urgenciaCliente: null, prioridadeFinal: "NORMAL", rotuloPrioridade: rotulo })).toBeNull();
  });
});

describe("tipo do problema configurável", () => {
  it("a lista padrão de climatização, na ordem pedida, termina em 'Outro (descreva)'", () => {
    expect(TIPOS_PROBLEMA_PADRAO.map((t) => t.nome)).toEqual([
      "Não gela / gela pouco", "Não liga", "Desliga sozinho", "Vazando água / pingando", "Barulho ou vibração", "Mau cheiro",
      "Código de erro no display", "Controle remoto não funciona", "Congelando / formando gelo", "Disjuntor desarmando",
      "Solicitar limpeza / higienização", "Solicitar orçamento ou instalação", "Outro (descreva)",
    ]);
  });
  it("completar: só o que falta (sem acento nem caixa; o inativo conta como 'tem')", () => {
    const faltam = tiposPadraoQueFaltam([{ nome: "nao liga" }, { nome: "Mau Cheiro" }, { nome: "Ar pingando" }]);
    expect(faltam).toHaveLength(11);
    expect(faltam.map((t) => t.nome)).not.toContain("Não liga");
    expect(tiposPadraoQueFaltam(TIPOS_PROBLEMA_PADRAO)).toEqual([]);
  });
  it("a pista do tipo de OS acha o tipo da empresa pelo nome; sem achar, sem sugestão", () => {
    const tipos = [{ id: "t1", nome: "Manutenção Preventiva" }, { id: "t2", nome: "Manutenção Corretiva" }, { id: "t3", nome: "Higienização" }, { id: "t4", nome: "Visita técnica" }];
    expect(tipoOsPelaPista("corretiva", tipos)).toBe("t2");
    expect(tipoOsPelaPista("limpeza", tipos)).toBe("t3");
    expect(tipoOsPelaPista("orcamento", tipos)).toBe("t4");
    expect(tipoOsPelaPista("corretiva", [{ id: "x", nome: "Preventiva" }])).toBeNull();
    expect(tipoOsPelaPista(null, tipos)).toBeNull();
  });
});

describe("o contrato do atendimento", () => {
  const HOJE = "2027-03-10";
  const ct = (over: Partial<ContratoDoCliente>): ContratoDoCliente => ({ id: "c", numero: "CT-1", status: "ATIVO", inicio: "2027-01-01", fim: null, unidadeIds: [], ...over });

  it("vigente: Ativo ou Em renovação, começou e não terminou", () => {
    expect(vigente(ct({}), HOJE)).toBe(true);
    expect(vigente(ct({ status: "EM_RENOVACAO", fim: "2027-03-10" }), HOJE)).toBe(true);
    expect(vigente(ct({ fim: "2027-03-09" }), HOJE)).toBe(false);
    expect(vigente(ct({ inicio: "2027-03-11" }), HOJE)).toBe(false);
    for (const s of ["SUSPENSO", "ENCERRADO", "CANCELADO", "VENCIDO", "AGUARDANDO_ASSINATURA"]) expect(vigente(ct({ status: s }), HOJE), s).toBe(false);
  });

  it("um só vigente (do cliente inteiro ou do local): preenchido e travado", () => {
    expect(contratoDoAtendimento([ct({ id: "a" }), ct({ id: "velho", status: "ENCERRADO" })], "u1", HOJE)).toMatchObject({ modo: "travado", contratoId: "a" });
    expect(contratoDoAtendimento([ct({ id: "a", unidadeIds: ["u1"] }), ct({ id: "b", unidadeIds: ["u2"] })], "u1", HOJE)).toMatchObject({ modo: "travado", contratoId: "a" });
  });

  it("mais de um: escolher, sugerindo o que cita o local; sem um só que cite, sem sugestão", () => {
    const geral = ct({ id: "geral" });
    const daSede = ct({ id: "sede", numero: "CT-2", unidadeIds: ["u1", "u3"] });
    const r = contratoDoAtendimento([geral, daSede], "u1", HOJE);
    expect(r.modo).toBe("escolher");
    expect(r.contratoId).toBe("sede");
    expect(r.opcoes.map((c) => c.id)).toEqual(["geral", "sede"]);
    expect(contratoDoAtendimento([geral, ct({ id: "outro" })], "u1", HOJE)).toMatchObject({ modo: "escolher", contratoId: null });
    // sem local: os dois valem, ninguém é sugerido
    expect(contratoDoAtendimento([geral, daSede], null, HOJE)).toMatchObject({ modo: "escolher", contratoId: null });
    // nenhum cobre o local: o escritório escolhe entre os vigentes do cliente
    expect(contratoDoAtendimento([ct({ id: "x", unidadeIds: ["u9"] }), ct({ id: "y", unidadeIds: ["u8"] })], "u1", HOJE)).toMatchObject({ modo: "escolher", contratoId: null });
  });

  it("nenhum vigente: Sem contrato", () => {
    expect(contratoDoAtendimento([], "u1", HOJE)).toEqual({ modo: "sem-contrato", contratoId: null, opcoes: [] });
    expect(contratoDoAtendimento([ct({ status: "CANCELADO" })], "u1", HOJE).modo).toBe("sem-contrato");
  });
});
