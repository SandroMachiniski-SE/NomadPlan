# Instagram na aba Dicas

Há três coisas separadas, e nenhuma depende da outra:

1. **Perfil** (Admin → Configurações): mostra o botão "Siga o NomadPlan no Instagram" na aba Dicas e no rodapé. Vazio, nada aparece.
2. **Dica por link** (Admin → Dicas): serve para qualquer Reel público. O app só abre o Instagram; a capa e o texto são cadastrados por quem administra.
3. **Escolher Reels da conta** (Admin → Dicas): depois de conectar a conta do NomadPlan, os Reels dela aparecem para marcar. Cada um vira uma dica em rascunho, com a capa e, se a API devolver, a legenda.

## Conectar a conta

1. No Instagram, deixe a conta **pública** e do tipo **profissional** (empresa ou criador de conteúdo).
2. Em <https://developers.facebook.com/apps>, crie um aplicativo com o caso de uso de gerenciar mensagens e conteúdo no Instagram ("Manage messaging and content on Instagram").
3. No aplicativo, abra **API setup with Instagram login** e adicione as permissões pedidas (a que usamos é `instagram_business_basic`).
4. Em **Generate access tokens**, clique em **Add account**, entre com a conta do NomadPlan e clique em **Generate token**.
5. Copie o token e cole em Admin → Configurações → "Escolher os Reels da conta" → **Conectar**.

Para a própria conta não é preciso passar pela análise da Meta (App Review).

## Como funciona

- O token vale 60 dias, fica criptografado no banco e é renovado sozinho pela API, que confere uma vez por dia. Se o servidor ficar parado até ele vencer, o painel avisa e basta gerar outro.
- O servidor precisa alcançar `graph.instagram.com` e os servidores de imagem do Instagram (`*.cdninstagram.com` e `*.fbcdn.net`).
- O vídeo nunca é copiado. A capa de um Reel da própria conta é salva porque o endereço que a API devolve expira.
- Reel com foto, música ou trecho de outra pessoa continua sujeito ao direito do autor: use a capa própria e credite quem publicou.
- Desconectar apaga o token. As dicas já criadas continuam.
