"use client";

import { VoltarAoPadrao } from "@/components/config/voltar-ao-padrao";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/avisos";
import { Dica } from "@/components/ui/dica";
import { SomenteLeitura } from "@/components/config/permissao-config";
import {
  CAMPOS_MENSAGEM_RETORNO, MENSAGEM_RETORNO_PADRAO, RETORNO_AVISO_DIAS_MAX, RETORNO_AVISO_DIAS_PADRAO, RETORNO_MENSAGEM_MAX,
  configRetornoSchema, montarMensagemRetorno,
} from "@/lib/retornos/regras";

/** Os campos da mensagem com o nome que a tela mostra */
const ROTULO_CAMPO: Record<(typeof CAMPOS_MENSAGEM_RETORNO)[number], string> = {
  "{contato}": "Contato", "{cliente}": "Cliente", "{local}": "Local", "{servico}": "Serviço", "{data}": "Data prevista", "{empresa}": "Empresa",
};

/** Exemplo fictício da prévia */
const EXEMPLO = { contato: "Marina", cliente: "Marina Souza", local: "Rua das Acácias, 120", servico: "Manutenção preventiva", data: "08/01/2027", empresa: "Sua empresa" };

interface Config { avisoDias: number; mensagem: string | null }

/**
 * RETORNO PROGRAMADO da empresa: quantos dias antes da data prevista o retorno entra em Pendências (padrão de fábrica
 * 30) e o texto da mensagem pronta, com os campos e a prévia. Sem Configurações › gerenciar: só leitura.
 */
export function RetornosConfigClient({ inicial, podeEditar }: { inicial: Config; podeEditar: boolean }) {
  const [dias, setDias] = useState(String(inicial.avisoDias));
  const [mensagem, setMensagem] = useState(inicial.mensagem ?? MENSAGEM_RETORNO_PADRAO);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const campo = useRef<HTMLTextAreaElement>(null);

  const diasNum = dias.trim() === "" ? Number.NaN : Number(dias);
  const textoGravar = mensagem.trim() === MENSAGEM_RETORNO_PADRAO ? null : mensagem;
  const lido = configRetornoSchema.safeParse({ avisoDias: diasNum, mensagem: textoGravar });
  const previa = montarMensagemRetorno(mensagem.trim() || MENSAGEM_RETORNO_PADRAO, EXEMPLO);

  function inserir(marca: string) {
    const t = campo.current;
    if (!t) { setMensagem((m) => m + marca); return; }
    const ini = t.selectionStart ?? mensagem.length, fim = t.selectionEnd ?? mensagem.length;
    setMensagem(mensagem.slice(0, ini) + marca + mensagem.slice(fim));
    requestAnimationFrame(() => { t.focus(); t.setSelectionRange(ini + marca.length, ini + marca.length); });
    setErro(null);
  }

  async function salvar() {
    if (!lido.success) { setErro(lido.error.issues[0]?.message ?? "Configuração inválida."); return; }
    setSalvando(true); setErro(null);
    try {
      const r = await fetch("/api/configuracoes/retornos", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(lido.data) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(j.erro ?? "Não foi possível salvar. Tente de novo."); return; }
      setDias(String(j.avisoDias));
      setMensagem(j.mensagem ?? MENSAGEM_RETORNO_PADRAO);
      toast("Retorno programado salvo.");
    } catch {
      setErro("Sem conexão. Tente de novo.");
    } finally { setSalvando(false); }
  }

  return (
    <div className="space-y-6" data-retornos-config>
      <fieldset disabled={!podeEditar} className="space-y-6 min-w-0">
        <section className="space-y-2">
          <h3 className="section-title flex items-center gap-1.5">
            Quando avisar
            <Dica texto={`Quantos dias antes da data prevista o retorno aparece em Pendências como "Confirmar manutenção". 0 = no próprio dia.`} rotulo="Quando avisar" lado="direita" />
          </h3>
          <div className="flex items-center gap-2">
            <Input type="number" inputMode="numeric" min={0} max={RETORNO_AVISO_DIAS_MAX} value={dias} className="w-24"
              onChange={(e) => { setDias(e.target.value); setErro(null); }} aria-label="Dias de aviso antes da data prevista" data-retorno-aviso-dias />
            <span className="text-sm text-ink-muted">dias antes da data prevista (padrão {RETORNO_AVISO_DIAS_PADRAO})</span>
          </div>
        </section>

        <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="space-y-2 min-w-0">
            <h3 className="section-title flex items-center gap-1.5">
              Mensagem ao cliente
              <Dica texto="Sai pronta em Confirmar manutenção, para o WhatsApp ou o e-mail do contato do cliente. Toque num campo para inserir." rotulo="Mensagem ao cliente" lado="direita" />
            </h3>
            <Textarea ref={campo} value={mensagem} onChange={(e) => { setMensagem(e.target.value); setErro(null); }} rows={6} maxLength={RETORNO_MENSAGEM_MAX}
              aria-label="Mensagem ao cliente" data-retorno-mensagem />
            <div>
              <p className="text-xs text-ink-muted mb-1.5">Campos automáticos</p>
              <div className="flex flex-wrap gap-1.5">
                {CAMPOS_MENSAGEM_RETORNO.map((c) => (
                  <button key={c} type="button" onClick={() => inserir(c)} data-campo={c}
                    className="text-xs bg-surface-alt hover:bg-surface-border text-ink-muted px-2 py-1 rounded transition-colors">{ROTULO_CAMPO[c]}</button>
                ))}
              </div>
            </div>
          </div>
          <div className="space-y-2 min-w-0">
            <h3 className="section-title">Prévia</h3>
            <div className="rounded-lg border border-surface-border bg-surface-page p-3 text-sm text-ink whitespace-pre-wrap break-words" data-previa-retorno>{previa}</div>
          </div>
        </section>
      </fieldset>

      {erro && <p role="alert" className="text-sm font-medium text-atrasado" data-erro-retorno-config>{erro}</p>}
      {podeEditar ? (
        <div className="flex flex-wrap justify-end gap-2">
          <VoltarAoPadrao aplicar={() => { setDias(String(RETORNO_AVISO_DIAS_PADRAO)); setMensagem(MENSAGEM_RETORNO_PADRAO); setErro(null); }} />
          <Button type="button" onClick={salvar} loading={salvando} data-salvar-retornos>Salvar</Button>
        </div>
      ) : (
        <SomenteLeitura />
      )}
    </div>
  );
}
