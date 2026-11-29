# Login com imagem de fundo que troca por dia

**O pedido (Zé):** o login tinha fundo claro liso. Agora tem uma imagem de fundo que troca sozinha a cada dia. A
identidade visual do sistema não muda: só o fundo do login.

## Como ficou

**Uma imagem por dia, a mesma para todos.**
- O **dia do ano no relógio de Brasília** escolhe a imagem, na ordem da lista (sem banco e sem sorteio). A virada do dia e
  a do ano são as de Brasília.
- **Para conferir uma imagem** antes de ela entrar na vez: `…/login?fundo=<nome>`. Mostra aquela imagem da lista e não
  muda a do dia para ninguém. Um nome fora da lista mostra a imagem do dia.

**Legibilidade primeiro.**
- **O cartão:** continua branco, flutuando sobre a imagem, com sombra; só o fundo mudou.
- **Logo, subtítulo e rodapé:** com a foto, ganham uma **faixa branca a 95%**, que dá contraste AA sobre **qualquer**
  foto. A conta do pior caso está nos testes: com 85%, o texto de apoio já ficaria abaixo de 4,5:1 sobre um pixel preto.
- **O escurecido leve** (25%) sobre a foto é só estética: quem garante a leitura são o cartão e as faixas.
- **O erro no campo do #303:** não foi mexido.

**Performance.**
- **Formulário primeiro:** ele aparece no fundo limpo; só depois o navegador busca a lista e a imagem. A imagem entra
  **com fade e inteira** (é carregada antes de aparecer).
- **Medido em celular 360 px e em desktop:** o formulário aparece em ~200 ms, com ou sem imagem. A imagem custa
  ~4–27 KB, mais 1,3 KB da lista.
- **Duas versões:** tela grande (`nome.webp`, até 200 KB) e celular (`nome-celular.webp`, até 80 KB). Os testes conferem
  os limites.
- **O build:** não muda. As imagens são arquivos estáticos e não passam pelo middleware (`login/…` fora do matcher; a
  página `/login` continua passando).

**Quando fica o fundo limpo de sempre:**
- a imagem ou a lista falhou;
- o aparelho pede **economia de dados** (Save-Data ou `prefers-reduced-data`);
- a pessoa prefere **menos movimento** (`prefers-reduced-motion`).

**O app do técnico instalado (celular):** medi e decidi pela **versão leve**. Custa 5–12 KB e não atrasa o formulário,
e o técnico vê o mesmo login do celular. Com economia de dados, fica o fundo limpo.

## As imagens (`public/login/`) e os créditos

**A lista é o arquivo de créditos:** `public/login/CREDITOS.md`, uma linha por imagem, com o nome, a página de origem,
o autor, a licença e a data em que foi baixada.

**Trocar ou adicionar:** pôr `nome.webp` e `nome-celular.webp` na pasta e **uma linha** na tabela, sem mexer em código.
Os testes conferem que cada linha tem as duas versões (leves) e os créditos completos, e que nada sobra na pasta fora
da lista.

**Hoje são 3 imagens PROVISÓRIAS, abstratas, feitas aqui.** A rede deste ambiente não alcança Unsplash nem Pexels (o proxy
recusa `unsplash.com`, `images.unsplash.com`, `pexels.com` e `images.pexels.com`). Por isso, como combinado:
- **sem foto de origem duvidosa;**
- **formas sóbrias** nas cores da identidade (petróleo e cinzas frios), sem degradê berrante;
- **para trocar pelas fotos de verdade** (Unsplash/Pexels, licença conferida na página de cada foto): o Zé fornece as
  fotos, ou libera esses endereços na rede do ambiente para eu baixar.

## Testes (`login-fundo-do-dia`)

- **A escolha:** o dia do ano em Brasília (a virada do dia e a do ano; o bissexto); a mesma o dia inteiro, a próxima no
  dia seguinte; `?fundo=`.
- **A lista:** lida do arquivo de créditos, conferindo arquivos, tamanhos e créditos.
- **O contraste:** AA no pior caso.
- **O fundo limpo:** falha, menos dados, menos movimento e economia de dados; o app instalado com a versão leve.
- **A tela:** o formulário aparece antes da imagem; a versão de celular; o formulário e o erro no campo funcionam sem a
  imagem.
- **O middleware:** as imagens não passam por ele; a página passa.
- **A guarda do servidor:** a página recebe as classes da faixa de um módulo comum, e não de um módulo "use client"
  (achado nos prints: lá a constante chegava como referência, e a faixa sumia).
