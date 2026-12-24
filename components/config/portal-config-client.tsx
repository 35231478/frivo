"use client";

import { aVista } from "@/components/ui/a-vista";
import { useGravarConfig } from "@/lib/ao-mesmo-tempo/gravar";
import { VoltarAoPadrao } from "@/components/config/voltar-ao-padrao";
import { PADRAO_PORTAL } from "@/lib/config/padroes";
import { useEffect, useState } from "react";
import { acento } from "@/lib/ui/tokens";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { toast } from "@/components/ui/avisos";
import { SomenteLeitura, erroDaResposta, usePodeGerenciarConfig } from "@/components/config/permissao-config";
import { Check, Upload, X } from "lucide-react";
import { TOLERANCIA_MAXIMA_DIAS } from "@/lib/portal/conformidade";
import { VIDEOS_LIMITE_MAXIMO, VIDEOS_POR_CHAMADO_PADRAO, VIDEOS_POR_DIA_PADRAO } from "@/lib/portal/limite-video";
import { erroDoArquivoDeLogo } from "@/lib/portal/logo";
import { ErroAoCarregar } from "@/components/ui/sem-dado";

/**
 * Configurações › Portal do cliente. Só quem tem Configurações › gerenciar grava (o servidor recusa de qualquer
 * jeito); sem ela, tudo fica travado e sem o botão Salvar. Salvar só depois de ler os valores atuais: com a leitura
 * falhando, a tela mostraria os padrões e salvar regravaria por cima do que a empresa escolheu.
 */
