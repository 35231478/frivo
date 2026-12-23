"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, PackagePlus } from "lucide-react";
import { enviarConferindoRepetida } from "@/lib/ao-mesmo-tempo/enviar";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";
import { cn } from "@/lib/utils";
import { toast } from "@/components/ui/avisos";
import { arred, calcularMovimento, formatarDelta, formatarQtd, lancamentoManualSchema, mensagemLancamento } from "@/lib/estoque/regras";

type Op = "ENTRADA" | "SAIDA" | "AJUSTE" | "CUSTO_MEDIO";
const OPS: { id: Op; label: string; dica: string }[] = [
  { id: "ENTRADA", label: "Entrada", dica: "Chegou material: soma ao saldo." },
  { id: "SAIDA", label: "Saída", dica: "Perda ou uso avulso: subtrai do saldo (motivo obrigatório)." },
  { id: "AJUSTE", label: "Ajuste", dica: "O saldo passa a ser o informado, como o contado na prateleira (motivo obrigatório)." },
  { id: "CUSTO_MEDIO", label: "Custo médio", dica: "O custo médio passa a ser o informado; o saldo não muda (motivo obrigatório)." },
];

export interface ProdutoLancamento {
  id: string; nome: string; unidade: string; saldo: number;
  /** Quem vê custo de compra: a aba Custo médio aparece, com o médio de agora (null = sem custo) */
  custoMedio?: number | null;
}

/** O que o toast diz: "Entrada lançada", "Ajuste lançado"… */
const FEITO: Record<Op, string> = {
  ENTRADA: "Entrada lançada",
  SAIDA: "Saída lançada",
  AJUSTE: "Ajuste lançado",
  CUSTO_MEDIO: "Custo médio ajustado",
};

/** Número digitado ("1.234,5" ou "2,5") → number; vazio/ inválido = null */
function lerNumero(v: string): number | null {
  const t = v.trim();
  if (!t) return null;
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) ? n : null;
}

/**
 * Lançamento manual de estoque (Entrada / Saída / Ajuste; ES-5: o Inventário virou o Ajuste) — só aparece para quem tem
 * "Estoque › gerenciar". Grava pela API (lançamento + saldo juntos) e atualiza a página.
 */
