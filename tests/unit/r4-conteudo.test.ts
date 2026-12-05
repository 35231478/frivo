/**
 * R4 (teste de campo 05/12): o CONTEÚDO do relatório da atividade, regras puras (dados fictícios).
 *  - título pelo tipo de serviço; CPF ou CNPJ conforme o caso; marcas padronizadas;
 *  - horas reais (chegada, início, fim, duração sem as pausas), nunca a hora agendada como início;
 *  - contagem sem zeros e escopo "atendidos N de M";
 *  - vistoria: sem faixas de antes e depois, sem contagem do checklist, resumo de defeitos;
 *  - higienização: produto e método, com o padrão da empresa quando a OS não informa;
 *  - fotos de item juntas sob o nome do item, sem repetir o nome embaixo de cada foto;
 *  - seções configuráveis; código de verificação; o texto do técnico por uma função só.
 */
import { describe, expect, it } from "vitest";
import { montarConteudoAtividade, type EntradaConteudoAtividade } from "@/lib/relatorio-os/conteudo-atividade";
import { modeloDoTipo, tituloDoRelatorio, higienizacaoDoRelatorio, higienizacaoSalva, valorModeloValido, MODELOS_RELATORIO, MODELOS_NA_TELA } from "@/lib/relatorio-os/modelos";
import { textoContagem, textoEscopo, situacaoValida } from "@/lib/relatorio-os/situacao";
import { horasReais, textoDuracao, textoHora } from "@/lib/relatorio-os/horas";
import { correcaoDoTexto, textoDoTecnico } from "@/lib/relatorio-os/texto-atividade";
import { faixasDeFotos, legendaNaFaixa, semAntesDepois } from "@/lib/relatorio-os/fotos";
import { CONFIG_RELATORIO_PADRAO, SECOES_ATIVIDADE, configRelatorioSchema, mesclarConfigRelatorio } from "@/lib/relatorio-os/config";
import { rotuloDocumento } from "@/lib/documento";
import { marcaPadronizada } from "@/lib/equipamento-descricao";
import { codigoVerificacao } from "@/lib/relatorio-atividade-link";
import type { BlocoEquipamento, FotoRelatorio } from "@/lib/relatorio-os/dados";

const IMG = (n: string) => `data:image/png;base64,${n}`;
const bloco = (id: string, x: Partial<BlocoEquipamento> = {}): BlocoEquipamento => ({
  id, local: { principal: `Sala ${id}`, complemento: null, unidade: "Bloco Sul" }, titulo: `Split ${id}`, descricao: `Split ${id}`,
  fabricante: "Agratto", tag: null, numeroSerie: null, checklist: [], observacoes: [],
  fotos: [
    { url: IMG("a"), legenda: "Antes do serviço", momento: "ANTES" },
    { url: IMG("d"), legenda: "Depois do serviço", momento: "DEPOIS" },
  ],
  resumoChecklist: { ok: 2, atencao: 0, naoSeAplica: 0, medicoes: 0, foraDaFaixa: 0 },
  checklistTipo: [{ atividade: "Vistoria", itens: [
    { texto: "Filtro", status: "OK", observacao: null, medicao: null, audio: false },
    { texto: "Dreno", status: "OK", observacao: null, medicao: null, audio: false },
  ] }],
  ...x,
});

const entrada = (x: Partial<EntradaConteudoAtividade> = {}): EntradaConteudoAtividade => ({
  tipoOs: { nome: "Vistoria técnica", modeloRelatorio: "VISTORIA" },
  atividade: { observacao: "Equipamentos da ala sul vistoriados.", dataAgendada: "2026-12-05T11:00:00Z" },
  cliente: { cpfCnpj: "45.723.174/0001-10", endereco: "Rua do Cliente", numero: "1", cidade: "Recife", estado: "PE" },
  unidade: { nome: "Bloco Sul", logradouro: "Av. da Localização", numero: "200", bairro: "Boa Vista", cidade: "Recife", estado: "PE", cep: "50000-000" },
  blocos: [bloco("1"), bloco("2", { situacao: "PARADO", necessidade: "Troca do compressor" }), bloco("3", { situacao: "COM_RESTRICAO" })],
  totalDaLocalizacao: 10,
  ...x,
});

