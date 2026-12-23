"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/avisos";
import { AcaoSelecao } from "@/components/listagem/barra-selecao";
import { useSelecaoMassa } from "@/components/acoes-massa/selecao";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { formatarMoeda } from "@/lib/utils";
import { textoCompetencia, textoPercentual } from "@/lib/contratos/reajuste";
import { separarParaAtualizar, textoResultadoAtualizar, type ContratoEscolhido, type ReajusteAberto } from "@/lib/contratos/atualizar";
import { ErroAoCarregar } from "@/components/ui/sem-dado";

/**
 * A janela "Atualizar contratos": o valor de hoje e o novo de cada contrato escolhido com reajuste anual em aberto, e o
 * motivo dos que ficam como estão. Aplicar chama, um a um, a mesma rota de Reajustes a aplicar (que confere a permissão,
 * a empresa, o aniversário e o valor que a pessoa viu); o que falhar fica na janela com o motivo.
 */
export function JanelaAtualizarContratos({ contratos, onFechar }: { contratos: ContratoEscolhido[]; onFechar: (mudou: boolean) => void }) {
  const router = useRouter();
  const [abertos, setAbertos] = useState<ReajusteAberto[] | null>(null);
  const [erro, setErro] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const [andamento, setAndamento] = useState<number | null>(null);
  const [falhas, setFalhas] = useState<{ numero: string; motivo: string }[] | null>(null);
  const [mudou, setMudou] = useState(false);
  useEffect(() => {
    let vivo = true;
    setErro("");
    fetch("/api/contratos/reajustes", { cache: "no-store" })
      .then(async (r) => { const d = await r.json().catch(() => null); if (!r.ok) throw new Error(d?.erro); return d as ReajusteAberto[]; })
      .then((d) => { if (vivo) setAbertos(d); })
      .catch((e: Error) => { if (vivo) setErro(e.message || "Não foi possível carregar os reajustes. Tente de novo."); });
    return () => { vivo = false; };
  }, [tentativa]);

  const { atualizar, fora } = separarParaAtualizar(contratos, abertos ?? []);
  const aplicando = andamento !== null;

  async function aplicar() {
    const erros: { numero: string; motivo: string }[] = [];
    let feitos = 0;
    for (const [i, { contrato, reajuste }] of atualizar.entries()) {
      setAndamento(i + 1);
      const r = await fetch(`/api/contratos/${contrato.id}/reajuste`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: "APLICAR", ano: reajuste.aniversario.ano, valorEsperado: reajuste.valorAtual }),
      }).catch(() => null);
      if (r?.ok) feitos++;
      else erros.push({ numero: contrato.numero, motivo: (await r?.json().catch(() => null))?.erro ?? "Erro de conexão. Conferir o valor antes de repetir." });
    }
    setAndamento(null);
    if (feitos) { setMudou(true); router.refresh(); }
    toast(textoResultadoAtualizar(feitos, erros.length), erros.length ? "erro" : "sucesso");
    if (erros.length) setFalhas(erros); else onFechar(feitos > 0);
  }

  const fechar = () => { if (!aplicando) onFechar(mudou); };
  return (
    <Modal aberto onFechar={fechar} tamanho="md" titulo={contratos.length === 1 ? `Atualizar o contrato ${contratos[0].numero}` : "Atualizar contratos"}>
      <div className="space-y-4" data-janela-atualizar-contratos>
        {!abertos && !erro && <p className="flex items-center gap-2 text-sm text-ink-muted"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Verificando os reajustes…</p>}
        {erro && <ErroAoCarregar compacto oque="os reajustes" motivo={erro} onTentar={() => setTentativa((n) => n + 1)} />}
        {falhas ? (
          <ul className="space-y-1.5 text-sm" data-falhas-atualizar>
            {falhas.map((f) => <li key={f.numero}><span className="font-semibold text-ink">{f.numero}</span> <span className="text-atrasado-texto">{f.motivo}</span></li>)}
          </ul>
        ) : abertos && (
          <>
            {atualizar.length > 0 && (
              <>
                <p className="text-sm text-ink-muted">O valor novo vale nas previsões do mês atual em diante. O que já virou cobrança não muda.</p>
                <ul className="divide-y divide-surface-border rounded-lg border border-surface-border max-h-72 overflow-y-auto" data-lista-atualizar>
                  {atualizar.map(({ contrato, reajuste: r }) => (
                    <li key={contrato.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-3 py-2 text-sm" data-atualizar={contrato.id}>
                      <span className="min-w-0"><span className="font-semibold text-ink">{contrato.numero}</span> <span className="text-ink-muted">{contrato.cliente}</span></span>
                      <span className="tabular-nums whitespace-nowrap text-ink">
                        {formatarMoeda(r.valorAtual)} → <span className="font-semibold">{formatarMoeda(r.valorNovo)}</span>
                        <span className="text-xs text-ink-muted"> {textoPercentual(r.percentual)} · {textoCompetencia(r.aniversario)}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {fora.length > 0 && (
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
          <Button type="button" variant="secondary" onClick={fechar} disabled={aplicando}>{falhas || (abertos && !atualizar.length) ? "Fechar" : "Voltar"}</Button>
          {!falhas && atualizar.length > 0 && (
            <Button type="button" variant="primary" onClick={aplicar} loading={aplicando} data-confirmar-atualizar>
              {aplicando ? `Atualizando ${andamento} de ${atualizar.length}` : atualizar.length === 1 ? "Atualizar contrato" : `Atualizar ${atualizar.length} contratos`}
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}

/** Seleção máxima da janela: os contratos vão um a um, e cada um recalcula as previsões */
export const MAX_ATUALIZAR = 100;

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
