/**
 * Clonar é o nome único da ação de criar um registro com os dados de outro (docs/glossario.md, decisão de 24/12/2026).
 * O ratchet só lê frase com duas palavras; aqui entram também os rótulos de uma palavra só (botão, title e aria-label).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { arquivosDaLinguagem } from "./despoluicao-ratchet.test";

const PROIBIDO = /(?:>|["'`])\s*(?:Duplicar|Criar cópia)\b|^\s*(?:Duplicar|Criar cópia)\s*$|\buse Duplicar\b/;

describe("Clonar em todo o sistema", () => {
  it("nenhum botão, menu ou dica diz Duplicar nem Criar cópia", () => {
    const achados = arquivosDaLinguagem().flatMap((f) => readFileSync(path.join(process.cwd(), f), "utf8").split("\n")
      .map((l, i) => ({ l, onde: `${f}:${i + 1}` })).filter(({ l }) => PROIBIDO.test(l) && !/^\s*(\/\/|\*|\/\*)/.test(l)).map(({ onde }) => onde));
    expect(achados).toEqual([]);
  });
  it.each([
    ["components/cadastros/telas/perfis-acesso.tsx", "Clonar\n          </ItemMenu>"], ["components/config/telas/formularios.tsx", ">Clonar</ItemMenu>"],
    ["components/config/formularios/construtor.tsx", "Clonar a pergunta"], ["components/config/checklist-templates-client.tsx", "Clonar ${t.nome}"],
    ["components/contratos/outras-acoes-contrato.tsx", ">Clonar</ItemMenu>"], ["components/os/ficha/cabecalho-ficha.tsx", ">Clonar OS<"],
    ["components/pmoc/pmoc-editor.tsx", ">Clonar</ItemMenu>"], ["lib/os/trocar-cliente-server.ts", "cancele esta OS e use Clonar OS."],
  ])("%s", (arquivo, texto) => expect(readFileSync(path.join(process.cwd(), arquivo), "utf8")).toContain(texto));
  it("o glossário registra o nome e barra os outros", () => {
    const g = readFileSync(path.join(process.cwd(), "docs/glossario.md"), "utf8");
    expect(g).toMatch(/\| Clonar \| Criar um registro novo/);
    expect(g).toContain("| Duplicar | Clonar | |");
  });
});