describe("título pelo tipo de serviço", () => {
  it("o modelo dá o título; sem modelo, o nome do tipo (siglas ficam); sem tipo, 'Relatório de serviço'", () => {
    expect(tituloDoRelatorio("Vistoria técnica", modeloDoTipo("VISTORIA"))).toBe("Relatório de vistoria");
    expect(tituloDoRelatorio("Higienização", modeloDoTipo("HIGIENIZACAO"))).toBe("Relatório de higienização");
    expect(tituloDoRelatorio("Manutenção Preventiva PMOC", null)).toBe("Relatório de manutenção preventiva PMOC");
    expect(tituloDoRelatorio(null, null)).toBe("Relatório de serviço");
    expect(montarConteudoAtividade(entrada()).titulo).toBe("Relatório de vistoria");
  });
  it("preventiva, corretiva e instalação ficam só no modelo: sem tela, sem conteúdo (o tipo cai no padrão)", () => {
    for (const id of ["PREVENTIVA", "CORRETIVA", "INSTALACAO"] as const) {
      expect(MODELOS_RELATORIO[id].implementado).toBe(false);
      expect(MODELOS_RELATORIO[id].secoes.length).toBeGreaterThan(0);
      expect(modeloDoTipo(id)).toBeNull();
      expect(valorModeloValido(id)).toBe(false);
    }
    expect(MODELOS_NA_TELA.map((m) => m.id)).toEqual(["VISTORIA", "HIGIENIZACAO"]);
    expect(valorModeloValido(null)).toBe(true);
    expect(valorModeloValido("OUTRO")).toBe(false);
  });
});

describe("cliente, localização e marcas", () => {
  it("CPF ou CNPJ pelo documento (sem dígitos suficientes, pelo tipo de pessoa)", () => {
    expect(rotuloDocumento("123.456.789-09")).toBe("CPF");
    expect(rotuloDocumento("45.723.174/0001-10")).toBe("CNPJ");
    expect(rotuloDocumento("", "FISICA")).toBe("CPF");
    expect(rotuloDocumento("", "JURIDICA")).toBe("CNPJ");
    expect(rotuloDocumento("")).toBe("CPF/CNPJ");
    expect(montarConteudoAtividade(entrada({ cliente: { cpfCnpj: "12345678909" } })).documento).toEqual({ rotulo: "CPF", valor: "123.456.789-09" });
  });
  it("o endereço é o da LOCALIZAÇÃO atendida; sem endereço nela, o do cliente", () => {
    const c = montarConteudoAtividade(entrada());
    expect(c.localizacao.nome).toBe("Bloco Sul");
    expect(c.localizacao.endereco).toContain("Av. da Localização");
    expect(c.localizacao.endereco).not.toContain("Rua do Cliente");
    expect(montarConteudoAtividade(entrada({ unidade: { nome: "Sem endereço" } })).localizacao.endereco).toContain("Rua do Cliente");
  });
  it("marca padronizada: AGRATTO e agratto viram Agratto; sigla curta e grafia mista ficam", () => {
    expect(marcaPadronizada("AGRATTO")).toBe("Agratto");
    expect(marcaPadronizada("agratto")).toBe("Agratto");
    expect(marcaPadronizada("LG")).toBe("LG");
    expect(marcaPadronizada("McQuay")).toBe("McQuay");
    expect(marcaPadronizada("  SPRINGER   MIDEA ")).toBe("Springer Midea");
  });
});

