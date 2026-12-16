/**
 * Pontas soltas do escritório (05/12), PR 2 — Configurações: regras e estrutura (sem DOM).
 *  - C5: o formulário novo do cadastro começa com o MESMO padrão que o servidor grava (lido do schemaCriar);
 *  - C4/C6/C7/C8: as telas têm o estado de erro, o refresh, a confirmação e a edição do teto ligados.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CADASTROS, padraoAoCriar } from "@/lib/cadastros/registro";

const ler = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("C5 — padrão do campo na criação (padraoAoCriar)", () => {
  it("motivo de pausa: “O técnico escreve o motivo” nasce Não (o padrão do schema)", () => {
    expect(padraoAoCriar(CADASTROS["motivos-pausa"], "pedeTexto")).toBe(false);
    // e é o que o servidor grava quando o campo não vem
    const r = CADASTROS["motivos-pausa"].schemaCriar.safeParse({ nome: "Cliente ausente", tipo: "IMPEDIMENTO" });
    expect(r.success && (r.data as any).pedeTexto).toBe(false);
  });

  it("os booleanos que nascem Sim continuam Sim (controla estoque, exige equipamento)", () => {
    expect(padraoAoCriar(CADASTROS.produtos, "controlaEstoque")).toBe(true);
    expect(padraoAoCriar(CADASTROS["tipos-os"], "exigeEquipamento")).toBe(true);
  });

  it("campo fora do schema: sem padrão (undefined), sem erro", () => {
    expect(padraoAoCriar(CADASTROS["motivos-pausa"], "naoExiste")).toBeUndefined();
  });

  it("todo booleano do formulário genérico tem o padrão no schema (nenhum cai no 'Sim' fixo)", () => {
    for (const def of Object.values(CADASTROS)) {
      if (def.editorProprio) continue;
      for (const c of def.campos.filter((x) => x.tipo === "booleano")) {
        expect(typeof padraoAoCriar(def, c.key), `${def.entidade}.${c.key}`).toBe("boolean");
      }
    }
  });

  it("o formulário genérico usa padraoAoCriar (não o 'true' fixo)", () => {
    const src = ler("components/cadastros/cadastro-padrao.tsx");
    expect(src).toContain('c.tipo === "booleano" ? String(padraoAoCriar(def, c.key) === true)');
    expect(src).not.toMatch(/c\.tipo === "booleano" \? "true"/);
  });
});

describe("estrutura das telas", () => {
  it("C4: Banco Inter, Modelos de e-mail e Formulários têm o estado de erro separado do vazio", () => {
    for (const f of ["components/config/bancos/gaveta-inter.tsx", "components/config/integracoes-bancarias.tsx", "components/config/email-templates-client.tsx", "components/config/telas/formularios.tsx"]) {
      const src = ler(f);
      expect(src, f).toContain("<ErroAoCarregar");
      expect(src, f).not.toContain(".catch(() => {}).finally(() => setCarregando(false))");
      expect(src, f).not.toContain("(r.ok ? r.json() : [])).then((d) => setFormularios");
    }
  });

  it("C6: criar/salvar e inativar/reativar modelo de checklist refazem a página (router.refresh)", () => {
    const src = ler("components/config/checklist-templates-client.tsx");
    expect(src.match(/router\.refresh\(\)/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it("C7: o X do vínculo diz “Excluir vínculo” e não “Excluir formulário”", () => {
    const src = ler("components/cadastros/editores/editor-tipo-equipamento.tsx");
    expect(src).toContain('title="Excluir vínculo"');
    expect(src).not.toContain("Excluir formulário");
  });

  it("C8: o teto usa o PATCH que a API já aceita para editar", () => {
    const api = ler("app/api/comissoes/tetos/[id]/route.ts");
    expect(api).toContain("export async function PATCH");
    const src = ler("components/config/comissoes-client.tsx");
    expect(src).toContain('method: teto.id ? "PATCH" : "POST"');
  });
});
