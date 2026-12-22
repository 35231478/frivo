/**
 * PASSO A PASSO DA CIDADE (22/12) — o que a prefeitura da empresa pede para emitir a NFS-e, lido do emissor (PlugNotas,
 * GET /nfse/cidades/{ibge}: padrão nacional, login, senha, token, certificado, integração por arquivo, interrupção), e
 * conferido com o que a empresa já informou em Dados fiscais. Puro: a tela e os testes usam o mesmo cálculo.
 */

/** O que interessa da resposta do emissor (o resto é ignorado) */
export interface CidadeEmissor {
  id?: number | string;
  nome?: string;
  uf?: string;
  padrao?: string;
  padraoNacional?: { producao?: boolean; homologacao?: boolean; certificado?: boolean } | null;
  certificado?: boolean;
  login?: boolean;
  senha?: boolean;
  token?: boolean;
  webservice?: boolean;
  upload?: boolean;
  cancelamento?: boolean;
  processamentoInterrompido?: boolean;
  motivoInterrupcao?: string;
  detalhes?: string;
}

/** O que a empresa já tem (nunca os valores: só se existem) */
export interface SituacaoDaEmpresa {
  inscricaoMunicipal: boolean;
  certificado: boolean;
  /** Certificado vencido conta como falta */
  certificadoVencido?: boolean;
  prefeituraLogin: boolean;
  prefeituraSenha: boolean;
  ambiente: "HOMOLOGACAO" | "PRODUCAO";
}

export type EstadoPasso = "feito" | "falta" | "aviso" | "info";
export interface PassoCidade { id: string; estado: EstadoPasso; titulo: string; texto: string }

export interface PassoAPassoCidade {
  /** NACIONAL = emissor nacional (Sistema Nacional NFS-e); MUNICIPAL = sistema da prefeitura; null = cidade não atendida */
  via: "NACIONAL" | "MUNICIPAL" | null;
  rotuloVia: string;
  passos: PassoCidade[];
  /** Tudo o que a cidade pede está informado (os avisos não contam) */
  completo: boolean;
}

const limparTexto = (t: string | undefined | null) => (t ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 600);

/** O ambiente escolhido está disponível no emissor nacional desta cidade? */
const nacionalNoAmbiente = (c: CidadeEmissor, ambiente: SituacaoDaEmpresa["ambiente"]) =>
  ambiente === "PRODUCAO" ? c.padraoNacional?.producao === true : c.padraoNacional?.homologacao === true || c.padraoNacional?.producao === true;

/**
 * Monta o passo a passo. `cidade` nulo = o emissor não atende o município (404): não há como emitir por ele.
 */
