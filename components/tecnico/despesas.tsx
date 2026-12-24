"use client";

import { agoraMs } from "@/lib/tecnico/relogio";
import { useEffect, useMemo, useRef, useState } from "react";
import { AvisoRascunho, useRascunhoGuardado } from "@/components/tecnico/rascunho-guardado";
import { Receipt, Plus, Loader2, Pencil, Trash2 } from "lucide-react";
import { BARRA_DIVIDIDA, CARTAO, TopoSubtela } from "@/components/tecnico/grade";
import { PontoEstado } from "@/components/tecnico/estado-linha";
import type { TomLinha } from "@/lib/tecnico/linha-os";
import { cn, formatarMoeda } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import { InputData } from "@/components/ui/input-data";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Dica } from "@/components/ui/dica";
import { confirmar, toast } from "@/components/ui/avisos";
import { CamposVeiculoDespesa, litrosErrados } from "@/components/veiculos/campos-veiculo-despesa";
import { lerLitros, litrosParaCampo, pedeLitros, pedeVeiculo, textoLitros, veiculoDoDia, type VeiculosDaDespesa } from "@/lib/execucao/veiculo-despesa";
import { BotaoDitar, Miniatura } from "@/components/tecnico/captura";
import { BotaoCamera, type PassoFoto } from "@/components/tecnico/camera-sequencia";
import { irPara, useTecnico, voltarPara } from "@/components/tecnico/contexto";
import { novoClientId } from "@/lib/tecnico/offline/motor";
import { chaveDiaBR } from "@/lib/fuso";
import {
  CATEGORIAS_DESPESA, dataDespesaValida, DESCRICAO_MAX, lerValor, NOME_CATEGORIA, podeCorrigirDespesa, podeReenviarDespesa, ROTULO_DESPESAS_SO_LEITURA, ROTULO_SITUACAO, SEM_OS, VALOR_MAX,
  FORMAS_PAGAMENTO_APP, formaDaDespesa, meioGravado, type FormaPagamentoApp, type MeioDespesa,
  type CategoriaDespesa, type DadosDespesa, type DespesaTela, type EdicaoDespesa, type Pagamento, type SituacaoDespesa,
  faltaNaDespesa, textoFaltaDespesa, avisoDaExclusao,
} from "@/lib/tecnico/despesas";
import type { CartaoTela, OperacaoFila } from "@/lib/tecnico/offline/tipos";
import { avisoDoLimite, excessoDoLimite, MSG_EXIGE_OS } from "@/lib/reembolso/config";
import type { ConfigApp } from "@/lib/tecnico/config-app";
import { MSG_SEM_ESPACO } from "@/lib/tecnico/offline/armazenamento";
import { PrimeiraVez } from "@/components/ui/sem-dado";

/** A5 (auditoria 05/12): o caminho para lançar quando a empresa pede a OS em toda despesa */
export const CAMINHO_DESPESA_DA_OS = "Na OS: Mais ações › Lançar despesa desta OS.";
/** g4-16: com "exige OS", Minhas despesas não tem o "Lançar despesa" (sem OS não lança): diz onde lançar */
export const MSG_LANCE_PELA_OS = "Lance a despesa pela OS.";

/**
 * g4-16: a OS do dia para lançar a despesa (com "exige OS"): a em andamento; sem ela, a próxima do dia ainda por fazer.
 * A lista é a do Meu dia guardada no aparelho (abre sem sinal). Nenhuma: null.
 */
export function osParaDespesa(lista: { atividades?: CartaoTela[]; anteriores?: CartaoTela[] } | null | undefined): CartaoTela | null {
  const todas = [...(lista?.anteriores ?? []), ...(lista?.atividades ?? [])];
  return todas.find((c) => c.status === "EM_ANDAMENTO") ?? todas.find((c) => !["CONCLUIDA", "CANCELADA"].includes(c.status)) ?? null;
}

/** A dica de "Minhas despesas" (o "?" do topo) */
/** g4-25 e g4-27: curta; os 90 dias da lista ficam aqui, e não no vazio */
export const DICA_DESPESAS = "Paga do próprio bolso vira reembolso depois da aprovação do escritório. Até a decisão, pode ser corrigida ou excluída; recusada, pode ser corrigida e reenviada.";
/** N2: com o lançamento desligado, a dica diz o que a tela ainda mostra */
export const DICA_DESPESAS_SO_LEITURA = "A empresa desligou o lançamento de despesas pelo app. Aqui ficam as já lançadas, com a aprovação do escritório e o reembolso.";

/** O estado da despesa no tom da linha (o mesmo ponto e texto do Meu dia): esperando = andamento, decidida = concluída */
const TOM_SITUACAO: Record<SituacaoDespesa | "NAO_ENVIADA", TomLinha> = {
  // A18: esperando a decisão do escritório é cinza (o âmbar é do prazo; o verde, do aprovado)
  PENDENTE: "neutra", APROVADA: "concluida", REEMBOLSADA: "concluida", RECUSADA: "atrasada", NAO_ENVIADA: "atrasada",
};
/** g4-20: na linha da lista, o pagamento curto (no formulário fica o nome inteiro, para escolher) */
export const PAGAMENTO_NA_LISTA: Record<Pagamento, string> = { PROPRIO: "Do meu bolso", EMPRESA: "Da empresa" };
/** Paga pela empresa, com o meio que o técnico marcou: "Dinheiro da empresa" / "Cartão da empresa" (sem: "Da empresa") */
export function pagamentoNaLista(p: Pagamento, meio?: MeioDespesa | null): string {
  if (p === "EMPRESA" && meio) return meio === "CARTAO" ? "Cartão da empresa" : "Dinheiro da empresa";
  return PAGAMENTO_NA_LISTA[p];
}
const ACAO_DESPESA ="flex-1 min-w-0 min-h-[44px] px-2 text-sm font-semibold text-ink inline-flex items-center justify-center gap-1.5 active:bg-surface-alt touch-target";
const dataBR = (dia: string) => dia.split("-").reverse().join("/");

