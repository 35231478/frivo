/**
 * Equipes › Perfis de acesso igual aos Grupos de permissões do Field (q04): a lista em página inteira no menu Equipes,
 * colunas Nome, Descrição, Tipo e Situação (o "Em uso" é só do Frivo), filtro por Tipo e Atualizar. A regra de quem
 * lista e edita não muda (lib/cadastros/registro.ts).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { CADASTROS, whereCadastro } from "@/lib/cadastros/registro";
import { TIPOS_PERFIL_LABEL } from "@/lib/permissoes";
import { PAGINAS_DO_PAINEL } from "@/lib/navegacao/paginas-painel";

const ler = (f: string) => readFileSync(path.join(process.cwd(), f), "utf8");
const def = CADASTROS["perfis-acesso"];

describe("Perfis de acesso: a lista do Field", () => {
  it("colunas Nome, Descrição, Tipo, Situação e Em uso, nessa ordem", () => {
    expect(def.colunas.map((c) => c.label)).toEqual(["Nome", "Descrição", "Tipo", "Situação", "Em uso"]);
    expect(def.colunas.find((c) => c.key === "situacao")?.ordenar).toBe("ativo");
  });

  it("filtro Tipo com as opções fixas do perfil; valor fora da lista não filtra", () => {
    const fl = def.filtros?.find((f) => f.param === "tipo");
    expect(fl?.opcoes?.map((o) => o.valor)).toEqual(Object.keys(TIPOS_PERFIL_LABEL));
    expect(whereCadastro(def, "e1", { ativo: "sim", filtros: { tipo: "SUPERVISOR" } })).toMatchObject({ empresaId: "e1", ativo: true, tipo: "SUPERVISOR" });
    expect(whereCadastro(def, "e1", { ativo: "todos", filtros: { tipo: "QUALQUER" } })).not.toHaveProperty("tipo");
  });

  it("a regra de permissão é a de sempre", () => {
    expect(def.permissoes.listar).toEqual([["configuracoes", "visualizar"], ["equipes", "gerenciar"]]);
  });

  it("página própria no menu Equipes, para quem pode listar; a gaveta de Configurações continua", () => {
    expect(PAGINAS_DO_PAINEL).toContain("/perfis-acesso");
    const menu = ler("components/layout/sidebar.tsx");
    expect(menu).toMatch(/href: "\/perfis-acesso".*qualquer: \[\["configuracoes", "visualizar"\], \["equipes", "gerenciar"\]\]/);
    expect(menu.indexOf('href: "/perfis-acesso"')).toBeGreaterThan(menu.indexOf('href: "/colaboradores"'));
    const pagina = ler("app/(dashboard)/perfis-acesso/page.tsx");
    expect(pagina).toContain('CADASTROS["perfis-acesso"].permissoes.listar');
    expect(pagina).toContain('redirect("/sem-permissao")');
    expect(pagina).toContain('<PerfisAcessoTela titulo="Perfis de acesso" />');
    expect(ler("components/config/telas/perfis.tsx")).toContain("<PerfisAcessoTela />");
  });

  it("a tela: Atualizar, Situação Ativo/Inativo e descrição numa linha", () => {
    const tela = ler("components/cadastros/telas/perfis-acesso.tsx");
    expect(tela).toMatch(/\n\s+atualizar\n/);
    expect(tela).toContain('p.ativo ? "Ativo" : "Inativo"');
    expect(tela).toContain("block truncate");
    const padrao = ler("components/cadastros/cadastro-padrao.tsx");
    expect(padrao).toContain("data-atualizar-cadastro");
    expect(padrao).toContain("if (fl.opcoes) return <FiltroSelect");
  });
});
