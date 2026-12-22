/**
 * PASSO A PASSO DA CIDADE e STATUS POR TIPO DE NOTA (22/12) — as regras puras (lib/nfse/cidade.ts):
 *  - Padrão Nacional: certificado sim, login da prefeitura não;
 *  - sistema da prefeitura: login, senha ou token conforme a cidade, conferidos com o que está guardado;
 *  - integração por arquivo, emissão interrompida e cancelamento fora do emissor viram avisos (não travam);
 *  - cidade não atendida (404 no emissor) = falta, com o caminho;
 *  - NFS-e pelo status do emitente; NF-e pelas regras, inscrição estadual, NCM e certificado (emissão ainda não existe).
 */
import { describe, expect, it } from "vitest";
import { passoAPassoDaCidade, statusNfe, statusNfse, type SituacaoDaEmpresa } from "@/lib/nfse/cidade";

const TUDO: SituacaoDaEmpresa = { inscricaoMunicipal: true, certificado: true, prefeituraLogin: true, prefeituraSenha: true, ambiente: "HOMOLOGACAO" };
const NADA: SituacaoDaEmpresa = { inscricaoMunicipal: false, certificado: false, prefeituraLogin: false, prefeituraSenha: false, ambiente: "HOMOLOGACAO" };
const estados = (r: ReturnType<typeof passoAPassoDaCidade>) => Object.fromEntries(r.passos.map((p) => [p.id, p.estado]));

describe("passo a passo da cidade", () => {
  it("Padrão Nacional: certificado e inscrição; login da prefeitura não é preciso", () => {
    const cidade = { nome: "Goiânia", uf: "GO", padrao: "ISSNET", padraoNacional: { producao: true, homologacao: true, certificado: true }, login: true, senha: true };
    const r = passoAPassoDaCidade(cidade, NADA);
    expect(r.via).toBe("NACIONAL");
    expect(r.rotuloVia).toBe("Padrão Nacional");
    expect(estados(r)).toEqual({ atendida: "feito", im: "falta", certificado: "falta", prefeitura: "info" });
    expect(r.completo).toBe(false);
    const ok = passoAPassoDaCidade(cidade, { ...NADA, inscricaoMunicipal: true, certificado: true });
    expect(ok.completo).toBe(true);
    expect(ok.passos[0].texto).toBe("Goiânia/GO emite pelo Padrão Nacional (Sistema Nacional NFS-e).");
  });

  it("Padrão Nacional só em homologação e a empresa em produção: segue pelo sistema da prefeitura", () => {
    const cidade = { nome: "Maringá", uf: "PR", padrao: "MARINGA", padraoNacional: { producao: false, homologacao: true }, login: false, senha: true, certificado: true };
    const r = passoAPassoDaCidade(cidade, { ...TUDO, prefeituraSenha: false, ambiente: "PRODUCAO" });
    expect(r.via).toBe("MUNICIPAL");
    expect(r.rotuloVia).toBe("Sistema da prefeitura (MARINGA)");
    expect(estados(r)).toMatchObject({ senha: "falta", certificado: "feito", "nacional-em-teste": "info" });
    expect(r.passos.find((p) => p.id === "login")).toBeUndefined(); // a cidade não pede login
    // em homologação, o nacional de testes vale
    expect(passoAPassoDaCidade(cidade, TUDO).via).toBe("NACIONAL");
  });

  it("sistema da prefeitura com login e senha: falta cada um; guardados, feito", () => {
    const cidade = { nome: "Anápolis", uf: "GO", padrao: "BETHA", login: true, senha: true, certificado: false };
    expect(estados(passoAPassoDaCidade(cidade, NADA))).toEqual({ atendida: "feito", im: "falta", login: "falta", senha: "falta" });
    const r = passoAPassoDaCidade(cidade, TUDO);
    expect(estados(r)).toEqual({ atendida: "feito", im: "feito", certificado: "feito", login: "feito", senha: "feito" });
    expect(r.completo).toBe(true);
  });

  it("token da prefeitura vai no campo Senha e o texto diz isso; observação da prefeitura sem HTML", () => {
    const r = passoAPassoDaCidade({ nome: "X", uf: "SP", token: true, detalhes: "<p>Gere o token em <b>Configurações</b> do portal.</p>" }, NADA);
    const t = r.passos.find((p) => p.id === "senha")!;
    expect(t.titulo).toBe("Token da prefeitura");
    expect(t.texto).toContain("token gerado no portal da prefeitura (vai no campo Senha)");
    expect(r.passos.find((p) => p.id === "detalhes")!.texto).toBe("Gere o token em Configurações do portal.");
  });

  it("sem login nem senha: a cidade não pede; arquivo, interrupção e cancelamento são avisos e não travam", () => {
    const r = passoAPassoDaCidade({ nome: "Y", uf: "MG", upload: true, webservice: false, processamentoInterrompido: true, motivoInterrupcao: "Webservice fora do ar", cancelamento: false }, { ...NADA, inscricaoMunicipal: true });
    expect(estados(r)).toEqual({ atendida: "feito", im: "feito", prefeitura: "info", upload: "aviso", interrompida: "aviso", cancelamento: "info" });
    expect(r.passos.find((p) => p.id === "interrompida")!.texto).toContain("Webservice fora do ar");
    expect(r.completo).toBe(true);
  });

  it("certificado vencido conta como falta onde a cidade pede", () => {
    const r = passoAPassoDaCidade({ nome: "Z", uf: "GO", padraoNacional: { producao: true } }, { ...TUDO, certificadoVencido: true });
    expect(estados(r).certificado).toBe("falta");
    expect(r.passos.find((p) => p.id === "certificado")!.texto).toContain("venceu");
  });

  it("cidade não atendida pelo emissor: uma falta, com o caminho", () => {
    const r = passoAPassoDaCidade(null, TUDO, "Cidade Pequena");
    expect(r.via).toBeNull();
    expect(r.completo).toBe(false);
    expect(r.passos).toEqual([expect.objectContaining({ id: "atendida", estado: "falta" })]);
    expect(r.passos[0].texto).toContain("Cidade Pequena");
  });
});

