# domainhunt

Generate domain-name ideas and print the ones that appear available.

## Usage

Run it without installing:

```bash
npx domainhunt "community for technical founders called nerds"
```

Example output:

```text
nerdsassembly.com
nerdscommons.com
nerdsgarage.com
```

By default, `domainhunt` searches `.com`, `.io`, `.ai`, `.dev`, and `.sh`. Choose a narrower set or change the result limit:

```bash
npx domainhunt "developer community" --tlds com,io --limit 25
```

Local generation includes common naming patterns such as `useX`, `tryX`, `joinX`, `Xhq`, `Xlabs`, `Xforge`, modifiers, semantic associations, and combinations of the important words in your request.

Add one-shot AI suggestions through an installed and authenticated provider:

```bash
npx domainhunt "developer community" --ai codex
npx domainhunt "developer community" --ai cursor
npx domainhunt "developer community" --ai ollama
```

AI is disabled by default. Supported providers are `codex`, `cursor`, `ollama`, and `lmstudio`.

## Install globally

```bash
npm install --global domainhunt
domainhunt "developer community"
```

## Options

```text
--tlds com,io       TLDs to check (default: com,io,ai,dev,sh)
--limit 20          Maximum results (default: 20)
--ai PROVIDER       none, codex, cursor, ollama, or lmstudio
--json              Output a JSON array
--no-check          Generate names without checking availability
--help              Show help
```

## Availability

Availability checks use RDAP and are cached at `~/.local/share/domainhunt/cache.db`. A listed domain is likely available, but it is not reserved and may still be premium, blocked, or unavailable through your registrar. Confirm immediately with a registrar before relying on a result.

## Requirements

- Node.js 22.13 or newer

## License

MIT
