/**
 * Licitações, fase 1: as regras puras do quadro (etapas, valor em reais, sessão no cartão, validação, resumo) e o que
 * as decisões de 08/12 pedem do módulo: nasce desligado, chave de permissão nova (a fantasma não volta), nada de
 * vocabulário de ramo.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  ETAPAS_ABERTAS, encerrarSchema, ehAberta, ehEncerrada, licitacaoSchema, proximaEtapa, resumoEncerradas, sessaoNoCartao, valorDe,
} from "@/lib/licitacoes/regras";
import { MODULOS_CATALOGO } from "@/lib/modulos/catalogo";
import { MODULOS, PRESETS, moduloDaRota } from "@/lib/permissoes";

/** 10/03/2027, 12:00 em Brasília */
const AGORA = new Date("2027-03-10T15:00:00.000Z");
const BASICO = { numero: "PE 1/2027", orgao: "Órgão fictício", objeto: "Objeto fictício" };

describe("etapas", () => {
  it("abertas e encerradas não se misturam; a próxima etapa segue o quadro", () => {
    expect(ETAPAS_ABERTAS.every(ehAberta)).toBe(true);
    expect(["GANHA", "PERDIDA", "DESISTIDA"].every((e) => ehEncerrada(e) && !ehAberta(e))).toBe(true);
    expect(proximaEtapa("TRIAGEM")).toBe("ANALISE");
    expect(proximaEtapa("HABILITACAO")).toBe("RECURSO");
    expect(proximaEtapa("RECURSO")).toBeNull();
    expect(proximaEtapa("GANHA")).toBeNull();
  });
});

describe("valor em reais", () => {
  it("aceita o formato brasileiro, o milhar com ponto e o decimal com ponto; recusa o resto", () => {
    expect(valorDe("1.234,56")).toBe(1234.56);
    expect(valorDe("R$ 1.234.567,8")).toBe(1234567.8);
    expect(valorDe("91.000")).toBe(91000);
    expect(valorDe("1234.56")).toBe(1234.56);
    expect(valorDe("1.5")).toBe(1.5);
    expect(valorDe(10.005)).toBe(10.01);
    expect(valorDe("")).toBeNull();
    expect(valorDe(null)).toBeNull();
    expect(valorDe("abc")).toBe("invalido");
    expect(valorDe("-5")).toBe("invalido");
    expect(valorDe(-1)).toBe("invalido");
  });
});

describe("sessão no cartão", () => {
  it("hoje e passou em vermelho; amanhã e até 3 dias em atenção; depois, a data", () => {
    expect(sessaoNoCartao(null, AGORA)).toBeNull();
    expect(sessaoNoCartao("2027-03-10T17:00:00.000Z", AGORA)).toMatchObject({ texto: "Hoje 14:00", tom: "atrasado", dias: 0 });
    expect(sessaoNoCartao("2027-03-11T12:30:00.000Z", AGORA)).toMatchObject({ texto: "Amanhã 09:30", tom: "atencao" });
    expect(sessaoNoCartao("2027-03-13T12:00:00.000Z", AGORA)).toMatchObject({ texto: "13/03", tom: "atencao" });
    expect(sessaoNoCartao("2027-03-20T12:00:00.000Z", AGORA)).toMatchObject({ texto: "20/03", tom: "previsto" });
    expect(sessaoNoCartao("2027-03-08T12:00:00.000Z", AGORA)).toMatchObject({ texto: "Passou 08/03", tom: "atrasado" });
    // 23:30 de Brasília ainda é o mesmo dia (em UTC já é o seguinte)
    expect(sessaoNoCartao("2027-03-11T02:30:00.000Z", AGORA)).toMatchObject({ texto: "Hoje 23:30" });
    // 21h de Brasília é meia-noite UTC: continua sendo hoje
    expect(sessaoNoCartao("2027-03-11T00:00:00.000Z", AGORA)).toMatchObject({ texto: "Hoje 21:00", dias: 0 });
  });
});

