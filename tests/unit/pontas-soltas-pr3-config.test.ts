/**
 * PR 3 da leva "Pontas soltas do escritório" (05/12), lógica e consistência — regras puras e o fonte (dados fictícios):
 *  - N9: o card "Saldo previsto" do Dashboard financeiro não aponta mais para a própria página;
 *  - N11: as prévias de anexo (cliente, local, contrato) e a confirmação de status do contrato usam o Modal da casa
 *    (Esc, X, foco) e a prévia de PDF tem largura fluida (nada de 800 px fixos);
 *  - C10: quando trocar o "Tipo" do perfil perde ajustes da matriz (pede confirmação);
 *  - C12: um nome só para a tela, "Modelos de e-mail" (gaveta, cabeçalho e link).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ITENS_SEM_CARTAO, itemConfig } from "@/lib/navegacao/configuracoes";
import { PRESETS, permissoesVazias, type Permissoes } from "@/lib/permissoes";

const fonte = (arq: string) => readFileSync(join(process.cwd(), arq), "utf8");
const copia = (p: Permissoes): Permissoes => JSON.parse(JSON.stringify(p));

describe("N9: Saldo previsto sem link para a própria página", () => {
  // 18/12: o Painel financeiro virou a Visão geral do Conta Azul e o card "Saldo previsto" saiu (o saldo previsto
  // continua no Fluxo de caixa, visão mensal); nada no painel aponta para ele mesmo
  it("nenhum número do Painel financeiro aponta para /financeiro", () => {
    for (const f of ["app/(dashboard)/financeiro/page.tsx", "components/dashboard/secoes.tsx", "lib/dashboard/visao-geral.ts"]) {
      expect(fonte(f), f).not.toMatch(/href(?:=|:)\s*\{?\s*"\/financeiro"/);
    }
    expect(fonte("app/(dashboard)/financeiro/page.tsx")).not.toContain("Saldo previsto");
  });
});

describe("N11: camadas pelo componente base e prévia fluida", () => {
  const ARQS = ["components/forms/anexos-manager.tsx", "components/forms/anexos-local.tsx", "components/forms/contrato-documentos.tsx",
    "components/contratos/status-contrato.tsx", "components/estoque/contagem/leitor-codigo.tsx"];
  it.each(ARQS)("%s usa o Modal da casa, sem camada fixa própria", (arq) => {
    const f = fonte(arq);
    expect(f).toContain('from "@/components/ui/modal"');
    expect(f).not.toMatch(/fixed inset-0 z-\[70\]/); // a camada de modal feita à mão (o fundo do menu de status fica)
  });
  it.each(ARQS.slice(0, 3))("%s: a prévia de PDF ocupa a largura do modal (sem 800 px fixos)", (arq) => {
    const f = fonte(arq);
    expect(f).not.toContain("w-[800px]");
    expect(f).toMatch(/<iframe[^>]*className="w-full/);
  });
});

describe("C10: trocar o Tipo do perfil", async () => {
  const { trocaPerdeAjustes } = await import("@/components/cadastros/editores/editor-perfil");

  it("matriz igual ao modelo do tipo atual: troca sem perguntar", () => {
    expect(trocaPerdeAjustes(copia(PRESETS.SUPERVISOR), "SUPERVISOR", "TECNICO")).toBe(false);
    expect(trocaPerdeAjustes({ ...permissoesVazias() }, "PERSONALIZADO", "FINANCEIRO")).toBe(false); // perfil novo
  });

  it("matriz ajustada à mão (difere do modelo atual): pergunta antes de substituir", () => {
    const ajustada = copia(PRESETS.SUPERVISOR);
    ajustada.clientes = { ...ajustada.clientes, excluir: true };
    expect(trocaPerdeAjustes(ajustada, "SUPERVISOR", "TECNICO")).toBe(true);
    expect(trocaPerdeAjustes(ajustada, "SUPERVISOR", "PERSONALIZADO")).toBe(true); // Personalizado zera a matriz
  });

  it("chave ausente e false contam igual; a troca que não muda nada não pergunta", () => {
    const semFalses: Permissoes = {};
    for (const [m, acoes] of Object.entries(PRESETS.TECNICO)) {
      const marcadas = Object.fromEntries(Object.entries(acoes).filter(([, v]) => v === true));
      if (Object.keys(marcadas).length) semFalses[m] = marcadas;
    }
    expect(trocaPerdeAjustes(semFalses, "TECNICO", "SUPERVISOR")).toBe(false);
    const ajustada = copia(PRESETS.SUPERVISOR);
    ajustada.clientes = { ...ajustada.clientes, excluir: true };
    expect(trocaPerdeAjustes(ajustada, "PERSONALIZADO", "SUPERVISOR")).toBe(true);
    expect(trocaPerdeAjustes(copia(PRESETS.TECNICO), "PERSONALIZADO", "TECNICO")).toBe(false); // já é o modelo novo
  });

  it("tipo sem modelo: não mexe na matriz, então não pergunta", () => {
    expect(trocaPerdeAjustes(copia(PRESETS.SUPERVISOR), "SUPERVISOR", "NAO_EXISTE")).toBe(false);
  });
});

describe("C12: Modelos de e-mail, um nome só", () => {
  it("a gaveta, o cabeçalho da tela e o link de E-mail transacional usam o mesmo nome", () => {
    expect(itemConfig("email-templates")?.label).toBe("Modelos de e-mail");
    expect(fonte("components/config/telas/email-templates.tsx")).toContain('title="Modelos de e-mail"');
    expect(fonte("components/config/email-config-client.tsx")).toContain("/> Modelos de e-mail</Link>");
    expect(fonte("lib/navegacao/configuracoes.ts")).not.toContain("Templates de e-mail");
  });

  it("C13: a tela sem cartão diz de onde se chega (para o link de volta na gaveta)", () => {
    expect(ITENS_SEM_CARTAO.find((i) => i.id === "email-templates")?.origem).toBe("email");
    for (const i of ITENS_SEM_CARTAO) expect(itemConfig(i.origem), i.id).not.toBeNull();
  });
});
