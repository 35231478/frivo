/**
 * R4 (teste de campo 05/12): o CONTEÚDO do relatório da atividade, montado UMA vez para a página do link e para o PDF
 * (um jeito só). Puro: recebe o que o servidor carregou e a configuração de impressão; devolve o que o documento
 * mostra, já decidido:
 *
 *  - título pelo tipo de serviço (lib/relatorio-os/modelos);
 *  - documento do cliente com o rótulo certo (CPF ou CNPJ) e a LOCALIZAÇÃO atendida com o endereço dela;
 *  - horas reais (chegada, início, fim, duração; lib/relatorio-os/horas), nunca a hora agendada como início;
 *  - RESUMO NO TOPO (revisão do Edione, vistoria OS-4474; vale para todo tipo de OS): a linha de totais ("3
 *    equipamentos vistoriados · 2 com defeito"), o escopo da localização e a TABELA com uma linha por equipamento:
 *    sala e setor, o equipamento (tipo, capacidade, marca, modelo, TAG ou número de série), a situação (Normal,
 *    Atenção, Parado), o que foi encontrado e o que precisa. Com defeito primeiro; agrupada por setor quando há mais
 *    de um. É também o índice do link (cada linha leva ao bloco do equipamento), e os blocos saem na mesma ordem.
 *    A montagem do resumo (linhas, grupos, contagem) é a de lib/relatorio-os/resumo-equipamentos, a MESMA do "Resumo
 *    para o escritório" do Concluir no app do técnico (um jeito só);
 *  - quem acompanhou no local, a conclusão do escritório e, no fim da "Execução técnica", só a OBSERVAÇÃO GERAL do
 *    técnico (lib/relatorio-os/texto-atividade › observacaoGeral: sem as linhas que o app monta, já organizadas aqui);
 *  - as seções do modelo: vistoria (sem faixas de antes/depois) e higienização (produto com fabricante e registro,
 *    método); o "Produto aplicado" sai também nos outros tipos quando a atividade tem produto com registro (R12);
 *  - a conclusão e o próximo passo: os do escritório; em branco, os automáticos das situações (R13,
 *    lib/relatorio-os/conclusao-automatica).
 *
 * Revisão do relatório ao cliente (REL-4453): a contagem por situação sem contar o mesmo equipamento duas vezes; a
 * tabela NUMERADA como índice (o bloco do equipamento leva o mesmo número e não repete o que a tabela diz); o
 * checklist que se repete em todos sai uma vez ("Em todos os 32", lib/relatorio-os/checklist-comum); a "Execução
 * técnica" com o serviço, a equipe e quem acompanhou; e o limite de fotos por equipamento do tipo de OS (desligado
 * por padrão: todas).
 */
import { responsavelDoLocal, type ContatoDoLocal } from "@/lib/localizacoes/responsavel";
import { documentoParaMostrar, rotuloDocumento } from "@/lib/documento";
import { enderecoStr } from "@/components/relatorio/cabecalho-relatorio";
import { CONFIG_RELATORIO_PADRAO, mostraSecao, type ConfigRelatorioOs } from "@/lib/relatorio-os/config";
import { higienizacaoDoRelatorio, modeloEmUso, tituloDoRelatorio, type DadosHigienizacao, type MaterialComRegistro, type ModeloRelatorioId } from "@/lib/relatorio-os/modelos";
import { PARTICIPIO_PADRAO, textoEscopo } from "@/lib/relatorio-os/situacao";
import { resumoDosEquipamentos, situacaoDoBloco, type GrupoResumo, type LinhaResumo } from "@/lib/relatorio-os/resumo-equipamentos";
import { horasReais, type HorasReais } from "@/lib/relatorio-os/horas";
import { observacaoGeral, textoDoTecnico } from "@/lib/relatorio-os/texto-atividade";
import { limitarFotosPorEquipamento, semAntesDepois } from "@/lib/relatorio-os/fotos";
import { separarChecklistComum, type ChecklistComum } from "@/lib/relatorio-os/checklist-comum";
import { conclusaoAutomatica, type ConclusaoAutomatica } from "@/lib/relatorio-os/conclusao-automatica";
import { textoTecnicosAtividade, type TecnicosAtividadeInfo } from "@/lib/atividade-equipe";
import type { BlocoEquipamento } from "@/lib/relatorio-os/dados";
import type { Intervalo } from "@/lib/pausas/regras";

