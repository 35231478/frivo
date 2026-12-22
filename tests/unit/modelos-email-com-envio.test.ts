/**
 * Configurações › Modelos de e-mail: o modelo que está na tela tem de sair por alguma rotina. Editar o texto de um
 * modelo que ninguém envia é configuração sem efeito.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { TEMPLATES_PADRAO, TEMPLATES_PARA_CARREGAR, substituirVariaveis } from "@/lib/email-templates";
import { amostraDoModelo, variaveisDoModelo, variaveisSemValor } from "@/lib/email-variaveis";

const RAIZ = path.resolve(__dirname, "../..");
/** Proposta em docs/varredura/efeito-configuracoes.md: tirar da tela (quem avisa a conclusão é o RELATORIO_SERVICO) */
const SEM_ENVIO_A_DECIDIR = ["OS_CONCLUIDA"];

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
    expect(semEnvio).toEqual(SEM_ENVIO_A_DECIDIR);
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
});
