"use client";

import { confirmar } from "@/components/ui/avisos";
import { useEffect, useState } from "react";
import { sair } from "@/lib/sair";
import { MSG_ENTRAR_DE_NOVO, URL_ENTRAR_DE_NOVO } from "@/lib/acesso/sem-sessao";
import { AlertTriangle, Bell, Building2, ChevronDown, ClipboardCheck, FileSignature, Landmark, ListChecks, LogIn, LogOut, MapPin, MapPinOff, Navigation, PenLine, Percent, Receipt, RefreshCw, Trash2, UserRound } from "lucide-react";
import { DetalhesLocalizacao } from "@/components/tecnico/indicador-localizacao";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { AvatarTecnico } from "@/components/ui/avatar-tecnico";
import { cn, formatarMoeda } from "@/lib/utils";
import { PerfilClient } from "@/components/perfil/perfil-client";
import { MinhasComissoes } from "@/components/perfil/minhas-comissoes";
import { rotuloSync } from "@/components/tecnico/indicador-sync";
import { irPara, useTecnico, useVista, voltarPara, type SecaoPerfil } from "@/components/tecnico/contexto";
import { PreferenciaRota, useNomeAppRota } from "@/components/tecnico/rota";
import { DadosPagamentoApp } from "@/components/tecnico/dados-pagamento-app";
import { DocumentosApp } from "@/components/tecnico/documentos-app";
import { MinhaAssinatura } from "@/components/tecnico/minha-assinatura";
import { useEnviosConfirmados, useTotaisComissao } from "@/components/tecnico/comissoes-do-dia";
import { totalPendente, useDespesasConhecidas } from "@/components/tecnico/despesas";
import { CARTAO, GrupoApp, LEGENDA, LinhaApp, PILHA, TopoSubtela } from "@/components/tecnico/grade";
import { NotificacoesAparelho } from "@/components/push/notificacoes-aparelho";
import { PreferenciaTelaInicial } from "@/components/inicio/preferencia-tela-inicial";
import type { OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";
import { queEsperam, type EstadoSync } from "@/lib/tecnico/offline/motor";
import { PorqueDosAvisos } from "@/components/tecnico/primeiros-dias";
import { estadoDoAparelho, type EstadoPush } from "@/lib/push";
import { aReceber } from "@/lib/tecnico/comissao";
import { horaBR } from "@/lib/fuso";
import { NAO_TRAVAM } from "@/lib/tecnico/offline/trava";
import { motivoDaRecusa, rotuloMensagemDaFila } from "@/lib/tecnico/chat";
import { SEM_OS } from "@/lib/tecnico/despesas";
import { conflitosDaFila } from "@/lib/tecnico/continuidade";
import { comChecklistDoVeiculo } from "@/lib/checklist-diario/aparelho";
import { useSair } from "@/components/tecnico/sair";
import { textoEquipes, type VinculosDoPerfil } from "@/lib/tecnico/perfil";
import { usePrimeiroAcessoNoPerfil } from "@/components/tecnico/primeiro-acesso";
import { TelaPrimeiroAcesso, TopoPrimeiroAcesso } from "@/components/tecnico/primeiro-acesso-telas";

type PerfilInicial = React.ComponentProps<typeof PerfilClient>["initial"];

/**
 * C6 (auditoria 05/12): os mesmos termos das telas de detalhe — o "a receber" é a prevista + a liberada do extrato;
 * o total das despesas é o que está "aguardando aprovação" (o rótulo de cada linha da lista)
 */
export const MSG_A_RECEBER = "A receber = prevista + liberada.";
export const LEGENDA_DESPESAS_PENDENTES = "aguardando aprovação";

/** C7 (auditoria 05/12): o Sair do app mora em components/tecnico/sair (N3: o mesmo nas travas) */
export { MSG_SAIR_SEM_SINAL, semSinalParaSair } from "@/components/tecnico/sair";

/** C8 (auditoria 05/12): os nomes que a cópia das OS no aparelho conhece — o equipamento e o item do checklist */
export interface NomesDaFila { equipamentos: Record<string, string>; itens: Record<string, string> }
export function nomesDosRetratos(retratos: { retrato: Pick<RetratoAtividade, "execucao" | "equipamentosUnidade"> }[]): NomesDaFila {
  const nomes: NomesDaFila = { equipamentos: {}, itens: {} };
  for (const { retrato } of retratos) {
    for (const u of retrato.equipamentosUnidade ?? []) nomes.equipamentos[u.id] = u.titulo;
    for (const e of retrato.execucao?.equipamentos ?? []) {
      nomes.equipamentos[e.equipamento.id] = e.equipamento.titulo;
      for (const i of e.itens ?? []) nomes.itens[i.id] = i.texto;
    }
  }
  return nomes;
}

/**
 * Como a gravação recusada aparece: o que é (a mensagem do chat diz qual) e o porquê. C8 (auditoria 05/12): com o
 * equipamento e o item do checklist (o técnico sabe o que refazer depois de descartar) e "sem OS" quando não é de OS.
 */
export function gravacaoRecusada(o: OperacaoFila, osDe: Record<string, string>, nomes: NomesDaFila = { equipamentos: {}, itens: {} }): { titulo: string; motivo: string; trecho?: string } {
  if (o.tipo === "comentario") {
    // g4-12: o começo da mensagem numa linha própria (embaixo do título)
    const { titulo, trecho } = rotuloMensagemDaFila(o, osDe[o.atividadeId]);
    return { titulo, trecho, motivo: motivoDaRecusa(o.status ?? null, o.erro ?? null, o.atividadeId !== SEM_OS) };
  }
  const equipamento = "equipamentoId" in o && typeof o.equipamentoId === "string" ? nomes.equipamentos[o.equipamentoId] : undefined;
  const item = "itemId" in o && typeof o.itemId === "string" ? nomes.itens[o.itemId] : undefined;
  const oQue = [equipamento, item && `“${item}”`].filter(Boolean).join(" · ");
  const onde = o.atividadeId === SEM_OS ? "sem OS" : osDe[o.atividadeId];
  // g4-30: nunca o nome interno da operação (gravação de um tipo novo ainda sem rótulo: "Gravação")
  return { titulo: [ROTULO_OPERACAO[o.tipo] ?? ROTULO_SEM_NOME, oQue, onde].filter(Boolean).join(" — "), motivo: o.erro ?? "" };
}

/**
 * A19 (auditoria 05/12): as gravações que esperam para subir, juntas por OS e tipo (40 fotos da mesma OS são uma linha
 * "Foto — OS-101 (40)"), na ordem em que entraram, com o último erro que o servidor ou a rede deu (se deu).
 */
export function pendentesAgrupados(aEnviar: readonly OperacaoFila[], osDe: Record<string, string>): { chave: string; tipo: string; titulo: string; n: number; erro: string | null }[] {
  const grupos = new Map<string, { chave: string; tipo: string; titulo: string; n: number; erro: string | null }>();
  for (const o of [...aEnviar].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0))) {
    const chave = `${o.atividadeId}|${o.tipo}`;
    const g = grupos.get(chave) ?? { chave, tipo: o.tipo, titulo: gravacaoRecusada(o, osDe).titulo, n: 0, erro: null };
    g.n += 1;
    if (o.erro) g.erro = o.erro;
    grupos.set(chave, g);
  }
  return [...grupos.values()];
}