/** O que ainda está no aparelho vira linha "no aparelho" (some quando a lista do servidor já tem o mesmo clientId). */
export function despesasDoAparelho(fila: OperacaoFila[], servidor: DespesaTela[]): DespesaTela[] {
  const ja = new Set(servidor.map((d) => d.clientId));
  return fila.flatMap((o) => {
    if (o.tipo !== "despesa" || ja.has(o.dados.clientId)) return [];
    const d = o.dados;
    return [{
      id: null, clientId: d.clientId, categoria: d.categoria, valor: d.valor, data: d.data, pagamento: d.pagamento, meio: meioGravado(d.pagamento, d.meio), descricao: d.descricao ?? null,
      litros: d.litros, veiculoId: d.veiculoId,
      osNumero: null, situacao: "PENDENTE" as const, motivoRecusa: null, pendente: true, fotoLocal: d.foto, atividadeFila: o.atividadeId,
      ...(o.estado === "erro" && { erroEnvio: o.erro ?? "O escritório não recebeu. Tente de novo." }),
    }];
  });
}

/**
 * D7 — "Minhas despesas" como fica com o que está na fila: as do aparelho + as do servidor, com as correções e as
 * exclusões aplicadas na ordem (também sem sinal). A correção/exclusão que o servidor recusou não se aplica: a linha
 * mostra o motivo (ex.: o escritório já tinha decidido).
 */
export function minhasDespesas(fila: OperacaoFila[], servidor: DespesaTela[]): DespesaTela[] {
  let lista = [...despesasDoAparelho(fila, servidor), ...servidor];
  for (const o of [...fila].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0))) {
    if (o.tipo !== "despesaEditar" && o.tipo !== "despesaExcluir" && o.tipo !== "despesaReenviar") continue;
    const alvo = o.dados.clientId;
    if (o.estado === "erro") {
      const erro = o.tipo === "despesaReenviar" ? `Reenvio não enviado: ${o.erro ?? "recusado pelo servidor."}`
        : `${o.tipo === "despesaExcluir" ? "Exclusão" : "Correção"} não enviada: ${o.erro ?? "recusada pelo servidor."}`;
      lista = lista.map((d) => (d.clientId === alvo ? { ...d, erroCorrecao: erro } : d));
      continue;
    }
    // Já foi enviada e a lista do servidor já reflete: aplicar de novo não muda nada
    const noAparelho = o.estado !== "enviada";
    if (o.tipo === "despesaExcluir") { lista = lista.filter((d) => d.clientId !== alvo); continue; }
    const e = o.dados;
    // P-23: o reenvio ainda no aparelho já vale como "a decidir" na tela (o motivo da recusa sai da linha; o servidor
    // guarda a recusa no histórico). Enviado, vale a situação que o servidor mandar (o escritório pode recusar de novo)
    const reenvio = o.tipo === "despesaReenviar";
    lista = lista.map((d) => (d.clientId !== alvo ? d : {
      ...d, categoria: e.categoria, valor: e.valor, data: e.data, pagamento: e.pagamento,
      // a correção do app de antes não manda o meio: continuando paga pela empresa, fica o que já estava (como no servidor)
      meio: meioGravado(e.pagamento, e.meio ?? (d.pagamento === "EMPRESA" ? d.meio : null)), descricao: (e.descricao ?? "").trim() || null,
      litros: pedeLitros(e.categoria) ? (e.litros === undefined ? d.litros : e.litros) : null,
      ...(!pedeVeiculo(e.categoria) ? { veiculoId: null, veiculo: null } : e.veiculoId !== undefined && e.veiculoId !== d.veiculoId ? { veiculoId: e.veiculoId, veiculo: null } : {}),
      ...(e.foto && { fotoLocal: e.foto }),
      ...(noAparelho && (reenvio ? { reenviadaNoAparelho: true, situacao: "PENDENTE" as const, motivoRecusa: null } : { corrigidaNoAparelho: true })),
    }));
  }
  return lista;
}

/**
 * REEMBOLSO — o que o colaborador já lançou na MESMA categoria e no MESMO dia (as não recusadas, servidor + aparelho),
 * sem a que está sendo corrigida: é o "do dia" do limite por dia da política da empresa.
 */
export function somaDoDia(lista: readonly DespesaTela[], categoria: CategoriaDespesa, data: string, excetoClientId?: string): number {
  const cent = lista.filter((d) => d.categoria === categoria && d.data === data && d.situacao !== "RECUSADA" && !d.erroEnvio && d.clientId !== excetoClientId)
    .reduce((t, d) => t + Math.round(d.valor * 100), 0);
  return cent / 100;
}

/** Perfil › Despesas: quanto ainda espera a decisão do escritório (servidor + aparelho; a que não subiu não conta). */
export function totalPendente(lista: readonly DespesaTela[]): number {
  return lista.filter((d) => d.situacao === "PENDENTE" && !d.erroEnvio).reduce((t, d) => t + Math.round(d.valor * 100), 0) / 100;
}

