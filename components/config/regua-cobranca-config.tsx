"use client";

import { useGravarConfig } from "@/lib/ao-mesmo-tempo/gravar";
import { VoltarAoPadrao } from "@/components/config/voltar-ao-padrao";
import { PADRAO_REGUA } from "@/lib/config/padroes";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, MessageCircle, Plus, RefreshCw, X } from "lucide-react";
import { toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { FormField } from "@/components/ui/form-field";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { ClienteCombobox } from "@/components/ui/cliente-combobox";
import { erroDaResposta, usePodeGerenciarConfig } from "@/components/config/permissao-config";
import { formatarMoeda } from "@/lib/utils";
import {
  DIA_MAX, DIA_MIN, MAX_ENVIOS_LIMITE, MAX_ETAPAS, MSG_REGUA, MSG_REGUA_WHATSAPP, VARIAVEIS_WHATSAPP, motivoNaoSalvarRegua, motivoNaoSalvarWhatsapp,
  rotuloEtapa, semModelosSumidos, textoEtapa, valoresWhatsapp, WHATSAPP_DESLIGADO, type ConfigReguaWhatsapp,
  REGUA_PADRAO,
} from "@/lib/financeiro/regua-cobranca";
import { preencher } from "@/lib/whatsapp/modelos";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

interface ClienteFora { id: string; nome: string; nomeFantasia: string | null }
interface ModeloRegua { id: string; nome: string; idioma: string; corpo: string; variaveis: number }
interface SituacaoWhatsapp { modulo: boolean; conectado: boolean; modelos: ModeloRegua[] }
interface Leitura {
  ativa: boolean; dias: number[]; maxEnvios: number; clientesFora: ClienteFora[]; emailAtivo: boolean;
  whatsapp?: ConfigReguaWhatsapp; situacaoWhatsapp?: SituacaoWhatsapp;
}
interface ItemPrevia {
  contaId: string; numero: string; descricao: string; cliente: string; vencimento: string; saldo: number; etapa: number;
  canal?: "EMAIL" | "WHATSAPP"; para: string[]; motivo: string | null;
}

const br = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`;
const nomeCliente = (c: ClienteFora) => c.nomeFantasia || c.nome;
const PREVIA_EXPLICA = "O que a rotina de hoje manda (ou mandou, se já rodou às 9h30): cada parcela, a etapa do dia e para quem vai.";
const FORA_EXPLICA = "O cliente fora da régua não recebe os lembretes automáticos. O envio manual da cobrança continua.";
const SITUACAO_VAZIA: SituacaoWhatsapp = { modulo: false, conectado: false, modelos: [] };
const rotuloCanal = (c: ItemPrevia["canal"]) => (c === "WHATSAPP" ? "WhatsApp" : "E-mail");
/** O exemplo que a tela mostra do modelo escolhido, com as variáveis preenchidas na ordem da régua */
const EXEMPLO = { cliente: "Clima Total", valor: "R$ 1.250,00", vencimento: "10/02/2027", descricao: "Manutenção mensal (1/12)" };
const exemploDoModelo = (m: ModeloRegua) => preencher(m.corpo, valoresWhatsapp(EXEMPLO, m.variaveis));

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
  const erros = useErrosDoFormulario();
  const [salvando, setSalvando] = useState(false);
  const [clienteId, setClienteId] = useState("");
  const [mexendo, setMexendo] = useState("");
  const [previa, setPrevia] = useState<ItemPrevia[] | null>(null);
  /** Fim de semana ou feriado: por que nada sai hoje */
  const [semEnvio, setSemEnvio] = useState<string | null>(null);
  const [wa, setWa] = useState<ConfigReguaWhatsapp>(WHATSAPP_DESLIGADO);
  const [situacao, setSituacao] = useState<SituacaoWhatsapp>(SITUACAO_VAZIA);
  const [lendoPrevia, setLendoPrevia] = useState(false);
  const [falhouPrevia, setFalhouPrevia] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const gravar = useGravarConfig("/api/configuracoes/regua-cobranca", { ativa, dias, maxEnvios: Number(maxEnvios), whatsapp: wa }, { pronto: leitura === "ok" });

  const carregarPrevia = useCallback(async () => {
    setLendoPrevia(true); setFalhouPrevia(false);
    try {
      const r = await fetch("/api/configuracoes/regua-cobranca/previa", { cache: "no-store" });
      const d = r.ok ? await r.json() : null;
      if (Array.isArray(d?.itens)) { setPrevia(d.itens); setSemEnvio(d.semEnvio ?? null); } else setFalhouPrevia(true);
    } catch { setFalhouPrevia(true); } finally { setLendoPrevia(false); }
  }, []);

  useEffect(() => {
    fetch("/api/configuracoes/regua-cobranca", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d: Leitura | null) => {
      if (!d || !Array.isArray(d.dias)) { setLeitura("falhou"); return; }
      setAtiva(d.ativa); setDias(d.dias); setMaxEnvios(String(d.maxEnvios)); setEmailAtivo(d.emailAtivo); setFora(d.clientesFora ?? []);
      setWa(d.whatsapp ?? WHATSAPP_DESLIGADO); setSituacao(d.situacaoWhatsapp ?? SITUACAO_VAZIA);
      setLeitura("ok");
    }).catch(() => setLeitura("falhou"));
    void carregarPrevia();
  }, [carregarPrevia, tentativa]);

  function adicionarEtapa() {
    const n = Number(novoN);
    const d = novoLado === "dia" ? 0 : novoLado === "antes" ? -n : n;
    if (novoLado !== "dia" && (!Number.isInteger(n) || n < 1)) { erros.definirCampo("dias", MSG_REGUA.diasInvalidos); return; }
    if (d < DIA_MIN || d > DIA_MAX || dias.includes(d) || dias.length >= MAX_ETAPAS) { erros.definirCampo("dias", MSG_REGUA.diasInvalidos); return; }
    erros.limpar("dias");
    setDias((l) => [...l, d].sort((a, b) => a - b));
  }

  async function salvar() {
    if (leitura !== "ok") return;
    const waSalvar = semModelosSumidos(wa, situacao.modelos);
    const corpo = { ativa, dias, maxEnvios: Number(maxEnvios), whatsapp: waSalvar };
    // Tudo o que falta de uma vez, cada motivo no seu campo
    const doModelo = (id: string | null) => motivoNaoSalvarWhatsapp({ ativo: false, modeloAntesId: id, modeloAtrasoId: null }, situacao.modelos);
    const motivos = {
      dias: motivoNaoSalvarRegua({ dias, maxEnvios: 1 }),
      maxEnvios: motivoNaoSalvarRegua({ dias: [0], maxEnvios: corpo.maxEnvios }),
      modeloAntesId: waPronto ? doModelo(waSalvar.modeloAntesId) ?? (waSalvar.modeloAtrasoId ? null : motivoNaoSalvarWhatsapp(waSalvar, situacao.modelos)) : null,
      modeloAtrasoId: waPronto ? doModelo(waSalvar.modeloAtrasoId) : null,
    };
    const campos = Object.fromEntries(Object.entries(motivos).filter((x): x is [string, string] => !!x[1]));
    // Sem modelos na tela (WhatsApp desconectado), o motivo não tem campo: vai para a faixa
    if (!erros.validar(campos, waPronto ? null : motivoNaoSalvarWhatsapp(waSalvar, situacao.modelos))) return;
    setSalvando(true);
    try {
      const r = await gravar(corpo);
      if (!r.ok) { erros.erroDaApi(await r.json().catch(() => null), "Não foi possível salvar. Tente de novo."); return; }
      const d = await r.json();
      setDias(d.dias); setMaxEnvios(String(d.maxEnvios)); setAtiva(d.ativa); if (d.whatsapp) setWa(d.whatsapp);
      toast(MSG_REGUA.salvo);
      void carregarPrevia();
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  async function mudarCliente(id: string, ficaNaRegua: boolean) {
    setMexendo(id);
    try {
      const r = await fetch("/api/configuracoes/regua-cobranca/clientes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clienteId: id, ativa: ficaNaRegua }) });
      if (!r.ok) { toast(await erroDaResposta(r, "Não foi possível mudar o cliente. Tente de novo."), "erro"); return; }
      setFora((await r.json()).clientesFora ?? []);
      setClienteId("");
      toast(ficaNaRegua ? MSG_REGUA.clienteVolta : MSG_REGUA.clienteFora);
      void carregarPrevia();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setMexendo(""); }
  }

  const modeloAntes = situacao.modelos.find((m) => m.id === wa.modeloAntesId) ?? null;
  const modeloAtraso = situacao.modelos.find((m) => m.id === wa.modeloAtrasoId) ?? null;
  const waPronto = situacao.modulo && situacao.conectado && situacao.modelos.length > 0;
  const avisoWa = !situacao.modulo ? MSG_REGUA_WHATSAPP.semModulo : !situacao.conectado ? MSG_REGUA_WHATSAPP.semNumero : !situacao.modelos.length ? MSG_REGUA_WHATSAPP.semModelos : "";

  const maxNum = Number(maxEnvios);
  const limiteCurto = Number.isInteger(maxNum) && maxNum > 0 && maxNum < dias.length;

  return (
    <ErrosDoFormulario valor={erros}>
    <div ref={erros.ref} className="space-y-4" data-config-regua>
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
              description="Nos dias úteis, de manhã, para as parcelas em aberto" dica={MSG_REGUA.dica} />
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
            <FormField label="Quando mandar" name="dias" valor={dias.length} rotuloOculto>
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
            </FormField>
          </div>

          <div className="space-y-1">
            <FormField label="Limite de lembretes por parcela" name="maxEnvios" valor={maxEnvios} className="gap-1 [&>label]:font-semibold">
            <div className="flex items-center gap-2">
              <Input id="regua-max" type="number" min={1} max={MAX_ENVIOS_LIMITE} value={maxEnvios} onChange={(e) => setMaxEnvios(e.target.value)} className="w-24" data-regua-max />
              <span className="text-xs text-ink-muted">de 1 a {MAX_ENVIOS_LIMITE}; o envio manual não conta</span>
            </div>
            </FormField>
            {limiteCurto && <p className="text-xs text-atencao-texto" data-regua-limite-curto>{MSG_REGUA.limiteMenorQueEtapas}</p>}
          </div>
        </section>

        <section className="bg-white rounded-card border border-surface-border p-4 sm:p-5 space-y-4" data-regua-whatsapp>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-ink"><MessageCircle className="w-4 h-4 text-ink-muted" />{MSG_REGUA_WHATSAPP.titulo}</h3>
          {leitura === "ok" && avisoWa && (
            <p className="flex items-start gap-2 rounded-lg bg-surface-alt border border-surface-border px-3 py-2.5 text-sm text-ink-muted" data-regua-whatsapp-aviso>
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{avisoWa}{situacao.modulo && <> <Link href="/configuracoes/whatsapp" className="font-medium underline text-ink">Abrir Configurações › WhatsApp</Link></>}</span>
            </p>
          )}
          <div data-regua-whatsapp-ativo>
            <ToggleSwitch checked={wa.ativo} onChange={(v) => setWa((w) => ({ ...w, ativo: v }))} disabled={!podeEditar || leitura !== "ok" || (!waPronto && !wa.ativo)}
              label={MSG_REGUA_WHATSAPP.ligar} description={MSG_REGUA_WHATSAPP.ligarDescricao} dica={MSG_REGUA_WHATSAPP.dica} />
          </div>
          {waPronto && (
            <div className="grid gap-4 sm:grid-cols-2">
              {([["modeloAntesId", MSG_REGUA_WHATSAPP.modeloAntes, modeloAntes], ["modeloAtrasoId", MSG_REGUA_WHATSAPP.modeloAtraso, modeloAtraso]] as const).map(([campo, rotulo, escolhido]) => (
                <div key={campo} className="min-w-0 space-y-1.5">
                  <FormField label={rotulo} name={campo} valor={`${wa.ativo}-${wa.modeloAntesId}-${wa.modeloAtrasoId}`}>
                  <Select id={`regua-${campo}`} value={wa[campo] ?? ""} onChange={(e) => setWa((w) => ({ ...w, [campo]: e.target.value || null }))} data-regua-modelo={campo}>
                    <option value="">{MSG_REGUA_WHATSAPP.nenhum}</option>
                    {situacao.modelos.map((m) => <option key={m.id} value={m.id}>{m.nome} ({m.idioma})</option>)}
                  </Select>
                  </FormField>
                  {escolhido && <p className="rounded-lg bg-surface-alt px-3 py-2 text-xs text-ink whitespace-pre-line break-words" data-regua-modelo-exemplo={campo}>{exemploDoModelo(escolhido)}</p>}
                </div>
              ))}
            </div>
          )}
          {waPronto && (
            <div className="text-xs text-ink-muted space-y-1" data-regua-whatsapp-variaveis>
              <p>As variáveis do modelo, na ordem: {VARIAVEIS_WHATSAPP.map((v, i) => `{{${i + 1}}} ${v}`).join(", ")}.</p>
              <p>{MSG_REGUA_WHATSAPP.destinatarios}</p>
            </div>
          )}
        </section>
      </fieldset>

      {leitura === "falhou" && <ErroAoCarregar compacto oque="a régua de cobrança" onTentar={() => { setLeitura("lendo"); setTentativa((n) => n + 1); }} data-regua-falha-leitura />}
      <ResumoDeErros />
      {podeEditar && (
        <div className="flex flex-wrap justify-end gap-2">
          <VoltarAoPadrao disabled={leitura !== "ok"} fica="Os clientes fora da régua ficam como estão." aplicar={() => {
            setAtiva(PADRAO_REGUA.reguaCobrancaAtiva); setMaxEnvios(String(PADRAO_REGUA.reguaCobrancaMaxEnvios)); setDias([...REGUA_PADRAO]); setWa((w) => ({ ...w, ativo: false })); erros.limparTudo();
          }} />
          <Button type="button" loading={salvando} disabled={leitura !== "ok"} onClick={salvar} data-salvar-regua>Salvar</Button>
        </div>
      )}

      <section className="bg-white rounded-card border border-surface-border p-4 sm:p-5 space-y-3" data-regua-fora>
        <div>
          <h3 className="text-sm font-semibold text-ink">Clientes fora da régua</h3>
          <p className="text-xs text-ink-muted">{FORA_EXPLICA}</p>
        </div>
        {podeEditar && (
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="flex-1 min-w-0"><ClienteCombobox semCriar soDoTipo value={clienteId} onChange={(id) => setClienteId(id)} /></div>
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
        {!ativa && !wa.ativo && leitura === "ok" && <p className="text-xs text-ink-muted" data-previa-desligada>A régua está desligada: nada sai até ligar e salvar.</p>}
        {!ativa && wa.ativo && leitura === "ok" && <p className="text-xs text-ink-muted" data-previa-so-whatsapp>O e-mail da régua está desligado: sai só o WhatsApp.</p>}
        {falhouPrevia ? <ErroAoCarregar compacto oque="os lembretes de hoje" onTentar={() => void carregarPrevia()} /> : previa === null ? <p className="text-sm text-ink-muted">Carregando...</p> : previa.length === 0 ? <PrimeiraVez compacto frase={semEnvio ?? MSG_REGUA.vazioPrevia} data-previa-vazia /> : (
          <>
            <table className="hidden sm:table w-full text-sm">
              <thead><tr className="text-left text-xs text-ink-muted border-b border-surface-border">
                <th className="py-2 pr-3 font-medium">Cliente</th><th className="py-2 pr-3 font-medium">Parcela</th><th className="py-2 pr-3 font-medium">Vencimento</th>
                <th className="py-2 pr-3 font-medium">Etapa</th><th className="py-2 pr-3 font-medium">Canal</th><th className="py-2 pr-3 font-medium text-right">Saldo</th><th className="py-2 font-medium">Para</th>
              </tr></thead>
              <tbody className="divide-y divide-surface-linha">
                {previa.map((i) => (
                  <tr key={`${i.contaId}-${i.canal ?? "EMAIL"}`} data-previa-item={i.contaId} data-previa-canal={i.canal ?? "EMAIL"}>
                    <td className="py-2 pr-3">{i.cliente}</td>
                    <td className="py-2 pr-3"><Link href={`/financeiro/contas-receber?conta=${i.contaId}`} className="text-primary-600 hover:underline">{i.numero}</Link> <span className="text-ink-muted">{i.descricao}</span></td>
                    <td className="py-2 pr-3 tabular-nums">{br(i.vencimento)}</td>
                    <td className="py-2 pr-3 font-medium tabular-nums">{rotuloEtapa(i.etapa)}</td>
                    <td className="py-2 pr-3">{rotuloCanal(i.canal)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{formatarMoeda(i.saldo)}</td>
                    <td className="py-2">{i.motivo ? <span className="text-atencao-texto" data-previa-motivo>{i.motivo}</span> : <span className="break-all">{i.para.join(", ")}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="sm:hidden space-y-2">
              {previa.map((i) => (
                <li key={`${i.contaId}-${i.canal ?? "EMAIL"}`} className="rounded-lg border border-surface-border p-3 space-y-1 text-sm" data-previa-cartao={i.contaId} data-previa-canal={i.canal ?? "EMAIL"}>
                  <div className="flex items-baseline justify-between gap-2"><b className="min-w-0 truncate">{i.cliente}</b><span className="shrink-0 font-medium tabular-nums">{rotuloEtapa(i.etapa)} · {rotuloCanal(i.canal)}</span></div>
                  <p className="text-ink-muted"><Link href={`/financeiro/contas-receber?conta=${i.contaId}`} className="text-primary-600">{i.numero}</Link> · vence {br(i.vencimento)} · {formatarMoeda(i.saldo)}</p>
                  <p>{i.motivo ? <span className="text-atencao-texto">{i.motivo}</span> : <span className="break-all">{i.para.join(", ")}</span>}</p>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
    </ErrosDoFormulario>
  );
}