describe("horas reais", () => {
  const base = { dataAgendada: "2026-12-05T11:00:00Z" };
  it("chegada (o 'Cheguei' do app), início, fim e duração sem as pausas", () => {
    const h = horasReais({
      ...base, iniciadaEm: "2026-12-05T12:10:00Z", concluidaEm: "2026-12-05T14:40:00Z",
      avisosCliente: [{ evento: "CHEGOU", registradoEm: "2026-12-05T12:02:00Z" }, { evento: "A_CAMINHO", registradoEm: "2026-12-05T11:30:00Z" }],
      pausas: [{ inicio: new Date("2026-12-05T13:00:00Z"), fim: new Date("2026-12-05T13:30:00Z") } as never],
    });
    expect([textoHora(h.chegada!, h.dia), textoHora(h.inicio!, h.dia), textoHora(h.fim!, h.dia)]).toEqual(["09:02", "09:10", "11:40"]);
    expect(h.duracaoMin).toBe(120);
    expect(textoDuracao(h.duracaoMin)).toBe("2 h");
  });
  it("sem o que o app grava, nada é inventado: sem chegada, sem início, sem fim, sem duração; o dia é o agendado", () => {
    const h = horasReais(base);
    expect([h.chegada, h.inicio, h.fim, h.duracaoMin]).toEqual([null, null, null, null]);
    expect(h.dia?.toISOString()).toBe("2026-12-05T11:00:00.000Z");
  });
  it("um 'Cheguei' depois do início não é a chegada desta visita; o fim em outro dia sai com o dia", () => {
    const h = horasReais({ iniciadaEm: "2026-12-05T12:00:00Z", concluidaEm: "2026-12-06T11:10:00Z", avisosCliente: [{ evento: "CHEGOU", registradoEm: "2026-12-05T15:00:00Z" }] });
    expect(h.chegada).toBeNull();
    expect(textoHora(h.fim!, h.dia)).toBe("06/12 08:10");
  });
});

describe("resumo no topo", () => {
  it("contagem sem zeros; escopo da localização", () => {
    expect(textoContagem({ atendidos: 3, comDefeito: 0, parados: 0 })).toBe("3 equipamentos atendidos");
    expect(textoContagem({ atendidos: 1, comDefeito: 1, parados: 1 })).toBe("1 equipamento atendido · 1 com defeito · 1 parado");
    expect(textoContagem({ atendidos: 0, comDefeito: 0, parados: 0 })).toBe("");
    expect(textoEscopo(3, 10)).toBe("Atendidos 3 de 10 equipamentos da localização");
    expect(textoEscopo(3, null)).toBeNull();
    expect(situacaoValida("PARADO")).toBe("PARADO");
    expect(situacaoValida("quebrado")).toBeNull();
  });
  it("a tabela curta por equipamento: ambiente, equipamento, situação e o que precisa", () => {
    const c = montarConteudoAtividade(entrada());
    expect(c.contagem).toBe("3 equipamentos atendidos · 2 com defeito · 1 parado");
    expect(c.escopo).toBe("Atendidos 3 de 10 equipamentos da localização");
    expect(c.linhas.map((l) => [l.ambiente, l.equipamento, l.situacao, l.necessidade])).toEqual([
      ["Sala 1", "Split 1", null, null], ["Sala 2", "Split 2", "PARADO", "Troca do compressor"], ["Sala 3", "Split 3", "COM_RESTRICAO", null],
    ]);
    expect([c.mostrarSituacao, c.mostrarNecessidade]).toEqual([true, true]);
    expect(c.relato).toBe("Equipamentos da ala sul vistoriados.");
  });
  it("quem acompanhou, a conclusão e o próximo passo; em branco, não aparecem", () => {
    const c = montarConteudoAtividade(entrada({ atividade: { acompanhanteNome: " Marta Nunes ", acompanhanteFuncao: "Zeladora", relatorioConclusao: "Dois equipamentos precisam de reparo.", relatorioProximoPasso: "Orçamento até 20/12." } }));
    expect(c.acompanhante).toEqual({ nome: "Marta Nunes", funcao: "Zeladora" });
    expect(c.conclusao).toEqual({ texto: "Dois equipamentos precisam de reparo.", proximoPasso: "Orçamento até 20/12." });
    const vazio = montarConteudoAtividade(entrada({ atividade: { acompanhanteNome: "  ", relatorioConclusao: "" } }));
    expect([vazio.acompanhante, vazio.conclusao]).toEqual([null, null]);
  });
  it("o texto do técnico sai por uma função só (o resumo montado pela máquina não entra)", () => {
    expect(textoDoTecnico({ observacao: "  Feito.  " })).toBe("Feito.");
    expect(textoDoTecnico({ observacao: null, resumo: "3 equipamentos, 13 fotos" } as never)).toBeNull();
  });
  it("o texto corrigido pelo escritório vale no lugar do original; igual ao original ou vazio não é correção", () => {
    expect(textoDoTecnico({ observacao: "Feito", relatorioTexto: " Feito o serviço. " })).toBe("Feito o serviço.");
    expect(textoDoTecnico({ observacao: "Feito", relatorioTexto: "  " })).toBe("Feito");
    expect(correcaoDoTexto("Feito", " Feito o serviço. ")).toBe("Feito o serviço.");
    expect(correcaoDoTexto(" Feito ", "Feito")).toBeNull();
    expect(correcaoDoTexto("Feito", "")).toBeNull();
    expect(correcaoDoTexto(null, "Escrito pelo escritório")).toBe("Escrito pelo escritório");
  });
});

