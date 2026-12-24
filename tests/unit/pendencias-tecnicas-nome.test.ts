/**
 * Item 5 (PMOC 12/2026) — NOME: o painel Operacional "Ocorrências" (A34: parados, atenção, reclamações e
 * impedimentos) se chama "Pendências técnicas" em tudo que a pessoa vê — menu (o rótulo vem da tela, provado em
 * ocorrencias-topo-ui e navegacao-configuracoes), título, sino, push, configuração e perfis de acesso. As rotas e as
 * chaves de permissão ficam ("/ocorrencias", módulo "ocorrencias"); "Ocorrência" continua só no PMOC (termo legal).
 */
import { describe, expect, it } from "vitest";
import { MODULOS } from "@/lib/permissoes";
import { TIPOS_PUSH, msgOcorrencia } from "@/lib/push/tipos";
import { PENDENCIAS } from "@/lib/alertas/pendencias";
import { itemConfig } from "@/lib/navegacao/configuracoes";
import { MSG_DESLIGADAS, MSG_SEM_TIPO } from "@/lib/ocorrencias/api-server";
import { LABEL_SITUACAO_EQUIP } from "@/lib/portal/equipamentos";

describe("Pendências técnicas: o nome novo, as chaves de sempre", () => {
  it("perfis de acesso: o rótulo muda, a chave e as ações ficam", () => {
    const m = MODULOS.find((x) => x.id === "ocorrencias")!;
    expect(m.label).toBe("Pendências técnicas");
    expect(m.acoes).toEqual(["tratarParado", "tratarAtencao", "tratarReclamacao", "tratarImpedimento"]);
  });

  it("sino e push: o nome novo; o link segue para /ocorrencias", () => {
    const item = (PENDENCIAS as Record<string, any>).ocorrenciasComigo;
    expect(item.rotulo).toBe("Pendências técnicas a tratar");
    expect(item.href({ ocorrenciasComigo: 2, ocorrenciaComigoId: "a", ocorrenciaComigoAba: "reclamacoes" })).toBe("/ocorrencias?minhas=1&aba=reclamacoes");
    expect(TIPOS_PUSH.find((t) => t.id === "OCORRENCIA")!.rotulo).toBe("Pendências técnicas a tratar");
    expect(msgOcorrencia({ id: "o1", motivo: "Nova", tipo: "Parado", titulo: "Split" })).toMatchObject({ url: "/ocorrencias?id=o1", acao: "Ver a pendência" });
  });

  it("configuração: o cartão com o nome novo (e a busca ainda acha pelo nome antigo)", () => {
    const c = itemConfig("ocorrencias")!;
    expect(c.label).toBe("Pendências técnicas");
    expect(c.termos).toContain("ocorrência");
    expect(MSG_DESLIGADAS).toBe("As pendências técnicas estão desligadas nesta empresa (Configurações › Pendências técnicas).");
    expect(MSG_SEM_TIPO).toBe("Sem permissão para tratar pendências técnicas. Fale com o administrador.");
  });

  it("o PMOC segue com Ocorrência (termo legal)", () => {
    expect((PENDENCIAS as Record<string, any>).ocorrenciasNovas.rotulo).toBe("Ocorrência nova Alta ou Crítica no PMOC");
    expect(LABEL_SITUACAO_EQUIP.OCORRENCIA).toBe("Com ocorrência aberta");
  });
});
