/**
 * REEMBOLSO PRONTO PARA PAGAR — as regras puras: a configuração (padrão e leitura tolerante), o DIA do reembolso em
 * cada regra ("junto com o salário", dia da semana, a cada N dias, na aprovação), os limites, os dados de pagamento
 * (validação, máscara, trilha, destino) e os sinais de atenção.
 */
import { describe, expect, it } from "vitest";
import {
  agrupaReembolsos, avisoDoLimite, descricaoQuando, diaDoReembolso, excessoDoLimite, lerReembolsoConfig, REEMBOLSO_PADRAO, reembolsoConfigSchema, textoPrevisao,
} from "@/lib/reembolso/config";
import {
  dadosPagamentoSchema, deduzirTipo, destinoDoColaborador, mascararChave, mascararConta, mudancasDosDados, normalizarChavePix, paraGravar, podeVerDadosPagamento, resumoDestino,
  type DadosDoColaborador,
} from "@/lib/reembolso/pagamento";
import { dentroDaJornada, distanciaAteOs, momentoNaAtividade, semSinalDeAtencao, sinaisDaDespesa, textoMomento, type EntradaSinais } from "@/lib/reembolso/sinais";
import { vencimentoDoItem } from "@/lib/folha/financeiro";
import { montarPermissoes, pode } from "@/lib/permissoes";

const cfg = (j: Record<string, unknown> = {}) => lerReembolsoConfig(j);

describe("a configuração", () => {
  it("nula ou lixo = o padrão: sem limites, foto obrigatória, junto com o salário no 5º dia útil, PIX", () => {
    for (const j of [null, undefined, "x", 3, [], {}]) {
      const c = lerReembolsoConfig(j);
      expect(c).toEqual({ ...REEMBOLSO_PADRAO, limites: {} });
    }
    expect(REEMBOLSO_PADRAO).toMatchObject({ quando: "SALARIO", salario: { tipo: "DIA_UTIL", dia: 5 }, exigeFoto: true, exigeOs: false, formaPagamento: "PIX" });
  });
  it("lê o que vale e descarta o resto (dia útil > 20, N fora da faixa, limite zero ou negativo)", () => {
    const c = lerReembolsoConfig({
      quando: "DIA_SEMANA", diaSemana: 3, salario: { tipo: "DIA_UTIL", dia: 25 }, nDias: 0, base: "2027-02-30x", antecedenciaDias: 99,
      limites: { COMBUSTIVEL: { porDespesa: 150, porDia: -1 }, PEDAGIO: { porDespesa: 0 }, XXX: { porDespesa: 10 } }, exigeOs: true, exigeFoto: false, formaPagamento: "BOLETO",
    });
    expect(c.quando).toBe("DIA_SEMANA");
    expect(c.diaSemana).toBe(3);
    expect(c.salario).toEqual({ tipo: "DIA_UTIL", dia: 5 });
    expect([c.nDias, c.base, c.antecedenciaDias]).toEqual([15, "2027-01-01", 3]);
    expect(c.limites).toEqual({ COMBUSTIVEL: { porDespesa: 150, porDia: null } });
    expect([c.exigeOs, c.exigeFoto, c.formaPagamento]).toEqual([true, false, "PIX"]);
  });
  it("o schema da tela recusa o que não vale", () => {
    const ok = { ...REEMBOLSO_PADRAO, limites: {} };
    expect(reembolsoConfigSchema.safeParse(ok).success).toBe(true);
    expect(reembolsoConfigSchema.safeParse({ ...ok, salario: { tipo: "DIA_UTIL", dia: 21 } }).success).toBe(false);
    expect(reembolsoConfigSchema.safeParse({ ...ok, nDias: 0 }).success).toBe(false);
    expect(reembolsoConfigSchema.safeParse({ ...ok, limites: { COMBUSTIVEL: { porDespesa: 0, porDia: null } } }).success).toBe(false);
    expect(reembolsoConfigSchema.safeParse({ ...ok, extra: 1 }).success).toBe(false);
  });
});

