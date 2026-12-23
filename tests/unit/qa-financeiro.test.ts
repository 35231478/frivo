/**
 * Defeitos da sessão de QA (docs/varredura/qa.md, dono Financeiro):
 *  - DOC-32/DOC-41: o relatório mostra a data da EXECUÇÃO (as horas do app), não a da criação nem a agendada;
 *  - QA-17: "OS OS-1226" (prefixo dobrado) e "0 resposta(s)";
 *  - QA-19: rota pública não devolve o detalhe interno da validação;
 *  - QA-25: chamado pelo QR pede ao menos um contato;
 *  - QA-30: o local e a data repetidos no QR e no portal;
 *  - QA-04 (parte da medição): OS sem nada a cobrar não oferece "Gerar medição" nem "Emitir NFS-e".
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { z } from "zod";
import { horasReais, minutosRegistrados, textoPeriodoExecucao, textoQuandoFeita } from "@/lib/relatorio-os/horas";
import { substituirVariaveis, substituirVariaveisHtml } from "@/lib/email-templates";
import { montarMensagem, DADOS_EXEMPLO } from "@/lib/relatorio-envio/regras";
import { fraseDaValidacao } from "@/lib/publico/erro-validacao";
import { partesNovas, partesSemRepetir } from "@/lib/publico/local";

const RAIZ = path.resolve(__dirname, "../..");
const ler = (f: string) => readFileSync(path.join(RAIZ, f), "utf8");
const txt = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();

/** OS-1226 do QA: criada e agendada em 04/12 09:00; executada em 07/12 das 21:14 às 21:30 (Brasília) */
const ATIV = {
  id: "a1", titulo: "Manutenção preventiva", criadoEm: "2026-12-04T12:00:00.000Z", dataAgendada: "2026-12-04T12:00:00.000Z", duracaoMin: 120,
  iniciadaEm: "2026-12-08T00:14:00.000Z", concluidaEm: "2026-12-08T00:30:00.000Z", avisosCliente: [], pausas: [],
  resumo: null, respostas: [], tecnico: { nome: "Carlos Dias" },
};

