import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const fonte = (p: string) => readFileSync(p, "utf8");
const EQ = "app/(dashboard)/equipamentos/equipamentos-lista-client.tsx";
const COL = "app/(dashboard)/colaboradores/colaboradores-lista-client.tsx";

/** Varredura dos cliques de Equipamentos e Colaboradores (docs/os-field/cliques-cadastros.md) */
describe("Equipamentos: o alto da lista como no Field", () => {
  const s = fonte(EQ);
  it("Exportar para o Excel baixa a planilha dos equipamentos (o formato da importação), para quem vê o módulo", () => {
    expect(s).toMatch(/pode\("equipamentos", "visualizar"\) && \(\s*<a href="\/api\/importacao\/equipamentos\/exportar" download/);
    expect(s).toContain("data-exportar-equipamentos");
  });
  it("Atualizar carrega a lista de novo e gira enquanto carrega", () => {
    expect(s).toMatch(/data-atualizar-lista/);
    expect(s).toMatch(/startAtualizar\(\(\) => roteador\.refresh\(\)\)/);
    expect(s).toMatch(/atualizando && "animate-spin"/);
  });
  it("QR Codes leva à tela das etiquetas, só com o módulo e a permissão", () => {
    expect(s).toMatch(/temQr && pode\("qrcodes", "visualizar"\) && \(\s*<Link href="\/qrcodes"/);
  });
  it("em 1366 o alto cabe numa linha: os três ficam só com o ícone (com nome acessível) até a tela larga", () => {
    expect(s.match(/sr-only 2xl:not-sr-only/g)?.length).toBe(3);
  });
  it("as colunas do Field (Início da garantia, Cadastrado em) entram pelo menu Colunas, escondidas por padrão", () => {
    expect(s).toMatch(/\{ id: "garantiaInicio", titulo: "Início da garantia",[^}]*oculta: true \}/);
    expect(s).toMatch(/\{ id: "criadoEm", titulo: "Cadastrado em",[^}]*oculta: true \}/);
    const pagina = fonte("app/(dashboard)/equipamentos/page.tsx");
    expect(pagina).toMatch(/garantiaInicio: true, criadoEm: true/);
  });
  it("Inativar trava o botão enquanto busca o impacto (o clique responde na hora)", () => {
    const b = fonte("components/equipamentos/equipamento-ativo-botao.tsx");
    expect(b.indexOf("if (ativo) setCarregando(true);")).toBeGreaterThan(-1);
    expect(b.indexOf("if (ativo) setCarregando(true);")).toBeLessThan(b.indexOf("/impacto`"));
  });
});

describe("Colaboradores: o alto da lista e as colunas como no Field", () => {
  const s = fonte(COL);
  it("Exportar Excel só para quem gerencia a equipe (dados pessoais), e Atualizar", () => {
    expect(s).toMatch(/podeGerenciar && \(\s*<a href="\/api\/importacao\/colaboradores\/exportar" download/);
    expect(s).toMatch(/startAtualizar\(\(\) => roteador\.refresh\(\)\)/);
  });
  it("CPF, E-mail, Admissão e Demissão são colunas opcionais", () => {
    for (const [id, titulo] of [["cpf", "CPF"], ["email", "E-mail"], ["admissao", "Admissão"], ["demissao", "Demissão"]]) {
      expect(s).toMatch(new RegExp(`\\{ id: "${id}", titulo: "${titulo}",[^}]*oculta: true \\}`));
    }
  });
  it("o CPF só sai do servidor para quem gerencia a equipe (a regra da ficha)", () => {
    const pagina = fonte("app/(dashboard)/colaboradores/page.tsx");
    expect(pagina).toMatch(/const verCpf = pode\(session!\.user!\.permissoes, "equipes", "gerenciar", session!\.user!\.role\)/);
    expect(pagina).toMatch(/cpf: verCpf \? c\.cpf \|\| null : null/);
  });
});

describe("Colaborador: Habilidades como no Field", () => {
  const s = fonte("components/forms/colaborador-form.tsx");
  it("Filtrar habilidades pelo nome, sem acento; Enter no filtro não envia o cadastro", () => {
    expect(s).toContain("data-filtro-habilidades");
    expect(s).toMatch(/onKeyDown=\{\(e\) => \{ if \(e\.key === "Enter"\) e\.preventDefault\(\); \}\}/);
    expect(s).toMatch(/normalize\("NFD"\)/);
    expect(s).toContain("data-habilidades-sem-resultado");
  });
  it("Tirar todas desmarca os tipos de OS (vale ao salvar) e fica apagado sem nenhuma marcada", () => {
    expect(s).toMatch(/onClick=\{\(\) => setCompetenciaIds\(\[\]\)\} disabled=\{competenciaIds\.length === 0\}/);
  });
});