export const ROTULO_SEM_NOME = "Gravação";
export const ROTULO_OPERACAO: Record<string, string> = {
  iniciar: "Atividade iniciada", visualizada: "Atividade aberta", avisoCliente: "A caminho / Cheguei", cadastrarEquipamento: "Equipamento cadastrado", resposta: "Resposta do checklist", audio: "Observação em áudio", tudoOk: "Tudo normal",
  foto: "Foto", fotoRemover: "Foto retirada", fotoMomento: "Foto movida entre Antes e Depois", iniciarLimpeza: "Início da limpeza", equipamento: "Equipamento feito ou observação", situacaoEquipamento: "Situação do equipamento", audioSituacao: "Áudio da situação", formulario: "Formulário", formularioAtividade: "Formulário da atividade",
  vincular: "Equipamento vinculado", scan: "Etiqueta lida", adicional: "Serviço extra", adicionalRemover: "Serviço extra retirado",
  adicionalFoto: "Foto do serviço extra", adicionalFotoRemover: "Foto do serviço extra retirada",
  fotoOs: "Foto da atividade", fotoOsRemover: "Foto da atividade retirada", fotoOsClassificar: "Classificação das fotos da atividade", fotoOsLegenda: "Legenda da foto da atividade", concluir: "Conclusão da atividade",
  material: "Material usado", materialRemover: "Material excluído", semMaterial: "Não usei material", comentario: "Mensagem do chat", despesa: "Despesa de campo",
  despesaEditar: "Despesa corrigida", despesaExcluir: "Despesa excluída", despesaReenviar: "Despesa corrigida e reenviada", fotoLegenda: "Legenda da foto", aceite: "Confirmação do cliente", aceiteRecusado: "Cliente não assinou", fotoChatEquipamento: "Equipamento da foto do chat",
  pausar: "Pausa da atividade", retomar: "Atividade retomada", naoConcluida: "Atividade não concluída",
  gravarSerie: "Nº de série gravado no cadastro",
  fotoCadastroEquipamento: "Foto do cadastro do equipamento",
  ligarExterna: "Ligação da unidade externa", fotoExterna: "Foto da unidade externa", corrigirEquipamento: "Correção do cadastro do equipamento",
  etiquetaLida: "Etiqueta lida no cadastro", etiquetaIlegivel: "Etiqueta ilegível", colarEtiquetaQr: "Etiqueta QR do equipamento",
  passarEtiquetaQr: "Troca da etiqueta QR", avisarEtiquetaInativa: "Aviso de etiqueta em cadastro inativo",
  desvincularEquipamento: "Equipamento desvinculado",
  desfazerCadastroEquipamento: "Cadastro desfeito", precisaOrcamento: "Precisa de orçamento", presentes: "Presentes", assumirVisita: "Visita assumida", devolverVisita: "Visita devolvida",
  primeiroAcesso: "Primeiro acesso",
  recado: "Recado para a próxima equipe",
  fotosVeiculo: "Fotos do veículo",
  minhaAssinatura: "Minha assinatura",
};

