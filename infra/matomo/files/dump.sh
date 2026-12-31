set -eu
fail() {
  echo "backup-check failed kind=matomo reason=$1"
  exit 1
}
source_db() { client=$1; shift; MYSQL_PWD="$DB_PASSWORD" "$client" --host="$DB_HOST" --user="$DB_USER" "$@" "$DB_NAME"; }
copy_db() { mariadb --no-defaults --socket=/work/db.sock --skip-column-names "$@"; }
count_tables="SELECT count(*) FROM information_schema.tables WHERE table_schema = DATABASE()"

expected=$(source_db mariadb --skip-column-names --execute="$count_tables") || fail connect
[ "$expected" -gt 0 ] || fail empty-database
source_db mariadb-dump --single-transaction --quick > /work/dump.sql || fail dump

# A dump is only sent once it has been restored, into a private server that lives as long as this container.
mariadb-install-db --no-defaults --datadir=/work/db --skip-test-db > /work/install.log 2>&1 || fail copy-setup
mariadbd --no-defaults --datadir=/work/db --socket=/work/db.sock --skip-networking --skip-grant-tables \
  --innodb-buffer-pool-size=64M > /work/server.log 2>&1 &
attempt=0
until copy_db --execute="CREATE DATABASE restored" 2> /dev/null; do
  attempt=$((attempt + 1))
  [ "$attempt" -lt 60 ] || fail copy-start
  sleep 1
done
copy_db restored < /work/dump.sql || fail restore
restored=$(copy_db --execute="$count_tables" restored) || fail query
[ "$restored" -ge "$expected" ] || fail missing-tables
# The table prefix is chosen in Matomo's installer.
site_table=$(copy_db --execute="SELECT table_name FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name REGEXP '(^|_)site\$'" restored) || fail query
[ -n "$site_table" ] || fail no-site-table
sites=$(copy_db --execute="SELECT count(*) FROM \`$site_table\`" restored) || fail query
[ "$sites" -gt 0 ] || fail no-site
gzip /work/dump.sql || fail compress
echo "matomo dump restored tables=$restored sites=$sites"
