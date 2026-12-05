"use client";

import { confirmar } from "@/components/ui/avisos";
import { useEffect, useState } from "react";
import { signOut } from "next-auth/react";
import { AlertTriangle, Bell, ChevronRight, ClipboardCheck, Landmark, LogOut, Navigation, Percent, Receipt, RefreshCw, Trash2, UserRound } from "lucide-react";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { AvatarTecnico } from "@/components/ui/avatar-tecnico";
import { cn, formatarMoeda } from "@/lib/utils";
import { PerfilClient } from "@/components/perfil/perfil-client";
import { MinhasComissoes } from "@/components/perfil/minhas-comissoes";
import { rotuloSync } from "@/components/tecnico/indicador-sync";
import { irPara, useTecnico, useVista, type SecaoPerfil } from "@/components/tecnico/contexto";
import { PreferenciaRota, useNomeAppRota } from "@/components/tecnico/rota";
import { DadosPagamentoApp } from "@/components/tecnico/dados-pagamento-app";
import { useTotaisComissao } from "@/components/tecnico/comissoes-do-dia";
import { totalPendente, useDespesasConhecidas } from "@/components/tecnico/despesas";
import { CARTAO, GrupoApp, LEGENDA, LinhaApp, PILHA, TopoSubtela } from "@/components/tecnico/grade";
import { NotificacoesAparelho } from "@/components/push/notificacoes-aparelho";
import { PreferenciaTelaInicial } from "@/components/inicio/preferencia-tela-inicial";
import type { OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";
import { toast } from "@/components/ui/avisos";
import { queEsperam, type EstadoSync } from "@/lib/tecnico/offline/motor";
import { PorqueDosAvisos } from "@/components/tecnico/primeiros-dias";
import { estadoDoAparelho, type EstadoPush } from "@/lib/push";
import { aReceber } from "@/lib/tecnico/comissao";
import { horaBR } from "@/lib/fuso";
import { NAO_TRAVAM } from "@/lib/tecnico/offline/trava";
import { motivoDaRecusa, rotuloMensagemDaFila } from "@/lib/tecnico/chat";
import { SEM_OS } from "@/lib/tecnico/despesas";

type PerfilInicial = React.ComponentProps<typeof PerfilClient>["initial"];

/**
 * C6 (auditoria 05/12): os mesmos termos das telas de detalhe — o "a receber" é a prevista + a liberada do extrato;
 * o total das despesas é o que está "aguardando aprovação" (o rótulo de cada linha da lista)
 */
export const MSG_A_RECEBER = "A receber = prevista + liberada.";
export const LEGENDA_DESPESAS_PENDENTES = "aguardando aprovação";

/** C7 (auditoria 05/12): sair pede o servidor — sem sinal, o aviso em vez de um toque que não faz nada */
export const MSG_SAIR_SEM_SINAL = "Sem sinal: tente sair de novo quando o sinal voltar. Nada foi perdido.";
export const semSinalParaSair = (situacao: string) => situacao === "offline" || (typeof navigator !== "undefined" && navigator.onLine === false);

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
export function gravacaoRecusada(o: OperacaoFila, osDe: Record<string, string>, nomes: NomesDaFila = { equipamentos: {}, itens: {} }): { titulo: string; motivo: string } {
  if (o.tipo === "comentario") {
    return { titulo: rotuloMensagemDaFila(o, osDe[o.atividadeId]), motivo: motivoDaRecusa(o.status ?? null, o.erro ?? null, o.atividadeId !== SEM_OS) };
  }
  const equipamento = "equipamentoId" in o && typeof o.equipamentoId === "string" ? nomes.equipamentos[o.equipamentoId] : undefined;
  const item = "itemId" in o && typeof o.itemId === "string" ? nomes.itens[o.itemId] : undefined;
  const oQue = [equipamento, item && `“${item}”`].filter(Boolean).join(" · ");
  const onde = o.atividadeId === SEM_OS ? "sem OS" : osDe[o.atividadeId];
  return { titulo: [ROTULO_OPERACAO[o.tipo] ?? o.tipo, oQue, onde].filter(Boolean).join(" — "), motivo: o.erro ?? "" };
}

const ROTULO_OPERACAO: Record<string, string> = {
  iniciar: "Início do atendimento", avisoCliente: "A caminho / Cheguei", cadastrarEquipamento: "Equipamento cadastrado", resposta: "Resposta do checklist", audio: "Observação em áudio", tudoOk: "Tudo normal",
  foto: "Foto", fotoRemover: "Foto retirada", equipamento: "Equipamento atendido/observação", formulario: "Formulário",
  vincular: "Equipamento vinculado", scan: "QR Code lido", adicional: "Serviço extra", adicionalRemover: "Serviço extra retirado",
  adicionalFoto: "Foto do serviço extra", adicionalFotoRemover: "Foto do serviço extra retirada",
  fotoOs: "Foto do serviço", fotoOsRemover: "Foto do serviço retirada", fotoOsLegenda: "Legenda da foto do serviço", concluir: "Conclusão da atividade",
  material: "Material usado", materialRemover: "Material excluído", comentario: "Mensagem do chat", despesa: "Despesa de campo",
  despesaEditar: "Despesa corrigida", despesaExcluir: "Despesa excluída", fotoLegenda: "Legenda da foto", aceite: "Confirmação do cliente", fotoChatEquipamento: "Equipamento da foto do chat",
  pausar: "Pausa da atividade", retomar: "Atividade retomada", naoConcluida: "Visita não concluída",
};

const TITULO_SECAO: Record<SecaoPerfil, string> = {
  comissoes: "Minhas comissões", pagamento: "Dados de pagamento", dados: "Meus dados", avisos: "Avisos", rota: "App de rota", sincronizacao: "Sincronização",
};
const abrir = (sec: SecaoPerfil) => irPara({ ver: "perfil", sec });
/** O ponto de cor do estado do aparelho na faixa do Perfil (a cor é só do estado) */
const PONTO_SYNC: Record<EstadoSync["situacao"], string> = {
  offline: "bg-previsto", sincronizando: "bg-acento", pendente: "bg-atencao", erro: "bg-atrasado", sessao: "bg-atrasado", sincronizado: "bg-success-600", recusado: "bg-atrasado",
};

/**
 * PERFIL do técnico: no alto, uma faixa só (foto, nome, cargo e o estado do aparelho); depois as linhas, em grupos —
 * Meu dinheiro (Comissões, Despesas, Dados de pagamento), Meu trabalho (Contagem de estoque, só para quem conta) e
 * Conta (Meus dados, Avisos, App de rota) — e o Sair, separado, no fim. Cada linha tem o mesmo desenho (ícone, rótulo,
 * valor curto à direita, seta) e abre a tela dela, com o voltar no alto: nada abre e fecha dentro da lista. O que a
 * empresa não usa (Loja de Módulos e App do colaborador) não aparece.
 * O checklist do veículo NÃO está aqui: ele é só a trava do Meu dia (aparece no dia devido, é obrigatório e some
 * quando respondido). Se o envio dele for recusado, o motivo aparece em Sincronização, com as outras recusadas.
 */
export function PerfilTecnico({ perfilInicial, erroChecklist = null }: {
  perfilInicial: PerfilInicial;
  /** O último envio do checklist do veículo recusado pelo servidor (vai para Sincronização) */
  erroChecklist?: string | null;
}) {
  const vista = useVista();
  const sec = vista?.ver === "perfil" ? vista.sec : undefined;
  if (sec) {
    return (
      <div className={PILHA} data-vista="perfil" data-perfil-sub={sec}>
        <TopoSubtela voltar="Perfil" onVoltar={() => irPara({ ver: "perfil" })} titulo={TITULO_SECAO[sec]} />
        <TelaDaSecao sec={sec} perfilInicial={perfilInicial} erroChecklist={erroChecklist} />
      </div>
    );
  }
  return <ListaPerfil perfilInicial={perfilInicial} />;
}

function TelaDaSecao({ sec, perfilInicial, erroChecklist }: { sec: SecaoPerfil; perfilInicial: PerfilInicial; erroChecklist: string | null }) {
  const { avatar, definirAvatar } = useTecnico();
  switch (sec) {
    // C6 (auditoria 05/12): o "a receber" do Meu dia e do Perfil, nos termos do extrato
    case "comissoes": return <div className="space-y-2" data-comissoes-app><p className="text-sm text-ink-muted" data-a-receber-explica>{MSG_A_RECEBER}</p><MinhasComissoes /></div>;
    case "pagamento": return <DadosPagamentoApp />;
    case "avisos": return <TelaAvisos />;
    case "rota": return <PreferenciaRota />;
    case "sincronizacao": return <TelaSincronizacao erroChecklist={erroChecklist} />;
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

function ListaPerfil({ perfilInicial }: { perfilInicial: PerfilInicial }) {
  const { estado, usuario, config, avatar } = useTecnico();
  const podeContar = usePermissoes().pode("estoque", "contar");
  const comissao = useTotaisComissao();
  const despesas = useDespesasConhecidas({ baixar: config.lancarDespesas });
  const push = useEstadoPush();
  const nomeRota = useNomeAppRota();
  const r = rotuloSync(estado);
  const cargo = perfilInicial.perfilNome || perfilInicial.cargo;
  const pendenteDespesas = despesas ? totalPendente(despesas) : 0;

  async function sair() {
    // C7 (auditoria 05/12): sem sinal, o Sair falhava sem retorno nenhum — agora diz o que fazer (antes de perguntar)
    if (semSinalParaSair(estado.situacao)) { toast(MSG_SAIR_SEM_SINAL, "info"); return; }
    if (estado.pendentes && !(await confirmar({
      titulo: "Sair com gravações no aparelho?",
      mensagem: `Há ${estado.pendentes} gravação(ões) no aparelho. Ficam guardadas e sobem na próxima entrada neste celular.`,
      confirmarTexto: "Sair mesmo assim", cancelarTexto: "Ficar",
    }))) return;
    try { await signOut({ callbackUrl: "/login" }); }
    catch { toast(MSG_SAIR_SEM_SINAL, "info"); }
  }

  return (
    <div className="space-y-5" data-vista="perfil">
      {/* A faixa do alto: quem é e o estado do aparelho. Tocar abre a Sincronização (o que subiu e o que não subiu) */}
      <button type="button" onClick={() => abrir("sincronizacao")} className={cn(CARTAO, "w-full p-4 flex items-center gap-3 text-left active:bg-surface-alt touch-target")} data-faixa-perfil>
        <span className="shrink-0" data-avatar-perfil data-com-foto={avatar ? "" : undefined}><AvatarTecnico nome={usuario.nome} fotoUrl={avatar} size={56} /></span>
        <span className="min-w-0 flex-1 space-y-1">
          <span className="block text-lg font-bold text-ink leading-tight truncate">{usuario.nome}</span>
          {/* Cargo e empresa separados por peso, sem "·" (docs/padrao-visual-app-tecnico.md, regra 6) */}
          <span className={cn("flex gap-2 min-w-0", LEGENDA)} data-cargo-perfil>
            {cargo && <span className="shrink-0 font-semibold text-ink" data-cargo>{cargo}</span>}
            {usuario.empresaNome && <span className="min-w-0 truncate" data-empresa>{usuario.empresaNome}</span>}
          </span>
          {/* O estado do aparelho: ponto de cor e rótulo em texto simples (sem pílula; regra 3) */}
          <span className="flex items-center gap-1.5 min-w-0 text-xs font-semibold text-ink" data-estado-aparelho={estado.situacao}>
            <span className={cn("w-2 h-2 shrink-0 rounded-full", PONTO_SYNC[estado.situacao])} aria-hidden data-ponto-estado />
            <span className="truncate">{r.texto}</span>
            {estado.situacao === "sincronizado" && estado.ultimoSync && <span className="shrink-0 font-normal text-ink-muted" data-hora-sync>{horaBR(estado.ultimoSync)}</span>}
          </span>
        </span>
        <ChevronRight className="w-5 h-5 shrink-0 text-ink-subtle" aria-hidden />
      </button>

      <GrupoApp titulo="Meu dinheiro" data-grupo-perfil="dinheiro">
        {comissao?.ativo && (
          <LinhaApp Icone={Percent} rotulo="Comissões" valor={formatarMoeda(aReceber(comissao))} legendaValor="a receber" onClick={() => abrir("comissoes")} data-linha-perfil="comissoes" />
        )}
        {config.lancarDespesas && (
          <LinhaApp Icone={Receipt} rotulo="Despesas" valor={pendenteDespesas > 0 ? formatarMoeda(pendenteDespesas) : undefined} legendaValor={LEGENDA_DESPESAS_PENDENTES}
            onClick={() => irPara({ ver: "despesas" })} data-linha-perfil="despesas" data-minhas-despesas />
        )}
        {/* REEMBOLSO: para onde vai o reembolso das despesas (só leitura). O dado sensível só vai à tela ao abrir a dele */}
        {config.lancarDespesas && <LinhaApp Icone={Landmark} rotulo="Dados de pagamento" onClick={() => abrir("pagamento")} data-linha-perfil="pagamento" data-abrir-dados-pagamento />}
      </GrupoApp>

      {/* ESTOQUE-CONTAGEM: quem conta estoque abre as contagens dele daqui. Sem quem conte, o grupo some */}
      <GrupoApp titulo="Meu trabalho" data-grupo-perfil="trabalho">
        {podeContar && usuario.estoque !== false && <LinhaApp Icone={ClipboardCheck} rotulo="Contagem de estoque" href="/estoque/contagens" data-linha-perfil="contagem" data-contagens-app />}
      </GrupoApp>

      <GrupoApp titulo="Conta" data-grupo-perfil="conta">
        <LinhaApp Icone={UserRound} rotulo="Meus dados" onClick={() => abrir("dados")} data-linha-perfil="dados" />
        {/* Avisos (notificações com o app fechado e "Escolher os avisos"): sempre com a linha dela, com o estado neste aparelho */}
        <LinhaApp Icone={Bell} rotulo="Avisos" valor={push ? ROTULO_PUSH[push.situacao] : undefined} onClick={() => abrir("avisos")} data-linha-perfil="avisos" />
        <LinhaApp Icone={Navigation} rotulo="App de rota" valor={nomeRota} onClick={() => abrir("rota")} data-linha-perfil="rota" />
      </GrupoApp>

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
  // O porquê da faixa do Meu dia (exigido pela empresa, como instalar no iPhone, onde liberar) fica aqui
  return <div className={PILHA}><PorqueDosAvisos /><NotificacoesAparelho modo="app" /></div>;
}

/** Perfil › Sincronização: o que está no aparelho, o "Sincronizar agora" e as gravações recusadas (com o porquê). */
function TelaSincronizacao({ erroChecklist }: { erroChecklist: string | null }) {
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

  const r = rotuloSync(estado);
  const recusadas = fila.filter((o) => o.estado === "erro");
  const aEnviar = fila.filter((o) => o.estado === "pendente");
  return (
    <div className={PILHA}>
      {/* O checklist do veículo que o servidor recusou: o motivo fica aqui, com as outras gravações que não subiram */}
      {erroChecklist && (
        <p role="alert" className="rounded-card bg-atencao-claro px-4 py-3 text-sm text-atencao-texto" data-erro-envio-checklist>Checklist do veículo: {erroChecklist}</p>
      )}
      <section className={cn(CARTAO, "p-4 space-y-3")} data-painel-sync>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-ink">Este aparelho</h2>
          <span className={cn("text-xs font-semibold rounded-full px-2.5 py-1", r.classe)}>{r.texto}</span>
        </div>
        <p className="text-sm text-ink-muted">{r.detalhe}.{estado.ultimoSync ? ` Última sincronização às ${horaBR(estado.ultimoSync)}.` : ""}</p>
        <p className="text-sm text-ink">{aEnviar.length ? `${aEnviar.length} gravação(ões) a enviar.` : "Nada esperando para enviar."}</p>
        {/* O navegador não protegeu o armazenamento e há coisa guardada: a dica que evita perder */}
        {armazenamento === "comum" && aEnviar.length > 0 && (
          <p className={LEGENDA} data-armazenamento-comum>Instale o app na tela inicial para o navegador não limpar o que está guardado.</p>
        )}
        <button type="button" disabled={!motor || sincronizando} data-sincronizar
          onClick={async () => { setSincronizando(true); await motor!.tentarDeNovo(); setSincronizando(false); }}
          className="w-full rounded-card bg-primary-600 text-white py-3 font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50 touch-target">
          <RefreshCw className={cn("w-4 h-4", sincronizando && "animate-spin")} aria-hidden /> Sincronizar agora
        </button>
      </section>
      {recusadas.length > 0 && (
        <section className="space-y-2" data-recusadas>
          <div className="px-1">
            <h2 className="text-base font-semibold text-atrasado-texto inline-flex items-center gap-1.5" data-titulo-recusadas><AlertTriangle className="w-4 h-4" aria-hidden /> Não enviadas</h2>
            <p className={LEGENDA}>O sistema não aceitou estas gravações. Continuam guardadas no aparelho.</p>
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
                  <p className="text-atrasado-texto" data-motivo-recusada>{g.motivo}</p>
                  {o.tipo === "comentario" ? (
                    <p className={LEGENDA}>O serviço desta OS sobe normalmente. No Chat: Enviar sem OS, Trocar a OS ou Descartar.{" "}
                      <button type="button" className="font-semibold text-primary-700 underline touch-target" data-abrir-chat onClick={() => irPara({ ver: "chat" })}>Abrir o chat</button>
                    </p>
                  ) : o.atividadeId === SEM_OS
                    ? <p className={LEGENDA} data-recusada-sem-os>Não é de nenhuma OS: o resto sobe normalmente.</p>
                    : NAO_TRAVAM.has(o.tipo)
                    ? <p className={LEGENDA}>O resto do serviço desta OS sobe normalmente.</p>
                    : <p className={LEGENDA}>As próximas gravações desta OS esperam esta. Reaberta pelo escritório? Toque em “Sincronizar agora”.</p>}
                  <div className="flex flex-wrap gap-x-3">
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
