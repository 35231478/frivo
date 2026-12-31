# Reforma tributária: IBS e CBS na NFS-e (pronto para janeiro de 2027)

Frente aprovada pelo Edione em 18/12/2026. São quatro PRs pequenos, cada um a partir da master:

1. **Dados fiscais**: os dois dados da empresa do Simples Nacional, mais o aviso fino no topo do sistema (este PR).
2. **Serviço**: a classificação tributária do IBS/CBS (CST e cClassTrib, e o indicador da operação), com um padrão da empresa.
3. **Emissão pelo Padrão Nacional**: o grupo IBS/CBS na nota.
4. **Tela da NFS-e**: IBS e CBS no painel de totais.

## O que vale em 01/01/2027 (conferido em 30/12/2026)

**Resumo: a obrigação do IBS e da CBS começa em 01/01/2027 para o Simples Nacional (serviços em geral), mas os dois
dados novos (regime de apuração e código da atividade) ainda não entram na nota.** O leiaute em produção não tem esses
campos, e o PlugNotas recusa a nota que os leva.

| Pergunta | Resposta | Fonte |
|---|---|---|
| Quem é obrigado a informar IBS e CBS? | Simples Nacional: 01/01/2027 para os serviços em geral da LC 116; 01/03/2027 para plataformas, 1.03, 1.05, 1.09 e 16.01. Fora do Simples, serviços em geral: 01/10/2026, sem mudança. | [Portal da NFS-e, 13/11/2026: Ato Conjunto RFB/CGIBS nº 7/2026](https://www.gov.br/nfse/pt-br/noticias/cgnfs-e-informa-ato-conjunto-rfb-cgibs-no-7-2026-atualiza-o-cronograma-de-obrigatoriedade-de-emissao-da-nfs-e-para-ibs-e-cbs) |
| A nota sem o grupo é rejeitada? | Até 31/12/2026, não. Para depois, nenhuma regra publicada rejeita a falta do grupo; a omissão expõe a empresa às sanções do Ato Conjunto nº 4. | Portal da NFS-e, 07/08/2026 e 29/10/2026; Anexo I v1.02 |
| O regime de apuração e o código da atividade já valem? | **Não.** O leiaute v1.02 em produção não tem `regApIBSCBSSN` nem `cAtvSN`. | Anexo I v1.02 de 10/12/2026 e XSD v1.02 de 08/12/2026 |
| Quando passam a valer? | Na Release 4 da NT 009, "em desenvolvimento". A página mostra "15/01/2026" para produção restrita e produção; a leitura provável é 15/01/2027 (erro de digitação do portal). | [Cronograma das releases da NT 009](https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/atualizacoes-e-implantacoes/cronograma-das-releases-da-nota-tecnica-009), alterado em 24/12/2026 |
| Quem vai informar? | ME/EPP do Simples (`opSimpNac` 3) e optante pendente (4). O MEI e quem está fora do Simples não informam. | Anexo VI v1.04.02, regras 319, 320, 455 e 456 |
| O código da atividade combina com o serviço? | 10 só no item 16.01; 11 só no 99.04.01; 12 ou 13 só no 7.02 e no 7.05. | Anexo VI v1.04.02, regras 457 a 459 |
| O PlugNotas já aceita? | **Não**, nem na homologação nem na produção: erro 400. Os campos são `prestador.regimeApuracaoIBSCBSSN` e `servico[].codigoAtividadeSN`, na nota. | [API do PlugNotas](https://docs.plugnotas.com.br) de 30/12/2026 e teste no sandbox (abaixo) |

O texto literal do Ato Conjunto nº 7 (PDF no site do CGIBS) não foi lido: as datas vêm da notícia oficial do portal.

## Chave `NFSE_IBSCBS_SIMPLES`

- **Desligada (padrão):** a nota sai igual à de antes, com ou sem os dois dados em Dados fiscais.
- **Ligada (`1`):** vale só para empresa do Simples Nacional, no Padrão Nacional, em nota com a classificação do IBS/CBS.
  - A nota leva o regime de apuração (Não = 1, Sim = 3) e o código da atividade.
  - Falta um dado, ou a atividade não combina com o item da lista: a emissão para antes do envio, com a mensagem e o atalho para Dados fiscais. Nada é gravado nem enviado.
  - A nota sem classificação continua saindo sem o grupo, como antes.
- **Quando ligar:** só com a Release 4 em produção **e** o PlugNotas aceitando os campos. Antes disso, toda nota do Simples com classificação é recusada (400). Depois disso, com a chave desligada, a Sefin passa a rejeitar essas notas (regras 319 e 455).
- **Como conferir antes:** repetir o teste do sandbox abaixo. Quando a nota com os dois campos voltar 200, a chave pode ser ligada na Vercel, com novo deploy.

## Pendência separada: NBS (regra E0322)

A regra E0322 (Anexo I v1.02, já em produção) exige a NBS do serviço quando a nota leva o grupo IBS/CBS. O Frivo ainda não
envia a NBS (`servico[].codigoNbs`): o campo está preparado e desligado (`lib/nfse/campos-desligados.ts`). Pelo leiaute, a
nota com classificação e sem NBS tende a ser rejeitada pela Sefin; o sandbox não aplica essa regra. É um PR próprio, com o
código de cada serviço informado pelo contador.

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
| Cronograma das releases da NT 009 (portal da NFS-e) | página de 16/12/2026 | A Release 4 (item 2.4, campos do Simples Nacional) estava "em desenvolvimento", sem data. Situação atual no quadro acima. |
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
- **Os dois campos do Simples ainda não são aceitos.** O ambiente nacional só passa a aceitá-los na Release 4. O envio está pronto e desligado pela chave `NFSE_IBSCBS_SIMPLES`.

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

## Homologação (sandbox do PlugNotas), 30/12/2026

Notas fictícias, só no sandbox, com `versaoEsquema: "RTC009"` e o grupo IBS/CBS.

| Teste | Resultado |
|---|---|
| Nota montada pelo Frivo com a chave desligada | 200, "Nota(as) em processamento". |
| A mesma nota com a chave ligada (regime 1, atividade 7) | 400: "ainda não é aceito pelo ambiente nacional", nos dois campos. |
| Só `regimeApuracaoIBSCBSSN` | 400, mesmo motivo. |
| Só `codigoAtividadeSN` | 400, mesmo motivo. |
| Os dois campos sem `versaoEsquema` | 200: os campos são ignorados. |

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
6. **Manutenção e obra na mesma empresa.** O código da atividade é um só por empresa. Quem emite 14.01 e também 7.02 ou 7.05 precisa de códigos diferentes. Alguma empresa está nesse caso?
7. **NBS.** Qual é o código NBS de cada serviço?
8. **Opção pendente.** Alguma empresa está com a opção pelo Simples pendente (`opSimpNac` 4)?