describe("vistoria", () => {
  it("sem faixas de antes e depois, sem contagem do checklist, e o resumo de defeitos", () => {
    const c = montarConteudoAtividade(entrada({ blocos: [bloco("1"), bloco("2", { situacao: "PARADO", necessidade: "Troca do compressor" }), bloco("3", {
      checklistTipo: [{ atividade: "V", itens: [{ texto: "Dreno", status: "ATENCAO", observacao: "entupido", medicao: null, audio: false }] }],
    })] }));
    expect(c.modelo).toMatchObject({ id: "VISTORIA", antesDepois: false, contagemChecklist: false });
    for (const b of c.blocos) for (const f of b.fotos) { expect(f.momento ?? null).toBeNull(); expect(f.legenda).toBe(""); }
    expect(faixasDeFotos(c.blocos[0].fotos).map((f) => f.titulo)).toEqual(["Fotos"]);
    expect(c.defeitos?.map((d) => [d.equipamento, d.situacao, d.itens, d.necessidade])).toEqual([
      ["Split 2", "PARADO", [], "Troca do compressor"], ["Split 3", null, ["Dreno: entupido"], null],
    ]);
  });
  it("outro tipo mantém as faixas de antes e depois e não tem resumo de defeitos", () => {
    const c = montarConteudoAtividade(entrada({ tipoOs: { nome: "Corretiva", modeloRelatorio: null } }));
    expect(c.modelo).toBeNull();
    expect(c.defeitos).toBeNull();
    expect(faixasDeFotos(c.blocos[0].fotos).map((f) => f.titulo)).toEqual(["Antes do serviço", "Depois do serviço"]);
  });
});

