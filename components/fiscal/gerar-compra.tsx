"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { SeletorCategoria } from "@/components/financeiro/seletor-categoria";
import { DICA_GERAR_FINANCEIRO } from "@/components/compras/pagamento-compra";
import { confirmar, toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Modal } from "@/components/ui/modal";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { serieNumero } from "@/lib/notas-recebidas/regras";
import { formatarMoeda } from "@/lib/utils";
import type { NotaRecebidaLinha } from "@/lib/notas-recebidas/servidor";

const J = { "Content-Type": "application/json" };
async function pedir(url: string, init?: RequestInit): Promise<{ ok: boolean; dados: Record<string, any> }> {
  try {
    const r = await fetch(url, init);
    return { ok: r.ok, dados: await r.json().catch(() => ({})) };
  } catch {
    return { ok: false, dados: { erro: "Sem conexão. Tente de novo." } };
  }
}

/**
 * GERAR COMPRA pela NF-e recebida, como no Conta Azul: a Categoria e o Gerar financeiro no caminho da nota. Quando todos
 * os itens já têm produto (o de-para aprendido), oferece lançar ali mesmo; senão, abre a nota para conferir os itens.
 */
export function GerarCompra({ nota, onFechar }: { nota: NotaRecebidaLinha; onFechar: () => void }) {
  const router = useRouter();
  const [categoriaId, setCategoriaId] = useState("");
  const [gerar, setGerar] = useState(true);
  const [lendo, setLendo] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const url = `/api/fiscal/recebidas/${nota.id}/compra`;

  useEffect(() => {
    let vivo = true;
    void pedir(url).then(({ ok, dados }) => {
      if (!vivo) return;
      if (ok && dados.categoriaId) setCategoriaId((v) => v || String(dados.categoriaId));
      setLendo(false);
    });
    return () => { vivo = false; };
  }, [url]);

  async function enviar() {
    setSalvando(true); setErro("");
    const { ok, dados } = await pedir(url, { method: "POST", headers: J, body: JSON.stringify({ categoriaId: categoriaId || null, gerarFinanceiro: gerar }) });
    if (!ok) { setSalvando(false); setErro(String(dados.erro ?? "Não foi possível gerar a compra. Tente de novo.")); return; }
    const abrir = `/estoque/notas/${dados.notaCompraId}`;
    onFechar();
    if (!dados.nova) { toast("Esta NF-e já estava em Notas de compras. As duas foram ligadas."); router.push(abrir); router.refresh(); return; }
    if (dados.pronta && await confirmar({
      titulo: "Lançar a nota agora?",
      mensagem: gerar ? "Todos os itens já têm produto. A entrada no estoque e as contas a pagar são criadas agora." : "Todos os itens já têm produto. A entrada no estoque é criada agora, sem conta a pagar.",
      confirmarTexto: "Lançar", cancelarTexto: "Conferir antes",
    })) {
      const l = await pedir(`/api/compras/notas/${dados.notaCompraId}/lancar`, { method: "POST", headers: J, body: "{}" });
      if (l.ok) { toast("Nota lançada."); router.refresh(); return; }
      toast(String(l.dados.erro ?? "Não foi possível lançar a nota. Tente de novo."), "erro");
    } else {
      toast("Nota de compra criada. Confira os itens e lance.");
    }
    router.push(abrir);
    router.refresh(); // o Voltar do navegador relê as notas
  }

  return (
    <Modal aberto onFechar={onFechar} titulo="Gerar compra" tamanho="md">
      <div className="space-y-4" data-janela-gerar-compra>
        <p className="text-sm text-ink-muted">NF-e {serieNumero(nota.serie, nota.numero)} · {nota.emitenteNome} · {formatarMoeda(nota.valor)}</p>
        {nota.parecidas[0] && (
          <p className="flex gap-1.5 text-sm text-atencao-texto" role="status" data-aviso-parecida>
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />A conta {nota.parecidas[0].numero} tem o mesmo fornecedor e o mesmo valor. Desligue Gerar financeiro para não repetir.
          </p>
        )}
        <FormField label="Categoria">
          <SeletorCategoria tipo="DESPESA" valor={categoriaId} vazio="Sem categoria" onChange={setCategoriaId} nome="categoriaId" />
        </FormField>
        <div className="w-fit" data-gerar-financeiro={gerar ? "sim" : "nao"}>
          <ToggleSwitch checked={gerar} onChange={setGerar} label="Gerar financeiro" dica={DICA_GERAR_FINANCEIRO} />
        </div>
        {erro && <p role="alert" className="text-sm text-atrasado-texto">{erro}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="secondary" onClick={onFechar} disabled={salvando}>Cancelar</Button>
          <Button type="button" onClick={() => void enviar()} loading={salvando} disabled={lendo} data-confirmar-gerar-compra>Gerar compra</Button>
        </div>
      </div>
    </Modal>
  );
}
