# App do técnico — OS em abas (PR2 de 5)

**Sem mudança de banco.** Continua a tela da OS do PR1 (`docs/tecnico-os-redesenho-pr1.md`): abaixo do topo, a OS
passa a ter **abas**, e cada aba mostra uma coisa só.

## O que muda

1. **Abas com contador** (`components/tecnico/abas-os.tsx`):
   - Equipamentos ("2 de 8": completos de total);
   - Materiais (quantos lançados);
   - Fotos (fotos do serviço);
   - Extras (serviços extras pedidos na visita).

   A aba aberta volta a mesma quando o técnico entra num equipamento e volta para a OS (fica na sessão, por
   atividade). As outras abas ficam escondidas, não desmontadas: o que estiver aberto num modal não se perde.
2. **Busca de equipamentos** a partir de 6 equipamentos, para OS de contrato com dezenas de máquinas:
   - procura por nome, TAG, local, tipo, fabricante e série;
   - ignora acento e maiúsculas, e cada palavra digitada precisa aparecer;
   - quando nada bate, mostra "Nenhum equipamento encontrado."
   - o contador da aba continua sendo do total.
3. **"Ler QR Code" e "Da lista" lado a lado; "Cadastrar novo equipamento" dentro do "Da lista".** A OS sem unidade
   definida mostra o aviso dentro da lista também. Sem o módulo de equipamentos (sem lista), o cadastro fica ao lado
   do QR.
4. **"Usei o previsto"** (automação pedida pelo dono), na aba Materiais:
   - lança num toque os materiais previstos da OS (os mesmos do "O que levar") que ainda não têm lançamento;
   - uma confirmação mostra a lista antes de gravar;
   - funciona sem sinal (vai pela fila, como o lançamento à mão);
   - depois, cada linha se corrige como qualquer lançamento.
5. **Antes do "Cheguei"**: sem abas, só a lista de equipamentos para ler (o PR1 já travava a execução).

## Decisões de produto

- **"Usei o previsto" não completa quantidade.** O que já tem lançamento do mesmo produto (ou, na linha livre, da
  mesma descrição) e unidade fica de fora inteiro, mesmo com quantidade diferente: a quantidade usada é decisão do
  técnico. Os materiais entram como "da OS" (sem equipamento).
- **Busca só nas OS grandes (6+).** Em OS pequenas a lista cabe na tela e a busca seria um campo a mais.
- **"Cadastrar novo" saiu da tela da OS e foi para dentro do "Da lista".** É o caminho natural: o técnico procura na
  lista e, se não acha, cadastra.
- **Contador "Fotos" = fotos do serviço** (as fotos dos equipamentos ficam no equipamento, PR3).

## Arquivos

- `lib/tecnico/abas-os.ts` (novo): contadores, busca e "Usei o previsto" — `tests/unit/tecnico-abas-os.test.ts`.
- `components/tecnico/abas-os.tsx` (novo): abas, painéis, busca e o botão "Usei o previsto" —
  `tests/unit/tecnico-abas-os-ui.test.ts`.
- `components/tecnico/execucao.tsx`: a OS monta as abas; `BotaoCadastrar` (o cadastro dentro do "Da lista").
- Testes ajustados: `cadastro-campo-ui` (o cadastro abre pelo "Da lista") e `aviso-cliente-ui` (a referência
  "Equipamentos" é a aba).

## Prints

`docs/prints/tecnico-os-redesenho-pr2/`: antes (o PR1, base deste) e depois, em 390 px (celular) e 768 px (tablet),
com dados fictícios. Telas:
- OS com 8 equipamentos (início e fim da tela);
- busca;
- aba Materiais com "Usei o previsto";
- "Da lista" com o cadastro.
