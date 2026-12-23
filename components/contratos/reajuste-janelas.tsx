"use client";

import { useEffect, useRef, useState } from "react";
import { Download, Mail } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { Select } from "@/components/ui/select";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { toast } from "@/components/ui/avisos";
import { baixarArquivo } from "@/lib/baixar-cliente";
import { chaveDiaCivil, hojeDiaCivil } from "@/lib/fuso";
import { formatarMoeda, LABELS_INDICE_REAJUSTE } from "@/lib/utils";
import { lerPercentual, marcadosDoIndice, textoDoLote } from "@/lib/contratos/reajuste-lote";
import { textoCompetencia } from "@/lib/contratos/reajuste";
import type { Acumulado } from "@/lib/contratos/indice-reajuste";
import type { LinhaReajuste } from "@/lib/contratos/reajuste-server";

interface JanelaProps<T> { alvo: T | null; onFechar: () => void; onFeito: () => void }
const postar = (url: string, corpo: unknown) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
const quantos = (n: number) => (n === 1 ? "1 contrato" : `${n} contratos`);

/**
 * O percentual do aniversário para os contratos marcados: no IPCA, no IGP-M e no INPC o campo já vem com o acumulado dos
 * últimos 12 meses publicados (Banco Central) e a pessoa confere. Não aplica: a lista passa a mostrar o valor novo.
 */