type Data = Date | string;

export interface EntradaConteudoAtividade {
  /** `relatorioFotosPorEquipamento`: o limite de fotos de cada equipamento (null/ausente: todas, o padrão) */
  tipoOs: { nome: string; modeloRelatorio?: string | null; relatorioFotosPorEquipamento?: number | null } | null;
  atividade: TecnicosAtividadeInfo & {
    titulo?: string | null;
    observacao?: string | null; relatorioTexto?: string | null; iniciadaEm?: Data | null; concluidaEm?: Data | null; dataAgendada?: Data | null;
    avisosCliente?: { evento: string; registradoEm: Data }[]; pausas?: Intervalo[];
    acompanhanteNome?: string | null; acompanhanteFuncao?: string | null;
    relatorioConclusao?: string | null; relatorioProximoPasso?: string | null;
    higienizacaoProduto?: string | null; higienizacaoFabricante?: string | null; higienizacaoRegistro?: string | null; higienizacaoMetodo?: string | null;
  };
  cliente: { cpfCnpj: string | null; tipoPessoa?: string | null; endereco?: string | null; numero?: string | null; bairro?: string | null; cidade?: string | null; estado?: string | null; cep?: string | null };
  unidade: { nome: string; logradouro?: string | null; numero?: string | null; bairro?: string | null; cidade?: string | null; estado?: string | null; cep?: string | null; contatoResponsavel?: ContatoDoLocal } | null;
  /** Os equipamentos ATENDIDOS nesta atividade (lib/relatorio-os/dados › blocosAtendidos) */
  blocos: BlocoEquipamento[];
  /** Quantos equipamentos ativos a localização tem (null/ausente = sem localização) */
  totalDaLocalizacao?: number | null;
  /** O padrão da empresa para a higienização (Configurações › Impressão da OS): plano B */
  higienizacaoPadrao?: DadosHigienizacao | null;
  /** A17: os materiais lançados na OS (sem os estornados), com fabricante e registro do produto */
  materiaisLancados?: MaterialComRegistro[];
  /** A configuração de impressão (ausente: a padrão) */
  config?: ConfigRelatorioOs;
}

// A linha e o grupo do resumo, a identificação e o título do equipamento moram na montagem compartilhada do resumo
// (lib/relatorio-os/resumo-equipamentos); daqui continuam saindo para a página, o PDF e os testes
export {
  agruparResumo, encontradoNoEquipamento, identificacaoEquipamento, tituloDoEquipamento, type GrupoResumo, type LinhaResumo,
} from "@/lib/relatorio-os/resumo-equipamentos";

/** DOC-72: alguma linha do resumo tem o que o técnico encontrou ou o que o equipamento precisa (sem nenhuma, a coluna não sai) */
export const resumoTemEncontrado = (linhas: LinhaResumo[]) => linhas.some((l) => l.encontrado.length > 0 || !!l.precisa);

