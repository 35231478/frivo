# Duas empresas ao mesmo tempo (24/12/2026)

Base local, duas empresas fictícias. Rodadas em dois bancos: um com nomes diferentes e outro com as empresas gêmeas (mesmos nomes de cliente, mesmos números de OS). Nada em produção.

## O que foi conferido

| Parte | O que o robô faz | Tamanho | Achados |
|---|---|---|---|
| Leitura | cada rota com o código de um registro da outra empresa | 301 rotas | 0 |
| Listas e telas | todas as listas e telas procurando dado da outra | todas | 0 |
| Pesquisa e filtros | os termos da outra empresa em cada rota e tela | 481 rotas e telas × 7 termos | 0 |
| Links públicos, QR, foto e anexo | o token de uma com o item da outra | 74 endereços, 7.497 trocas | 0 |
| Tarefas automáticas e avisos | cada rotina com as duas empresas no banco | 21 de 21 rotinas | 0 |
| Frivo IA | cada ferramenta com códigos e nomes da outra | 55 ferramentas, 8.831 perguntas | 0 |
| Gravação pelo endereço | cada rota que grava, com o código da outra no endereço | 568 métodos | 0 |
| Gravação pelo corpo | cada código citado no corpo, trocado pelo da outra | 9.947 tentativas | 0 |

- 50 rotas de leitura (quase todas de arquivo) não têm registro de teste que abra nem para a própria empresa. Foram conferidas pelo código: todas usam a empresa ou o usuário de quem chama. A consulta de CNPJ é pública e não lê dado de empresa.
- Das 9.947 tentativas pelo corpo, 8.730 não foram aceitas. Em 1.217 a rota respondeu com sucesso, e o robô leu o banco depois de cada uma: nenhum registro ficou ligado à outra empresa. Nesses casos a rota não usou o código, em vez de responder com erro.
- O robô rodou na master `39751f83b`. O teste do código (abaixo) rodou também na master `6880f31fb`.
- Falha entre empresas: nenhuma encontrada.

## O que passa a impedir uma falha nova

- `tests/unit/empresa-em-toda-consulta.test.ts` lê o código de `app` e `lib`: consulta por código sem a empresa reprova sozinha, sem banco e sem robô. As 866 que já existiam estão contadas por arquivo, e a conta só desce. Já no primeiro uso ele apontou quatro arquivos que entraram na master no mesmo dia: conferidos, sem falha.
- `npm run robo:isolamento` ganhou as partes `publico`, `busca` e `rotinas`; `npm run robo:isolamento:ia` confere a Frivo IA; `--gemeas` cria as empresas iguais.

## Fora do alcance

- "Parceiro" não existe como tipo de acesso. O colaborador parceiro entra como Técnico.
- Um e-mail é login de uma só pessoa no Frivo inteiro, e no portal também. O mesmo contador em duas empresas usa dois e-mails.
