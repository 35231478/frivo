"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "@/components/ui/avisos";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { CANAIS, HORAS, MODELO_WHATSAPP, ROTULO_CANAL, type Canal } from "@/lib/ia/resumo-manha";
import { formatarTelefone } from "@/lib/whatsapp/telefone";

interface Config { ativo: boolean; canal: Canal; hora: number; telefone: string | null; ultimo: { dia: string; situacao: string; erro: string | null } | null }
interface Dados {
  pronto: boolean;
  disponivel: boolean;
  config?: Config;
  previa?: string[] | null;
  canais?: { email: boolean; whatsapp: "ok" | "sem_conta" | "sem_modelo" };
}

const ROTULO_SITUACAO: Record<string, string> = { ENVIADO: "enviado", SIMULADO: "simulado", FALHOU: "não saiu", ENVIANDO: "enviando" };

/** O aviso do canal escolhido que a empresa ainda não tem (o problema e onde resolver) */
export function avisoDoCanal(canal: Canal, canais: NonNullable<Dados["canais"]>): string | null {
  if (canal === "email") return canais.email ? null : "O e-mail da empresa não está configurado. Ajuste em Configurações › E-mail.";
  if (canais.whatsapp === "sem_conta") return "O WhatsApp da empresa não está conectado. Ajuste em Configurações › WhatsApp.";
  if (canais.whatsapp === "sem_modelo") return `Falta cadastrar o modelo ${MODELO_WHATSAPP.nome}, aprovado na Meta, em Configurações › WhatsApp.`;
  return null;
}

/**
 * Meu perfil › Preferências › Resumo da manhã (Frivo IA, Fase 9): desligado por padrão. A pessoa escolhe o canal
 * (e-mail ou WhatsApp) e a hora; a prévia mostra o resumo de hoje com as mesmas regras da rotina.
 */
export function ResumoManha({ telefonePerfil }: { telefonePerfil?: string | null }) {
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState(false);
  const [form, setForm] = useState<{ ativo: boolean; canal: Canal; hora: number; telefone: string }>({ ativo: false, canal: "email", hora: 7, telefone: "" });
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    let vivo = true;
    fetch("/api/perfil/resumo-manha").then((r) => (r.ok ? r.json() : Promise.reject())).then((d: Dados) => {
      if (!vivo) return;
      setDados(d);
      if (d.config) setForm({ ativo: d.config.ativo, canal: d.config.canal, hora: d.config.hora, telefone: d.config.telefone ? formatarTelefone(d.config.telefone) : telefonePerfil ?? "" });
    }).catch(() => { if (vivo) setErro(true); });
    return () => { vivo = false; };
  }, [telefonePerfil]);

  async function salvar() {
    setSalvando(true);
    const r = await fetch("/api/perfil/resumo-manha", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) }).catch(() => null);
    const d = await r?.json().catch(() => null);
    setSalvando(false);
    if (!r?.ok) { toast(d?.erro ?? "Não foi possível salvar o resumo da manhã. Tente de novo.", "erro"); return; }
    setDados((x) => (x ? { ...x, config: d.config } : x));
    toast(form.ativo ? `Resumo da manhã ligado: sai às ${form.hora}h, por ${form.canal === "email" ? "e-mail" : "WhatsApp"}.` : "Resumo da manhã desligado.");
  }

  if (erro) return <p className="text-sm text-atrasado-texto" data-resumo-erro>Não foi possível carregar o resumo da manhã. Tente de novo.</p>;
  if (!dados) return <p className="text-sm text-ink-muted inline-flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando…</p>;
  if (!dados.pronto) return <p className="text-sm text-ink-muted" data-resumo-indisponivel>O resumo da manhã ainda não está disponível nesta empresa.</p>;
  if (!dados.disponivel) return <p className="text-sm text-ink-muted" data-resumo-indisponivel>O resumo da manhã é para gestores, com a Frivo IA ligada.</p>;

  const aviso = form.ativo && dados.canais ? avisoDoCanal(form.canal, dados.canais) : null;
  const ultimo = dados.config?.ultimo;
  return (
    <div className="space-y-4" data-resumo-manha>
      <ToggleSwitch
        checked={form.ativo}
        onChange={(v) => setForm((f) => ({ ...f, ativo: v }))}
        label="Receber o resumo da manhã"
        dica="Ontem, hoje, dinheiro, risco e 3 ações, em até 8 linhas. Só números do Frivo, sem IA gerando texto. Sem acesso ao financeiro, o dinheiro não entra."
      />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <label className="text-sm text-ink space-y-1">
          <span className="block font-medium">Canal</span>
          <Select value={form.canal} onChange={(e) => setForm((f) => ({ ...f, canal: e.target.value as Canal }))} data-resumo-canal disabled={!form.ativo}>
            {CANAIS.map((c) => <option key={c} value={c}>{ROTULO_CANAL[c]}</option>)}
          </Select>
        </label>
        <label className="text-sm text-ink space-y-1">
          <span className="flex items-center gap-1 font-medium">Hora <Dica rotulo="Hora" texto="Hora de Brasília. Sai uma vez por dia, a partir da hora escolhida, até o meio-dia." /></span>
          <Select value={String(form.hora)} onChange={(e) => setForm((f) => ({ ...f, hora: Number(e.target.value) }))} data-resumo-hora disabled={!form.ativo}>
            {HORAS.map((h) => <option key={h} value={h}>{`${h}h`}</option>)}
          </Select>
        </label>
        {form.canal === "whatsapp" && (
          <label className="text-sm text-ink space-y-1">
            <span className="block font-medium">Celular</span>
            <Input inputMode="tel" placeholder="(11) 99999-0000" value={form.telefone} onChange={(e) => setForm((f) => ({ ...f, telefone: e.target.value }))} data-resumo-telefone disabled={!form.ativo} />
          </label>
        )}
      </div>
      {aviso && <p className="text-sm text-atencao-texto" data-resumo-aviso>{aviso}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => void salvar()} loading={salvando} data-resumo-salvar>Salvar</Button>
        {ultimo && (
          <span className="text-xs text-ink-muted" data-resumo-ultimo>
            Último: {ultimo.dia.split("-").reverse().join("/")}, {ROTULO_SITUACAO[ultimo.situacao] ?? ultimo.situacao}{ultimo.erro ? ` (${ultimo.erro})` : ""}
          </span>
        )}
      </div>
      {dados.previa && (
        <div className="rounded-lg border border-surface-border bg-surface-page p-3" data-resumo-previa>
          <p className="text-xs font-semibold text-ink-muted mb-1.5">Prévia de hoje</p>
          {dados.previa.map((l, i) => (
            <p key={i} className={i === 0 ? "text-sm font-semibold text-ink" : "text-sm text-ink"} data-resumo-linha>{l}</p>
          ))}
        </div>
      )}
    </div>
  );
}
