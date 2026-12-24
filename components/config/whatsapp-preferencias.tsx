"use client";

import { useGravarConfig } from "@/lib/ao-mesmo-tempo/gravar";
import { VoltarAoPadrao } from "@/components/config/voltar-ao-padrao";
import { useEffect, useState } from "react";
import { BellRing, MoonStar } from "lucide-react";
import { toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Contador } from "@/components/config/variaveis-mensagem";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { Dica } from "@/components/ui/dica";
import { ALARME_MAX, ALARME_MIN, PREFERENCIAS_PADRAO, TEXTO_AUTOMATICO_MAX, type PreferenciasAtendimento } from "@/lib/whatsapp/preferencias";
import { ErroAoCarregar } from "@/components/ui/sem-dado";

const minutosDe = (v: string) => (v.trim() === "" ? null : Number(v));

/**
 * Configurações › WhatsApp — os ALARMES e a RESPOSTA AUTOMÁTICA (PR 5). Os dois usam o horário comercial da empresa
 * (Configurações › Horário comercial): o alarme só conta dentro dele; a resposta automática só sai fora dele.
 * Sem número conectado, não aparece (a rota responde 404).
 */
export function WhatsappPreferencias() {
  const [carregado, setCarregado] = useState<"sim" | "nao" | "sem-conta" | "falhou">("nao");
  const [horario, setHorario] = useState("");
  const [sugerido, setSugerido] = useState("");
  const [semResposta, setSemResposta] = useState("");
  const [semOs, setSemOs] = useState("");
  const [ativa, setAtiva] = useState(false);
  const [texto, setTexto] = useState("");
  const [erros, setErros] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const montar = () => ({ alarmes: { semRespostaMin: minutosDe(semResposta), semOsMin: minutosDe(semOs) }, respostaAutomatica: { ativa, texto } });
  const gravar = useGravarConfig("/api/configuracoes/whatsapp/preferencias", montar(), { pronto: carregado === "sim" });

  function aplicar(d: { preferencias: PreferenciasAtendimento; textoSugerido: string; horario: string }) {
    setHorario(d.horario); setSugerido(d.textoSugerido);
    setSemResposta(d.preferencias.alarmes.semRespostaMin?.toString() ?? "");
    setSemOs(d.preferencias.alarmes.semOsMin?.toString() ?? "");
    setAtiva(d.preferencias.respostaAutomatica.ativa);
    setTexto(d.preferencias.respostaAutomatica.texto ?? "");
  }

  useEffect(() => {
    fetch("/api/configuracoes/whatsapp/preferencias").then(async (r) => {
      if (r.status === 404) { setCarregado("sem-conta"); return; }
      if (!r.ok) throw new Error();
      aplicar(await r.json()); setCarregado("sim");
    }).catch(() => setCarregado("falhou"));
  }, [tentativa]);

  async function salvar() {
    setSalvando(true); setErros({});
    try {
      const corpo = montar();
      const res = await gravar(corpo);
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setErros({ [d.campo ?? "geral"]: d.erro ?? "Não foi possível salvar. Tente de novo." }); return; }
      aplicar(d); toast("Alarmes e resposta automática salvos.");
    } catch { setErros({ geral: "Sem conexão. Tente de novo." }); } finally { setSalvando(false); }
  }

  if (carregado === "falhou") return <ErroAoCarregar compacto oque="as preferências do WhatsApp" onTentar={() => setTentativa((n) => n + 1)} />;
  if (carregado !== "sim") return null;

  return (
    <div className="space-y-6" data-whatsapp-preferencias>
      <section className="space-y-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-ink"><BellRing className="w-4 h-4 text-primary-600" aria-hidden /> Alarmes
          <Dica rotulo="Alarmes" texto={`Os alarmes contam só no horário comercial (${horario}). A conversa em alarme vai para as Pendências, o sino e o celular de quem atende; vazio desliga.`} />
        </h3>
        <FormGrid>
          <FormField label="Sem resposta depois de (minutos)" error={erros["alarmes.semRespostaMin"]}
            dica="Conta da última mensagem do cliente. A resposta automática não conta como resposta: o alarme fica até uma pessoa responder.">
            <Input type="number" inputMode="numeric" min={ALARME_MIN} max={ALARME_MAX} value={semResposta} onChange={(e) => setSemResposta(e.target.value)} data-campo="semResposta" placeholder="Desligado" />
          </FormField>
          <FormField label="Sem OS depois de (minutos)" error={erros["alarmes.semOsMin"]}
            dica="Conta da abertura do atendimento. Some quando a conversa ganha uma OS ou um orçamento, ou quando é encerrada.">
            <Input type="number" inputMode="numeric" min={ALARME_MIN} max={ALARME_MAX} value={semOs} onChange={(e) => setSemOs(e.target.value)} data-campo="semOs" placeholder="Desligado" />
          </FormField>
        </FormGrid>
      </section>

      <section className="space-y-2 border-t border-surface-border pt-5">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-ink"><MoonStar className="w-4 h-4 text-primary-600" aria-hidden /> Fora do expediente</h3>
        <ToggleSwitch checked={ativa} onChange={setAtiva} label="Responder automaticamente fora do expediente"
          description="Uma vez por conversa em cada período fora do horário comercial."
          dica={"Não sai se alguém da equipe já respondeu a conversa no mesmo período. Fica na conversa como \"Resposta automática\"."} />
        {ativa && (
          <div>
          <FormField label="Texto da resposta" error={erros["respostaAutomatica.texto"]} hint="Vazio = o texto sugerido.">
            <Textarea rows={3} maxLength={TEXTO_AUTOMATICO_MAX} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={sugerido} data-campo="textoAutomatico" />
          </FormField>
          <div className="mt-1 text-right"><Contador tamanho={texto.length} limite={TEXTO_AUTOMATICO_MAX} /></div>
          </div>
        )}
      </section>

      {erros.geral && <p className="text-sm text-atrasado" role="alert">{erros.geral}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <VoltarAoPadrao aplicar={() => {
          setSemResposta(String(PREFERENCIAS_PADRAO.alarmes.semRespostaMin ?? "")); setSemOs(String(PREFERENCIAS_PADRAO.alarmes.semOsMin ?? ""));
          setAtiva(PREFERENCIAS_PADRAO.respostaAutomatica.ativa); setTexto(""); setErros({});
        }} />
        <Button onClick={salvar} disabled={salvando} data-salvar-preferencias>{salvando ? "Salvando…" : "Salvar alarmes e resposta"}</Button>
      </div>
    </div>
  );
}
