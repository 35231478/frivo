"use client";

import { camarasForaDaFaixa } from "@/lib/equipamento/temperatura";
import { AvisoRascunho, esquecerRascunho, useRascunhoGuardado } from "@/components/tecnico/rascunho-guardado";
import { osJaComecou } from "@/lib/tecnico/assinatura-pendente";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CARTAO } from "@/components/tecnico/grade";
import { SombraRolagem } from "@/components/tecnico/sombra-rolagem";
import { CAIXA_CARTAO, ListaPorBloco, MioloEquipamento } from "@/components/tecnico/cartao-equipamento";
import { estadoDoEquipamento, faltaNoAtendido } from "@/lib/tecnico/estado-do-equipamento";
import { BarraInterna } from "@/components/tecnico/barra-interna";
import { TelaInterna } from "@/components/tecnico/tela-interna";
import { textoFaltaDaEtiqueta } from "@/lib/tecnico/cadastro-equipamento";
import { semTravessao, type TomLinha } from "@/lib/tecnico/linha-os";
import { contagemDoEquipamento, textoFaltam } from "@/lib/tecnico/contagem-equipamento";
import { ListPlus, Loader2, Pencil, Plus, ScanLine, Search, Trash2, WifiOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import { confirmar, toast } from "@/components/ui/avisos";
import { BotaoFoto, Miniatura, ObservacaoVoz } from "@/components/tecnico/captura";
import { irPara, useAtividade, useRestaurarRolagem, useTecnico, voltarPara } from "@/components/tecnico/contexto";
import { cadastroNoAparelho } from "@/lib/tecnico/permissao-equipamento";
import { OQueLevarDaOs } from "@/components/tecnico/o-que-levar";
import { ModalCadastroEquipamento } from "@/components/tecnico/cadastro-equipamento";
import type { AbrirCadastro } from "@/components/tecnico/leitor-etiqueta";
import {
  DESC_CADASTRAR_LOCAL_VAZIO, DESC_CADASTRAR_NOVO, DESC_ESCANEAR, OPCAO_CADASTRAR_NOVO, OPCAO_DO_LOCAL, OPCAO_ESCANEAR, ROTULO_ADICIONAR_EQUIPAMENTO, descDoLocal,
  type BaseIgual,
} from "@/lib/tecnico/adicionar-equipamento";
import dynamic from "next/dynamic";
import { useAcoesDeChegada, useAgora } from "@/components/tecnico/aviso-cliente";
import { AceiteNaOs } from "@/components/tecnico/aceite-cliente";
import { EnviarRelatorio } from "@/components/tecnico/relatorio-cliente";
import { ProximaParada } from "@/components/tecnico/proxima-parada";
import { useRapida } from "@/components/tecnico/use-rapida";
import { cameraAoVivoDisponivel } from "@/components/tecnico/camera-sequencia";
import { pedirMovimento } from "@/lib/tecnico/orientacao-foto";
import { guardarResumoIa, pedirResumoConclusaoIA, resumoIaGuardado } from "@/lib/tecnico/resumo-ia";
import { resumoComTextoDoTecnico, semLinhaVencida } from "@/lib/relatorio-os/resumo-cliente";
// Velocidade: a câmera rápida, a conferência e o leitor (com a biblioteca de QR) só carregam quando o técnico os abre
const CameraRapida = dynamic(() => import("@/components/tecnico/camera-rapida").then((m) => m.CameraRapida), { ssr: false });
const ConferenciaRapida = dynamic(() => import("@/components/tecnico/conferencia-rapida").then((m) => m.ConferenciaRapida), { ssr: false });
const FolhaEtiquetaInativa = dynamic(() => import("@/components/tecnico/etiqueta-inativo").then((m) => m.FolhaEtiquetaInativa), { ssr: false });
const LeitorEtiqueta = dynamic(() => import("@/components/tecnico/leitor-etiqueta").then((m) => m.LeitorEtiqueta), { ssr: false });
/** 23/12, primeiro dia: a câmera, a conferência e os leitores antes de o técnico precisar deles sem sinal (sob-demanda.tsx) */
export const adiantarDaOs = () => Promise.all([
  import("@/components/tecnico/camera-rapida"), import("@/components/tecnico/conferencia-rapida"), import("@/components/tecnico/leitor-etiqueta"), import("@/components/os/scanner-qr"),
]).then(() => true);
import { MateriaisUsados } from "@/components/tecnico/materiais";
import { ContarOQueFoiFeito } from "@/components/tecnico/contar";
import { BotaoLancarDespesa } from "@/components/tecnico/despesas";
import { AvisoInativo } from "@/components/tecnico/aviso-inativo";
import { SeloGarantia } from "@/components/tecnico/garantia";
import { MSG_SEM_UNIDADE } from "@/lib/tecnico/cadastro-equipamento";
import { alternarTodos } from "@/lib/tecnico/lista-unidade";
import { MOTIVO_MAXIMO, MOTIVO_MINIMO, motivoValido } from "@/lib/os/sem-equipamento";
import { ModalNaoAtendido, TelaEquipamento } from "@/components/tecnico/equipamento";
import { FaixaDesfazer, LinhaArrastavel, useDesvincular } from "@/components/tecnico/desvincular";
import { podeEntrar } from "@/lib/tecnico/chegada";
import { avisoDoDia } from "@/lib/tecnico/aviso-cliente";
import { etiquetaAtual, etiquetaInativaDoQr } from "@/lib/tecnico/etiqueta-inativo";
import { equipamentoInterrompido } from "@/lib/tecnico/equipamento-aberto";
import { aFazer, adicionalAtual, adicionalAvaliado, equipamentoDoQr, equipamentosForaDaOs, mexido, naoAtendido, podeEditarLegenda, primeiroAoChegar, proximoEquipamento } from "@/lib/tecnico/offline/estado";
import { podeMexerNaTela, textoLancadoPor, ultimoToqueNoAparelho } from "@/lib/tecnico/autoria";
import { novoClientId, travaAtividade } from "@/lib/tecnico/offline/motor";
import { textoSemEquipamentoNoApp } from "@/lib/tecnico/sem-equipamento-app";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { type PendenciaEquipamento } from "@/lib/execucao/pendencias";
import { LEGENDA_MAX, limparLegenda, MSG_LEGENDA, ORIGEM_GALERIA } from "@/lib/os/galeria";
import { LinhaDaGaleria } from "@/components/os/linha-da-galeria";
import { FotosGeraisOs, useFotosGerais, type FotosGerais } from "@/components/tecnico/fotos-os";
import type { AdicionalTela, CartaoTela, EquipamentoTela, ExecucaoTela, FotoServicoTela, NovaOperacao, OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";
import { Dica } from "@/components/ui/dica";
import { InputHora } from "@/components/ui/input-hora";
import { inicioDoAviso, inicioLocal } from "@/components/tecnico/andamento";
import { podePausar, useRetomar } from "@/components/tecnico/pausa";
import { CartaoFormulario, FormulariosDaOs, TelaFormularioAtividade } from "@/components/tecnico/formulario-atividade";
import { MSG_FORMULARIO_PARA_INICIAR, faltamParaIniciar } from "@/lib/tecnico/formularios-atividade";
import { contarAndamento, resumoEquipamentos, textoComPendencia } from "@/lib/tecnico/topo-os";
import {
  RASCUNHO_RESUMO, guardarRascunhoResumo, horariosDaConclusao, lerRascunhoResumo, linhasDoResumo, linhasDoResumoAberto, resumoAutomatico, resumoLongo,
} from "@/lib/tecnico/conclusao-os";
import { horarioNoDia, MSG_TERMINO_FORA, situacaoAndamento, sugerirTermino, tempoSuspeito, terminoValido, ultimaDe } from "@/lib/tecnico/andamento";
import { chaveDiaBR, horaBR } from "@/lib/fuso";
import { pausasDaVisita, type Intervalo } from "@/lib/pausas/regras";
import { formatarMoeda } from "@/lib/utils";
import { ROTULO_SITUACAO_APP, comissoesDaTela } from "@/lib/tecnico/comissao";
import { acaoPrincipalDaOs, faixaDaOs, rotuloConferir, type AcaoOs } from "@/lib/tecnico/acao-os";
import { origemDaConclusao } from "@/lib/tecnico/somente-leitura";
import { AcoesDaBarraOs, FaixaDaOs, FIM_SOBRE_O_RODAPE, MenuOs, RodapeOs, TopoOs } from "@/components/tecnico/os-moldura";
import { AtividadeConcluida } from "@/components/tecnico/atividade-concluida";
import { destinoDoProximo, ordemNoApp, rotuloCurtoEquipamento, temVariosLocais } from "@/lib/tecnico/equipamento-na-lista";
import { OrcamentoNaConclusao, escolhaInicial, orcamentoDaConclusao } from "@/components/tecnico/precisa-orcamento";
import { MedidasDaVistoria } from "@/components/tecnico/medidas-vistoria";
import type { PrecisaOrcamento } from "@/lib/tecnico/precisa-orcamento";
import { guardarDesmarcouOrcamento } from "@/lib/tecnico/orcamento-situacao";
import { AcompanhanteNaConclusao } from "@/components/tecnico/acompanhante-concluir";
import {
  acompanhanteDaConclusao, escolhaAoAbrir, guardarRascunhoAcompanhante, lerRascunhoAcompanhante, type DadosAcompanhante, type EscolhaAcompanhante,
} from "@/lib/tecnico/acompanhante";
import { PassoMateriais, chaveDosMateriais, linhasIniciais, opsDeMaterial, type MaterialPendente } from "@/components/tecnico/materiais-concluir";
import type { MaterialPadraoRetrato } from "@/lib/tecnico/material-padrao";
import { modoMateriais, previstosQueTravam, travaMateriais } from "@/lib/tecnico/materiais-concluir";
import type { MaterialPrevisto } from "@/lib/tecnico/o-que-levar";
import { agoraAcertado, agoraMs, horaDoToque } from "@/lib/tecnico/relogio";
import { AbasOs, BuscaEquipamentos, CabecalhoSecao, PainelOs, UseiOPrevisto, useAbaOs } from "@/components/tecnico/abas-os";
import { abasDaOs, abaValida, contadoresDaOs, equipamentoBateBusca, MIN_BUSCA_EQUIPAMENTOS } from "@/lib/tecnico/abas-os";
import { perfilDoTipoOs } from "@/lib/os/perfil-tipo-os";
import { unidadeNaTela } from "@/lib/tecnico/unidade-externa";
import { PerguntaPresentes } from "@/components/tecnico/presentes";
import { BlocoAtendimentoAnterior, CampoRecado, RecusasDeVinculo, SeloFeito } from "@/components/tecnico/continuidade";
import { conflitosDaFila, feitosPorEquipamento, opsDoRecado, pedeRecadoNoConcluir, precisamRefazer, textoSelo, type FeitoRetrato } from "@/lib/tecnico/continuidade";
import {
  listaSalas, regraDeFotos, salasContadasSemFotos, salasSemFotos, textoFaltaFotos, textoSemFotos,
} from "@/lib/tecnico/fotos-minimas";
import { esquecerSemFoto, responderSemFoto, semFotoRespondidos } from "@/lib/tecnico/sem-foto-respondido";
import { TITULO_ANTES_DE_CONCLUIR, TITULO_FALTA_PARA_CONCLUIR, opsMarcarNaoAtendidos, pedeFolhaAntes, pendentesAoConcluir, travaAntes, type AntesDeConcluir } from "@/lib/tecnico/faltam-ao-concluir";
import { FolhaAntesDeConcluir } from "@/components/tecnico/faltam-ao-concluir";
import {
  TEXTO_SEGUNDA_CONFIRMACAO, TITULO_SEGUNDA_CONFIRMACAO, motivoSegundaConfirmacao, registradosNaVisita, resumoDaVisita, semRegistroNoLocal,
  textoRegistrados, textoResumoDaVisita,
} from "@/lib/tecnico/conferir-conclusao";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";

/** g2-26: o extra avaliado pelo escritório, só leitura */
export const MSG_ADICIONAL_AVALIADO = "Avaliado pelo escritório. Só leitura.";

/** g2-26: o estado do serviço extra na linha da aba Extras */
export function textoEstadoAdicional(a: Pick<AdicionalTela, "pendente"> & Parameters<typeof adicionalAvaliado>[0]): string {
  return a.pendente ? "No celular" : adicionalAvaliado(a) ? "Avaliado" : "Em avaliação";
}

/** g2-16: o toque num equipamento antes do "Cheguei" (a lista só se lê) */
export const MSG_TOQUE_ANTES_DE_CHEGAR = "Toque em Cheguei para começar.";

/** Ler QR Code, Da lista (ou Cadastrar): a barra dividida, a mesma das ações do topo da OS. */
// Teste de campo 19/12 (app-06): um botão só "+ Adicionar equipamento" e as três opções na folha
const BOTAO_ADICIONAR = "w-full rounded-card border border-primary-200 bg-white text-primary-700 min-h-[52px] py-3 text-base font-semibold inline-flex items-center justify-center gap-2 active:bg-primary-50 touch-target";
const OPCAO_ADICIONAR = "w-full rounded-card border border-surface-border bg-white text-left px-4 py-3 min-h-[64px] flex items-center gap-3 active:bg-surface-alt touch-target";
const OPCAO_DESTAQUE = "w-full rounded-card border border-primary-600 bg-primary-600 text-white text-left px-4 py-3 min-h-[64px] flex items-center gap-3 active:bg-primary-700 touch-target";

/**
 * Situação do equipamento na lista: o rótulo em texto e o tom da barra (docs/padrao-visual-app-tecnico.md) —
 * a fazer (cinza), com pendência (A18: cinza-escuro e texto escuro; o âmbar é só do prazo), completo (verde), não
 * atendido (apagado).
 */
export function situacao(e: EquipamentoTela): { chave: string; rotulo: string; tom: TomLinha } {
  // Só o marcado como não atendido (com o motivo) é "Não atendido"; o mexido sem o "atendido" segue como os pendentes
  if (naoAtendido(e)) return { chave: "nao-atendido", rotulo: "Não atendido", tom: "cancelada" };
  if (!e.feito && !mexido(e)) return { chave: "nao-iniciado", rotulo: "A fazer", tom: "a-fazer" };
  // T1 (10): "Concluído" (a palavra do resto do app); o "Faltam N" é a MESMA conta da tela do equipamento
  // Item 16 (2ª rodada): só é "Concluído" com as fotos mínimas do tipo de OS
  if (e.completo && e.fotosFaltam) return { chave: "pendente", rotulo: textoFaltaFotos(e.fotosFaltam), tom: "pendente" };
  if (e.completo) return { chave: "completo", rotulo: "Concluído", tom: "concluida" };
  return { chave: "pendente", rotulo: textoFaltam(contagemDoEquipamento(e).faltam), tom: "pendente" };
}

/**
 * Item 17: as pendências do Concluir como itens da lista por bloco — o equipamento como o aparelho guarda (o cartão) e,
 * se o equipamento saiu da tela, só o nome que a pendência traz
 */
export function pendenciasNaTela(x: Pick<ExecucaoTela, "equipamentos">, pendencias: readonly PendenciaEquipamento[]) {
  return pendencias.map((p) => {
    const e = x.equipamentos.find((q) => q.equipamento.id === p.equipamentoId) ?? null;
    const equipamento = e?.equipamento
      ?? { id: p.equipamentoId, titulo: p.titulo, descricao: "", tag: null, local: null, marca: null, setor: null, ambiente: null };
    return { equipamento, p, e };
  });
}

/**
 * A ordem da lista de equipamentos da OS. A18 (pedido do Edione): agrupada por bloco e ordenada pela sala — a MESMA
 * ordem do relatório e do resumo (lib/tecnico/equipamento-na-lista › ordemNoApp), que vale também para o "Próximo" e
 * para a posição "2 de 7". (Antes, T1 10: os pendentes em cima e os concluídos no fim; o estado continua na barra.)
 */
export function ordemDaLista<T extends EquipamentoTela>(lista: readonly T[]): T[] {
  return ordemNoApp(lista);
}

/** A OS no app: local, equipamentos (com o que falta), serviço extra e a conclusão (com a trava da Etapa 1). */
export function VistaOs({ atividadeId, equipamentoId, formularioId, camera, incluir, etiqueta, fim, primeiro, fotos }: {
  atividadeId: string; equipamentoId?: string | null; /** O formulário do tipo de OS aberto */ formularioId?: string | null; /** Abre já na câmera rápida (atalho do Meu dia) */ camera?: boolean;
  /** P-07: o atalho das fotos do "Antes de concluir" — o equipamento abre já na etapa das fotos ("camera" = com a câmera aberta) */ fotos?: boolean | "camera";
  /** QR lido no Meu dia: equipamento da unidade fora desta atividade — pergunta se inclui */ incluir?: string | null;
  /** 31/12: a etiqueta de cadastro inativo lida no Meu dia: a OS abre com a troca (ou o aviso ao escritório) */ etiqueta?: string | null;
  /** Endereço antigo do último equipamento (…&fim=1): só sai do endereço (app de campo, item 1) */ fim?: boolean;
  /** Acabou de chegar ("Cheguei"): segue para o primeiro equipamento a fazer */ primeiro?: boolean;
}) {
  const { usuario } = useTecnico();
  const { retrato, tela, passou, fila, aEnviar, registrar, carregando, semSinal, baixar, atualizar } = useAtividade(atividadeId);
  // 23/12: de volta à lista, o que o colega fez nesta OS enquanto o técnico estava no equipamento
  useEffect(() => { if (!equipamentoId) atualizar(); }, [equipamentoId, atualizar]);
  // Equipamento no centro: depois do "Cheguei", a OS vai direto ao primeiro equipamento a fazer. A OS fica no
  // histórico (o "voltar" do celular volta a ela); sem equipamento a fazer, fica na OS.
  const pronta = !!tela && podeEntrar(tela.atividade.status, tela.avisos, agoraMs(), retrato?.cartao.dia ?? null);
  useEffect(() => {
    if (!primeiro || !tela || !pronta) return;
    irPara({ ver: "os", a: atividadeId }, true);
    // Formulário obrigatório ao iniciar: ele vem antes do primeiro equipamento
    const antes = faltamParaIniciar(tela)[0];
    if (antes) { irPara({ ver: "os", a: atividadeId, f: antes.formularioId }); return; }
    const id = primeiroAoChegar(tela);
    if (id) irPara({ ver: "os", a: atividadeId, e: id });
  }, [primeiro, pronta]); // eslint-disable-line react-hooks/exhaustive-deps

  if (carregando) return <><Voltar /><div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-ink-subtle" /></div></>;
  if (!retrato || !tela) {
    return (
      <div className="space-y-4" data-vista="os-indisponivel">
        <Voltar />
        <div className="rounded-card bg-white border border-surface-border p-6 text-center space-y-2">
          <WifiOff className="w-8 h-8 text-ink-subtle mx-auto" />
          <p className="font-semibold text-ink">{semSinal ? "OS fora do celular" : "OS não baixada"}</p>
          <p className="text-sm text-ink-muted">{semSinal ? "Abra uma vez com sinal. O Meu dia com sinal já guarda as OS do dia." : "O app tenta de novo em instantes. O que já foi registrado está guardado."}</p>
          {!semSinal && (
            <button type="button" onClick={baixar} data-baixar-de-novo className="w-full rounded-card bg-primary-600 text-white py-4 text-base font-bold active:bg-primary-700 touch-target">Tentar de novo</button>
          )}
        </div>
      </div>
    );
  }
  // A porta da EXECUÇÃO é o "Cheguei": agendada e sem chegada, a OS abre só para leitura (por qualquer
  // caminho: link direto, atalho da câmera, QR, voltar do navegador) e o botão principal é "A caminho"/"Cheguei".
  if (!podeEntrar(tela.atividade.status, tela.avisos, agoraMs(), retrato?.cartao.dia ?? null)) {
    return <ResumoOs r={retrato} x={tela} fila={fila} aEnviar={aEnviar} registrar={registrar} passou={passou} previa etiqueta={etiqueta} depoisDeChegar={{ e: equipamentoId, inc: incluir }} />;
  }
  const paraIniciar = faltamParaIniciar(tela);
  const f = formularioId ? tela.formulariosAtividade?.find((q) => q.id === formularioId) : null;
  if (f) {
    const voltar = () => voltarPara({ ver: "os", a: atividadeId });
    const seguir = () => {
      const outro = paraIniciar.find((p) => p.formularioId !== f.id);
      const id = paraIniciar.length ? null : retrato.execucao.atividade.status === "AGENDADA" ? primeiroAoChegar(tela) : null;
      if (outro) irPara({ ver: "os", a: atividadeId, f: outro.formularioId }, true);
      else if (id) irPara({ ver: "os", a: atividadeId, e: id }, true);
      else voltar();
    };
    return <TelaFormularioAtividade key={f.id} x={tela} f={f} so={tela.bloqueada || passou || !usuario.podeGravar} registrar={registrar} onVoltar={voltar} onContinuar={seguir} />;
  }
  // Com o formulário do início por responder, o equipamento espera: a OS mostra o que falta
  const e = equipamentoId && !paraIniciar.length ? tela.equipamentos.find((q) => q.equipamento.id === equipamentoId) : null;
  if (e) return <TelaEquipamento key={e.equipamento.id} x={tela} e={e} registrar={registrar} endereco={retrato.cartao.endereco}
    qr={etiquetaAtual(retrato, tela.etiquetasPassadas, e.equipamento.id)?.codigo ?? null} comissao={retrato.comissao} podeLegenda={podeEditarLegenda(retrato, tela)}
    daUnidade={unidadeNaTela(retrato, fila)} ultimoToque={ultimoToqueNoAparelho(fila, atividadeId, e.equipamento.id)} r={retrato} fila={fila} abrirNasFotos={fotos} />;
  return <ResumoOs r={retrato} x={tela} fila={fila} aEnviar={aEnviar} registrar={registrar} passou={passou} camera={camera} incluir={incluir} etiqueta={etiqueta} fim={fim} />;
}

/** T1 (19): a OS ainda carregando (ou fora do aparelho) também tem a barra fina, com o voltar para o Meu dia */
function Voltar() {
  return <BarraInterna voltar={{ rotulo: "Meu dia", onClick: () => voltarPara({ ver: "dia" }) }} titulo="" data-voltar-os />;
}

/**
 * A OS: topo enxuto, UMA faixa de aviso, o corpo (equipamentos, materiais, fotos, extras) e UM botão principal no
 * rodapé, que muda conforme o momento (lib/tecnico/acao-os). `previa`: aberta antes do "Cheguei" de hoje — dá para
 * ler tudo, mas a execução só libera com o "Cheguei" (o botão principal).
 */
function ResumoOs({ r, x, fila, aEnviar, registrar, camera, incluir, etiqueta, fim, passou, previa = false, depoisDeChegar }: {
  r: RetratoAtividade; x: ExecucaoTela; fila: OperacaoFila[]; aEnviar: number; registrar: (ops: NovaOperacao[]) => Promise<void>; camera?: boolean; incluir?: string | null; etiqueta?: string | null; fim?: boolean;
  /** Passada para outro técnico: só consulta (o que já foi gravado sobe do mesmo jeito) */ passou: boolean;
  previa?: boolean; /** Veio do QR/link de equipamento antes de chegar: depois do "Cheguei", abre nele */ depoisDeChegar?: { e?: string | null; inc?: string | null };
}) {
  // COM-2B: o valor de cada equipamento feito e completo (só o dele; a conta veio do servidor no retrato)
  const comissoes = useMemo(() => comissoesDaTela(x.equipamentos, r.comissao), [x.equipamentos, r.comissao]);
  const c = r.cartao;
  const atividadeId = x.atividade.id;
  const { motor, config, usuario } = useTecnico();
  const agora = useAgora(); // o selo de prazo é calculado na hora (o retrato fica guardado no aparelho)
  // Antes do "Cheguei", tudo é só leitura (a execução abre com ele). Sem permissão de registrar (só OS › Visualizar),
  // também: nada vai para a fila que o servidor recusaria (varredura do app, 22/12)
  // Com o formulário obrigatório ao iniciar por responder, a execução também espera (o formulário responde)
  const paraIniciar = previa ? [] : faltamParaIniciar(x);
  const so = x.bloqueada || passou || previa || !usuario.podeGravar || paraIniciar.length > 0;
  // T3 (11): o leitor único "Ler etiqueta ou QR" (QR da Frivo, código de barras/nº de série, foto da etiqueta)
  const [scan, setScan] = useState(false);
  const [lista, setLista] = useState(false);
  // Aberto: o que o leitor já tem (campos lidos, série, foto, QR) — vazio quando veio do botão
  const [cadastro, setCadastroAberto] = useState<CadastroAberto | null>(null);
  const setCadastro = (aberto: boolean | CadastroAberto) => setCadastroAberto(aberto === true ? {} : aberto || null);
  // app-06: a folha com as três opções (escanear, escolher do local, cadastrar novo)
  const [adicionar, setAdicionar] = useState(false);
  // "Permitir cadastrar equipamento em campo" (Equipes › App do colaborador): desligado, o botão nem aparece
  // Retrato antigo (guardado no aparelho antes desta versão) não traz `modulos`: tudo ligado
  const temEquipamentos = r.modulos?.equipamentos !== false;
  const temQr = r.modulos?.qrcodes !== false;
  // P-05: e o perfil com "Equipamentos › Criar" (sem ela, o cadastro em campo some)
  const podeCadastrar = !so && cadastroNoAparelho(config, usuario) && !!r.cadastro;
  const [adicional, setAdicional] = useState<AdicionalTela | "novo" | null>(null);
  const [concluir, setConcluir] = useState(false);
  const [concluiuAgora, setConcluiuAgora] = useState(false);
  // As abas da OS (a aberta volta a mesma ao sair do equipamento) e a busca das OS grandes
  // T2 (13): o tipo de OS diz quais abas aparecem (vistoria: sem Materiais); a lembrada que sumiu volta a Equipamentos
  const abas = abasDaOs(perfilDoTipoOs(x.atividade.tipoOs));
  const [abaLembrada, setAba] = useAbaOs(atividadeId);
  const aba = abaValida(abaLembrada, abas);
  const [busca, setBusca] = useState("");
  // T1 (19): voltar de um equipamento reabre a lista da OS onde ela estava
  useRestaurarRolagem(true);
  // Câmera rápida: fotos em rajada que o app organiza pelo QR; as sem equipamento esperam a conferência
  const { guarda: guardaRapida, sessao: rapida } = useRapida(atividadeId);
  const [cameraAberta, setCameraAberta] = useState(false);
  // T2 (20): UM botão de câmera na tela — o do rodapé; na aba Fotos ele abre a sequência das fotos gerais (com o limite)
  const gerais = useFotosGerais({ x, marca: { osNumero: x.os.numero, endereco: c.endereco }, registrar });
  const naAbaFotos = !previa && aba === "fotos";
  const [conferindo, setConferindo] = useState(false);
  const aConferir = rapida.fotos.length;
  // "A caminho" / "Cheguei" (antes de chegar) e "Retomar" (pausada): os mesmos toques do card e da faixa
  const chegada = useAcoesDeChegada(c, depoisDeChegar, osJaComecou(x.atividade.status, x.avisos));
  const { retomar, gravando: retomando } = useRetomar(x, registrar);
  // T5: a linha arrastada para a esquerda revela "Desvincular" (vinculado em campo) ou "Não atendido" (previsto)
  const desvincular = useDesvincular({ r, x, registrar });
  const [arrastada, setArrastada] = useState<string | null>(null);
  const fecharArrastada = useCallback(() => setArrastada(null), []);
  const [naoAtendidoDe, setNaoAtendidoDe] = useState<EquipamentoTela | null>(null);
  // Atalho do Meu dia (…&cam=1): abre direto na câmera e tira o atalho do endereço (voltar não reabre)
  useEffect(() => {
    if (!camera || so) return;
    setCameraAberta(true);
    irPara({ ver: "os", a: atividadeId }, true);
  }, [camera, so, atividadeId]);
  // App de campo, item 1 (19/12): o endereço antigo do último equipamento (…&fim=1) não abre mais a conclusão sozinho
  // (foi assim que a OS-4479 foi concluída por engano); o atalho só sai do endereço. Concluir é o botão da atividade
  useEffect(() => {
    if (fim) irPara({ ver: "os", a: atividadeId }, true);
  }, [fim]); // eslint-disable-line react-hooks/exhaustive-deps
  // Atividade encerrada e nada a conferir: não sobra nada da câmera rápida no aparelho
  useEffect(() => { if (x.bloqueada && !aConferir && rapida.salvos.length) void guardaRapida?.limpar(atividadeId); }, [x.bloqueada, aConferir, rapida.salvos.length, guardaRapida, atividadeId]);
  // Item 4 (2ª rodada): o que o Concluir guardou no aparelho (acompanhante, "desmarcou o orçamento") só sai quando o
  // SERVIDOR confirma a conclusão — recusada, o técnico reabre o Concluir com as escolhas dele (nada é remarcado)
  const concluidaNoServidor = r.execucao.atividade.status === "CONCLUIDA";
  useEffect(() => {
    if (!concluidaNoServidor) return;
    guardarRascunhoAcompanhante(atividadeId, null);
    guardarDesmarcouOrcamento(atividadeId, false);
  }, [concluidaNoServidor, atividadeId]);
  async function fecharCamera() {
    setCameraAberta(false);
    const s = await guardaRapida?.sessao(atividadeId);
    if (s && (s.fotos.length || s.salvos.length)) setConferindo(true);
  }
  // D14: começados × completos (o começado não é "atendido" enquanto falta algo)
  const andamentoEq = contarAndamento(x.equipamentos);
  // Atividade esquecida em andamento (no aparelho, sem sinal também)
  const inicio = inicioLocal(c.iniciadaEm, fila, atividadeId);
  const desde = inicioDoAviso(c, fila, atividadeId);
  const andamento = situacaoAndamento({ status: x.atividade.status, inicio: desde, agora, limiteHoras: r.andamento?.limiteHoras ?? config.alertaAndamentoHoras, jornada: r.andamento?.jornada });

  // UM botão principal e UMA faixa, conforme o momento
  // O app fechou com um equipamento na tela: o botão volta a ele enquanto ainda houver o que fazer nele
  const [interrompido] = useState(() => equipamentoInterrompido(atividadeId));
  const continuar = !so && !!interrompido && x.equipamentos.some((q) => q.equipamento.id === interrompido && aFazer(q));
  const proximo = so ? null : continuar ? interrompido : proximoEquipamento(x, null);
  const acao = acaoPrincipalDaOs({
    previa, aCaminho: !!avisoDoDia(x.avisos, "A_CAMINHO", agora), avisarCliente: config.avisarCliente, aguardandoPedido: !!c.aguardandoPedido,
    encerrada: x.bloqueada || passou, naoConcluida: !!x.naoConcluida, pausada: !!x.pausa, aConferir, proximoEquipamento: proximo, podeConcluir: x.conclusao.ok,
    aba: previa ? undefined : aba,
    // N4 (decisão do Edione): OS de dia futuro, sem "Cheguei" nem "A caminho" — a data no lugar do botão
    diaFuturo: chegada.futuro ? c.dia : null,
    somenteConsulta: !usuario.podeGravar, formularioParaIniciar: paraIniciar[0]?.formularioId,
    inicioBloqueado: chegada.inicioBloqueado,
  });
  const adicionalAberto = adicional && adicional !== "novo" ? adicionalAtual(x.adicionais, adicional) : null;
  // B7 (auditoria 05/12): o que o servidor não aceitou desta OS e SEGURA as próximas (o chat, o QR e a despesa recusados
  // não seguram: têm a saída deles no Chat, na Sincronização e em Despesas)
  // Item 15 (A26): o vínculo recusado porque o equipamento já conta em outra atividade tem o cartão próprio, com a saída
  // (RecusasDeVinculo: "Atender de novo (refazer)" ou "Deixar de fora")
  const recusadasOs = fila.filter((o) => o.atividadeId === atividadeId && travaAtividade(o) && !conflitosDaFila(o));
  const recusada = recusadasOs.length
    ? { n: recusadasOs.length, motivo: recusadasOs[0].erro ?? null, conclusao: recusadasOs.length === 1 && recusadasOs[0].tipo === "concluir" }
    : undefined;
  // A26 × B7: concluída por OUTRA pessoa (não por este aparelho), o que estava aqui volta recusado POR CAUSA disso — a
  // faixa só leitura diz quem concluiu e leva à Sincronização; a do B7 fica para a recusa com a OS ainda aberta
  const origem = origemDaConclusao(fila, atividadeId);
  const concluidaPorOutro = x.bloqueada && x.atividade.status === "CONCLUIDA" && !origem.concluiuAqui;
  // G12 (teste de campo de 19/12): a concluída diz no topo que está concluída, a hora e o resumo (com o "Reabrir");
  // a faixa "só leitura" da concluída sai (o bloco já diz). Fica a da concluída por outra pessoa com gravação recusada
  const concluida = !previa && x.atividade.status === "CONCLUIDA";
  const faixaCalculada = faixaDaOs({ passou, previa, aguardandoPedido: !!c.aguardandoPedido, naoConcluida: !!x.naoConcluida, pausada: !!x.pausa, esquecida: !!andamento.alerta, encerrada: x.bloqueada, aEnviar, recusadas: concluidaPorOutro ? 0 : recusadasOs.length, diaFuturo: chegada.futuro });
  const faixa = concluida && faixaCalculada === "somente-leitura" && !(concluidaPorOutro && origem.recusadas) ? null : faixaCalculada;
  // P-07 (g2-37): o Concluir (botão principal ou menu ⋯) abre UMA folha, "Antes de concluir", com tudo o que falta
  // (equipamentos, fotos e materiais) e um atalho em cada item; sem nada faltando, o Concluir de sempre (ModalConcluir)
  function abrirConcluir() {
    // Foto sem equipamento não fica para trás: concluir espera a conferência
    if (aConferir > 0) { toast(MSG_IDENTIFICAR_FOTOS, "info"); setConferindo(true); return; }
    // 23/12: a cópia nova chega com a folha aberta; o que o colega já fez some da lista do que falta
    void motor?.baixarRetrato(atividadeId);
    setConcluir(true);
  }
  function aoAcao(tipo: AcaoOs["tipo"] | "a-caminho") {
    if (tipo === "a-caminho") void chegada.aCaminho();
    else if (tipo === "cheguei") void chegada.chegar();
    else if (tipo === "retomar") void retomar();
    else if (tipo === "formulario") irPara({ ver: "os", a: atividadeId, f: paraIniciar[0]?.formularioId });
    else if (tipo === "conferir") setConferindo(true);
    else if (tipo === "proximo" && proximo) irPara({ ver: "os", a: atividadeId, e: proximo });
    else if (tipo === "concluir") abrirConcluir();
  }
  // "Mais opções": concluir (quando o principal é outro), pausar e a despesa desta OS
  const concluirNoMenu = !so && !x.pausa && !x.naoConcluida && acao.tipo !== "concluir" ? abrirConcluir : null;
  // Item 23: "Precisa de orçamento" (ou o aviso do tipo de OS) com a OS aberta, depois de chegar
  const orcamentoNoMenu = !so;
  // g2-28: com a despesa como único item (agendada, concluída, cancelada), sem o "⋯": ela vira um link no fim da tela
  const pausarNoMenu = !so && podePausar(x);
  const soDespesa = !concluirNoMenu && !pausarNoMenu && !orcamentoNoMenu;
  const temMenu = !soDespesa;
  // Item 17: o QR da etiqueta (o aparelho tem o da unidade) — na linha do cartão, no Próximo, no Concluir e na pesquisa
  const qrDe = (id: string) => r.equipamentosUnidade.find((u) => u.id === id)?.qr?.codigo ?? null;
  const destinoProximo = destinoDoProximo(x, proximo, qrDe);
  // Item 15 (A26): onde cada equipamento da OS já conta fora desta atividade (o retrato; sem sinal também)
  const feitos = useMemo(() => feitosPorEquipamento(r.continuidade), [r.continuidade]);

  // A busca (OS grandes) filtra a lista; a prévia não tem busca
  // T1 (10): os pendentes em cima, os concluídos descem para o fim
  const visiveis = ordemDaLista(previa || !busca.trim() ? x.equipamentos : x.equipamentos.filter((e) => equipamentoBateBusca(e.equipamento, busca, qrDe(e.equipamento.id))));
  // g2-05: um contador só (o da aba; antes de chegar, o do título da lista) — a barra de progresso vazia saiu. g2-02: o
  // "N de M" conta o completo no checklist; o atendido com item faltando ganha a linha que explica o número (e o chip
  // dele diz o que falta)
  // P-18: o atendido e completo conta mesmo sem as fotos mínimas; a falta da foto fica embaixo do contador (texto escuro,
  // sem cor de alerta: é aviso, não falha) e o chip do cartão continua dizendo qual foto falta
  const semFotosNoContador = salasContadasSemFotos(x.equipamentos);
  const progresso = (andamentoEq.comPendencia > 0 || semFotosNoContador.length > 0) && (
    <>
      {andamentoEq.comPendencia > 0 && (
        <p className="text-sm font-semibold text-ink" aria-label={resumoEquipamentos(x.equipamentos.length, andamentoEq.comecados, andamentoEq.completos)}
          data-com-pendencia={andamentoEq.comPendencia}>
          {textoComPendencia(andamentoEq.comPendencia)}
        </p>
      )}
      {semFotosNoContador.length > 0 && (
        <p className="text-sm font-semibold text-ink" data-sem-fotos-contador={semFotosNoContador.length}>{textoSemFotos(semFotosNoContador)}</p>
      )}
    </>
  );
  const listaEquipamentos = (
    <>
        {!x.equipamentos.length && <div className={CARTAO}><PrimeiraVez compacto frase="Nenhum equipamento nesta OS." data-sem-equipamentos /></div>}
        {busca.trim() && !visiveis.length && <div className={CARTAO}><SemResultado compacto busca={busca.trim()} rotulo="Limpar pesquisa" onLimpar={() => setBusca("")} data-busca-vazia /></div>}
        {/* Item 17: um cartão por equipamento, agrupados por bloco com o cabeçalho preso e o progresso do bloco ("BLOCO
            ADM · 2 de 6", a mesma conta do contador da aba); a sala como título, a linha curta embaixo ("Split 9.000 ·
            Consul · QR-1522") e o chip do estado à direita (components/tecnico/cartao-equipamento, um jeito só) */}
        {visiveis.length > 0 && (
          <ListaPorBloco itens={visiveis} feitos={(itens) => contarAndamento(itens).completos} comLocal={temVariosLocais(x.equipamentos)}
            atual={proximo} aberta={!previa && !!busca.trim()}>
            {(e) => {
              const s = situacao(e);
              // COM-2B: a comissão dele no equipamento feito e completo (aguardando envio até o servidor confirmar)
              const com = comissoes.get(e.equipamento.id);
              const garantia = !!e.equipamento.garantiaAte;
              // A ficha que o escritório abriu só com o tipo: a visita completa a marca e o modelo
              const faltaCadastro = textoFaltaDaEtiqueta(e.equipamento, e.equipamento.etiquetaIlegivel || !!r?.fichas?.[e.equipamento.id]?.etiquetaIlegivel);
              // Item 15 (A26): já feito (ou em aberto) em outra atividade da OS — o selo discreto
              const feito = feitos.get(e.equipamento.id);
              // Direção A: o próximo equipamento (o mesmo do botão do rodapé) fica destacado na lista
              const ehProximo = !!proximo && proximo === e.equipamento.id;
              const corpo = (
                <MioloEquipamento equipamento={e.equipamento} qr={qrDe(e.equipamento.id)} estado={estadoDoEquipamento(e)} falta={faltaNoAtendido(e)} marcador
                  destaque={ehProximo ? "Próximo" : null} extra={(garantia || e.equipamento.ativo === false || com || feito || e.comColega || faltaCadastro) && (
                      <span className="flex flex-wrap items-baseline gap-x-3 text-sm">
                        {faltaCadastro && <span className="basis-full text-atencao-texto" data-falta-cadastro>{faltaCadastro}</span>}
                        <AvisoInativo ativo={e.equipamento.ativo} curto className="basis-full" />
                        {feito && <SeloFeito f={feito} />}
                        {/* 23/12, em dupla: quem já mexeu nele, para os dois não irem à mesma sala */}
                        {e.comColega && <span className="text-ink-muted" data-com-colega>Com {e.comColega}</span>}
                        <SeloGarantia fim={e.equipamento.garantiaAte} avisoDias={e.equipamento.garantiaAvisoDias} texto />
                        {com && (
                          <span key={com.situacao} data-comissao-equip={e.equipamento.id} data-situacao-comissao={com.situacao} className="anim-comissao inline-flex gap-x-1.5">
                            <span className="font-semibold text-ink tabular-nums">{formatarMoeda(com.valor)}</span>{" "}
                            <span className="text-ink-muted">{ROTULO_SITUACAO_APP[com.situacao]}</span>
                          </span>
                        )}
                      </span>
                    )} />
              );
              // Antes de chegar: a lista só se lê (o equipamento abre depois do "Cheguei"). g2-16: o toque responde
              const conteudo = previa ? (
                <button type="button" onClick={() => { if (acao.tipo === "cheguei") toast(MSG_TOQUE_ANTES_DE_CHEGAR, "info"); }} className={cn(CAIXA_CARTAO, "min-h-[56px] touch-target")}
                  data-equip-previa={e.equipamento.id} data-tom={s.tom}>{corpo}</button>
              ) : (
                <button type="button" onClick={() => (paraIniciar.length ? toast(MSG_FORMULARIO_PARA_INICIAR, "info") : irPara({ ver: "os", a: atividadeId, e: e.equipamento.id }))} data-equip-linha={e.equipamento.id} data-situacao={s.chave} data-tom={s.tom}
                  data-proximo-na-lista={ehProximo || undefined}
                  className={cn(CAIXA_CARTAO, "min-h-[56px] active:bg-surface-alt touch-target", ehProximo && "border-primary-600 ring-1 ring-primary-600")}>
                  {corpo}
                </button>
              );
              // T5: o arrasto só revela o botão; o vinculado em campo sai da OS, o previsto fica como não atendido
              const acaoArraste = previa || so ? null
                : desvincular.regra(e).pode ? { rotulo: "Remover", perigo: true, onClick: () => void desvincular.pedir(e) }
                  : { rotulo: "Não atendido", onClick: () => setNaoAtendidoDe(e) };
              return previa ? conteudo : (
                <LinhaArrastavel id={e.equipamento.id} acao={acaoArraste} aberta={arrastada === e.equipamento.id} cartao
                  onAbrir={() => setArrastada(e.equipamento.id)} onFechar={fecharArrastada}>
                  {conteudo}
                </LinhaArrastavel>
              );
            }}
          </ListaPorBloco>
        )}
    </>
  );

  return (
    <div className="space-y-4" style={FIM_SOBRE_O_RODAPE} data-vista={previa ? "os-antes-de-chegar" : "os"}>
      {/* A18: a câmera rápida e o "Mais opções" na barra fina, ao lado do chat (o rodapé é só o botão principal) */}
      <TopoOs r={r} x={x} agora={agora} registrar={registrar} previa={previa}
        acoes={<AcoesDaBarraOs
          menu={temMenu ? (fechar) => <MenuOs r={r} x={x} registrar={registrar} fechar={fechar} concluir={concluirNoMenu} orcamento={orcamentoNoMenu} pausar={pausarNoMenu} /> : null}
          camera={so ? undefined : naAbaFotos ? gerais.tirar : () => { void pedirMovimento(); setCameraAberta(true); }}
          cameraGerais={naAbaFotos && !so ? { desligada: gerais.lendo || !gerais.vagas, aviso: gerais.vagas ? null : gerais.aviso } : undefined} />} />
      {concluida && <AtividadeConcluida x={x} agora={agora} aEnviar={aEnviar} trazer={concluiuAgora} />}
      <FaixaDaOs faixa={faixa} x={x} registrar={registrar} andamento={andamento} aEnviar={aEnviar} origem={origem} recusada={recusada} />
      {/* Item 15 (A26): o vínculo recusado (o equipamento já conta em outra atividade da OS), com a saída */}
      {!previa && <RecusasDeVinculo r={r} x={x} fila={fila} />}
      {/* Item 15 (A26): quem atendeu antes nesta OS, o recado e a conversa com a equipe (antes de chegar também) */}
      <BlocoAtendimentoAnterior r={r} x={x} />
      {/* A9: quem está junto (uma vez, com a equipe já marcada), depois do "Cheguei" */}
      {!previa && <PerguntaPresentes r={r} x={x} fila={fila} registrar={registrar} />}
      {/* A17: equipamento tirado da OS pelo escritório com gravações deste aparelho por subir: avisa e descarta de uma vez */}
      {!previa && <EquipamentosForaDaOs r={r} x={x} fila={fila} />}
      {/* A24: encerrada (por outra pessoa ou pelo escritório) com fotos da câmera rápida ainda sem equipamento: a
          conferência continua aberta, só para descartar — antes, o botão e a câmera sumiam e as fotos ficavam presas */}
      {x.bloqueada && !previa && aConferir > 0 && (
        // g2-70: uma linha curta com "Ver" ao lado (antes, a frase longa e o botão na largura toda)
        <div className="rounded-card border border-surface-border bg-surface-alt px-4 py-2 flex items-center justify-between gap-3 text-ink" data-conferir-encerrada>
          <p className="text-sm" data-texto-conferir-encerrada>{textoFotosSemEquipamento(aConferir)}</p>
          <button type="button" onClick={() => setConferindo(true)} data-conferir-so-descartar aria-label={rotuloConferir(aConferir)}
            className="shrink-0 px-3 text-sm font-semibold text-primary-700 touch-target">Ver</button>
        </div>
      )}

      {/* Concluiu a atividade que fecha a OS: é a hora do aceite do cliente (assina aqui ou recebe o link) */}
      <AceiteNaOs r={r} x={x} aEnviar={aEnviar} registrar={registrar} fila={fila} />
      {/* Concluída: o relatório da visita ao cliente, pelo WhatsApp (espera a conclusão subir) */}
      <EnviarRelatorio r={r} x={x} aEnviar={aEnviar} />
      {/* Concluída: a próxima OS do dia, a um toque (a lista do Meu dia guardada no aparelho) */}
      {!previa && x.atividade.status === "CONCLUIDA" && <ProximaParada atividadeId={atividadeId} />}

      {/* O formulário do tipo de OS, uma vez por atividade. Antes de chegar, só para ver que ele existe */}
      <FormulariosDaOs x={x} onAbrir={(f) => { if (!previa) irPara({ ver: "os", a: atividadeId, f }); else if (acao.tipo === "cheguei") toast(MSG_TOQUE_ANTES_DE_CHEGAR, "info"); }} />

      {/* Antes de chegar: o que levar desta OS, aberto (é a hora de conferir o veículo) */}
      {previa && <OQueLevarDaOs c={c} className="rounded-card bg-white border border-surface-border px-4 py-3" />}

      {previa ? (
        // Antes de chegar: só a lista, para ler (as abas e o que se grava abrem com o "Cheguei")
        <section className="space-y-2">
          {/* g2-24: o mesmo cabeçalho das abas; antes de chegar não há aba, então o número fica aqui (um só) */}
          {/* Direção A: o progresso "N de M" fica na barra do cartão do topo; aqui, só quantos são */}
          <CabecalhoSecao titulo="Equipamentos"
            contagem={x.equipamentos.length > 0 && <span data-atendidos>{x.equipamentos.length}</span>} />
          {progresso}
          {listaEquipamentos}
        </section>
      ) : (
        <>
          {/* Vistoria: as medidas e a observação que o orçamento já recebe prontas */}
          <MedidasDaVistoria x={x} so={so} registrar={registrar} />
          <AbasOs ativa={aba} onTrocar={setAba} abas={abas} contadores={contadoresDaOs({
            completos: andamentoEq.completos, equipamentos: x.equipamentos.length, materiais: x.materiais?.length ?? 0,
            fotos: x.fotosServico?.length ?? 0, extras: x.adicionais.length,
          })} />

          <PainelOs id="equipamentos" ativa={aba}>
            {progresso}
            {x.equipamentos.length >= MIN_BUSCA_EQUIPAMENTOS && <BuscaEquipamentos valor={busca} onMudar={setBusca} />}
            {listaEquipamentos}
            {/* Frivo IA: "Contar o que foi feito" no fim da OS (a fala diz de qual equipamento; some sem o módulo ou a permissão) */}
            {!so && <ContarOQueFoiFeito x={x} r={r} equipamentoId={null} registrar={registrar} />}
            {/* app-06: um botão só "+ Adicionar equipamento"; as opções (escanear, escolher do local, cadastrar novo) na folha.
                "Escanear" é do módulo QR Codes; "Escolher", do Equipamentos; "Cadastrar", da permissão de cadastro em campo */}
            {!so && (temQr || temEquipamentos || podeCadastrar) && (
              <div data-incluir-equipamento>
                <button type="button" onClick={() => setAdicionar(true)} data-adicionar-equipamento className={BOTAO_ADICIONAR}>
                  <Plus className="w-5 h-5" aria-hidden /> {ROTULO_ADICIONAR_EQUIPAMENTO}
                </button>
              </div>
            )}
          </PainelOs>

          {abas.some((a) => a.id === "materiais") && (
            <PainelOs id="materiais" ativa={aba}>
              {/* "Usei o previsto": os materiais da OS que ainda não foram lançados, num toque */}
              {!so && <UseiOPrevisto x={x} previstos={c.materiais} registrar={registrar} />}
              <MateriaisUsados r={r} x={x} registrar={registrar} nomeEquipamento={(id) => x.equipamentos.find((e) => e.equipamento.id === id)?.equipamento.titulo ?? null} />
            </PainelOs>
          )}

          <PainelOs id="fotos" ativa={aba}>
            <FotosServico r={r} x={x} so={so} gerais={gerais} registrar={registrar} />
          </PainelOs>

          <PainelOs id="extras" ativa={aba}>
            <section className="space-y-2" data-adicionais>
              {/* g2-24: o mesmo cabeçalho das outras abas */}
              <CabecalhoSecao titulo="Serviço extra" />
              {/* Uma linha por serviço extra (sem a caixa colorida, sem rótulo em maiúsculas nem pílula) */}
              {x.adicionais.length > 0 && (
                <ul className={cn(CARTAO, "overflow-hidden divide-y divide-surface-border")}>
                  {x.adicionais.map((a, i) => {
                    const eq = a.equipamentoId ? (x.equipamentos.find((e) => e.equipamento.id === a.equipamentoId)?.equipamento ?? r.equipamentosUnidade.find((u) => u.id === a.equipamentoId)) : null;
                    return (
                      <li key={a.clientId ?? a.id ?? i}>
                        <button type="button" disabled={so} onClick={() => setAdicional(a)} data-adicional data-avaliado={adicionalAvaliado(a) || undefined}
                          className="w-full text-left px-4 py-2.5 min-h-[56px] leading-snug active:bg-surface-alt disabled:opacity-90 touch-target">
                          <span className="block text-base font-semibold text-ink">{a.descricao}</span>
                          <span className="flex flex-wrap gap-x-3 text-sm text-ink-muted">
                            {/* C5 (auditoria 05/12): um nome só no app — "Serviço extra" (o título da seção); sem o rótulo "Adicional" */}
                            {/* g2-26: o estado curto; g2-19: "celular" (o "aparelho" se confundia com o de ar) */}
                            <span data-estado-adicional>{textoEstadoAdicional(a)}</span>
                            <span>{eq?.titulo ?? "Sem equipamento"}</span>
                            {a.fotos.length > 0 && <span>{`${a.fotos.length} foto${a.fotos.length > 1 ? "s" : ""}`}</span>}
                            {/* N10: o de outro (e eu não sou o líder) só se consulta: diz quem lançou */}
                            {!podeMexerNaTela(a) && textoLancadoPor(a.criadoPor) && <span data-lancado-por>{textoLancadoPor(a.criadoPor)}</span>}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              {!so && (
                <button type="button" onClick={() => setAdicional("novo")} data-novo-adicional className="w-full rounded-card border border-surface-border bg-white text-primary-700 min-h-[52px] py-3 text-base font-semibold inline-flex items-center justify-center gap-2 touch-target">
                  <Plus className="w-5 h-5" aria-hidden /> Adicionar serviço extra
                </button>
              )}
            </section>
          </PainelOs>
        </>
      )}

      {soDespesa && (
        <div className="flex justify-center" data-despesa-rodape>
          <BotaoLancarDespesa atividadeId={atividadeId} osNumero={x.os.numero} className="w-auto border-0 bg-transparent px-3 text-primary-700" />
        </div>
      )}

      {/* O botão principal, na largura toda. A câmera rápida (à mão em qualquer ponto da OS: fotos com a etiqueta QR vão
          para o equipamento certo) e o "Mais opções" ficam na barra fina do topo (A18) */}
      <RodapeOs acao={acao} tocando={!!chegada.tocando || retomando} chegando={chegada.tocando === "CHEGOU"} proximo={destinoProximo} continuar={continuar} onAcao={aoAcao} />
      {!so && gerais.telas}

      {incluir && !so && <IncluirPeloQr r={r} x={x} equipamentoId={incluir} registrar={registrar} feito={feitos.get(incluir) ?? null} />}
      {etiqueta && <EtiquetaDoMeuDia key={etiqueta} r={r} x={x} valor={etiqueta} registrar={registrar} />}
      {cameraAberta && (
        <CameraRapida atividadeId={atividadeId} marca={{ osNumero: x.os.numero, endereco: c.endereco }} onPronto={fecharCamera}
          resolverQr={(qr) => equipamentoDoQr(r, qr, x)?.id ?? null}
          nomeDoEquipamento={(id) => x.equipamentos.find((e) => e.equipamento.id === id)?.equipamento.titulo ?? r.equipamentosUnidade.find((u) => u.id === id)?.titulo ?? "Equipamento"} />
      )}
      {conferindo && <ConferenciaRapida r={r} x={x} registrar={registrar} onFechar={() => setConferindo(false)} onMaisFotos={() => { void pedirMovimento(); setConferindo(false); setCameraAberta(true); }} />}
      {adicionar && <FolhaAdicionar r={r} x={x} temQr={temQr} temEquipamentos={temEquipamentos} podeCadastrar={podeCadastrar} onFechar={() => setAdicionar(false)}
        onEscanear={() => { setAdicionar(false); setScan(true); }} onEscolher={() => { setAdicionar(false); setLista(true); }}
        onCadastrar={() => { setAdicionar(false); setCadastro(true); }} />}
      {scan && <LeitorEtiqueta r={r} x={x} endereco={c.endereco} registrar={registrar} podeCadastrar={podeCadastrar && !!r.cadastro?.unidadeId}
        onFechar={() => setScan(false)} onCadastrar={(o) => setCadastro(o)} />}
      {lista && <ListaUnidade r={r} x={x} feitos={feitos} onFechar={() => setLista(false)}
        onVincular={async (ids, refazer) => { setLista(false); await registrar([{ tipo: "vincular", atividadeId, equipamentoIds: ids, ...(refazer.length ? { refazer } : {}) }]); }}
        onCadastrar={podeCadastrar ? () => { setLista(false); setCadastro(true); } : undefined} />}
      {/* T1 (19): o cadastro de equipamento aberto pela OS é tela cheia com a barra fina (não mais o modal) */}
      {/* app-06: depois de salvar, "Cadastrar outro igual" abre um cadastro novo (key) com tipo, marca, modelo, capacidade e setor */}
      {cadastro && <ModalCadastroEquipamento key={cadastro.n ?? 0} r={r} x={x} endereco={c.endereco} onFechar={() => setCadastro(false)} registrar={registrar}
        qrInicial={cadastro.qr} inicial={cadastro.inicial} igual={cadastro.igual} moldura={TelaInterna}
        aoCadastrarOutroIgual={(igual) => setCadastro({ igual, n: (cadastro.n ?? 0) + 1 })} />}
      {/* T5: a pergunta do desvincular (mover, apagar ou voltar), o "Desfazer" e o não atendido pelo arrasto */}
      {desvincular.modal}
      {!previa && <FaixaDesfazer />}
      {naoAtendidoDe && (
        <ModalNaoAtendido motivoAtual={naoAtendidoDe.observacao ?? ""} onFechar={() => setNaoAtendidoDe(null)}
          onMarcar={async (motivo) => {
            await registrar([{ tipo: "equipamento", atividadeId, equipamentoId: naoAtendidoDe.equipamento.id, dados: { feito: false, observacao: motivo } }]);
            setNaoAtendidoDe(null);
          }} />
      )}
      {/* B8 (auditoria 05/12): o modal mostra o extra como está AGORA (a foto apagada sai na hora; o extra tirado fecha) */}
      {adicional && (adicional === "novo" || adicionalAberto) && (
        <ModalAdicional x={x} r={r} a={adicional === "novo" ? null : adicionalAberto} onFechar={() => setAdicional(null)} registrar={registrar} />
      )}
      {concluir && <ModalConcluir x={x} tempo={{ inicio, desde, pausas: pausasDaVisita(atividadeId, c, fila), ultima: ultimaGravacaoLocal(r, fila), limite: r.andamento?.limiteHoras ?? config.alertaAndamentoHoras }}
        obra={r.cartao.obra ?? null} modulos={r.modulos}
        // Item 4 (Reabrir OS): o previsto da OS, os textos e os equipamentos da unidade (a segunda confirmação)
        // App de campo, item 1: os equipamentos do local (só com a OS num local: sem ele, a lista é a do cliente inteiro)
        conferencia={{ previsto: r.cartao.equipamentosPrevistos ?? null, textos: [r.cartao.descricao, r.cartao.orientacao, r.cartao.titulo], naUnidade: r.equipamentosUnidade?.length || null,
          idsDoLocal: x.os.unidadeId ? (r.equipamentosUnidade ?? []).map((u) => u.id) : null }}
        // A17: o passo Materiais — a lista do previsto vira o lançamento de material de sempre (um por produto e
        // equipamento; baixa no servidor conforme a empresa) ou "Não usei material", pela fila
        materialPadrao={r.materialPadrao} registrar={registrar} qrDe={qrDe}
        // Dia inteiro simulado (22/12): o material planejado da OS ("O que levar") já vem na lista; a OS dividida em
        // visitas fica de fora (o planejado é da OS inteira)
        planejado={r.cartao.visita ? null : r.cartao.materiais ?? []}
        // G1: a IA lê o que está no servidor: só com sinal e com tudo desta atividade já enviado
        // Fase 4: com o módulo Frivo IA desligado, não pede (retrato antigo sem o campo: pede, e o servidor confere)
        pedirResumoIA={r.modulos?.frivoIa !== false && aEnviar === 0 && typeof navigator !== "undefined" && navigator.onLine ? () => pedirResumoConclusaoIA(atividadeId) : undefined}
        onFechar={() => setConcluir(false)}
        onAdicionarEquipamento={!so && (temQr || temEquipamentos || podeCadastrar) ? () => { setConcluir(false); setAdicionar(true); } : undefined}
        onConcluir={async (resumo, terminoEm, quantidadeObra, semEquipamentoMotivo, orcamento, acompanhante) => {
        // Item 23: a marcação do orçamento sobe ANTES da conclusão (depois dela, o servidor recusa)
        await registrar([
          ...(orcamento ? [{ tipo: "precisaOrcamento" as const, atividadeId, dados: orcamento }] : []),
          { tipo: "concluir", atividadeId, dados: {
            ...(resumo ? { resumo } : {}), ...(terminoEm ? { terminoEm } : {}), ...(quantidadeObra != null ? { quantidadeObra } : {}),
            ...(semEquipamentoMotivo ? { semEquipamentoMotivo } : {}),
            // Item 4 (2ª rodada): "Acompanhado por", só o que o técnico confirmou ou digitou
            ...(acompanhante ? { acompanhante } : {}),
          } },
        ]);
        setConcluir(false); setConcluiuAgora(true);
      }} />}
    </div>
  );
}

/** A17: "Este equipamento saiu da OS" — o que o técnico gravou nele não vai entrar; descartar é decisão dele */
function EquipamentosForaDaOs({ r, x, fila }: { r: RetratoAtividade; x: ExecucaoTela; fila: OperacaoFila[] }) {
  const { motor } = useTecnico();
  const fora = equipamentosForaDaOs(r, x, fila);
  if (!fora.length) return null;
  async function descartar(f: (typeof fora)[number]) {
    const nome = f.titulo ?? "este equipamento";
    const ok = await confirmar({ titulo: "Descartar o que não subiu?", mensagem: `${f.gravacoes === 1 ? "A gravação" : `As ${f.gravacoes} gravações`} de ${nome} feita${f.gravacoes === 1 ? "" : "s"} neste celular sai${f.gravacoes === 1 ? "" : "em"} da fila.`, perigo: true, confirmarTexto: "Descartar" });
    if (!ok) return;
    await motor?.descartarDoEquipamento(x.atividade.id, f.equipamentoId);
    toast("Descartado.");
  }
  return (
    <>
      {fora.map((f) => (
        <div key={f.equipamentoId} className="rounded-card border border-atrasado/20 bg-atrasado-claro px-4 py-3 space-y-2 text-atrasado-texto" role="status" data-equipamento-fora-da-os={f.equipamentoId}>
          <p className="text-base font-semibold">{f.titulo ? `${semTravessao(f.titulo)} saiu da OS` : "Um equipamento saiu da OS"}</p>
          <p className="text-sm">O escritório tirou este equipamento. {f.gravacoes === 1 ? "1 gravação dele neste celular não vai entrar" : `${f.gravacoes} gravações dele neste celular não vão entrar`}.</p>
          <button type="button" onClick={() => descartar(f)} data-descartar-equipamento-fora
            className="w-full rounded-card border border-atrasado/30 bg-white min-h-[48px] py-2 text-base font-semibold text-atrasado-texto touch-target">Descartar o que não subiu dele</button>
        </div>
      ))}
    </>
  );
}

/**
 * QR lido no Meu dia de um equipamento da unidade que NÃO está nesta atividade: o app pergunta antes de
 * incluir (nada entra sozinho). Incluir fica no histórico da OS e abre o equipamento; "Agora não" volta à OS.
 */
function IncluirPeloQr({ r, x, equipamentoId, registrar, feito }: {
  r: RetratoAtividade; x: ExecucaoTela; equipamentoId: string; registrar: (ops: NovaOperacao[]) => Promise<void>;
  /** Item 15 (A26): já feito (ou em aberto) em outra atividade da OS — incluir é "Atender de novo (refazer)" */ feito?: FeitoRetrato | null;
}) {
  const atividadeId = x.atividade.id;
  const ja = x.equipamentos.some((e) => e.equipamento.id === equipamentoId);
  const u = r.equipamentosUnidade.find((q) => q.id === equipamentoId);
  const [gravando, setGravando] = useState(false);
  // Já está na atividade (ex.: incluído agora há pouco): vai direto para ele
  useEffect(() => { if (ja) irPara({ ver: "os", a: atividadeId, e: equipamentoId }, true); }, [ja, atividadeId, equipamentoId]);
  if (ja || !u) return null;
  const fechar = () => irPara({ ver: "os", a: atividadeId }, true);
  async function incluirAgora() {
    setGravando(true);
    try {
      await registrar([{ tipo: "vincular", atividadeId, equipamentoIds: [equipamentoId], origem: "qr", ...(feito && { refazer: [equipamentoId] }) }]);
      irPara({ ver: "os", a: atividadeId, e: equipamentoId }, true);
    } finally { setGravando(false); }
  }
  return (
    <Modal aberto titulo="Incluir nesta atividade?" onFechar={fechar}>
      <div className="space-y-4" data-incluir-qr={equipamentoId}>
        <div className="rounded-card border border-surface-border bg-surface-alt p-3">
          <p className="font-semibold text-ink">{u.titulo}</p>
          <p className="text-sm text-ink-muted">{[u.tipo?.nome, u.tag && `TAG ${u.tag}`, u.local].filter(Boolean).join(" · ")}</p>
          {feito && <SeloFeito f={feito} className="block" />}
        </div>
        {/* QA-43: a OS sem título não deixa o ponto sobrando ("OS-1274 · "): vai o tipo, como na barra; sem os dois, só o nº */}
        <p className="text-sm text-ink" data-incluir-os>{[x.os.numero, (x.atividade.titulo || x.atividade.tipoOs?.nome || "").trim()].filter(Boolean).join(" · ")}</p>
        <button type="button" onClick={incluirAgora} disabled={gravando} data-confirmar-incluir data-refazer={feito ? "" : undefined}
          className="w-full rounded-card bg-primary-600 text-white py-4 text-base font-bold disabled:opacity-60 touch-target">{feito ? "Atender de novo (refazer)" : "Incluir e abrir"}</button>
        <button type="button" onClick={fechar} className="w-full rounded-card border border-surface-border bg-white py-3 font-semibold text-ink touch-target">Agora não</button>
      </div>
    </Modal>
  );
}

/** 31/12: a etiqueta de um cadastro inativo do local, lida no Meu dia. Depois da troca, abre o equipamento que ficou com ela */
function EtiquetaDoMeuDia({ r, x, valor, registrar }: { r: RetratoAtividade; x: ExecucaoTela; valor: string; registrar: (ops: NovaOperacao[]) => Promise<void> }) {
  const a = x.atividade.id;
  const [i] = useState(() => etiquetaInativaDoQr(r, x.etiquetasPassadas, valor));
  useEffect(() => { if (!i) irPara({ ver: "os", a }, true); }, [i, a]);
  if (!i) return null;
  return <FolhaEtiquetaInativa r={r} x={x} i={i} valor={valor} registrar={registrar} onFechar={() => irPara({ ver: "os", a }, true)} onAbrir={(e) => irPara({ ver: "os", a, e }, true)}
    onPassada={(p) => irPara(x.equipamentos.some((e) => e.equipamento.id === p.id) ? { ver: "os", a, e: p.id } : { ver: "os", a, inc: p.id }, true)} />;
}

function OpcaoTermino({ ativo, onClick, chave, children }: { ativo: boolean; onClick: () => void; chave: string; children: React.ReactNode }) {
  return (
    <button type="button" role="radio" aria-checked={ativo} onClick={onClick} data-opcao-termino={chave}
      className={cn("w-full min-h-[60px] rounded-card border-2 px-2 py-2 flex flex-col items-center justify-center gap-0.5 text-center leading-tight text-base font-semibold tabular-nums touch-target",
        ativo ? "border-primary-600 bg-primary-50 text-ink" : "border-surface-border bg-white text-ink")}>
      {children}
    </button>
  );
}

/** g2-22: o (i) das fotos gerais, curto */
export const DICA_FOTOS_SERVICO = "Fotos sem equipamento. Antes e depois ficam no equipamento.";
const srcFotoServico = (osId: string, f: FotoServicoTela) => f.local ?? `/api/ordens/${osId}/anexos/${f.id}?inline=1`;

/**
 * Fotos do serviço (fora do checklist): toda foto diz A QUE SE REFERE — um equipamento da OS ou
 * "Geral da OS" — e pode ter legenda. Vão para "Fotos & Anexos do serviço" da OS (organizadas por equipamento).
 * T2 (5 e 20): a foto primeiro (câmera em sequência ou galeria, várias), entrando na hora como "Geral da OS"; a
 * classificação do lote depois, opcional (components/tecnico/fotos-os).
 */
function FotosServico({ r, x, so, gerais, registrar }: { r: RetratoAtividade; x: ExecucaoTela; so: boolean; /** As fotos gerais (P-20: o "Tirar foto" da aba e a câmera da barra abrem a mesma câmera) */ gerais: FotosGerais; registrar: (ops: NovaOperacao[]) => Promise<void> }) {
  const fotos = x.fotosServico ?? [];
  const nomeRef = (id: string | null) => {
    if (!id) return "Geral da OS";
    const e = x.equipamentos.find((q) => q.equipamento.id === id)?.equipamento;
    return e ? rotuloCurtoEquipamento(e) : "Equipamento da OS"; // g2-14: o mesmo rótulo do extra e do material
  };
  async function remover(f: FotoServicoTela) {
    const ok = await confirmar({ titulo: "Excluir foto?", mensagem: `A foto “${f.legenda ?? "sem legenda"}” sai desta OS.`, perigo: true, confirmarTexto: "Excluir" });
    if (!ok) return;
    await registrar([{ tipo: "fotoOsRemover", atividadeId: x.atividade.id, dados: f.clientId ? { clientId: f.clientId } : { id: f.id! } }]);
    toast("Foto removida.");
  }
  // A LEGENDA se corrige enquanto a OS não estiver encerrada (também com a atividade concluída); depois, só o escritório.
  // A23: concluída só neste aparelho, espera o servidor dizer se a OS fechou
  const podeLegenda = podeEditarLegenda(r, x);
  const [editando, setEditando] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  const chaveDe = (f: FotoServicoTela) => f.clientId ?? f.id ?? "";
  async function salvarLegenda(f: FotoServicoTela) {
    const legenda = limparLegenda(texto);
    if (!legenda) { toast(MSG_LEGENDA, "erro"); return; }
    setEditando(null);
    if (legenda === f.legenda) return;
    await registrar([{ tipo: "fotoOsLegenda", atividadeId: x.atividade.id, dados: { ...(f.clientId ? { clientId: f.clientId } : { id: f.id! }), legenda } }]);
    toast("Legenda atualizada.");
  }
  return (
    <section className="space-y-2" data-fotos-servico>
      {/* g2-20/g2-22/g2-24: "Fotos gerais" (o nome das sem equipamento), sem o ícone de enfeite, o (i) curto à direita */}
      <CabecalhoSecao titulo="Fotos gerais" dica={DICA_FOTOS_SERVICO} />

      {fotos.length > 0 && (
        <ul className="space-y-2">
          {fotos.map((f, i) => {
            // N10: apaga e corrige a legenda quem tirou ou o líder da atividade; a de outro mostra quem lançou
            const minha = podeMexerNaTela(f);
            const deOutro = minha ? null : textoLancadoPor(f.criadoPor);
            return (
            <li key={f.clientId ?? f.id ?? i} className="rounded-card border border-surface-border bg-white p-2.5 flex gap-3 items-center" data-foto-servico data-de-outro={!minha || undefined}>
              <Miniatura src={srcFotoServico(x.os.id, f)} alt={f.legenda ?? `foto ${i + 1}`} pendente={f.pendente} onRemover={so || !minha ? undefined : () => remover(f)} jaConfirma />
              {editando === chaveDe(f) ? (
                // T1 (19): a legenda em edição e diferente da gravada: sair da tela pergunta antes
                <span className="min-w-0 flex-1 space-y-2" data-rascunho={texto.trim() !== (f.legenda ?? "").trim() || undefined}>
                  <input value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={LEGENDA_MAX} aria-label="Legenda da foto" data-legenda-editar autoFocus
                    className="w-full rounded-lg border border-surface-border px-3 py-2 text-base" />
                  <span className="flex gap-2">
                    <button type="button" onClick={() => salvarLegenda(f)} className="btn-primary flex-1 touch-target" data-legenda-salvar>Salvar</button>
                    <button type="button" onClick={() => setEditando(null)} className="btn-secondary flex-1 touch-target">Cancelar</button>
                  </span>
                </span>
              ) : (
                <>
                  <span className="min-w-0 flex-1 text-sm">
                    {f.legenda && <span className="block font-semibold text-ink line-clamp-2">{f.legenda}</span>}
                    {/* O nome do equipamento quebra a linha em vez de cortar ("Split Sala 2 · Daikin FTKC0…" a 390 px) */}
                    <span className={cn("block break-words", f.legenda ? "text-ink-muted" : "font-semibold text-ink")} data-referencia-foto>{nomeRef(f.equipamentoId)}</span>
                    {f.origem === ORIGEM_GALERIA && <LinhaDaGaleria tiradaEm={f.tiradaEm} />}
                    {deOutro && <span className="block text-ink-muted truncate" data-lancado-por>{deOutro}</span>}
                  </span>
                  {podeLegenda && minha && (
                    <button type="button" onClick={() => { setTexto(f.legenda ?? ""); setEditando(chaveDe(f)); }} aria-label="Editar legenda" data-legenda-editar-abrir
                      className="shrink-0 p-2 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-alt touch-target">
                      <Pencil className="w-4 h-4" />
                    </button>
                  )}
                </>
              )}
            </li>
            );
          })}
        </ul>
      )}
      {!so && <FotosGeraisOs g={gerais} />}
    </section>
  );
}

type CadastroAberto = AbrirCadastro & { /** app-06: o "Cadastrar outro igual" */ igual?: BaseIgual; n?: number };

/**
 * app-06 (teste de campo 19/12): as três formas de pôr um equipamento na atividade, com nome claro. Local sem nenhum
 * equipamento livre: o "Cadastrar equipamento novo" vem primeiro e em destaque (antes ficava escondido no "Da lista").
 */
function FolhaAdicionar({ r, x, temQr, temEquipamentos, podeCadastrar, onFechar, onEscanear, onEscolher, onCadastrar }: {
  r: RetratoAtividade; x: ExecucaoTela; temQr: boolean; temEquipamentos: boolean; podeCadastrar: boolean;
  onFechar: () => void; onEscanear: () => void; onEscolher: () => void; onCadastrar: () => void;
}) {
  const ja = new Set(x.equipamentos.map((e) => e.equipamento.id));
  const livres = r.equipamentosUnidade.filter((u) => !ja.has(u.id)).length;
  const localVazio = r.equipamentosUnidade.length === 0;
  const destaque = podeCadastrar && livres === 0;
  const opcao = (icone: React.ReactNode, titulo: string, desc: string, forte = false) => (
    <>
      <span className={cn("shrink-0 w-10 h-10 rounded-full inline-flex items-center justify-center", forte ? "bg-white/15" : "bg-primary-50 text-primary-700")}>{icone}</span>
      <span className="min-w-0">
        <span className="block text-base font-semibold">{titulo}</span>
        <span className={cn("block text-sm", forte ? "text-white/90" : "text-ink-muted")}>{desc}</span>
      </span>
    </>
  );
  const cadastrar = podeCadastrar && (r.cadastro?.unidadeId
    ? <button key="cadastrar" type="button" onClick={onCadastrar} data-opcao-adicionar="cadastrar" data-cadastrar-equipamento data-destaque={destaque || undefined}
        className={destaque ? OPCAO_DESTAQUE : OPCAO_ADICIONAR}>
        {opcao(<Plus className="w-5 h-5" aria-hidden />, OPCAO_CADASTRAR_NOVO, localVazio ? DESC_CADASTRAR_LOCAL_VAZIO : DESC_CADASTRAR_NOVO, destaque)}
      </button>
    : <p key="cadastrar" className="text-sm text-ink-muted" data-cadastro-sem-unidade>{MSG_SEM_UNIDADE}</p>);
  return (
    <Modal aberto titulo={ROTULO_ADICIONAR_EQUIPAMENTO} onFechar={onFechar}>
      <div className="space-y-2" data-folha-adicionar>
        {destaque && cadastrar}
        {temQr && (
          <button type="button" onClick={onEscanear} data-opcao-adicionar="escanear" data-ler-qr-os data-ler-etiqueta className={OPCAO_ADICIONAR}>
            {opcao(<ScanLine className="w-5 h-5" aria-hidden />, OPCAO_ESCANEAR, DESC_ESCANEAR)}
          </button>
        )}
        {temEquipamentos && (
          <button type="button" onClick={onEscolher} data-opcao-adicionar="local" data-abrir-lista-unidade data-livres={livres} className={OPCAO_ADICIONAR}>
            {opcao(<ListPlus className="w-5 h-5" aria-hidden />, OPCAO_DO_LOCAL, descDoLocal(livres))}
          </button>
        )}
        {!destaque && cadastrar}
      </div>
    </Modal>
  );
}

function ListaUnidade({ r, x, feitos = new Map(), onFechar, onVincular, onCadastrar }: {
  r: RetratoAtividade; x: ExecucaoTela;
  /** Item 15 (A26): onde cada equipamento já conta fora desta atividade (o selo; vincular pede "Atender de novo") */ feitos?: ReadonlyMap<string, FeitoRetrato>;
  onFechar: () => void; /** `refazer`: os que entram de novo de propósito */ onVincular: (ids: string[], refazer: string[]) => void;
  /** Com a permissão: o equipamento que não está na lista é cadastrado em campo */ onCadastrar?: () => void;
}) {
  const [busca, setBusca] = useState("");
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const ja = new Set(x.equipamentos.map((e) => e.equipamento.id));
  // Item 17: a mesma pesquisa da lista da OS (sala, TAG, QR, bloco, tipo, marca)
  const lista = useMemo(() => r.equipamentosUnidade.filter((u) => !ja.has(u.id) && equipamentoBateBusca(u, busca, u.qr?.codigo)),
    [busca, r.equipamentosUnidade, ja]);
  const itens = useMemo(() => lista.map((u) => ({ equipamento: u })), [lista]);
  const visiveis = lista.map((u) => u.id);
  const todosMarcados = visiveis.length > 0 && visiveis.every((id) => marcados.has(id));
  // Item 15 (A26): o já feito em outra atividade da OS só entra de propósito — a pergunta diz onde e quando
  async function vincular() {
    const ids = [...marcados];
    const refazer = precisamRefazer(ids, feitos);
    if (refazer.length) {
      const nome = (id: string) => semTravessao(r.equipamentosUnidade.find((u) => u.id === id)?.titulo ?? "Equipamento");
      const ok = await confirmar({
        titulo: refazer.length === 1 ? "Atender de novo?" : `Atender de novo ${refazer.length} equipamentos?`,
        mensagem: refazer.map((id) => `${nome(id)}: ${textoSelo(feitos.get(id)!)}`).join("\n"),
        confirmarTexto: "Atender de novo (refazer)",
      });
      if (!ok) return;
    }
    onVincular(ids, refazer);
  }
  return (
    <Modal aberto titulo="Equipamentos do local" onFechar={onFechar}>
      <div className="space-y-3" data-lista-unidade>
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-ink-subtle" />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Sala, TAG, QR ou bloco" aria-label="Pesquisar equipamento"
            className="w-full rounded-card border border-surface-border pl-9 pr-3 py-3 text-base" />
        </div>
        {!lista.length && ((busca.trim()
          ? <SemResultado compacto busca={busca.trim()} rotulo="Limpar pesquisa" onLimpar={() => setBusca("")} />
          : <PrimeiraVez compacto frase="Nenhum outro equipamento ativo neste local." />))}
        {lista.length > 1 && (
          <label className="flex items-center gap-3 py-1 text-sm font-semibold text-ink touch-target" data-selecionar-todos>
            <input type="checkbox" className="w-5 h-5" checked={todosMarcados} onChange={() => setMarcados((m) => alternarTodos(m, visiveis))} />
            Selecionar todos
          </label>
        )}
        {/* Item 17: os mesmos cartões por bloco da lista da OS, com a caixa de marcar na frente */}
        <div className="max-h-[50vh] overflow-y-auto">
          <ListaPorBloco itens={itens} noModal>
            {({ equipamento: u }) => (
              <label className={cn(CAIXA_CARTAO, "items-center gap-3 min-h-[56px] touch-target")} data-item-unidade={u.id}>
                <input type="checkbox" className="w-5 h-5 shrink-0" checked={marcados.has(u.id)} onChange={() => setMarcados((m) => { const n = new Set(m); if (n.has(u.id)) n.delete(u.id); else n.add(u.id); return n; })} />
                <MioloEquipamento equipamento={u} qr={u.qr?.codigo} extra={feitos.has(u.id) && <SeloFeito f={feitos.get(u.id)!} className="block" />} />
              </label>
            )}
          </ListaPorBloco>
        </div>
        <button type="button" disabled={!marcados.size} onClick={() => void vincular()} data-vincular-lista className="w-full rounded-card bg-primary-600 text-white py-3 font-semibold disabled:opacity-40 touch-target">
          Vincular {marcados.size || ""}
        </button>
        {/* Não está na unidade (nem pelo QR, nem na lista): cadastra em campo, já vinculado a esta OS */}
        {onCadastrar && <BotaoCadastrar r={r} onCadastrar={onCadastrar} />}
      </div>
    </Modal>
  );
}

/**
 * "Cadastrar equipamento novo" (permissão de Equipes › App do colaborador) no pé da lista do local, para quem abriu a
 * lista e não achou (a opção principal fica na folha "+ Adicionar equipamento"); OS sem unidade definida (cliente com mais de um endereço) explica em vez de oferecer.
 */
function BotaoCadastrar({ r, onCadastrar }: { r: RetratoAtividade; onCadastrar: () => void }) {
  if (!r.cadastro?.unidadeId) return <p className="text-sm text-ink-muted" data-cadastro-sem-unidade>{MSG_SEM_UNIDADE}</p>;
  return (
    <button type="button" onClick={onCadastrar} data-cadastrar-equipamento data-cadastrar-da-lista
      className="w-full rounded-card border border-surface-border bg-white text-ink min-h-[52px] py-3 text-base font-semibold inline-flex items-center justify-center gap-2 active:bg-surface-alt touch-target">
      <Plus className="w-5 h-5" aria-hidden /> {OPCAO_CADASTRAR_NOVO}
    </button>
  );
}

/** Foto de serviço adicional: a guardada no aparelho ou, já sincronizada, a do servidor (rota própria — não é a das fotos de equipamento). */
export const srcFotoAdicional = (f: { id: string | null; local?: string }) => f.local ?? `/api/servicos-adicionais/fotos/${f.id}`;

/** Serviço extra: entra na MESMA OS e no MESMO relatório (destacado como "Adicional"); o escritório avalia a cobrança. */
export function ModalAdicional({ x, r, a, onFechar: fechar, registrar }: { x: ExecucaoTela; r: RetratoAtividade; a: AdicionalTela | null; onFechar: () => void; registrar: (ops: NovaOperacao[]) => Promise<void> }) {
  const atividadeId = x.atividade.id;
  const [descricao, setDescricao] = useState(a?.descricao ?? "");
  const [equipamentoId, setEquipamentoId] = useState(a?.equipamentoId ?? "");
  const [fotosNovas, setFotosNovas] = useState<string[]>([]);
  // 24/12: o serviço extra começado volta se o sistema fechar o app com a câmera aberta (a correção parte do que já existe)
  const guardado = useRascunhoGuardado({
    chave: a ? null : `extra:${atividadeId}`, campos: { descricao, equipamentoId, fotosNovas }, preenchido: !!descricao.trim() || fotosNovas.length > 0,
    restaurar: (c) => { setDescricao(c.descricao); setEquipamentoId(c.equipamentoId); setFotosNovas(c.fotosNovas); },
  });
  const onFechar = () => { guardado.esquecer(); fechar(); };
  const ref = a?.clientId ? { clientId: a.clientId } : a?.id ? { id: a.id } : null;
  // G13: "Split Hi-Wall" 2× não diz qual é qual — a sala e a TAG diferenciam no select. g2-14: um rótulo só no app
  // ("Split Sala 101 · VR-01"), sem "TAG", sem travessão e sem repetir a sala
  const rotuloEquip = rotuloCurtoEquipamento;
  const opcoes = [
    ...x.equipamentos.map((e) => ({ id: e.equipamento.id, titulo: rotuloEquip(e.equipamento) })),
    ...r.equipamentosUnidade.filter((u) => !x.equipamentos.some((e) => e.equipamento.id === u.id)).map((u) => ({ id: u.id, titulo: rotuloEquip(u) })),
  ];
  async function salvar() {
    const clientId = a?.clientId ?? (a?.id ? undefined : novoClientId());
    const ops: NovaOperacao[] = [{ tipo: "adicional", atividadeId, dados: { ...(clientId ? { clientId } : { id: a!.id! }), descricao: descricao.trim(), equipamentoId: equipamentoId || null } }];
    for (const d of fotosNovas) ops.push({ tipo: "adicionalFoto", atividadeId, dados: { ...(clientId ? { servicoClientId: clientId } : { servicoId: a!.id! }), dataUrl: d, clientId: novoClientId() } });
    await registrar(ops);
    onFechar();
  }
  // O escritório já avaliou a cobrança: o técnico só consulta (não altera nem tira o que tem decisão do escritório).
  // N10: o lançado por outro (e eu não sou o líder da atividade) também só se consulta
  if (a && (adicionalAvaliado(a) || !podeMexerNaTela(a))) {
    const eq = opcoes.find((o) => o.id === a.equipamentoId);
    return (
      <Modal aberto titulo="Serviço extra" onFechar={onFechar}>
        <div className="space-y-4" data-modal-adicional data-somente-leitura>
          {adicionalAvaliado(a) ? (
            <p className="rounded-card bg-surface-alt border border-surface-border px-3 py-2 text-sm text-ink" data-adicional-avaliado>
              {MSG_ADICIONAL_AVALIADO}
            </p>
          ) : (
            <p className="text-sm text-ink-muted" data-lancado-por>{textoLancadoPor(a.criadoPor) ?? "Lançado por outro técnico"}</p>
          )}
          <div className="space-y-1">
            <p className="text-xs font-semibold text-ink-muted">Descrição</p>
            <p className="text-base text-ink whitespace-pre-line">{a.descricao}</p>
          </div>
          {eq && <p className="text-sm text-ink-muted">Equipamento: <span className="text-ink font-semibold">{eq.titulo}</span></p>}
          {a.fotos.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {a.fotos.map((f, i) => <Miniatura key={f.clientId ?? f.id ?? i} src={srcFotoAdicional(f)} alt={`foto ${i + 1}`} pendente={!f.id} />)}
            </div>
          )}
          <button type="button" onClick={onFechar} className="w-full rounded-card border border-surface-border bg-white py-3 font-semibold text-ink touch-target">Fechar</button>
        </div>
      </Modal>
    );
  }
  return (
    <Modal aberto titulo={a ? "Serviço extra" : "Adicionar serviço extra"} onFechar={onFechar}>
      <div className="space-y-4" data-modal-adicional>
        <AvisoRascunho recuperado={guardado.recuperado} aoRecomecar={() => { setDescricao(""); setEquipamentoId(""); setFotosNovas([]); guardado.dispensar(); }} />
        {/* g2-27: o (i) na linha do campo, não sozinho numa linha; o rótulo sem barra */}
        <div className="relative">
          <span className="absolute right-0 top-0 z-[1]"><Dica rotulo="Serviço extra" texto="Entra nesta OS e no relatório, sem criar outra OS. O escritório decide a cobrança." lado="esquerda" /></span>
          <ObservacaoVoz rotulo="Descrição" obrigatoria valor={descricao} onSalvar={setDescricao} aoDigitar={setDescricao} placeholder="Ex.: troca do controle remoto da sala 2" />
        </div>
        <label className="block space-y-1">
          <span className="text-sm font-semibold text-ink">Equipamento (opcional)</span>
          <select value={equipamentoId} onChange={(e) => setEquipamentoId(e.target.value)} className="w-full rounded-card border border-surface-border bg-white px-3 py-3 text-base" aria-label="Equipamento do serviço extra">
            <option value="">Nenhum</option>
            {opcoes.map((o) => <option key={o.id} value={o.id}>{o.titulo}</option>)}
          </select>
        </label>
        <div className="space-y-2">
          <span className="text-sm font-semibold text-ink">Fotos</span>
          <div className="flex flex-wrap gap-2">
            {a?.fotos.map((f, i) => <Miniatura key={f.clientId ?? f.id ?? i} src={srcFotoAdicional(f)} alt={`foto ${i + 1}`} pendente={!f.id}
              onRemover={podeMexerNaTela(f) ? () => registrar([{ tipo: "adicionalFotoRemover", atividadeId, dados: f.clientId ? { clientId: f.clientId } : { id: f.id! } }]) : undefined} />)}
            {fotosNovas.map((d, i) => <Miniatura key={`n${i}`} src={d} alt={`foto nova ${i + 1}`} pendente onRemover={() => setFotosNovas((l) => l.filter((_, j) => j !== i))} />)}
          </div>
          <BotaoFoto onde="servicoExtra" rotulo="Foto do serviço extra" marca={{ osNumero: x.os.numero, endereco: r.cartao.endereco }} onFoto={(d) => setFotosNovas((l) => [...l, d])} />
        </div>
        <button type="button" disabled={descricao.trim().length < 3} onClick={salvar} data-salvar-adicional className="w-full rounded-card bg-acento text-white py-4 text-base font-bold disabled:opacity-40 touch-target">
          {a ? "Salvar" : "Adicionar"}
        </button>
        {a && ref && (
          // A25: tirar apaga o serviço e as fotos dele — confirma antes, como o material e a foto
          <button type="button" data-tirar-adicional onClick={async () => {
            const n = a.fotos.length;
            const ok = await confirmar({ titulo: "Tirar este serviço extra?", mensagem: `“${a.descricao}” sai desta OS${n ? `, com ${n === 1 ? "a foto" : `as ${n} fotos`}` : ""}.`, perigo: true, confirmarTexto: "Tirar" });
            if (!ok) return;
            await registrar([{ tipo: "adicionalRemover", atividadeId, dados: ref }]); onFechar();
          }}
            className="w-full inline-flex items-center justify-center gap-1.5 text-sm font-semibold text-atrasado py-2 touch-target"><Trash2 className="w-4 h-4" /> Tirar este serviço extra</button>
        )}
      </div>
    </Modal>
  );
}

/** Gravações da execução (as que dizem que o técnico estava trabalhando): base do término sugerido */
const TIPOS_DE_TRABALHO = new Set(["resposta", "audio", "tudoOk", "foto", "equipamento", "formulario", "formularioAtividade", "scan", "vincular", "cadastrarEquipamento", "adicional", "adicionalFoto", "fotoOs", "material"]);
/** A última gravação: a do servidor ou a mais recente no aparelho (sem sinal também). */
export function ultimaGravacaoLocal(r: RetratoAtividade, fila: OperacaoFila[]): Date | null {
  return ultimaDe([r.andamento?.ultimaGravacaoEm, ...fila.filter((o) => o.atividadeId === r.execucao.atividade.id && TIPOS_DE_TRABALHO.has(o.tipo)).map((o) => horaDoToque(o))]);
}

type TempoConclusao = { /** De onde conta o tempo suspeito, quando não é o início (OS reaberta: a retomada) */ desde?: string | null; inicio: string | null; /** As pausas já terminadas saem do tempo de serviço */ pausas?: Intervalo[]; ultima: Date | null; limite: number };

/** Projetos (O-2): a quantidade executada digitada pelo técnico ("12", "12,5"). Vazio = não informou; NaN = inválida */
export function lerQuantidadeObra(texto: string): number | null {
  const t = texto.trim().replace(/\s/g, "");
  if (!t) return null;
  if (!/^\d{1,7}([.,]\d{1,2})?$/.test(t)) return Number.NaN;
  return Number(t.replace(",", "."));
}

/** N13: o que o motivo da conclusão sem equipamento vira (dito ao técnico ao lado do campo) */
// g2-69: só a regra (o resto do texto era o funcionamento da fila, que vale para tudo no app)
export const MSG_MOTIVO_NA_FILA = `Mínimo de ${MOTIVO_MINIMO} caracteres.`;
/** g2-68: o toast ao concluir com foto da câmera rápida sem equipamento (sem o tom de pedido) */
export const MSG_IDENTIFICAR_FOTOS = "Fotos sem equipamento: identifique antes de concluir.";
/** g2-70: a OS encerrada com foto da câmera rápida sem equipamento ("Ver" abre a conferência, só para descartar) */
export const textoFotosSemEquipamento = (n: number) => (n === 1 ? "1 foto sem equipamento." : `${n} fotos sem equipamento.`);
/** g2-44: o erro do resumo obrigatório (antes, "Preencha o resumo da conclusão para concluir a atividade.") */
export const MSG_FALTA_RESUMO = "Escreva o resumo.";
/** P-03: a marcação da revisão do resumo ("Conclusão obrigatória" ligada na empresa) */
export const ROTULO_REVISEI_RESUMO = "Revisei o resumo";
/** G1: enquanto a IA escreve o resumo (o texto de base já está no campo) */
export const MSG_ESCREVENDO_RESUMO = "Melhorando o texto…";
/** Fase 4: o texto da IA é rascunho (o técnico confere e marca "Revisei o resumo") */
export const MSG_RASCUNHO_RESUMO = "Texto sugerido com o que foi registrado. Confira antes de concluir.";
/** g2-41: a trava de materiais colada ao passo (o "Materiais:" do começo é o próprio passo, logo acima) */
export const MSG_TRAVA_MATERIAIS_NO_PASSO = "Confirme os materiais ou toque em Não usei material.";
/** Com material já baixado pelo escritório, o botão do passo é "Não usei outro material" */
export const MSG_TRAVA_OUTRO_MATERIAL = "Confirme os materiais ou toque em Não usei outro material.";
/** g2-45: "17:15–17:56 · 41 min" (antes, "Início 17:15 · Término 17:56 (agora) · 41 min") */
export const textoHorariosConclusao = (h: { inicio: string | null; termino: string; duracao: string | null; pausas?: string }) =>
  `${h.inicio ? `${h.inicio}–` : ""}${h.termino}${h.duracao ? ` · ${h.duracao}` : ""}${h.pausas ? ` · pausas ${h.pausas}` : ""}`;
/** g2-40: o título da trava do Concluir (antes, "Ainda não dá para concluir:" em vermelho); P-07: na folha "Antes de concluir" */
export { TITULO_FALTA_PARA_CONCLUIR };

export function ModalConcluir({ x, tempo, obra, modulos, onFechar, onConcluir, materialPadrao, registrar, qrDe, conferencia, pedirResumoIA, planejado, onAdicionarEquipamento }: {
  x: ExecucaoTela; /** Início, última gravação e limite: para o término sugerido quando o tempo é suspeito */ tempo?: TempoConclusao;
  /** Projetos (O-2): OS de obra com quantidade prevista na etapa pede (opcional) a quantidade executada */
  obra?: CartaoTela["obra"];
  /** Os módulos da empresa (retrato): a trava sem equipamento só oferece o que existe (A22) */
  modulos?: RetratoAtividade["modulos"];
  /** N13: `semEquipamentoMotivo` = concluiu sem equipamento, justificando (vai junto do "concluir", na fila).
   *  Item 23: `orcamento` = a marcação "Precisa de orçamento" que vai ANTES da conclusão (null = nada mudou).
   *  Item 4 (2ª rodada): `acompanhante` = "Acompanhado por" confirmado ou digitado (vai junto do "concluir") */
  onFechar: () => void;
  onConcluir: (resumo: string, terminoEm?: string, quantidadeObra?: number | null, semEquipamentoMotivo?: string, orcamento?: PrecisaOrcamento | null, acompanhante?: DadosAcompanhante | null) => void;
  /** A17: o material padrão dos serviços da OS (retrato) e a fila do aparelho (o passo Materiais grava por ela) */
  materialPadrao?: MaterialPadraoRetrato | null; registrar?: (ops: NovaOperacao[]) => Promise<void>;
  /** O material planejado da OS ("O que levar"): já vem na lista do passo Materiais (sem mudar a trava) */
  planejado?: readonly MaterialPrevisto[] | null;
  /** Item 17: o QR de cada equipamento (o aparelho tem o da unidade), o mesmo cartão da lista da OS */
  qrDe?: (id: string) => string | null;
  /**
   * Item 4 (Reabrir OS, 19/12; lib/tecnico/conferir-conclusao): o previsto da OS, os textos dela e da visita e os
   * equipamentos da unidade. Com eles, o Concluir mostra quantos foram registrados e, abaixo do que a OS pede, pede a
   * segunda confirmação. Ausente = só a contagem. App de campo, item 1: `idsDoLocal` (os equipamentos da unidade da OS;
   * null = a OS não tem local) — equipamento do local sem registro nesta visita também pede a segunda confirmação
   */
  conferencia?: { previsto: number | null; textos: (string | null | undefined)[]; naUnidade: number | null; idsDoLocal?: string[] | null };
  /** G1: o texto do resumo pela IA (só com sinal e a fila da atividade em dia); ausente = fica o texto de base */
  pedirResumoIA?: () => Promise<string | null>;
  /** Sem equipamento na OS: abre a mesma folha "+ Adicionar equipamento" da lista; ausente = não pode incluir */
  onAdicionarEquipamento?: () => void;
}) {
  // G1 (teste de campo 19/12): o resumo AUTOMÁTICO é escrito para o cliente (o que foi feito e onde, o resultado, os
  // problemas e a recomendação; lib/relatorio-os/resumo-cliente), montado no aparelho com o que está gravado nele (sem
  // sinal também): é o texto de base. Com sinal e a fila em dia, a IA reescreve com os mesmos dados (pedirResumoIA)
  // e o texto dela entra no lugar do de base enquanto o técnico não mexe. Acompanha o que muda na OS ENQUANTO o técnico
  // não mexe; o texto que ele editou fica (e volta ao reabrir o Concluir, guardado no aparelho até concluir)
  const base = { ...x, equipamentos: x.equipamentos ?? [], adicionais: x.adicionais ?? [] };
  const textoBase = useMemo(() => (x.conclusao.ok ? resumoAutomatico(base) : ""),
    [x.conclusao.ok, x.equipamentos, x.adicionais, x.conclusao.dispensa, x.orcamento]); // eslint-disable-line react-hooks/exhaustive-deps
  // O texto da IA vale só para o texto de base de quando foi pedido (mudou algo na OS: volta o de base)
  const [ia, setIa] = useState<{ base: string; texto: string } | null>(() => {
    const t = textoBase ? resumoIaGuardado(x.atividade.id, textoBase) : null;
    return t ? { base: textoBase, texto: t } : null;
  });
  // OS reaberta: o resumo escrito na conclusão anterior continua valendo até ser trocado (antes, concluir de novo gravava
  // o texto montado pelo app por cima do que o técnico tinha escrito). O que era só linha montada pelo app não conta
  const anterior = semLinhaVencida(resumoComTextoDoTecnico(x.atividade.resumoAnterior), textoBase);
  const [usarAnterior, setUsarAnterior] = useState(true);
  const doAnterior = usarAnterior && !!anterior && anterior !== textoBase;
  const automatico = doAnterior ? anterior : ia && ia.base === textoBase ? ia.texto : textoBase;
  const chaveRascunho = `${RASCUNHO_RESUMO}${x.atividade.id}`;
  const [editado, setEditado] = useState<string | null>(() => semLinhaVencida(lerRascunhoResumo(chaveRascunho), textoBase));
  // O técnico já mexeu no resumo (editou, ditou ou marcou "Revisei"): o texto da IA que chegar depois não entra
  const mexeu = useRef(editado !== null);
  const resumo = editado ?? automatico;
  const { config, motor } = useTecnico();
  // P-03: "Conclusão obrigatória" (Configuracao.appConclusaoObrigatoria) = o técnico revisa o resumo que o app escreveu.
  // Ligada, o botão só conclui com "Revisei o resumo" marcado ou com o texto editado por ele. Vale o texto revisado: se
  // o resumo do app mudar depois (ex.: material lançado no passo acima), marca de novo. O texto que ele já tinha editado
  // (rascunho guardado no aparelho) conta como revisado. Tudo no aparelho, sem sinal também.
  // Fase 4: o texto escrito pela IA é rascunho: com ele na tela (sem edição do técnico), só conclui com "Revisei o resumo"
  const textoDaIa = editado === null && !doAnterior && !!ia && ia.base === textoBase && ia.texto !== textoBase;
  const exigeRevisao = config.conclusaoObrigatoria || textoDaIa;
  const [revisado, setRevisado] = useState<string | null>(() => editado);
  const setResumo = (t: string) => {
    mexeu.current = true;
    const proprio = t === automatico ? null : t;
    setEditado(proprio);
    setRevisado(t);
    guardarRascunhoResumo(chaveRascunho, proprio);
  };
  // P-03: com a revisão exigida, o resumo abre inteiro (sem "Ver tudo")
  const [verTudo, setVerTudo] = useState(exigeRevisao);
  const pedeQuantidade = !!obra && obra.quantidadePrevista != null && obra.quantidadePrevista > 0;
  const [quantidade, setQuantidade] = useState(() => (pedeQuantidade && obra?.quantidadeExecutada != null ? String(obra.quantidadeExecutada).replace(".", ",") : ""));
  const quantidadeObra = pedeQuantidade ? lerQuantidadeObra(quantidade) : null;
  const quantidadeInvalida = quantidadeObra !== null && Number.isNaN(quantidadeObra);
  const c = x.conclusao;
  // Tempo suspeito (esqueceu de concluir): sugere a última gravação como término; o técnico confirma ou corrige
  // O relógio acertado pelo servidor (lib/tecnico/relogio): com o do aparelho adiantado, "13:38–17:04 · 3h26"
  const [abertoEm] = useState(() => agoraAcertado().getTime());
  const baseTempo = tempo?.desde ?? tempo?.inicio ?? null;
  const suspeito = !!tempo && tempoSuspeito(baseTempo, abertoEm, tempo.limite);
  const sugerido = suspeito ? sugerirTermino(baseTempo, tempo!.ultima, abertoEm) : null;
  // G2 (teste de campo de 19/12): a última gravação no mesmo minuto de agora seriam duas opções iguais; fica uma só
  const sugeridoAgora = !!sugerido && horaBR(sugerido) === horaBR(abertoEm) && chaveDiaBR(sugerido) === chaveDiaBR(abertoEm);
  const [escolha, setEscolha] = useState<"sugerido" | "agora" | "outro">(sugerido ? "sugerido" : "outro");
  const [outro, setOutro] = useState(sugerido ? horaBR(sugerido) : "");
  const outroEm = escolha === "outro" ? horarioNoDia(outro, baseTempo && chaveDiaBR(baseTempo) !== chaveDiaBR(abertoEm) ? new Date(baseTempo) : abertoEm) : null;
  const outroOk = !!outroEm && terminoValido(outroEm, baseTempo, abertoEm);
  const terminoEm = !suspeito || escolha === "agora" ? undefined : escolha === "sugerido" ? sugerido?.toISOString() : outroOk ? outroEm!.toISOString() : undefined;
  const faltaTermino = suspeito && escolha === "outro" && !outroOk;
  // "Campo de conclusão obrigatório": sem o resumo, não conclui (o servidor confere de novo); P-03: sem a revisão, também não
  const faltaResumo = exigeRevisao && !resumo.trim();
  const faltaRevisao = exigeRevisao && !faltaResumo && revisado !== resumo;
  const [orcamento, setOrcamento] = useState(() => escolhaInicial(x));
  // Item 4 (2ª rodada): "Acompanhado por" — a sugestão do retrato (sem sinal também) ou o que o técnico já fez aqui
  const [acompanhante, setAcompanhanteNaTela] = useState(() => escolhaAoAbrir(x.acompanhante, lerRascunhoAcompanhante(x.atividade.id)));
  const setAcompanhante = (e: EscolhaAcompanhante) => { setAcompanhanteNaTela(e); guardarRascunhoAcompanhante(x.atividade.id, e); };
  const { pode } = usePermissoes();
  const podeJustificar = pode("ordens", "concluir");
  const semEquip = textoSemEquipamentoNoApp({
    naoAtendidos: c.naoAtendidos ?? 0, temEquipamentos: modulos?.equipamentos !== false, temQr: modulos?.qrcodes !== false, podeJustificar, temBotao: !!onAdicionarEquipamento,
  });
  // N13: sem equipamento atendido, quem conclui OS justifica aqui e segue para a conclusão de sempre (resumo, término,
  // quantidade): o motivo vai JUNTO do "concluir", na fila — sem sinal também, depois do que já está no aparelho
  const [motivo, setMotivo] = useState(() => lerRascunhoResumo(`${chaveRascunho}:motivo`) ?? "");
  const [justificado, setJustificado] = useState<string | null>(null);
  // Item 16 (2ª rodada): as salas atendidas abaixo das fotos mínimas do tipo de OS (no aparelho: retrato + fila). Avisa
  // antes do resumo; "Concluir mesmo assim" só com a permissão (o servidor confere de novo e grava quem pulou)
  const regraFotos = regraDeFotos(x.atividade.tipoOs);
  const semFotos = useMemo(() => salasSemFotos(x.equipamentos ?? [], regraFotos), [x.equipamentos, regraFotos?.antes, regraFotos?.depois]); // eslint-disable-line react-hooks/exhaustive-deps
  const podePularFotos = pode("ordens", "concluirSemFotos");
  // Quem já respondeu "Seguir sem foto" no equipamento não responde de novo aqui: fica a linha "Sem as fotos mínimas", e
  // o "Ver" dela traz a lista de volta. Sem a permissão, a lista continua (é a trava)
  const [respondidos, setRespondidos] = useState(() => semFotoRespondidos(x.atividade.id));
  const [verFotos, setVerFotos] = useState(false);
  const fotosAPerguntar = podePularFotos && !verFotos ? semFotos.filter((s) => !respondidos.has(s.equipamentoId)) : semFotos;
  const camaras = useMemo(() => camarasForaDaFaixa(x.equipamentos ?? []), [x.equipamentos]);
  // A17: o passo Materiais (Obrigatório: material confirmado ou "Não usei material"); sem a fila (registrar), não há passo
  // QA-22: no Opcional, o material previsto pede "Confirmar o previsto" ou "Não usei material" (a mesma conta do servidor)
  const previstos = useMemo(() => previstosQueTravam(x.atividade.tipoOs, linhasIniciais(x, materialPadrao).length), [x, materialPadrao]);
  const travaMat = registrar ? travaMateriais({ modo: modoMateriais(x.atividade.tipoOs), materiais: (x.materiais ?? []).length, semMaterial: !!x.semMaterial, previstos }) : null;
  // QA-64: o material que o técnico pôs na lista e não lançou é gravado junto da conclusão (antes, sumia sem aviso)
  const [matPendente, setMatPendente] = useState<MaterialPendente>({ linhas: [], invalida: false });
  // Item 15 (A26): equipamento não atendido fica para outra equipe — o recado (opcional) vai pela fila, antes do concluir
  const pedeRecado = !!registrar && pedeRecadoNoConcluir(x);
  const [recado, setRecado] = useState(() => lerRascunhoResumo(`${chaveRascunho}:recado`) ?? "");
  // 24/12: como o resumo, o motivo e o recado digitados voltam se o app fechar antes de concluir
  useEffect(() => {
    guardarRascunhoResumo(`${chaveRascunho}:motivo`, motivo.trim() ? motivo : null);
    guardarRascunhoResumo(`${chaveRascunho}:recado`, recado.trim() ? recado : null);
  }, [chaveRascunho, motivo, recado]);
  // P-07 (g2-37): UMA folha, "Antes de concluir", com tudo o que falta (as regras de sempre, só juntas:
  // lib/tecnico/faltam-ao-concluir); daqui ela segue para o Concluir ("Continuar", "Concluir mesmo assim" ou o atalho
  // dos materiais). No Concluir, o que ainda trava fica numa linha com "Ver" e o botão não conclui.
  const naoAtendidos = pendentesAoConcluir(base);
  const antes: AntesDeConcluir = {
    incompletos: c.semEquipamento ? 0 : c.pendencias.length,
    semEquipamento: c.semEquipamento && !(podeJustificar && justificado), formularios: c.formularios?.length ?? 0,
    naoAtendidos: naoAtendidos.length, fotos: regraFotos ? fotosAPerguntar.length : 0, materiais: !!travaMat, podePularFotos,
  };
  const [etapa, setEtapa] = useState<"antes" | "concluir">("antes");
  const naFolha = etapa === "antes" && pedeFolhaAntes(antes);
  // G1: no passo do resumo (não na folha "Antes de concluir", que ainda muda a OS), com sinal e a fila em dia, pede o
  // texto da IA uma vez; sem resposta, fica o de base. O que chega depois de o técnico mexer não entra
  const [pedindoIa, setPedindoIa] = useState(false);
  const pediuIa = useRef(false);
  const aberto = useRef(true);
  // (a montagem dupla do modo de desenvolvimento desmonta e monta de novo: a marca volta a valer na segunda)
  useEffect(() => { aberto.current = true; return () => { aberto.current = false; }; }, []);
  useEffect(() => {
    if (naFolha || !pedirResumoIA || pediuIa.current || !textoBase || automatico !== textoBase || mexeu.current) return;
    if (!x.equipamentos.some((e) => e.feito)) return;
    pediuIa.current = true;
    const pedidoCom = textoBase;
    setPedindoIa(true);
    void pedirResumoIA().then((texto) => {
      if (!texto) return;
      guardarResumoIa(x.atividade.id, pedidoCom, texto);
      if (aberto.current && !mexeu.current) setIa({ base: pedidoCom, texto });
    }).finally(() => { if (aberto.current) setPedindoIa(false); });
  }, [naFolha, !!pedirResumoIA]); // eslint-disable-line react-hooks/exhaustive-deps
  const trava = travaAntes(antes);
  // O atalho dos materiais: abre o Concluir no passo Materiais
  const corpo = useRef<HTMLDivElement>(null);
  const [irMateriais, setIrMateriais] = useState(false);
  useEffect(() => {
    if (!irMateriais || naFolha) return;
    corpo.current?.querySelector("[data-passo-materiais]")?.scrollIntoView?.({ block: "start" });
    setIrMateriais(false);
  }, [irMateriais, naFolha]);
  // Item 4 (Reabrir OS): quantos foram registrados e, abaixo do que a OS pede, a segunda confirmação
  const registrados = registradosNaVisita(x.equipamentos);
  // App de campo, item 1: o resumo (feitos, com pendência, não atendidos) e os do local sem registro (a OS dispensada de
  // equipamento, ou justificada sem ele, não conta: a visita não é por equipamento)
  const resumoEquip = resumoDaVisita(x.equipamentos);
  const porEquipamento = !!conferencia && !x.dispensaEquipamento && !justificado && (x.equipamentos?.length ?? 0) > 0;
  const semRegistro = porEquipamento ? semRegistroNoLocal(conferencia!.idsDoLocal ?? null, x.equipamentos) : 0;
  // Menos toques (decisão do Edione, 22/12): só no tipo com "Avisar equipamentos não atendidos" (preventiva,
  // PMOC e higienização); no conserto e nos demais, conclui direto
  const menosQuePedido = motivoSegundaConfirmacao({ avisar: x.atividade.tipoOs?.avisarNaoAtendidos !== false, registrados, previsto: conferencia?.previsto, textos: conferencia?.textos, naUnidade: conferencia?.naUnidade, semRegistro });
  const [confirmandoMenos, setConfirmandoMenos] = useState(false);
  // 23/12 (um dia inteiro): a pergunta entra acima do botão e o empurrava para fora da tela; o botão volta para a vista
  const refConcluir = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (confirmandoMenos) refConcluir.current?.scrollIntoView({ block: "end" }); }, [confirmandoMenos]);
  // O que apaga o botão, na ordem da folha: o primeiro que falta, com o caminho até ele
  const faltaNaFolha = [
    { falta: trava, nome: "itens antes de concluir", onde: "[data-falta-antes]" },
    { falta: faltaTermino, nome: "horário de término", onde: "[data-termino]" },
    { falta: !!travaMat, nome: "materiais", onde: "[data-passo-materiais]" },
    { falta: matPendente.invalida, nome: "quantidade do material", onde: "[data-passo-materiais]" },
    { falta: faltaResumo, nome: "resumo", onde: "[data-resumo-escritorio]" },
    { falta: faltaRevisao, nome: "conferir o resumo", onde: "[data-resumo-escritorio]" },
    { falta: quantidadeInvalida, nome: "quantidade executada", onde: "[data-quantidade-obra]" },
  ].find((f) => f.falta) ?? null;
  const irAoEquipamento = (id: string, nasFotos?: boolean | "camera") => {
    // Foto em pé: o sensor de movimento é pedido ainda dentro do toque (o iOS só pergunta num gesto)
    if (nasFotos === "camera" && cameraAoVivoDisponivel()) void pedirMovimento();
    onFechar(); irPara({ ver: "os", a: x.atividade.id, e: id, ...(nasFotos && { fotos: nasFotos }) });
  };
  return (
    <Modal aberto titulo={naFolha ? TITULO_ANTES_DE_CONCLUIR : "Concluir atividade"} onFechar={onFechar} folha>
      {naFolha ? (
        <FolhaAntesDeConcluir antes={antes} incompletos={c.semEquipamento ? [] : pendenciasNaTela(x, c.pendencias)} naoAtendidos={naoAtendidos}
          regraFotos={regraFotos} salasSemFoto={fotosAPerguntar} qrDe={qrDe} onIr={irAoEquipamento}
          onMateriais={() => { setEtapa("concluir"); setIrMateriais(true); }} onVoltar={onFechar}
          onSeguir={() => { setRespondidos(responderSemFoto(x.atividade.id, fotosAPerguntar.map((s) => s.equipamentoId))); setVerFotos(false); setEtapa("concluir"); }}
          formularios={c.formularios?.length ? (
            <div className="space-y-2" data-formularios-que-faltam>
              {c.formularios.map((p) => {
                const f = x.formulariosAtividade?.find((q) => q.id === p.formularioId);
                return f && <CartaoFormulario key={f.id} f={f} falta={p} onClick={() => { onFechar(); irPara({ ver: "os", a: x.atividade.id, f: f.id }); }} />;
              })}
            </div>
          ) : null}
          // P-21 (g2-39): os a fazer viram não atendidos, com o motivo, pela fila (a gravação do "Não atendido" de cada
          // um). A folha recalcula: sem mais nada, segue para o Concluir (com o recado para a próxima equipe)
          onMarcarNaoAtendidos={registrar ? () => registrar(opsMarcarNaoAtendidos(x.atividade.id, naoAtendidos)) : undefined}
          semEquipamento={antes.semEquipamento ? (
              <div className="space-y-3" data-trava-sem-equipamento>
                {/* A22: o que o técnico pode fazer agora (a mensagem do servidor é a do escritório) */}
                <p className="text-sm text-ink" data-o-que-fazer>{semEquip.oQueFazer}</p>
                {/* OS sem nenhum equipamento (o primeiro dia da empresa): incluir é a saída principal, antes de justificar */}
                {onAdicionarEquipamento && !(c.naoAtendidos ?? 0) && (
                  <button type="button" onClick={onAdicionarEquipamento} data-adicionar-antes-de-concluir
                    className="w-full inline-flex items-center justify-center gap-2 rounded-card bg-primary-600 text-white min-h-[52px] py-3 text-base font-semibold active:bg-primary-700 touch-target">
                    <Plus className="w-5 h-5" aria-hidden /> {ROTULO_ADICIONAR_EQUIPAMENTO}
                  </button>
                )}
                <p className="text-sm text-ink-muted" data-saida-sem-equipamento>{semEquip.saida}</p>
                {/* Exceção justificada (N13): o motivo vai na fila, junto do "concluir" — sobe DEPOIS das fotos, materiais e
                    extras que ainda estão no aparelho, em ordem (B9: antes ia fora da fila, só com sinal e com a fila vazia) */}
                {podeJustificar && (
                  <div className="space-y-2" data-justificar-sem-equipamento>
                    <label className="block space-y-1">
                      <span className="text-sm font-semibold text-ink">Motivo da conclusão sem equipamento</span>
                      <textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} maxLength={MOTIVO_MAXIMO} data-motivo-sem-equipamento
                        placeholder="Ex.: visita de avaliação do local, sem intervenção em equipamento" className="w-full rounded-card border border-surface-border px-3 py-3 text-base" />
                    </label>
                    <p className="text-xs text-ink-muted">{MSG_MOTIVO_NA_FILA}</p>
                    <button type="button" disabled={!motivoValido(motivo)} onClick={() => { setJustificado(motivo.trim()); setEtapa("concluir"); }} data-justificar-continuar
                      className="w-full inline-flex items-center justify-center gap-2 rounded-card border border-surface-border bg-white text-ink py-3 font-semibold touch-target disabled:opacity-40">
                      Justificar e continuar
                    </button>
                  </div>
                )}
              </div>
            ) : null} />
      ) : (
        <div className="space-y-4" ref={corpo}>
          {/* P-07: o que ainda trava (o Concluir veio pelo atalho dos materiais): "Ver" volta à folha; o botão não conclui */}
          {trava && (
            <div className="rounded-card border border-surface-border bg-surface-alt px-3 py-2 text-sm text-ink" data-falta-antes>
              <span className="font-semibold">{TITULO_FALTA_PARA_CONCLUIR}</span>
              <button type="button" onClick={() => setEtapa("antes")} className="ml-2 underline font-semibold" data-ver-antes>Ver</button>
            </div>
          )}
          {/* Item 16: seguiu sem as fotos mínimas (fica no histórico da OS com o nome de quem concluiu); "Ver" reabre a lista */}
          {podePularFotos && !!regraFotos && semFotos.length > 0 && (
            <div className="rounded-card border border-surface-border bg-surface-alt px-3 py-2 text-sm text-ink" data-fotos-puladas={semFotos.length}>
              <span className="font-semibold">Sem as fotos mínimas:</span> {listaSalas(semFotos)}
              <button type="button" onClick={() => { setVerFotos(true); setEtapa("antes"); }} className="ml-2 underline font-semibold" data-ver-fotos-puladas>Ver</button>
            </div>
          )}
          {/* Câmara fria: a temperatura ficou fora da faixa do cadastro (só avisa; não trava nada) */}
          {camaras.length > 0 && (
            <ul className="rounded-card border-2 border-atencao bg-atencao-claro px-3 py-2 space-y-1 text-sm font-semibold text-atencao-texto" data-camaras-fora={camaras.length}>
              {/* O número não se separa da unidade na quebra da linha */}
              {camaras.map((c) => <li key={c.id}>{c.texto.replace(/ °/g, "\u00a0°")}</li>)}
            </ul>
          )}
          {justificado && (
            <div className="rounded-card border border-surface-border bg-surface-alt px-3 py-2 text-sm text-ink" data-sem-equipamento-justificado>
              <span className="font-semibold">Sem equipamento:</span> {justificado}
              <button type="button" onClick={() => { setJustificado(null); setEtapa("antes"); }} className="ml-2 underline font-semibold relative before:absolute before:-inset-3 before:content-['']" data-trocar-motivo>Trocar</button>
            </div>
          )}
          {/* Direção A: o cartão escuro do alto, como na OS: quantos equipamentos foram registrados e o resumo deles
              (item 4 do Reabrir OS e app de campo, item 1) e os horários da visita numa linha só (g2-45) */}
          <div className="rounded-card bg-primary-800 text-white px-4 py-3 space-y-1" data-resumo-equipamentos data-cartao-conclusao>
            <p className="text-base font-bold tabular-nums" data-registrados-conclusao={registrados}>{textoRegistrados(registrados, conferencia?.previsto)}</p>
            {textoResumoDaVisita(resumoEquip) && (
              <p className="text-sm tabular-nums" data-resumo-visita data-feitos={resumoEquip.feitos} data-com-pendencia={resumoEquip.comPendencia}
                data-nao-atendidos={resumoEquip.naoAtendidos}>{textoResumoDaVisita(resumoEquip)}</p>
            )}
            {semRegistro > 0 && x.atividade.tipoOs?.avisarNaoAtendidos !== false && <p className="text-sm text-white/70" data-sem-registro-local={semRegistro}>{semRegistro === 1 ? "1 equipamento do local sem registro" : `${semRegistro} equipamentos do local sem registro`}</p>}
            {!suspeito && tempo?.inicio && (
              <p className="pt-1 text-sm text-white/70 tabular-nums" data-resumo-conclusao data-horarios-conclusao>{textoHorariosConclusao(horariosDaConclusao(tempo.inicio, abertoEm, tempo.pausas))}</p>
            )}
          </div>
          {/* O horário de término (tempo suspeito: esqueceu de concluir) vem logo abaixo do cartão, antes do resumo */}
          {suspeito && (
            <fieldset className="space-y-2" data-termino>
              <legend className="text-sm font-semibold text-ink inline-flex items-center gap-1">Horário de término
                <Dica rotulo="Horário de término" texto={`A atividade está em andamento desde ${baseTempo ? `${horaBR(baseTempo)}${chaveDiaBR(baseTempo) !== chaveDiaBR(abertoEm) ? ` de ${chaveDiaBR(baseTempo).split("-").reverse().slice(0, 2).join("/")}` : ""}` : "antes"}. Confirme quando o serviço terminou de verdade: vale para o relatório e o desempenho.`} />
              </legend>
              {/* Direção A: as opções lado a lado, numa fileira só (a hora em cima e, menor, de onde ela vem) */}
              <div className={cn("grid gap-2", sugerido && !sugeridoAgora ? "grid-cols-3" : "grid-cols-2")} role="radiogroup" aria-label="Horário de término" data-opcoes-termino>
                {sugerido && (
                  <OpcaoTermino ativo={escolha === "sugerido"} onClick={() => setEscolha("sugerido")} chave="sugerido">
                    {horaBR(sugerido)} <span className="text-xs font-normal text-ink-muted">última gravação</span>
                  </OpcaoTermino>
                )}
                {/* g2-45: sem o "· agora" (a hora já é a de agora) */}
                {!sugeridoAgora && <OpcaoTermino ativo={escolha === "agora"} onClick={() => setEscolha("agora")} chave="agora">{horaBR(abertoEm)}</OpcaoTermino>}
                <OpcaoTermino ativo={escolha === "outro"} onClick={() => setEscolha("outro")} chave="outro">Outro horário</OpcaoTermino>
              </div>
              {escolha === "outro" && (
                <div data-termino-outro>
                  <InputHora value={outro} onChange={setOutro} aria-label="Horário de término" invalido={!!outro && !outroOk} className="text-lg" />
                </div>
              )}
              {escolha === "outro" && outro && !outroOk && <p className="text-xs text-atrasado-texto" data-termino-invalido>{MSG_TERMINO_FORA}</p>}
            </fieldset>
          )}
          {registrar && <PassoMateriais x={x} mp={materialPadrao} registrar={registrar} onPendente={setMatPendente} planejado={planejado} />}
          {/* A17: o passo Materiais obrigatório trava com a mesma regra do servidor. g2-41: a frase colada ao passo (antes,
              no rodapé, longe dele) */}
          {travaMat && <p className="-mt-2 text-sm font-semibold text-ink" role="status" data-trava-materiais>{x.doEscritorio?.some((m) => m.usado > 0) ? MSG_TRAVA_OUTRO_MATERIAL : MSG_TRAVA_MATERIAIS_NO_PASSO}</p>}
          <div data-resumo-escritorio data-resumo-editado={editado !== null || undefined} data-resumo-aberto={verTudo || undefined}
            data-resumo-origem={editado !== null ? "tecnico" : doAnterior ? "anterior" : automatico !== textoBase ? "ia" : "base"}>
            {/* g2-44: "Resumo" e o asterisco (o "(obrigatório)" repetia o asterisco) */}
            <ObservacaoVoz rotulo="Resumo" obrigatoria={config.conclusaoObrigatoria} valor={resumo} onSalvar={setResumo} aoDigitar={setResumo}
              linhas={verTudo ? linhasDoResumoAberto(resumo) : linhasDoResumo(resumo)} />
            {doAnterior && editado === null && (
              <p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm text-ink-muted" data-resumo-anterior>
                Resumo da conclusão anterior
                {textoBase && <button type="button" onClick={() => setUsarAnterior(false)} data-trocar-resumo className="font-semibold text-primary-700 min-h-[44px] touch-target">Usar o automático</button>}
              </p>
            )}
            {pedindoIa && editado === null && (
              <p className="mt-1 text-xs text-ink-muted inline-flex items-center gap-1.5" role="status" data-resumo-ia-pedindo>
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden /> {MSG_ESCREVENDO_RESUMO}
              </p>
            )}
            {textoDaIa && !pedindoIa && <p className="mt-1 text-xs text-ink-muted" data-resumo-rascunho>{MSG_RASCUNHO_RESUMO}</p>}
            {/* Muitos equipamentos: o campo abre recolhido; "Ver tudo" mostra o resumo inteiro */}
            {resumoLongo(resumo) && (
              <button type="button" onClick={() => setVerTudo((v) => !v)} data-ver-tudo-resumo aria-expanded={verTudo}
                className="mt-1 text-sm font-semibold text-primary-700 min-h-[44px] touch-target">{verTudo ? "Recolher" : "Ver tudo"}</button>
            )}
          </div>
          {faltaResumo && <p className="text-xs text-ink-muted" data-falta-resumo>{MSG_FALTA_RESUMO}</p>}
          {/* P-03: a empresa exige a revisão do resumo: um toque, colado ao resumo */}
          {exigeRevisao && !faltaResumo && (
            <label className="flex items-center gap-3 rounded-card border border-surface-border bg-white px-4 py-3 min-h-[56px] touch-target" data-revisar-resumo={faltaRevisao ? "falta" : "ok"}>
              <input type="checkbox" checked={!faltaRevisao} onChange={(e) => { mexeu.current = true; setRevisado(e.target.checked ? resumo : null); }} data-marcar-revisado
                className="w-5 h-5 accent-primary-600" />
              <span className="text-base font-semibold text-ink">{ROTULO_REVISEI_RESUMO}</span>
            </label>
          )}
          {pedeQuantidade && (
            <div className="space-y-1" data-quantidade-obra>
              <label htmlFor="quantidade-obra" className="block text-sm font-semibold text-ink">Quantidade executada ({obra!.unidade ? `${obra!.unidade}, ` : ""}opcional)</label>
              <input id="quantidade-obra" name="quantidadeObra" inputMode="decimal" autoComplete="off" value={quantidade} onChange={(e) => setQuantidade(e.target.value)}
                aria-invalid={quantidadeInvalida || undefined} aria-describedby={quantidadeInvalida ? "quantidade-obra-erro" : "quantidade-obra-dica"}
                className={`w-full rounded-card border bg-surface px-3 py-3 text-lg touch-target ${quantidadeInvalida ? "border-atrasado ring-1 ring-atrasado" : "border-surface-border"}`} />
              {quantidadeInvalida
                ? <p id="quantidade-obra-erro" className="text-xs text-atrasado-texto" data-erro-quantidade-obra>Informe um número, como 12 ou 12,5.</p>
                : <p id="quantidade-obra-dica" className="text-xs text-ink-muted">Previsto na etapa: {String(obra!.quantidadePrevista).replace(".", ",")}{obra!.unidade ? ` ${obra!.unidade}` : ""}</p>}
            </div>
          )}
          <AcompanhanteNaConclusao a={x.acompanhante} valor={acompanhante} onChange={setAcompanhante} />
          <OrcamentoNaConclusao x={x} valor={orcamento} onChange={setOrcamento} />
          {pedeRecado && <CampoRecado valor={recado} onChange={setRecado} />}
          {confirmandoMenos && menosQuePedido && (
            <div role="alertdialog" aria-labelledby="titulo-menos-equip" className="rounded-card border border-atencao bg-atencao-claro px-4 py-3 space-y-3" data-segunda-confirmacao>
              <p id="titulo-menos-equip" className="text-base font-bold text-ink">{TITULO_SEGUNDA_CONFIRMACAO}</p>
              <p className="text-sm text-ink" data-motivo-segunda-confirmacao>{menosQuePedido}</p>
              <p className="text-sm text-ink-muted">{TEXTO_SEGUNDA_CONFIRMACAO}</p>
              <button type="button" onClick={() => { setConfirmandoMenos(false); onFechar(); }} data-voltar-registrar
                className="w-full rounded-card border border-surface-border bg-white text-ink py-3 font-semibold touch-target">Voltar e registrar</button>
            </div>
          )}
          {/* Primeira vez no app (23/12): o botão apagado não dizia o que faltava, e o campo ficava fora da tela, no alto */}
          {faltaNaFolha && (
            <button type="button" data-falta-na-folha={faltaNaFolha.onde} onClick={() => corpo.current?.querySelector(faltaNaFolha.onde)?.scrollIntoView?.({ block: "center" })}
              className="w-full min-h-[44px] text-sm font-semibold text-ink underline underline-offset-2">Falta: {faltaNaFolha.nome}</button>
          )}
          <button ref={refConcluir} type="button" disabled={!!faltaNaFolha} onClick={async () => {
            // Item 4 (Reabrir OS): abaixo do que a OS pede, o primeiro toque só pergunta; o segundo conclui
            if (menosQuePedido && !confirmandoMenos) { setConfirmandoMenos(true); return; }
            // QA-64: o material da lista ainda não lançado entra na fila antes da conclusão, como o "Lançar material"
            const opsMat = registrar ? opsDeMaterial(x.atividade.id, matPendente.linhas) : [];
            if (opsMat.length) {
              await registrar!(opsMat);
              toast(opsMat.length === 1 ? "Material lançado." : `${opsMat.length} materiais lançados.`);
            }
            // Item 15 (A26): o recado entra na fila antes da conclusão (recusado, não segura o concluir: NAO_TRAVAM)
            const opsRecado = pedeRecado ? opsDoRecado(x.atividade.id, recado) : [];
            if (opsRecado.length) await registrar!(opsRecado);
            // Item 23: a marcação do orçamento só entra quando mudou algo (sem ela, a conclusão é a de sempre)
            const marcacao = orcamentoDaConclusao(x, orcamento);
            // Item 4: o acompanhante só entra confirmado ou digitado (a sugestão sem toque não sobe)
            const quem = acompanhanteDaConclusao(x.acompanhante, acompanhante);
            for (const k of ["", ":motivo", ":recado"]) guardarRascunhoResumo(`${chaveRascunho}${k}`, null);
            esquecerSemFoto(x.atividade.id);
            esquecerRascunho(motor?.banco, chaveDosMateriais(x.atividade.id));
            if (quem) onConcluir(resumo.trim(), terminoEm, quantidadeObra, justificado ?? undefined, marcacao, quem);
            else if (marcacao) onConcluir(resumo.trim(), terminoEm, quantidadeObra, justificado ?? undefined, marcacao);
            else onConcluir(resumo.trim(), terminoEm, quantidadeObra, justificado ?? undefined);
          }} data-confirmar-conclusao data-concluir-menos={confirmandoMenos && menosQuePedido ? "" : undefined}
            className="w-full rounded-card bg-success-600 text-white py-4 text-base font-bold touch-target disabled:opacity-40">
            {confirmandoMenos && menosQuePedido ? "Concluir mesmo assim" : "Concluir atividade"}
          </button>
        </div>
      )}
      {/* 23/12: o botão fica no fim da folha; a sombra na base avisa que ainda há conteúdo para baixo */}
      <SombraRolagem />
    </Modal>
  );
}
