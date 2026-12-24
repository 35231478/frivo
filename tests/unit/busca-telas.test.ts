/**
 * Busca do topo, as telas (lib/busca/telas; prova de 22/12): "conciliação" no Pesquisar não achava nada. Cada tela da
 * lista existe no painel, tem a permissão da rota ou a do menu, e a busca ignora acento e maiúscula.
 */
import { describe, expect, it } from "vitest";
import { TELAS_BUSCA, telasDaBusca } from "@/lib/busca/telas";
import { PAGINAS_DO_PAINEL } from "@/lib/navegacao/paginas-painel";
import { montarPermissoes, MODULOS } from "@/lib/permissoes";

const ADMIN = { permissoes: {}, role: "ADMIN" };
const hrefs = (q: string, quem: { permissoes: any; role?: string } = ADMIN) => telasDaBusca(q, quem, null).map((t) => t.href);

describe("busca das telas", () => {
  it("cada tela da lista tem página e um módulo de permissão que existe", () => {
    for (const t of TELAS_BUSCA) {
      expect(PAGINAS_DO_PAINEL, t.href).toContain(t.href);
      if (t.modulo) expect(MODULOS.some((m) => m.id === t.modulo), t.rotulo).toBe(true);
    }
  });

  it("acha pela tela e pelo que se faz nela, sem acento e sem maiúscula", () => {
    expect(hrefs("conciliação")[0]).toBe("/financeiro/contas-financeiras");
    expect(hrefs("conciliacao")).toEqual(hrefs("CONCILIAÇÃO"));
    expect(hrefs("contas a receber")[0]).toBe("/financeiro/contas-receber");
    expect(hrefs("dre")).toContain("/financeiro/relatorios/dre");
    expect(hrefs("NFS-e")).toContain("/financeiro/notas-fiscais");
    // Os cartões de Configurações, pelos termos de lá
    expect(hrefs("régua de cobrança")).toContain("/configuracoes?aba=comercial&secao=regua-cobranca");
    expect(hrefs("multa")).toContain("/configuracoes?aba=comercial&secao=cobrancas");
    expect(hrefs("xyzw")).toEqual([]);
  });

  it("só o que a pessoa pode abrir: sem o financeiro, nenhuma tela dele; com Visualizar, sem Contas a receber", () => {
    const soClientes = { permissoes: montarPermissoes({ clientes: ["visualizar"] }), role: "OPERADOR" };
    expect(hrefs("contas", soClientes).some((h) => h.startsWith("/financeiro"))).toBe(false);
    const finVer = { permissoes: montarPermissoes({ financeiro: ["visualizar"] }), role: "OPERADOR" };
    expect(hrefs("contas a pagar", finVer)).toContain("/financeiro/contas-pagar");
    expect(hrefs("contas a receber", finVer)).not.toContain("/financeiro/contas-receber");
  });

  it("Notas de compras: um nome só; quem não vê o Estoque a abre pelo Financeiro", () => {
    const notas = (permissoes: any, desligados: any = null) => telasDaBusca("notas de compras", { permissoes: montarPermissoes(permissoes), role: "OPERADOR" }, desligados).map((t) => [t.rotulo, t.href]);
    expect(notas({ estoque: ["visualizar"], financeiro: ["visualizar"] })).toEqual([["Notas de compras", "/estoque/notas"]]);
    expect(notas({ financeiro: ["visualizar"] })).toEqual([["Notas de compras", "/financeiro/notas-recebidas"]]);
    expect(notas({ clientes: ["visualizar"] })).toEqual([]);
    expect(hrefs("notas recebidas")).toEqual(["/estoque/notas"]);
  });
});