describe("DOC-32/DOC-41: a data é a da execução", () => {
  it("o texto do card: dia e horas reais; sem hora real, o agendado dito como agendado", () => {
    expect(textoQuandoFeita(horasReais(ATIV))).toBe("07/12/2026, das 21:14 às 21:30");
    expect(textoQuandoFeita(horasReais({ ...ATIV, concluidaEm: null }))).toBe("07/12/2026, início às 21:14");
    // concluída pelo escritório (sem início no app): o dia e a hora em que foi concluída, nunca o agendado
    expect(textoQuandoFeita(horasReais({ ...ATIV, iniciadaEm: null }))).toBe("07/12/2026, concluída às 21:30");
    expect(textoQuandoFeita(horasReais({ ...ATIV, iniciadaEm: null, concluidaEm: null }))).toBe("Agendada para 04/12/2026");
    expect(textoQuandoFeita(horasReais({ ...ATIV, iniciadaEm: null, concluidaEm: null, dataAgendada: null }))).toBeNull();
  });

  it("o período: do primeiro ao último dia com hora real, com 'a' (sem seta); sem hora real, nenhum", () => {
    const outra = { ...ATIV, iniciadaEm: "2026-12-10T12:00:00.000Z", concluidaEm: "2026-12-10T13:00:00.000Z" };
    expect(textoPeriodoExecucao([horasReais(ATIV)])).toBe("07/12/2026");
    expect(textoPeriodoExecucao([horasReais(ATIV), horasReais(outra)])).toBe("07/12/2026 a 10/12/2026");
    expect(textoPeriodoExecucao([horasReais({ ...ATIV, iniciadaEm: null })])).toBe("07/12/2026");
    expect(textoPeriodoExecucao([horasReais({ ...ATIV, iniciadaEm: null, concluidaEm: null })])).toBeNull();
  });

  it("as horas: as registradas no app (sem pausas), não a duração planejada", () => {
    expect(minutosRegistrados([horasReais(ATIV)])).toBe(16);
    expect(minutosRegistrados([horasReais({ ...ATIV, iniciadaEm: null, concluidaEm: null })])).toBeNull();
  });

  const empresa = { nome: "Polar Climatização", cnpj: "11111111000111" };
  const cliente = { nome: "Clínica Vitta", cpfCnpj: "22222222000122" };

  it("relatório da OS (link do relatório): o card da atividade diz quando foi feita", async () => {
    const { RelatorioDocumento } = await import("@/components/relatorio/relatorio-documento");
    const h = renderToStaticMarkup(createElement(RelatorioDocumento, {
      relatorio: { numero: "REL-1", tipo: "MANUTENCAO", status: "RASCUNHO", mesReferencia: 12, anoReferencia: 2026, valorFinanceiro: 0, observacao: null, criadoEm: "2026-12-08T00:40:00.000Z" },
      empresa, os: { numero: "OS-1226", descricao: "", criadoEm: ATIV.criadoEm, cliente, atividades: [ATIV] }, equipamentos: [],
    } as any));
    const card = txt(h.match(/data-quando-feita[^>]*>([^<]*)</)![1]);
    expect(card).toBe("07/12/2026, das 21:14 às 21:30 · Carlos Dias");
    expect(card).not.toContain("04/12/2026");
  });

  it("relatório consolidado (medição): período e horas da execução; sem hora registrada, o tile de horas não sai", async () => {
    const { RelatorioGeralDocumento } = await import("@/components/relatorio/relatorio-geral-documento");
    const montar = (atividades: object[]) => renderToStaticMarkup(createElement(RelatorioGeralDocumento, {
      relatorio: { numero: "REL-2", tipo: "MANUTENCAO", mesReferencia: 12, anoReferencia: 2026, criadoEm: "2026-12-08T00:40:00.000Z" },
      empresa, os: { numero: "OS-1226", criadoEm: ATIV.criadoEm, cliente, atividades }, equipamentos: [],
    } as any));
    const h = montar([ATIV]);
    expect(txt(h.match(/<p data-periodo-execucao="true">(.*?)<\/p>/)![1])).toBe("Período de execução: 07/12/2026");
    expect(h).not.toContain("→");
    expect(txt(h.match(/data-horas-trabalho="true">(.*?)<\/div>/)![1])).toBe("0,3 horas de trabalho");
    const semHora = montar([{ ...ATIV, iniciadaEm: null, concluidaEm: null }]);
    expect(semHora).not.toContain("data-periodo-execucao");
    expect(semHora).not.toContain("data-horas-trabalho");
  });

  it("a aba Relatórios da OS (escritório) usa as mesmas horas reais, não criadoEm nem a duração planejada", () => {
    const rota = ler("app/api/ordens/[id]/relatorios/route.ts");
    expect(rota).toContain("quando: textoQuandoFeita(h), tempoMin: h.duracaoMin");
    expect(rota).toContain("periodo: textoPeriodoExecucao(horasDe)");
    expect(rota).not.toMatch(/periodoInicio|a\.criadoEm\)\.getTime/);
    const tela = ler("components/os/os-relatorios.tsx");
    expect(tela).not.toContain("→");
    expect(tela).not.toMatch(/formatarDataHora\(a\.criadoEm\)|duracao\(a\.duracaoMin\)/);
  });
});

describe("QA-17: 'OS OS-1226' e '0 resposta(s)'", () => {
  it("o modelo 'OS {{numero_os}}' com o número 'OS-1226' sai uma vez só; número puro ganha o 'OS'", () => {
    const tpl = "Confirme o serviço da OS {{numero_os}} — {{empresa_nome}}";
    expect(substituirVariaveis(tpl, { numero_os: "OS-1226", empresa_nome: "Polar" })).toBe("Confirme o serviço da OS-1226 — Polar");
    expect(substituirVariaveis(tpl, { numero_os: "4471", empresa_nome: "Polar" })).toBe("Confirme o serviço da OS 4471 — Polar");
    expect(substituirVariaveisHtml("A OS <strong>{{numero_os}}</strong>", { numero_os: "OS-1226" })).toBe("A <strong>OS-1226</strong>");
    // o modelo que a empresa já gravou continua valendo
    const msg = montarMensagem(null, { ...DADOS_EXEMPLO, numero_os: "OS-1226" });
    expect(msg).toContain("OS-1226 · Manutenção preventiva");
    expect(msg).not.toContain("OS OS-");
  });

  it("o rodapé do relatório da OS e o contador de respostas", () => {
    // DOC-09: o número da OS só no cabeçalho único, sob o rótulo "Ordem de serviço Nº" (nada de "OS OS-1226")
    const doc = ler("components/relatorio/relatorio-os-documento.tsx");
    // parte 15: o rótulo vem do idioma do relatório (em português, "Ordem de serviço")
    expect(doc).toContain("rotulo={t.ordemServico} numero={d.numeroOs}");
    expect(ler("lib/relatorio-os/idioma.ts")).toContain('ordemServico: "Ordem de serviço"');
    expect(doc).not.toMatch(/OS \{d\.numeroOs\}/);
    const tela = ler("components/os/os-relatorios.tsx");
    expect(tela).not.toContain("resposta(s)");
    expect(tela).toContain('{a.respostas > 0 && <span className="flex items-center gap-1" data-respostas-atividade>');
    expect(tela).toContain('{a.respostas === 1 ? "resposta" : "respostas"}');
  });
});

