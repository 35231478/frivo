import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sinaisDoCliente } from "@/lib/clientes/cabecalho";
import { ROTULO_FILTRO } from "@/lib/whatsapp/atendimento";
import { ROTULO_EVENTO, ROTULO_LINK } from "@/lib/documentacao/pacote";
import { bloqueioInativarEndereco } from "@/lib/cadastros/regras-arquivar";

/**
 * Varredura 16/12 (Início e Equipes): textos, termos e emoji.
 *  - IN-13: a aba Comunicação não promete "WhatsApp em breve"; a dica dá o nome certo da aba dos contatos (Geral na ficha).
 *  - IN-15: o selo de satisfação da ficha usa o ícone Star (como a lista), sem o caractere no texto.
 *  - IN-16: a aba Locais diz "local" (docs/vocabulario.md); "Endereço" fica só para a rua e o que se copia.
 *  - IN-18: Atendimento diz "atendente" ("Sem atendente"), não "dono".
 *  - EQ-12: um termo só para tirar o link do ar: "Desativar o link".
 *  - EQ-13: "Excluir" no lugar de "Tirar" (vocabulário da casa: Pesquisar, Excluir); "Desmarcar todas" nas habilidades.
 */
const fonte = (caminho: string) => readFileSync(join(process.cwd(), caminho), "utf8");
/** O arquivo sem comentários (o termo vale para o texto da tela) */
const semComentarios = (caminho: string) => fonte(caminho).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("Início: clientes, atendimento e painel", () => {
  it("IN-15: o selo de satisfação leva o ícone, não o ★", () => {
    const [s] = sinaisDoCliente({ clienteId: "c1", ativo: true, valorEmAtraso: 0, totalProximos30Dias: 0, contratosAtivos: 0, satisfacao: { media: 4.65, avaliacoes: 12 } });
    expect(s).toMatchObject({ id: "satisfacao", rotulo: "4,7 (12)", icone: "estrela" });
    expect(fonte("lib/clientes/cabecalho.ts")).not.toContain("★");
  });

  it("IN-13: sem \"em breve\" e com a aba certa na consulta (Geral) e na edição (Contatos)", () => {
    expect(fonte("components/forms/comunicacao-preferencias.tsx")).not.toMatch(/em breve/i);
    expect(fonte("components/forms/cliente-form.tsx")).toContain('Os contatos ficam em ${consulta ? "Geral" : "Contatos"}.');
  });

  it("IN-16: a aba Locais fala em local", () => {
    for (const arq of ["components/forms/unidades-manager.tsx", "components/forms/unidades-local.tsx"]) {
      const src = semComentarios(arq);
      expect(src, arq).toContain("Novo local");
      expect(src, arq).toContain('"Nome do local"');
      expect(src, arq).not.toMatch(/Novo endereço|Editar endereço|Nome do endereço|local de atendimento/);
    }
    const gestor = semComentarios("components/forms/unidades-manager.tsx");
    expect(gestor).not.toContain('entidade="endereço"');
    expect(gestor).not.toMatch(/nesta unidade|Uma unidade pode/);
    expect(bloqueioInativarEndereco({ principal: true, equipamentosAtivos: 0 })).toBe("O local principal não pode ser inativado: marque outro local como principal antes.");
  });

  it("IN-18: \"atendente\", não \"dono\", no que a pessoa lê", () => {
    expect(ROTULO_FILTRO.semDono).toBe("Sem atendente");
    const tela = semComentarios("components/atendimento/atendimento-tela.tsx");
    expect(tela).not.toMatch(/[">\s][Ss]em dono/);
    // a (i) da página também: era "Cada uma tem um dono por vez" e "Quem responde uma conversa sem dono vira o dono dela"
    const ajuda = /const AJUDA = ([\s\S]+?);\n/.exec(readFileSync("app/(dashboard)/atendimento/page.tsx", "utf8"))?.[1] ?? "";
    expect(ajuda).toMatch(/um atendente por vez/);
    expect(ajuda).not.toMatch(/\bdono\b/);
  });
});

describe("Equipes: admissões, documentação e desempenho", () => {
  it("EQ-12: \"Desativar o link\" em admissão, documentação e no selo", () => {
    expect(ROTULO_LINK.REVOGADO).toBe("Link desativado");
    expect(ROTULO_EVENTO.REVOGADO).toBe("Link desativado");
    for (const arq of ["components/admissao/acoes-admissao.tsx", "components/documentacao/acoes-envio.tsx"]) {
      const src = fonte(arq);
      expect(src, arq).toContain('titulo: "Desativar o link?"');
      expect(src, arq).not.toMatch(/Invalidar o link|Revogar o link|Link invalidado|Link revogado/);
    }
  });

  it("EQ-13: Excluir no lugar de Tirar", () => {
    expect(fonte("components/equipes/montador-equipes.tsx")).toContain(">Excluir da equipe</ItemMenu>");
    expect(fonte("components/desempenho/configuracao-client.tsx")).toContain('titulo: "Excluir do ranking"');
    expect(fonte("components/forms/colaborador-form.tsx")).toContain("Desmarcar todas");
  });
});
