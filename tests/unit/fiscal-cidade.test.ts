/**
 * PASSO A PASSO DA CIDADE e STATUS POR TIPO DE NOTA (22/12) — as regras puras (lib/nfse/cidade.ts):
 *  - Padrão Nacional: certificado sim, login da prefeitura não;
 *  - sistema da prefeitura: login, senha ou token conforme a cidade, conferidos com o que está guardado;
 *  - integração por arquivo, emissão interrompida e cancelamento fora do emissor viram avisos (não travam);
 *  - cidade não atendida (404 no emissor) = falta, com o caminho;
 *  - blocos NFS-e e NF-e (como no Conta Azul): uma linha por função, Configurado/Desconfigurado/Recusado e o botão; alertas.
 */
import { describe, expect, it } from "vitest";
import { blocosDasNotas, passoAPassoDaCidade, type EntradaBlocos, type SituacaoDaEmpresa } from "@/lib/nfse/cidade";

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

const BASE: EntradaBlocos = {
  emitente: { status: "ATIVO", pendencias: [] },
  certificado: { validoAte: "2027-10-01T00:00:00.000Z", dias: 283, vencido: false, vencendo: false },
  aviso: { ativo: true, registradoEm: "2026-11-02T10:00:00.000Z", erro: null, desatualizado: false },
  nfe: { inscricaoEstadual: true, naturezas: 2, regras: 1, produtosSemNcm: 0 },
  hrefNfe: "/configuracoes?secao=nfe-produto",
};
const linhas = (e: EntradaBlocos) => Object.fromEntries(blocosDasNotas(e).blocos.flatMap((b) => b.linhas).map((l) => [l.id, [l.estado, l.acao]]));

