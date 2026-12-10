import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { DO_APP, NOME_APP, RABICHO_APP, TITULO_APP } from "@/lib/colaborador/app";
import { ROTULO_CAMPO } from "@/lib/colaborador/funcao";
import { GRUPO_APP_TIPO_OS } from "@/lib/cadastros/registro";
import { traduzir, type EventoHistorico } from "@/lib/os/historico";

/**
 * Vocabulário único (docs/vocabulario.md), decisão do Edione em 09/12/2026:
 *  - "App do colaborador" é o nome do app; "técnico" fica só como função da pessoa;
 *  - "Etiqueta" é o adesivo do QR (o QR Code segue sendo o código).
 * O histórico já gravado diz "(app do técnico)" e fica como está; quem lê reconhece os dois.
 */
const PASTAS = [
  "components/os", "components/cadastros", "components/admissao", "components/equipamentos", "components/acoes-massa",
  "app/(dashboard)/qrcodes", "app/(dashboard)/equipamentos", "app/(dashboard)/ordens", "app/(dashboard)/colaboradores",
  "lib/execucao", "lib/os", "lib/acoes-massa", "lib/cadastros", "lib/colaborador", "lib/equipamento",
];
const AVULSOS = ["lib/tecnico/qr-na-ficha-server.ts"];

function listar(pasta: string): string[] {
  return readdirSync(join(process.cwd(), pasta)).flatMap((n) => {
    const p = join(pasta, n);
    if (statSync(join(process.cwd(), p)).isDirectory()) return listar(p);
    return /\.tsx?$/.test(n) ? [p] : [];
  });
}

/** O arquivo sem comentários de bloco e de linha (o vocabulário vale para o texto da tela e do histórico) */
function semComentarios(caminho: string) {
  return readFileSync(join(process.cwd(), caminho), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n").map((l) => l.replace(/^\s*\/\/.*$/, "").replace(/\s\/\/\s.*$/, "")).join("\n");
}

const NOME_ANTIGO = /\b(app|aplicativo) (do técnico|dos técnicos|de campo)\b|\bapp técnico\b/i;

let seq = 0;
const ev = (acao: string, detalhes: string): EventoHistorico =>
  ({ id: `v${++seq}`, acao, detalhes, criadoEm: new Date(Date.UTC(2026, 11, 10, 9, 0)), usuario: { nome: "Sérgio" } });

describe("App do colaborador", () => {
  it("um nome só para o app, para a tela e para o histórico", () => {
    expect(NOME_APP).toBe("app do colaborador");
    expect(TITULO_APP).toBe("App do colaborador");
    expect(DO_APP).toBe("(app do colaborador)");
    expect(ROTULO_CAMPO).toBe("Usa o app do colaborador");
    expect(GRUPO_APP_TIPO_OS).toBe("App do colaborador");
  });

  it("o histórico guardado não muda: o rabicho antigo e o novo saem do resumo do gestor", () => {
    expect(RABICHO_APP.test("Antes (app do técnico)")).toBe(true);
    expect(RABICHO_APP.test("Antes (app do colaborador)")).toBe(true);
    expect(traduzir(ev("Foto adicionada", "Antes — sala 101 (app do colaborador)")).detalhe).toBe("Antes — sala 101");
    expect(traduzir(ev("Foto adicionada", "Antes — sala 101 (app do técnico)")).detalhe).toBe("Antes — sala 101");
    expect(traduzir(ev("Status da atividade alterado", `"Preventiva": AGENDADA → EM_ANDAMENTO ${DO_APP}`)))
      .toEqual({ titulo: "Atividade iniciada", detalhe: "Preventiva" });
  });

  const arquivos = [...PASTAS.flatMap(listar), ...AVULSOS];

  it("lê as pastas do escritório e do histórico", () => {
    expect(arquivos.length).toBeGreaterThan(200);
    expect(arquivos).toContain("lib/execucao/acoes.ts");
    expect(arquivos).toContain("components/os/os-fotos-anexos.tsx");
  });

  it("nenhum texto de tela nem registro novo do histórico chama o app de 'app do técnico' ou 'app de campo'", () => {
    const antigos = arquivos.filter((a) => a !== "lib/colaborador/app.ts" && NOME_ANTIGO.test(semComentarios(a)));
    expect(antigos).toEqual([]);
  });
});

describe("Etiqueta para o adesivo do QR", () => {
  it("a tela de impressão imprime etiquetas", () => {
    const pagina = readFileSync(join(process.cwd(), "app/(dashboard)/qrcodes/imprimir/page.tsx"), "utf8");
    const cliente = readFileSync(join(process.cwd(), "app/(dashboard)/qrcodes/imprimir/imprimir-client.tsx"), "utf8");
    expect(pagina).toContain('title: "Imprimir etiquetas"');
    expect(pagina).toContain("Nenhuma etiqueta selecionada para impressão.");
    expect(cliente).toContain('rotulo="Imprimir etiquetas"');
    expect(`${pagina}\n${cliente}`).not.toMatch(/Imprimir QR Codes|Nenhum QR Code selecionado/);
  });
});