describe("o dia do reembolso", () => {
  it("junto com o salário (5º dia útil): o próximo pagamento a pelo menos 3 dias", () => {
    const c = cfg();
    // nov/2026: 5º dia útil = 06/11 (sex); dez/2026: 07/12 (seg)
    expect(diaDoReembolso(c, "2026-11-02")).toBe("2026-11-06"); // 4 dias antes: entra neste
    expect(diaDoReembolso(c, "2026-11-04")).toBe("2026-12-07"); // a 2 dias: fica para o seguinte
    expect(diaDoReembolso(c, "2026-11-28")).toBe("2026-12-07");
    expect(diaDoReembolso({ ...c, antecedenciaDias: 0 }, "2026-11-06")).toBe("2026-11-06");
    expect(diaDoReembolso({ ...c, salario: { tipo: "DIA_FIXO", dia: 10 } }, "2026-11-28")).toBe("2026-12-10");
    // dia fixo 31 em fevereiro: o último dia
    expect(diaDoReembolso({ ...c, salario: { tipo: "DIA_FIXO", dia: 31 }, antecedenciaDias: 0 }, "2027-02-01")).toBe("2027-02-28");
    // virada do ano
    expect(diaDoReembolso(c, "2026-12-30")).toBe("2027-01-07"); // 1º/01 é sexta: o 5º dia útil é 07/01 (feriado não entra, como nas comissões)
  });
  it("com a Folha no financeiro configurada, vale o dia do salário dela, com sábado, feriado e mês trabalhado; o dia próprio não conta", () => {
    const cfg = { ...REEMBOLSO_PADRAO, salario: { tipo: "DIA_FIXO" as const, dia: 25 } };
    const quinto = { mes: "SEGUINTE" as const, tipo: "UTIL" as const, dia: 5 };
    // 5/12/2026 é sábado: conta no prazo do salário e o banco antecipa para a sexta
    expect(diaDoReembolso(cfg, "2026-11-20", quinto)).toBe("2026-12-04");
    expect(diaDoReembolso(cfg, "2026-11-20", quinto)).toBe(vencimentoDoItem("2026-11", quinto));
    // a menos de 3 dias do pagamento, vai para o mês seguinte
    expect(diaDoReembolso(cfg, "2026-12-03", quinto)).toBe(vencimentoDoItem("2026-12", quinto));
    // salário pago no próprio mês trabalhado
    const noMes = { mes: "MESMO" as const, tipo: "DIA" as const, dia: 30 };
    expect(diaDoReembolso(cfg, "2026-11-20", noMes)).toBe("2026-11-30");
    expect(diaDoReembolso(cfg, "2026-11-29", noMes)).toBe("2026-12-30");
    expect(descricaoQuando(cfg, quinto)).toBe("Junto com o salário: 5º dia útil do mês seguinte");
    // sem a folha, segue o dia informado
    expect(diaDoReembolso(cfg, "2026-11-20", null)).toBe("2026-11-25");
  });

  it("dia da semana: o próximo, respeitando a antecedência", () => {
    const c = cfg({ quando: "DIA_SEMANA", diaSemana: 5, antecedenciaDias: 0 }); // sexta
    expect(diaDoReembolso(c, "2026-11-25")).toBe("2026-11-27"); // qua → sex
    expect(diaDoReembolso(c, "2026-11-27")).toBe("2026-11-27"); // na própria sexta, sem antecedência
    expect(diaDoReembolso({ ...c, antecedenciaDias: 3 }, "2026-11-25")).toBe("2026-12-04");
  });
  it("a cada N dias, a partir da data-base", () => {
    const c = cfg({ quando: "A_CADA_N_DIAS", nDias: 15, base: "2026-11-01", antecedenciaDias: 0 });
    expect(diaDoReembolso(c, "2026-10-20")).toBe("2026-11-01"); // antes da base: a base
    expect(diaDoReembolso(c, "2026-11-01")).toBe("2026-11-01");
    expect(diaDoReembolso(c, "2026-11-02")).toBe("2026-11-16");
    expect(diaDoReembolso(c, "2026-11-28")).toBe("2026-12-01");
  });
  it("na aprovação: hoje, e não agrupa; os outros agrupam", () => {
    expect(diaDoReembolso(cfg({ quando: "NA_APROVACAO", antecedenciaDias: 10 }), "2026-11-28")).toBe("2026-11-28");
    expect([agrupaReembolsos(cfg()), agrupaReembolsos(cfg({ quando: "DIA_SEMANA" })), agrupaReembolsos(cfg({ quando: "A_CADA_N_DIAS" })), agrupaReembolsos(cfg({ quando: "NA_APROVACAO" }))])
      .toEqual([true, true, true, false]);
  });
  it("os textos: a regra e o que o app mostra", () => {
    expect(descricaoQuando(cfg())).toBe("Junto com o salário: 5º dia útil do mês seguinte");
    expect(descricaoQuando(cfg({ quando: "DIA_SEMANA", diaSemana: 5 }))).toBe("Toda sexta-feira");
    expect(descricaoQuando(cfg({ quando: "DIA_SEMANA", diaSemana: 6 }))).toBe("Toda sábado");
    expect(textoPrevisao({ dia: "2026-12-07", tipo: "AGRUPADO", pagoEm: null, quando: "SALARIO" })).toBe("Reembolso previsto para 07/12 (com o salário)");
    expect(textoPrevisao({ dia: "2026-12-04", tipo: "AGRUPADO", pagoEm: null, quando: "DIA_SEMANA" })).toBe("Reembolso previsto para 04/12");
    expect(textoPrevisao({ dia: "2026-11-30", tipo: "ANTECIPADO", pagoEm: null, quando: "SALARIO" })).toBe("Reembolso antecipado para 30/11");
    expect(textoPrevisao({ dia: "2026-12-07", tipo: "AGRUPADO", pagoEm: "2026-12-05", quando: "SALARIO" })).toBe("Reembolsado em 05/12");
    expect(textoPrevisao({ dia: null, tipo: null, pagoEm: null, quando: "SALARIO" })).toBeNull();
  });
});

