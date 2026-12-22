/**
 * Largura do conteúdo num lugar só (22/12, pedido do Edione): o Conta Azul usa 1606px no Painel e na Nova receita e o
 * Frivo usava 1152px nas mesmas telas, porque dezenas de telas punham `max-w-*` próprio por cima de
 * lib/layout/largura-conteudo.ts. Este teste reprova a volta de uma largura própria na raiz das telas de app/(dashboard)
 * e das views que elas usam. Uma exceção leva o motivo na própria linha, `largura-propria: ...` (impressão, diálogo,
 * conversa da Frivo IA, página pública, texto corrido).
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { LARGURA_MAXIMA } from "@/lib/layout/largura-conteudo";

const arquivos = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? arquivos(p) : /\.tsx$/.test(n) ? [p] : [];
  });

// `max-w-*` sem prefixo de tela: o `sm:max-w-*` é a largura de uma gaveta ou de um modal, que é dele
const NAS_TELAS = /(^|["'`\s{(])max-w-(2xl|3xl|4xl|5xl|6xl|7xl|screen-[a-z0-9]+|\[\d{4}px\])(?=["'`\s)}])/;
const NAS_VIEWS = /(^|["'`\s{(])max-w-(3xl|4xl|5xl|6xl|7xl|screen-[a-z0-9]+|\[\d{4}px\])(?=["'`\s)}])/;

/** Fora do alcance do teste, com o motivo: telas de outro mundo (o app do técnico é celular, com largura própria) */
const FORA = [/^components\/tecnico\//];
/**
 * Arquivos que outra sessão está alterando: só a classe da raiz saiu, e a exceção por dentro fica anotada aqui em vez
 * da linha, para não dar conflito. O histórico da OS é texto corrido (leitura).
 */
const EXCECOES_ANOTADAS: Record<string, string> = {
  "components/os/os-detalhe.tsx": "texto corrido: o cartão do histórico da OS é leitura",
};

const violacoes = (dir: string, padrao: RegExp) =>
  arquivos(dir)
    .filter((f) => !FORA.some((r) => r.test(f)) && !EXCECOES_ANOTADAS[f])
    .flatMap((f) =>
      readFileSync(f, "utf8")
        .split("\n")
        .map((l, i) => ({ l, i }))
        .filter(({ l }) => padrao.test(l) && !l.includes("largura-propria:"))
        .map(({ i }) => `${f}:${i + 1}`),
    );

describe("largura da raiz das telas (uma regra só, em lib/layout/largura-conteudo.ts)", () => {
  it("o sistema inteiro tem uma largura só: 1606px, a do Conta Azul", () => {
    expect(LARGURA_MAXIMA).toEqual({ financeiro: 1606, limitada: 1606 });
  });

  it("nenhuma tela de app/(dashboard) põe max-w próprio na raiz", () => {
    expect(violacoes("app/(dashboard)", NAS_TELAS)).toEqual([]);
  });

  it("nenhuma view das telas põe max-w próprio por cima da largura do conteúdo", () => {
    expect(violacoes("components", NAS_VIEWS)).toEqual([]);
  });

  it("as exceções dizem o motivo, e só os casos combinados (impressão, diálogo, Frivo IA, página pública, texto)", () => {
    const motivos = [...arquivos("app/(dashboard)"), ...arquivos("components")]
      .flatMap((f) => readFileSync(f, "utf8").match(/largura-propria: [^(*]+/g) ?? [])
      .map((m) => m.replace("largura-propria: ", "").split(":")[0].trim());
    expect(motivos.length).toBeGreaterThan(0);
    for (const m of motivos) {
      expect(["impressão", "diálogo", "conversa da Frivo IA", "página pública", "texto corrido"]).toContain(m);
    }
  });

  it("o reprovador pega a raiz de volta", () => {
    expect(NAS_TELAS.test('<div className="max-w-5xl mx-auto">')).toBe(true);
    expect(NAS_VIEWS.test('<div className="space-y-4 max-w-[1600px] mx-auto">')).toBe(true);
    expect(NAS_VIEWS.test('largura="w-full sm:max-w-3xl"')).toBe(false);
  });
});
