/**
 * VO-03 (cobertura do operacional, 18/12): duas instruções na tela passavam de 110 caracteres e escapavam do ratchet da
 * despoluição, porque o texto é quebrado por uma expressão ({MAX_IMAGENS}) ou por <strong>. Na tela inteira, elas
 * ficavam com 133 caracteres:
 *  - a galeria de fotos (Novo e Editar equipamento): "A primeira é a principal — clique… As fotos são otimizadas automaticamente.";
 *  - a leitura do CRLV (Novo e Editar veículo): a lista dos campos lidos.
 * Agora as duas são curtas. A conta usa o texto como aparece na tela, sem as tags.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const fonte = (rel: string) => readFileSync(path.resolve(__dirname, "../..", rel), "utf8");
/** O texto que a tela mostra: sem tags, com {MAX_IMAGENS} trocado por "10" */
const naTela = (trecho: string) => trecho.replace(/<[^>]+>/g, "").replace(/\{MAX_IMAGENS\}/g, "10").replace(/\s+/g, " ").trim();

describe("VO-03: instruções curtas no cadastro de equipamento e de veículo", () => {
  it("galeria de fotos: uma frase com o limite e como escolher a principal", () => {
    const f = fonte("components/ui/galeria-imagens.tsx");
    const m = f.match(/<p className="text-xs text-ink-subtle">(Até \{MAX_IMAGENS\}[^<]*)<\/p>/);
    expect(m).toBeTruthy();
    expect(naTela(m![1])).toBe("Até 10 imagens (JPG, PNG ou WEBP). Clique numa miniatura para torná-la a principal.");
    expect(naTela(m![1]).length).toBeLessThan(110);
    expect(f).not.toContain("As fotos são otimizadas automaticamente");
  });

  it("sem \"campo(s) obrigatório(s)\" nem \"e-mail(s)\": o plural certo pelo número (lib/texto/plural)", () => {
    for (const rel of ["components/forms/equipamento-form.tsx", "components/forms/veiculo-form.tsx", "components/os/conferir-enviar-relatorio.tsx"]) {
      const f = fonte(rel);
      expect(f, rel).not.toMatch(/[a-zçãéíó]\(s\)/);
      expect(f, rel).toContain('import { plural } from "@/lib/texto/plural"');
    }
    expect(fonte("components/forms/equipamento-form.tsx")).toContain('plural(obrigatorios.length - feitos, "campo obrigatório", "campos obrigatórios")');
  });

  it("CRLV: diz o que fotografar e pede a conferência, sem a lista dos campos", () => {
    const f = fonte("components/veiculos/crlv-por-foto.tsx");
    const m = f.match(/: <>(Fotografe o .*?)<\/>\}/);
    expect(m).toBeTruthy();
    expect(naTela(m![1])).toBe("Fotografe o CRLV (documento do veículo) e confira os dados lidos antes de salvar.");
    expect(naTela(m![1]).length).toBeLessThan(110);
  });
});