describe("os limites (avisam, não bloqueiam)", () => {
  const c = cfg({ limites: { COMBUSTIVEL: { porDespesa: 200, porDia: 300 } } });
  it("por despesa e por dia (com as outras do mesmo dia e categoria), em centavos", () => {
    expect(excessoDoLimite(c, { categoria: "COMBUSTIVEL", valor: 200, doDia: 0 })).toEqual({ porDespesa: null, porDia: null });
    expect(excessoDoLimite(c, { categoria: "COMBUSTIVEL", valor: 200.01, doDia: 0 })).toEqual({ porDespesa: 200, porDia: null });
    expect(excessoDoLimite(c, { categoria: "COMBUSTIVEL", valor: 150, doDia: 150 })).toEqual({ porDespesa: null, porDia: null });
    expect(excessoDoLimite(c, { categoria: "COMBUSTIVEL", valor: 150, doDia: 150.01 })).toEqual({ porDespesa: null, porDia: 300 });
    expect(excessoDoLimite(c, { categoria: "PEDAGIO", valor: 9999, doDia: 9999 })).toEqual({ porDespesa: null, porDia: null });
  });
  it("o aviso do app", () => {
    // g4-25: curto, sem explicação no meio da tela
    expect(avisoDoLimite("COMBUSTIVEL", { porDespesa: 200, porDia: null })).toBe("Acima do limite de R$ 200,00.");
    expect(avisoDoLimite("COMBUSTIVEL", { porDespesa: null, porDia: 300 })).toBe("Acima do limite do dia, de R$ 300,00.");
    expect(avisoDoLimite("COMBUSTIVEL", { porDespesa: null, porDia: null })).toBeNull();
  });
});

const colab = (o: Partial<DadosDoColaborador> = {}): DadosDoColaborador => ({
  nome: "Ana Lima", cpf: "529.982.247-25", pixTipo: null, pixChave: null, banco: null, agencia: null, conta: null, contaTipo: null, titularNome: null, titularDocumento: null, ...o,
});

