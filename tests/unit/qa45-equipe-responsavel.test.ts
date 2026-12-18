// @vitest-environment happy-dom
/**
 * QA-45: "Equipe Equipe Preventiva" (o nome já começa por "Equipe") e o cabeçalho da OS dizendo "Sem responsável"
 * com o técnico responsável na atividade.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { rotuloEquipe } from "@/lib/atividade-equipe";
import { responsavelDoCabecalho } from "@/lib/os/responsavel-cabecalho";

describe("QA-45 rotuloEquipe", () => {
  it("prefixa Equipe só quando o nome ainda não diz", () => {
    expect(rotuloEquipe("Sul")).toBe("Equipe Sul");
    expect(rotuloEquipe("Equipe Preventiva")).toBe("Equipe Preventiva");
    expect(rotuloEquipe("equipe norte")).toBe("equipe norte");
    expect(rotuloEquipe("  Equipe  Sul ")).toBe("Equipe  Sul");
    expect(rotuloEquipe(" Alfa ")).toBe("Equipe Alfa");
    // "Equipamentos" não é "Equipe"
    expect(rotuloEquipe("Equipamentos")).toBe("Equipe Equipamentos");
  });

  it("nenhuma tela monta 'Equipe ${nome}' à mão", () => {
    const arquivos = [
      "components/calendario/calendario-grid.tsx", "lib/dashboard/visao-geral-server.ts", "components/os/central/editar-os.tsx",
      "components/pmoc/pmoc-cronograma.tsx", "components/pmoc/pmoc-editor.tsx", "components/pmoc/pmoc-executor-campo.tsx",
      "components/projetos/projeto-etapas.tsx", "lib/pmoc-cronograma-server.ts", "lib/projetos/os-server.ts",
    ];
    for (const a of arquivos) {
      const fonte = readFileSync(join(process.cwd(), a), "utf8");
      expect(fonte, a).not.toMatch(/Equipe \$\{|>Equipe \{/);
      expect(fonte, a).toMatch(/rotuloEquipe\(/);
    }
  });
});

describe("QA-45 responsável no cabeçalho da OS", () => {
  const ativ = (nome: string | null, status = "AGENDADA") => ({ status, tecnico: nome ? { nome } : null });

  it("o responsável da OS vem primeiro", () => {
    expect(responsavelDoCabecalho({ responsavel: { nome: "Carla Dias" }, atividades: [ativ("Rafael Moura")] }))
      .toEqual({ origem: "OS", nomes: ["Carla Dias"] });
  });

  it("sem responsável na OS, o técnico responsável da atividade", () => {
    expect(responsavelDoCabecalho({ responsavel: null, atividades: [ativ("Rafael Moura")] }))
      .toEqual({ origem: "ATIVIDADE", nomes: ["Rafael Moura"] });
  });

  it("abertas antes das concluídas; cancelada não conta; nome uma vez", () => {
    const os = {
      responsavel: null,
      atividades: [ativ("Ana Lima", "CONCLUIDA"), ativ("Bruno Reis", "CANCELADA"), ativ("Rafael Moura"), ativ("Rafael Moura", "EM_ANDAMENTO"), ativ("Tiago Melo")],
    };
    expect(responsavelDoCabecalho(os)).toEqual({ origem: "ATIVIDADE", nomes: ["Rafael Moura", "Tiago Melo"] });
  });

  it("tudo concluído: os das concluídas", () => {
    expect(responsavelDoCabecalho({ atividades: [ativ("Ana Lima", "CONCLUIDA")] })).toEqual({ origem: "ATIVIDADE", nomes: ["Ana Lima"] });
  });

  it("ninguém: Sem responsável", () => {
    expect(responsavelDoCabecalho({ responsavel: null, atividades: [ativ(null), ativ("Bruno Reis", "CANCELADA")] }))
      .toEqual({ origem: "NENHUM", nomes: [] });
    expect(responsavelDoCabecalho({})).toEqual({ origem: "NENHUM", nomes: [] });
  });
});
