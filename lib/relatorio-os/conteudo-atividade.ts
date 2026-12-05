/**
 * R4 (teste de campo 05/12): o CONTEÚDO do relatório da atividade, montado UMA vez para a página do link e para o PDF
 * (um jeito só). Puro: recebe o que o servidor carregou e a configuração de impressão; devolve o que o documento
 * mostra, já decidido:
 *
 *  - título pelo tipo de serviço (lib/relatorio-os/modelos);
 *  - documento do cliente com o rótulo certo (CPF ou CNPJ) e a LOCALIZAÇÃO atendida com o endereço dela;
 *  - horas reais (chegada, início, fim, duração; lib/relatorio-os/horas), nunca a hora agendada como início;
 *  - RESUMO NO TOPO: a contagem (nunca zerada), o escopo "atendidos N de M da localização" e a tabela curta por
 *    equipamento (ambiente, equipamento, situação, o que precisa), que é também o índice do link;
 *  - quem acompanhou no local, o texto do técnico (lib/relatorio-os/texto-atividade) e a conclusão do escritório;
 *  - as seções do modelo: vistoria (resumo de defeitos; sem faixas de antes/depois e sem as etiquetas de contagem do
 *    checklist) e higienização (produto com fabricante e registro, método).
 */
import { formatarCpfCnpj } from "@/lib/utils";
import { rotuloDocumento } from "@/lib/documento";
import { enderecoStr } from "@/components/relatorio/cabecalho-relatorio";
import { CONFIG_RELATORIO_PADRAO, mostraSecao, type ConfigRelatorioOs } from "@/lib/relatorio-os/config";
import { higienizacaoDoRelatorio, modeloDoTipo, tituloDoRelatorio, type DadosHigienizacao, type ModeloRelatorioId } from "@/lib/relatorio-os/modelos";
import { comDefeito, textoContagem, textoEscopo, type SituacaoEquipamento } from "@/lib/relatorio-os/situacao";
import { horasReais, type HorasReais } from "@/lib/relatorio-os/horas";
import { textoDoTecnico } from "@/lib/relatorio-os/texto-atividade";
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

export interface LinhaResumo {
  id: string; ambiente: string | null; equipamento: string; tag: string | null; qr: string | null;
  situacao: SituacaoEquipamento | null; necessidade: string | null; defeito: boolean;
}
export interface DefeitoVistoria { id: string; equipamento: string; ambiente: string | null; situacao: SituacaoEquipamento | null; necessidade: string | null; itens: string[]; observacoes: string[] }

export interface ConteudoAtividade {
  titulo: string;
  modelo: { id: ModeloRelatorioId; nome: string; antesDepois: boolean; contagemChecklist: boolean } | null;
  documento: { rotulo: string; valor: string };
  localizacao: { nome: string | null; endereco: string | null };
  horas: HorasReais;
  /** "3 equipamentos atendidos · 1 com defeito · 1 parado" (sem zeros); vazio sem atendidos */
  contagem: string;
  escopo: string | null;
  linhas: LinhaResumo[];
  /** A coluna/etiqueta de situação aparece (seção ligada e algum equipamento com situação) */
  mostrarSituacao: boolean;
  /** A coluna "O que precisa" aparece (seção ligada e algum equipamento com o texto) */
  mostrarNecessidade: boolean;
  /** Vistoria: os equipamentos com defeito (situação com restrição/parado; sem situação, item em atenção) */
  defeitos: DefeitoVistoria[] | null;
  higienizacao: { produto: string | null; fabricante: string | null; registro: string | null; metodo: string | null } | null;
  acompanhante: { nome: string; funcao: string | null } | null;
  relato: string | null;
  conclusao: { texto: string | null; proximoPasso: string | null } | null;
}

/** O conteúdo e os blocos dos equipamentos como o documento mostra (vistoria: sem faixas de antes/depois; situação conforme a seção) */
export type ConteudoComBlocos = ConteudoAtividade & { blocos: BlocoEquipamento[] };

const limpo = (v: string | null | undefined) => (v ?? "").trim() || null;

/** O item do checklist que pede atenção: status Atenção ou medição fora do esperado (com a observação dele) */
function itensEmAtencao(b: BlocoEquipamento): string[] {
  return b.checklistTipo.flatMap((g) => g.itens)
    .filter((it) => it.status === "ATENCAO" || it.medicao?.fora)
    .map((it) => (it.observacao ? `${it.texto}: ${it.observacao}` : it.texto));
}

/** Com defeito: pela situação informada; sem ela, por algum item em atenção */
const temDefeito = (b: BlocoEquipamento) => (b.situacao ? comDefeito(b.situacao) : itensEmAtencao(b).length > 0);

export function montarConteudoAtividade(x: EntradaConteudoAtividade): ConteudoComBlocos {
  const modelo = modeloDoTipo(x.tipoOs?.modeloRelatorio);
  const config = x.config ?? CONFIG_RELATORIO_PADRAO;
  const ve = (s: Parameters<typeof mostraSecao>[1]) => mostraSecao(config, s, "cliente");
  const verSituacao = ve("situacaoEquipamento");

  // Os blocos como saem: sem a situação quando a seção está desligada; vistoria sem as faixas de antes e depois
  const blocos = x.blocos.map((b) => ({
    ...b,
    ...(!verSituacao && { situacao: null, necessidade: null }),
    ...(modelo && !modelo.antesDepois && { fotos: semAntesDepois(b.fotos) }),
  }));

  const linhas: LinhaResumo[] = blocos.map((b) => ({
    id: b.id, ambiente: [b.local.principal, b.local.complemento].filter(Boolean).join(" · ") || null, equipamento: b.titulo,
    tag: b.tag, qr: b.qr ?? null, situacao: b.situacao ?? null, necessidade: b.necessidade ?? null, defeito: temDefeito(b),
  }));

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
    modelo: modelo ? { id: modelo.id, nome: modelo.nome, antesDepois: modelo.antesDepois, contagemChecklist: modelo.contagemChecklist } : null,
    documento: { rotulo: rotuloDocumento(x.cliente.cpfCnpj, x.cliente.tipoPessoa), valor: formatarCpfCnpj(x.cliente.cpfCnpj) },
    // A localização atendida com o endereço DELA; sem endereço cadastrado na localização, o do cliente
    localizacao: { nome: u?.nome ?? null, endereco: enderecoLocal || enderecoStr(x.cliente) || null },
    horas: horasReais(a),
    contagem: textoContagem({ atendidos: linhas.length, comDefeito: linhas.filter((l) => l.defeito).length, parados: linhas.filter((l) => l.situacao === "PARADO").length }),
    escopo: textoEscopo(linhas.length, x.totalDaLocalizacao ?? null),
    linhas,
    mostrarSituacao: linhas.some((l) => l.situacao),
    mostrarNecessidade: linhas.some((l) => l.necessidade),
    defeitos: modelo?.id === "VISTORIA" && ve("vistoriaDefeitos")
      ? blocos.filter(temDefeito).map((b) => ({
        id: b.id, equipamento: b.titulo, ambiente: [b.local.principal, b.local.complemento].filter(Boolean).join(" · ") || null,
        situacao: b.situacao ?? null, necessidade: b.necessidade ?? null, itens: itensEmAtencao(b), observacoes: b.observacoes,
      }))
      : null,
    higienizacao: higienizacaoVisivel && Object.values(higienizacaoVisivel).some(Boolean) ? higienizacaoVisivel : null,
    acompanhante,
    relato: textoDoTecnico(a),
    conclusao: ve("conclusao") && (conclusao.texto || conclusao.proximoPasso) ? conclusao : null,
    blocos,
  };
}
