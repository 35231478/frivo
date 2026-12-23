/**
 * Frivo IA, Fase 9: o RESUMO DA MANHÃ e a PERGUNTA POR VOZ, as regras puras. Dados fictícios.
 *  - no máximo 8 linhas: o título, ontem, hoje, dinheiro, risco e 3 ações;
 *  - sem a permissão do financeiro, a linha do dinheiro não entra (e o WhatsApp não mostra valor);
 *  - as 3 ações: as mais urgentes, um tipo de cada antes de repetir;
 *  - o modelo do WhatsApp: 8 variáveis em sequência, cada uma uma linha só e nunca vazia;
 *  - a hora escolhida, a escolha da pessoa (desligado por padrão; WhatsApp pede o celular);
 *  - o e-mail escapa o texto; a voz lê só o começo da resposta, sem marcação.
 */
import { describe, expect, it } from "vitest";
import {
  CORPO_MODELO_WHATSAPP, HORAS, MAX_LINHAS, MSG_TELEFONE, configSchema, deveSair, escolherAcoes, horaDeBrasilia,
  htmlDoResumo, montarResumo, rotuloDia, textoDinheiro, textoHoje, textoOntem, textoRisco, type DadosResumo,
} from "@/lib/ia/resumo-manha";
import { variaveisDoCorpo, variaveisEmSequencia } from "@/lib/whatsapp/modelos";
import { MAX_FALA, textoParaFalar } from "@/lib/ia/voz";

const base = (): DadosResumo => ({
  empresa: "Clima Fictícia",
  dia: "2026-12-22",
  ontem: { concluidas: 5, abertas: 3, recebido: 4280.5 },
  hoje: { visitas: 9, tecnicos: 4, semVisita: 1 },
  dinheiro: { receberHoje: 3100, vencido: 12450, pagarHoje: 890 },
  risco: { osAtrasadas: 2, contratosVencendo: 1, pmocVencendo: 0, orcamentosVencendo: 3 },
  acoes: [
    { tipo: "cobrar", peso: 70, texto: "Cobrar Padaria Fictícia: R$ 3.200,00 vencidos há 20 dias." },
    { tipo: "atrasada", peso: 75, texto: "Resolver a OS 1042 de Hotel Fictício, 6 dias atrasada." },
    { tipo: "pagar", peso: 55, texto: "Pagar R$ 890,00 que vencem hoje." },
    { tipo: "contrato", peso: 40, texto: "Renovar 1 contrato vencendo." },
  ],
});

describe("resumo da manhã: o texto", () => {
  it("cabe em 8 linhas, na ordem: título, ontem, hoje, dinheiro, risco e as 3 ações", () => {
    const { linhas } = montarResumo(base());
    expect(linhas.length).toBeLessThanOrEqual(MAX_LINHAS);
    expect(linhas).toHaveLength(8);
    expect(linhas[0]).toBe("Resumo da manhã · Clima Fictícia · ter, 22/12");
    expect(linhas[1]).toBe("Ontem: 5 OS concluídas, 3 OS abertas, R$ 4.280,50 recebidos.");
    expect(linhas[2]).toBe("Hoje: 9 visitas com 4 técnicos; 1 técnico sem visita.");
    expect(linhas[3]).toBe("Dinheiro: R$ 3.100,00 a receber hoje, R$ 12.450,00 vencidos, R$ 890,00 a pagar hoje.");
    expect(linhas[4]).toBe("Risco: 2 OS atrasadas, 1 contrato vencendo, 3 orçamentos vencendo.");
    expect(linhas.slice(5)).toEqual([
      "1. Resolver a OS 1042 de Hotel Fictício, 6 dias atrasada.",
      "2. Cobrar Padaria Fictícia: R$ 3.200,00 vencidos há 20 dias.",
      "3. Pagar R$ 890,00 que vencem hoje.",
    ]);
    // Tom de sistema: sem exclamação, sem "você", sem emoji
    for (const l of linhas) { expect(l).not.toMatch(/!|\bvocê\b/i); expect(l).not.toMatch(/\p{Extended_Pictographic}/u); }
  });

  it("sem acesso ao financeiro: sem a linha do dinheiro e sem o valor recebido", () => {
    const d = { ...base(), dinheiro: null, ontem: { concluidas: 5, abertas: 3, recebido: null }, acoes: base().acoes.filter((a) => a.tipo !== "cobrar" && a.tipo !== "pagar") };
    const r = montarResumo(d);
    expect(r.linhas.some((l) => l.startsWith("Dinheiro:"))).toBe(false);
    expect(r.linhas.join("\n")).not.toMatch(/R\$/);
    expect(r.variaveis[3]).toBe("sem acesso ao financeiro");
    expect(r.variaveis.join(" ")).not.toMatch(/R\$/);
  });

  it("dia parado: frases de nada, e a ação de nada urgente", () => {
    const d: DadosResumo = { ...base(), ontem: { concluidas: 0, abertas: 0, recebido: 0 }, hoje: { visitas: 0, tecnicos: 0, semVisita: 0 },
      dinheiro: { receberHoje: 0, vencido: 0, pagarHoje: 0 }, risco: { osAtrasadas: 0, contratosVencendo: 0, pmocVencendo: 0, orcamentosVencendo: 0 }, acoes: [] };
    expect(montarResumo(d).linhas).toEqual([
      "Resumo da manhã · Clima Fictícia · ter, 22/12",
      "Ontem: sem OS concluída nem aberta.",
      "Hoje: nenhuma visita agendada.",
      "Dinheiro: nada a receber nem a pagar hoje.",
      "Risco: nada em atraso.",
      "Ações: nada urgente hoje.",
    ]);
    expect(montarResumo(d).variaveis.slice(5)).toEqual(["nada urgente hoje", "—", "—"]);
  });

  it("singular e plural", () => {
    expect(textoOntem({ concluidas: 1, abertas: 1, recebido: null })).toBe("1 OS concluída, 1 OS aberta");
    expect(textoHoje({ visitas: 1, tecnicos: 1, semVisita: 0 })).toBe("1 visita com 1 técnico");
    expect(textoHoje({ visitas: 0, tecnicos: 0, semVisita: 2 })).toBe("nenhuma visita; 2 técnicos livres");
    expect(textoRisco({ osAtrasadas: 1, contratosVencendo: 0, pmocVencendo: 2, orcamentosVencendo: 1 })).toBe("1 OS atrasada, 2 PMOCs vencendo, 1 orçamento vencendo");
    expect(textoDinheiro({ receberHoje: 0, vencido: 10, pagarHoje: 0 })).toBe("R$ 10,00 vencidos");
    expect(rotuloDia("2027-01-03")).toBe("dom, 03/01");
  });

  it("as 3 ações: as mais urgentes, um tipo de cada antes de repetir", () => {
    const acoes = [
      { tipo: "cobrar" as const, peso: 90, texto: "c1" }, { tipo: "cobrar" as const, peso: 89, texto: "c2" }, { tipo: "cobrar" as const, peso: 88, texto: "c3" },
      { tipo: "atrasada" as const, peso: 60, texto: "a1" },
    ];
    expect(escolherAcoes(acoes).map((a) => a.texto)).toEqual(["c1", "a1", "c2"]);
    expect(escolherAcoes(acoes.slice(0, 2)).map((a) => a.texto)).toEqual(["c1", "c2"]);
    expect(escolherAcoes([])).toEqual([]);
  });
});

