/**
 * Configurações › Impressão da OS vale também no PDF. O gerador de verdade, com dados fictícios: cada uma das seções da
 * OS e cada item da atividade, LIGADO (o texto sai) e DESLIGADO (o texto não sai, e o resto do documento fica), lido do
 * texto extraído do PDF. As fotos, pela conta delas. E a versão: mudar uma opção muda a versão do PDF guardado.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { geralDaOsNoPdf, gerarRelatorioOsPdf, type DadosRelatorioAtividadePdf } from "@/lib/relatorio-atividade-pdf";
import { versaoDoPdf } from "@/lib/relatorio-atividade-pdf-server";
import { montarConteudoAtividade } from "@/lib/relatorio-os/conteudo-atividade";
import { CONFIG_RELATORIO_PADRAO, SECOES_ATIVIDADE, SECOES_RELATORIO, secoesLigadas, type ConfigRelatorioOs, type SecaoRelatorioId } from "@/lib/relatorio-os/config";
import type { BlocoEquipamento, FotoRelatorio } from "@/lib/relatorio-os/dados";
import type { ExecutorRelatorio } from "@/lib/relatorio-os/executado-por";
import { comoDataUrl, fotoFicticia, imagensDoPdf } from "./r1-pdf-util";
import { dataUrl, PNG, textoDoPdf } from "./pmoc-pdf-util";

vi.setConfig({ testTimeout: 120_000 });

let FOTO = "";
beforeAll(async () => { FOTO = comoDataUrl(await fotoFicticia(800, 600, 3)); });

const TODAS = [...SECOES_RELATORIO, ...SECOES_ATIVIDADE].map((s) => s.id) as SecaoRelatorioId[];
const tudo = (ligado: boolean) => Object.fromEntries(TODAS.map((id) => [id, { ativo: ligado, cliente: ligado }])) as ConfigRelatorioOs;
const so = (id: SecaoRelatorioId, ligado: boolean, base = tudo(true)): ConfigRelatorioOs => ({ ...base, [id]: { ativo: ligado, cliente: ligado } });

const foto = (legenda: string, x: Partial<FotoRelatorio> = {}): FotoRelatorio => ({ url: FOTO, legenda, ...x });
const bloco = (id: string, x: Partial<BlocoEquipamento> = {}): BlocoEquipamento => ({
  id, local: { principal: `Sala ${id}`, complemento: null, unidade: "Bloco Sul" }, titulo: `Split sala ${id}`, descricao: `Split sala ${id}`,
  fabricante: "Agratto", tag: null, numeroSerie: null, checklist: [], observacoes: [`Ruído na sala ${id}`], fotos: [foto("Antes do serviço", { momento: "ANTES" })],
  resumoChecklist: { ok: 0, atencao: 1, naoSeAplica: 0, medicoes: 0, foraDaFaixa: 0 },
  checklistTipo: [{ atividade: "Vistoria", itens: [{ texto: `Dreno ${id}`, status: "ATENCAO", observacao: "entupido", medicao: null, audio: false }] }],
  ...x,
});
const EXECUTOR: ExecutorRelatorio = { tecnicoId: "t1", nome: "Rafael Moura", funcao: "Técnico de campo", registro: "CFT 123", concluidoEm: new Date("2026-12-05T14:40:00Z"), assinatura: null, foto: true };

function entrada(config: ConfigRelatorioOs, comFotos = true): DadosRelatorioAtividadePdf {
  const { blocos, ...conteudo } = montarConteudoAtividade({
    tipoOs: { nome: "Higienização", modeloRelatorio: "HIGIENIZACAO" }, config,
    atividade: {
      observacao: "Portão lateral fechado.", dataAgendada: "2026-12-05T11:00:00Z", iniciadaEm: "2026-12-05T12:10:00Z", concluidaEm: "2026-12-05T14:40:00Z",
      avisosCliente: [{ evento: "CHEGOU", registradoEm: "2026-12-05T12:02:00Z" }], acompanhanteNome: "Marta Nunes", acompanhanteFuncao: "Zeladora",
      relatorioConclusao: "A ala sul precisa de reparo.", relatorioProximoPasso: "Orçamento até 20/12.",
      higienizacaoProduto: "Bactericida Fictício", higienizacaoFabricante: "Química Exemplo", higienizacaoRegistro: "MS 0.0000.0000", higienizacaoMetodo: "Pulverização e enxágue.",
    },
    cliente: { cpfCnpj: "45.723.174/0001-10", endereco: "Rua do Cliente" },
    unidade: { nome: "Bloco Sul", logradouro: "Av. da Localização", numero: "200", cidade: "Recife", estado: "PE" },
    blocos: [bloco("1", { situacao: "PARADO", necessidade: "Troca do compressor" }), bloco("2")].map((b) => (comFotos ? b : { ...b, fotos: [] })), totalDaLocalizacao: 5,
  });
  const f = (x: FotoRelatorio[]) => (comFotos ? x : []);
  return {
    empresa: { nome: "Polar Clima Ltda" },
    os: { numero: "OS-4471", criadoEm: "2026-12-01T12:00:00Z", cliente: { nome: "Condomínio Exemplo" }, unidade: { nome: "Bloco Sul" }, contrato: { numero: "CT-77", artNumero: "ART-9", responsavelTecnico: { nome: "Eng. Paula Reis", crea: "SP-506" } }, pmoc: null },
    atividade: { titulo: "Ala sul", tecnico: { nome: "Rafael Moura" }, concluidaEm: "2026-12-05T14:40:00Z", veiculo: "ABC1D23 — Fiat Fiorino" },
    equipamentos: blocos, conteudo, secoes: secoesLigadas(config),
    adicionais: [{ id: "ad1", descricao: "Troca do controle remoto", atividade: "Ala sul", equipamento: null, fotos: f([foto("Controle")]), statusCobranca: "A_AVALIAR", criadoPor: null }],
    fotosServico: f([foto("Fachada")]), materiais: [{ descricao: "Filtro G4", quantidade: 2, unidade: "un", equipamento: null }], aceite: null,
    geral: { checklist: [{ formulario: "Abertura da visita", atividade: "Ala sul", itens: [{ label: "Área isolada", tipo: "SIM_NAO", valor: "Sim" }] }], fotos: f([foto("Quadro elétrico")]) },
    assinaturasColetadas: [{ rotulo: "Assinatura do síndico", url: dataUrl(PNG, "image/png") }],
    // O servidor já manda vazio com "Executado por" desligado (executadoPorConforme) e sem as fotos de perfil com a chave delas desligada
    executadoPor: secoesLigadas(config).executadoPor ? [EXECUTOR] : [],
    quemAtendeu: { pessoas: [{ tecnicoId: "t1", nome: "Rafael Moura", funcao: "Técnico de campo", responsavel: true, foto: true }], fotos: {}, equipe: "Equipe Azul", fotoEquipe: null },
    numero: "OS-4471", geradoEm: new Date("2026-12-05T18:05:00Z"),
  };
}

const daOs = (config: ConfigRelatorioOs) => geralDaOsNoPdf({
  previstoVinculado: { previsto: 16, vinculados: 15, aviso: "Previstos 16, vinculados 15" }, totais: { servicos: 1000, produtos: 250.5, total: 1250.5 },
  secoes: [],
  assinaturas: { coletadas: [{ rotulo: "Aprovação do cliente", url: dataUrl(PNG, "image/png"), nome: "Sílvia Prado", data: new Date("2026-12-06T12:00:00Z") }], responsavel: null, clienteNome: "Condomínio Exemplo" },
}, secoesLigadas(config));

async function pdf(config: ConfigRelatorioOs, comFotos = false) {
  const r = await gerarRelatorioOsPdf([entrada(config, comFotos)], { numero: "OS-4471", aceite: null, verificacao: { codigo: "4F2A-91C3", url: null }, geral: daOs(config),
    // Como em pdf-os-server: os não atendidos e as observações vão conforme a seção
    naoAtendidos: secoesLigadas(config).naoAtendidos ? ["Split sala 9, Cobertura"] : [], observacoes: secoesLigadas(config).observacoes ? ["Acesso pela rua de trás."] : [] });
  return { ...r, texto: (await textoDoPdf(r.bytes)).replace(/\u00a0/g, " ") };
}

/** O que só aquela seção escreve no PDF */
const TEXTOS: Record<Exclude<SecaoRelatorioId, "fotos" | "fotoQuemAtendeu">, string[]> = {
  resultado: ["1. Resumo", "Atendidos 2 de 5 equipamentos do local", "ENCONTRADO E O QUE PRECISA"],
  previstoVinculado: ["Equipamentos: Previstos 16, vinculados 15"],
  clienteLocal: ["Condomínio Exemplo", "45.723.174/0001-10", "Av. da Localização", "CT-77"],
  equipe: ["Equipe Azul", "ABC1D23"],
  equipamentos: ["Dreno 1", "Dreno 2"],
  adicionais: ["Serviço extra pedido na visita", "Troca do controle remoto"],
  checklistGeral: ["Formulário da atividade", "Área isolada"],
  naoAtendidos: ["Equipamentos não atendidos (1)", "Split sala 9, Cobertura"],
  tempos: ["CHEGADA", "09:02", "INÍCIO", "09:10", "TEMPO EM SERVIÇO"],
  observacoes: ["Observações", "Acesso pela rua de trás."],
  totais: ["Valores da OS", "R$ 1.000,00", "R$ 250,50", "R$ 1.250,50"],
  assinaturas: ["Assinatura do síndico", "Aprovação do cliente", "Sílvia Prado", "SP-506 · ART"],
  executadoPor: [],
  situacaoEquipamento: ["Parado", "Precisa: Troca do compressor"],
  acompanhante: ["ACOMPANHOU NO LOCAL", "Marta Nunes, Zeladora"],
  conclusao: ["Conclusão", "A ala sul precisa de reparo.", "Próximo passo: Orçamento até 20/12.", "Portão lateral fechado."],
  higienizacaoProduto: ["Bactericida Fictício", "MS 0.0000.0000"],
  higienizacaoMetodo: ["Pulverização e enxágue."],
};
const contem = (t: string, trecho: string) => t.split("\n").some((l) => l.includes(trecho));
/** O que sai em qualquer configuração */
const SEMPRE = ["OS-4471", "Execução técnica", "Filtro G4", "Código de verificação 4F2A-91C3", "05/12/2026"];

