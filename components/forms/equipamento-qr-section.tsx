"use client";

import { useEffect, useState, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { FormSection } from "@/components/ui/form-field";
import { QrCode, Download, Unlink, Plus, Link2, Printer, ScanLine } from "lucide-react";
import { ScannerQR } from "@/components/os/scanner-qr";
import { perguntaVincular } from "@/lib/qrcodes/etiqueta-lida";
import { confirmar, toast } from "@/components/ui/avisos";

type QrRef = { id: string; codigo: string };

/** O que a pessoa pode fazer com o QR (cada um só aparece com a permissão; as rotas recusam de qualquer jeito) */
export interface PodeQr {
  /** gerar ou vincular uma etiqueta livre: Equipamentos › editar ou criar */
  podeVincular?: boolean;
  /** desvincular: Equipamentos › editar */
  podeDesvincular?: boolean;
  /** imprimir a etiqueta: QR Codes › visualizar */
  podeImprimir?: boolean;
}

/** O erro que a rota devolveu ({ erro }) ou o texto de reserva (resposta sem JSON não derruba a tela) */
async function erroDa(res: Response, reserva: string): Promise<string> {
  const j = await res.json().catch(() => null);
  return (j && typeof j.erro === "string" && j.erro) || reserva;
}

/**
 * O QR do equipamento num lugar só (EQP-01): ver, imprimir a etiqueta, baixar, gerar, vincular uma etiqueta livre ou
 * desvincular. Usado no botão "QR Code" da ficha (components/equipamentos/qr-botao).
 * Toda gravação avisa (toast) e chama `onMudou`; desvincular pede confirmação; recusada pelo servidor, fica como está.
 */

export function EquipamentoQrSection({
  equipamentoId, qrInicial, podeVincular = true, podeDesvincular = true, podeImprimir = false, semMoldura = false, onMudou,
}: { equipamentoId: string; qrInicial: QrRef | null; semMoldura?: boolean; onMudou?: () => void } & PodeQr) {
  const [qr, setQr] = useState<QrRef | null>(qrInicial);
  const [imagem, setImagem] = useState("");
  const [urlPublica, setUrlPublica] = useState("");
  const [disponiveis, setDisponiveis] = useState<{ id: string; codigo: string }[]>([]);
  const [selecionado, setSelecionado] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [lendo, setLendo] = useState(false);

  const carregarImagem = useCallback(async (qrId: string) => {
    try {
      const res = await fetch(`/api/qrcodes/${qrId}`);
      if (res.ok) {
        const d = await res.json();
        setImagem(d.imagem ?? "");
        setUrlPublica(d.urlPublica ?? "");
      }
    } catch { /* silencioso */ }
  }, []);

  useEffect(() => {
    if (qr) carregarImagem(qr.id);
  }, [qr, carregarImagem]);

  // Carrega QR Codes não vinculados para o select "vincular existente"
  useEffect(() => {
    if (qr || !podeVincular) return;
    fetch("/api/qrcodes?vinculado=false")
      .then((r) => (r.ok ? r.json() : []))
      .then((lista) => setDisponiveis(Array.isArray(lista) ? lista.map((q: any) => ({ id: q.id, codigo: q.codigo })) : []))
      .catch(() => {});
  }, [qr, podeVincular]);

  async function gerar() {
    setErro(""); setCarregando(true);
    try {
      const res = await fetch(`/api/equipamentos/${equipamentoId}/qrcode`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
      });
      if (!res.ok) { setErro(await erroDa(res, "Não foi possível gerar o QR Code. Tente de novo.")); return; }
      const d = await res.json();
      setQr({ id: d.id, codigo: d.codigo });
      toast(`QR Code ${d.codigo} gerado.`);
      onMudou?.();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setCarregando(false); }
  }

  async function vincularExistente() {
    if (!selecionado) { setErro("Selecione um QR Code."); return; }
    setErro(""); setCarregando(true);
    try {
      const res = await fetch(`/api/equipamentos/${equipamentoId}/qrcode`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ qrcodeId: selecionado }),
      });
      if (!res.ok) { setErro(await erroDa(res, "Não foi possível vincular o QR Code. Tente de novo.")); return; }
      const d = await res.json();
      setQr({ id: d.id, codigo: d.codigo });
      toast(`QR Code ${d.codigo} vinculado.`);
      onMudou?.();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setCarregando(false); }
  }

  /** A etiqueta lida (câmera, foto ou digitada): a livre é ligada; a que ainda não existe pergunta antes de criar */
  async function vincularLida(valor: string, criar = false) {
    setLendo(false); setErro(""); setCarregando(true);
    try {
      const res = await fetch(`/api/equipamentos/${equipamentoId}/qrcode`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ valor, ...(criar && { criar }) }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok && d?.perguntar && !criar) {
        if (await confirmar(perguntaVincular())) await vincularLida(valor, true);
        return;
      }
      if (!res.ok || !d?.codigo) { setErro(d?.erro ?? "Não foi possível vincular a etiqueta. Tente de novo."); return; }
      setQr({ id: d.id, codigo: d.codigo });
      toast(`Etiqueta ${d.codigo} vinculada.`);
      onMudou?.();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setCarregando(false); }
  }

  async function desvincular() {
    if (!qr) return;
    if (!(await confirmar({
      titulo: `Desvincular a etiqueta ${qr.codigo}?`,
      mensagem: "Ela deixa de apontar para este equipamento e fica livre para outro. O histórico do equipamento não muda.",
      perigo: true, confirmarTexto: "Desvincular",
    }))) return;
    setErro(""); setCarregando(true);
    try {
      const res = await fetch(`/api/equipamentos/${equipamentoId}/qrcode`, { method: "DELETE" });
      if (!res.ok) { setErro(await erroDa(res, "Não foi possível desvincular o QR Code. Tente de novo.")); return; }
      toast(`Etiqueta ${qr.codigo} desvinculada.`);
      setQr(null); setImagem(""); setUrlPublica(""); setSelecionado("");
      onMudou?.();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setCarregando(false); }
  }

  function baixar() {
    if (!imagem || !qr) return;
    const a = document.createElement("a");
    a.href = imagem;
    a.download = `${qr.codigo}.png`;
    a.click();
  }

  const corpo = (
    <>
      {erro && <div role="alert" data-erro-qr className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-4 py-2.5 mb-3">{erro}</div>}

      {qr ? (
        <div className="flex flex-col sm:flex-row gap-5 items-start">
          <div className="shrink-0 border border-surface-border rounded-lg p-2 bg-white">
            {imagem ? <img src={imagem} alt={qr.codigo} className="w-40 h-40" /> : <div className="w-40 h-40 flex items-center justify-center text-ink-subtle"><QrCode className="w-10 h-10" /></div>}
          </div>
          <div className="flex-1 min-w-0 space-y-2">
            <div>
              <p className="text-xs text-ink-muted">Código</p>
              <p className="font-mono font-medium text-ink">{qr.codigo}</p>
            </div>
            <div>
              <p className="text-xs text-ink-muted">Link público</p>
              {urlPublica ? (
                <a href={urlPublica} target="_blank" rel="noreferrer" className="text-sm text-primary-600 hover:underline break-all">{urlPublica}</a>
              ) : <span className="text-sm text-ink-subtle">—</span>}
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              {podeImprimir && (
                <a href={`/qrcodes/imprimir?ids=${qr.id}&de=${encodeURIComponent(`/equipamentos/${equipamentoId}`)}`} data-imprimir-qr
                  className="btn-secondary inline-flex items-center gap-1.5 text-sm px-3 py-1.5">
                  <Printer className="w-3.5 h-3.5" aria-hidden /> Imprimir etiqueta
                </a>
              )}
              <Button type="button" variant="secondary" size="sm" onClick={baixar} disabled={!imagem} data-baixar-qr>
                <Download className="w-3.5 h-3.5" /> Baixar QR Code
              </Button>
              {podeDesvincular && (
                <Button type="button" variant="ghost" size="sm" onClick={desvincular} loading={carregando} className="text-atrasado" data-desvincular-qr>
                  <Unlink className="w-3.5 h-3.5" /> Desvincular
                </Button>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-ink-muted">Este equipamento ainda não tem QR Code.</p>
          {podeVincular && <div className="space-y-3">
            <div className="flex flex-col sm:flex-row gap-3">
              <Button type="button" onClick={gerar} loading={carregando} data-gerar-qr>
                <Plus className="w-4 h-4" /> Gerar QR Code
              </Button>
              <Button type="button" variant="secondary" onClick={() => setLendo(true)} disabled={carregando} data-ler-etiqueta-qr>
                <ScanLine className="w-4 h-4" /> Ler etiqueta
              </Button>
            </div>
            <span className="block text-xs text-ink-subtle">ou</span>
            <div className="flex gap-2 items-center">
              <Select value={selecionado} onChange={(e) => setSelecionado(e.target.value)} placeholder="Vincular QR existente" aria-label="QR Code livre para vincular" className="max-w-xs">
                {disponiveis.map((q) => <option key={q.id} value={q.id}>{q.codigo}</option>)}
              </Select>
              <Button type="button" variant="secondary" onClick={vincularExistente} loading={carregando} disabled={!selecionado} data-vincular-qr>
                <Link2 className="w-4 h-4" /> Vincular
              </Button>
            </div>
          </div>}
        </div>
      )}
      {lendo && <ScannerQR titulo="Ler etiqueta" onLer={(v) => { void vincularLida(v); }} onFechar={() => setLendo(false)} />}
    </>
  );
  return semMoldura ? <div data-qr-equipamento-corpo>{corpo}</div> : <FormSection title="QR Code">{corpo}</FormSection>;
}
