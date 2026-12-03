"use client";

import { confirmar } from "@/components/ui/avisos";
import { useEffect, useState } from "react";
import { signOut } from "next-auth/react";
import { AlertTriangle, Car, ChevronDown, ClipboardCheck, LogOut, Percent, Receipt, RefreshCw, Trash2 } from "lucide-react";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { AvatarTecnico } from "@/components/ui/avatar-tecnico";
import { cn } from "@/lib/utils";
import { PerfilClient } from "@/components/perfil/perfil-client";
import { MinhasComissoes } from "@/components/perfil/minhas-comissoes";
import { rotuloSync } from "@/components/tecnico/indicador-sync";
import { irPara, useTecnico } from "@/components/tecnico/contexto";
import { PreferenciaRota } from "@/components/tecnico/rota";
import { DadosPagamentoApp } from "@/components/tecnico/dados-pagamento-app";
import { NotificacoesAparelho } from "@/components/push/notificacoes-aparelho";
import { PreferenciaTelaInicial } from "@/components/inicio/preferencia-tela-inicial";
import type { OperacaoFila } from "@/lib/tecnico/offline/tipos";
import { horaBR } from "@/lib/fuso";
import { NAO_TRAVAM } from "@/lib/tecnico/offline/trava";
import { motivoDaRecusa, rotuloMensagemDaFila } from "@/lib/tecnico/chat";
import { SEM_OS } from "@/lib/tecnico/despesas";

/** Como a gravação recusada aparece: o que é (a mensagem do chat diz qual) e o porquê. */
export function gravacaoRecusada(o: OperacaoFila, osDe: Record<string, string>): { titulo: string; motivo: string } {
  if (o.tipo === "comentario") {
    return { titulo: rotuloMensagemDaFila(o, osDe[o.atividadeId]), motivo: motivoDaRecusa(o.status ?? null, o.erro ?? null, o.atividadeId !== SEM_OS) };
  }
  return { titulo: `${ROTULO_OPERACAO[o.tipo] ?? o.tipo}${osDe[o.atividadeId] ? ` — ${osDe[o.atividadeId]}` : ""}`, motivo: o.erro ?? "" };
}

const ROTULO_OPERACAO: Record<string, string> = {
  iniciar: "Início do atendimento", avisoCliente: "A caminho / Cheguei", cadastrarEquipamento: "Equipamento cadastrado", resposta: "Resposta do checklist", audio: "Observação em áudio", tudoOk: "Tudo normal",
  foto: "Foto", fotoRemover: "Foto retirada", equipamento: "Equipamento atendido/observação", formulario: "Formulário",
  vincular: "Equipamento vinculado", scan: "QR Code lido", adicional: "Serviço extra", adicionalRemover: "Serviço extra retirado",
  adicionalFoto: "Foto do serviço extra", adicionalFotoRemover: "Foto do serviço extra retirada",
  fotoOs: "Foto do serviço", fotoOsRemover: "Foto do serviço retirada", fotoOsLegenda: "Legenda da foto do serviço", concluir: "Conclusão da atividade",
  material: "Material usado", materialRemover: "Material excluído", comentario: "Mensagem do chat", despesa: "Despesa de campo",
  despesaEditar: "Despesa corrigida", despesaExcluir: "Despesa excluída", fotoLegenda: "Legenda da foto", aceite: "Aceite do cliente",
  pausar: "Pausa da atividade", retomar: "Atividade retomada", naoConcluida: "Visita não concluída",
};

/**
 * Perfil do técnico, enxuto: sincronização (com o motivo das recusadas), checklist do veículo, Meus
 * dados e sair. Dentro de "Meus dados": dados pessoais, foto, SEGURANÇA (trocar a senha — o único
 * lugar do app) e as preferências do aparelho (app de rota). COM-1: "Minhas comissões" só quando a
 * empresa usa comissão (o mesmo extrato do Meu perfil do painel).
 */