describe("higienização", () => {
  const padrao = higienizacaoSalva({ produto: "Bactericida Fictício", fabricante: "Química Exemplo", registro: "MS 0.0000.0000", metodo: "Pulverização e enxágue.", lixo: 1 });
  it("o padrão da empresa vale no que a OS não informa; o que a OS informa ganha", () => {
    const c = montarConteudoAtividade(entrada({ tipoOs: { nome: "Higienização", modeloRelatorio: "HIGIENIZACAO" }, higienizacaoPadrao: padrao, atividade: { higienizacaoProduto: "Outro produto" } }));
    expect(c.higienizacao).toEqual({ produto: "Outro produto", fabricante: "Química Exemplo", registro: "MS 0.0000.0000", metodo: "Pulverização e enxágue." });
    expect(c.modelo?.antesDepois).toBe(true);
    expect(faixasDeFotos(c.blocos[0].fotos).map((f) => f.titulo)).toEqual(["Antes do serviço", "Depois do serviço"]);
    expect(higienizacaoDoRelatorio({}, null)).toBeNull();
  });
  it("as seções desligadas na configuração não saem", () => {
    const config = mesclarConfigRelatorio({ higienizacaoMetodo: { ativo: false, cliente: true } });
    const c = montarConteudoAtividade(entrada({ tipoOs: { nome: "Higienização", modeloRelatorio: "HIGIENIZACAO" }, higienizacaoPadrao: padrao, config }));
    expect(c.higienizacao).toMatchObject({ produto: "Bactericida Fictício", metodo: null });
  });
  it("só no tipo com o modelo de higienização", () => {
    expect(montarConteudoAtividade(entrada({ higienizacaoPadrao: padrao })).higienizacao).toBeNull();
  });
});

describe("configuração das seções do relatório da atividade", () => {
  it("todas ligadas por padrão; desligar a situação tira a coluna e a etiqueta", () => {
    for (const s of SECOES_ATIVIDADE) expect(CONFIG_RELATORIO_PADRAO[s.id]).toEqual({ ativo: true, cliente: true });
    const config = mesclarConfigRelatorio({ situacaoEquipamento: { ativo: false, cliente: true }, vistoriaDefeitos: { ativo: false, cliente: true } });
    const c = montarConteudoAtividade(entrada({ config }));
    expect(c.mostrarSituacao).toBe(false);
    expect(c.blocos.every((b) => !b.situacao)).toBe(true);
    expect(c.defeitos).toBeNull();
  });
  it("o corpo antigo (sem as seções novas) continua válido; seção desconhecida é recusada", () => {
    const antigo = Object.fromEntries(Object.entries(CONFIG_RELATORIO_PADRAO).filter(([k]) => !SECOES_ATIVIDADE.some((s) => s.id === k)));
    expect(configRelatorioSchema.safeParse(antigo).success).toBe(true);
    expect(configRelatorioSchema.safeParse({ ...CONFIG_RELATORIO_PADRAO, outra: { ativo: true, cliente: true } }).success).toBe(false);
  });
});

describe("fotos de item do checklist", () => {
  it("juntas sob o nome do item, uma faixa por item; o nome não se repete embaixo de cada foto", () => {
    const fotos: FotoRelatorio[] = [
      { url: IMG("1"), legenda: "Antes do serviço", momento: "ANTES" },
      { url: IMG("2"), legenda: "Bandeja", item: "Bandeja" },
      { url: IMG("3"), legenda: "Bandeja", item: "Bandeja" },
      { url: IMG("4"), legenda: "Corrosão na lateral", item: "Gabinete" },
      { url: IMG("5"), legenda: "Quadro elétrico" },
    ];
    expect(faixasDeFotos(fotos).map((f) => [f.titulo, f.fotos.length])).toEqual([["Antes do serviço", 1], ["Bandeja", 2], ["Gabinete", 1], ["Outras fotos", 1]]);
    expect(fotos.map(legendaNaFaixa)).toEqual([null, null, null, "Corrosão na lateral", "Quadro elétrico"]);
    expect(semAntesDepois(fotos)[0]).toEqual({ url: IMG("1"), legenda: "", momento: null });
  });
});

describe("código de verificação", () => {
  it("o mesmo token dá sempre o mesmo código; outro token, outro código; formato XXXX-XXXX", () => {
    const a = codigoVerificacao("a".repeat(43)), b = codigoVerificacao("b".repeat(43));
    expect(a).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/);
    expect(codigoVerificacao("a".repeat(43))).toBe(a);
    expect(b).not.toBe(a);
  });
});
