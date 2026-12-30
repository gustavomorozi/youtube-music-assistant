# YouTube no Music Assistant

Faz uma caixa de som do [Music Assistant](https://music-assistant.io/) aparecer no botão de transmitir do **YouTube** e do **YouTube Music** do celular, como se fosse uma TV. Você toca no vídeo e o som sai na caixa.

```
YouTube no celular → este programa → Home Assistant → Music Assistant → sua caixa
```

Ele só repassa o código do vídeo. Quem busca o áudio é o Music Assistant, pelo provedor do YouTube que você já configurou lá.

## O que faz

- Tocar, pausar, avançar, trocar de vídeo e mudar o volume pelo celular.
- Deixa o próximo vídeo na fila antes de o atual acabar.
- Continua tocando se o celular dormir e para quando você desconecta.
- Se outra pessoa escolher outra música na caixa, ele não interfere.
- Opcional: roda um script do Home Assistant para ligar ou conectar a caixa que estiver indisponível.

## O que precisa

- Home Assistant com a integração do Music Assistant, e nele um provedor do YouTube.
- Uma máquina Debian ou Ubuntu com Node 18 ou mais novo, na **mesma rede** do celular. Um contêiner LXC de 512 MB no Proxmox basta.
- Um token de longa duração do Home Assistant.

## Instalar

```bash
git clone https://github.com/gustavomorozi/youtube-music-assistant.git
cd youtube-music-assistant
cp config.exemplo.json config.json
nano config.json
sudo ./instalar.sh
```

O instalador pede o token sem mostrar na tela e guarda em `/etc/ytcast/ha_token`, que só o root lê.

| Campo | O que é |
|---|---|
| `nome` | Nome que aparece no botão de transmitir |
| `porta` | Porta usada na rede (3000) |
| `url` | Endereço do Home Assistant |
| `entidade` | O `media_player` da caixa, criado pela integração do Music Assistant |
| `provedor` | Provedor do YouTube no Music Assistant: o começo do endereço de uma música, antes de `://` (ex.: `ytmusic_free--AbCd1234`) |
| `conectar` | Opcional: `script.alguma_coisa` que conecta a caixa. Vazio desliga |

## Se não aparecer no celular

- **VPN ligada** (Tailscale e outras) pode desviar o YouTube da rede de casa. Tire o app da VPN ou desligue-a.
- Celular e servidor precisam estar na mesma rede, e o roteador não pode bloquear multicast.
- Feche e abra o YouTube de novo.
- Veja o registro: `journalctl -u ytcast -f`

## Limites

- Sai só o som, sem a imagem.
- O YouTube não publica esse protocolo e pode mudá-lo a qualquer momento. Já aconteceu em dezembro de 2026; a correção está em `correcoes/`.
- Testado com um celular Android, no app do YouTube. O YouTube Music, o iPhone e a passagem automática para o próximo vídeo ainda não foram conferidos no uso real (a passagem só nos testes).
- Qualquer pessoa na sua rede pode transmitir para a caixa, como numa TV.

## Testes

`node teste.mjs`, em `/opt/ytcast`, usa um Home Assistant de mentira e não toca nada.

## Créditos

- [yt-cast-receiver](https://github.com/patrickkfkan/yt-cast-receiver), de Patrick Kan (MIT): faz a conversa com o YouTube.
- Correção de dezembro de 2026: [PR 12](https://github.com/patrickkfkan/yt-cast-receiver/pull/12) do mesmo projeto.

Projeto independente, sem ligação com o YouTube, o Google ou o Music Assistant. Licença MIT.
