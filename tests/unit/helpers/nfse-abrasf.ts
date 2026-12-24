/** NFS-e do ABRASF 2.x fictícia, para os testes do "Importar" */
export interface NotaAbrasf { numero: string; prestador?: string; tomador?: string; nome?: string; valor?: string; aliquota?: string; retido?: "1" | "2"; cancelada?: boolean; emissao?: string }
export const compNfse = (n: NotaAbrasf, p = "") => `<${p}CompNfse><${p}Nfse versao="2.02"><${p}InfNfse Id="nfse${n.numero}"><${p}Numero>${n.numero}</${p}Numero>`
  + `<${p}CodigoVerificacao>ABCD-${n.numero}</${p}CodigoVerificacao><${p}DataEmissao>${n.emissao ?? "2026-10-05T09:30:00"}</${p}DataEmissao>`
  + `<${p}ValoresNfse><${p}BaseCalculo>${n.valor ?? "300.00"}</${p}BaseCalculo></${p}ValoresNfse>`
  + `<${p}DeclaracaoPrestacaoServico><${p}InfDeclaracaoPrestacaoServico><${p}Rps><${p}IdentificacaoRps><${p}Numero>9${n.numero}</${p}Numero><${p}Serie>U</${p}Serie></${p}IdentificacaoRps></${p}Rps>`
  + `<${p}Servico><${p}Valores><${p}ValorServicos>${n.valor ?? "300.00"}</${p}ValorServicos><${p}Aliquota>${n.aliquota ?? "0.05"}</${p}Aliquota></${p}Valores><${p}IssRetido>${n.retido ?? "2"}</${p}IssRetido>`
  + `<${p}ItemListaServico>14.01</${p}ItemListaServico><${p}Discriminacao>Manutenção &amp; limpeza</${p}Discriminacao></${p}Servico>`
  + `<${p}Prestador><${p}CpfCnpj><${p}Cnpj>${n.prestador ?? "12345678000190"}</${p}Cnpj></${p}CpfCnpj></${p}Prestador>`
  + `<${p}Tomador><${p}IdentificacaoTomador><${p}CpfCnpj><${p}Cnpj>${n.tomador ?? "60701190000104"}</${p}Cnpj></${p}CpfCnpj></${p}IdentificacaoTomador><${p}RazaoSocial>${n.nome ?? "Hospital Santa Clara Ltda"}</${p}RazaoSocial></${p}Tomador>`
  + `</${p}InfDeclaracaoPrestacaoServico></${p}DeclaracaoPrestacaoServico></${p}InfNfse></${p}Nfse>`
  + `${n.cancelada ? `<${p}NfseCancelamento><${p}Confirmacao/></${p}NfseCancelamento>` : ""}</${p}CompNfse>`;
export const xmlAbrasf = (...notas: NotaAbrasf[]) =>
  `<?xml version="1.0" encoding="UTF-8"?><ConsultarNfseResposta xmlns="http://www.abrasf.org.br/nfse.xsd"><ListaNfse>${notas.map((n) => compNfse(n)).join("")}</ListaNfse></ConsultarNfseResposta>`;
