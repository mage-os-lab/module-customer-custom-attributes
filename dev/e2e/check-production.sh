#!/usr/bin/env bash
# The browser tests in production mode: the same specs as in developer mode, on a store switched to production mode.
#
#   dev/e2e/check-production.sh [--grep <pattern>] [--keep-mode]
#
# Default: the Luma specs (tag @LUM) and the main paths of the Hyvä checkout (tag @quick). Production mode compiles the dependency
# injection configuration and deploys the static content, so a template, a layout, a RequireJS or LESS file or a script that only works
# because of on-the-fly generation or static file linking fails here. THIS CHANGES THE STORE: app/etc/env.php (the mode), app/etc/config.php,
# generated/, pub/static/ and var/view_preprocessed/ are copied first and put back at the end (also after an error or Ctrl-C), the mode is set
# back to what it was, and the caches are flushed. Run it on a test store only, never in parallel with other tests; it is not part of
# run-all.sh and takes a long time (a compilation and a static content deployment).
# Exit code: 0 all passed, 1 a test failed, 2 a setup problem.
set -uo pipefail
# shellcheck disable=SC1091
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
e2e_load_config
export CCA_E2E_HOME="${CCA_E2E_HOME:-$HOME/.cache/mageos-cca-e2e}"
work="$CCA_E2E_HOME/production"; rm -rf "$work"; mkdir -p "$work"
root="$E2E_MAGENTO_ROOT"
env_file="$root/app/etc/env.php"
config="$root/app/etc/config.php"
[ -f "$env_file" ] && [ -f "$config" ] || e2e_fail "app/etc/env.php or config.php not found in $root."

grep_pattern='@LUM|@quick'
while [ $# -gt 0 ]; do
    case "$1" in
        --grep) grep_pattern="$2"; shift 2 ;;
        *) echo "Unknown option $1" >&2; exit 2 ;;
    esac
done

mode_before=$(e2e_magento deploy:mode:show 2>/dev/null | tr -d '\r' | sed -n 's/^Current application mode: \([a-z]*\).*/\1/p')
[ "$mode_before" = developer ] || e2e_fail "The store is in '$mode_before' mode; this script starts from developer mode and puts it back."
# env.php holds credentials: it is copied, never printed
cp -p "$env_file" "$work/env.php.backup"
cp -p "$config" "$work/config.php.backup"
(cd "$root" && tar czf "$work/files.tgz" pub/static var/view_preprocessed generated)

restore() {
    echo "putting the store back to $mode_before mode ..."
    cp -p "$work/env.php.backup" "$env_file"
    cp -p "$work/config.php.backup" "$config"
    (cd "$root" && rm -rf pub/static/* var/view_preprocessed/* generated/* 2>/dev/null; tar xzf "$work/files.tgz")
    e2e_magento cache:flush >/dev/null 2>&1 || true
}
trap restore EXIT

echo "switching to production mode (compiles and deploys static content) ..."
if ! e2e_magento deploy:mode:set production >"$work/mode-production.log" 2>&1; then
    tail -8 "$work/mode-production.log" >&2
    echo "deploy:mode:set production failed" >&2
    exit 2
fi
e2e_magento cache:flush >/dev/null 2>&1 || true
echo "production mode on; running the browser tests matching $grep_pattern ..."
"$e2e_here/run-all.sh" --only playwright -- --grep "$grep_pattern"
code=$?

trap - EXIT
restore
cmp -s "$work/env.php.backup" "$env_file" && cmp -s "$work/config.php.backup" "$config" || { echo "app/etc/env.php or config.php differs from its backup: $work" >&2; exit 2; }
mode_after=$(e2e_magento deploy:mode:show 2>/dev/null | tr -d '\r' | sed -n 's/^Current application mode: \([a-z]*\).*/\1/p')
[ "$mode_after" = "$mode_before" ] || { echo "the mode is '$mode_after', expected '$mode_before'" >&2; exit 2; }
echo "back in $mode_after mode, app/etc/env.php and config.php restored"
exit "$code"