export function JanelaPercentual({ alvo, onFechar, onFeito }: JanelaProps<LinhaReajuste[]>) {
  const [indice, setIndice] = useState("IPCA");
  const [texto, setTexto] = useState("");
  const [ligar, setLigar] = useState(true);
  const [sugestao, setSugestao] = useState<Acumulado | "buscando" | "falhou" | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const digitou = useRef(false);
  const valem = marcadosDoIndice(alvo ?? [], indice);
  const semRegra = valem.filter((l) => l.semRegra).length;

  // Abre com o índice do primeiro marcado que ainda está sem percentual (ou do primeiro que tem índice)
  const chave = alvo?.map((l) => l.contratoId).join("|") ?? "";
  useEffect(() => {
    if (!alvo?.length) return;
    const com = alvo.find((l) => l.indice && l.falta === "PERCENTUAL") ?? alvo.find((l) => l.indice);
    digitou.current = false;
    setIndice(com?.indice ?? "IPCA");
    setTexto(com?.percentual ? String(com.percentual).replace(".", ",") : "");
    setErro(null); setLigar(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);

  useEffect(() => {
    if (!alvo?.length || indice === "PERCENTUAL_FIXO") { setSugestao(null); return; }
    let vivo = true;
    setSugestao("buscando");
    fetch(`/api/contratos/reajustes/indice?indice=${indice}`).then(async (r) => {
      const a = r.ok ? ((await r.json()) as Acumulado) : null;
      if (!vivo) return;
      setSugestao(a ?? "falhou");
      if (a && a.percentual > 0 && !digitou.current) setTexto(String(a.percentual).replace(".", ","));
    }).catch(() => { if (vivo) setSugestao("falhou"); });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave, indice]);

  async function salvar() {
    const percentual = lerPercentual(texto);
    if (percentual == null) { setErro("Informe um percentual maior que zero, até 99,99."); return; }
    setSalvando(true);
    try {
      const r = await postar("/api/contratos/reajustes/percentual", {
        contratos: valem.map((l) => ({ id: l.contratoId, ano: l.aniversario.ano })), indice, percentual, ligar: semRegra > 0 && ligar,
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d.erro ?? "Não foi possível salvar. Tente de novo."); return; }
      toast(textoDoLote(d, "contrato com o percentual informado", "contratos com o percentual informado"), d.feitos ? undefined : "erro");
      onFeito();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  const dica = sugestao === "buscando" ? "Consultando o Banco Central…"
    : sugestao === "falhou" ? "O Banco Central não respondeu. Digite o percentual."
    : sugestao ? `Acumulado de ${textoCompetencia(sugestao.de)} a ${textoCompetencia(sugestao.ate)}: ${sugestao.percentual.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}% (Banco Central).${sugestao.percentual <= 0 ? " Sem aumento: dispense o reajuste." : ""}` : undefined;
  return (
    <Modal aberto={!!alvo} onFechar={onFechar} titulo="Informar percentual" tamanho="sm">
      {alvo && (
        <div className="space-y-3" data-modal-percentual>
          <p className="text-sm text-ink">{valem.length === alvo.length ? `Vale para ${quantos(alvo.length)}.` : `Vale para ${valem.length} de ${alvo.length} marcados: só os deste índice.`} Nada é aplicado agora: a lista mostra o valor novo para conferir.</p>
          <FormField label="Índice">
            <Select value={indice} onChange={(e) => { digitou.current = false; setTexto(""); setIndice(e.target.value); }} data-indice>
              {Object.entries(LABELS_INDICE_REAJUSTE).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </Select>
          </FormField>
          <FormField label="Percentual (%)" hint={dica} error={erro ?? undefined}>
            <Input value={texto} inputMode="decimal" placeholder="0,00" onChange={(e) => { digitou.current = true; setErro(null); setTexto(e.target.value); }} data-percentual-campo />
          </FormField>
          {semRegra > 0 && (
            <ToggleSwitch label="Ligar o reajuste anual com este índice" description={`${quantos(semRegra)} sem reajuste no cadastro.`} checked={ligar} onChange={setLigar} />
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onFechar}>Voltar</Button>
            <Button variant="primary" loading={salvando} disabled={!valem.length} onClick={salvar} data-salvar-percentual>Salvar</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

/** A carta ao cliente dos contratos marcados: um PDF com uma folha por contrato ou um e-mail para cada cliente */
export function JanelaCarta({ alvo, onFechar, onFeito }: JanelaProps<LinhaReajuste[]>) {
  const [ocupado, setOcupado] = useState<"PDF" | "EMAIL" | null>(null);
  async function gerar(como: "PDF" | "EMAIL") {
    const corpo = { ids: alvo!.map((l) => l.contratoId), como };
    setOcupado(como);
    try {
      if (como === "PDF") {
        const r = await baixarArquivo("/api/contratos/reajustes/carta", "Cartas de reajuste.pdf", "Não foi possível gerar a carta.", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo),
        });
        if (!r.ok) { toast(r.erro, "erro"); return; }
        toast(alvo!.length === 1 ? "Carta gerada." : `${alvo!.length} cartas geradas.`);
      } else {
        const r = await postar("/api/contratos/reajustes/carta", corpo);
        const d = await r.json().catch(() => ({}));
        if (!r.ok) { toast(d.erro ?? "Não foi possível enviar. Tente de novo.", "erro"); return; }
        toast(textoDoLote(d, "carta enviada", "cartas enviadas"), d.falhas?.length && !d.feitos ? "erro" : undefined);
      }
      onFeito();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setOcupado(null); }
  }
  return (
    <Modal aberto={!!alvo} onFechar={onFechar} titulo="Carta de reajuste" tamanho="sm">
      {alvo && (
        <div className="space-y-3" data-modal-carta>
          <p className="text-sm text-ink">{alvo.length === 1 ? `Contrato ${alvo[0].numero}` : quantos(alvo.length)}, com o valor atual, o índice e o valor novo. O contrato que pede o aceite leva o campo de assinatura.</p>
          <p className="text-xs text-ink-muted">O e-mail vai para o endereço de cobrança de cada cliente, com a carta anexa.</p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" loading={ocupado === "EMAIL"} disabled={!!ocupado} onClick={() => gerar("EMAIL")} data-carta-email><Mail className="w-4 h-4" aria-hidden /> Enviar por e-mail</Button>
            <Button variant="primary" loading={ocupado === "PDF"} disabled={!!ocupado} onClick={() => gerar("PDF")} data-carta-pdf><Download className="w-4 h-4" aria-hidden /> Baixar PDF</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

/** Quem aceitou o reajuste e quando (contrato que pede o aceite). Vale para o valor novo de agora: se mudar, pede outro */
export function JanelaAceite({ alvo, onFechar, onFeito }: JanelaProps<LinhaReajuste>) {
  const [nome, setNome] = useState("");
  const [em, setEm] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  useEffect(() => {
    if (!alvo) return;
    setNome(alvo.aceite?.nome ?? ""); setEm(alvo.aceite?.em ?? chaveDiaCivil(hojeDiaCivil())); setErro(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alvo?.contratoId]);
  async function salvar(aceite: { nome: string; em: string } | null) {
    if (aceite && aceite.nome.trim().length < 2) { setErro("Informe quem aceitou."); return; }
    setSalvando(true);
    try {
      const r = await postar(`/api/contratos/${alvo!.contratoId}/reajuste/aceite`, { ano: alvo!.aniversario.ano, aceite });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d.erro ?? "Não foi possível salvar. Tente de novo."); return; }
      toast(d.texto);
      onFeito();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }
  return (
    <Modal aberto={!!alvo} onFechar={onFechar} titulo="Aceite do cliente" tamanho="sm">
      {alvo && (
        <div className="space-y-3" data-modal-aceite>
          <p className="text-sm text-ink">{alvo.cliente}, contrato {alvo.numero}: {formatarMoeda(alvo.valorAtual)} → {formatarMoeda(alvo.valorNovo)}.</p>
          <FormField label="Quem aceitou" error={erro ?? undefined}>
            <Input value={nome} maxLength={120} onChange={(e) => { setErro(null); setNome(e.target.value); }} data-aceite-nome />
          </FormField>
          <FormField label="Data do aceite"><InputData value={em} onChange={setEm} /></FormField>
          <div className="flex justify-end gap-2">
            {alvo.aceite
              ? <Button variant="outline" disabled={salvando} onClick={() => salvar(null)} data-desfazer-aceite>Desfazer registro</Button>
              : <Button variant="outline" onClick={onFechar}>Voltar</Button>}
            <Button variant="primary" loading={salvando} onClick={() => salvar({ nome, em })} data-salvar-aceite>Registrar</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
