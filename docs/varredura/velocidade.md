# Velocidade das 15 telas mais usadas no celular simples (23/12)

Alvo: na segunda abertura, a tela aparece em até 1,5 s e responde ao toque em até 2 s; digitar na busca não trava com
5 mil clientes e 20 mil contas. Nada de tirar informação da tela para ganhar tempo.

**Resultado: 14 das 15 telas no alvo. A OS aberta aparece em 0,8 s (antes, 1,9 s), mas ainda responde em 2,1 a 2,3 s.**

## Como foi medido

- Celular simulado: 393x851, processador 4 vezes mais lento, 4G lento (150 ms de ida e volta, 1,6 Mbit/s de descida,
  750 kbit/s de subida). Build de produção, servidor e banco locais, 1 ms de rede entre os dois.
- Empresa grande de teste (nada de produção), acima do pedido: 5 mil clientes, 22 mil contas a pagar, 38 mil a receber e
  40 mil OS.
- Primeira abertura: aparelho limpo, já com login. Segunda: a mesma tela de novo, com o que ficou guardado.
- **Aparece**: o conteúdo próprio da tela pintado. **Responde**: um controle dela já atende ao toque.
- Antes: master de 23/12 com os pacotes K a S. Depois: ela com este trabalho. Mediana de 6 aberturas de cada lado,
  alternando os dois. Diferença de até 0,1 s é variação da máquina.

## Segunda abertura (segundos)

| Tela | Aparece antes | Aparece depois | Responde antes | Responde depois |
|---|---|---|---|---|
| Painel | 0,43 | 0,41 | 1,20 | 1,20 |
| Agenda | 0,56 | 0,58 | 1,56 | 1,60 |
| Lista de OS | 1,07 | 0,60 | 1,55 | 1,49 |
| OS aberta | 1,94 | 0,81 | 2,21 | 2,07 |
| Contas a receber | 1,40 | 0,61 | 2,07 | 1,54 |
| Contas a pagar | 1,42 | 0,56 | 2,01 | 1,52 |
| Extrato | 1,43 | 0,58 | 1,98 | 1,67 |
| Conciliação | 2,06 | 0,63 | 4,43 | 1,64 |
| Orçamentos | 0,41 | 0,38 | 1,29 | 1,18 |
| Clientes | 0,50 | 0,47 | 1,51 | 1,47 |
| Fornecedores | 0,34 | 0,35 | 1,04 | 1,01 |
| Contratos | 1,06 | 0,35 | 1,53 | 1,20 |
| Notas de serviço | 1,10 | 0,52 | 1,71 | 1,39 |
| Faturar o mês | 3,18 | 0,96 | 3,30 | 1,91 |
| Atividade do técnico | 1,27 | 1,27 | 1,27 | 1,27 |

Antes, 10 das 15 cumpriam os dois tempos. A conclusão da visita, no app do técnico, abre em 0,1 s depois do toque nos
dois lados: já estava boa e não foi mexida.

Depois das tabelas, a master recebeu os pacotes O, R e T, e as cinco mais críticas foram medidas de novo com eles (4
aberturas): Contas a receber 0,67 / 1,69 s, Conciliação 0,80 / 1,71 s, Clientes 0,50 / 1,54 s, Atividade do técnico
1,36 s e OS aberta 1,07 / 2,32 s. Numa rodada com a máquina de teste ocupada, todas subiram uns 30%, inclusive as que
não mudaram: é a folga que falta para um aparelho ainda mais fraco.

## Primeira abertura (segundos; JavaScript em KB)

| Tela | Aparece antes | Aparece depois | Responde antes | Responde depois | JS antes | JS depois |
|---|---|---|---|---|---|---|
| Painel | 1,67 | 1,64 | 3,52 | 3,44 | 334 | 329 |
| Agenda | 1,63 | 1,62 | 4,32 | 4,20 | 424 | 420 |
| Lista de OS | 1,70 | 1,64 | 4,17 | 3,94 | 421 | 423 |
| OS aberta | 2,15 | 1,69 | 6,76 | 6,76 | 883 | 886 |
| Contas a receber | 1,51 | 1,50 | 5,05 | 4,88 | 633 | 631 |
| Contas a pagar | 1,46 | 1,39 | 5,43 | 5,04 | 709 | 693 |
| Extrato | 1,53 | 1,62 | 5,42 | 5,20 | 685 | 669 |
| Conciliação | 1,80 | 1,69 | 8,05 | 5,50 | 811 | 727 |
| Orçamentos | 1,57 | 1,56 | 3,92 | 3,77 | 390 | 396 |
| Clientes | 1,68 | 1,66 | 4,17 | 4,07 | 388 | 387 |
| Fornecedores | 1,30 | 1,30 | 3,42 | 3,38 | 388 | 387 |
| Contratos | 1,47 | 1,36 | 3,84 | 3,49 | 383 | 386 |
| Notas de serviço | 1,45 | 1,42 | 4,48 | 4,13 | 516 | 516 |
| Faturar o mês | 3,20 | 2,10 | 4,02 | 3,88 | 622 | 333 |
| Atividade do técnico | 6,01 | 5,92 | 6,01 | 5,92 | 540 | 542 |

