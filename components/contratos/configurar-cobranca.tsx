"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { ErroAoCarregar } from "@/components/ui/sem-dado";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { toast } from "@/components/ui/avisos";
import { AcaoSelecao } from "@/components/listagem/barra-selecao";
import { useSelecaoMassa } from "@/components/acoes-massa/selecao";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { LABELS_FORMA_PAGAMENTO } from "@/lib/utils";
import { MAX_ATUALIZAR } from "@/lib/contratos/atualizar";
import { FORMAS_DA_COBRANCA, NADA_A_MUDAR, temEscolha, textoResultadoCobranca, type CobrancaLote, type LinhaCobranca } from "@/lib/contratos/cobranca-lote";

type Opcoes = { servicos: { id: string; nome: string }[]; contas: { id: string; nome: string }[] };
const SEM_CONEXAO = "Sem conexão. Tente de novo.";

/**
 * A janela "Configurar cobrança": dia da geração, serviço da nota, conta, forma e envio automático de vários contratos
 * suspensos de uma vez. Primeiro a prévia, contrato a contrato (o servidor calcula); só o Salvar grava.
 */
export function JanelaConfigurarCobranca({ ids, onFechar }: { ids: string[]; onFechar: (mudou: boolean) => void }) {
  const router = useRouter();
  const { pode } = usePermissoes();
  const [opcoes, setOpcoes] = useState<Opcoes>({ servicos: [], contas: [] });
  const [e, setE] = useState<CobrancaLote>({});
  const [previa, setPrevia] = useState<LinhaCobranca[] | null>(null);
  const [falhas, setFalhas] = useState<LinhaCobranca[] | null>(null);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [semOpcoes, setSemOpcoes] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    let vivo = true;
    setSemOpcoes(false);
    fetch("/api/contratos/cobranca", { cache: "no-store" }).then(async (r) => { if (!r.ok) throw new Error(); return r.json(); })
      .then((d: Opcoes) => { if (vivo) setOpcoes(d); }).catch(() => { if (vivo) setSemOpcoes(true); });
    return () => { vivo = false; };
  }, [tentativa]);

  const muda = (x: Partial<CobrancaLote>) => { setErro(""); setE((a) => ({ ...a, ...x })); };
  async function enviar(simular: boolean): Promise<LinhaCobranca[] | null> {
    setEnviando(true); setErro("");
    try {
      const alvo = simular ? ids : (previa ?? []).filter((l) => !l.motivo).map((l) => l.id);
      const r = await fetch("/api/contratos/cobranca", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: alvo, simular, ...e }) });
      const d = await r.json().catch(() => null);
      if (r.ok && d?.linhas) return d.linhas;
      setErro(d?.erro ?? SEM_CONEXAO);
    } catch { setErro(SEM_CONEXAO); } finally { setEnviando(false); }
    return null;
  }
  const conferir = async () => { const l = await enviar(true); if (l) setPrevia(l); };
  async function gravar() {
    const l = await enviar(false);
    if (!l) return;
    const ruins = l.filter((x) => x.motivo && x.motivo !== NADA_A_MUDAR);
    router.refresh();
    toast(textoResultadoCobranca(l.length - ruins.length, ruins.length), ruins.length ? "erro" : "sucesso");
    if (ruins.length) setFalhas(ruins); else onFechar(true);
  }

  const mudam = previa?.filter((l) => !l.motivo) ?? [], ficam = previa?.filter((l) => l.motivo) ?? [];
  const comAviso = mudam.filter((l) => l.avisos.length).length;
  const automatico = !!e.faturamentoAutomatico;
  const podeAutomatizar = pode("financeiro", "medicoes");
  const fechar = () => { if (!enviando) onFechar(!!falhas); };
  return (
    <Modal aberto onFechar={fechar} tamanho="md" titulo={ids.length === 1 ? "Configurar cobrança" : `Configurar cobrança de ${ids.length} contratos`}>
      <div className="space-y-4" data-janela-cobranca>
        {falhas ? (
          <ul className="space-y-1.5 text-sm" data-falhas-cobranca>
            {falhas.map((l) => <li key={l.id}><span className="font-semibold text-ink">{l.numero}</span> <span className="text-atrasado-texto">{l.motivo}</span></li>)}
          </ul>
        ) : previa ? (
          <>
            {mudam.length > 0 && (
              <>
                <p className="text-sm text-ink-muted">Os contratos continuam suspensos: nada é cobrado até a reativação.</p>
                <ul className="divide-y divide-surface-border rounded-lg border border-surface-border max-h-80 overflow-y-auto" data-previa-cobranca>
                  {[...mudam].sort((a, b) => b.avisos.length - a.avisos.length).map((l) => (
                    <li key={l.id} className="px-3 py-2 text-sm" data-cobranca={l.id}>
                      <p className="min-w-0"><span className="font-semibold text-ink">{l.numero}</span> <span className="text-ink-muted">{l.cliente}</span></p>
                      <p className="text-xs text-ink-muted">{l.mudancas.join(" · ")}</p>
                      {l.avisos.map((a) => <p key={a} className="text-xs text-atencao-texto">{a}</p>)}
                    </li>
                  ))}
                </ul>
                {comAviso > 0 && <p className="text-sm text-atencao-texto" data-com-aviso>{comAviso === 1 ? "1 contrato com aviso" : `${comAviso} contratos com aviso`}</p>}
              </>
            )}
            {ficam.length > 0 && (
              <div className="text-sm" data-fora-cobranca>
                <p className="font-semibold text-ink">{ficam.length === 1 ? "1 contrato fica como está" : `${ficam.length} contratos ficam como estão`}</p>
                <ul className="mt-1 max-h-40 overflow-y-auto text-ink-muted">{ficam.map((l) => <li key={l.id}>{l.numero}: {l.motivo}</li>)}</ul>
              </div>
            )}
          </>
        ) : (
          <>
            <p className="text-sm text-ink-muted">Só contratos suspensos. O campo em branco não muda nada.</p>
            {semOpcoes && <ErroAoCarregar compacto oque="os serviços e as contas" onTentar={() => setTentativa((n) => n + 1)} />}
            <FormGrid>
              <FormField label="Dia da geração das vendas" dica="Dia do mês em que a cobrança sai. O dia do vencimento de cada contrato continua o mesmo.">
                <Select value={e.diaFaturamento ? String(e.diaFaturamento) : ""} onChange={(x) => muda({ diaFaturamento: x.target.value ? Number(x.target.value) : null })} data-cobranca-dia>
                  <option value="">Não mudar</option>
                  {Array.from({ length: 30 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>{d === 1 ? "1º dia do mês" : `Dia ${d}`}</option>)}
                  <option value={31}>Último dia do mês</option>
                </Select>
              </FormField>
              <FormField label="Serviço da nota" dica="Entra nos itens que ainda não têm serviço do catálogo.">
                <Select value={e.servicoId ?? ""} onChange={(x) => muda({ servicoId: x.target.value || null })} data-cobranca-servico>
                  <option value="">Não mudar</option>
                  {opcoes.servicos.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
                </Select>
              </FormField>
              <FormField label="Forma de pagamento">
                <Select value={e.formaPagamento ?? ""} onChange={(x) => muda({ formaPagamento: (x.target.value || null) as CobrancaLote["formaPagamento"] })} data-cobranca-forma>
                  <option value="">Não mudar</option>
                  {FORMAS_DA_COBRANCA.map((f) => <option key={f} value={f}>{LABELS_FORMA_PAGAMENTO[f] ?? f}</option>)}
                </Select>
              </FormField>
              <FormField label="Conta financeira">
                <Select value={e.contaBancariaId ?? ""} onChange={(x) => muda({ contaBancariaId: x.target.value || null })} data-cobranca-conta>
                  <option value="">Não mudar</option>
                  {opcoes.contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </Select>
              </FormField>
            </FormGrid>
            <div className="rounded-lg border border-surface-border px-3 divide-y divide-surface-linha" data-cobranca-automacao>
              <ToggleSwitch label="Ligar o faturamento automático" checked={automatico} disabled={!podeAutomatizar}
                description={podeAutomatizar ? undefined : "Pede a permissão Financeiro › Faturamento de contratos."}
                onChange={(v) => muda(v ? { faturamentoAutomatico: true } : { faturamentoAutomatico: false, aprovacaoAutomatica: false, emitirNfseAuto: false, emitirBoletoAuto: false })} />
              {automatico && (
                <>
                  <ToggleSwitch label="Aprovar sem esperar o cliente" checked={!!e.aprovacaoAutomatica} onChange={(v) => muda({ aprovacaoAutomatica: v })} />
                  <ToggleSwitch label="Emitir a NFS-e sozinha" checked={!!e.emitirNfseAuto} onChange={(v) => muda({ emitirNfseAuto: v })} disabled={!pode("financeiro", "fiscal")} />
                  <ToggleSwitch label="Emitir e enviar o boleto sozinho" checked={!!e.emitirBoletoAuto} onChange={(v) => muda({ emitirBoletoAuto: v })} disabled={!pode("financeiro", "contasReceber")} />
                </>
              )}
            </div>
          </>
        )}
        {erro && <p className="text-sm text-atrasado-texto" role="alert">{erro}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={previa && !falhas ? () => { setErro(""); setPrevia(null); } : fechar} disabled={enviando}>{falhas ? "Fechar" : previa ? "Voltar" : "Cancelar"}</Button>
          {!falhas && !previa && <Button type="button" variant="primary" onClick={() => void conferir()} loading={enviando} disabled={!temEscolha(e)} data-previa-da-cobranca>Ver prévia</Button>}
          {!falhas && previa && <Button type="button" variant="primary" onClick={() => void gravar()} loading={enviando} disabled={!mudam.length} data-gravar-cobranca>{mudam.length === 1 ? "Salvar em 1 contrato" : `Salvar em ${mudam.length} contratos`}</Button>}
        </div>
      </div>
    </Modal>
  );
}

/** "Configurar cobrança" na barra da seleção (Contratos › Editar); sem seleção, apagado */
export function ConfigurarCobrancaSelecionados() {
  const sel = useSelecaoMassa();
  const { pode } = usePermissoes();
  const [ids, setIds] = useState<string[] | null>(null);
  if (!pode("contratos", "editar")) return null;
  const n = sel.selecionados.size;
  const motivo = n === 0 ? "Selecione os registros." : n > MAX_ATUALIZAR ? `No máximo ${MAX_ATUALIZAR} por vez.` : null;
  return (
    <>
      <AcaoSelecao onClick={() => setIds([...sel.selecionados])} motivo={motivo} data-acao-tabela="cobranca">Configurar cobrança</AcaoSelecao>
      {ids && createPortal(<JanelaConfigurarCobranca ids={ids} onFechar={(mudou) => { setIds(null); if (mudou) sel.limpar(); }} />, document.body)}
    </>
  );
}
