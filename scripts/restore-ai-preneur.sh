#!/usr/bin/env bash
# Restore a backup made in Sistem → Backup Database (a pg_dump custom-format .dump file).
#
# Usage (from the repo root, as the app user, on the NEW server):
#   bash scripts/restore-ai-preneur.sh /path/to/ai-preneur-YYYY-MM-DD-HHMM.dump [--force]
#
# Reads DATABASE_URL from the environment or from .env in the repo root. Refuses to touch a
# database that already has tables unless --force is given (then existing objects are
# dropped and replaced by the backup). Use the SAME .env as the old server: social account
# tokens are encrypted with SOCIAL_CREDENTIALS_KEY.
set -euo pipefail

DUMP="${1:-}"
FORCE="${2:-}"

if [[ -z "$DUMP" || ! -f "$DUMP" ]]; then
  echo "Pemakaian: bash scripts/restore-ai-preneur.sh <berkas.dump> [--force]" >&2
  exit 1
fi

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [[ -z "${DATABASE_URL:-}" && -f "$REPO_ROOT/.env" ]]; then
  DATABASE_URL="$(grep -E '^DATABASE_URL=' "$REPO_ROOT/.env" | tail -n1 | cut -d= -f2- | sed -e 's/^["'\'']//' -e 's/["'\'']$//')"
fi
if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "DATABASE_URL tidak ditemukan (env atau .env di $REPO_ROOT)." >&2
  exit 1
fi

for bin in pg_restore psql; do
  command -v "$bin" >/dev/null || { echo "$bin tidak ada. Pasang: sudo apt install postgresql-client" >&2; exit 1; }
done

# Check the file is a valid pg_dump archive before touching the database.
pg_restore --list "$DUMP" >/dev/null || { echo "Berkas bukan backup pg_dump yang valid." >&2; exit 1; }

TABLES="$(psql "$DATABASE_URL" -tAc "select count(*) from information_schema.tables where table_schema not in ('pg_catalog','information_schema')")"
if [[ "$TABLES" != "0" && "$FORCE" != "--force" ]]; then
  echo "Database tujuan sudah berisi $TABLES tabel." >&2
  echo "Restore dibatalkan supaya data tidak tertimpa. Pakai database kosong, atau tambahkan --force" >&2
  echo "untuk menghapus isi yang ada dan menggantinya dengan isi backup." >&2
  exit 1
fi

if [[ "$FORCE" == "--force" && "$TABLES" != "0" ]]; then
  read -r -p "Isi database sekarang ($TABLES tabel) akan DIHAPUS dan diganti backup. Ketik RESTORE untuk lanjut: " ANSWER
  [[ "$ANSWER" == "RESTORE" ]] || { echo "Dibatalkan."; exit 1; }
  CLEAN=(--clean --if-exists)
else
  CLEAN=()
fi

echo "Merestore $DUMP …"
pg_restore --dbname="$DATABASE_URL" --no-owner --no-privileges --exit-on-error \
  --single-transaction "${CLEAN[@]}" "$DUMP"

echo "Selesai. Lanjutkan dengan deploy-ai-preneur (menjalankan migrasi terbaru) lalu cek aplikasinya."