export function passoAPassoDaCidade(cidade: CidadeEmissor | null, e: SituacaoDaEmpresa, nomeDaCidade?: string | null): PassoAPassoCidade {
  const nome = cidade?.nome ? `${cidade.nome}${cidade.uf ? `/${cidade.uf}` : ""}` : nomeDaCidade || "a cidade";
  if (!cidade) {
    return {
      via: null, rotuloVia: "Cidade não atendida", completo: false,
      passos: [{ id: "atendida", estado: "falta", titulo: "Cidade atendida pelo emissor", texto: `O emissor de NFS-e ainda não atende ${nome}. Confira o código IBGE; se estiver certo, fale com o suporte do Frivo.` }],
    };
  }
  const passos: PassoCidade[] = [];
  const nacional = nacionalNoAmbiente(cidade, e.ambiente);
  passos.push({ id: "atendida", estado: "feito", titulo: "Cidade atendida pelo emissor", texto: nacional
    ? `${nome} emite pelo Padrão Nacional (Sistema Nacional NFS-e).`
    : `${nome} emite pelo sistema da prefeitura${cidade.padrao ? ` (padrão ${cidade.padrao})` : ""}.` });

  passos.push(e.inscricaoMunicipal
    ? { id: "im", estado: "feito", titulo: "Inscrição municipal", texto: "Informada em Tributação." }
    : { id: "im", estado: "falta", titulo: "Inscrição municipal", texto: "Informe a inscrição municipal da empresa em Tributação (está no alvará ou no portal da prefeitura)." });

  // Certificado: o nacional pede por padrão; no municipal, quando a cidade autentica por certificado
  const pedeCertificado = nacional ? cidade.padraoNacional?.certificado !== false : cidade.certificado === true;
  const temCertificado = e.certificado && !e.certificadoVencido;
  if (pedeCertificado || e.certificado) {
    passos.push(temCertificado
      ? { id: "certificado", estado: "feito", titulo: "Certificado digital A1", texto: "Enviado ao emissor e dentro da validade." }
      : { id: "certificado", estado: pedeCertificado ? "falta" : "aviso", titulo: "Certificado digital A1",
          texto: e.certificadoVencido ? "O certificado venceu: envie o novo em Certificado digital A1." : "Envie o arquivo .pfx ou .p12 e a senha em Certificado digital A1." });
  }

  if (nacional) {
    passos.push({ id: "prefeitura", estado: "info", titulo: "Login da prefeitura", texto: "Não é preciso: no Padrão Nacional a autenticação é pelo certificado." });
  } else {
    if (cidade.login) {
      passos.push(e.prefeituraLogin
        ? { id: "login", estado: "feito", titulo: "Login do portal da prefeitura", texto: "Armazenado em Autenticação na prefeitura." }
        : { id: "login", estado: "falta", titulo: "Login do portal da prefeitura", texto: "A prefeitura pede o login do portal de NFS-e: informe em Autenticação na prefeitura." });
    }
    if (cidade.senha || cidade.token) {
      const oQue = cidade.token ? "o token gerado no portal da prefeitura (vai no campo Senha)" : "a senha do portal de NFS-e";
      passos.push(e.prefeituraSenha
        ? { id: "senha", estado: "feito", titulo: cidade.token ? "Token da prefeitura" : "Senha do portal da prefeitura", texto: "Armazenada em Autenticação na prefeitura." }
        : { id: "senha", estado: "falta", titulo: cidade.token ? "Token da prefeitura" : "Senha do portal da prefeitura", texto: `A prefeitura pede ${oQue}: informe em Autenticação na prefeitura.` });
    }
    if (!cidade.login && !cidade.senha && !cidade.token) {
      passos.push({ id: "prefeitura", estado: "info", titulo: "Login da prefeitura", texto: "Esta cidade não pede login nem senha do portal." });
    }
    if (cidade.upload === true || cidade.webservice === false) {
      passos.push({ id: "upload", estado: "aviso", titulo: "Integração por arquivo", texto: "A prefeitura não tem envio automático: a nota sai por troca de arquivos e pode levar mais tempo para ser autorizada." });
    }
    if (cidade.processamentoInterrompido) {
      passos.push({ id: "interrompida", estado: "aviso", titulo: "Emissão interrompida pela prefeitura", texto: `No momento a prefeitura não está recebendo notas${cidade.motivoInterrupcao ? `: ${limparTexto(cidade.motivoInterrupcao)}` : ""}. As notas voltam a sair quando ela normalizar.` });
    }
    if (cidade.cancelamento === false) {
      passos.push({ id: "cancelamento", estado: "info", titulo: "Cancelamento", texto: "Esta prefeitura não permite cancelar pelo emissor: o cancelamento é feito no portal dela." });
    }
  }
  if (e.ambiente === "PRODUCAO" && !nacional && cidade.padraoNacional?.homologacao && !cidade.padraoNacional?.producao) {
    passos.push({ id: "nacional-em-teste", estado: "info", titulo: "Padrão Nacional em testes", texto: "A cidade já testa o Padrão Nacional, mas produção ainda é pelo sistema da prefeitura." });
  }
  const detalhes = limparTexto(cidade.detalhes);
  if (detalhes) passos.push({ id: "detalhes", estado: "info", titulo: "Observação da prefeitura", texto: detalhes });

  return {
    via: nacional ? "NACIONAL" : "MUNICIPAL",
    rotuloVia: nacional ? "Padrão Nacional" : `Sistema da prefeitura${cidade.padrao ? ` (${cidade.padrao})` : ""}`,
    passos,
    completo: !passos.some((p) => p.estado === "falta"),
  };
}

