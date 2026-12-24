import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const fonte = (p: string) => readFileSync(p, "utf8");
const EQ = "app/(dashboard)/equipamentos/equipamentos-lista-client.tsx";
const COL = "app/(dashboard)/colaboradores/colaboradores-lista-client.tsx";

/** Varredura dos cliques de Equipamentos e Colaboradores (docs/os-field/cliques-cadastros.md) */
describe("Equipamentos: o alto da lista como no Field", () => {
  const s = fonte(EQ);
  it("Exportar para o Excel (no menu Mais opções) baixa a planilha dos equipamentos (o formato da importação), para quem vê o módulo", () => {
    expect(s).toMatch(/pode\("equipamentos", "visualizar"\) \? \[\{ id: "exportar", rotulo: "Exportar para o Excel", icone: Sheet, href: "\/api\/importacao\/equipamentos\/exportar", download: true/);
    expect(s).toContain("data-exportar-equipamentos");
  });
  it("sem botão Atualizar: o cabeçalho padrão relê a lista sozinho", () => {
    expect(s).not.toMatch(/data-atualizar-lista/);
    expect(s).toContain("<CabecalhoLista");
    const cab = fonte("components/listagem/cabecalho-lista.tsx");
    expect(cab).toMatch(/useAtualizarSozinha\(atualizarSozinha\)/);
    expect(cab).toMatch(/roteador\.refresh\(\)/);
  });
  it("QR Codes (no menu Mais opções) leva à tela das etiquetas, só com o módulo e a permissão", () => {
    expect(s).toMatch(/temQr && pode\("qrcodes", "visualizar"\) \? \[\{ id: "qrcodes", rotulo: "QR Codes", icone: QrCode, href: "\/qrcodes"/);
  });
  it("em 1366 o alto cabe numa linha: Importar, Exportar e QR Codes moram no Mais opções; Por foto é opção do Novo", () => {
    expect(s).toContain("<MaisAcoes acoes={maisAcoes} />");
    expect(s).toMatch(/rotulo: "Importar planilha", icone: FileUp, onClick: \(\) => setImportando\(true\)/);
    expect(s).toMatch(/<BotaoNovo[\s\S]*?opcoes=\{\[\{ id: "por-foto"/);
    expect(s).not.toContain("sr-only 2xl:not-sr-only");
  });
  it("as colunas do Field (Início da garantia, Criado em) entram pelo menu Colunas, escondidas por padrão", () => {
    expect(s).toMatch(/\{ id: "garantiaInicio", titulo: "Início da garantia",[^}]*oculta: true \}/);
    expect(s).toMatch(/\{ id: "criadoEm", titulo: "Criado em",[^}]*oculta: true \}/);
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
  it("Importar e Exportar para o Excel (no menu Mais opções) só para quem gerencia a equipe (dados pessoais); sem Atualizar", () => {
    expect(s).toMatch(/\.\.\.\(podeGerenciar \? \[\s*\{ id: "importar", rotulo: "Importar planilha"[^\n]*\n\s*\.\.\.\(f\.semDadosPessoais \? \[\] : \[\{ id: "exportar", rotulo: "Exportar para o Excel", icone: Sheet, href: "\/api\/importacao\/colaboradores\/exportar", download: true/);
    expect(s).toMatch(/\{podeGerenciar && <GavetaImportacao entidade="colaboradores"/);
    expect(s).toMatch(/<CabecalhoLista/);
    expect(s).not.toMatch(/data-atualizar-lista/);
  });
  it("CPF, Admissão, Demissão e Atividades são colunas opcionais; Telefone e E-mail abrem à mostra", () => {
    for (const [id, titulo] of [["cpf", "CPF"], ["admissao", "Admissão"], ["demissao", "Demissão"], ["atividades", "Atividades"]]) {
      expect(s).toMatch(new RegExp(`\\{ id: "${id}", titulo: "${titulo}",[^}]*oculta: true \\}`));
    }
    expect(s).toMatch(/\{ id: "contato", titulo: "Telefone"/);
    expect(s).not.toMatch(/\{ id: "email"[^}]*oculta/);
  });
  it("o CPF só sai do servidor para quem gerencia a equipe (a regra da ficha)", () => {
    const pagina = fonte("app/(dashboard)/colaboradores/page.tsx");
    expect(pagina).toMatch(/const verCpf = veDadosPessoais\(session\.user\.permissoes, session\.user\.role\)/);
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
