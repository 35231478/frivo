/**
 * Frente F, item 6: os atalhos "Orçar" e "Vender" na linha da lista de clientes (lib/clientes/cabecalho,
 * atalhosDaLinha), e a linha (components/clientes/cliente-acoes) ligada a eles.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { atalhosDaLinha } from "@/lib/clientes/cabecalho";

const todos = () => true;
const nenhum = () => false;

describe("atalhos da linha do cliente", () => {
  it("cliente ativo com tudo: Orçar e Vender, já com o cliente", () => {
    expect(atalhosDaLinha("c 1", true, todos, todos)).toEqual([
      { id: "orcar", rotulo: "Orçar", titulo: "Novo orçamento para este cliente", href: "/orcamentos/novo?clienteId=c%201" },
      { id: "vender", rotulo: "Vender", titulo: "Nova venda para este cliente", href: "/orcamentos/novo?clienteId=c%201&venda=avulsa" },
    ]);
  });

  it("cliente inativo: nenhum atalho", () => {
    expect(atalhosDaLinha("c1", false, todos, todos)).toEqual([]);
  });

  // 23/12, como no Conta Azul: Vender abre a venda nova, que é de Orçamentos; quem só fatura fica com a fatura avulsa
  it("por função: Orçar e Vender pedem Orçamentos › Criar; só com Financeiro › Faturas, Vender abre a fatura avulsa", () => {
    const so = (m: string, a: string) => (mod: string, acao: string) => mod === m && acao === a;
    expect(atalhosDaLinha("c1", true, so("orcamentos", "criar"), todos).map((a) => a.id)).toEqual(["orcar", "vender"]);
    expect(atalhosDaLinha("c1", true, so("financeiro", "medicoes"), todos).map((a) => [a.id, a.href])).toEqual([["vender", "/financeiro/faturas/nova?clienteId=c1"]]);
    expect(atalhosDaLinha("c1", true, so("orcamentos", "visualizar"), todos)).toEqual([]);
    expect(atalhosDaLinha("c1", true, nenhum, todos)).toEqual([]);
  });

  it("módulo desligado na empresa: o atalho some mesmo com a permissão", () => {
    expect(atalhosDaLinha("c1", true, todos, (m) => m !== "orcamentos").map((a) => a.id)).toEqual(["vender"]);
    expect(atalhosDaLinha("c1", true, todos, (m) => m !== "financeiro").map((a) => a.id)).toEqual(["orcar", "vender"]);
    expect(atalhosDaLinha("c1", true, todos, nenhum)).toEqual([]);
  });

  // Tela única (22/12, decisão do Edione): na linha fica só Editar; Orçar e Vender vão para Mais ações do cadastro aberto
  it("Orçar e Vender ficam em Mais ações do cadastro aberto e, desde 23/12 (como no Conta Azul), em Ações da linha", () => {
    const mais = readFileSync("components/clientes/mais-acoes-cliente.tsx", "utf8");
    expect(mais).toContain("atalhosDaLinha(id, ativo, pode, tem)");
    expect(mais).toContain('"data-atalho-cliente": a.id');
    const linha = readFileSync("components/clientes/cliente-acoes.tsx", "utf8");
    expect(linha).toContain("atalhosDaLinha(id, ativo, pode, tem)");
    expect(linha).toContain("<MenuAcoes");
    expect(readFileSync("app/(dashboard)/clientes/page.tsx", "utf8")).toContain('id: "acoes", titulo: "Ações", fixa: true, semTitulo: true, largura: 96,');
  });
});