describe("os dados de pagamento", () => {
  it("a chave PIX pelo tipo (normalizada) e inválida = null", () => {
    expect(normalizarChavePix("CPF", "529.982.247-25")).toBe("52998224725");
    expect(normalizarChavePix("CPF", "111.111.111-11")).toBeNull();
    expect(normalizarChavePix("CNPJ", "11.222.333/0001-81")).toBe("11222333000181");
    expect(normalizarChavePix("EMAIL", " Ana@Frivo.Test ")).toBe("ana@frivo.test");
    expect(normalizarChavePix("EMAIL", "ana@")).toBeNull();
    expect(normalizarChavePix("TELEFONE", "(31) 98888-0101")).toBe("+5531988880101");
    expect(normalizarChavePix("TELEFONE", "+55 31 98888-0101")).toBe("+5531988880101");
    expect(normalizarChavePix("TELEFONE", "(31) 3333-0101")).toBeNull(); // fixo
    expect(normalizarChavePix("ALEATORIA", "123E4567-E89B-12D3-A456-426614174000")).toBe("123e4567-e89b-12d3-a456-426614174000");
    expect(normalizarChavePix("ALEATORIA", "123")).toBeNull();
  });
  it("o schema da ficha: PIX com tipo e chave; conta com banco, agência e conta; titular com nome e documento", () => {
    const erro = (d: object) => dadosPagamentoSchema.safeParse(d).error?.issues.map((i) => `${i.path[0]}: ${i.message}`) ?? [];
    expect(erro({ pixTipo: "CPF", pixChave: "529.982.247-25" })).toEqual([]);
    expect(erro({ pixTipo: "CPF" })).toEqual(["pixChave: Informe a chave PIX."]);
    expect(erro({ pixChave: "x@y.com" })).toEqual(["pixTipo: Escolha o tipo da chave."]);
    expect(erro({ pixTipo: "CPF", pixChave: "123" })).toEqual(["pixChave: CPF inválido: confira os dígitos."]);
    expect(erro({ banco: "341" })).toEqual(["agencia: Banco, agência e conta vão juntos.", "conta: Banco, agência e conta vão juntos."]);
    expect(erro({ banco: "341", agencia: "1234", conta: "12345-6", contaTipo: "CORRENTE" })).toEqual([]);
    expect(erro({ banco: "341", agencia: "12a", conta: "12345-6" })[0]).toMatch(/^agencia/);
    expect(erro({ titularNome: "Pai" })).toEqual(["titularDocumento: O titular vai com o nome e o CPF/CNPJ."]);
    expect(erro({ titularNome: "Pai", titularDocumento: "123" })).toEqual(["titularDocumento: CPF ou CNPJ do titular inválido: confira os dígitos."]);
  });
  it("o destino: PIX primeiro (o padrão), a conta sem PIX; a transferência primeiro quando a empresa prefere; sem nada = null", () => {
    expect(destinoDoColaborador(colab())).toBeNull();
    const pix = colab({ pixTipo: "EMAIL", pixChave: "Ana@Frivo.test" });
    expect(destinoDoColaborador(pix)).toEqual({ forma: "PIX", pix: { tipo: "EMAIL", chave: "ana@frivo.test" }, titular: { nome: "Ana Lima", documento: "52998224725" } });
    const ambos = colab({ pixTipo: "EMAIL", pixChave: "ana@frivo.test", banco: "341", agencia: "1234", conta: "12345-6", contaTipo: "POUPANCA" });
    expect(destinoDoColaborador(ambos)!.forma).toBe("PIX");
    expect(destinoDoColaborador(ambos, "TRANSFERENCIA")!.forma).toBe("TRANSFERENCIA");
    expect(destinoDoColaborador(colab({ banco: "341", agencia: "1234", conta: "12345-6" }))!.forma).toBe("TRANSFERENCIA");
    // a chave antiga da admissão, sem tipo: deduzida (CPF, e-mail, aleatória)
    expect(destinoDoColaborador(colab({ pixChave: "529.982.247-25" }))!.pix).toEqual({ tipo: "CPF", chave: "52998224725" });
    expect(deduzirTipo("31988880101")).toBeNull(); // celular sem tipo é ambíguo
    // o titular de outra pessoa
    expect(destinoDoColaborador(colab({ pixTipo: "CPF", pixChave: "52998224725", titularNome: "José Lima", titularDocumento: "111.444.777-35" }))!.titular).toEqual({ nome: "José Lima", documento: "11144477735" });
  });
  it("máscaras e o resumo (inteiro só para quem pode ver)", () => {
    expect(mascararChave("CPF", "52998224725")).toBe("***.982.247-**");
    expect(mascararChave("EMAIL", "ana@frivo.test")).toBe("an***@frivo.test");
    expect(mascararChave("TELEFONE", "+5531988880101")).toBe("(**) *****-0101");
    expect(mascararChave("ALEATORIA", "123e4567-e89b-12d3-a456-426614174000")).toBe("123e…4000");
    expect(mascararChave(null, null)).toBe("(sem)");
    expect(mascararConta("12345-6")).toBe("****3456");
    const d = destinoDoColaborador(colab({ pixTipo: "CPF", pixChave: "52998224725" }));
    expect(resumoDestino(d)).toBe("PIX (CPF) ***.982.247-** · titular Ana Lima");
    expect(resumoDestino(d, false)).toBe("PIX (CPF) 52998224725 · titular Ana Lima");
    expect(resumoDestino(null)).toBe("Sem dados de pagamento");
  });
  it("a trilha: mascarada; trocar a chave avisa, cadastrar a primeira não", () => {
    const novo = paraGravar(dadosPagamentoSchema.parse({ pixTipo: "EMAIL", pixChave: "ana@frivo.test" }));
    const primeira = mudancasDosDados(colab(), novo);
    expect(primeira).toEqual({ detalhes: ["Chave PIX: (sem) → an***@frivo.test"], pixTrocado: false });
    const troca = mudancasDosDados(colab({ pixTipo: "CPF", pixChave: "52998224725" }), novo);
    expect(troca).toEqual({ detalhes: ["Chave PIX: ***.982.247-** → an***@frivo.test"], pixTrocado: true });
    expect(troca.detalhes.join()).not.toContain("52998224725");
    // a mesma chave (com outra pontuação) não é troca
    expect(mudancasDosDados(colab({ pixTipo: "CPF", pixChave: "529.982.247-25" }), paraGravar(dadosPagamentoSchema.parse({ pixTipo: "CPF", pixChave: "52998224725" })))).toEqual({ detalhes: [], pixTrocado: false });
    const conta = mudancasDosDados(colab(), paraGravar(dadosPagamentoSchema.parse({ banco: "341", agencia: "1234", conta: "12345-6" })));
    expect(conta.detalhes).toEqual(["Banco: (sem) → 341", "Agência: (sem) → 1234", "Conta: (sem) → ****3456"]);
  });
  it("quem vê: Fluxo de caixa ou Custo de pessoal; o administrador sempre", () => {
    expect(podeVerDadosPagamento(montarPermissoes({ financeiro: ["visualizar", "fluxoCaixa"] }))).toBe(true);
    expect(podeVerDadosPagamento(montarPermissoes({ financeiro: ["visualizar", "folha"] }))).toBe(true);
    expect(podeVerDadosPagamento(montarPermissoes({ financeiro: ["visualizar"], equipes: ["visualizar", "gerenciar"] }))).toBe(false);
    expect(podeVerDadosPagamento(null, "ADMIN")).toBe(true);
    // a permissão nova de antecipar: ninguém herda; o administrador sempre
    expect(pode(montarPermissoes({ financeiro: ["visualizar", "fluxoCaixa"] }), "financeiro", "anteciparReembolso")).toBe(false);
    expect(pode(null, "financeiro", "anteciparReembolso", "ADMIN")).toBe(true);
  });
});

