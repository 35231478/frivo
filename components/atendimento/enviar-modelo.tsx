"use client";

import { useEffect, useState } from "react";
import { FileText } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { FormField } from "@/components/ui/form-field";
import { toast } from "@/components/ui/avisos";
import { preencher, type ModeloTela } from "@/lib/whatsapp/modelos";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

/**
 * Enviar um MODELO pela conversa (PR 5): escolher, preencher as variáveis {{1}}, {{2}}… e ver o texto pronto antes de
 * mandar. É o único jeito de escrever com a janela de 24 h fechada. Os modelos vêm do cadastro (Configurações ›
 * WhatsApp); nenhum vem pronto nesta fase.
 */
export function EnviarModeloModal({ aberto, onFechar, conversaId, aoEnviar }: {
  aberto: boolean; onFechar: () => void; conversaId: string; aoEnviar: () => Promise<void>;
}) {
  const [modelos, setModelos] = useState<ModeloTela[] | null>(null);
  const [escolhido, setEscolhido] = useState("");
  const [valores, setValores] = useState<string[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [falhou, setFalhou] = useState(false);
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    if (!aberto) return;
    setErro(null); setValores([]); setFalhou(false);
    fetch("/api/atendimento/modelos").then((r) => (r.ok ? r.json() : Promise.reject())).then((j) => {
      const lista: ModeloTela[] = j.modelos ?? [];
      setModelos(lista);
      setEscolhido((atual) => (lista.some((m) => m.id === atual) ? atual : lista[0]?.id ?? ""));
    }).catch(() => { setModelos([]); setFalhou(true); });
  }, [aberto, tentativa]);

  const modelo = modelos?.find((m) => m.id === escolhido) ?? null;
  const qtd = modelo?.variaveis ?? 0;
  const completos = Array.from({ length: qtd }, (_, i) => (valores[i] ?? "").trim()).every(Boolean);

  async function enviar() {
    if (!modelo || !completos || enviando) return;
    setEnviando(true); setErro(null);
    try {
      const r = await fetch(`/api/atendimento/conversas/${encodeURIComponent(conversaId)}/mensagens`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modeloId: modelo.id, variaveis: Array.from({ length: qtd }, (_, i) => valores[i] ?? "") }),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok) { setErro(j?.erro ?? "Não foi possível enviar o modelo. Tente de novo."); await aoEnviar(); return; }
      toast("Modelo enviado."); onFechar(); await aoEnviar();
    } catch { setErro("Sem conexão: o modelo não saiu. Tente de novo."); } finally { setEnviando(false); }
  }

  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo="Enviar modelo" folha>
      {modelos === null ? (
        <p className="text-sm text-ink-muted py-4">Carregando…</p>
      ) : modelos.length === 0 ? (
        falhou ? <ErroAoCarregar compacto oque="os modelos" onTentar={() => { setModelos(null); setTentativa((n) => n + 1); }} />
        : <PrimeiraVez compacto frase="Nenhum modelo cadastrado." texto="Quem gerencia o atendimento cadastra em Configurações › WhatsApp." data-sem-modelos />
      ) : (
        <div className="space-y-4" data-enviar-modelo>
          <FormField label="Modelo">
            <Select value={escolhido} onChange={(e) => { setEscolhido(e.target.value); setValores([]); setErro(null); }} data-campo="modelo">
              {modelos.map((m) => <option key={m.id} value={m.id}>{m.nome} ({m.idioma})</option>)}
            </Select>
          </FormField>
          {Array.from({ length: qtd }, (_, i) => (
            <FormField key={`${escolhido}-${i}`} label={`Variável {{${i + 1}}}`}>
              <Input value={valores[i] ?? ""} maxLength={200} data-variavel={i + 1}
                onChange={(e) => setValores((v) => { const n = [...v]; n[i] = e.target.value; return n; })} />
            </FormField>
          ))}
          {modelo && (
            <div>
              <p className="text-xs font-medium text-ink-muted mb-1">Como chega para o cliente</p>
              <div className="rounded-lg bg-ok-claro/60 border border-surface-border px-3 py-2 text-sm text-ink whitespace-pre-wrap break-words" data-previa-modelo>
                <span className="flex items-center gap-1 text-[11px] text-ink-muted mb-1"><FileText className="w-3 h-3" aria-hidden /> Modelo {modelo.nome}</span>
                {preencher(modelo.corpo, valores)}
              </div>
            </div>
          )}
          {erro && <p className="text-sm text-atrasado" role="alert">{erro}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
            <Button onClick={enviar} loading={enviando} disabled={!modelo || !completos} data-confirmar-modelo>Enviar</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