describe("cada seção de Impressão da OS no PDF", () => {
  it("tudo ligado: o texto de todas as seções sai", async () => {
    const { texto } = await pdf(tudo(true));
    for (const [id, trechos] of Object.entries(TEXTOS)) for (const s of trechos) expect(contem(texto, s), `${id}: ${s}`).toBe(true);
    for (const s of SEMPRE) expect(contem(texto, s), s).toBe(true);
  });

  it.each(Object.keys(TEXTOS).filter((id) => id !== "executadoPor") as (keyof typeof TEXTOS)[])("%s desligada: só o texto dela some; ligada sozinha, volta", async (id) => {
    const sem = (await pdf(so(id, false))).texto;
    for (const s of TEXTOS[id]) expect(contem(sem, s), `desligada: ${s}`).toBe(false);
    for (const s of SEMPRE) expect(contem(sem, s), s).toBe(true);
    // As outras seções ficam. A tabela do resumo é dos equipamentos, e a situação aparece nela
    for (const [outra, trechos] of Object.entries(TEXTOS)) {
      if (outra === id || (id === "equipamentos" && outra === "resultado")) continue;
      for (const s of trechos) expect(contem(sem, s), `${id} desligada tirou ${outra}: ${s}`).toBe(true);
    }
  });

  it("tudo desligado: ficam o cabeçalho, os materiais, o serviço executado e a verificação", async () => {
    const { texto, fotos } = await pdf(tudo(false), true);
    for (const [id, trechos] of Object.entries(TEXTOS)) for (const s of trechos) expect(contem(texto, s), `${id}: ${s}`).toBe(false);
    for (const s of [...SEMPRE]) expect(contem(texto, s), s).toBe(true);
    for (const s of ["RESPONSÁVEL TÉCNICO", "Rafael Moura", "Equipamentos atendidos"]) expect(contem(texto, s), s).toBe(false);
    expect(fotos).toEqual({ total: 0, noPdf: 0, foraDoPdf: 0, naoAbriram: 0 });
  });

  it("Fotos da execução: ligada, as cinco; desligada, nenhuma, sem o aviso de foto de fora", async () => {
    const com = await pdf(tudo(true), true);
    expect(com.fotos).toMatchObject({ total: 5, noPdf: 5 });
    const sem = await pdf(so("fotos", false), true);
    expect(sem.fotos).toMatchObject({ total: 0, foraDoPdf: 0 });
    expect((await imagensDoPdf(sem.bytes)).length).toBeLessThan((await imagensDoPdf(com.bytes)).length);
    expect(contem(sem.texto, "Dreno 1")).toBe(true); // o checklist fica
    expect(contem(sem.texto, "fora deste PDF")).toBe(false);
  });

  it("Executado por: com o RT do contrato, ele assina; sem as Assinaturas, quem executou; sem as duas, ninguém", async () => {
    expect(contem((await pdf(tudo(true))).texto, "SP-506 · ART")).toBe(true);
    const soExecutor = so("equipe", false, so("assinaturas", false));
    const a = (await pdf(soExecutor)).texto;
    expect(contem(a, "Rafael Moura")).toBe(true);
    expect(contem(a, "CFT 123")).toBe(true);
    const b = (await pdf(so("executadoPor", false, soExecutor))).texto;
    expect(contem(b, "Rafael Moura")).toBe(false);
    expect(contem(b, "RESPONSÁVEL TÉCNICO")).toBe(false);
  });

  it("Foto de quem atendeu: ligada, as iniciais no lugar da foto; desligada, só o nome", async () => {
    const linhas = (t: string) => t.split("\n").map((l) => l.trim());
    expect(linhas((await pdf(tudo(true))).texto)).toContain("RM");
    const sem = (await pdf(so("fotoQuemAtendeu", false))).texto;
    expect(linhas(sem)).not.toContain("RM");
    expect(contem(sem, "Rafael Moura")).toBe(true);
  });

  it("sem o resumo, o bloco do equipamento diz a situação, o que precisa e a observação (nada se perde)", async () => {
    const t = (await pdf(so("resultado", false))).texto;
    for (const s of ["Parado", "Precisa: Troca do compressor", "Observação: Ruído na sala 1", "Agratto"]) expect(contem(t, s), s).toBe(true);
  });

  it("o checklist igual em todos sai uma vez, com ou sem o resumo", async () => {
    const igual = [1, 2, 3].map((n) => bloco(String(n), { fotos: [], observacoes: [], checklistTipo: [{ atividade: "V", itens: [{ texto: "Filtro limpo", status: "OK", observacao: null, medicao: null, audio: false }] }] }));
    for (const ligado of [true, false]) {
      const cfg = so("resultado", ligado);
      const { blocos, ...conteudo } = montarConteudoAtividade({ tipoOs: null, config: cfg, atividade: { observacao: null, resumo: null }, cliente: { cpfCnpj: "" }, unidade: null, blocos: igual, totalDaLocalizacao: null } as never);
      const r = await gerarRelatorioOsPdf([{ ...entrada(cfg, false), equipamentos: blocos, conteudo }], { numero: "OS-1", aceite: null, verificacao: null });
      expect((await textoDoPdf(r.bytes)).split("Filtro limpo")).toHaveLength(2);
    }
  });
});

describe("a versão do PDF guardado", () => {
  it("cada opção ligada ou desligada dá outra versão; a mesma configuração, a mesma", () => {
    const base = versaoDoPdf(entrada(CONFIG_RELATORIO_PADRAO));
    expect(versaoDoPdf(entrada(CONFIG_RELATORIO_PADRAO))).toBe(base);
    const ligadas = secoesLigadas(CONFIG_RELATORIO_PADRAO);
    const versoes = TODAS.map((id) => versaoDoPdf(entrada(so(id, !ligadas[id], CONFIG_RELATORIO_PADRAO))));
    expect(new Set([base, ...versoes]).size).toBe(TODAS.length + 1);
  });
});
