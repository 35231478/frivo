# Reforma tributária: IBS e CBS na NFS-e (pronto para janeiro de 2027)

Frente aprovada pelo Edione em 18/12/2026. São quatro PRs pequenos, cada um a partir da master:

1. **Dados fiscais**: os dois dados da empresa do Simples Nacional, mais o aviso fino no topo do sistema (este PR).
2. **Serviço**: a classificação tributária do IBS/CBS (CST e cClassTrib, e o indicador da operação), com um padrão da empresa.
3. **Emissão pelo Padrão Nacional**: o grupo IBS/CBS na nota.
4. **Tela da NFS-e**: IBS e CBS no painel de totais.

## Fontes oficiais usadas

Nada de código, tabela ou alíquota foi tirado de outro lugar.

| Fonte | Versão / data | O que usamos |
|---|---|---|
| Nota Técnica SE/CGNFS-e nº 009 (NFS-e Nacional) | v1.02, 23/10/2026 | Item 2.4: `regApIBSCBSSN` (prest/regTrib) e `cAtvSN` (serv/cServ), com os domínios; grupo `IBSCBS` da DPS. |
| Anexo VI (leiautes e regras de negócio RTC IBS/CBS) | v1.04.02 (NT 009) | `CST`, `cClassTrib`, `cIndOp`, regras E0858–E0860, E0958, E0959. |
| Anexo VII (indicador da operação, `cIndOp`) | v1.03.00 | A tabela do `cIndOp`, baseada no art. 11 da LC 214/2025. |
| Anexo VIII (correlação item LC 116 × NBS × cAtvSN × cIndOp × cClassTrib) | v1.02.00, 26/10/2026 | Só referência: o portal diz que **não há regras de negócio baseadas neste anexo**. |
| Tabela de classificação tributária (`cClassTrib`), Portal Conformidade Fácil (SVRS) | publicação de 30/10/2026 | CST e cClassTrib válidos para a NFS-e (`IndNfse`). |
| Lei Complementar 214/2025 | texto do Planalto | Art. 41 §§1º–4º (o optante do Simples pode apurar IBS e CBS pelo regime regular); arts. 343–347 (alíquotas de 2026 a 2028). |
| Cronograma das releases da NT 009 (portal da NFS-e) | página de 16/12/2026 | A Release 4 (item 2.4, campos do Simples Nacional) está "em desenvolvimento", sem data oficial. |
| Documentação da API do PlugNotas | v2.4.2 | `versaoEsquema` RTC009, `servico[].ibscbs`, `codigoAtividadeSN` e `regimeApuracaoIBSCBSSN`. Os dois últimos são recusados até a Release 4, que o PlugNotas prevê para 24/12/2026. |

Links:
- Biblioteca técnica da NFS-e (RTC): https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/rtc
- Tabela cClassTrib: https://dfe-portal.svrs.rs.gov.br/CFF/ClassificacaoTributaria
- LC 214/2025: https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp214.htm
- API do PlugNotas: https://docs.plugnotas.com.br

## O que a Nota Técnica diz e muda o pedido

- **Quem calcula os valores é a Sefin, não o emissor.**
  - A DPS (o que nós enviamos) leva só a classificação: CST, cClassTrib, cIndOp e indicadores.
  - O grupo de valores da nota (`NFSe/infNFSe/IBSCBS`: alíquotas, vIBS, vCBS, vTotNF) é "gerado pelo sistema", pela calculadora do IBS/CBS, com alíquotas "parametrizadas no sistema".
  - Por isso, os valores que o Frivo mostrar antes da autorização são uma **estimativa** pelas alíquotas configuradas. O valor que vale é o da nota autorizada (PR 4).
- **Simples Nacional:**
  - O grupo IBSCBS só é obrigatório a partir de 2027.
  - `regApIBSCBSSN` e `cAtvSN` são obrigatórios quando `opSimpNac` = 3 (ME/EPP) ou 4 (optante pendente). O MEI (`opSimpNac` = 2) não informa nenhum dos dois.
- **Os dois campos do Simples ainda não são aceitos.** O ambiente nacional só passa a aceitá-los na Release 4. Até lá, o Frivo grava os dados (este PR), e a nota continua saindo exatamente como hoje.

## Homologação (sandbox do PlugNotas), 18/12/2026

Foram usadas só notas de teste, no sandbox; nada foi enviado à produção.

| Teste | Resultado |
|---|---|
| Nota do Padrão Nacional com `versaoEsquema: "RTC009"` e `servico[].ibscbs` (CST 000, cClassTrib 000001, cIndOp 050101) | Aceita e "autorizada". |
| Mesma nota com o par CST/cClassTrib incoerente (000 / 200001) ou com códigos curtos ("00" / "1") | Também aceita. |
| `codigoAtividadeSN` na nota | Recusado: "Com versaoEsquema RTC009 o campo 'codigoAtividadeSN' (NT009 item 2.4) ainda não é aceito pelo ambiente nacional". |

O sandbox devolve um XML simulado: tomador "TECNO TESTES", data de 2025 e nenhum grupo IBSCBS. Ele valida o JSON do PlugNotas, mas **não aplica as regras da Sefin**. Por isso:

- o Frivo confere CST e cClassTrib pela tabela oficial antes de enviar (PR 2);
- a validação de verdade das regras da NT só acontece na **produção restrita** da Sefin, que o sandbox do PlugNotas não alcança.

## Perguntas para o Edione e o contador

1. **"Regime regular do IBS/CBS" (Sim/Não), como no Conta Azul.**
   - A NT tem três opções:
     - 1: IBS e CBS pelo Simples;
     - 2: CBS pelo Simples e IBS pelo regime regular, para quem passou do sublimite;
     - 3: IBS e CBS pelo regime regular.
   - O Frivo usa Não = 1 e Sim = 3. Precisamos oferecer a opção 2?
2. **Código da atividade do Simples Nacional da Termofrio e da Polar.**
   - O mais provável é 7 (serviços com ISS, Anexo III).
   - Instalação ou obra nos subitens 7.02 e 7.05 seria 12 (Anexo III) ou 13 (Anexo IV).
   - Fator R seria 9.
3. **Classificação padrão (PR 2).**
   - CST 000 com cClassTrib 000001 ("situações tributadas integralmente pelo IBS e CBS") serve para manutenção e instalação de climatização?
   - Qual é o `cIndOp` de cada serviço? O Anexo VIII sugere 050101 para os itens 14.01, 14.02 e 14.06.
4. **Alíquotas de 2027 (PR 4).**
   - A LC 214 fixa o IBS de 2027 e 2028 em 0,05% estadual mais 0,05% municipal (art. 344).
   - A CBS de 2027 é a alíquota de referência menos 0,1 ponto percentual (art. 347), e a de referência ainda não foi publicada.
   - O contador confirma os valores que vamos configurar?
5. **Versão do esquema (PR 3).** Para levar o grupo IBS/CBS, a nota passa a ser enviada com `versaoEsquema: "RTC009"` no PlugNotas. Essa versão também muda como PIS, COFINS e CSLL retidos vão na nota (regras RTC007). Podemos ligar antes de janeiro, testando as retenções na homologação, ou só em 1º de janeiro?
