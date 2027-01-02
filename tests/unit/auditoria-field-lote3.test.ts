import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

/** Auditoria de padrão Field, lote 3: o que mudou contra os prints do Field (comparação em docs/os-field/auditoria/lote3.md). */
const ler = (a: string) => readFileSync(a, "utf8");

describe("auditoria Field, lote 3", () => {
  it("cliente aberto: \"Contatos (N)\" e o Novo contato na mesma linha; sem contatos, só o aviso (sem o botão alto embaixo)", () => {
    const ficha = ler("components/forms/cliente-form.tsx");
    expect(ficha).toMatch(/titulo=\{<h2[^>]*data-titulo-contatos>Contatos \(\{contatosAtivos\.length\}\)<\/h2>\}/);
    const g = ler("components/forms/contatos-manager.tsx");
    expect(g).toContain("data-topo-contatos");
    expect(g).toContain("data-novo-contato");
    // o botão largo de baixo fica só para quem não passa o título (o formulário de cadastro)
    expect(g).toContain("{podeEditar && !editando && !titulo && (");
  });

  it("cliente aberto: subtítulo e sinais na mesma linha do topo", () => {
    const c = ler("components/clientes/cabecalho-cliente.tsx");
    const linha = c.slice(c.indexOf("data-linha-subtitulo-cliente"));
    expect(linha.indexOf("data-subtitulo-cliente")).toBeGreaterThan(-1);
    expect(linha.indexOf("data-sinais-cliente")).toBeGreaterThan(linha.indexOf("data-subtitulo-cliente"));
  });

  it("lista de orçamentos: o aviãozinho e o botão Ações na linha e no cartão, como no Conta Azul; Cancelar fica no orçamento aberto", () => {
    const p = ler("app/(dashboard)/orcamentos/page.tsx");
    expect(p).not.toContain("<AcoesLinhaOrcamento");
    expect(p).not.toContain("<InativarRegistro");
    expect(p).toContain("<AcoesDaNegociacao linha={linhaDaAcao(o)} retornos={vendoRetornos} />");
    expect(p).toContain("<AcoesDaNegociacao linha={linhaDaAcao(o)} cartao retornos={vendoRetornos} />");
    expect(p).toContain('{ id: "acoes", titulo: "Ações", fixa: true');
    const painel = ler("components/orcamento/painel-orcamento.tsx");
    expect(painel).toContain("Gerar PDF ou imprimir");
    expect(painel).toContain("Cancelar orçamento");
    expect(painel).toContain("Compartilhar orçamento");
  });

  it("OS aberta: \"Atividades (n/20)\" sem a linha que só repete a contagem", () => {
    const a = ler("components/os/ficha/atendimento.tsx");
    expect(a).toContain("{(resumo.concluidas > 0 || resumo.total !== atividades.length) && (");
  });
});