describe("resumo da manhã: o WhatsApp e o e-mail", () => {
  it("o modelo para cadastrar na Meta tem as 8 variáveis em sequência, e cada variável é uma linha não vazia", () => {
    expect(variaveisDoCorpo(CORPO_MODELO_WHATSAPP)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(variaveisEmSequencia(CORPO_MODELO_WHATSAPP)).toBe(true);
    const d = base();
    d.acoes[0].texto = "Cobrar\nquebra   de linha";
    const { variaveis } = montarResumo(d);
    expect(variaveis).toHaveLength(8);
    for (const v of variaveis) { expect(v.trim()).not.toBe(""); expect(v).not.toMatch(/\n/); expect(v.length).toBeLessThanOrEqual(200); }
  });

  it("o e-mail escapa o texto (nome de cliente nunca vira HTML)", () => {
    const html = htmlDoResumo(["Resumo <b>", "1. Cobrar Bar & Cia <script>x</script>"]);
    expect(html).toContain("<strong>Resumo &lt;b&gt;</strong>");
    expect(html).toContain("Bar &amp; Cia &lt;script&gt;");
    expect(html).not.toContain("<script>");
  });
});

describe("resumo da manhã: a hora e a escolha", () => {
  it("sai a partir da hora escolhida (de Brasília) até o meio-dia", () => {
    const as = (h: number) => new Date(Date.UTC(2026, 11, 22, h + 3, 5));
    expect(horaDeBrasilia(as(7))).toBe(7);
    expect(deveSair(7, as(6))).toBe(false);
    expect(deveSair(7, as(7))).toBe(true);
    expect(deveSair(7, as(9))).toBe(true);
    expect(deveSair(5, as(12))).toBe(false);
    expect(HORAS).toEqual([5, 6, 7, 8, 9]);
  });

  it("a escolha: desligado aceita sem celular; WhatsApp ligado pede o celular; hora fora da lista é recusada", () => {
    expect(configSchema.safeParse({ ativo: false, canal: "whatsapp", hora: 7 }).success).toBe(true);
    expect(configSchema.safeParse({ ativo: true, canal: "email", hora: 6 }).success).toBe(true);
    const semCel = configSchema.safeParse({ ativo: true, canal: "whatsapp", hora: 7, telefone: "123" });
    expect(semCel.success).toBe(false);
    expect(semCel.error?.issues[0].message).toBe(MSG_TELEFONE);
    expect(configSchema.safeParse({ ativo: true, canal: "whatsapp", hora: 7, telefone: "(11) 98888-7777" }).success).toBe(true);
    expect(configSchema.safeParse({ ativo: true, canal: "email", hora: 10 }).success).toBe(false);
    expect(configSchema.safeParse({ ativo: true, canal: "sms", hora: 7 }).success).toBe(false);
  });
});

describe("pergunta por voz: o que é lido em voz alta", () => {
  it("tira marcação e link, e lê só o começo (corta na frase)", () => {
    expect(textoParaFalar("**Hoje** há [3 OS](/ordens?x=1) atrasadas. Veja https://frivo.test/x")).toBe("Hoje há 3 OS atrasadas. Veja");
    const longa = Array.from({ length: 40 }, (_, i) => `Frase número ${i}.`).join(" ");
    const falado = textoParaFalar(longa);
    expect(falado.length).toBeLessThanOrEqual(MAX_FALA);
    expect(falado.endsWith(".")).toBe(true);
    expect(textoParaFalar("- item um\n- item dois")).toBe("item um item dois");
  });
});
