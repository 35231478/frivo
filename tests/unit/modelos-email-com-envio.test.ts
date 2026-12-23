/**
 * Configurações › Modelos de e-mail: o modelo que está na tela tem de sair por alguma rotina. Editar o texto de um
 * modelo que ninguém envia é configuração sem efeito.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { TEMPLATES_PADRAO, TEMPLATES_PARA_CARREGAR, substituirVariaveis } from "@/lib/email-templates";
import { CORPO_ANTIGO_OS_CONCLUIDA, CORPO_ANTIGO_OS_CONCLUIDA_REVISADO, modeloAtual, modeloDoAutomatico } from "@/lib/relatorio-envio/modelo";
import { amostraDoModelo, variaveisDoModelo, variaveisSemValor } from "@/lib/email-variaveis";

const RAIZ = path.resolve(__dirname, "../..");

function arquivos(pasta: string): string[] {
  return readdirSync(pasta).flatMap((n) => {
    const p = path.join(pasta, n);
    return statSync(p).isDirectory() ? arquivos(p) : /\.tsx?$/.test(n) && p !== path.join(RAIZ, "lib/email-templates.ts") ? [p] : [];
  });
}

describe("modelos de e-mail", () => {
  it("todo modelo que a tela cria é enviado por alguma rotina", () => {
    const codigo = ["app", "lib"].flatMap((d) => arquivos(path.join(RAIZ, d))).map((p) => readFileSync(p, "utf8")).join("\n");
    const semEnvio = TEMPLATES_PARA_CARREGAR.map((t) => t.tipo).filter((t) => !new RegExp(`["'\`]${t}["'\`]`).test(codigo));
    expect(semEnvio).toEqual([]);
  });

  it("o editor oferece só as variáveis que o modelo recebe no envio", () => {
    expect(variaveisDoModelo("CONVITE_USUARIO")).toEqual(["empresa_nome", "empresa_telefone", "empresa_email", "empresa_site", "usuario_nome", "link_definir_senha", "validade_convite"]);
    expect(variaveisDoModelo("RELATORIO_SERVICO")).toEqual(expect.arrayContaining(["cliente_nome", "numero_os", "mensagem_relatorio"]));
    expect(variaveisDoModelo("RELATORIO_SERVICO")).not.toContain("linha_digitavel");
    expect(variaveisDoModelo("TIPO_ANTIGO")).toEqual(["empresa_nome", "empresa_telefone", "empresa_email", "empresa_site"]);
  });

  it("avisa a variável de outro modelo, e a prévia mostra o branco que o e-mail teria", () => {
    expect(variaveisSemValor("CONVITE_USUARIO", "Olá {{usuario_nome}}, valor {{ valor }} e {{valor}}")).toEqual(["valor"]);
    expect(substituirVariaveis("[{{valor}}]", amostraDoModelo("CONVITE_USUARIO"))).toBe("[]");
  });

  it("nenhum texto de fábrica usa variável que o modelo não recebe, e a prévia preenche todas", () => {
    for (const t of TEMPLATES_PADRAO) {
      expect([t.tipo, variaveisSemValor(t.tipo, `${t.assunto} ${t.corpo}`)]).toEqual([t.tipo, []]);
      const vazias = variaveisDoModelo(t.tipo).filter((v) => v !== "anexos_comentario" && !amostraDoModelo(t.tipo)[v]);
      expect([t.tipo, vazias]).toEqual([t.tipo, []]);
    }
  });

  it("OS concluída: qual modelo sai no envio automático, sem ligar nem trocar nada sozinho", () => {
    const salvo = (tipo: string, extra = {}) => { const f = TEMPLATES_PADRAO.find((t) => t.tipo === tipo)!; return { tipo, assunto: f.assunto, corpo: f.corpo, ativo: true, ...extra }; };
    const C = "OS_CONCLUIDA", R = "RELATORIO_SERVICO";
    expect(modeloDoAutomatico([])).toBe(R);
    expect(modeloDoAutomatico([salvo(R), salvo(C)])).toBe(C);
    expect(modeloDoAutomatico([salvo(C, { corpo: "<p>Pronto.</p>" })])).toBe(C);
    expect(modeloDoAutomatico([salvo(R), salvo(C, { ativo: false })])).toBe(R);
    expect(modeloDoAutomatico([salvo(R, { ativo: false }), salvo(C)])).toBe(R);
    expect(modeloDoAutomatico([salvo(R, { assunto: "Meu relatório" }), salvo(C, { corpo: CORPO_ANTIGO_OS_CONCLUIDA })])).toBe(R);
    expect(modeloDoAutomatico([salvo(R, { assunto: "Meu relatório" }), salvo(C, { assunto: "Terminamos" })])).toBe(C);
    // a cópia antiga nunca editada leva a mensagem da empresa; a editada fica como está
    expect(modeloAtual(salvo(C, { corpo: CORPO_ANTIGO_OS_CONCLUIDA })).corpo).toBe("{{mensagem_relatorio}}");
    expect(modeloAtual(salvo(C, { corpo: CORPO_ANTIGO_OS_CONCLUIDA_REVISADO })).corpo).toBe("{{mensagem_relatorio}}");
    expect(modeloAtual(salvo(C, { corpo: "<p>Meu texto</p>" })).corpo).toBe("<p>Meu texto</p>");
  });
});
