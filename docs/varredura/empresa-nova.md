# Empresa nova: do cadastro ao primeiro recebimento, sem tutorial

Três empresas fictícias, com a base zerada, fizeram o caminho completo no navegador (escritório em 1440, app em 390; o MEI também com o escritório em 390): um MEI sozinho, uma empresa com 5 técnicos no Simples e uma com 15 técnicos no Lucro Presumido. Só base e servidor locais; a entrada pública (#1431) foi ligada só no teste.

Prints: `prints/empresa-nova/`. O alvo era a primeira OS concluída e a primeira cobrança feita em até 20 minutos.

## 1. Resultado

<!-- resultado -->
| Antes → depois | MEI sozinho | 5 técnicos, Simples | 15 técnicos, Presumido |
|---|---|---|---|
| Primeira OS concluída | 6 min 53 s → 6 min 26 s | 8 min 10 s → 8 min 01 s | 8 min 12 s → 8 min 02 s |
| Fatura e conta a receber geradas | 7 min 47 s → 7 min 23 s | 9 min 04 s → 8 min 58 s | 9 min 05 s → 8 min 58 s |
| Até o primeiro relatório | 9 min 18 s → 8 min 19 s | 10 min 35 s → 9 min 54 s | 10 min 36 s → 9 min 54 s |
| Telas | 36 → 36 | 40 → 40 | 40 → 40 |
| Cliques | 76 → 60 | 87 → 73 | 87 → 73 |
| Teclas | 229 → 168 | 282 → 261 | 284 → 263 |
| Pontos em que travava | 9 → 1 | 9 → 2 | 9 → 2 |
| **Primeira cobrança enviada ao cliente** | 8 min 19 s | 9 min 54 s | 9 min 55 s |
| O mesmo, com o dobro do tempo | 16 min 39 s | 19 min 49 s | 19 min 49 s |
<!-- fim -->

No celular, o MEI leva 8 min 19 s até o primeiro relatório, com 60 cliques, sem contar o envio.

O alvo é cumprido nas três. Com o dobro do tempo, as empresas com equipe ficam no limite: 19 min 49 s.

**Como o tempo é contado.** O robô aplica o modelo de tecla e clique (KLM): 0,3 s por tecla, 2,5 s por clique e 8 s para ler cada tela nova, mais a espera real do sistema. É o tempo de quem vai direto ao botão certo. Não houve teste com pessoas: quem nunca viu o sistema para, volta e lê mais. A última linha dobra o tempo como margem; é uma estimativa, não uma medida. O tempo do serviço em campo não entra. O envio da cobrança foi medido só no depois, à parte, e fica fora dos totais comparados. Nele, o robô segue o aviso, grava a chave PIX e volta; o WhatsApp não é aberto de verdade.

## 2. Tempo por etapa

<!-- etapas -->
Em segundos, antes → depois.

| Etapa | MEI | 5 técnicos | 15 técnicos |
|---|---|---|---|
| Cadastro | 82 → 82 | 80 → 80 | 80 → 81 |
| Dados da empresa | 21 → 16 | 22 → 16 | 22 → 16 |
| Primeiro usuário e perfil | não faz | 52 → 52 | 51 → 52 |
| Primeiro cliente e orçamento | 62 → 64 | 63 → 66 | 64 → 67 |
| Aprovação do orçamento | 30 → 28 | 30 → 29 | 30 → 28 |
| Quem atende em campo | 53 → 36 | 54 → 54 | 54 → 54 |
| Primeira OS: agendar | 54 → 49 | 54 → 49 | 54 → 49 |
| Técnico entra no app | 76 → 76 | 101 → 102 | 102 → 102 |
| Técnico atende e conclui a OS | 34 → 34 | 34 → 34 | 34 → 34 |
| Relatório do cliente | 22 → 22 | 22 → 22 | 22 → 22 |
| Cobrança | 32 → 35 | 32 → 35 | 32 → 35 |
| Baixa do recebimento | 69 → 35 | 69 → 35 | 69 → 35 |
| Primeiro relatório | 22 → 22 | 21 → 22 | 22 → 22 |
| Resto da equipe (4 e 14 técnicos) | não faz | 211 → 212 | 743 → 741 |
| Envio da cobrança (só medido no depois) | 57 | 57 | 56 |
<!-- fim -->

## 3. Onde travava e o que mudou

| Etapa | Antes | Agora |
|---|---|---|
| Primeira tela | Implantação com 11 etapas, várias só para quem vem de outro sistema | Início com **Primeiros passos**: até 6 itens, some ao terminar ou ao fechar |
| Dados da empresa | Endereço vazio, embora a consulta do CNPJ já o trouxesse | Botão "Consultar", ao lado do CNPJ: razão social, CNAE e fundação vêm da Receita; o resto só preenche o que está vazio |
| Primeiro cliente | Cadastro rápido sem endereço: a OS e o app ficavam sem saber onde é a visita | A consulta do CNPJ ou do CEP traz o endereço e cria o local principal |
| Aprovação | O botão estava em Mais ações; as abas OS e Cobrança só diziam "Nenhuma" | "Cliente aprovou" no topo e "Registrar aprovação" nas abas vazias; no celular, também na aba Geral |
| Quem trabalha sozinho | Nada avisava que o e-mail do colaborador precisa ser o do login | "Eu atendo em campo" abre o cadastro com nome e e-mail preenchidos |
| App sem colaborador | Lista vazia, sem dizer o motivo | O aviso diz o motivo e tem o botão "Cadastrar como colaborador" |
| Agendar | Escolher o colaborador mesmo havendo um só | O único colaborador já vem escolhido |
| Cobrança | OS já faturada mostrava "Conferir e faturar" e abria a nota, com pendências | O botão passa a "Conferir materiais"; a cobrança está na aba Cobrança |
| Contas a receber | Mês vazio, porque a conta vence no mês seguinte | "Há 1 conta fora do período." ao lado de "Ver todo o período" |
| Envio da cobrança | A mensagem ao cliente saía sem forma de pagamento, e nada avisava | A prévia avisa e leva ao campo da chave PIX |
| Baixa | Pedia uma conta financeira, e não havia nenhuma | A empresa nasce com a conta "Caixa" |
| Primeiro relatório | Receita sem categoria | Cada operação nasce com a sua categoria |

A primeira conta corrente cadastrada passa a ser a padrão no lugar do "Caixa".

## 4. O que já vem pronto

| Item | Situação |
|---|---|
| Categorias financeiras | Pronto (150), agora com a categoria de cada operação |
| Conta "Caixa" | Pronta, nova neste PR |
| Formas de pagamento | Pronto |
| Tipos de OS | Pronto (6) |
| Perfis de acesso | Pronto (6) |
| Motivos de pausa e etapas de obra | Pronto |
| Formulários de climatização | Cinco de split prontos, novos neste PR; os outros 51 modelos da biblioteca (#1452) a um toque |
| Modelos de e-mail e WhatsApp | Texto padrão pronto; edição no #1460 |
| Catálogo de serviços | Vazio. O primeiro orçamento aceita serviço digitado |

## 5. O que ainda atrapalha

Depende de decisão do Edione:

1. **E-mail da empresa.** Sem configurar o envio, o convite do usuário e o orçamento não saem por e-mail; a tela avisa e oferece o link. Falta decidir se o Frivo envia pelo endereço dele até a empresa configurar o próprio.
2. **Catálogo de serviços pronto.** Falta decidir se a empresa nasce com uma lista curta de serviços de climatização, sem preço.
3. **"Concluir com menos equipamentos?"** aparece no app mesmo sem equipamento cadastrado. É a regra de 22/12, por tipo de OS; não foi mexida.

Registrado, sem correção neste PR:

- NFS-e: a primeira emissão pede certificado, inscrição municipal e códigos do serviço. A cobrança e a baixa não dependem disso.
- O e-mail de cobrança enviado pelo sistema segue o modelo da régua, e o aviso da chave PIX não aparece nele.
- Os formulários prontos não estão ligados a tipo de OS nem de equipamento: a empresa liga quando quiser exigir.
- Dados fiscais é uma tela densa para quem só quer começar.
- Resto da equipe: cadastrar um a um leva cerca de 50 s por técnico. Com 15 técnicos, a planilha de colaboradores é o caminho mais curto.
- Fluxo de caixa em 1440: o rótulo do topo do eixo aparece cortado.
- Cadastro rápido do cliente em 390: com o endereço, a janela ganhou rolagem até o Salvar. O endereço é opcional.
- Depois do cadastro público, o endereço da consulta do CNPJ não é gravado; hoje um clique em "Consultar" resolve. Cabe no #1431.
- App com login de administrador: a consulta de novidades das conversas responde 403, sem efeito na tela.

## 6. Comparação com o primeiro acesso do Conta Azul

Fonte: Central de Ajuda pública do Conta Azul, lida em 23/12. A tela não foi aberta; o tempo até a primeira venda não é informado.

| Ponto | Conta Azul | Frivo |
|---|---|---|
| Entrada | [Teste grátis sem cobrança](https://ajuda.contaazul.com/hc/pt-br/articles/45480602289805), seguido de [questionário obrigatório](https://ajuda.contaazul.com/hc/pt-br/articles/10029533787405) | Cadastro com CNPJ, sem questionário (#1431, desligado) |
| Primeira tela | [Primeiros Passos](https://ajuda.contaazul.com/hc/pt-br/articles/38448268587661) com missões e barra de progresso, depois da verificação em duas etapas | Primeiros passos no Início, até 6 itens |
| Dados da empresa | [Busca pelo CNPJ e pelo CEP](https://ajuda.contaazul.com/hc/pt-br/articles/115007757087); regime informado à mão | Igual |
| Categorias | [Prontas](https://ajuda.contaazul.com/hc/pt-br/articles/7493553824397), com [sugestão por operação](https://ajuda.contaazul.com/hc/pt-br/articles/34455093042957) | Igual, a partir deste PR |
| Caixa | [Caixinha criada à mão](https://ajuda.contaazul.com/hc/pt-br/articles/13402336255757) | Conta "Caixa" pronta |
| Formas de pagamento | [Prontas](https://ajuda.contaazul.com/hc/pt-br/articles/45686521721741) | Prontas |
| Cliente | [Só o nome é obrigatório](https://ajuda.contaazul.com/hc/pt-br/articles/115007916448) | Igual, a partir do Pacote K |
| Cobrança | [Depende da aprovação da Conta PJ, até 72 h](https://ajuda.contaazul.com/hc/pt-br/articles/20627676355341) | Mensagem com a chave PIX da empresa; boleto depende do banco |
| Perfis | [Seis prontos](https://ajuda.contaazul.com/hc/pt-br/articles/45771599988237), nenhum de técnico | Seis prontos, com o de técnico |
| Execução da OS | [OS impressa, preenchida à mão](https://ajuda.contaazul.com/hc/pt-br/articles/7406596624013) | App com fotos, assinatura e relatório |

## 7. Quem já usa o Frivo

Os Primeiros passos valem só para empresa criada a partir de 23/12/2026. A conta "Caixa", as categorias das operações e os formulários entram só na criação da empresa. A Termofrio e as demais continuam com a mesma tela inicial, as mesmas contas e as mesmas categorias. Há teste para isso em `tests/unit/primeiros-passos-pg.test.ts`.

As correções de tela (botão de aprovar, endereço no cadastro rápido, aviso de conta fora do período, OS já faturada, cobrança sem chave PIX) valem para todas. Não há SQL.

## 8. Como repetir

```bash
CADASTRO_PUBLICO=ligado NODE_OPTIONS="--require ./tests/robo/receita-simulada.cjs" npx next start -p 3401
```

```bash
node tests/robo/primeiro-acesso.mjs --empresa mei --prints pasta
```

`--empresa` aceita `mei`, `simples` e `presumido`; `--largura 390` faz o escritório no celular. O robô recusa banco e endereço que não sejam de teste. A entrada pública é a do #1431: sem ela, o robô não começa.
