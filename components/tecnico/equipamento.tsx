"use client";

import { guardarEquipamentoAberto, saiuDoEquipamento } from "@/lib/tecnico/equipamento-aberto";
import { ROTULO_SITUACAO_APP, comissoesDaTela, type ComissaoRetrato } from "@/lib/tecnico/comissao";
import { useEffect, useMemo, useRef, useState } from "react";
import { BarraInterna, tituloDaBarra } from "@/components/tecnico/barra-interna";
import { BotaoComentarios } from "@/components/tecnico/comentarios";
import { AlertTriangle, Check, CheckCheck, ChevronDown, ChevronLeft, ChevronRight, CircleSlash, Fan, MoreHorizontal, Package, Undo2, Unlink, UserX } from "lucide-react";
import { ESCOLHIDO, NAO_ESCOLHIDO, SIGNIFICADO_ITEM } from "@/components/tecnico/escolha";
import { toqueLeve } from "@/lib/haptico";
import { FaixaDesfazer, mostrarDesfazer, useDesvincular } from "@/components/tecnico/desvincular";
import { textoQr } from "@/lib/tecnico/linha-os";
import { faixaSomenteLeitura } from "@/lib/tecnico/somente-leitura";
import { MSG_EXECUCAO_SEM_PERMISSAO } from "@/lib/tecnico/acao-os";
import { FaixaPausa } from "@/components/tecnico/pausa";
import { cn, formatarMoeda } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import { confirmar, toast } from "@/components/ui/avisos";
import { ToqueNaCamada, useFecharComRascunho } from "@/components/tecnico/fechar-com-rascunho";
import { osEncerrada } from "@/lib/os/prazo-execucao";
import { Dica } from "@/components/ui/dica";
import { CampoFormulario } from "@/components/os/execucao-equipamento";
import { camposVisiveis } from "@/lib/formularios/perguntas";
import { BotaoFoto, ObservacaoVoz, type MarcaFoto } from "@/components/tecnico/captura";
import { FotosDoEquipamento, MiniaturaFotoEquip } from "@/components/tecnico/fotos-equipamento";
import { SituacaoDoEquipamento, useGravarSituacao, type CaixaProblema } from "@/components/tecnico/situacao-equipamento";
import {
  MSG_LEMBRETE_FOTO_PROBLEMA, REGRAS_SITUACAO_RETRATO_ANTIGO, caixasDeTexto, ehFotoProblema, lembrarFotoProblema, situacaoDoTudoNormal,
} from "@/lib/tecnico/situacao-equipamento";
import { ConteudoProximo, FIM_SOBRE_O_RODAPE, ICONE_BARRA, ITEM_MENU_OS, LISTA_MENU_OS, PartesDoEquipamento, RODAPE_SOBRE_A_BARRA, ServicoNoEquipamento, useMedirRodape } from "@/components/tecnico/os-moldura";
import { ROTULO_PROXIMO_EQUIPAMENTO, ROTULO_VOLTAR_PARA_ATIVIDADE } from "@/lib/tecnico/conferir-conclusao";
import { destinoDoProximo, linhaDoEquipamento, ordemNoApp, temVariosLocais, textoDaLinha, textoPosicao } from "@/lib/tecnico/equipamento-na-lista";
import { etapaDasFotos, etapaInicial, comRotuloDoConteudo, etapasDoTipo, etapasFeitas, etiquetaDaResposta, proximaEtapa, type EtapaEquipamento } from "@/lib/tecnico/etapas-equipamento";
import { antesDepoisAutomatico, perfilDoTipoOs } from "@/lib/os/perfil-tipo-os";
import { GruposAntesDepois } from "@/components/tecnico/fotos-antes-depois";
import {
  ROTULO_GRUPO, rotuloIniciarPasso, rotuloPassoIniciado, ROTULO_PASSO_CAMERA, ROTULO_TIRAR_FOTO_ANTES, botaoDoPasso, contarAoAbrir, fotosDoGrupo,
  momentoDaCamera, operacaoMoverFoto,
} from "@/lib/tecnico/camera-antes-depois";
import { horaBR } from "@/lib/fuso";
import { avisoFotosAntesDepois } from "@/lib/tecnico/fotos-os";
import { ROTULO_FOTOS_DEPOIS, ROTULO_SEGUIR_SEM_FOTO, TITULO_AVISO_FOTOS, faltaFotos, regraDeFotos, salasSemFotos, semReavaliar, textoFaltaFotos, type SalaSemFoto } from "@/lib/tecnico/fotos-minimas";
import { AvisoFotosMinimas } from "@/components/tecnico/fotos-minimas";
import { TEXTO_TOM } from "@/components/tecnico/estado-linha";
import { BotaoCamera, CameraSequencia, cameraAoVivoDisponivel, HostDaCamera, type DesfazerFoto, type PassoFoto } from "@/components/tecnico/camera-sequencia";
import { pedirMovimento } from "@/lib/tecnico/orientacao-foto";
import { irPara, useTecnico, voltarPara } from "@/components/tecnico/contexto";
import {
  MSG_DESFAZER_GRAVACOES_SUBINDO, MSG_DESFAZER_SUBINDO, MSG_DESFEITO_APARELHO, MSG_DESFEITO_SERVIDOR, planoDesfazer, podeDesfazerCadastro, textoConfirmarDesfazer,
} from "@/lib/tecnico/desfazer-cadastro";
import { MateriaisUsados } from "@/components/tecnico/materiais";
import { ContarOQueFoiFeito } from "@/components/tecnico/contar";
import { AvisoInativo } from "@/components/tecnico/aviso-inativo";
import { SeloGarantia } from "@/components/tecnico/garantia";
import { FolhaCorrigirEquipamento } from "@/components/tecnico/corrigir-equipamento";
import { MSG_ILEGIVEL_AVISADA, MSG_ILEGIVEL_GUARDADA, ROTULO_ETIQUETA_ILEGIVEL } from "@/lib/equipamento/etiqueta-ilegivel";
import { ROTULO_COMPLETAR_CADASTRO, textoFaltaDaEtiqueta } from "@/lib/tecnico/cadastro-equipamento";
import { TelaFichaEquipamento } from "@/components/tecnico/ficha-equipamento";
import { TelaUnidadeExterna, equipamentoEhExterno } from "@/components/tecnico/unidade-externa";
import { podeEditarDadosDaExterna } from "@/lib/tecnico/unidade-externa";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { medicaoAnteriorDoItem, textoMedicaoAnterior } from "@/lib/tecnico/ficha-equipamento";
import { novoClientId } from "@/lib/tecnico/offline/motor";
import { naoAtendido as ehNaoAtendido, proximoEquipamento, tudoNormalNoEquipamento } from "@/lib/tecnico/offline/estado";
import { MOTIVOS_NAO_ATENDIDO } from "@/lib/tecnico/motivos-nao-atendido";
import { avisoColega } from "@/lib/tecnico/autoria";
import { MAX_FOTOS_EQUIPAMENTO_ATIVIDADE, MSG_LIMITE_FOTOS_EQUIPAMENTO, MSG_MEDICAO_GRANDE, UNIDADES_SUGERIDAS, VALOR_MAX_MEDICAO } from "@/lib/checklist/tipo";
import { podeSerNegativa, SinalDeMenos, trocarSinal } from "@/components/tecnico/sinal-de-menos";
import { avaliarFaixa, avisoFaixa, ehCalculada, faixaNaUnidade, GRANDEZA, grandezaDoItem, textoFaixa } from "@/lib/checklist/faixas";
import { listaCurta, progressoDoChecklist, ROTULO_STATUS, type StatusItem } from "@/lib/execucao/pendencias";
import { ROTULO_MEDICOES_NA, ROTULO_MEDIR, acaoDasMedicoes, secaoAbertaAoAbrir, secaoDoItem, secoesDoChecklist, textoMedicoesNa, type ChaveSecaoChecklist } from "@/lib/tecnico/secoes-checklist";
import { ROTULO_ESTADO_EQUIPAMENTO, estadoDoEquipamento, type EstadoEquipamento } from "@/lib/tecnico/estado-do-equipamento";
import { contagemDoEquipamento, progressoComFotos, textoFaltam } from "@/lib/tecnico/contagem-equipamento";
import { useAoSairDaTela } from "@/lib/tecnico/ao-sair-da-tela";
import { responderSemFoto, semFotoRespondidos } from "@/lib/tecnico/sem-foto-respondido";
import type { EquipamentoInfo, EquipamentoTela, ExecucaoTela, FotoTela, ItemTela, NovaOperacao, OperacaoFila, RespostaTela, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

/** O que o "N de M" do topo conta (o mesmo número do "Faltam N" do rodapé) */
export const DICA_PROGRESSO_EQUIPAMENTO = "Itens prontos: com resposta e, quando pedidas, a foto e a observação.";
/** QA-01: com fotos mínimas no tipo de OS, as fotos de antes e de depois contam como passos */
export const DICA_PROGRESSO_COM_FOTOS = "Itens prontos e as fotos de antes e de depois que o tipo de OS pede.";

const srcAudio = (r?: RespostaTela) => (r?.audioLocal ? r.audioLocal : r?.audioId ? `/api/checklist-respostas/${r.audioId}/audio` : null);
/** Item 9 (A33): o áudio do "O que está acontecendo" — o do aparelho (ainda na fila) ou o do servidor */
export const srcAudioSituacao = (e: Pick<EquipamentoTela, "situacaoAudio" | "situacaoAudioLocal" | "vinculoId">) =>
  e.situacaoAudioLocal !== undefined ? e.situacaoAudioLocal : e.situacaoAudio && e.vinculoId ? `/api/atividade-equipamentos/${e.vinculoId}/audio-situacao` : null;

/** O texto da faixa do "Desfazer" do "Tudo normal" (rótulo e número) */
/** O nome do "Tudo normal" para o leitor de tela (varredura do app, 22/12: dizia "os 1 itens") */
export const rotuloTudoNormal = (n: number) => `Tudo normal: marca OK ${n === 1 ? "o item" : `os ${n} itens`} ainda sem resposta`;
export const textoTudoNormal = (n: number, normal: boolean) => `${n === 1 ? "1 item OK" : `${n} itens OK`}${normal ? ", situação Normal" : ""}`;

/** Item 9 (A33): o lembrete da foto do problema é ÚNICO por equipamento (nesta sessão do app) */
const LEMBRADOS_FOTO_PROBLEMA = new Set<string>();

/** Número digitado no celular ("12,5", "-3", "1.234,5") → número; vazio → null; inválido → NaN. */
export function lerNumero(t: string): number | null {
  const s = t.trim().replace(/\s/g, "");
  if (!s) return null;
  const normal = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
  return /^-?\d+(\.\d+)?$/.test(normal) ? Number(normal) : Number.NaN;
}
const mostrarNumero = (v: number | null) => (v === null ? "" : String(v).replace(".", ","));

/**
 * T2 (9): os botões OK / Atenção / N/A sóbrios — o escolhido fica marcado em neutro (borda escura, fundo cinza claro),
 * sem o verde chapado; o estado aparece na etiqueta discreta ao lado do item (`etiquetaDaResposta`).
 */
/** Hotfix iPhone: o N/A escolhido (texto longo e medição) em cinza escuro sólido, como na barra do checklist */
const CHIP_ATIVO = ESCOLHIDO[SIGNIFICADO_ITEM.NAO_SE_APLICA];
const CHIP: Record<StatusItem, { rotulo: string; Icone: typeof Check }> = {
  OK: { rotulo: "OK", Icone: Check },
  ATENCAO: { rotulo: "Atenção", Icone: AlertTriangle },
  NAO_SE_APLICA: { rotulo: "N/A", Icone: CircleSlash },
};

/** A etiqueta discreta do estado do item (texto no tom do estado; sem pílula, sem fundo) */
function EtiquetaItem({ status }: { status?: string | null }) {
  const e = etiquetaDaResposta(status);
  if (!e) return null;
  return <span className={cn("shrink-0 text-xs font-semibold", TEXTO_TOM[e.tom])} data-etiqueta-item={status ?? undefined}>{e.rotulo}</span>;
}

interface Props {
  x: ExecucaoTela;
  e: EquipamentoTela;
  registrar: (ops: NovaOperacao[]) => Promise<void>;
  /** Endereço da OS (vem do cartão) para a marca d'água das fotos, quando ligada */
  endereco?: string | null;
  /** Código do QR do equipamento (ex.: o número gerado no cadastro em campo), para o técnico anotar */
  qr?: string | null;
  /** COM-2B: a comissão de quem está com o aparelho (vem do retrato); null/ausente = não se aplica */
  comissao?: ComissaoRetrato | null;
  /** A23: a legenda das fotos se corrige (lib/tecnico/offline/estado › podeEditarLegenda); ausente = só pela OS encerrada */
  podeLegenda?: boolean;
  /** T3 (17): os equipamentos da unidade — a ficha mostra a condensadora a que ele está ligado e as internas dela */
  daUnidade?: readonly EquipamentoInfo[];
  /** N8: a última gravação deste aparelho neste equipamento (lib/tecnico/autoria › ultimoToqueNoAparelho); null = nenhuma */
  ultimoToque?: number | null;
  /** N6: o retrato e a fila desta atividade (desfazer o próprio cadastro em campo); ausentes = sem a ação */
  r?: RetratoAtividade;
  fila?: OperacaoFila[];
  /** P-07: veio do atalho das fotos do "Antes de concluir": abre na etapa das fotos (lib/tecnico/etapas-equipamento);
   *  "camera" = do botão "Tirar as fotos": já com a câmera aberta nas fotos que faltam */
  abrirNasFotos?: boolean | "camera";
}

/**
 * UM equipamento, em etapas e no "dedão": Antes (fotos) › Checklist e medições ("Tudo normal" marca OK o que está
 * sem resposta; Atenção pede foto + observação, que pode ser falada; medição é número + unidade, e fora da faixa
 * vira "Atenção" com a foto a um toque) › Depois (fotos e observação). "Concluir e ir para o próximo" fica sempre
 * embaixo; materiais do equipamento e "não atendido" ficam no ⋯. Tudo grava no aparelho.
 */
export function TelaEquipamento({ x, e, registrar, endereco, qr, comissao, podeLegenda: podeLegendaDaOs, daUnidade, ultimoToque = null, r, fila, abrirNasFotos = false }: Props) {
  const atividadeId = x.atividade.id;
  const equipamentoId = e.equipamento.id;
  const { motor, config, usuario } = useTecnico();
  // O app fechado com o equipamento na tela não passa por aqui: ao voltar, a OS leva de novo a ele
  useEffect(() => { guardarEquipamentoAberto(atividadeId, equipamentoId); return () => saiuDoEquipamento(atividadeId, equipamentoId); }, [atividadeId, equipamentoId]);
  // N6: o equipamento que ELE cadastrou em campo nesta OS se desfaz pelo ⋯, antes de concluir
  const desfazivel = !!r && !!fila && podeDesfazerCadastro(x, fila, equipamentoId);
  async function desfazerCadastro() {
    setMenu(false);
    if (!motor || !r) return;
    const plano0 = planoDesfazer(r, await motor.banco.filaDaAtividade(atividadeId), equipamentoId);
    if (!plano0.ok) { toast(plano0.motivo, "erro"); return; }
    if (!(await confirmar({ titulo: "Desfazer o cadastro?", mensagem: textoConfirmarDesfazer(plano0), perigo: true, confirmarTexto: "Desfazer cadastro" }))) return;
    // A fila pode ter andado durante a confirmação (o cadastro subiu): vale o plano de agora
    const plano = planoDesfazer(r, await motor.banco.filaDaAtividade(atividadeId), equipamentoId);
    if (!plano.ok) { toast(plano.motivo, "erro"); return; }
    if (!(await motor.retirarPendentes(plano.retirar))) { toast(plano.onde === "aparelho" ? MSG_DESFAZER_SUBINDO : MSG_DESFAZER_GRAVACOES_SUBINDO, "info"); return; }
    if (plano.onde === "servidor") await registrar([{ tipo: "desfazerCadastroEquipamento", atividadeId, dados: { equipamentoId } }]);
    toast(plano.onde === "aparelho" ? MSG_DESFEITO_APARELHO : MSG_DESFEITO_SERVIDOR);
    irPara({ ver: "os", a: atividadeId }, true);
  }
  // T5: tirar da OS o equipamento vinculado em campo (por ele, ou ele é o responsável)
  const desvincular = useDesvincular({ r, x, registrar });
  const desvinculavel = desvincular.regra(e).pode;
  // Sem permissão de registrar (só OS › Visualizar): só leitura, como a OS encerrada (varredura do app, 22/12)
  const so = x.bloqueada || !usuario.podeGravar;
  const marca = { osNumero: x.os.numero, endereco };
  const [atencao, setAtencao] = useState<ItemTela | null>(null);
  const [mostrarFaltas, setMostrarFaltas] = useState(false);
  const [naoAtendido, setNaoAtendido] = useState(false);
  const marcadoNaoAtendido = ehNaoAtendido(e);
  const [menu, setMenu] = useState(false);
  const [materiais, setMateriais] = useState(false);
  const [ficha, setFicha] = useState(false);
  // Item 12 (A30+A31): a unidade externa pelo "⋯", com o módulo Equipamentos (o servidor confere tudo de novo):
  //  - ligar/desligar e as fotos: o cadastro em campo ligado (o mesmo interruptor da série e da etiqueta) e
  //    "Equipamentos › Editar" (a mesma permissão da ligação no escritório);
  //  - os dados da externa (só na evaporadora): a correção do cadastro da empresa (A24/A30) — "Não" esconde a edição
  const podeEditarEquip = usePermissoes().pode("equipamentos", "editar");
  const podePularFotos = usePermissoes().pode("ordens", "concluirSemFotos");
  const comModuloEquip = !so && r?.modulos?.equipamentos !== false;
  const podeExterna = {
    ligar: comModuloEquip && !!config?.cadastrarEquipamento && podeEditarEquip,
    dados: comModuloEquip && podeEditarDadosDaExterna(config?.corrigirEquipamento) && !equipamentoEhExterno(e.equipamento),
  };
  const [telaExterna, setTelaExterna] = useState(false);
  const ilegivel = !!e.equipamento.etiquetaIlegivel || !!r?.fichas?.[equipamentoId]?.etiquetaIlegivel;
  const faltaCadastro = textoFaltaDaEtiqueta(e.equipamento, ilegivel);
  const sugestaoEnviada = r?.correcao?.modo === "SUGERE"
    && (!!e.equipamento.correcaoLocal?.campos.some((c) => c === "Marca" || c === "Modelo") || (r.fichas?.[equipamentoId]?.sugestoesPendentes ?? 0) > 0);
  const podeCompletar = !so && !!r?.correcao;
  const [completar, setCompletar] = useState(false);
  // Sem etiqueta ou com ela apagada: um toque avisa o escritório e a visita segue (sem sinal também)
  const avisarIlegivel = async () => {
    await registrar([{ tipo: "etiquetaIlegivel", atividadeId: x.atividade.id, equipamentoId } as NovaOperacao]);
    toast(typeof navigator !== "undefined" && !navigator.onLine ? MSG_ILEGIVEL_GUARDADA : MSG_ILEGIVEL_AVISADA);
  };
  // Item 7: a última medição de cada item (outra visita), ao lado do campo — o técnico compara ao medir de novo
  const medicoesAnteriores = r?.fichas?.[equipamentoId]?.medicoes;
  const anteriorDe = (it: ItemTela) => { const m = medicaoAnteriorDoItem(medicoesAnteriores, it); return m ? textoMedicaoAnterior(m) : null; };
  const topo = useRef<HTMLDivElement>(null);
  // T1: o fim da tela fica acima do rodapé fixo (a última linha não some atrás dele)
  const medirRodape = useMedirRodape();

  const ativos = e.itens.filter((i) => i.ativo);
  const { feitos } = progressoDoChecklist(e.itens, e.respostas);
  const semResposta = ativos.filter((i) => i.tipoResposta === "OK_ATENCAO_NA" && !e.respostas[i.id]?.status).length;
  // D4: legenda opcional das fotos antes/depois — enquanto a OS não estiver encerrada (a mesma regra das fotos do serviço)
  // A23: quem abre o equipamento (a OS) sabe se a conclusão ainda está só no aparelho; sem isso, a regra da OS
  const podeLegenda = podeLegendaDaOs ?? !osEncerrada(x.os.status);
  const legendar = (f: FotoTela, legenda: string) =>
    void registrar([{ tipo: "fotoLegenda", atividadeId: x.atividade.id, dados: { ...(f.clientId ? { clientId: f.clientId } : { id: f.id! }), legenda } }]).then(() => toast(legenda ? "Legenda salva." : "Legenda do sistema de volta."));
  // Item 9: a foto do problema da situação fica só na caixa "O que está acontecendo" (fora das fotos gerais e das do item)
  const fotosDe = (itemId: string | null, momento: "ANTES" | "DEPOIS" | null) => e.fotos.filter((f) => !ehFotoProblema(f) && f.itemId === itemId && (itemId ? true : f.momento === momento));
  // Item 9 (A22+A33): como a empresa usa a Situação (o retrato traz; retrato antigo = opcional, como antes)
  const regras = x.regrasSituacao ?? REGRAS_SITUACAO_RETRATO_ANTIGO;
  // As etapas: Antes › Checklist e medições › Depois (guiam, não travam: o técnico vai e volta pelo passo a passo).
  // T2 (13): o tipo de OS define as abas — vistoria: Fotos › Checklist e medições; e se a OS mostra Materiais
  const perfil = perfilDoTipoOs(x.atividade.tipoOs);
  const etapas = comRotuloDoConteudo(etapasDoTipo(perfil.etapasEquipamento), { checklist: !!e.itens.length, formulario: !!e.formulario });
  const temEtapa = (id: EtapaEquipamento) => etapas.some((et) => et.id === id);
  // A1: antes e depois automático — UMA câmera (no rodapé); o grupo vem do passo: a primeira passagem é ANTES; depois
  // de "Iniciar limpeza", ou de volta ao equipamento que já tinha fotos (o que havia quando a tela abriu), é DEPOIS
  const automatico = antesDepoisAutomatico(perfil);
  const [aoAbrir] = useState(() => contarAoAbrir(e.fotos));
  // T2 (20): sem foto de antes ou de depois — aviso que não trava, no botão de concluir. Item 16 (2ª rodada): com as
  // fotos mínimas do tipo de OS, o texto é o do mínimo (e o Próximo abre o aviso com as salas); sem regra, como antes
  const regraFotos = regraDeFotos(x.atividade.tipoOs);
  const faltaAqui = faltaFotos(e.fotos, regraFotos);
  // QA-01: o mínimo de antes do tipo de OS entra no passo — faltando, a câmera fica em Antes e o botão do passo é
  // "Tirar foto de antes" (a atividade concluída não é reavaliada: lib/tecnico/fotos-minimas › semReavaliar)
  const regraAgora = semReavaliar(x.atividade.status) ? null : regraFotos;
  const passoCamera = { limpezaIniciada: !!e.limpezaIniciadaEm, aoAbrir, antesAgora: fotosDoGrupo(e.fotos, "ANTES").length, antesMinimo: regraAgora?.antes ?? 0, situacaoEscolhida: !!e.situacao };
  const momentoCamera = momentoDaCamera(passoCamera);
  const botaoPasso = botaoDoPasso(passoCamera);
  const avisoFotos = regraFotos ? (faltaAqui ? textoFaltaFotos(faltaAqui) : null) : avisoFotosAntesDepois(perfil, e.fotos);
  const [salasAviso, setSalasAviso] = useState<SalaSemFoto<EquipamentoTela>[] | null>(null);
  const quadro = { fotosAntes: fotosDe(null, "ANTES").length, fotosDepois: fotosDe(null, "DEPOIS").length, fotosGerais: fotosDe(null, null).length, respondidos: feitos, completo: e.completo };
  const [etapa, setEtapa] = useState<EtapaEquipamento>(() =>
    (abrirNasFotos ? etapaDasFotos(etapas, !!faltaAqui && faltaAqui.antes.tem < faltaAqui.antes.minimo) : null) ?? etapaInicial(quadro, etapas));
  const feitasEtapas = etapasFeitas(quadro);
  const seguinteEtapa = proximaEtapa(etapa, etapas);
  const irParaEtapa = (et: EtapaEquipamento) => { setEtapa(et); topo.current?.scrollIntoView?.({ behavior: "smooth" }); };
  const materiaisDoEquip = (x.materiais ?? []).filter((m) => m.equipamentoId === equipamentoId).length;
  const faltando = useMemo(() => new Set([...e.faltas.semResposta, ...e.faltas.semFoto, ...e.faltas.semObservacao]), [e.faltas]);
  // Direção A: o checklist em seções (Checklist, Medições). Ao abrir, só a primeira pendente fica aberta; as resolvidas
  // recolhidas com a contagem. A seção que fica resolvida durante o serviço continua aberta (nada pula debaixo do dedo)
  // e a próxima pendente abre. "Ver o que falta" e os atalhos para um item abrem a seção dele
  const secoes = useMemo(() => secoesDoChecklist(e.itens, e.respostas, faltando), [e.itens, e.respostas, faltando]);
  const [abertas, setAbertas] = useState<ReadonlySet<ChaveSecaoChecklist>>(() => { const k = secaoAbertaAoAbrir(secoes); return new Set(k ? [k] : []); });
  const abrirSecoes = (ks: ChaveSecaoChecklist[]) => setAbertas((a) => (ks.every((k) => a.has(k)) ? a : new Set([...a, ...ks])));
  const alternarSecao = (k: ChaveSecaoChecklist) => setAbertas((a) => { const n = new Set(a); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const resolvidas = useRef(new Set(secoes.filter((sc) => sc.resolvida).map((sc) => sc.chave)));
  useEffect(() => {
    const agora = secoes.filter((sc) => sc.resolvida).map((sc) => sc.chave);
    const novas = agora.some((k) => !resolvidas.current.has(k));
    resolvidas.current = new Set(agora);
    const pendente = secaoAbertaAoAbrir(secoes);
    if (novas && pendente) setAbertas((a) => (a.has(pendente) ? a : new Set([...a, pendente])));
  }, [secoes]);
  const abrirSecaoDoItem = (itemId: string) => { const it = e.itens.find((i) => i.id === itemId); if (it) abrirSecoes([secaoDoItem(it)]); };
  const estado = estadoDoEquipamento(e);
  // A18: a posição e as setas seguem a ordem da lista da OS (por bloco e sala: lib/tecnico/equipamento-na-lista)
  const ordem = ordemNoApp(x.equipamentos);
  const posicao = ordem.findIndex((q) => q.equipamento.id === equipamentoId);
  const total = ordem.length;
  const anterior = posicao > 0 ? ordem[posicao - 1].equipamento.id : null;
  const seguinte = posicao >= 0 && posicao < total - 1 ? ordem[posicao + 1].equipamento.id : null;
  // Para onde o "Concluir equipamento" leva: o próximo ainda por fazer (ou a OS, quando acabou)
  const proxId = proximoEquipamento(x, equipamentoId);
  const destino = destinoDoProximo(x, proxId, (id) => r?.equipamentosUnidade.find((u) => u.id === id)?.qr?.codigo);
  // App de campo, item 1 (OS-4479, 19/12): dentro do equipamento, o botão nunca conclui a atividade. Sem próximo, ele
  // diz "Voltar para a atividade"; o Concluir atividade só existe na tela da atividade, com o resumo dos equipamentos
  // A18: a identidade do equipamento, a mesma da linha da lista (a sala em letra grande; o bloco, o tipo e a marca)
  const linha = linhaDoEquipamento(e.equipamento, { comLocal: temVariosLocais(x.equipamentos) });
  const pular = (id: string) => irPara({ ver: "os", a: atividadeId, e: id }, true);

  // T1: UMA conta do que falta (o topo "N de M", o banner e o "Faltam N" do rodapé dizem o mesmo número)
  const contagem = useMemo(() => contagemDoEquipamento(e), [e]);
  // QA-01: o progresso do topo conta também as fotos mínimas (um passo por lado pedido). Antes, "20 de 20" e a barra
  // cheia e verde num equipamento sem foto de antes, que a OS não contava como feito
  const progresso = progressoComFotos(contagem, e, regraAgora);
  // Y8: cada pendência do banner vira um botão que PULA ao item (as faltas guardam o TEXTO do item)
  const pendencias = useMemo(() => {
    const idDoTexto = (t: string) => e.itens.find((i) => i.texto === t)?.id ?? null;
    return contagem.pendencias.map((p) => ({ chave: p.chave, rotulo: p.rotulo, alvo: p.alvo ?? (p.item === null ? "formulario" : idDoTexto(p.item)) }));
  }, [contagem, e.itens]);
  const irAoItem = (alvo: string | null) => {
    if (!alvo) return;
    setEtapa("checklist");
    if (alvo !== "formulario" && alvo !== "situacao") abrirSecaoDoItem(alvo);
    const sel = alvo === "formulario" ? "[data-form-equipamento]" : alvo === "situacao" ? "[data-situacao-equip=checklist]" : `[data-item="${alvo}"]`;
    window.setTimeout(() => document.querySelector(sel)?.scrollIntoView({ behavior: "smooth", block: "center" }), 0);
  };

  /** Operação deste equipamento (a forma de cada tipo é conferida pelo servidor e pelo estado local). */
  const op = (o: { tipo: NovaOperacao["tipo"] } & Record<string, unknown>) => ({ ...o, atividadeId, equipamentoId }) as NovaOperacao;
  // A última gravação de resposta: "Concluir" espera por ela (o número digitado grava ao sair do campo)
  const gravacao = useRef<Promise<unknown>>(Promise.resolve());
  const ultimaResposta = useRef<{ itemId: string; valor: unknown } | null>(null);
  const ultimo = useRef(e);
  ultimo.current = e;
  // N8: outra pessoa gravou neste equipamento depois da última vez que este técnico mexeu — avisa ao abrir e ao gravar
  // uma resposta por cima (o retrato pode ter chegado com a tela aberta). Só avisa: a última gravação continua valendo
  const meuUltimo = useRef(ultimoToque);
  meuUltimo.current = ultimoToque;
  const [aviso, setAviso] = useState(() => avisoColega(e.colega, ultimoToque));
  const responder = (itemId: string, dados: Record<string, unknown>) => {
    const agora = avisoColega(ultimo.current.colega, meuUltimo.current);
    if (agora) setAviso(agora);
    const p = registrar([op({ tipo: "resposta", itemId, dados })]);
    gravacao.current = p;
    ultimaResposta.current = "valor" in dados ? { itemId, valor: dados.valor ?? null } : null;
    return p;
  };
  // A27: o limite de fotos do equipamento é conferido AQUI (antes de pôr na fila); acima dele o servidor recusaria ao
  // subir e a OS travaria. A câmera em sequência grava uma a uma: conta também as que acabaram de entrar
  const fotosNaTela = useRef(e.fotos.length);
  useEffect(() => { fotosNaTela.current = e.fotos.length; }, [e.fotos.length]);
  // Item 3: devolve como desfazer a foto (a miniatura da câmera apaga com um toque: a mesma gravação do "Tirar foto")
  const foto = async (dataUrl: string, extra: { itemId?: string | null; momento?: "ANTES" | "DEPOIS" | null; problema?: boolean }): Promise<DesfazerFoto | undefined> => {
    if (fotosNaTela.current >= MAX_FOTOS_EQUIPAMENTO_ATIVIDADE) { toast(MSG_LIMITE_FOTOS_EQUIPAMENTO, "erro"); return; }
    fotosNaTela.current++;
    const clientId = novoClientId();
    // Memória cheia (3ª rodada): a foto que o aparelho não guardou não conta para o limite de fotos
    try { await registrar([op({ tipo: "foto", dados: { dataUrl, clientId, ...extra } })]); }
    catch (e) { fotosNaTela.current = Math.max(0, fotosNaTela.current - 1); throw e; }
    return async () => {
      await registrar([{ tipo: "fotoRemover", atividadeId, dados: { clientId } }]);
      fotosNaTela.current = Math.max(0, fotosNaTela.current - 1);
    };
  };
  /**
   * A câmera segue sozinha pelas fotos que faltam depois deste item: as PEDIDAS seguintes (na ordem do checklist)
   * e, sem foto "depois" ainda, a do equipamento pronto. "Pular" passa uma; o X fecha.
   */
  const passosDesde = (it: ItemTela): PassoFoto[] => {
    const passo = (q: ItemTela): PassoFoto => ({ chave: q.id, rotulo: q.texto, onFoto: (d) => foto(d, { itemId: q.id }) });
    const depois = e.itens.slice(e.itens.indexOf(it) + 1).filter((q) => q.ativo && q.pedirFoto && !fotosDe(q.id, null).length && e.respostas[q.id]?.status !== "NAO_SE_APLICA");
    // T2 (13): sem a etapa "Depois" (vistoria), a câmera não pede a foto depois
    const fotoDepois: PassoFoto[] = !temEtapa("depois") || fotosDe(null, "DEPOIS").length ? [] : [{ chave: "depois", rotulo: ROTULO_PASSO_CAMERA.DEPOIS, onFoto: (d) => foto(d, { momento: "DEPOIS" }), varias: true }];
    return [passo(it), ...depois.map(passo), ...fotoDepois];
  };
  /**
   * Fotos feitas: a tela já desce até a primeira medição vazia (o próximo passo fica sob o dedão). Só rola: o
   * teclado não abre sozinho fora de um toque no iPhone, e um campo focado sem teclado confunde.
   */
  const rolarAteMedicaoVazia = () => {
    if (secoes.some((sc) => sc.chave === "medicoes")) abrirSecoes(["medicoes"]);
    window.setTimeout(() => {
      const campo = [...document.querySelectorAll<HTMLInputElement>("input[data-campo-medicao]:not(:disabled)")].find((c) => !c.value.trim());
      campo?.closest("[data-medicao]")?.scrollIntoView?.({ block: "center", behavior: "smooth" });
    }, 50);
  };
  // "Tudo normal" com fotos PEDIDAS faltando: a câmera já abre nelas (são obrigatórias para concluir); o X fecha
  const [sequencia, setSequencia] = useState<PassoFoto[] | null>(null);
  async function tudoOk() {
    // Item 9 (A22+A33): os itens que este toque marca (o "Desfazer" os volta) e, com o checklist sem Atenção, a situação
    // já vai como Normal (se ainda não foi escolhida e a empresa usa a seção)
    const primeira = e.itens.find((q) => q.ativo && q.pedirFoto && !fotosDe(q.id, null).length && e.respostas[q.id]?.status !== "NAO_SE_APLICA");
    // Foto em pé: o sensor de movimento é pedido ainda dentro do toque (o iOS só pergunta num gesto)
    if (primeira && cameraAoVivoDisponivel()) void pedirMovimento();
    const { e: depois, marcados } = tudoNormalNoEquipamento(e);
    const normal = situacaoDoTudoNormal(depois, regras);
    await registrar([op({ tipo: "tudoOk", itens: marcados })]);
    if (normal) await mudarSituacao({ situacao: normal });
    if (marcados.length) {
      mostrarDesfazer(textoTudoNormal(marcados.length, !!normal), async () => {
        await registrar(marcados.map((itemId) => op({ tipo: "resposta", itemId, dados: { status: null, de: "OK" } })));
        if (normal) await mudarSituacao({ situacao: null });
      });
    }
    if (!primeira) return;
    if (cameraAoVivoDisponivel()) setSequencia(passosDesde(primeira));
    else { abrirSecaoDoItem(primeira.id); window.setTimeout(() => document.querySelector(`[data-item="${primeira.id}"]`)?.scrollIntoView?.({ block: "center", behavior: "smooth" }), 0); }
  }
  // N/A em todas as medições num toque (limpeza simples); "Medir" as devolve em branco. Cada linha continua com o N/A dela
  const medicoes = so ? null : acaoDasMedicoes(e.itens, e.respostas);
  async function todasAsMedicoes() {
    if (!medicoes) return;
    const gravar = (status: "NAO_SE_APLICA" | null, ids: string[]) =>
      registrar(ids.map((itemId) => op({ tipo: "resposta", itemId, dados: status ? { status } : { status, de: "NAO_SE_APLICA" } })));
    if (medicoes.tipo === "medir") { await gravar(null, medicoes.itens); return; }
    // O número digitado agora fica: sai do campo (grava) e a linha dele não entra
    const ativo = document.activeElement;
    if (ativo instanceof HTMLInputElement && ativo.matches("[data-campo-medicao]")) ativo.blur();
    await gravacao.current.catch(() => undefined);
    const agora = ultimaResposta.current;
    const ids = medicoes.itens.filter((id) => (ultimo.current.respostas[id]?.valor ?? null) === null && !(agora?.itemId === id && agora.valor !== null));
    if (!ids.length) return;
    await gravar("NAO_SE_APLICA", ids);
    mostrarDesfazer(textoMedicoesNa(ids.length), async () => { await gravar(null, ids); });
  }
  const tirarFoto = (f: FotoTela) => registrar([{ tipo: "fotoRemover", atividadeId, dados: f.clientId ? { clientId: f.clientId } : { id: f.id! } }]);
  // A1: a foto no grupo errado muda de grupo (arrastando ou pelo menu da foto) — gravação na fila, sem sinal também
  const moverFoto = (f: FotoTela, para: "ANTES" | "DEPOIS") => {
    const o = operacaoMoverFoto(atividadeId, f, para);
    if (o) void registrar([o]).then(() => toast(`Foto movida para ${ROTULO_GRUPO[para]}.`));
  };
  // 24/12: "Tirar as fotos" (Antes de concluir) abre a câmera direto, um passo por lado que falta (faltando uma,
  // a câmera segue sozinha e fecha no fim; faltando mais, fica até o "Pronto"). O endereço perde o
  // pedido na hora: voltar ou reabrir o app não abre a câmera de novo. Sem câmera ao vivo, fica na etapa das fotos
  const cameraPedida = useRef(abrirNasFotos === "camera" && !so);
  useEffect(() => {
    if (!cameraPedida.current) return;
    cameraPedida.current = false;
    irPara({ ver: "os", a: atividadeId, e: equipamentoId, fotos: true }, true);
    const passos = (["ANTES", "DEPOIS"] as const).flatMap((m): PassoFoto[] => {
      const lado = m === "ANTES" ? faltaAqui?.antes : faltaAqui?.depois;
      const faltam = lado ? lado.minimo - lado.tem : 0;
      return faltam > 0 ? [{ chave: m === "ANTES" ? "antes" : "depois", rotulo: ROTULO_PASSO_CAMERA[m], varias: faltam > 1, onFoto: (d) => foto(d, { momento: m }) }] : [];
    });
    if (passos.length && cameraAoVivoDisponivel()) setSequencia(passos);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // A1: a câmera do equipamento (uma só): o passo de agora decide o grupo; fica aberta para quantas fotos quiser
  const passosCamera = (): PassoFoto[] => [{
    chave: momentoCamera === "ANTES" ? "antes" : "depois", rotulo: ROTULO_PASSO_CAMERA[momentoCamera], varias: true,
    onFoto: (d) => foto(d, { momento: momentoCamera }),
  }];
  async function iniciarLimpeza() {
    if (so || e.limpezaIniciadaEm) return;
    await registrar([op({ tipo: "iniciarLimpeza" })]);
    irParaEtapa("checklist");
  }
  // Menos toques (22/12): o "Pronto" da câmera de antes, com a foto de antes feita (1, ou o mínimo do tipo de OS), já
  // inicia: um toque a menos por equipamento. Fechar no X não inicia. "Desfazer" volta a sem início (a hora passa a ser
  // a do próximo início). Só na primeira passagem, antes do início (o mesmo caso do botão do passo)
  const iniciaNoPronto = automatico && !so && momentoCamera === "ANTES" && botaoPasso !== null;
  async function iniciarNoPronto() {
    const precisa = Math.max(1, passoCamera.antesMinimo);
    const pronto = () => fotosDoGrupo(ultimo.current.fotos, "ANTES").length >= precisa;
    // A tela relê o aparelho logo depois da última foto: espera ela aparecer (até 0,5 s)
    for (let i = 0; i < 20 && !pronto(); i++) await new Promise((ok) => window.setTimeout(ok, 25));
    if (!pronto() || ultimo.current.limpezaIniciadaEm) return;
    await registrar([op({ tipo: "iniciarLimpeza" })]);
    irParaEtapa("checklist");
    mostrarDesfazer(rotuloPassoIniciado(x.atividade.tipoOs), async () => {
      await registrar([op({ tipo: "iniciarLimpeza", dados: { desfazer: true } })]);
      irParaEtapa("antesDepois");
    });
  }

  function tocarStatus(item: ItemTela, s: StatusItem) {
    if (so) return;
    // Item 9 (A22): tocar de novo na escolhida desmarca (Atenção também: a foto e a observação ficam guardadas no item)
    // `de`: com outro técnico no mesmo equipamento, desmarcar o que a tela mostrava não apaga o que ele marcou depois
    if (e.respostas[item.id]?.status === s) { void responder(item.id, { status: null, de: s }); return; }
    if (s === "ATENCAO") { setAtencao(item); return; }
    void responder(item.id, { status: s });
  }

  async function concluirEquipamento(seguirSemFoto = false) {
    // Digitou a última medição e tocou direto aqui: grava o número antes de conferir o que falta
    const ativo = document.activeElement;
    if (ativo instanceof HTMLInputElement && ativo.matches("[data-campo-medicao]")) ativo.blur();
    await gravacao.current.catch(() => undefined);
    // A tela relê o aparelho logo depois da gravação: espera a última resposta aparecer nela (até 0,5 s)
    const chegou = () => { const u = ultimaResposta.current; return !u || JSON.stringify(ultimo.current.respostas[u.itemId]?.valor ?? null) === JSON.stringify(u.valor); };
    for (let i = 0; i < 20 && !chegou(); i++) await new Promise((ok) => window.setTimeout(ok, 25));
    const e = ultimo.current;
    if (!e.completo) {
      setMostrarFaltas(true);
      abrirSecoes(secoesDoChecklist(e.itens, e.respostas, new Set([...e.faltas.semResposta, ...e.faltas.semFoto, ...e.faltas.semObservacao])).filter((sc) => !sc.resolvida).map((sc) => sc.chave));
      setEtapa("checklist"); // tudo o que pode faltar (respostas, fotos e observações pedidas, formulário) está no checklist
      topo.current?.scrollIntoView({ behavior: "smooth" });
      return;
    }
    // Item 16 (2ª rodada): abaixo das fotos mínimas do tipo de OS, o aviso curto com as salas sem foto (esta e as atendidas
    // antes), cada uma um atalho; "Seguir sem foto" segue (o equipamento só não conta como concluído no contador)
    // Uma pergunta só por equipamento: o que já foi respondido não volta na lista nem ao tocar de novo
    const respondidos = semFotoRespondidos(atividadeId);
    const faltaFoto = !!regraFotos && !!faltaFotos(e.fotos, regraFotos);
    if (regraFotos && faltaFoto && !seguirSemFoto && !respondidos.has(equipamentoId)) {
      setSalasAviso(salasSemFotos(x.equipamentos.map((q) => (q.equipamento.id === equipamentoId ? e : q)), regraFotos, equipamentoId).filter((s) => !respondidos.has(s.equipamentoId)));
      return;
    }
    // Item 9 (A33): Atenção/Parado sem a foto do problema (opcional) — um lembrete só, e o técnico decide. Quem acabou de
    // responder "Seguir sem foto" no aviso das fotos mínimas não responde outra pergunta de foto em seguida
    if (!(faltaFoto && (seguirSemFoto || respondidos.has(equipamentoId))) && await lembreteFotoProblema(e)) return;
    if (!e.feito) await registrar([op({ tipo: "equipamento", dados: { feito: true } })]);
    // T2 (20): sem foto de antes ou de depois (o tipo de OS tem essas abas) avisa, mas não trava — sem as fotos mínimas
    // do item 16 (tipo com 0 e 0, ou retrato antigo), como antes
    const semFotos = regraFotos ? null : avisoFotosAntesDepois(perfil, ultimo.current.fotos);
    if (semFotos) toast(`Equipamento concluído. ${semFotos}.`, "info");
    const prox = proximoEquipamento(x, equipamentoId);
    // App de campo, item 1: o último volta à tela da atividade, sem abrir a conclusão (antes, …&fim=1 abria o Concluir)
    irPara(prox ? { ver: "os", a: atividadeId, e: prox } : { ver: "os", a: atividadeId }, true);
  }

  // A observação do equipamento fecha a ÚLTIMA etapa ("Depois"; na vistoria, o checklist).
  // A16: marcado como não atendido, a observação do vínculo É o motivo: editar aqui não o volta para "atendido"
  const observar = (t: string) => registrar([op({ tipo: "equipamento", dados: marcadoNaoAtendido ? { observacao: t, feito: false } : { observacao: t } })]);
  // P-10: uma caixa de texto só — em Atenção/Parado a da Situação ("O que está acontecendo"); a observação continua à
  // vista quando já tem texto e o "O que está acontecendo" também (lib/tecnico/situacao-equipamento › caixasDeTexto)
  const caixas = caixasDeTexto(e, so, regras);
  const observacaoEquip = caixas.observacao && (
    // g3-12: um rótulo só (antes, o título da seção e, logo abaixo, outro rótulo para a mesma caixa)
    <section data-secao="observacao-equipamento">
      <ObservacaoVoz rotulo={marcadoNaoAtendido ? "Motivo do não atendido" : "Observação (opcional)"} valor={e.observacao ?? ""} desabilitado={so}
        onSalvar={(t) => observar(t)} />
    </section>
  );
  // A situação (Normal / Atenção / Parado, as palavras do relatório) e o que precisa: no fim do checklist e, na vistoria, também na aba
  // Fotos. Opcional; o não atendido não tem (o motivo diz tudo, e o relatório só mostra os atendidos)
  const mudarSituacao = useGravarSituacao(e, (dados) => registrar([op({ tipo: "situacaoEquipamento", dados })]));
  // Item 9 (A33): "O que está acontecendo" — o áudio (o mesmo gravador do checklist) e a foto do problema (a mesma câmera)
  const fotoProblema = (d: string) => foto(d, { problema: true });
  const caixaProblema: CaixaProblema = {
    audio: srcAudioSituacao(e), onAudio: (a) => void registrar([op({ tipo: "audioSituacao", dataUrl: a })]),
    onFoto: fotoProblema, onRemoverFoto: so ? undefined : tirarFoto, titulo: e.equipamento.titulo, marca,
  };
  const situacaoEquip = (onde: "checklist" | "fotos") => (marcadoNaoAtendido ? null : <SituacaoDoEquipamento e={e} so={so} aoMudar={mudarSituacao} aoObservar={observar} onde={onde} regras={x.regrasSituacao} problema={caixaProblema} />);
  /** O lembrete único: "Sem foto do problema. Tirar agora?" — true = abriu a câmera (o Concluir para aqui) */
  async function lembreteFotoProblema(atual: EquipamentoTela): Promise<boolean> {
    const chave = `${atividadeId}:${equipamentoId}`;
    // Retrato antigo (sem as regras): como antes, sem lembrete
    if (!x.regrasSituacao || !lembrarFotoProblema(atual, x.regrasSituacao, LEMBRADOS_FOTO_PROBLEMA.has(chave))) return false;
    LEMBRADOS_FOTO_PROBLEMA.add(chave);
    const tirar = await confirmar({ mensagem: MSG_LEMBRETE_FOTO_PROBLEMA, confirmarTexto: "Tirar foto", cancelarTexto: "Seguir sem foto" });
    if (!tirar) return false;
    setEtapa("checklist");
    if (cameraAoVivoDisponivel()) { void pedirMovimento(); setSequencia([{ chave: "problema", rotulo: "Foto do problema", varias: true, onFoto: fotoProblema }]); }
    // Sem a câmera ao vivo: a tela vai até o botão "Foto do problema" (a câmera do celular abre nele)
    else window.setTimeout(() => document.querySelector("[data-situacao-equip=checklist] [data-fotos-problema]")?.scrollIntoView?.({ block: "center", behavior: "smooth" }), 0);
    return true;
  }

  return (
    <HostDaCamera>
    <div className="space-y-4" style={FIM_SOBRE_O_RODAPE} data-vista="equipamento" data-equipamento={equipamentoId}>
      {/* D1: pausada — a faixa (Retomar) aparece também no equipamento */}
      <FaixaPausa x={x} registrar={registrar} />
      {/* T1 (19): a barra fina fixa no topo — voltar para a OS, "Tipo de OS · OS-0000" ao rolar e o chat da OS */}
      {/* A18: o "Mais opções" do equipamento na barra fina, ao lado do chat (o rodapé fica com o botão na largura toda) */}
      <BarraInterna voltar={{ rotulo: "Equipamentos da OS", onClick: () => voltarPara({ ver: "os", a: atividadeId }) }}
        titulo={tituloDaBarra(x.atividade.tipoOs?.nome || x.atividade.titulo, x.os.numero)} data-voltar-equipamento
        direita={<>
          <button type="button" onClick={() => setMenu(true)} aria-label="Mais opções do equipamento" title="Mais opções" data-mais-acoes-equipamento className={cn(ICONE_BARRA, "text-ink")}>
            <MoreHorizontal className="w-6 h-6" aria-hidden />
          </button>
          <BotaoComentarios x={x} className="w-11 h-11" />
        </>} />
      {/* Direção A (como o topo da OS e o cartão do Meu dia): um cartão escuro compacto com o estado, a posição na OS com
          as setas, a sala em letra grande (toque abre a ficha), o bloco, o tipo e a marca, e a barra do checklist */}
      <header className="space-y-2" data-topo-equipamento>
        <section className="rounded-card bg-primary-800 text-white p-4 space-y-2" data-cabecalho-equipamento>
          {/* g3-16: a posição e as setas na mesma linha do estado, à direita */}
          <div ref={topo} className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-xs font-semibold" data-estado-equipamento={estado}>
              <span className={cn("w-2 h-2 shrink-0 rounded-full", PONTO_ESTADO_ESCURO[estado])} aria-hidden />
              {ROTULO_ESTADO_EQUIPAMENTO[estado]}
            </span>
            <div className="ml-auto shrink-0 flex items-center gap-0.5 -mr-2">
              {total > 1 && (
                <button type="button" disabled={!anterior} onClick={() => anterior && pular(anterior)} aria-label="Equipamento anterior" data-nav-equipamento="anterior"
                  className="inline-flex items-center justify-center rounded-lg text-white active:bg-white/15 disabled:opacity-40 touch-target"><ChevronLeft className="w-6 h-6" /></button>
              )}
              <p className="whitespace-nowrap shrink-0 text-sm font-semibold text-white/85 tabular-nums" data-posicao-equipamento aria-label={`Equipamento ${textoPosicao(posicao + 1, total)}`}>
                <span className="sr-only">Equipamento </span>{textoPosicao(posicao + 1, total)}
              </p>
              {total > 1 && (
                <button type="button" disabled={!seguinte} onClick={() => seguinte && pular(seguinte)} aria-label="Próximo equipamento" data-nav-equipamento="proximo"
                  className="inline-flex items-center justify-center rounded-lg text-white active:bg-white/15 disabled:opacity-40 touch-target"><ChevronRight className="w-6 h-6" /></button>
              )}
            </div>
          </div>
          {/* T3 (7): tocar no nome abre a ficha do equipamento em leitura (o que o aparelho tem; vale sem sinal) */}
          {/* A18: o mesmo desenho da linha da lista e do botão "Próximo" — a sala em letra grande (sem sala, o nome) e,
              embaixo, o bloco, o tipo com a capacidade e a marca, sem repetir o tipo; a TAG e o QR no fim */}
          <h1 className="text-2xl font-bold leading-tight">
            <button type="button" onClick={() => setFicha(true)} data-abrir-ficha aria-haspopup="dialog"
              className="w-full text-left touch-target active:text-white/80 break-words" title={e.equipamento.titulo} data-titulo-equipamento>{linha.sala}</button>
          </h1>
          <p className="text-sm text-white/75 break-words" data-ident-equip>
            <PartesDoEquipamento l={linha} classeTag="text-white" />
            {qr && <>{textoDaLinha(linha) || linha.tag ? " · " : ""}<span className="tabular-nums whitespace-nowrap" data-qr-equip>{textoQr(qr)}</span></>}
          </p>
          <div className="flex items-center gap-2 pt-1">
            <div className="h-2 flex-1 rounded-full bg-white/20 overflow-hidden">
              <div className={cn("h-full rounded-full transition-all", progresso.pronto ? "bg-success-300" : "bg-white")} data-barra-progresso={progresso.pronto ? "pronto" : undefined}
                style={{ width: `${progresso.total ? (progresso.prontos / progresso.total) * 100 : 0}%` }} />
            </div>
            {/* A18 (varredura): o número dos itens fica na dica — dois "N de M" juntos (a posição e os itens) confundiam, e o
                que falta já está no rodapé ("Faltam 3") */}
            <span className="sr-only" data-progresso>{progresso.prontos} de {progresso.total}</span>
            <Dica rotulo="Progresso" texto={`${progresso.prontos} de ${progresso.total}. ${regraAgora ? DICA_PROGRESSO_COM_FOTOS : DICA_PROGRESSO_EQUIPAMENTO}`} lado="direita" className="[&_button]:text-white/70" />
          </div>
        </section>
        {/* A OS de um equipamento abre direto aqui: o serviço e o problema relatado à vista */}
        {r && <ServicoNoEquipamento r={r} x={x} />}
        {aviso && <p className="text-sm text-ink-muted" role="status" data-aviso-colega>{aviso}</p>}
        <AvisoInativo ativo={e.equipamento.ativo} />
        {(e.equipamento.garantiaAte || (e.pendente && !e.vinculoId)) && (
          <p className="flex flex-wrap gap-x-3 text-sm">
            <SeloGarantia fim={e.equipamento.garantiaAte} avisoDias={e.equipamento.garantiaAvisoDias} texto />
            {e.pendente && !e.vinculoId && <span className="text-ink-muted" data-equipamento-no-aparelho>No celular, sem envio</span>}
          </p>
        )}
        {/* COM-2B: completou o relatório → a comissão dele aparece na hora (o servidor confirma no envio) */}
        {(() => {
          const com = comissoesDaTela([e], comissao).get(equipamentoId);
          return com ? (
            <p key={com.situacao} className="anim-comissao flex flex-wrap gap-x-1.5 text-sm" data-comissao-equip={equipamentoId} data-situacao-comissao={com.situacao}>
              <span className="text-ink-muted">Comissão</span>{" "}
              <span className="font-semibold text-ink tabular-nums">{formatarMoeda(com.valor)}</span>{" "}
              <span className="text-ink-muted">{ROTULO_SITUACAO_APP[com.situacao]}</span>
            </p>
          ) : null;
        })()}
        {/* A ficha sem marca ou modelo: a visita é a hora de completar (o PMOC usa os dois) */}
        {faltaCadastro && (
          <div className="rounded-card border border-atencao/20 bg-atencao-claro pl-4 pr-2 py-1 min-h-[48px] flex flex-wrap items-center gap-x-2" role="status" data-falta-cadastro>
            <p className="flex-1 basis-56 py-2 text-sm font-semibold text-ink">{faltaCadastro}</p>
            {sugestaoEnviada ? <span className="pr-2 text-sm text-ink-muted" data-cadastro-sugerido>Aguardando o escritório</span>
              : podeCompletar && (
                <button type="button" onClick={() => setCompletar(true)} data-completar-cadastro
                  className="shrink-0 min-h-[48px] px-3 text-sm font-semibold text-primary-700 touch-target">{ROTULO_COMPLETAR_CADASTRO}</button>
              )}
            {!so && !ilegivel && !sugestaoEnviada && (
              <button type="button" onClick={() => void avisarIlegivel()} data-etiqueta-ilegivel
                className="shrink-0 min-h-[48px] px-3 text-sm font-semibold text-primary-700 touch-target">{ROTULO_ETIQUETA_ILEGIVEL}</button>
            )}
          </div>
        )}
        {/* Direção A: a ficha (foto, histórico, dados técnicos) recolhida numa linha, como os detalhes da OS */}
        <button type="button" onClick={() => setFicha(true)} aria-haspopup="dialog" data-abrir-ficha-linha
          className="w-full min-h-[48px] rounded-card border border-surface-border bg-white px-4 py-2 flex items-center gap-2 text-left text-base font-semibold text-ink active:bg-surface-alt touch-target">
          <span className="flex-1 min-w-0">Ficha e histórico</span>
          <ChevronRight className="w-5 h-5 shrink-0 text-ink-muted" aria-hidden />
        </button>
      </header>

      {so && (() => {
        // Quem só consulta a OS também lê a atividade aberta: o motivo é o acesso, não a conclusão
        const f = x.bloqueada ? faixaSomenteLeitura(x.atividade.status) : { texto: MSG_EXECUCAO_SEM_PERMISSAO, tom: "atencao" as const };
        return <p className={cn("rounded-card border p-3 text-sm", f.tom === "ok" ? "bg-success-50 border-success-200 text-success-800" : "bg-surface-alt border-surface-border text-ink")} data-somente-leitura-faixa={f.tom}>{f.texto}</p>;
      })()}
      {mostrarFaltas && !e.completo && (
        <div className="rounded-card bg-surface-alt border border-surface-border p-3 text-sm text-ink" role="alert" data-faltas>
          {/* O que falta não é erro: neutro, como o "Falta para concluir" da OS (o vermelho é de erro e de recusa) */}
          <p className="font-semibold">Falta:</p>
          <ul className="mt-1 space-y-0.5">
            {pendencias.map((p) => (
              <li key={p.chave}>
                <button type="button" data-pendencia onClick={() => irAoItem(p.alvo)}
                  className="w-full text-left py-1 underline underline-offset-2 decoration-surface-border active:text-ink-muted touch-target">
                  {p.rotulo}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* As etapas: Antes › Checklist e medições › Depois — abas sublinhadas (as mesmas da OS); o ponto verde marca
          a etapa feita (cor só para estado; sem ícone fora de botão) */}
      <div role="tablist" aria-label="Etapas do equipamento" className={cn("grid border-b border-surface-border", etapas.length === 3 ? "grid-cols-[auto_1fr_auto]" : "grid-cols-2")} data-etapas-equipamento>
        {etapas.map((et) => {
          const sel = et.id === etapa;
          return (
            <button key={et.id} type="button" role="tab" id={`etapa-${et.id}`} aria-selected={sel} aria-controls={`painel-etapa-${et.id}`} tabIndex={sel ? 0 : -1}
              onClick={() => setEtapa(et.id)} data-etapa={et.id} data-feita={feitasEtapas[et.id] || undefined}
              className={cn("min-w-0 min-h-[48px] -mb-px border-b-2 px-3 py-1 inline-flex items-center justify-center gap-1.5 text-sm font-semibold leading-tight text-center touch-target",
                sel ? "border-primary-600 text-ink" : "border-transparent text-ink-muted active:text-ink")}>
              {feitasEtapas[et.id] && <span role="img" aria-label="feita" className="w-2 h-2 shrink-0 rounded-full bg-success-600" data-etapa-feita />}
              <span>{et.rotulo}</span>
            </button>
          );
        })}
      </div>

      {temEtapa("antes") && (
        <div role="tabpanel" id="painel-etapa-antes" aria-labelledby="etapa-antes" hidden={etapa !== "antes"} className="space-y-4" data-painel-etapa="antes">
          <Secao titulo="Fotos antes" contagem={fotosDe(null, "ANTES").length} chave="antes"
            acao={!so && <BotaoCamera rotulo="Foto antes" titulo={e.equipamento.titulo} marca={marca} passos={() => [{ chave: "antes", rotulo: ROTULO_PASSO_CAMERA.ANTES, onFoto: (d) => foto(d, { momento: "ANTES" }), varias: true }]} />}>
            <FotosDoEquipamento fotos={fotosDe(null, "ANTES")} onRemover={so ? undefined : tirarFoto} onLegenda={podeLegenda ? legendar : undefined} />
          </Secao>
        </div>
      )}
      {/* T2 (13): vistoria — as fotos do equipamento, sem antes e depois (quantas quiser, a câmera fica aberta) */}
      {temEtapa("fotos") && (
        <div role="tabpanel" id="painel-etapa-fotos" aria-labelledby="etapa-fotos" hidden={etapa !== "fotos"} className="space-y-4" data-painel-etapa="fotos">
          <Secao titulo="Fotos" contagem={fotosDe(null, null).length} chave="fotos"
            acao={!so && <BotaoCamera rotulo="Foto" titulo={e.equipamento.titulo} marca={marca} passos={() => [{ chave: "fotos", rotulo: "Foto do equipamento", onFoto: (d) => foto(d, {}), varias: true }]} />}>
            <FotosDoEquipamento fotos={fotosDe(null, null)} onRemover={so ? undefined : tirarFoto} onLegenda={podeLegenda ? legendar : undefined} />
          </Secao>
          {situacaoEquip("fotos")}
        </div>
      )}
      {/* A1: antes e depois automático — os dois grupos com a contagem; a foto no grupo errado se arrasta (ou vai pelo
          menu dela) para o outro. A câmera é a do rodapé; o passo "Iniciar limpeza" troca o grupo das próximas fotos */}
      {temEtapa("antesDepois") && (
        <div role="tabpanel" id="painel-etapa-antesDepois" aria-labelledby="etapa-antesDepois" hidden={etapa !== "antesDepois"} className="space-y-4" data-painel-etapa="antesDepois">
          <GruposAntesDepois fotos={e.fotos} onMover={so ? undefined : moverFoto} onRemover={so ? undefined : tirarFoto} onLegenda={podeLegenda ? legendar : undefined} />
          {e.limpezaIniciadaEm && (
            <p className="flex gap-x-2 text-sm" data-limpeza-iniciada>
              <span className="text-ink-muted">{rotuloPassoIniciado(x.atividade.tipoOs)}</span>{" "}<span className="font-semibold text-ink tabular-nums">{horaBR(e.limpezaIniciadaEm)}</span>
            </p>
          )}
        </div>
      )}

      <div role="tabpanel" id="painel-etapa-checklist" aria-labelledby="etapa-checklist" hidden={etapa !== "checklist"} className="space-y-4" data-painel-etapa="checklist">
        {/* Frivo IA: "Contar o que foi feito" (some com o módulo desligado ou sem permissão); o checklist abaixo continua
            igual para quem prefere tocar */}
        {!so && <ContarOQueFoiFeito x={x} r={r} equipamentoId={equipamentoId} registrar={registrar} />}
        {/* T1: "Tudo respondido" só quando não falta nada (com foto ou observação faltando, o botão sai: o "Faltam N"
            do rodapé diz o que é) */}
        {ativos.length > 0 && !so && (semResposta > 0 || contagem.faltam === 0) && (
          <button type="button" onClick={tudoOk} disabled={!semResposta} data-tudo-ok
            aria-label={semResposta ? rotuloTudoNormal(semResposta) : undefined}
            className="w-full rounded-card border border-surface-border bg-white text-ink min-h-[56px] py-3 text-base font-bold active:bg-surface-alt disabled:bg-surface-alt disabled:text-ink-muted inline-flex items-center justify-center gap-2 touch-target">
            <CheckCheck className="w-5 h-5" aria-hidden /> {semResposta ? "Tudo normal" : "Tudo respondido"}
          </button>
        )}
        {/* g3-15: sem o título "Checklist" solto (a aba "Checklist e medições" já diz). Direção A: cada seção é um cartão
            que abre e fecha, com o marcador (vazio = falta, verde com o check = resolvida) e a contagem */}
        <section className="space-y-2" data-secao="checklist">
          {!e.itens.length && !e.formulario && !x.formulariosAtividade?.length && <p className="text-sm text-ink-muted" data-sem-checklist>Sem checklist para este tipo.</p>}
          {secoes.map((sc) => {
            const aberta = abertas.has(sc.chave);
            return (
              <div key={sc.chave} className="rounded-card border border-surface-border bg-white overflow-hidden" data-secao-checklist={sc.chave} data-resolvida={sc.resolvida || undefined}>
                <button type="button" onClick={() => alternarSecao(sc.chave)} aria-expanded={aberta} aria-controls={`secao-checklist-${sc.chave}`} data-abrir-secao={sc.chave}
                  className="w-full min-h-[52px] px-3 py-2 flex items-center gap-3 text-left active:bg-surface-alt touch-target">
                  <span className={cn("w-6 h-6 shrink-0 rounded-full inline-flex items-center justify-center", sc.resolvida ? "bg-success-600 text-white" : "border-2 border-ink-subtle")} aria-hidden data-marcador-secao>
                    {sc.resolvida && <Check className="w-4 h-4" strokeWidth={3} />}
                  </span>
                  <span className="flex-1 min-w-0 text-base font-bold text-ink">{sc.titulo}</span>
                  <span className="shrink-0 text-sm font-semibold text-ink-muted tabular-nums" data-contagem-secao>{sc.feitos} de {sc.total}</span>
                  <ChevronDown className={cn("w-5 h-5 shrink-0 text-ink-muted transition-transform", aberta && "rotate-180")} aria-hidden />
                </button>
                {/* Uma caixa, um item por linha; o que falta fica com o fundo do estado "atrasada" (cor só para estado). A seção
                    recolhida continua na página (hidden): o que já foi respondido não se perde nem muda */}
                <ol id={`secao-checklist-${sc.chave}`} hidden={!aberta} className="border-t border-surface-border divide-y divide-surface-border" data-lista-checklist={sc.chave}>
                  {sc.chave === "medicoes" && medicoes && (
                    <li className="p-3">
                      <button type="button" onClick={() => void todasAsMedicoes()} data-todas-medicoes={medicoes.tipo}
                        className="w-full min-h-[48px] rounded-card border border-surface-border bg-white px-3 text-base font-semibold text-ink active:bg-surface-alt touch-target">
                        {medicoes.tipo === "na" ? ROTULO_MEDICOES_NA : ROTULO_MEDIR}
                      </button>
                    </li>
                  )}
                  {sc.itens.map((it) => (
                    <li key={it.id} data-item={it.id} data-falta-item={(mostrarFaltas && faltando.has(it.texto)) || undefined}
                      className={cn("p-3 space-y-2", mostrarFaltas && faltando.has(it.texto) && "bg-atrasado-claro", !it.ativo && "opacity-70")}>
                      {it.tipoResposta === "MEDICAO"
                        ? <ItemMedicao item={it} r={e.respostas[it.id]} so={so} onResponder={(d) => responder(it.id, d)} anterior={anteriorDe(it)}
                        // Fora da faixa vira "Atenção" com a foto a um toque (sem foto ainda; depois, a foto aparece na linha do item)
                        acaoFoto={!so && !fotosDe(it.id, null).length ? <BotaoCamera rotulo="Foto" titulo={e.equipamento.titulo} marca={marca} passos={() => passosDesde(it)} aoCompletar={rolarAteMedicaoVazia} /> : null}
                          onAudio={(a) => registrar([op({ tipo: "audio", itemId: it.id, dataUrl: a })])} audio={srcAudio(e.respostas[it.id])} />
                        : it.tipoResposta === "TEXTO_LONGO"
                        ? <ItemTextoLongo item={it} r={e.respostas[it.id]} so={so} onResponder={(d) => responder(it.id, d)} />
                        : <ItemChips item={it} r={e.respostas[it.id]} so={so} onStatus={(s) => tocarStatus(it, s)} onEditarAtencao={() => setAtencao(it)} />}
                      {/* A27: com "Não se aplica", a câmera sai, mas as fotos JÁ tiradas continuam à vista (sobem com o item e
                          só se apagam daqui) */}
                      {(it.pedirFoto || e.respostas[it.id]?.status === "ATENCAO" || fotosDe(it.id, null).length > 0) && (e.respostas[it.id]?.status !== "NAO_SE_APLICA" || fotosDe(it.id, null).length > 0) && (
                        <div className="flex flex-wrap items-center gap-2" data-fotos-item={it.id}>
                          <FotosDoEquipamento fotos={fotosDe(it.id, null)} onRemover={so ? undefined : tirarFoto} />
                          {/* Y9: depois de anexar, o rótulo confirma — o técnico não reabre "ver o que falta" à toa */}
                          {!so && e.respostas[it.id]?.status !== "NAO_SE_APLICA" && <BotaoCamera rotulo={fotosDe(it.id, null).length ? `Foto registrada (${fotosDe(it.id, null).length})` : it.pedirFoto ? "Foto (pedida)" : "Foto"} titulo={e.equipamento.titulo} marca={marca} passos={() => passosDesde(it)} aoCompletar={rolarAteMedicaoVazia} />}
                        </div>
                      )}
                      {it.pedirObservacao && it.tipoResposta !== "TEXTO_LONGO" && e.respostas[it.id]?.status !== "ATENCAO" && e.respostas[it.id]?.status !== "NAO_SE_APLICA" && (
                        <ObservacaoVoz rotulo={(e.respostas[it.id]?.observacao ?? "").trim() || srcAudio(e.respostas[it.id]) ? "Observação registrada" : "Observação (pedida)"} valor={e.respostas[it.id]?.observacao ?? ""} desabilitado={so}
                          onSalvar={(t) => responder(it.id, { observacao: t })}
                          audio={srcAudio(e.respostas[it.id])} onAudio={(a) => registrar([op({ tipo: "audio", itemId: it.id, dataUrl: a })])} />
                      )}
                    </li>
                  ))}
                </ol>
              </div>
            );
          })}
        </section>

        {e.formulario && (
          <Secao titulo={`Formulário: ${e.formulario.nome}${e.formulario.obrigatorioConcluir ? " (obrigatório)" : ""}`}>
            <div className="space-y-3" data-form-equipamento>
              {camposVisiveis(e.formulario.campos, e.formulario.respostas).map((c) => (
                <CampoFormulario key={c.id} campo={c} valor={e.formulario!.respostas[c.id]} somenteLeitura={so}
                  onSalvar={(v) => registrar([op({ tipo: "formulario", dados: { formularioId: e.formulario!.id, campoId: c.id, ...v } })])} />
              ))}
            </div>
          </Secao>
        )}
        {/* Sem a etapa "Depois" (vistoria), a observação fecha o checklist, a última etapa */}
        {!temEtapa("depois") && observacaoEquip}
        {situacaoEquip("checklist")}
      </div>

      {temEtapa("depois") && (
        <div role="tabpanel" id="painel-etapa-depois" aria-labelledby="etapa-depois" hidden={etapa !== "depois"} className="space-y-4" data-painel-etapa="depois">
          <Secao titulo="Fotos depois" contagem={fotosDe(null, "DEPOIS").length} chave="depois"
            acao={!so && <BotaoCamera rotulo="Foto depois" titulo={e.equipamento.titulo} marca={marca} passos={() => [{ chave: "depois", rotulo: ROTULO_PASSO_CAMERA.DEPOIS, onFoto: (d) => foto(d, { momento: "DEPOIS" }), varias: true }]} />}>
            <FotosDoEquipamento fotos={fotosDe(null, "DEPOIS")} onRemover={so ? undefined : tirarFoto} onLegenda={podeLegenda ? legendar : undefined} />
          </Secao>
          {observacaoEquip}
        </div>
      )}

      {/* A1: o passo "Iniciar limpeza" fecha as fotos de antes (as próximas vão para Depois) e segue para o checklist.
          A18 (varredura): sem a seta (o botão já é a ação) */}
      {/* QA-01: faltando a foto de antes que o tipo de OS pede, o passo é tirá-la (antes, "Iniciar limpeza" aceitava sem
          foto e a câmera passava a só tirar Depois) */}
      {etapa === "antesDepois" && !so && botaoPasso === "foto-antes" ? (
        <span className="block" data-tirar-foto-antes>
          <BotaoCamera rotulo={ROTULO_TIRAR_FOTO_ANTES} titulo={e.equipamento.titulo} marca={marca} passos={passosCamera}
            aoPronto={iniciaNoPronto ? () => void iniciarNoPronto() : undefined} className="w-full min-h-[52px] py-3 text-base" />
        </span>
      ) : etapa === "antesDepois" && !so && botaoPasso === "iniciar-limpeza" ? (
        <button type="button" onClick={() => void iniciarLimpeza()} data-iniciar-limpeza
          className="w-full rounded-card border border-primary-200 bg-primary-50 text-primary-700 min-h-[52px] py-3 text-base font-semibold inline-flex items-center justify-center gap-2 touch-target">
          {rotuloIniciarPasso(x.atividade.tipoOs)}
        </button>
      ) : seguinteEtapa && (
        <button type="button" onClick={() => irParaEtapa(seguinteEtapa)} data-avancar-etapa={seguinteEtapa}
          className="w-full rounded-card border border-primary-200 bg-primary-50 text-primary-700 min-h-[52px] py-3 text-base font-semibold inline-flex items-center justify-center gap-2 touch-target">
          Continuar: {etapas.find((et) => et.id === seguinteEtapa)!.curto}
        </button>
      )}

      {/* Rodapé: UM botão, na largura toda e plano (A18; o ⋯ foi para a barra fina): incompleto, "Faltam 3"; completo, o
          próximo equipamento (a sala em letra grande, o bloco, o tipo e a marca, e "2 de 7" numa linha) — no último,
          "Voltar para a atividade" (app de campo, item 1: concluir a atividade só na tela dela) */}
      <div ref={medirRodape} className="fixed inset-x-0 z-20 bg-surface-page/95 backdrop-blur border-t border-surface-border" style={RODAPE_SOBRE_A_BARRA} data-rodape-equipamento>
        <div className="max-w-2xl mx-auto px-4 py-2 flex items-stretch gap-2">
          {so ? (
            <button type="button" onClick={() => voltarPara({ ver: "os", a: atividadeId })} className="flex-1 rounded-card bg-white text-ink border border-surface-border py-4 text-base font-bold inline-flex items-center justify-center gap-2 touch-target">
              Equipamentos da OS
            </button>
          ) : (
            <button type="button" onClick={() => void concluirEquipamento()} data-concluir-equipamento data-ultimo-equipamento={e.completo && !destino ? "" : undefined}
              className={cn("flex-1 min-w-0 rounded-card min-h-[56px] text-base font-bold inline-flex items-center justify-center gap-2 touch-target",
                e.completo ? "px-4 py-2.5 bg-primary-600 text-white active:bg-primary-700" : "py-3 bg-white text-ink border border-surface-border")}>
              {e.completo
                ? (
                  <span className="w-full min-w-0 flex flex-col items-stretch leading-tight gap-0.5">
                    {destino
                      ? <span data-destino-concluir><ConteudoProximo rotulo={ROTULO_PROXIMO_EQUIPAMENTO} destino={destino} /></span>
                      : <span className="text-lg text-center" data-destino-concluir data-voltar-atividade>{ROTULO_VOLTAR_PARA_ATIVIDADE}</span>}
                    {avisoFotos && <span className={cn("text-xs font-medium opacity-90", destino ? "text-left" : "text-center")} data-aviso-fotos>{avisoFotos}</span>}
                  </span>
                )
                : (
                  // Sem travessão: o estado ("Faltam 3") e, embaixo, a ação do toque
                  <span className="flex flex-col items-center leading-tight" data-faltam={contagem.faltam}>
                    <span>{textoFaltam(contagem.faltam)}</span>{" "}
                    <span className="text-xs font-medium text-ink-muted">Ver o que falta</span>
                  </span>
                )}
            </button>
          )}
          {/* A1: a câmera do equipamento (uma só, em qualquer aba): embaixo do ícone, o grupo que recebe as fotos */}
          {automatico && !so && (
            <span className="shrink-0 flex" data-camera-equipamento={momentoCamera}>
              <BotaoCamera rotulo={ROTULO_GRUPO[momentoCamera]} rotuloAcessivel={`Câmera: fotos ${ROTULO_GRUPO[momentoCamera].toLowerCase()}`}
                titulo={e.equipamento.titulo} marca={marca} passos={passosCamera} aoPronto={iniciaNoPronto ? () => void iniciarNoPronto() : undefined}
                className="w-16 min-h-[56px] flex-col gap-0.5 px-1 py-1 text-xs text-primary-700" />
            </span>
          )}
        </div>
      </div>

      {menu && (
        <Modal aberto folha titulo="Mais opções" onFechar={() => setMenu(false)}>
          <div className={LISTA_MENU_OS} data-menu-equipamento>
            {/* T2 (13): o tipo de OS sem a aba Materiais (vistoria) também não oferece materiais por equipamento */}
            {perfil.abaMateriais && (
              <button type="button" onClick={() => { setMenu(false); setMateriais(true); }} data-abrir-materiais-equipamento className={ITEM_MENU_OS}>
                <Package className="w-5 h-5 text-ink-muted" aria-hidden /> Materiais deste equipamento{materiaisDoEquip ? ` (${materiaisDoEquip})` : ""}
              </button>
            )}
            {!so && (
              <button type="button" onClick={() => { setMenu(false); setNaoAtendido(true); }} data-nao-atendido className={ITEM_MENU_OS}>
                <UserX className="w-5 h-5 text-ink-muted" aria-hidden /> Não atendido
              </button>
            )}
            {/* T5: tirar da OS (o equipamento continua no local) × N6: apagar o cadastro feito por engano */}
            {desvinculavel && (
              <button type="button" onClick={() => { setMenu(false); void desvincular.pedir(e, () => irPara({ ver: "os", a: atividadeId }, true)); }} data-desvincular-equipamento className={ITEM_MENU_OS}>
                <Unlink className="w-5 h-5 text-ink-muted" aria-hidden />
                <span className="flex flex-col items-start leading-tight">
                  Remover desta OS<span className="text-sm font-normal text-ink-muted">Continua cadastrado no local</span>
                </span>
              </button>
            )}
            {desfazivel && (
              <button type="button" onClick={() => void desfazerCadastro()} data-desfazer-cadastro className={ITEM_MENU_OS}>
                <Undo2 className="w-5 h-5 text-ink-muted" aria-hidden /> Desfazer cadastro
              </button>
            )}
            {/* Item 12 (A30+A31): a unidade externa depois do cadastro (a condensadora: ligar as evaporadoras) */}
            {(podeExterna.ligar || podeExterna.dados) && (
              <button type="button" onClick={() => { setMenu(false); setTelaExterna(true); }} data-abrir-unidade-externa className={ITEM_MENU_OS}>
                <Fan className="w-5 h-5 text-ink-muted" aria-hidden /> {equipamentoEhExterno(e.equipamento) ? "Ligar evaporadoras" : "Unidade externa"}
              </button>
            )}
          </div>
        </Modal>
      )}
      {telaExterna && (
        <TelaUnidadeExterna e={e.equipamento} x={x} registrar={registrar} conhecidos={daUnidade ?? []} endereco={endereco} pode={podeExterna} onFechar={() => setTelaExterna(false)} />
      )}
      {materiais && (
        <Modal aberto folha titulo={`Materiais: ${linha.sala}`} onFechar={() => setMateriais(false)}>
          <MateriaisUsados r={r} x={x} registrar={registrar} equipamentoId={equipamentoId} aoPedir={() => setMateriais(false)} />
        </Modal>
      )}
      {/* Item 7: a ficha completa em tela cheia (foto, selos, histórico, unidade externa, dados técnicos), sem sinal também */}
      {ficha && <TelaFichaEquipamento e={e.equipamento} qr={qr} conhecidos={[...x.equipamentos.map((q) => q.equipamento), ...(daUnidade ?? [])]} fichas={r?.fichas}
        x={x} r={r} registrar={registrar} endereco={endereco} onFechar={() => setFicha(false)} />}

      {completar && r && (
        <FolhaCorrigirEquipamento e={e.equipamento} x={x} r={r} registrar={registrar} onFechar={() => setCompletar(false)} onOutroDado={() => { setCompletar(false); setFicha(true); }} />
      )}

      {/* Item 16 (2ª rodada): o aviso das fotos mínimas no Próximo — a sala aberta leva às fotos dela; as outras, ao equipamento */}
      {salasAviso && regraFotos && (
        <Modal aberto folha titulo={TITULO_AVISO_FOTOS} onFechar={() => setSalasAviso(null)}>
          <AvisoFotosMinimas regra={regraFotos} salas={salasAviso} titulo={false}
            qrDe={(id) => r?.equipamentosUnidade.find((u) => u.id === id)?.qr?.codigo}
            onIr={(id) => {
              setSalasAviso(null);
              if (id !== equipamentoId) { pular(id); return; }
              const f = faltaFotos(ultimo.current.fotos, regraFotos);
              irParaEtapa(temEtapa("antesDepois") ? "antesDepois" : f && f.antes.tem < f.antes.minimo ? "antes" : "depois");
            }}>
            <button type="button" onClick={() => { responderSemFoto(atividadeId, salasAviso.map((s) => s.equipamentoId)); setSalasAviso(null); void concluirEquipamento(true); }} data-seguir-sem-foto
              className="w-full rounded-card border border-surface-border bg-white text-ink py-3 font-semibold touch-target">{podePularFotos ? ROTULO_SEGUIR_SEM_FOTO : ROTULO_FOTOS_DEPOIS}</button>
          </AvisoFotosMinimas>
        </Modal>
      )}

      {sequencia && <CameraSequencia onde="equipamento" passos={sequencia} titulo={e.equipamento.titulo} marca={marca} onFechar={(completou) => { setSequencia(null); if (completou) rolarAteMedicaoVazia(); }} />}

      {atencao && (
        <ModalAtencao item={atencao} r={e.respostas[atencao.id]} fotos={fotosDe(atencao.id, null)} marca={marca}
          onFechar={() => setAtencao(null)}
          onFoto={(d) => foto(d, { itemId: atencao.id })} onRemoverFoto={tirarFoto}
          onAudio={(a) => registrar([op({ tipo: "audio", itemId: atencao.id, dataUrl: a })])}
          onSalvar={async (obs) => { await responder(atencao.id, { status: "ATENCAO", observacao: obs }); setAtencao(null); }} />
      )}
      {desvincular.modal}
      {/* Item 9 (A22): o "Desfazer" do "Tudo normal" (a mesma faixa do desvincular), acima do rodapé */}
      <FaixaDesfazer />
      {naoAtendido && (
        <ModalNaoAtendido motivoAtual={e.observacao ?? ""} onFechar={() => setNaoAtendido(false)}
          onMarcar={async (motivo) => {
            // A15/A16: o motivo e o "não atendido" vão JUNTOS (uma gravação só). Antes, o motivo subia sozinho e o
            // servidor (e o aparelho) contavam a observação como "atendido"; fechar sem o botão deixava "Faltam N"
            await registrar([op({ tipo: "equipamento", dados: { feito: false, observacao: motivo } })]);
            setNaoAtendido(false);
            const prox = proximoEquipamento(x, equipamentoId);
            irPara(prox ? { ver: "os", a: atividadeId, e: prox } : { ver: "os", a: atividadeId }, true);
          }} />
      )}
    </div>
    </HostDaCamera>
  );
}

/** O ponto do estado do equipamento sobre o cartão escuro (as cores do chip claro somem no fundo escuro) */
const PONTO_ESTADO_ESCURO: Record<EstadoEquipamento, string> = {
  "a-fazer": "bg-white/70", andamento: "bg-primary-200", feito: "bg-success-300", atencao: "bg-atencao", parado: "bg-atrasado", "nao-atendido": "bg-white/50",
};

/** Não atendido: o motivo é obrigatório (sem ele, marcar não mudaria nada visível) e grava junto com a marcação */
export function ModalNaoAtendido({ motivoAtual, onFechar, onMarcar }: { motivoAtual: string; onFechar: () => void; onMarcar: (motivo: string) => Promise<void> }) {
  const [motivo, setMotivo] = useState(motivoAtual);
  const [gravando, setGravando] = useState(false);
  const pronto = motivo.trim().length > 0;
  // Como a folha Atenção (g3-04): o motivo digitado e não salvo pergunta antes de fechar pelo X ou pelo toque fora
  const { fechar, marcarToque } = useFecharComRascunho(motivo.trim() !== motivoAtual.trim(), onFechar);
  const folha = (
    <Modal aberto folha titulo="Não atendido" onFechar={fechar} tamanho="sm">
      <div className="space-y-3" data-modal-nao-atendido>
        {/* A18 (varredura): a explicação vai para o (i); g3-21: ao lado do rótulo Motivo, não numa linha só para ele */}
        <ObservacaoVoz rotulo="Motivo" obrigatoria valor={motivo} onSalvar={setMotivo} aoDigitar={setMotivo}
          dica={<Dica rotulo="Não atendido" texto="O registrado fica guardado; o equipamento sai como “não atendido” no relatório." lado="esquerda" />} />
        {/* Lote 6 (auditoria Field): os motivos comuns num toque, como na pausa; digitar continua valendo */}
        <div className="grid gap-2" data-motivos-nao-atendido>
          {MOTIVOS_NAO_ATENDIDO.map((m) => (
            <button key={m} type="button" onClick={() => setMotivo(m)} aria-pressed={motivo.trim() === m} data-motivo-rapido={m}
              className={cn("w-full text-left rounded-card border px-4 py-3 min-h-[48px] text-base font-medium touch-target",
                motivo.trim() === m ? "border-primary-500 bg-primary-50 text-ink ring-2 ring-primary-500/30" : "border-surface-border bg-white text-ink")}>
              {m}
            </button>
          ))}
        </div>
        <button type="button" disabled={!pronto || gravando} data-confirmar-nao-atendido className="w-full rounded-card bg-ink text-white py-3 font-semibold disabled:opacity-40 touch-target"
          onClick={async () => { setGravando(true); try { await onMarcar(motivo.trim()); } finally { setGravando(false); } }}>Marcar como não atendido</button>
        {/* g3-20: sem "Informe o motivo para marcar." (o asterisco do Motivo já diz) */}
      </div>
    </Modal>
  );
  return <ToqueNaCamada onToque={marcarToque}>{folha}</ToqueNaCamada>;
}

/** A seção da etapa: o título em texto (sem ícone de enfeite, sem caixa alta) e a contagem em texto, ao lado */
function Secao({ titulo, children, contagem, chave, acao }: {
  titulo: string; children?: React.ReactNode; /** Quantas fotos a seção já tem */ contagem?: number; chave?: string;
  /** O botão da seção na mesma linha do título (tela mais curta: o próximo passo sobe) */ acao?: React.ReactNode;
}) {
  return (
    <section className="space-y-2" data-secao={chave}>
      <div className="flex items-center gap-2">
        <h2 className="text-sm font-bold text-ink flex items-baseline gap-2 min-w-0">
          {titulo}
          {!!contagem && <>{" "}<span className="font-semibold text-ink-muted tabular-nums" data-contagem-fotos>{contagem}</span></>}
        </h2>
        {acao && <div className="ml-auto shrink-0">{acao}</div>}
      </div>
      {children}
    </section>
  );
}

function ItemChips({ item, r, so, onStatus, onEditarAtencao }: {
  item: ItemTela; r?: RespostaTela; so: boolean; onStatus: (s: StatusItem) => void; onEditarAtencao: () => void;
}) {
  return (
    <>
      <p className="flex items-baseline justify-between gap-2 text-[15px] font-semibold text-ink leading-snug">
        <span className="min-w-0">
          {item.texto}
          {!item.ativo && <span className="ml-1 text-xs font-normal text-ink-muted">(saiu do checklist)</span>}
        </span>
        {/* Item 9 (A22) e g3-09: o "OK" e a "Atenção" não se repetem ao lado do nome (já estão no botão escolhido, com a
            cor); o N/A fica */}
        <EtiquetaItem status={r?.status === "NAO_SE_APLICA" ? r.status : null} />
      </p>
      {/* Uma barra só, dividida (a mesma das ações do app): o escolhido com a cor do que significa (components/tecnico/escolha);
          tocar de novo no escolhido desmarca */}
      <div className="grid grid-cols-3 rounded-card border border-surface-border bg-white overflow-hidden divide-x divide-surface-border" role="group" aria-label={item.texto} data-chips-item>
        {(["OK", "ATENCAO", "NAO_SE_APLICA"] as StatusItem[]).map((s) => {
          const c = CHIP[s];
          const ativo = r?.status === s;
          return (
            <button key={s} type="button" disabled={so} aria-pressed={ativo} data-chip={s} onClick={() => { if (!ativo) toqueLeve(); onStatus(s); }}
              className={cn("min-h-[48px] py-2 text-sm inline-flex items-center justify-center gap-1 touch-target transition-colors", ativo ? cn(ESCOLHIDO[SIGNIFICADO_ITEM[s]], "font-bold") : cn(NAO_ESCOLHIDO, "font-semibold active:bg-surface-alt"))}>
              {/* g3-07: o OK não escolhido sem ícone (o visto é só do escolhido: em 17 itens, nada parece marcado) */}
              {ativo ? <Check className="w-4 h-4" aria-hidden data-check-escolhido /> : s !== "OK" && <c.Icone className="w-4 h-4" aria-hidden />} {c.rotulo}
            </button>
          );
        })}
      </div>
      {r?.status === "ATENCAO" && (
        <button type="button" onClick={onEditarAtencao} disabled={so} className="w-full text-left rounded-lg bg-atencao-claro border border-atencao/20 px-3 py-2 text-sm text-atencao-texto" data-resumo-atencao>
          {r.observacao ? `“${r.observacao}”` : r.audio ? "Observação em áudio" : "Falta a observação"}{!so && <span className="ml-1 font-semibold underline">editar</span>}
        </button>
      )}
    </>
  );
}

/**
 * T2 (12): item de TEXTO LONGO — o técnico responde escrevendo (ou ditando); "Não se aplica" ao lado. Escrever tira o
 * "Não se aplica". A resposta vai na observação do item (o relatório a lê de lá).
 */
function ItemTextoLongo({ item, r, so, onResponder }: { item: ItemTela; r?: RespostaTela; so: boolean; onResponder: (d: Record<string, unknown>) => void }) {
  const na = r?.status === "NAO_SE_APLICA";
  return (
    <>
      <p className="flex items-baseline justify-between gap-2 text-[15px] font-semibold text-ink leading-snug">
        <span className="min-w-0">
          {item.texto}
          {!item.ativo && <span className="ml-1 text-xs font-normal text-ink-muted">(saiu do checklist)</span>}
        </span>
        <EtiquetaItem status={r?.status} />
      </p>
      <div data-texto-longo={item.id} className="space-y-2">
        {!na && (
          <ObservacaoVoz rotulo="Resposta" linhas={4} valor={r?.observacao ?? ""} desabilitado={so}
            onSalvar={(t) => onResponder({ observacao: t, ...(r?.status && { status: null }) })} />
        )}
        <button type="button" disabled={so} aria-pressed={na} data-chip="NAO_SE_APLICA" onClick={() => onResponder(na ? { status: null, de: "NAO_SE_APLICA" } : { status: "NAO_SE_APLICA" })}
          className={cn("w-full min-h-[48px] rounded-card border border-surface-border text-sm inline-flex items-center justify-center gap-1 touch-target", na ? cn(CHIP_ATIVO, "font-bold") : "bg-white text-ink-muted font-semibold active:bg-surface-alt")}>
          {ROTULO_STATUS.NAO_SE_APLICA}
        </button>
      </div>
    </>
  );
}

/** A pausa de digitação depois da qual a medição digitada já vale (sem sair do campo) */
export const PAUSA_DIGITACAO_MS = 600;

/** O próximo campo de medição da tela (pula o ΔT calculado e o "Não se aplica"); null = era o último */
export function proximaMedicao(atual: HTMLInputElement): HTMLInputElement | null {
  const campos = [...document.querySelectorAll<HTMLInputElement>("input[data-campo-medicao]:not(:disabled)")];
  return campos[campos.indexOf(atual) + 1] ?? null;
}
function irParaProximaMedicao(atual: HTMLInputElement) {
  const prox = proximaMedicao(atual);
  if (!prox) { atual.blur(); return; }
  prox.focus();
  prox.scrollIntoView?.({ block: "center", behavior: "smooth" });
}

function ItemMedicao({ item, r, so, onResponder, audio, onAudio, acaoFoto, anterior }: {
  item: ItemTela; r?: RespostaTela; so: boolean; onResponder: (d: Record<string, unknown>) => void; audio?: string | null; onAudio?: (a: string | null) => void;
  /** Fora da faixa: o botão da foto do item, dentro do aviso de Atenção */ acaoFoto?: React.ReactNode;
  /** Item 7: "Última 132,5 psi em 03/11" (a medição deste item na visita anterior); null = nenhuma */
  anterior?: string | null;
}) {
  const [texto, setTexto] = useState(mostrarNumero(r?.valor ?? null));
  const [erro, setErro] = useState<string | null>(null);
  const [focado, setFocado] = useState(false);
  const [abrirObs, setAbrirObs] = useState(false);
  const atual = mostrarNumero(r?.valor ?? null);
  // Varredura do app (22/12): a medição digitada grava também quando o app sai da tela sem sair do campo
  useAoSairDaTela(() => { if (focado && texto.trim() !== atual) gravar(); });
  // Menos toques (22/12): o número vale já ao digitar (uma pausa curta de digitação), sem precisar sair do campo: o
  // "Falta 1" some com o número na tela. Campo vazio ou número inválido só contam ao sair do campo (com o aviso)
  const pausa = useRef<number | null>(null);
  const campo = useRef<HTMLInputElement>(null);
  useEffect(() => () => { if (pausa.current) window.clearTimeout(pausa.current); }, []);
  const unidade = r?.unidade ?? item.unidade ?? "";
  const na = r?.status === "NAO_SE_APLICA";
  const grandeza = grandezaDoItem(item);
  // Faixa esperada na unidade em uso; enquanto digita, o alerta já acompanha o número
  const faixa = faixaNaUnidade({ valorMin: item.valorMin ?? null, valorMax: item.valorMax ?? null, unidade: item.unidade, grandeza }, unidade);
  const digitado = focado ? lerNumero(texto) : r?.valor ?? null;
  const situacao = na ? null : avaliarFaixa(Number.isNaN(digitado) ? null : digitado, faixa);
  const aviso = avisoFaixa(situacao, faixa, unidade);
  const obs = (r?.observacao ?? "").trim();
  // O valor gravado mudou (sincronizou, N/A…): o campo acompanha — mas nunca enquanto o técnico digita
  useEffect(() => { if (!focado) { setTexto(atual); setErro(null); } }, [atual]); // eslint-disable-line react-hooks/exhaustive-deps
  // ΔT: calculado das leituras do equipamento — só mostra
  if (ehCalculada(grandeza)) {
    const [a, b] = GRANDEZA[grandeza!].calculo!;
    return (
      <div className="space-y-2" data-medicao data-calculada>
        <p className="text-[15px] font-semibold text-ink leading-snug">{item.texto}</p>
        <div className={cn("rounded-card border-2 px-3 py-3 flex items-baseline justify-between gap-2", aviso ? "border-atencao bg-atencao-claro" : "border-surface-border bg-surface-alt")}>
          <span className="text-xl font-bold text-ink tabular-nums" data-valor-calculado>{na ? "Não se aplica" : r?.valor !== null && r?.valor !== undefined ? `${mostrarNumero(r.valor)} ${unidade}` : "—"}</span>
          <span className="text-xs text-ink-muted text-right">{GRANDEZA[a].nome.replace("Temperatura de ", "")} − {GRANDEZA[b].nome.replace("Temperatura de ", "")}</span>
        </div>
        {faixa && <p className="text-xs text-ink-muted" data-faixa>Esperado: {textoFaixa(faixa, unidade)}</p>}
        {aviso && <AvisoFaixa aviso={aviso} obs={obs} so={so} aberto={abrirObs} onAbrir={() => setAbrirObs(true)} acaoFoto={acaoFoto} />}
        {aviso && abrirObs && !item.pedirObservacao && (
          <ObservacaoVoz rotulo="Observação" valor={r?.observacao ?? ""} desabilitado={so} autoFocus onSalvar={(t) => onResponder({ observacao: t })} audio={audio} onAudio={onAudio} />
        )}
      </div>
    );
  }

  function digitar(t: string) {
    setTexto(t); setErro(null);
    if (pausa.current) window.clearTimeout(pausa.current);
    pausa.current = window.setTimeout(() => {
      pausa.current = null;
      const n = lerNumero(t);
      if (n === null || Number.isNaN(n) || Math.abs(n) > VALOR_MAX_MEDICAO || n === (r?.valor ?? null)) return;
      onResponder({ valor: n });
    }, PAUSA_DIGITACAO_MS);
  }
  function gravar() {
    if (pausa.current) { window.clearTimeout(pausa.current); pausa.current = null; }
    setFocado(false);
    // Só o sinal, sem número: campo vazio
    if (texto.trim() === "-") setTexto("");
    const n = lerNumero(texto.trim() === "-" ? "" : texto);
    if (Number.isNaN(n)) { setErro("Número inválido (use vírgula para decimais)."); return; }
    // A27: acima do limite o servidor recusaria ao subir (e a OS travaria): avisa já, sem pôr na fila
    if (n !== null && Math.abs(n) > VALOR_MAX_MEDICAO) { setErro(MSG_MEDICAO_GRANDE); return; }
    setErro(null);
    if (n === (r?.valor ?? null)) return;
    onResponder({ valor: n });
  }
  function sinal() {
    const novo = trocarSinal(texto), n = lerNumero(novo);
    // Digitando (ou vazio): o número grava pelo caminho de sempre; já gravado: troca na hora
    if (focado || n === null || Number.isNaN(n)) { digitar(novo); campo.current?.focus(); return; }
    setTexto(novo); setErro(null); onResponder({ valor: n });
  }
  const opcoes = [...new Set([item.unidade, r?.unidade, ...UNIDADES_SUGERIDAS].filter(Boolean) as string[])];
  return (
    <div className="space-y-2" data-medicao>
      <p className="flex items-baseline justify-between gap-2 text-[15px] font-semibold text-ink leading-snug"><span className="min-w-0">{item.texto}</span><EtiquetaItem status={na ? "NAO_SE_APLICA" : null} /></p>
      <div className="flex gap-2">
        {/* "Próximo" no teclado: grava e já vai para a próxima medição (sem rolar nem tocar no campo) */}
        {podeSerNegativa({ texto: item.texto, unidade, grandeza }) && <SinalDeMenos negativo={!na && texto.trim().startsWith("-")} desabilitado={so || na} onTrocar={sinal} />}
        <input ref={campo} type="text" inputMode="decimal" enterKeyHint="next" autoComplete="off" disabled={so || na} value={na ? "" : texto} placeholder={na ? "Não se aplica" : "0,0"}
          aria-label={`${item.texto} (${unidade})`} data-campo-medicao
          // T1 (19): número digitado e ainda não gravado (grava ao sair do campo; o voltar por gesto pergunta antes)
          data-rascunho={focado && texto.trim() !== atual ? true : undefined}
          onFocus={(ev) => { setFocado(true); ev.currentTarget.enterKeyHint = proximaMedicao(ev.currentTarget) ? "next" : "done"; }}
          onChange={(ev) => digitar(ev.target.value)} onBlur={gravar}
          onKeyDown={(ev) => { if (ev.key !== "Enter") return; ev.preventDefault(); irParaProximaMedicao(ev.currentTarget); }}
          className="min-w-0 flex-1 rounded-card border-2 border-surface-border px-3 py-3 text-xl font-bold text-ink focus:outline-none focus:border-primary-500 disabled:bg-surface-alt" />
        <select aria-label="Unidade" disabled={so || na} value={unidade} onChange={(ev) => onResponder(r?.valor !== null && r?.valor !== undefined ? { valor: r.valor, unidade: ev.target.value } : { unidade: ev.target.value })}
          className="w-24 rounded-card border-2 border-surface-border bg-white px-2 text-base font-semibold text-ink">
          {opcoes.map((u) => <option key={u} value={u}>{u}</option>)}
        </select>
        <button type="button" disabled={so} aria-pressed={na} data-chip="NAO_SE_APLICA" onClick={() => onResponder(na ? { status: null } : { status: "NAO_SE_APLICA" })}
          className={cn("rounded-card border-2 px-3 text-sm font-bold touch-target", na ? CHIP_ATIVO : "bg-white border-surface-border text-ink-muted")}>N/A</button>
      </div>
      {erro && <p className="text-xs text-atrasado">{erro}</p>}
      {anterior && !na && <p className="text-xs text-ink-muted tabular-nums" data-ultima-medicao>{anterior}</p>}
      {faixa && !aviso && <p className="text-xs text-ink-muted" data-faixa>Esperado: {textoFaixa(faixa, unidade)}</p>}
      {aviso && <AvisoFaixa aviso={aviso} obs={obs} so={so} aberto={abrirObs || !!obs || item.pedirObservacao} onAbrir={() => setAbrirObs(true)} acaoFoto={acaoFoto} />}
      {/* Observação opcional em 1 toque ao lado do alerta (o item que já pede observação mostra o campo dele) */}
      {aviso && (abrirObs || !!obs) && !item.pedirObservacao && (
        <ObservacaoVoz rotulo="Observação" valor={r?.observacao ?? ""} desabilitado={so} autoFocus={abrirObs && !obs} onSalvar={(t) => onResponder({ observacao: t })} audio={audio} onAudio={onAudio} />
      )}
    </div>
  );
}

/**
 * Fora da faixa: vira "Atenção" na tela, com a foto e a observação a um toque. Não bloqueia nem exige nada (o
 * relatório já marca a medição fora da faixa); o técnico mostra o problema sem digitar.
 */
function AvisoFaixa({ aviso, obs, so, aberto, onAbrir, acaoFoto }: { aviso: string; obs: string; so: boolean; aberto: boolean; onAbrir: () => void; acaoFoto?: React.ReactNode }) {
  const observar = !so && !aberto && !obs;
  return (
    <div className="rounded-card bg-atencao-claro px-3 py-2 space-y-2" data-fora-da-faixa role="status">
      {/* O estado em texto (sem ícone de enfeite nem "·"): "Atenção" e, ao lado, a faixa esperada */}
      <p className="flex flex-wrap gap-x-2 text-sm text-atencao-texto">
        <span className="font-bold">Atenção</span>{" "}<span className="font-semibold" data-aviso-faixa>{aviso}</span>
      </p>
      {!so && (acaoFoto || observar) && (
        <div className="flex flex-wrap items-center gap-2" data-acoes-atencao-faixa>
          {acaoFoto}
          {observar && (
            <button type="button" onClick={onAbrir} data-observar-faixa className="shrink-0 rounded-card border-2 border-atencao-texto/40 bg-white px-3 text-sm font-bold text-atencao-texto touch-target">Observação</button>
          )}
        </div>
      )}
    </div>
  );
}

/** "Atenção": exige foto do item + observação (escrita, ditada ou em áudio) — o escritório precisa ver o problema. */
function ModalAtencao({ item, r, fotos, marca, onFechar, onFoto, onRemoverFoto, onAudio, onSalvar }: {
  item: ItemTela; r?: RespostaTela; fotos: FotoTela[]; marca?: MarcaFoto;
  onFechar: () => void; onFoto: (d: string) => void; onRemoverFoto: (f: FotoTela) => void; onAudio: (d: string | null) => void; onSalvar: (obs: string) => void;
}) {
  const [obs, setObs] = useState(r?.observacao ?? "");
  const temAudio = !!(r?.audioLocal || r?.audioId);
  const pode = fotos.length > 0 && (!!obs.trim() || temAudio);
  // g3-04: o texto digitado e não salvo: o X e o toque fora perguntam antes (a pergunta do voltar do aparelho)
  const { fechar, marcarToque } = useFecharComRascunho(obs.trim() !== (r?.observacao ?? "").trim(), onFechar);
  const folha = (
    // g3-55: folha de baixo, como Mais opções, Corrigir e Materiais
    <Modal aberto folha titulo="Atenção" onFechar={fechar}>
      <div className="space-y-4" data-modal-atencao>
        <p className="text-base font-semibold text-ink">{item.texto}</p>
        <div className="space-y-2">
          <p className="text-sm font-semibold text-ink">Foto do problema <span className="text-atrasado">*</span></p>
          <div className="flex flex-wrap gap-2">
            {fotos.map((f, i) => <MiniaturaFotoEquip key={f.clientId ?? f.id ?? i} f={f} i={i} onRemover={() => onRemoverFoto(f)} />)}
          </div>
          <BotaoFoto grande onde="equipamento" rotulo={fotos.length ? "Mais uma foto" : "Tirar foto"} marca={marca} onFoto={onFoto} />
        </div>
        {/* g3-10: o mesmo nome da Situação ("O que está acontecendo") */}
        <ObservacaoVoz rotulo="O que está acontecendo" obrigatoria valor={obs} onSalvar={setObs} aoDigitar={setObs} audio={srcAudio(r)} onAudio={onAudio}
          placeholder="Ex.: bandeja com lodo, dreno entupido" />
        {!pode && (
          <p className="text-xs text-atencao-texto" data-falta-atencao>
            {!fotos.length && !(obs.trim() || temAudio) ? "Para marcar Atenção: 1 foto e o que está acontecendo."
              : !fotos.length ? "Falta a foto do problema." : "Falta o que está acontecendo."}
          </p>
        )}
        <button type="button" disabled={!pode} onClick={() => onSalvar(obs.trim())} data-salvar-atencao
          className="w-full rounded-card bg-atencao text-white py-4 text-base font-bold disabled:opacity-40 touch-target">Marcar atenção</button>
      </div>
    </Modal>
  );
  return <ToqueNaCamada onToque={marcarToque}>{folha}</ToqueNaCamada>;
}