describe("status por tipo de nota", () => {
  it("NFS-e segue o status do emitente", () => {
    expect(statusNfse({ status: "ATIVO", pendencias: [], ambiente: "PRODUCAO", href: "#e" })).toMatchObject({ estado: "PRONTA", texto: "Emite notas de serviço em Produção.", faltas: [] });
    expect(statusNfse({ status: "PENDENTE", pendencias: ["Inscrição municipal", "Regime tributário"], ambiente: "HOMOLOGACAO", href: "#e" })).toMatchObject({ estado: "INCOMPLETA", texto: "Falta: 2 itens.", faltas: ["Inscrição municipal", "Regime tributário"] });
    expect(statusNfse({ status: "NAO_CONFIGURADO", pendencias: ["a"], ambiente: "HOMOLOGACAO", href: "#e" }).estado).toBe("NAO_CONFIGURADA");
    expect(statusNfse({ status: "ERRO", pendencias: [], ambiente: "HOMOLOGACAO", ultimoErro: "CNPJ recusado", href: "#e" })).toMatchObject({ estado: "ERRO", texto: "CNPJ recusado" });
  });

  it("NF-e: sem regras = não configurada; com regras e faltas = incompleta; tudo pronto = em breve (a emissão ainda não existe)", () => {
    const base = { inscricaoEstadual: true, naturezas: 3, regras: 2, produtosSemNcm: 0, certificado: true, href: "/x" };
    expect(statusNfe({ ...base, naturezas: 0, regras: 0 }).estado).toBe("NAO_CONFIGURADA");
    const inc = statusNfe({ ...base, inscricaoEstadual: false, produtosSemNcm: 1 });
    expect(inc.estado).toBe("INCOMPLETA");
    expect(inc.faltas).toEqual(["Inscrição estadual em Dados da empresa", "NCM em 1 produto"]);
    const pronta = statusNfe(base);
    expect(pronta.estado).toBe("EM_BREVE");
    expect(pronta.texto).toContain("ainda não está disponível");
  });
});