const TITULO_SECAO: Record<SecaoPerfil, string> = {
  comissoes: "Minhas comissões", pagamento: "Dados de pagamento", dados: "Meus dados", assinatura: "Minha assinatura", documentos: "Documentos", avisos: "Avisos", rota: "App de rota", sincronizacao: "Sincronização",
  localizacao: "Localização", acesso: "Primeiro acesso",
};
const abrir = (sec: SecaoPerfil) => irPara({ ver: "perfil", sec });
/** O ponto de cor do estado do aparelho no painel da Sincronização (a cor é só do estado) */
const PONTO_SYNC: Record<EstadoSync["situacao"], string> = {
  offline: "bg-previsto", sincronizando: "bg-acento", pendente: "bg-ink-subtle", erro: "bg-atrasado", sessao: "bg-atrasado", sincronizado: "bg-success-600", recusado: "bg-atrasado",
};

/**
 * PERFIL do técnico: no alto, uma faixa só (foto, nome e cargo; o estado do aparelho fica no ícone do topo, P-24);
 * depois as linhas, em grupos — Meu dinheiro (Comissões, Despesas, Dados de pagamento), Meu trabalho (Contagem de
 * estoque, só para quem conta) e Conta (Meus dados, Avisos, App de rota, Sincronização) — e o Sair, separado, no fim. Cada linha tem o mesmo desenho (ícone, rótulo,
 * valor curto à direita, seta) e abre a tela dela, com o voltar no alto: nada abre e fecha dentro da lista. O que a
 * empresa não usa (Loja de Módulos e App do colaborador) não aparece.
 * O checklist do veículo NÃO está aqui: ele é só a trava do Meu dia (aparece no dia devido, é obrigatório e some
 * quando respondido). Se o envio dele for recusado, o motivo aparece em Sincronização, com as outras recusadas.
 */
export function PerfilTecnico({ perfilInicial, erroChecklist = null, pendentesChecklist = 0, dispensarErroChecklist }: {
  perfilInicial: PerfilInicial;
  /** O último envio do checklist do veículo recusado pelo servidor (vai para Sincronização) */
  erroChecklist?: string | null;
  /** A8 — envios do checklist do veículo ainda no aparelho (a faixa e o "Sair" contam) */
  pendentesChecklist?: number;
  /** A8 — "Entendi" no aviso da recusa do checklist */
  dispensarErroChecklist?: () => void;
}) {
  const vista = useVista();
  const sec = vista?.ver === "perfil" ? vista.sec : undefined;
  const checklist = { erro: erroChecklist, pendentes: pendentesChecklist, dispensar: dispensarErroChecklist };
  if (sec) {
    return (
      <div className={PILHA} data-vista="perfil" data-perfil-sub={sec}>
        {/* A13: em Primeiro acesso, com um passo aberto, o topo é o do passo e o voltar leva à lista */}
        {sec === "acesso"
          ? <TopoPrimeiroAcesso onVoltar={() => voltarPara({ ver: "perfil" })} />
          : <TopoSubtela voltar="Perfil" onVoltar={() => voltarPara({ ver: "perfil" })} titulo={TITULO_SECAO[sec]} />}
        <TelaDaSecao sec={sec} perfilInicial={perfilInicial} checklist={checklist} />
      </div>
    );
  }
  return <ListaPerfil perfilInicial={perfilInicial} checklist={checklist} />;
}

/** A12: o extrato é pedido de novo quando um envio do aparelho é confirmado (o "aguardando" passa a contar) */
function ComissoesDoApp() {
  const envios = useEnviosConfirmados();
  // C6 (auditoria 05/12): o "a receber" do Meu dia e do Perfil, nos termos do extrato
  return <div className="space-y-2" data-comissoes-app><p className="text-sm text-ink-muted" data-a-receber-explica>{MSG_A_RECEBER}</p><MinhasComissoes app recarregar={envios} /></div>;
}

/** A8 — o checklist do veículo (fila própria) como o Perfil precisa: o aviso da recusa e o que ainda não subiu */
interface ChecklistNoPerfil { erro: string | null; pendentes: number; dispensar?: () => void }

