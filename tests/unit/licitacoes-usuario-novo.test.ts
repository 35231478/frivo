/**
 * Licitações de ponta a ponta como usuário novo (Polar, dados fictícios): o que o roteiro no navegador achou e foi
 * corrigido.
 *  1. Habilitação sem o módulo Documentos da empresa: o caminho para ligar.
 *  2. Certidão vencida, que vence antes da sessão ou que falta: Renovar ou Cadastrar, direto em Documentos da empresa.
 *  3. Encerrar como ganha sugeria o valor da planilha, não o nosso menor lance; o saldo da ata seguia com o da planilha.
 *  4. Ganhou vira obra: Gerar obra já preenchida e a obra vinculada à licitação (como o contrato).
 *  5. A proposta impressa chamava o número do edital de "Proposta nº".
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { LINK_LIGAR_DOCUMENTOS, acaoDoDocumento } from "@/lib/licitacoes/habilitacao";
import { valorFinalDosLances, valorFinalPorRepartir } from "@/lib/licitacoes/planilha";
import { TITULO_OBRA_MAX, obraDaLicitacao } from "@/lib/licitacoes/obra";

const ler = (f: string) => readFileSync(path.resolve(__dirname, "../..", f), "utf8");

describe("1. habilitação sem o módulo Documentos da empresa", () => {
  it("o link leva a Configurações › Empresa › Módulos, só para quem gerencia as configurações", () => {
    expect(LINK_LIGAR_DOCUMENTOS).toBe("/configuracoes?aba=empresa&secao=modulos");
    const f = ler("components/licitacoes/ficha/aba-habilitacao.tsx");
    expect(f).toContain("usePodeGerenciarConfig()");
    expect(f).toMatch(/\{podeLigar && <> <Link href=\{LINK_LIGAR_DOCUMENTOS\}[^>]*data-ligar-documentos>Ligar o módulo<\/Link>/);
  });
});

describe("2. certidão vencida ou faltando: a ação na própria exigência", () => {
  const doc = { id: "d1" };
  it("vencida e vence antes da sessão: Renovar o documento", () => {
    expect(acaoDoDocumento({ situacao: "VENCIDA", tipoDocumento: "CND_FEDERAL", documento: doc })).toEqual({ rotulo: "Renovar", href: "/documentos-empresa?renovar=d1" });
    expect(acaoDoDocumento({ situacao: "VENCE_ANTES", tipoDocumento: "CRF_FGTS", documento: doc })).toEqual({ rotulo: "Renovar", href: "/documentos-empresa?renovar=d1" });
  });
  it("falta: Cadastrar já no tipo", () => {
    expect(acaoDoDocumento({ situacao: "FALTA", tipoDocumento: "BALANCO", documento: null })).toEqual({ rotulo: "Cadastrar", href: "/documentos-empresa?novo=BALANCO" });
  });
  it("em dia, conferida à mão, ou sem tipo de documento (atestado): nenhuma ação", () => {
    expect(acaoDoDocumento({ situacao: "ATENDIDA", tipoDocumento: "CNDT", documento: doc })).toBeNull();
    expect(acaoDoDocumento({ situacao: "CONFERIDA", tipoDocumento: "CNDT", documento: doc })).toBeNull();
    expect(acaoDoDocumento({ situacao: "FALTA", tipoDocumento: null, documento: null })).toBeNull();
  });
  it("Documentos da empresa abre o cadastro ou a renovação pedida na URL, uma vez, e limpa o pedido", () => {
    const t = ler("components/documentos-empresa/documentos-tela.tsx");
    expect(t).toContain('const pedidoUrl = sp.get("novo") ?? sp.get("renovar");');
    expect(t).toMatch(/if \(podeCriar && tipo && TIPOS_DOCUMENTO\.some\(\(t\) => t\.id === tipo\)\) novo\(tipo\);/);
    expect(t).toContain("else if (podeCriar && doc) renovar(doc);");
    expect(t).toContain("navegar({ novo: null, renovar: null });");
  });
});

describe("3. encerrar como ganha: o valor é o do nosso menor lance", () => {
  it("o menor lance nosso; lances do concorrente não contam; sem lance nosso, null", () => {
    const lances = [
      { valor: 53170.56, nosso: true }, { valor: 52000, nosso: false }, { valor: 49900, nosso: true }, { valor: 49400, nosso: true }, { valor: 48000, nosso: false },
    ];
    expect(valorFinalDosLances(lances)).toBe(49400);
    expect(valorFinalDosLances([{ valor: 50000, nosso: false }])).toBeNull();
    expect(valorFinalDosLances([])).toBeNull();
  });
  it("o Encerrar da ficha sugere esse valor", () => {
    expect(ler("components/licitacoes/ficha/aba-disputa.tsx")).toContain("<FormEncerrar l={{ ...l, valorProposta: valorFinalDosLances(f.lances) ?? l.valorProposta }}");
  });
  it("ganha por valor diferente da planilha, sem repartir: avisa; repartido ou igual: não", () => {
    const base = { etapa: "GANHA", valorProposta: 49400, totalProposta: 53170.56, itens: [{ precoFinal: null }, { precoFinal: null }] };
    expect(valorFinalPorRepartir(base)).toBe(true);
    expect(valorFinalPorRepartir({ ...base, itens: [{ precoFinal: 61.0 }, { precoFinal: null }] })).toBe(false);
    expect(valorFinalPorRepartir({ ...base, valorProposta: 53170.56 })).toBe(false);
    expect(valorFinalPorRepartir({ ...base, etapa: "DISPUTA" })).toBe(false);
    expect(valorFinalPorRepartir({ ...base, itens: [] })).toBe(false);
    const e = ler("components/licitacoes/ficha/aba-execucao.tsx");
    expect(e).toContain("data-valor-por-repartir");
    expect(e).toContain("Reparta nas linhas para o saldo conferir.");
  });
});

describe("4. ganhou vira obra", () => {
  const l = { numero: "PE 12/2027", objeto: "Manutenção de 40 splits", clienteId: "c1", valorProposta: 49400, responsavelId: "u1", ataAssinadaEm: "2027-02-20", ataValidaAte: "2028-02-19" };
  it("a obra já preenchida: título com o número, cliente, valor ganho, período da ata e o responsável", () => {
    expect(obraDaLicitacao(l)).toEqual({
      titulo: "PE 12/2027: Manutenção de 40 splits", descricao: null, clienteId: "c1", unidadeId: null, responsavelId: "u1",
      dataInicio: "2027-02-20", dataFim: "2028-02-19", valorFechado: 49400,
    });
  });
  it("título longo cabe no limite da obra; sem valor, a obra fica sem valor fechado", () => {
    const o = obraDaLicitacao({ ...l, objeto: "x".repeat(400), valorProposta: null, ataAssinadaEm: null, ataValidaAte: null });
    expect(o.titulo.length).toBe(TITULO_OBRA_MAX);
    expect(o.titulo.endsWith("…")).toBe(true);
    expect(o.valorFechado).toBeNull();
    expect([o.dataInicio, o.dataFim]).toEqual([null, null]);
  });
  it("a Execução mostra Gerar obra e o vínculo; a rota guarda a obra só com Obras › Visualizar", () => {
    const e = ler("components/licitacoes/ficha/aba-execucao.tsx");
    expect(e).toContain("{f.veObras && podeCriarObra && !f.obra && (");
    expect(e).toContain("data-gerar-obra");
    expect(e).toContain("data-vincular-obra");
    expect(e).toContain('acao({ acao: "obra", projetoId: e.target.value }, "Obra vinculada.")');
    const r = ler("app/api/licitacoes/[id]/ficha/route.ts");
    expect(r).toMatch(/case "obra":\n\s+if \(!\(await veObras\(u\)\)\) throw new ErroLicitacao\("Sem permissão para ver obras\. Fale com o administrador\.", 403\);/);
    expect(ler("app/(dashboard)/licitacoes/[id]/page.tsx")).toContain('podeCriarObra={temObras && pode(u.permissoes, "projetos", "criar", u.role)}');
  });
  it("SQL só aditivo e idempotente", () => {
    const sql = ler("prisma/sql/2027-07-03_licitacao_obra.sql").split("\n").filter((x) => x.trim() && !x.startsWith("--")).join("\n");
    expect(sql).toBe("ALTER TABLE licitacoes ADD COLUMN IF NOT EXISTS projeto_id TEXT;");
    expect(ler("prisma/schema.prisma")).toContain('projetoId        String?   @map("projeto_id")');
  });
});

describe("5. proposta impressa", () => {
  it("o número no cabeçalho é o da licitação", () => {
    const p = ler("app/(impressao)/licitacoes/[id]/proposta/page.tsx");
    expect(p).toContain('<CabecalhoDocumento empresa={empresa} rotulo="Licitação" numero={l.numero} titulo="Proposta de preços" />');
    expect(p).not.toContain('rotulo="Proposta" numero={l.numero}');
  });
});

describe("6. valor final repartido: a proposta readequada não passa do lance", () => {
  it("PE 12/2027: ganha por R$ 49.400,00; arredondar ao mais próximo somava R$ 49.402,74", async () => {
    const { repartirValorFinal } = await import("@/lib/licitacoes/planilha");
    const linhas = [{ id: "a", quantidade: 480, preco: 65.64 }, { id: "b", quantidade: 120, preco: 123.72 }, { id: "c", quantidade: 6, preco: 1136.16 }];
    const r = repartirValorFinal(49400, linhas);
    expect([r.get("a"), r.get("b"), r.get("c")]).toEqual([60.98, 114.94, 1055.58]);
    const total = linhas.reduce((s, l) => s + r.get(l.id)! * l.quantidade, 0);
    expect(Math.round(total * 100) / 100).toBe(49396.68);
    expect(total).toBeLessThanOrEqual(49400);
  });
  it("valor exato não perde centavo por ponto flutuante; vazio e zero não repartem", async () => {
    const { repartirValorFinal } = await import("@/lib/licitacoes/planilha");
    expect(repartirValorFinal(6099, [{ id: "a", quantidade: 100, preco: 70 }]).get("a")).toBe(60.99);
    expect(repartirValorFinal(0, [{ id: "a", quantidade: 1, preco: 10 }]).size).toBe(0);
    expect(repartirValorFinal(100, []).size).toBe(0);
  });
});

describe("concordância do aviso de vínculo", () => {
  it("o contrato, a obra, ou os dois", () => {
    const e = readFileSync(path.resolve(__dirname, "../..", "components/licitacoes/ficha/aba-execucao.tsx"), "utf8");
    expect(e).toContain('Depois de gerar {f.veContratos && !f.contrato ? (f.veObras && !f.obra ? "o contrato ou a obra" : "o contrato") : "a obra"}, vincule aqui.');
    expect(e).not.toContain("Depois de gerar o {");
  });
});

describe("7. perdida guarda o motivo, e a ficha mostra a observação do resultado", () => {
  it("a observação gravada aparece no Resultado", () => {
    const d = readFileSync(path.resolve(__dirname, "../..", "components/licitacoes/ficha/aba-disputa.tsx"), "utf8");
    expect(d).toMatch(/\{l\.resultadoObs && \(\s+<div className="col-span-2 sm:col-span-4" data-resultado-obs>\s+<dt className="text-xs text-ink-muted">Observação<\/dt>/);
  });
});

describe("8. lista enquanto carrega (a 390 parecia vazia)", () => {
  it("mostra o carregando até os dados chegarem, em Abertas, Datas e Encerradas", () => {
    const t = readFileSync(path.resolve(__dirname, "../..", "components/licitacoes/licitacoes-tela.tsx"), "utf8");
    expect(t).toContain('{(aba === "datas" ? !todasDatas : !dados) && erroLista === null && (');
    expect(t).toContain('aria-busy="true" aria-label="Carregando as licitações" data-carregando-licitacoes');
  });
});
