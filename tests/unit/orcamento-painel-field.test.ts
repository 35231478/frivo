/**
 * ORÇAMENTOS igual ao Field (op05, op06): o orçamento por cima da lista (abas, X, Esc, rotas), o Reabrir e o
 * vencido travado.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ABAS_ORCAMENTO, AVISO_VENCIDO, comoReabrir, ehIdDeOrcamento, fecharPainelOrcamento, lerAbaOrcamento, travadoPorVencer,
} from "@/lib/orcamentos/painel";

const raiz = path.resolve(__dirname, "../..");
const ler = (f: string) => fs.readFileSync(path.join(raiz, f), "utf8");
const existe = (f: string) => fs.existsSync(path.join(raiz, f));
const agora = new Date("2026-12-11T15:00:00Z");

describe("abas e rota", () => {
  it("as abas do Field, na ordem; aba desconhecida cai na Geral", () => {
    expect(ABAS_ORCAMENTO).toEqual(["geral", "itens", "anexos", "historico", "os", "cobranca"]);
    expect(lerAbaOrcamento("itens")).toBe("itens");
    expect(lerAbaOrcamento("xyz")).toBe("geral");
    expect(lerAbaOrcamento(undefined)).toBe("geral");
  });

  it("aberto pela lista, o X volta; aberto por link, vai para a lista", () => {
    expect(fecharPainelOrcamento("sobre-lista")).toBe("voltar");
    expect(fecharPainelOrcamento("direto")).toBe("ir-para-lista");
    // CO-01: o orçamento recém-salvo (Novo/Editar) não tem a lista por baixo: voltar levaria ao formulário
    expect(fecharPainelOrcamento("sobre-lista", false)).toBe("ir-para-lista");
  });

  it("aprovado: o contrato e o plano de manutenção (o próximo passo) vêm antes dos dados do orçamento", () => {
    const p = ler("app/(dashboard)/orcamentos/[id]/page.tsx");
    const dados = p.indexOf("data-dados-orcamento>");
    for (const passo of ["<ConverterContrato", "<GerarContrato", "data-contrato-do-orcamento", "<PlanosDaProposta"]) {
      expect(p.indexOf(passo), passo).toBeGreaterThan(0);
      expect(p.indexOf(passo), passo).toBeLessThan(dados);
    }
  });

  it("CO-01: salvar troca o formulário pelo orçamento no histórico (replace, não push)", () => {
    const f = ler("components/forms/orcamento-form.tsx");
    expect(f).toContain("abrirFichaCriada(registro, { substituir: true })");
    expect(f).toContain("seguir(`/orcamentos/${saved.id}`");
    expect(f).not.toMatch(/router\.push\(`\/orcamentos\/\$\{saved\.id\}`\)/);
  });

  it("o Novo orçamento não é um id: aparece no lugar da lista, sem painel", () => {
    expect(ehIdDeOrcamento("novo")).toBe(false);
    expect(ehIdDeOrcamento("cmabc123")).toBe(true);
  });

  it("a lista tem a camada: interceptada, link direto, vazia e o resto (Editar)", () => {
    const d = "app/(dashboard)/orcamentos";
    for (const f of ["layout.tsx", "@camada/(.)[id]/page.tsx", "@camada/[id]/page.tsx", "@camada/default.tsx", "@camada/page.tsx", "@camada/[...resto]/page.tsx"]) {
      expect(existe(`${d}/${f}`), f).toBe(true);
    }
    expect(ler(`${d}/@camada/(.)[id]/page.tsx`)).toContain("<OrcamentoSobreLista>");
    expect(ler(`${d}/layout.tsx`)).toContain("data-lista-orcamentos-sob-painel");
  });

  it("o topo tem Reabrir, Mais opções, Compartilhar e X; o Esc fecha só sem outra camada por cima", () => {
    const c = ler("components/orcamento/painel-orcamento.tsx");
    const ordem = ["data-reabrir", "data-mais-acoes", "data-compartilhar", "data-fechar-orcamento"].map((t) => c.indexOf(t));
    expect(ordem.every((i) => i > 0)).toBe(true);
    expect([...ordem].sort((a, b) => a - b)).toEqual(ordem);
    expect(c).toContain("escFechaPainelOs");
  });
});

describe("Reabrir", () => {
  it("enviado, visualizado, vencido e recusado voltam para rascunho; cancelado é reativado", () => {
    for (const e of ["ENVIADO", "VISUALIZADO", "EXPIRADO", "RECUSADO"] as const) expect(comoReabrir(e)).toEqual({ tipo: "rascunho" });
    expect(comoReabrir("CANCELADO")).toEqual({ tipo: "reativar" });
  });
  it("rascunho, aprovado e convertido não reabrem, com o motivo", () => {
    for (const e of ["RASCUNHO", "APROVADO", "CONVERTIDO"] as const) {
      const r = comoReabrir(e);
      expect(r.tipo).toBe("nao");
      if (r.tipo === "nao") expect(r.motivo.length).toBeGreaterThan(5);
    }
  });
});

describe("vencido travado", () => {
  it("só o enviado que passou da validade fica travado", () => {
    expect(travadoPorVencer({ status: "ENVIADO", validadeEm: "2026-12-01" }, agora)).toBe(true);
    expect(travadoPorVencer({ status: "ENVIADO", validadeEm: "2026-12-11" }, agora)).toBe(false);
    expect(travadoPorVencer({ status: "APROVADO", validadeEm: "2026-12-01" }, agora)).toBe(false);
  });
  it("o painel mostra o aviso no rodapé e a página tira a edição dos itens, do modelo e dos anexos", () => {
    expect(ler("components/orcamento/painel-orcamento.tsx")).toContain("AVISO_VENCIDO");
    expect(AVISO_VENCIDO).toBe("Este orçamento venceu. Para editar, use Reabrir.");
    const p = ler("app/(dashboard)/orcamentos/[id]/page.tsx");
    // 18c: a aba Itens recebe a trava; sem editar nem incluir no vencido (components/orcamento/itens-orcamento.tsx)
    expect(p).toContain("travado={vencido ? MOTIVO_REABRA : null}");
    expect(ler("components/orcamento/itens-orcamento.tsx")).toContain("const incluir = podeEditar && !travado;");
    // Uma vez só (Field, linha 86): o aviso é o do rodapé, a página não repete
    expect(p).not.toContain("AVISO_VENCIDO");
    // Uma edição só (linha 82): os dados e os itens abrem o formulário inteiro
    expect(p).toContain("data-editar-dados");
    // anexos: podeEditar já exige rascunho, e o vencido é sempre um enviado
    expect(p).toContain("editavel={podeEditar}");
    expect(ler("app/api/orcamentos/[id]/opcoes-documento/route.ts")).toContain("travadoPorVencer(o)");
  });
});
