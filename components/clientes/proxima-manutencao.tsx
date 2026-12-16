"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CalendarClock, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { InputData } from "@/components/ui/input-data";
import { StatusPill } from "@/components/ui/status-pill";
import { FormSection } from "@/components/ui/form-field";
import { confirmar, toast } from "@/components/ui/avisos";
import { cn, formatarMoeda } from "@/lib/utils";
import { dataBR, hojeISO } from "@/lib/pmoc";
import {
  LABEL_SITUACAO_RETORNO, MSG_CLIENTE_COM_CONTRATO, PRAZOS_RETORNO, TOM_SITUACAO_RETORNO, URL_RETORNOS_PREVISTOS, dataDoRetorno, retornoEmAberto,
  type PrazoRetorno,
} from "@/lib/retornos/regras";
import type { OpcoesRetorno, RetornoDaTela } from "@/lib/retornos/servidor";

type Escolha = PrazoRetorno | "data";
const ROTULO_ESCOLHA: Record<string, string> = { 6: "Em 6 meses", 12: "Em 12 meses", data: "Escolher data" };

/** O selo da situação: o adiado mostra de que data veio */
function Situacao({ r }: { r: RetornoDaTela }) {
  const texto = r.situacao === "ADIADO" && r.dataOriginal ? `Adiado de ${dataBR(r.dataOriginal).slice(0, 5)}` : LABEL_SITUACAO_RETORNO[r.situacao];
  return <StatusPill tom={TOM_SITUACAO_RETORNO[r.situacao]} tamanho="sm" data-situacao-retorno={r.situacao}>{texto}</StatusPill>;
}

const qtdEquip = (n: number) => (n === 1 ? "1 equipamento" : `${n} equipamentos`);

/**
 * RETORNO PROGRAMADO na ficha do cliente: a próxima manutenção combinada (aviso, não OS). Ver: Retorno programado ›
 * visualizar. Combinar, editar e excluir: › gerenciar. Cliente com contrato ativo: a manutenção segue o contrato.
 */