export interface ConteudoAtividade {
  titulo: string;
  modelo: { id: ModeloRelatorioId; nome: string; antesDepois: boolean } | null;
  documento: { rotulo: string; valor: string };
  localizacao: { nome: string | null; endereco: string | null; responsavel?: string | null };
  horas: HorasReais;
  /** "32 equipamentos higienizados · 1 parado" (por situação, sem zeros, cada equipamento uma vez); vazio sem atendidos */
  contagem: string;
  escopo: string | null;
  /** As linhas na ordem do resumo (com defeito primeiro; por setor quando agrupado); o número é a posição + 1 */
  linhas: LinhaResumo[];
  /** O número de cada equipamento (o mesmo na tabela e no bloco), pelo id */
  numeros: Record<string, number>;
  /** O checklist igual em todos os equipamentos, que sai uma vez no topo (os blocos ficam só com as exceções) */
  checklistComum: ChecklistComum | null;
  /** A "Execução técnica": o serviço executado, a equipe (nomes) e quem acompanhou no local */
  execucao: { servico: string | null; equipe: string | null };
  /** Anotação 07/12: "Quem atendeu" leva a foto de perfil de cada técnico (seção "Foto de quem atendeu") */
  fotoQuemAtendeu: boolean;
  grupos: GrupoResumo[];
  /** A coluna da situação aparece (seção ligada e algum equipamento atendido) */
  mostrarSituacao: boolean;
  /**
   * R12: o "Produto aplicado" (nome, fabricante, registro Anvisa e método). Na higienização: o informado na atividade,
   * os materiais lançados com registro ou o padrão da empresa; nos outros tipos, só o informado na atividade ou os
   * materiais lançados com registro (sem nenhum, não sai)
   */
  higienizacao: { produto: string | null; fabricante: string | null; registro: string | null; metodo: string | null } | null;
  acompanhante: { nome: string; funcao: string | null } | null;
  /** A observação geral do técnico (o texto dele sem as linhas montadas pelo app); null = não sai */
  observacao: string | null;
  /** R13: o texto do escritório; em branco, o automático (`automatica` diz qual dos dois saiu assim) */
  conclusao: { texto: string | null; proximoPasso: string | null; automatica: { texto: boolean; proximoPasso: boolean } } | null;
  /** R13: o automático, das situações (o escritório vê no editor do conteúdo); null sem equipamento atendido */
  conclusaoAutomatica: ConclusaoAutomatica | null;
}

/** O conteúdo e os blocos dos equipamentos como o documento mostra (na ordem do resumo; vistoria sem faixas de antes/depois) */
export type ConteudoComBlocos = ConteudoAtividade & { blocos: BlocoEquipamento[] };

const limpo = (v: string | null | undefined) => (v ?? "").trim() || null;