export function PortalConfigClient() {
  const podeEditar = usePodeGerenciarConfig();
  const [cor, setCor] = useState<string>(acento.DEFAULT);
  const [boasVindas, setBoasVindas] = useState("");
  const [logo, setLogo] = useState<string | null>(null);
  const [aceiteObrigatorio, setAceiteObrigatorio] = useState(false);
  // Rodada 3 (PR 3): dias depois do fim do mês de competência em que a preventiva do PMOC ainda conta como em dia
  const [tolerancia, setTolerancia] = useState("0");
  const [videosChamado, setVideosChamado] = useState(String(VIDEOS_POR_CHAMADO_PADRAO));
  const [videosDia, setVideosDia] = useState(String(VIDEOS_POR_DIA_PADRAO));
  const [salvando, setSalvando] = useState(false);
  const [carregado, setCarregado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    fetch("/api/configuracoes").then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).then((c) => {
      if (c?.portalCorPrimaria) setCor(c.portalCorPrimaria);
      if (c?.portalBoasVindas) setBoasVindas(c.portalBoasVindas);
      if (c?.portalLogo) setLogo(c.portalLogo);
      setAceiteObrigatorio(!!c?.portalAceiteObrigatorio);
      setTolerancia(String(c?.preventivaToleranciaDias ?? 0));
      setVideosChamado(String(c?.portalVideosPorChamado ?? VIDEOS_POR_CHAMADO_PADRAO));
      setVideosDia(String(c?.portalVideosPorDia ?? VIDEOS_POR_DIA_PADRAO));
      setCarregado(true);
    }).catch(() => setErro("Não foi possível carregar a configuração do portal. Tente de novo."));
  }, [tentativa]);

  const corpo = {
    portalCorPrimaria: cor, portalBoasVindas: boasVindas || null, portalLogo: logo, portalAceiteObrigatorio: aceiteObrigatorio,
    preventivaToleranciaDias: tolerancia.trim() === "" ? 0 : Number(tolerancia),
    portalVideosPorChamado: Number(videosChamado), portalVideosPorDia: Number(videosDia),
  };
  const gravar = useGravarConfig("/api/configuracoes", corpo, { pronto: carregado });

  async function carregarLogo(file: File | undefined) {
    if (!file) return;
    const erroArquivo = erroDoArquivoDeLogo(file);
    if (erroArquivo) { setErro(erroArquivo); return; }
    setErro(null);
    const dataUrl = await new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.readAsDataURL(file); });
    setLogo(dataUrl);
  }

  async function salvar() {
    if (!carregado) return;
    setSalvando(true); setErro(null);
    try {
      const res = await gravar(corpo);
      if (!res.ok) { setErro(await erroDaResposta(res, "Não foi possível salvar. Tente de novo.")); return; }
      toast("Portal do cliente salvo.");
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  return (
    <div className="space-y-4" data-portal-config>
      {erro && (carregado
        ? <div ref={aVista} role="alert" className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-4 py-3" data-erro-portal>{erro}</div>
        : <ErroAoCarregar oque="a configuração do portal" onTentar={() => { setErro(null); setTentativa((n) => n + 1); }} data-erro-portal />)}
      <fieldset disabled={!podeEditar || !carregado} className="space-y-4 min-w-0">
      <FormGrid cols={2}>
        <FormField label="Cor primária do portal" dica="Usada também nos e-mails enviados pela empresa e na página do QR Code.">
          <div className="flex items-center gap-2">
            <input type="color" value={cor} onChange={(e) => setCor(e.target.value)} className="w-10 h-10 rounded border border-surface-border cursor-pointer" />
            <Input value={cor} onChange={(e) => setCor(e.target.value)} className="flex-1 font-mono text-xs" />
          </div>
        </FormField>
        <FormField label="Logo do portal" dica="Exibido também nos e-mails enviados pela empresa e na página do QR Code. Em branco, é usado o logo da empresa.">
          <div className="flex items-center gap-2">
            {logo && (
              <div className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={logo} alt="Logo" className="h-10 w-auto max-w-[120px] object-contain rounded border border-surface-border" />
                <button type="button" onClick={() => setLogo(null)} aria-label="Remover logo" className="absolute -top-1.5 -right-1.5 bg-atrasado text-white rounded-full p-0.5"><X className="w-3 h-3" /></button>
              </div>
            )}
            <label className="inline-flex items-center gap-1.5 text-sm font-medium text-primary-600 hover:text-primary-700 cursor-pointer">
              <Upload className="w-4 h-4" /> {logo ? "Trocar" : "Enviar logo"}
              <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={(e) => carregarLogo(e.target.files?.[0])} />
            </label>
          </div>
        </FormField>
      </FormGrid>
      <FormField label="Mensagem de boas-vindas" dica="Exibida no painel inicial do portal. Aparece também na página pública do QR Code quando a mensagem do QR Code está em branco.">
        <Textarea value={boasVindas} onChange={(e) => setBoasVindas(e.target.value)} rows={3} placeholder="Ex.: Acompanhe aqui as ordens de serviço, os documentos e o financeiro." />
      </FormField>
      <div className="border-t border-surface-border pt-2" data-config-aceite>
        <ToggleSwitch
          label="Pedir a confirmação dos serviços antes de um novo chamado" checked={aceiteObrigatorio} onChange={setAceiteObrigatorio}
          dica="Ligado, o cliente confirma os serviços pendentes antes de abrir um chamado; desligado, o portal só mostra as pendências. Mesmo ligado, o chamado de emergência abre sem confirmar: equipamento parado não espera."
        />
      </div>
      <div className="border-t border-surface-border pt-3" data-config-tolerancia-preventiva>
        <FormField
          label="Tolerância da preventiva do PMOC (dias)"
          dica={`Dias depois do fim do mês de competência em que a preventiva ainda conta como em dia, no portal e no relatório mensal do contrato. 0: só dentro do mês. Até ${TOLERANCIA_MAXIMA_DIAS}. O relatório de mês encerrado mantém a tolerância que valia no fim dele.`}
        >
          <Input type="number" inputMode="numeric" min={0} max={TOLERANCIA_MAXIMA_DIAS} step={1} value={tolerancia} onChange={(e) => setTolerancia(e.target.value)} className="w-28 tabular-nums" />
        </FormField>
      </div>
      <div className="border-t border-surface-border pt-3" data-config-limite-videos>
        <FormGrid cols={2}>
          <FormField label="Vídeos por chamado" dica="Quantos vídeos o cliente envia em cada chamado, pelo portal.">
            <Input type="number" inputMode="numeric" min={1} max={VIDEOS_LIMITE_MAXIMO} step={1} value={videosChamado} onChange={(e) => setVideosChamado(e.target.value)} className="w-28 tabular-nums" data-videos-chamado />
          </FormField>
          <FormField label="Vídeos por dia" dica="Quantos vídeos cada cliente envia por dia, somando os chamados. O envio interrompido também conta.">
            <Input type="number" inputMode="numeric" min={1} max={VIDEOS_LIMITE_MAXIMO} step={1} value={videosDia} onChange={(e) => setVideosDia(e.target.value)} className="w-28 tabular-nums" data-videos-dia />
          </FormField>
        </FormGrid>
      </div>
      </fieldset>
      {podeEditar ? (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <VoltarAoPadrao disabled={!carregado} aplicar={() => {
            setCor(acento.DEFAULT); setBoasVindas(""); setLogo(null); setErro(null);
            setAceiteObrigatorio(PADRAO_PORTAL.portalAceiteObrigatorio); setTolerancia(String(PADRAO_PORTAL.preventivaToleranciaDias));
            setVideosChamado(String(PADRAO_PORTAL.portalVideosPorChamado)); setVideosDia(String(PADRAO_PORTAL.portalVideosPorDia));
          }} />
          <Button onClick={salvar} loading={salvando} disabled={!carregado} data-salvar-portal><Check className="w-4 h-4" /> Salvar</Button>
        </div>
      ) : (
        <SomenteLeitura />
      )}
    </div>
  );
}
