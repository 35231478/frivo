/**
 * Cobertura do operacional, VO-08: o filtro Cliente mostra o nome fantasia, mas as opções vinham na ordem da razão
 * social ("Academia Movimento", "Edifício Atrium Office", "Casa & Estilo Móveis"). Agora saem na ordem do nome exibido.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { opcoesDeClientes } from "@/lib/clientes/opcoes";

// Na ordem do banco (por razão social), como as páginas leem
const DO_BANCO = [
  { id: "c1", nome: "Academia Movimento Ltda", nomeFantasia: "Academia Movimento" },
  { id: "c2", nome: "Atrium Administração de Imóveis", nomeFantasia: "Edifício Atrium Office" },
  { id: "c3", nome: "Casa e Estilo Comércio de Móveis", nomeFantasia: "Casa & Estilo Móveis" },
  { id: "c4", nome: "clínica Vitta", nomeFantasia: null },
  { id: "c5", nome: "Zeta Serviços", nomeFantasia: "" },
  { id: "c6", nome: "Bosque dos Ipês Condomínio", nomeFantasia: "Cond. Bosque dos Ipês" },
];

describe("VO-08: opções de cliente na ordem do nome exibido", () => {
  it("ordena pelo fantasia (sem ele, a razão social), sem diferenciar maiúsculas e acentos", () => {
    expect(opcoesDeClientes(DO_BANCO).map((o) => o.label)).toEqual([
      "Academia Movimento", "Casa & Estilo Móveis", "clínica Vitta", "Cond. Bosque dos Ipês", "Edifício Atrium Office", "Zeta Serviços",
    ]);
  });

  it("mantém o id de cada cliente e desempata nomes iguais pelo id", () => {
    const r = opcoesDeClientes([{ id: "b", nome: "X", nomeFantasia: "Igual" }, { id: "a", nome: "Y", nomeFantasia: "Igual" }]);
    expect(r).toEqual([{ value: "a", label: "Igual" }, { value: "b", label: "Igual" }]);
  });

  it("não altera a lista recebida", () => {
    const copia = DO_BANCO.map((c) => ({ ...c }));
    opcoesDeClientes(DO_BANCO);
    expect(DO_BANCO).toEqual(copia);
  });

  it.each([
    "app/(dashboard)/calendario/page.tsx",
    "app/(dashboard)/equipamentos/page.tsx",
    "lib/atividades/lista-server.ts",
  ])("%s monta o filtro Cliente com opcoesDeClientes", (arquivo) => {
    const fonte = readFileSync(arquivo, "utf8");
    expect(fonte).toContain("opcoesDeClientes(clientes)");
    expect(fonte).not.toMatch(/clientes\.map\(\(c\) => \(\{ value: c\.id, label: c\.nomeFantasia/);
  });

  // Velocidade (23/12): nestas, a página leva só o cliente escolhido e a lista vem ao abrir o painel, na mesma ordem
  it.each([
    "app/(dashboard)/contratos/page.tsx",
    "app/(dashboard)/orcamentos/page.tsx",
    "lib/os/lista-server.ts",
  ])("%s leva só o cliente escolhido; a lista inteira vem de /api/clientes/opcoes", (arquivo) => {
    const fonte = readFileSync(arquivo, "utf8");
    expect(fonte).toContain("opcoesDosClientesEscolhidos(empresaId, sp.clienteId)");
    expect(fonte).not.toMatch(/prisma\.cliente\.findMany\(\{\s*where: \{ empresaId, ativo: true/);
    expect(readFileSync("lib/clientes/opcoes-server.ts", "utf8").match(/return opcoesDeClientes\(/g)).toHaveLength(2);
  });
});
