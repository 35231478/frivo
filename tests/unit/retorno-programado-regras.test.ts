/**
 * Retorno programado: a regra pura (datas, dias de aviso, mensagem pronta, validação, permissão e módulo).
 */
import { describe, expect, it } from "vitest";
import {
  MENSAGEM_RETORNO_PADRAO, RETORNO_AVISO_DIAS_PADRAO, configRetornoSchema, dataDoRetorno, diasAvisoRetorno, mensagemRetornoDaEmpresa,
  montarMensagemRetorno, retornoEmAberto, retornoSchema, SITUACOES_RETORNO, LABEL_SITUACAO_RETORNO,
} from "@/lib/retornos/regras";
import { PRESETS, SECOES, moduloDaRota, pode, permissoesVazias } from "@/lib/permissoes";
import { moduloCatalogo, moduloDaRotaModular } from "@/lib/modulos/catalogo";
import { itemConfig } from "@/lib/navegacao/configuracoes";

describe("Retorno programado: regras", () => {
  it("em 6 ou 12 meses a partir do dia do serviço, sem pular de mês no fim do mês", () => {
    expect(dataDoRetorno("2026-12-08", 12)).toBe("2027-12-08");
    expect(dataDoRetorno("2026-12-08", 6)).toBe("2027-06-08");
    expect(dataDoRetorno("2027-08-31", 6)).toBe("2028-02-29");
    expect(dataDoRetorno("2026-08-31", 6)).toBe("2027-02-28");
  });

  it("dias de aviso: padrão de fábrica 30; vazio ou fora da faixa volta ao padrão", () => {
    expect(RETORNO_AVISO_DIAS_PADRAO).toBe(30);
    expect(diasAvisoRetorno(null)).toBe(30);
    expect(diasAvisoRetorno(undefined)).toBe(30);
    expect(diasAvisoRetorno(0)).toBe(0);
    expect(diasAvisoRetorno(45)).toBe(45);
    expect(diasAvisoRetorno(-1)).toBe(30);
    expect(diasAvisoRetorno(366)).toBe(30);
  });

  it("a mensagem pronta troca os campos; o que falta vira texto neutro, nunca o campo cru", () => {
    const t = montarMensagemRetorno(MENSAGEM_RETORNO_PADRAO, { contato: "Marina", cliente: "Marina Souza", local: "Rua das Acácias, 120", servico: "Manutenção preventiva", data: "08/01/2027" });
    expect(t).toBe("Olá, Marina. A manutenção preventiva dos aparelhos de Rua das Acácias, 120 está prevista para 08/01/2027. Podemos agendar a visita? Responda com o melhor dia e horário.");
    const sem = montarMensagemRetorno(MENSAGEM_RETORNO_PADRAO, { cliente: "Loja Brisa", data: "01/02/2027" });
    expect(sem).toContain("Olá, Loja Brisa.");
    expect(sem).toContain("A manutenção dos aparelhos de seu endereço");
    expect(sem).not.toMatch(/\{\w+\}/);
    expect(montarMensagemRetorno("Equipe {empresa}: {cliente} em {data}.", { cliente: "X", data: "01/01/2028", empresa: "Clima" })).toBe("Equipe Clima: X em 01/01/2028.");
  });

  it("mensagem da empresa: vazia ou só espaços = a de fábrica", () => {
    expect(mensagemRetornoDaEmpresa(null)).toBe(MENSAGEM_RETORNO_PADRAO);
    expect(mensagemRetornoDaEmpresa("   ")).toBe(MENSAGEM_RETORNO_PADRAO);
    expect(mensagemRetornoDaEmpresa(" Oi {contato} ")).toBe("Oi {contato}");
  });

  it("situações: em aberto são Previsto e Adiado; todas têm rótulo", () => {
    expect(SITUACOES_RETORNO.filter(retornoEmAberto)).toEqual(["PREVISTO", "ADIADO"]);
    for (const s of SITUACOES_RETORNO) expect(LABEL_SITUACAO_RETORNO[s]).toBeTruthy();
  });

  it("validação: data real obrigatória, campos desconhecidos recusados", () => {
    expect(retornoSchema.safeParse({ dataPrevista: "2027-01-08" }).success).toBe(true);
    expect(retornoSchema.safeParse({}).success).toBe(false);
    expect(retornoSchema.safeParse({ dataPrevista: "2027-02-30" }).success).toBe(false);
    expect(retornoSchema.safeParse({ dataPrevista: "2027-01-08", situacao: "CONFIRMADO" }).success).toBe(false);
    expect(configRetornoSchema.safeParse({ avisoDias: 0 }).success).toBe(true);
    expect(configRetornoSchema.safeParse({ mensagem: null }).success).toBe(true);
    expect(configRetornoSchema.safeParse({}).success).toBe(false);
    expect(configRetornoSchema.safeParse({ avisoDias: 1.5 }).success).toBe(false);
  });

  it("permissão própria (visualizar e gerenciar): o Gestor novo nasce com as duas; perfil vazio não tem; o administrador tem", () => {
    const def = SECOES.flatMap((s) => s.modulos).find((m) => m.id === "retornos");
    expect(def?.acoes).toEqual(["visualizar", "gerenciar"]);
    expect(pode(PRESETS.SUPERVISOR, "retornos", "gerenciar")).toBe(true);
    expect(pode(PRESETS.TECNICO, "retornos", "visualizar")).toBe(false);
    expect(pode(permissoesVazias(), "retornos", "visualizar")).toBe(false);
    expect(pode(permissoesVazias(), "retornos", "gerenciar", "ADMIN")).toBe(true);
    expect(moduloDaRota("/retornos")).toBe("retornos");
  });

  it("módulo da empresa: ligado por padrão, com gate; as rotas e o cartão de Configurações são dele", () => {
    const m = moduloCatalogo("retornos");
    expect(m).toMatchObject({ gateAtivo: true });
    expect(m?.padraoDesligado).toBeFalsy();
    expect(m?.nucleo).toBeFalsy();
    expect(moduloDaRotaModular("/api/configuracoes/retornos")).toBe("retornos");
    expect(moduloDaRotaModular(itemConfig("retornos")!.href)).toBe("retornos");
  });
});
