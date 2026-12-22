/**
 * Auditoria 05/12, PR 2 (estoque, compras e equipes) — regras e estrutura (dados fictícios):
 *  - E4: a sugestão da busca de Colaboradores e de Equipes só leva o link da ficha para quem tem Equipes › gerenciar
 *    (a ficha exige isso); sem ela vai sem link e a tela a usa como filtro. As outras listas não mudam;
 *  - E4: a rota passa quem pergunta (permissões e papel) para `sugerir`;
 *  - E8: a rota de manutenções do veículo tem PUT com o mesmo schema e a mesma permissão do POST.
 * A tela de cada item está em pontas-soltas-pr2-estoque-ui; o PUT num banco de verdade, em -pg.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import { enderecoDaGaveta } from "@/lib/equipes/endereco";

const banco = vi.hoisted(() => ({
  tecnico: { findMany: vi.fn() },
  equipe: { findMany: vi.fn() },
  cliente: { findMany: vi.fn() },
  $queryRaw: vi.fn(async () => []),
}));
vi.mock("@/lib/prisma", () => ({ prisma: banco }));

const RAIZ = path.resolve(__dirname, "../..");
const fonte = (arq: string) => readFileSync(path.join(RAIZ, arq), "utf8");

beforeEach(() => {
  banco.tecnico.findMany.mockResolvedValue([{ id: "t1", nome: "Carlos Dias", cargo: { nome: "Técnico" } }]);
  banco.equipe.findMany.mockResolvedValue([{ id: "eq1", nome: "Equipe Carlos", status: "ATIVA" }]);
  banco.cliente.findMany.mockResolvedValue([{ id: "c1", nome: "Carlos Hospital", nomeFantasia: null, cpfCnpj: null }]);
});

describe("E4 — sugestão da busca sem Equipes › gerenciar vira filtro", () => {
  it("só visualiza: colaborador e equipe vêm sem link (a tela aplica o nome como filtro)", async () => {
    const { sugerir } = await import("@/lib/listas/sugestoes");
    const quem = { permissoes: montarPermissoes({ equipes: ["visualizar"] }), role: "OPERADOR" };
    expect(await sugerir("colaboradores", "e1", "carlos", quem)).toEqual([{ id: "t1", rotulo: "Carlos Dias", detalhe: "Técnico", href: null }]);
    expect(await sugerir("equipes", "e1", "carlos", quem)).toEqual([{ id: "eq1", rotulo: "Equipe Carlos", detalhe: null, href: null }]);
  });

  it("com gerenciar (ou administrador), a equipe abre no montador (EQ-07) e o colaborador na ficha", async () => {
    const { sugerir } = await import("@/lib/listas/sugestoes");
    const gerente = { permissoes: montarPermissoes({ equipes: ["visualizar", "gerenciar"] }), role: "OPERADOR" };
    expect((await sugerir("colaboradores", "e1", "carlos", gerente))[0].href).toBe("/colaboradores/t1/editar");
    expect((await sugerir("equipes", "e1", "carlos", gerente))[0].href).toBe(enderecoDaGaveta({ q: "Equipe Carlos" }));
    const admin = { permissoes: null, role: "ADMIN" };
    expect((await sugerir("equipes", "e1", "carlos", admin))[0].href).toBe(enderecoDaGaveta({ q: "Equipe Carlos" }));
  });

  it("as outras listas não mudam: o link só depende de ver a lista", async () => {
    const { sugerir, SUGESTOES } = await import("@/lib/listas/sugestoes");
    const quem = { permissoes: montarPermissoes({ clientes: ["visualizar"] }), role: "OPERADOR" };
    expect((await sugerir("clientes", "e1", "carlos", quem))[0].href).toBe("/clientes/c1");
    // Só as duas listas cuja ficha pede mais que ver a lista têm a porta extra
    expect(Object.entries(SUGESTOES).filter(([, d]) => d.abrir).map(([k, d]) => [k, d.abrir])).toEqual([
      ["colaboradores", { modulo: "equipes", acao: "gerenciar" }],
      ["equipes", { modulo: "equipes", acao: "gerenciar" }],
    ]);
  });

  it("menos de 2 letras: nada (nem consulta)", async () => {
    const { sugerir } = await import("@/lib/listas/sugestoes");
    banco.tecnico.findMany.mockClear();
    expect(await sugerir("colaboradores", "e1", "c", { permissoes: permissoesTotais(), role: "OPERADOR" })).toEqual([]);
    expect(banco.tecnico.findMany).not.toHaveBeenCalled();
  });

  it("a rota passa as permissões e o papel da sessão para sugerir", () => {
    const rota = fonte("app/api/listas/sugestoes/route.ts");
    // D1 (auditoria 05/12): o id também vai, para o escopo "Ver só os próprios" de OS e orçamentos
    expect(rota).toMatch(/const quem = \{ permissoes: u\.permissoes as Permissoes, role: u\.role, id: u\.id \}/);
    expect(rota).toContain('?? "", quem)');
  });
});

describe("E8 — PUT da manutenção: o mesmo schema e a mesma permissão do registro", () => {
  it("PUT existe, exige veiculos.gerenciar, usa veiculoManutencaoSchema e filtra pela empresa da sessão", async () => {
    const mod = await import("@/app/api/veiculos/[id]/manutencoes/route");
    expect(typeof mod.PUT).toBe("function");
    const rota = fonte("app/api/veiculos/[id]/manutencoes/route.ts");
    const put = rota.slice(rota.indexOf("export async function PUT"));
    expect(put).toContain('exigirPermissao("veiculos", "gerenciar")');
    expect(put).toContain("veiculoManutencaoSchema.safeParse");
    expect(put).toMatch(/veiculo: \{ empresaId \}/);
  });
});