export function PerfilTecnico({ perfilInicial, abrirComissoes = false }: {
  perfilInicial: React.ComponentProps<typeof PerfilClient>["initial"];
  /** Veio do card "Minhas comissões" do Meu dia: a seção aparece já aberta (também sem sinal — ele tem comissão) */
  abrirComissoes?: boolean;
}) {
  const { motor, estado, usuario, config, armazenamento, avatar, definirAvatar } = useTecnico();
  const podeContar = usePermissoes().pode("estoque", "contar");
  const [fila, setFila] = useState<OperacaoFila[]>([]);
  const [osDe, setOsDe] = useState<Record<string, string>>({});
  const [dados, setDados] = useState(false);
  const [sincronizando, setSincronizando] = useState(false);
  const [usaComissao, setUsaComissao] = useState(abrirComissoes);
  const [comissoesAbertas, setComissoesAbertas] = useState(abrirComissoes);
  useEffect(() => {
    let vivo = true;
    fetch("/api/perfil/comissoes?so=ativo").then((r) => (r.ok ? r.json() : null)).then((d) => { if (vivo && d?.ativo) setUsaComissao(true); }).catch(() => {});
    return () => { vivo = false; };
  }, []);
  useEffect(() => {
    if (!motor) return;
    motor.banco.fila().then(setFila);
    motor.banco.retratos().then((rs) => setOsDe(Object.fromEntries(rs.map((r) => [r.atividadeId, [r.retrato.cartao.osNumero, config.exibirDadosCliente && r.retrato.cartao.cliente].filter(Boolean).join(" · ")]))));
  }, [motor, estado.versao, config.exibirDadosCliente]);

  const r = rotuloSync(estado);
  const recusadas = fila.filter((o) => o.estado === "erro");
  const aEnviar = fila.filter((o) => o.estado === "pendente");

  async function sair() {
    if (estado.pendentes && !(await confirmar({
      titulo: "Sair com gravações no aparelho?",
      mensagem: `Há ${estado.pendentes} gravação(ões) no aparelho. Ficam guardadas e sobem na próxima entrada neste celular.`,
      confirmarTexto: "Sair mesmo assim", cancelarTexto: "Ficar",
    }))) return;
    await signOut({ callbackUrl: "/login" });
  }

  return (
    <div className="space-y-5" data-vista="perfil">
      <header className="flex items-center gap-3">
        <span data-avatar-perfil data-com-foto={avatar ? "" : undefined}><AvatarTecnico nome={usuario.nome} fotoUrl={avatar} size={48} /></span>
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-ink truncate">{usuario.nome}</h1>
          <p className="text-sm text-ink-muted truncate">{usuario.email} · {usuario.empresaNome}</p>
        </div>
      </header>

      <section className="bg-white rounded-card border border-surface-border p-4 space-y-3" data-painel-sync>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-ink">Sincronização</h2>
          <span className={cn("text-xs font-semibold rounded-full px-2.5 py-1", r.classe)}>{r.texto}</span>
        </div>
        <p className="text-sm text-ink-muted">{r.detalhe}.{estado.ultimoSync ? ` Última sincronização às ${horaBR(estado.ultimoSync)}.` : ""}</p>
        <p className="text-sm text-ink">{aEnviar.length ? `${aEnviar.length} gravação(ões) a enviar.` : "Nada esperando para enviar."}</p>
        {/* O navegador não protegeu o armazenamento e há coisa guardada: a dica que evita perder */}
        {armazenamento === "comum" && aEnviar.length > 0 && (
          <p className="text-xs text-ink-muted" data-armazenamento-comum>Instale o app na tela inicial para o navegador não limpar o que está guardado.</p>
        )}
        <button type="button" disabled={!motor || sincronizando} data-sincronizar
          onClick={async () => { setSincronizando(true); await motor!.tentarDeNovo(); setSincronizando(false); }}
          className="w-full rounded-card bg-primary-600 text-white py-3 font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50 touch-target">
          <RefreshCw className={cn("w-4 h-4", sincronizando && "animate-spin")} /> Sincronizar agora
        </button>
        {recusadas.length > 0 && (
          <div className="space-y-2" data-recusadas>
            <div>
              <p className="text-sm font-semibold text-atrasado-texto inline-flex items-center gap-1.5" data-titulo-recusadas><AlertTriangle className="w-4 h-4" /> Não enviadas</p>
              <p className="text-xs text-ink-muted">O sistema não aceitou estas gravações. Continuam guardadas no aparelho.</p>
            </div>
            <ul className="space-y-2">
              {recusadas.map((o) => {
                const g = gravacaoRecusada(o, osDe);
                return (
                <li key={o.seq} className="rounded-card border border-atrasado/20 bg-atrasado-claro p-3 text-sm space-y-1" data-recusada={o.tipo}>
                  <p className="font-semibold text-ink" data-rotulo-recusada>{g.titulo}</p>
                  <p className="text-atrasado-texto" data-motivo-recusada>{g.motivo}</p>
                  {o.tipo === "comentario" ? (
                    <p className="text-xs text-ink-muted">O serviço desta OS sobe normalmente. No Chat: Enviar sem OS, Trocar a OS ou Descartar.{" "}
                      <button type="button" className="font-semibold text-primary-700 underline" data-abrir-chat onClick={() => irPara({ ver: "chat" })}>Abrir o chat</button>
                    </p>
                  ) : NAO_TRAVAM.has(o.tipo)
                    ? <p className="text-xs text-ink-muted">O resto do serviço desta OS sobe normalmente.</p>
                    : <p className="text-xs text-ink-muted">As próximas gravações desta OS esperam esta. Reaberta pelo escritório? Toque em “Sincronizar agora”.</p>}
                  <button type="button" className="inline-flex items-center gap-1 text-xs font-semibold text-atrasado-texto py-1"
                    onClick={async () => { if (await confirmar({ mensagem: "Descartar esta gravação? Ela não vai para o escritório.", perigo: true, confirmarTexto: "Descartar" })) await motor?.descartar(o.seq!); }}>
                    <Trash2 className="w-3.5 h-3.5" /> Descartar esta
                  </button>
                  {(() => {
                    // OS cancelada (ou que saiu dele) com trabalho feito sem sinal: as que esperam esta não têm mais para onde ir
                    const esperam = NAO_TRAVAM.has(o.tipo) ? 0 : aEnviar.filter((q) => q.atividadeId === o.atividadeId && q.seq! > o.seq!).length;
                    if (!esperam) return null;
                    return (
                      <button type="button" className="ml-3 inline-flex items-center gap-1 text-xs font-semibold text-atrasado-texto py-1" data-descartar-da-os
                        onClick={async () => { if (await confirmar({ mensagem: `Descartar esta e as ${esperam} que esperam por ela nesta OS? Nada disso vai para o escritório.`, perigo: true, confirmarTexto: "Descartar todas" })) await motor?.descartarDaAtividade(o.atividadeId); }}>
                        <Trash2 className="w-3.5 h-3.5" /> Descartar todas desta OS ({esperam + 1})
                      </button>
                    );
                  })()}
                </li>
                );
              })}
            </ul>
          </div>
        )}
      </section>

      {/* Notificações com o app fechado (leva push; o bloco mora em components/push) */}
      <NotificacoesAparelho modo="app" />

      {config.lancarDespesas && (
        <button type="button" onClick={() => irPara({ ver: "despesas" })} data-minhas-despesas
          className="w-full flex items-center gap-3 bg-white rounded-card border border-surface-border p-4 font-semibold text-ink touch-target">
          <Receipt className="w-5 h-5 text-ink-muted" /> Minhas despesas
        </button>
      )}

      {/* REEMBOLSO: para onde vai o reembolso das despesas (só leitura; quem muda é o escritório). Fechado: o dado
          sensível só vai à tela (e ao servidor) quando o colaborador abre */}
      {config.lancarDespesas && <DadosPagamentoApp />}

      {usaComissao && (
        <section className="bg-white rounded-card border border-surface-border" data-comissoes-app>
          <button type="button" onClick={() => setComissoesAbertas((v) => !v)} aria-expanded={comissoesAbertas}
            className="w-full flex items-center justify-between p-4 font-semibold text-ink touch-target">
            <span className="flex items-center gap-3"><Percent className="w-5 h-5 text-ink-muted" /> Minhas comissões</span>
            <ChevronDown className={cn("w-5 h-5 transition-transform", comissoesAbertas && "rotate-180")} />
          </button>
          {comissoesAbertas && <div className="border-t border-surface-border p-3"><MinhasComissoes /></div>}
        </section>
      )}

      <a href="/veiculos/checklist" className="flex items-center gap-3 bg-white rounded-card border border-surface-border p-4 font-semibold text-ink touch-target">
        <Car className="w-5 h-5 text-ink-muted" /> Checklist do veículo
      </a>

      {/* ESTOQUE-CONTAGEM: quem conta estoque abre as contagens dele daqui */}
      {podeContar && (
        <a href="/estoque/contagens" className="flex items-center gap-3 bg-white rounded-card border border-surface-border p-4 font-semibold text-ink touch-target" data-contagens-app>
          <ClipboardCheck className="w-5 h-5 text-ink-muted" /> Contagem de estoque
        </a>
      )}

      <section className="bg-white rounded-card border border-surface-border">
        <button type="button" onClick={() => setDados((v) => !v)} aria-expanded={dados} className="w-full flex items-center justify-between p-4 font-semibold text-ink touch-target">
          Meus dados <ChevronDown className={cn("w-5 h-5 transition-transform", dados && "rotate-180")} />
        </button>
        {dados && (
          // No app, tudo o que se toca em "Meus dados" tem pelo menos 44 px (a tela do painel é mais compacta)
          <div className="border-t border-surface-border p-2 [&_button]:min-h-[44px] [&_input]:min-h-[44px]" data-meus-dados-app>
            {/* emailSomenteLeitura: o técnico não troca o próprio e-mail de login (perderia as OS dele) */}
            <PerfilClient initial={{ ...perfilInicial, avatar }} onAvatar={definirAvatar} emailSomenteLeitura semComissoes />
            {/* Preferência do aparelho (não é ação do dia a dia): fica aqui, fora da frente do Perfil */}
            <PreferenciaRota />
            {/* Tela inicial do app (Meu dia ou Agenda; lib/inicio): da conta, não do aparelho — grava no servidor */}
            <div className="border-t border-surface-border px-2 pt-4 pb-2 space-y-2" data-tela-inicial-app>
              <h3 className="text-sm font-semibold text-ink">Tela inicial</h3>
              <PreferenciaTelaInicial grande />
            </div>
          </div>
        )}
      </section>

      <button type="button" onClick={sair} className="w-full rounded-card border border-atrasado/20 bg-white text-atrasado py-3 font-semibold inline-flex items-center justify-center gap-2 touch-target">
        <LogOut className="w-4 h-4" /> Sair
      </button>
    </div>
  );
}