/**
 * As despesas que o aparelho já conhece (a cópia guardada + a fila), também sem sinal. null = ainda lendo.
 * `baixar`: com sinal, traz a lista do servidor uma vez (e guarda no aparelho) — o Perfil mostra o pendente sem
 * precisar abrir "Minhas despesas" antes.
 */
export function useDespesasConhecidas({ baixar = false }: { baixar?: boolean } = {}): DespesaTela[] | null {
  const { motor, estado } = useTecnico();
  const [conhecidas, setConhecidas] = useState<DespesaTela[] | null>(null);
  const [baixou, setBaixou] = useState(0);
  useEffect(() => {
    if (!motor || !baixar) return;
    let vivo = true;
    // Dentro de uma promessa: qualquer falha (sem sinal, aparelho sem banco) só deixa a cópia como está — o Perfil nunca cai por isso
    void Promise.resolve().then(() => motor.baixarLista("despesas", "/api/tecnico/despesas"))
      .then(() => { if (vivo) setBaixou((n) => n + 1); }).catch(() => { /* sem sinal: fica a cópia */ });
    return () => { vivo = false; };
  }, [motor, baixar]);
  useEffect(() => {
    if (!motor) return;
    let vivo = true;
    void Promise.all([
      Promise.resolve().then(() => motor.banco.ler<{ dados: { despesas?: DespesaTela[] } }>("despesas")).catch(() => null),
      Promise.resolve().then(() => motor.banco.fila()).catch(() => [] as OperacaoFila[]),
    ])
      .then(([guardada, f]) => { if (vivo) setConhecidas(minhasDespesas(f, guardada?.dados?.despesas ?? [])); });
    return () => { vivo = false; };
  }, [motor, estado.versao, baixou]);
  return conhecidas;
}

/** Os veículos da empresa e o de cada dia do colaborador: vêm com o Meu dia guardado no aparelho, então valem sem sinal */
function useVeiculosDoAparelho(): VeiculosDaDespesa | null {
  const { motor, estado } = useTecnico();
  const [veiculos, setVeiculos] = useState<VeiculosDaDespesa | null>(null);
  useEffect(() => {
    if (!motor) return;
    let vivo = true;
    void Promise.resolve().then(() => motor.banco.ler<{ dados: { veiculosDespesa?: VeiculosDaDespesa | null } }>("meuDia"))
      .then((g) => { if (vivo) setVeiculos(g?.dados?.veiculosDespesa ?? null); }).catch(() => undefined);
    return () => { vivo = false; };
  }, [motor, estado.versao]);
  return veiculos;
}

