"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { toast } from "@/components/ui/avisos";
import { AcaoSelecao } from "@/components/listagem/barra-selecao";
import { useSelecaoMassa } from "@/components/acoes-massa/selecao";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useAcumuladoDoIndice } from "@/components/contratos/percentual-do-indice";
import { formatarMoeda, LABELS_INDICE_REAJUSTE } from "@/lib/utils";
import { MSG_PERCENTUAL, textoCompetencia, textoPercentual } from "@/lib/contratos/reajuste";
import { lerPercentual } from "@/lib/contratos/reajuste-lote";
import { dataDaChave, MESES_RENOVACAO_PADRAO, RENOVAR_MESES_MAX } from "@/lib/contratos/renovacao";
import { indiceDosContratos, MAX_ATUALIZAR, planoDeAtualizacao, textoResultadoAtualizar, type ContratoEscolhido, type ReajusteAberto, type VigenciaDoContrato } from "@/lib/contratos/atualizar";
import { ErroAoCarregar } from "@/components/ui/sem-dado";

/**
 * A janela "Atualizar contratos", como no Conta Azul: Renovar por mais meses e Reajustar, cada um com a sua chave, para
 * um contrato ou até 100 de uma vez. O reajuste é o anual previsto de cada um ou o índice e o percentual informados aqui,
 * com os campos e a conta do Renovar contrato. Mostra o que muda em cada um e o motivo dos que ficam como estão. Aplicar chama,
 * um a um, as rotas de renovar e de reajustar (que conferem a permissão, a empresa, o fim e o valor que a pessoa viu); o
 * que falhar fica na janela com o motivo.
 */
