"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2 } from "lucide-react";
import { formatarData, formatarMoeda } from "@/lib/utils";
import { chaveHojeBR } from "@/lib/fuso";
import { Modal, RodapeJanela } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { InputData } from "@/components/ui/input-data";
import { InputDinheiro } from "@/components/ui/input-dinheiro";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/avisos";
import { CampoContaBancaria } from "@/components/financeiro/campo-conta-bancaria";
import {
  TAMANHO_MAX_COMPROVANTES, type ComprovanteDaPagina, type ContaParaComprovante, type ItemComprovante, type ResultadoComprovantes,
} from "@/lib/financeiro/comprovantes";

type Leitura = { paginas: ComprovanteDaPagina[]; contas: ContaParaComprovante[] };
type Linha = { contaId: string; valor: number | null; data: string };
const SEM_CONEXAO = "Sem conexão. Tente de novo.";
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

async function enviar<T>(arquivo: File, extra?: Record<string, string>): Promise<{ ok: T } | { erro: string }> {
  try {
    const form = new FormData();
    form.append("arquivo", arquivo);
    for (const [k, v] of Object.entries(extra ?? {})) form.append(k, v);
    const res = await fetch("/api/contas-pagar/comprovantes", { method: "POST", body: form });
    const corpo = await res.json().catch(() => null);
    return res.ok && corpo ? { ok: corpo as T } : { erro: corpo?.erro ?? "Não foi possível ler o PDF. Tente de novo." };
  } catch { return { erro: SEM_CONEXAO }; }
}

/**
 * Importar › Comprovantes de pagamento (PDF): o arquivo do banco com um comprovante por página. Cada página já vem com a
 * conta dela (o código de barras, ou o fornecedor com o valor); a que não dá para saber a pessoa escolhe. O Confirmar dá a
 * baixa nas contas em aberto e guarda a página no pagamento de cada uma. `arquivo` null: a janela fica fechada.
 */
