/**
 * Decisões D18 a D20 (auditoria 05/12, estoque e equipes), as regras puras:
 *  - D18 (E7): a fila do RH tira admitidas e canceladas por padrão; "Mostrar admitidas e canceladas" ou escolher a
 *    situação traz de volta (`filtroDaFila`);
 *  - D19 (E12): `/equipes` redireciona para a gaveta de Colaboradores levando a busca (`enderecoDaGaveta`), a gaveta lê
 *    o que veio (`inicioDaGaveta`); nenhum link interno leva mais à lista `/equipes`;
 *  - D20 (E15): "Concluir sem NF" só para pedido em aberto e sem NF, com motivo obrigatório, e o rótulo no histórico.
 */
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`REDIRECT ${url}`); } }));

const RAIZ = path.resolve(__dirname, "../..");
const fonte = (rel: string) => readFileSync(path.join(RAIZ, rel), "utf8");

describe("D18 — admissões concluídas fora da fila do RH", () => {
  it("sem escolha, admitidas e canceladas ficam fora; o filtro e a situação escolhida as trazem", async () => {
    const { filtroDaFila, ENCERRADAS } = await import("@/lib/admissao/admissao");
    expect([...ENCERRADAS]).toEqual(["ADMITIDO", "CANCELADA"]);
    expect(filtroDaFila(undefined, false)).toEqual({ situacao: null, semEncerradas: true });
    expect(filtroDaFila("", false)).toEqual({ situacao: null, semEncerradas: true });
    expect(filtroDaFila(undefined, true)).toEqual({ situacao: null, semEncerradas: false });
    // Escolher a situação mostra exatamente ela, inclusive as encerradas
    expect(filtroDaFila("ADMITIDO", false)).toEqual({ situacao: "ADMITIDO", semEncerradas: false });
    expect(filtroDaFila("CANCELADA", false)).toEqual({ situacao: "CANCELADA", semEncerradas: false });
    expect(filtroDaFila("ASSINADO", false)).toEqual({ situacao: "ASSINADO", semEncerradas: false });
    // Valor desconhecido no endereço: como sem escolha
    expect(filtroDaFila("QUALQUER", false)).toEqual({ situacao: null, semEncerradas: true });
  });

  it("a página usa o mesmo filtro para contar e listar, e mostra o filtro de concluídas", () => {
    const src = fonte("app/(dashboard)/admissoes/page.tsx");
    expect(src).toContain("filtroDaFila(sp.situacao, concluidas)");
    expect(src).toMatch(/contarAdmissoes\(empresaId, filtro\)/);
    expect(src).toMatch(/admissoesDaEmpresa\(empresaId, \{ \.\.\.filtro,/);
    expect(src).toContain('<FiltroCheckUrl param="concluidas" rotulo="Mostrar admitidas e canceladas" />');
  });
});

describe("D19 — equipes só na gaveta de Colaboradores", () => {
  it("/equipes vai para a gaveta e leva a busca (grupos: equipe; campo e administrativa: pessoa) e as inativas", async () => {
    const { enderecoDaGaveta } = await import("@/lib/equipes/endereco");
    expect(enderecoDaGaveta({})).toBe("/colaboradores?equipes=1");
    expect(enderecoDaGaveta({ q: "  Alfa  " })).toBe("/colaboradores?equipes=1&buscaEquipe=Alfa");
    expect(enderecoDaGaveta({ aba: "grupos", q: "Beta", inativas: "1" })).toBe("/colaboradores?equipes=1&buscaEquipe=Beta&inativas=1");
    expect(enderecoDaGaveta({ aba: "campo", q: "Ana", inativas: "1" })).toBe("/colaboradores?equipes=1&buscaPessoa=Ana");
    expect(enderecoDaGaveta({ aba: "administrativa", q: "João Silva" })).toBe("/colaboradores?equipes=1&buscaPessoa=Jo%C3%A3o+Silva");
    // paginação, ordem e o resto não fazem sentido na gaveta
    expect(enderecoDaGaveta({ pagina: "3", por: "25", ordem: "nome", dir: "desc" })).toBe("/colaboradores?equipes=1");
  });

  it("a gaveta lê o que veio no endereço", async () => {
    const { inicioDaGaveta, enderecoDaGaveta } = await import("@/lib/equipes/endereco");
    const ida = new URL(`http://x${enderecoDaGaveta({ q: "Alfa", inativas: "1" })}`).searchParams;
    expect(inicioDaGaveta(ida)).toEqual({ buscaEquipe: "Alfa", buscaPessoa: "", inativas: true });
    expect(inicioDaGaveta(new URLSearchParams("equipes=1"))).toEqual({ buscaEquipe: "", buscaPessoa: "", inativas: false });
    expect(inicioDaGaveta(null)).toEqual({ buscaEquipe: "", buscaPessoa: "", inativas: false });
  });

  it("a página /equipes só redireciona", async () => {
    const { default: Equipes } = await import("@/app/(dashboard)/equipes/page");
    await expect(Equipes({ searchParams: Promise.resolve({ q: "Alfa" }) })).rejects.toThrow("REDIRECT /colaboradores?equipes=1&buscaEquipe=Alfa");
    await expect(Equipes({ searchParams: Promise.resolve({}) })).rejects.toThrow("REDIRECT /colaboradores?equipes=1");
  });

  it("nenhum link interno leva à lista /equipes (fichas continuam); fora do menu", () => {
    for (const f of ["components/equipes/gaveta-equipes.tsx", "components/equipes/montador-equipes.tsx", "components/layout/sidebar.tsx", "lib/listas/sugestoes.ts", "components/forms/equipe-form.tsx"]) {
      expect(fonte(f), f).not.toMatch(/(href=\{?|href: |push\(|replace\()["'`]\/equipes["'`?]/);
    }
    expect(fonte("components/layout/sidebar.tsx")).not.toMatch(/href: "\/equipes",/);
    // A volta da ficha sem origem (`?de=`, #413) é a gaveta; "Nova equipe" é só no montador (EQ-07): /equipes/novo leva à gaveta
    const f = "app/(dashboard)/equipes/[id]/editar/page.tsx";
    expect(fonte(f), f).toContain('rotaInternaSegura((await searchParams)?.de) ?? "/colaboradores?equipes=1"');
    expect(fonte(f), f).toContain("backHref={voltar}");
    expect(fonte("app/(dashboard)/equipes/novo/page.tsx")).toContain('redirect("/colaboradores?equipes=1")');
  });
});

describe("D20 — concluir pedido de compra sem NF", () => {
  it("só em aberto e sem NF", async () => {
    const { impedimentoConcluirSemNf } = await import("@/lib/compras/pedido");
    for (const status of ["SOLICITADO", "COTANDO"]) expect(impedimentoConcluirSemNf({ status, temNf: false }), status).toBeNull();
    expect(impedimentoConcluirSemNf({ status: "COTANDO", temNf: true })).toBe("Este pedido tem NF vinculada. Ele conclui pela NF.");
    expect(impedimentoConcluirSemNf({ status: "PARCIAL", temNf: true })).toMatch(/NF vinculada/);
    expect(impedimentoConcluirSemNf({ status: "CONCLUIDO", temNf: false })).toBe('Pedido em "Concluído": só o pedido em aberto conclui sem NF.');
    expect(impedimentoConcluirSemNf({ status: "CANCELADO", temNf: false })).toBe('Pedido em "Cancelado": só o pedido em aberto conclui sem NF.');
  });

  it("motivo obrigatório (5 a 500 caracteres, sem contar os espaços das pontas)", async () => {
    const { motivoSemNfValido, MSG_MOTIVO_SEM_NF } = await import("@/lib/compras/pedido");
    expect(motivoSemNfValido("")).toBe(false);
    expect(motivoSemNfValido(null)).toBe(false);
    expect(motivoSemNfValido("   abc   ")).toBe(false);
    expect(motivoSemNfValido("Compra no balcão")).toBe(true);
    expect(motivoSemNfValido("x".repeat(500))).toBe(true);
    expect(motivoSemNfValido("x".repeat(501))).toBe(false);
    expect(MSG_MOTIVO_SEM_NF).toBe("Diga o motivo de concluir sem NF (de 5 a 500 caracteres).");
  });

  it("o histórico tem o rótulo do evento; a permissão é a mesma de editar o pedido", async () => {
    const { ROTULO_EVENTO_PEDIDO } = await import("@/lib/compras/pedido");
    expect(ROTULO_EVENTO_PEDIDO.CONCLUIDO_SEM_NF).toBe("Concluído sem NF");
    const rota = fonte("app/api/pedidos-compra/[id]/concluir-sem-nf/route.ts");
    expect(rota).toContain("podeEditarPedido(u, await pedidoNoEscopo(u, pedido))");
    expect(rota).toContain('exigirModuloNaApi(u.empresaId, "compras")');
    expect(rota).toContain("carregarPedido(id, u.empresaId)");
  });
});
