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
 *    de um. É também o índice do link (cada linha leva ao bloco do equipamento), e os blocos saem na mesma ordem;
 *  - quem acompanhou no local, a conclusão do escritório e, no fim da "Execução técnica", só a OBSERVAÇÃO GERAL do
 *    técnico (lib/relatorio-os/texto-atividade › observacaoGeral: sem as linhas que o app monta, já organizadas aqui);
 *  - as seções do modelo: vistoria (sem faixas de antes/depois) e higienização (produto com fabricante e registro,
 *    método).
 */
import { formatarCpfCnpj } from "@/lib/utils";
import { rotuloDocumento } from "@/lib/documento";
import { enderecoStr } from "@/components/relatorio/cabecalho-relatorio";
import { CONFIG_RELATORIO_PADRAO, mostraSecao, type ConfigRelatorioOs } from "@/lib/relatorio-os/config";
import { higienizacaoDoRelatorio, modeloDoTipo, tituloDoRelatorio, type DadosHigienizacao, type ModeloRelatorioId } from "@/lib/relatorio-os/modelos";
import { PESO_SITUACAO, PARTICIPIO_PADRAO, comDefeito, situacaoEfetiva, textoContagem, textoEscopo, type SituacaoEquipamento } from "@/lib/relatorio-os/situacao";
import { horasReais, type HorasReais } from "@/lib/relatorio-os/horas";
import { observacaoGeral, textoDoTecnico } from "@/lib/relatorio-os/texto-atividade";
import { semAntesDepois } from "@/lib/relatorio-os/fotos";
import type { BlocoEquipamento } from "@/lib/relatorio-os/dados";
import type { Intervalo } from "@/lib/pausas/regras";

type Data = Date | string;

export interface EntradaConteudoAtividade {
  tipoOs: { nome: string; modeloRelatorio?: string | null } | null;
  atividade: {
    observacao?: string | null; relatorioTexto?: string | null; iniciadaEm?: Data | null; concluidaEm?: Data | null; dataAgendada?: Data | null;
    avisosCliente?: { evento: string; registradoEm: Data }[]; pausas?: Intervalo[];
    acompanhanteNome?: string | null; acompanhanteFuncao?: string | null;
    relatorioConclusao?: string | null; relatorioProximoPasso?: string | null;
    higienizacaoProduto?: string | null; higienizacaoFabricante?: string | null; higienizacaoRegistro?: string | null; higienizacaoMetodo?: string | null;
  };
  cliente: { cpfCnpj: string; tipoPessoa?: string | null; endereco?: string | null; numero?: string | null; bairro?: string | null; cidade?: string | null; estado?: string | null; cep?: string | null };
  unidade: { nome: string; logradouro?: string | null; numero?: string | null; bairro?: string | null; cidade?: string | null; estado?: string | null; cep?: string | null } | null;
  /** Os equipamentos ATENDIDOS nesta atividade (lib/relatorio-os/dados › blocosAtendidos) */
  blocos: BlocoEquipamento[];
  /** Quantos equipamentos ativos a localização tem (null/ausente = sem localização) */
  totalDaLocalizacao?: number | null;
  /** O padrão da empresa para a higienização (Configurações › Impressão da OS) */
  higienizacaoPadrao?: DadosHigienizacao | null;
  /** A configuração de impressão (ausente: a padrão) */
  config?: ConfigRelatorioOs;
}

/** Uma linha da tabela do resumo: um equipamento atendido */
export interface LinhaResumo {
  id: string;
  /** A sala/ambiente (em destaque); null = não informada */
  sala: string | null;
  /** O setor (menor, embaixo da sala; some quando a tabela já está agrupada por setor) */
  setor: string | null;
  /** "Split Hi-Wall 12.000 BTU/h · Philco PAC12000TFM9 · TAG 0042" (lib/relatorio-os/dados › identificacaoEquipamento) */
  equipamento: string;
  /** Normal, Atenção ou Parado: a informada; sem ela, pelo checklist. null = seção "Situação por equipamento" desligada */
  situacao: SituacaoEquipamento | null;
  /** O que foi encontrado: o texto do técnico, sem prefixo e sem o nome do item repetido */
  encontrado: string[];
  /** O que o equipamento precisa (seção da situação ligada) */
  precisa: string | null;
  /** Atenção ou parado (pela situação efetiva) */
  defeito: boolean;
}
/** A tabela agrupada por setor (só quando há mais de um setor; senão, um grupo só, com `setor` null) */
export interface GrupoResumo { setor: string | null; linhas: LinhaResumo[] }

