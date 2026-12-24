"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Percent } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { ItemMenu } from "@/components/ui/menu-acoes";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/avisos";
import { DESCONTO_MESES_MAX, mesAno, planoDoDesconto, textoDaVolta, type EntradaDescontoMeses, type PrevistaDoContrato } from "@/lib/contratos/desconto-meses";
import { lerDinheiro, limparDigitacaoDinheiro } from "@/lib/ui/dinheiro";
import { formatarData, formatarMoeda } from "@/lib/utils";

/** O item em Outras ações do contrato Ativo */
export const ItemDescontoMeses = ({ onClick }: { onClick: () => void }) => <ItemMenu id="desconto-meses" icone={Percent} onClick={onClick}>Desconto por alguns meses</ItemMenu>;

/** "Desconto por alguns meses" (Outras ações do contrato): entra nas cobranças previstas desses meses e sai sozinho depois */
export function JanelaDescontoMeses({ contratoId, numero, onFechar }: { contratoId: string; numero: string; onFechar: () => void }) {
  const router = useRouter();
  const [previstas, setPrevistas] = useState<PrevistaDoContrato[] | null>(null);
  const [limite, setLimite] = useState<{ ano: number; mes: number } | null>(null);
  const [erroLeitura, setErroLeitura] = useState<string | null>(null);
  const [tipo, setTipo] = useState<"PERCENTUAL" | "VALOR">("PERCENTUAL");
  const [texto, setTexto] = useState("");
  const [meses, setMeses] = useState("3");
  const [inicio, setInicio] = useState("");
  const [salvando, setSalvando] = useState<"APLICAR" | "TIRAR" | null>(null);

  useEffect(() => {
    let vivo = true;
    fetch(`/api/contratos/${contratoId}/desconto-meses`, { cache: "no-store" })
      .then(async (r) => {
        const d = await r.json().catch(() => null);
        if (!vivo) return;
        if (!r.ok || !d) { setErroLeitura(d?.erro ?? "Não foi possível ler as cobranças previstas. Tente de novo."); return; }
        setPrevistas(d.previstas);
        setLimite(d.limite ?? null);
        if (d.previstas[0]) setInicio(mesAno(d.previstas[0]));
      })
      .catch(() => { if (vivo) setErroLeitura("Sem conexão: não foi possível ler as cobranças previstas. Tente de novo."); });
    return () => { vivo = false; };
  }, [contratoId]);

  const n = Number(meses), valor = lerDinheiro(texto) ?? 0;
  const [mes, ano] = inicio.split("/").map(Number);
  const mesesOk = Number.isInteger(n) && n >= 1 && n <= DESCONTO_MESES_MAX;
  const periodo = mesesOk && ano ? { ano, mes, meses: n } : null;
  const aplicar: EntradaDescontoMeses | null = periodo && valor > 0 ? { acao: "APLICAR", ...periodo, tipo, valor } : null;
  const plano = previstas && aplicar ? planoDoDesconto(previstas, aplicar, limite) : null;
  // Já há desconto nesses meses: dá para tirar sem esperar o fim
  const comDesconto = previstas && periodo ? planoDoDesconto(previstas, { acao: "TIRAR", ...periodo }).linhas.filter((l) => l.valor < l.cheio) : [];

  async function gravar(e: EntradaDescontoMeses) {
    setSalvando(e.acao);
    try {
      const res = await fetch(`/api/contratos/${contratoId}/desconto-meses`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(e) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { toast(d?.erro ?? "O desconto não foi gravado. Tente de novo.", "erro"); return; }
      toast(e.acao === "TIRAR" ? "Desconto retirado das cobranças previstas." : `Desconto em ${d.cobrancas === 1 ? "1 cobrança" : `${d.cobrancas} cobranças`}. ${textoDaVolta(previstas ?? [], e)}`);
      onFechar();
      router.refresh();
    } catch {
      toast("Sem conexão: o desconto não foi gravado. Tente de novo.", "erro");
    } finally {
      setSalvando(null);
    }
  }

  return (
    <Modal aberto onFechar={() => { if (!salvando) onFechar(); }} tamanho="sm" titulo={`Desconto por alguns meses no contrato ${numero}`}>
      <div className="space-y-4" data-dialogo-desconto-meses>
        {erroLeitura ? <p className="text-sm text-atrasado-texto">{erroLeitura}</p>
          : !previstas ? <p className="flex items-center gap-2 text-sm text-ink-muted"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Lendo as cobranças previstas…</p>
          : !previstas.length ? <p className="text-sm text-ink-muted" data-sem-previstas>Este contrato não tem cobrança prevista para dar desconto.</p>
          : (
            <>
              <div className="grid grid-cols-2 gap-3">
                <FormField label="Desconto">
                  <Input value={texto} inputMode="decimal" placeholder="0,00" onChange={(e) => setTexto(limparDigitacaoDinheiro(e.target.value))} data-desconto-valor />
                </FormField>
                <FormField label="Em">
                  <Select value={tipo} onChange={(e) => setTipo(e.target.value as typeof tipo)} data-desconto-tipo>
                    <option value="PERCENTUAL">% do valor</option>
                    <option value="VALOR">R$ por cobrança</option>
                  </Select>
                </FormField>
                <FormField label="A partir de">
                  <Select value={inicio} onChange={(e) => setInicio(e.target.value)} data-desconto-inicio>
                    {previstas.map((p) => <option key={p.id} value={mesAno(p)}>{mesAno(p)}</option>)}
                  </Select>
                </FormField>
                <FormField label="Por quantos meses">
                  <Input type="number" inputMode="numeric" min={1} max={DESCONTO_MESES_MAX} value={meses} onChange={(e) => setMeses(e.target.value)} data-desconto-meses />
                </FormField>
              </div>
              {plano?.erro && <p className="text-sm text-atrasado-texto" data-erro-desconto>{plano.erro}</p>}
              {plano && !plano.erro && (
                <div className="rounded-lg border border-surface-border" data-previa-desconto>
                  <ul className="max-h-52 overflow-y-auto divide-y divide-surface-linha text-sm">
                    {plano.linhas.map((l) => (
                      <li key={l.id} className="flex items-center justify-between gap-3 px-3 py-2">
                        <span className="text-ink">{mesAno(l)}{l.vencimento && <span className="text-ink-muted"> · vence {formatarData(l.vencimento)}</span>}</span>
                        <span className="tabular-nums whitespace-nowrap"><span className="text-ink-muted line-through">{formatarMoeda(l.cheio)}</span> <span className="font-semibold text-ink">{formatarMoeda(l.novo)}</span></span>
                      </li>
                    ))}
                  </ul>
                  <p className="border-t border-surface-linha px-3 py-2 text-xs text-ink-muted">{textoDaVolta(previstas, aplicar!)} O que já foi faturado não muda.</p>
                </div>
              )}
              {comDesconto.length > 0 && (
                <button type="button" onClick={() => gravar({ acao: "TIRAR", ...periodo! })} disabled={!!salvando} className="text-sm font-medium text-acento hover:underline disabled:opacity-50" data-tirar-desconto>
                  {comDesconto.length === 1 ? "Tirar o desconto de 1 cobrança desses meses" : `Tirar o desconto das ${comDesconto.length} cobranças desses meses`}
                </button>
              )}
            </>
          )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onFechar} disabled={!!salvando}>Voltar</Button>
          <Button type="button" variant="primary" loading={salvando === "APLICAR"} disabled={!plano || !!plano.erro || !!salvando} onClick={() => gravar(aplicar!)} data-aplicar-desconto>Dar desconto</Button>
        </div>
      </div>
    </Modal>
  );
}