describe("validação", () => {
  it("o cartão: obrigatórios, etapa só aberta, link só http(s), sessão na hora de Brasília", () => {
    const ok = licitacaoSchema.parse({ ...BASICO, sessaoEm: "2027-04-02T09:30", valorEstimado: "1.000,00", modalidade: "PREGAO_ELETRONICO" });
    expect(ok.etapa).toBe("TRIAGEM");
    expect(ok.sessaoEm?.toISOString()).toBe("2027-04-02T12:30:00.000Z");
    expect(ok.valorEstimado).toBe(1000);
    expect(ok.valorProposta).toBeNull();
    expect(licitacaoSchema.safeParse({ ...BASICO, etapa: "GANHA" }).success).toBe(false);
    expect(licitacaoSchema.safeParse({ ...BASICO, modalidade: "LEILAO_X" }).success).toBe(false);
    expect(licitacaoSchema.safeParse({ ...BASICO, linkEdital: "ftp://x" }).success).toBe(false);
    expect(licitacaoSchema.safeParse({ ...BASICO, linkEdital: "https://compras.exemplo.gov.br/1" }).success).toBe(true);
    expect(licitacaoSchema.safeParse({ ...BASICO, sessaoEm: "02/04/2027" }).success).toBe(false);
    expect(licitacaoSchema.safeParse({ ...BASICO, numero: "  " }).success).toBe(false);
  });

  it("encerrar: o resultado é obrigatório; Perdida pede o motivo; posição de 1 a 999", () => {
    expect(encerrarSchema.safeParse({}).success).toBe(false);
    expect(encerrarSchema.safeParse({ resultado: "PERDIDA" }).success).toBe(false);
    expect(encerrarSchema.safeParse({ resultado: "PERDIDA", motivo: "PRECO" }).success).toBe(true);
    expect(encerrarSchema.safeParse({ resultado: "DESISTIDA" }).success).toBe(true);
    expect(encerrarSchema.safeParse({ resultado: "GANHA", posicao: "0" }).success).toBe(false);
    expect(encerrarSchema.parse({ resultado: "GANHA", posicao: "1" }).posicao).toBe(1);
    expect(encerrarSchema.safeParse({ resultado: "TRIAGEM" }).success).toBe(false);
  });
});

describe("resumo das encerradas", () => {
  it("conta ganhas (e o valor), perdidas por motivo e desistidas; ignora as abertas", () => {
    expect(resumoEncerradas([
      { etapa: "GANHA", valorProposta: 1000.1, motivo: null },
      { etapa: "GANHA", valorProposta: null, motivo: null },
      { etapa: "PERDIDA", valorProposta: 50, motivo: "PRECO" },
      { etapa: "PERDIDA", valorProposta: 50, motivo: null },
      { etapa: "DESISTIDA", valorProposta: null, motivo: "PRAZO" },
      { etapa: "DISPUTA", valorProposta: 9, motivo: null },
    ])).toEqual({ total: 5, ganhas: 2, valorGanho: 1000.1, perdidas: 2, desistidas: 1, porMotivo: { PRECO: 1, OUTRO: 1 } });
  });
});

describe("o módulo (decisões de 08/12)", () => {
  it("nasce desligado; a rota e a API passam pelo portão; a permissão usa a chave nova", () => {
    const m = MODULOS_CATALOGO.find((x) => x.id === "licitacoes")!;
    expect(m).toBeTruthy();
    expect(m.padraoDesligado).toBe(true);
    expect(m.rotas).toEqual(expect.arrayContaining(["/licitacoes", "/api/licitacoes"]));
    expect(m.permissoes).toEqual([["licitacao"]]);
    expect(moduloDaRota("/licitacoes")).toBe("licitacao");
    expect(MODULOS.find((x) => x.id === "licitacao")?.label).toBe("Licitações");
    // Supervisor tudo; Financeiro só vê
    const acoes = (p: Record<string, boolean> | undefined) => Object.entries(p ?? {}).filter(([, v]) => v).map(([a]) => a).sort();
    expect(acoes(PRESETS.SUPERVISOR.licitacao)).toEqual(["criar", "editar", "excluir", "visualizar"]);
    expect(acoes(PRESETS.FINANCEIRO.licitacao)).toEqual(["visualizar"]);
  });

  it("sem vocabulário de ramo nas telas e regras do módulo (anda sozinho, para qualquer empresa)", () => {
    const raiz = path.resolve(__dirname, "../..");
    const arquivos = [
      "lib/licitacoes/regras.ts", "lib/licitacoes/servidor.ts", "lib/licitacoes/rotas.ts",
      "components/licitacoes/licitacoes-tela.tsx", "components/licitacoes/form-licitacao.tsx", "app/(dashboard)/licitacoes/page.tsx",
      // PR C: as datas críticas
      "lib/licitacoes/datas.ts", "lib/licitacoes/datas-servidor.ts", "components/licitacoes/datas-licitacao.tsx",
    ];
    for (const a of arquivos) {
      expect(readFileSync(path.join(raiz, a), "utf8"), a).not.toMatch(/climatiza|ar[- ]condicionado|\bPMOC\b|\bHVAC\b|\bsplit\b(?!\()|refrigera|\bBTU/i);
    }
  });
});