const BR = (dia: string, hora: string) => new Date(`${dia}T${hora}:00-03:00`);
const base = (o: Partial<EntradaSinais> = {}): EntradaSinais => ({
  temOs: true, lancadaEm: BR("2026-11-25", "10:00"), data: "2026-11-25",
  atividade: { iniciadaEm: BR("2026-11-25", "09:00"), concluidaEm: BR("2026-11-25", "12:00"), pausas: [] },
  jornada: [{ dias: ["SEG", "TER", "QUA", "QUI", "SEX"], entrada: "08:00", saida: "17:00", intervaloInicio: null, intervaloFim: null }],
  excesso: { porDespesa: null, porDia: null }, duplicadas: 0, diasAtrasoSinal: 7, clienteReembolsa: false, temFoto: true, ...o,
});
const ids = (e: EntradaSinais) => sinaisDaDespesa(e).map((s) => s.id);

describe("os sinais de atenção", () => {
  it("nenhum na despesa comum: entra na aprovação em massa", () => {
    expect(ids(base())).toEqual([]);
    expect(semSinalDeAtencao(sinaisDaDespesa(base()))).toBe(true);
  });
  it("cada sinal no seu caso", () => {
    expect(ids(base({ temOs: false, atividade: null }))).toEqual(["SEM_OS"]);
    expect(ids(base({ temFoto: false }))).toEqual(["SEM_FOTO"]);
    expect(ids(base({ excesso: { porDespesa: 200, porDia: 300 } }))).toEqual(["ACIMA_LIMITE", "ACIMA_LIMITE_DIA"]);
    expect(ids(base({ duplicadas: 1 }))).toEqual(["POSSIVEL_DUPLICADA"]);
    expect(ids(base({ lancadaEm: BR("2026-12-02", "10:00") }))).toEqual(["LANCADA_DEPOIS"]); // 7 dias depois
    expect(ids(base({ lancadaEm: BR("2026-12-01", "10:00") }))).toEqual([]); // 6
    expect(ids(base({ clienteReembolsa: true }))).toEqual(["CLIENTE_REEMBOLSA"]);
    expect(semSinalDeAtencao(sinaisDaDespesa(base({ clienteReembolsa: true })))).toBe(false);
  });
  it("fora do horário: longe da atividade (mais de 2 h) E fora da jornada; sem jornada não acusa", () => {
    expect(ids(base({ lancadaEm: BR("2026-11-25", "22:00") }))).toEqual(["FORA_HORARIO"]);
    expect(ids(base({ lancadaEm: BR("2026-11-25", "18:30") }))).toEqual([]); // na folga da jornada (17:00 + 2 h)
    expect(ids(base({ lancadaEm: BR("2026-11-29", "10:00"), data: "2026-11-29", atividade: null }))).toEqual(["FORA_HORARIO"]); // domingo, sem atividade
    expect(ids(base({ lancadaEm: BR("2026-11-25", "22:00"), jornada: [] }))).toEqual([]);
    expect(dentroDaJornada(BR("2026-11-25", "22:00"), [])).toBeNull();
  });
  it("onde a hora cai na atividade, com o texto", () => {
    const a = { iniciadaEm: BR("2026-11-25", "09:00"), concluidaEm: BR("2026-11-25", "12:00"), pausas: [{ inicio: BR("2026-11-25", "10:30"), fim: BR("2026-11-25", "11:00"), motivo: "Almoço" }] };
    expect(textoMomento(momentoNaAtividade(BR("2026-11-25", "10:00"), a))).toBe("Lançada durante a atividade");
    expect(textoMomento(momentoNaAtividade(BR("2026-11-25", "10:45"), a))).toBe("Lançada numa pausa da atividade (Almoço)");
    expect(textoMomento(momentoNaAtividade(BR("2026-11-25", "07:00"), a))).toBe("Lançada 2 h antes do início da atividade");
    expect(textoMomento(momentoNaAtividade(BR("2026-11-25", "12:40"), a))).toBe("Lançada 40 min depois da conclusão da atividade");
    expect(momentoNaAtividade(BR("2026-11-25", "10:00"), { ...a, iniciadaEm: null }).tipo).toBe("SEM_REGISTRO");
    // pausa aberta: dali em diante é pausa
    expect(momentoNaAtividade(BR("2026-11-25", "11:30"), { ...a, concluidaEm: null, pausas: [{ inicio: BR("2026-11-25", "11:00"), fim: null, motivo: "Peça" }] }).tipo).toBe("PAUSA");
  });
  it("a distância até a OS só com as duas posições", () => {
    expect(distanciaAteOs({ lat: null, lng: null }, { lat: -19.9, lng: -43.9 })).toBeNull();
    expect(distanciaAteOs({ lat: -19.9, lng: -43.9 }, { lat: null, lng: -43.9 })).toBeNull();
    expect(Math.round(distanciaAteOs({ lat: -19.9, lng: -43.9 }, { lat: -19.91, lng: -43.9 })! * 1000)).toBe(1112);
  });
});

describe("comCentroConfigurado (Configurações › Despesas e reembolso; caçada C-6)", () => {
  it("o centro configurado e inativado aparece, marcado; ativo ou nenhum: a lista dos ativos como está", async () => {
    const { comCentroConfigurado } = await import("@/lib/reembolso/config");
    const ativos = [{ id: "a", nome: "Campo" }];
    expect(comCentroConfigurado(ativos, { id: "x", nome: "Obras" })).toEqual([{ id: "a", nome: "Campo" }, { id: "x", nome: "Obras (inativo)" }]);
    expect(comCentroConfigurado(ativos, { id: "a", nome: "Campo" })).toEqual(ativos);
    expect(comCentroConfigurado(ativos, null)).toEqual(ativos);
  });
});