export function montarConteudoAtividade(x: EntradaConteudoAtividade): ConteudoComBlocos {
  const modelo = modeloEmUso(x.tipoOs);
  const config = x.config ?? CONFIG_RELATORIO_PADRAO;
  const ve = (s: Parameters<typeof mostraSecao>[1]) => mostraSecao(config, s);
  const verSituacao = ve("situacaoEquipamento") && !modelo?.semSituacao;

  // Os blocos como saem: a situação efetiva (a mesma da tabela) na etiqueta do cabeçalho, nenhuma com a seção
  // desligada; vistoria sem as faixas de antes e depois
  const limite = x.tipoOs?.relatorioFotosPorEquipamento ?? null;
  const blocosAtendidos = x.blocos.map((b) => {
    const fotos = modelo && !modelo.antesDepois ? semAntesDepois(b.fotos) : b.fotos;
    return {
      ...b,
      situacao: verSituacao ? situacaoDoBloco(b) : null,
      ...(!verSituacao && { necessidade: null }),
      fotos: limitarFotosPorEquipamento(fotos, limite),
    };
  });

  // O resumo (linhas, grupos, contagem): a montagem compartilhada com o Concluir do app. A situação efetiva vale para
  // a ordem mesmo com a seção desligada (o defeito vem antes); a coluna e a contagem, não
  const resumo = resumoDosEquipamentos(x.blocos, { verSituacao, participio: modelo?.participio ?? PARTICIPIO_PADRAO });
  const linhas = resumo.linhas;
  const ordem = new Map(linhas.map((l, i) => [l.id, i]));
  const ordenados = [...blocosAtendidos].sort((a, b) => ordem.get(a.id)! - ordem.get(b.id)!);
  // O checklist igual em todos sai uma vez no topo; os blocos ficam com as exceções
  const { comum: checklistComum, blocos } = separarChecklistComum(ordenados);
  const numeros = Object.fromEntries(linhas.map((l, i) => [l.id, i + 1]));

  const u = x.unidade;
  const enderecoLocal = u ? enderecoStr({ endereco: u.logradouro, numero: u.numero, bairro: u.bairro, cidade: u.cidade, estado: u.estado, cep: u.cep }) : "";
  const a = x.atividade;
  // R12: na higienização, com o padrão da empresa como plano B; nos outros tipos, só o que é desta atividade
  const higienizacao = higienizacaoDoRelatorio({
    produto: a.higienizacaoProduto, fabricante: a.higienizacaoFabricante, registro: a.higienizacaoRegistro, metodo: a.higienizacaoMetodo,
  }, modelo?.id === "HIGIENIZACAO" ? x.higienizacaoPadrao ?? null : null, x.materiaisLancados ?? []);
  const higienizacaoVisivel = higienizacao && {
    ...(ve("higienizacaoProduto") ? { produto: higienizacao.produto, fabricante: higienizacao.fabricante, registro: higienizacao.registro } : { produto: null, fabricante: null, registro: null }),
    metodo: ve("higienizacaoMetodo") ? higienizacao.metodo : null,
  };
  const acompanhante = ve("acompanhante") && limpo(a.acompanhanteNome) ? { nome: limpo(a.acompanhanteNome)!, funcao: limpo(a.acompanhanteFuncao) } : null;
  // R13: o escritório escreve; em branco, o automático das situações (cada campo por si)
  const automatica = conclusaoAutomatica(linhas, resumo.nomes, modelo?.participio ?? PARTICIPIO_PADRAO);
  const doEscritorio = { texto: limpo(a.relatorioConclusao), proximoPasso: limpo(a.relatorioProximoPasso) };
  const conclusao = {
    texto: doEscritorio.texto ?? automatica?.texto ?? null,
    proximoPasso: doEscritorio.proximoPasso ?? automatica?.proximoPasso ?? null,
    automatica: { texto: !doEscritorio.texto && !!automatica?.texto, proximoPasso: !doEscritorio.proximoPasso && !!automatica?.proximoPasso },
  };
  // O serviço uma vez: o tipo de OS, e o título da atividade só quando diz outra coisa
  const tipo = limpo(x.tipoOs?.nome), tituloAt = limpo(a.titulo);
  const servico = [tipo, tituloAt && tituloAt.toLocaleLowerCase("pt-BR") !== tipo?.toLocaleLowerCase("pt-BR") ? tituloAt : null].filter(Boolean).join(" · ") || null;

  return {
    titulo: tituloDoRelatorio(x.tipoOs?.nome, modelo),
    modelo: modelo ? { id: modelo.id, nome: modelo.nome, antesDepois: modelo.antesDepois } : null,
    // Só um CPF ou CNPJ de verdade; sem ele, o campo some da capa (lib/documento)
    documento: documentoParaMostrar(x.cliente.cpfCnpj, x.cliente.tipoPessoa) ?? { rotulo: rotuloDocumento(x.cliente.cpfCnpj, x.cliente.tipoPessoa), valor: "" },
    // A localização atendida com o endereço DELA; sem endereço cadastrado na localização, o do cliente
    localizacao: { nome: u?.nome ?? null, endereco: enderecoLocal || enderecoStr(x.cliente) || null, responsavel: responsavelDoLocal(u?.contatoResponsavel) },
    horas: horasReais(a),
    contagem: resumo.contagem,
    escopo: textoEscopo(linhas.length, x.totalDaLocalizacao ?? null),
    linhas,
    numeros,
    checklistComum,
    execucao: { servico, equipe: textoTecnicosAtividade(a) },
    fotoQuemAtendeu: ve("fotoQuemAtendeu"),
    grupos: resumo.grupos,
    mostrarSituacao: verSituacao && linhas.length > 0,
    higienizacao: higienizacaoVisivel && Object.values(higienizacaoVisivel).some(Boolean) ? higienizacaoVisivel : null,
    acompanhante,
    observacao: observacaoGeral(textoDoTecnico(a)),
    conclusao: ve("conclusao") && (conclusao.texto || conclusao.proximoPasso) ? conclusao : null,
    conclusaoAutomatica: automatica,
    blocos,
  };
}
