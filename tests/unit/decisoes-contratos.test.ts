/**
 * Decisão D14 (auditoria 05/12, O7): fim da vigência no passado NÃO encerra o contrato.
 *  - contrato com fim no passado continua com o status que tem (nenhuma rotina troca o status pela data);
 *  - "Vencido" = status Ativo ou Em renovação com o fim da vigência antes de hoje (dia civil de Brasília);
 *  - a contagem de ativos conta só Ativo e Em renovação (Suspenso fora);
 *  - uma regra só (lib/contratos/vigencia), usada na lista, nos cards e no painel inicial.
 * Aqui: a regra pura (datas e status) e as leituras do código. Banco real em decisoes-contratos-pg, tela em -ui.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import {
  STATUS_CONTRATO_ATIVO, condContratoAtivo, condContratoVencido, contratoContaComoAtivo, contratoVencido,
} from "@/lib/contratos/vigencia";
import { whereContratos } from "@/lib/listas/filtros";

const RAIZ = path.resolve(__dirname, "../..");
const ler = (rel: string) => readFileSync(path.join(RAIZ, rel), "utf8");
const dia = (chave: string) => new Date(`${chave}T00:00:00.000Z`); // como a vigência é gravada (meia-noite UTC)

// 05/12/2026 às 23h30 em Brasília = 06/12 02:30 UTC: "hoje" ainda é 05/12
const NOITE_DIA_5_BR = new Date("2026-12-06T02:30:00.000Z");
// 06/12/2026 às 00h10 em Brasília = 06/12 03:10 UTC: virou o dia 06/12
const MADRUGADA_DIA_6_BR = new Date("2026-12-06T03:10:00.000Z");

describe("D14: contrato ativo", () => {
  it("só Ativo e Em renovação contam como ativo", () => {
    expect([...STATUS_CONTRATO_ATIVO]).toEqual(["ATIVO", "EM_RENOVACAO"]);
    expect(contratoContaComoAtivo("ATIVO")).toBe(true);
    expect(contratoContaComoAtivo("EM_RENOVACAO")).toBe(true);
    for (const s of ["SUSPENSO", "AGUARDANDO_ASSINATURA", "ENCERRADO", "CANCELADO", "VENCIDO", "", null, undefined]) {
      expect(contratoContaComoAtivo(s as string), String(s)).toBe(false);
    }
    expect(condContratoAtivo()).toEqual({ status: { in: ["ATIVO", "EM_RENOVACAO"] } });
  });
});

describe("D14: contrato vencido (regra pura)", () => {
  const fimDia5 = dia("2026-12-05");
  const fimDia4 = dia("2026-12-04");

  it("o último dia da vigência ainda é vigente; vence na virada do dia em Brasília (não em UTC)", () => {
    expect(contratoVencido({ status: "ATIVO", dataFim: fimDia5 }, NOITE_DIA_5_BR)).toBe(false);
    expect(contratoVencido({ status: "ATIVO", dataFim: fimDia5 }, MADRUGADA_DIA_6_BR)).toBe(true);
    // às 23h30 do dia 5 em Brasília o relógio UTC já está no dia 6: quem usasse UTC marcaria vencido cedo
    expect(contratoVencido({ status: "ATIVO", dataFim: fimDia4 }, NOITE_DIA_5_BR)).toBe(true);
    // aceita a data em texto (o que a tela recebe)
    expect(contratoVencido({ status: "ATIVO", dataFim: "2026-12-04T00:00:00.000Z" }, NOITE_DIA_5_BR)).toBe(true);
  });

  it("Ativo e Em renovação com fim passado: vencido; Suspenso, Encerrado, Cancelado e Aguardando assinatura: nunca", () => {
    expect(contratoVencido({ status: "ATIVO", dataFim: fimDia4 }, NOITE_DIA_5_BR)).toBe(true);
    expect(contratoVencido({ status: "EM_RENOVACAO", dataFim: fimDia4 }, NOITE_DIA_5_BR)).toBe(true);
    for (const status of ["SUSPENSO", "ENCERRADO", "CANCELADO", "AGUARDANDO_ASSINATURA"]) {
      expect(contratoVencido({ status, dataFim: fimDia4 }, NOITE_DIA_5_BR), status).toBe(false);
    }
  });

  it("sem fim da vigência (indeterminado) nunca vence; fim no futuro também não", () => {
    expect(contratoVencido({ status: "ATIVO", dataFim: null }, NOITE_DIA_5_BR)).toBe(false);
    expect(contratoVencido({ status: "ATIVO", dataFim: undefined }, NOITE_DIA_5_BR)).toBe(false);
    expect(contratoVencido({ status: "EM_RENOVACAO", dataFim: dia("2027-01-01") }, NOITE_DIA_5_BR)).toBe(false);
  });

  it("a condição do banco é a mesma regra: status ativo e fim antes do início do dia de hoje em Brasília", () => {
    expect(condContratoVencido(NOITE_DIA_5_BR)).toEqual({ status: { in: ["ATIVO", "EM_RENOVACAO"] }, dataFim: { lt: dia("2026-12-05") } });
    expect(condContratoVencido(MADRUGADA_DIA_6_BR)).toEqual({ status: { in: ["ATIVO", "EM_RENOVACAO"] }, dataFim: { lt: dia("2026-12-06") } });
  });
});

describe("D14: filtro \"Vencido\" da lista usa a regra única", () => {
  it("status=VENCIDO: Ativo ou Em renovação com fim antes de hoje, sempre da empresa da sessão", () => {
    const w = whereContratos("e1", { status: "VENCIDO" }, NOITE_DIA_5_BR);
    expect(w).toEqual({ empresaId: "e1", status: { in: ["ATIVO", "EM_RENOVACAO"] }, dataFim: { lt: dia("2026-12-05") } });
  });

  it("status=ATIVOS (o contador principal da lista): Ativo e Em renovação, a mesma regra do número", () => {
    expect(whereContratos("e1", { status: "ATIVOS" }, NOITE_DIA_5_BR)).toEqual({ empresaId: "e1", ...condContratoAtivo() });
  });

  it("o filtro junta com busca e cliente sem perder nada", () => {
    const w = whereContratos("e1", { status: "VENCIDO", busca: "CT-9", clienteId: "c1" }, NOITE_DIA_5_BR);
    expect(w.empresaId).toBe("e1");
    expect(w.clienteId).toBe("c1");
    expect((w.OR as object[]).map((o) => Object.keys(o)[0])).toEqual(["numero", "nome", "descricaoServicos", "cliente", "cliente"]);
    expect(w.status).toEqual({ in: ["ATIVO", "EM_RENOVACAO"] });
  });
});

describe("D14: a regra é uma só (lista, cards e painel inicial)", () => {
  it("a página da lista, o filtro e o painel importam a regra de lib/contratos/vigencia; nada de regra solta", () => {
    const pagina = ler("app/(dashboard)/contratos/page.tsx");
    expect(pagina).toContain("@/lib/contratos/vigencia");
    expect(pagina).toMatch(/const vencido = contratoVencido\(c, agora\)/);
    // item 4: a contagem e o valor de cada cartão saem da MESMA consulta (somaDe), sobre a regra de lib/contratos/vigencia
    expect(pagina).toMatch(/groupBy\(\{ by: \["periodicidade", "intervaloMeses"\], where: \{ empresaId, \.\.\.cond \}, _sum: \{ valorMensal: true \}, _count: \{ _all: true \} \}\)/);
    expect(pagina).toMatch(/somaDe\(condContratoAtivo\(\)\)/);
    expect(pagina).toMatch(/somaDe\(condContratoVencido\(agora\)\)/);
    expect(pagina).toMatch(/somaDe\(condContratoVencendo\(diasAviso, agora\)\)/);
    expect(pagina).not.toMatch(/status !== "ENCERRADO"/);
    expect(pagina).not.toMatch(/status: \{ not: "ENCERRADO" \}/);

    const filtros = ler("lib/listas/filtros.ts");
    expect(filtros).toMatch(/sp\.status === "VENCIDO"\) Object\.assign\(where, condContratoVencido\(agora\)\)/);

    const painel = ler("lib/dashboard/dados.ts");
    expect(painel).toContain("@/lib/contratos/vigencia");
    expect(painel).toMatch(/contrato\.count\(\{ where: \{ empresaId, \.\.\.condContratoAtivo\(\) \} \}\)/);
    expect(painel).toMatch(/contrato\.count\(\{ where: \{ empresaId, \.\.\.condContratoVencido\(agora\) \} \}\)/);
  });
});

describe("D14: o fim da vigência nunca encerra o contrato sozinho", () => {
  /** Todos os .ts/.tsx de app/ e lib/ */
  function arquivos(dir: string, acc: string[] = []): string[] {
    for (const n of readdirSync(path.join(RAIZ, dir))) {
      const rel = path.join(dir, n);
      if (statSync(path.join(RAIZ, rel)).isDirectory()) arquivos(rel, acc);
      else if (/\.(ts|tsx)$/.test(n)) acc.push(rel);
    }
    return acc;
  }
  const codigo = [...arquivos("app"), ...arquivos("lib")].map((f) => ({ f: f.split(path.sep).join("/"), t: ler(f) }));

  it("o único lugar que grava o status do contrato é a troca manual (status, ação em massa e Renovar, com histórico)", () => {
    // contrato.update / updateMany cujo `data` tem `status`
    const gravaStatus = codigo
      .filter(({ t }) => /contrato\.(?:update|updateMany|upsert)\(\{[^;]*?data:\s*\{[^}]*\bstatus\b/.test(t))
      .map(({ f }) => f);
    // Proposta 5.4: o botão Renovar (a pessoa, com histórico) volta "Em renovação" para "Ativo"
    expect(gravaStatus.sort()).toEqual(["lib/acoes-massa/regras.ts", "lib/contratos/renovacao-server.ts"]);
    const quemChama = codigo.filter(({ t }) => /\bmudarStatusContrato\(/.test(t)).map(({ f }) => f).sort();
    expect(quemChama).toEqual(["app/api/contratos/[id]/status/route.ts", "lib/acoes-massa/regras.ts"]);
  });

  it("nenhuma rotina (cron) nem SQL cru muda o status do contrato pela data", () => {
    const vercel = JSON.parse(ler("vercel.json")) as { crons: { path: string }[] };
    for (const { path: rota } of vercel.crons) {
      const arq = `app${rota}/route.ts`;
      const t = ler(arq);
      expect(t, arq).not.toMatch(/mudarStatusContrato|contrato\.update/);
    }
    const sqlCru = codigo.filter(({ t }) => /UPDATE\s+"?contratos"?\s+SET[^;]*status/i.test(t)).map(({ f }) => f);
    expect(sqlCru).toEqual([]);
  });

  it("a edição do contrato (PUT) não troca o status, e a leitura da ficha não grava nada", () => {
    expect(ler("app/api/contratos/[id]/route.ts")).toMatch(/status: _statusIgnorado/);
    expect(ler("app/(dashboard)/contratos/[id]/page.tsx")).not.toMatch(/contrato\.(update|updateMany)\(/);
    expect(ler("app/(dashboard)/contratos/page.tsx")).not.toMatch(/contrato\.(update|updateMany)\(/);
  });
});
