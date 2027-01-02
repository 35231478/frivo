/**
 * Palavra formal e técnica (Edione, 26/12/2026; docs/glossario.md): "medição" e "boletim" são a leitura do equipamento
 * ou a cobrança em Obras. Na OS, na nota e no contrato a cobrança é "fatura". O termo solto não cabe na tabela de
 * proibidos do glossário (ele é certo nesses dois casos), então este teste guarda ONDE ele pode aparecer.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { arquivosDaLinguagem } from "./despoluicao-ratchet.test";
import { MODULOS, rotuloDaAcao, rotuloPermissao } from "@/lib/permissoes";
import { numeroFatura, referenciaNota, rotuloDocumentoMedicao } from "@/lib/faturamento/fatura";
import { NOME_PAPEL } from "@/lib/tecnico/comentarios";
import { NOME_ENCARREGADO } from "@/lib/chat/canais";
import { ROTULO_PAPEL } from "@/lib/ocorrencias/regras";

const RAIZ = process.cwd();
const TERMO = /medi(?:ção|ções)|boletim/i;

/** Pastas inteiras: a cobrança pelo que foi executado na obra e a leitura do equipamento em campo */
const AREAS: [string, string][] = [
  ["components/projetos/", "Obras"], ["lib/projetos/", "Obras"], ["app/api/projetos/", "Obras"], ["app/(publico)/obra/", "Obras: link do cliente"],
  ["app/api/publico/obra", "Obras: link do cliente"], ["app/(portal)/portal/(protegido)/obras/", "Obras no portal"], ["components/portal/obra", "Obras no portal"],
  ["components/equipamentos/", "leitura do equipamento"], ["lib/equipamentos/", "leitura do equipamento"], ["app/(dashboard)/equipamentos/", "leitura do equipamento"],
  ["components/tecnico/", "leitura do equipamento"], ["lib/tecnico/", "leitura do equipamento"], ["lib/execucao/", "leitura do equipamento"],
  ["lib/checklist/", "leitura do equipamento"], ["components/checklist/", "leitura do equipamento"], ["components/config/formularios/", "leitura do equipamento"],
  ["lib/ia/", "leitura do equipamento; a IA também entende o jeito de falar da pessoa"], ["lib/formularios/", "leitura do equipamento"], ["lib/relatorio-os/", "leitura do equipamento"], ["components/desempenho/", "métrica do mês"], ["lib/desempenho/", "métrica do mês"],
  ["lib/metricas-app/", "métrica de uso do app"], ["app/api/tecnico/metricas/", "métrica de uso do app"], ["components/marketing/", "leitura do equipamento"], ["app/(publico)/(institucional)/", "texto institucional"],
];

/** Arquivos com frase certa. O número é exato: mudou a contagem, confira se a frase nova é de leitura ou de Obras. */
const ARQUIVOS: Record<string, { n: number; motivo: string }> = {
  "app/(dashboard)/orcamentos/[id]/page.tsx": { n: 1, motivo: "orçamento cobrado pela obra" },
  "app/api/publico/relatorios/[token]/aprovar/route.ts": { n: 1, motivo: "registro interno do servidor, não chega à tela" },
  "components/cadastros/editores/checklist-tipo.tsx": { n: 4, motivo: "item de checklist com a leitura do equipamento" },
  "components/config/prazos-aviso-client.tsx": { n: 2, motivo: "leitura do equipamento fora da faixa" },
  "components/os/ficha/formulario-respostas.tsx": { n: 1, motivo: "leitura do equipamento no formulário" },
  "components/os/ja-feita/relato.tsx": { n: 1, motivo: "leitura do equipamento no relato do serviço já feito" },
  "components/os/os-relatorios.tsx": { n: 2, motivo: "leitura do equipamento fora do esperado" },
  "lib/alertas/pendencias.ts": { n: 2, motivo: "cobrança em Obras" },
  "lib/cadastros/vinculos.ts": { n: 2, motivo: "cobrança em Obras" },
  "lib/climatizacao/biblioteca/servicos.ts": { n: 10, motivo: "leitura do equipamento (temperatura, corrente, pressão) na descrição do serviço" },
  "lib/contratos/materiais-campo.ts": { n: 1, motivo: "texto gravado e comparado pela rotina; a tela usa textoDaPendencia" },
  "lib/email-templates.ts": { n: 3, motivo: "e-mail da cobrança em Obras" },
  "lib/email-variaveis.ts": { n: 2, motivo: "e-mail da cobrança em Obras" },
  "lib/exportacao/completa.ts": { n: 1, motivo: "medição de uso do assistente, na lista do que não é exportado" },
  "lib/financeiro-server.ts": { n: 2, motivo: "motivo gravado e comparado no cancelamento, e registro interno do servidor" },
  "lib/financeiro/conta-receber-gestao.ts": { n: 1, motivo: "cobrança em Obras" },
  "lib/financeiro/parcelas-server.ts": { n: 1, motivo: "histórico da obra" },
  "lib/financeiro/reabertura-server.ts": { n: 1, motivo: "histórico da obra" },
  "lib/navegacao/configuracoes.ts": { n: 1, motivo: "palavra de busca: quem procura por medição acha Faturar o mês" },
  "lib/navegacao/opcoes-config.ts": { n: 1, motivo: "leitura do equipamento fora da faixa" },
  "lib/os/ja-feita/leitura.ts": { n: 1, motivo: "leitura do equipamento, na instrução para a IA" },
  "lib/perfis/explicacoes.ts": { n: 1, motivo: "permissão de Obras" },
  "lib/permissoes.ts": { n: 1, motivo: "rótulo da ação em Obras; no Financeiro vale rotuloDaAcao" },
  "lib/pmoc-relatorio-mensal-pdf.ts": { n: 1, motivo: "leitura do equipamento no relatório" },
  "lib/prazos/cumprimento.ts": { n: 2, motivo: "medida do prazo de atendimento" },
  "lib/publico/textos-do-link.ts": { n: 2, motivo: "aviso do link da medição de Obras" },
  "lib/relatorios-operacional/formularios-server.ts": { n: 1, motivo: "leitura do equipamento no relatório" },
  "lib/whatsapp/comando/ja-feito.ts": { n: 1, motivo: "leitura do equipamento dita na conversa, no aviso do que não foi lançado" },
};

