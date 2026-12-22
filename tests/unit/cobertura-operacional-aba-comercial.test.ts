/**
 * COBERTURA DO OPERACIONAL — VO-16: textos que mandavam para abas da OS que não existem mais ("Comercial" e
 * "Materiais & Compras"). A ficha tem Produtos, Serviços e Movimentações. Cada atalho já abria a aba certa; só o texto
 * citava a aba antiga.
 *  - Material separado sem consumo ou sobra a devolver: o que falta aponta Movimentações.
 *  - Cobrança, "Nada a faturar" e "Nada a cobrar": o atalho abre Serviços, e o texto diz Serviços.
 *  - Aviso de produto fora da separação: o atalho abre Produtos, e o botão diz Produtos; a mensagem manda lançar
 *    como material de um serviço, na aba Serviços.
 *  - Histórico "itens marcados ao concluir": desmarca-se em Serviços.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { destinoDoLink } from "@/lib/os/abas";
import { avisoProdutosFora } from "@/lib/estoque/separacao";
import { detalheItensAoConcluir } from "@/lib/execucao/itens-ao-concluir";

const ler = (f: string) => readFileSync(f, "utf8");
/** O texto que aparece na tela: sem as linhas de comentário */
const semComentarios = (s: string) => s.split("\n").filter((l) => !/^\s*(\*|\/\/|\/\*)/.test(l)).join("\n");

describe("VO-16 — nenhum texto de tela cita a aba Comercial", () => {
  it("os arquivos corrigidos não citam mais a aba Comercial em texto de tela", () => {
    for (const f of ["components/os/os-financeiro.tsx", "components/estoque/produtos-fora-separacao.tsx", "lib/estoque/separacao.ts", "lib/execucao/itens-ao-concluir.ts"]) {
      expect(semComentarios(ler(f)), f).not.toMatch(/aba Comercial/);
    }
  });

  it("Cobrança: o atalho 'comercial' abre Serviços, e o texto diz Serviços", () => {
    expect(destinoDoLink("comercial").aba).toBe("servicos");
    const fin = ler("components/os/os-financeiro.tsx");
    expect(fin).toContain("Marcar os itens executados (aba Serviços)");
    expect(fin).toContain("Ver os itens (aba Serviços)");
    expect(fin).toContain("Marque os itens executados na aba Serviços.");
  });

  it("produto fora da separação: o atalho abre Produtos, e o botão diz Produtos", () => {
    expect(ler("components/os/os-detalhe.tsx")).toContain('onIrComercial={() => trocarAba("produtos")}');
    expect(ler("components/estoque/separacao-os.tsx")).toContain("?aba=produtos");
    const aviso = ler("components/estoque/produtos-fora-separacao.tsx");
    expect(aviso).toContain(">Abrir a aba Produtos</button>");
    expect(aviso).toContain(">Abrir a aba Produtos da OS</Link>");
    expect(avisoProdutosFora(1)).toMatch(/material de um serviço na aba Serviços da OS\.$/);
  });

  it("o que falta de material (consumo e devolução) aponta a aba Movimentações, para onde o link antigo 'materiais' leva", () => {
    expect(destinoDoLink("materiais").aba).toBe("movimentacoes");
    for (const f of ["lib/estoque/separacao.ts", "components/forms/configuracoes-client.tsx"]) {
      expect(semComentarios(ler(f)), f).not.toMatch(/Materiais (&|&amp;) Compras/);
    }
    expect(ler("lib/estoque/separacao.ts")).toContain("— aba Movimentações`");
  });

  it("histórico dos itens marcados ao concluir: desmarca-se em Serviços", () => {
    expect(detalheItensAoConcluir(2)).toBe("2 itens marcados como executados ao concluir a última atividade (pode ser desmarcado na aba Serviços).");
  });
});
