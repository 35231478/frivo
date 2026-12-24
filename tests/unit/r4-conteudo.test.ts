/**
 * R4 (teste de campo 05/12): o CONTEÚDO do relatório da atividade, regras puras (dados fictícios).
 *  - título pelo tipo de serviço; CPF ou CNPJ conforme o caso; marcas padronizadas;
 *  - horas reais (chegada, início, fim, duração sem as pausas), nunca a hora agendada como início;
 *  - contagem sem zeros e escopo "atendidos N de M";
 *  - resumo organizado (todo tipo de OS): uma linha por equipamento, com defeito primeiro, por setor, o texto do
 *    técnico sem prefixo; no fim, só a observação geral;
 *  - vistoria: sem faixas de antes e depois;
 *  - higienização: produto e método, com o padrão da empresa quando a OS não informa;
 *  - fotos de item juntas sob o nome do item, sem repetir o nome embaixo de cada foto;
 *  - seções configuráveis; código de verificação; o texto do técnico por uma função só.
 */
import { describe, expect, it } from "vitest";
import { agruparResumo, montarConteudoAtividade, type EntradaConteudoAtividade } from "@/lib/relatorio-os/conteudo-atividade";
import { modeloDoTipo, modeloEmUso, tituloDoRelatorio, higienizacaoDoRelatorio, higienizacaoSalva, valorModeloValido, MODELOS_RELATORIO, MODELOS_NA_TELA } from "@/lib/relatorio-os/modelos";
import { ROTULO_SITUACAO, textoContagem, textoEscopo, situacaoValida } from "@/lib/relatorio-os/situacao";
import { horasReais, textoDuracao, textoHora } from "@/lib/relatorio-os/horas";
import { correcaoDoTexto, observacaoGeral, textoDoTecnico } from "@/lib/relatorio-os/texto-atividade";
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
    expect(MODELOS_NA_TELA.map((m) => m.id)).toEqual(["VISTORIA", "HIGIENIZACAO", "DESINSTALACAO"]);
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
    expect(textoContagem({ atendidos: 3, emAtencao: 0, parados: 0 })).toBe("3 equipamentos atendidos");
    // Por situação, sem contar o parado duas vezes (REL-4453: "1 com defeito · 1 parado" era o mesmo equipamento)
    expect(textoContagem({ atendidos: 1, emAtencao: 0, parados: 1 })).toBe("1 equipamento atendido · 1 parado");
    expect(textoContagem({ atendidos: 3, emAtencao: 1, parados: 1 })).toBe("3 equipamentos atendidos · 1 em atenção · 1 parado");
    expect(textoContagem({ atendidos: 0, emAtencao: 0, parados: 0 })).toBe("");
    expect(textoEscopo(3, 10)).toBe("Atendidos 3 de 10 equipamentos do local");
    expect(textoEscopo(3, null)).toBeNull();
    expect(situacaoValida("PARADO")).toBe("PARADO");
    expect(situacaoValida("quebrado")).toBeNull();
  });
  it("a tabela por equipamento: sala, equipamento, situação (Normal/Atenção/Parado), o que precisa; com defeito primeiro", () => {
    const c = montarConteudoAtividade(entrada());
    expect(c.contagem).toBe("3 equipamentos vistoriados · 1 em atenção · 1 parado");
    expect(c.escopo).toBe("Atendidos 3 de 10 equipamentos do local");
    expect(c.linhas.map((l) => [l.sala, l.equipamento, l.situacao, l.precisa])).toEqual([
      ["Sala 2", "Split 2 · Agratto", "PARADO", "Troca do compressor"], ["Sala 3", "Split 3 · Agratto", "COM_RESTRICAO", null], ["Sala 1", "Split 1 · Agratto", "FUNCIONANDO", null],
    ]);
    expect(c.linhas.map((l) => ROTULO_SITUACAO[l.situacao!])).toEqual(["Parado", "Atenção", "Normal"]);
    expect(c.mostrarSituacao).toBe(true);
    // Os blocos na mesma ordem (o resumo é o índice do link), com a mesma situação na etiqueta
    expect(c.blocos.map((b) => [b.id, b.situacao])).toEqual([["2", "PARADO"], ["3", "COM_RESTRICAO"], ["1", "FUNCIONANDO"]]);
    expect(c.observacao).toBe("Equipamentos da ala sul vistoriados.");
  });
  it("desinstalação: o aparelho foi retirado, o cliente não lê 'funcionando' (pelo modelo escolhido ou pelo nome do tipo)", () => {
    for (const tipoOs of [{ nome: "Retirada", modeloRelatorio: "DESINSTALACAO" }, { nome: "Desinstalação de split", modeloRelatorio: null }]) {
      const c = montarConteudoAtividade(entrada({ tipoOs, blocos: [bloco("1")] }));
      expect(c.titulo).toBe("Relatório de desinstalação");
      expect(c.contagem).toBe("1 equipamento desinstalado");
      expect(c.conclusao?.texto).toBe("1 equipamento desinstalado.");
      expect(c.mostrarSituacao).toBe(false);
      expect(c.blocos[0].situacao).toBeNull();
    }
    // os outros nomes seguem no padrão; o modelo escolhido vence o nome
    expect(modeloEmUso({ nome: "Instalação", modeloRelatorio: null })).toBeNull();
    expect(modeloEmUso({ nome: "Desinstalação", modeloRelatorio: "VISTORIA" })?.id).toBe("VISTORIA");
    expect(modeloEmUso(null)).toBeNull();
  });
  it("a palavra da linha de totais vem do modelo: vistoriados, higienizados; sem modelo, atendidos", () => {
    expect(montarConteudoAtividade(entrada({ tipoOs: { nome: "Higienização", modeloRelatorio: "HIGIENIZACAO" } })).contagem).toMatch(/^3 equipamentos higienizados/);
    expect(montarConteudoAtividade(entrada({ tipoOs: { nome: "Corretiva", modeloRelatorio: null } })).contagem).toMatch(/^3 equipamentos atendidos/);
  });
  it("quem acompanhou, a conclusão e o próximo passo; em branco, a conclusão é a automática (R13) e sem equipamento, nada", () => {
    const c = montarConteudoAtividade(entrada({ atividade: { acompanhanteNome: " Marta Nunes ", acompanhanteFuncao: "Zeladora", relatorioConclusao: "Dois equipamentos precisam de reparo.", relatorioProximoPasso: "Orçamento até 20/12." } }));
    expect(c.acompanhante).toEqual({ nome: "Marta Nunes", funcao: "Zeladora" });
    expect(c.conclusao).toEqual({ texto: "Dois equipamentos precisam de reparo.", proximoPasso: "Orçamento até 20/12.", automatica: { texto: false, proximoPasso: false } });
    const vazio = montarConteudoAtividade(entrada({ atividade: { acompanhanteNome: "  ", relatorioConclusao: "" } }));
    expect(vazio.acompanhante).toBeNull();
    expect(vazio.conclusao).toEqual({ ...vazio.conclusaoAutomatica!, automatica: { texto: true, proximoPasso: true } });
    expect(montarConteudoAtividade(entrada({ atividade: { relatorioConclusao: "" }, blocos: [] })).conclusao).toBeNull();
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

describe("resumo organizado (revisão do Edione, vistoria OS-4474)", () => {
  // Dois aparelhos iguais na mesma sala, distinguidos pela TAG e pelo número de série
  const iguais = (id: string, x: Partial<BlocoEquipamento>) => bloco(id, {
    local: { principal: "Sala diretoria", complemento: "Bloco administrativo", unidade: "Escola Exemplo" },
    titulo: "Split Hi-Wall", descricao: "Split Hi-Wall — 18.000 BTU/h", fabricante: "Philco PAC18000", ...x,
  });
  const vazamento = { texto: "Defeitos encontrados e peças necessárias", status: "ATENCAO" as const, observacao: "Equipamento com vazamento na serpentina", medicao: null, audio: false };

  it("o que foi encontrado é o texto do técnico, sem 'Atenção em' e sem o nome do item repetido", () => {
    const c = montarConteudoAtividade(entrada({ blocos: [
      iguais("a", { tag: "0042", checklistTipo: [{ atividade: "V", itens: [vazamento, { texto: "Dreno", status: "ATENCAO", observacao: null, medicao: null, audio: false }] }], observacoes: ["Equipamento com vazamento na serpentina", "Cliente avisado."] }),
      iguais("b", { numeroSerie: "SN-77" }),
    ] }));
    const [a, b] = c.linhas;
    expect(a.encontrado).toEqual(["Equipamento com vazamento na serpentina", "Dreno", "Cliente avisado."]);
    expect(a.encontrado.join(" ")).not.toMatch(/Atenção em|Defeitos encontrados/);
    expect([a.equipamento, b.equipamento]).toEqual(["Split Hi-Wall 18.000 BTU/h · Philco PAC18000 · TAG 0042", "Split Hi-Wall 18.000 BTU/h · Philco PAC18000 · S/N SN-77"]);
    expect([a.sala, a.setor]).toEqual(["Sala diretoria", "Bloco administrativo"]);
    // Sem situação informada: pelo checklist (item em atenção = Atenção; nada = Normal)
    expect([a.situacao, b.situacao]).toEqual(["COM_RESTRICAO", "FUNCIONANDO"]);
    expect(c.contagem).toBe("2 equipamentos vistoriados · 1 em atenção");
  });
  it("medição fora do esperado sem observação: o item com o valor lido", () => {
    const c = montarConteudoAtividade(entrada({ blocos: [bloco("1", { checklistTipo: [{ atividade: "V", itens: [{ texto: "Corrente", status: null, observacao: null, medicao: { valor: 9, unidade: "A", fora: true }, audio: false }] }] })] }));
    expect(c.linhas[0].encontrado).toEqual(["Corrente: 9 A (fora do esperado)"]);
    expect(c.linhas[0].situacao).toBe("COM_RESTRICAO");
  });
  it("com mais de um setor, agrupa por setor (o pior caso primeiro; sem setor no fim) e tira o setor da linha", () => {
    const c = montarConteudoAtividade(entrada({ blocos: [
      bloco("1", { local: { principal: "Sala 1", complemento: "Bloco A", unidade: null } }),
      bloco("2", { local: { principal: "Sala 2", complemento: "Bloco B", unidade: null }, situacao: "PARADO" }),
      bloco("3", { local: { principal: "Sala 3", complemento: null, unidade: null } }),
      bloco("4", { local: { principal: "Sala 4", complemento: "Bloco A", unidade: null }, situacao: "COM_RESTRICAO" }),
    ] }));
    expect(c.grupos.map((g) => [g.setor, g.linhas.map((l) => l.id)])).toEqual([["Bloco B", ["2"]], ["Bloco A", ["4", "1"]], [null, ["3"]]]);
    expect(c.linhas.map((l) => l.id)).toEqual(["2", "4", "1", "3"]);
  });
  it("um setor só: um grupo sem título", () => {
    expect(agruparResumo([], () => 0)).toEqual([{ setor: null, linhas: [] }]);
    const c = montarConteudoAtividade(entrada({ blocos: [iguais("a", {}), iguais("b", {})] }));
    expect(c.grupos.map((g) => g.setor)).toEqual([null]);
  });
  it("vale para todo tipo de OS (não só vistoria)", () => {
    const c = montarConteudoAtividade(entrada({ tipoOs: { nome: "Corretiva", modeloRelatorio: null }, blocos: [bloco("1"), iguais("a", { checklistTipo: [{ atividade: "V", itens: [vazamento] }] })] }));
    expect(c.linhas.map((l) => [l.id, l.situacao])).toEqual([["a", "COM_RESTRICAO"], ["1", "FUNCIONANDO"]]);
    expect(c.contagem).toBe("2 equipamentos atendidos · 1 em atenção");
  });
  it("no fim, só a observação geral do técnico: as linhas que o app monta saem", () => {
    const app = [
      "3 equipamentos atendidos.",
      "Atenção em Split Hi-Wall (parede) - 18.000 BTU/h: Defeitos encontrados e peças necessárias: Equipamento com vazamento.",
      "Fora da faixa em Split Piso-Teto: Corrente: 9 A.",
      "Serviços extras: Limpeza de dreno.",
      "Materiais: Gás R410A.",
    ];
    expect(observacaoGeral(app.join("\n"))).toBeNull();
    expect(observacaoGeral([...app, "Não atendido: Split cozinha — sala fechada.", "", "Cliente pediu orçamento."].join("\n")))
      .toBe("Não atendido: Split cozinha — sala fechada.\n\nCliente pediu orçamento.");
    const c = montarConteudoAtividade(entrada({ atividade: { observacao: `${app[0]}\nTudo limpo ao sair.` } }));
    expect(c.observacao).toBe("Tudo limpo ao sair.");
  });
});

describe("vistoria", () => {
  it("sem faixas de antes e depois", () => {
    const c = montarConteudoAtividade(entrada());
    expect(c.modelo).toEqual({ id: "VISTORIA", nome: "Vistoria", antesDepois: false });
    for (const b of c.blocos) for (const f of b.fotos) { expect(f.momento ?? null).toBeNull(); expect(f.legenda).toBe(""); }
    expect(faixasDeFotos(c.blocos[0].fotos).map((f) => f.titulo)).toEqual(["Fotos"]);
  });
  it("outro tipo mantém as faixas de antes e depois", () => {
    const c = montarConteudoAtividade(entrada({ tipoOs: { nome: "Corretiva", modeloRelatorio: null } }));
    expect(c.modelo).toBeNull();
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
  it("todas ligadas por padrão; desligar a situação tira a coluna, a etiqueta, o que precisa e o 'com defeito'", () => {
    for (const s of SECOES_ATIVIDADE) expect(CONFIG_RELATORIO_PADRAO[s.id]).toEqual({ ativo: true, cliente: true });
    // A chave antiga "vistoriaDefeitos" (salva antes) é ignorada
    const config = mesclarConfigRelatorio({ situacaoEquipamento: { ativo: false, cliente: true }, vistoriaDefeitos: { ativo: false, cliente: true } });
    const c = montarConteudoAtividade(entrada({ config }));
    expect(c.mostrarSituacao).toBe(false);
    expect(c.blocos.every((b) => !b.situacao && !b.necessidade)).toBe(true);
    expect(c.linhas.every((l) => !l.situacao && !l.precisa)).toBe(true);
    expect(c.contagem).toBe("3 equipamentos vistoriados");
    // A ordem continua com o defeito primeiro
    expect(c.linhas.map((l) => l.id)).toEqual(["2", "3", "1"]);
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
