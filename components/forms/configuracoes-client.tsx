"use client";

import { CampoCep } from "@/components/ui/campo-cep";
import { enderecoDoCep } from "@/lib/cep";
import { useAvisoSairSemSalvar } from "@/components/ui/proteger-saida";
import { marcarFormularioSalvo } from "@/lib/ui/sair-sem-salvar";
import { useState, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useAutoGeocode } from "@/hooks/use-auto-geocode";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { FormField, FormSection, FormGrid } from "@/components/ui/form-field";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { validarFormato, type ErrosDeCampo } from "@/lib/forms/erros";
import { digitos } from "@/lib/documento";
import { PhoneInput } from "@/components/ui/phone-input";
import { EnderecoAutocomplete, type EnderecoSelecionado } from "@/components/ui/endereco-autocomplete";
import { MapaEndereco } from "@/components/ui/mapa-endereco";
import { ToggleSwitch, ToggleGroup } from "@/components/ui/toggle-switch";
import { QUAIS_CONFERIR, ROTULO_QUAIS_CONFERIR } from "@/lib/os/conferencia";
import type { Empresa, Configuracao } from "@prisma/client";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { formatarCnae } from "@/lib/nfse/servico";
import { Upload, Trash2, ImageIcon, Building2, SlidersHorizontal } from "lucide-react";
import { confirmar, toast } from "@/components/ui/avisos";
import { SomenteLeitura, erroDaResposta } from "@/components/config/permissao-config";
import { SelectCadastroRapido } from "@/components/ui/select-cadastro-rapido";
import { RESPONSAVEL_TECNICO, type OpcaoRt } from "@/components/cadastro-rapido/definicoes";

const SEM_RT = "Nenhum (o documento não mostra RT)";

const ESTADOS_BR = [
  "AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG",
  "PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO",
];

/** A19: o que a chave do andamento ao vivo faz (no ⓘ) */
const DICA_ANDAMENTO_AO_VIVO = "Ligado: a OS com atividade correndo mostra \"Em andamento\" com o ponto verde e o tempo desde o início (\"há 1h12\"), como no app, na lista de OS, na OS, no painel e no mapa. Pausada continua com o motivo. Desligado: o selo de sempre, sem o tempo.";

const DICA_CORRIGIR_DIGITACAO = "Ligado: ao sair do campo, nome, cidade e endereço digitados todo em maiúsculas ou todo em minúsculas viram escrita padrão (\"JOSÉ DA SILVA\" vira \"José da Silva\"). Siglas e termos técnicos ficam como estão (VRF, BTU, TR, CNPJ, R-410A), e texto que já mistura maiúsculas e minúsculas fica como foi digitado. E-mail, código, senha, observações e descrições nunca são mexidos, nem cadastros já gravados. Desligado: o texto fica como foi digitado.";

type BoolKey = {
  [K in keyof Configuracao]: Configuracao[K] extends boolean ? K : never;
}[keyof Configuracao];

type ConfigTela = Omit<Configuracao, "issAliquota"> & { issAliquota: number };

/* A25: a explicação do previsto vai para o ⓘ (o texto longo não fica solto na tela) */
const DICA_PREVISTO_ORCAMENTO = "Ligado: a OS gerada do orçamento já nasce com os equipamentos previstos (os equipamentos cobertos da proposta; sem eles, a soma das quantidades inteiras dos serviços). A OS e o relatório avisam quando o previsto é diferente dos vinculados, como em \"Previstos 16, vinculados 15\". Desligado: a OS nasce sem previsto e o escritório digita na OS, se quiser.";

interface Props {
  empresa: Empresa;
  config: ConfigTela;
  /** Qual bloco mostrar (cada um abre no seu cartão de Configurações); sem = os dois */
  parte?: "empresa" | "preferencias";
  /** Responsáveis técnicos (com CREA) para o RT padrão dos orçamentos */
  tecnicosRt?: { id: string; nome: string; crea: string | null; ativo: boolean }[];
}