function TelaDaSecao({ sec, perfilInicial, checklist }: { sec: SecaoPerfil; perfilInicial: PerfilInicial; checklist: ChecklistNoPerfil }) {
  const { avatar, definirAvatar } = useTecnico();
  switch (sec) {
    case "comissoes": return <ComissoesDoApp />;
    case "pagamento": return <DadosPagamentoApp />;
    case "assinatura": return <MinhaAssinatura />;
    case "documentos": return <DocumentosApp />;
    case "avisos": return <TelaAvisos />;
    case "rota": return <PreferenciaRota />;
    case "sincronizacao": return <TelaSincronizacao checklist={checklist} />;
    // T1 (3): o porquê da localização (antes, o modal da faixa que ficava em todas as telas)
    case "localizacao": return <DetalhesLocalizacao />;
    // A13: a situação de cada item do primeiro acesso guiado (tocar abre o passo dele)
    case "acesso": return <TelaPrimeiroAcesso />;
    case "dados": return (
      // No app, tudo o que se toca em "Meus dados" tem pelo menos 44 px (a tela do painel é mais compacta)
      <div className={cn(PILHA, "[&_button]:min-h-[44px] [&_input]:min-h-[44px]")} data-meus-dados-app>
        <div className={cn(CARTAO, "p-2")}>
          {/* emailSomenteLeitura: o técnico não troca o próprio e-mail de login (perderia as OS dele) */}
          <PerfilClient initial={{ ...perfilInicial, avatar }} onAvatar={definirAvatar} emailSomenteLeitura semComissoes />
        </div>
        {/* Tela inicial do app (Meu dia ou Agenda; lib/inicio): da conta, não do aparelho — grava no servidor */}
        <div className={cn(CARTAO, "p-4 space-y-2")} data-tela-inicial-app>
          <h2 className="text-base font-semibold text-ink">Tela inicial</h2>
          <PreferenciaTelaInicial grande />
        </div>
      </div>
    );
  }
}

/** Notificações com o app fechado: o estado NESTE aparelho (null = ainda lendo; "desligado" = o servidor não tem push). */
function useEstadoPush(): EstadoPush | null {
  const [e, setE] = useState<EstadoPush | null>(null);
  useEffect(() => {
    let vivo = true;
    estadoDoAparelho().then((x) => { if (vivo) setE(x); }).catch(() => { if (vivo) setE({ situacao: "desligado" }); });
    return () => { vivo = false; };
  }, []);
  return e;
}
const ROTULO_PUSH: Record<EstadoPush["situacao"], string> = {
  ativo: "Ligados", inativo: "Desligados", bloqueado: "Bloqueados", "instalar-iphone": "Instalar o app", "sem-suporte": "Sem suporte", desligado: "Indisponíveis",
};

/** "Mais opções" aberto ou fechado nesta sessão do app (voltar de uma linha não fecha a lista) */
const CHAVE_MAIS_OPCOES = "frivo:perfil-mais-opcoes";
function lerMaisOpcoes(): boolean | null {
  try { const v = sessionStorage.getItem(CHAVE_MAIS_OPCOES); return v === null ? null : v === "1"; } catch { return null; }
}
function guardarMaisOpcoes(v: boolean) {
  try { sessionStorage.setItem(CHAVE_MAIS_OPCOES, v ? "1" : "0"); } catch { /* sem armazenamento: só nesta tela */ }
}

/** A equipe e o veículo (GET /api/tecnico/perfil), guardados no aparelho: sem sinal, abre com o que desceu da última vez */
function useVinculosDoPerfil(): VinculosDoPerfil | null {
  const { motor } = useTecnico();
  const [v, setV] = useState<VinculosDoPerfil | null>(null);
  useEffect(() => {
    if (!motor) return;
    let vivo = true;
    // Qualquer falha (sem sinal e nada guardado, erro do servidor): o Perfil abre do mesmo jeito, sem as duas linhas
    Promise.resolve().then(() => motor.baixarLista<VinculosDoPerfil>("perfil", "/api/tecnico/perfil"))
      .then((r) => { if (vivo && Array.isArray(r.dados?.equipes)) setV(r.dados); }).catch(() => {});
    return () => { vivo = false; };
  }, [motor]);
  return v;
}

