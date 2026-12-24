"use client";

import { gravarConferindoMudanca } from "@/lib/ao-mesmo-tempo/gravar";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { toast } from "@/components/ui/avisos";
import { DIAS_AVISO_MAX, DIAS_AVISO_MIN } from "@/lib/pmoc-avisos";
import { ErroAoCarregar } from "@/components/ui/sem-dado";

/**
 * Configurações do PMOC desta empresa: com quantos dias de antecedência avisar do vencimento e o
 * texto técnico que os planos novos recebem. Quem edita PMOC altera; o servidor confere de novo.
 */
export function PmocConfigBotao() {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setAberto(true)} data-config-pmoc
        className="inline-flex items-center gap-2 border border-surface-border bg-white text-ink hover:bg-surface-alt px-3 py-2.5 rounded-lg text-sm font-medium">
        <Settings className="w-4 h-4" /> Configurações
      </button>
      <PmocConfigModal aberto={aberto} onFechar={() => setAberto(false)} />
    </>
  );
}

/** O mesmo formulário, aberto de fora (o Mais ações da lista de PMOC): carrega ao abrir */
export function PmocConfigModal({ aberto, onFechar }: { aberto: boolean; onFechar: () => void }) {
  const router = useRouter();
  const [dias, setDias] = useState("");
  // PMOC PR C (C3): a antecedência do aviso do laudo da qualidade do ar
  const [diasLaudo, setDiasLaudo] = useState("");
  const [texto, setTexto] = useState("");
  const [textoDoSistema, setTextoDoSistema] = useState("");
  const [lido, setLido] = useState<Record<string, unknown> | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [falhou, setFalhou] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  useEffect(() => { if (aberto) void carregar(); }, [aberto]);
  async function carregar() {
    setErro(""); setFalhou(null); setCarregando(true);
    try {
      const res = await fetch("/api/pmocs/configuracao");
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setFalhou(d.erro ?? ""); return; }
      setDias(String(d.diasAviso)); setDiasLaudo(String(d.diasAvisoLaudo ?? 30)); setTextoDoSistema(d.textoDoSistema ?? ""); setTexto(d.textoPadrao ?? d.textoDoSistema ?? "");
      setLido({ diasAviso: d.diasAviso, diasAvisoLaudo: d.diasAvisoLaudo ?? 30, textoPadrao: d.textoPadrao ?? d.textoDoSistema ?? "" });
    } catch { setFalhou("Sem conexão"); } finally { setCarregando(false); }
  }
  async function salvar() {
    setErro(""); setSalvando(true);
    try {
      const res = await gravarConferindoMudanca("/api/pmocs/configuracao", { diasAviso: dias === "" ? NaN : Number(dias), diasAvisoLaudo: diasLaudo === "" ? NaN : Number(diasLaudo), textoPadrao: texto, antes: lido });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setErro(d.erro ?? "Não foi possível salvar. Tente de novo."); return; }
      toast("Configurações do PMOC salvas.");
      onFechar();
      router.refresh();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  return (
      <Modal aberto={aberto} onFechar={onFechar} titulo="Configurações do PMOC" tamanho="lg">
        {falhou !== null ? <ErroAoCarregar oque="as configurações" motivo={falhou} onTentar={() => void carregar()} /> : <fieldset disabled={carregando} className="space-y-4" data-form-config-pmoc>
          <FormField label="Avisar quantos dias antes da expiração" required hint={`De ${DIAS_AVISO_MIN} a ${DIAS_AVISO_MAX} dias`}
            dica="A partir desse prazo o plano aparece no sino e no dashboard como perto de expirar.">
            <Input aria-label="Dias de antecedência do aviso" type="number" inputMode="numeric" min={DIAS_AVISO_MIN} max={DIAS_AVISO_MAX} step={1}
              value={dias} onChange={(e) => setDias(e.target.value)} className="max-w-[10rem]" />
          </FormField>
          <FormField label="Avisar quantos dias antes do vencimento do laudo da qualidade do ar" required hint={`De ${DIAS_AVISO_MIN} a ${DIAS_AVISO_MAX} dias`}
            dica="O laudo atual de cada local com plano em vigor aparece no sino e nas Pendências a partir desse prazo, e como vencido depois da validade.">
            <Input aria-label="Dias de antecedência do aviso do laudo" type="number" inputMode="numeric" min={DIAS_AVISO_MIN} max={DIAS_AVISO_MAX} step={1}
              value={diasLaudo} onChange={(e) => setDiasLaudo(e.target.value)} className="max-w-[10rem]" data-dias-aviso-laudo />
          </FormField>
          <FormField label="Texto técnico dos planos novos" hint="Ao mudar, o plano já criado sem descrição própria também passa a sair com este texto."
            dica="É o texto de apresentação e base normativa que sai no documento. Entra na descrição de cada PMOC criado; o plano pode ajustar o dele.">
            <Textarea aria-label="Texto técnico padrão" value={texto} onChange={(e) => setTexto(e.target.value)} rows={12} className="text-[13px] leading-relaxed" />
          </FormField>
          {texto !== textoDoSistema && (
            <button type="button" onClick={() => setTexto(textoDoSistema)} className="text-xs text-primary-600 hover:underline" data-restaurar-texto>Restaurar o texto do sistema</button>
          )}
          {erro && <p role="alert" className="text-sm text-atrasado-texto bg-atrasado-claro border border-atrasado/20 rounded-lg px-3 py-2" data-erro-config>{erro}</p>}
          <div className="flex justify-end gap-2 pt-2 border-t border-surface-border">
            <Button type="button" variant="secondary" onClick={onFechar}>Cancelar</Button>
            <Button type="button" loading={salvando} onClick={salvar} data-salvar-config>Salvar</Button>
          </div>
        </fieldset>}
      </Modal>
  );
}