export function ConfiguracoesClient({ empresa: initialEmpresa, config: initialConfig, parte, tecnicosRt = [] }: Props) {
  const router = useRouter();
  // Os responsáveis técnicos do seletor: os do servidor mais os cadastrados aqui mesmo
  const [rts, setRts] = useState<OpcaoRt[]>(tecnicosRt);
  // CNAE principal é dado fiscal: sem Financeiro › Fiscal fica só para leitura (o servidor confere)
  const permissoes = usePermissoes();
  const podeFiscal = permissoes.pode("financeiro", "fiscal");
  // Gravar (dados, logo, preferências) exige Configurações › gerenciar, como as rotas; sem ela, só leitura
  const podeEditar = permissoes.pode("configuracoes", "gerenciar");
  const [salvandoEmpresa, setSalvandoEmpresa] = useState(false);
  const [salvandoConfig, setSalvandoConfig] = useState(false);
  // ERRO NO CAMPO: cada parte (empresa, preferências) tem o seu formulário: o erro mora no campo, a faixa é o resumo
  const errosEmpresa = useErrosDoFormulario();
  const errosConfig = useErrosDoFormulario();
  const [logo, setLogo] = useState<string | null>(initialEmpresa.logo);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);
  // Sair sem salvar (lib/ui/sair-sem-salvar): o aviso de toda tela de edição
  const raizRef = useRef<HTMLDivElement>(null);
  useAvisoSairSemSalvar(raizRef);

  const [emp, setEmp] = useState({
    nome: initialEmpresa.nome,
    nomeFantasia: initialEmpresa.nomeFantasia ?? "",
    cnpj: initialEmpresa.cnpj,
    email: initialEmpresa.email,
    telefone: initialEmpresa.telefone ?? "",
    celular: initialEmpresa.celular ?? "",
    site: initialEmpresa.site ?? "",
    endereco: initialEmpresa.endereco ?? "",
    numero: initialEmpresa.numero ?? "",
    complemento: initialEmpresa.complemento ?? "",
    bairro: initialEmpresa.bairro ?? "",
    cidade: initialEmpresa.cidade ?? "",
    estado: initialEmpresa.estado ?? "",
    cep: initialEmpresa.cep ?? "",
    latitude: initialEmpresa.latitude,
    longitude: initialEmpresa.longitude,
    bancoNome: initialEmpresa.bancoNome ?? "",
    bancoAgencia: initialEmpresa.bancoAgencia ?? "",
    bancoConta: initialEmpresa.bancoConta ?? "",
    bancoTipoConta: initialEmpresa.bancoTipoConta ?? "",
    bancoTitular: initialEmpresa.bancoTitular ?? "",
    pixChave: initialEmpresa.pixChave ?? "",
    inscricaoEstadual: initialEmpresa.inscricaoEstadual ?? "",
    inscricaoMunicipal: initialEmpresa.inscricaoMunicipal ?? "",
    cnaePrincipal: formatarCnae(initialEmpresa.cnaePrincipal),
    responsavelTecnicoId: initialEmpresa.responsavelTecnicoId ?? "",
  });

  const [cfg, setCfg] = useState<ConfigTela>(initialConfig);
  // RT inativo só aparece se já é o escolhido (dá para manter, não para escolher de novo)
  const opcoesRt = rts.filter((t) => t.ativo || t.id === emp.responsavelTecnicoId).map((t) => ({ value: t.id, label: RESPONSAVEL_TECNICO.rotulo(t) }));
  const rtAtual = rts.find((t) => t.id === emp.responsavelTecnicoId);
  // Texto livre (aceita vírgula); vai como número no salvar
  const [issTexto, setIssTexto] = useState(String(initialConfig.issAliquota ?? 0).replace(".", ","));

  function updateEmp(field: string, value: any) {
    setEmp((f) => ({ ...f, [field]: value }));
  }

  function toggleCfg(key: BoolKey) {
    setCfg((c) => ({ ...c, [key]: !c[key] }));
  }

  const handleAutoGeocode = useCallback((coords: { lat: number; lng: number }) => {
    setEmp((f) => ({ ...f, latitude: coords.lat, longitude: coords.lng }));
  }, []);

  useAutoGeocode(
    { logradouro: emp.endereco, numero: emp.numero, cidade: emp.cidade, estado: emp.estado },
    handleAutoGeocode,
  );

  function handleEnderecoSelect(e: EnderecoSelecionado) {
    setEmp((f) => ({
      ...f, endereco: e.logradouro, numero: e.numero, bairro: e.bairro,
      cidade: e.cidade, estado: e.estado, cep: e.cep,
      latitude: e.latitude, longitude: e.longitude,
    }));
  }

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    const fd = new FormData();
    fd.append("logo", file);
    try {
      const res = await fetch("/api/empresa/logo", { method: "PUT", body: fd });
      if (!res.ok) { toast(await erroDaResposta(res, "Não foi possível enviar a logo."), "erro"); return; }
      const d = await res.json(); setLogo(d.logo);
      toast("Logo atualizada.");
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally {
      setUploadingLogo(false);
      if (logoInputRef.current) logoInputRef.current.value = "";
    }
  }

  async function removerLogo() {
    if (!(await confirmar({ titulo: "Excluir a logo?", mensagem: "Os documentos passam a sair sem a logomarca até outra ser enviada.", perigo: true, confirmarTexto: "Excluir" }))) return;
    try {
      const res = await fetch("/api/empresa/logo", { method: "DELETE" });
      // Recusado: a logo continua na tela e a pessoa fica sabendo por quê
      if (!res.ok) { toast(await erroDaResposta(res, "Não foi possível excluir a logo."), "erro"); return; }
      setLogo(null);
      toast("Logo excluída.");
    } catch { toast("Sem conexão. Tente de novo.", "erro"); }
  }

  /** O que a tela já sabe antes de mandar: razão social, e-mail e o formato do que foi trocado */
  function errosDaEmpresa(): ErrosDeCampo {
    const e: ErrosDeCampo = {};
    if (emp.nome.trim().length < 2) e.nome = "Informe a razão social (mín. 2 letras).";
    if (!(emp.email ?? "").trim()) e.email = "Informe o e-mail da empresa.";
    else { const m = validarFormato("email", emp.email); if (m) e.email = m; }
    // CNPJ: só o trocado (o antigo, mesmo inválido, continua salvando os outros campos — a regra do servidor)
    if (digitos(emp.cnpj ?? "") !== digitos(initialEmpresa.cnpj ?? "")) { const m = validarFormato("cnpj", emp.cnpj); if (m) e.cnpj = m; }
    for (const [k, f] of [["telefone", "telefone"], ["celular", "telefone"], ["cep", "cep"]] as const) {
      const m = validarFormato(f, emp[k]); if (m) e[k] = m;
    }
    return e;
  }

  async function salvarEmpresa() {
    if (!errosEmpresa.validar(errosDaEmpresa())) return;
    setSalvandoEmpresa(true);
    try {
      const res = await fetch("/api/empresa", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(emp),
      });
      // O erro do servidor cai no campo certo (CNPJ inválido ou de outra empresa, RT, CNAE…)
      if (!res.ok) { errosEmpresa.erroDaApi(await res.json().catch(() => ({})), "Não foi possível salvar."); return; }
      toast("Dados da empresa salvos.");
      marcarFormularioSalvo();
      router.refresh();
    } catch { errosEmpresa.definirGeral("Sem conexão. Tente de novo."); errosEmpresa.focar(); } finally { setSalvandoEmpresa(false); }
  }

  async function salvarConfig() {
    const iss = validarFormato("valor", issTexto);
    if (!errosConfig.validar(iss ? { issAliquota: iss } : {})) return;
    setSalvandoConfig(true);
    try {
      const res = await fetch("/api/configuracoes", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...cfg, issAliquota: issTexto.trim() === "" ? 0 : issTexto }),
      });
      if (!res.ok) { errosConfig.erroDaApi(await res.json().catch(() => ({})), "Não foi possível salvar."); return; }
      toast("Preferências salvas.");
      marcarFormularioSalvo();
      router.refresh();
    } catch { errosConfig.definirGeral("Sem conexão. Tente de novo."); errosConfig.focar(); } finally { setSalvandoConfig(false); }
  }

  return (
    <div ref={raizRef} className="space-y-8">
      {/* ========== DADOS DA EMPRESA ========== */}
      {parte !== "preferencias" && <ErrosDoFormulario valor={errosEmpresa}><div ref={errosEmpresa.ref} className="bg-white rounded-card border border-surface-border p-6 space-y-6" data-form-empresa>
        <div className="flex items-center gap-2">
          <Building2 className="w-5 h-5 text-frivo-600" />
          <h2 className="text-lg font-semibold text-ink">Dados da empresa</h2>
        </div>

        <ResumoDeErros />
        {!podeEditar && <SomenteLeitura />}
        <fieldset disabled={!podeEditar} className="space-y-6 min-w-0">

        {/* Logo */}
        <FormSection title="Logomarca">
          {/* A logo grava sozinha no envio: não arma o "Sair sem salvar?" */}
          <input ref={logoInputRef} type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" data-sem-aviso />
          {logo ? (
            <div className="flex items-center gap-4">
              <img src={logo} alt="Logo" className="w-20 h-20 object-contain rounded-lg border border-surface-border bg-white p-1" />
              {podeEditar && <div className="flex flex-col gap-1.5" data-acoes-logo>
                <Button type="button" variant="secondary" onClick={() => logoInputRef.current?.click()} loading={uploadingLogo} className="text-xs py-1 px-2.5 h-auto">
                  <Upload className="w-3 h-3" /> Trocar
                </Button>
                <Button type="button" variant="ghost" onClick={removerLogo} className="text-xs text-atrasado py-1 px-2.5 h-auto">
                  <Trash2 className="w-3 h-3" /> Excluir
                </Button>
              </div>}
            </div>
          ) : (
            <button type="button" onClick={() => logoInputRef.current?.click()}
              className="flex flex-col items-center justify-center w-24 h-24 border-2 border-dashed border-surface-border rounded-lg hover:border-frivo-400 transition-colors cursor-pointer">
              <ImageIcon className="w-6 h-6 text-ink-subtle" />
              <span className="text-xs text-ink-muted mt-1">Enviar logo</span>
            </button>
          )}
        </FormSection>

        <FormSection title="Informações">
          <FormGrid>
            <FormField label="Razão social" name="nome" required>
              <Input caixa="nome" value={emp.nome} onChange={(e) => updateEmp("nome", e.target.value)} />
            </FormField>
            <FormField label="Nome fantasia" name="nomeFantasia">
              <Input caixa="nome" value={emp.nomeFantasia} onChange={(e) => updateEmp("nomeFantasia", e.target.value)} />
            </FormField>
          </FormGrid>
          <FormGrid>
            <FormField label="CNPJ" name="cnpj" formato="cnpj">
              <Input value={emp.cnpj} onChange={(e) => updateEmp("cnpj", e.target.value)} />
            </FormField>
            <FormField label="E-mail" name="email" formato="email" required>
              <Input value={emp.email} onChange={(e) => updateEmp("email", e.target.value)} type="email" />
            </FormField>
          </FormGrid>
          <div data-campos-timbre>
            <FormGrid>
              <FormField label="Inscrição estadual" name="inscricaoEstadual" dica="Impressa no cabeçalho do orçamento. Em branco, não é exibida. Informe “Isento” quando for o caso.">
                <Input value={emp.inscricaoEstadual} onChange={(e) => updateEmp("inscricaoEstadual", e.target.value)} maxLength={30} placeholder="Ex.: 123.456.789.110" />
              </FormField>
              <FormField label="Inscrição municipal" name="inscricaoMunicipal" dica="Impressa no cabeçalho do orçamento. Em branco, não é exibida.">
                <Input value={emp.inscricaoMunicipal} onChange={(e) => updateEmp("inscricaoMunicipal", e.target.value)} maxLength={30} />
              </FormField>
            </FormGrid>
          </div>
          <FormGrid>
            <FormField
              label="CNAE principal" name="cnaePrincipal"
              dica="Usado na NFS-e dos serviços que não têm CNAE próprio. Formato: 0000-0/00."
              hint={podeFiscal ? undefined : "Somente leitura: requer a permissão Financeiro › Fiscal."}
            >
              <Input
                value={emp.cnaePrincipal} onChange={(e) => updateEmp("cnaePrincipal", e.target.value)}
                disabled={!podeFiscal} maxLength={12} inputMode="numeric" placeholder="Ex.: 4322-3/02" data-campo="cnae-principal"
              />
            </FormField>
          </FormGrid>
          <FormGrid cols={3}>
            <FormField label="Telefone" name="telefone" formato="telefone">
              <PhoneInput value={emp.telefone} onChange={(e: any) => updateEmp("telefone", e.target.value)} placeholder="(00) 0000-0000" />
            </FormField>
            <FormField label="Celular" name="celular" formato="telefone">
              <Input value={emp.celular} onChange={(e) => updateEmp("celular", e.target.value)} />
            </FormField>
            <FormField label="Site" name="site">
              <Input value={emp.site} onChange={(e) => updateEmp("site", e.target.value)} placeholder="https://…" />
            </FormField>
          </FormGrid>
        </FormSection>

        <FormSection title="Endereço" dica="Usado no cálculo da distância até os clientes e na busca do município da NFS-e.">
          <CampoCep nome="cep" valor={emp.cep} onValor={(v) => updateEmp("cep", v)}
            onEndereco={(d) => setEmp((e) => ({ ...e, ...enderecoDoCep(e, d, { logradouro: "endereco", bairro: "bairro", cidade: "cidade", estado: "estado" }) }))} />
          <FormField label="Logradouro" name="endereco" valor={emp.endereco}>
            <EnderecoAutocomplete value={emp.endereco} onChange={(v) => updateEmp("endereco", v)} onSelect={handleEnderecoSelect} placeholder="Digite para buscar o endereço" />
          </FormField>
          <FormGrid cols={3}>
            <FormField label="Número"><Input value={emp.numero} onChange={(e) => updateEmp("numero", e.target.value)} /></FormField>
            <FormField label="Complemento" className="sm:col-span-2"><Input caixa="endereco" value={emp.complemento} onChange={(e) => updateEmp("complemento", e.target.value)} /></FormField>
          </FormGrid>
          <FormGrid cols={3}>
            <FormField label="Bairro"><Input caixa="endereco" value={emp.bairro} onChange={(e) => updateEmp("bairro", e.target.value)} /></FormField>
            <FormField label="Cidade"><Input caixa="cidade" value={emp.cidade} onChange={(e) => updateEmp("cidade", e.target.value)} /></FormField>
            <FormField label="Estado" name="estado">
              <Select value={emp.estado} onChange={(e) => updateEmp("estado", e.target.value)} placeholder="UF">
                {ESTADOS_BR.map((uf) => (<option key={uf} value={uf}>{uf}</option>))}
              </Select>
            </FormField>
          </FormGrid>

          {emp.endereco && emp.cidade && emp.estado && (
            <MapaEndereco logradouro={emp.endereco} numero={emp.numero} cidade={emp.cidade} estado={emp.estado} cep={emp.cep} />
          )}
          {emp.latitude && emp.longitude && (
            <p className="text-xs text-ink-muted">Coordenadas: {emp.latitude.toFixed(6)}, {emp.longitude.toFixed(6)}</p>
          )}
        </FormSection>

        <FormSection title="Dados bancários" dica="Exibidos no orçamento enviado ao cliente (link e impressão). Campos em branco não são exibidos.">
          <FormGrid cols={3}>
            <FormField label="Banco"><Input value={emp.bancoNome} onChange={(e) => updateEmp("bancoNome", e.target.value)} placeholder="Ex.: Banco Inter (077)" maxLength={80} /></FormField>
            <FormField label="Agência"><Input value={emp.bancoAgencia} onChange={(e) => updateEmp("bancoAgencia", e.target.value)} placeholder="0001" maxLength={20} /></FormField>
            <FormField label="Conta"><Input value={emp.bancoConta} onChange={(e) => updateEmp("bancoConta", e.target.value)} placeholder="12345-6" maxLength={30} /></FormField>
          </FormGrid>
          <FormGrid cols={3}>
            <FormField label="Tipo de conta">
              <Select value={emp.bancoTipoConta} onChange={(e) => updateEmp("bancoTipoConta", e.target.value)} placeholder="—">
                {["Corrente", "Poupança", "Pagamento"].map((t) => (<option key={t} value={t}>{t}</option>))}
              </Select>
            </FormField>
            <FormField label="Titular" dica="Em branco, é exibida a razão social." className="sm:col-span-2"><Input caixa="nome" value={emp.bancoTitular} onChange={(e) => updateEmp("bancoTitular", e.target.value)} maxLength={120} /></FormField>
          </FormGrid>
          <FormField label="Chave PIX"><Input value={emp.pixChave} onChange={(e) => updateEmp("pixChave", e.target.value)} placeholder="CNPJ, e-mail, telefone ou chave aleatória" maxLength={120} className="max-w-md" /></FormField>
        </FormSection>

        <FormSection title="Responsável técnico" dica="Preenchido em cada novo orçamento; nome e CREA são impressos no documento, com a menção “ART emitida após aprovação”. Pode ser alterado em cada orçamento.">
          <FormField label="Responsável técnico padrão" className="max-w-md" name="responsavelTecnicoId" valor={emp.responsavelTecnicoId}>
            <div data-rt-padrao={emp.responsavelTecnicoId}>
              <SelectCadastroRapido
                value={emp.responsavelTecnicoId} onChange={(v) => updateEmp("responsavelTecnicoId", v)} disabled={!podeEditar}
                textoDesabilitado={rtAtual ? RESPONSAVEL_TECNICO.rotulo(rtAtual) : SEM_RT}
                // Sem RT nenhum, o seletor mostra o estado vazio com "Cadastrar agora"; com algum, "Nenhum" é uma escolha
                opcoes={opcoesRt.length ? [{ value: "", label: SEM_RT }, ...opcoesRt] : []}
                entidade={RESPONSAVEL_TECNICO.entidade} campos={RESPONSAVEL_TECNICO.campos} campoBusca="nome" placeholder={SEM_RT}
                permissao={RESPONSAVEL_TECNICO.permissao} linkCadastroCompleto={RESPONSAVEL_TECNICO.link}
                criar={async (v) => {
                  const t = await RESPONSAVEL_TECNICO.criar(v);
                  setRts((l) => [...l, t].sort((a, b) => a.nome.localeCompare(b.nome)));
                  toast("Responsável técnico cadastrado.");
                  return { value: t.id, label: RESPONSAVEL_TECNICO.rotulo(t) };
                }}
                edicao={emp.responsavelTecnicoId ? RESPONSAVEL_TECNICO.edicao((t) => setRts((l) => l.map((x) => (x.id === t.id ? { ...x, nome: t.nome, crea: t.crea } : x)))) : undefined}
              />
            </div>
          </FormField>
        </FormSection>

        </fieldset>

        {podeEditar && (
          <div className="flex justify-end pt-2 border-t border-surface-linha">
            <Button onClick={salvarEmpresa} loading={salvandoEmpresa} data-salvar-empresa>Salvar dados da empresa</Button>
          </div>
        )}
      </div></ErrosDoFormulario>}

      {/* ========== CONFIGURAÇÕES AVANÇADAS ========== */}
      {parte !== "empresa" && <ErrosDoFormulario valor={errosConfig}><div id="preferencias" ref={errosConfig.ref} className="bg-white rounded-card border border-surface-border p-6 space-y-8 scroll-mt-20">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="w-5 h-5 text-frivo-600" />
          <h2 className="text-lg font-semibold text-ink">Preferências</h2>
        </div>

        <ResumoDeErros />
        {!podeEditar && <SomenteLeitura />}
        <fieldset disabled={!podeEditar} className="space-y-8 min-w-0">

        <ToggleGroup title="Campos obrigatórios no cadastro de clientes">
          <ToggleSwitch label="E-mail obrigatório" checked={cfg.clienteEmailObrigatorio} onChange={() => toggleCfg("clienteEmailObrigatorio")} />
          <ToggleSwitch label="WhatsApp obrigatório" checked={cfg.clienteWhatsappObrigatorio} onChange={() => toggleCfg("clienteWhatsappObrigatorio")} />
          <ToggleSwitch label="Telefone obrigatório" checked={cfg.clienteTelefoneObrigatorio} onChange={() => toggleCfg("clienteTelefoneObrigatorio")} />
          <ToggleSwitch label="CEP obrigatório" checked={cfg.clienteCepObrigatorio} onChange={() => toggleCfg("clienteCepObrigatorio")} />
          <ToggleSwitch label="Responsável técnico obrigatório" checked={cfg.clienteRtObrigatorio} onChange={() => toggleCfg("clienteRtObrigatorio")} />
          <ToggleSwitch label="Número ART obrigatório" checked={cfg.clienteArtObrigatorio} onChange={() => toggleCfg("clienteArtObrigatorio")} />
        </ToggleGroup>

        <ToggleGroup title="Regras de cadastro">
          <ToggleSwitch label="Exigir pelo menos um endereço no cadastro de cliente" dica="O cadastro não é salvo sem ao menos um endereço." checked={cfg.clienteExigirUnidade} onChange={() => toggleCfg("clienteExigirUnidade")} />
          <ToggleSwitch label="Exigir CPF/CNPJ no cadastro de cliente" checked={cfg.clienteExigirDocumento} onChange={() => toggleCfg("clienteExigirDocumento")} />
          <ToggleSwitch label="Corrigir maiúsculas e minúsculas ao digitar" dica={DICA_CORRIGIR_DIGITACAO} checked={cfg.corrigirDigitacao} onChange={() => toggleCfg("corrigirDigitacao")} />
        </ToggleGroup>

        <ToggleGroup title="Ordens de serviço">
          {/* A19: o mesmo estado do app nas telas do escritório */}
          <div data-cfg-andamento-ao-vivo>
            <ToggleSwitch label="Mostrar o andamento ao vivo" dica={DICA_ANDAMENTO_AO_VIVO} checked={cfg.osAndamentoAoVivo} onChange={() => toggleCfg("osAndamentoAoVivo")} />
          </div>
          <ToggleSwitch label="Pedir avaliação do cliente" dica="No aceite da OS, o cliente dá de 1 a 5 estrelas e um comentário, se quiser. Nunca trava a confirmação."
            checked={cfg.aceitePedirAvaliacao} onChange={() => toggleCfg("aceitePedirAvaliacao")} />
          <ToggleSwitch label="Exigir prestação de contas de material para finalizar a OS" dica="Ligado: a OS só conclui depois que o consumo de todo material separado foi informado (aba Materiais &amp; Compras). Desligado: a OS mostra o que falta, mas não trava." checked={cfg.osExigirPrestacaoMaterial} onChange={() => toggleCfg("osExigirPrestacaoMaterial")} />
          <div data-cfg-previsto-orcamento>
            <ToggleSwitch label="Preencher os equipamentos previstos pelo orçamento" dica={DICA_PREVISTO_ORCAMENTO}
              checked={cfg.osPrevistoDoOrcamento} onChange={() => toggleCfg("osPrevistoDoOrcamento")} />
          </div>
        </ToggleGroup>

        {/* A17: a conferência do material do campo e o estoque do veículo */}
        <ToggleGroup title="Materiais do campo e estoque do veículo">
          <div data-cfg-conferir-materiais>
            <ToggleSwitch label="Conferir materiais das OS concluídas" dica="Ligado: a OS concluída passa pela conferência de quem tem a permissão Conferir materiais antes de ser faturada (a etapa Conferida na trilha da OS e a fila Operacional › Conferir materiais, com os destaques, para aprovar ou corrigir). Desligado: a OS concluída vai direto para faturar e a fila some do menu."
              checked={cfg.conferirMateriais} onChange={() => toggleCfg("conferirMateriais")} />
          </div>
          {/* Ficha da OS, parte 5 (lib/os/conferencia): quais OS passam pela conferência e se o Faturar espera */}
          {cfg.conferirMateriais && (
            <FormField label="Quais OS passam pela conferência" name="conferenciaQuais" className="max-w-md"
              dica="Todas: toda OS concluída com algo a cobrar (itens, material do campo ou adicional a cobrar) entra na fila, a partir de quando esta opção foi escolhida, mais as com destaque. Só com destaque: só as com material fora do previsto, sem material num tipo que usa ou estoque negativo.">
              <Select value={cfg.conferenciaQuais ?? "TODAS"} data-campo="conferenciaQuais"
                onChange={(e) => setCfg((c) => ({ ...c, conferenciaQuais: e.target.value }))}>
                {QUAIS_CONFERIR.map((q) => <option key={q} value={q}>{ROTULO_QUAIS_CONFERIR[q]}</option>)}
              </Select>
            </FormField>
          )}
          {cfg.conferirMateriais && (
            <div data-cfg-faturar-espera-conferencia>
              <ToggleSwitch label="Faturar espera a conferência" dica="Ligado: Faturar e Gerar medição só ficam liberados depois que a OS é conferida (o servidor recusa antes). Desligado: dá para faturar e conferir depois."
                checked={cfg.faturarEsperaConferencia ?? true} onChange={() => toggleCfg("faturarEsperaConferencia")} />
            </div>
          )}
          {cfg.conferirMateriais && (
            <FormField label="Destacar quando o lançado passar do previsto em (%)" name="materiaisToleranciaPct" className="max-w-xs"
              dica="O previsto vem do material do serviço (por OS ou por equipamento). Ex.: 50 = destaca o lançado 50% acima ou abaixo do previsto.">
              <Input inputMode="numeric" value={String(cfg.materiaisToleranciaPct ?? "")} className="max-w-[140px]" data-campo="materiaisToleranciaPct"
                onChange={(e) => { const s = e.target.value.replace(/\D/g, ""); setCfg((c) => ({ ...c, materiaisToleranciaPct: (s === "" ? "" : Number(s)) as unknown as number })); }} />
            </FormField>
          )}
          <div data-cfg-estoque-veiculo>
            <ToggleSwitch label="Controlar estoque do veículo" dica="Ligue depois da primeira contagem de cada veículo (Estoque › Contagens). Ligado: o app mostra o saldo do veículo e avisa quando vai faltar, o “Carregado” do O que levar passa do estoque da empresa para o veículo e a contagem do veículo compara com o saldo dele. Desligado: o app não mostra saldo nem aviso de estoque."
              checked={cfg.controlarEstoqueVeiculo} onChange={() => toggleCfg("controlarEstoqueVeiculo")} />
          </div>
        </ToggleGroup>

        <FormSection title="Orçamentos">
          <FormField
            label="Alíquota de ISS sobre serviços (%)" name="issAliquota" formato="valor"
            hint="Vale para os orçamentos criados a partir de agora."
            dica="Somada ao total dos serviços, após o desconto. No orçamento, aparece em linha própria; no documento do cliente, embutida nos preços. Use 0 para não aplicar."
          >
            <Input
              id="cfg-iss"
              inputMode="decimal"
              value={issTexto}
              onChange={(e) => { setIssTexto(e.target.value.replace(/[^\d.,]/g, "")); }}
              className="max-w-[140px]"
              placeholder="0"
            />
          </FormField>
        </FormSection>

        </fieldset>

        {podeEditar && (
          <div className="flex justify-end pt-2 border-t border-surface-linha">
            <Button onClick={salvarConfig} loading={salvandoConfig} data-salvar-preferencias>Salvar preferências</Button>
          </div>
        )}
      </div></ErrosDoFormulario>}
    </div>
  );
}