function ListaPerfil({ perfilInicial, checklist }: { perfilInicial: PerfilInicial; checklist: ChecklistNoPerfil }) {
  const { estado: estadoMotor, usuario, config, avatar, rastreio } = useTecnico();
  // A8 (auditoria 05/12): a faixa e o "Sair com gravações" contam também o checklist do veículo
  const estado = comChecklistDoVeiculo(estadoMotor, checklist);
  const podeContar = usePermissoes().pode("estoque", "contar");
  const comissao = useTotaisComissao({ sempre: true });
  // N2 (decisão do Edione): com o lançamento desligado, a linha Despesas fica (a lista é só leitura: aprovação e reembolso)
  const despesas = useDespesasConhecidas({ baixar: true });
  const push = useEstadoPush();
  const nomeRota = useNomeAppRota();
  const cargo = perfilInicial.perfilNome || perfilInicial.cargo;
  const pendenteDespesas = despesas ? totalPendente(despesas) : 0;
  const primeiroAcesso = usePrimeiroAcessoNoPerfil();

  // C7 (auditoria 05/12) + N3: o Sair de um jeito só (sem sinal avisa; com gravações no aparelho, pergunta)
  const sair = useSair(estado);
  const vinculos = useVinculosDoPerfil();
  const equipes = vinculos ? textoEquipes(vinculos.equipes) : null;
  // "Mais opções" abre sozinho com algo pedindo atenção; o toque do técnico fica valendo até sair do app
  const alerta = !!primeiroAcesso?.alerta || (!!rastreio && !rastreio.desligado && rastreio.leitura === "sem-permissao");
  const [escolha, setEscolha] = useState<boolean | null>(lerMaisOpcoes);
  const mais = escolha ?? alerta;
  const alternarMais = (v: boolean) => { setEscolha(v); guardarMaisOpcoes(v); };

  return (
    <div className="space-y-4" data-vista="perfil">
      {/* Direção A: o cartão escuro do alto, só o essencial: quem é (foto, nome, cargo e empresa), a equipe e o veículo.
          P-24 (g4-28): sem o estado do aparelho, que o ícone do topo já mostra */}
      <section className="rounded-card bg-primary-800 text-white p-4 space-y-3" data-faixa-perfil>
        <div className="flex items-center gap-3">
          <span className="shrink-0" data-avatar-perfil data-com-foto={avatar ? "" : undefined}><AvatarTecnico nome={usuario.nome} fotoUrl={avatar} size={56} /></span>
          <span className="min-w-0 flex-1 space-y-1">
            <span className="block text-lg font-bold leading-tight truncate">{usuario.nome}</span>
            {/* Cargo e empresa separados por peso, sem "·" (docs/padrao-visual-app-tecnico.md, regra 6) */}
            <span className="flex gap-2 min-w-0 text-sm text-white/70" data-cargo-perfil>
              {cargo && <span className="shrink-0 font-semibold text-white" data-cargo>{cargo}</span>}
              {usuario.empresaNome && <span className="min-w-0 truncate" data-empresa>{usuario.empresaNome}</span>}
            </span>
          </span>
        </div>
        {/* Equipe e veículo, só leitura (quem muda é o escritório). Ainda sem a resposta: nada (não pisca "Sem equipe") */}
        {vinculos && (
          <dl className="border-t border-white/15 pt-3 space-y-2 text-sm" data-vinculos-perfil>
            <div className="flex items-baseline justify-between gap-3" data-equipe-perfil>
              <dt className="shrink-0 text-white/70">Equipe</dt>
              <dd className={cn("min-w-0 text-right break-words", equipes ? "font-semibold" : "text-white/60")}>{equipes ?? "Sem equipe"}</dd>
            </div>
            {vinculos.veiculo !== undefined && (
              <div className="flex items-baseline justify-between gap-3" data-veiculo-perfil>
                <dt className="shrink-0 text-white/70">Veículo</dt>
                <dd className="min-w-0 text-right break-words">
                  {vinculos.veiculo
                    ? <><span className="font-semibold tabular-nums" data-placa>{vinculos.veiculo.placa}</span>{vinculos.veiculo.modelo && <span className="ml-2 text-white/70">{vinculos.veiculo.modelo}</span>}</>
                    : <span className="text-white/60">Sem veículo</span>}
                </dd>
              </div>
            )}
          </dl>
        )}
      </section>

      {/* Quem também trabalha no escritório volta por aqui, sem sair da conta */}
      {usuario.escritorio && (
        <div className={CARTAO}><LinhaApp Icone={Building2} rotulo="Ir para o escritório" href="/dashboard" data-linha-perfil="escritorio" /></div>
      )}

      {/* O que a empresa enviou para assinar: fora do recolhido, porque alguém espera. Sem nada enviado, não aparece */}
      {usuario.documentos && (
        <div className={CARTAO}>
          <LinhaApp Icone={FileSignature} rotulo="Documentos" valor={usuario.documentos.paraAssinar ? `${usuario.documentos.paraAssinar} para assinar` : undefined}
            tom={usuario.documentos.paraAssinar ? "alerta" : "normal"} onClick={() => abrir("documentos")} data-linha-perfil="documentos" />
        </div>
      )}

      {/* O resto, recolhido: as mesmas linhas, com as mesmas regras de quando cada uma aparece. Abre sozinho quando uma
          delas pede atenção (primeiro acesso por terminar, localização bloqueada) */}
      <section className="space-y-3" data-mais-opcoes-perfil>
        <button type="button" onClick={() => alternarMais(!mais)} aria-expanded={mais} data-abrir-mais-opcoes
          className={cn(CARTAO, "w-full min-h-[52px] px-4 flex items-center justify-between gap-3 text-left font-semibold text-ink active:bg-surface-alt touch-target")}>
          <span>Mais opções</span>
          <ChevronDown className={cn("w-5 h-5 shrink-0 text-ink-subtle transition-transform", mais && "rotate-180")} aria-hidden />
        </button>
        <div className="space-y-5" hidden={!mais} data-lista-mais-opcoes>
          <GrupoApp titulo="Meu dinheiro" data-grupo-perfil="dinheiro">
            {comissao?.ativo && (
              <LinhaApp Icone={Percent} rotulo="Comissões" valor={formatarMoeda(aReceber(comissao))} legendaValor="a receber" onClick={() => abrir("comissoes")} data-linha-perfil="comissoes" />
            )}
            {/* Segunda rodada (decisão do Edione, 22/12): quem só consulta OS não lança despesa (a fila recusa): a linha some.
                Com o lançamento desligado pela empresa, fica (N2: as que já lançou, só para leitura) */}
            {usuario.podeGravar !== false && (
              <LinhaApp Icone={Receipt} rotulo="Despesas" valor={pendenteDespesas > 0 ? formatarMoeda(pendenteDespesas) : undefined} legendaValor={LEGENDA_DESPESAS_PENDENTES}
                onClick={() => irPara({ ver: "despesas" })} data-linha-perfil="despesas" data-minhas-despesas />
            )}

            {/* REEMBOLSO: para onde vai o reembolso das despesas (só leitura). O dado sensível só vai à tela ao abrir a dele */}
            {/* g4-38: a mesma condição do primeiro acesso (o Pix vale para o reembolso OU para a comissão) */}
            {(config.lancarDespesas || comissao?.ativo) && <LinhaApp Icone={Landmark} rotulo="Dados de pagamento" onClick={() => abrir("pagamento")} data-linha-perfil="pagamento" data-abrir-dados-pagamento />}
          </GrupoApp>

          {/* ESTOQUE-CONTAGEM: quem conta estoque abre as contagens dele daqui. Sem quem conte, o grupo some */}
          <GrupoApp titulo="Meu trabalho" data-grupo-perfil="trabalho">
            {podeContar && usuario.estoque !== false && <LinhaApp Icone={ClipboardCheck} rotulo="Inventário" href="/estoque/contagens" data-linha-perfil="contagem" data-contagens-app />}
          </GrupoApp>

          <GrupoApp titulo="Conta" data-grupo-perfil="conta">
            <LinhaApp Icone={UserRound} rotulo="Meus dados" onClick={() => abrir("dados")} data-linha-perfil="dados" />
            {/* A13: o primeiro acesso guiado, com o que falta (só com o guia ligado pela empresa) */}
            {primeiroAcesso && (
              <LinhaApp Icone={ListChecks} rotulo="Primeiro acesso" valor={primeiroAcesso.texto} tom={primeiroAcesso.alerta ? "alerta" : "normal"}
                onClick={() => abrir("acesso")} data-linha-perfil="acesso" />
            )}
            {/* T2 (22): a assinatura do colaborador, desenhada uma vez (vai no relatório, em "Executado por") */}
            <LinhaApp Icone={PenLine} rotulo="Minha assinatura" onClick={() => abrir("assinatura")} data-linha-perfil="assinatura" />
            {/* Avisos (notificações com o app fechado e "Escolher os avisos"): sempre com a linha dela, com o estado neste aparelho */}
            <LinhaApp Icone={Bell} rotulo="Avisos" valor={push ? ROTULO_PUSH[push.situacao] : undefined} onClick={() => abrir("avisos")} data-linha-perfil="avisos" />
            <LinhaApp Icone={Navigation} rotulo="App de rota" valor={nomeRota} onClick={() => abrir("rota")} data-linha-perfil="rota" />
            {/* T1 (3): só com o rastreamento ligado pela empresa (desligado, nada é lido) */}
            {rastreio && !rastreio.desligado && (
              <LinhaApp Icone={rastreio.leitura === "sem-permissao" ? MapPinOff : MapPin} rotulo="Localização" tom={rastreio.leitura === "sem-permissao" ? "alerta" : "normal"}
                valor={rastreio.leitura === "sem-permissao" ? "Bloqueada" : "Compartilhada"} onClick={() => abrir("localizacao")} data-linha-perfil="localizacao" />
            )}
            {/* P-24 (g4-28): o que subiu e o que não subiu. Sem valor: o estado fica só no ícone do topo */}
            <LinhaApp Icone={RefreshCw} rotulo="Sincronização" onClick={() => abrir("sincronizacao")} data-linha-perfil="sincronizacao" />
          </GrupoApp>
        </div>
      </section>

      <button type="button" onClick={sair} data-sair
        className="w-full mt-3 rounded-card border border-atrasado/20 bg-white text-atrasado py-3 font-semibold inline-flex items-center justify-center gap-2 touch-target">
        <LogOut className="w-4 h-4" aria-hidden /> Sair
      </button>
    </div>
  );
}

