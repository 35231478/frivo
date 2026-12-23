"use client";

/**
 * Ações › Enviar NF-e ao contador: mostra o período da tela, quantas notas e quem recebe, e só envia no botão. O período
 * é o do filtro (muda na lista); sem contador ou sem e-mail configurado, diz o que falta e onde.
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/avisos";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import type { ResumoContadorNfe } from "@/lib/nfe/contador-nfe-server";

export function EnviarNfeContador({ filtros, onFechar }: { filtros: string; onFechar: () => void }) {
  const [dados, setDados] = useState<ResumoContadorNfe | null>(null);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const url = `/api/fiscal/nfe/contador?${filtros}`;

  useEffect(() => {
    let vivo = true;
    fetch(url, { cache: "no-store" }).then(async (r) => {
      const d = await r.json().catch(() => ({}));
      if (!vivo) return;
      if (r.ok) setDados(d); else setErro(d.erro ?? "Não foi possível abrir. Tente de novo.");
    }).catch(() => { if (vivo) setErro("Sem conexão. Tente de novo."); });
    return () => { vivo = false; };
  }, [url]);

  async function enviar() {
    setEnviando(true); setErro("");
    try {
      const r = await fetch(url, { method: "POST" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d.erro ?? "Não foi possível enviar. Tente de novo."); return; }
      if (d.falhas?.length) toast(`Enviado a ${d.enviados.join(", ")}. Não saiu para ${d.falhas.join("; ")}`, "erro");
      else toast(`NF-e enviadas a ${d.enviados.join(", ")}.`);
      onFechar();
    } catch { setErro("Sem conexão. Confira com o contador antes de enviar de novo."); } finally { setEnviando(false); }
  }

  const linha = (rotulo: string, valor: string) => <div className="flex justify-between gap-3"><dt className="text-ink-muted">{rotulo}</dt><dd className="text-ink text-right">{valor}</dd></div>;
  return (
    <Modal aberto onFechar={enviando ? () => {} : onFechar} titulo="Enviar NF-e ao contador" tamanho="md">
      <div className="space-y-4" data-enviar-contador>
        {!dados && !erro && <p className="text-sm text-ink-muted flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" aria-hidden />Contando as notas</p>}
        {dados && (
          <>
            {dados.homologacao && <span className="inline-flex rounded-full bg-atencao-claro text-atencao-texto text-xs font-semibold px-2.5 py-1">Homologação: sem valor fiscal</span>}
            <dl className="space-y-1.5 text-sm">
              {linha("Período", dados.periodo)}
              {linha("Emitidas", String(dados.emitidas))}
              {linha("Canceladas", String(dados.canceladas))}
              {dados.destinatarios.length > 0 && linha("Para", dados.destinatarios.map((d) => d.email).join(", "))}
            </dl>
            {dados.impede
              ? <div role="alert" className="bg-atencao-claro text-atencao-texto text-sm rounded-lg px-3 py-2" data-impede>{dados.impede}{!dados.destinatarios.length && dados.emitidas + dados.canceladas > 0 && <> <Link href={hrefSecaoConfig("contador")} className="font-semibold underline">Escolher o contador</Link></>}</div>
              : <p className="text-xs text-ink-muted">Vai um ZIP com o XML e o DANFE de cada nota.</p>}
          </>
        )}
        {erro && <div role="alert" className="bg-atrasado-claro text-atrasado-texto text-sm rounded-lg px-3 py-2" data-erro-contador>{erro}</div>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onFechar} disabled={enviando}>Voltar</Button>
          <Button onClick={enviar} loading={enviando} disabled={!dados || !!dados.impede} data-acao="enviar-contador">Enviar</Button>
        </div>
      </div>
    </Modal>
  );
}