export function LancarEstoque({ produto, compacto = false, abrirAoMontar = false, onFechar, aoLancar }: {
  produto: ProdutoLancamento; compacto?: boolean;
  /** Aberto por um menu (o Ações da lista de produtos): sem botão próprio, a janela já nasce aberta */
  abrirAoMontar?: boolean; onFechar?: () => void;
  /** A lista carregada no navegador relê por aqui */
  aoLancar?: () => void;
}) {
  const router = useRouter();
  const [aberto, setAberto] = useState(abrirAoMontar);
  const [op, setOp] = useState<Op>("ENTRADA");
  const [valor, setValor] = useState("");
  const [custo, setCusto] = useState("");
  const [obs, setObs] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [feito, setFeito] = useState<{ saldo: number; aviso: string | null } | null>(null);

  const abrir = () => { setOp("ENTRADA"); setValor(""); setCusto(""); setObs(""); setErro(null); setFeito(null); setAberto(true); };
  const fechar = () => { setAberto(false); onFechar?.(); };

  const n = lerNumero(valor);
  const previa = op !== "CUSTO_MEDIO" && n != null && n >= 0 ? calcularMovimento(op, produto.saldo, n) : null;
  // A aba Custo médio só para quem vê custo (a chave custoMedio vem; a rota confere de novo)
  const ops = OPS.filter((o) => o.id !== "CUSTO_MEDIO" || produto.custoMedio !== undefined);
  const un = produto.unidade;

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    const corpo = op === "ENTRADA"
      ? { operacao: op, quantidade: valor, ...(custo.trim() && { custoUnitario: custo }), ...(obs.trim() && { observacao: obs }) }
      : op === "SAIDA" ? { operacao: op, quantidade: valor, observacao: obs }
      : op === "CUSTO_MEDIO" ? { operacao: op, custoMedio: valor, observacao: obs }
      : { operacao: op, novoSaldo: valor, observacao: obs };
    const v = lancamentoManualSchema.safeParse(corpo);
    if (!v.success) { setErro(mensagemLancamento(v.error)); return; }
    if (op === "AJUSTE" && previa && previa.delta === 0) { setErro("O saldo já é esse — não há o que ajustar."); return; }
    setErro(null); setEnviando(true);
    try {
      const r = await enviarConferindoRepetida(`/api/estoque/${produto.id}/movimentacoes`, v.data);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(j.erro ?? "Não foi possível salvar a movimentação. Tente de novo."); return; }
      setFeito({ saldo: j.saldo, aviso: j.aviso ?? null });
      // Confirmação no lugar de sempre (toast da casa); o aviso de saldo negativo fica no modal,
      // que não some sozinho e ainda oferece "Nova movimentação".
      toast(op === "CUSTO_MEDIO" ? `${FEITO[op]}: R$ ${valor.trim()} por ${un}.` : `${FEITO[op]}. Saldo agora: ${formatarQtd(j.saldo)} ${un}.`);
      router.refresh();
      aoLancar?.();
    } catch {
      setErro("Sem conexão. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      {!abrirAoMontar && (
        <Button type="button" size="sm" variant={compacto ? "secondary" : "primary"} onClick={abrir} data-lancar={produto.id}>
          <PackagePlus className="w-3.5 h-3.5" /> Movimentar
        </Button>
      )}
      <Modal aberto={aberto} onFechar={fechar} titulo={`Nova movimentação · ${produto.nome}`} tamanho="sm">
        {feito ? (
          <div className="space-y-4" data-lancamento-feito>
            <p className="flex items-center gap-2 text-sm font-semibold text-success-700" data-saldo-depois>
              <CheckCircle2 className="w-4 h-4" /> Saldo agora: {formatarQtd(feito.saldo)} {un}
            </p>
            {feito.aviso && (
              <p role="alert" className="flex items-start gap-2 text-sm text-atrasado-texto bg-atrasado-claro border border-atrasado/20 rounded-lg px-3 py-2">
                <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" /> {feito.aviso}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={abrir}>Nova movimentação</Button>
              <Button type="button" onClick={fechar}>Fechar</Button>
            </div>
          </div>
        ) : (
          <form onSubmit={enviar} className="space-y-4" noValidate>
            <div role="tablist" aria-label="Tipo de movimentação" className={cn("grid gap-1 p-1 bg-surface-alt rounded-lg", ops.length === 4 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3")}>
              {ops.map((o) => (
                // data-op: o teste e o print escolhem a aba
                <button
                  key={o.id} type="button" role="tab" aria-selected={op === o.id} data-op={o.id}
                  onClick={() => { setOp(o.id); setErro(null); }}
                  className={cn("px-2 py-1.5 rounded-md text-sm font-semibold whitespace-nowrap transition-colors", op === o.id ? "bg-white text-primary-700 shadow-sm" : "text-ink-muted hover:text-ink")}
                >{o.label}</button>
              ))}
            </div>
            <p className="text-xs text-ink-muted">{OPS.find((o) => o.id === op)!.dica} {op === "CUSTO_MEDIO"
              ? <>Custo médio atual: <strong data-custo-atual>{produto.custoMedio != null ? `R$ ${produto.custoMedio.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}` : "sem custo"}</strong></>
              : <>Saldo atual: <strong className={cn(produto.saldo < 0 && "text-atrasado")}>{formatarQtd(produto.saldo)} {un}</strong></>}</p>

            <FormField label={op === "AJUSTE" ? `Saldo correto (${un})` : op === "CUSTO_MEDIO" ? `Custo médio novo (R$ por ${un})` : `Quantidade (${un})`} required>
              <Input inputMode="decimal" autoFocus value={valor} onChange={(e) => setValor(e.target.value)} name="valor" placeholder="0" />
            </FormField>
            {op === "ENTRADA" && (
              <FormField label="Custo unitário (R$)" hint="Opcional.">
                <Input inputMode="decimal" value={custo} onChange={(e) => setCusto(e.target.value)} name="custo" placeholder="0,00" />
              </FormField>
            )}
            <FormField label={op === "ENTRADA" ? "Observação" : "Motivo"} required={op !== "ENTRADA"}>
              <Input value={obs} onChange={(e) => setObs(e.target.value)} name="observacao" maxLength={500}
                placeholder={op === "AJUSTE" ? "Ex.: contagem física, avaria, erro de lançamento" : op === "SAIDA" ? "Ex.: uso no almoxarifado, avaria, perda" : op === "CUSTO_MEDIO" ? "Ex.: custo da implantação, nota lançada sem custo" : "Opcional"} />
            </FormField>

            {previa && (op === "AJUSTE" || Math.abs(previa.delta) > 0) && (
              <p className="text-xs text-ink-muted" data-previa>
                Lançamento: <strong>{formatarDelta(previa.delta)} {un}</strong> → saldo fica{" "}
                <strong className={cn(arred(produto.saldo + previa.delta) < 0 && "text-atrasado")}>{formatarQtd(arred(produto.saldo + previa.delta))} {un}</strong>
              </p>
            )}
            {erro && <p role="alert" className="text-sm text-atrasado font-medium">{erro}</p>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={fechar}>Cancelar</Button>
              <Button type="submit" loading={enviando}>Salvar</Button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