export interface ConteudoAtividade {
  titulo: string;
  modelo: { id: ModeloRelatorioId; nome: string; antesDepois: boolean } | null;
  documento: { rotulo: string; valor: string };
  localizacao: { nome: string | null; endereco: string | null };
  horas: HorasReais;
  /** "3 equipamentos vistoriados · 2 com defeito · 1 parado" (sem zeros); vazio sem atendidos */
  contagem: string;
  escopo: string | null;
  /** As linhas na ordem do resumo (com defeito primeiro; por setor quando agrupado) */
  linhas: LinhaResumo[];
  grupos: GrupoResumo[];
  /** A coluna da situação aparece (seção ligada e algum equipamento atendido) */
  mostrarSituacao: boolean;
  higienizacao: { produto: string | null; fabricante: string | null; registro: string | null; metodo: string | null } | null;
  acompanhante: { nome: string; funcao: string | null } | null;
  /** A observação geral do técnico (o texto dele sem as linhas montadas pelo app); null = não sai */
  observacao: string | null;
  conclusao: { texto: string | null; proximoPasso: string | null } | null;
}

/** O conteúdo e os blocos dos equipamentos como o documento mostra (na ordem do resumo; vistoria sem faixas de antes/depois) */
export type ConteudoComBlocos = ConteudoAtividade & { blocos: BlocoEquipamento[] };

/**
 * A IDENTIFICAÇÃO do equipamento no relatório, um jeito só no resumo e no cabeçalho do bloco (revisão do Edione):
 * "Split Hi-Wall 12.000 BTU/h · Philco PAC12000TFM9 · TAG 0042" (sem TAG, o número de série; com `qr`, o código da
 * etiqueta no fim). Aparelhos iguais na mesma sala se distinguem pela TAG ou pelo número de série.
 */
export function identificacaoEquipamento(b: Pick<BlocoEquipamento, "descricao" | "fabricante" | "tag" | "numeroSerie" | "qr">, op: { qr?: boolean } = {}): string {
  return [
    b.descricao.replace(/\s+—\s+/g, " "), b.fabricante,
    b.tag ? `TAG ${b.tag}` : b.numeroSerie ? `S/N ${b.numeroSerie}` : null,
    op.qr && b.qr ? `QR ${b.qr}` : null,
  ].filter(Boolean).join(" · ");
}

/** O título do bloco e da linha: a sala; sem sala, o nome do equipamento */
export const tituloDoEquipamento = (b: Pick<BlocoEquipamento, "local" | "titulo">) => b.local.principal ?? b.titulo;

const limpo = (v: string | null | undefined) => (v ?? "").trim() || null;
const chave = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Os itens do checklist que pedem atenção: status Atenção ou medição fora do esperado */
const itensEmAtencao = (b: BlocoEquipamento) => b.checklistTipo.flatMap((g) => g.itens).filter((it) => it.status === "ATENCAO" || it.medicao?.fora);

/**
 * O que foi encontrado no equipamento, como o técnico escreveu: a observação de cada item em atenção (sem o nome do
 * item na frente); item sem observação, o nome dele; e a observação do técnico sobre o equipamento. Sem repetição.
 */
export function encontradoNoEquipamento(b: BlocoEquipamento): string[] {
  const textos = [
    ...itensEmAtencao(b).map((it) => limpo(it.observacao) ?? (it.medicao?.fora ? `${it.texto} fora do esperado` : it.texto)),
    ...b.observacoes.map((o) => o.trim()),
  ].filter(Boolean);
  const vistos = new Set<string>();
  return textos.filter((t) => {
    const k = chave(t);
    if (!k || vistos.has(k)) return false;
    vistos.add(k);
    return true;
  });
}

/** A situação que vale para o equipamento: a informada; sem ela, pelo checklist */
const situacaoDoBloco = (b: BlocoEquipamento) => situacaoEfetiva(b.situacao ?? null, itensEmAtencao(b).length > 0);

/**
 * A ordem do resumo e dos blocos: com defeito primeiro (parados, depois em atenção, depois os normais), mantendo a
 * ordem de atendimento dentro de cada situação. Com mais de um setor, por setor: primeiro o setor com o pior caso;
 * sem setor, no fim.
 */
export function agruparResumo(linhas: LinhaResumo[], pesoDe: (l: LinhaResumo) => number): GrupoResumo[] {
  const ordenar = (ls: LinhaResumo[]) => [...ls].sort((a, b) => pesoDe(a) - pesoDe(b));
  const setores = [...new Set(linhas.map((l) => l.setor).filter((s): s is string => !!s))];
  if (setores.length <= 1) return [{ setor: null, linhas: ordenar(linhas) }];
  const grupos: GrupoResumo[] = [...setores, null].map((s) => ({ setor: s, linhas: ordenar(linhas.filter((l) => l.setor === s)) })).filter((g) => g.linhas.length);
  const pior = (g: GrupoResumo) => (g.setor === null ? Infinity : Math.min(...g.linhas.map(pesoDe)));
  return grupos.sort((a, b) => pior(a) - pior(b));
}