describe("QA-19: a rota pública responde só a frase", () => {
  const schema = z.object({ nome: z.string().min(3, "Nome completo é obrigatório"), cpf: z.string().refine((v) => v.length === 11, "CPF inválido") });

  it("a frase escrita no schema; campo faltando, a frase padrão; nunca o detalhe do zod", () => {
    expect(fraseDaValidacao(schema.safeParse({ nome: "Jo", cpf: "1" }).error!, "Dados inválidos. Confira os campos e tente de novo.")).toBe("Nome completo é obrigatório");
    expect(fraseDaValidacao(schema.safeParse({}).error!, "Dados de aprovação inválidos")).toBe("Dados de aprovação inválidos");
  });

  it("nenhuma rota pública (aprovar orçamento, medição, relatório; chamado do QR) devolve 'detalhes' do zod", () => {
    for (const f of [
      "app/api/publico/orcamentos/[token]/aprovar/route.ts", "app/api/publico/medicoes/[token]/aprovar/route.ts",
      "app/api/publico/relatorios/[token]/aprovar/route.ts", "app/api/qr/[token]/chamado/route.ts",
    ]) {
      const s = ler(f);
      expect(s, f).not.toMatch(/flatten\(\)|erroDeValidacao/);
      expect(s, f).toContain("erroValidacaoPublica(parsed.error");
    }
  });
});

describe("QA-25: chamado pelo QR pede ao menos um contato", () => {
  it("a rota recusa o anônimo sem e-mail e sem telefone; o logado no portal já é conhecido", () => {
    const s = ler("app/api/qr/[token]/chamado/route.ts");
    expect(s).toContain("if (!logado && !d.email?.trim() && !d.telefone?.trim()) {");
    expect(s).toContain('"Informe um e-mail ou um telefone para a equipe responder."');
  });
});

describe("QA-30: o local e a data uma vez só", () => {
  it("cada nome uma vez, sem olhar caixa nem acento; o que já apareceu antes não repete", () => {
    expect(partesSemRepetir(["Matriz", "Recepção", "recepcao ", null, ""])).toEqual(["Matriz", "Recepção"]);
    expect(partesNovas(["Matriz"], ["Recepção", "Recepção"]).join(" · ")).toBe("Recepção");
    expect(partesNovas(["Split laboratório"], ["Laboratório", "Laboratório"])).toEqual(["Laboratório"]);
    expect(partesNovas(["Laboratório"], ["laboratório"])).toEqual([]);
  });

  it("o QR não repete a próxima manutenção que o cartão do PMOC já mostra", () => {
    expect(ler("components/public/qr-publico-client.tsx")).toContain("{dados.proxima && dados.proxima.data !== dados.pmoc?.proxima && (");
  });
});

describe("QA-04 (parte da medição): OS sem nada a cobrar", () => {
  it("a página calcula o 'nada a cobrar' e a tela esconde 'Gerar medição' e 'Emitir NFS-e'", () => {
    const pagina = ler("app/(dashboard)/ordens/[id]/page.tsx");
    expect(pagina).toContain("const nadaACobrar = os.status === \"CONCLUIDA\" && !fatura && (");
    const detalhe = ler("components/os/os-detalhe.tsx");
    expect(detalhe).toContain('os.status === "CONCLUIDA" && !os.nadaACobrar && pode("financeiro", "medicoes")');
    expect(detalhe).toContain('os.status === "CONCLUIDA" && !os.nadaACobrar && temFinanceiro && modulos.tem("fiscal")');
    expect(ler("components/os/os-relatorios.tsx")).toContain("{podeGerarMedicao && !nadaACobrar && (");
    expect(ler("components/os/os-financeiro.tsx")).toContain("data-nada-a-cobrar-contrato");
  });
});
