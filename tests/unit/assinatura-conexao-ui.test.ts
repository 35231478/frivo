/** Admin › Assinaturas: a linha da conexão com o Asaas (o que falta, ou o ambiente e o último aviso). */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ResumoDaConexao } from "@/components/assinatura/conexao-asaas";
import type { ConexaoAsaas } from "@/lib/assinatura/conexao";

const ver = (c: Partial<ConexaoAsaas>) => renderToStaticMarkup(createElement(ResumoDaConexao, { conexao: { modo: "real", ambiente: "producao", problemas: [], ultimoAviso: null, ...c } }));

describe("conexão com o Asaas no painel", () => {
  it("sem a chave, nada; com tudo certo, o ambiente e o último aviso no horário de Brasília", () => {
    expect(ver({ modo: "desligado", ambiente: null })).toBe("");
    expect(ver({})).toContain("Ambiente de produção · nenhum aviso do Asaas recebido");
    expect(ver({ ultimoAviso: "2027-01-05T13:20:00.000Z" })).toMatch(/último aviso do Asaas em 05\/01\/2027,? 10:20/);
    expect(ver({ ambiente: "teste" })).toContain("Ambiente de teste: nenhum pagamento é real");
  });
  it("com problema, só o que corrigir", () => {
    const html = ver({ problemas: ["O Asaas não aceitou a chave. Confira ASAAS_API_KEY na Vercel."] });
    expect(html).toContain('role="alert"');
    expect(html).toContain("Confira ASAAS_API_KEY na Vercel.");
    expect(html).not.toContain("Ambiente de");
  });
});