export function JanelaAtualizarContratos({ contratos, onFechar }: { contratos: ContratoEscolhido[]; onFechar: (mudou: boolean) => void }) {
  const router = useRouter();
  const [dados, setDados] = useState<{ reajustes: ReajusteAberto[]; vigencias: VigenciaDoContrato[] } | null>(null);
  const [erro, setErro] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const [renovar, setRenovar] = useState(false);
  const [mesesTexto, setMesesTexto] = useState(String(MESES_RENOVACAO_PADRAO));
  const [reajustar, setReajustar] = useState(true);
  const [informar, setInformar] = useState(false);
  const [indice, setIndice] = useState("PERCENTUAL_FIXO");
  const [texto, setTexto] = useState("");
  const digitou = useRef(false);
  const [andamento, setAndamento] = useState<number | null>(null);
  const [falhas, setFalhas] = useState<{ numero: string; motivo: string }[] | null>(null);
  const [mudou, setMudou] = useState(false);
  const ids = contratos.map((c) => c.id).join(",");
  useEffect(() => {
    let vivo = true;
    setErro("");
    const ler = async <T,>(url: string): Promise<T> => {
      const r = await fetch(url, { cache: "no-store" });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error(d?.erro);
      return d as T;
    };
    Promise.all([ler<ReajusteAberto[]>("/api/contratos/reajustes"), ler<VigenciaDoContrato[]>(`/api/contratos/renovacao?ids=${encodeURIComponent(ids)}`)])
      .then(([reajustes, vigencias]) => { if (vivo) setDados({ reajustes, vigencias }); })
      .catch((e: Error) => { if (vivo) setErro(e.message || "Não foi possível carregar os contratos. Tente de novo."); });
    return () => { vivo = false; };
  }, [ids, tentativa]);

  const meses = Number(mesesTexto);
  const erroMeses = renovar && !(Number.isInteger(meses) && meses >= 1 && meses <= RENOVAR_MESES_MAX) ? `Informe de 1 a ${RENOVAR_MESES_MAX} meses.` : null;
  const informando = reajustar && informar;
  const dica = useAcumuladoDoIndice(indice, informando ? "lote" : "", (p) => { if (!digitou.current) setTexto(String(p).replace(".", ",")); });
  const percentual = lerPercentual(texto);
  const faltaPercentual = informando && percentual == null;
  const { linhas, fora } = planoDeAtualizacao(contratos, {
    reajustes: dados?.reajustes ?? [], vigencias: dados?.vigencias ?? [], renovarMeses: renovar && !erroMeses ? meses : null,
    reajustar: reajustar && !faltaPercentual, informado: informando && percentual != null ? { indice, percentual } : null,
  });
  // Sem percentual válido, a lista mostra só o que a renovação muda
  const mostrarPlano = renovar || (reajustar && !faltaPercentual);
  const trocarIndice = (v: string) => { digitou.current = false; setTexto(""); setIndice(v); };
  const aplicando = andamento !== null;

  async function aplicar() {
    const erros: { numero: string; motivo: string }[] = [];
    let feitos = 0;
    for (const [i, l] of linhas.entries()) {
      setAndamento(i + 1);
      const x = l.informado;
      const pedido = x ? { indice: x.indice, percentual: x.percentual, valorEsperado: x.valorAtual } : l.reajuste ? { ano: l.reajuste.aniversario.ano, valorEsperado: l.reajuste.valorAtual } : null;
      const soReajuste = x ? { acao: "PERCENTUAL", ...pedido } : { acao: "APLICAR", ...pedido, valorNovoEsperado: l.reajuste?.valorNovo };
      const r = await fetch(`/api/contratos/${l.contrato.id}/${l.renovacao ? "renovacao" : "reajuste"}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(l.renovacao ? { fimNovo: l.renovacao.fimNovo, fimEsperado: l.renovacao.fim, reajuste: pedido } : soReajuste),
      }).catch(() => null);
      const d = await r?.json().catch(() => null);
      if (r?.ok) feitos++;
      if (r?.ok && d?.reajuste?.erro) erros.push({ numero: l.contrato.numero, motivo: `Renovado, mas o reajuste não foi aplicado: ${d.reajuste.erro}` });
      if (!r?.ok) erros.push({ numero: l.contrato.numero, motivo: d?.erro ?? "Sem conexão. Confira o contrato antes de repetir." });
    }
    setAndamento(null);
    if (feitos) { setMudou(true); router.refresh(); }
    toast(textoResultadoAtualizar(feitos, linhas.length - feitos), erros.length ? "erro" : "sucesso");
    if (erros.length) setFalhas(erros); else onFechar(feitos > 0);
  }

  const fechar = () => { if (!aplicando) onFechar(mudou); };
  const campoMeses = useId();
  return (
    <Modal aberto onFechar={fechar} tamanho="md" titulo={contratos.length === 1 ? `Atualizar o contrato ${contratos[0].numero}` : "Atualizar contratos"}>
      <div className="space-y-4" data-janela-atualizar-contratos>
        {!dados && !erro && <p className="flex items-center gap-2 text-sm text-ink-muted"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Verificando os contratos…</p>}
        {erro && <ErroAoCarregar compacto oque="os reajustes" motivo={erro} onTentar={() => setTentativa((n) => n + 1)} />}
        {falhas ? (
          <ul className="space-y-1.5 text-sm" data-falhas-atualizar>
            {falhas.map((f) => <li key={f.numero}><span className="font-semibold text-ink">{f.numero}</span> <span className="text-atrasado-texto">{f.motivo}</span></li>)}
          </ul>
        ) : dados && (
          <>
            <div className="rounded-lg border border-surface-border px-3 divide-y divide-surface-linha">
              <div className="py-1">
                <ToggleSwitch label="Renovar" checked={renovar} onChange={setRenovar} disabled={aplicando} />
                {renovar && (
                  <div className="pb-2" data-renovar-lote>
                    <label className="flex items-center gap-2 text-sm text-ink" htmlFor={campoMeses}>
                      <span className="whitespace-nowrap">Por mais</span>
                      <Input id={campoMeses} type="number" inputMode="numeric" min={1} max={RENOVAR_MESES_MAX} value={mesesTexto} disabled={aplicando}
                        onChange={(e) => setMesesTexto(e.target.value)} className="w-20" data-renovar-meses-lote />
                      {meses === 1 ? "mês" : "meses"} depois do fim de cada um
                    </label>
                    {erroMeses && <p className="mt-1 text-xs text-atrasado-texto">{erroMeses}</p>}
                  </div>
                )}
              </div>
              <div className="py-1">
                <ToggleSwitch label="Reajustar" checked={reajustar} onChange={setReajustar} disabled={aplicando} />
                {reajustar && (
                  <div className="space-y-3 pb-3" data-reajustar-lote>
                    <FormField label="Reajuste">
                      <Select value={informar ? "INFORMADO" : "PREVISTO"} disabled={aplicando} data-reajuste-tipo
                        onChange={(e) => { const sim = e.target.value === "INFORMADO"; setInformar(sim); if (sim && !texto) trocarIndice(indiceDosContratos(dados.vigencias)); }}>
                        <option value="PREVISTO">Anual previsto em cada contrato</option>
                        <option value="INFORMADO">Índice ou percentual informado</option>
                      </Select>
                    </FormField>
                    {informar && (
                      <>
                        <div className="grid grid-cols-[3fr_2fr] gap-3 sm:grid-cols-2">
                          <FormField label="Índice">
                            <Select value={indice} disabled={aplicando} onChange={(e) => trocarIndice(e.target.value)} data-reajuste-indice>
                              {Object.entries(LABELS_INDICE_REAJUSTE).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                            </Select>
                          </FormField>
                          <FormField label="Percentual (%)" error={texto.trim() && faltaPercentual ? MSG_PERCENTUAL : undefined}>
                            <Input value={texto} inputMode="decimal" placeholder="0,00" disabled={aplicando} onChange={(e) => { digitou.current = true; setTexto(e.target.value); }} data-reajuste-percentual />
                          </FormField>
                        </div>
                        {dica && <p className="text-xs text-ink-muted">{dica}</p>}
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
            {!renovar && !reajustar && <p className="text-sm text-ink-muted">Ligue Renovar, Reajustar ou os dois.</p>}
            {mostrarPlano && linhas.length > 0 && (
              <>
                <p className="text-sm text-ink-muted">Vale do mês atual em diante ou do mês indicado na linha. O que já virou cobrança não muda.</p>
                <ul className="divide-y divide-surface-border rounded-lg border border-surface-border max-h-72 overflow-y-auto" data-lista-atualizar>
                  {linhas.map(({ contrato, reajuste: r, informado: x, renovacao, valeDesde, aviso }) => (
                    <li key={contrato.id} className="px-3 py-2 text-sm" data-atualizar={contrato.id}>
                      <p className="min-w-0"><span className="font-semibold text-ink">{contrato.numero}</span> <span className="text-ink-muted">{contrato.cliente}</span></p>
                      {renovacao && (
                        <p className="tabular-nums text-ink" data-linha-renovacao>Término: {dataDaChave(renovacao.fim)} → <span className="font-semibold">{dataDaChave(renovacao.fimNovo)}</span></p>
                      )}
                      {r && (
                        <p className="tabular-nums text-ink" data-linha-reajuste>
                          Valor: {formatarMoeda(r.valorAtual)} → <span className="font-semibold">{formatarMoeda(r.valorNovo)}</span>
                          <span className="text-xs text-ink-muted"> {textoPercentual(r.percentual)} · {valeDesde ? `a partir de ${textoCompetencia(valeDesde)}` : textoCompetencia(r.aniversario)}</span>
                        </p>
                      )}
                      {x && (
                        <p className="tabular-nums text-ink" data-linha-reajuste>
                          Valor: {formatarMoeda(x.valorAtual)} → <span className="font-semibold">{formatarMoeda(x.valorNovo)}</span>
                          <span className="text-xs text-ink-muted"> {textoPercentual(x.percentual)}{valeDesde ? ` · a partir de ${textoCompetencia(valeDesde)}` : x.aniversario ? ` · ${textoCompetencia(x.aniversario)}` : ""}</span>
                        </p>
                      )}
                      {aviso && <p className="text-xs text-atencao-texto">{aviso}</p>}
                    </li>
                  ))}
                </ul>
              </>
            )}
            {mostrarPlano && fora.length > 0 && (
              <div className="text-sm" data-fora-atualizar>
                <p className="font-semibold text-ink">{fora.length === 1 ? "1 contrato fica como está" : `${fora.length} contratos ficam como estão`}</p>
                <ul className="mt-1 max-h-40 overflow-y-auto text-ink-muted">
                  {fora.map((f) => <li key={f.contrato.id}>{f.contrato.numero}: {f.motivo}</li>)}
                </ul>
              </div>
            )}
          </>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={fechar} disabled={aplicando}>{falhas ? "Fechar" : "Voltar"}</Button>
          {!falhas && dados && (
            <Button type="button" variant="primary" onClick={aplicar} loading={aplicando} disabled={!linhas.length || !!erroMeses || faltaPercentual} data-confirmar-atualizar>
              {aplicando ? `Atualizando ${andamento} de ${linhas.length}` : linhas.length > 1 ? `Atualizar ${linhas.length} contratos` : "Atualizar contrato"}
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}

/** "Atualizar contratos" na barra da seleção (Contratos › Editar); sem seleção, apagado */
export function AtualizarSelecionados({ contratos }: { contratos: ContratoEscolhido[] }) {
  const sel = useSelecaoMassa();
  const { pode } = usePermissoes();
  const [janela, setJanela] = useState<ContratoEscolhido[] | null>(null);
  if (!pode("contratos", "editar")) return null;
  // Os marcados em outra página da lista entram pelo id: a janela só não tem o número deles
  const conhecidos = new Map(contratos.map((c) => [c.id, c]));
  const n = sel.selecionados.size;
  const motivo = n === 0 ? "Selecione os registros." : n > MAX_ATUALIZAR ? `No máximo ${MAX_ATUALIZAR} por vez.` : null;
  return (
    <>
      <AcaoSelecao onClick={() => setJanela([...sel.selecionados].map((id) => conhecidos.get(id) ?? { id, numero: "", cliente: "" }))} motivo={motivo} data-acao-tabela="atualizar">Atualizar contratos</AcaoSelecao>
      {/* No <body>: a barra fica dentro da tabela (e, no celular, numa faixa com transform, que prenderia o "fixed") */}
      {janela && createPortal(<JanelaAtualizarContratos contratos={janela} onFechar={(mudou) => { setJanela(null); if (mudou) sel.limpar(); }} />, document.body)}
    </>
  );
}
