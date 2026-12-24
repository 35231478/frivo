/**
 * O contato responsável pelo local (ficha do local) sai no relatório da OS, no da atividade e no PMOC: nome e cargo, sem
 * o telefone (o documento tem link público). Contato inativo ou local sem contato: a linha não existe.
 */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RelatorioOsDocumento } from "@/components/relatorio/relatorio-os-documento";
import { DadosClienteContrato } from "@/components/relatorio/cabecalho-relatorio";
import { responsavelDoLocal } from "@/lib/localizacoes/responsavel";
import { camposDoLocal } from "@/lib/pmoc-documento";
import { montarConteudoAtividade } from "@/lib/relatorio-os/conteudo-atividade";
import { CONFIG_RELATORIO_PADRAO } from "@/lib/relatorio-os/config";
import { montarRelatorioOs, type OsParaRelatorio } from "@/lib/relatorio-os/dados";

const MARINA = { nome: "Marina Prado", cargo: "Gerente", ativo: true };
const local = (contatoResponsavel: unknown) => ({ nome: "Filial Centro", logradouro: "Rua A", numero: "10", bairro: null, cidade: "Goiânia", estado: "GO", cep: null, contatoResponsavel }) as any;
const os = (contato: unknown) => ({
  numero: "OS-10", status: "CONCLUIDA", descricao: "Limpeza", observacoes: null, criadoEm: new Date("2026-12-10T12:00:00Z"), dataInicio: null, dataConclusao: null, previsaoConclusao: null,
  empresa: { nome: "Clima Norte", nomeFantasia: null, cnpj: "11222333000181", email: null, telefone: null, logo: null },
  cliente: { nome: "Clínica Boa Vida", nomeFantasia: null, cpfCnpj: null }, unidade: local(contato), contrato: null, equipamento: null, atividades: [],
}) as unknown as OsParaRelatorio;
const texto = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const html = (contato: unknown) => texto(renderToStaticMarkup(createElement(RelatorioOsDocumento, { dados: montarRelatorioOs(os(contato), null), config: CONFIG_RELATORIO_PADRAO })));

describe("contato responsável pelo local nos documentos", () => {
  it("nome e cargo; sem cargo, só o nome; inativo ou vazio, nada", () => {
    expect(responsavelDoLocal(MARINA)).toBe("Marina Prado · Gerente");
    expect(responsavelDoLocal({ nome: " Marina ", cargo: " " })).toBe("Marina");
    for (const c of [null, undefined, { ...MARINA, ativo: false }, { nome: " " }]) expect(responsavelDoLocal(c)).toBeNull();
  });

  it("relatório da OS", () => {
    expect(html(MARINA)).toContain("Contato responsável : Marina Prado · Gerente".replace(" :", ":"));
    expect(html({ ...MARINA, ativo: false })).not.toContain("Contato responsável");
    expect(html(null)).not.toContain("Contato responsável");
  });

  it("relatório da atividade", () => {
    const conteudo = (c: unknown) => montarConteudoAtividade({
      tipoOs: { nome: "Limpeza", modeloRelatorio: null, relatorioFotosPorEquipamento: null }, atividade: { titulo: "Limpeza", tecnico: null, tecnicosEquipe: [], equipe: null },
      cliente: { cpfCnpj: null }, unidade: local(c), blocos: [],
    } as any).localizacao;
    const tela = (c: unknown) => texto(renderToStaticMarkup(createElement(DadosClienteContrato, { cliente: { nome: "Clínica Boa Vida" } as any, localizacao: conteudo(c) })));
    expect(tela(MARINA)).toContain("Contato responsável: Marina Prado · Gerente");
    expect(tela(null)).not.toContain("Contato responsável");
  });

  it("PMOC: um local, vários locais com contatos diferentes e com o mesmo", () => {
    const campos = (...cs: unknown[]) => camposDoLocal({ unidade: local(cs[0]), locais: cs.map((c, i) => ({ ...local(c), nome: `Local ${i + 1}` })) } as any).slice(2);
    expect(campos(MARINA)).toEqual([{ rotulo: "Contato responsável", valor: "Marina Prado · Gerente" }]);
    expect(campos(MARINA, { nome: "Caio Reis" })).toEqual([{ rotulo: "Contatos responsáveis", valor: "Local 1: Marina Prado · Gerente\nLocal 2: Caio Reis" }]);
    expect(campos(MARINA, MARINA)).toEqual([{ rotulo: "Contato responsável", valor: "Marina Prado · Gerente" }]);
    expect(campos(MARINA, null)).toEqual([{ rotulo: "Contato responsável", valor: "Local 1: Marina Prado · Gerente" }]);
    expect(campos(null)).toEqual([]);
  });
});
