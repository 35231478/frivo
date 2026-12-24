/**
 * Varredura 16/12, rodada de 17/12 — vocabulário, só onde docs/vocabulario.md já define o termo:
 *  - "Local" no lugar de "Unidade", "Endereço / Unidade", "Unidade / local", "Localização ou unidade" e
 *    "local de atendimento" (OP M11 na lista de OS e na Agenda; EQ M10 em Equipamentos, PMOC e impressão de etiquetas).
 *    "Endereço" continua só como o campo de rua dentro do Local; "Unidade de medida" e "unidade externa/interna" não mudam.
 *  - "QR Code" com a grafia da regra na ficha do equipamento (EQ M9).
 * O resto (Técnico × Colaborador, Comentários × Conversa, etiqueta do fabricante, Apelido × Nome do equipamento,
 * Novo PMOC × Plano de manutenção) a regra não define: fica listado em docs/varredura-16-12/operacional-1.md.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { equipamentoSchema } from "@/lib/validations";

const ler = (p: string) => readFileSync(p, "utf8");
const VELHOS = [/Endereço \/ Unidade/, /Unidade \/ local/, /Localização ou unidade/, /Localização \/ unidade/, /local de atendimento com/, /Todas as unidades/, /Cliente e unidade/, /não tem unidade cadastrada/, /\(unidade\)"/];

describe("17/12 — vocabulário: Local", () => {
  it.each([
    "components/ordens/ordens-lista-client.tsx",
    "components/calendario/calendario-painel.tsx",
    "app/(dashboard)/equipamentos/equipamentos-lista-client.tsx",
    "components/forms/equipamento-form.tsx",
    "components/equipamentos/cadastro-por-foto.tsx",
    "components/pmoc/pmoc-editor.tsx",
    "app/(dashboard)/qrcodes/imprimir/imprimir-client.tsx",
    "lib/pmoc.ts",
  ])("%s não usa mais Unidade / local de atendimento para o Local", (arq) => {
    const fonte = ler(arq);
    for (const v of VELHOS) expect(fonte).not.toMatch(v);
  });

  it("os rótulos novos", () => {
    expect(ler("components/forms/equipamento-form.tsx").match(/<FormField label="Local" name="unidadeId" required>/g)).toHaveLength(2);
    expect(ler("components/equipamentos/cadastro-por-foto.tsx")).toContain('<FormField label="Local" required>');
    expect(ler("components/pmoc/pmoc-editor.tsx")).toContain('<FormField label="Local" required');
    expect(ler("app/(dashboard)/equipamentos/equipamentos-lista-client.tsx")).toContain('rotulo="Local" vazio="Todos os locais"');
    expect(ler("lib/pmoc.ts")).toContain('"Selecione o local."');
    const r = equipamentoSchema.safeParse({ unidadeId: "", tipo: "SPLIT" });
    expect(JSON.stringify(r.error?.issues)).toContain("Local é obrigatório");
  });

  it("QR Code com a grafia da regra na ficha do equipamento", () => {
    expect(ler("components/equipamentos/equipamento-perfil.tsx")).toContain('["qrcode", "QR Code",');
  });
});