describe("blocos de notas (NFS-e e NF-e)", () => {
  it("tudo em ordem: configurado, sem alertas; a emissão de NF-e só em homologação", () => {
    const r = blocosDasNotas(BASE);
    expect(r.alertas).toEqual([]);
    expect(r.blocos.map((b) => [b.tipo, b.linhas.map((l) => l.titulo)])).toEqual([
      ["NFSE", ["Emissão de NFS-e", "Certificado digital A1", "Aviso automático do emissor"]],
      ["NFE", ["Emissão de NF-e", "Regras de impostos da NF-e"]],
    ]);
    expect(linhas(BASE)).toEqual({
      "emissao-nfse": ["CONFIGURADO", "Editar"], certificado: ["CONFIGURADO", null], aviso: ["CONFIGURADO", null],
      "emissao-nfe": ["EM_TESTE", "Ver notas"], "regras-nfe": ["CONFIGURADO", "Editar"],
    });
    expect(r.blocos[0].linhas[1].detalhe).toBe("Válido até 01/10/2027.");
  });

  it("nada configurado: desconfigurado, com o que falta e o botão de configurar", () => {
    const e: EntradaBlocos = { ...BASE, emitente: { status: "NAO_CONFIGURADO", pendencias: ["Inscrição municipal", "Certificado"] }, certificado: null,
      aviso: { ativo: false, registradoEm: null, erro: null, desatualizado: false }, nfe: { inscricaoEstadual: false, naturezas: 0, regras: 0, produtosSemNcm: 3 } };
    expect(linhas(e)).toMatchObject({ "emissao-nfse": ["DESCONFIGURADO", "Configurar"], certificado: ["DESCONFIGURADO", "Enviar certificado"], aviso: ["DESCONFIGURADO", "Configurar"], "regras-nfe": ["DESCONFIGURADO", "Configurar"] });
    const r = blocosDasNotas(e);
    expect(r.blocos[0].linhas[0].detalhe).toBe("Falta: Inscrição municipal; Certificado.");
    expect(r.blocos[1].linhas[1].detalhe).toBe("Falta: inscrição estadual (em Dados da empresa); natureza de operação; regra fiscal; NCM em 3 produtos.");
  });

  it("emissor recusou: Recusado + Corrigir, com o erro, e o alerta no topo", () => {
    const r = blocosDasNotas({ ...BASE, emitente: { status: "ERRO", pendencias: [], ultimoErro: "CNPJ recusado" } });
    expect(r.blocos[0].linhas[0]).toMatchObject({ estado: "RECUSADO", acao: "Corrigir", detalhe: "CNPJ recusado" });
    expect(r.alertas.map((a) => [a.id, a.tom, a.texto])).toEqual([["emissor-recusou", "erro", "CNPJ recusado"]]);
  });

  it("certificado vencido: Vencido + Atualizar certificado e o alerta vermelho; vencendo: aviso amarelo", () => {
    const venc = blocosDasNotas({ ...BASE, certificado: { validoAte: "2026-12-19T00:00:00.000Z", dias: -3, vencido: true, vencendo: false } });
    expect(venc.blocos[0].linhas[1]).toMatchObject({ estado: "VENCIDO", acao: "Atualizar certificado", detalhe: "Venceu em 19/12/2026.", href: "#certificado-a1" });
    expect(venc.alertas[0]).toMatchObject({ id: "certificado-vencido", tom: "erro", titulo: "Seu certificado A1 está vencido" });
    const vencendo = blocosDasNotas({ ...BASE, certificado: { validoAte: "2027-01-10T00:00:00.000Z", dias: 19, vencido: false, vencendo: true } });
    expect(vencendo.blocos[0].linhas[1]).toMatchObject({ estado: "VENCENDO", detalhe: "Vence em 10/01/2027 (19 dias)." });
    expect(vencendo.alertas[0].tom).toBe("atencao");
  });

  it("aviso automático: recusado pelo emissor ou ambiente trocado pede para corrigir", () => {
    expect(linhas({ ...BASE, aviso: { ...BASE.aviso, erro: "URL recusada" } }).aviso).toEqual(["RECUSADO", "Corrigir"]);
    expect(linhas({ ...BASE, aviso: { ...BASE.aviso, desatualizado: true } }).aviso).toEqual(["DESCONFIGURADO", "Reconfigurar"]);
  });
  it("busca automática de NFS-e: desligada, ligada, parada pelo certificado ou por outro erro; a NF-e acompanha", () => {
    const B = { ...BASE, hrefBusca: "/financeiro/notas-recebidas" };
    const off = blocosDasNotas({ ...B, busca: { ativa: false, ultimaEm: null, erro: null, nfeLigada: true } });
    expect(off.blocos.map((b) => b.linhas.map((l) => l.id))).toEqual([
      ["emissao-nfse", "busca-nfse", "certificado", "aviso"], ["emissao-nfe", "regras-nfe", "busca-nfe"],
    ]);
    expect(off.blocos[0].linhas[1]).toMatchObject({ estado: "DESCONFIGURADO", acao: "Configurar", href: "/financeiro/notas-recebidas" });
    expect(off.blocos[1].linhas[2]).toMatchObject({ estado: "DESCONFIGURADO", acao: "Configurar", href: "/financeiro/notas-recebidas" });
    expect(off.alertas).toEqual([]);

    const ok = blocosDasNotas({ ...B, busca: { ativa: true, ultimaEm: "2026-12-21T09:00:00.000Z", erro: null, nfeLigada: true } });
    expect(ok.blocos[0].linhas[1]).toMatchObject({ estado: "CONFIGURADO", acao: "Ver notas", detalhe: "Última busca em 21/12/2026." });
    expect(ok.blocos[1].linhas[2]).toMatchObject({ id: "busca-nfe", titulo: "Busca automática de NF-e", estado: "CONFIGURADO", acao: "Ver notas" });
    const semNfe = blocosDasNotas({ ...B, busca: { ativa: true, ultimaEm: "2026-12-21T09:00:00.000Z", erro: null, nfeLigada: false } });
    expect(semNfe.blocos[0].linhas[1].estado).toBe("CONFIGURADO");
    expect(semNfe.blocos[1].linhas[2]).toMatchObject({ estado: "DESCONFIGURADO", acao: "Ver notas" });

    const recusado = blocosDasNotas({ ...B, busca: { ativa: true, ultimaEm: null, erro: "Certificado digital inválido", nfeLigada: true } });
    expect(recusado.blocos[0].linhas[1]).toMatchObject({ estado: "RECUSADO", acao: "Corrigir", href: "#certificado-a1", detalhe: "Certificado digital inválido" });
    expect(recusado.blocos[1].linhas[2]).toMatchObject({ estado: "RECUSADO", href: "#certificado-a1" });
    expect(recusado.alertas.map((a) => [a.id, a.tom])).toEqual([["busca-parou", "erro"]]);

    const vencido = blocosDasNotas({ ...B, certificado: { validoAte: "2026-12-19T00:00:00.000Z", dias: -3, vencido: true, vencendo: false }, busca: { ativa: true, ultimaEm: null, erro: null, nfeLigada: true } });
    expect(vencido.blocos[0].linhas[1]).toMatchObject({ estado: "RECUSADO", detalhe: "Certificado A1 vencido em 19/12/2026." });
    expect(vencido.alertas.map((a) => a.id)).toEqual(["certificado-vencido", "busca-parou"]);

    const outro = blocosDasNotas({ ...B, busca: { ativa: true, ultimaEm: null, erro: "Tempo esgotado no PlugNotas", nfeLigada: true } });
    expect(outro.blocos[0].linhas[1]).toMatchObject({ estado: "RECUSADO", href: "/financeiro/notas-recebidas" });
    expect(outro.alertas).toEqual([]);
  });
});
