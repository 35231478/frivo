"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileText, Pencil, Plus, Trash2 } from "lucide-react";
import { BlocoRecolhido } from "@/components/orcamento/venda-campos";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { EscolherArquivo } from "@/components/ui/escolher-arquivo";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { InputNumero } from "@/components/ui/input-numero";
import { PrimeiraVez } from "@/components/ui/sem-dado";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/avisos";
import { avisoDeSaldo, TIPOS_EMPENHO, totaisDosEmpenhos, type EmpenhoParaVer } from "@/lib/contratos/empenhos";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";

const ROTULO_CEL = "max-md:before:block max-md:before:text-[11px] max-md:before:font-normal max-md:before:text-ink-muted";
const VAZIO = { numero: "", tipo: "", data: "", valor: null as number | null, valorAnulado: null as number | null, observacao: "" };

/** Os empenhos do contrato público: quanto o órgão reservou, quanto as faturas já tiraram e o saldo. Recolhido */
export function EmpenhosDoContrato({ contratoId, empenhos, podeEditar }: { contratoId: string; empenhos: EmpenhoParaVer[]; podeEditar: boolean }) {
  const [aberto, setAberto] = useState<EmpenhoParaVer | "novo" | null>(null);
  const t = totaisDosEmpenhos(empenhos);
  const avisos = empenhos.map((e) => ({ id: e.id, texto: avisoDeSaldo(e) })).filter((a) => a.texto);
  return (
    <BlocoRecolhido titulo="Empenhos" dado="empenhos" aberto={avisos.length > 0} resumo={empenhos.length ? `Saldo ${formatarMoeda(t.saldo)} de ${formatarMoeda(t.empenhado)}` : "Nenhum empenho cadastrado"}>
      <div className="space-y-4" data-empenhos>
        {empenhos.length === 0 ? <PrimeiraVez compacto frase="Nenhum empenho cadastrado." texto="Com o empenho, a fatura leva o número e o saldo fica à vista." data-sem-empenhos /> : (
          <>
            {avisos.map((a) => <p key={a.id} className="rounded-lg bg-atencao-claro px-3 py-2 text-sm text-atencao-texto" data-aviso-saldo>{a.texto}</p>)}
            <table className="w-full text-sm max-md:block" data-tabela-empenhos>
              <thead className="max-md:hidden">
                <tr className="border-b border-surface-border text-left text-xs text-ink-muted">
                  <th className="py-2 pr-3 font-medium">Empenho</th><th className="py-2 pr-3 font-medium">Data</th>
                  <th className="py-2 pr-3 text-right font-medium">Valor (R$)</th><th className="py-2 pr-3 text-right font-medium">Anulado (R$)</th>
                  <th className="py-2 pr-3 text-right font-medium">Faturado (R$)</th><th className="py-2 pr-3 text-right font-medium">Saldo (R$)</th><th><span className="sr-only">Ações</span></th>
                </tr>
              </thead>
              <tbody className="max-md:block">
                {empenhos.map((e) => (
                  <tr key={e.id} className="border-b border-surface-linha align-top max-md:grid max-md:grid-cols-2 max-md:gap-x-4 max-md:gap-y-2 max-md:py-3" data-empenho={e.numero}>
                    <td className="py-2 pr-3 max-md:col-span-2 max-md:p-0">
                      <span className="font-medium text-ink">{e.numero}</span>{e.tipo && <span className="text-ink-muted"> · {TIPOS_EMPENHO[e.tipo]}</span>}
                      {e.faturas.length > 0 && (
                        <span className="block text-xs text-ink-muted">Faturas: {e.faturas.map((f, i) => <span key={f.id}>{i > 0 && ", "}<Link href={`/financeiro/faturas/${f.id}`} className="text-acento hover:underline">{f.numero}</Link></span>)}</span>
                      )}
                      {e.observacao && <span className="block text-xs text-ink-muted break-words">{e.observacao}</span>}
                    </td>
                    <Celula rotulo="Data">{formatarData(e.data)}</Celula>
                    <Celula rotulo="Valor (R$)" numero>{br(e.valor)}</Celula>
                    <Celula rotulo="Anulado (R$)" numero>{br(e.valorAnulado)}</Celula>
                    <Celula rotulo="Faturado (R$)" numero>{br(e.faturado)}</Celula>
                    <Celula rotulo="Saldo (R$)" numero className={cn("font-semibold", e.saldo < 0 ? "text-atencao-texto" : "text-ink")}>{br(e.saldo)}</Celula>
                    <td className="py-1 text-right max-md:p-0">
                      <span className="inline-flex gap-1">
                        {e.arquivoNome && <a href={`/api/contratos/${contratoId}/empenhos/${e.id}/arquivo?inline=1`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 min-w-9 items-center justify-center rounded text-ink-muted hover:text-ink max-md:min-h-11 max-md:min-w-11" title={e.arquivoNome} aria-label={`Ver o arquivo do empenho ${e.numero}`}><FileText className="h-4 w-4" aria-hidden /></a>}
                        {podeEditar && <button type="button" onClick={() => setAberto(e)} className="inline-flex min-h-9 min-w-9 items-center justify-center rounded text-ink-muted hover:text-ink max-md:min-h-11 max-md:min-w-11" aria-label={`Editar o empenho ${e.numero}`} data-editar-empenho><Pencil className="h-4 w-4" aria-hidden /></button>}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
        {podeEditar && <Button variant="secondary" size="sm" onClick={() => setAberto("novo")} data-novo-empenho><Plus className="h-4 w-4" aria-hidden /> Novo empenho</Button>}
      </div>
      {aberto && <GavetaEmpenho contratoId={contratoId} empenho={aberto === "novo" ? null : aberto} onFechar={() => setAberto(null)} />}
    </BlocoRecolhido>
  );
}

const br = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** No celular a linha vira bloco: o nome da coluna fica em cima do número */
function Celula({ rotulo, numero, className, children }: { rotulo: string; numero?: boolean; className?: string; children: React.ReactNode }) {
  return <td data-rotulo={rotulo} className={cn("py-2 pr-3 text-ink max-md:p-0 max-md:before:content-[attr(data-rotulo)]", ROTULO_CEL, numero && "text-right tabular-nums max-md:text-left", className)}>{children}</td>;
}

function GavetaEmpenho({ contratoId, empenho: e, onFechar }: { contratoId: string; empenho: EmpenhoParaVer | null; onFechar: () => void }) {
  const router = useRouter();
  const inicial = useRef(e ? { numero: e.numero, tipo: e.tipo ?? "", data: e.data, valor: e.valor as number | null, valorAnulado: (e.valorAnulado || null) as number | null, observacao: e.observacao ?? "" } : VAZIO);
  const [v, setV] = useState(inicial.current);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const mudar = (x: Partial<typeof v>) => setV((a) => ({ ...a, ...x }));
  const url = `/api/contratos/${contratoId}/empenhos${e ? `/${e.id}` : ""}`;

  async function enviar(metodo: "POST" | "PUT" | "DELETE", mensagem: string) {
    if (ocupado) return;
    setOcupado(true); setErro(""); setErros({});
    const f = new FormData();
    if (metodo !== "DELETE") {
      for (const [k, x] of Object.entries(v)) f.set(k, x == null ? "" : String(x));
      if (arquivo) f.set("arquivo", arquivo);
    }
    const r = await fetch(url, { method: metodo, body: metodo === "DELETE" ? undefined : f }).catch(() => null);
    const d = await r?.json().catch(() => null);
    setOcupado(false);
    if (!r) { setErro("Sem conexão: nada foi salvo. Tente de novo."); return; }
    if (!r.ok) { setExcluindo(false); setErros(d?.campos ?? {}); setErro(d?.campos ? "" : d?.erro ?? "Não foi possível salvar. Tente de novo."); return; }
    toast(mensagem);
    onFechar();
    router.refresh();
  }

  return (
    <Drawer aberto onFechar={onFechar} largura="sm:max-w-md" titulo={e ? `Empenho ${e.numero}` : "Novo empenho"} alteracoesNaoSalvas={!!arquivo || JSON.stringify(v) !== JSON.stringify(inicial.current)}
      rodape={(
        <div className="flex w-full items-center gap-2">
          {e && e.faturas.length === 0 && (excluindo
            ? <Button variant="danger" size="sm" onClick={() => enviar("DELETE", "Empenho excluído.")} loading={ocupado} data-confirmar-exclusao>Confirmar a exclusão</Button>
            : <Button variant="ghost" size="sm" onClick={() => setExcluindo(true)} data-excluir-empenho><Trash2 className="h-4 w-4" aria-hidden /> Excluir</Button>)}
          <span className="ml-auto flex gap-2">
            <Button variant="secondary" onClick={onFechar} disabled={ocupado}>Cancelar</Button>
            <Button onClick={() => enviar(e ? "PUT" : "POST", "Empenho salvo.")} loading={ocupado && !excluindo} data-salvar-empenho>Salvar</Button>
          </span>
        </div>
      )}>
      <div className="space-y-4" data-gaveta-empenho>
        <FormField label="Número do empenho" required error={erros.numero} dica="Vai na fatura e na descrição da nota fiscal, como o pedido do cliente.">
          <Input value={v.numero} onChange={(x) => mudar({ numero: x.target.value })} maxLength={60} placeholder="Ex.: 2027NE000123" autoFocus error={!!erros.numero} data-empenho-numero />
        </FormField>
        <div className="grid grid-cols-2 gap-3">
          <FormField label="Data" required error={erros.data}><InputData value={v.data} onChange={(x) => mudar({ data: x })} aria-label="Data do empenho" /></FormField>
          <FormField label="Tipo" error={erros.tipo}>
            <Select value={v.tipo} onChange={(x) => mudar({ tipo: x.target.value })} placeholder="Não informado" data-empenho-tipo>
              {Object.entries(TIPOS_EMPENHO).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </Select>
          </FormField>
          <FormField label="Valor (R$)" required error={erros.valor}><InputNumero valor={v.valor} onChange={(valor) => mudar({ valor })} placeholder="0,00" data-empenho-valor /></FormField>
          <FormField label="Valor anulado (R$)" error={erros.valorAnulado} dica="O que o órgão anulou deste empenho. Sai do saldo."><InputNumero valor={v.valorAnulado} onChange={(valorAnulado) => mudar({ valorAnulado })} placeholder="0,00" data-empenho-anulado /></FormField>
        </div>
        <FormField label="Arquivo (PDF ou foto)" error={erros.arquivo}>
          <EscolherArquivo arquivo={arquivo} onChange={setArquivo} atual={e?.arquivoNome} data-arquivo="empenho" />
        </FormField>
        <FormField label="Observação" error={erros.observacao}><Textarea value={v.observacao} onChange={(x) => mudar({ observacao: x.target.value })} rows={2} maxLength={500} /></FormField>
        {erro && <p role="alert" className="rounded-lg bg-atrasado-claro px-3 py-2 text-sm text-atrasado-texto" data-erro-empenho>{erro}</p>}
      </div>
    </Drawer>
  );
}
