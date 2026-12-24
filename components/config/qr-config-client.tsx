"use client";

import { useRouter } from "next/navigation";
import { aVista } from "@/components/ui/a-vista";
import { useGravarConfig } from "@/lib/ao-mesmo-tempo/gravar";
import { VoltarAoPadrao } from "@/components/config/voltar-ao-padrao";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { ToggleSwitch, ToggleGroup } from "@/components/ui/toggle-switch";
import { toast } from "@/components/ui/avisos";
import { SomenteLeitura, erroDaResposta, usePodeGerenciarConfig } from "@/components/config/permissao-config";
import { MSG_WHATSAPP_QR, QR_CONFIG_PADRAO, whatsappDoQrValido, type ContatoQr, type QrConfig } from "@/lib/qr-config-regra";

type BoolKey = { [K in keyof QrConfig]: QrConfig[K] extends boolean ? K : never }[keyof QrConfig];
const SEM_CONTATO: ContatoQr = { whatsapp: "", site: "" };

/**
 * Configurações › QR Code: o que a página pública do equipamento mostra. Só quem tem Configurações ›
 * gerenciar grava (o servidor recusa de qualquer jeito); sem ela, tudo fica travado e sem o botão Salvar.
 */
export function QrConfigClient({ inicial, contatoEmpresa = SEM_CONTATO }: { inicial: QrConfig; contatoEmpresa?: ContatoQr }) {
  const router = useRouter();
  const podeEditar = usePodeGerenciarConfig();
  const [cfg, setCfg] = useState<QrConfig>(inicial);
  const gravar = useGravarConfig("/api/configuracoes/qr-code", cfg);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [erroWhatsapp, setErroWhatsapp] = useState("");

  function toggle(key: BoolKey) {
    setCfg((c) => ({ ...c, [key]: !c[key] }));
  }
  function campo(key: keyof QrConfig, value: string) {
    setCfg((c) => ({ ...c, [key]: value }));
  }

  async function salvar() {
    setErro(""); setErroWhatsapp("");
    if (cfg.whatsappNumero.trim() && !whatsappDoQrValido(cfg.whatsappNumero)) { setErroWhatsapp(MSG_WHATSAPP_QR); return; }
    setSalvando(true);
    try {
      const res = await gravar(cfg);
      if (!res.ok) { setErro(await erroDaResposta(res, "Não foi possível salvar. Tente de novo.")); return; }
      toast("Configurações do QR Code salvas.");
      router.refresh();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  return (
    <div className="bg-white rounded-card border border-surface-border p-4 sm:p-6 space-y-8" data-qr-config>
      {erro && <div ref={aVista} role="alert" className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-4 py-3" data-erro-qr>{erro}</div>}
      <fieldset disabled={!podeEditar} className="space-y-8 min-w-0">

      <ToggleGroup title="Acesso público" dica="Informações exibidas na página aberta pelo QR Code.">
        <ToggleSwitch label="Página pública ativa" dica="Inativa, a página exibe só o nome da empresa e, com o botão ligado, o WhatsApp." checked={cfg.paginaPublicaAtiva} onChange={() => toggle("paginaPublicaAtiva")} />
        <ToggleSwitch label="Mostrar histórico de manutenções" dica="As manutenções já feitas no equipamento, com a data." checked={cfg.mostrarHistorico} onChange={() => toggle("mostrarHistorico")} />
        <ToggleSwitch label="Mostrar próxima manutenção agendada" dica="A data da próxima visita marcada para o equipamento." checked={cfg.mostrarProximaManutencao} onChange={() => toggle("mostrarProximaManutencao")} />
        <ToggleSwitch label="Mostrar dados do equipamento" dica="Modelo, marca e número de série." checked={cfg.mostrarDadosEquipamento} onChange={() => toggle("mostrarDadosEquipamento")} />
        <ToggleSwitch label="Mostrar localização do equipamento" dica="O local do cliente e o ambiente em que o equipamento está instalado." checked={cfg.mostrarLocalizacao} onChange={() => toggle("mostrarLocalizacao")} />
        <ToggleSwitch label="Mostrar a situação do PMOC" dica="Coberto pelo plano até quando, o responsável técnico e o registro, a última e a próxima manutenção do plano para o equipamento. Sem valores e sem o nome do plano. Sem plano em vigor, não aparece."
          checked={cfg.mostrarPmoc} onChange={() => toggle("mostrarPmoc")} />
      </ToggleGroup>

      <ToggleGroup title="Botões de contato" dica="Ações disponíveis para quem acessa o QR Code.">
        <ToggleSwitch label='Botão "Falar conosco" via WhatsApp' dica="Abre a conversa com o WhatsApp para contato, informado abaixo." checked={cfg.botaoWhatsapp} onChange={() => toggle("botaoWhatsapp")} />
        <ToggleSwitch label='Botão "Solicitar orçamento"' dica="O pedido entra no Frivo com o equipamento já identificado." checked={cfg.botaoOrcamento} onChange={() => toggle("botaoOrcamento")} />
        <ToggleSwitch label='Botão "Abrir chamado"' dica="O chamado entra no Frivo com o equipamento já identificado." checked={cfg.botaoChamado} onChange={() => toggle("botaoChamado")} />
      </ToggleGroup>

      {/* D5 (05/12): vazio = o celular e o site dos Dados da empresa (o valor da empresa aparece como padrão) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4" data-contato-qr>
        <FormField label="WhatsApp para contato" error={erroWhatsapp || undefined} hint={contatoEmpresa.whatsapp ? `Vazio: usa o celular da empresa, ${contatoEmpresa.whatsapp}.` : "Vazio e sem celular em Dados da empresa: sem o botão."}>
          <Input value={cfg.whatsappNumero} onChange={(e) => { setErroWhatsapp(""); campo("whatsappNumero", e.target.value); }} placeholder={contatoEmpresa.whatsapp || "(11) 99999-9999"} data-qr-whatsapp />
        </FormField>
        <FormField label="Link do site" hint={contatoEmpresa.site ? `Vazio: usa o site da empresa, ${contatoEmpresa.site}.` : "Vazio e sem site em Dados da empresa: sem o botão."}>
          <Input value={cfg.linkSite} onChange={(e) => campo("linkSite", e.target.value)} placeholder={contatoEmpresa.site || "https://..."} data-qr-site />
        </FormField>
      </div>
      <FormField label="Mensagem de boas-vindas personalizada" dica="Em branco, a página pública exibe a mensagem de boas-vindas do portal do cliente. A cor e o logo também são os do portal.">
        <Textarea value={cfg.mensagemBoasVindas} onChange={(e) => campo("mensagemBoasVindas", e.target.value)} rows={2} placeholder="Mensagem exibida no topo da página pública" />
      </FormField>

      <ToggleGroup title="Restrições" dica="Ações que exigem login no portal do cliente.">
        <ToggleSwitch label="Chamado somente para clientes logados no portal" dica="Ligado: quem lê o QR sem entrar no portal não abre chamado." checked={cfg.chamadoSomenteLogado} onChange={() => toggle("chamadoSomenteLogado")} />
        <ToggleSwitch label="Histórico completo somente para clientes logados" dica="Ligado: quem lê o QR sem entrar no portal não vê o histórico completo." checked={cfg.historicoSomenteLogado} onChange={() => toggle("historicoSomenteLogado")} />
        <ToggleSwitch label="Formulário de orçamento somente para clientes logados" dica="Ligado: quem lê o QR sem entrar no portal não pede orçamento." checked={cfg.orcamentoSomenteLogado} onChange={() => toggle("orcamentoSomenteLogado")} />
      </ToggleGroup>

      </fieldset>

      {podeEditar ? (
        <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-surface-linha">
          <VoltarAoPadrao aplicar={() => setCfg({ ...QR_CONFIG_PADRAO })} />
          <Button onClick={salvar} loading={salvando} data-salvar-qr>Salvar</Button>
        </div>
      ) : (
        <SomenteLeitura />
      )}
    </div>
  );
}