export function ProximaManutencao({ clienteId, podeGerenciar }: { clienteId: string; podeGerenciar: boolean }) {
  const [dados, setDados] = useState<{ retornos: RetornoDaTela[]; comContrato: boolean; opcoes: OpcoesRetorno | null } | null>(null);
  const [erroCarga, setErroCarga] = useState(false);
  const [editando, setEditando] = useState<RetornoDaTela | "novo" | null>(null);
  const [verAnteriores, setVerAnteriores] = useState(false);

  const carregar = useCallback(async () => {
    try {
      const r = await fetch(`/api/clientes/${clienteId}/retornos`, { cache: "no-store" });
      if (!r.ok) throw new Error();
      const j = await r.json();
      if (!Array.isArray(j?.retornos)) throw new Error();
      setDados({ retornos: j.retornos, comContrato: !!j.comContrato, opcoes: j.opcoes ?? null }); setErroCarga(false);
    } catch { setErroCarga(true); }
  }, [clienteId]);
  useEffect(() => { void carregar(); }, [carregar]);

  async function excluir(r: RetornoDaTela) {
    const ok = await confirmar({
      titulo: "Excluir retorno", perigo: true, confirmarTexto: "Excluir",
      mensagem: `Excluir a manutenção prevista para ${dataBR(r.dataPrevista)}? Some da ficha e de Pendências.`,
    });
    if (!ok) return;
    const resp = await fetch(`/api/clientes/${clienteId}/retornos/${r.id}`, { method: "DELETE" });
    if (!resp.ok) { toast((await resp.json().catch(() => ({}))).erro ?? "Não foi possível excluir.", "erro"); return; }
    toast("Retorno excluído.");
    void carregar();
  }

  const abertos = dados?.retornos.filter((r) => retornoEmAberto(r.situacao)) ?? [];
  const anteriores = dados?.retornos.filter((r) => !retornoEmAberto(r.situacao)) ?? [];
  const podeCriar = podeGerenciar && !!dados && !dados.comContrato;

  return (
    <FormSection title="Próxima manutenção" icon={<CalendarClock className="w-3.5 h-3.5" />}>
      <div className="space-y-3" data-proxima-manutencao>
        {erroCarga && <p className="text-sm text-atrasado" role="alert">Não foi possível carregar. <button type="button" className="underline" onClick={() => void carregar()}>Tentar de novo</button></p>}
        {!dados && !erroCarga && <p className="text-sm text-ink-muted">Carregando…</p>}
        {dados?.comContrato && <p className="text-sm text-ink-muted" data-retorno-com-contrato>{MSG_CLIENTE_COM_CONTRATO}</p>}
        {dados && abertos.length === 0 && !dados.comContrato && (
          <p className="text-sm text-ink-muted" data-retorno-vazio>Nenhuma manutenção combinada. É um aviso em Pendências, não uma OS.</p>
        )}
        {abertos.length > 0 && (
          <ul className="divide-y divide-surface-border" data-retornos-abertos>
            {abertos.map((r) => (
              <li key={r.id} className="py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5" data-retorno={r.id}>
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-ink flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-semibold tabular-nums">{dataBR(r.dataPrevista)}</span>
                    <span>{r.tipoOs?.nome ?? "Manutenção"}</span>
                    <span className="text-ink-muted">{qtdEquip(r.equipamentos.length)}</span>
                    <Situacao r={r} />
                  </p>
                  <p className="text-xs text-ink-muted mt-0.5 break-words">
                    {[r.unidade?.nome, r.equipamentos.map((e) => e.nome).join(", "), r.valorEstimado ? `última vez ${formatarMoeda(r.valorEstimado)}` : null].filter(Boolean).join(" · ")}
                  </p>
                </div>
                {podeGerenciar && (
                  <div className="flex gap-1.5">
                    <Button type="button" size="sm" variant="outline" onClick={() => setEditando(r)} data-editar-retorno><Pencil className="w-3.5 h-3.5" />Editar</Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => void excluir(r)} data-excluir-retorno><Trash2 className="w-3.5 h-3.5" />Excluir</Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {podeCriar && (
          <Button type="button" size="sm" variant="secondary" onClick={() => setEditando("novo")} data-novo-retorno><Plus className="w-3.5 h-3.5" />Novo retorno</Button>
        )}
        {anteriores.length > 0 && (
          <div>
            <button type="button" className="text-xs text-acento hover:underline" onClick={() => setVerAnteriores((v) => !v)} aria-expanded={verAnteriores} data-ver-anteriores>
              {verAnteriores ? "Ocultar anteriores" : `Ver anteriores (${anteriores.length})`}
            </button>
            {verAnteriores && (
              <ul className="mt-2 space-y-1.5" data-retornos-anteriores>
                {anteriores.map((r) => (
                  <li key={r.id} className="text-xs text-ink-muted flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="tabular-nums">{dataBR(r.dataPrevista)}</span>
                    <span>{r.tipoOs?.nome ?? "Manutenção"}</span>
                    <Situacao r={r} />
                    {r.motivo && <span className="break-words">{r.motivo}</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {dados && (
          <Link href={URL_RETORNOS_PREVISTOS} className="block text-xs text-acento hover:underline" data-ver-retornos>Ver todos os retornos</Link>
        )}
      </div>
      {editando && dados?.opcoes && (
        <FormularioRetorno clienteId={clienteId} opcoes={dados.opcoes} atual={editando === "novo" ? null : editando}
          onFechar={() => setEditando(null)} onSalvo={() => { setEditando(null); void carregar(); }} />
      )}
    </FormSection>
  );
}

function FormularioRetorno({ clienteId, opcoes, atual, onFechar, onSalvo }: {
  clienteId: string; opcoes: OpcoesRetorno; atual: RetornoDaTela | null; onFechar: () => void; onSalvo: () => void;
}) {
  const hoje = hojeISO();
  const [unidadeId, setUnidadeId] = useState(atual ? (atual.unidade?.id ?? "") : (opcoes.unidades.length === 1 ? opcoes.unidades[0].id : ""));
  const [equipamentoIds, setEquipamentoIds] = useState<string[]>(atual?.equipamentos.map((e) => e.id) ?? []);
  const [tipoOsId, setTipoOsId] = useState(atual?.tipoOs?.id ?? "");
  const [escolha, setEscolha] = useState<Escolha>(atual ? "data" : 12);
  const [dataEscolhida, setDataEscolhida] = useState(atual?.dataPrevista ?? "");
  const [observacao, setObservacao] = useState(atual?.observacao ?? "");
  const [salvando, setSalvando] = useState(false);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);

  const dataPrevista = escolha === "data" ? dataEscolhida : dataDoRetorno(hoje, escolha);
  // Os equipamentos do local escolhido; sem local, todos os do cliente com o nome do local
  const equipamentos = useMemo(() => {
    const us = unidadeId ? opcoes.unidades.filter((u) => u.id === unidadeId) : opcoes.unidades;
    return us.flatMap((u) => u.equipamentos.map((e) => ({ id: e.id, nome: unidadeId || us.length === 1 ? e.nome : `${e.nome} (${u.nome})` })));
  }, [opcoes, unidadeId]);
  const marcar = (id: string) => setEquipamentoIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  async function salvar() {
    setSalvando(true); setErro(null); setErros({});
    const corpo = {
      unidadeId: unidadeId || null, tipoOsId: tipoOsId || null, dataPrevista,
      equipamentoIds: equipamentoIds.filter((id) => equipamentos.some((e) => e.id === id)), observacao: observacao.trim() || null,
    };
    try {
      const r = await fetch(atual ? `/api/clientes/${clienteId}/retornos/${atual.id}` : `/api/clientes/${clienteId}/retornos`, {
        method: atual ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErros(j.campos ?? {}); setErro(j.campos ? null : (j.erro ?? "Não foi possível salvar.")); return; }
      toast(atual ? "Retorno salvo." : "Retorno combinado.");
      onSalvo();
    } catch {
      setErro("Sem conexão. Tente de novo.");
    } finally { setSalvando(false); }
  }

  return (
    <Modal aberto onFechar={onFechar} titulo={atual ? "Editar retorno" : "Novo retorno"} tamanho="lg" folha>
      <div className="space-y-4" data-form-retorno>
        <div className="space-y-1.5">
          <p className="text-sm font-medium text-ink">Data prevista</p>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Data prevista">
            {([...PRAZOS_RETORNO, "data"] as Escolha[]).map((o) => (
              <button key={o} type="button" role="radio" aria-checked={escolha === o} onClick={() => setEscolha(o)} data-escolha-retorno={o}
                className={cn("text-sm px-3 py-1.5 rounded-lg border transition-colors", escolha === o ? "border-acento bg-acento-claro/50 text-ink font-medium" : "border-surface-border text-ink-muted hover:border-primary-200")}>
                {ROTULO_ESCOLHA[o]}
              </button>
            ))}
          </div>
          {escolha === "data"
            ? <InputData value={dataEscolhida} onChange={setDataEscolhida} aria-label="Data prevista" className="max-w-[12rem]" />
            : <p className="text-sm text-ink" data-data-calculada>Retorno previsto em <strong className="tabular-nums">{dataBR(dataPrevista)}</strong></p>}
          {erros.dataPrevista && <p className="text-xs text-atrasado" role="alert">{erros.dataPrevista}</p>}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1.5 block">
            <span className="text-sm font-medium text-ink">Local</span>
            <Select value={unidadeId} onChange={(e) => { setUnidadeId(e.target.value); setEquipamentoIds([]); }} error={!!erros.unidadeId} aria-label="Local">
              <option value="">Sem local definido</option>
              {opcoes.unidades.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
            </Select>
            {erros.unidadeId && <span className="text-xs text-atrasado block">{erros.unidadeId}</span>}
          </label>
          <label className="space-y-1.5 block">
            <span className="text-sm font-medium text-ink">Serviço</span>
            <Select value={tipoOsId} onChange={(e) => setTipoOsId(e.target.value)} error={!!erros.tipoOsId} aria-label="Serviço">
              <option value="">Não definido</option>
              {opcoes.tiposOs.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
            </Select>
            {erros.tipoOsId && <span className="text-xs text-atrasado block">{erros.tipoOsId}</span>}
          </label>
        </div>

        <fieldset className="space-y-1.5 min-w-0">
          <legend className="text-sm font-medium text-ink">Equipamentos</legend>
          {equipamentos.length === 0 ? (
            <p className="text-sm text-ink-muted">Nenhum equipamento cadastrado {unidadeId ? "neste local" : "para o cliente"}.</p>
          ) : (
            <div className="max-h-48 overflow-y-auto rounded-lg border border-surface-border divide-y divide-surface-border" data-equipamentos-retorno>
              {equipamentos.map((e) => (
                <label key={e.id} className="flex items-center gap-2 px-3 py-2 text-sm text-ink cursor-pointer hover:bg-surface-page">
                  <input type="checkbox" checked={equipamentoIds.includes(e.id)} onChange={() => marcar(e.id)} className="accent-current" />
                  <span className="min-w-0 break-words">{e.nome}</span>
                </label>
              ))}
            </div>
          )}
          {erros.equipamentoIds && <p className="text-xs text-atrasado">{erros.equipamentoIds}</p>}
        </fieldset>

        <label className="space-y-1.5 block">
          <span className="text-sm font-medium text-ink">Observação</span>
          <Textarea value={observacao} onChange={(e) => setObservacao(e.target.value)} rows={2} maxLength={500} aria-label="Observação" />
        </label>

        <p className="text-xs text-ink-muted">Não entra na agenda nem na lista de OS. Avisa em Pendências antes da data.</p>
        {erro && <p className="text-sm font-medium text-atrasado" role="alert" data-erro-retorno>{erro}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onFechar}>Voltar</Button>
          <Button type="button" onClick={salvar} loading={salvando} disabled={!dataPrevista} data-salvar-retorno>Salvar</Button>
        </div>
      </div>
    </Modal>
  );
}