/** Perfil › Avisos: ativar neste aparelho, enviar teste e escolher os avisos. Sem push no servidor, diz isso. */
function TelaAvisos() {
  const push = useEstadoPush();
  if (push?.situacao === "desligado") {
    return (
      // Rótulo e valor, sem frase (docs/padrao-visual-app-tecnico.md, regra 1)
      <section className={cn(CARTAO, "p-4 flex items-center justify-between gap-3")} data-avisos-indisponiveis>
        <span className="text-sm font-semibold text-ink">Avisos com o app fechado</span>
        <span className="text-sm text-ink-muted">Indisponíveis</span>
      </section>
    );
  }
  // Exigido pela empresa, como instalar no iPhone e onde liberar (P-02: o cartão do Meu dia saiu; o passo a passo fica aqui)
  return <div className={PILHA}><PorqueDosAvisos /><NotificacoesAparelho modo="app" /></div>;
}

/** Perfil › Sincronização: o que está no aparelho, o "Sincronizar agora" e as gravações recusadas (com o porquê). */
const semSinalNoAparelho = () => typeof navigator !== "undefined" && navigator.onLine === false;
/** g4-32: o estado no alto da Sincronização; sincronizado leva a hora ("Sincronizado às 17:52") */
export const textoDoPainel = (situacao: EstadoSync["situacao"], texto: string, ultimoSync: number | null) =>
  situacao === "sincronizado" && ultimoSync ? `${texto} às ${horaBR(ultimoSync)}` : texto;

