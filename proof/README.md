# Working examples

Small scripts that were run against the real servers. Copy the request shapes; don't import these files into the app.

| File | Shows |
|---|---|
| `call.mjs` | Two browsers in a call, both recordings, two reloads. Seat A stays left, seat B stays right |
| `three-calls.mjs` | Recording three rooms at once. Needs three rooms with two publishers each, named `<tag>-1` to `<tag>-3` |
| `stt.py` | The transcription request |

`call.mjs` needs Google Chrome and two spoken mono 48 kHz WAV files, `hi.wav` and `en.wav`, in this folder. They are not in git.

```bash
npm install
```

```bash
LIVEKIT_HOST=$(az network public-ip list -g rg-ch-talk --query "[?dnsSettings].dnsSettings.fqdn | [0]" -o tsv) LIVEKIT_API_SECRET=$(az keyvault secret show --vault-name $(az keyvault list -g rg-ch-talk --query "[0].name" -o tsv) -n livekit-secret --query value -o tsv) node call.mjs
```
