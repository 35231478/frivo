/** A resposta da pergunta Assinatura lida na ficha da OS, na planilha e no relatório: o desenho e a resposta antiga. */
import { describe, expect, it } from "vitest";
import { desenhoDaAssinatura, erroDaAssinatura, MSG_ASSINATURA_INVALIDA, nomeDaAssinatura } from "@/lib/formularios/assinatura-resposta";
import { perguntaDoFormulario } from "@/lib/os/ficha/formularios-field";
import { assinaturasDosFormularios, checklistDosFormularios, formulariosDasRespostas } from "@/lib/relatorio-os/formulario-lido";
import { MSG_ASSINATURA_GRANDE_PUBLICA } from "@/lib/assinatura-png";

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const campo = { id: "c1", label: "Assinatura do responsável", tipo: "ASSINATURA", opcoes: null };

describe("a resposta da pergunta Assinatura", () => {
  it("separa o desenho do nome; na antiga, só o nome", () => {
    expect([desenhoDaAssinatura({ resposta: "Maria", arquivoUrl: PNG }), nomeDaAssinatura({ resposta: "Maria", arquivoUrl: PNG })]).toEqual([PNG, "Maria"]);
    expect([desenhoDaAssinatura({ resposta: "", arquivoUrl: PNG }), nomeDaAssinatura({ resposta: "", arquivoUrl: PNG })]).toEqual([PNG, null]);
    expect([desenhoDaAssinatura({ resposta: null, arquivoUrl: "João" }), nomeDaAssinatura({ resposta: null, arquivoUrl: "João" })]).toEqual([null, "João"]);
    expect([desenhoDaAssinatura(undefined), nomeDaAssinatura(undefined)]).toEqual([null, null]);
  });

  it("o servidor só aceita PNG de verdade, até 300 KB", () => {
    expect(erroDaAssinatura(PNG)).toBeNull();
    for (const v of ["data:image/png;base64,AAAA", "data:image/svg+xml;base64,PHN2Zz4=", "data:text/html;base64,PGgxPg=="]) expect(erroDaAssinatura(v), v).toBe(MSG_ASSINATURA_INVALIDA);
    expect(erroDaAssinatura("data:image/png;base64,iVBORw0KGgoA" + "A".repeat(420_000))).toBe(MSG_ASSINATURA_GRANDE_PUBLICA);
  });

  it("na aba Formulários da OS: o desenho com o nome, ou o nome antigo", () => {
    expect(perguntaDoFormulario(campo, { resposta: "Maria", arquivoUrl: PNG })).toMatchObject({ resposta: "Maria", arquivo: PNG });
    expect(perguntaDoFormulario(campo, { resposta: "", arquivoUrl: PNG })).toMatchObject({ resposta: "Assinado", arquivo: PNG });
    expect(perguntaDoFormulario(campo, { resposta: "João", arquivoUrl: "João" })).toMatchObject({ resposta: "João", arquivo: null });
  });

  it("no relatório: o desenho vai para Assinaturas, com o nome; o nome antigo sai na lista de perguntas", () => {
    const lidos = (resposta: string | null, arquivoUrl: string) => formulariosDasRespostas("a1", [{ id: "r1", resposta, arquivoUrl, formularioId: "f1", formulario: { nome: "Laudo" }, campo: { label: campo.label, tipo: "ASSINATURA", ordem: 0 } }] as never, "ra");
    expect(assinaturasDosFormularios(lidos("Maria", PNG))).toEqual([{ rotulo: campo.label, url: PNG, nome: "Maria" }]);
    expect(checklistDosFormularios(lidos("Maria", PNG), "Instalação")).toEqual([]);
    expect(assinaturasDosFormularios(lidos("João", "João"))).toEqual([]);
    expect(checklistDosFormularios(lidos("João", "João"), "Instalação")[0].itens).toMatchObject([{ label: campo.label, valor: "João" }]);
  });
});
