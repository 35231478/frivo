"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Plus, RefreshCw, X } from "lucide-react";
import { toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { ClienteCombobox } from "@/components/ui/cliente-combobox";
import { erroDaResposta, usePodeGerenciarConfig } from "@/components/config/permissao-config";
import { formatarMoeda } from "@/lib/utils";
import {
  DIA_MAX, DIA_MIN, MAX_ENVIOS_LIMITE, MAX_ETAPAS, MSG_REGUA, motivoNaoSalvarRegua, rotuloEtapa, textoEtapa,
} from "@/lib/financeiro/regua-cobranca";

interface ClienteFora { id: string; nome: string; nomeFantasia: string | null }
interface Leitura { ativa: boolean; dias: number[]; maxEnvios: number; clientesFora: ClienteFora[]; emailAtivo: boolean }
interface ItemPrevia { contaId: string; numero: string; descricao: string; cliente: string; vencimento: string; saldo: number; etapa: number; para: string[]; motivo: string | null }

const br = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`;
const nomeCliente = (c: ClienteFora) => c.nomeFantasia || c.nome;
const PREVIA_EXPLICA = "O que a rotina de amanhã cedo mandaria se rodasse agora (cada parcela, a etapa do dia e para quem vai).";
const FORA_EXPLICA = "O cliente fora da régua não recebe os lembretes automáticos. O envio manual da cobrança continua.";

/**
 * Configurações › Régua de cobrança (Cobrança C2): ligar a régua, os dias em relação ao vencimento, o limite de lembretes
 * por parcela, os clientes fora da régua e a prévia do dia. Salvar só depois de ler o que está gravado. Editar:
 * Configurações › gerenciar.
 */
export function ReguaCobrancaConfig() {
  const podeEditar = usePodeGerenciarConfig();
  const [leitura, setLeitura] = useState<"lendo" | "ok" | "falhou">("lendo");
  const [ativa, setAtiva] = useState(false);
  const [dias, setDias] = useState<number[]>([]);
  const [maxEnvios, setMaxEnvios] = useState("");
  const [emailAtivo, setEmailAtivo] = useState(true);
  const [fora, setFora] = useState<ClienteFora[]>([]);
  const [novoN, setNovoN] = useState("1");
  const [novoLado, setNovoLado] = useState<"antes" | "dia" | "depois">("depois");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [clienteId, setClienteId] = useState("");
  const [mexendo, setMexendo] = useState("");
  const [previa, setPrevia] = useState<ItemPrevia[] | null>(null);
  const [lendoPrevia, setLendoPrevia] = useState(false);

  const carregarPrevia = useCallback(async () => {
    setLendoPrevia(true);
    try {
      const r = await fetch("/api/configuracoes/regua-cobranca/previa", { cache: "no-store" });
      const d = r.ok ? await r.json() : null;
      setPrevia(Array.isArray(d?.itens) ? d.itens : []);
    } catch { setPrevia([]); } finally { setLendoPrevia(false); }
  }, []);

  useEffect(() => {
    fetch("/api/configuracoes/regua-cobranca", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d: Leitura | null) => {
      if (!d || !Array.isArray(d.dias)) { setLeitura("falhou"); return; }
      setAtiva(d.ativa); setDias(d.dias); setMaxEnvios(String(d.maxEnvios)); setEmailAtivo(d.emailAtivo); setFora(d.clientesFora ?? []);
      setLeitura("ok");
    }).catch(() => setLeitura("falhou"));
    void carregarPrevia();
  }, [carregarPrevia]);

  function adicionarEtapa() {
    const n = Number(novoN);
    const d = novoLado === "dia" ? 0 : novoLado === "antes" ? -n : n;
    if (novoLado !== "dia" && (!Number.isInteger(n) || n < 1)) { setErro(MSG_REGUA.diasInvalidos); return; }
    if (d < DIA_MIN || d > DIA_MAX || dias.includes(d) || dias.length >= MAX_ETAPAS) { setErro(MSG_REGUA.diasInvalidos); return; }
    setErro("");
    setDias((l) => [...l, d].sort((a, b) => a - b));
  }

  async function salvar() {
    if (leitura !== "ok") return;
    const corpo = { ativa, dias, maxEnvios: Number(maxEnvios) };
    const motivo = motivoNaoSalvarRegua(corpo);
    if (motivo) { setErro(motivo); return; }
    setErro(""); setSalvando(true);
    try {
      const r = await fetch("/api/configuracoes/regua-cobranca", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      if (!r.ok) { setErro(await erroDaResposta(r, "Não foi possível salvar.")); return; }
      const d = await r.json();
      setDias(d.dias); setMaxEnvios(String(d.maxEnvios)); setAtiva(d.ativa);
      toast(MSG_REGUA.salvo);
      void carregarPrevia();
    } catch { setErro("Erro de conexão."); } finally { setSalvando(false); }
  }

  async function mudarCliente(id: string, ficaNaRegua: boolean) {
    setMexendo(id);
    try {
      const r = await fetch("/api/configuracoes/regua-cobranca/clientes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clienteId: id, ativa: ficaNaRegua }) });
      if (!r.ok) { toast(await erroDaResposta(r, "Não foi possível mudar o cliente."), "erro"); return; }
      setFora((await r.json()).clientesFora ?? []);
      setClienteId("");
      toast(ficaNaRegua ? MSG_REGUA.clienteVolta : MSG_REGUA.clienteFora);
      void carregarPrevia();
    } catch { toast("Erro de conexão.", "erro"); } finally { setMexendo(""); }
  }

  const maxNum = Number(maxEnvios);
  const limiteCurto = Number.isInteger(maxNum) && maxNum > 0 && maxNum < dias.length;

  return (
    <div className="space-y-4" data-config-regua>
      {leitura === "ok" && !emailAtivo && (
        <p className="flex items-start gap-2 rounded-lg bg-atencao-claro border border-atencao px-3 py-2.5 text-sm text-atencao-texto" data-regua-sem-email>
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{MSG_REGUA.semEmail} <Link href="/configuracoes?secao=email" className="font-medium underline">Configurar o e-mail</Link></span>
        </p>
      )}

      <fieldset disabled={!podeEditar || leitura !== "ok"} className="min-w-0 space-y-4">
        <section className="bg-white rounded-card border border-surface-border p-4 sm:p-5 space-y-4">
          <div data-regua-ativa>
            <ToggleSwitch checked={ativa} onChange={setAtiva} disabled={!podeEditar || leitura !== "ok"} label="Mandar os lembretes automáticos por e-mail"
              description="Todo dia de manhã, para as parcelas em aberto" dica={MSG_REGUA.dica} />
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-ink">Quando mandar</h3>
            <ul className="flex flex-wrap gap-2" data-regua-dias>
              {dias.map((d) => (
                <li key={d} className="inline-flex items-center gap-2 rounded-full border border-surface-border bg-surface-alt pl-3 pr-1 py-1 text-sm" data-etapa={d}>
                  <b className="tabular-nums">{rotuloEtapa(d)}</b><span className="text-ink-muted">{textoEtapa(d)}</span>
                  <button type="button" onClick={() => setDias((l) => l.filter((x) => x !== d))} disabled={dias.length <= 1}
                    className="rounded-full p-1 text-ink-muted hover:text-ink hover:bg-white disabled:opacity-40" aria-label={`Tirar ${rotuloEtapa(d)}`} data-tirar-etapa={d}>
                    <X className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-end gap-2">
              {novoLado !== "dia" && (
                <Input type="number" min={1} max={novoLado === "antes" ? -DIA_MIN : DIA_MAX} value={novoN} onChange={(e) => setNovoN(e.target.value)}
                  className="w-20" aria-label="Dias" data-nova-etapa-dias />
              )}
              <Select value={novoLado} onChange={(e) => setNovoLado(e.target.value as typeof novoLado)} className="w-auto" aria-label="Antes ou depois do vencimento" data-nova-etapa-lado>
                <option value="antes">dias antes do vencimento</option>
                <option value="dia">no dia do vencimento</option>
                <option value="depois">dias depois do vencimento</option>
              </Select>
              <Button type="button" variant="outline" onClick={adicionarEtapa} disabled={dias.length >= MAX_ETAPAS} data-adicionar-etapa><Plus className="w-4 h-4" />Adicionar</Button>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-sm font-semibold text-ink" htmlFor="regua-max">Limite de lembretes por parcela</label>
            <div className="flex items-center gap-2">
              <Input id="regua-max" type="number" min={1} max={MAX_ENVIOS_LIMITE} value={maxEnvios} onChange={(e) => setMaxEnvios(e.target.value)} className="w-24" data-regua-max />
              <span className="text-xs text-ink-muted">de 1 a {MAX_ENVIOS_LIMITE}; o envio manual não conta</span>
            </div>
            {limiteCurto && <p className="text-xs text-atencao-texto" data-regua-limite-curto>{MSG_REGUA.limiteMenorQueEtapas}</p>}
          </div>
        </section>
      </fieldset>

      {leitura === "falhou" && <p role="alert" className="text-sm text-atrasado-texto" data-regua-falha-leitura>{MSG_REGUA.falhaLeitura}</p>}
      {erro && <p role="alert" className="text-sm text-atrasado-texto" data-regua-erro>{erro}</p>}
      {podeEditar && (
        <div className="flex justify-end">
          <Button type="button" loading={salvando} disabled={leitura !== "ok"} onClick={salvar} data-salvar-regua>Salvar régua</Button>
        </div>
      )}

      <section className="bg-white rounded-card border border-surface-border p-4 sm:p-5 space-y-3" data-regua-fora>
        <div>
          <h3 className="text-sm font-semibold text-ink">Clientes fora da régua</h3>
          <p className="text-xs text-ink-muted">{FORA_EXPLICA}</p>
        </div>
        {podeEditar && (
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="flex-1 min-w-0"><ClienteCombobox value={clienteId} onChange={(id) => setClienteId(id)} /></div>
            <Button type="button" variant="outline" disabled={!clienteId || !!mexendo} loading={!!mexendo && mexendo === clienteId}
              onClick={() => mudarCliente(clienteId, false)} data-tirar-cliente>Tirar da régua</Button>
          </div>
        )}
        {fora.length === 0 ? <p className="text-sm text-ink-muted" data-regua-fora-vazio>{MSG_REGUA.vazioFora}</p> : (
          <ul className="divide-y divide-surface-linha">
            {fora.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-2 py-2" data-cliente-fora={c.id}>
                <span className="text-sm text-ink min-w-0 truncate">{nomeCliente(c)}</span>
                {podeEditar && <Button type="button" size="sm" variant="outline" loading={mexendo === c.id} disabled={!!mexendo} onClick={() => mudarCliente(c.id, true)} data-voltar-cliente={c.id}>Pôr de volta</Button>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="bg-white rounded-card border border-surface-border p-4 sm:p-5 space-y-3" data-regua-previa>
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-ink">Lembretes de hoje {previa && <span className="text-ink-muted font-normal">({previa.length})</span>}</h3>
            <p className="text-xs text-ink-muted">{PREVIA_EXPLICA}</p>
          </div>
          <Button type="button" size="sm" variant="outline" onClick={carregarPrevia} loading={lendoPrevia} data-atualizar-previa><RefreshCw className="w-4 h-4" />Atualizar</Button>
        </div>
        {!ativa && leitura === "ok" && <p className="text-xs text-ink-muted" data-previa-desligada>A régua está desligada: nada sai até ligar e salvar.</p>}
        {previa === null ? <p className="text-sm text-ink-muted">Carregando...</p> : previa.length === 0 ? <p className="text-sm text-ink-muted" data-previa-vazia>{MSG_REGUA.vazioPrevia}</p> : (
          <>
            <table className="hidden sm:table w-full text-sm">
              <thead><tr className="text-left text-xs text-ink-muted border-b border-surface-border">
                <th className="py-2 pr-3 font-medium">Cliente</th><th className="py-2 pr-3 font-medium">Parcela</th><th className="py-2 pr-3 font-medium">Vencimento</th>
                <th className="py-2 pr-3 font-medium">Etapa</th><th className="py-2 pr-3 font-medium text-right">Saldo</th><th className="py-2 font-medium">Para</th>
              </tr></thead>
              <tbody className="divide-y divide-surface-linha">
                {previa.map((i) => (
                  <tr key={i.contaId} data-previa-item={i.contaId}>
                    <td className="py-2 pr-3">{i.cliente}</td>
                    <td className="py-2 pr-3"><Link href={`/financeiro/contas-receber?conta=${i.contaId}`} className="text-primary-600 hover:underline">{i.numero}</Link> <span className="text-ink-muted">{i.descricao}</span></td>
                    <td className="py-2 pr-3 tabular-nums">{br(i.vencimento)}</td>
                    <td className="py-2 pr-3 font-medium tabular-nums">{rotuloEtapa(i.etapa)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{formatarMoeda(i.saldo)}</td>
                    <td className="py-2 break-all">{i.motivo ? <span className="text-atencao-texto" data-previa-motivo>{i.motivo}</span> : i.para.join(", ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="sm:hidden space-y-2">
              {previa.map((i) => (
                <li key={i.contaId} className="rounded-lg border border-surface-border p-3 space-y-1 text-sm" data-previa-cartao={i.contaId}>
                  <div className="flex items-baseline justify-between gap-2"><b className="min-w-0 truncate">{i.cliente}</b><span className="font-medium tabular-nums">{rotuloEtapa(i.etapa)}</span></div>
                  <p className="text-ink-muted"><Link href={`/financeiro/contas-receber?conta=${i.contaId}`} className="text-primary-600">{i.numero}</Link> · vence {br(i.vencimento)} · {formatarMoeda(i.saldo)}</p>
                  <p className="break-all">{i.motivo ? <span className="text-atencao-texto">{i.motivo}</span> : i.para.join(", ")}</p>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
