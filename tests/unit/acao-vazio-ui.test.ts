// @vitest-environment happy-dom
/** O botão da lista vazia segue quem só consulta: some para o Contador, em qualquer lista, e aparece para os demais. */
import { expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AcaoVazio } from "@/components/listagem/acao-vazio";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";
import { PRESETS } from "@/lib/permissoes";

const html = (permissoes: any, somenteLeitura: boolean) => renderToStaticMarkup(createElement(PermissoesProvider, {
  role: "OPERADOR", permissoes, somenteLeitura, children: createElement(AcaoVazio, { rotulo: "Novo cadastro", href: "/clientes/novo?perfil=fornecedor" }),
}));

it("some para quem só consulta e aparece para quem grava", () => {
  expect(html(PRESETS.CONTADOR, true)).toBe("");
  expect(html(PRESETS.FINANCEIRO, false)).toContain("Novo cadastro");
});
