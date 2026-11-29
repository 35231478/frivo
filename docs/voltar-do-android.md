# D15 — O voltar do Android

**O problema:** no app do técnico, o botão (ou gesto) **voltar** do Android saía da tela inteira, mesmo com uma câmera,
um modal ou um seletor aberto. Por exemplo, o técnico estava escolhendo o material, apertava voltar e caía no Meu dia.
Na raiz, um voltar sem querer **fechava o app**.

## Como ficou (só no app do técnico)

| Situação | O voltar… |
|---|---|
| **Camada aberta**: câmera, modal, gaveta, confirmação, dica (ⓘ), menu de ações, foto ampliada, assinatura em tela cheia | Fecha **só a camada de cima**. A vista e o endereço não mudam. Uma camada dentro da outra fecha uma por vez. |
| **Alteração não salva** dentro da camada (algo digitado ou mudado nela) | **Pergunta** "Sair sem salvar?". Voltar de novo com a pergunta na tela é "continuar editando". |
| **Confirmação** na tela ("Excluir?", "Concluir?"…) | É **"Cancelar"**. |
| **Câmera rápida** | Sai como o "Pronto": **só depois da última foto guardada** (nenhuma se perde). |
| **Sem camada**, numa vista (OS, equipamento, agenda, perfil…) | Volta à vista anterior, como antes. |
| **No Meu dia (a raiz)** | O 1º voltar avisa **"Toque em voltar de novo para sair do app"**. O 2º, em até **2,5 s**, sai. Depois disso, avisa de novo. |
| **App aberto direto numa OS** (atalho, notificação) | Voltar cai no **Meu dia**, não fora do app. |

**O escritório (desktop) não muda:** as camadas só seguram o voltar dentro do app do técnico.

## Como funciona

**Um caminho só** (`components/ui/camadas.ts`, a mesma pilha das camadas que já fazia o Esc fechar só a de cima):
- **Ao abrir:** cada camada põe **uma entrada no histórico, no mesmo endereço**.
- **O voltar do aparelho:** consome essa entrada. O ouvinte vê que havia uma camada e fecha **só ela**. A vista e o
  roteador do Next nem reagem.
- **Fechar pelo X, pelo Esc ou pelo fundo:** tira a entrada da camada, com um voltar que o ouvinte ignora.
- **Trocar de vista no mesmo toque:** a vista nova **toma o lugar** da entrada da camada. Se o voltar de fechar ainda
  está a caminho, a troca espera por ele. Nada é desfeito e não sobra entrada "morta".
- **Alteração não salva:** a camada percebe sozinha (o que é digitado ou mudado dentro dela, como o aviso de sair sem
  salvar dos formulários). Não foi preciso marcar cada modal.

**A raiz** (`components/tecnico/voltar-raiz.ts`):
- **As entradas:** por baixo de tudo ficam uma **base** e a **raiz** (Meu dia).
- **O aviso:** chegar à base quer dizer que o técnico apertou voltar no Meu dia. Avisa e põe a raiz de volta; só o
  segundo voltar, dentro da janela de 2,5 s, sai.
- **Recarregar a página:** não empilha de novo.

**Cobertura:** modal e gaveta cobrem **todos** os modais e gavetas do app (os componentes compartilhados). A câmera
rápida, a câmera em sequência, a assinatura em tela cheia, a foto ampliada, a dica, o menu de ações e a confirmação
foram ligados um a um. Os campos de data e hora usam o seletor **nativo** do Android, que já trata o voltar.

## Prints (dados fictícios, banco local; o voltar = `history.back()`, como o do aparelho)

`docs/prints/d15-voltar/antes/` (master) e `.../depois/`, no iPhone e no Android 360 px.

| Situação | Antes | Depois |
|---|---|---|
| OS-2604 com o modal "material" aberto, voltar | O modal some **e o app sai da OS** (cai no Meu dia). | Fecha **só o modal**; continua na OS. |
| App recém-aberto no Meu dia, voltar | **Sai do app** (`about:blank`). | "Toque em voltar de novo para sair do app"; continua no Meu dia. O 2º voltar, logo em seguida, sai. |

## Testes (`d15-voltar-ui`, DOM de verdade com o histórico do navegador simulado)

**Uma prova por camada:**
- modal;
- modal fechado pelo X;
- alteração não salva (pergunta, voltar de novo = continuar, sair);
- modal dentro de gaveta (um voltar por camada);
- dica dentro do modal;
- confirmação (= Cancelar);
- menu de ações;
- foto ampliada;
- câmera em sequência;
- câmera rápida (= Pronto);
- assinatura em tela cheia.

**Navegação e raiz:**
- fechar pelo X e trocar de vista no mesmo toque (nada desfeito, nenhuma entrada morta);
- escritório sem efeito;
- raiz: 1º voltar avisa, 2º sai, depois de 2,5 s avisa de novo;
- app aberto direto numa OS volta para o Meu dia.

**Isolamento e tempo:**
- o voltar da camada (e o do X) não chega à vista nem ao roteador;
- trocar de vista com o voltar do X ainda a caminho espera por ele;
- digitar fora da camada não conta como alteração dela.

**Mutação:** 30 mutantes, 30 mortos (os 4 que sobreviveram na primeira rodada viraram prova).
