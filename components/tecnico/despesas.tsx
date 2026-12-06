"use client";

import { useEffect, useMemo, useState } from "react";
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
import { BotaoDitar, BotaoFoto, Miniatura } from "@/components/tecnico/captura";
import { irPara, useTecnico, voltarPara } from "@/components/tecnico/contexto";
import { novoClientId } from "@/lib/tecnico/offline/motor";
import { chaveHojeBR } from "@/lib/fuso";
import {
  CATEGORIAS_DESPESA, dataDespesaValida, DESCRICAO_MAX, lerValor, NOME_CATEGORIA, PAGAMENTOS, podeCorrigirDespesa, ROTULO_DESPESAS_SO_LEITURA, ROTULO_SITUACAO, SEM_OS, VALOR_MAX,
  type CategoriaDespesa, type DadosDespesa, type DespesaTela, type EdicaoDespesa, type Pagamento, type SituacaoDespesa,
  faltaNaDespesa, textoFaltaDespesa,
} from "@/lib/tecnico/despesas";
import type { OperacaoFila } from "@/lib/tecnico/offline/tipos";
import { avisoDoLimite, excessoDoLimite, MSG_EXIGE_OS } from "@/lib/reembolso/config";
import { ATALHO_DIA, ICONE_ATALHO } from "@/components/tecnico/atalho-dia";
import { MSG_SEM_ESPACO } from "@/lib/tecnico/offline/armazenamento";

/** A5 (auditoria 05/12): o caminho para lançar quando a empresa pede a OS em toda despesa */
export const CAMINHO_DESPESA_DA_OS = "Na OS: Mais ações › Lançar despesa desta OS.";

/** A dica de "Minhas despesas" (o "?" do topo) */
export const DICA_DESPESAS = "Despesas de campo com a foto do cupom. O escritório aprova: a paga do seu bolso vira reembolso; a paga pela empresa fica só registrada. Até a decisão do escritório, dá para corrigir ou excluir (o que mudou fica registrado).";
/** N2: com o lançamento desligado, a dica diz o que a tela ainda mostra */
export const DICA_DESPESAS_SO_LEITURA = "A empresa desligou o lançamento de despesas pelo app. Aqui ficam as já lançadas, com a aprovação do escritório e o reembolso.";

/** O estado da despesa no tom da linha (o mesmo ponto e texto do Meu dia): esperando = andamento, decidida = concluída */
const TOM_SITUACAO: Record<SituacaoDespesa | "NAO_ENVIADA", TomLinha> = {
  // A18: esperando a decisão do escritório é cinza (o âmbar é do prazo; o verde, do aprovado)
  PENDENTE: "neutra", APROVADA: "concluida", REEMBOLSADA: "concluida", RECUSADA: "atrasada", NAO_ENVIADA: "atrasada",
};
const ACAO_DESPESA = "flex-1 min-w-0 min-h-[44px] px-2 text-sm font-semibold text-ink inline-flex items-center justify-center gap-1.5 active:bg-surface-alt touch-target";
const dataBR = (dia: string) => dia.split("-").reverse().join("/");