export function montarConteudoAtividade(x: EntradaConteudoAtividade): ConteudoComBlocos {
  const modelo = modeloDoTipo(x.tipoOs?.modeloRelatorio);
  const config = x.config ?? CONFIG_RELATORIO_PADRAO;
  const ve = (s: Parameters<typeof mostraSecao>[1]) => mostraSecao(config, s, "cliente");
  const verSituacao = ve("situacaoEquipamento");

  // Os blocos como saem: a situação efetiva (a mesma da tabela) na etiqueta do cabeçalho, nenhuma com a seção
  // desligada; vistoria sem as faixas de antes e depois
  const blocosAtendidos = x.blocos.map((b) => ({
    ...b,
    situacao: verSituacao ? situacaoDoBloco(b) : null,
    ...(!verSituacao && { necessidade: null }),
    ...(modelo && !modelo.antesDepois && { fotos: semAntesDepois(b.fotos) }),
  }));

  // A situação efetiva vale para a ordem mesmo com a seção desligada (o defeito vem antes); a coluna e a contagem, não
  const efetiva = new Map(x.blocos.map((b) => [b.id, situacaoDoBloco(b)]));
  const linhasAtendidas: LinhaResumo[] = blocosAtendidos.map((b) => {
    const s = efetiva.get(b.id)!;
    return {
      id: b.id, sala: b.local.principal, setor: b.local.complemento,
      equipamento: identificacaoEquipamento(b),
      situacao: verSituacao ? s : null,
      encontrado: encontradoNoEquipamento(b),
      precisa: verSituacao ? limpo(b.necessidade) : null,
      defeito: comDefeito(s),
    };
  });
  const grupos = agruparResumo(linhasAtendidas, (l) => PESO_SITUACAO[efetiva.get(l.id)!]);
  const linhas = grupos.flatMap((g) => g.linhas);
  const ordem = new Map(linhas.map((l, i) => [l.id, i]));
  const blocos = [...blocosAtendidos].sort((a, b) => ordem.get(a.id)! - ordem.get(b.id)!);

  const u = x.unidade;
  const enderecoLocal = u ? enderecoStr({ endereco: u.logradouro, numero: u.numero, bairro: u.bairro, cidade: u.cidade, estado: u.estado, cep: u.cep }) : "";
  const a = x.atividade;
  const higienizacao = modelo?.id === "HIGIENIZACAO" ? higienizacaoDoRelatorio({
    produto: a.higienizacaoProduto, fabricante: a.higienizacaoFabricante, registro: a.higienizacaoRegistro, metodo: a.higienizacaoMetodo,
  }, x.higienizacaoPadrao ?? null) : null;
  const higienizacaoVisivel = higienizacao && {
    ...(ve("higienizacaoProduto") ? { produto: higienizacao.produto, fabricante: higienizacao.fabricante, registro: higienizacao.registro } : { produto: null, fabricante: null, registro: null }),
    metodo: ve("higienizacaoMetodo") ? higienizacao.metodo : null,
  };
  const acompanhante = ve("acompanhante") && limpo(a.acompanhanteNome) ? { nome: limpo(a.acompanhanteNome)!, funcao: limpo(a.acompanhanteFuncao) } : null;
  const conclusao = { texto: limpo(a.relatorioConclusao), proximoPasso: limpo(a.relatorioProximoPasso) };

  return {
    titulo: tituloDoRelatorio(x.tipoOs?.nome, modelo),
    modelo: modelo ? { id: modelo.id, nome: modelo.nome, antesDepois: modelo.antesDepois } : null,
    documento: { rotulo: rotuloDocumento(x.cliente.cpfCnpj, x.cliente.tipoPessoa), valor: formatarCpfCnpj(x.cliente.cpfCnpj) },
    // A localização atendida com o endereço DELA; sem endereço cadastrado na localização, o do cliente
    localizacao: { nome: u?.nome ?? null, endereco: enderecoLocal || enderecoStr(x.cliente) || null },
    horas: horasReais(a),
    contagem: textoContagem({
      atendidos: linhas.length,
      comDefeito: verSituacao ? linhas.filter((l) => l.defeito).length : 0,
      parados: linhas.filter((l) => l.situacao === "PARADO").length,
    }, modelo?.participio ?? PARTICIPIO_PADRAO),
    escopo: textoEscopo(linhas.length, x.totalDaLocalizacao ?? null),
    linhas,
    grupos: linhas.length ? grupos : [],
    mostrarSituacao: verSituacao && linhas.length > 0,
    higienizacao: higienizacaoVisivel && Object.values(higienizacaoVisivel).some(Boolean) ? higienizacaoVisivel : null,
    acompanhante,
    observacao: observacaoGeral(textoDoTecnico(a)),
    conclusao: ve("conclusao") && (conclusao.texto || conclusao.proximoPasso) ? conclusao : null,
    blocos,
  };
}
