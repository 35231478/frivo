/** A ficha da OS mostra o que o orçamento combinou (contato, prazo, observações internas), sem copiar para a OS */
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { permissoesTotais, permissoesVazias } from "@/lib/permissoes";
import { origemVisivel } from "@/lib/os/valores-visiveis";

vi.mock("next/navigation", () => ({ useRouter: () => ({}), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
import { LinhasDoOrcamento } from "@/components/os/ficha/dados-ficha";

const origem = {
  id: "o1", codigo: "ORC-9", prazoExecucao: "45 dias após a aprovação", observacao: "Obra só depois das 18h.", vendedorId: "u9",
  contatoCliente: { nome: "Lúcio Amaral", cargo: "Síndico", telefone: "(62) 99999-0001" },
};
const html = (orcamentoOrigem: unknown) => renderToStaticMarkup(createElement(LinhasDoOrcamento, { os: { orcamentoOrigem } }));

describe("OS que nasceu do orçamento", () => {
  it("mostra o contato com o telefone, o prazo escrito e as observações internas", () => {
    const t = html(origem);
    for (const x of ["Lúcio Amaral (Síndico)", "tel:62999990001", "45 dias após a aprovação", "Obra só depois das 18h."]) expect(t).toContain(x);
  });

  it("sem orçamento de origem, ou com os campos vazios, não mostra linha nenhuma", () => {
    expect(html(null)).toBe("");
    expect(html({ id: "o1", codigo: "ORC-9", prazoExecucao: " ", observacao: null, contatoCliente: null })).toBe("");
  });

  it("as observações internas só para quem abre aquele orçamento", () => {
    const quem = (permissoes: any, id = "u1") => ({ id, permissoes, role: "OPERADOR" }) as any;
    const so = permissoesTotais() as any; so.orcamentos = { ...so.orcamentos, verSoProprios: true };
    expect(origemVisivel(origem, quem(permissoesTotais())).observacao).toBe("Obra só depois das 18h.");
    expect(origemVisivel(origem, quem(permissoesVazias())).observacao).toBeNull();
    expect(origemVisivel(origem, quem(so)).observacao).toBeNull();
    expect(origemVisivel(origem, quem(so, "u9")).observacao).toBe("Obra só depois das 18h.");
    expect(origemVisivel(origem, quem(permissoesTotais()))).not.toHaveProperty("vendedorId");
  });
});
