/**
 * Glossário único (docs/glossario.md): o termo certo de cada coisa e os termos proibidos. Este teste barra o termo
 * proibido em todo texto que a pessoa lê (tela, aviso, mensagem, PDF, e-mail, app do colaborador e portal), em
 * components/, app/ e lib/. Diferente do ratchet, não há contagem guardada: a conta é zero.
 *
 * Para um caso em que o termo é certo ("Projeto executivo", "Desativar o link"), o trecho entra na coluna
 * "Permitido só em" do glossário, com o motivo.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { analisar, arquivosDaLinguagem, GUIA, termosDoGuia } from "./despoluicao-ratchet.test";

const RAIZ = process.cwd();
const glossario = readFileSync(path.join(RAIZ, "docs/glossario.md"), "utf8");

describe("glossário único", () => {
  it("é a fonte dos termos proibidos do ratchet e deste teste", () => {
    expect(GUIA).toBe("docs/glossario.md");
    const lista = termosDoGuia(glossario);
    expect(lista.length).toBeGreaterThanOrEqual(20);
    for (const t of ["Dashboard", "Calendário", "Gás", "App do técnico", "Buscar", "Finalizar", "Gravar", "Apagar", "Frivo Técnico"]) {
      expect(lista.map((x) => x.termo), t).toContain(t);
    }
  });

  it("cada termo proibido diz o que usar no lugar", () => {
    for (const t of termosDoGuia(glossario)) expect(t.use, t.termo).not.toBe("");
  });

  it("registra os termos de campo do app do colaborador", () => {
    for (const termo of ["| Meu dia |", "| Concluir atividade |", "| Sincronização |", "| Sem sinal |", "| Escritório |", "| Etiqueta |"]) {
      expect(glossario).toContain(termo);
    }
  });
});

/**
 * Arquivos presos em PR aberto de outra frente: a troca já está pronta (comentário no PR ou o PR seguinte) e entra
 * depois do merge. O número é exato: limpou o arquivo, tire a linha daqui. Arquivo novo nesta lista, só com o motivo.
 */
const PENDENTES: Record<string, { n: number; motivo: string }> = {
  "lib/importacao/entidades.ts": { n: 5, motivo: "Exemplos e ajuda da planilha de importação com \"Gás\": o arquivo está no #1418 (aberto)." },
  "components/cadastros/editores/checklist-tipo.tsx": { n: 2, motivo: "\"Gás do equipamento\" nas faixas sugeridas: linhas coladas às do #1404 (aberto)." },
  "app/api/tecnico/atividades/[atividadeId]/etiqueta/route.ts": { n: 1, motivo: "\"app do técnico\" no registro de erro: linha colada à do #1404 (aberto)." },
  "app/api/tecnico/atividades/[atividadeId]/tipo-pela-foto/route.ts": { n: 1, motivo: "\"app do técnico\" no registro de erro: linha colada à do #1404 (aberto)." },
};

describe("nenhum termo proibido no texto que sai do sistema", () => {
  const achados: string[] = [];
  const porArquivo: Record<string, number> = {};
  for (const f of arquivosDaLinguagem()) {
    const v = analisar(readFileSync(path.join(RAIZ, f), "utf8"), true).termo;
    if (v.length) porArquivo[f] = v.length;
    if (!(f in PENDENTES)) for (const x of v) achados.push(`${f}:${x.linha} ${x.trecho}`);
  }

  it("varre components/, app/ e lib/", () => {
    const arquivos = arquivosDaLinguagem();
    expect(arquivos.length).toBeGreaterThan(1000);
    expect(arquivos).toContain("components/tecnico/execucao.tsx");
    expect(arquivos).toContain("lib/email-templates.ts");
  });

  it("zero termo proibido (troque pelo termo da coluna Use do glossário)", () => {
    expect(achados).toEqual([]);
  });

  it("as pendências presas em PR aberto têm motivo e o número exato (limpou, sai da lista)", () => {
    for (const [f, p] of Object.entries(PENDENTES)) {
      expect(p.motivo.length, f).toBeGreaterThan(20);
      expect(porArquivo[f] ?? 0, f).toBe(p.n);
    }
  });
});
