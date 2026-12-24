"use client";

import { useRouter } from "next/navigation";
import { aVista } from "@/components/ui/a-vista";
import { useGravarConfig } from "@/lib/ao-mesmo-tempo/gravar";
import { VoltarAoPadrao } from "@/components/config/voltar-ao-padrao";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/avisos";
import { Dica } from "@/components/ui/dica";
import { SomenteLeitura } from "@/components/config/permissao-config";
import { BotaoVariaveis, Contador, GavetaVariaveis, eventosDoCursor, useInserirNoCursor } from "@/components/config/variaveis-mensagem";
import { cn } from "@/lib/utils";
import {
  CAMPOS_MENSAGEM, DADOS_EXEMPLO, DICA_MODO, MAX_MENSAGEM, MENSAGEM_PADRAO, MODOS_ENVIO, MSG_SEM_LINK, ORIGEM_CAMPO, ROTULO_MODO,
  configEnvioSchema, montarMensagem, type ConfigEnvio, type ModoEnvio,
} from "@/lib/relatorio-envio/regras";

/**
 * ENVIO DO RELATÓRIO (R2): o modo da empresa (conferir antes, o padrão, ou automático ao concluir a OS) e o modelo da
 * mensagem, com os campos automáticos e a prévia ao lado. Sem Configurações › gerenciar: só leitura.
 */
export function EnvioRelatorioClient({ inicial, podeEditar }: { inicial: ConfigEnvio; podeEditar: boolean }) {
  const router = useRouter();
  const [modo, setModo] = useState<ModoEnvio>(inicial.modo);
  const [mensagem, setMensagem] = useState(inicial.mensagem ?? MENSAGEM_PADRAO);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [gaveta, setGaveta] = useState(false);
  const campo = useRef<HTMLTextAreaElement>(null);
  const cursor = useInserirNoCursor();

  const lido = configEnvioSchema.safeParse({ modo, mensagem });
  const gravar = useGravarConfig("/api/configuracoes/envio-relatorio", { modo, mensagem });
  const previa = montarMensagem(mensagem, DADOS_EXEMPLO);

  const inserir = (marca: string) => { setGaveta(false); cursor.inserir(marca, campo, (_, texto) => { setMensagem(texto); setErro(null); }); };

  async function salvar() {
    if (!lido.success) { setErro(lido.error.issues[0]?.message ?? "Configuração inválida. Confira os campos e tente de novo."); return; }
    setSalvando(true); setErro(null);
    try {
      const r = await gravar({ modo, mensagem });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(j.erro ?? "Não foi possível salvar. Tente de novo."); return; }
      setMensagem(j.mensagem ?? MENSAGEM_PADRAO);
      toast("Envio do relatório salvo.");
      router.refresh();
    } catch {
      setErro("Sem conexão. Tente de novo.");
    } finally { setSalvando(false); }
  }

  return (
    <div className="space-y-6" data-envio-relatorio-config>
      <fieldset disabled={!podeEditar} className="space-y-6 min-w-0">
        <section className="space-y-2">
          <h3 className="section-title">Quando enviar</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" role="radiogroup" aria-label="Quando enviar">
            {MODOS_ENVIO.map((m) => (
              <label key={m} data-modo={m}
                className={cn("flex gap-3 items-start border rounded-lg p-3 cursor-pointer transition-colors", modo === m ? "border-acento bg-acento-claro/40" : "border-surface-border hover:border-primary-200")}>
                <input type="radio" name="modo-envio" value={m} checked={modo === m} onChange={() => setModo(m)} className="mt-1 accent-current" />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-ink">{ROTULO_MODO[m]}{m === "CONFERIR" && <span className="ml-1.5 text-xs font-normal text-ink-muted">(padrão)</span>}</span>
                  <span className="block text-xs text-ink-muted mt-0.5">{DICA_MODO[m]}</span>
                </span>
              </label>
            ))}
          </div>
        </section>

        <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="space-y-2 min-w-0">
            <h3 className="section-title flex items-center gap-1.5">Mensagem <Dica texto={'A linha com campo vazio não sai. O assunto do e-mail fica em Modelos de e-mail.'} rotulo="Mensagem" lado="direita" /></h3>
            <Textarea ref={campo} value={mensagem} onChange={(e) => { setMensagem(e.target.value); setErro(null); }} rows={9} maxLength={MAX_MENSAGEM}
              {...eventosDoCursor(cursor.guardar)} aria-label="Mensagem do envio" data-mensagem-envio />
            <div className="text-right"><Contador tamanho={mensagem.length} limite={MAX_MENSAGEM} /></div>
          </div>
          <div className="space-y-2 min-w-0">
            <h3 className="section-title">Prévia</h3>
            <div className="rounded-lg border border-surface-border bg-surface-page p-3 text-sm text-ink whitespace-pre-wrap break-words" data-previa-mensagem>{previa}</div>
          </div>
        </section>
      </fieldset>
      <BotaoVariaveis onClick={() => setGaveta(true)} />
      <GavetaVariaveis aberta={gaveta} onFechar={() => setGaveta(false)} onInserir={podeEditar ? inserir : undefined}
        variaveis={CAMPOS_MENSAGEM.map((c) => ({ marca: `{{${c.campo}}}`, exemplo: DADOS_EXEMPLO[c.campo], origem: ORIGEM_CAMPO[c.campo] }))} />

      {erro && <p ref={aVista} role="alert" className="text-sm font-medium text-atrasado" data-erro-envio-config>{erro}</p>}
      {!erro && !lido.success && <p className="text-sm text-atrasado">{lido.error.issues[0]?.message ?? MSG_SEM_LINK}</p>}
      {podeEditar ? (
        <div className="flex flex-wrap justify-end gap-2">
          <VoltarAoPadrao aplicar={() => { setModo("CONFERIR"); setMensagem(MENSAGEM_PADRAO); setErro(null); }} />
          <Button type="button" onClick={salvar} loading={salvando} data-salvar-envio-relatorio>Salvar</Button>
        </div>
      ) : (
        <SomenteLeitura />
      )}
    </div>
  );
}