/* ───────── Status por tipo de nota ───────── */

export type EstadoTipoNota = "PRONTA" | "INCOMPLETA" | "NAO_CONFIGURADA" | "ERRO" | "EM_BREVE";
export const ROTULO_ESTADO_TIPO: Record<EstadoTipoNota, string> = {
  PRONTA: "Configurada",
  INCOMPLETA: "Configuração incompleta",
  NAO_CONFIGURADA: "Não configurada",
  ERRO: "Erro no emissor",
  EM_BREVE: "Regras prontas · emissão em breve",
};

export interface StatusTipoNota { tipo: "NFSE" | "NFE"; titulo: string; estado: EstadoTipoNota; faltas: string[]; texto: string; href: string }

/** NFS-e: do status do emitente e das pendências (lib/nfse/regras.ts) */
export function statusNfse(p: { status: "NAO_CONFIGURADO" | "PENDENTE" | "ATIVO" | "ERRO"; pendencias: string[]; ambiente: "HOMOLOGACAO" | "PRODUCAO"; ultimoErro?: string | null; href: string }): StatusTipoNota {
  const estado: EstadoTipoNota = { ATIVO: "PRONTA", ERRO: "ERRO", PENDENTE: "INCOMPLETA", NAO_CONFIGURADO: "NAO_CONFIGURADA" }[p.status] as EstadoTipoNota;
  const texto = estado === "PRONTA" ? `Emite notas de serviço em ${p.ambiente === "PRODUCAO" ? "Produção" : "Homologação (testes)"}.`
    : estado === "ERRO" ? (p.ultimoErro || "O emissor recusou o cadastro. Confira os dados e salve de novo.")
    : p.pendencias.length ? `Falta: ${p.pendencias.length} ${p.pendencias.length === 1 ? "item" : "itens"}.` : "Salve os dados fiscais para cadastrar a empresa no emissor.";
  return { tipo: "NFSE", titulo: "NFS-e (nota de serviço)", estado, faltas: estado === "PRONTA" ? [] : p.pendencias, texto, href: p.href };
}

/**
 * NF-e de produto: a emissão ainda não está no Frivo; o status diz se as regras (naturezas e regras fiscais), a
 * inscrição estadual e o NCM dos produtos já estão prontos para quando ela chegar.
 */
export function statusNfe(p: { inscricaoEstadual: boolean; naturezas: number; regras: number; produtosSemNcm: number; certificado: boolean; href: string }): StatusTipoNota {
  const faltas: string[] = [];
  if (!p.inscricaoEstadual) faltas.push("Inscrição estadual em Dados da empresa");
  if (!p.naturezas) faltas.push("Natureza de operação (ex.: Venda)");
  if (!p.regras) faltas.push("Regra fiscal (CFOP, CSOSN/CST, PIS e COFINS)");
  if (p.produtosSemNcm) faltas.push(`NCM em ${p.produtosSemNcm} ${p.produtosSemNcm === 1 ? "produto" : "produtos"}`);
  if (!p.certificado) faltas.push("Certificado digital A1 (o mesmo da NFS-e)");
  const nada = !p.naturezas && !p.regras;
  const estado: EstadoTipoNota = faltas.length ? (nada ? "NAO_CONFIGURADA" : "INCOMPLETA") : "EM_BREVE";
  const texto = estado === "EM_BREVE" ? "Configuração completa. A emissão da NF-e de produto pelo Frivo ainda não está disponível."
    : `Falta: ${faltas.length} ${faltas.length === 1 ? "item" : "itens"}. A emissão da NF-e de produto ainda não está disponível.`;
  return { tipo: "NFE", titulo: "NF-e (nota de produto)", estado, faltas, texto, href: p.href };
}
