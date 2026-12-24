"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeftRight } from "lucide-react";
import { enviarConferindoRepetida } from "@/lib/ao-mesmo-tempo/enviar";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";
import { BuscaSelect } from "@/components/ui/busca-select";
import { toast } from "@/components/ui/avisos";
import { cn } from "@/lib/utils";
import { textoSaldoNoLocal } from "@/lib/estoque/locais";
import { formatarQtd } from "@/lib/estoque/regras";
import { numeroDigitado } from "@/lib/forms/erros";
import type { CodigoVisto } from "@/lib/produtos/codigo";

export type Sentido = "PARA_VEICULO" | "PARA_ALMOXARIFADO";
export interface ProdutoTransferencia { id: string; nome: string; codigo: CodigoVisto; unidade: string; saldoEmpresa: number; saldoVeiculo: number | null; registrado?: number }

const SENTIDOS: { id: Sentido; label: string }[] = [
  { id: "PARA_VEICULO", label: "Almoxarifado → veículo" },
  { id: "PARA_ALMOXARIFADO", label: "Veículo → almoxarifado" },
];

/**
 * Frente F, item 2: a transferência manual entre o almoxarifado e o veículo (Estoque › Gerenciar). Na volta, a lista
 * traz só o que já passou pelo veículo; na ida, os produtos ativos que controlam estoque. O saldo da empresa não muda.
 */
export function TransferirVeiculo({ veiculoId, rotuloVeiculo, produtosIda, produtosVolta, abertoAoEntrar = false }: {
  /** Veio de Ações › Transferir, na lista dos veículos */
  abertoAoEntrar?: boolean;
  veiculoId: string; rotuloVeiculo: string;
  produtosIda: ProdutoTransferencia[]; produtosVolta: ProdutoTransferencia[];
}) {
  const router = useRouter();
  const [aberto, setAberto] = useState(abertoAoEntrar);
  // Recarregar a página não abre a janela de novo
  useEffect(() => { if (abertoAoEntrar) window.history.replaceState(null, "", `/estoque/veiculos?veiculo=${encodeURIComponent(veiculoId)}`); }, [abertoAoEntrar, veiculoId]);
  const [sentido, setSentido] = useState<Sentido>("PARA_VEICULO");
  const [produtoId, setProdutoId] = useState("");
  const [qtd, setQtd] = useState("");
  const [obs, setObs] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const lista = sentido === "PARA_VEICULO" ? produtosIda : produtosVolta;
  const produto = lista.find((p) => p.id === produtoId) ?? null;
  const n = numeroDigitado(qtd);
  const acimaDoVeiculo = sentido === "PARA_ALMOXARIFADO" && produto?.saldoVeiculo != null && n != null && n > produto.saldoVeiculo;

  const abrir = (s: Sentido) => { setSentido(s); setProdutoId(""); setQtd(""); setObs(""); setErro(null); setAberto(true); };
  const trocarSentido = (s: Sentido) => { setSentido(s); setProdutoId(""); setErro(null); };

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (!produto) { setErro("Escolha o produto."); return; }
    if (n == null || n <= 0) { setErro("Informe a quantidade (maior que zero)."); return; }
    if (acimaDoVeiculo) { setErro(`O veículo tem ${formatarQtd(produto.saldoVeiculo!)} ${produto.unidade} deste produto.`); return; }
    setEnviando(true); setErro(null);
    try {
      const r = await enviarConferindoRepetida(`/api/estoque/veiculos/${veiculoId}/transferencias`, {
        produtoId: produto.id, quantidade: n, sentido, observacao: obs.trim() || null,
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(j.erro ?? "Não foi possível transferir. Tente de novo."); return; }
      toast(sentido === "PARA_VEICULO" ? "Transferido para o veículo" : "Devolvido ao almoxarifado");
      setAberto(false);
      router.refresh();
    } catch {
      setErro("Sem conexão. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  const opcoes = lista.map((p) => ({
    value: p.id, label: p.codigo != null ? `${p.codigo} · ${p.nome}` : p.nome,
    atributos: { "data-opcao-produto-transferencia": p.id },
  }));

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={() => abrir("PARA_VEICULO")} data-transferir="PARA_VEICULO">
          <ArrowLeftRight className="w-4 h-4" aria-hidden /> Transferir
        </Button>
      </div>
      <Modal aberto={aberto} onFechar={() => setAberto(false)} titulo={`Transferir · ${rotuloVeiculo}`} tamanho="md">
        <form onSubmit={enviar} className="space-y-4" data-form-transferencia>
          <div role="radiogroup" aria-label="Sentido" className="grid grid-cols-2 gap-1 rounded-lg bg-surface-alt p-1">
            {SENTIDOS.map((s) => (
              <button
                key={s.id} type="button" role="radio" aria-checked={sentido === s.id} onClick={() => trocarSentido(s.id)} data-sentido={s.id}
                className={cn("rounded-md px-2 py-2 text-sm font-medium", sentido === s.id ? "bg-white text-primary-700 shadow-sm" : "text-ink-muted hover:text-ink")}
              >
                {s.label}
              </button>
            ))}
          </div>
          <FormField label="Produto" required>
            <BuscaSelect
              value={produtoId} onChange={(v) => { setProdutoId(v); setErro(null); }} options={opcoes} rotulo="Produto"
              placeholder={lista.length ? "Escolha o produto" : "Nada neste veículo"} disabled={!lista.length} atributos={{ "data-produto-transferencia": true }}
            />
          </FormField>
          {produto && (
            <p className="text-xs text-ink-muted" data-saldos-transferencia>
              No veículo: {textoSaldoNoLocal({ quantidade: produto.saldoVeiculo, registrado: produto.registrado }, produto.unidade)}
              {" · "}Saldo da empresa: {formatarQtd(produto.saldoEmpresa)} {produto.unidade}
            </p>
          )}
          <FormField label={produto ? `Quantidade (${produto.unidade})` : "Quantidade"} required>
            <Input inputMode="decimal" value={qtd} onChange={(e) => { setQtd(e.target.value); setErro(null); }} data-quantidade-transferencia />
          </FormField>
          <FormField label="Observação">
            <Input value={obs} maxLength={300} onChange={(e) => setObs(e.target.value)} placeholder="Opcional" data-observacao-transferencia />
          </FormField>
          <p className="text-xs text-ink-subtle">O saldo da empresa não muda: o material continua da empresa, só muda de lugar.</p>
          {erro && <p className="text-sm text-atrasado font-medium" role="alert" data-erro-transferencia>{erro}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setAberto(false)}>Cancelar</Button>
            <Button type="submit" loading={enviando} data-confirmar-transferencia>Transferir</Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
