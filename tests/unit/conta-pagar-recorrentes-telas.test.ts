/**
 * DESPESAS RECORRENTES — P2 (telas): as regras puras que o formulário usa e as guardas das telas.
 *
 *  - o formulário abre com a frequência mensal, o dia do vencimento e o início sugerido;
 *  - o TÉRMINO escolhido manda só os campos dele: data manda a competência final, "N ocorrências"
 *    manda o número, "sem data" não manda nenhum dos dois (o servidor recusa os dois juntos);
 *  - uma regra que já existe volta inteira para o formulário e sai dele igual (ida e volta);
 *  - tudo que o formulário monta passa pela MESMA validação que a rota usa (validarRegra);
 *  - guardas: toda rota que mexe na regra exige "Financeiro › fluxo de caixa"; a tela de regras
 *    exige só visualizar para abrir, e esconde as ações de quem não pode mexer.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  ATALHOS_REPETICAO, anosDoSeletor, atalhoDaRegra, corpoDaRecorrencia, formDaRegra, formRecorrenciaDoVencimento, formRecorrenciaInicial,
  previaDaRegra, textoRepeticao, validarRegra, type FormRecorrencia,
} from "@/lib/financeiro/conta-pagar-recorrencia";

const RAIZ = path.resolve(__dirname, "../..");
const ler = (rel: string) => readFileSync(path.join(RAIZ, rel), "utf8");
const existe = (rel: string) => existsSync(path.join(RAIZ, rel));

describe("o formulário da despesa recorrente (regras puras)", () => {
  it("abre mensal, com o dia do vencimento e o início sugerido (mês corrente se o dia ainda não passou)", () => {
    const antes = formRecorrenciaInicial({ ano: 2026, mes: 11, dia: 5 }, 10);
    expect([antes.passoMeses, antes.diaVencimento, antes.inicioMes, antes.inicioAno]).toEqual(["1", "10", "11", "2026"]);
    // dia já passou: começa no mês seguinte
    const depois = formRecorrenciaInicial({ ano: 2026, mes: 11, dia: 20 }, 10);
    expect([depois.inicioMes, depois.inicioAno]).toEqual(["12", "2026"]);
    // dezembro vira janeiro do ano que vem
    expect(formRecorrenciaInicial({ ano: 2026, mes: 12, dia: 20 }, 10).inicioAno).toBe("2027");
    // sem dia escolhido, o dia de hoje
    expect(formRecorrenciaInicial({ ano: 2026, mes: 11, dia: 7 }).diaVencimento).toBe("7");
    // nasce sempre com fim (P4): 12 vezes, e com valor fixo
    expect([antes.termino, antes.fimAno, antes.ocorrencias, antes.valorEstimado]).toEqual(["OCORRENCIAS", "", "12", false]);
  });

  it("QA-51: ligar 'Repetir' com o vencimento digitado: o 1º vencimento é ele e o dia do mês sai dele", () => {
    const hoje = { ano: 2026, mes: 12, dia: 8 };
    const f = formRecorrenciaDoVencimento(hoje, "2026-12-15");
    expect([f.diaVencimento, f.inicioMes, f.inicioAno, f.passoMeses, f.termino]).toEqual(["15", "12", "2026", "1", "OCORRENCIAS"]);
    // dia que já passou neste mês: vale o digitado, não pula para o mês seguinte
    expect([formRecorrenciaDoVencimento(hoje, "2026-12-03").inicioMes, formRecorrenciaDoVencimento(hoje, "2026-12-03").diaVencimento]).toEqual(["12", "3"]);
    // sem data, ou data inválida: o padrão de sempre (hoje)
    expect(formRecorrenciaDoVencimento(hoje, "")).toEqual(formRecorrenciaInicial(hoje));
    expect(formRecorrenciaDoVencimento(hoje, "2026-13-40")).toEqual(formRecorrenciaInicial(hoje));
  });

  it("o término escolhido manda SÓ os campos dele", () => {
    const base = formRecorrenciaInicial({ ano: 2026, mes: 11, dia: 1 }, 10);
    const padrao = corpoDaRecorrencia(base);
    expect([padrao.fimAno, padrao.fimMes, padrao.ocorrencias]).toEqual([null, null, 12]);
    expect(validarRegra({ ...padrao, descricao: "Aluguel", valor: 100 }, { comFim: true })).toBeNull();
    // a regra nova sem o número não passa (sempre com fim, P4)
    expect(validarRegra({ ...padrao, ocorrencias: null, descricao: "Aluguel", valor: 100 }, { comFim: true })).toBe("Término: de 2 a 120 ocorrências.");
    expect(validarRegra({ ...padrao, ocorrencias: 121, descricao: "Aluguel", valor: 100 })).toBe("Término: de 2 a 120 ocorrências.");

    // a pessoa preencheu a data, depois trocou para "N ocorrências": a data NÃO vai junto
    const confuso: FormRecorrencia = { ...base, termino: "OCORRENCIAS", fimAno: "2027", fimMes: "12", ocorrencias: "6" };
    const porNumero = corpoDaRecorrencia(confuso);
    expect([porNumero.fimAno, porNumero.fimMes, porNumero.ocorrencias]).toEqual([null, null, 6]);
    expect(validarRegra({ ...porNumero, descricao: "Aluguel", valor: 100 })).toBeNull();

    // e o contrário (só nas regras antigas): por data, o número fica de fora; na regra nova, por data não passa
    const porData = corpoDaRecorrencia({ ...confuso, termino: "DATA" });
    expect([porData.fimAno, porData.fimMes, porData.ocorrencias]).toEqual([2027, 12, null]);
    expect(validarRegra({ ...porData, descricao: "Aluguel", valor: 100 })).toBeNull();
    expect(validarRegra({ ...porData, descricao: "Aluguel", valor: 100 }, { comFim: true })).toBe("Término: de 2 a 120 ocorrências.");
  });

  it("os atalhos e o 'Personalizar…' escrevem o PASSO, e é ele que vai para a rota", () => {
    const base = formRecorrenciaInicial({ ano: 2026, mes: 11, dia: 1 }, 10);
    // a tela não guarda uma "frequência" paralela ao passo: seria uma segunda verdade
    expect(corpoDaRecorrencia({ ...base, passoMeses: "3" }).passoMeses).toBe(3);
    expect(corpoDaRecorrencia({ ...base, passoMeses: "12" }).passoMeses).toBe(12);
    expect(corpoDaRecorrencia({ ...base, passoMeses: "7" }).passoMeses).toBe(7);
    // e cada atalho do seletor é a regra inteira: passo + número de ocorrências (nenhum sem fim)
    for (const a of ATALHOS_REPETICAO) {
      const corpo = corpoDaRecorrencia({ ...base, passoMeses: String(a.passoMeses), termino: "OCORRENCIAS", ocorrencias: String(a.ocorrencias) });
      expect([corpo.passoMeses, corpo.ocorrencias], a.id).toEqual([a.passoMeses, a.ocorrencias]);
      expect(atalhoDaRegra({ ...corpo }), a.id).toBe(a.id);
      expect(a.rotulo, a.id).not.toMatch(/sem data/);
    }
  });

  it("uma regra que já existe volta inteira para o formulário e sai dele igual (ida e volta)", () => {
    const regra = {
      passoMeses: 3, diaVencimento: 15, ajusteDiaNaoUtil: "POSTERGAR",
      inicioAno: 2026, inicioMes: 11, fimAno: 2027, fimMes: 6, ocorrencias: null, situacao: "ATIVA", valorEstimado: true,
    };
    // a regra antiga "até jun/2027", trimestral desde nov/2026, volta como o número que dá o mesmo fim: nov, fev, mai = 3
    const form = formDaRegra(regra);
    expect([form.passoMeses, form.termino, form.ocorrencias, form.valorEstimado]).toEqual(["3", "OCORRENCIAS", "3", true]);
    const volta = corpoDaRecorrencia(form);
    expect(volta).toMatchObject({
      passoMeses: 3, diaVencimento: 15, ajusteDiaNaoUtil: "POSTERGAR",
      inicioAno: 2026, inicioMes: 11, fimAno: null, fimMes: null, ocorrencias: 3, valorEstimado: true,
    });
    // a sem fim volta com o número vazio: a tela pede o término
    expect(formDaRegra({ ...regra, fimAno: null, fimMes: null }).ocorrencias).toBe("");
    // passo que não é atalho nenhum volta inteiro e o seletor mostra "Personalizar…"
    expect(atalhoDaRegra({ ...regra, passoMeses: 5 })).toBe("CUSTOM");
    expect(corpoDaRecorrencia(formDaRegra({ ...regra, passoMeses: 5 })).passoMeses).toBe(5);
    expect(textoRepeticao({ passoMeses: 5, ocorrencias: 8 })).toBe("A cada 5 meses, 8 vezes");
    expect(textoRepeticao({ passoMeses: 1 })).toBe("Todo mês, sem data para terminar");
    // término por número volta como número
    expect(formDaRegra({ ...regra, fimAno: null, fimMes: null, ocorrencias: 12 }).termino).toBe("OCORRENCIAS");
  });

  it("o que o formulário monta é recusado pela MESMA validação da rota quando está errado", () => {
    const base = formRecorrenciaInicial({ ano: 2026, mes: 11, dia: 1 }, 10);
    const com = (f: Partial<FormRecorrencia>, extra: object = {}) =>
      validarRegra({ ...corpoDaRecorrencia({ ...base, ...f }), descricao: "Aluguel", valor: 100, ...extra });
    expect(com({ diaVencimento: "0" })).toBe("Dia de vencimento: de 1 a 31.");
    expect(com({ diaVencimento: "32" })).toBe("Dia de vencimento: de 1 a 31.");
    expect(com({ passoMeses: "0" })).toBe("Repetir a cada: de 1 a 60 meses.");
    expect(com({ passoMeses: "61" })).toBe("Repetir a cada: de 1 a 60 meses.");
    expect(com({}, { valor: 0 })).toBe("Informe o valor de cada ocorrência.");
    expect(com({}, { descricao: "  " })).toBe("Descreva a despesa (ex.: Aluguel do galpão).");
    // término antes do início (regra antiga por data)
    expect(com({ termino: "DATA", fimAno: "2026", fimMes: "10" })).toBe("O término não pode ser antes do início. Confira as datas.");
    // o mês do término sem o ano (meio preenchido) não passa
    expect(com({ termino: "DATA", fimMes: "12", fimAno: "" })).toBe("Término: de 2 a 120 ocorrências.");
    expect(com({ ocorrencias: "0" })).toBe("Término: de 2 a 120 ocorrências.");
  });

  it("o seletor de competência oferece do ano corrente até cinco à frente", () => {
    expect(anosDoSeletor(2026)).toEqual([2026, 2027, 2028, 2029, 2030, 2031]);
  });
});

describe("guardas das telas da despesa recorrente", () => {
  it("toda rota que MEXE na regra exige Financeiro › fluxo de caixa; ler exige só visualizar", () => {
    const rotas: [string, string[]][] = [
      ["app/api/contas-pagar/recorrencias/route.ts", ['exigirPermissao("financeiro", "visualizar")', 'exigirPermissao("financeiro", "fluxoCaixa")']],
      ["app/api/contas-pagar/recorrencias/[id]/route.ts", ['exigirPermissao("financeiro", "visualizar")', 'exigirPermissao("financeiro", "fluxoCaixa")']],
      ["app/api/contas-pagar/recorrencias/[id]/acao/route.ts", ['exigirPermissao("financeiro", "fluxoCaixa")']],
      ["app/api/contas-pagar/[id]/pular/route.ts", ['exigirPermissao("financeiro", "fluxoCaixa")']],
      ["app/api/contas-pagar/[id]/tornar-recorrente/route.ts", ['exigirPermissao("financeiro", "fluxoCaixa")']],
    ];
    for (const [arquivo, exigencias] of rotas) {
      const src = ler(arquivo);
      for (const e of exigencias) expect(src, arquivo).toContain(e);
      // nenhuma rota de escrita deixa passar com só visualizar
      if (!arquivo.endsWith("acao/route.ts")) continue;
      expect(src, arquivo).not.toContain('"visualizar"');
    }
  });

  it("a rota que cria a regra passa pela validação da casa, sempre com fim; o fornecedor é opcional (P4, como a Nova despesa)", () => {
    const src = ler("app/api/contas-pagar/recorrencias/route.ts");
    expect(src).toContain("validarRegra(d, { comFim: true })");
    expect(src).not.toContain("Escolha o favorecido: um fornecedor ou um colaborador.");
    // a empresa da sessão manda em tudo (multiempresa)
    expect(src).toContain("guard.session.user.empresaId");
  });

  it("não existe tela de regras: a repetição mora dentro da conta", () => {
    expect(existe("app/(dashboard)/financeiro/contas-pagar/recorrentes/page.tsx"), "a tela foi removida").toBe(false);
    expect(existe("components/financeiro/recorrentes-view.tsx")).toBe(false);
    for (const arq of ["components/financeiro/contas-pagar-view.tsx", "components/financeiro/conta-pagar-acoes.tsx", "components/financeiro/detalhe/detalhe-conta-pagar.tsx"]) {
      expect(ler(arq), arq).not.toContain("contas-pagar/recorrentes");
    }
  });

  it("cancelar uma conta repetida pergunta o alcance, e 'esta e as próximas' encerra a regra", () => {
    const src = ler("components/financeiro/recorrencia-da-conta.tsx");
    // não é a confirmação de sempre: é uma escolha de até onde vai
    expect(src).toContain('escopo === "ESTA_E_PROXIMAS"');
    expect(src).toContain('acao: "ENCERRAR"');
    // a partir da conta escolhida; "só esta" vai pela rota de pular. Cancelada, nunca apagada
    expect(src).toContain("contaId: conta.id");
    expect(src).toContain("/pular");
    expect(src).not.toMatch(/method: "DELETE"/);
    // D12 (05/12): o modal de cancelar pede o motivo nas duas; a que se repete pergunta também o alcance
    expect(ler("components/financeiro/conta-pagar-acoes.tsx")).toContain("{conta.recorrenciaId ? (\n          <CancelarComAlcance");
  });

  it("a prévia mostra todas as ocorrências da regra (e o horizonte quando não tem fim)", () => {
    const base = { passoMeses: 1, diaVencimento: 10, ajusteDiaNaoUtil: "MANTER", inicioAno: 2026, inicioMes: 11 };
    const hoje = { ano: 2026, mes: 11 };
    expect(previaDaRegra({ ...base, ocorrencias: 4, descricao: "Aluguel", valor: 100 }, hoje)).toHaveLength(4);
    expect(previaDaRegra({ ...base, fimAno: 2027, fimMes: 2, descricao: "Aluguel", valor: 100 }, hoje)).toHaveLength(4);
    // sem término, o horizonte rolante: é o que o sistema abre de uma vez
    expect(previaDaRegra({ ...base, descricao: "Aluguel", valor: 100 }, hoje)).toHaveLength(13);
    // com término, TODAS — mesmo as que passam do horizonte (o Zé pediu a regra inteira)
    expect(previaDaRegra({ ...base, ocorrencias: 24, descricao: "Aluguel", valor: 100 }, hoje)).toHaveLength(24);
    expect(previaDaRegra({ ...base, fimAno: 2029, fimMes: 4, descricao: "Aluguel", valor: 100 }, hoje)).toHaveLength(30);
    expect(previaDaRegra({ ...base, passoMeses: 3, ocorrencias: 8, descricao: "Aluguel", valor: 100 }, hoje)).toHaveLength(8);
    const primeira = previaDaRegra({ ...base, ocorrencias: 2, descricao: "Aluguel", valor: 100 }, hoje)[0];
    expect(primeira.descricao).toBe("Aluguel — nov/2026");
    expect(primeira.valor).toBe(100);
  });

  it("a conta gerada continua independente: a lista e o detalhe só MOSTRAM o vínculo", () => {
    const view = ler("components/financeiro/contas-pagar-view.tsx");
    expect(view).toContain("data-selo-recorrente");
    expect(view).toContain("data-selo-estimado");
    // o filtro de origem tem a repetição (P6: "REPETICAO"; o "RECORRENTE" de antes vale igual), e o servidor é quem filtra
    expect(view).toContain("ORIGENS_PAGAR.map");
    const lista = ler("lib/financeiro/lista-pagar.ts");
    expect(lista).toContain('case "REPETICAO": return { recorrenciaId: { not: null } };');
    expect(lista).toContain('RECORRENTE: "REPETICAO"');
    // "Manual" exclui as que se repetem (senão elas apareceriam como manuais)
    expect(lista).toMatch(/case "MANUAL"[\s\S]*recorrenciaId: null/);
  });

  it("o cron diário empurra o horizonte das recorrentes junto com o dos contratos", () => {
    const cron = ler("app/api/cron/faturar-contratos/route.ts");
    expect(cron).toContain("rolarHorizonteDeRecorrentes()");
    expect(cron).toContain("CRON_SECRET");
  });
});