export function ImportarComprovantes({ arquivo, onFechar }: { arquivo: File | null; onFechar: () => void }) {
  const router = useRouter();
  const [leitura, setLeitura] = useState<Leitura | null>(null);
  const [linhas, setLinhas] = useState<Record<number, Linha>>({});
  const [contaBancariaId, setContaBancariaId] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [resultado, setResultado] = useState<ResultadoComprovantes | null>(null);
  const [gravando, setGravando] = useState(false);
  const trava = useRef(false);

  useEffect(() => {
    setLeitura(null); setLinhas({}); setErro(null); setResultado(null); setContaBancariaId("");
    if (!arquivo) return;
    if (arquivo.size > TAMANHO_MAX_COMPROVANTES) { setErro("O PDF passa de 4 MB. Baixe do banco em partes menores."); return; }
    let vale = true;
    void enviar<Leitura>(arquivo).then((r) => {
      if (!vale) return;
      if ("erro" in r) { setErro(r.erro); return; }
      setLeitura(r.ok);
      setLinhas(Object.fromEntries(r.ok.paginas.map((p) => [p.pagina, { contaId: p.contaId ?? "", valor: p.valor, data: p.data ?? "" }])));
    });
    return () => { vale = false; };
  }, [arquivo]);

  const conta = (id: string) => leitura?.contas.find((c) => c.id === id);
  const mudar = (pagina: number, d: Partial<Linha>) => setLinhas((l) => ({ ...l, [pagina]: { ...l[pagina], ...d } }));
  const escolhidas = Object.values(linhas).map((l) => l.contaId).filter(Boolean);
  const vao = (leitura?.paginas ?? []).filter((p) => p.situacao !== "agendado" && linhas[p.pagina]?.contaId);
  const itens: ItemComprovante[] = vao.flatMap((p) => { const l = linhas[p.pagina], pg = conta(l.contaId)?.pagamento, valor = pg?.valor ?? l.valor, data = pg?.data ?? l.data;
    return valor && data ? [{ pagina: p.pagina, contaId: l.contaId, valor, data }] : [];
  });
  const incompletas = vao.length - itens.length;
  const total = itens.reduce((s, i) => s + Math.round(i.valor * 100), 0) / 100;

  async function confirmar() {
    if (trava.current || !arquivo || !itens.length) return;
    trava.current = true; setGravando(true); setErro(null);
    const r = await enviar<ResultadoComprovantes>(arquivo, { itens: JSON.stringify(itens), contaBancariaId });
    trava.current = false; setGravando(false);
    if ("erro" in r) { setErro(r.erro); return; }
    router.refresh();
    // Tudo certo: a janela fecha e o aviso no canto diz; com alguma recusada, ela fica com o motivo
    if (r.ok.ignoradas.length) { setResultado(r.ok); return; }
    toast(`${plural(r.ok.feitas.length, "comprovante guardado", "comprovantes guardados")}.`, "sucesso");
    onFechar();
  }

  return (
    <Modal aberto={!!arquivo} onFechar={onFechar} titulo="Comprovantes de pagamento" tamanho="media" folha>
      <div className="space-y-4" data-comprovantes>
        {erro && <p role="alert" className="text-sm text-atrasado" data-erro-comprovantes>{erro}</p>}
        {!leitura && !erro && <p className="flex items-center gap-2 text-sm text-ink-muted"><Loader2 className="w-4 h-4 animate-spin" /> Lendo o PDF…</p>}
        {resultado && (
          <div className="space-y-2 text-sm" data-resultado-comprovantes>
            {resultado.feitas.length > 0 && <p className="text-ink">{plural(resultado.feitas.length, "comprovante guardado", "comprovantes guardados")}.</p>}
            <ul className="space-y-1">
              {resultado.ignoradas.map((i) => <li key={i.pagina} className="text-atrasado">Página {i.pagina}: {i.motivo}</li>)}
            </ul>
          </div>
        )}
        {leitura && !resultado && (
          <>
            <CampoContaBancaria lado="pagar" valor={contaBancariaId} onChange={setContaBancariaId} vazio="A de cada conta" />
            <ul className="divide-y divide-surface-border rounded-lg border border-surface-border">
              {leitura.paginas.map((p) => {
                const l = linhas[p.pagina];
                const c = l && conta(l.contaId);
                const juros = c && !c.pagamento && l.valor ? Math.round((l.valor - c.saldo) * 100) / 100 : 0;
                return (
                  <li key={p.pagina} className="p-3 space-y-2" data-pagina-comprovante={p.pagina} data-situacao-comprovante={p.situacao}>
                    <div className="flex items-start gap-3">
                      <span className="shrink-0 pt-0.5 text-xs text-ink-muted tabular-nums">Página {p.pagina}</span>
                      {p.situacao === "agendado" ? <span className="text-sm text-ink-muted">Agendamento, sem pagamento ainda</span> : p.contaId && c ? (
                        <span className="min-w-0 flex-1 text-sm">
                          <span className="flex items-center gap-1.5 text-ink"><CheckCircle2 className="w-4 h-4 shrink-0 text-success-600" aria-hidden /><span className="truncate">{c.fornecedor}</span></span>
                          <span className="block text-xs text-ink-muted tabular-nums">{c.numero}, {c.pagamento ? "já paga" : `vence ${formatarData(c.vencimento)}`}</span>
                        </span>
                      ) : (
                        <Select value={l?.contaId ?? ""} onChange={(e) => mudar(p.pagina, { contaId: e.target.value })} aria-label={`Conta da página ${p.pagina}`} placeholder="Escolha a conta" className="min-w-0 flex-1">
                          {p.opcoes.filter((id) => id === l?.contaId || !escolhidas.includes(id)).map((id) => conta(id)).map((o) => o && (
                            <option key={o.id} value={o.id}>{o.fornecedor}, {formatarMoeda(o.pagamento?.valor ?? o.saldo)}, {o.numero}</option>
                          ))}
                        </Select>
                      )}
                    </div>
                    {p.situacao !== "agendado" && !c?.pagamento && (
                      <div className="grid grid-cols-2 gap-2 sm:max-w-sm sm:ml-[4.25rem]">
                        <InputDinheiro valor={l?.valor ?? null} onChange={(v) => mudar(p.pagina, { valor: v })} aria-label={`Valor pago da página ${p.pagina}`} />
                        <InputData value={l?.data ?? ""} onChange={(d) => mudar(p.pagina, { data: d })} aria-label={`Data do pagamento da página ${p.pagina}`} referencia={chaveHojeBR()} />
                      </div>
                    )}
                    {juros !== 0 && <p className="text-xs text-ink-muted tabular-nums sm:ml-[4.25rem]" data-diferenca-comprovante>{juros > 0 ? `${formatarMoeda(juros)} de juros ou multa` : `Pagamento parcial: faltam ${formatarMoeda(-juros)}`}</p>}
                  </li>
                );
              })}
            </ul>
          </>
        )}
        <RodapeJanela className="flex-wrap">
          <Button variant="outline" onClick={onFechar} data-cancelar-janela="">{resultado || (erro && !leitura) ? "Fechar" : "Voltar"}</Button>
          {leitura && !resultado && (
            <span className="flex flex-wrap items-center gap-3">
              {incompletas > 0 && <span className="text-xs text-atrasado">Falta valor ou data em {incompletas}</span>}
              <Button onClick={confirmar} loading={gravando} disabled={!itens.length || incompletas > 0} data-confirmar-comprovantes>
                Confirmar {itens.length > 0 && `${itens.length}, ${formatarMoeda(total)}`}
              </Button>
            </span>
          )}
        </RodapeJanela>
      </div>
    </Modal>
  );
}