/** Todo texto do arquivo (literal, modelo e texto do JSX), sem comentário, importação nem chave de objeto */
function textos(arquivo: string): { linha: number; texto: string }[] {
  const src = readFileSync(path.join(RAIZ, arquivo), "utf8");
  if (!TERMO.test(src)) return [];
  const sf = ts.createSourceFile(arquivo, src, ts.ScriptTarget.Latest, true, arquivo.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const saida: { linha: number; texto: string }[] = [];
  const andar = (n: ts.Node) => {
    if (ts.isImportDeclaration(n)) return;
    const texto = ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isJsxText(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n) ? n.text : null;
    if (texto && TERMO.test(texto)) saida.push({ linha: sf.getLineAndCharacterOfPosition(n.getStart()).line + 1, texto: texto.replace(/\s+/g, " ").trim() });
    ts.forEachChild(n, andar);
  };
  andar(sf);
  return saida;
}

describe("medição só em Obras e na leitura do equipamento", () => {
  const achados = arquivosDaLinguagem().filter((f) => !AREAS.some(([p]) => f.startsWith(p)))
    .map((f) => [f, textos(f)] as const).filter(([, t]) => t.length > 0);

  it("nenhum texto novo com medição ou boletim fora da lista (use fatura; docs/glossario.md)", () => {
    const fora = achados.filter(([f, t]) => t.length > (ARQUIVOS[f]?.n ?? 0)).flatMap(([f, t]) => t.map((x) => `${f}:${x.linha} ${x.texto.slice(0, 90)}`));
    expect(fora).toEqual([]);
  });

  it("cada exceção tem o motivo e a contagem exata", () => {
    const n = Object.fromEntries(achados.map(([f, t]) => [f, t.length]));
    for (const [f, e] of Object.entries(ARQUIVOS)) {
      expect(existsSync(path.join(RAIZ, f)), f).toBe(true);
      expect(e.motivo.length, f).toBeGreaterThan(10);
      expect(n[f] ?? 0, f).toBe(e.n);
    }
  });
});

describe("os nomes que valem", () => {
  it("a permissão do Financeiro é Faturamento de contratos; a de Obras continua Medições", () => {
    expect(rotuloPermissao(["financeiro", "medicoes"])).toBe("Financeiro › Faturamento de contratos");
    expect(rotuloPermissao(["projetos", "medicoes"])).toBe("Obras › Medições");
    const financeiro = MODULOS.find((m) => m.id === "financeiro")!;
    expect(financeiro.acoes).toContain("medicoes"); // a chave gravada no perfil não muda
    expect(financeiro.acoes.map((a) => rotuloDaAcao("financeiro", a))).not.toContain("Medições");
  });

  it("o documento e a nota dizem Fatura, sem o prefixo do banco", () => {
    expect(numeroFatura("MED-0021")).toBe("0021");
    expect(rotuloDocumentoMedicao({ numero: "MED-0021", avulsa: false })).toBe("Fatura 0021");
    expect(referenciaNota({ numero: "MED-0021", avulsa: false })).toBe("Fatura nº 0021");
  });

  it("o líder da equipe tem o mesmo nome no app, na conversa e nas ocorrências", () => {
    expect([NOME_ENCARREGADO, ROTULO_PAPEL.ENCARREGADO]).toEqual(["Líder da equipe", "Líder da equipe"]);
    expect(Object.values(NOME_PAPEL)).toEqual(["líder da equipe", "para o líder da equipe"]);
  });

  it("a IA entende o jeito de falar da pessoa e responde com o termo da tela", () => {
    const instrucoes = readFileSync(path.join(RAIZ, "lib/ia/assistente.ts"), "utf8");
    expect(instrucoes).toContain("laudo (relatório da OS), medição (fatura da OS ou do contrato), gás (fluido refrigerante), encarregado (líder da equipe)");
    expect(instrucoes).toContain("dados_laudo_os");
  });
});
