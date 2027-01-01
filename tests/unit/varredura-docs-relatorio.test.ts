/**
 * Varredura de documentos (PR 7) — relatório do link (/relatorio/<token>, RelatorioDocumento):
 *  - DOC-33: com os blocos de equipamento, só o card de atividade que tem texto, resumo ou foto, e sem a
 *    equipe (que já está em Execução); sem nenhum card, a seção "Relatório técnico" não sai;
 *  - DOC-34: sem RT, nada de linha "Responsável técnico" sem nome; quem executou sai no bloco "Executado por";
 *  - DOC-35: contrato/PMOC e RT em metade da largura (não 1/3).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RelatorioDocumento, type RelatorioDocumentoProps } from "@/components/relatorio/relatorio-documento";

const RAIZ = path.resolve(__dirname, "../..");
const ler = (f: string) => readFileSync(path.join(RAIZ, f), "utf8");

const ATIV = (id: string, titulo: string, extra: object = {}) => ({
  id, titulo, criadoEm: "2026-12-04T12:00:00.000Z", iniciadaEm: "2026-12-08T00:14:00.000Z", concluidaEm: "2026-12-08T00:30:00.000Z",
  resumo: null, respostas: [], tecnico: { nome: "Carlos Dias" }, ...extra,
});
const BLOCO = {
  id: "eqA", local: { principal: "Recepção", complemento: null, unidade: "Matriz" }, titulo: "Split da recepção", descricao: "Split 12.000 BTU",
  fabricante: "LG", tag: null, numeroSerie: null, checklistTipo: [], resumoChecklist: { ok: 0, atencao: 0, naoSeAplica: 0, medicoes: 0 }, checklist: [], fotos: [], observacoes: [], situacao: null, necessidade: null,
} as any;
const base = (mudar: Partial<RelatorioDocumentoProps> = {}): RelatorioDocumentoProps => ({
  relatorio: { numero: "REL-1", tipo: "MANUTENCAO", status: "RASCUNHO", mesReferencia: 12, anoReferencia: 2026, valorFinanceiro: 0, observacao: null, criadoEm: "2026-12-08T00:40:00.000Z" },
  empresa: { nome: "Polar Climatização", cnpj: "11111111000111" },
  os: {
    numero: "OS-1226", descricao: "Preventiva mensal", criadoEm: "2026-12-04T12:00:00.000Z", cliente: { nome: "Clínica Vitta", cpfCnpj: "22222222000122" },
    atividades: [
      ATIV("a1", "Preventiva mensal", { respostas: [{ resposta: "Filtros lavados", arquivoUrl: null, campo: { label: "Serviço", tipo: "TEXTO" } }] }),
      ATIV("a2", "Limpeza química"),
    ],
  } as any,
  equipamentos: [],
  ...mudar,
});
const html = (p: RelatorioDocumentoProps) => renderToStaticMarkup(createElement(RelatorioDocumento, p));
const secaoTecnica = (h: string) => {
  const i = h.indexOf("data-secao-relatorio-tecnico");
  // até o rodapé (DOC-09: o "Emitido em" agora está no cabeçalho, antes da seção)
  return i < 0 ? "" : h.slice(i, h.indexOf("data-rodape-documento", i));
};

describe("DOC-33: cards de atividade com os blocos de equipamento", () => {
  it("com blocos: o card vazio ('Limpeza química') não sai, e o que fica não repete a equipe", () => {
    const s = secaoTecnica(html(base({ blocos: [BLOCO] })));
    expect(s).toContain("Preventiva mensal");
    expect(s).toContain("Filtros lavados");
    expect(s).not.toContain("Limpeza química");
    expect(s).not.toContain("Carlos Dias");
  });

  it("com blocos e nenhum card com conteúdo: a seção 'Relatório técnico' não sai", () => {
    const p = base({ blocos: [BLOCO] });
    p.os = { ...p.os, atividades: [ATIV("a2", "Limpeza química")] as any };
    expect(html(p)).not.toContain("Relatório técnico");
  });

  it("sem blocos (relatório antigo): os cards de sempre, com quem fez", () => {
    const s = secaoTecnica(html(base()));
    expect(s).toContain("Limpeza química");
    expect(s).toContain("Carlos Dias");
  });
});

describe("DOC-34: o fecho do relatório", () => {
  it("sem RT e sem aprovação: nenhuma linha 'Responsável técnico' sem nome; quem executou sai em 'Executado por'", () => {
    const h = html(base({ executadoPor: [{ tecnicoId: "t1", nome: "Carlos Dias", funcao: "Técnico de campo", registro: null, assinatura: null } as any] }));
    expect(h).not.toContain("Responsável técnico");
    expect(h).toContain('data-secao="executadoPor"');
    expect(h).toContain("Executado por");
  });

  it("com RT: a linha leva o nome dele", () => {
    const p = base();
    p.os = { ...p.os, contrato: { numero: "CT-7", responsavelTecnico: { nome: "Eng. Paula Rezende", crea: "CREA-GO 000000" } } };
    expect(html(p)).toContain("Eng. Paula Rezende");
  });

  it("as duas páginas do link passam quem executou (pela configuração 'Executado por', a mesma para todos)", () => {
    for (const f of ["app/(publico)/relatorio/[token]/page.tsx", "app/(publico)/relatorio/[token]/imprimir/page.tsx"]) {
      const src = ler(f);
      expect(src, f).toContain("executadoPorDoRelatorio(relatorio)");
      expect(src, f).toContain("executadoPor={executadoPor}");
    }
    expect(ler("lib/relatorio-os/executado-por-server.ts")).toMatch(/executadoPorDoRelatorio[\s\S]*executadoPorConforme\(rel\.ordemServicoId, rel\.empresaId, \(\) =>/);
  });
});

describe("DOC-70 a 72: relatório da atividade", () => {
  it("DOC-70: sem relatório registrado, o número é o da OS, e o nome do arquivo não o repete", async () => {
    const { nomeArquivoRelatorio, tituloArquivoRelatorio } = await import("@/lib/relatorio-atividade-pdf");
    // Relatório único (d): o documento da atividade leva sempre o número da OS
    expect(ler("lib/relatorio-server.ts")).toContain("numero: os.numero,");
    expect(ler("lib/relatorio-server.ts")).not.toContain('?? "RELATÓRIO"');
    expect(nomeArquivoRelatorio("OS-1180", "OS-1180")).toBe("Relatório OS-1180.pdf");
    expect(tituloArquivoRelatorio("REL-901", "OS-1180")).toBe("Relatório REL-901 - OS-1180");
  });

  it("DOC-71: na tela, a Conclusão vem antes da Execução técnica, como no PDF", () => {
    const tela = ler("components/relatorio/atividade-documento.tsx");
    expect(tela.indexOf("<Conclusao conteudo")).toBeLessThan(tela.indexOf("<ExecucaoTecnica atividade"));
    const pdf = ler("lib/relatorio-atividade-pdf.ts");
    expect(pdf.indexOf("conclusao(d, c, n)")).toBeLessThan(pdf.indexOf('d.secao(n++, "Execução técnica")'));
  });

  it("DOC-72: a coluna 'Encontrado e o que precisa' só com texto em alguma linha", async () => {
    const { resumoTemEncontrado } = await import("@/lib/relatorio-os/conteudo-atividade");
    const linha = (encontrado: string[], precisa: string | null = null) => ({ encontrado, precisa }) as any;
    expect(resumoTemEncontrado([linha([]), linha([])])).toBe(false);
    expect(resumoTemEncontrado([linha([]), linha(["Dreno entupido"])])).toBe(true);
    expect(resumoTemEncontrado([linha([], "Trocar o capacitor")])).toBe(true);
  });

  it("DOC-72: a capa do PDF em 3 ou 4 colunas, sem um campo sozinho na última linha", async () => {
    const { colunasDaCapa } = await import("@/lib/relatorio-atividade-pdf");
    expect(colunasDaCapa(10)).toBe(4); // 4 + 4 + 2 (em 3: 3 + 3 + 3 + 1, o "Fim" sozinho)
    expect(colunasDaCapa(9)).toBe(3); // 3 + 3 + 3
    expect(colunasDaCapa(8)).toBe(4);
    expect(colunasDaCapa(7)).toBe(4); // 4 + 3 (em 3: 3 + 3 + 1)
    expect(colunasDaCapa(6)).toBe(3);
  });
});

describe("DOC-35: contrato/PMOC e RT em metade da largura", () => {
  it("a grade cliente | contrato tem duas colunas iguais", () => {
    const h = html(base());
    const tag = h.match(/<div[^>]*data-cliente-contrato[^>]*>/)![0];
    expect(tag).toContain("md:grid-cols-2");
    expect(tag).not.toContain("md:grid-cols-3");
  });
});
