/**
 * Passada de padrão do app do colaborador (docs/app-tecnico/diferencas-field.md): o que foi corrigido não volta.
 *  - "celular", nunca "aparelho", quando o texto fala do telefone (o aparelho é o de ar);
 *  - "Local", nunca "Unidade", e "Remover", nunca "Desvincular" (docs/vocabulario.md);
 *  - a duração em horas; o que falta em neutro (o vermelho é de erro); a cor do estado igual no Chat e no resto do app.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { detalhesDaOs } from "@/lib/tecnico/topo-os";
import { haConteudoAbaixo } from "@/components/tecnico/sombra-rolagem";

const RAIZ = process.cwd();
const arquivos = (dir: string): string[] => readdirSync(join(RAIZ, dir), { withFileTypes: true })
  .flatMap((d) => (d.isDirectory() ? arquivos(`${dir}/${d.name}`) : /\.tsx?$/.test(d.name) ? [`${dir}/${d.name}`] : []));
/** O arquivo sem comentário, com as linhas no lugar */
const semComentario = (f: string) => readFileSync(join(RAIZ, f), "utf8")
  .replace(/\/\*[\s\S]*?\*\/|(?<![:"'`])\/\/[^\n]*/g, (m) => m.replace(/[^\n]/g, " "));
const DO_APP = [...arquivos("components/tecnico"), ...arquivos("lib/tecnico")];

function achados(re: RegExp, fora: string[] = []) {
  return DO_APP.filter((f) => !fora.includes(f)).flatMap((f) => semComentario(f).split("\n")
    .flatMap((l, i) => (re.test(l) ? [`${f}:${i + 1}: ${l.trim().slice(0, 120)}`] : [])));
}

describe("nomes do app", () => {
  it("o telefone é o celular (o aparelho é o de ar)", () => {
    expect(achados(/(?<![\w-])(?:no|neste|deste|do|este|Este|outro|Outro|O|No)\s+aparelho(?![\w-])/, [
      "lib/tecnico/tipo-sugestao.ts", // "Pela foto do aparelho": o de ar
      "lib/tecnico/chegada-gps.ts", // texto gravado no histórico
      "lib/tecnico/primeiro-acesso.ts", // o texto da Privacidade tem versão: mudar pede a ciência de todos outra vez
      // Estes três mudam no 35231478/frivo#1408: a troca vem depois que ele entrar, para não dar conflito
      "components/tecnico/indicador-sync.tsx", "lib/tecnico/offline/armazenamento.ts", "lib/tecnico/offline/outros-no-aparelho.ts",
    ])).toEqual([]);
  });

  it("o lugar do cliente é o local; tirar da OS é Remover; excluir é Excluir", () => {
    expect(achados(/(?:cadastrado na|Outros da|Equipamentos da) unidade|a unidade tem \$|\["Unidade", op\./)).toEqual([]);
    expect(achados(/[>"`]\s*Desvincular (?:desta|e)|rotulo: "Desvincular"|"Apagar (?:foto|áudio)"|"Foto apagada/)).toEqual([]);
  });

  it("sem tratar por você nos textos de ajuda e de aviso", () => {
    expect(achados(/[>"`][^<>"`]*\b(?:[Vv]ocê|te reembolsa)\b/)).toEqual([]);
  });
});

describe("Detalhes da OS", () => {
  const cartao = (duracaoMin: number) => ({ hora: "07:00", duracaoMin, unidade: "Principal", prioridade: "NORMAL" }) as unknown as Parameters<typeof detalhesDaOs>[0];
  const valor = (min: number, rotulo: string) => detalhesDaOs(cartao(min), { titulo: null, verDados: true }).find((d) => d.rotulo === rotulo)?.valor;

  it("a duração em horas e o Local", () => {
    expect(valor(900, "Horário")).toBe("07:00 · 15 h");
    expect(valor(90, "Horário")).toBe("07:00 · 1 h 30 min");
    expect(valor(45, "Horário")).toBe("07:00 · 45 min");
    expect(valor(45, "Local")).toBe("Principal");
  });
});

describe("cores e lugar do botão", () => {
  it("o que falta no equipamento é neutro: o vermelho é de erro", () => {
    const caixa = semComentario("components/tecnico/equipamento.tsx").match(/<div className="([^"]*)" role="alert" data-faltas>/)?.[1];
    expect(caixa).toContain("bg-surface-alt");
    expect(caixa).not.toMatch(/atrasado/);
  });

  it("no Chat, em andamento é verde e pausada é cinza, como no Meu dia e na Agenda", () => {
    const ponto = semComentario("components/chat/seletor-os.tsx").match(/function PontoOs[\s\S]*?\n}/)![0];
    expect(ponto).toContain("bg-success-600");
    expect(ponto).not.toMatch(/atencao/);
  });

  it("Concluir sem equipamento: o 'Trocar' do motivo tem 44 px de área de toque (20 do texto e 12 de cada lado)", () => {
    expect(semComentario("components/tecnico/execucao.tsx")).toMatch(/before:-inset-3[^>]*data-trocar-motivo/);
  });
  it("Lançar despesa: o botão e o que falta ficam presos na base da folha, ao alcance do polegar", () => {
    const rodape = semComentario("components/tecnico/despesas.tsx").match(/<div className="([^"]*)" data-rodape-despesa>[\s\S]*?<\/div>/)!;
    expect(rodape[1]).toContain("sticky bottom-0");
    // A margem de baixo da janela (p-5) fica coberta: sem isso, o formulário aparecia numa faixa sob o botão
    for (const f of ["components/tecnico/despesas.tsx", "components/tecnico/pausa.tsx"]) expect(semComentario(f)).toMatch(/after:top-full after:h-5 after:bg-white[^"]*" data-rodape-(despesa|pausar)/);
    expect(rodape[0]).toContain("data-salvar-despesa");
    expect(rodape[0]).toContain("data-falta-despesa");
  });

  it("no cartão de destaque, a rota fica à esquerda e o botão largo à direita", () => {
    const acoes = semComentario("components/tecnico/inicio-dia.tsx").match(/<div className="space-y-1" data-acoes-cartao>[\s\S]*?data-abrir-os/)![0];
    expect(acoes.indexOf("<BotaoRota")).toBeGreaterThan(-1);
    expect(acoes.indexOf("<BotaoRota")).toBeLessThan(acoes.indexOf("data-continuar"));
  });

  it("nenhum botão flutua sobre a lista: o + fica na linha do Hoje, com 48 px (decisão de 23/12)", () => {
    const inicio = semComentario("components/tecnico/inicio-dia.tsx");
    const mais = inicio.slice(inicio.indexOf("data-botao-mais"), inicio.indexOf("<Plus"));
    expect(mais).toContain("w-12 h-12");
    expect(mais).not.toMatch(/fixed|sticky|bottom/);
    expect(inicio).toMatch(/<h1 className="mr-auto [^"]*">Hoje/); // sem contagem (dia vazio), o + continua na direita
    expect(semComentario("components/tecnico/meu-dia.tsx")).toMatch(/<CabecalhoInicio [^\n]*<BotaoMais/);
    for (const f of arquivos("components/tecnico")) for (const b of semComentario(f).match(/<button\b[^>]*className="[^"]*"/g) ?? []) expect(b, f).not.toMatch(/className="[^"]*\bfixed\b/);
  });

  it("a folha do Concluir tem a sombra na base: aparece com conteúdo para baixo e some no fim", () => {
    expect(semComentario("components/tecnico/execucao.tsx")).toMatch(/<SombraRolagem \/>\s*<\/Modal>/);
    expect(haConteudoAbaixo({ scrollHeight: 1000, scrollTop: 0, clientHeight: 600 })).toBe(true);
    expect(haConteudoAbaixo({ scrollHeight: 1000, scrollTop: 390, clientHeight: 600 })).toBe(false);
    expect(haConteudoAbaixo({ scrollHeight: 500, scrollTop: 0, clientHeight: 600 })).toBe(false);
  });
});
