#!/bin/bash
# Turn the call and recording machines on or off. Off (deallocated) stops the hourly charge; disks and IPs still cost a little.
set -euo pipefail
case "${1:-}" in on) a=start;; off) a=deallocate;; status) az vm list -g rg-ch-talk -d --query "[].[name,powerState]" -o tsv 2>/dev/null; exit;; *) echo "usage: $0 on|off|status"; exit 2;; esac
for v in ch-talk-call ch-talk-recorder; do az vm $a -g rg-ch-talk -n $v -o none 2>/dev/null & p+=($!); done
for x in "${p[@]}"; do wait "$x"; done
"$0" status