function TelaSincronizacao({ checklist }: { checklist: ChecklistNoPerfil }) {
  const erroChecklist = checklist.erro;
  const { motor, estado, config, armazenamento } = useTecnico();
  const [fila, setFila] = useState<OperacaoFila[]>([]);
  const [osDe, setOsDe] = useState<Record<string, string>>({});
  const [nomes, setNomes] = useState<NomesDaFila>({ equipamentos: {}, itens: {} });
  const [sincronizando, setSincronizando] = useState(false);
  useEffect(() => {
    if (!motor) return;
    motor.banco.fila().then(setFila);
    motor.banco.retratos().then((rs) => {
      setOsDe(Object.fromEntries(rs.map((r) => [r.atividadeId, [r.retrato.cartao.osNumero, config.exibirDadosCliente && r.retrato.cartao.cliente].filter(Boolean).join(" · ")])));
      setNomes(nomesDosRetratos(rs));
    });
  }, [motor, estado.versao, config.exibirDadosCliente]);

  // P-24: o estado do painel (ponto, rótulo e detalhe) conta o checklist do veículo, como o ícone do topo
  const doAparelho = comChecklistDoVeiculo(estado, checklist);
  const r = rotuloSync(doAparelho);
  const recusadas = fila.filter((o) => o.estado === "erro");
  const aEnviar = fila.filter((o) => o.estado === "pendente");
  const esperando = pendentesAgrupados(aEnviar, osDe);
  const totalAEnviar = aEnviar.length + checklist.pendentes;
  return (
    <div className={PILHA}>
      {/* O checklist do veículo que o servidor recusou: o motivo fica aqui, com as outras gravações que não subiram */}
      {erroChecklist && (
        <div className="rounded-card bg-atrasado-claro px-4 py-3 space-y-1" data-aviso-checklist-recusado>
          <p role="alert" className="text-sm text-atrasado-texto" data-erro-envio-checklist>Checklist do veículo: {erroChecklist}</p>
          {/* A8 (auditoria 05/12): o aviso sai quando o técnico leu (ou sozinho, no próximo envio que subir) */}
          {checklist.dispensar && (
            <button type="button" onClick={checklist.dispensar} className="text-sm font-semibold text-atrasado-texto underline underline-offset-2 touch-target" data-dispensar-erro-checklist>Entendi</button>
          )}
        </div>
      )}
      <section className={cn(CARTAO, "p-4 space-y-3")} data-painel-sync>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-ink">Este celular</h2>
          {/* A18: o mesmo ponto e rótulo da faixa do Perfil, sem pílula */}
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink" data-estado-sync-painel={doAparelho.situacao}>
            <span className={cn("w-2 h-2 shrink-0 rounded-full", PONTO_SYNC[doAparelho.situacao])} aria-hidden />{textoDoPainel(doAparelho.situacao, r.texto, doAparelho.ultimoSync)}
          </span>
        </div>
        {/* g4-32: sincronizado = uma linha só ("Sincronizado às 17:52"); nos outros estados, o porquê. O plural certo */}
        {/* O motivo das não enviadas está logo abaixo, nesta tela */}
        {doAparelho.situacao !== "sincronizado" && doAparelho.situacao !== "erro" && <p className="text-sm text-ink-muted" data-detalhe-sync>{r.detalhe}.</p>}
        {totalAEnviar > 0 && <p className="text-sm text-ink" data-total-a-enviar>{totalAEnviar === 1 ? "1 gravação a enviar." : `${totalAEnviar} gravações a enviar.`}</p>}
        {/* A19 (auditoria 05/12): o que está esperando, com o último erro (5xx, prazo…), em vez de só a contagem */}
        {(esperando.length > 0 || checklist.pendentes > 0) && (
          <ul className="divide-y divide-surface-border border-y border-surface-border" data-a-enviar>
            {checklist.pendentes > 0 && (
              <li className="py-2 text-sm" data-a-enviar-item="checklistVeiculo">
                <span className="font-semibold text-ink">Checklist do veículo{checklist.pendentes > 1 ? ` (${checklist.pendentes})` : ""}</span>
              </li>
            )}
            {esperando.map((g) => (
              <li key={g.chave} className="py-2 text-sm space-y-0.5" data-a-enviar-item={g.tipo}>
                <p className="font-semibold text-ink">{g.titulo}{g.n > 1 ? ` (${g.n})` : ""}</p>
                {g.erro && <p className="text-ink-muted" data-ultimo-erro>Última tentativa: {g.erro}</p>}
              </li>
            ))}
          </ul>
        )}
        {/* O navegador não protegeu o armazenamento e há coisa guardada: a dica que evita perder */}
        {armazenamento === "comum" && totalAEnviar > 0 && (
          <p className={LEGENDA} data-armazenamento-comum>Instale o app na tela inicial para o navegador não limpar o que está guardado.</p>
        )}
        {/* A18 (auditoria 05/12): sessão vencida — "Sincronizar agora" daria 401 de novo; a saída é entrar de novo */}
        {estado.situacao === "sessao" ? (
          <>
            <p className={LEGENDA} data-explica-entrar>{MSG_ENTRAR_DE_NOVO}</p>
            <button type="button" data-entrar-de-novo onClick={() => void sair(URL_ENTRAR_DE_NOVO)}
              className="w-full rounded-card bg-primary-600 text-white py-3 font-semibold inline-flex items-center justify-center gap-2 touch-target">
              <LogIn className="w-4 h-4" aria-hidden /> Entrar de novo
            </button>
          </>
        ) : (
          // g4-33: sem sinal no aparelho, apagado (o motor publica o estado quando o sinal cai e volta: a tela acompanha)
          <button type="button" disabled={!motor || sincronizando || semSinalNoAparelho()} data-sincronizar
            onClick={async () => { setSincronizando(true); await motor!.tentarDeNovo(); setSincronizando(false); }}
            className="w-full rounded-card bg-primary-600 text-white py-3 font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50 touch-target">
            <RefreshCw className={cn("w-4 h-4", sincronizando && "animate-spin")} aria-hidden /> Sincronizar agora
          </button>
        )}
      </section>
      {recusadas.length > 0 && (
        <section className="space-y-2" data-recusadas>
          <div className="px-1">
            <h2 className="text-base font-semibold text-atrasado-texto inline-flex items-center gap-1.5" data-titulo-recusadas><AlertTriangle className="w-4 h-4" aria-hidden /> Não enviadas</h2>
            <p className={LEGENDA}>Não aceitas pelo sistema.</p>
          </div>
          <ul className={PILHA}>
            {recusadas.map((o) => {
              const g = gravacaoRecusada(o, osDe, nomes);
              // OS cancelada (ou que saiu dele) com trabalho feito sem sinal: as que esperam esta não têm mais para onde ir
              // B6 (auditoria 05/12): a conta é a MESMA do descarte (fora o chat; sem OS, nenhuma)
              const esperam = queEsperam(fila, o).length;
              return (
                <li key={o.seq} className="rounded-card border border-atrasado/20 bg-atrasado-claro p-4 text-sm space-y-1" data-recusada={o.tipo}>
                  <p className="font-semibold text-ink" data-rotulo-recusada>{g.titulo}</p>
                  {g.trecho && <p className="text-ink-muted" data-trecho-recusada>{g.trecho}</p>}
                  <p className="text-atrasado-texto" data-motivo-recusada>{g.motivo}</p>
                  {o.tipo === "comentario" ? (
                    <p className={LEGENDA}>O serviço desta OS sobe normalmente. No Chat: Enviar sem OS, Trocar a OS ou Descartar.{" "}
                      <button type="button" className="font-semibold text-primary-700 underline touch-target" data-abrir-chat onClick={() => irPara({ ver: "chat" })}>Abrir o chat</button>
                    </p>
                  ) : o.atividadeId === SEM_OS
                    ? <p className={LEGENDA} data-recusada-sem-os>Não é de nenhuma OS: o resto sobe normalmente.</p>
                    : NAO_TRAVAM.has(o.tipo)
                    ? <p className={LEGENDA}>O resto do serviço desta OS sobe normalmente.</p>
                    : <p className={LEGENDA}>O resto desta OS espera esta. OS reaberta pelo escritório: Sincronizar agora.</p>}
                  <div className="flex flex-wrap gap-x-3">
                    {/* Item 15 (A26): o equipamento já conta em outra atividade da OS — entra de novo de propósito */}
                    {conflitosDaFila(o) && (
                      <button type="button" className="inline-flex items-center gap-1 text-xs font-semibold text-primary-700 touch-target" data-refazer-vinculo
                        onClick={() => void motor?.resolverConflito(o.seq!, "refazer")}>
                        Atender de novo (refazer)
                      </button>
                    )}
                    <button type="button" className="inline-flex items-center gap-1 text-xs font-semibold text-atrasado-texto touch-target"
                      onClick={async () => { if (await confirmar({ mensagem: "Descartar esta gravação? Ela não vai para o escritório.", perigo: true, confirmarTexto: "Descartar" })) await motor?.descartar(o.seq!); }}>
                      <Trash2 className="w-3.5 h-3.5" aria-hidden /> Descartar esta
                    </button>
                    {esperam > 0 && (
                      <button type="button" className="inline-flex items-center gap-1 text-xs font-semibold text-atrasado-texto touch-target" data-descartar-da-os
                        onClick={async () => { if (await confirmar({ mensagem: `Descartar esta e as ${esperam} que esperam por ela nesta OS? Nada disso vai para o escritório.`, perigo: true, confirmarTexto: "Descartar todas" })) await motor?.descartarDaAtividade(o.seq!); }}>
                        <Trash2 className="w-3.5 h-3.5" aria-hidden /> Descartar todas desta OS ({esperam + 1})
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