/** "Minhas despesas": as do colaborador (servidor + o que está no aparelho) e o botão de lançar. */
export function VistaDespesas() {
  const { motor, estado, config, usuario } = useTecnico();
  const [servidor, setServidor] = useState<DespesaTela[] | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [fila, setFila] = useState<OperacaoFila[]>([]);
  const [lancando, setLancando] = useState(false);
  const [corrigindo, setCorrigindo] = useState<DespesaTela | null>(null);
  // P-23: a recusada aberta para corrigir e reenviar
  const [reenviando, setReenviando] = useState<DespesaTela | null>(null);
  // g4-26: a lista do servidor é buscada ao abrir e de novo só quando uma despesa (lançada, corrigida ou excluída) sobe —
  // antes, a cada mudança da fila (2 idas iguais já na abertura)
  const [recarga, setRecarga] = useState(0);
  const despesasVistas = useRef<{ noAparelho: number; enviadas: number } | null>(null);
  useEffect(() => {
    if (!motor) return;
    let vivo = true;
    void motor.baixarLista<{ despesas: DespesaTela[]; aviso?: string }>("despesas", "/api/tecnico/despesas").then((r) => {
      if (!vivo) return;
      setServidor(r.dados?.despesas ?? []); setAviso(r.dados?.aviso ?? null);
    });
    return () => { vivo = false; };
  }, [motor, recarga]);
  useEffect(() => {
    motor?.banco.fila().then((f) => {
      setFila(f);
      // Subiu (a despesa sem OS sai da fila ao subir; a da OS fica como enviada) ou foi descartada: a lista muda
      const daDespesa = f.filter((o) => o.tipo.startsWith("despesa"));
      const agora = { noAparelho: daDespesa.filter((o) => o.estado !== "enviada").length, enviadas: daDespesa.filter((o) => o.estado === "enviada").length };
      const antes = despesasVistas.current;
      if (antes && (agora.noAparelho < antes.noAparelho || agora.enviadas > antes.enviadas)) setRecarga((n) => n + 1);
      despesasVistas.current = agora;
    });
  }, [motor, estado.versao]);
  const lista = useMemo(() => minhasDespesas(fila, servidor ?? []), [fila, servidor]);
  const veiculos = useVeiculosDoAparelho();
  const placaDe = (d: DespesaTela) => d.veiculo ?? veiculos?.lista.find((v) => v.id === d.veiculoId)?.placa;
  // N2 (decisão do Edione): lançamento desligado = só leitura (vê situação, aprovação e reembolso; sem Lançar, Corrigir e Excluir).
  // Segunda rodada (22/12): quem só consulta OS também (a fila recusa as despesas dele: o que o servidor recusa não aparece)
  const soLeitura = !config.lancarDespesas || !usuario.podeGravar;
  // g4-16: a empresa pede a OS em toda despesa: aqui (fora de OS) não há "Lançar"; o atalho leva à OS do dia
  const exigeOs = config.politicaDespesas.exigeOs;
  const [osDoDia, setOsDoDia] = useState<CartaoTela | null>(null);
  useEffect(() => {
    if (!motor || !exigeOs) return;
    let vivo = true;
    void motor.banco.ler<{ dados: { atividades?: CartaoTela[]; anteriores?: CartaoTela[] } }>("meuDia")
      .then((g) => { if (vivo) setOsDoDia(osParaDespesa(g?.dados)); }).catch(() => undefined);
    return () => { vivo = false; };
  }, [motor, exigeOs]);
  // D7: excluir (a sua, enquanto o escritório não decidiu) — vai pela fila, atrás do lançamento
  async function excluir(d: DespesaTela) {
    if (!motor) return;
    // g4-24: a pergunta em frase, sem a corrente com "·"
    const ok = await confirmar({ titulo: `Excluir a despesa de ${formatarMoeda(d.valor)} (${NOME_CATEGORIA[d.categoria]})?`, mensagem: `Do dia ${dataBR(d.data)}. A despesa sai da lista e da aprovação do escritório.`, perigo: true, confirmarTexto: "Excluir" });
    if (!ok) return;
    // A6 (auditoria 05/12): o aparelho não guardou (sem espaço) — avisa como a OS, nunca finge que excluiu
    try { await motor.registrar([{ tipo: "despesaExcluir", atividadeId: d.atividadeFila ?? SEM_OS, dados: { clientId: d.clientId } }]); }
    catch { toast(MSG_SEM_ESPACO, "erro"); return; }
    toast(avisoDaExclusao(typeof navigator !== "undefined" && !navigator.onLine));
  }

  return (
    <div className="space-y-4" data-vista="despesas">
      <TopoSubtela voltar="Perfil" onVoltar={() => voltarPara({ ver: "perfil" })} titulo="Minhas despesas"
        extra={<Dica rotulo="Minhas despesas" texto={soLeitura ? DICA_DESPESAS_SO_LEITURA : DICA_DESPESAS} />} />
      {aviso && <p className="rounded-card bg-surface-alt p-3 text-sm text-ink" data-aviso-despesas>{aviso}</p>}
      {soLeitura && <p className="px-1 text-sm text-ink-muted" data-despesas-so-leitura>{ROTULO_DESPESAS_SO_LEITURA}</p>}
      {!soLeitura && usuario.podeGravar && !aviso && exigeOs && (
        <div className={cn(CARTAO, "p-3 space-y-2")} data-lance-pela-os>
          <p className="text-sm text-ink">{MSG_LANCE_PELA_OS}</p>
          {osDoDia && (
            <button type="button" onClick={() => irPara({ ver: "os", a: osDoDia.atividadeId })} data-abrir-os-despesa={osDoDia.atividadeId}
              className="w-full rounded-card border border-surface-border bg-white text-ink min-h-[48px] py-3 text-base font-semibold touch-target">
              Abrir a {osDoDia.osNumero}
            </button>
          )}
        </div>
      )}
      {!soLeitura && usuario.podeGravar && !aviso && !exigeOs && (
        <button type="button" onClick={() => setLancando(true)} data-lancar-despesa
          className="w-full rounded-card bg-primary-600 text-white py-4 text-base font-bold inline-flex items-center justify-center gap-2 touch-target">
          <Plus className="w-5 h-5" /> Lançar despesa
        </button>
      )}
      {servidor === null && <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-ink-subtle" /></div>}
      {servidor !== null && !lista.length && <div className={CARTAO}><PrimeiraVez frase="Nenhuma despesa lançada." data-sem-despesas /></div>}
      {/* Uma caixa, uma linha por despesa (docs/padrao-visual-app-tecnico.md, "Despesas (PR D)"): categoria e valor,
          os dados lado a lado (sem "·"), o estado em ponto e texto (cor só para estado); Corrigir/Excluir na barra dividida */}
      {lista.length > 0 && (
        <ul className={cn(CARTAO, "overflow-hidden divide-y divide-surface-border")} data-lista-despesas>
          {lista.map((d) => {
            const sit = d.erroEnvio ? "NAO_ENVIADA" : d.situacao;
            return (
              <li key={d.clientId} className="p-3 space-y-1" data-despesa={d.situacao} data-pendente={d.pendente || undefined}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold text-ink">{NOME_CATEGORIA[d.categoria]}</span>
                  <span className="text-base font-bold text-ink tabular-nums" data-valor-despesa>{formatarMoeda(d.valor)}</span>
                </div>
                <p className="flex flex-wrap gap-x-3 text-sm text-ink-muted" data-meta-despesa>
                  <span className="tabular-nums">{dataBR(d.data)}</span>
                  {d.osNumero && <span className="font-semibold text-ink">{d.osNumero}</span>}
                  <span data-pagamento-despesa>{pagamentoNaLista(d.pagamento, d.meio)}</span>
                  {d.litros != null && <span className="tabular-nums" data-litros-na-lista>{textoLitros(d.litros)}</span>}
                  {placaDe(d) && <span data-veiculo-na-lista>{placaDe(d)}</span>}
                  {d.descricao && <span className="min-w-0 break-words">{d.descricao}</span>}
                </p>
                <p className="flex flex-wrap gap-x-3 text-sm">
                  <PontoEstado tom={TOM_SITUACAO[sit]} rotulo={d.erroEnvio ? "Não enviada" : d.pendente ? "No celular" : ROTULO_SITUACAO[d.situacao]} data-situacao-despesa={sit} />
                  {d.doEscritorio && <span className="text-ink-muted" data-despesa-do-escritorio>Lançada pelo escritório</span>}
                  {d.corrigidaNoAparelho && !d.erroCorrecao && <span className="text-ink-muted" data-correcao-no-aparelho>Correção no celular</span>}
                  {d.reenviadaNoAparelho && !d.erroCorrecao && <span className="text-ink-muted" data-reenvio-no-aparelho>Reenvio no celular</span>}
                </p>
                {d.erroEnvio && <p className="text-sm text-atrasado-texto" data-erro-envio>{d.erroEnvio}</p>}
                {d.situacao === "RECUSADA" && d.motivoRecusa && <p className="text-sm text-atrasado-texto" data-motivo-recusa>Motivo: {d.motivoRecusa}</p>}
                {/* P-23 (varredura g4-23): a recusada se corrige e reenvia pelo app (o mesmo formulário, preenchido), ao lado
                    do "Falar com o escritório" (a conversa principal), na barra dividida das ações da despesa */}
                {podeReenviarDespesa(d, !soLeitura) ? (
                  <div className={cn(BARRA_DIVIDIDA, "mt-2")} data-acoes-recusada>
                    <button type="button" onClick={() => setReenviando(d)} data-reenviar-despesa={d.clientId} className={cn(ACAO_DESPESA, "text-primary-700")}>
                      <Pencil className="w-4 h-4" aria-hidden /> Corrigir e reenviar
                    </button>
                    <button type="button" onClick={() => irPara({ ver: "chat", c: "principal" })} data-falar-escritorio-despesa={d.clientId} className={ACAO_DESPESA}>
                      Falar com o escritório
                    </button>
                  </div>
                ) : d.situacao === "RECUSADA" && !d.erroEnvio && (
                  // g4-23: só leitura (lançamento desligado) ou reenvio parado na fila: falar com o escritório continua
                  <button type="button" onClick={() => irPara({ ver: "chat", c: "principal" })} data-falar-escritorio-despesa={d.clientId}
                    className="text-sm font-semibold text-primary-700 underline underline-offset-2 touch-target">Falar com o escritório</button>
                )}
                {d.previsao && <p className="text-sm font-medium text-ink" data-previsao-reembolso>{d.previsao}</p>}
                {d.erroCorrecao && <p className="text-sm text-atrasado-texto" data-erro-correcao>{d.erroCorrecao}</p>}
                {/* A4 (auditoria 05/12): o que não subiu se resolve na Sincronização (Tentar de novo ou Descartar) */}
                {(d.erroEnvio || d.erroCorrecao) && (
                  <button type="button" onClick={() => irPara({ ver: "perfil", sec: "sincronizacao" })} data-resolver-sync={d.clientId}
                    className="text-sm font-semibold text-primary-700 underline underline-offset-2 touch-target">Resolver na sincronização</button>
                )}
                {podeCorrigirDespesa(d, !soLeitura) && !d.erroCorrecao && (
                  <div className={cn(BARRA_DIVIDIDA, "mt-2")} data-acoes-despesa>
                    <button type="button" onClick={() => setCorrigindo(d)} data-corrigir-despesa={d.clientId} className={ACAO_DESPESA}>
                      <Pencil className="w-4 h-4" aria-hidden /> Corrigir
                    </button>
                    <button type="button" onClick={() => void excluir(d)} data-excluir-despesa={d.clientId} className={cn(ACAO_DESPESA, "text-atrasado-texto")}>
                      <Trash2 className="w-4 h-4" aria-hidden /> Excluir
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {lancando && <ModalDespesa onFechar={() => setLancando(false)} />}
      {corrigindo && <ModalDespesa corrigir={corrigindo} onFechar={() => setCorrigindo(null)} />}
      {reenviando && <ModalDespesa corrigir={reenviando} reenviar onFechar={() => setReenviando(null)} />}
    </div>
  );
}

/** O botão que abre o lançamento (no Meu dia e na OS); some com a permissão desligada. */
/**
 * B3 (auditoria 05/12): quem só VÊ as OS (sem OS › Editar nem Concluir) não envia nada (o lançamento ficava "No
 * aparelho" para sempre). g4-16: a empresa que pede a OS em toda despesa não tem o lançamento fora de OS (o "+" do Meu
 * dia), que levava a um aviso sem saída.
 */
export function podeLancarDespesa(config: Pick<ConfigApp, "lancarDespesas" | "politicaDespesas">, usuario: { podeGravar?: boolean }, comOs: boolean): boolean {
  if (!config.lancarDespesas || !usuario.podeGravar) return false;
  return comOs || !config.politicaDespesas.exigeOs;
}

export function BotaoLancarDespesa({ atividadeId, osNumero, className, aoFechar }: { atividadeId?: string; osNumero?: string; className?: string; /** Item do menu "Mais ações" da OS: o menu fecha junto */ aoFechar?: () => void }) {
  const { config, usuario } = useTecnico();
  const [aberto, setAberto] = useState(false);
  if (!podeLancarDespesa(config, usuario, !!atividadeId)) return null;
  return (
    <>
      <button type="button" onClick={() => setAberto(true)} data-lancar-despesa={atividadeId ?? SEM_OS}
        className={cn("w-full rounded-card border border-surface-border bg-white text-ink py-3 text-sm font-semibold inline-flex items-center justify-center gap-2 touch-target", className)}>
        <Receipt className="w-5 h-5" /> {atividadeId ? "Lançar despesa desta OS" : "Lançar despesa"}
      </button>
      {aberto && <ModalDespesa atividadeId={atividadeId} osNumero={osNumero} onFechar={() => { setAberto(false); aoFechar?.(); }} />}
    </>
  );
}

/** g4-21: a miniatura do cupom já enviado (sem foto no servidor, ou sem sinal para baixar: nada aparece) */
export const urlCupomDespesa = (id: string) => `/api/tecnico/despesas/${encodeURIComponent(id)}/foto`;
function CupomEnviado({ despesaId }: { despesaId: string }) {
  const [falhou, setFalhou] = useState(false);
  if (falhou) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={urlCupomDespesa(despesaId)} alt="foto do cupom" onError={() => setFalhou(true)} data-cupom-enviado
      className="w-20 h-20 shrink-0 rounded-lg object-cover border border-surface-border bg-surface-alt" />
  );
}

/** A despesa no formulário: o texto do valor como o técnico digita ("45,90") */
const valorParaCampo = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/\./g, "");

/**
 * Categoria, valor, dia, como pagou, descrição e a FOTO DO CUPOM (obrigatória, salvo se a empresa liberou). Grava no
 * aparelho. REEMBOLSO: acima do limite da categoria, avisa (não bloqueia); "exige OS" bloqueia a despesa fora de OS.
 * D7 — `corrigir`: a mesma tela, preenchida, para corrigir a despesa que o escritório ainda não decidiu (a foto já
 * enviada vale; trocar é opcional). O dia antigo que já estava continua valendo.
 * P-23 — `reenviar` (com `corrigir`): a recusada, com o motivo no alto; salvar reenvia ao escritório (volta a "a decidir")
 * e só depois de mudar alguma coisa.
 */
export function ModalDespesa({ atividadeId, osNumero, corrigir, reenviar, onFechar: fechar }: { atividadeId?: string; osNumero?: string; corrigir?: DespesaTela; reenviar?: boolean; onFechar: () => void }) {
  const { motor, config } = useTecnico();
  const politica = config.politicaDespesas;
  // REEMBOLSO: as despesas que o aparelho já conhece (a cópia guardada + a fila), para o limite do dia
  const conhecidas = useDespesasConhecidas() ?? [];
  const hoje = chaveDiaBR(agoraMs());
  const [categoria, setCategoria] = useState<CategoriaDespesa | null>(corrigir?.categoria ?? null);
  const [valor, setValor] = useState(corrigir ? valorParaCampo(corrigir.valor) : "");
  const [data, setData] = useState(corrigir?.data ?? hoje);
  // "Paguei com dinheiro da empresa / cartão da empresa / meu dinheiro": a escolha vira pagamento + meio
  const [forma, setForma] = useState<FormaPagamentoApp | null>(formaDaDespesa(corrigir?.pagamento, corrigir?.meio));
  const escolhida = FORMAS_PAGAMENTO_APP.find((f) => f.id === forma);
  const pagamento: Pagamento | null = escolhida?.pagamento ?? null;
  const meio: MeioDespesa | null = escolhida?.meio ?? null;
  const [descricao, setDescricao] = useState(corrigir?.descricao ?? "");
  // O veículo do dia já vem escolhido; o que a pessoa trocar vale (null = ainda não trocou). Os litros são opcionais
  const veiculos = useVeiculosDoAparelho();
  const [litros, setLitros] = useState(litrosParaCampo(corrigir?.litros));
  const [veiculoTrocado, setVeiculoTrocado] = useState<string | null>(null);
  const veiculoGravado = corrigir && pedeVeiculo(corrigir.categoria) ? corrigir.veiculoId ?? "" : null;
  const veiculoId = veiculoTrocado ?? veiculoGravado ?? veiculoDoDia(veiculos, data);
  const [foto, setFoto] = useState<string | null>(null);
  // 24/12: a despesa começada (o cupom já fotografado) volta se o sistema fechar o app; a correção parte do que já existe
  const guardado = useRascunhoGuardado({
    chave: corrigir ? null : `despesa:${atividadeId ?? "sem-os"}`, campos: { categoria, valor, data, forma, descricao, foto },
    preenchido: !!categoria || !!valor.trim() || !!forma || !!descricao.trim() || !!foto,
    restaurar: (c) => { setCategoria(c.categoria); setValor(c.valor); setData(c.data); setForma(c.forma); setDescricao(c.descricao); setFoto(c.foto); },
  });
  const onFechar = () => { guardado.esquecer(); fechar(); };
  // P-20: o botão do cupom abre a câmera do app (a galeria é o atalho dentro dela; sem câmera ao vivo, o botão de foto)
  const passosCupom = (): PassoFoto[] => [{ chave: "cupom", rotulo: "Foto do cupom", onFoto: (d) => setFoto(d) }];
  const [gravando, setGravando] = useState(false);
  // ERRO NO CAMPO: o valor só acusa depois que a pessoa sai do campo (nunca enquanto digita pela 1ª vez)
  const [saiuDoValor, setSaiuDoValor] = useState(false);
  const n = lerValor(valor);
  const valorOk = Number.isFinite(n) && n > 0 && n <= VALOR_MAX;
  const erroData = corrigir && data === corrigir.data ? null : dataDespesaValida(data, hoje);
  const faltaDescricao = categoria === "OUTROS" && descricao.trim().length < 3;
  // Na correção, a foto do cupom já foi (no servidor ou na fila): trocar é opcional
  const temFoto = !!foto || !!corrigir;
  const falta = faltaNaDespesa({ categoria: !!categoria, valorOk, dataOk: !erroData, pagamento: !!pagamento, descricaoOk: !faltaDescricao, foto: temFoto, exigeFoto: politica.exigeFoto });
  // REEMBOLSO: a empresa pede a OS em toda despesa e esta é fora de OS (a correção não muda a OS: não bloqueia)
  const semOsBloqueada = politica.exigeOs && !atividadeId && !corrigir;
  // g4-22: na correção, "Salvar correção" só depois de mudar alguma coisa
  const semMudanca = !!corrigir && !foto && categoria === corrigir.categoria && n === corrigir.valor && data === corrigir.data
    && forma === formaDaDespesa(corrigir.pagamento, corrigir.meio) && descricao.trim() === (corrigir.descricao ?? "").trim()
    && (!pedeLitros(categoria) || lerLitros(litros) === (corrigir.litros ?? null)) && (veiculoGravado === null || veiculoId === veiculoGravado);
  const pronta = falta.length === 0 && !litrosErrados(categoria, litros) && !semOsBloqueada && !semMudanca;
  // REEMBOLSO: acima do limite da categoria — avisa e deixa lançar (o escritório vê o sinal)
  const avisoLimite = categoria && valorOk
    ? avisoDoLimite(categoria, excessoDoLimite(politica, { categoria, valor: n, doDia: somaDoDia(conhecidas, categoria, data, corrigir?.clientId) }))
    : null;

  // Sem os veículos no aparelho (cópia guardada de antes), ou na correção que não mexeu neles, o campo não vai: o servidor
  // põe o do dia na despesa nova e deixa como está na corrigida
  const doVeiculo = {
    ...(pedeLitros(categoria) && (lerLitros(litros) !== null || corrigir?.litros != null) && { litros: lerLitros(litros) }),
    ...(pedeVeiculo(categoria) && (veiculoTrocado !== null || (veiculos && veiculoGravado === null)) && { veiculoId: veiculoId || null }),
  };

  async function lancar() {
    if (!pronta || !motor) return;
    setGravando(true);
    try {
      const semSinal = typeof navigator !== "undefined" && !navigator.onLine;
      if (corrigir) {
        const dados: EdicaoDespesa = { clientId: corrigir.clientId, categoria: categoria!, valor: n, data, pagamento: pagamento!, ...(meio && { meio }), descricao: descricao.trim(), ...doVeiculo, ...(foto && { foto }) };
        await motor.registrar([{ tipo: reenviar ? "despesaReenviar" : "despesaEditar", atividadeId: corrigir.atividadeFila ?? SEM_OS, dados }]);
        // g4-25: curto (o indicador do topo já mostra o que espera o sinal)
        if (reenviar) toast(semSinal ? "Reenvio guardado." : "Despesa reenviada.");
        else toast(semSinal ? "Correção guardada." : "Despesa corrigida.");
      } else {
        const dados: DadosDespesa = { clientId: novoClientId(), categoria: categoria!, valor: n, data, pagamento: pagamento!, ...(meio && { meio }), ...doVeiculo, ...(foto && { foto }), ...(descricao.trim() && { descricao: descricao.trim() }) };
        await motor.registrar([{ tipo: "despesa", atividadeId: atividadeId ?? SEM_OS, dados }]);
        toast(semSinal ? "Despesa guardada." : "Despesa lançada.");
      }
      onFechar();
    } catch {
      // A6 (auditoria 05/12): o aparelho não guardou (sem espaço) — o formulário fica preenchido para tocar de novo
      toast(MSG_SEM_ESPACO, "erro");
    } finally { setGravando(false); }
  }

  // A5 (auditoria 05/12): a empresa pede a OS e esta é fora de OS — nada de formulário que no fim não lança: só o
  // porquê e o caminho (de dentro da OS)
  if (semOsBloqueada) {
    return (
      <Modal aberto folha titulo="Lançar despesa" onFechar={onFechar}>
        <div className="space-y-4" data-modal-despesa data-so-exige-os>
          <p className="rounded-card bg-surface-alt p-3 text-sm text-ink" role="alert" data-exige-os>{MSG_EXIGE_OS}</p>
          <p className="text-sm text-ink" data-caminho-despesa-os>{CAMINHO_DESPESA_DA_OS}</p>
          <button type="button" onClick={onFechar} data-entendi-exige-os
            className="w-full rounded-card bg-primary-600 text-white py-4 text-base font-bold touch-target">Entendi</button>
        </div>
      </Modal>
    );
  }

  return (
    // g4-17: folha de baixo, como as outras do app
    <Modal aberto folha titulo={reenviar ? "Corrigir e reenviar" : corrigir ? "Corrigir despesa" : osNumero ? `Despesa · ${osNumero}` : "Lançar despesa"} onFechar={onFechar}>
      <div className="space-y-4" data-modal-despesa data-reenvio={reenviar || undefined}>
        <AvisoRascunho recuperado={guardado.recuperado} aoRecomecar={() => { setCategoria(null); setValor(""); setData(hoje); setForma(null); setDescricao(""); setFoto(null); guardado.dispensar(); }} />
        {/* P-23: o porquê da recusa, à vista enquanto corrige */}
        {reenviar && corrigir?.motivoRecusa && <p className="rounded-card bg-surface-alt p-3 text-sm text-ink" data-motivo-reenvio>Motivo da recusa: {corrigir.motivoRecusa}</p>}
        {/* g4-18: o rótulo "Tipo" (o que falta diz "tipo") e os tipos em linha que quebra: Valor, Dia e Foto sobem na tela */}
        <div className="space-y-1.5">
          <p className="text-sm font-medium text-ink" id="tipo-despesa" data-rotulo-tipo>Tipo</p>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-labelledby="tipo-despesa">
            {CATEGORIAS_DESPESA.map((c) => (
              <button key={c.id} type="button" role="radio" aria-checked={categoria === c.id} onClick={() => setCategoria(c.id)} data-categoria={c.id}
                className={cn("rounded-card border-2 px-3 min-h-[44px] py-2 text-sm font-semibold touch-target", categoria === c.id ? "border-primary-600 bg-primary-50 text-ink" : "border-surface-border bg-white text-ink")}>
                {c.nome}
              </button>
            ))}
          </div>
        </div>
        {/* g4-18: Valor e Dia com a mesma altura */}
        <div className="grid grid-cols-2 gap-2">
          <FormField label="Valor (R$)" name="valor" error={saiuDoValor && valor && !valorOk ? "Informe um valor maior que zero." : undefined}>
            <Input value={valor} onChange={(e) => setValor(e.target.value)} onBlur={() => setSaiuDoValor(true)} inputMode="decimal" placeholder="0,00" aria-label="Valor da despesa" data-valor-despesa-campo
              className="rounded-card py-2 text-lg font-bold tabular-nums h-12" />
          </FormField>
          <FormField label="Dia" name="data" error={erroData ?? undefined}>
            <InputData value={data} onChange={setData} aria-label="Dia da despesa" className="[&_input[data-input-data]]:h-12 [&_input[data-input-data]]:rounded-card [&_input[data-input-data]]:text-base" />
          </FormField>
        </div>
        <CamposVeiculoDespesa app categoria={categoria} litros={litros} onLitros={setLitros} veiculoId={veiculoId} onVeiculo={setVeiculoTrocado} veiculos={veiculos}
          atual={corrigir?.veiculoId && corrigir.veiculo ? { id: corrigir.veiculoId, placa: corrigir.veiculo } : null} />
        <div className="grid grid-cols-1 gap-2" role="radiogroup" aria-label="Como foi paga">
          {FORMAS_PAGAMENTO_APP.map((f) => (
            <button key={f.id} type="button" role="radio" aria-checked={forma === f.id} onClick={() => setForma(f.id)} data-forma-pagamento={f.id} data-pagamento={f.pagamento}
              className={cn("rounded-card border-2 px-3 py-2.5 text-sm font-semibold text-left touch-target", forma === f.id ? "border-primary-600 bg-primary-50 text-ink" : "border-surface-border bg-white text-ink")}>
              {f.nome}
              <span className="block text-xs font-normal text-ink-muted">{f.dica}</span>
            </button>
          ))}
        </div>
        <FormField label={`Descrição${categoria === "OUTROS" ? "" : " (opcional)"}`} name="descricao">
          <Input value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={DESCRICAO_MAX} aria-label="Descrição da despesa" data-descricao-despesa
            className="rounded-card py-3 text-base min-h-[44px]" />
        </FormField>
        <BotaoDitar valor={descricao} onChange={(t) => setDescricao(t.slice(0, DESCRICAO_MAX))} rotulo="descrição da despesa" />
        <div className="space-y-2">
          {foto ? <Miniatura src={foto} alt="foto do cupom" pendente onRemover={() => setFoto(null)} />
            : corrigir ? (
              // g4-21: a foto que vale (a do aparelho ou a já enviada, pela rota do cupom) e o "Trocar"; sem a frase
              <div className="flex items-center gap-3" data-foto-ja-enviada>
                {corrigir.fotoLocal ? <Miniatura src={corrigir.fotoLocal} alt="foto do cupom" pendente />
                  : corrigir.id ? <CupomEnviado despesaId={corrigir.id} /> : null}
                <BotaoCamera sobreModal onde="despesa" rotulo="Trocar foto" titulo="Despesa" passos={passosCupom} />
              </div>
            ) : <BotaoCamera grande sobreModal onde="despesa" rotulo={politica.exigeFoto ? "Foto do cupom" : "Foto do cupom (opcional)"} titulo="Despesa" passos={passosCupom} />}
        </div>
        {avisoLimite && <p className="rounded-card bg-surface-alt p-3 text-sm text-ink" role="status" data-aviso-limite>{avisoLimite}</p>}
        {/* O botão e o que falta presos na base da folha, como no Pausar: antes, o "Lançar" nascia abaixo da tela */}
        <div className="sticky bottom-0 -mx-1 px-1 pt-2 pb-1 bg-white space-y-1 after:absolute after:inset-x-0 after:top-full after:h-5 after:bg-white after:content-['']" data-rodape-despesa>
          <button type="button" disabled={!pronta || gravando} onClick={lancar} data-salvar-despesa
            className="w-full rounded-card bg-primary-600 text-white py-4 text-base font-bold disabled:opacity-40 touch-target">{reenviar ? "Reenviar" : corrigir ? "Salvar correção" : "Lançar"}</button>
          {!pronta && falta.length > 0 && <p className="text-sm text-ink-muted text-center" data-falta-despesa>{textoFaltaDespesa(falta)}</p>}
        </div>
      </div>
    </Modal>
  );
}
