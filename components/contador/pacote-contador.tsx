"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Download, FileArchive, Send } from "lucide-react";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { confirmar, toast } from "@/components/ui/avisos";
import { rotuloMes } from "@/lib/financeiro/relacao-contas";
import { ROTULO_SITUACAO_PACOTE, tamanhoLegivel, type EnvioPacoteTela, type SituacaoPacote } from "@/lib/contador/pacote";
import type { AvisoFechamento } from "@/lib/contador/fechamento";
import { formatarDataHora } from "@/lib/utils";
import { ConferenciaFechamento } from "@/components/contador/fechamento-mes";
import { PrimeiraVez } from "@/components/ui/sem-dado";

const TOM: Record<SituacaoPacote, TomStatus> = { ENVIANDO: "previsto", ENVIADO: "ok", PARCIAL: "atencao", FALHOU: "atrasado" };

interface Props {
  inicial: EnvioPacoteTela[];
  meses: { valor: string; rotulo: string }[];
  padrao: string;
  contadores: number;
  emailConfigurado: boolean;
}

/** "22/12/2026 às 10:15 por Marina · 12 notas · 1,2 MB, anexo" */
function detalhe(e: EnvioPacoteTela): string {
  const partes = [`${formatarDataHora(e.criadoEm)}${e.automatico ? " (automático)" : e.enviadoPor ? ` por ${e.enviadoPor}` : ""}`];
  if (e.situacao !== "FALHOU" || e.arquivos) {
    partes.push(`${e.notas} ${e.notas === 1 ? "nota" : "notas"}`);
    if (e.tamanho) partes.push(`${tamanhoLegivel(e.tamanho)}, ${e.comoLink ? `link até ${formatarDataHora(e.expiraEm)}` : "anexo"}`);
  }
  return partes.join(" · ");
}

/**
 * Acesso e contador, PR 5: Configurações › Contador › Pacote mensal. Escolher o mês e "Enviar agora" (um e-mail para
 * cada contador com acesso), "Baixar" o mesmo ZIP, e o histórico dos envios.
 */
export function PacoteContador({ inicial, meses, padrao, contadores, emailConfigurado }: Props) {
  const router = useRouter();
  const [envios, setEnvios] = useState(inicial);
  const [mes, setMes] = useState(padrao);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  /** O que falta no mês escolhido, para a confirmação repetir antes de enviar */
  const [falta, setFalta] = useState<{ mes: string; avisos: AvisoFechamento[] } | null>(null);

  async function enviar() {
    const conferido = falta?.mes === mes;
    const pontos = conferido ? falta.avisos : [];
    const quem = contadores === 1 ? "Vai para o contador com acesso, por e-mail." : `Vai para os ${contadores} contadores com acesso, um e-mail para cada.`;
    const ok = await confirmar({
      titulo: `Enviar o pacote de ${rotuloMes(mes)}?`,
      mensagem: [quem, ...(conferido ? [] : ["", "A conferência do mês não terminou: pode haver pendência."]), ...(pontos.length ? ["", "Pendente no mês:", ...pontos.map((a) => `• ${a.texto}`)] : [])].join("\n"),
      confirmarTexto: "Enviar agora",
    });
    if (!ok) return;
    setEnviando(true); setErro(null);
    try {
      const res = await fetch("/api/contador/pacote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mes }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setErro(d.erro ?? "Não foi possível enviar o pacote. Tente de novo."); return; }
      const e = d.envio as EnvioPacoteTela;
      setEnvios((lista) => [e, ...lista.filter((x) => x.id !== e.id)]);
      router.refresh();
      if (e.situacao === "ENVIADO") toast(`Pacote de ${rotuloMes(e.mes)} enviado.`);
      else setErro(e.erro ?? "O pacote não foi enviado.");
    } catch {
      setErro("Sem conexão. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  const aviso = !emailConfigurado
    ? "O e-mail da empresa não está configurado (Configurações › E-mail): o pacote não tem como sair."
    : contadores === 0 ? "Nenhum contador com acesso para receber o pacote. Convide o contador acima." : null;

  return (
    <section className="space-y-4" data-pacote-contador>
      <div>
        <h2 className="text-base font-semibold text-ink">Pacote mensal</h2>
        <p className="text-sm text-ink-muted">ZIP do mês: notas (XML e PDF), contas pagas e recebidas, extratos, comprovantes e DRE.</p>
      </div>

      <div className="flex items-end gap-3 flex-wrap">
        <FormField label="Mês" className="w-full sm:w-56">
          <Select id="mes-pacote" value={mes} onChange={(e) => setMes(e.target.value)} disabled={enviando} data-mes-pacote>
            {meses.map((m) => <option key={m.valor} value={m.valor}>{m.rotulo}</option>)}
          </Select>
        </FormField>
        <button type="button" className="btn-primary" onClick={enviar} disabled={enviando || !!aviso} data-enviar-pacote>
          <Send className="w-4 h-4" aria-hidden /> {enviando ? "Montando e enviando…" : "Enviar agora"}
        </button>
        <a className={`btn-outline${enviando ? " pointer-events-none opacity-50" : ""}`} href={`/api/contador/pacote/baixar?mes=${mes}`} download data-baixar-pacote>
          <Download className="w-4 h-4" aria-hidden /> Baixar ZIP
        </a>
      </div>
      <div className="rounded-card border border-surface-border px-4 sm:px-5 py-3 space-y-2" data-pacote-conferencia>
        <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">Antes de enviar</p>
        <ConferenciaFechamento mes={mes} onConferido={setFalta} />
      </div>
      {aviso && <p className="text-sm text-ink-muted" data-pacote-aviso>{aviso}</p>}
      {enviando && <p className="text-sm text-ink-muted" role="status">As notas vêm do PlugNotas: pode levar alguns minutos.</p>}
      {erro && <p className="text-sm text-atrasado-texto" role="alert" data-pacote-erro>{erro}</p>}

      <div className="rounded-card border border-surface-border" data-pacote-historico>
        <p className="px-4 sm:px-5 py-2 text-xs font-medium uppercase tracking-wide text-ink-muted border-b border-surface-linha">Envios</p>
        {!envios.length ? (
          <PrimeiraVez icone={FileArchive} frase="Nenhum pacote enviado." data-pacote-vazio />
        ) : envios.map((e) => (
          <div key={e.id} className="border-b border-surface-linha last:border-0 px-4 sm:px-5 py-3" data-pacote-envio={e.id}>
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-medium text-ink">{rotuloMes(e.mes)}</p>
              <StatusPill tom={TOM[e.situacao]} tamanho="sm" data-pacote-situacao={e.situacao}>{ROTULO_SITUACAO_PACOTE[e.situacao]}</StatusPill>
            </div>
            <p className="text-xs text-ink-muted" data-pacote-detalhe>{detalhe(e)}</p>
            <p className="text-xs text-ink-muted break-words" data-pacote-para>Para: {e.destinatarios.join(", ")}</p>
            {e.pendencias > 0 && (
              <p className="text-xs text-atencao-texto" data-pacote-pendencias>
                {e.pendencias === 1 ? "Um arquivo ficou" : `${e.pendencias} arquivos ficaram`} de fora (a lista está no LEIA-ME).
              </p>
            )}
            {e.erro && <p className="text-xs text-atrasado-texto break-words" data-pacote-envio-erro>{e.erro}</p>}
          </div>
        ))}
      </div>
    </section>
  );
}