/** O que ainda está no aparelho vira linha "no aparelho" (some quando a lista do servidor já tem o mesmo clientId). */
export function despesasDoAparelho(fila: OperacaoFila[], servidor: DespesaTela[]): DespesaTela[] {
  const ja = new Set(servidor.map((d) => d.clientId));
  return fila.flatMap((o) => {
    if (o.tipo !== "despesa" || ja.has(o.dados.clientId)) return [];
    const d = o.dados;
    return [{
      id: null, clientId: d.clientId, categoria: d.categoria, valor: d.valor, data: d.data, pagamento: d.pagamento, descricao: d.descricao ?? null,
      osNumero: null, situacao: "PENDENTE" as const, motivoRecusa: null, pendente: true, fotoLocal: d.foto, atividadeFila: o.atividadeId,
      ...(o.estado === "erro" && { erroEnvio: o.erro ?? "Recusada pelo servidor." }),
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
    if (o.tipo !== "despesaEditar" && o.tipo !== "despesaExcluir") continue;
    const alvo = o.dados.clientId;
    if (o.estado === "erro") {
      const erro = `${o.tipo === "despesaExcluir" ? "Exclusão" : "Correção"} não enviada: ${o.erro ?? "recusada pelo servidor."}`;
      lista = lista.map((d) => (d.clientId === alvo ? { ...d, erroCorrecao: erro } : d));
      continue;
    }
    // Já foi enviada e a lista do servidor já reflete: aplicar de novo não muda nada
    const noAparelho = o.estado !== "enviada";
    if (o.tipo === "despesaExcluir") { lista = lista.filter((d) => d.clientId !== alvo); continue; }
    const e = o.dados;
    lista = lista.map((d) => (d.clientId !== alvo ? d : {
      ...d, categoria: e.categoria, valor: e.valor, data: e.data, pagamento: e.pagamento, descricao: (e.descricao ?? "").trim() || null,
      ...(e.foto && { fotoLocal: e.foto }), ...(noAparelho && { corrigidaNoAparelho: true }),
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

/** "Minhas despesas": as do colaborador (servidor + o que está no aparelho) e o botão de lançar. */
export function VistaDespesas() {
  const { motor, estado, config, usuario } = useTecnico();
  const [servidor, setServidor] = useState<DespesaTela[] | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [fila, setFila] = useState<OperacaoFila[]>([]);
  const [lancando, setLancando] = useState(false);
  const [corrigindo, setCorrigindo] = useState<DespesaTela | null>(null);
  useEffect(() => {
    if (!motor) return;
    let vivo = true;
    void motor.baixarLista<{ despesas: DespesaTela[]; aviso?: string }>("despesas", "/api/tecnico/despesas").then((r) => {
      if (!vivo) return;
      setServidor(r.dados?.despesas ?? []); setAviso(r.dados?.aviso ?? null);
    });
    return () => { vivo = false; };
  }, [motor, estado.versao]);
  useEffect(() => { motor?.banco.fila().then(setFila); }, [motor, estado.versao]);
  const lista = useMemo(() => minhasDespesas(fila, servidor ?? []), [fila, servidor]);
  // N2 (decisão do Edione): lançamento desligado = só leitura (vê situação, aprovação e reembolso; sem Lançar, Corrigir e Excluir)
  const soLeitura = !config.lancarDespesas;
  // D7: excluir (a sua, enquanto o escritório não decidiu) — vai pela fila, atrás do lançamento
  async function excluir(d: DespesaTela) {
    if (!motor) return;
    const ok = await confirmar({ titulo: "Excluir despesa?", mensagem: `${NOME_CATEGORIA[d.categoria]} · ${formatarMoeda(d.valor)} · ${dataBR(d.data)}`, perigo: true, confirmarTexto: "Excluir" });
    if (!ok) return;
    // A6 (auditoria 05/12): o aparelho não guardou (sem espaço) — avisa como a OS, nunca finge que excluiu
    try { await motor.registrar([{ tipo: "despesaExcluir", atividadeId: d.atividadeFila ?? SEM_OS, dados: { clientId: d.clientId } }]); }
    catch { toast(MSG_SEM_ESPACO, "erro"); return; }
    toast("Despesa excluída.");
  }

  return (
    <div className="space-y-4" data-vista="despesas">
      <TopoSubtela voltar="Perfil" onVoltar={() => voltarPara({ ver: "perfil" })} titulo="Minhas despesas"
        extra={<Dica rotulo="Minhas despesas" texto={soLeitura ? DICA_DESPESAS_SO_LEITURA : DICA_DESPESAS} />} />
      {aviso && <p className="rounded-card bg-surface-alt p-3 text-sm text-ink" data-aviso-despesas>{aviso}</p>}
      {soLeitura && <p className="px-1 text-sm text-ink-muted" data-despesas-so-leitura>{ROTULO_DESPESAS_SO_LEITURA}</p>}
      {!soLeitura && usuario.podeGravar && !aviso && (
        <button type="button" onClick={() => setLancando(true)} data-lancar-despesa
          className="w-full rounded-card bg-primary-600 text-white py-4 text-base font-bold inline-flex items-center justify-center gap-2 touch-target">
          <Plus className="w-5 h-5" /> Lançar despesa
        </button>
      )}
      {servidor === null && <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-ink-subtle" /></div>}
      {servidor !== null && !lista.length && <p className="px-1 text-sm text-ink-muted" data-sem-despesas>Nenhuma despesa nos últimos 90 dias</p>}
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
                  <span>{PAGAMENTOS[d.pagamento]}</span>
                  {d.descricao && <span className="min-w-0 break-words">{d.descricao}</span>}
                </p>
                <p className="flex flex-wrap gap-x-3 text-sm">
                  <PontoEstado tom={TOM_SITUACAO[sit]} rotulo={d.erroEnvio ? "Não enviada" : d.pendente ? "No aparelho" : ROTULO_SITUACAO[d.situacao]} data-situacao-despesa={sit} />
                  {d.corrigidaNoAparelho && !d.erroCorrecao && <span className="text-ink-muted" data-correcao-no-aparelho>Correção no aparelho</span>}
                </p>
                {d.erroEnvio && <p className="text-sm text-atrasado-texto" data-erro-envio>{d.erroEnvio}</p>}
                {d.situacao === "RECUSADA" && d.motivoRecusa && <p className="text-sm text-atrasado-texto" data-motivo-recusa>Motivo: {d.motivoRecusa}</p>}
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
    </div>
  );
}

/** O botão que abre o lançamento (no Meu dia e na OS); some com a permissão desligada. */
export function BotaoLancarDespesa({ atividadeId, osNumero, className, aoFechar, atalho }: { atividadeId?: string; osNumero?: string; className?: string; /** Item do menu "Mais ações" da OS: o menu fecha junto */ aoFechar?: () => void;
  /** Atalho da linha do Meu dia (ícone em cima, rótulo embaixo) */ atalho?: boolean }) {
  const { config, usuario } = useTecnico();
  const [aberto, setAberto] = useState(false);
  // B3 (auditoria 05/12): quem só VÊ as OS (sem OS › Editar nem Concluir) não envia nada — o lançamento ficava "No
  // aparelho" para sempre (o envio exige uma das duas)
  if (!config.lancarDespesas || !usuario.podeGravar) return null;
  return (
    <>
      {atalho ? (
        <button type="button" onClick={() => setAberto(true)} data-lancar-despesa={atividadeId ?? SEM_OS} className={ATALHO_DIA}>
          <Receipt className={ICONE_ATALHO} aria-hidden /> Lançar despesa
        </button>
      ) : (
        <button type="button" onClick={() => setAberto(true)} data-lancar-despesa={atividadeId ?? SEM_OS}
          className={cn("w-full rounded-card border border-surface-border bg-white text-ink py-3 text-sm font-semibold inline-flex items-center justify-center gap-2 touch-target", className)}>
          <Receipt className="w-5 h-5" /> {atividadeId ? "Lançar despesa desta OS" : "Lançar despesa"}
        </button>
      )}
      {aberto && <ModalDespesa atividadeId={atividadeId} osNumero={osNumero} onFechar={() => { setAberto(false); aoFechar?.(); }} />}
    </>
  );
}

/** A despesa no formulário: o texto do valor como o técnico digita ("45,90") */
const valorParaCampo = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/\./g, "");

/**
 * Categoria, valor, dia, como pagou, descrição e a FOTO DO CUPOM (obrigatória, salvo se a empresa liberou). Grava no
 * aparelho. REEMBOLSO: acima do limite da categoria, avisa (não bloqueia); "exige OS" bloqueia a despesa fora de OS.
 * D7 — `corrigir`: a mesma tela, preenchida, para corrigir a despesa que o escritório ainda não decidiu (a foto já
 * enviada vale; trocar é opcional). O dia antigo que já estava continua valendo.
 */
export function ModalDespesa({ atividadeId, osNumero, corrigir, onFechar }: { atividadeId?: string; osNumero?: string; corrigir?: DespesaTela; onFechar: () => void }) {
  const { motor, config } = useTecnico();
  const politica = config.politicaDespesas;
  // REEMBOLSO: as despesas que o aparelho já conhece (a cópia guardada + a fila), para o limite do dia
  const conhecidas = useDespesasConhecidas() ?? [];
  const hoje = chaveHojeBR();
  const [categoria, setCategoria] = useState<CategoriaDespesa | null>(corrigir?.categoria ?? null);
  const [valor, setValor] = useState(corrigir ? valorParaCampo(corrigir.valor) : "");
  const [data, setData] = useState(corrigir?.data ?? hoje);
  const [pagamento, setPagamento] = useState<Pagamento | null>(corrigir?.pagamento ?? null);
  const [descricao, setDescricao] = useState(corrigir?.descricao ?? "");
  const [foto, setFoto] = useState<string | null>(null);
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
  const pronta = falta.length === 0 && !semOsBloqueada;
  // REEMBOLSO: acima do limite da categoria — avisa e deixa lançar (o escritório vê o sinal)
  const avisoLimite = categoria && valorOk
    ? avisoDoLimite(categoria, excessoDoLimite(politica, { categoria, valor: n, doDia: somaDoDia(conhecidas, categoria, data, corrigir?.clientId) }))
    : null;

  async function lancar() {
    if (!pronta || !motor) return;
    setGravando(true);
    try {
      const semSinal = typeof navigator !== "undefined" && !navigator.onLine;
      if (corrigir) {
        const dados: EdicaoDespesa = { clientId: corrigir.clientId, categoria: categoria!, valor: n, data, pagamento: pagamento!, descricao: descricao.trim(), ...(foto && { foto }) };
        await motor.registrar([{ tipo: "despesaEditar", atividadeId: corrigir.atividadeFila ?? SEM_OS, dados }]);
        toast(semSinal ? "Correção guardada no aparelho: sobe sozinha quando houver sinal." : "Despesa corrigida.");
      } else {
        const dados: DadosDespesa = { clientId: novoClientId(), categoria: categoria!, valor: n, data, pagamento: pagamento!, ...(foto && { foto }), ...(descricao.trim() && { descricao: descricao.trim() }) };
        await motor.registrar([{ tipo: "despesa", atividadeId: atividadeId ?? SEM_OS, dados }]);
        toast(semSinal ? "Despesa guardada no aparelho: sobe sozinha quando houver sinal." : "Despesa lançada.");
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
      <Modal aberto titulo="Lançar despesa" onFechar={onFechar}>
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
    <Modal aberto titulo={corrigir ? "Corrigir despesa" : osNumero ? `Despesa · ${osNumero}` : "Lançar despesa"} onFechar={onFechar}>
      <div className="space-y-4" data-modal-despesa>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Categoria">
          {CATEGORIAS_DESPESA.map((c) => (
            <button key={c.id} type="button" role="radio" aria-checked={categoria === c.id} onClick={() => setCategoria(c.id)} data-categoria={c.id}
              className={cn("rounded-card border-2 px-2 py-3 text-sm font-semibold touch-target", categoria === c.id ? "border-primary-600 bg-primary-50 text-ink" : "border-surface-border bg-white text-ink", c.id === "MATERIAL" && "col-span-2")}>
              {c.nome}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <FormField label="Valor (R$)" name="valor" error={saiuDoValor && valor && !valorOk ? "Informe um valor maior que zero." : undefined}>
            <Input value={valor} onChange={(e) => setValor(e.target.value)} onBlur={() => setSaiuDoValor(true)} inputMode="decimal" placeholder="0,00" aria-label="Valor da despesa" data-valor-despesa-campo
              className="rounded-card py-3 text-lg font-bold tabular-nums min-h-[44px]" />
          </FormField>
          <FormField label="Dia" name="data" error={erroData ?? undefined}>
            <InputData value={data} onChange={setData} aria-label="Dia da despesa" />
          </FormField>
        </div>
        <div className="grid grid-cols-1 gap-2" role="radiogroup" aria-label="Como foi paga">
          {(Object.keys(PAGAMENTOS) as Pagamento[]).map((p) => (
            <button key={p} type="button" role="radio" aria-checked={pagamento === p} onClick={() => setPagamento(p)} data-pagamento={p}
              className={cn("rounded-card border-2 px-3 py-3 text-sm font-semibold text-left touch-target", pagamento === p ? "border-primary-600 bg-primary-50 text-ink" : "border-surface-border bg-white text-ink")}>
              {PAGAMENTOS[p]}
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
              <div className="space-y-2" data-foto-ja-enviada>
                {corrigir.fotoLocal && <Miniatura src={corrigir.fotoLocal} alt="foto do cupom" pendente />}
                <p className="text-sm text-ink-muted">{corrigir.fotoLocal ? "A foto do cupom continua esta." : "A foto do cupom já enviada continua valendo."}</p>
                <BotaoFoto rotulo="Trocar a foto do cupom" onFoto={setFoto} />
              </div>
            ) : <BotaoFoto grande rotulo={politica.exigeFoto ? "Foto do cupom" : "Foto do cupom (opcional)"} onFoto={setFoto} />}
        </div>
        {avisoLimite && <p className="rounded-card bg-surface-alt p-3 text-sm text-ink" role="status" data-aviso-limite>{avisoLimite}</p>}
        <button type="button" disabled={!pronta || gravando} onClick={lancar} data-salvar-despesa
          className="w-full rounded-card bg-primary-600 text-white py-4 text-base font-bold disabled:opacity-40 touch-target">{corrigir ? "Salvar correção" : "Lançar"}</button>
        {!pronta && falta.length > 0 && <p className="text-sm text-ink-muted text-center" data-falta-despesa>{textoFaltaDespesa(falta)}</p>}
      </div>
    </Modal>
  );
}
