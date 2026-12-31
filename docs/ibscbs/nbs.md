# NBS na NFS-e

A NBS (Nomenclatura Brasileira de Serviços) é o código que a NFS-e do Padrão Nacional exige quando a nota leva o grupo do IBS e da CBS. No Frivo ela fica no serviço ou no item da lista de serviços (LC 116). O envio está desligado pela chave `NFSE_NBS`.

## Fontes

| O que | Versão | Endereço | sha256 |
|---|---|---|---|
| Tabela NBS 2.0 (Anexo B) | 1.01, de 22/01/2026 | [anexo-b-nbs2…v1.01-20260122.xlsx](https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/documentacao-atual/anexo-b-nbs2-lista-servico-nacional-snnfse-v1.01-20260122.xlsx) | `e74b0be8ad204e458932efb1716225a3fb5703a84e5475ce5c4c6789d1c61b1a` |
| Correlação item da LC 116 × NBS (Anexo VIII) | 1.02.00, de 26/10/2026 | [anexo_viii-tabela-correlacao-v01-02-00-20261026.xlsx](https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/rtc/anexo_viii-tabela-correlacao-v01-02-00-20261026.xlsx) | `12cc80bc92687856b47e961b98cdbaa3f8cae568c099b3ef71994e73482ac7d0` |
| Regras de validação da DPS (Anexo I) | 1.02, de 10/12/2026 | Portal da NFS-e, documentação técnica | |
| Campo `servico[].codigoNbs` | API do PlugNotas 2.4.2 | [docs.plugnotas.com.br](https://docs.plugnotas.com.br) | |

As duas planilhas viram `lib/nfse/tabela-nbs.ts` por `scripts/fiscal/gerar-tabela-nbs.py`. O resultado tem 917 códigos, 200 itens da LC 116 e 911 pares. Ficam de fora:

- os títulos dos grupos da NBS, que não valem na nota;
- a linha 9.9999.99.99 do Anexo B, que vem sem descrição;
- os 8 itens 99.xx da correlação, que não são da LC 116.

Quando o portal publicar outra versão: baixar as duas planilhas, rodar o script, atualizar esta tabela e os números de `tests/unit/nbs.test.ts`.

## Regras oficiais (Anexo I)

| Regra | O que diz | No Frivo |
|---|---|---|
| E0322 | Com o grupo IBSCBS na nota, a NBS é obrigatória | Sem o código, a nota não é gravada nem enviada, e a tela diz onde definir |
| E0316 | O código precisa existir no Anexo B | O cadastro só aceita código da tabela, e a emissão confere de novo |
| E0318 e E0320 | Obrigatória na exportação e na importação de serviço | O Frivo não emite essas notas |

Nenhuma regra publicada cruza o item da LC 116 com a NBS. A correlação do Anexo VIII é referência: o item 14.01 tem 25 códigos possíveis. Por isso ela só ordena a busca, e o campo abre sempre vazio.

## Qual código vai na nota

1. O do serviço, se tiver um próprio.
2. O do item da LC 116, definido em Dados fiscais.
3. Nenhum: falta o código, e a emissão para antes de enviar.

A nota do Padrão Nacional leva um serviço só. Com o envio ligado, serviços com NBS diferente saem em notas separadas, e a divisão do ISS da fatura acompanha. A nota guarda o código enviado (`notas_fiscais.codigo_nbs`).

## A chave `NFSE_NBS`

- Vazia (o padrão): o cadastro funciona, e a nota sai igual à de antes, sem a NBS.
- `1`: a NBS vai na nota que leva o grupo do IBS e da CBS, no Padrão Nacional. As outras notas não mudam.

A chave vale para todas as empresas do ambiente. Ao ligar, a empresa com classificação do IBS/CBS e sem NBS passa a ver o aviso e não emite até definir o código. Antes de ligar:

1. aplicar `prisma/sql/2027-07-22_nbs_por_servico.sql`;
2. definir a NBS dos itens em uso, com a confirmação do contador;
3. emitir uma nota em homologação pelo Padrão Nacional e conferir `cNBS` no XML autorizado.

## A nota de janeiro sem o grupo do IBS e da CBS

A empresa sem classificação do IBS/CBS (Dados fiscais ou serviço) emite sem o grupo. Isso não muda em 01/01/2027, com ou sem esta chave.

- **O sistema nacional aceita?** Pelas regras publicadas até 30/12/2026, sim. O grupo é opcional no leiaute (0-1), e nenhuma regra do Anexo I rejeita a nota por falta dele.
- **A empresa está em dia?** Não. O Ato Conjunto RFB/CGIBS nº 7/2026 obriga o optante do Simples Nacional a partir de 01/01/2027 nos serviços gerais da LC 116. Fora do Simples, a obrigação começou em 01/10/2026. A omissão expõe a empresa às sanções do Ato Conjunto nº 4.
- **Pode mudar?** Pode. O portal só garantiu a não rejeição até 31/12/2026. Uma regra nova pode passar a rejeitar.

O caso oposto merece atenção: a empresa **com** classificação, no Padrão Nacional, leva o grupo. Sem a NBS, a nota tende a ser rejeitada pela regra E0322.

As datas vêm das notícias do [portal da NFS-e](https://www.gov.br/nfse/pt-br/noticias/cgnfs-e-informa-ato-conjunto-rfb-cgibs-no-7-2026-atualiza-o-cronograma-de-obrigatoriedade-de-emissao-da-nfs-e-para-ibs-e-cbs). O texto do ato não foi lido: o site do CGIBS não abriu no ambiente de desenvolvimento.

## O que foi provado

Em 30/12/2026, com notas montadas pelas funções do Frivo:

| Onde | Caso | Resultado |
|---|---|---|
| Sandbox do PlugNotas | Chave desligada | Aceita, sem `codigoNbs` |
| Sandbox do PlugNotas | Chave ligada, NBS 1.2001.60.00 | Aceita, com `codigoNbs` 120016000 gravado |
| Sandbox do PlugNotas | Código malformado, escrito à mão | Também aceita |
| PlugNotas simulado, pela tela | Chave ligada, sem NBS | Aviso, nada gravado, nada enviado |
| PlugNotas simulado, pela tela | Chave ligada, NBS definida | Nota enviada com `codigoNbs` e o grupo |

O sandbox devolve um XML de exemplo e não aplica as regras da Sefin. Ele prova que o campo é aceito, e não que a nota nacional será autorizada. Essa prova depende de uma emissão em homologação, com o certificado de uma empresa.

## Perguntas para o contador

1. Qual NBS vale para manutenção e limpeza de ar-condicionado (item 14.01)? Muda entre residência e uso comercial?
2. Qual NBS vale para a instalação (item 14.06)? E quando a obra entra no item 7.02?
3. PMOC e laudo técnico usam a NBS da manutenção ou uma própria?
4. Serviços com NBS diferente na mesma fatura podem sair em notas separadas?