Aqui o ganho é pequeno, fora Faturar e Conciliação. O aparelho limpo baixa de 330 a 890 KB de JavaScript, e a 1,6 Mbit/s
isso leva de 2 a 4 s, faça o servidor o que fizer. O grosso desse corte já tinha entrado no
[35231478/frivo#1463](https://github.com/35231478/frivo/pull/1463).

## Digitar na busca

Oito letras seguidas, com o processador 4 vezes mais lento. A pior letra é a que mais demorou a aparecer no campo.

| Tela | Pior letra antes | Pior letra depois | Maior travada antes | Maior travada depois |
|---|---|---|---|---|
| Lista de OS | 96 ms | 38 ms | 83 ms | 97 ms |
| Contas a receber | 185 ms | 67 ms | 176 ms | 142 ms |
| Contas a pagar | 130 ms | 77 ms | 122 ms | 70 ms |
| Extrato | 210 ms | 63 ms | 191 ms | 102 ms |
| Orçamentos | 76 ms | 42 ms | 71 ms | 0 ms |
| Clientes | 77 ms | 56 ms | 80 ms | 84 ms |
| Fornecedores | 15 ms | 15 ms | 0 ms | 0 ms |
| Contratos | 114 ms | 44 ms | 104 ms | 51 ms |
| Notas de serviço | 127 ms | 85 ms | 105 ms | 74 ms |
| Conciliação | 183 ms | 64 ms | 174 ms | 79 ms |

Na master de hoje, Contas a receber e a pagar pesquisam no Enter ou na lupa, então ali a digitação já não refaz a lista.
Faturar o mês e Agenda não têm campo de busca na tela. Fornecedores tem só 2 cadastros na base de teste.

## O que estava lento e o que mudou

- **Esqueleto na frente dos dados (Financeiro, OS e Contratos).** O `loading.tsx` fazia a página aberta sair com o
  esqueleto; o aparelho começava pelo JavaScript e a lista, pronta cerca de 0,1 s depois, esperava ele acabar. Sem o
  arquivo, a página vem pronta. Segurar o esqueleto no servidor foi testado e piorou: o React só junta os dois quando o
  conteúdo é pequeno. Pelo menu, a linha de andamento avisa que a tela está vindo.
- **Faturar o mês.** Os contratos eram lidos um a um; agora vão em lote e em paralelo (2,2 s para 0,7 s no servidor, com
  resultado igual byte a byte em 4 competências), e os dados vão compactos para o aparelho.
- **Conciliação.** Os pares são lidos junto com o extrato, os cadastros são compartilhados entre os cartões e os
  cartões além dos primeiros entram logo em seguida, sozinhos.
- **OS aberta por link.** A lista que fica por baixo disputava o servidor com a própria OS; agora começa quando ela acaba.
- **Filtro Cliente de OS, Contratos e Orçamentos.** A página levava os 5 mil nomes para encher um filtro fechado. Eles
  vêm quando o painel Filtros abre.
- **Busca das listas.** A letra aparece no campo na hora e a lista acompanha. Valores em dinheiro usam um formatador só.
- **Letras que sumiam no 4G (defeito antigo).** A resposta de uma busca que chegava com a pessoa ainda digitando apagava
  o que tinha sido digitado depois. Corrigido, com teste que falha no código anterior.

## Nenhuma informação saiu da tela

O texto e a quantidade de controles das 15 telas foram comparados entre os dois lados, no celular e no computador:
iguais nas 30 comparações, fora os relógios do tipo "há 1h03".

## O que falta

- **OS aberta, resposta ao toque (2,1 a 2,3 s).** Ao abrir, o servidor alinha em sequência o status, o relatório e as
  ocorrências da OS (cerca de 0,25 s) antes de ler a ficha. Tirar isso da abertura resolve, mas muda quando essas regras
  rodam: fica para uma decisão à parte.
- **Primeira abertura do app do técnico (5,9 s).** É o app inteiro sendo baixado; acontece uma vez por aparelho.

## Conta Azul

Não há no projeto nenhum tempo medido do Conta Azul, então a comparação não foi feita. Para ter o número, é preciso
abrir as mesmas telas numa conta de lá, com o mesmo aparelho e a mesma rede.
